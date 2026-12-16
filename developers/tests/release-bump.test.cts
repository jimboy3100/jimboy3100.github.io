/* The version step (developers/tools/release.js --bump, build-release G5) on a temporary copy of this checkout
 * (its tracked text files; images, audio and archives are left out; developers/node_modules is linked), with the
 * real build tools:
 *   - --bump below the current OgVer exits 1 and writes nothing, before and after the bump;
 *   - --dry prints the plan (the literal and the commit title, no ?v=) and writes nothing (no file of the copy
 *     changes its size, time, id or, for the four files the test watches, its bytes);
 *   - --bump <next> rewrites the one OgVer literal and never play.html (no URL carries a ?v= version query:
 *     owner rule 2026-12-16), the build regenerates history-badges.js and the hash ledger, nothing else changes,
 *     and release-identity.js and build-typescript.js --check then pass in the copy;
 *   - a second --bump <next> is a no-op;
 *   - planBump refuses a first-party ?v= in play.html and a malformed version, and finishes a bump whose build
 *     did not run.
 * About 80 s: build-typescript.js --write type-checks the whole browser project. */
'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import crypto = require('node:crypto');
import cp = require('node:child_process');

interface BumpPlan { errors: string[]; literalChanged: boolean; buildNeeded: boolean; noop: boolean; badgesTs: string }
interface ReleaseApi { planBump(texts: { badgesTs: string; badgesJs: string; play: string }, version: string): BumpPlan }
interface Run { status: number | null; out: string }

const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const release: ReleaseApi = require('../tools/release.js');
const BADGES = 'LMexpress/engine/core/stats/history-badges.ts';
const BADGES_JS = 'LMexpress/engine/core/stats/history-badges.js';
const LEDGER = 'developers/tests/fixtures/generated-hashes.json';
const TS_MAPS = 'knowledge/ts-source-maps.json';
/* binary files no step reads */
const SKIP = /\.(png|jpe?g|gif|webp|avif|bmp|ico|mp4|webm|mp3|wav|ogg|apk|zip|xpi|crx|psd|ttf|otf|eot)$/i;

let copy = '';
let link = '';

function makeCopy(): string {
    const modules = path.join(DEV, 'node_modules');
    assert.ok(fs.existsSync(path.join(modules, 'typescript')), 'developers/node_modules/typescript is missing: cd developers && npm ci');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-release-bump-'));
    const files = cp.execFileSync('git', ['-C', ROOT, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
    const dirs = new Set<string>();
    for (const rel of files) {
        if (SKIP.test(rel) || rel.startsWith('developers/node_modules/')) continue;
        const src = path.join(ROOT, rel);
        let st: fs.Stats;
        try { st = fs.lstatSync(src); } catch (e) { continue; }
        if (!st.isFile()) continue;
        const dst = path.join(root, rel), dir = path.dirname(dst);
        if (!dirs.has(dir)) { fs.mkdirSync(dir, { recursive: true }); dirs.add(dir); }
        fs.copyFileSync(src, dst);
    }
    link = path.join(root, 'developers', 'node_modules');
    fs.symlinkSync(fs.realpathSync(modules), link, 'junction');
    return root;
}
function removeCopy(): void {
    if (!copy) return;
    try { fs.unlinkSync(link); } catch (e) { try { fs.rmdirSync(link); } catch (e2) { /* rmSync below does not follow it either */ } }
    fs.rmSync(copy, { recursive: true, force: true });
    copy = '';
}
/* every file of the copy (the node_modules link is not followed) with its size, modification time and file id:
 * a write changes them even when it writes the same bytes, a rename-publish changes the id; the four files
 * the bump writes are compared byte for byte as well */
function snapshot(root: string): Map<string, string> {
    const out = new Map<string, string>();
    const walk = (rel: string): void => {
        for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
            const child = rel ? rel + '/' + ent.name : ent.name;
            if (ent.isSymbolicLink()) continue;
            // the builds' local, git-ignored cache (BUILD-FAST) is not a file of the checkout
            if (child === 'developers/.cache') continue;
            if (ent.isDirectory()) walk(child);
            else if (ent.isFile()) {
                const st = fs.statSync(path.join(root, child), { bigint: true });
                out.set(child, st.size + ' ' + st.mtimeNs + ' ' + st.ino);
            }
        }
    };
    walk('');
    for (const rel of [BADGES, BADGES_JS, LEDGER, TS_MAPS, 'play.html']) {
        out.set(rel + ' sha256', crypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex'));
    }
    return out;
}
function changed(a: Map<string, string>, b: Map<string, string>): string[] {
    const keys = new Set([...a.keys(), ...b.keys()]);
    return [...keys].filter(k => a.get(k) !== b.get(k)).sort();
}
function env(root: string): NodeJS.ProcessEnv {
    const e: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(git_dir|git_work_tree|git_index_file)$/i.test(k)) e[k] = v;
    e['GIT_CEILING_DIRECTORIES'] = path.dirname(root);
    return e;
}
function node(root: string, script: string, args: string[]): Run {
    const r = cp.spawnSync(process.execPath, [path.join(root, script), ...args],
        { cwd: root, env: env(root), encoding: 'utf8', timeout: 300000, maxBuffer: 1 << 26 });
    return { status: r.status, out: (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error) : '') };
}
const bump = (args: string[]): Run => node(copy, 'developers/tools/release.js', args);
const read = (rel: string): string => fs.readFileSync(path.join(copy, rel), 'utf8');
function literal(text: string): string {
    const all = [...text.matchAll(/window\.OgVer\s*=\s*(\d+(?:\.\d+)?)\s*;/g)];
    assert.equal(all.length, 1, 'one OgVer literal');
    return all[0]?.[1] || '';
}

nodeTest.before(() => { copy = makeCopy(); });
nodeTest.after(() => { removeCopy(); });

/* the checkout's OgVer and the version one step above it (above any OgVer of the history) */
const CURRENT = literal(fs.readFileSync(path.join(ROOT, BADGES), 'utf8'));
const NEXT = (Number(CURRENT) + 0.001).toFixed(3);
const BELOW = (Number(CURRENT) - 0.001).toFixed(3);
let start = '';

nodeTest.test('--bump below the current OgVer exits 1 and writes nothing', () => {
    start = literal(read(BADGES));
    assert.ok(Number(start) < Number(NEXT), 'the checkout OgVer ' + start + ' is below ' + NEXT);
    const before = snapshot(copy);
    const r = bump(['--bump', BELOW]);
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes('refused: ' + BELOW + ' is below the current OgVer'), r.out);
    assert.deepEqual(changed(before, snapshot(copy)), []);
});

nodeTest.test('--bump ' + NEXT + ' --dry prints the plan and writes nothing', () => {
    const before = snapshot(copy);
    const r = bump(['--bump', NEXT, '--dry']);
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes('play.html: not written'), r.out);
    assert.ok(r.out.includes(BADGES + ': 1 literal'), r.out);
    assert.ok(r.out.includes('commit title: Version ' + NEXT), r.out);
    assert.doesNotMatch(r.out, /\?v=/);
    assert.doesNotMatch(r.out, /== release bump/);
    assert.deepEqual(changed(before, snapshot(copy)), []);
});

nodeTest.test('--bump ' + NEXT + ' changes the one literal and never play.html; release-identity and build-typescript --check pass', () => {
    const before = snapshot(copy);
    const play = read('play.html'), badges = read(BADGES);
    const r = bump(['--bump', NEXT]);
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes('release bump done: OgVer ' + NEXT + ', 1 literal;'), r.out);
    assert.ok(r.out.includes('commit title: Version ' + NEXT), r.out);
    /* the literal only; play.html and every other byte stay */
    assert.equal(read('play.html'), play);
    assert.doesNotMatch(read('play.html'), /legendmod\.ml\/[^"'\s]*\?v=/);
    assert.equal(read(BADGES), badges.replace(/(window\.OgVer\s*=\s*)\d+(?:\.\d+)?(\s*;)/, '$1' + NEXT + '$2'));
    const lines = (t: string): string[] => t.split('\n');
    assert.equal(lines(read(BADGES)).filter((l, i) => l !== lines(badges)[i]).length, 1, 'one line of ' + BADGES);
    assert.equal(literal(read(BADGES_JS)), NEXT);
    assert.deepEqual(changed(before, snapshot(copy)), [LEDGER, BADGES_JS, BADGES, TS_MAPS].flatMap(f => [f, f + ' sha256']).sort());
    const nextMaps = JSON.parse(read(TS_MAPS)) as { files?: Record<string, { ts: string; outputSha256: string; m: string }> };
    assert.equal(nextMaps.files?.[BADGES_JS]?.outputSha256, crypto.createHash('sha256').update(read(BADGES_JS).replace(/\r\n/g, '\n')).digest('hex'));
    const identity = node(copy, 'developers/tests/release-identity.js', []);
    assert.equal(identity.status, 0, identity.out);
    assert.ok(identity.out.includes('OgVer ' + String(Number(NEXT)) + '; no first-party ?v='), identity.out);
    const check = node(copy, 'developers/tools/build-typescript.js', ['--check']);
    assert.equal(check.status, 0, check.out);
});

nodeTest.test('a second --bump ' + NEXT + ' is a no-op', () => {
    const before = snapshot(copy);
    const r = bump(['--bump', NEXT]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /nothing to do \(no-op/);
    assert.doesNotMatch(r.out, /== release bump/);
    assert.deepEqual(changed(before, snapshot(copy)), []);
});

nodeTest.test('--bump ' + CURRENT + ' after the bump exits 1 and writes nothing', () => {
    const before = snapshot(copy);
    const r = bump(['--bump', CURRENT]);
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes('refused: ' + CURRENT + ' is below the current OgVer ' + NEXT), r.out);
    assert.deepEqual(changed(before, snapshot(copy)), []);
});

nodeTest.test('planBump: a first-party ?v= in play.html, a malformed version, a bump whose build did not run', () => {
    const ts = 'x;\nwindow.OgVer = 3.7091;\n', js = '// GENERATED\nwindow.OgVer = 3.7091;\n';
    const page = '<script src="https://www.legendmod.ml/a.js"></script>\n<a href="https://www.youtube.com/watch?v=abc">v</a>\n';
    const ok = release.planBump({ badgesTs: ts, badgesJs: js, play: page }, '3.710');
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.badgesTs, 'x;\nwindow.OgVer = 3.710;\n');
    const queried = release.planBump({ badgesTs: ts, badgesJs: js, play: page + '<link href="//legendmod.ml/c.css?v=3.708">\n' }, '3.710');
    assert.match(queried.errors.join('\n'), /play\.html:3: c\.css\?v=3\.708: no URL carries a \?v= version query/);
    assert.match(release.planBump({ badgesTs: ts, badgesJs: js, play: page }, '3.7x').errors.join('\n'), /needs a version number/);
    /* the literal was written, the build stopped: the same version runs the build only */
    const half = release.planBump({ badgesTs: ok.badgesTs, badgesJs: js, play: page }, '3.710');
    assert.deepEqual(half.errors, []);
    assert.deepEqual([half.literalChanged, half.buildNeeded, half.noop], [false, true, false]);
    const done = release.planBump({ badgesTs: ok.badgesTs, badgesJs: js.replace('3.7091', '3.710'), play: page }, '3.710');
    assert.equal(done.noop, true);
});
