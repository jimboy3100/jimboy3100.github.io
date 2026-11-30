#!/usr/bin/env node
/* Build of the TypeScript sources in src/ ("new 7" phase 1/2 pilot). Each entry of ENTRIES is
 * bundled by esbuild into its public file as a classic script (an IIFE, no import/export left), so
 * the URL in play.html / LMexpress.html and the window.* API stay what they were; then the strict
 * type check of src/ runs (developers/tools/typecheck.js, developers/tsconfig.json). esbuild only
 * strips the types, tsc checks them: both are needed.
 *
 *   node developers/build/build.js            build every entry, write the files that changed, type check
 *   node developers/build/build.js --check    build in memory and fail when a generated file differs
 *                                             from what its source produces (edited by hand, or the
 *                                             source changed without a build); writes nothing
 *
 * Tools: developers/node_modules (cd developers && npm ci), versions pinned in developers/package.json.
 * How to migrate one more module: developers/build/README.md. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const DEV = path.join(ROOT, 'developers');

/* source (TypeScript entry) -> public output (classic script). globals: the window.* names the
 * entry must assign (its public API, checked in the output). */
const ENTRIES = [
    {
        source: 'src/engine/mergetimer/index.ts',
        output: 'LMexpress/engine/mergetimer.js',
        format: 'iife',
        globals: ['ExternalScripts', 'MergeTimerController']
    }
];

const TARGET = 'es2020';
const header = (source) => '// Generated from ' + source + '; edit the TypeScript source and run node developers/build/build.js\n';
const lf = (s) => s.replace(/\r\n/g, '\n');

function loadEsbuild() {
    let esbuild;
    try { esbuild = require(require.resolve('esbuild', { paths: [DEV] })); } catch (e) { return { error: 'esbuild is not installed (cd developers && npm ci)' }; }
    const pinned = require(path.join(DEV, 'package.json')).devDependencies.esbuild;
    if (esbuild.version !== pinned) return { error: 'esbuild ' + esbuild.version + ' is installed, developers/package.json pins ' + pinned + ' (cd developers && npm ci)' };
    return { esbuild };
}

/* the generated text of one entry */
async function bundle(esbuild, entry) {
    if (entry.format !== 'iife') throw new Error(entry.source + ': format ' + entry.format + ' (only iife: public files are classic scripts)');
    const r = await esbuild.build({
        absWorkingDir: ROOT,
        entryPoints: [entry.source],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: TARGET,
        charset: 'utf8',
        legalComments: 'none',
        write: false,
        logLevel: 'silent'
    });
    let js = lf(r.outputFiles[0].text);
    /* the module body is strict code (ES module); keep it strict as a classic script, inside the
     * IIFE like the hand-written files ("use strict" first in the function) */
    const open = '(() => {\n';
    if (!js.startsWith(open)) throw new Error(entry.source + ': esbuild output does not start with ' + JSON.stringify(open));
    js = open + '  "use strict";\n' + js.slice(open.length);
    if (/^\s*(import|export)\b/m.test(js)) throw new Error(entry.source + ': import/export left in the output (a classic script has none)');
    for (const g of entry.globals) {
        if (js.indexOf('window.' + g + ' = ') < 0) throw new Error(entry.source + ': the output does not assign window.' + g);
    }
    return header(entry.source) + js;
}

function firstDiff(a, b) {
    const x = a.split('\n'), y = b.split('\n');
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        if (x[i] !== y[i]) return 'line ' + (i + 1) + ': file ' + JSON.stringify(x[i] === undefined ? '<end>' : x[i]) + ', source gives ' + JSON.stringify(y[i] === undefined ? '<end>' : y[i]);
    }
    return '';
}

async function main() {
    const checkOnly = process.argv.includes('--check');
    const tools = loadEsbuild();
    if (tools.error) {
        console.log((checkOnly ? 'build check skipped: ' : 'build FAILED: ') + tools.error);
        process.exit(checkOnly ? 0 : 1);
    }
    const t0 = Date.now();
    const built = [];
    for (const entry of ENTRIES) built.push({ entry, text: await bundle(tools.esbuild, entry) });
    const bundleMs = Date.now() - t0;
    tools.esbuild.stop();

    let bad = 0, written = 0;
    for (const { entry, text } of built) {
        const file = path.join(ROOT, entry.output);
        const now = fs.existsSync(file) ? lf(fs.readFileSync(file, 'utf8')) : null;
        if (now === text) continue;
        if (checkOnly) {
            bad++;
            console.log('FAIL ' + entry.output + ' differs from ' + entry.source + (now === null ? ' (missing)' : ' (' + firstDiff(now, text) + ')'));
            continue;
        }
        fs.writeFileSync(file, text);
        written++;
        console.log('wrote ' + entry.output);
    }
    if (checkOnly) {
        console.log((bad ? 'build check FAILED: ' : 'build check ok: ') + (ENTRIES.length - bad) + '/' + ENTRIES.length + ' generated files match their source (bundle ' + bundleMs + ' ms)' +
            (bad ? '; run node developers/build/build.js and commit the source with the generated file' : ''));
        process.exit(bad ? 1 : 0);
    }
    console.log('bundle: ' + ENTRIES.length + ' entries, ' + written + ' written, ' + bundleMs + ' ms (esbuild ' + tools.esbuild.version + ')');

    const typecheck = require(path.join(DEV, 'tools', 'typecheck.js'));
    const tsc = typecheck.findTsc();
    if (!tsc) { console.log('typecheck FAILED: no TypeScript checker (cd developers && npm ci)'); process.exit(1); }
    const r = typecheck.check(tsc, typecheck.SRC_CONFIG);
    if (!r.ok) { console.log(r.out); console.log('typecheck FAILED (src, ' + r.errors + ' errors, ' + r.ms + ' ms)'); process.exit(1); }
    console.log('typecheck ok (src): ' + r.files + ' files, ' + typecheck.version(tsc) + ' (' + r.ms + ' ms)');
}

main().catch((e) => { console.log('build FAILED: ' + (e && e.message || e)); process.exit(1); });
