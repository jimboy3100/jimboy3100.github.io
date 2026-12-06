#!/usr/bin/env node
'use strict';
// Repository-wide engineering migration inventory; read-only. Uses the existing inventory and i18n build owners.
// Executable HTML sites (developers/audit/html-execution.ts) are listed per page with offsets and sha256:
// an inline script is generated only where it is the exact body of a registered inline region whose page
// the classic composer reproduces from classic outputs that a same-snapshot build-typescript.js --check
// verified (--verify-generated); a site review matches page blob, kind, start, end and sha256 exactly.
// Usage: node developers/tools/engineering-coverage.cjs [--json] [--require-reviewed] [--verify-generated]
import cp = require('node:child_process');
import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');
import inv = require('../audit/inventory');
import languageBuild = require('../i18n/build');
import classic = require('./build-typescript');
import htmlExecution = require('../audit/html-execution');

type Mapping = { source: string; output: string };
type Project = { id: string; config: string };
type Generator = { id: string; inputs: string[]; outputs: string[] };
type ReviewKind = 'vendor' | 'external-compatibility' | 'historical' | 'data-or-asset' | 'other-language';
type Review = { path: string; blob: string; kind: ReviewKind; owner: string; reason: string; evidence: string };
type Kind = 'registered-ts' | 'registered-generated-js' | 'checked-node-ts' |
    'checked-node-output' | 'checked-template-ts' |
    'generated-template-ts' | 'generated-artifact' | 'declaration' |
    'reviewed-policy' | 'reviewed-exclusion' | 'unclassified-js-review' |
    'unregistered-ts-review' | 'other-file-review';

interface Row {
    path: string;
    kind: Kind;
    owner: string | null;
    source: string | null;
    explicitTypecheckRoot: boolean;
    typecheckProjects: string[];
    review: Review | null;
    /* registered classic sources only: the per-file gates (fileGates) */
    gates?: FileGates;
}
interface Ownership {
    kind: Kind;
    owner: string;
    source: string | null;
}
interface CheckedRoot {
    project: string;
    path: string;
}
interface GeneratedFileEvidence {
    path: string;
    owner: string;
    source: string;
    current: boolean;
}
interface MirrorMapping {
    from: string;
    to: string;
    /* the mirror's own userscript metadata block (build-typescript.js COMPATIBILITY_MIRRORS) */
    header?: string;
}
interface MirrorEvidence {
    from: string;
    to: string;
    equal: boolean;
}
type ExecutionSite = ReturnType<typeof htmlExecution.scanHtmlExecution>[number];
type InlineRegion = typeof classic.INLINE_CLASSIC_REGIONS[number];
type HtmlReviewKind = 'historical-execution' | 'external-compatibility' | 'nonexecuting-data' | 'syntax-review';
interface HtmlSiteReview {
    path: string;
    pageBlob: string;
    kind: ExecutionSite['kind'];
    start: number;
    end: number;
    sha256: string;
    decision: HtmlReviewKind;
    owner: string;
    reason: string;
    evidence: string;
}
interface HtmlExecutionRow extends ExecutionSite {
    path: string;
    sha256: string;
    ownership: 'generated' | 'dependency-review' | 'reviewed' | 'unresolved';
    owner: string | null;
    review: HtmlSiteReview | null;
}
interface HtmlExecutionInventory {
    pages: number;
    sites: HtmlExecutionRow[];
    errors: string[];
    unresolved: number;
    dependencies: number;
}
interface CoverageResult {
    total: number;
    counts: Record<string, number>;
    registeredSources: number;
    registeredOutputs: number;
    registeredSourcesInExplicitRoots: number;
    errors: string[];
    files: Row[];
    unresolved: number;
}

const ROOT = path.resolve(__dirname, '../..');
const LEDGER_PATH = 'developers/audit/engineering-reviews.json';
const PROJECTS: readonly Project[] = [
    { id: 'native-typescript-classic', config: 'tsconfig.check.json' },
    { id: 'browser-probes', config: 'tsconfig.probes.json' },
    { id: 'native-typescript-node', config: 'tsconfig.node.json' },
    { id: 'native-typescript-bots', config: 'tsconfig.bots.json' },
    { id: 'native-typescript-tests', config: 'tsconfig.tests.json' },
    { id: 'native-typescript-lm-server', config: 'tsconfig.lm-server.json' }
];
const NODE_IDS = new Set([
    'native-typescript-node', 'native-typescript-bots', 'native-typescript-tests', 'native-typescript-lm-server'
]);
const JS = /\.(?:jsx?|cjs|mjs)$/;
const TS = /\.(?:tsx?|cts|mts)$/;
const DECL = /\.d\.(?:ts|cts|mts)$/;
const REVIEW_KINDS = new Set<string>([
    'vendor', 'external-compatibility', 'historical', 'data-or-asset', 'other-language'
]);
const HTML_REVIEW_KINDS = new Set<string>(['historical-execution', 'external-compatibility', 'nonexecuting-data', 'syntax-review']);
const EXECUTION_KINDS = new Set<string>(['inline-script', 'script-src', 'handler', 'script-url', 'srcdoc', 'review']);
const HTML = /\.html?$/i;

function obj(x: unknown, where: string): Record<string, unknown> {
    if (typeof x !== 'object' || x === null || Array.isArray(x))
        throw new Error(where + ': expected object');
    return x as Record<string, unknown>;
}
function str(x: unknown, where: string): string {
    if (typeof x !== 'string' || x.trim() === '') throw new Error(where + ': expected string');
    return x;
}
function list(x: unknown, where: string): unknown[] {
    if (!Array.isArray(x)) throw new Error(where + ': expected array');
    return x;
}
function strings(x: unknown, where: string): string[] {
    return list(x, where).map((v, i) => str(v, where + '[' + i + ']'));
}
function repoPath(value: string): string {
    const p = value.replace(/\\/g, '/');
    if (/^(?:\/|[A-Za-z]:)/.test(p) || p.includes('\0'))
        throw new Error('Invalid repository path: ' + value);
    const n = path.posix.normalize(p);
    if (n === '.' || n === '..' || n.startsWith('../'))
        throw new Error('Path escapes repository: ' + value);
    return n;
}
function read(rel: string): unknown {
    return inv.readJson<unknown>(path.join(ROOT, repoPath(rel)));
}
function parseManifest(raw: unknown): Mapping[] {
    return list(obj(raw, 'manifest').sources, 'sources').map((item, i) => {
        const r = obj(item, 'sources[' + i + ']');
        return {
            source: repoPath(str(r.source, 'source')),
            output: repoPath(str(r.output, 'output'))
        };
    });
}
function parseGenerators(raw: unknown): Generator[] {
    return list(obj(raw, 'generated fixture').generators, 'generators').map(item => {
        const r = obj(item, 'generator');
        return {
            id: str(r.id, 'generator id'),
            inputs: strings(r.inputs, 'generator inputs'),
            outputs: strings(r.outputs, 'generator outputs')
        };
    });
}
function readRoots(): CheckedRoot[] {
    const roots: CheckedRoot[] = [];
    for (const p of PROJECTS) {
        const raw = obj(read('developers/' + p.config), p.config);
        const opts = obj(raw.compilerOptions, p.config + ' compilerOptions');
        if (opts.strict !== true || opts.allowJs !== false)
            throw new Error('Non-strict or JavaScript-enabled project: ' + p.config);
        for (const f of strings(raw.files, p.config + ' files'))
            roots.push({ project: p.id, path: repoPath('developers/' + f.replace(/\\/g, '/')) });
    }
    return roots;
}
function parseReviews(raw: unknown): Review[] {
    const ledger = obj(raw, 'review ledger');
    if (ledger.version !== undefined && ledger.version !== 1)
        throw new Error('Unsupported review ledger version: ' + String(ledger.version));
    return list(ledger.reviews, 'reviews').map(item => {
        const r = obj(item, 'review');
        const kind = str(r.kind, 'review kind');
        if (!REVIEW_KINDS.has(kind)) throw new Error('Unknown review kind: ' + kind);
        const blob = str(r.blob, 'review blob');
        if (!/^[0-9a-f]{40}$/.test(blob)) throw new Error('Invalid reviewed Git blob: ' + blob);
        return {
            path: repoPath(str(r.path, 'review path')),
            blob,
            kind: kind as ReviewKind,
            owner: str(r.owner, 'review owner'),
            reason: str(r.reason, 'review reason'),
            evidence: str(r.evidence, 'review evidence')
        };
    });
}
/* Exact executable HTML site reviews (ledger "htmlSites"): no path pattern, no wildcard. */
function parseHtmlReviews(raw: unknown): HtmlSiteReview[] {
    const ledger = obj(raw, 'review ledger');
    if (ledger.htmlSites === undefined) return [];
    const seen = new Set<string>();
    return list(ledger.htmlSites, 'htmlSites').map(item => {
        const r = obj(item, 'HTML site review');
        const kind = str(r.kind, 'HTML site kind'), decision = str(r.decision, 'HTML review decision');
        if (!EXECUTION_KINDS.has(kind)) throw new Error('Unknown HTML site kind: ' + kind);
        if (!HTML_REVIEW_KINDS.has(decision)) throw new Error('Unknown HTML review decision: ' + decision);
        const pageBlob = str(r.pageBlob, 'HTML page blob'), sha256 = str(r.sha256, 'HTML site sha256');
        if (!/^[0-9a-f]{40}$/.test(pageBlob)) throw new Error('Invalid reviewed page blob: ' + pageBlob);
        if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('Invalid reviewed site sha256: ' + sha256);
        const start = r.start, end = r.end;
        if (typeof start !== 'number' || typeof end !== 'number' || !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(end) || start < 0 || end < start)
            throw new Error('Invalid reviewed HTML site range');
        const path = repoPath(str(r.path, 'HTML review path'));
        if (!HTML.test(path) || /[*?]/.test(path)) throw new Error('HTML site review needs one exact HTML page: ' + path);
        const key = [path, kind, start, end].join('\0');
        if (seen.has(key)) throw new Error('Duplicate HTML site review: ' + path + ' ' + kind + ' ' + start);
        seen.add(key);
        return {
            path, pageBlob, kind: kind as ExecutionSite['kind'], start, end, sha256,
            decision: decision as HtmlReviewKind,
            owner: str(r.owner, 'HTML review owner'),
            reason: str(r.reason, 'HTML review reason'),
            evidence: str(r.evidence, 'HTML review evidence')
        };
    });
}

/* The exact composed body spans of a page's inline regions. Ownership is claimed only when the classic
   composer reproduces the page from verified classic outputs; otherwise the spans are structure only. */
function inlineRegionSpans(
    html: string,
    regions: readonly InlineRegion[],
    readVerifiedJs: ((output: string) => string) | null
): { spans: { start: number; end: number; owner: string }[]; verified: boolean } {
    const spans = regions.map(r => ({ ...classic.inlineRegionBodySpan(html, r), owner: r.source }))
        .sort((a, b) => a.start - b.start);
    for (let i = 1; i < spans.length; i++)
        if (spans[i - 1].end > spans[i].start) throw new Error('overlapping inline regions');
    if (!readVerifiedJs || !regions.length) return { spans, verified: false };
    const products = new Map<string, { source: string; output: string; bytes: string }>();
    for (const r of regions) products.set(r.scriptOutput, { source: r.source, output: r.scriptOutput, bytes: readVerifiedJs(r.scriptOutput) });
    const composed = classic.composeInlinePages(regions, [...products.values()], () => html);
    if (composed.length !== 1 || composed[0].bytes !== html) throw new Error('inline HTML products differ from canonical output');
    return { spans, verified: true };
}

function htmlExecutionInventory(
    pages: ReadonlyMap<string, string>,
    regions: readonly InlineRegion[],
    readVerifiedJs: ((output: string) => string) | null,
    reviews: readonly HtmlSiteReview[] = [],
    blobs: ReadonlyMap<string, string> = new Map(),
    dirty: ReadonlySet<string> = new Set()
): HtmlExecutionInventory {
    const sites: HtmlExecutionRow[] = [], errors: string[] = [];
    const byPage = new Map<string, InlineRegion[]>();
    for (const r of regions) {
        const group = byPage.get(r.output);
        if (group) group.push(r); else byPage.set(r.output, [r]);
        if (!pages.has(r.output)) errors.push('Missing inline region page: ' + r.output);
    }
    const reviewKey = (p: string, kind: string, start: number, end: number): string => [p, kind, start, end].join('\0');
    const pending = new Map(reviews.map(r => [reviewKey(r.path, r.kind, r.start, r.end), r] as const));
    for (const [p, raw] of [...pages].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) {
        const html = raw.replace(/\r\n/g, '\n');
        let spans: { start: number; end: number; owner: string }[] = [], verified = false;
        const pageRegions = byPage.get(p) || [];
        if (pageRegions.length) {
            try { ({ spans, verified } = inlineRegionSpans(html, pageRegions, readVerifiedJs)); }
            catch (e: unknown) { errors.push(p + ': ' + (e instanceof Error ? e.message : String(e))); }
        }
        for (const site of htmlExecution.scanHtmlExecution(html)) {
            const sha256 = crypto.createHash('sha256').update(html.slice(site.start, site.end)).digest('hex');
            const region = site.kind === 'inline-script' ? spans.find(s => s.start === site.start && s.end === site.end) : undefined;
            const key = reviewKey(p, site.kind, site.start, site.end);
            const review = pending.get(key) || null;
            if (review) pending.delete(key);
            let ownership: HtmlExecutionRow['ownership'] = 'unresolved', owner: string | null = null, accepted: HtmlSiteReview | null = null;
            if (region && verified) {
                ownership = 'generated'; owner = region.owner;
                if (review) errors.push('HTML review shadows a generated region: ' + p + ' ' + site.start);
            } else if (review) {
                if (dirty.has(p) || blobs.get(p) !== review.pageBlob || review.sha256 !== sha256)
                    errors.push('HTML site review requires revalidation: ' + p + ' ' + site.kind + ' ' + site.start);
                else { ownership = 'reviewed'; owner = review.owner; accepted = review; }
            } else if (site.kind === 'script-src') ownership = 'dependency-review';
            sites.push({ ...site, path: p, sha256, ownership, owner, review: accepted });
        }
    }
    for (const r of pending.values()) errors.push('Stale HTML site review: ' + r.path + ' ' + r.kind + ' ' + r.start);
    return {
        pages: pages.size, sites, errors,
        unresolved: sites.filter(s => s.ownership === 'unresolved').length,
        dependencies: sites.filter(s => s.ownership === 'dependency-review').length
    };
}

/* Classic outputs a same-snapshot build-typescript.js --check verified (opt-in: --verify-generated). */
function verifiedClassicOutputs(root: string, outputs: readonly string[]): Set<string> {
    const hash = (rel: string): string => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, repoPath(rel)))).digest('hex');
    const before = outputs.map(hash);
    const r = cp.spawnSync(process.execPath, [path.join(root, 'developers/tools/build-typescript.js'), '--check'],
        { cwd: root, encoding: 'utf8', timeout: 300000 });
    if (r.error || r.status !== 0)
        throw new Error('build-typescript.js --check failed: ' + ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-3).join(' / '));
    if (outputs.some((p, i) => hash(p) !== before[i])) throw new Error('classic outputs changed during verification');
    return new Set(outputs);
}

function nodeOutput(source: string): string {
    return source.replace(/\.([cm]?)ts$/, '.$1js');
}

// Reuse the canonical build() implementation: read-only, no run(false), no writes.
// The boot texts source it writes (LMexpress/modules/boot/inline/boot-loading-text.ts) is a registered
// classic source, claimed with the manifest; play.html is composed by the classic inline regions.
function languageProducts(root: string): GeneratedFileEvidence[] {
    const products = languageBuild.build();
    const norm = (s: string): string => s.replace(/\r\n/g, '\n');
    return Object.keys(products).sort().filter(p =>
        p === 'lib/lm-i18n.js' || (p.startsWith('languages/') && p.endsWith('.js'))
    ).map(p => {
        const rel = repoPath(p);
        const file = path.join(root, rel);
        let current = false;
        try {
            current = norm(fs.readFileSync(file, 'utf8')) === norm(products[p]);
        } catch (e: unknown) {
            if (!(e instanceof Error) || !('code' in e) || (e as { code?: unknown }).code !== 'ENOENT')
                throw e;
        }
        const source = rel === 'lib/lm-i18n.js' || rel === 'languages/lm-i18n.js'
            ? 'developers/i18n/runtime.ts' : 'developers/i18n/build.ts';
        return { path: rel, owner: 'i18n', source, current };
    });
}

function claimLanguageProducts(
    evidence: readonly GeneratedFileEvidence[],
    claim: (p: string, value: Ownership) => void,
    errors: string[]
): void {
    for (const e of evidence) {
        if (!e.current) {
            errors.push('Generated language product stale or missing: ' + e.path);
            continue;
        }
        claim(e.path, { kind: 'generated-artifact', owner: e.owner, source: e.source });
    }
}

function validateMirrorRegistry(
    mappings: readonly MirrorMapping[],
    fixture: Generator | undefined,
    errors: string[]
): boolean {
    if (!fixture) {
        if (mappings.length) errors.push('Missing compatibility-mirrors generator');
        return mappings.length === 0;
    }
    const before = errors.length;
    const sourceSet = new Set<string>(), targetSet = new Set<string>();
    for (const m of mappings) {
        if (m.from === m.to || sourceSet.has(m.from) || targetSet.has(m.to))
            errors.push('Duplicate or self mirror mapping: ' + m.from + ' -> ' + m.to);
        sourceSet.add(m.from); targetSet.add(m.to);
    }
    function exact(values: readonly string[], expected: ReadonlySet<string>, label: string): void {
        const actual = new Set(values);
        if (actual.size !== values.length || actual.size !== expected.size ||
            [...actual].some(p => !expected.has(p)))
            errors.push('Mirror fixture ' + label + ' differ from canonical mappings');
    }
    exact(fixture.inputs, sourceSet, 'inputs');
    exact(fixture.outputs, targetSet, 'outputs');
    return errors.length === before;
}

// Byte equality of the current files (a mirror with its own metadata block: the canonical file with that block,
// build-typescript.js mirrorText); the canonical classic emitter still checks source/output.
function mirrorEvidence(root: string, mappings: readonly MirrorMapping[]): MirrorEvidence[] {
    return mappings.map(m => {
        const from = repoPath(m.from), to = repoPath(m.to);
        let equal = false;
        try {
            const canonical = fs.readFileSync(path.join(root, from));
            const expected = m.header === undefined ? canonical : Buffer.from(classic.mirrorText(m, canonical.toString('utf8')), 'utf8');
            equal = expected.equals(fs.readFileSync(path.join(root, to)));
        } catch (e: unknown) {
            if (!(e instanceof Error) || !('code' in e) || (e as { code?: unknown }).code !== 'ENOENT')
                throw e;
        }
        return { from, to, equal };
    });
}

function claimMirrorProducts(
    mappings: readonly MirrorMapping[],
    fixture: Generator | undefined,
    evidence: readonly MirrorEvidence[],
    owned: ReadonlyMap<string, Ownership>,
    claim: (p: string, value: Ownership) => void,
    errors: string[]
): void {
    if (!validateMirrorRegistry(mappings, fixture, errors)) return;
    const byTarget = new Map<string, MirrorEvidence>();
    for (const e of evidence) {
        if (byTarget.has(e.to)) errors.push('Duplicate mirror evidence: ' + e.to);
        byTarget.set(e.to, e);
    }
    const targets = new Set(mappings.map(m => m.to));
    for (const e of evidence)
        if (!targets.has(e.to)) errors.push('Unexpected mirror evidence: ' + e.to);
    for (const m of mappings) {
        const origin = owned.get(m.from);
        const e = byTarget.get(m.to);
        if (!origin || origin.kind !== 'registered-generated-js') {
            errors.push('Unowned mirror input: ' + m.from); continue;
        }
        if (!e || e.from !== m.from || !e.equal) {
            errors.push('Mirror missing, stale or not verified: ' + m.to); continue;
        }
        claim(m.to, { kind: 'generated-artifact', owner: 'compatibility-mirrors', source: m.from });
    }
}

function changedAgainstHead(root: string, original: ReadonlySet<string>): Set<string> {
    const dirty = new Set(original);
    const changed = inv.git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD', '--']);
    for (const p of changed.split('\0')) if (p) dirty.add(p);
    return dirty;
}

// Explicitly identify the validated review ledger by schema rather than self-hashing its Git blob.
function policyKind(p: string): Ownership | null {
    if (p !== LEDGER_PATH) return null;
    return { kind: 'reviewed-policy', owner: 'engineering-coverage', source: null };
}

function indexCheckedRoots(roots: readonly CheckedRoot[], errors: string[]): Map<string, Set<string>> {
    const byPath = new Map<string, Set<string>>();
    const known = new Set(PROJECTS.map(p => p.id));
    for (const root of roots) {
        if (!known.has(root.project)) {
            errors.push('Unknown compiler project: ' + root.project + ' / ' + root.path);
            continue;
        }
        let projects = byPath.get(root.path);
        if (!projects) byPath.set(root.path, projects = new Set<string>());
        if (projects.has(root.project))
            errors.push('Duplicate compiler root: ' + root.project + ' / ' + root.path);
        projects.add(root.project);
    }
    return byPath;
}
function hasExactProject(byPath: ReadonlyMap<string, ReadonlySet<string>>, p: string, project: string): boolean {
    const projects = byPath.get(p);
    return projects?.size === 1 && projects.has(project);
}

function coverage(
    paths: Iterable<string>,
    sources: readonly Mapping[],
    roots: readonly CheckedRoot[],
    generators: readonly Generator[] = [],
    reviews: readonly Review[] = [],
    blobs: ReadonlyMap<string, string> = new Map(),
    dirty: ReadonlySet<string> = new Set(),
    generatedEvidence: readonly GeneratedFileEvidence[] = [],
    mirrorMappings: readonly MirrorMapping[] = [],
    mirrorsVerified: readonly MirrorEvidence[] = []
): CoverageResult {
    const all = new Set(paths), errors: string[] = [];
    const checkedProjects = indexCheckedRoots(roots, errors);
    const checked = new Set(checkedProjects.keys());
    const canonical = new Set<string>(), outputs = new Set<string>();
    const validClassic = new Set<string>();
    const owned = new Map<string, Ownership>(), reviewed = new Map<string, Review>();
    const generatorsById = new Map<string, Generator>();
    for (const g of generators) {
        if (generatorsById.has(g.id)) errors.push('Duplicate generator: ' + g.id);
        generatorsById.set(g.id, g);
    }
    function claim(p: string, value: Ownership): void {
        if (!all.has(p)) { errors.push('Missing owned path: ' + p); return; }
        const previous = owned.get(p);
        if (previous) {
            errors.push('Duplicate ownership: ' + p + ' (' + previous.owner + ', ' + value.owner + ')');
            return;
        }
        owned.set(p, value);
    }
    const classicGenerator = generatorsById.get('native-typescript-classic');
    const classicInputs = new Set(classicGenerator?.inputs || []);
    const classicOutputs = new Set(classicGenerator?.outputs || []);
    for (const { source, output } of sources) {
        if (!source.endsWith('.ts') || output !== source.replace(/\.ts$/, '.js') || DECL.test(source)) {
            errors.push('Invalid source mapping: ' + source + ' -> ' + output);
            continue;
        }
        if (canonical.has(source)) errors.push('Duplicate source: ' + source);
        if (outputs.has(output)) errors.push('Duplicate output: ' + output);
        canonical.add(source); outputs.add(output);
        const expected = classic.classicSourceProject(source);
        if (!hasExactProject(checkedProjects, source, expected) || !all.has(source)) {
            errors.push('Registered source absent from exclusive ' + expected + ' roots: ' + source);
            continue;
        }
        validClassic.add(source);
        if (!classicInputs.has(source) || !classicOutputs.has(output)) {
            errors.push('Missing exact classic generator mapping: ' + source + ' -> ' + output);
            continue;
        }
        if (!all.has(output)) { errors.push('Missing owned path: ' + output); continue; }
        claim(source, { kind: 'registered-ts', owner: 'native-typescript-classic', source });
        claim(output, { kind: 'registered-generated-js', owner: 'native-typescript-classic', source });
    }
    for (const r of roots) {
        if (!all.has(r.path)) { errors.push('Missing compiler root: ' + r.path); continue; }
        if (DECL.test(r.path) || !NODE_IDS.has(r.project)) continue;
        if (!hasExactProject(checkedProjects, r.path, r.project)) {
            errors.push('Node source has conflicting compiler projects: ' + r.path);
            continue;
        }
        if (!/\.(?:ts|cts|mts)$/.test(r.path)) {
            errors.push('Unexpected Node root: ' + r.path); continue;
        }
        const g = generatorsById.get(r.project);
        const output = nodeOutput(r.path);
        if (!g || !g.inputs.includes(r.path) || !g.outputs.includes(output)) {
            errors.push('Missing exact Node generator mapping: ' + r.path); continue;
        }
        claim(r.path, { kind: 'checked-node-ts', owner: r.project, source: r.path });
        claim(output, { kind: 'checked-node-output', owner: r.project, source: r.path });
    }
    const templates: readonly [string, string, string, boolean][] = [
        ['developers/loader/shared.ts', 'developers/loader/shared.js', 'loader-shared', true],
        ['developers/loader/userscript.ts', 'LMexpress/LMexpress.user.js', 'loader-shared', true],
        ['developers/loader/extension-content.ts', 'LMexpress/extension/content.js', 'loader-shared', true],
        ['developers/i18n/extension-runtime.ts', 'LMexpress/extension/texts.js', 'i18n-extension', false],
        ['developers/skins/registry-runtime.ts', 'LMexpress/engine/skinregistry.js', 'skin-registry', false]
    ];
    for (const [source, output, owner, separatelyChecked] of templates) {
        const g = generatorsById.get(owner);
        if (!g || !g.outputs.includes(output)) {
            errors.push('Missing template output contract: ' + output); continue;
        }
        const checkedProduct = source === 'developers/i18n/extension-runtime.ts'
            ? 'developers/i18n/generated/extension-texts.ts'
            : source === 'developers/skins/registry-runtime.ts'
                ? 'developers/skins/generated/skinregistry.ts' : null;
        if (!separatelyChecked && (!checkedProduct ||
            !hasExactProject(checkedProjects, checkedProduct, 'native-typescript-classic') ||
            !all.has(checkedProduct) || !g.outputs.includes(checkedProduct))) {
            errors.push('Template has no checked native product: ' + source);
            continue;
        }
        claim(source, { kind: 'checked-template-ts', owner, source });
        claim(output, { kind: 'generated-artifact', owner, source });
        if (checkedProduct)
            claim(checkedProduct, { kind: 'generated-template-ts', owner, source });
    }
    claimMirrorProducts(mirrorMappings, generatorsById.get('compatibility-mirrors'),
        mirrorsVerified, owned, claim, errors);
    claimLanguageProducts(generatedEvidence, claim, errors);
    const ledgerOwnership = all.has(LEDGER_PATH) ? policyKind(LEDGER_PATH) : null;
    if (ledgerOwnership) claim(LEDGER_PATH, ledgerOwnership);
    for (const p of checked) {
        if (all.has(p) && !DECL.test(p) && TS.test(p) && !owned.has(p))
            errors.push('Explicit compiler root lacks a canonical source owner: ' + p);
    }
    const seenReviews = new Set<string>();
    for (const r of reviews) {
        if (seenReviews.has(r.path)) { errors.push('Duplicate review: ' + r.path); continue; }
        seenReviews.add(r.path);
        if (!all.has(r.path)) { errors.push('Stale review: ' + r.path); continue; }
        if (owned.has(r.path) || checked.has(r.path) || canonical.has(r.path) || outputs.has(r.path)) {
            errors.push('Review shadows generated/source owner: ' + r.path);
            continue;
        }
        if (dirty.has(r.path) || blobs.get(r.path) !== r.blob) {
            errors.push('Review requires revalidation: ' + r.path); continue;
        }
        if (JS.test(r.path) && (r.kind === 'data-or-asset' || r.kind === 'other-language')) {
            errors.push('Invalid JavaScript exclusion: ' + r.path); continue;
        }
        reviewed.set(r.path, r);
    }
    const counts: Record<string, number> = Object.create(null);
    const files: Row[] = [...all].sort().map(p => {
        const o = owned.get(p), review = reviewed.get(p) || null;
        const kind: Kind = o ? o.kind : review ? 'reviewed-exclusion' :
            DECL.test(p) ? 'declaration' :
            TS.test(p) ? 'unregistered-ts-review' :
            JS.test(p) ? 'unclassified-js-review' : 'other-file-review';
        counts[kind] = (counts[kind] || 0) + 1;
        return {
            path: p,
            kind,
            owner: o?.owner || review?.owner || null,
            source: o?.source || null,
            explicitTypecheckRoot: checked.has(p),
            typecheckProjects: [...(checkedProjects.get(p) || [])].sort(),
            review
        };
    });
    const unresolved = files.filter(f => f.kind.endsWith('-review')).length;
    return {
        total: files.length,
        counts,
        registeredSources: canonical.size,
        registeredOutputs: outputs.size,
        registeredSourcesInExplicitRoots: validClassic.size,
        errors,
        files,
        unresolved
    };
}

/* ---- Per-file gates of the registered classic sources (--json: files[].gates) ----
 * moduleBoundaries  boundaries.js debt of the file's output (developers/tests/fixtures/boundaries.json; a file
 *                   of a pooled folder carries the pool's debt too, since boundaries.js counts it together);
 * publicApi         the public globals (developers/tests/fixtures/public-api.json public / addonGlobals) the
 *                   output creates (globals.js collect), each declared in the d.ts files its compile project
 *                   reads (interface Window member, declare var / function / class) and documented (a comment on
 *                   that declaration, a "docs" user in public-api.json, a reason in globals-allowlist.json "allow", or
 *                   named by the README.md of the file's folder or a parent folder);
 * lifecycle         lifecycle.js baseline counts (developers/tests/fixtures/lifecycle-baseline.json);
 * performance       hot-path owner files (ledger "performance": owners globs, files) name their bench or test
 *                   evidence (an owner with none yet is debt with its reason); a missing evidence file, an unknown
 *                   bench.js stage, an evidence name no longer in the file or in the evidence, or an owner file
 *                   without an entry fails the tool.
 * Each gate is { status: 'pass' }, { status: 'debt', count } or { status: 'n/a', reason }. */
type GateStatus = 'pass' | 'debt' | 'n/a';
interface Gate {
    status: GateStatus;
    count?: number;
    reason?: string;
    detail?: Record<string, unknown>;
}
interface FileGates {
    moduleBoundaries: Gate;
    publicApi: Gate;
    lifecycle: Gate;
    performance: Gate;
}
interface BoundaryDebt {
    pool?: string[];
    rules: { id: string; debt?: Record<string, number> }[];
}
interface PerfEvidence {
    path: string;
    stage?: string;
    names?: string[];
    what: string;
}
interface PerfEntry {
    path: string;
    evidence: PerfEvidence[];
    reason?: string;
}
interface PerfRegistry {
    owners: string[];
    files: PerfEntry[];
}
interface BenchStages {
    stages: ReadonlySet<string>;
    /* stage -> the method names bench.js times for it (bench-scene.ts WRAPS) */
    wraps: ReadonlyMap<string, readonly string[]>;
}
interface GateInputs {
    boundaries: BoundaryDebt;
    /* outputs globals.js scans, and the globals each creates */
    globalsScanned: ReadonlySet<string>;
    globalsCreated: ReadonlyMap<string, ReadonlySet<string>>;
    publicGlobals: ReadonlySet<string>;
    /* addon file -> the public globals it creates for itself */
    addonGlobals: ReadonlyMap<string, ReadonlySet<string>>;
    /* name -> its declaration carries a comment */
    declared(projects: readonly string[]): ReadonlyMap<string, boolean>;
    documented(name: string, source: string): boolean;
    lifecycleScanned: ReadonlySet<string>;
    lifecycleBaseline: Readonly<Record<string, Readonly<Record<string, number>>>>;
    performance: PerfRegistry;
    benchStages: BenchStages | null;
    exists(p: string): boolean;
    text(p: string): string;
}

const GATE_NAMES: readonly (keyof FileGates)[] = ['moduleBoundaries', 'publicApi', 'lifecycle', 'performance'];
const GATE_STATUSES = new Set<string>(['pass', 'debt', 'n/a']);
const BENCH_SCENE = 'developers/tests/lib/bench-scene.ts';
/* boundaries.js SKIP (developers/tests/boundaries.ts), over LMexpress/ and LMmobile/; gateInputs fails when they differ */
const BOUNDARY_SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const LIFECYCLE_RENDER = 'LMexpress/engine/core/render/';

const pass = (detail?: Record<string, unknown>): Gate => detail ? { status: 'pass', detail } : { status: 'pass' };
const debt = (count: number, detail: Record<string, unknown>, reason?: string): Gate =>
    reason ? { status: 'debt', count, reason, detail } : { status: 'debt', count, detail };
const na = (reason: string): Gate => ({ status: 'n/a', reason });

function globRegex(glob: string): RegExp {
    const body = glob.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*');
    return new RegExp('^' + body + '$');
}
function word(name: string): RegExp {
    return new RegExp('(?:^|[^\\w$])' + name.replace(/[$]/g, '\\$') + '(?![\\w$])');
}

function counts(x: unknown, where: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj(x, where))) {
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw new Error(where + ' ' + k + ': expected a count');
        out[k] = v;
    }
    return out;
}
function parseBoundaryDebt(raw: unknown): BoundaryDebt {
    const r = obj(raw, 'boundaries.json');
    return {
        pool: r.pool === undefined ? [] : strings(r.pool, 'boundaries.json pool'),
        rules: list(r.rules, 'boundaries.json rules').map((x, i) => {
            const o = obj(x, 'boundaries.json rules[' + i + ']'), id = str(o.id, 'boundaries.json rule id');
            return { id, debt: o.debt === undefined ? {} : counts(o.debt, 'boundaries.json ' + id + ' debt') };
        })
    };
}

function parsePerformance(raw: unknown): PerfRegistry {
    const ledger = obj(raw, 'review ledger');
    if (ledger.performance === undefined) return { owners: [], files: [] };
    const r = obj(ledger.performance, 'performance');
    return {
        owners: strings(r.owners, 'performance owners').map(repoPath),
        files: list(r.files, 'performance files').map((item, i) => {
            const e = obj(item, 'performance files[' + i + ']');
            const at = 'performance ' + str(e.path, 'performance path');
            const entry: PerfEntry = {
                path: repoPath(str(e.path, at)),
                evidence: list(e.evidence, at + ' evidence').map((x, j) => {
                    const v = obj(x, at + ' evidence[' + j + ']');
                    const ev: PerfEvidence = { path: repoPath(str(v.path, at + ' evidence path')), what: str(v.what, at + ' evidence what') };
                    if (v.stage !== undefined) ev.stage = str(v.stage, at + ' evidence stage');
                    if (v.names !== undefined) ev.names = strings(v.names, at + ' evidence names');
                    return ev;
                })
            };
            if (e.reason !== undefined) entry.reason = str(e.reason, at + ' reason');
            return entry;
        })
    };
}

/* bench.js stages and the methods it times (developers/tests/lib/bench-scene.ts STAGES and WRAPS) */
function parseBenchStages(text: string): BenchStages | null {
    const s = /\bvar STAGES = \[([^\]]*)\]/.exec(text), w = /\bvar WRAPS\b[^=]*=\s*\[([\s\S]*?)\n\s*\];/.exec(text);
    if (!s || !w) return null;
    const stages = new Set([...(s[1] || '').matchAll(/'([^']+)'/g)].map(m => m[1] || ''));
    const wraps = new Map<string, string[]>();
    for (const m of (w[1] || '').matchAll(/\[\s*'([^']+)',\s*'([^']+)',\s*'([^']+)'\s*\]/g)) {
        const stage = m[3] || '', names = wraps.get(stage) || [];
        names.push(m[2] || '');
        wraps.set(stage, names);
    }
    return stages.size && wraps.size ? { stages, wraps } : null;
}

function boundaryGate(output: string, inp: GateInputs): Gate {
    if (!/^(?:LMexpress|LMmobile)\//.test(output) || BOUNDARY_SKIP.test(output))
        return na('boundaries.js scans LMexpress/ and LMmobile/ outside vendor/, addons/, bots/agario-bots2/ and extension/');
    const pool = (inp.boundaries.pool || []).find(p => output.startsWith(p)) || null;
    const rules: Record<string, number> = {};
    let own = 0, pooled = 0;
    for (const r of inp.boundaries.rules) {
        const d = r.debt || {};
        const n = d[output] !== undefined ? d[output] || 0 : pool && d[pool] !== undefined ? d[pool] || 0 : 0;
        if (!n) continue;
        rules[r.id] = n;
        if (d[output] !== undefined) own += n; else pooled += n;
    }
    if (!own && !pooled) return pass();
    return debt(own + pooled, pooled ? { rules, pool } : { rules },
        pooled ? 'includes the debt boundaries.js counts for the whole pooled folder ' + pool : undefined);
}

function publicApiGate(row: Row, output: string, inp: GateInputs): Gate {
    const addon = inp.addonGlobals.get(output) || inp.addonGlobals.get(row.path);
    if (!inp.globalsScanned.has(output) && !addon)
        return na('globals.js scans LMexpress/ and LMmobile/ outside vendor/, bots/agario-bots2/ and extension/');
    const created = inp.globalsCreated.get(output) || new Set<string>();
    const names = [...new Set([...created].filter(n => inp.publicGlobals.has(n)).concat([...(addon || [])]))].sort();
    if (!names.length) return na('creates no public global (developers/tests/fixtures/public-api.json)');
    const declared = inp.declared(row.typecheckProjects);
    const undeclared = names.filter(n => !declared.has(n));
    const undocumented = names.filter(n => declared.get(n) !== true && !inp.documented(n, row.path));
    const missing = new Set([...undeclared, ...undocumented]);
    return missing.size ? debt(missing.size, { globals: names, undeclared, undocumented }) : pass({ globals: names });
}

function lifecycleGate(source: string, inp: GateInputs): Gate {
    if (!inp.lifecycleScanned.has(source))
        return na(source.startsWith(LIFECYCLE_RENDER)
            ? 'lifecycle.js does not scan ' + LIFECYCLE_RENDER + ' yet (developers/tests/lifecycle.ts)'
            : 'not a runtime source lifecycle.js scans (LMexpress/, LMmobile/, lib/ and the loader / i18n runtime sources; vendor, generated, monitor files excluded)');
    const counts = inp.lifecycleBaseline[source] || {};
    const rules: Record<string, number> = {};
    let total = 0;
    for (const k of Object.keys(counts).sort()) {
        const n = counts[k] || 0;
        if (n) { rules[k] = n; total += n; }
    }
    return total ? debt(total, { rules }) : pass();
}

function performanceGates(sources: ReadonlySet<string>, inp: GateInputs, errors: string[]): Map<string, Gate> {
    const gates = new Map<string, Gate>();
    const owners = inp.performance.owners.map(globRegex);
    for (const e of inp.performance.files) {
        const where = 'Performance entry ' + e.path;
        if (gates.has(e.path)) { errors.push(where + ' is listed twice'); continue; }
        if (!sources.has(e.path)) { errors.push(where + ' is not a registered source'); continue; }
        if (!owners.some(re => re.test(e.path))) errors.push(where + ' matches no performance owner glob');
        const fileText = inp.text(e.path);
        const evidence: string[] = [];
        for (const ev of e.evidence) {
            const at = where + ' evidence ' + ev.path;
            if (!inp.exists(ev.path)) { errors.push('Missing performance evidence: ' + ev.path + ' (' + e.path + ')'); continue; }
            if (!ev.stage && !(ev.names && ev.names.length)) { errors.push(at + ' names neither a bench.js stage nor what it exercises'); continue; }
            if (ev.stage) {
                if (ev.path !== BENCH_SCENE) errors.push(at + ': a bench.js stage is evidence of ' + BENCH_SCENE);
                else if (!inp.benchStages) errors.push(at + ': no STAGES / WRAPS found in ' + BENCH_SCENE);
                else if (!inp.benchStages.stages.has(ev.stage)) errors.push(at + ': unknown bench.js stage ' + ev.stage);
                else if (!(inp.benchStages.wraps.get(ev.stage) || []).some(n => word(n).test(fileText)))
                    errors.push(at + ': the methods bench.js times as ' + ev.stage + ' are not in ' + e.path);
            }
            const evText = ev.names && ev.names.length ? inp.text(ev.path) : '';
            for (const n of ev.names || []) {
                if (!word(n).test(fileText)) errors.push(at + ': ' + n + ' is not in ' + e.path);
                if (!word(n).test(evText)) errors.push(at + ': ' + n + ' is not in ' + ev.path);
            }
            evidence.push(ev.stage ? ev.path + ' (bench.js stage ' + ev.stage + ')' : ev.path);
        }
        if (evidence.length) gates.set(e.path, pass({ evidence }));
        else if (e.evidence.length) gates.set(e.path, debt(e.evidence.length, { evidence: [] }, 'its evidence is missing or invalid'));
        else if (!e.reason) errors.push(where + ' names no evidence and no reason');
        else gates.set(e.path, debt(1, { evidence: [] }, e.reason));
    }
    for (const s of sources)
        if (!gates.has(s) && owners.some(re => re.test(s)) && !inp.performance.files.some(e => e.path === s))
            errors.push('Hot-path owner file has no performance entry: ' + s);
    return gates;
}

/* The four gates of every registered classic source (rows of kind registered-ts). */
function fileGates(rows: readonly Row[], inp: GateInputs): { gates: Map<string, FileGates>; errors: string[] } {
    const errors: string[] = [], gates = new Map<string, FileGates>();
    const registered = rows.filter(r => r.kind === 'registered-ts');
    const perf = performanceGates(new Set(registered.map(r => r.path)), inp, errors);
    for (const row of registered) {
        const output = row.path.replace(/\.ts$/, '.js');
        gates.set(row.path, {
            moduleBoundaries: boundaryGate(output, inp),
            publicApi: publicApiGate(row, output, inp),
            lifecycle: lifecycleGate(row.path, inp),
            performance: perf.get(row.path) || na('not a hot-path owner file (' + LEDGER_PATH + ' performance)')
        });
    }
    return { gates, errors };
}

/* Every registered source has the four gates with a valid status; debt has a count, n/a a reason. */
function validateGates(rows: readonly Row[]): string[] {
    const errors: string[] = [];
    for (const row of rows) {
        if (row.kind !== 'registered-ts') continue;
        for (const g of GATE_NAMES) {
            const gate = row.gates ? row.gates[g] : undefined;
            if (!gate || !GATE_STATUSES.has(gate.status)) errors.push('Gate ' + g + ' missing or invalid: ' + row.path);
            else if (gate.status === 'n/a' && !(gate.reason && gate.reason.trim())) errors.push('Gate ' + g + ' n/a without a reason: ' + row.path);
            else if (gate.status === 'debt' && !(typeof gate.count === 'number' && gate.count > 0)) errors.push('Gate ' + g + ' debt without a count: ' + row.path);
        }
    }
    return errors;
}

interface GlobalsApi { collect(): { found: Map<string, string[]>; files: string[] } }
interface LifecycleApi { listSources(root?: string): string[] }

/* The names a compile project's declaration files declare as globals: interface Window members and declare
   var / let / const / function / class (also inside declare global), following /// <reference path>.
   The value is true when a declaration of the name carries a comment (its contract is written down there). */
function declaredGlobals(roots: readonly CheckedRoot[]): (projects: readonly string[]) => ReadonlyMap<string, boolean> {
    const cache = new Map<string, Map<string, boolean>>();
    let ts: ReturnType<typeof classic.loadCompiler> | null = null;
    return (projects) => {
        const key = [...projects].sort().join(' ');
        const hit = cache.get(key);
        if (hit) return hit;
        ts = ts || classic.loadCompiler();
        const T = ts, K = T.SyntaxKind, names = new Map<string, boolean>(), seen = new Set<string>();
        let text = '';
        const add = (name: string, node: import('typescript').Node): void => {
            const commented = !!(T.getLeadingCommentRanges(text, node.pos) || []).length ||
                !!(T.getTrailingCommentRanges(text, node.end) || []).length;
            names.set(name, names.get(name) === true || commented);
        };
        const visit = (statements: readonly import('typescript').Statement[]): void => {
            for (const s of statements) {
                if (T.isInterfaceDeclaration(s) && s.name.text === 'Window') {
                    for (const m of s.members) if (m.name && (T.isIdentifier(m.name) || T.isStringLiteral(m.name))) add(m.name.text, m);
                } else if (T.isVariableStatement(s)) {
                    for (const d of s.declarationList.declarations) if (T.isIdentifier(d.name)) add(d.name.text, s);
                } else if ((T.isFunctionDeclaration(s) || T.isClassDeclaration(s)) && s.name) {
                    add(s.name.text, s);
                } else if (T.isModuleDeclaration(s) && s.name.kind === K.Identifier && s.name.text === 'global' && s.body && T.isModuleBlock(s.body)) {
                    visit(s.body.statements);
                }
            }
        };
        const queue = roots.filter(r => projects.includes(r.project) && DECL.test(r.path)).map(r => r.path);
        while (queue.length) {
            const rel = queue.shift() || '';
            if (seen.has(rel)) continue;
            seen.add(rel);
            try { text = fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch { continue; }
            const sf = T.createSourceFile(rel, text, T.ScriptTarget.Latest, false);
            visit(sf.statements);
            for (const ref of sf.referencedFiles) queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), ref.fileName.replace(/\\/g, '/'))));
        }
        cache.set(key, names);
        return names;
    };
}

function gateInputs(roots: readonly CheckedRoot[], rawLedger: unknown, exist: ReadonlySet<string>): GateInputs {
    /* boundaries.js scans as it loads, so its scope is copied above: fail when the two drift apart */
    if (!fs.readFileSync(path.join(ROOT, 'developers/tests/boundaries.ts'), 'utf8').includes('const SKIP = ' + String(BOUNDARY_SKIP) + ';'))
        throw new Error('BOUNDARY_SKIP no longer matches the SKIP of developers/tests/boundaries.ts');
    const globalsApi: GlobalsApi = require('../tests/globals.js'), lifecycle: LifecycleApi = require('../tests/lifecycle.js');
    const globals = globalsApi.collect();
    const created = new Map<string, Set<string>>();
    for (const [name, where] of globals.found) for (const w of where) {
        const file = w.replace(/:\d+$/, '');
        let set = created.get(file);
        if (!set) created.set(file, set = new Set<string>());
        set.add(name);
    }
    const api = obj(read('developers/tests/fixtures/public-api.json'), 'public-api.json');
    const publicUsers = obj(api.public, 'public-api.json public');
    const addonGlobals = new Map<string, Set<string>>();
    for (const [name, files] of Object.entries(obj(api.addonGlobals || {}, 'public-api.json addonGlobals')))
        for (const f of strings(files, 'addonGlobals ' + name)) {
            let set = addonGlobals.get(f);
            if (!set) addonGlobals.set(f, set = new Set<string>());
            set.add(name);
        }
    const allow = obj(obj(read('developers/tests/fixtures/globals-allowlist.json'), 'globals-allowlist.json').allow || {}, 'globals-allowlist.json allow');
    const readmes = new Map<string, string>();
    const readme = (dir: string): string => {
        let t = readmes.get(dir);
        if (t === undefined) {
            const rel = (dir ? dir + '/' : '') + 'README.md';
            t = exist.has(rel) ? fs.readFileSync(path.join(ROOT, rel), 'utf8') : '';
            readmes.set(dir, t);
        }
        return t;
    };
    const documented = (name: string, source: string): boolean => {
        const users = publicUsers[name];
        if (Array.isArray(users) && users.includes('docs')) return true;
        const reason = allow[name];
        if (typeof reason === 'string' && reason.trim()) return true;
        return inReadme(name, path.posix.dirname(source));
    };
    /* the README.md of dir or of a parent folder names the global (memoised per name and folder) */
    const named = new Map<string, boolean>();
    const inReadme = (name: string, dir: string): boolean => {
        const key = name + '\0' + dir;
        let hit = named.get(key);
        if (hit === undefined) {
            const top = dir === '.' || dir === '';
            hit = word(name).test(readme(top ? '' : dir)) || (!top && inReadme(name, path.posix.dirname(dir)));
            named.set(key, hit);
        }
        return hit;
    };
    const base = obj(read('developers/tests/fixtures/lifecycle-baseline.json'), 'lifecycle-baseline.json');
    const texts = new Map<string, string>();
    const text = (p: string): string => {
        let t = texts.get(p);
        if (t === undefined) {
            try { t = fs.readFileSync(path.join(ROOT, repoPath(p)), 'utf8'); } catch { t = ''; }
            texts.set(p, t);
        }
        return t;
    };
    return {
        boundaries: parseBoundaryDebt(read('developers/tests/fixtures/boundaries.json')),
        globalsScanned: new Set(globals.files),
        globalsCreated: created,
        publicGlobals: new Set(Object.keys(publicUsers)),
        addonGlobals,
        declared: declaredGlobals(roots),
        documented,
        lifecycleScanned: new Set(lifecycle.listSources(ROOT)),
        lifecycleBaseline: Object.fromEntries(Object.entries(obj(base.files, 'lifecycle-baseline.json files')).map(([k, v]) => [k, counts(v, k)])),
        performance: parsePerformance(rawLedger),
        benchStages: exist.has(BENCH_SCENE) ? parseBenchStages(text(BENCH_SCENE)) : null,
        exists: (p: string): boolean => exist.has(p) && fs.existsSync(path.join(ROOT, p)),
        text
    };
}

function main(): void {
    const snapshot = inv.inventory(ROOT, { sizes: false });
    const rawLedger = read(LEDGER_PATH);
    if (obj(rawLedger, 'review ledger').version !== 1)
        throw new Error('Review ledger requires version: 1');
    const dirty = changedAgainstHead(ROOT, snapshot.changed || new Set());
    const mirrors = classic.compatibilityMirrorMappings();
    const roots = readRoots();
    const result = coverage(
        snapshot.exist,
        parseManifest(read('developers/typescript.sources.json')),
        roots,
        parseGenerators(read('developers/tests/fixtures/generated.json')),
        parseReviews(rawLedger),
        new Map(snapshot.files.map(f => [f.path, f.blob])),
        dirty,
        languageProducts(ROOT),
        mirrors,
        mirrorEvidence(ROOT, mirrors)
    );
    try {
        classic.checkSourceConfig(classic.manifest());
    } catch (e: unknown) {
        result.errors.push('Classic owner contract: ' + (e instanceof Error ? e.message : String(e)));
    }
    const snapshotTexts = inv.readTexts(snapshot, [...snapshot.exist].filter(p => HTML.test(p)).sort());
    const regions = classic.activeInlineRegions(classic.manifest());
    let verified: Set<string> | null = null;
    if (process.argv.includes('--verify-generated')) {
        try { verified = verifiedClassicOutputs(ROOT, [...new Set(regions.map(r => r.scriptOutput))].sort()); }
        catch (e: unknown) { result.errors.push('Generated region verification: ' + (e instanceof Error ? e.message : String(e))); }
    }
    const readVerified = verified ? (rel: string): string => {
        if (!verified?.has(rel)) throw new Error('Unchecked classic output ' + rel);
        return fs.readFileSync(path.join(ROOT, repoPath(rel)), 'utf8').replace(/\r\n/g, '\n');
    } : null;
    let html: HtmlExecutionInventory = { pages: 0, sites: [], errors: [], unresolved: 0, dependencies: 0 };
    try {
        inv.requireCompleteTextScan([...snapshot.exist].filter(p => HTML.test(p)).sort(), snapshotTexts, 'HTML execution inventory');
        html = htmlExecutionInventory(snapshotTexts, regions, readVerified, parseHtmlReviews(rawLedger),
            new Map(snapshot.files.map(f => [f.path, f.blob])), dirty);
    } catch (e: unknown) {
        html.errors.push(e instanceof Error ? e.message : String(e));
    }
    result.errors.push(...html.errors.map(e => 'HTML execution: ' + e));
    const gateTotals: Record<string, Record<string, number>> = {};
    try {
        const g = fileGates(result.files, gateInputs(roots, rawLedger, snapshot.exist));
        for (const row of result.files) {
            const gates = g.gates.get(row.path);
            if (!gates) continue;
            row.gates = gates;
            for (const k of GATE_NAMES) {
                const t = gateTotals[k] || (gateTotals[k] = { pass: 0, debt: 0, 'n/a': 0 });
                t[gates[k].status] = (t[gates[k].status] || 0) + 1;
            }
        }
        result.errors.push(...g.errors.map(e => 'Gates: ' + e), ...validateGates(result.files).map(e => 'Gates: ' + e));
    } catch (e: unknown) {
        result.errors.push('Gates: ' + (e instanceof Error ? e.message : String(e)));
    }
    const report = { ...result, gates: gateTotals, html };
    if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
        console.log('Engineering inventory: ' + result.total + ' files');
        for (const k of Object.keys(result.counts).sort())
            console.log(k + ': ' + result.counts[k]);
        console.log('Registered TS sources in expected exclusive roots: ' +
            result.registeredSourcesInExplicitRoots + '/' + result.registeredSources);
        console.log('Unresolved classification: ' + result.unresolved);
        const by = (k: string): number => html.sites.filter(s => s.ownership === k).length;
        console.log('Executable HTML sites: ' + html.sites.length + ' in ' + html.pages + ' pages (generated ' + by('generated') +
            ', reviewed ' + by('reviewed') + ', script dependencies to review ' + html.dependencies + ', unresolved ' + html.unresolved + ')' +
            (verified ? '' : '; inline regions are claimed only with --verify-generated'));
        for (const k of GATE_NAMES) {
            const t = gateTotals[k];
            if (t) console.log('Gate ' + k + ' (registered sources): pass ' + (t.pass || 0) + ', debt ' + (t.debt || 0) + ', n/a ' + (t['n/a'] || 0));
        }
        console.log('Classification only; successful compilation, ownership approval and runtime parity require separate evidence.');
        for (const e of result.errors) console.error(e);
    }
    if (result.errors.length || (process.argv.includes('--require-reviewed') && (result.unresolved || html.unresolved || html.dependencies)))
        process.exitCode = 1;
}

const api = {
    coverage, parseManifest, parseGenerators, parseReviews, repoPath, languageProducts, claimLanguageProducts,
    validateMirrorRegistry, mirrorEvidence, claimMirrorProducts, parseHtmlReviews, inlineRegionSpans, htmlExecutionInventory,
    changedAgainstHead, policyKind, fileGates, validateGates, parsePerformance, parseBenchStages
};
export = api;
if (require.main === module) main();
