#!/usr/bin/env node
/* Type check (owner audit "new 6", ARCH-03; "new 7" build pilot and typed contracts). Two projects,
 * nothing emitted:
 *   developers/tsconfig.check.json  plain engine files read as JavaScript (allowJs + checkJs, strict),
 *     the page's globals and domain contracts in developers/types/ (lm-globals.d.ts references one
 *     .d.ts per domain); each checked file starts with // @ts-check. GitHub Pages serves those files
 *     as they are.
 *   developers/tsconfig.json  the TypeScript sources in src/ (strict), the page globals they use in
 *     src/types/page.d.ts. developers/build/build.js builds them into their public classic scripts
 *     and runs this check through check() below (developers/build/README.md).
 *
 * Before the checker (command line only), two quick checks that need no TypeScript:
 *   - developers/types/settings.generated.d.ts is up to date with LM_SETTINGS_SCHEMA / DEFAULTS
 *     (node developers/tools/gen-settings-types.js writes it);
 *   - the contracts list what the code has: LmCounterName = the counter NAMES of profiler.js,
 *     LmServerType = LM_REPLAY_PROTOCOLS (replay-runtime.js, every serverType connect() sets).
 *
 * The checker: developers/node_modules/typescript (cd developers && npm install, pinned in
 * developers/package.json), a typescript package Node finds from here, or the tsc command on the
 * PATH. Without one it says so after the quick checks and exits with their result.
 *
 * To check one more plain JS file: add it to "files" in developers/tsconfig.check.json, start it with
 * // @ts-check, declare in developers/types/ the globals it uses by bare name, run this script and
 * fix what is a real error with JSDoc (@param / @type; a cast only where the code has already
 * checked the value, with a comment). No @ts-ignore, no `any` without a comment saying why.
 *   node developers/tools/typecheck.js */
'use strict';
const path = require('path'), fs = require('fs'), cp = require('child_process');
const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');
const SRC_CONFIG = path.join(DEV, 'tsconfig.json');

/* the string literals of `type Name = 'a' | 'b';` in a .d.ts / of the first [...] after a marker in a file */
function unionOf(file, name) {
    const m = new RegExp('type ' + name + ' = ([^;]+);').exec(fs.readFileSync(path.join(DEV, 'types', file), 'utf8'));
    return m ? (m[1].match(/'[^']*'/g) || []).map((s) => s.slice(1, -1)).sort() : [];
}
function arrayAfter(file, marker) {
    const s = fs.readFileSync(path.join(ROOT, file), 'utf8'), i = s.indexOf(marker);
    const m = i < 0 ? null : /\[([^\]]*)\]/.exec(s.slice(i));
    return m ? (m[1].match(/'[^']*'/g) || []).map((x) => x.slice(1, -1)).sort() : [];
}
/* the contract checks: a list of problems (empty: ok) */
function contracts() {
    const problems = [];
    const stale = require('./gen-settings-types.js').check();
    if (stale) problems.push(stale);
    const same = (what, a, b) => { if (!a.length || a.join() !== b.join()) problems.push(what + ': ' + a.join(',') + ' (types) vs ' + b.join(',') + ' (code)'); };
    same('LmCounterName (types/counters.d.ts) != profiler.js NAMES', unionOf('counters.d.ts', 'LmCounterName'),
        arrayAfter('LMexpress/engine/core/world/profiler.js', 'var NAMES = '));
    same('LmServerType (types/connection.d.ts) != LM_REPLAY_PROTOCOLS', unionOf('connection.d.ts', 'LmServerType'),
        arrayAfter('LMexpress/engine/core/replay/replay-runtime.js', 'var LM_REPLAY_PROTOCOLS = '));
    return problems;
}

function findTsc() {
    for (const from of [DEV, __dirname]) {
        try {
            const js = require.resolve('typescript/lib/tsc.js', { paths: [from] });
            return { cmd: process.execPath, pre: [js], version: 'Version ' + require(path.join(path.dirname(js), '..', 'package.json')).version };
        } catch (e) { }
    }
    try {
        const v = cp.execSync('tsc --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        if (/Version \d/.test(v)) return { cmd: 'tsc', pre: [], shell: true, version: v.trim() };
    } catch (e) { }
    return null;
}

/* the files a project checks: "files" of tsconfig.check.json, the .ts files of src/ for tsconfig.json */
function countFiles(config) {
    if (config === SRC_CONFIG) {
        const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) =>
            n + (e.isDirectory() ? walk(path.join(d, e.name)) : /\.ts$/.test(e.name) ? 1 : 0), 0);
        const src = path.join(ROOT, 'src');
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

/* the checker's version line (findTsc knows it without starting tsc) */
function version(tsc) {
    return tsc.version || cp.spawnSync(tsc.cmd, tsc.pre.concat(['--version']), { encoding: 'utf8', shell: !!tsc.shell }).stdout.trim();
}

module.exports = { findTsc, check, version, contracts, CONFIG, SRC_CONFIG };

if (require.main === module) {
    const t0 = Date.now();
    const secs = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
    const problems = contracts();
    if (problems.length) {
        console.log(problems.join('\n'));
        console.log('typecheck FAILED (' + problems.length + ' contract errors, ' + secs() + ')');
        process.exit(1);
    }
    const tsc = findTsc();
    if (!tsc) {
        console.log('contracts ok; typecheck skipped: no TypeScript checker found (cd developers && npm install)');
        process.exit(0);
    }
    const v = version(tsc);
    let failed = 0;
    for (const [name, config] of [['js', CONFIG], ['src', SRC_CONFIG]]) {
        const r = check(tsc, config);
        if (r.ok) { console.log('typecheck ok (' + name + '): ' + r.files + ' files strict, 0 errors, ' + v + ' (' + r.ms + ' ms)'); continue; }
        console.log(r.out);
        console.log('typecheck FAILED (' + name + ', ' + v + ', ' + r.errors + ' errors)');
        failed++;
    }
    if (!failed) console.log('contracts ok (' + secs() + ')');
    process.exit(failed ? 1 : 0);
}
