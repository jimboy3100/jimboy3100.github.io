#!/usr/bin/env node
/* Architecture inventory (#80 A0, A10, A12): reads the State ownership table of ARCHITECTURE.md and
 * the code, and records for every owner it names the file and symbols, where each symbol is defined,
 * its callers, the state the invariants name (the files that write it and how many read it), the
 * timers, listeners and sockets of the owner files, their place in the script order of play.html and
 * LMexpress/LMexpress.html, the tests that name them and the commit that created each owner file.
 *
 *   node developers/tools/architecture-inventory.js            check: every owner segment of the table
 *                                                               (`file`: `symbol`, ...) names a file that
 *                                                               exists and symbols defined in it; exit 1 if not
 *   node developers/tools/architecture-inventory.js --write    also writes developers/ARCHITECTURE-INVENTORY.md
 *                                                               and refreshes the generated regions of
 *                                                               developers/ARCHITECTURE-REPORT.md (engine file
 *                                                               sizes against the #80 baseline, load-time
 *                                                               dependency graph and cycles)
 *
 * The table is the one list of owners: this tool adds no second one. A segment of an owner cell is
 * checked when it starts with a backticked file and a colon (`core/world/ws-client.js`: `connect`, ...);
 * a file is relative to LMexpress/engine/ unless it starts with LMexpress/ or LMmobile/; text in
 * parentheses is commentary and not read for symbols; other segments are prose and are listed as such.
 * The code read is the classic script each registered TypeScript source (developers/typescript.sources.json)
 * is built to, with comments and strings blanked (developers/tests/lib/jsscan.js), so it is the same code
 * as the .ts source without its types. A symbol is defined in a file when the file declares it (function,
 * var, let, const, class), assigns it as a member (x.name =), or has it as a method or key of an object
 * (name() {, name:). Callers are the other scanned files that name it; a name defined in more than three
 * files is not traced (it is reported as ambiguous). The inventory is a snapshot of the commit it names;
 * run --write again after an owner changes. */
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');

interface ScannedFunction { name: string; kind: string; obj: string | undefined; top: boolean | undefined; line: number; start: number; end: number; iife: boolean; }
interface ScanResult { src: string; code: string; fns: ScannedFunction[]; }
interface JsScanModule { scan(source: string): ScanResult; }
interface ManifestEntry { source: string; output: string; }
interface Manifest { sources: ManifestEntry[]; }
interface ScriptFile { rel: string; source: string; code: string; names: Set<string>; }
interface Claim { file: string; resolved: string | null; symbols: string[]; text: string; }
interface Row { domain: string; owner: string; invariants: string; claims: Claim[]; prose: string[]; state: string[]; }
interface SymbolInfo { name: string; definedIn: string[]; callers: string[]; ambiguous: boolean; }

const jsscan = require('../tests/lib/jsscan.js') as JsScanModule;
const ROOT = path.join(__dirname, '..', '..');
const ARCH = 'ARCHITECTURE.md';
const INVENTORY = 'developers/ARCHITECTURE-INVENTORY.md';
const REPORT = 'developers/ARCHITECTURE-REPORT.md';
/* the revision the size figures of #80 section 1 were measured at (72 engine files, 119,689 lines) */
const BASELINE = '99bc69d72';
const WRITE = process.argv.indexOf('--write') !== -1;

const rd = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const exists = (p: string): boolean => fs.existsSync(path.join(ROOT, p));
const git = (args: string[]): string => cp.execFileSync('git', ['-C', ROOT].concat(args), { encoding: 'utf8', maxBuffer: 1 << 28 });
const esc = (s: string): string => s.replace(/[$]/g, '\\$');
const lineCount = (t: string): number => t.length ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0;
const fmt = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/* ---- the scanned code: every registered classic script ---- */
const manifest = JSON.parse(rd('developers/typescript.sources.json')) as Manifest;
const scripts = new Map<string, ScriptFile>();
for (const e of manifest.sources) {
    /* the game's scripts: the tests' own browser probes are reported as tests, not callers */
    if (!/\.js$/.test(e.output) || /^developers\//.test(e.output) || !exists(e.output)) continue;
    const r = jsscan.scan(rd(e.output));
    const names = new Set<string>();
    for (const f of r.fns) if (f.name && f.kind !== 'expr' && f.kind !== 'arrow') names.add(f.name.split('.').pop() || f.name);
    for (const f of r.fns) if (f.name && (f.kind === 'expr' || f.kind === 'arrow') && /\./.test(f.name)) names.add(f.name.split('.').pop() || f.name);
    scripts.set(e.output, { rel: e.output, source: e.source, code: r.code, names });
}
/* declared, assigned at the start of a file-scope line (hotkeysCommand = {...}: an implicit global of
 * a classic script), assigned as a member, or a method or key */
const defRe = (n: string): RegExp => new RegExp('\\b(?:function\\*?|var|let|const|class)\\s+' + esc(n) + '\\b|^' + esc(n) + '\\s*=(?!=)|\\.' + esc(n) + '\\s*=(?!=)|(?:^|[{,;(]\\s*|\\n\\s*)(?:async\\s+|get\\s+|set\\s+|static\\s+)?' + esc(n) + '\\s*(?:\\([^()]*\\)\\s*\\{|:(?!:))', 'm');
const defines = (s: ScriptFile, n: string): boolean => s.names.has(n) || defRe(n).test(s.code);

/* ---- the script order of the two pages ---- */
function pageOrder(page: string): Map<string, number> {
    const html = rd(page).replace(/<!--[\s\S]*?-->/g, '');
    const out = new Map<string, number>();
    let i = 0;
    for (const m of html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*(['"])(.*?)\1[^>]*>/gi)) {
        i++;
        const u = m[2].replace(/^https:\/\/www\.legendmod\.ml\//, '').replace(/^\.\.\//, '').replace(/[?#].*$/, '');
        if (!out.has(u)) out.set(u, i);
    }
    return out;
}
const PLAY = pageOrder('play.html');
const LEGACY = pageOrder('LMexpress/LMexpress.html');
const MODULE_LIST = [...rd('LMexpress/LMexpress.js').matchAll(/^\s+'([a-z0-9]+\/[a-z0-9_-]+\.js)',?\s*$/gm)].map((m) => 'LMexpress/modules/' + m[1]);
function loadedBy(rel: string): string {
    const a = PLAY.get(rel), b = LEGACY.get(rel), k = MODULE_LIST.indexOf(rel);
    if (a || b) return 'play.html #' + (a || '-') + ', LMexpress.html #' + (b || '-');
    if (k !== -1) return 'LMexpress.js module list #' + (k + 1);
    return 'not a page script (loaded on demand or by a loader)';
}

/* ---- the ownership table ---- */
function splitTop(cell: string, sep: string): string[] {
    const out: string[] = [];
    let depth = 0, tick = false, cur = '';
    for (const c of cell) {
        if (c === '`') tick = !tick;
        else if (!tick && c === '(') depth++;
        else if (!tick && c === ')') depth = Math.max(0, depth - 1);
        if (c === sep && depth === 0 && !tick) { out.push(cur); cur = ''; continue; }
        cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim()).filter(Boolean);
}
function stripParens(s: string): string {
    let depth = 0, tick = false, out = '';
    for (const c of s) {
        if (c === '`') tick = !tick;
        if (!tick && c === '(') { depth++; continue; }
        if (!tick && c === ')') { depth = Math.max(0, depth - 1); continue; }
        if (depth === 0) out += c;
    }
    return out;
}
const ticks = (s: string): string[] => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
function symbolNames(token: string): string[] {
    const t = token.replace(/\(.*\)$/, '').trim();
    if (/\.(js|ts)$/.test(t) || /\s/.test(t)) return [];
    /* translateX/Y: both names */
    const xy = /^(.*?)([A-Za-z])\/([A-Za-z])$/.exec(t);
    const list = xy ? [xy[1] + xy[2], xy[1] + xy[3]] : [t];
    return list.map((x) => x.split('.').pop() || x).filter((x) => /^[A-Za-z_$][\w$]*\*?$/.test(x));
}
const engineFiles = [...scripts.keys()].filter((f) => f.indexOf('LMexpress/') === 0);
function resolve(file: string): string | null {
    const f = file.replace(/\.ts$/, '.js');
    for (const c of /^(LMexpress|LMmobile)\//.test(f) ? [f] : ['LMexpress/engine/' + f, f]) if (exists(c)) return c;
    const base = engineFiles.filter((x) => x.endsWith('/' + f));
    return base.length === 1 ? base[0] : null;
}
function readTable(): Row[] {
    const lines = rd(ARCH).split('\n');
    const start = lines.findIndex((l) => /^## State ownership/.test(l));
    const rows: Row[] = [];
    for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
        const l = lines[i];
        if (!/^\|/.test(l) || /^\|\s*-/.test(l) || /^\|\s*Domain\s*\|/.test(l)) continue;
        const cells = l.replace(/^\|/, '').replace(/\|\s*$/, '').split(' | ').map((c) => c.trim());
        if (cells.length < 3) continue;
        const [domain, owner] = cells;
        const invariants = cells.slice(2).join(' | ');
        const claims: Claim[] = [], prose: string[] = [];
        for (const seg of splitTop(owner, ';')) {
            const m = /^`([^`]+\.(?:js|ts))`\s*:\s*([\s\S]*)$/.exec(seg);
            if (!m) { prose.push(seg); continue; }
            const symbols = [...new Set(ticks(stripParens(m[2])).flatMap(symbolNames))];
            claims.push({ file: m[1], resolved: resolve(m[1]), symbols, text: seg });
        }
        const state = [...new Set(ticks(invariants).filter((t) => /^(?:window\.)?[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*$/.test(t) || /^window\.[A-Za-z_$][\w$]*$/.test(t))
            .map((t) => t.split('.').pop() || t).filter((f) => f.length >= 4))];
        rows.push({ domain: domain.replace(/\*/g, ''), owner, invariants, claims, prose, state });
    }
    return rows;
}

/* ---- per symbol: definers and callers ---- */
const symCache = new Map<string, SymbolInfo>();
function symbolInfo(name: string): SymbolInfo {
    const hit = symCache.get(name);
    if (hit) return hit;
    const definedIn: string[] = [], callers: string[] = [];
    const use = new RegExp('(?:^|[^\\w$])' + esc(name) + '(?![\\w$])');
    for (const s of scripts.values()) {
        if (defines(s, name)) definedIn.push(s.rel);
        else if (use.test(s.code)) callers.push(s.rel);
    }
    const info = { name, definedIn, callers, ambiguous: definedIn.length > 3 };
    symCache.set(name, info);
    return info;
}
function expand(claim: Claim): string[] {
    const s = claim.resolved ? scripts.get(claim.resolved) : undefined;
    const out: string[] = [];
    for (const n of claim.symbols) {
        if (!n.endsWith('*')) { out.push(n); continue; }
        const pre = n.slice(0, -1);
        const found = new Set<string>();
        if (s) {
            for (const x of s.names) if (x.indexOf(pre) === 0) found.add(x);
            for (const m of s.code.matchAll(new RegExp('\\b(?:function|var|let|const)\\s+(' + esc(pre) + '[\\w$]*)', 'g'))) found.add(m[1]);
        }
        out.push(...[...found].sort());
    }
    return out;
}

/* ---- state, timers, tests, history ---- */
function stateUse(field: string): { writers: string[]; readers: number } {
    const w = new RegExp('\\.' + esc(field) + '\\s*(?:[-+*/%&|^]|\\?\\?|\\|\\||&&)?=(?!=)|(?:\\+\\+|--)\\s*[\\w$.]*\\.' + esc(field) + '\\b|\\.' + esc(field) + '\\s*(?:\\+\\+|--)');
    const r = new RegExp('\\.' + esc(field) + '(?![\\w$])');
    const writers: string[] = [];
    let readers = 0;
    for (const s of scripts.values()) {
        if (w.test(s.code)) writers.push(s.rel);
        else if (r.test(s.code)) readers++;
    }
    return { writers, readers };
}
const TIMERS: [string, RegExp][] = [['setTimeout', /\bsetTimeout\s*\(/g], ['setInterval', /\bsetInterval\s*\(/g], ['requestAnimationFrame', /\brequestAnimationFrame\s*\(/g],
    ['addEventListener', /\baddEventListener\s*\(/g], ['jQuery .on', /\.on\s*\(\s*['"]/g], ['new WebSocket', /\bnew\s+(?:window\.)?WebSocket\s*\(/g]];
function timers(rel: string): string {
    const s = scripts.get(rel);
    if (!s) return 'not scanned';
    /* jQuery .on reads the event name, a string the scan blanks: count it in the source */
    const parts = TIMERS.map(([n, re]) => [n, ((n === 'jQuery .on' ? rd(rel) : s.code).match(re) || []).length] as [string, number]).filter((x) => x[1] > 0);
    return parts.length ? parts.map((x) => x[0] + ' ' + x[1]).join(', ') : 'none';
}
const TEST_DIRS = ['developers/tests', 'developers/tests/lib', 'developers/tests/probes'];
const testText = new Map<string, string>();
for (const d of TEST_DIRS) {
    if (!exists(d)) continue;
    for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.ts$/.test(f) && !/\.d\.ts$/.test(f)) testText.set(d.replace('developers/tests', '').replace(/^\//, '') + (d === 'developers/tests' ? '' : '/') + f.replace(/\.ts$/, '.js'), rd(d + '/' + f));
}
function testsFor(names: string[], files: string[]): string[] {
    const res = names.map((n) => new RegExp('(?:^|[^\\w$])' + esc(n) + '(?![\\w$])'));
    const bases = files.map((f) => path.basename(f, '.js'));
    const score: [string, number][] = [];
    for (const [t, text] of testText) {
        let n = 0;
        for (const re of res) if (re.test(text)) n++;
        for (const b of bases) if (text.indexOf(b + '.js') !== -1 || text.indexOf(b + '.ts') !== -1) n += 2;
        if (n) score.push([t, n]);
    }
    return score.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map((x) => x[0]);
}
function created(paths: string[]): Map<string, string> {
    const out = new Map<string, string>();
    if (!paths.length) return out;
    let cur = '';
    for (const l of git(['log', '--diff-filter=A', '--format=@%h %ad %s', '--date=short', '--name-only', '--'].concat(paths)).split('\n')) {
        if (l.charAt(0) === '@') cur = l.slice(1);
        else if (l.trim()) out.set(l.trim(), cur.length > 130 ? cur.slice(0, 127) + '...' : cur);
    }
    return out;
}

/* ---- run ---- */
const rows = readTable();
const problems: string[] = [];
let claimCount = 0, symbolCount = 0;
for (const r of rows) for (const c of r.claims) {
    claimCount++;
    if (!c.resolved) { problems.push(r.domain + ': `' + c.file + '` names no file (relative to LMexpress/engine/, or one engine file of that name)'); continue; }
    const s = scripts.get(c.resolved);
    if (!s) { problems.push(r.domain + ': ' + c.resolved + ' is not a registered TypeScript output (developers/typescript.sources.json)'); continue; }
    for (const n of expand(c)) {
        symbolCount++;
        if (!defines(s, n)) {
            const at = symbolInfo(n).definedIn;
            problems.push(r.domain + ': `' + n + '` is not defined in ' + c.resolved + (at.length ? ' (defined in ' + at.join(', ') + ')' : ' (defined in no scanned file)'));
        }
    }
    if (!c.symbols.length) problems.push(r.domain + ': the segment for `' + c.file + '` names no symbol');
}
console.log('architecture inventory: ' + rows.length + ' domains in the ' + ARCH + ' State ownership table, ' + claimCount + ' owner segments, ' + symbolCount + ' symbols, ' + scripts.size + ' classic scripts scanned');
if (problems.length) console.log('FAIL ' + problems.length + ' owner claim(s) do not match the code:\n       ' + problems.join('\n       '));
else console.log('ok   every owner file the table names exists and defines the symbols named with it');

function inventory(): string {
    const head = git(['log', '-1', '--format=%h %ad', '--date=short']).trim();
    const ownerFiles = [...new Set(rows.flatMap((r) => r.claims.map((c) => c.resolved).filter((x): x is string => !!x)))];
    const born = created(ownerFiles);
    const src = (rel: string): string => (scripts.get(rel) || { source: rel }).source;
    /* sorted source paths under LMexpress/, at most max of them */
    const short = (list: string[], max: number): string => {
        const s = list.map((x) => src(x).replace(/^LMexpress\//, '')).sort();
        return s.slice(0, max).join(', ') + (s.length > max ? ', ...' : '');
    };
    const L: string[] = [];
    L.push('# Architecture inventory: owners, callers, state, timers and load order');
    L.push('');
    L.push('<!-- Generated by node developers/tools/architecture-inventory.js --write; do not edit by hand. -->');
    L.push('Recorded baseline of the owners in the State ownership table of [ARCHITECTURE.md](../ARCHITECTURE.md) (#80 A0),');
    L.push('generated from the code at `' + head + '` by `node developers/tools/architecture-inventory.js --write`. Do not');
    L.push('edit it: change the table or the code and generate it again. Without `--write` the tool checks that');
    L.push('every owner file the table names exists and defines the symbols named with it (exit 1 if not).');
    L.push('');
    L.push('How to read it: **defined** is where the symbol is declared (function, var, class), assigned as a');
    L.push('member or written as a method or key; **callers** are the other first-party classic scripts that name');
    L.push('it (a name defined in more than three files is not traced); **state** is each field the invariants');
    L.push('name, with the files that assign it and the number of other files that read it; **timers** count');
    L.push('`setTimeout`, `setInterval`, `requestAnimationFrame`, `addEventListener`, jQuery `.on` and');
    L.push('`new WebSocket` in the owner file; **order** is the position among the `<script>` tags of `play.html`');
    L.push('and `LMexpress/LMexpress.html`; **tests** are the developers/tests files that name the symbols or the');
    L.push('file, most first; **created** is the commit that added the owner file (its extraction or move).');
    L.push('Paths are the TypeScript sources; the code read is their generated classic script. Callers and');
    L.push('readers are a text scan, not a call graph: a name in another object of the same name counts too.');
    L.push('');
    L.push('## Summary');
    L.push('');
    L.push('| Domain | Owner files | Symbols | Callers (files) | Tests |');
    L.push('| --- | --- | ---: | ---: | --- |');
    for (const r of rows) {
        const syms = r.claims.flatMap(expand);
        const callers = new Set(syms.flatMap((n) => { const i = symbolInfo(n); return i.ambiguous ? [] : i.callers; }));
        const files = [...new Set(r.claims.map((c) => c.resolved ? src(c.resolved) : c.file))];
        L.push('| ' + r.domain + ' | ' + (files.length ? files.map((f) => '`' + f.replace(/^LMexpress\/engine\//, '') + '`').join(', ') : 'none (prose)') + ' | ' + syms.length + ' | ' + callers.size + ' | ' +
            testsFor(syms, r.claims.map((c) => c.resolved || c.file)).slice(0, 3).join(', ') + ' |');
    }
    for (const r of rows) {
        L.push('');
        L.push('## ' + r.domain);
        L.push('');
        for (const c of r.claims) {
            const rel = c.resolved;
            L.push('- `' + (rel ? src(rel) : c.file) + '`' + (rel ? '' : ' (not found)'));
            if (!rel) continue;
            L.push('  - order: ' + loadedBy(rel) + '; timers: ' + timers(rel));
            L.push('  - created: ' + (born.get(rel) || 'before the tracked history of this path'));
            for (const n of expand(c)) {
                const i = symbolInfo(n);
                const here = i.definedIn.indexOf(rel) !== -1;
                const other = i.definedIn.filter((x) => x !== rel).map((x) => src(x).replace(/^LMexpress\//, '')).sort();
                const callers = i.ambiguous ? 'not traced (defined in ' + i.definedIn.length + ' files)' : i.callers.length ? i.callers.length + ': ' + short(i.callers, 10) : 'none outside its definers';
                L.push('  - `' + n + '`: defined ' + (here ? 'here' : 'NOT here') + (other.length && !i.ambiguous ? ' (also ' + other.join(', ') + ')' : '') + '; callers ' + callers);
            }
        }
        for (const p of r.prose) L.push('- prose, not checked: ' + p.replace(/\s+/g, ' '));
        if (r.state.length) {
            L.push('- state named by the invariants:');
            for (const f of r.state) {
                const u = stateUse(f);
                L.push('  - `' + f + '`: written in ' + (u.writers.length ? (u.writers.length > 8 ? u.writers.length + ' files: ' : '') + short(u.writers, 8) : 'no scanned file') + '; read in ' + u.readers + ' other file' + (u.readers === 1 ? '' : 's'));
            }
        }
        const t = testsFor(r.claims.flatMap(expand), r.claims.map((c) => c.resolved || c.file));
        L.push('- tests: ' + (t.length ? t.join(', ') : 'none name it'));
    }
    L.push('');
    return L.join('\n');
}

/* ---- report regions: sizes and the load-time graph ---- */
function engineNow(): Map<string, number> {
    const out = new Map<string, number>();
    const walk = (d: string): void => {
        for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
            const p = d + '/' + e.name;
            if (e.isDirectory()) walk(p);
            else if (/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.set(p, lineCount(rd(p)));
            else if (/\.js$/.test(e.name) && !exists(p.replace(/\.js$/, '.ts'))) out.set(p, lineCount(rd(p)));
        }
    };
    walk('LMexpress/engine');
    return out;
}
function engineBaseline(): Map<string, number> {
    const out = new Map<string, number>();
    for (const l of git(['grep', '-c', '', BASELINE, '--', 'LMexpress/engine']).split('\n')) {
        const m = /^[^:]+:(LMexpress\/engine\/[^:]+\.js):(\d+)$/.exec(l.trim());
        if (m) out.set(m[1], +m[2]);
    }
    return out;
}
function sizes(): string {
    const now = engineNow(), base = engineBaseline();
    const stat = (m: Map<string, number>): number[] => { const v = [...m.values()]; return [v.length, v.reduce((a, x) => a + x, 0), v.filter((x) => x > 2000).length, v.filter((x) => x > 1000).length, Math.max(...v)]; };
    const a = stat(base), b = stat(now);
    const head = git(['log', '-1', '--format=%h', '--date=short']).trim();
    const L: string[] = [];
    L.push('Same scope as #80 section 1: every script under `LMexpress/engine/`, counted once (its `.ts` source,');
    L.push('or the `.js` file where there is no source: `senpa_module.js` (vendor) and `skinregistry.js` (generated)),');
    L.push('physical lines with comments and blank lines. Baseline `' + BASELINE + '` (`git grep -c` of its `.js` files), now `' + head + '`.');
    L.push('');
    L.push('| | Files | Lines | Above 2,000 | Above 1,000 | Largest |');
    L.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    L.push('| ' + BASELINE + ' | ' + a.map(fmt).join(' | ') + ' |');
    L.push('| ' + head + ' | ' + b.map(fmt).join(' | ') + ' |');
    L.push('');
    L.push('The 24 baseline files above 2,000 lines and the same path today (`.js` then, `.ts` now):');
    L.push('');
    L.push('| File (under `LMexpress/engine/`) | ' + BASELINE + ' | ' + head + ' |');
    L.push('| --- | ---: | ---: |');
    for (const [f, n] of [...base].filter((x) => x[1] > 2000).sort((x, y) => y[1] - x[1])) {
        const ts = f.replace(/\.js$/, '.ts');
        const cur = now.get(ts) ?? now.get(f);
        L.push('| `' + f.replace('LMexpress/engine/', '') + '` | ' + fmt(n) + ' | ' + (cur === undefined ? 'gone' : fmt(cur)) + ' |');
    }
    L.push('');
    L.push('Files above 2,000 lines today:');
    L.push('');
    L.push('| File (under `LMexpress/engine/`) | ' + head + ' | ' + BASELINE + ' |');
    L.push('| --- | ---: | ---: |');
    for (const [f, n] of [...now].filter((x) => x[1] > 2000).sort((x, y) => y[1] - x[1])) {
        const old = base.get(f.replace(/\.ts$/, '.js'));
        L.push('| `' + f.replace('LMexpress/engine/', '') + '` | ' + fmt(n) + ' | ' + (old === undefined ? 'new file' : fmt(old)) + ' |');
    }
    return L.join('\n');
}
function graph(): string {
    let out = '';
    try { out = cp.execFileSync(process.execPath, [path.join(ROOT, 'developers/tests/loadorder.js'), '--report'], { encoding: 'utf8', maxBuffer: 1 << 26 }); }
    catch (e) { out = String((e as { stdout?: string }).stdout || ''); }
    const domain = (f: string): string => f.replace(/^LMexpress\//, '').replace(/\/[^/]+$/, '') || f;
    const edges = new Map<string, Map<string, number>>();
    let fileEdges = 0;
    for (const l of out.split('\n')) {
        const m = /^(LMexpress\/\S+\.js) -> (.+)$/.exec(l);
        if (!m) continue;
        const from = domain(m[1]);
        for (const to of m[2].split(', ')) {
            fileEdges++;
            const d = domain(to.trim());
            if (d === from) continue;
            let t = edges.get(from);
            if (!t) { t = new Map(); edges.set(from, t); }
            t.set(d, (t.get(d) || 0) + 1);
        }
    }
    const cyc = (/^load-time dependency cycles: (.*)$/m.exec(out) || [])[1] || 'not read';
    const model = (/^load model: (.*)$/m.exec(out) || [])[1] || '';
    const L: string[] = [];
    L.push('From `node developers/tests/loadorder.js --report` (' + model.replace(/ \(\d+ ms\)$/, '') + '): ' + fileEdges + ' load-time edges');
    L.push('(from a file that needs a global while it loads to every file that assigns that global). Collapsed by folder, edges inside one folder left out:');
    L.push('');
    L.push('| From (under `LMexpress/`) | Needs globals defined in (file edges) |');
    L.push('| --- | --- |');
    for (const [from, t] of [...edges].sort((x, y) => (x[0] < y[0] ? -1 : 1))) L.push('| `' + from + '` | ' + [...t].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map((x) => '`' + x[0] + '` ' + x[1]).join(', ') + ' |');
    L.push('');
    const groups = cyc === 'none' ? [] : cyc.split('; ');
    L.push('Load-time cycles: ' + (groups.length ? groups.length + ' (' + groups.map((g) => g.split(' <-> ').length + ' files: ' + g.split(' <-> ').map((f) => '`' + f.replace('LMexpress/engine/', '') + '`').join(', ')).join('; ') + ')' : 'none') + '.');
    return L.join('\n');
}
function refresh(doc: string, id: string, body: string): string {
    const re = new RegExp('(<!-- architecture-inventory:' + id + ' -->)[\\s\\S]*?(<!-- /architecture-inventory:' + id + ' -->)');
    if (!re.test(doc)) throw new Error(REPORT + ' has no region ' + id);
    return doc.replace(re, (_m, a: string, b: string) => a + '\n' + body + '\n' + b);
}
function writeKeepingEol(rel: string, text: string): void {
    const file = path.join(ROOT, rel);
    const crlf = fs.existsSync(file) && /\r\n/.test(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, crlf ? text.replace(/\n/g, '\r\n') : text);
}
if (WRITE) {
    writeKeepingEol(INVENTORY, inventory());
    console.log('written ' + INVENTORY);
    if (exists(REPORT)) {
        let doc = rd(REPORT);
        doc = refresh(doc, 'sizes', sizes());
        doc = refresh(doc, 'graph', graph());
        writeKeepingEol(REPORT, doc);
        console.log('refreshed ' + REPORT + ' (sizes, graph)');
    }
}
if (problems.length) process.exit(1);
console.log('architecture inventory ok');
