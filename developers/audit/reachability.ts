#!/usr/bin/env node
// Transitive reachability: which files are loaded or linked, directly or through other files, from a
// set of entry points. Edges are the resolved references of references.js (comments and github.com
// "view source" links do not count). A dynamic pattern ('banners/' + name + '.png') reaches a file
// only when the file's name also appears in a reached file (or the file is in a data-driven
// collection of public-urls.json, such as the vanilla skins named by agar.io's configuration);
// otherwise the file is kept as a candidate (evidence for UNKNOWN, not for deletion).
// Usage: node developers/audit/reachability.js   (runs the audit and prints the totals)
'use strict';
import path = require('path');
import refMod = require('./references');
import buildTs = require('../tools/build-typescript');
const { patternMatches } = refMod;

interface ReachInfo {
    kind: string;
    why?: string | undefined;
    from?: string | undefined;
    line?: number | undefined;
    pattern?: string | undefined;
}
interface ReachCandidate {
    from: string;
    pattern: string;
    line: number;
}
interface ReachScanEntry {
    refs: readonly { comment?: boolean; kind: string; status?: string | undefined; target?: string | undefined; line: number }[];
    patterns: readonly { prefix: string; suffix: string; comment?: boolean; line: number }[];
    comments?: readonly [number, number][];
}
interface ReachInput {
    inv: { exist: Set<string>; sorted: string[] };
    scan: Map<string, ReachScanEntry>;
    roots: Map<string, string>;
    already?: Set<string> | undefined;
    tokens?: Set<string> | undefined;
    allTokens?: Set<string> | undefined;
    collection?: ((p: string) => { why?: string } | null) | undefined;
    readText: (rel: string) => string;
}
interface ReachResult {
    reached: Map<string, ReachInfo>;
    tokens: Set<string>;
    allTokens: Set<string>;
    candidates: Map<string, ReachCandidate>;
}
type AuditMod = typeof import('./audit');

const TOKEN_RE = /[A-Za-z0-9_$-]+/g;
/* whole file names with a stem of one or two characters ('ok.svg'): such a stem alone proves nothing (see named) */
const SHORT_NAME_RE = /(?<![A-Za-z0-9_$.-])[A-Za-z0-9_$-]{1,2}\.[A-Za-z0-9]{2,5}(?![A-Za-z0-9_$-])/g;
/* words of a text: code (outside the comment ranges) into code, every word into all */
function tokenize(text: string, code: Set<string>, all: Set<string> | null, ranges?: readonly [number, number][]): void {
    for (const re of [TOKEN_RE, SHORT_NAME_RE]) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null, ri = 0;
        while ((m = re.exec(text))) {
            if (all) all.add(m[0]);
            if (ranges && ranges.length) {
                while (ri < ranges.length && ranges[ri]![1] <= m.index) ri++;
                if (ri < ranges.length && ranges[ri]![0] <= m.index) continue;
            }
            code.add(m[0]);
        }
    }
}

function stemOf(p: string): string {
    const b = p.slice(p.lastIndexOf('/') + 1);
    const i = b.lastIndexOf('.');
    return i > 0 ? b.slice(0, i) : b;
}
/* is the file's name (without extension) written somewhere in the reached files; names of one or two
   characters ('a', '17') are everywhere and prove nothing, unless the whole file name is written ('ok.svg') */
function named(p: string, tokens: Set<string>): boolean {
    const s = stemOf(p);
    if (s.length < 3) return tokens.has(p.slice(p.lastIndexOf('/') + 1));
    if (tokens.has(s)) return true;
    const parts = s.split(/[^A-Za-z0-9_$-]+/).filter(Boolean);
    return parts.length > 1 && parts.every((x) => tokens.has(x)) && parts.some((x) => x.length >= 3);
}
function lowerBound(arr: readonly string[], s: string): number { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m]! < s) lo = m + 1; else hi = m; } return lo; }
function patternFiles(sorted: readonly string[], pt: { prefix: string; suffix: string }): string[] {
    const out: string[] = [];
    if (!pt.prefix && !pt.suffix) return out; /* '' + anything: no information */
    for (let i = lowerBound(sorted, pt.prefix); i < sorted.length && sorted[i]!.startsWith(pt.prefix); i++) {
        if (patternMatches(pt, sorted[i]!)) out.push(sorted[i]!);
    }
    return out;
}

function reach(o: ReachInput): ReachResult {
    const reached = new Map<string, ReachInfo>();
    const already = o.already || new Set<string>();
    const tokens = new Set<string>(o.tokens || []);
    const allTokens = new Set<string>(o.allTokens || []);
    const candidates = new Map<string, ReachCandidate>();
    const queue: [string, ReachInfo][] = [];
    for (const [p, why] of o.roots) queue.push([p, { kind: 'entry', why }]);
    const pending: { pt: { prefix: string; suffix: string; line: number }; from: string }[] = [];
    const visit = (): void => {
        while (queue.length) {
            const item = queue.pop();
            if (!item) continue;
            const [p, info] = item;
            if (reached.has(p) || already.has(p)) continue;
            if (!o.inv.exist.has(p)) continue;
            reached.set(p, info);
            candidates.delete(p);
            const r = o.scan.get(p);
            if (!r) continue;
            try { tokenize(o.readText(p), tokens, allTokens, r.comments); } catch (e) { /* unreadable */ }
            for (const ref of r.refs) {
                if (ref.comment || ref.kind === 'github' || ref.status !== 'ok' || !ref.target) continue;
                if (!reached.has(ref.target) && !already.has(ref.target)) queue.push([ref.target, { from: p, kind: ref.kind, line: ref.line }]);
            }
            for (const pt of r.patterns) if (!pt.comment) pending.push({ pt, from: p });
        }
    };
    visit();
    let changed = true;
    while (changed) {
        changed = false;
        while (pending.length) {
            const pend = pending.pop();
            if (!pend) continue;
            const { pt, from } = pend;
            for (const f of patternFiles(o.inv.sorted, pt)) {
                if (reached.has(f) || already.has(f)) continue;
                const coll = o.collection && o.collection(f);
                if (coll || named(f, tokens)) { queue.push([f, { from, kind: 'dynamic', pattern: pt.prefix + '*' + pt.suffix, line: pt.line, why: coll ? coll.why : undefined }]); }
                else if (!candidates.has(f)) candidates.set(f, { from, pattern: pt.prefix + '*' + pt.suffix, line: pt.line });
            }
        }
        for (const [f, c] of candidates) {
            if (named(f, tokens)) { queue.push([f, { from: c.from, kind: 'dynamic', pattern: c.pattern, line: c.line }]); }
        }
        if (queue.length) { visit(); changed = true; }
    }
    for (const f of reached.keys()) candidates.delete(f);
    return { reached, tokens, allTokens, candidates };
}

/* groups of files that only reference each other (union of references among the given files) */
function orphanGroups(files: readonly string[], scan: Map<string, ReachScanEntry>, sizeOf: (p: string) => number): { files: string[]; size: number }[] {
    const parent = new Map<string, string>();
    const find = (x: string): string => {
        let cur = x;
        while (parent.get(cur) !== cur) {
            const p = parent.get(cur) as string;
            parent.set(cur, parent.get(p) as string);
            cur = parent.get(cur) as string;
        }
        return cur;
    };
    for (const f of files) parent.set(f, f);
    for (const f of files) {
        const r = scan.get(f);
        if (!r) continue;
        for (const ref of r.refs) {
            if (ref.comment || !ref.target || !parent.has(ref.target) || ref.target === f) continue;
            const a = find(f), b = find(ref.target);
            if (a !== b) parent.set(a, b);
        }
    }
    const groups = new Map<string, string[]>();
    for (const f of files) {
        const k = find(f);
        let list = groups.get(k);
        if (!list) { list = []; groups.set(k, list); }
        list.push(f);
    }
    return Array.from(groups.values()).filter((g) => g.length > 1)
        .map((g) => ({ files: g.sort(), size: g.reduce((a, f) => a + sizeOf(f), 0) }))
        .sort((a, b) => b.size - a.size);
}

interface SourceOwner {
    outputs: string[];
    via: string;
    fallback?: string;
}
/* a JSON file of the repository; a malformed manifest stops the audit instead of being skipped */
function jsonFile(readText: (rel: string) => string, rel: string): unknown {
    try { return JSON.parse(readText(rel)); } catch (e) { throw new Error(rel + ': ' + (e instanceof Error ? e.message : String(e))); }
}
function listOf(v: unknown, key: string, rel: string): unknown[] {
    if (typeof v === 'object' && v !== null && key in v) {
        const list: unknown = Reflect.get(v, key);
        if (Array.isArray(list)) return list;
    }
    throw new Error(rel + ': no ' + key + ' list');
}
const NODE_OUT: Record<string, string> = { '.ts': '.js', '.cts': '.cjs', '.mts': '.mjs' };
/* SOURCE owners: the TypeScript sources of developers/typescript.sources.json (source -> output), the
   scripts inlined into pages (inline region: script output -> page) and the members of the
   developers/tsconfig.*.json projects (.ts -> .js, .cts -> .cjs, .mts -> .mjs, .d.ts -> none; never served,
   so DEVELOPMENT when no output has a class); the audit gives each the class of its output */
function sourceOwners(repoFiles: readonly string[], readText: (rel: string) => string): Map<string, SourceOwner> {
    const owners = new Map<string, SourceOwner>();
    const add = (p: string, out: string | null, via: string, fallback?: string): void => {
        const o = owners.get(p);
        if (!o) { owners.set(p, fallback ? { outputs: out ? [out] : [], via, fallback } : { outputs: out ? [out] : [], via }); return; }
        if (out && o.outputs.indexOf(out) < 0) o.outputs.push(out);
    };
    const manifest = 'developers/typescript.sources.json';
    const rows: { source: string; output: string }[] = [];
    for (const r of listOf(jsonFile(readText, manifest), 'sources', manifest)) {
        const source: unknown = typeof r === 'object' && r !== null ? Reflect.get(r, 'source') : undefined;
        const output: unknown = typeof r === 'object' && r !== null ? Reflect.get(r, 'output') : undefined;
        if (typeof source !== 'string' || typeof output !== 'string') throw new Error(manifest + ': a row without source and output');
        rows.push({ source, output });
        add(source, output, 'typescript.sources.json');
    }
    for (const region of buildTs.activeInlineRegions(rows)) add(region.scriptOutput, region.output, 'inline region of ' + region.output);
    for (const rel of repoFiles) {
        if (!/^developers\/tsconfig\.[^/]+\.json$/.test(rel)) continue;
        for (const f of listOf(jsonFile(readText, rel), 'files', rel)) {
            if (typeof f !== 'string') throw new Error(rel + ': files holds a non-string');
            const p = path.posix.normalize('developers/' + f);
            if (owners.has(p)) continue;
            const ext = /\.d\.[cm]?ts$/.test(p) ? '' : path.posix.extname(p);
            const out = NODE_OUT[ext];
            add(p, out ? p.slice(0, -ext.length) + out : null, 'node project ' + rel, 'DEVELOPMENT');
        }
    }
    return owners;
}

/* the chain of files from an entry point to p */
function chain(reached: Map<string, ReachInfo>, p: string, max?: number): string[] {
    const out: string[] = [];
    let cur: string | undefined = p;
    for (let i = 0; i < (max || 12) && cur; i++) {
        const info = reached.get(cur);
        if (!info) break;
        out.push(cur);
        cur = info.from;
    }
    return out.reverse();
}

const api = { reach, orphanGroups, chain, named, stemOf, tokenize, patternFiles, sourceOwners };
Object.assign(module.exports, api);

if (require.main === module) {
    (require('./audit') as AuditMod).main(['--quiet-files'].concat(process.argv.slice(2)));
}
export = api;
