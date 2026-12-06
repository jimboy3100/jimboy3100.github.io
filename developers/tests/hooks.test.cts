/* The local git hooks (developers/hooks/commit-msg and pre-commit, developers/tools/hooks.js), each case in its
 * own temporary repository; commits go through real `git commit` with `-c core.hooksPath=<this checkout's
 * developers/hooks>`, so the sh wrappers run too:
 *   - a Co-Authored-By trailer or an attribution line is refused, a clean message (comments included) passes;
 *   - a window.OgVer change titled 'fix: x' is refused, 'Version 3.710' passes;
 *   - a staged hand edit to a classic TypeScript output makes pre-commit exit 1, the output regenerated
 *     from an edited source passes, a staged syntax error fails;
 *   - install / uninstall / status report and set only the repository's own core.hooksPath;
 *   - the global git config is untouched (a fake GIT_CONFIG_GLOBAL file and the user's own file, compared
 *     byte for byte). */
'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

/* the parts of developers/tools/build-typescript.js used to regenerate an output (another compiler project) */
const bt = require('../tools/build-typescript.js') as {
    loadCompiler(): unknown;
    compileClassic(ts: unknown, source: string, fileName: string): string;
    emitArtifact(row: { source: string; output: string }, source: string, code: string): string;
};

const ROOT = path.join(__dirname, '..', '..');
const HOOKS = path.join(ROOT, 'developers', 'hooks');
const TOOL = path.join(ROOT, 'developers', 'tools', 'hooks.js');
const PAIR = { source: 'LMexpress/modules/utils/html-escape.ts', output: 'LMexpress/modules/utils/html-escape.js' };
const OGVER = 'LMexpress/engine/core/stats/history-badges.ts';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-hooks-'));
const fakeGlobal = path.join(scratch, 'global.gitconfig');
fs.writeFileSync(fakeGlobal, '[core]\n\thooksPath = /global/hooks/must/stay\n[user]\n\tname = Global Person\n');
const globalBefore = fs.readFileSync(fakeGlobal);
const userGlobal = path.join(os.homedir(), '.gitconfig');
const userGlobalBefore = fs.existsSync(userGlobal) ? fs.readFileSync(userGlobal) : null;
const env: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k)) env[k] = v;
env['GIT_CONFIG_GLOBAL'] = fakeGlobal;
env['GIT_CONFIG_NOSYSTEM'] = '1';
env['GIT_CEILING_DIRECTORIES'] = scratch;

interface Run { status: number | null; out: string }
interface Repo {
    dir: string;
    git(...args: string[]): Run;
    put(rel: string, text: string): void;
    commit(msg: string): Run;
    hooks(...args: string[]): Run;
}
let n = 0;
function repo(): Repo {
    const dir = path.join(scratch, 'r' + (++n));
    fs.mkdirSync(dir);
    const run = (file: string, args: string[]): Run => {
        const r = cp.spawnSync(file, args, { cwd: dir, env, encoding: 'utf8', timeout: 120000 });
        return { status: r.status, out: (r.stdout || '') + (r.stderr || '') + (r.error ? r.error.message : '') };
    };
    const git = (...args: string[]): Run => run('git', args);
    const put = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    };
    for (const a of [['init', '-q', '-b', 'master'], ['config', 'user.name', 'Fixture'], ['config', 'user.email', 'fixture@example.invalid'],
        ['config', 'core.autocrlf', 'false'], ['config', 'commit.gpgsign', 'false']]) assert.equal(git(...a).status, 0);
    return {
        dir, git, put,
        commit: (msg: string): Run => git('-c', 'core.hooksPath=' + HOOKS, 'commit', '-q', '-m', msg),
        hooks: (...args: string[]): Run => run(process.execPath, [TOOL, ...args])
    };
}
function base(r: Repo, files: Record<string, string>): void {
    for (const [rel, text] of Object.entries(files)) r.put(rel, text);
    assert.equal(r.git('add', '.').status, 0);
    const c = r.git('commit', '-q', '--no-verify', '-m', 'base');
    assert.equal(c.status, 0, c.out);
}

/* a failing assertion in an after hook leaves the exit code at 0: the global config is checked by the last test */
nodeTest.after(() => { fs.rmSync(scratch, { recursive: true, force: true }); });

nodeTest.test('commit-msg refuses Co-Authored-By trailers and attribution lines, a clean message passes', () => {
    const r = repo();
    base(r, { 'notes.txt': 'a\n' });
    r.put('notes.txt', 'b\n');
    r.git('add', 'notes.txt');
    let c = r.commit('docs: notes\n\nBody line.\n\nCo-Authored-By: X <x@example.invalid>');
    assert.notEqual(c.status, 0, c.out);
    assert.match(c.out, /FAIL line 5: attribution trailer "Co-Authored-By: X/);
    c = r.commit('docs: notes\n\nGenerated with [Some Tool](https://example.invalid)');
    assert.notEqual(c.status, 0, c.out);
    assert.match(c.out, /attribution line/);
    c = r.commit('docs: notes\n\nWritten with an AI assistant.');
    assert.notEqual(c.status, 0, c.out);
    /* a real body line that merely contains such words, Signed-off-by and comment lines are fine */
    const msg = path.join(r.dir, 'msg.txt');
    fs.writeFileSync(msg, 'docs: notes\n\nThe label made by drawPixiFood the first frame that draws one, as slots 2+ already did.\n\n' +
        'Signed-off-by: Fixture <fixture@example.invalid>\n# Co-Authored-By: a comment git drops\n');
    const direct = r.hooks('commit-msg', msg);
    assert.equal(direct.status, 0, direct.out);
    c = r.commit('docs: notes\n\nA clean body.');
    assert.equal(c.status, 0, c.out);
    assert.equal(r.git('log', '-1', '--format=%s').out.trim(), 'docs: notes');
});

nodeTest.test('commit-msg refuses an OgVer change unless the title is exactly "Version <OgVer>"', () => {
    const r = repo();
    const ogver = (v: string): string => '// @ts-check\n/* badges */\nwindow.OgVer = ' + v + ';\nconst kept = 1;\n';
    base(r, { [OGVER]: ogver('3.709'), [OGVER.replace(/\.ts$/, '.js')]: '// GENERATED\n' + ogver('3.709') });
    r.put(OGVER, ogver('3.710'));
    r.put(OGVER.replace(/\.ts$/, '.js'), '// GENERATED\n' + ogver('3.710'));
    r.git('add', '-A');
    let c = r.commit('fix: x');
    assert.notEqual(c.status, 0, c.out);
    assert.match(c.out, /window\.OgVer changes from 3\.709 to 3\.710 .*the title must be exactly "Version 3\.710"/);
    c = r.commit('Version 3.7101');
    assert.notEqual(c.status, 0, c.out);
    c = r.commit('Version 3.710');
    assert.equal(c.status, 0, c.out);
    /* another change of the same files that keeps the value needs no version title */
    r.put(OGVER, ogver('3.710') + '// more\n');
    r.git('add', '-A');
    c = r.commit('fix: y');
    assert.equal(c.status, 0, c.out);
});

nodeTest.test('pre-commit: a staged hand edit to a generated .js exits 1, a regenerated output passes', () => {
    const r = repo();
    const src = fs.readFileSync(path.join(ROOT, PAIR.source), 'utf8');
    const out = fs.readFileSync(path.join(ROOT, PAIR.output), 'utf8');
    const ts = bt.loadCompiler();
    assert.equal(bt.emitArtifact(PAIR, src, bt.compileClassic(ts, src, PAIR.source)), out.replace(/\r\n/g, '\n'), 'the fixture pair is a plain emission');
    base(r, {
        'developers/typescript.sources.json': fs.readFileSync(path.join(ROOT, 'developers/typescript.sources.json'), 'utf8'),
        [PAIR.source]: src, [PAIR.output]: out.replace(/\r\n/g, '\n')
    });
    r.put(PAIR.output, out.replace(/\r\n/g, '\n') + '// hand edit\n');
    r.git('add', PAIR.output);
    const direct = r.hooks('pre-commit');
    assert.equal(direct.status, 1, direct.out);
    assert.match(direct.out, /FAIL staged classic TypeScript outputs/);
    assert.match(direct.out, /html-escape\.js is not what build-typescript\.js writes from the staged .*html-escape\.ts \(hand edit of a generated file\?\)/);
    let c = r.commit('fix: hand edit');
    assert.notEqual(c.status, 0, c.out);
    assert.match(c.out, /pre-commit FAILED/);
    /* the source edited and its output regenerated: both staged, the commit passes */
    const edited = src + '/* one more comment */\n';
    r.put(PAIR.source, edited);
    r.put(PAIR.output, bt.emitArtifact(PAIR, edited, bt.compileClassic(ts, edited, PAIR.source)));
    r.git('add', PAIR.source, PAIR.output);
    c = r.commit('utils: one more comment');
    assert.equal(c.status, 0, c.out);
    /* a source change without its output is stale */
    r.put(PAIR.source, edited + '/* again */\n');
    r.git('add', PAIR.source);
    c = r.commit('utils: stale output');
    assert.notEqual(c.status, 0, c.out);
    assert.match(c.out, /html-escape\.js is not what build-typescript\.js writes/);
    r.git('reset', '-q', '--hard');
    /* node --check runs on the staged bytes: a syntax error fails, its fix in the working tree alone does not help */
    r.put('tools/x.cjs', 'module.exports = (;\n');
    r.git('add', 'tools/x.cjs');
    r.put('tools/x.cjs', 'module.exports = 1;\n');
    const syn = r.hooks('pre-commit');
    assert.equal(syn.status, 1, syn.out);
    assert.match(syn.out, /FAIL node --check of 1 staged script\(s\)[^\n]*\n\s+tools\/x\.cjs/);
    r.git('add', 'tools/x.cjs');
    const fixed = r.hooks('pre-commit');
    assert.equal(fixed.status, 0, fixed.out);
    assert.match(fixed.out, /^ok   node --check of 1 staged script/m);
});

nodeTest.test('install, uninstall and status set and report only the local core.hooksPath', () => {
    const r = repo();
    base(r, {
        'developers/hooks/commit-msg': fs.readFileSync(path.join(HOOKS, 'commit-msg'), 'utf8'),
        'developers/hooks/pre-commit': fs.readFileSync(path.join(HOOKS, 'pre-commit'), 'utf8')
    });
    const local = (): string => r.git('config', '--local', '--get', 'core.hooksPath').out.trim();
    /* install needs every hook wrapper, pre-push included */
    let s = r.hooks('install');
    assert.equal(s.status, 1, s.out);
    assert.match(s.out, /developers\/hooks\/pre-push missing/);
    assert.equal(local(), '');
    base(r, { 'developers/hooks/pre-push': fs.readFileSync(path.join(HOOKS, 'pre-push'), 'utf8') });
    s = r.hooks('status');
    assert.equal(s.status, 0, s.out);
    assert.match(s.out, /^hooks: not installed \(node developers\/tools\/hooks\.js install\)/m);
    s = r.hooks('install');
    assert.equal(s.status, 0, s.out);
    assert.equal(local(), 'developers/hooks');
    assert.match(r.hooks('status').out, /^hooks: installed \(core\.hooksPath = developers\/hooks\)/m);
    /* the effective value in this repository is the local one; the fake global keeps its own */
    assert.equal(r.git('config', '--global', '--get', 'core.hooksPath').out.trim(), '/global/hooks/must/stay');
    s = r.hooks('uninstall');
    assert.equal(s.status, 0, s.out);
    assert.equal(local(), '');
    assert.match(r.hooks('status').out, /^hooks: not installed/m);
    /* another hooks folder is reported and left alone */
    r.git('config', '--local', 'core.hooksPath', '.husky');
    assert.match(r.hooks('status').out, /^hooks: not installed \(core\.hooksPath = \.husky, another hooks folder\)/m);
    assert.equal(r.hooks('install').status, 1);
    assert.equal(r.hooks('uninstall').status, 0);
    assert.equal(local(), '.husky');
    /* a repository without the hook files is refused */
    const bare = repo();
    assert.equal(bare.hooks('install').status, 1);
    assert.equal(bare.git('config', '--local', '--get', 'core.hooksPath').out.trim(), '');
});

nodeTest.test('the hook wrappers are LF sh scripts that run developers/tools/hooks.js', () => {
    for (const h of ['commit-msg', 'pre-commit', 'pre-push']) {
        const text = fs.readFileSync(path.join(HOOKS, h), 'utf8');
        assert.ok(text.startsWith('#!/bin/sh\n') && !text.includes('\r'), h);
        assert.match(text, new RegExp('exec node "\\$\\(dirname "\\$0"\\)/\\.\\./tools/hooks\\.js" ' + h));
    }
    const mode = cp.spawnSync('git', ['ls-files', '-s', '--', 'developers/hooks'], { cwd: ROOT, encoding: 'utf8' }).stdout;
    for (const line of mode.split('\n').filter(Boolean)) assert.match(line, /^100755 /, 'executable in the index: ' + line);
});

/* last: the tests above ran install, uninstall, status and both hooks */
nodeTest.test('the global git config is untouched (the fake GIT_CONFIG_GLOBAL file and the user own file, byte for byte)', () => {
    assert.deepEqual(fs.readFileSync(fakeGlobal), globalBefore, 'the global git config changed');
    assert.deepEqual(fs.existsSync(userGlobal) ? fs.readFileSync(userGlobal) : null, userGlobalBefore, 'the user global git config changed');
});
