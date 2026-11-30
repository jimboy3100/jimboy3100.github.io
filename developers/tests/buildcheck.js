/* Generated files match their TypeScript source: node developers/build/build.js --check rebuilds
 * every entry of developers/build/build.js in memory and fails when a public generated file
 * (e.g. LMexpress/engine/mergetimer.js) differs, so nobody edits a generated file by hand.
 * Skipped (exit 0) without the build tools (cd developers && npm ci).
 * node developers/tests/buildcheck.js */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const DEV = path.join(__dirname, '..');
if (!fs.existsSync(path.join(DEV, 'node_modules', 'esbuild'))) {
    console.log('buildcheck skipped: developers/node_modules is not installed (cd developers && npm ci)');
    process.exit(0);
}
const r = cp.spawnSync(process.execPath, [path.join(DEV, 'build', 'build.js'), '--check'], { encoding: 'utf8' });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status === 0 ? 0 : 1);
