#!/usr/bin/env node
/* Toolchain doctor: reports what the local checks and builds need, without changing anything.
 *   - Node: at least the engines.node major of developers/package.json (22);
 *   - TypeScript: the version developers/package.json pins (5.7.3), found by typecheck.js's resolver
 *     (developers/node_modules, the main checkout's from a linked worktree, the global npm root / tsc on the
 *     PATH); the build tools need its package, the checker alone is not enough;
 *   - @types/node: resolvable the same way (build-node-typescript.js compiles against it); another version
 *     than the pinned one is a warning;
 *   - the dev dependency contract (typecheck.js devDeps: package-lock.json = package.json, @types/node major
 *     = engines.node major);
 *   - for information: Chrome (only the release-only headless Chrome tests need it), git core.autocrlf
 *     (generated files are pinned to LF by .gitattributes) and a shallow clone (changelog-releases needs the
 *     full history).
 * Exit 1 when a required item is missing (each FAIL line names it), else 0.
 *   node developers/tools/doctor.js      (cd developers && npm run doctor) */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import tc = require('./typecheck');

const DEV = path.resolve(__dirname, '..');
const ROOT = path.resolve(DEV, '..');
const NPM_CI = 'cd developers && npm ci';

type Level = 'ok' | 'FAIL' | 'WARN' | 'info';
interface Finding { level: Level; text: string }

function git(args: string[]): string | null {
    try {
        return cp.execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
    } catch (e) { return null; }
}
function engineMajor(): number | null {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(DEV, 'package.json'), 'utf8')) as { engines?: { node?: string } };
        const m = /^>=\s*(\d+)/.exec(String((pkg.engines || {}).node || '').trim());
        return m ? Number(m[1]) : null;
    } catch (e) { return null; }
}
function nodeFinding(): Finding {
    const want = engineMajor(), have = Number(process.versions.node.split('.')[0]);
    if (want === null) return { level: 'FAIL', text: 'Node ' + process.versions.node + ': developers/package.json names no engines.node ">=<major>"' };
    return have >= want
        ? { level: 'ok', text: 'Node ' + process.versions.node + ' (engines.node >=' + want + ')' }
        : { level: 'FAIL', text: 'Node ' + process.versions.node + ' is older than engines.node >=' + want + ': install Node ' + want + ' or later' };
}
function typescriptFindings(): Finding[] {
    const { tsc, want, found } = tc.findTsc();
    if (!want) return [{ level: 'FAIL', text: 'TypeScript: developers/package.json pins no version (devDependencies.typescript)' }];
    if (!tsc) {
        return [{ level: 'FAIL', text: 'TypeScript ' + want + ' not found' + (found.length ? ' (found ' + found.join(', ') + ')' : '') +
            ': ' + NPM_CI + ' (or npm install -g typescript@' + want + ')' }];
    }
    const out: Finding[] = [{ level: 'ok', text: 'TypeScript ' + want + ' checker (' + (tsc.pre[0] || 'tsc on the PATH') + ')' }];
    const pkg = tc.resolvePackage('typescript', want);
    if (!pkg || !pkg.exact) {
        out.push({ level: 'FAIL', text: 'TypeScript ' + want + ' package for the build tools not found' +
            (pkg ? ' (found ' + pkg.found.join(', ') + ')' : '') + ': ' + NPM_CI });
    }
    return out;
}
function typesFinding(): Finding {
    const want = tc.devPin('@types/node');
    const t = tc.findTypesNode();
    if (!t) {
        return { level: 'FAIL', text: '@types/node not found (developers/node_modules, the main checkout, the global npm root): ' + NPM_CI };
    }
    return t.exact
        ? { level: 'ok', text: '@types/node ' + t.version + ' (' + t.where + ')' }
        : { level: 'WARN', text: '@types/node ' + t.version + ' (' + t.where + '), ' + want + ' pinned: ' + NPM_CI };
}
function chromeFinding(): Finding {
    try {
        const bench = require('../tests/lib/bench-client.js') as { findChrome(): string | undefined };
        const chrome = bench.findChrome();
        return chrome
            ? { level: 'info', text: 'Chrome ' + chrome + ' (release-only headless Chrome tests)' }
            : { level: 'info', text: 'Chrome not found: only the release-only headless Chrome tests need it (set CHROME_PATH)' };
    } catch (e) {
        return { level: 'info', text: 'Chrome not looked for (developers/tests/lib/bench-client.js not loadable)' };
    }
}
function gitFindings(): Finding[] {
    const inside = git(['rev-parse', '--is-inside-work-tree']);
    if (inside !== 'true') return [{ level: 'info', text: 'git: not a git checkout (core.autocrlf and clone depth not checked)' }];
    const autocrlf = git(['config', '--get', 'core.autocrlf']);
    const shallow = git(['rev-parse', '--is-shallow-repository']);
    return [
        { level: 'info', text: 'git core.autocrlf=' + (autocrlf || '(unset)') + ' (.gitattributes pins the generated files to LF)' },
        shallow === 'true'
            ? { level: 'WARN', text: 'git: shallow clone; changelog-releases needs the full history (git fetch --unshallow)' }
            : { level: 'info', text: 'git: full clone' }
    ];
}
function diagnose(): Finding[] {
    return [
        nodeFinding(),
        ...typescriptFindings(),
        typesFinding(),
        ...tc.devDeps().map((text): Finding => ({ level: 'FAIL', text })),
        chromeFinding(),
        ...gitFindings()
    ];
}
function main(): number {
    const findings = diagnose();
    for (const f of findings) console.log((f.level + '    ').slice(0, 5) + f.text);
    const failed = findings.filter(f => f.level === 'FAIL');
    console.log(failed.length ? 'doctor FAILED: ' + failed.length + ' required item(s) missing' : 'doctor ok');
    return failed.length ? 1 : 0;
}

const api = { diagnose, main };
Object.assign(module.exports, api);
if (require.main === module) process.exitCode = main();
export = api;
