#!/usr/bin/env node
'use strict';
// Repository-wide engineering migration inventory; read-only. Uses the existing inventory and i18n build owners.
// Usage: node developers/tools/engineering-coverage.cjs [--json] [--require-reviewed]
import fs = require('node:fs');
import path = require('node:path');
import inv = require('../audit/inventory');
import languageBuild = require('../i18n/build');
import classic = require('./build-typescript');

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
}
interface MirrorEvidence {
    from: string;
    to: string;
    equal: boolean;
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
    { id: 'native-typescript-tests', config: 'tsconfig.tests.json' }
];
const NODE_IDS = new Set([
    'native-typescript-node', 'native-typescript-bots', 'native-typescript-tests'
]);
const JS = /\.(?:jsx?|cjs|mjs)$/;
const TS = /\.(?:tsx?|cts|mts)$/;
const DECL = /\.d\.(?:ts|cts|mts)$/;
const REVIEW_KINDS = new Set<string>([
    'vendor', 'external-compatibility', 'historical', 'data-or-asset', 'other-language'
]);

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
function nodeOutput(source: string): string {
    return source.replace(/\.([cm]?)ts$/, '.$1js');
}

// Reuse the canonical build() implementation: read-only, no run(false), no writes.
// play.html is a partial-region product and stays a separate HTML review.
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

// Byte equality of the current files; the canonical classic emitter still checks source/output.
function mirrorEvidence(root: string, mappings: readonly MirrorMapping[]): MirrorEvidence[] {
    return mappings.map(m => {
        const from = repoPath(m.from), to = repoPath(m.to);
        let equal = false;
        try {
            equal = fs.readFileSync(path.join(root, from)).equals(fs.readFileSync(path.join(root, to)));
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

function main(): void {
    const snapshot = inv.inventory(ROOT, { sizes: false });
    const rawLedger = read(LEDGER_PATH);
    if (obj(rawLedger, 'review ledger').version !== 1)
        throw new Error('Review ledger requires version: 1');
    const dirty = changedAgainstHead(ROOT, snapshot.changed || new Set());
    const mirrors = classic.compatibilityMirrorMappings();
    const result = coverage(
        snapshot.exist,
        parseManifest(read('developers/typescript.sources.json')),
        readRoots(),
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
    if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
    else {
        console.log('Engineering inventory: ' + result.total + ' files');
        for (const k of Object.keys(result.counts).sort())
            console.log(k + ': ' + result.counts[k]);
        console.log('Registered TS sources in expected exclusive roots: ' +
            result.registeredSourcesInExplicitRoots + '/' + result.registeredSources);
        console.log('Unresolved classification: ' + result.unresolved);
        console.log('Classification only; successful compilation, ownership approval and runtime parity require separate evidence.');
        for (const e of result.errors) console.error(e);
    }
    if (result.errors.length || (process.argv.includes('--require-reviewed') && result.unresolved))
        process.exitCode = 1;
}

const api = {
    coverage, parseManifest, parseGenerators, parseReviews, repoPath, languageProducts, claimLanguageProducts,
    validateMirrorRegistry, mirrorEvidence, claimMirrorProducts, changedAgainstHead, policyKind
};
export = api;
if (require.main === module) main();
