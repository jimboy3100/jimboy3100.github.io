#!/usr/bin/env node
'use strict';
// Node CommonJS scripts (developer tooling and Node bot server scripts).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const classic = require('./build-typescript.js');
const DEV = path.resolve(__dirname, '..');
const ROOT = path.resolve(DEV, '..');
const slash = p => p.replace(/\\/g, '/');

const PROJECTS = Object.freeze([
    {
        owner: 'native-typescript-node',
        config: path.join(DEV, 'tsconfig.node.json'),
        baseDir: DEV,
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-node-emit'),
        outPrefix: 'developers/',
        sources: Object.freeze([
            'loader/build.ts', 'loader-build.ts', 'i18n/lib.ts',
            'i18n/extension.ts', 'skins/build-registry.ts',
            'i18n/build.ts', 'i18n/add.ts', 'i18n/todo.ts', 'i18n/merge.ts'
        ]),
        extraTracked: Object.freeze([])
    },
    {
        owner: 'native-typescript-bots',
        config: path.join(DEV, 'tsconfig.bots.json'),
        baseDir: path.join(ROOT, 'LMexpress/bots/agario-bots2'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-bots-emit'),
        outPrefix: 'LMexpress/bots/agario-bots2/',
        sources: Object.freeze([
            'algorithm.ts', 'buffers.ts', 'entity.ts', 'logger.ts',
            'process.ts', 'reader.ts', 'server-fast.ts', 'server.ts',
            'update-check.ts', 'writer.ts'
        ]),
        extraTracked: Object.freeze(['types/node-bots.d.ts', 'tsconfig.bots.json'])
    }
]);
const SOURCES = PROJECTS[0].sources;
const OUTPUTS = SOURCES.map(rel => 'developers/' + rel.replace(/\.ts$/, '.js'));

function sameSet(a, b) {
    return a.length === b.length && new Set(a).size === a.length &&
        new Set(b).size === b.length && a.every(x => b.includes(x));
}
function projectOutputs(proj) {
    return proj.sources.map(rel => proj.outPrefix + rel.replace(/\.ts$/, '.js'));
}
function validateConfig(ts, parsed, proj = PROJECTS[0]) {
    const o = parsed.options;
    const compiled = parsed.fileNames.filter(p => !/\.d\.ts$/.test(p));
    if (!sameSet(compiled.map(p => slash(path.relative(proj.baseDir, p))), proj.sources))
        throw new Error('Node source inventory differs from reviewed generator scope');
    if (o.target !== ts.ScriptTarget.ES2020 || o.module !== ts.ModuleKind.CommonJS ||
        o.moduleResolution !== ts.ModuleResolutionKind.Node10 ||
        path.resolve(o.rootDir || '') !== proj.baseDir || path.resolve(o.outDir || '') !== proj.cacheDir ||
        !o.strict || !o.exactOptionalPropertyTypes || !o.noImplicitReturns ||
        !o.noImplicitOverride || !o.noFallthroughCasesInSwitch ||
        o.skipLibCheck !== false || o.allowJs !== false || !o.noEmitOnError ||
        o.noEmit || o.declaration || o.declarationMap || o.sourceMap || o.inlineSourceMap ||
        o.incremental || o.composite || o.outFile || o.paths || o.plugins ||
        o.newLine !== ts.NewLineKind.LineFeed ||
        !sameSet(o.types || [], ['node']) ||
        !sameSet(o.lib || [], ['lib.es2020.d.ts']) ||
        ['noImplicitAny', 'strictNullChecks', 'strictFunctionTypes',
         'strictBindCallApply', 'strictPropertyInitialization',
         'noImplicitThis', 'useUnknownInCatchVariables', 'alwaysStrict']
            .some(k => o[k] === false))
        throw new Error('Unexpected or weakened Node compiler options');
    if (parsed.projectReferences && parsed.projectReferences.length)
        throw new Error('Node generator project must not reference another project');
}
function validateOwners(fixture, globMatcher, proj = PROJECTS[0]) {
    const outputs = projectOutputs(proj);
    const owners = fixture.generators.filter(g => g.id === proj.owner);
    if (owners.length !== 1 || !sameSet(owners[0].outputs, outputs))
        throw new Error('Node generator output ownership missing or inconsistent');
    for (const source of proj.sources) {
        if (!owners[0].inputs.includes(proj.outPrefix + source))
            throw new Error('Missing Node generator input: ' + source);
    }
    for (const other of fixture.generators) {
        if (other === owners[0]) continue;
        const matches = globMatcher(other.outputs);
        for (const out of outputs)
            if (matches(out)) throw new Error('Conflicting output owner: ' + out + ' / ' + other.id);
    }
}
function hash(file) {
    try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
function ensurePath(file) {
    const root = fs.realpathSync(ROOT);
    const parent = fs.realpathSync(path.dirname(file));
    const rel = path.relative(root, parent);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) ||
        (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()))
        throw new Error('Unsafe Node source/output path: ' + file);
}
function marker(source, code) {
    if (/\/\/\s*GENERATED by\b/i.test(code.slice(0, 500)))
        throw new Error('Unexpected generated marker in Node source: ' + source);
    const line = '// GENERATED by developers/tools/build-node-typescript.js from ' + source + '\n';
    const shebang = /^#![^\r\n]*\n/.exec(code);
    return shebang ? shebang[0] + line + code.slice(shebang[0].length) : line + code;
}
function buildProject(ts, proj) {
    const outputs = projectOutputs(proj);
    const before = new Map();
    function observe(file) {
        const p = path.resolve(file), value = hash(p);
        if (before.has(p) && before.get(p) !== value)
            throw new Error('Input changed during Node generation: ' + p);
        before.set(p, value);
    }
    const read = file => {
        observe(file);
        const value = ts.sys.readFile(file);
        observe(file);
        return value;
    };
    for (const rel of ['tsconfig.node.json', 'package.json', 'package-lock.json',
        'tools/build-node-typescript.js', 'tools/build-typescript.js',
        'audit/inventory.js', 'tests/fixtures/generated.json', ...proj.extraTracked]) observe(path.join(DEV, rel));
    for (const rel of proj.sources) {
        const src = path.join(proj.baseDir, rel), out = src.replace(/\.ts$/, '.js');
        ensurePath(src); ensurePath(out); observe(src); observe(out);
    }
    // Both the compiler's configuration reads and actual program reads are tracked.
    const raw = ts.readConfigFile(proj.config, read);
    if (raw.error) throw new Error(ts.flattenDiagnosticMessageText(raw.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(raw.config, { ...ts.sys, readFile: read }, DEV, undefined, proj.config);
    function fail(diagnostics) {
        const errors = diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error);
        if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
            getCanonicalFileName: x => x, getCurrentDirectory: () => DEV, getNewLine: () => '\n'
        }));
    }
    fail(parsed.errors);
    validateConfig(ts, parsed, proj);
    const fixture = JSON.parse(read(path.join(DEV, 'tests/fixtures/generated.json')));
    validateOwners(fixture, require('../audit/inventory').globMatcher, proj);
    const host = ts.createCompilerHost(parsed.options);
    host.readFile = read;
    const program = ts.createProgram(parsed.fileNames, parsed.options, host);
    fail(ts.getPreEmitDiagnostics(program));
    for (const sf of program.getSourceFiles()) {
        // Compiler may cache library files; do not omit their snapshot checks.
        observe(sf.fileName);
        if (read(sf.fileName) !== sf.text) {
            // TypeScript strips a leading BOM from source text.
            const actual = read(sf.fileName);
            if (typeof actual !== 'string' || actual.replace(/^\uFEFF/, '') !== sf.text)
                throw new Error('Compiler input changed: ' + sf.fileName);
        }
        if (!sf.isDeclarationFile && !proj.sources.includes(slash(path.relative(proj.baseDir, sf.fileName))))
            throw new Error('Unexpected non-declaration compiler input: ' + sf.fileName);
    }
    const products = new Map();
    const emitted = program.emit(undefined, (name, code, bom, _onError, sourceFiles) => {
        if (bom || !sourceFiles || sourceFiles.length !== 1)
            throw new Error('Unexpected Node emit shape: ' + name);
        const rel = slash(path.relative(proj.baseDir, sourceFiles[0].fileName));
        const source = proj.outPrefix + rel;
        const output = source.replace(/\.ts$/, '.js');
        if (!proj.sources.includes(rel) || path.resolve(name) !== path.join(proj.cacheDir, rel.replace(/\.ts$/, '.js')) ||
            !outputs.includes(output) || products.has(output))
            throw new Error('Unexpected or duplicate Node output: ' + name);
        const bytes = marker(source, code);
        new vm.Script(bytes, { filename: output });
        products.set(output, { source, output, bytes });
    });
    fail(emitted.diagnostics);
    if (emitted.emitSkipped || !sameSet([...products.keys()], outputs))
        throw new Error('Incomplete Node generator emission');
    return { products: outputs.map(p => products.get(p)), before };
}
function build(ts) {
    const products = [];
    const before = new Map();
    for (const proj of PROJECTS) {
        const res = buildProject(ts, proj);
        products.push(...res.products);
        for (const [k, v] of res.before) before.set(k, v);
    }
    return { products, before };
}
function main(argv) {
    if (argv.length !== 1 || !['--check', '--write'].includes(argv[0]))
        throw new Error('Usage: build-node-typescript.js --check | --write');
    const ts = classic.loadCompiler();
    const { products, before } = build(ts);
    classic.assertSameSnapshot(before, new Map([...before.keys()].map(p => [p, hash(p)])));
    if (argv[0] === '--write') {
        classic.publishProducts(products, before);
    } else {
        const stale = products.filter(p => {
            const file = path.join(ROOT, p.output);
            return !fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(p.bytes, 'utf8'));
        });
        if (stale.length) throw new Error('Stale Node outputs: ' + stale.map(p => p.output).join(', '));
    }
    console.log('Node TypeScript ' + argv[0] + ' ok: ' + products.length + ' CommonJS scripts');
}
module.exports = { PROJECTS, build, buildProject, validateConfig, validateOwners, sameSet, marker, SOURCES, OUTPUTS, main };
if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (e) { console.error(e.message); process.exitCode = 1; }
}
