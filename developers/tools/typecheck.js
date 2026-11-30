#!/usr/bin/env node
/* Type check (owner audit "new 6", ARCH-03; "new 7" build pilot). Two projects, nothing emitted:
 *   developers/tsconfig.check.json  plain engine files read as JavaScript (allowJs + checkJs, loose),
 *     the page's globals in developers/types/lm-globals.d.ts; each checked file starts with
 *     // @ts-check. GitHub Pages serves those files as they are.
 *   developers/tsconfig.json  the TypeScript sources in src/ (strict), the page globals they use in
 *     src/types/page.d.ts. developers/build/build.js builds them into their public classic scripts
 *     and runs this check through check() below (developers/build/README.md).
 *
 * The checker: developers/node_modules/typescript (cd developers && npm install, pinned in
 * developers/package.json), a typescript package Node finds from here, or the tsc command on the
 * PATH. Without one it says so and exits 0 (nothing to check against).
 *
 * To check one more plain JS file: add it to "files" in developers/tsconfig.check.json, start it with
 * // @ts-check, declare in lm-globals.d.ts the globals it uses by bare name, run this script and
 * fix what is a real error (a JSDoc cast is enough where the checker cannot know the type).
 *   node developers/tools/typecheck.js */
'use strict';
const path = require('path'), fs = require('fs'), cp = require('child_process');
const DEV = path.join(__dirname, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');
const SRC_CONFIG = path.join(DEV, 'tsconfig.json');

function findTsc() {
    for (const from of [DEV, __dirname]) {
        try { return { cmd: process.execPath, pre: [require.resolve('typescript/lib/tsc.js', { paths: [from] })] }; } catch (e) { }
    }
    try {
        const v = cp.execSync('tsc --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        if (/Version \d/.test(v)) return { cmd: 'tsc', pre: [], shell: true };
    } catch (e) { }
    return null;
}

/* the files a project checks: "files" of tsconfig.check.json, the .ts files of src/ for tsconfig.json */
function countFiles(config) {
    if (config === SRC_CONFIG) {
        const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) =>
            n + (e.isDirectory() ? walk(path.join(d, e.name)) : /\.ts$/.test(e.name) ? 1 : 0), 0);
        const src = path.join(DEV, '..', 'src');
        return fs.existsSync(src) ? walk(src) : 0;
    }
    return require(config).files.filter((f) => /\.js$/.test(f)).length;
}

/* one project: { ok, out, ms, files, errors } */
function check(tsc, config) {
    const t0 = Date.now();
    const r = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', config, '--pretty', 'false']), { encoding: 'utf8', shell: !!tsc.shell });
    const out = ((r.stdout || '') + (r.stderr || '')).trim();
    return { ok: r.status === 0, out, ms: Date.now() - t0, files: countFiles(config), errors: (out.match(/error TS\d+/g) || []).length };
}

function version(tsc) {
    return cp.spawnSync(tsc.cmd, tsc.pre.concat(['--version']), { encoding: 'utf8', shell: !!tsc.shell }).stdout.trim();
}

module.exports = { findTsc, check, version, CONFIG, SRC_CONFIG };

if (require.main === module) {
    const tsc = findTsc();
    if (!tsc) {
        console.log('typecheck skipped: no TypeScript checker found (cd developers && npm install)');
        process.exit(0);
    }
    const v = version(tsc);
    let failed = 0;
    for (const [name, config] of [['js', CONFIG], ['src', SRC_CONFIG]]) {
        const r = check(tsc, config);
        if (r.ok) { console.log('typecheck ok (' + name + '): ' + r.files + ' files, ' + v + ' (' + r.ms + ' ms)'); continue; }
        console.log(r.out);
        console.log('typecheck FAILED (' + name + ', ' + v + ', ' + r.errors + ' errors)');
        failed++;
    }
    process.exit(failed ? 1 : 0);
}
