/* The local git hooks (developers/hooks/commit-msg, pre-commit and pre-push, developers/tools/hooks.js), each case
 * in its own temporary repository; commits and pushes go through real `git commit` / `git push` (to a temporary
 * bare remote) with `-c core.hooksPath=<this checkout's developers/hooks>`, so the sh wrappers run too:
 *   - a Co-Authored-By trailer or an attribution line is refused, a clean message (comments included) passes;
 *   - a window.OgVer change titled 'fix: x' is refused, 'Version 3.710' passes;
 *   - a staged hand edit to a classic TypeScript output makes pre-commit exit 1, the output regenerated
 *     from an edited source passes, a staged syntax error fails;
 *   - pre-push: a pushed stale classic output exits 1 and names the file, a clean push exits 0, a failing test
 *     (a stub verify.js) is refused until known-failures.json lists it, LM_PREPUSH_SKIP=<reason> is logged,
 *     a pushed sha other than HEAD is refused, and --dry lists the steps without running them;
 *   - install / uninstall / status report and set only the repository's own core.hooksPath and merge driver;
 *   - with the merge driver, a merge of two branches that both changed one generated output and the hash ledger
 *     (merge=ours in .gitattributes) leaves no conflict markers and keeps our side, the .ts merges as text;
 *     without it the same merge conflicts; the post-merge and post-rewrite hooks run (an amend builds nothing);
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

/* developers/hooks holds exactly these wrappers (checked below); install needs every one */
const HOOK_NAMES = ['commit-msg', 'pre-commit', 'pre-push', 'post-merge', 'post-rewrite'];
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
delete env['LM_PREPUSH_SKIP'];
delete env['LM_WORKFLOW_APPROVAL'];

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
    base(r, Object.fromEntries(HOOK_NAMES.filter((h) => h !== 'pre-push').map((h) => ['developers/hooks/' + h, fs.readFileSync(path.join(HOOKS, h), 'utf8')])));
    const local = (): string => r.git('config', '--local', '--get', 'core.hooksPath').out.trim();
    const driver = (): string => r.git('config', '--local', '--get', 'merge.ours.driver').out.trim();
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
    assert.equal(driver(), 'true');
    assert.match(r.hooks('status').out, /^hooks: installed \(core\.hooksPath = developers\/hooks\)\nmerge driver: installed/m);
    /* the effective value in this repository is the local one; the fake global keeps its own */
    assert.equal(r.git('config', '--global', '--get', 'core.hooksPath').out.trim(), '/global/hooks/must/stay');
    s = r.hooks('uninstall');
    assert.equal(s.status, 0, s.out);
    assert.equal(local(), '');
    assert.equal(driver(), '');
    assert.match(r.hooks('status').out, /^hooks: not installed[^\n]*\nmerge driver: not installed/m);
    /* a merge driver of another meaning is refused, not overwritten */
    r.git('config', '--local', 'merge.ours.driver', 'my-tool %A');
    assert.equal(r.hooks('install').status, 1);
    assert.equal(driver(), 'my-tool %A');
    assert.equal(local(), '');
    r.git('config', '--local', '--unset', 'merge.ours.driver');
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

/* a temp repository whose base commit is on master of a temp bare remote (origin, fetched); push() runs the
   real `git push` with this checkout's developers/hooks, so the pre-push wrapper runs */
interface PushRepo extends Repo {
    push(refspec: string, extra?: NodeJS.ProcessEnv): Run;
    remoteMaster(): string;
    head(): string;
    commitAll(msg: string): void;
}
function pushRepo(files: Record<string, string>): PushRepo {
    const r = repo();
    base(r, files);
    const remote = path.join(scratch, 'remote' + n + '.git');
    assert.equal(cp.spawnSync('git', ['init', '-q', '--bare', remote], { env }).status, 0);
    for (const a of [['remote', 'add', 'origin', remote], ['push', '-q', '--no-verify', 'origin', 'HEAD:master'], ['fetch', '-q', 'origin']]) {
        const g = r.git(...a);
        assert.equal(g.status, 0, g.out);
    }
    const rev = (args: string[]): string => r.git(...args).out.trim();
    return Object.assign(r, {
        push: (refspec: string, extra: NodeJS.ProcessEnv = {}): Run => {
            const p = cp.spawnSync('git', ['-c', 'core.hooksPath=' + HOOKS, 'push', 'origin', refspec],
                { cwd: r.dir, env: { ...env, ...extra }, encoding: 'utf8', timeout: 120000 });
            return { status: p.status, out: (p.stdout || '') + (p.stderr || '') + (p.error ? p.error.message : '') };
        },
        remoteMaster: (): string => rev(['--git-dir', remote, 'rev-parse', 'master']),
        head: (): string => rev(['rev-parse', 'HEAD']),
        commitAll: (msg: string): void => {
            assert.equal(r.git('add', '-A').status, 0);
            const c = r.git('commit', '-q', '--no-verify', '-m', msg);
            assert.equal(c.status, 0, c.out);
        }
    });
}

nodeTest.test('pre-push: a stale generated output in the pushed range is refused and named, a clean push passes', () => {
    const src = fs.readFileSync(path.join(ROOT, PAIR.source), 'utf8');
    const out = fs.readFileSync(path.join(ROOT, PAIR.output), 'utf8').replace(/\r\n/g, '\n');
    const r = pushRepo({
        'developers/typescript.sources.json': fs.readFileSync(path.join(ROOT, 'developers/typescript.sources.json'), 'utf8'),
        [PAIR.source]: src, [PAIR.output]: out
    });
    const before = r.remoteMaster();
    r.put(PAIR.output, out + '// hand edit\n');
    r.commitAll('fix: hand edit');
    let p = r.push('HEAD:master');
    assert.equal(p.status, 1, p.out);
    assert.match(p.out, /FAIL pushed classic TypeScript outputs/);
    assert.match(p.out, /LMexpress\/modules\/utils\/html-escape\.js is not what build-typescript\.js writes from the pushed .*html-escape\.ts/);
    assert.match(p.out, /pre-push FAILED/);
    assert.equal(r.remoteMaster(), before, 'the remote is unchanged');
    /* the source edited and its output regenerated on top: the push passes */
    const ts = bt.loadCompiler();
    const edited = src + '/* one more comment */\n';
    r.put(PAIR.source, edited);
    r.put(PAIR.output, bt.emitArtifact(PAIR, edited, bt.compileClassic(ts, edited, PAIR.source)));
    r.commitAll('utils: one more comment');
    p = r.push('HEAD:master');
    assert.equal(p.status, 0, p.out);
    assert.match(p.out, /^ok   pushed classic TypeScript outputs/m);
    assert.match(p.out, /^pre-push ok/m);
    assert.equal(r.remoteMaster(), r.head());
});

nodeTest.test('pre-push: a failing test is refused in LM_PREPUSH_FULL=1, skipped in default fast mode, and passes once known-failures.json lists it', () => {
    /* a stub verify.js judges a failing test 'stubfail' with this checkout's known-failures.js against the temp
       repository's own list, as verify.js --changed --run does */
    const stub = "'use strict';\nconst path = require('node:path');\n" +
        'const kf = require(' + JSON.stringify(path.join(ROOT, 'developers', 'tests', 'lib', 'known-failures.js')) + ');\n' +
        "const table = kf.loadKnownFailures(path.join(__dirname, '..', 'tests', 'fixtures', 'known-failures.json'));\n" +
        "const j = kf.judge(table.get('stubfail'), false, 'FAIL stubfail: the stub test fails\\n');\n" +
        "console.log(j.verdict + ' stubfail ' + j.note + ' args ' + process.argv.slice(2).join(' '));\n" +
        "process.exitCode = j.verdict === 'FAIL' ? 1 : 0;\n";
    const KF = 'developers/tests/fixtures/known-failures.json';
    const r = pushRepo({ 'developers/tools/verify.js': stub, [KF]: '{ "failures": [] }\n', 'notes.txt': 'a\n' });
    const before = r.remoteMaster();
    r.put('notes.txt', 'b\n');
    r.commitAll('docs: notes');
    let p = r.push('HEAD:master', { LM_PREPUSH_FULL: '1' });
    assert.equal(p.status, 1, p.out);
    assert.match(p.out, /FAIL verify\.js --changed --run --budget 30[^\n]*\n\s+FAIL stubfail/);
    assert.match(p.out, /args --changed --run --base [0-9a-f]{40} --budget 30/);
    assert.equal(r.remoteMaster(), before);
    /* default fast mode runs only the essential fast checks without verify.js */
    p = r.push('HEAD:master');
    assert.equal(p.status, 0, p.out);
    assert.doesNotMatch(p.out, /stubfail/);
    r.put(KF, JSON.stringify({ failures: [{ test: 'stubfail', reason: 'the stub fails', owner: 'fixture', expiry: '2099-12-31' }] }) + '\n');
    r.commitAll('tests: stubfail is known');
    p = r.push('HEAD:master', { LM_PREPUSH_FULL: '1' });
    assert.equal(p.status, 0, p.out);
    assert.match(p.out, /^ok   verify\.js --changed --run --budget 30/m);
    assert.equal(r.remoteMaster(), r.head());
});

nodeTest.test('pre-push: LM_PREPUSH_SKIP=<reason> is logged, a bare 1 is refused, a pushed sha other than HEAD is refused', () => {
    const r = pushRepo({ 'notes.txt': 'a\n' });
    const first = r.head();
    r.put('notes.txt', 'b\n');
    r.commitAll('docs: notes');
    let p = r.push('HEAD:master', { LM_PREPUSH_SKIP: '1' });
    assert.equal(p.status, 1, p.out);
    assert.match(p.out, /LM_PREPUSH_SKIP needs a reason in words/);
    assert.equal(r.remoteMaster(), first);
    p = r.push('HEAD:master', { LM_PREPUSH_SKIP: 'docs only' });
    assert.equal(p.status, 0, p.out);
    assert.match(p.out, /pre-push SKIPPED: docs only/);
    assert.equal(r.remoteMaster(), r.head());
    const log = fs.readFileSync(path.join(r.dir, '.git', 'lm-prepush-skips.log'), 'utf8');
    assert.match(log, new RegExp('^\\d{4}-\\d\\d-\\d\\dT[^\\t]+\\t' + r.head() + '\\trefs/heads/master\\tdocs only\\n$'));
    /* the tools read the working tree: an older sha is refused */
    p = r.push(first + ':refs/heads/x');
    assert.equal(p.status, 1, p.out);
    assert.match(p.out, /pre-push checks the working tree: check out [0-9a-f]{12} or push HEAD/);
});

nodeTest.test('pre-push --dry lists the fast gate by default and the full gate with --full without running them', () => {
    const t = Date.now();
    const fast = cp.spawnSync(process.execPath, [TOOL, 'pre-push', '--dry'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(fast.status, 0, fast.stdout + fast.stderr);
    assert.ok(Date.now() - t < 5000, 'took ' + (Date.now() - t) + ' ms');
    for (const re of [/node developers\/tests\/secrets\.js/, /node developers\/audit\/deletion-guard\.js \S+ HEAD/, /^pre-push --dry: \d+ step\(s\), nothing run$/m]) assert.match(fast.stdout, re);
    for (const absent of [/typecheck\.js/, /generated\.js/, /public-url-contract\.js/, /verify\.js/]) assert.doesNotMatch(fast.stdout, absent);
    const full = cp.spawnSync(process.execPath, [TOOL, 'pre-push', '--dry', '--full'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(full.status, 0, full.stdout + full.stderr);
    for (const re of [/node developers\/tests\/generated\.js --base \S+/, /node developers\/tests\/settings\.js/, /node developers\/tests\/secrets\.js/, /node developers\/tools\/typecheck\.js/,
        /node developers\/audit\/deletion-guard\.js \S+ HEAD/, /node developers\/tests\/public-url-contract\.js/, /node developers\/tests\/loader-contract\.js/,
        /node developers\/tests\/release-identity\.js/, /node developers\/tools\/verify\.js --changed --run --base \S+ --budget 30/,
        /^pre-push --dry: \d+ step\(s\), nothing run$/m]) assert.match(full.stdout, re);
});

nodeTest.test('merge=ours outputs merge without conflict markers once the driver is installed; the post-merge hook runs', () => {
    const attrs = 'gen/a.js merge=ours\nledger.json merge=ours\n';
    const files = (ts: string, js: string, ledger: string): Record<string, string> => ({ 'gen/a.ts': ts, 'gen/a.js': js, 'ledger.json': ledger });
    const ts0 = 'export {};\nconst a = 1;\n\n\n\nconst b = 2;\n';
    function branches(r: Repo): void {
        base(r, { '.gitattributes': attrs, ...files(ts0, '// GENERATED\nconst a = 1;\nconst b = 2;\n', '{"a":"0"}\n') });
        r.git('checkout', '-q', '-b', 'theirs');
        for (const [rel, text] of Object.entries(files(ts0.replace('b = 2', 'b = 3'), '// GENERATED\nconst a = 1;\nconst b = 3;\n', '{"a":"theirs"}\n'))) r.put(rel, text);
        assert.equal(r.git('commit', '-q', '--no-verify', '-am', 'theirs').status, 0);
        r.git('checkout', '-q', 'master');
        for (const [rel, text] of Object.entries(files(ts0.replace('a = 1', 'a = 4'), '// GENERATED\nconst a = 4;\nconst b = 2;\n', '{"a":"ours"}\n'))) r.put(rel, text);
        assert.equal(r.git('commit', '-q', '--no-verify', '-am', 'ours').status, 0);
    }
    /* without the driver: the generated output and the ledger conflict */
    const plain = repo();
    branches(plain);
    const conflict = plain.git('merge', '--no-edit', 'theirs');
    assert.notEqual(conflict.status, 0, conflict.out);
    assert.match(fs.readFileSync(path.join(plain.dir, 'gen/a.js'), 'utf8'), /^<<<<<<< /m);
    /* with the driver (hooks.js install): no conflict markers, our side of the outputs, the merged source */
    const r = repo();
    branches(r);
    for (const h of HOOK_NAMES) r.put('developers/hooks/' + h, fs.readFileSync(path.join(HOOKS, h), 'utf8'));
    assert.equal(r.hooks('install').status, 0);
    /* git runs commit-msg and post-merge of this checkout's developers/hooks (the copies above have no hooks.js) */
    const merged = r.git('-c', 'core.hooksPath=' + HOOKS, 'merge', '--no-edit', 'theirs');
    assert.equal(merged.status, 0, merged.out);
    assert.match(merged.out, /^post-merge build ok/m);
    assert.equal(fs.readFileSync(path.join(r.dir, 'gen/a.ts'), 'utf8'), 'export {};\nconst a = 4;\n\n\n\nconst b = 3;\n');
    assert.equal(fs.readFileSync(path.join(r.dir, 'gen/a.js'), 'utf8'), '// GENERATED\nconst a = 4;\nconst b = 2;\n');
    assert.equal(fs.readFileSync(path.join(r.dir, 'ledger.json'), 'utf8'), '{"a":"ours"}\n');
    assert.equal(r.git('diff', '--name-only', '--diff-filter=U').out.trim(), '');
    /* the hook entries: no builder in this repository, so only the summary (exit 0 whatever the build says) */
    const pm = r.hooks('post-merge');
    assert.equal(pm.status, 0, pm.out);
    assert.match(pm.out, /^post-merge: building the generated outputs from the merged TypeScript sources \(sources changed since ORIG_HEAD\)/m);
    assert.match(pm.out, /^post-merge build ok/m);
    const amend = r.hooks('post-rewrite', 'amend');
    assert.equal(amend.status, 0, amend.out);
    assert.equal(amend.out, '');
    assert.match(r.hooks('post-rewrite', 'rebase').out, /^post-rewrite \(rebase\) build ok/m);
});

nodeTest.test('LM-BUILD-R03: ordinary tests and file lists pass; protected edits, removal and stale approvals fail', () => {
    const r = repo();
    const policy = 'developers/performance-budget.json';
    const cfg = 'developers/tsconfig.node.json';
    base(r, { [policy]: '{}\n', 'AGENTS.md': 'policy\n', [cfg]: '{"compilerOptions":{"strict":true},"files":["a.ts"]}\n' });
    r.put('developers/tests/new-test.ts', 'export {};\n');
    r.put(cfg, '{"compilerOptions":{"strict":true},"files":["a.ts","tests/new-test.ts"]}\n');
    assert.equal(r.git('add', '.').status, 0);
    const ordinary = r.hooks('workflow-review', '--staged');
    assert.equal(ordinary.status, 0, ordinary.out);
    assert.match(ordinary.out, /no protected changes/);
    const normal = r.commit('Add focused test');
    assert.equal(normal.status, 0, normal.out);

    r.put('AGENTS.md', 'changed policy\n');
    assert.equal(r.git('add', 'AGENTS.md').status, 0);
    const refused = r.hooks('pre-commit');
    assert.notEqual(refused.status, 0, refused.out);
    assert.match(refused.out, /FAIL LM-BUILD-R03/);
    const fingerprint = /Review fingerprint: ([0-9a-f]{64})/.exec(refused.out)?.[1];
    assert.ok(fingerprint);
    env['LM_WORKFLOW_APPROVAL'] = fingerprint;
    try {
        r.put('AGENTS.md', 'different protected change\n');
        assert.equal(r.git('add', 'AGENTS.md').status, 0);
        const stale = r.hooks('pre-commit');
        assert.notEqual(stale.status, 0, stale.out);
        r.put('AGENTS.md', 'changed policy\n');
        assert.equal(r.git('add', 'AGENTS.md').status, 0);
        const approved = r.commit('Reviewed workflow policy');
        assert.equal(approved.status, 0, approved.out);
    } finally { delete env['LM_WORKFLOW_APPROVAL']; }

    r.put(cfg, '{"compilerOptions":{"strict":false},"files":["a.ts","tests/new-test.ts"]}\n');
    assert.equal(r.git('add', cfg).status, 0);
    const options = r.hooks('pre-commit');
    assert.notEqual(options.status, 0, options.out);
    assert.match(options.out, /tsconfig.node.json/);
    assert.equal(r.git('restore', '--staged', '--worktree', cfg).status, 0);
    assert.equal(r.git('mv', policy, 'removed-policy.json').status, 0);
    const removal = r.hooks('pre-commit');
    assert.notEqual(removal.status, 0, removal.out);
    assert.match(removal.out, /performance-budget.json/);
});

nodeTest.test('LM-BUILD-R03: pushed protected Git objects need exact approval; ordinary feature pushes do not', () => {
    const r = pushRepo({ 'developers/performance-budget.json': '{}\n', 'AGENTS.md': 'old\n' });
    r.put('feature.txt', 'new feature\n');
    r.commitAll('Feature');
    const ordinary = r.push('HEAD:master');
    assert.equal(ordinary.status, 0, ordinary.out);
    const baseSha = r.head();
    r.put('AGENTS.md', 'new policy\n');
    r.commitAll('Change protected policy');
    const rejected = r.push('HEAD:master');
    assert.notEqual(rejected.status, 0, rejected.out);
    assert.equal(r.remoteMaster(), baseSha);
    const preview = r.hooks('workflow-review', '--base', baseSha);
    assert.equal(preview.status, 0, preview.out);
    const fingerprint = /Review fingerprint: ([0-9a-f]{64})/.exec(preview.out)?.[1];
    assert.ok(fingerprint);
    assert.match(rejected.out, new RegExp(fingerprint));
    const passed = r.push('HEAD:master', { LM_WORKFLOW_APPROVAL: fingerprint });
    assert.equal(passed.status, 0, passed.out);
    assert.equal(r.remoteMaster(), r.head());
});

nodeTest.test('LM-BUILD-R03: performance review rejects incomparable or insufficient evidence and detects regression', () => {
    const r = repo();
    base(r, { 'developers/performance-budget.json': '{"minimumSamples":3,"warningIncreasePercent":10,"regressionIncreasePercent":20}' });
    const ctx = { machine: 'fixture', node: '22', typescript: '5.7.3', fixture: 'same edit', cache: 'warm', concurrency: 'one', command: 'prepare' };
    const report = (samples: number[], context = ctx): Run => {
        r.put('report.json', JSON.stringify({
            reference: { context: ctx, samples: { prepare: [99, 100, 101] } },
            candidate: { context, samples: { prepare: samples } }
        }));
        return r.hooks('performance-review', 'report.json');
    };
    const pass = report([100, 105, 106]);
    assert.equal(pass.status, 0, pass.out);
    assert.match(pass.out, /OK prepare/);
    const warning = report([111, 115, 116]);
    assert.equal(warning.status, 0, warning.out);
    assert.match(warning.out, /WARN prepare/);
    const fail = report([122, 125, 140]);
    assert.notEqual(fail.status, 0, fail.out);
    assert.match(fail.out, /REGRESSION prepare/);
    const incomparable = report([99, 100, 101], { ...ctx, cache: 'cold' });
    assert.notEqual(incomparable.status, 0, incomparable.out);
    assert.match(incomparable.out, /incomparable/);
    const insufficient = report([100, 101]);
    assert.notEqual(insufficient.status, 0, insufficient.out);
    assert.match(insufficient.out, /at least 3 positive samples/);
    const fixed = { commit: 'a'.repeat(40), context: ctx, samples: { prepare: [99, 100, 101] } };
    r.put('developers/performance-budget.json', JSON.stringify({
        minimumSamples: 3, warningIncreasePercent: 10, regressionIncreasePercent: 20,
        approvedBenchmarks: { warm: fixed }
    }));
    assert.match(report([100, 101, 102]).out, /name it with the benchmark field/);
    r.put('report.json', JSON.stringify({ benchmark: 'warm', candidate: { context: ctx, samples: { prepare: [125, 126, 127] } } }));
    const fixedFail = r.hooks('performance-review', 'report.json');
    assert.notEqual(fixedFail.status, 0, fixedFail.out);
    assert.match(fixedFail.out, /REGRESSION prepare/);
    r.put('report.json', JSON.stringify({ benchmark: 'warm', reference: { context: ctx, samples: { prepare: [125, 126, 127] } },
        candidate: { context: ctx, samples: { prepare: [125, 126, 127] } } }));
    const substituted = r.hooks('performance-review', 'report.json');
    assert.notEqual(substituted.status, 0, substituted.out);
    assert.match(substituted.out, /differs from the fixed approved baseline/);
});

nodeTest.test('LM-BUILD-R03: registry growth is allowed; weakening, broadening or removing existing coverage is reviewed', () => {
    const r = repo(), cfg = 'developers/tsconfig.node.json';
    const generated = 'developers/tests/fixtures/generated.json', features = 'developers/tests/fixtures/features.json';
    const manifest = 'developers/typescript.sources.json';
    const g = { id: 'existing', inputs: ['a.ts', 'a.ts'], outputs: ['a.js'], check: ['tool.js', '--check'] };
    const f = { features: { feature: { paths: ['a.ts'], tests: ['a'] }, architecture: { paths: ['arch.js'], tests: ['generated'] } } };
    base(r, { 'developers/performance-budget.json': '{}', [cfg]: '{"files":["a.ts"]}', 'developers/a.ts': 'a', 'a.ts': 'a', 'a.js': 'a',
        [generated]: JSON.stringify({ generators: [g] }), [features]: JSON.stringify(f),
        [manifest]: JSON.stringify({ version: 1, sources: [{ source: 'a.ts', output: 'a.js' }] }) });
    r.put('b.ts', 'b'); r.put('b.js', 'b'); r.put('developers/b.ts', 'b');
    r.put(cfg, '{"files":["a.ts","b.ts"]}');
    r.put(manifest, JSON.stringify({ version: 1, sources: [{ source: 'a.ts', output: 'a.js' }, { source: 'b.ts', output: 'b.js' }] }));
    r.put(generated, JSON.stringify({ generators: [{ ...g, inputs: [...g.inputs, 'b.ts'], outputs: [...g.outputs, 'b.js'] }] }));
    r.put(features, JSON.stringify({ features: { ...f.features, feature: { paths: ['a.ts', 'b.ts'], tests: ['a', 'b'] } } }));
    assert.equal(r.git('add', '.').status, 0);
    const allowed = r.hooks('workflow-review', '--staged');
    assert.match(allowed.out, /no protected changes/);
    r.put(cfg, '{"files":["b.ts"]}');
    r.put(manifest, JSON.stringify({ version: 1, sources: [{ source: 'b.ts', output: 'b.js' }] }));
    r.put(generated, JSON.stringify({ generators: [{ ...g, check: ['tool.js', '--skip'] }] }));
    r.put(features, JSON.stringify({ features: { ...f.features, feature: { paths: ['a.ts'], tests: [] } } }));
    assert.equal(r.git('add', '.').status, 0);
    const refused = r.hooks('pre-commit');
    assert.notEqual(refused.status, 0, refused.out);
    for (const p of [cfg, generated, features, manifest]) assert.ok(refused.out.includes(p), refused.out);
});

nodeTest.test('LM-BUILD-R03: fixed timing anchor detects cumulative drift and is never silently advanced', () => {
    const hooks = require('../tools/hooks.js') as {
        recordWorkflowTiming(root: string, operation: string, paths: string[], steps: {name: string; ms: number}[], total: number, input?: string): void;
        timingComparison(a: number[], b: number[]): { level: string };
        compactPassingTap(output: string): string;
    };
    const r = repo();
    base(r, { 'developers/performance-budget.json': '{}' });
    const steps = [{ name: 'compile', ms: 10 }];
    const logs: string[] = [], original = console.log;
    console.log = (...args: unknown[]) => { logs.push(args.join(' ')); };
    try {
        for (const ms of [100, 100, 100, 105, 110, 115, 120, 125, 130])
            hooks.recordWorkflowTiming(r.dir, 'pre-commit', ['a.ts'], steps, ms, 'same-diff');
    } finally { console.log = original; }
    const dir = path.join(r.dir, '.git', 'lm-workflow-timings');
    const anchor = fs.readdirSync(dir).find(n => n.endsWith('.anchor.json'));
    assert.ok(anchor);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, anchor), 'utf8')).samples, [100, 100, 100]);
    assert.ok(logs.some(l => l.includes('REGRESSION') && l.includes('25.0%')), logs.join('\n'));
    assert.ok(logs.some(l => l.includes('same staged/pushed diff')));
    assert.equal(hooks.timingComparison([100, 100, 100], [120, 120, 120]).level, 'WARN');
    assert.equal(hooks.timingComparison([100, 100, 100], [110, 110, 110]).level, 'OK');
    const history = r.hooks('performance-history');
    assert.equal(history.status, 0, history.out);
    assert.match(history.out, /REGRESSION 25\.0%/);
    const tap = 'TAP version 13\nok 1 - a\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 12\n';
    assert.match(hooks.compactPassingTap(tap), /1\/1 passed/);
    assert.equal(hooks.compactPassingTap(tap + 'WARN important\n'), tap + 'WARN important\n');
    assert.equal(hooks.compactPassingTap(tap.replace('# fail 0', '# fail 1')), tap.replace('# fail 0', '# fail 1'));
});

nodeTest.test('prepare selects only owners touched by the input, output or shared edit', () => {
    const hooks = require('../tools/hooks.js') as { prepareAffected(registry: readonly { id: string; inputs: string[]; outputs: string[]; edits?: string[]; check: string[] }[], paths: readonly string[], matcher: (patterns: string[]) => (rel: string) => unknown): Set<string> };
    const registry = [
        { id: 'classic', inputs: ['client.ts'], outputs: ['client.js'], check: ['classic.js', '--check'] },
        { id: 'node', inputs: ['server.ts'], outputs: ['server.js'], check: ['node.js', '--check'] },
        { id: 'bundle', inputs: ['client.js'], outputs: ['core.js'], edits: ['play.html'], check: ['bundle.js', '--check'] },
        { id: 'knowledge', inputs: ['**'], outputs: ['index.json'], check: ['knowledge.js', '--check'] }
    ];
    const matcher = (paths: string[]) => (rel: string) => paths.includes('**') || paths.includes(rel);
    const plan = (paths: string[]) => [...hooks.prepareAffected(registry, paths, matcher)];
    assert.deepEqual(plan([]), []);
    assert.deepEqual(plan(['README.md']), ['knowledge']);
    assert.deepEqual(plan(['client.ts']), ['classic', 'knowledge']);
    assert.deepEqual(plan(['client.js']), ['classic', 'bundle', 'knowledge']);
    assert.deepEqual(plan(['play.html']), ['bundle', 'knowledge']);
    assert.deepEqual(plan(['server.ts']), ['node', 'knowledge']);
});

nodeTest.test('prepare accepts explicit scenario groups without interpreting them as paths or flags', () => {
    const hooks = require('../tools/hooks.js') as { parsePrepareTests(raw: readonly string[]): { name: string; groups: string[] }[] };
    assert.deepEqual(hooks.parsePrepareTests(['settings:writer,schema', 'mbswap:focus', 'hooks.test']), [
        { name: 'settings', groups: ['writer', 'schema'] },
        { name: 'mbswap', groups: ['focus'] },
        { name: 'hooks.test', groups: [] }
    ]);
    assert.deepEqual(hooks.parsePrepareTests(['settings']), [{ name: 'settings', groups: [] }]);
    for (const raw of [['settings:'], ['settings:writer,'], ['settings:writer,writer'], ['settings:writer:sync'],
        ['settings:--all'], ['../settings'], ['generated:all'], ['settings', 'settings:writer'], ['a','b','c','d']]) {
        assert.throws(() => hooks.parsePrepareTests(raw));
    }
});

nodeTest.test('the hook wrappers are LF sh scripts that run developers/tools/hooks.js', () => {
    assert.deepEqual([...HOOK_NAMES].sort(), fs.readdirSync(HOOKS).sort());
    for (const h of HOOK_NAMES) {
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

nodeTest.test('LM-BUILD-R01/R02: known-failures.judge catches exit 0 with FAIL output, and finishPromise catches unsettled event-loop drain', () => {
    const kf = require(path.join(ROOT, 'developers', 'tests', 'lib', 'known-failures.js')) as {
        judge(entry: undefined, passed: boolean, output: string): { verdict: string; note: string };
    };
    assert.equal(kf.judge(undefined, true, 'ok   one\nall ok\n').verdict, 'ok');
    const jFailLine = kf.judge(undefined, true, 'ok   one\nFAIL bad check\n');
    assert.equal(jFailLine.verdict, 'FAIL');
    assert.match(jFailLine.note, /exited 0 with FAIL output/);
    assert.equal(kf.judge(undefined, true, '1 FAILED\n').verdict, 'FAIL');
    assert.equal(kf.judge(undefined, true, 'RESULT: FAIL\n').verdict, 'FAIL');

    const thPath = path.join(ROOT, 'developers', 'tests', 'lib', 'test-helpers.js');
    const r = cp.spawnSync(process.execPath, ['-e',
        'const th = require(' + JSON.stringify(thPath) + ');' +
        'th.finishPromise(new Promise(() => {}), () => console.log("all ok"), "probe");'
    ], { cwd: ROOT, encoding: 'utf8', timeout: 10000 });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /FAIL probe: unsettled promise drained event loop without completion/);
});
