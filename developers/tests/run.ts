// Legend Mod test runner.
// 1. node --check on the main JS files.
// 2. Desktop and mobile smoke test (smoke.js) with every probe in probes/.
// Exit code is non-zero on a syntax error, a page exception or a probe failure. A probe that returns
// { skip: reason } (it cannot run here, e.g. no live game connection offline) is printed as "skip" with
// the reason and counted apart in the summary; a skip is not a failure, except a phone probe's
// 'not the phone run' in the mobile run (the phone emulation did not take): that is a FAIL.
// Console/network "log errors" are reported as warnings only: the smoke test runs offline
// (lib/offline.js): the game servers, the relay and every other internet host but the CDNs and fonts
// are unreachable (the www.legendmod.ml files come from the checkout), so their failed requests are expected.
// LM_TEST_ONLINE=1 turns the guard off for a deliberate live run.
//
// Usage: node developers/tests/run.js [--secs N] [--only desktop|mobile] [--probes a,b] [--limit N] [--keep]
//                                     [--full] [--jobs N] [--prune DAYS] [--node] [--tests a,b] [--node-only]
//                                     [--known-failures FILE] [--test-budgets FILE|off] [--require-probes]
// --only: desktop or mobile; any other value (or none) exits 1 before the syntax checks and Chrome.
// --require-probes: a browser acceptance run: needs --only desktop|mobile and --probes a,b (SMOKE_PROBES is
//   not read), and every named probe must pass: no skip, none missing or out of time, smoke.js exit 0.
//   The page report is lib/run-report.ts.
// Default: the fast set, without the slow probes (the SLOW list in run.js; empty now, so it equals --full), desktop and mobile side by side.
// --full: every probe (the coordinator's check before a version bump). --quick is the default and still accepted.
// --node: run the canonical node tests (the .js tests and the .cjs outputs of the native test generator,
//   excluding tools and retired aliases; lib/test-entrypoints.js) instead of the browser runs,
//   --jobs at once (default 4), each at most 300 s.
// --tests a,b: (with --node) only run these node tests (names without .js/.cjs), e.g. --tests settings,public-theme.test.
// Known failures: (with --node) a failing test listed in fixtures/known-failures.json (lib/known-failures.ts) is
//   reported as KNOWN and does not fail the run; any other failure is a FAIL. A listed test that passes (a
//   stale known failure), one run after its expiry, or one failing outside its listed FAIL lines fails the run.
//   --known-failures FILE reads another list.
// Time limits: (with --node) a test that takes longer than its limit in fixtures/test-budgets.json
//   (lib/test-budgets.ts: quickSeconds, a "slow" entry, times jobsFactor with --jobs above 1) is reported as
//   OVER BUDGET and fails the run; the slow tests start first. --test-budgets FILE reads another file,
//   --test-budgets off switches the limits off.
// --dry: (with --node) print the deduplicated test selection without executing it.
// Retired aliases resolve to their canonical tests only when explicitly selected.
// --node-only: (with --node) exclude the node tests that spawn headless Chrome
//   (glbatch).
// --jobs N: up to N headless Chromes at once (default 2: desktop and mobile side by side; 1 is the old
//   sequential run); more splits each mode's probes into parts (probes sharing a name prefix,
//   e.g. zzz-*, stay together and in order), each part in its own page with its own page-error check.
// --keep: keep each run's Chrome profile in its output folder (removed otherwise, also after a failed run).
// --prune DAYS: first remove the run folders in out/ and the temporary profiles of the Chrome tests not
//   changed for DAYS days (0.25 = 6 hours), never one changed in the last hour or a running test uses; also: node developers/tests/lib/testchrome.js prune DAYS.
// Env: CHROME_PATH (optional), SMOKE_SECS (default 14), SMOKE_PROBES (like --probes),
// SMOKE_LIMIT (like --limit: seconds the probes may take per page; default 15 per probe, at least 240),
// SMOKE_FULL=1 (like --full), SMOKE_JOBS (like --jobs); smoke.js's SMOKE_URL, SMOKE_STORAGE, SMOKE_CHROME_FLAGS
// and SMOKE_DPR pass through (e.g. SMOKE_URL=https://www.legendmod.ml/play.html?renderer=canvas).
'use strict';
import fs = require('fs');
import path = require('path');
import testChrome = require('./lib/testchrome');
import testEntries = require('./lib/test-entrypoints');
import knownFailures = require('./lib/known-failures');
import testBudgets = require('./lib/test-budgets');
import nodeRun = require('./lib/node-run');
import runReport = require('./lib/run-report');
const { runNode, pool } = nodeRun;

type NodeRunResult = nodeRun.NodeRunResult;
interface FeaturesConfig {
  features: Record<string, { chrome?: string[] }>;
  legacyTestAliases?: Record<string, string[]>;
  releaseOnly?: string[];
}
interface ProbeGroup {
  key: string;
  files: string[];
  w?: number;
}
type RunTask = runReport.RunTask;
interface TaskOutcome extends runReport.TaskOutcome {
  r: NodeRunResult;
}

const here = __dirname;
const repo = path.resolve(here, '..', '..');
const outRoot = path.join(here, 'out');
const args = process.argv.slice(2);
const argVal = (name: string, def: string): string => {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1]) return args[i + 1];
  const eq = args.find(a => a.startsWith(name + '='));
  return eq ? eq.slice(name.length + 1) : def;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//') && !/^\/\/\s*GENERATED\s+by\b/i.test(l)).map(l => l.slice(3)).join('\n'));
  process.exit(0);
}
const secs = Number(argVal('--secs', process.env['SMOKE_SECS'] || '14'));
const only = argVal('--only', '');
/* --require-probes: every probe named with --probes must pass (a browser acceptance run) */
const requireProbes = args.includes('--require-probes');
const onlyPresent = args.includes('--only') || args.some(a => a.startsWith('--only='));
const explicitPick = String(argVal('--probes', '')).split(',').map(s => s.trim().replace(/\.js$/, '')).filter(Boolean);
/* only these probes (names without .js), e.g. --probes hotkeys,zzz-practice (--require-probes: --probes only) */
const pick = requireProbes ? explicitPick : String(argVal('--probes', process.env['SMOKE_PROBES'] || '')).split(',').map(s => s.trim().replace(/\.js$/, '')).filter(Boolean);
/* the fast set is the default (owner: the updates waited on the tests); --full runs every probe */
const quick = !(args.includes('--full') || process.env['SMOKE_FULL'] === '1');
const nodeTests = args.includes('--node');
/* only these node tests (names with or without their extension), e.g. --tests settings,public-theme.test */
const testPick = String(argVal('--tests', '')).split(',').map(s => s.trim()).filter(Boolean);
const testArgPresent = args.includes('--tests') || args.some(a => a.startsWith('--tests='));
const nodeOnly = args.includes('--node-only');
const dryNode = args.includes('--dry');
if (dryNode && !nodeTests) { console.log('--dry requires --node; no browser test started'); process.exit(1); }
/* a browser mode that does not exist, or --require-probes without its mode and probes: before any syntax check or Chrome */
if ((!nodeTests && onlyPresent && only !== 'desktop' && only !== 'mobile') ||
  (requireProbes && (nodeTests || !onlyPresent || !explicitPick.length))) {
  console.log('Invalid browser acceptance selection'); process.exit(1);
}
const jobs = nodeRun.jobCount(argVal('--jobs', process.env['SMOKE_JOBS'] || ''), nodeTests ? 4 : 2);
const keep = args.includes('--keep');
const pruneDays = argVal('--prune', '');

/* probes of about 5 s or more per mode (seconds: the slower of desktop / mobile, from the "probe x: ok (N s)"
 * lines of full runs). Only --full runs them; --jobs uses the numbers to give the parts equal time
 * (any other probe counts as 2 s). Update when a probe gets much slower or faster. */
const SLOW: Record<string, number> = {};
const weight = (name: string): number => SLOW[name] || 2;

const FILES = [...new Set(['LMexpress/engine/skinresolver.js', 'LMexpress/engine/skinregistry.js', 'LMexpress/engine/ogario.v4.js',
  'LMexpress/engine/ogario.v4.master.js', 'LMexpress/engine/ogario.v4.static.js', 'LMexpress/engine/hotkeysCommand.js',
  'LMexpress/engine/spect.js', 'LMexpress/engine/gamepad.js', 'LMexpress/modules/deathrecap.js',
  'LMexpress/LMexpress.js', 'LMexpress/lm_extended_ui.js', 'LMexpress/skinsAndDeals.js',
  'LMmobile/LMmobile.js', 'LMmobile/LMmobile-editor.js', 'LMmobile/LMmobile-mb.js'])];
const OPTIONAL = new Set(['LMexpress/engine/gamepad.js']);
/* modular engine, master and feature scripts, whichever exist */
const walkJs = (relDir: string): void => {
  try {
    fs.readdirSync(path.join(repo, relDir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach(e => {
      const rel = relDir + '/' + e.name;
      if (e.isDirectory()) walkJs(rel);
      else if (e.name.endsWith('.js') && !FILES.includes(rel)) FILES.push(rel);
    });
  } catch (_e) { }
};
['LMexpress/engine/core', 'LMexpress/engine/master', 'LMexpress/modules'].forEach(walkJs);

let failed = false;
const warnings: string[] = [];
const summary: string[] = [];

/* the node tests, n at once: one line each with its time, the output of the failed ones */
async function runNodeTests(n: number): Promise<void> {
  /* the headless Chrome tests: the "chrome" lists of fixtures/features.json (as developers/tools/verify.js reads them) */
  const config = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'features.json'), 'utf8')) as FeaturesConfig;
  const aliases = config.legacyTestAliases || {};
  const chrome = new Set<string>();
  for (const f of Object.values(config.features)) for (const t of f.chrome || []) chrome.add(testEntries.testId(t));
  /* the canonical tests: classic .js and the registered .cjs outputs (lib/test-entrypoints.ts), without tools and retired aliases */
  let list: string[];
  let known: knownFailures.KnownTable;
  let budgets: testBudgets.TestBudgets | null;
  try {
    if (testArgPresent && !testPick.length) throw new Error('--tests needs test names');
    const entries = testEntries.discoverTestEntries(here, aliases);
    list = testEntries.selectTestEntries(entries, aliases, testPick, chrome, nodeOnly);
    if (!testPick.length) {
      const explicitOnly = new Set((config.releaseOnly || []).map(testEntries.testId));
      list = list.filter(file => !explicitOnly.has(testEntries.testId(file)));
    }
    if (!list.length) throw new Error('no node tests selected');
    known = knownFailures.loadKnownFailures(knownFailures.fileArg(args), new Set(entries.keys()));
    budgets = testBudgets.loadTestBudgets(testBudgets.fileArg(args), new Set(entries.keys()));
  } catch (e: unknown) {
    console.log(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
  if (dryNode) { console.log('NOT RUN (plan only): ' + list.length + ' node tests: ' + list.join(', ')); return; }
  const t0 = Date.now();
  const bad: string[] = [], knownHit: string[] = [], over: string[] = [];
  const day = knownFailures.today();
  /* the slow tests first, so the longest one does not start last */
  await pool(testBudgets.slowFirst(budgets, list, testEntries.testId), n, async f => {
    const t = Date.now();
    const r = await runNode([path.join(here, f)], { timeout: 300000 });
    const output = (r.stdout || '') + (r.stderr || '');
    const j = knownFailures.judge(known.get(testEntries.testId(f)), r.status === 0, output, day);
    if (j.verdict === 'FAIL') bad.push(f); else if (j.verdict === 'KNOWN') knownHit.push(f);
    const tail = output.trim().split('\n').slice(-15).join('\n') + (r.error ? '\n' + r.error.message : '');
    const seconds = Math.round((Date.now() - t) / 100) / 10;
    /* a FAIL stays a FAIL; a passing (or KNOWN) test over its time limit fails the run */
    const overNote = j.verdict === 'FAIL' ? '' : testBudgets.overBudget(budgets, testEntries.testId(f), n, seconds);
    if (overNote) over.push(testEntries.testId(f));
    console.log('node ' + f + ': ' + j.verdict + ' (' + seconds + ' s)' + (j.note ? ' ' + j.note : '') + (overNote ? ' ' + overNote : '') +
      (j.verdict === 'FAIL' ? '\n' + tail : ''));
  });
  console.log('\n== node tests: ' + (list.length - bad.length - knownHit.length) + ' of ' + list.length + ' ok' +
    (knownHit.length ? ', ' + knownHit.length + ' KNOWN (' + knownHit.join(', ') + ')' : '') +
    (bad.length ? ', ' + bad.length + ' FAIL (' + bad.join(', ') + ')' : '') +
    (over.length ? ', ' + over.length + ' OVER BUDGET (' + over.join(', ') + ')' : '') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s ==');
  console.log(bad.length || over.length ? 'RESULT: FAIL' : 'RESULT: PASS');
  process.exit(bad.length || over.length ? 1 : 0);
}

(async () => {
  if (nodeTests) return runNodeTests(jobs);
  if (pruneDays !== '') {
    if (!(Number(pruneDays) >= 0)) { console.log('--prune needs a number of days'); process.exit(1); }
    console.log(testChrome.pruneReport(outRoot, Number(pruneDays), true));
  }
  // 1. syntax (in parallel: node --check of the big files takes about a second each)
  const syntaxJobs = Math.max(2, Math.min(6, jobs * 2));
  let checked = 0;
  const checks = await pool(FILES, syntaxJobs, async (rel): Promise<NodeRunResult | null> => {
    const file = path.join(repo, rel);
    if (!fs.existsSync(file)) return OPTIONAL.has(rel) ? null : { status: 1, stdout: '', stderr: '', error: null, missing: true };
    return runNode(['--check', file]);
  });
  FILES.forEach((rel, i) => {
    const r = checks[i];
    if (!r) return;
    if (r.missing) { console.log('MISSING ' + rel); failed = true; return; }
    checked++;
    if (r.status !== 0) { failed = true; console.log('SYNTAX ' + rel + '\n' + (r.stderr || '').split('\n').slice(0, 6).join('\n')); }
  });
  summary.push('syntax: ' + checked + ' files checked' + (failed ? ', FAILED' : ', ok'));

  // 2. smoke + probes
  const probeDir = path.join(here, 'probes');
  // Local live-server integration is only invoked through the explicit runner.
  const explicitLocalProbe = 'expanding-land-local.js';
  const all = fs.readdirSync(probeDir).filter(f => f.endsWith('.js') &&
      f !== explicitLocalProbe &&
      (!pick.length || pick.includes(f.replace(/\.js$/, '')))).sort();
  const unknown = pick.filter(n => !all.includes(n + '.js'));
  if (unknown.length) { console.log('no such probe: ' + unknown.join(', ')); process.exit(1); }
  /* the fast set leaves the slow probes out, unless they were named with --probes */
  const probes = quick && !pick.length ? all.filter(f => !SLOW[f.replace(/\.js$/, '')]) : all;
  if (quick && !pick.length) console.log('fast set: ' + (all.length - probes.length) + ' slow probes left out (--full runs them: ' + Object.keys(SLOW).filter(n => all.includes(n + '.js')).join(', ') + ')');
  const strip = (src: string): string => src.replace(/^\s*\/\/.*$/gm, '').trim().replace(/;\s*$/, '');
  const combine = (list: readonly string[]): string => '(async () => {\n' +
    /* window.__lmProbeRes: smoke.js reads the results so far when the probes run out of time */
    '  var res = window.__lmProbeRes = {}, t0 = Date.now();\n' +
    /* 20 s, and on (up to 60 s) while the page is still parsed: a third-party stylesheet in its head
     * (Google Fonts, cdnjs) that answers slowly holds the parser and every script after it, and the
     * probes ran on a page whose scripts had not run yet */
    '  while (!(window.legendmod && window.application && window.jQuery && jQuery("#og-options").children().length) && (Date.now() - t0 < 20000 || (document.readyState === "loading" && Date.now() - t0 < 60000))) await new Promise(function (r) { setTimeout(r, 250); });\n' +
    /* then until the module scripts the game added at its start have loaded (smoke.js records each
     * script's load or error): a probe run first in its part found its module not there yet
     * (hudeditor, winstack-dom, discover-esc). Bounded, at most 60 s from the start */
    '  var lmModsLeft = function () { var d = window.__lmScriptsDone; return d ? Array.prototype.filter.call(document.querySelectorAll("script[src*=\\"/LMexpress/modules/\\"]"), function (s) { return !d[s.src]; }).length : 0; };\n' +
    '  while (lmModsLeft() && Date.now() - t0 < 60000) await new Promise(function (r) { setTimeout(r, 100); });\n' +
    list.map(f => '  console.debug("[lm-probe]", ' + JSON.stringify(f.replace(/\.js$/, '')) + ');\n' +
      '  try { res[' + JSON.stringify(f.replace(/\.js$/, '')) + '] = await (\n' + strip(fs.readFileSync(path.join(probeDir, f), 'utf8')) +
      '\n  ); } catch (e) { res[' + JSON.stringify(f.replace(/\.js$/, '')) + '] = { err: String(e && e.stack || e) }; }\n').join('') +
    '  console.debug("[lm-probe]", "");\n  return JSON.stringify(res);\n})()';
  /* splits the sorted probes into k parts of about equal time; probes sharing the first part of
   * their name (plugins-erase, plugins-load-again) stay in one part, in their order */
  function split(list: readonly string[], k: number): string[][] {
    if (k <= 1 || list.length < 2) return [list.slice()];
    const groups: ProbeGroup[] = [];
    list.forEach(f => {
      const key = f.replace(/\.js$/, '').replace(/^z+-/, '').split('-')[0];
      const g = groups.length ? groups[groups.length - 1] : null;
      if (g && g.key === key) g.files.push(f); else groups.push({ key, files: [f] });
    });
    groups.forEach(g => { g.w = g.files.reduce((s, f) => s + weight(f.replace(/\.js$/, '')), 0); });
    const total = groups.reduce((s, g) => s + (g.w || 0), 0);
    const parts: string[][] = [[]];
    let acc = 0;
    groups.forEach(g => {
      const gw = g.w || 0;
      if (parts[parts.length - 1].length && parts.length < k && acc + gw / 2 > total * parts.length / k) parts.push([]);
      parts[parts.length - 1].push(...g.files);
      acc += gw;
    });
    return parts;
  }

  const modes = ['desktop', 'mobile'].filter(m => !only || m === only);
  const perMode = Math.max(1, Math.ceil(jobs / modes.length));
  const tasks: RunTask[] = [];
  modes.forEach(mode => {
    const parts = split(probes, perMode);
    parts.forEach((list, i) => tasks.push({ mode, list, label: mode + (parts.length > 1 ? ' [' + (i + 1) + '/' + parts.length + ']' : '') }));
  });

  async function runTask(t: RunTask, ti: number): Promise<TaskOutcome> {
    /* the time the probes may take grows with their number (a slow machine runs each one longer);
     * smoke.js stops there and says which probe was running, run.js waits a little longer than that */
    const limit = Number(argVal('--limit', process.env['SMOKE_LIMIT'] || String(Math.max(240, t.list.length * 15))));
    const out = path.join(outRoot, t.mode + '-' + Date.now() + (tasks.length > modes.length ? '-' + ti : ''));
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'probe.js'), combine(t.list));
    const smokeArgs = [path.join(here, 'smoke.js'), repo, out, String(secs)];
    if (t.mode === 'mobile') smokeArgs.push('', 'mobile');
    const head = '\n== ' + t.label + ' smoke (' + secs + 's, ' + t.list.length + ' probes, limit ' + limit + 's) ==';
    if (jobs === 1) console.log(head); else console.log('started ' + t.label + ' (' + t.list.length + ' probes)');
    const started = Date.now();
    const r = await runNode(smokeArgs, { timeout: (secs + limit + 120) * 1000,
      env: { ...process.env, SMOKE_PROBE_LIMIT: String(limit), ...(keep ? { SMOKE_KEEP_PROFILE: '1' } : {}) } });
    /* smoke.js ends its Chrome and removes the profile on its own; when it was killed (out of time) or
     * did not get that far, its Chrome may still run: end every process using the profile, then remove it */
    const profile = path.join(out, 'profile');
    if (fs.existsSync(profile) && !(keep && (r.status === 0 || r.status === 4))) testChrome.cleanupProfile(profile, { search: true, keep });
    if (jobs > 1) console.log('finished ' + t.label + ' in ' + Math.round((Date.now() - started) / 1000) + ' s');
    return { t, r, out, limit, head };
  }

  /* one page's report (lib/run-report.ts): its lines, and its summary, warnings and verdict for the run */
  function report(o: TaskOutcome): string[] {
    const rep = runReport.reportTask(o, { jobs, requireProbes });
    if (rep.failed) failed = true;
    warnings.push(...rep.warnings);
    summary.push(rep.summary);
    return rep.lines;
  }

  /* each page's report is printed in task order, as soon as it and the ones before it are done */
  const done = new Array<TaskOutcome>(tasks.length);
  let printed = 0;
  await pool(tasks, jobs, async (t, i) => {
    done[i] = await runTask(t, i);
    while (printed < tasks.length && done[printed]) console.log(report(done[printed++]).join('\n'));
  });

  console.log('\n== summary ==');
  summary.forEach(s => console.log('  ' + s));
  warnings.forEach(w => console.log('  warning: ' + w));
  console.log(failed ? 'RESULT: FAIL' : 'RESULT: PASS');
  process.exit(failed ? 1 : 0);
})();
