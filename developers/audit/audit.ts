#!/usr/bin/env node
// Repository audit: inventory, identical files, references, reachability from the supported entry
// points, references from the other repositories (Expanding Land, its help site, LegendWorld, Delta),
// references to missing files, and a class for EVERY tracked file:
//   ACTIVE         reached from an entry point (play.html, index.html, the sitemap pages, the userscript,
//                  the extension, LMexpress, LMmobile, the apps, knowledge/, public-urls.json)
//   COMPATIBILITY  kept for old installations / old links / other sites (public-urls.json, other repositories)
//   GENERATED      written by a build script (exceptions.json rules)
//   DEVELOPMENT    tests, tools, sources, repository notes (exceptions.json rules)
//   HISTORICAL     archived pages and snapshots, and files only they use
//   DUPLICATE      not used, and the same bytes are in a used file
//   UNKNOWN        not reached, but its name is written in a used file, in a comment, or it fits a
//                  dynamic path pattern: check by hand before deleting
//   UNREACHABLE    no reference of any kind found (still not enough on its own to delete: old
//                  installations and other sites may load it by URL)
// Output (ignored by git): developers/tests/out/audit/ summary.txt, classification.json/.csv,
// duplicates.json, reachability.json, references.json, missing.json, crossrepo.json, inventory.json,
// network.json (files the recorded headless runs loaded: network.js) and, with --perceptual, perceptual.json
// (pictures that look the same but differ in bytes: perceptual.js, headless Chrome when found).
// Usage: node developers/audit/audit.js [--out DIR] [--no-cross] [--top N] [--quiet] [--network DIR] [--perceptual]
//        node developers/audit/audit.js --ownership [--repo DIR]   only the Phase 0 ownership ledger
//        (developers/audit/ownership.json: class, owner and gates of every file under its scope; exit 1 on a problem)
'use strict';
import fs = require('fs');
import path = require('path');
import invMod = require('./inventory');
import R = require('./references');
import dupMod = require('./duplicates');
import reachMod = require('./reachability');
import netMod = require('./network');
const { inventory, textFiles, readTexts, requireCompleteTextScan, otherRepoTexts, globMatcher, readJson, git, ext } = invMod;
const { duplicateGroups, folderPairs } = dupMod;
const { reach, orphanGroups, chain, named, sourceOwners } = reachMod;
const { runtimeLoaded } = netMod;

interface DynamicBaseRule {
    from: string;
    prefix: string;
    narrowTo?: string;
}
interface AuditRule {
    glob?: string;
    path?: string;
    class: string;
    why: string;
}
interface MissingAllowedEntry {
    from: string;
    path?: string;
    paths?: string[];
}
interface ExceptionsConfig {
    dynamicBases?: DynamicBaseRule[];
    integrityIgnoreSources?: (string | { glob?: string; path?: string })[];
    historicalRoots?: { path?: string; glob?: string; why?: string }[];
    rules?: AuditRule[];
}
interface CrossRepoEntry {
    name: string;
    dir: string;
    present: boolean;
    error?: string;
    files?: number;
    commit?: string;
    dirty?: boolean;
    scan?: Map<string, ReturnType<typeof R.extract>>;
}
interface MissingRefRecord {
    from: string;
    line: number;
    kind: string;
    raw: string;
    path: string | undefined;
    actual: string | undefined;
    comment: boolean;
    ignored: boolean;
}
interface AuditContext {
    repo: string;
    inv: ReturnType<typeof inventory>;
    cfg: ReturnType<typeof R.loadConfig>;
    ex: ExceptionsConfig;
    readText: (rel: string) => string;
    scan: Map<string, ReturnType<typeof R.extract>>;
    textRels: string[];
    cross: CrossRepoEntry[];
    basesUnused: string[];
}
interface FileClassificationRecord {
    path: string;
    class: string;
    why: string;
    size: number;
    blob: string;
    from?: string[];
    externalUsers?: string[];
    duplicates?: string[];
    note?: string;
    runtimeRuns?: number;
}
interface ClassifyResult {
    files: FileClassificationRecord[];
    byPath: Map<string, FileClassificationRecord>;
    groups: ReturnType<typeof duplicateGroups>;
    A: ReturnType<typeof reach>;
    C: ReturnType<typeof reach>;
    H: ReturnType<typeof reach>;
    roots: Map<string, string>;
    compatRoots: Map<string, string>;
    histRoots: Map<string, string>;
    external: Map<string, string[]>;
    externalPatterns: { repo: string; from: string; line: number; prefix: string; suffix: string }[];
    orphans: ReturnType<typeof orphanGroups>;
    owners: ReturnType<typeof sourceOwners>;
    network?: ReturnType<typeof runtimeLoaded>;
}
type PerceptualMod = typeof import('./perceptual');

const CLASSES = ['ACTIVE', 'COMPATIBILITY', 'GENERATED', 'DEVELOPMENT', 'DUPLICATE', 'HISTORICAL', 'UNREACHABLE', 'UNKNOWN'];
/* SOURCE inheritance: the strongest class among the outputs of a source wins */
const SOURCE_RANK = ['ACTIVE', 'COMPATIBILITY', 'GENERATED', 'DEVELOPMENT', 'HISTORICAL'];

/* folder that holds the other repositories (next to the main checkout, also from a worktree) */
function reposBase(repo: string): string {
    if (process.env['LM_AUDIT_REPOS']) return path.resolve(process.env['LM_AUDIT_REPOS']);
    try {
        const common = git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
        return path.dirname(path.dirname(path.resolve(common)));
    } catch (e) { return path.dirname(repo); }
}

function load(repo: string, opts?: { cross?: boolean | undefined; cache?: boolean | undefined }): AuditContext {
    const o = opts || {};
    const resolvedRepo = path.resolve(repo);
    const inv = inventory(resolvedRepo);
    const cfg = R.loadConfig(resolvedRepo);
    const ex = readJson<ExceptionsConfig>(path.join(resolvedRepo, 'developers', 'audit', 'exceptions.json'));
    const textRels = textFiles(inv);
    const texts = readTexts(inv, textRels);
    requireCompleteTextScan(textRels, texts, 'local text inventory');
    const readText = (rel: string): string => {
        const hit = texts.get(rel);
        if (hit !== undefined) return hit;
        return fs.readFileSync(path.join(resolvedRepo, rel), 'utf8');
    };
    const scan = R.scanFiles(resolvedRepo, textRels, { cfg, inv }, readText);
    requireCompleteTextScan(textRels, scan, 'local reference scan');
    const ctx: AuditContext = { repo: resolvedRepo, inv, cfg, ex, readText, scan, textRels, cross: [], basesUnused: [] };
    ctx.basesUnused = narrowBases(scan, ex.dynamicBases);
    if (o.cross !== false) ctx.cross = loadCross(ctx);
    return ctx;
}

/* exceptions.json dynamicBases: a folder base the scan sees as 'dir/' + anything (var IMG = '.../LMexpress/assets/icons/')
   whose every use adds a known subfolder is narrowed to it (narrowTo), or dropped without narrowTo;
   returns the entries that matched nothing (stale) */
function narrowBases(scan: Map<string, ReturnType<typeof R.extract>>, list?: readonly DynamicBaseRule[]): string[] {
    const unused: string[] = [];
    for (const e of list || []) {
        const from = globMatcher([e.from]);
        let hit = 0;
        for (const [rel, r] of scan) {
            if (!from(rel)) continue;
            r.patterns = r.patterns.filter((pt) => {
                if (pt.prefix !== e.prefix || pt.suffix) return true;
                hit++;
                if (!e.narrowTo) return false;
                pt.prefix = e.narrowTo;
                return true;
            });
        }
        if (!hit) unused.push(e.from + ' ' + e.prefix);
    }
    return unused;
}

function loadCross(ctx: AuditContext): CrossRepoEntry[] {
    const base = reposBase(ctx.repo);
    const out: CrossRepoEntry[] = [];
    for (const r of ctx.cfg.pu.crossRepos || []) {
        let dir = path.resolve(base, r.path.replace(/^\.\.\//, ''));
        if (!fs.existsSync(path.join(dir, '.git')) && r.repository) {
            const alternate = path.join(base, r.repository.split('/').pop() || '');
            if (fs.existsSync(path.join(alternate, '.git'))) dir = alternate;
        }
        if (!fs.existsSync(path.join(dir, '.git')) || path.resolve(dir) === ctx.repo) { out.push({ name: r.name, dir, present: false }); continue; }
        let texts: Map<string, string> | null;
        try { texts = otherRepoTexts(dir); } catch (e: unknown) {
            out.push({ name: r.name, dir, present: false, error: String(e instanceof Error ? e.message : e) });
            continue;
        }
        if (!texts || !texts.size) {
            out.push({ name: r.name, dir, present: false, error: 'no readable text files' });
            continue;
        }
        let commit: string, dirty: boolean;
        try {
            commit = git(dir, ['rev-parse', 'HEAD']).trim();
            dirty = !!git(dir, ['status', '--porcelain=v1', '--untracked-files=all']).trim();
        } catch (e) {
            out.push({ name: r.name, dir, present: false, error: 'cannot verify checkout revision' });
            continue;
        }
        const scan = new Map<string, ReturnType<typeof R.extract>>();
        for (const [rel, t] of texts) {
            if (!/legendmod|jimboy/i.test(t)) continue;
            const res = R.extract(rel, t, { cfg: ctx.cfg, inv: ctx.inv, external: true });
            if (res.refs.length || res.patterns.length) scan.set(rel, res);
        }
        out.push({ name: r.name, dir, present: true, files: texts.size, commit, dirty, scan });
    }
    return out;
}

/* references (not in comments) to files that are not on the site; comments listed apart */
function missingRefs(ctx: AuditContext): MissingRefRecord[] {
    const ignore = globMatcher(ctx.ex.integrityIgnoreSources || []);
    const out: MissingRefRecord[] = [];
    const take = (from: string, r: ReturnType<typeof R.extract>['refs'][number], repoName?: string): void => {
        if (!r.strict || (r.status !== 'missing' && r.status !== 'case')) return;
        out.push({ from: repoName ? repoName + ':' + from : from, line: r.line, kind: r.kind, raw: r.raw, path: r.path,
            actual: r.actual, comment: !!r.comment, ignored: !repoName && !!ignore(from) });
    };
    for (const [from, res] of ctx.scan) for (const r of res.refs) take(from, r);
    for (const c of ctx.cross) if (c.present && c.scan) for (const [from, res] of c.scan) for (const r of res.refs) take(from, r, c.name);
    return out;
}

/* an allowed entry matches by source file (or glob) and missing site path; without 'paths' any path */
function allowedMatcher(list?: readonly MissingAllowedEntry[]) {
    const items = (list || []).map((e) => ({ e, from: globMatcher([e.from]), paths: e.paths || (e.path ? [e.path] : null), used: new Set<string>() }));
    return {
        items,
        find(m: { from: string; path?: string | undefined }) {
            for (const it of items) {
                if (!it.from(m.from)) continue;
                if (it.paths && (!m.path || it.paths.indexOf(m.path) < 0)) continue;
                if (m.path) it.used.add(m.path);
                return it.e;
            }
            return null;
        },
        /* allowed paths that are no longer missing (fixed: the entry can go) */
        stale() {
            const out: string[] = [];
            for (const it of items) {
                if (!it.paths) { if (!it.used.size) out.push(it.e.from); continue; }
                for (const p of it.paths) if (!it.used.has(p)) out.push(it.e.from + ' -> ' + p);
            }
            return out;
        }
    };
}

function classify(ctx: AuditContext): ClassifyResult {
    const { inv, scan, cfg, ex } = ctx;
    const sizeOf = (p: string): number => { const f = inv.byPath.get(p); return f ? f.size : 0; };
    const exp = (list?: readonly { path?: string; glob?: string; why?: string }[]): Map<string, string> => {
        const m = new Map<string, string>();
        for (const e of list || []) {
            const g = globMatcher([e.path || e.glob || '']);
            for (const p of inv.sorted) if (g(p) && !m.has(p)) m.set(p, e.why || '');
        }
        return m;
    };
    /* entry points */
    const roots = exp(cfg.pu.entryPoints);
    for (const sm of cfg.pu.sitemaps || []) {
        let xml = '';
        try { xml = ctx.readText(sm); } catch (e) { continue; }
        for (const l of xml.match(/<loc>[^<]+<\/loc>/g) || []) {
            const u = /^(?:https?:)?\/\/([^/]+)(\/[^?#]*)?/i.exec(l.replace(/<\/?loc>/g, '').trim());
            if (!u) continue;
            const c = R.classifyUrl(u[1]!, u[2], cfg);
            if (!c || c.kind !== 'url') continue;
            const res = R.resolvePath(c.path.replace(/^\/+/, ''), inv);
            if (res.status === 'ok' && !roots.has(res.path)) roots.set(res.path, 'page in ' + sm);
        }
    }
    const collection = globMatcher((cfg.pu.dataDrivenCollections || []).map((p) => ({ path: p, why: 'data-driven collection' })));
    const A = reach({ inv, scan, roots, collection, readText: ctx.readText });

    /* compatibility: public-urls.json and files other repositories use */
    const compatRoots = exp(cfg.pu.compatibility);
    for (const consumer of cfg.pu.externalConsumers || []) {
        for (const p of consumer.entryPaths || []) {
            if (inv.byPath.has(p) && !compatRoots.has(p)) compatRoots.set(p, 'external consumer: ' + consumer.id);
        }
    }
    const external = new Map<string, string[]>();
    const externalPatterns: { repo: string; from: string; line: number; prefix: string; suffix: string }[] = [];
    const seenPatterns = new Set<string>();
    for (const c of ctx.cross) {
        if (!c.present || !c.scan) continue;
        for (const [from, res] of c.scan) {
            for (const r of res.refs) {
                if (r.comment || r.status !== 'ok' || !r.target) continue;
                let list = external.get(r.target);
                if (!list) { list = []; external.set(r.target, list); }
                if (list.length < 8) list.push(c.name + ':' + from + ':' + r.line);
                if (!compatRoots.has(r.target)) compatRoots.set(r.target, 'used by ' + c.name + ' (' + from + ':' + r.line + ')');
            }
            for (const pt of res.patterns || []) {
                if (pt.comment || pt.how === 'mirror') continue;
                externalPatterns.push({ repo: c.name, from, line: pt.line, prefix: pt.prefix, suffix: pt.suffix });
                const key = JSON.stringify([pt.prefix, pt.suffix]);
                if (seenPatterns.has(key)) continue;
                seenPatterns.add(key);
                for (const p of inv.sorted) {
                    const prefix = R.decode(pt.prefix), suffix = R.decode(pt.suffix);
                    if (!(p.startsWith(pt.prefix) && p.endsWith(pt.suffix)) &&
                        !(p.startsWith(prefix) && p.endsWith(suffix))) continue;
                    if (!compatRoots.has(p)) compatRoots.set(p, 'possible external dynamic dependency: ' + c.name + ':' + from + ':' + pt.line);
                }
            }
        }
    }
    const C = reach({ inv, scan, roots: compatRoots, already: new Set(A.reached.keys()), tokens: A.tokens, allTokens: A.allTokens, collection, readText: ctx.readText });

    /* historical: archived pages, snapshots */
    const rule = globMatcher(ex.rules || []);
    let archived: Record<string, string> = {};
    try { archived = (readJson<{ archived?: Record<string, string> }>(path.join(ctx.repo, 'developers', 'i18n', 'scan-config.json')).archived) || {}; } catch (e) { archived = {}; }
    const histRoots = new Map<string, string>();
    Object.keys(archived).forEach((p) => histRoots.set(p, 'archived page (scan-config.json): ' + archived[p]));
    for (const [p, w] of exp(ex.historicalRoots)) histRoots.set(p, w);
    for (const p of inv.sorted) { const r = rule(p); if (r && r.class === 'HISTORICAL' && !histRoots.has(p)) histRoots.set(p, r.why); }
    const used = new Set([...A.reached.keys(), ...C.reached.keys()]);
    const H = reach({ inv, scan, roots: histRoots, already: used, tokens: new Set(), readText: ctx.readText });

    /* mentions in comments of active files */
    const commentMention = new Map<string, string>();
    for (const p of A.reached.keys()) {
        const res = scan.get(p);
        if (!res) continue;
        for (const r of res.refs) if (r.comment && r.target && !commentMention.has(r.target)) commentMention.set(r.target, p + ':' + r.line);
    }

    const groups = duplicateGroups(inv);
    const groupOf = new Map<string, number>();
    groups.forEach((g, i) => g.paths.forEach((p) => groupOf.set(p, i)));

    const files: FileClassificationRecord[] = [];
    const first = new Map<string, { cls: string | undefined; why: string | undefined; from: string[] | undefined; rule: AuditRule | null }>();
    for (const f of inv.files) {
        const p = f.path;
        const r = rule(p);
        let cls: string | undefined, why: string | undefined, from: string[] | undefined;
        if (r && (r.class === 'GENERATED' || r.class === 'DEVELOPMENT' || r.class === 'COMPATIBILITY')) { cls = r.class; why = r.why; }
        else if (A.reached.has(p)) { const i = A.reached.get(p)!; cls = 'ACTIVE'; why = i.kind === 'entry' ? 'entry point: ' + i.why : i.kind === 'dynamic' ? 'dynamic ' + i.pattern + (i.why ? ' (' + i.why + ')' : '') : i.kind; from = chain(A.reached, p); }
        else if (C.reached.has(p)) { const i = C.reached.get(p)!; cls = 'COMPATIBILITY'; why = i.kind === 'entry' ? i.why : 'used by a compatibility file (' + i.kind + ')'; from = chain(C.reached, p); }
        else if (H.reached.has(p)) { const i = H.reached.get(p)!; cls = 'HISTORICAL'; why = i.kind === 'entry' ? i.why : 'used only by historical files'; from = chain(H.reached, p); }
        first.set(p, { cls, why, from, rule: r });
    }
    /* SOURCE: a TypeScript source, a node project member or an inlined script takes the class of what it is
       built into (reachability.js sourceOwners); a page never fetches a .ts, so for one the inherited class
       replaces the reach result (no inherited class and no fallback: the second loop decides, and the summary
       lists it); a script output keeps a reach class other than HISTORICAL; a GENERATED, DEVELOPMENT or
       COMPATIBILITY rule still wins */
    const owners = sourceOwners(inv.sorted, ctx.readText);
    const inheritedCache = new Map<string, { cls: string; out: string } | null>();
    const strongest = (a: { cls: string; out: string } | null, b: { cls: string; out: string } | null): { cls: string; out: string } | null =>
        !a ? b : !b ? a : SOURCE_RANK.indexOf(b.cls) < SOURCE_RANK.indexOf(a.cls) ? b : a;
    const inherit = (p: string, seen: Set<string>): { cls: string; out: string } | null => {
        const hit = inheritedCache.get(p);
        if (hit !== undefined) return hit;
        const o = owners.get(p);
        if (!o || seen.has(p)) return null;
        seen.add(p);
        let best: { cls: string; out: string } | null = null;
        for (const out of o.outputs) {
            const own = first.get(out)?.cls;
            best = strongest(best, own && SOURCE_RANK.indexOf(own) >= 0 ? { cls: own, out } : null);
            const up = inherit(out, seen);
            best = strongest(best, up ? { cls: up.cls, out } : null);
        }
        inheritedCache.set(p, best);
        return best;
    };
    const sourceClass = new Map<string, { cls: string | undefined; why: string | undefined; from: string[] | undefined }>();
    for (const [p, o] of owners) {
        const c = first.get(p);
        if (!c || (c.rule && (c.rule.class === 'GENERATED' || c.rule.class === 'DEVELOPMENT' || c.rule.class === 'COMPATIBILITY'))) continue;
        const isSource = /\.[cm]?ts$/.test(p);
        if (!isSource && c.cls && c.cls !== 'HISTORICAL') continue;
        const got = inherit(p, new Set());
        if (got) sourceClass.set(p, { cls: got.cls, why: 'SOURCE of ' + got.out + ' (' + o.via + ')', from: [got.out, p] });
        else if (o.fallback) sourceClass.set(p, { cls: o.fallback, why: 'SOURCE (' + o.via + '; not served)', from: undefined });
        else if (isSource) sourceClass.set(p, { cls: undefined, why: undefined, from: undefined });
    }
    for (const [p, s] of sourceClass) {
        const c = first.get(p);
        if (c) first.set(p, { cls: s.cls, why: s.why, from: s.from, rule: c.rule });
    }
    /* duplicates and unknowns need the classes above */
    const usedClass = (q: string): boolean => { const c = first.get(q); return !!(c && (c.cls === 'ACTIVE' || c.cls === 'COMPATIBILITY' || c.cls === 'GENERATED')); };
    for (const f of inv.files) {
        const p = f.path;
        const c = first.get(p)!;
        let { cls, why, from } = c;
        if (!cls) {
            const gi = groupOf.get(p);
            const partner = gi === undefined ? null : groups[gi]!.paths.find((q) => q !== p && usedClass(q));
            if (partner) { cls = 'DUPLICATE'; why = 'same bytes as ' + partner; }
            else if (A.candidates.has(p)) { const k = A.candidates.get(p)!; cls = 'UNKNOWN'; why = 'fits the dynamic path ' + k.pattern + ' of ' + k.from + ':' + k.line + ', name not found'; }
            else if (commentMention.has(p)) { cls = 'UNKNOWN'; why = 'only in a comment of ' + commentMention.get(p); }
            else if (named(p, A.allTokens)) { cls = 'UNKNOWN'; why = 'its name is written in an active file'; }
            else { cls = 'UNREACHABLE'; why = 'no reference found'; }
        }
        const rec: FileClassificationRecord = { path: p, class: cls, why: why || '', size: f.size, blob: f.blob };
        if (from && from.length > 1) rec.from = from;
        const ext = external.get(p);
        if (ext) rec.externalUsers = ext;
        const gi = groupOf.get(p);
        if (gi !== undefined) rec.duplicates = groups[gi]!.paths.filter((q) => q !== p).slice(0, 10);
        if (c.rule && c.rule.class === 'HISTORICAL' && cls === 'ACTIVE') rec.note = 'listed as historical in exceptions.json but an active file uses it';
        if (archived[p] && cls === 'ACTIVE') rec.note = 'archived in scan-config.json but an active file uses it';
        files.push(rec);
    }
    const byPath = new Map(files.map((x) => [x.path, x]));
    const orphans = orphanGroups(files.filter((x) => x.class === 'UNREACHABLE' || x.class === 'UNKNOWN' || x.class === 'HISTORICAL' || x.class === 'DUPLICATE').map((x) => x.path), scan, sizeOf);
    return { files, byPath, groups, A, C, H, roots, compatRoots, histRoots, external, externalPatterns, orphans, owners };
}

function mib(n: number): string { return (n / 1048576).toFixed(2) + ' MiB'; }

function summarize(ctx: AuditContext, res: ClassifyResult, missing: readonly MissingRefRecord[], top: number): { text: string; totals: Record<string, { files: number; bytes: number }> } {
    const lines: string[] = [];
    const totals: Record<string, { files: number; bytes: number }> = {};
    CLASSES.forEach((c) => { totals[c] = { files: 0, bytes: 0 }; });
    for (const f of res.files) { totals[f.class]!.files++; totals[f.class]!.bytes += f.size; }
    const all = res.files.reduce((a, f) => a + f.size, 0);
    lines.push('Legend Mod repository audit');
    lines.push(res.files.length + ' tracked files, ' + mib(all));
    lines.push('');
    lines.push('Classes');
    CLASSES.forEach((c) => lines.push('  ' + c.padEnd(14) + String(totals[c]!.files).padStart(6) + ' files ' + mib(totals[c]!.bytes).padStart(12)));
    lines.push('');
    const waste = res.groups.reduce((a, g) => a + g.redundant, 0);
    lines.push('Identical files: ' + res.groups.length + ' groups, ' + res.groups.reduce((a, g) => a + g.count - 1, 0) + ' extra copies, ' + mib(waste));
    lines.push('Folder pairs holding the same files:');
    folderPairs(res.groups).slice(0, 12).forEach((p) => lines.push('  ' + p.pair.padEnd(48) + String(p.count).padStart(6) + ' ' + mib(p.bytes).padStart(12)));
    lines.push('');
    const cls = (p: string): string => res.byPath.get(p)!.class;
    lines.push('Top candidate groups by size (identical files, at least one copy not used):');
    res.groups.filter((g) => g.paths.some((p) => cls(p) !== 'ACTIVE' && cls(p) !== 'GENERATED')).slice(0, top).forEach((g) => {
        lines.push('  ' + mib(g.redundant).padStart(10) + '  ' + g.paths.map((p) => p + ' [' + cls(p) + ']').join('  =  '));
    });
    lines.push('');
    lines.push('Top identical groups where every copy is used (need an address migration first):');
    res.groups.filter((g) => g.paths.every((p) => cls(p) === 'ACTIVE' || cls(p) === 'GENERATED')).slice(0, Math.min(top, 10)).forEach((g) => {
        lines.push('  ' + mib(g.redundant).padStart(10) + '  ' + g.paths.join('  =  '));
    });
    lines.push('');
    lines.push('Groups of files that only reference each other (not reached from any entry point):');
    res.orphans.slice(0, top).forEach((g) => lines.push('  ' + mib(g.size).padStart(10) + '  ' + g.files.length + ' files: ' + g.files.slice(0, 6).join(', ') + (g.files.length > 6 ? ', ...' : '')));
    lines.push('');
    const unusedOutput = [...res.owners].filter(([p]) => { const c = res.byPath.get(p)?.class; return c === 'UNKNOWN' || c === 'UNREACHABLE'; });
    lines.push('TypeScript sources whose output is not used: ' + unusedOutput.length);
    unusedOutput.slice(0, top).forEach(([p, o]) => lines.push('  ' + p + ' -> ' + o.outputs.map((q) => q + ' [' + (res.byPath.get(q)?.class ?? 'missing') + ']').join(', ')));
    lines.push('');
    const byDir: Record<string, { k: string; files: number; bytes: number }> = {};
    for (const f of res.files) {
        if (f.class !== 'UNREACHABLE' && f.class !== 'UNKNOWN' && f.class !== 'DUPLICATE' && f.class !== 'HISTORICAL') continue;
        const d = f.path.indexOf('/') < 0 ? '.' : f.path.slice(0, f.path.indexOf('/'));
        const k = d + ' ' + f.class;
        if (!byDir[k]) byDir[k] = { k, files: 0, bytes: 0 };
        byDir[k].files++; byDir[k].bytes += f.size;
    }
    lines.push('Not used, by top folder:');
    Object.values(byDir).sort((a, b) => b.bytes - a.bytes).slice(0, 30).forEach((x) => lines.push('  ' + x.k.padEnd(36) + String(x.files).padStart(6) + ' ' + mib(x.bytes).padStart(12)));
    lines.push('');
    const live = missing.filter((m) => !m.comment && !m.ignored);
    lines.push('References to missing files: ' + live.length + ' (+' + missing.filter((m) => m.comment).length + ' in comments, ' + missing.filter((m) => m.ignored && !m.comment).length + ' in ignored sources)');
    live.slice(0, top).forEach((m) => lines.push('  ' + m.from + ':' + m.line + '  ' + m.raw + (m.actual ? '  (case differs: ' + m.actual + ')' : '')));
    lines.push('');
    lines.push('Other repositories:');
    for (const c of ctx.cross) lines.push('  ' + c.name.padEnd(18) + (c.present && c.scan ? c.files + ' text files, ' + c.scan.size + ' reference Legend Mod' : 'not found at ' + c.dir));
    lines.push('  ' + res.external.size + ' Legend Mod files are used by other repositories');
    lines.push('  ' + res.externalPatterns.length + ' external dynamic path patterns (matching paths retained as compatibility)');
    const incomplete = (ctx.cfg.pu.crossRepos || []).filter(r => !ctx.cross.some(c => c.name === r.name && c.present));
    if (incomplete.length) lines.push('  INCOMPLETE: ' + incomplete.map(r => r.name).join(', ') + '; no deletion approval from this audit');
    for (const c of ctx.cfg.pu.externalConsumers || []) lines.push('  External consumer ' + c.id + ': ' + c.status);
    lines.push('  External site/DNS/installed-package coverage requires separate evidence; absence of a match is not approval.');
    if (res.network) {
        lines.push('');
        const odd = res.files.filter((f) => f.runtimeRuns && f.class !== 'ACTIVE' && f.class !== 'GENERATED' && f.class !== 'DEVELOPMENT');
        lines.push('Runtime network recording: ' + res.network.runs + ' recorded headless runs loaded ' + res.network.paths.size + ' repository files' +
            (res.network.runs ? '; loaded at run time but not reached by the static scan: ' + odd.length : ' (none recorded: run developers/tests/run.js or smoke.js first)'));
        odd.slice(0, top).forEach((f) => lines.push('  ' + f.path + ' [' + f.class + '] loaded in ' + f.runtimeRuns + ' runs'));
    }
    const conflicts = res.files.filter((f) => f.note);
    if (conflicts.length) {
        lines.push('');
        lines.push('Archived / historical but still used:');
        conflicts.forEach((f) => lines.push('  ' + f.path + ' <- ' + (f.from ? f.from.slice(-2, -1)[0] : '?') + '  (' + f.note + ')'));
    }
    return { text: lines.join('\n') + '\n', totals };
}

function main(argv?: string[]): { ctx: AuditContext; res: ClassifyResult; missing: MissingRefRecord[] } {
    const args = argv || process.argv.slice(2);
    const opt = (n: string, d: string): string => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d; };
    const repo = path.resolve(opt('--repo', path.join(__dirname, '..', '..')));
    const out = path.resolve(opt('--out', path.join(repo, 'developers', 'tests', 'out', 'audit')));
    const top = +opt('--top', '25');
    const t0 = Date.now();
    const ctx = load(repo, { cache: true, cross: args.indexOf('--no-cross') < 0 });
    const missing = missingRefs(ctx);
    const res = classify(ctx);
    /* runtime evidence: what the recorded headless page loads asked for */
    res.network = runtimeLoaded(path.resolve(opt('--network', path.join(repo, 'developers', 'tests', 'out'))));
    for (const f of res.files) { const rt = res.network.paths.get(f.path); if (rt !== undefined) f.runtimeRuns = rt; }
    const sum = summarize(ctx, res, missing, top);
    fs.mkdirSync(out, { recursive: true });
    const w = (name: string, data: unknown): void => fs.writeFileSync(path.join(out, name), typeof data === 'string' ? data : JSON.stringify(data, null, 1));
    w('summary.txt', sum.text);
    w('classification.json', { generated: new Date().toISOString(), totals: sum.totals, files: res.files });
    w('classification.csv', 'path,class,size,why\n' + res.files.map((f) => [f.path, f.class, f.size, f.why].map((v) => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n') + '\n');
    w('inventory.json', ctx.inv.files.map((f) => ({ path: f.path, size: f.size, blob: f.blob, ext: f.ext })));
    w('duplicates.json', { groups: res.groups.map((g) => Object.assign({}, g, { classes: g.paths.map((p) => res.byPath.get(p)!.class) })), folderPairs: folderPairs(res.groups) });
    const obj = <V>(m: Map<string, V>): Record<string, V> => { const o: Record<string, V> = {}; for (const [k, v] of m) o[k] = v; return o; };
    w('reachability.json', { entryPoints: obj(res.roots), compatibilityRoots: obj(res.compatRoots), historicalRoots: obj(res.histRoots),
        active: obj(res.A.reached), compatibility: obj(res.C.reached), historical: obj(res.H.reached), dynamicCandidates: obj(res.A.candidates), orphanGroups: res.orphans });
    const refs: Record<string, { refs: unknown[]; patterns: unknown[] }> = {};
    for (const [rel, r] of ctx.scan) {
        const list = r.refs.filter((x) => x.status !== 'unresolved').map((x) => ({ line: x.line, kind: x.kind, raw: x.raw, status: x.status, target: x.target, comment: x.comment || undefined }));
        if (list.length || r.patterns.length) refs[rel] = { refs: list, patterns: r.patterns.map((p) => ({ line: p.line, prefix: p.prefix, suffix: p.suffix, how: p.how, comment: p.comment || undefined })) };
    }
    w('references.json', refs);
    w('missing.json', missing);
    w('external-coverage.json', { repositories: (ctx.cfg.pu.crossRepos || []).map(r => {
        const c = ctx.cross.find(x => x.name === r.name);
        return { name: r.name, scanned: !!(c && c.present), files: c && c.files, commit: c && c.commit, dirty: c && c.dirty, error: c && c.error };
    }), consumers: ctx.cfg.pu.externalConsumers || [], services: ctx.cfg.pu.serviceOrigins || [],
        dynamicPatterns: res.externalPatterns, deletionApproval: false,
        reason: 'Audit evidence only; external sites, history and distributed packages require separate verification' });
    w('network.json', { runs: res.network.runs, loaded: obj(res.network.paths) });
    w('crossrepo.json', ctx.cross.map((c) => ({ name: c.name, dir: c.dir, present: c.present, files: c.files, commit: c.commit, dirty: c.dirty,
        references: c.present && c.scan ? Array.from(c.scan).map(([f, r]) => ({ file: f, refs: r.refs.map((x) => ({ line: x.line, kind: x.kind, raw: x.raw, status: x.status, target: x.target, comment: x.comment || undefined })) })) : [] })));
    if (args.indexOf('--quiet') < 0) process.stdout.write(sum.text);
    console.log('written to ' + out + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    return { ctx, res, missing };
}

/* ---- Phase 0 ownership ledger (developers/audit/ownership.json, developers/ENGINEERING-MODERNISATION.md):
 * the reviewed class, owner and gate status of every file under its scope, checked against the tree and the
 * existing evidence (typescript.sources.json, the tsconfig projects, generated.json, vendor.json, features.json).
 * Reads JSON and the file list only, so it runs in a second. ---- */
interface OwnershipGate {
    status: string;
    evidence?: string[];
    phase?: number;
    why?: string;
}
interface OwnershipOwner {
    layer?: string;
    cite?: string;
    doc?: string;
    outstanding?: string;
}
interface OwnershipRecord {
    glob?: string;
    path?: string;
    profiles: Record<string, string>;
    owner: OwnershipOwner;
    why: string;
    gates?: Record<string, OwnershipGate>;
}
interface OwnershipLedger {
    classes: Record<string, string>;
    gates: string[];
    profiles: Record<string, { class: string; gates: Record<string, OwnershipGate> }>;
    scope: string[];
    records: OwnershipRecord[];
}
interface OwnershipEvidence {
    tsSources: ReadonlyMap<string, string>;
    tsOutputs: ReadonlyMap<string, string>;
    tsconfigs: ReadonlyMap<string, { strict: boolean; files: ReadonlySet<string> }>;
    generated: ReadonlyMap<string, (p: string) => unknown>;
    generatorInputs: ReadonlyMap<string, (p: string) => unknown>;
    vendor: ReadonlySet<string>;
    vendorNotices: ReadonlySet<string>;
    /* the hash ledger path of developers/tools/build-typescript.js when that ledger parses, else null */
    hashLedger: string | null;
    /* a feature with node tests: its paths, and for each test it names the runtime files that may hold it (#253 A7-02: the evidence holds only while every named test exists) */
    features: ReadonlyArray<{ match: (p: string) => unknown; tests: ReadonlyArray<readonly string[]> }>;
    architecture: string;
    docText: (p: string) => string | null;
}
interface OwnershipFile {
    path: string;
    record: number;
    class: string;
    ownerKnown: boolean;
    gates: Record<string, string>;
}
interface OwnershipReport {
    files: OwnershipFile[];
    problems: string[];
    outside: number;
}
const OWNERSHIP_STATUS = ['pass', 'derived', 'outstanding', 'n/a'];

function ownershipEvidenceHolds(kind: string, p: string, exist: ReadonlySet<string>, ev: OwnershipEvidence): boolean | null {
    /* a|b: either evidence (the Node projects share one profile: tsconfig:node|tsconfig:tests) */
    if (kind.indexOf('|') >= 0) {
        const r = kind.split('|').map((k) => ownershipEvidenceHolds(k, p, exist, ev));
        return r.some((x) => x === true) ? true : r.every((x) => x === null) ? null : false;
    }
    const sibling = /\.ts$/.test(p) ? p.slice(0, -3) + '.js' : /\.js$/.test(p) ? p.slice(0, -3) + '.ts' : p;
    if (kind === 'ts-source') { const o = ev.tsSources.get(p); return o !== undefined && exist.has(o); }
    if (kind === 'ts-output') { const s = ev.tsOutputs.get(p); return s !== undefined && exist.has(s); }
    if (kind === 'vendor') return ev.vendor.has(p);
    if (kind === 'vendor-notice') return ev.vendorNotices.has(p);
    if (kind === 'hash-ledger') return ev.hashLedger !== null && p === ev.hashLedger;
    if (kind === 'feature-tests') return ev.features.some((f) => (!!f.match(p) || !!f.match(sibling)) && f.tests.every((alts) => alts.some((r) => exist.has(r))));
    if (kind.startsWith('tsconfig:')) {
        const c = ev.tsconfigs.get(kind.slice(9));
        return c ? c.strict && c.files.has(p) : null;
    }
    if (kind.startsWith('generated:')) {
        const g = ev.generated.get(kind.slice(10));
        return g ? !!g(p) : null;
    }
    if (kind.startsWith('generator-input:')) {
        const g = ev.generatorInputs.get(kind.slice(16));
        return g ? !!g(p) : null;
    }
    return null;
}

/* files: every existing path of the tree (tracked or new); pure, so a test can add or drop a path */
function checkOwnership(files: readonly string[], ledger: OwnershipLedger, ev: OwnershipEvidence): OwnershipReport {
    const problems: string[] = [];
    const exist = new Set(files);
    const gateNames = ledger.gates || [];
    const arch = ev.architecture.split('\n');
    /* the profiles: every gate exactly once, a known status with its reason */
    const gateProblem = (g: OwnershipGate | undefined, where: string): void => {
        if (!g || OWNERSHIP_STATUS.indexOf(g.status) < 0) { problems.push(where + ': status must be one of ' + OWNERSHIP_STATUS.join(', ')); return; }
        if ((g.status === 'pass' || g.status === 'derived') && !(Array.isArray(g.evidence) && g.evidence.length)) problems.push(where + ': ' + g.status + ' needs evidence');
        if ((g.status === 'outstanding' || g.status === 'derived') && !(Number.isInteger(g.phase) && (g.phase as number) >= 0 && (g.phase as number) <= 9)) problems.push(where + ': ' + g.status + ' needs the programme phase (0-9)');
        if (g.status !== 'pass' && !(typeof g.why === 'string' && g.why.trim())) problems.push(where + ': ' + g.status + ' needs a why');
    };
    for (const [name, prof] of Object.entries(ledger.profiles || {})) {
        if (!Object.prototype.hasOwnProperty.call(ledger.classes || {}, prof.class)) problems.push('profile ' + name + ': unknown class ' + prof.class);
        for (const g of gateNames) gateProblem(prof.gates && prof.gates[g], 'profile ' + name + ' gate ' + g);
        for (const g of Object.keys(prof.gates || {})) if (gateNames.indexOf(g) < 0) problems.push('profile ' + name + ': unknown gate ' + g);
    }
    const inScope = globMatcher(ledger.scope || []);
    const matchers = (ledger.records || []).map((r) => globMatcher([r.path || r.glob || '']));
    const hits = (ledger.records || []).map(() => 0);
    ledger.records.forEach((r) => {
        const id = 'record ' + (r.path || r.glob);
        if (!r.path === !r.glob) problems.push(id + ': give a glob or a path');
        if (!(typeof r.why === 'string' && r.why.trim())) problems.push(id + ': needs a why');
        const o = r.owner || {};
        if (o.outstanding !== undefined) {
            /* an owner not yet established: the reason is required, and no owner may be claimed with it */
            if (!(typeof o.outstanding === 'string' && o.outstanding.trim()) || o.doc || o.layer) problems.push(id + ': an outstanding owner needs a why and no doc or layer');
        } else if (!o.doc && !o.layer) problems.push(id + ': needs an owner (layer or doc, or outstanding with a why)');
        if (o.doc && !exist.has(o.doc)) problems.push(id + ': owner doc ' + o.doc + ' is not in the tree');
        if (o.layer) {
            const row = arch.find((l) => l.startsWith('| ' + o.layer + ' |'));
            if (!row) problems.push(id + ': ARCHITECTURE.md has no layer row ' + o.layer);
            else if (!o.cite || row.indexOf('`' + o.cite + '`') < 0) problems.push(id + ': the ARCHITECTURE.md ' + o.layer + ' row does not name `' + o.cite + '`');
        } else if (o.cite && o.doc && exist.has(o.doc) && (ev.docText(o.doc) || '').indexOf('`' + o.cite + '`') < 0) {
            problems.push(id + ': owner doc ' + o.doc + ' does not name `' + o.cite + '`');
        }
        for (const p of Object.values(r.profiles || {})) if (!ledger.profiles[p]) problems.push(id + ': unknown profile ' + p);
        for (const [g, gate] of Object.entries(r.gates || {})) {
            if (gateNames.indexOf(g) < 0) problems.push(id + ': unknown gate ' + g);
            gateProblem(gate, id + ' gate ' + g);
        }
    });
    /* every file under scope: one record, a profile for its extension, the evidence of its gates */
    const out: OwnershipFile[] = [];
    const failed = new Map<string, string[]>();
    let outside = 0;
    for (const p of [...files].sort()) {
        if (!inScope(p)) { outside++; continue; }
        const i = matchers.findIndex((m) => !!m(p));
        if (i < 0) { problems.push('unclassified file under scope: ' + p + ' (add a record to developers/audit/ownership.json)'); continue; }
        hits[i]!++;
        const r = ledger.records[i]!;
        const pname = (r.profiles || {})[ext(p)];
        const prof = pname ? ledger.profiles[pname] : undefined;
        if (!prof) { problems.push(p + ': record ' + (r.path || r.glob) + ' has no profile for .' + ext(p)); continue; }
        const gates: Record<string, string> = {};
        for (const g of gateNames) {
            const gate = (r.gates && r.gates[g]) || (prof.gates && prof.gates[g]);
            if (!gate) continue;
            let status = gate.status;
            if (status === 'pass' || status === 'derived') {
                const bad = (gate.evidence || []).filter((k) => ownershipEvidenceHolds(k, p, exist, ev) !== true);
                if (bad.length && status === 'pass') {
                    const key = (r.path || r.glob) + ' gate ' + g + ' evidence ' + bad.join('+');
                    if (!failed.has(key)) failed.set(key, []);
                    (failed.get(key) as string[]).push(p);
                }
                if (status === 'derived') status = bad.length ? 'outstanding' : 'pass';
                else if (bad.length) status = 'outstanding';
            }
            gates[g] = status;
        }
        out.push({ path: p, record: i, class: prof.class, ownerKnown: !(r.owner && r.owner.outstanding !== undefined), gates });
    }
    for (const [key, list] of failed) problems.push(key + ' does not hold for ' + list.length + ' file(s): ' + list.slice(0, 5).join(', ') + (list.length > 5 ? ', ...' : ''));
    ledger.records.forEach((r, i) => { if (!hits[i]) problems.push('record ' + (r.path || r.glob) + ' matches no file under scope (removed or moved: update developers/audit/ownership.json)'); });
    return { files: out, problems, outside };
}

function loadOwnership(repo: string, files?: readonly string[]): { ledger: OwnershipLedger; ev: OwnershipEvidence; files: string[] } {
    const dev = (rel: string): string => path.join(repo, 'developers', rel);
    const ledger = readJson<OwnershipLedger>(dev('audit/ownership.json'));
    const ts = readJson<{ sources: { source: string; output: string }[] }>(dev('typescript.sources.json')).sources;
    const tsconfigs = new Map<string, { strict: boolean; files: ReadonlySet<string> }>();
    for (const f of fs.readdirSync(path.join(repo, 'developers'))) {
        const m = /^tsconfig\.([\w-]+)\.json$/.exec(f);
        if (!m) continue;
        const c = readJson<{ compilerOptions?: { strict?: boolean; allowJs?: boolean }; files?: string[] }>(dev(f));
        const co = c.compilerOptions || {};
        /* a .d.ts the project names by a /// <reference path> (lm-globals.d.ts names one per domain) is in its program too */
        const listed = new Set((c.files || []).map((x) => path.posix.normalize('developers/' + x)));
        for (const f of listed) {
            if (!/\.d\.ts$/.test(f)) continue;
            let text = '';
            try { text = fs.readFileSync(path.join(repo, f), 'utf8'); } catch (e) { continue; }
            for (const r of text.matchAll(/^\/\/\/\s*<reference\s+path="([^"]+)"/gm)) listed.add(path.posix.join(path.posix.dirname(f), r[1]!));
        }
        tsconfigs.set(m[1]!, { strict: co.strict === true && co.allowJs !== true, files: listed });
    }
    const gen = readJson<{ generators: { id: string; outputs?: string[]; edits?: string[]; inputs?: string[] }[] }>(dev('tests/fixtures/generated.json')).generators;
    const feats = readJson<{ features: Record<string, { paths?: string[]; tests?: string[] }> }>(dev('tests/fixtures/features.json')).features;
    const vendor = readJson<{ files: { path: string; notice?: string }[] }>(dev('audit/vendor.json')).files;
    /* the hash ledger: both TypeScript builders write it as a product (their --check compares it) and
     * developers/tests/generated.js verifies every row on each run; an unreadable ledger is no evidence */
    let hashLedger: string | null = null;
    try {
        const b = require(dev('tools/build-typescript.js')) as { LEDGER: string; readLedger(root?: string): unknown[] };
        b.readLedger(repo);
        hashLedger = b.LEDGER;
    } catch (e) { hashLedger = null; }
    const ev: OwnershipEvidence = {
        tsSources: new Map(ts.map((s) => [s.source, s.output])),
        tsOutputs: new Map(ts.map((s) => [s.output, s.source])),
        tsconfigs,
        /* outputs, and the files whose generated regions it edits: its --check compares both */
        generated: new Map(gen.map((g) => [g.id, globMatcher([...(g.outputs || []), ...(g.edits || [])])])),
        /* a declared input: its --check rebuilds the outputs from it */
        generatorInputs: new Map(gen.map((g) => [g.id, globMatcher(g.inputs || [])])),
        vendor: new Set(vendor.map((f) => f.path)),
        vendorNotices: new Set(vendor.map((f) => f.notice || '').filter((n) => /^[\w.-]+(\/[\w.-]+)+$/.test(n))),
        hashLedger,
        /* a test name of features.json is the file name without extension under developers/tests (tools/typecheck: under developers) */
        features: Object.values(feats).filter((f) => (f.tests || []).length).map((f) => ({
            match: globMatcher(f.paths || []),
            tests: (f.tests || []).map((t) => ['developers/tests/' + t + '.js', 'developers/tests/' + t + '.cjs', 'developers/' + t + '.js'])
        })),
        architecture: fs.readFileSync(path.join(repo, 'ARCHITECTURE.md'), 'utf8').replace(/\r\n/g, '\n'),
        docText: (p: string) => { try { return fs.readFileSync(path.join(repo, p), 'utf8'); } catch (e) { return null; } }
    };
    return { ledger, ev, files: files ? [...files] : inventory(repo, { sizes: false }).sorted };
}

function ownershipSummary(rep: OwnershipReport, ledger: OwnershipLedger): string {
    const lines = ['ownership ledger (developers/audit/ownership.json): ' + rep.files.length + ' files under scope classified, ' +
        rep.outside + ' outside scope (not reviewed yet), ' + rep.files.filter((f) => !f.ownerKnown).length +
        ' with the owner still outstanding, ' + rep.problems.length + ' problem(s)'];
    const count = (key: (f: OwnershipFile) => string): string[] => {
        const m = new Map<string, number>();
        for (const f of rep.files) m.set(key(f), (m.get(key(f)) || 0) + 1);
        return [...m].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, n]) => '  ' + n + '  ' + k);
    };
    lines.push('by class:', ...count((f) => f.class));
    lines.push('by area and class:', ...count((f) => path.posix.dirname(f.path).split('/').slice(0, f.path.startsWith('LMexpress/engine/core/') ? 4 : 3).join('/') + '  ' + f.class));
    lines.push('gates (pass / outstanding / n/a):');
    for (const g of ledger.gates) {
        const n: Record<string, number> = { pass: 0, outstanding: 0, 'n/a': 0 };
        for (const f of rep.files) if (f.gates[g]) n[f.gates[g]] = (n[f.gates[g]] || 0) + 1;
        lines.push('  ' + g + ': ' + n['pass'] + ' / ' + n['outstanding'] + ' / ' + n['n/a']);
    }
    for (const p of rep.problems) lines.push('PROBLEM ' + p);
    return lines.join('\n') + '\n';
}

const api = { load, loadCross, narrowBases, missingRefs, allowedMatcher, classify, summarize, main, CLASSES, reposBase, checkOwnership, loadOwnership, ownershipSummary };
Object.assign(module.exports, api);

if (require.main === module && process.argv.indexOf('--ownership') >= 0) {
    const ri = process.argv.indexOf('--repo');
    const o = loadOwnership(path.resolve(ri >= 0 ? process.argv[ri + 1]! : path.join(__dirname, '..', '..')));
    const rep = checkOwnership(o.files, o.ledger, o.ev);
    process.stdout.write(ownershipSummary(rep, o.ledger));
    if (rep.problems.length) process.exitCode = 1;
} else if (require.main === module) {
    const argv = process.argv.slice(2);
    const r = main(argv);
    if (argv.indexOf('--perceptual') >= 0) {
        const oi = argv.indexOf('--out');
        const out = path.resolve(oi >= 0 ? argv[oi + 1]! : path.join(r.ctx.repo, 'developers', 'tests', 'out', 'audit'));
        const cls = (p: string): string | undefined => (r.res.byPath.get(p) || {}).class;
        (require('./perceptual') as PerceptualMod).perceptualGroups(r.ctx.inv, r.ctx.repo).then((pg) => {
            pg.groups.forEach((g) => { g.classes = g.paths.map(cls); });
            fs.writeFileSync(path.join(out, 'perceptual.json'), JSON.stringify(pg, null, 1));
            console.log('perceptual duplicates: ' + pg.groups.length + ' groups (' + pg.hashed + ' pictures hashed by ' + pg.decoder + ', ' + pg.skipped.notDecoded + ' not decoded), perceptual.json written');
        });
    }
}
export = api;
