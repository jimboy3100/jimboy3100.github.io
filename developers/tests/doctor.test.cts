/* The toolchain doctor (developers/tools/doctor.js) and the toolchain resolution and source globs of
 * developers/tools/build-node-typescript.js, in temporary layouts (seconds; nothing is compiled):
 *   - with no @types/node anywhere, doctor exits 1 and names @types/node, and the build prints exactly one
 *     'cd developers && npm ci' line (no TS2688 / TS2307 lists);
 *   - with a fake resolvable layout (typescript and @types/node at their pinned versions), doctor exits 0;
 *   - a PixiJS bundle of another version than the pixi.js types pin is a dev dependency contract break;
 *   - a test file dropped into developers/tests is a build source without a list edit, and the explicit
 *     inventories (tsconfig "files", tests/fixtures/generated.json) are brought up to date in place.
 * The global npm root is pointed at an empty folder (npm_config_prefix) and git discovery stops above the
 * layout, so the machine's own installation does not leak in. */
'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

/* the parts of developers/tools/build-node-typescript.js this suite uses (a runtime require: the tools are
   another compiler project) */
interface SourceGlob { dir: string; exclude: readonly string[] }
interface NodeTsProject {
    owner: string; config: string; baseDir: string; outPrefix: string;
    sources: readonly string[]; globs: readonly SourceGlob[];
}
const build = require('../tools/build-node-typescript.js') as {
    PROJECTS: readonly NodeTsProject[];
    globSources(baseDir: string, globs: readonly SourceGlob[]): string[];
    validateGlobs(proj: NodeTsProject): void;
    syncConfigText(text: string, proj: NodeTsProject): string;
    syncFixtureText(text: string, projects: readonly NodeTsProject[]): string;
};

const DEV = path.join(__dirname, '..');
const TOOLS = ['doctor.js', 'typecheck.js', 'build-node-typescript.js', 'build-typescript.js', 'publish-snapshot.js'];
const pkg = JSON.parse(fs.readFileSync(path.join(DEV, 'package.json'), 'utf8')) as { devDependencies: Record<string, string> };

interface Layout { root: string; dev: string; env: NodeJS.ProcessEnv }
function put(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
}
/* a copy of the tools and package files, and the PixiJS bundle name and _lmPixiVer the pixi.js pin is
 * checked against; resolvable: fake typescript and @types/node packages */
function layout(resolvable: boolean): Layout {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-doctor-'));
    const dev = path.join(root, 'developers');
    for (const t of TOOLS) put(path.join(dev, 'tools', t), fs.readFileSync(path.join(DEV, 'tools', t), 'utf8'));
    for (const f of ['package.json', 'package-lock.json']) put(path.join(dev, f), fs.readFileSync(path.join(DEV, f), 'utf8'));
    const pixi = pkg.devDependencies['pixi.js'];
    put(path.join(root, 'LMexpress', 'vendor', 'pixi-' + pixi + '.min.js'), '');
    put(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-init.ts'), "        _lmPixiVer: '" + pixi + "',\n");
    if (resolvable) {
        const nm = path.join(dev, 'node_modules');
        put(path.join(nm, 'typescript', 'package.json'), JSON.stringify({ name: 'typescript', version: pkg.devDependencies['typescript'] }));
        put(path.join(nm, 'typescript', 'lib', 'tsc.js'), "'use strict';\n");
        put(path.join(nm, '@types', 'node', 'package.json'), JSON.stringify({ name: '@types/node', version: pkg.devDependencies['@types/node'] }));
    }
    const prefix = path.join(root, 'npm-global');
    fs.mkdirSync(prefix);
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(npm_config_prefix|chrome_path|git_dir|git_work_tree)$/i.test(k)) env[k] = v;
    env['npm_config_prefix'] = prefix;
    env['GIT_CEILING_DIRECTORIES'] = path.dirname(root);
    return { root, dev, env };
}
function run(l: Layout, script: string, args: string[]): { status: number | null; out: string } {
    const r = cp.spawnSync(process.execPath, [path.join(l.dev, 'tools', script), ...args],
        { cwd: l.root, env: l.env, encoding: 'utf8', timeout: 60000 });
    return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

nodeTest.test('doctor exits 1 and names @types/node when it does not resolve', () => {
    const l = layout(false);
    try {
        const r = run(l, 'doctor.js', []);
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, /^FAIL +@types\/node not found.*cd developers && npm ci/m);
        assert.match(r.out, /doctor FAILED/);
    } finally { fs.rmSync(l.root, { recursive: true, force: true }); }
});

nodeTest.test('doctor exits 0 with a fake resolvable layout', () => {
    const l = layout(true);
    try {
        const r = run(l, 'doctor.js', []);
        assert.equal(r.status, 0, r.out);
        assert.match(r.out, new RegExp('^ok +TypeScript ' + pkg.devDependencies['typescript'].replace(/\./g, '\\.') + ' checker', 'm'));
        assert.match(r.out, new RegExp('^ok +@types/node ' + pkg.devDependencies['@types/node'].replace(/\./g, '\\.') + ' ', 'm'));
        assert.match(r.out, /^info +git: not a git checkout/m);
        assert.doesNotMatch(r.out, /^(FAIL|WARN)/m);
        assert.match(r.out, /doctor ok/);
    } finally { fs.rmSync(l.root, { recursive: true, force: true }); }
});

nodeTest.test('doctor reports a dev dependency contract break', () => {
    const l = layout(true);
    try {
        const file = path.join(l.dev, 'package.json');
        const p = JSON.parse(fs.readFileSync(file, 'utf8')) as { engines?: { node: string } };
        p.engines = { node: '>=20' };
        fs.writeFileSync(file, JSON.stringify(p));
        const r = run(l, 'doctor.js', []);
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, /^FAIL +devdeps: @types\/node major \d+ differs from the engines\.node major 20/m);
    } finally { fs.rmSync(l.root, { recursive: true, force: true }); }
});

nodeTest.test('doctor reports a PixiJS bundle that the pixi.js types pin does not match', () => {
    const l = layout(true);
    try {
        const vendor = path.join(l.root, 'LMexpress', 'vendor');
        fs.renameSync(path.join(vendor, 'pixi-' + pkg.devDependencies['pixi.js'] + '.min.js'), path.join(vendor, 'pixi-0.0.1.min.js'));
        const r = run(l, 'doctor.js', []);
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, /^FAIL +devdeps: package\.json pins pixi\.js \S+ but LMexpress\/vendor has pixi-0\.0\.1\.min\.js/m);
    } finally { fs.rmSync(l.root, { recursive: true, force: true }); }
});

nodeTest.test('build-node-typescript prints exactly one npm ci hint when @types/node does not resolve', () => {
    const l = layout(false);
    try {
        const r = run(l, 'build-node-typescript.js', ['--check']);
        assert.equal(r.status, 1, r.out);
        const lines = r.out.split(/\r?\n/).filter(s => s.trim());
        assert.equal(lines.length, 1, r.out);
        assert.match(lines[0], /@types\/node/);
        assert.match(lines[0], /run: cd developers && npm ci$/);
        assert.doesNotMatch(r.out, /TS\d{4}/);
    } finally { fs.rmSync(l.root, { recursive: true, force: true }); }
});

nodeTest.test('a test dropped into developers/tests is a source without a list edit', () => {
    const tests = build.PROJECTS.find(p => p.owner === 'native-typescript-tests');
    assert.ok(tests);
    assert.ok(tests.sources.includes('doctor.test.cts'), 'this suite is found by the glob');
    assert.ok(!tests.sources.includes('lib/bench-scene.ts') && !tests.sources.some(s => s.startsWith('probes/')));
    const node = build.PROJECTS.find(p => p.owner === 'native-typescript-node');
    assert.ok(node && node.sources.includes('tools/doctor.ts'));

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-node-glob-'));
    try {
        for (const f of ['a.ts', 'new.test.cts', 'types.d.ts', 'notes.md', 'lib/helper.ts', 'lib/scene.ts', 'probes/p.ts'])
            put(path.join(root, 'tests', f), 'export {};\n');
        const globs = [{ dir: '', exclude: [] }, { dir: 'lib/', exclude: ['scene.ts'] }];
        const sources = build.globSources(path.join(root, 'tests'), globs);
        assert.deepEqual(sources, ['a.ts', 'new.test.cts', 'lib/helper.ts']);
        const proj = {
            ...tests, globs, sources,
            config: path.join(root, 'tsconfig.tests.json'), baseDir: path.join(root, 'tests')
        };
        /* a stale exclusion fails */
        build.validateGlobs(proj);
        assert.throws(() => build.validateGlobs({ ...proj, globs: [{ dir: 'lib/', exclude: ['gone.ts'] }] }), /Stale Node source exclusion/);
        /* tsconfig "files": the gone entry leaves, the new ones are appended, the layout and line ends stay */
        const config = '{\r\n  "compilerOptions": { "types": ["node"] },\r\n  "files": [\r\n    "tests/gone.ts",\r\n    "tests/a.ts",\r\n    "tests/probes/p.ts"\r\n  ]\r\n}\r\n';
        assert.equal(build.syncConfigText(config, proj),
            '{\r\n  "compilerOptions": { "types": ["node"] },\r\n  "files": [\r\n    "tests/a.ts",\r\n    "tests/probes/p.ts",\r\n' +
            '    "tests/new.test.cts",\r\n    "tests/lib/helper.ts"\r\n  ]\r\n}\r\n');
        const synced = build.syncConfigText(config, proj);
        assert.equal(build.syncConfigText(synced, proj), synced, 'an up-to-date inventory is left byte for byte');
        /* the generated.json owner: outputs follow the sources, inputs keep their non-source entries */
        const fixture = JSON.stringify({ generators: [{
            id: tests.owner,
            outputs: ['developers/tests/a.js', 'developers/tests/gone.js'],
            inputs: ['developers/tsconfig.tests.json', 'developers/tests/a.ts', 'developers/tests/gone.ts']
        }] }, null, 2) + '\n';
        const next = JSON.parse(build.syncFixtureText(fixture, [proj])) as { generators: Array<{ outputs: string[]; inputs: string[] }> };
        assert.deepEqual(next.generators[0].outputs,
            ['developers/tests/a.js', 'developers/tests/new.test.cjs', 'developers/tests/lib/helper.js']);
        assert.deepEqual(next.generators[0].inputs,
            ['developers/tsconfig.tests.json', 'developers/tests/a.ts', 'developers/tests/new.test.cts', 'developers/tests/lib/helper.ts']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
