#!/usr/bin/env node
/* Type check without a build step (owner audit "new 6", ARCH-03): the TypeScript checker reads a
 * few plain engine files as JavaScript (allowJs + checkJs, noEmit: nothing is compiled, GitHub Pages
 * keeps serving the files as they are). The files and options are developers/tsconfig.check.json,
 * the page's globals developers/types/lm-globals.d.ts; each checked file starts with // @ts-check.
 *
 * The checker is not part of the repository. This script uses, in this order:
 *   developers/node_modules/typescript (cd developers && npm install --no-save typescript),
 *   a typescript package Node finds from here, or the tsc command on the PATH (npm i -g typescript).
 * Without one it says so and exits 0 (nothing to check against).
 *
 * To check one more file: add it to "files" in developers/tsconfig.check.json, start it with
 * // @ts-check, declare in lm-globals.d.ts the globals it uses by bare name, run this script and
 * fix what is a real error (a JSDoc cast is enough where the checker cannot know the type).
 *   node developers/tools/typecheck.js */
'use strict';
const path = require('path'), cp = require('child_process');
const DEV = path.join(__dirname, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');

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

const tsc = findTsc();
if (!tsc) {
    console.log('typecheck skipped: no TypeScript checker found (cd developers && npm install --no-save typescript, or npm i -g typescript)');
    process.exit(0);
}
const t0 = Date.now();
const r = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', CONFIG, '--pretty', 'false']), { encoding: 'utf8', shell: !!tsc.shell });
const out = ((r.stdout || '') + (r.stderr || '')).trim();
const version = cp.spawnSync(tsc.cmd, tsc.pre.concat(['--version']), { encoding: 'utf8', shell: !!tsc.shell }).stdout.trim();
const files = require(CONFIG).files.filter((f) => /\.js$/.test(f)).length;
if (r.status === 0) {
    console.log('typecheck ok: ' + files + ' files, ' + version + ' (' + (Date.now() - t0) + ' ms)');
    process.exit(0);
}
console.log(out);
console.log('typecheck FAILED (' + version + ', ' + (out.match(/error TS\d+/g) || []).length + ' errors)');
process.exit(1);
