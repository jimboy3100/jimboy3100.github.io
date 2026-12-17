#!/usr/bin/env node
// Lightweight deletion/rename gate. Existing manifest records are grandfathered:
// only paths removed by this proposed diff require the new evidence schema.
// This is an evidence gate, not a proof that no external user exists.
// Every page of the sitemaps (at BASE and at HEAD) is protected too: a page dropped from
// sitemap.xml and deleted in the same push is refused, so retiring one takes two pushes.
// Grouped records: many removed files whose records differ only in their path are kept as one
// "groups" entry (prefix, the exact sorted name list, its count and sha256, and one record whose
// {path}, {name} and {dir} stand for the file's oldPath, its name after the prefix and that name's
// folder). Every reader expands them (expandManifest) into the very per-file records they replace,
// so a file missing from a group's list has no record. node developers/audit/deletion-guard.js
// --compact folds the records that expand back byte for byte (--compact --check only reports).
'use strict';
import crypto = require('crypto');
import fs = require('fs');
import path = require('path');
import invMod = require('./inventory');
const { git, globMatcher } = invMod;

interface PublicUrlsDoc {
    protectedPaths?: string[];
    protectedExceptions?: { path?: string; glob?: string }[];
    entryPoints?: { path?: string; glob?: string }[];
    compatibility?: { path?: string; glob?: string }[];
    externalConsumers?: { id: string; entryPaths?: string[] }[];
    crossRepos?: { name: string }[];
    hosts?: { own?: string[]; mirror?: string[] };
    sitemaps?: string[];
}
interface DeletionEvidence {
    repositories?: Record<string, { commit?: string; result?: string }>;
    consumers?: Record<string, { status?: string; result?: string }>;
    [k: string]: unknown;
}
interface ManifestRecord {
    oldPath: string;
    canonicalPath: string | null;
    approvedForDeletion?: boolean;
    internalReferencesMigrated?: boolean;
    externalUrlNeeded?: unknown;
    legacyResolverNeeded?: unknown;
    externalUrlSupported?: unknown;
    legacyResolverSupported?: unknown;
    ownerDirectedRetirement?: boolean;
    verification?: { external?: string };
    deletionEvidence?: DeletionEvidence;
    reason?: string;
}
interface ManifestGroup {
    prefix: string;
    count: number;
    sha256: string;
    names: string[];
    record: Record<string, unknown>;
}
interface ManifestDoc {
    ownerRetirement?: { base?: string; paths?: string[] };
    records: ManifestRecord[];
    groups?: ManifestGroup[];
    [key: string]: unknown;
}

const REG = 'developers/audit/public-urls.json';
const MAN = 'developers/audit/manifest.json';
const GROUP_TOKEN = /\{(path|name|dir)\}/g;
const GROUP_MIN = 3;
type NameParts = { path: string; name: string; dir: string };
function isObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function mapStrings(v: unknown, f: (s: string) => string): unknown {
    if (typeof v === 'string') return f(v);
    if (Array.isArray(v)) return v.map(x => mapStrings(x, f));
    if (isObject(v)) {
        const o: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v)) o[k] = mapStrings(x, f);
        return o;
    }
    return v;
}
function nameParts(prefix: string, name: string): NameParts {
    const i = name.lastIndexOf('/');
    return { path: prefix + name, name, dir: i < 0 ? '' : name.slice(0, i + 1) };
}
/* sha256 of the group's full paths, each followed by a newline, in the listed (sorted) order */
function groupHash(prefix: string, names: readonly string[]): string {
    return crypto.createHash('sha256').update(names.map(n => prefix + n + '\n').join('')).digest('hex');
}
function expandGroupRecord(prefix: string, name: string, record: Record<string, unknown>): ManifestRecord {
    const p = nameParts(prefix, name);
    const body = mapStrings(record, s => s.replace(GROUP_TOKEN, (_m, k: keyof NameParts) => p[k])) as Record<string, unknown>;
    /* the fields are type checked where records are read (validate, repo-integrity.js) */
    return Object.assign({ oldPath: p.path }, body) as unknown as ManifestRecord;
}
/* records plus the per-file records of every group; problems names each malformed group */
function expandManifest(doc: unknown): { records: ManifestRecord[]; problems: string[] } {
    const problems: string[] = [];
    const d = isObject(doc) ? doc : {};
    const records = (Array.isArray(d['records']) ? d['records'] : []) as ManifestRecord[];
    const out = records.slice();
    const groups = d['groups'];
    if (groups === undefined) return { records: out, problems };
    if (!Array.isArray(groups)) return { records: out, problems: ['groups must be an array'] };
    groups.forEach((g: unknown, i) => {
        const id = 'group ' + i + (isObject(g) && typeof g['prefix'] === 'string' ? ' (' + g['prefix'] + ')' : '');
        if (!isObject(g)) { problems.push(id + ': not an object'); return; }
        const { prefix, names, count, sha256, record } = g;
        if (typeof prefix !== 'string' || (prefix !== '' && !prefix.endsWith('/'))) { problems.push(id + ': prefix must be "" or a folder ending in /'); return; }
        if (!Array.isArray(names) || names.length < 1 || !names.every((n: unknown) => typeof n === 'string' && n !== '')) { problems.push(id + ': names must be a list of file names'); return; }
        const list = names as string[];
        if (!list.every((n, j) => j === 0 || list[j - 1]! < n)) { problems.push(id + ': names must be sorted and unique'); return; }
        if (count !== list.length) { problems.push(id + ': count ' + String(count) + ' is not the ' + list.length + ' listed names'); return; }
        if (sha256 !== groupHash(prefix, list)) { problems.push(id + ': sha256 does not match the listed paths'); return; }
        if (!isObject(record) || Object.hasOwn(record, 'oldPath')) { problems.push(id + ': record must be an object without oldPath'); return; }
        for (const n of list) out.push(expandGroupRecord(prefix, n, record));
    });
    return { records: out, problems };
}
/* the shared record of r under prefix, or null when it does not expand back to r exactly */
function groupTemplate(prefix: string, r: ManifestRecord): Record<string, unknown> | null {
    if (Object.keys(r)[0] !== 'oldPath' || !r.oldPath.startsWith(prefix) || r.oldPath === prefix) return null;
    const rest: Record<string, unknown> = Object.assign({}, r as unknown as Record<string, unknown>);
    delete rest['oldPath'];
    if (/\{(?:path|name|dir)\}/.test(JSON.stringify(rest))) return null;
    const p = nameParts(prefix, r.oldPath.slice(prefix.length));
    const t = mapStrings(rest, s => {
        s = s.split(p.path).join('{path}').split(p.name).join('{name}');
        return p.dir ? s.split(p.dir).join('{dir}') : s;
    }) as Record<string, unknown>;
    return JSON.stringify(expandGroupRecord(prefix, p.name, t)) === JSON.stringify(r) ? t : null;
}
/* folds every set of at least GROUP_MIN records (package-owned records excepted) that share a prefix
 * and expand back exactly into a group; existing groups are expanded and folded again, so the result
 * does not depend on earlier runs. Only the "records" and "groups" arrays are rewritten; the rest of the
 * file and the layout of each kept record (one-line or indented) stay byte for byte. */
function compactManifest(text: string): { text: string; groups: number; grouped: number } {
    const doc = JSON.parse(text) as ManifestDoc;
    /* one-line records keep their exact original text */
    const oneLine = new Map<string, string>();
    for (const l of text.split('\n')) {
        const raw = l.trim().replace(/,$/, '');
        if (raw.startsWith('{"oldPath"')) oneLine.set(JSON.stringify(JSON.parse(raw)), raw);
    }
    const recordsText = (rs: readonly ManifestRecord[]): string => rs.length ? '[\n' + rs.map(r => {
        const raw = oneLine.get(JSON.stringify(r));
        return raw !== undefined ? '    ' + raw : JSON.stringify(r, null, 2).replace(/^/gm, '    ');
    }).join(',\n') + '\n  ]' : '[]';
    /* [start, end) of the top-level array "key" (its value and the separator before it), or null */
    const region = (t: string, key: string): [number, number, number] | null => {
        const head = '\n  ' + JSON.stringify(key) + ': ';
        const s = t.indexOf(head);
        if (s < 0) return null;
        const v = s + head.length;
        const e = t.startsWith('[]', v) ? v + 2 : t.indexOf('\n  ]', v) + 4;
        return e < v ? null : [s, v, e];
    };
    const rec = region(text, 'records');
    if (!rec || text.slice(rec[1], rec[2]) !== recordsText(doc.records))
        throw new Error(MAN + ': layout of "records" not recognised; nothing written');
    const ex = expandManifest(doc);
    if (ex.problems.length) throw new Error(MAN + ': ' + ex.problems.join('; '));
    const all = ex.records;
    const cands = new Map<string, { prefix: string; t: Record<string, unknown>; idx: number[] }>();
    all.forEach((r, i) => {
        if (!isObject(r) || typeof r.oldPath !== 'string' || Object.hasOwn(r, 'package')) return;
        const segs = r.oldPath.split('/');
        for (let k = 0; k < segs.length; k++) {
            const prefix = segs.slice(0, k).map(s => s + '/').join('');
            const t = groupTemplate(prefix, r);
            if (!t) continue;
            const key = prefix + '\0' + JSON.stringify(t);
            const c = cands.get(key);
            if (c) c.idx.push(i); else cands.set(key, { prefix, t, idx: [i] });
        }
    });
    const used = new Set<number>(), groups: ManifestGroup[] = [];
    for (;;) {
        let best: { prefix: string; t: Record<string, unknown>; idx: number[] } | null = null, bestKey = '';
        for (const [key, c] of cands) {
            const idx = c.idx.filter(i => !used.has(i));
            if (idx.length < GROUP_MIN) { cands.delete(key); continue; }
            c.idx = idx;
            if (!best || idx.length > best.idx.length || (idx.length === best.idx.length && (c.prefix.length > best.prefix.length || (c.prefix.length === best.prefix.length && key < bestKey)))) { best = c; bestKey = key; }
        }
        if (!best) break;
        cands.delete(bestKey);
        const names = best.idx.map(i => all[i]!.oldPath.slice(best.prefix.length)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
        for (const i of best.idx) used.add(i);
        groups.push({ prefix: best.prefix, count: names.length, sha256: groupHash(best.prefix, names), names, record: best.t });
    }
    groups.sort((a, b) => a.prefix < b.prefix ? -1 : a.prefix > b.prefix ? 1 : a.names[0]! < b.names[0]! ? -1 : 1);
    let out = text;
    const old = region(out, 'groups');
    if (old) {
        if (old[1] < rec[2] || out[old[0] - 1] !== ',') throw new Error(MAN + ': "groups" must follow "records"; nothing written');
        out = out.slice(0, old[0] - 1) + out.slice(old[2]);
    }
    const r2 = region(out, 'records')!;
    const kept = all.filter((_r, i) => !used.has(i));
    out = out.slice(0, r2[1]) + recordsText(kept) +
        (groups.length ? ',\n  "groups": ' + JSON.stringify(groups, null, 2).replace(/\n/g, '\n  ') : '') + out.slice(r2[2]);
    const after = expandManifest(JSON.parse(out));
    const key = (r: ManifestRecord): string => JSON.stringify(r);
    if (after.problems.length || after.records.length !== all.length || after.records.map(key).sort().join('\n') !== all.map(key).sort().join('\n'))
        throw new Error(MAN + ': the compacted manifest does not expand to the same records; nothing written');
    return { text: out, groups: groups.length, grouped: used.size };
}
function removedPaths(repo: string, base: string, head: string): string[] {
    return git(repo, ['diff', '--name-only', '--diff-filter=D', '--no-renames', '-z', base, head, '--']).split('\0').filter(Boolean);
}
/* repository paths of the sitemap's <loc> pages on our own or mirror hosts ('/' and 'x/' are index.html pages) */
function sitemapPages(xml: string, doc: PublicUrlsDoc): string[] {
    const hosts = new Set([...(doc.hosts?.own || []), ...(doc.hosts?.mirror || [])].map(h => h.toLowerCase()));
    const out: string[] = [];
    for (const l of xml.match(/<loc>[^<]+<\/loc>/g) || []) {
        const u = /^(?:https?:)?\/\/([^/]+)(\/[^?#]*)?/i.exec(l.replace(/<\/?loc>/g, '').trim());
        if (!u || !hosts.has(u[1]!.toLowerCase())) continue;
        let p = (u[2] || '/').replace(/^\/+/, '');
        try { p = decodeURIComponent(p); } catch (e) { /* keep the raw path */ }
        if (p === '' || p.endsWith('/')) p += 'index.html';
        if (!out.includes(p)) out.push(p);
    }
    return out;
}
// A path is protected when any config protects it (base or head), so an exception
// must already exist in the base before a deletion it lifts can pass. Exceptions lift
// only protectedPaths, never an entry point, compatibility address, consumer path or sitemap page (extra).
function protectedMatcher(configs: readonly PublicUrlsDoc[], extra: readonly string[] = []): (p: string) => unknown {
    const checks = configs.map(c => {
        const pp = globMatcher(c.protectedPaths || []), ex = globMatcher(c.protectedExceptions || []);
        const fixed: string[] = [];
        for (const e of [...(c.entryPoints || []), ...(c.compatibility || [])]) fixed.push(e.path || e.glob || '');
        for (const e of c.externalConsumers || []) fixed.push(...(e.entryPaths || []));
        const kept = globMatcher(fixed);
        return (p: string): boolean => (!!pp(p) && !ex(p)) || !!kept(p);
    });
    const always = globMatcher([...extra]);
    return (p: string) => !!always(p) || checks.some(f => f(p));
}
function validate(
    paths: readonly string[],
    before: PublicUrlsDoc,
    after: PublicUrlsDoc,
    oldRecords: readonly ManifestRecord[],
    records: readonly ManifestRecord[],
    sitemap: readonly string[] = []
): string[] {
    const problems: string[] = [], protectedPath = protectedMatcher([before, after], sitemap);
    const old = new Map(oldRecords.map(r => [r.oldPath, r]));
    const all = new Map<string, ManifestRecord>();
    for (const r of records) {
        if (all.has(r.oldPath)) problems.push('duplicate manifest record: ' + r.oldPath);
        all.set(r.oldPath, r);
    }
    const repos = new Set([...(before.crossRepos || []), ...(after.crossRepos || [])].map(r => r.name));
    const sites = new Set([...(before.externalConsumers || []), ...(after.externalConsumers || [])].map(r => r.id));
    const useful = (s: unknown): boolean => typeof s === 'string' && s.trim().length >= 12;
    const commit = (s: unknown): boolean => typeof s === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(s);
    for (const p of paths) {
        const reject = (why: string): void => { problems.push(p + ': ' + why); };
        if (protectedPath(p)) { reject('protected public path; retain original address'); continue; }
        const r = all.get(p);
        if (!r || r.approvedForDeletion !== true || r.internalReferencesMigrated !== true) { reject('missing approved migration record'); continue; }
        if (old.has(p) && JSON.stringify(old.get(p)) === JSON.stringify(r)) { reject('old manifest record is not fresh evidence for this deletion'); continue; }
        if (typeof r.externalUrlNeeded !== 'boolean' || typeof r.legacyResolverNeeded !== 'boolean' || typeof r.externalUrlSupported !== 'boolean' || typeof r.legacyResolverSupported !== 'boolean') reject('explicit compatibility requirements and support flags required');
        if (r.externalUrlNeeded && !r.externalUrlSupported) reject('external public URL would break');
        if (r.legacyResolverNeeded && !r.legacyResolverSupported) reject('saved data / resolver would break');
        if (r.canonicalPath !== null && (typeof r.canonicalPath !== 'string' || !r.canonicalPath || r.canonicalPath === p)) reject('invalid canonical destination');
        const e = r.deletionEvidence;
        if (!e || typeof e !== 'object') { reject('missing deletionEvidence'); continue; }
        const localHook = /^developers\/hooks\/[^/]+$/.test(p) && r.externalUrlNeeded === false && r.legacyResolverNeeded === false;
        for (const k of localHook ? ['internal', 'runtime', 'rollback'] : ['internal', 'history', 'packages', 'dynamicPaths', 'savedData', 'runtime', 'publicUrl', 'rollback'])
            if (!useful(e[k])) reject('missing substantive evidence: ' + k);
        if (localHook) {
            if (!useful(r.reason)) reject('missing deletion rationale');
            continue;
        }
        for (const name of repos) {
            const c = e.repositories && Object.hasOwn(e.repositories, name) && e.repositories[name];
            if (!c || !commit(c.commit) || !useful(c.result)) reject('missing pinned cross-repository evidence: ' + name);
        }
        for (const id of sites) {
            const c = e.consumers && Object.hasOwn(e.consumers, id) && e.consumers[id];
            if (!c || c.status !== 'verified' || !useful(c.result)) reject('missing external consumer verification: ' + id);
        }
        if (!useful(r.reason)) reject('missing deletion rationale');
    }
    return problems;
}
function compactMain(check: boolean): void {
    const file = path.resolve(__dirname, '..', '..', MAN);
    const text = fs.readFileSync(file, 'utf8');
    const r = compactManifest(text);
    const sizes = text.length + ' -> ' + r.text.length + ' bytes; ' + r.groups + ' groups hold ' + r.grouped + ' records';
    if (r.text === text) { console.log('deletion-guard --compact: ' + MAN + ' is compact (' + sizes + ')'); return; }
    if (check) { console.error('FAIL deletion-guard --compact --check: ' + MAN + ' is not compact (' + sizes + '); run node developers/audit/deletion-guard.js --compact'); process.exitCode = 1; return; }
    fs.writeFileSync(file, r.text);
    console.log('deletion-guard --compact: wrote ' + MAN + ' (' + sizes + ')');
}
function main(): void {
    const repo = path.resolve(__dirname, '..', '..');
    if (process.argv[2] === '--compact') { compactMain(process.argv[3] === '--check'); return; }
    const base = process.argv[2], head = process.argv[3] || 'HEAD';
    if (!base || base.startsWith('-') || head.startsWith('-')) throw Error('usage: node developers/audit/deletion-guard.js BASE [HEAD]');
    const paths = removedPaths(repo, base, head);
    if (!paths.length) { console.log('deletion-guard: no removed or renamed paths'); return; }
    const read = <T>(rev: string, file: string): T => JSON.parse(git(repo, ['show', rev + ':' + file])) as T;
    const before = read<PublicUrlsDoc>(base, REG), after = read<PublicUrlsDoc>(head, REG);
    /* grouped records count as the per-file records they expand to; a malformed group at HEAD fails */
    const nextExpanded = expandManifest(read<unknown>(head, MAN));
    const prior = { records: expandManifest(read<unknown>(base, MAN)).records };
    const next = Object.assign(read<ManifestDoc>(head, MAN), { records: nextExpanded.records });
    const sitemap: string[] = [];
    const revs: [string, PublicUrlsDoc][] = [[base, before], [head, after]];
    for (const [rev, doc] of revs) {
        for (const sm of doc.sitemaps || []) {
            let xml = '';
            try { xml = git(repo, ['show', rev + ':' + sm]); } catch (e) { continue; }
            for (const p of sitemapPages(xml, doc)) if (!sitemap.includes(p)) sitemap.push(p);
        }
    }
    // Exact, one-time owner-directed retirement. Not external compatibility certification.
    // Any other base, path or modified scope must satisfy the normal evidence gate.
    const retirementBase = '072ff1ce1b4e8aed62838e1889460a0e3b6ed46b';
    const requested = ['scripts/', 'creator/', 'Lc/PROJETOX.HTML/', 'Lc/legend-clan-redesign/', 'ExampleScripts/agario-bots2/agario-bots-proxies/', 'apps/', 'discordBot/', 'temp/a.txt', 'server-side/socket-master/socket/server5.js', 'server-side/socket-master/socket/server13.js', '.agents/workflows/update-changelog.md'];
    let normalPaths = paths;
    const retirement = next.ownerRetirement;
    if (git(repo, ['rev-parse', base]).trim() === retirementBase && retirement && retirement.base === retirementBase) {
        const scope = git(repo, ['ls-tree', '-r', '--name-only', '-z', retirementBase]).split('\0').filter(p => requested.some(t => t.endsWith('/') ? p.startsWith(t) : p === t));
        const records = new Map(next.records.map(r => [r.oldPath, r]));
        if (scope.length === 118 && Array.isArray(retirement.paths) && retirement.paths.length === scope.length && scope.every(p => retirement.paths!.includes(p) && paths.includes(p) && records.get(p)?.ownerDirectedRetirement === true && records.get(p)?.approvedForDeletion === true && records.get(p)?.canonicalPath === null && records.get(p)?.verification?.external?.includes('No complete verification'))) {
            normalPaths = paths.filter(p => !scope.includes(p));
            console.warn('deletion-guard: 118 explicitly retired paths; external compatibility not certified');
        }
    }
    const errors = nextExpanded.problems.map(p => MAN + ': ' + p).concat(validate(normalPaths, before, after, prior.records, next.records, sitemap));
    for (const r of next.records) if (paths.includes(r.oldPath) && r.canonicalPath) {
        try { git(repo, ['cat-file', '-e', head + ':' + r.canonicalPath]); }
        catch (e) { errors.push(r.oldPath + ': missing canonical destination ' + r.canonicalPath); }
    }
    if (errors.length) { errors.forEach(e => console.error('FAIL ' + e)); process.exitCode = 1; return; }
    console.log('deletion-guard: ' + normalPaths.length + ' evidence-reviewed removals; ' + (paths.length - normalPaths.length) + ' explicit owner retirements; run integrity and affected runtime probes before deployment');
}
const api = { validate, protectedMatcher, removedPaths, sitemapPages, expandManifest, compactManifest, groupHash };
Object.assign(module.exports, api);
if (require.main === module) { try { main(); } catch (e: unknown) { console.error('FAIL deletion-guard: ' + (e instanceof Error ? e.message : String(e))); process.exitCode = 1; } }
export = api;
