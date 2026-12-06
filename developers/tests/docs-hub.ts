/* Developer hub rule: developers/README.md is the starting point of the developer documents.
 *   - it links AGENTS.md, ARCHITECTURE.md, tests/README.md, tools/README.md and LIFECYCLE.md, and every
 *     developers/*.md, and each of its relative links names an existing file or folder;
 *   - each `node <file>` in its code spans names an existing file (from the repository root, or from
 *     developers/ after `cd developers &&`), and each `npm run <script>` / `npm --prefix developers run <script>`
 *     names a script of developers/package.json; each of those scripts that runs `node <file>` names a file;
 *   - engines.node of developers/package.json (`>=N`) is the Node major that developers/README.md and
 *     tests/README.md state ("Node N or newer");
 *   - the For Developers section of README.md links AGENTS.md, ARCHITECTURE.md and developers/README.md.
 * Every run also checks the rule on altered in-memory copies (a missing required link, a dead link, a command
 * naming no file, an unknown npm script, another Node major, an unlinked developers/*.md) and expects each to fail.
 * hubFindings() is exported for other documentation checks.
 * node developers/tests/docs-hub.js */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const HUB = 'developers/README.md';
const REQUIRED = ['AGENTS.md', 'ARCHITECTURE.md', 'developers/tests/README.md', 'developers/tools/README.md', 'developers/LIFECYCLE.md'];
const FOR_DEVELOPERS = ['AGENTS.md', 'ARCHITECTURE.md', 'developers/README.md'];

/* repository-relative posix paths; read gives null for a missing file */
export interface DocsRepo {
    read(rel: string): string | null;
    exists(rel: string): boolean;
    devDocs(): string[];
}

const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
/* the repository-relative targets of the relative markdown links of a text in folder dir */
function links(text: string, dir: string): string[] {
    const out: string[] = [];
    for (const m of text.matchAll(LINK)) {
        const href = (m[1] ?? '').split('#')[0] ?? '';
        if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
        out.push(path.posix.normalize(path.posix.join(dir, decodeURIComponent(href))).replace(/\/$/, ''));
    }
    return out;
}
function nodeMajor(text: string, pattern: RegExp): number | null {
    const m = pattern.exec(text);
    return m && m[1] ? Number(m[1]) : null;
}
function section(text: string, heading: RegExp): string {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex(l => /^## /.test(l) && heading.test(l));
    if (start < 0) return '';
    const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
    return lines.slice(start, end < 0 ? undefined : end).join('\n');
}

export function hubFindings(repo: DocsRepo): string[] {
    const found: string[] = [];
    const hub = repo.read(HUB);
    const pkgText = repo.read('developers/package.json');
    if (hub === null) return [HUB + ' is missing'];
    if (pkgText === null) return ['developers/package.json is missing'];
    const pkg: unknown = JSON.parse(pkgText);
    const field = (o: unknown, key: string): unknown => typeof o === 'object' && o !== null ? Object.getOwnPropertyDescriptor(o, key)?.value : undefined;
    const scripts: Record<string, string> = {};
    const rawScripts = field(pkg, 'scripts');
    if (typeof rawScripts === 'object' && rawScripts !== null)
        for (const [name, cmd] of Object.entries(rawScripts)) if (typeof cmd === 'string') scripts[name] = cmd;
    const enginesNode = field(field(pkg, 'engines'), 'node');

    const hubLinks = new Set(links(hub, 'developers'));
    for (const target of hubLinks) if (!repo.exists(target)) found.push(HUB + ' links a missing path: ' + target);
    for (const need of REQUIRED) if (!hubLinks.has(need)) found.push(HUB + ' does not link ' + need);
    for (const doc of repo.devDocs()) if (doc !== HUB && !hubLinks.has(doc)) found.push(HUB + ' does not link ' + doc);

    for (const m of hub.matchAll(/`([^`\n]+)`/g)) {
        const span = m[1] ?? '';
        const base = /\bcd developers &&/.test(span) ? 'developers' : '';
        for (const c of span.matchAll(/\bnode (\S+)/g)) {
            const file = c[1] ?? '';
            if (file.startsWith('-') || file.includes('<')) continue;
            const rel = path.posix.join(base, file);
            if (!repo.exists(rel)) found.push(HUB + ' command names a missing file: node ' + file);
        }
        for (const c of span.matchAll(/\bnpm (?:--prefix developers )?run ([\w:-]+)/g)) {
            const name = c[1] ?? '';
            if (!Object.hasOwn(scripts, name)) found.push(HUB + ' names an unknown npm script: ' + name);
        }
    }
    for (const [name, cmd] of Object.entries(scripts)) {
        for (const c of cmd.matchAll(/\bnode ([^\s-][^\s]*)/g))
            if (!repo.exists(path.posix.join('developers', c[1] ?? ''))) found.push('npm script ' + name + ' runs a missing file: ' + c[1]);
    }

    const engines = nodeMajor(typeof enginesNode === 'string' ? enginesNode : '', /^>=\s*(\d+)(?:\.\d+)*$/);
    if (engines === null) found.push('developers/package.json engines.node is not ">=N": ' + String(enginesNode));
    const stated: [string, RegExp][] = [[HUB, /\bNode (\d+) or newer/], ['developers/tests/README.md', /\bNeeds Node (\d+) or newer/]];
    for (const [rel, pattern] of stated) {
        const major = nodeMajor(repo.read(rel) ?? '', pattern);
        if (major !== engines) found.push(rel + ' states Node ' + String(major) + ', engines.node ' + String(engines));
    }

    const readme = section(repo.read('README.md') ?? '', /For Developers/);
    if (!readme) found.push('README.md has no For Developers section');
    const readmeLinks = new Set(links(readme, ''));
    for (const need of FOR_DEVELOPERS) if (!readmeLinks.has(need)) found.push('README.md For Developers does not link ' + need);
    return found;
}

function diskRepo(root: string): DocsRepo {
    const abs = (rel: string): string => path.join(root, ...rel.split('/'));
    return {
        read: rel => { try { return fs.readFileSync(abs(rel), 'utf8'); } catch { return null; } },
        exists: rel => fs.existsSync(abs(rel)),
        devDocs: () => fs.readdirSync(abs('developers')).filter(n => n.endsWith('.md')).sort().map(n => 'developers/' + n),
    };
}
/* the repository with some files replaced (null: deleted) */
function overlay(base: DocsRepo, changes: Record<string, string | null>): DocsRepo {
    const has = (rel: string): boolean => Object.hasOwn(changes, rel);
    return {
        read: rel => has(rel) ? changes[rel] ?? null : base.read(rel),
        exists: rel => has(rel) ? changes[rel] !== null : base.exists(rel),
        devDocs: () => base.devDocs().concat(Object.keys(changes).filter(r => /^developers\/[^/]+\.md$/.test(r) && changes[r] !== null && !base.exists(r))),
    };
}

let fail = 0;
const check = (name: string, ok: boolean, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info).slice(0, 1200) + ']'));
    if (!ok) fail++;
};

if (require.main === module) {
    const repo = diskRepo(ROOT);
    const findings = hubFindings(repo);
    check('developer hub: links, commands, npm scripts, Node version, README For Developers', findings.length === 0, findings.join('; '));

    const hub = repo.read(HUB) ?? '';
    const pkg = repo.read('developers/package.json') ?? '';
    const tests = repo.read('developers/tests/README.md') ?? '';
    const cases: [string, Record<string, string | null>][] = [
        ['a missing LIFECYCLE link', { [HUB]: hub.split('](LIFECYCLE.md)').join('](REPOSITORY.md)') }],
        ['a dead link', { [HUB]: hub + '\n[gone](no-such-file.md)\n' }],
        ['a command naming no file', { [HUB]: hub + '\n`node developers/tools/no-such-tool.js`\n' }],
        ['an unknown npm script', { [HUB]: hub + '\n`npm --prefix developers run no-such-script`\n' }],
        ['another Node major in tests/README', { 'developers/tests/README.md': tests.replace(/Needs Node \d+ or newer/, 'Needs Node 18 or newer') }],
        ['another engines.node', { 'developers/package.json': pkg.replace(/"node":\s*">=\d+"/, '"node": ">=20"') }],
        ['an unlinked developers/*.md', { 'developers/NEW-DOC.md': '# new\n' }],
        ['a For Developers section without AGENTS.md', { 'README.md': (repo.read('README.md') ?? '').split('](AGENTS.md)').join('](SYSTEM.md)') }],
    ];
    for (const [name, changes] of cases) {
        const altered = hubFindings(overlay(repo, changes));
        check('self-test fails on ' + name, altered.length > findings.length, altered.join('; '));
    }
    console.log(fail ? fail + ' failed' : 'all passed');
    process.exitCode = fail ? 1 : 0;
}
