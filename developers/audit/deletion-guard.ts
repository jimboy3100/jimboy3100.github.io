#!/usr/bin/env node
// Lightweight deletion/rename gate. Existing manifest records are grandfathered:
// only paths removed by this proposed diff require the new evidence schema.
// This is an evidence gate, not a proof that no external user exists.
// Every page of the sitemaps (at BASE and at HEAD) is protected too: a page dropped from
// sitemap.xml and deleted in the same push is refused, so retiring one takes two pushes.
'use strict';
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
interface ManifestDoc {
    ownerRetirement?: { base?: string; paths?: string[] };
    records: ManifestRecord[];
}

const REG = 'developers/audit/public-urls.json';
const MAN = 'developers/audit/manifest.json';
function removedPaths(repo: string, base: string, head: string): string[] {
    return git(repo, ['diff', '--name-only', '--diff-filter=D', '--no-renames', '-z', base, head, '--']).split('\0').filter(Boolean);
}
/* repository paths of the sitemap's <loc> pages on our own or mirror hosts ('/' and 'x/' are index.html pages) */
function sitemapPages(xml: string, doc: PublicUrlsDoc): string[] {
    const hosts = new Set([...(doc.hosts?.own || []), ...(doc.hosts?.mirror || [])].map(h => h.toLowerCase()));
    const out: string[] = [];
    for (const l of xml.match(/<loc>[^<]+<\/loc>/g) || []) {
        const u = /^(?:https?:)?\/\/([^/]+)(\/[^?#]*)?/i.exec(l.replace(/<\/?loc>/g, '').trim());
        if (!u || !hosts.has(u[1].toLowerCase())) continue;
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
        for (const k of ['internal', 'history', 'packages', 'dynamicPaths', 'savedData', 'runtime', 'publicUrl', 'rollback']) if (!useful(e[k])) reject('missing substantive evidence: ' + k);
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
function main(): void {
    const repo = path.resolve(__dirname, '..', '..');
    const base = process.argv[2], head = process.argv[3] || 'HEAD';
    if (!base || base.startsWith('-') || head.startsWith('-')) throw Error('usage: node developers/audit/deletion-guard.js BASE [HEAD]');
    const paths = removedPaths(repo, base, head);
    if (!paths.length) { console.log('deletion-guard: no removed or renamed paths'); return; }
    const read = <T>(rev: string, file: string): T => JSON.parse(git(repo, ['show', rev + ':' + file])) as T;
    const before = read<PublicUrlsDoc>(base, REG), after = read<PublicUrlsDoc>(head, REG);
    const prior = read<ManifestDoc>(base, MAN), next = read<ManifestDoc>(head, MAN);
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
    const errors = validate(normalPaths, before, after, prior.records, next.records, sitemap);
    for (const r of next.records) if (paths.includes(r.oldPath) && r.canonicalPath) {
        try { git(repo, ['cat-file', '-e', head + ':' + r.canonicalPath]); }
        catch (e) { errors.push(r.oldPath + ': missing canonical destination ' + r.canonicalPath); }
    }
    if (errors.length) { errors.forEach(e => console.error('FAIL ' + e)); process.exitCode = 1; return; }
    console.log('deletion-guard: ' + normalPaths.length + ' evidence-reviewed removals; ' + (paths.length - normalPaths.length) + ' explicit owner retirements; run integrity and affected runtime probes before deployment');
}
const api = { validate, protectedMatcher, removedPaths, sitemapPages };
Object.assign(module.exports, api);
if (require.main === module) { try { main(); } catch (e: unknown) { console.error('FAIL deletion-guard: ' + (e instanceof Error ? e.message : String(e))); process.exitCode = 1; } }
export = api;
