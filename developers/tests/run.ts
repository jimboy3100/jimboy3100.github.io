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
//                                     [--known-failures FILE] [--test-budgets FILE|off]
// Default: the fast set, without the slow probes (the SLOW list in run.js), desktop and mobile side by side.
// --full: every probe (the coordinator's check before a version bump). --quick is the default and still accepted.
// --node: run the canonical node tests (the .js tests and the .cjs outputs of the native test generator,
//   excluding tools and retired aliases; lib/test-entrypoints.js) instead of the browser runs,
//   --jobs at once (default 4), each at most 300 s.
// --tests a,b: (with --node) only run these node tests (names without .js/.cjs), e.g. --tests hotkeysrestore,public-theme.test.
// Known failures: (with --node) a failing test listed in fixtures/known-failures.json (lib/known-failures.ts) is
//   reported as KNOWN and does not fail the run; any other failure is a FAIL. A listed test that passes (a
//   stale known failure), one run after its expiry, or one failing outside its listed FAIL lines fails the run.
//   --known-failures FILE reads another list (the self-test known-failures.js uses it).
// Time limits: (with --node) a test that takes longer than its limit in fixtures/test-budgets.json
//   (lib/test-budgets.ts: quickSeconds, a "slow" entry, times jobsFactor with --jobs above 1) is reported as
//   OVER BUDGET and fails the run; the slow tests start first. --test-budgets FILE reads another file,
//   --test-budgets off switches the limits off (the self-test test-budgets.js uses both).
// --dry: (with --node) print the deduplicated test selection without executing it.
// Retired aliases resolve to their canonical tests only when explicitly selected.
// --node-only: (with --node) exclude the node tests that spawn headless Chrome
//   (agarloader, cellcolors, dlphones, glbatch, menuhudtaps, skinbanks, skinqueue).
// --jobs N: up to N headless Chromes at once (default 2: desktop and mobile side by side; 1 is the old
//   sequential run); more splits each mode's probes into parts (probes sharing a name prefix,
//   e.g. plugins-*, stay together and in order), each part in its own page with its own page-error check.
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
const { runNode, pool } = nodeRun;

type NodeRunResult = nodeRun.NodeRunResult;
interface FeaturesConfig {
  features: Record<string, { chrome?: string[] }>;
  legacyTestAliases?: Record<string, string[]>;
}
interface ProbeGroup {
  key: string;
  files: string[];
  w?: number;
}
interface RunTask {
  mode: string;
  list: string[];
  label: string;
}
interface TaskOutcome {
  t: RunTask;
  r: NodeRunResult;
  out: string;
  limit: number;
  head: string;
}
interface ProbeEntry {
  err?: string;
  fail?: string[];
  skip?: string | boolean;
  info?: unknown;
}
interface SmokeTimeoutInfo {
  probe?: string;
  probeSecs?: number;
  secs?: number;
}
interface SmokeResultJson {
  served: number;
  missing: string[];
  errors: string[];
  errorCount: number;
  logErrors: string[];
  logErrorCount: number;
  probe?: string | Record<string, unknown> | null;
  probeTimes?: Record<string, number>;
  timedOut?: SmokeTimeoutInfo | null;
  render?: { atProbe?: { backend?: string; overlayOnPage?: boolean } | null; atEnd?: { backend?: string; overlayOnPage?: boolean } | null; pixiFails?: number; pixiNotes?: string[] };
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
const secs = Number(argVal('--secs', process.env.SMOKE_SECS || '14'));
const only = argVal('--only', '');
/* only these probes (names without .js), e.g. --probes notifications,zzz-practice */
const pick = String(argVal('--probes', process.env.SMOKE_PROBES || '')).split(',').map(s => s.trim().replace(/\.js$/, '')).filter(Boolean);
/* the fast set is the default (owner: the updates waited on the tests); --full runs every probe */
const quick = !(args.includes('--full') || process.env.SMOKE_FULL === '1');
const nodeTests = args.includes('--node');
/* only these node tests (names with or without their extension), e.g. --tests hotkeysrestore,public-theme.test */
const testPick = String(argVal('--tests', '')).split(',').map(s => s.trim()).filter(Boolean);
const testArgPresent = args.includes('--tests') || args.some(a => a.startsWith('--tests='));
const nodeOnly = args.includes('--node-only');
const dryNode = args.includes('--dry');
if (dryNode && !nodeTests) { console.log('--dry requires --node; no browser test started'); process.exit(1); }
const jobs = nodeRun.jobCount(argVal('--jobs', process.env.SMOKE_JOBS || ''), nodeTests ? 4 : 2);
const keep = args.includes('--keep');
const pruneDays = argVal('--prune', '');

/* probes of about 5 s or more per mode (seconds: the slower of desktop / mobile, from the "probe x: ok (N s)"
 * lines of full runs). Only --full runs them; --jobs uses the numbers to give the parts equal time
 * (any other probe counts as 2 s). Update when a probe gets much slower or faster. */
const SLOW: Record<string, number> = {
  'smalltools': 10, 'themebridge': 8, 'winstack': 6, 'replaystudio': 6,
  'themeworkshop': 5, 'server-token-typing': 31, 'conn-drop-menu': 10, 'zzz-rotate': 21
};
const weight = (name: string): number => SLOW[name] || 2;
/* one probe result: 'FAIL' (err or fail entries), 'skip' (it returned { skip: reason }: it could not run
 * here, e.g. no live game connection offline; not a failure) or 'ok'. In the mobile run a phone probe's
 * skip 'not the phone run' is a FAIL: the phone emulation did not take (a skip in the desktop run). */
const probeStatus = (p: ProbeEntry, mobile: boolean): string => (p.err || (p.fail && p.fail.length) || (mobile && p.skip === 'not the phone run') ? 'FAIL' : p.skip ? 'skip' : 'ok');

const FILES = [...new Set(['LMexpress/engine/skinresolver.js', 'LMexpress/engine/skinregistry.js', 'LMexpress/engine/ogario.v4.js',
  'LMexpress/engine/ogario.v4.master.js', 'LMexpress/engine/ogario.v4.static.js', 'LMexpress/engine/hotkeysCommand.js',
  'LMexpress/engine/spect.js', 'LMexpress/engine/gamepad.js', 'LMexpress/modules/deathrecap.js',
  'LMexpress/LMexpress.js', 'LMexpress/lm_extended_ui.js', 'LMexpress/skinsAndDeals.js',
  'LMexpress/LMexpress.sniff.js', 'LMexpress/LMexpress.sniff2.js', 'LMexpress/LMexpress.sniff3.js',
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
      (j.verdict === 'FAIL' && r.status !== 0 ? '\n' + tail : ''));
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
    const limit = Number(argVal('--limit', process.env.SMOKE_LIMIT || String(Math.max(240, t.list.length * 15))));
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

  function report({ t, r, out, limit, head }: TaskOutcome): string[] {
    const lines: string[] = [];
    const log = (s: string): void => { lines.push(s); };
    if (jobs > 1) log(head);
    const mode = t.label;
    const text = (r.stdout || '') + (r.stderr || '');
    const resFile = path.join(out, 'result.json');
    const timedOut = r.status === 4 && fs.existsSync(resFile);
    if ((r.status !== 0 && !timedOut) || !fs.existsSync(resFile)) {
      log(text.trim());
      /* which probe was running (smoke.js keeps it in progress.json while the probes run) */
      let prog: { probe?: string; at?: number; start?: number } | null = null;
      try { prog = JSON.parse(fs.readFileSync(path.join(out, 'progress.json'), 'utf8')) as { probe?: string; at?: number; start?: number }; } catch (_e) { }
      if (prog && prog.probe && prog.at !== undefined && prog.start !== undefined) log(mode + ': probe ' + prog.probe + ' was running (for ' + Math.round((Date.now() - prog.at) / 1000) + ' s, ' + Math.round((Date.now() - prog.start) / 1000) + ' s after the probes started)');
      log(mode + ': smoke run failed (exit ' + r.status + (r.error ? ', ' + r.error.message : '') + ')');
      summary.push(mode + ': smoke run FAILED'); failed = true;
      return lines;
    }
    const res = JSON.parse(fs.readFileSync(resFile, 'utf8')) as SmokeResultJson;
    let probe: Record<string, ProbeEntry> | null = null;
    const probeProblems: string[] = [];
    let probeOk = 0, probeSkipped = 0;
    try { probe = typeof res.probe === 'string' ? JSON.parse(res.probe) as Record<string, ProbeEntry> : null; } catch (_e) { }
    /* out of time: the probes that finished are reported, the one that was running is named */
    const to = res.timedOut;
    if (to) probeProblems.push('probes out of time (limit ' + limit + ' s): ' + (to.probe ? to.probe + ' was running for ' + to.probeSecs + ' s' : 'the page was not ready for the first probe yet') + ', ' + (t.list.length - Object.keys(probe || {}).length) + ' without a result');
    if (!probe) probeProblems.push('probe returned no result: ' + JSON.stringify(res.probe).slice(0, 500));
    else {
      for (const name of t.list.map(f => f.replace(/\.js$/, ''))) {
        const p = probe[name];
        if (!p && to) continue;
        if (!p) { probeProblems.push(name + ': no result'); continue; }
        if (p.err) probeProblems.push(name + ': ' + p.err);
        (p.fail || []).forEach(f => probeProblems.push(name + ': ' + f));
        const ts = res.probeTimes && res.probeTimes[name];
        const st = probeStatus(p, t.mode === 'mobile');
        if (st === 'FAIL' && p.skip && !p.err && !(p.fail && p.fail.length)) probeProblems.push(name + ': skipped in the mobile run (' + p.skip + '): the phone emulation did not take');
        if (st === 'ok') probeOk++; else if (st === 'skip') probeSkipped++;
        log('  probe ' + name + ': ' + st + (st === 'skip' && typeof p.skip === 'string' ? ' (' + p.skip + ')' : '') + (ts != null ? ' (' + ts + ' s)' : '') + (p.info ? ' ' + JSON.stringify(p.info) : ''));
      }
    }
    log('  served from repo: ' + res.served + (res.missing.length ? ', missing on disk: ' + res.missing.slice(0, 15).join(', ') : ''));
    /* what drew the game (smoke.js result.json render; SMOKE_URL / SMOKE_STORAGE / SMOKE_CHROME_FLAGS choose it) */
    const rd = res.render;
    if (rd) log('  renderer: ' + ((rd.atProbe && rd.atProbe.backend) || '?') + ' at the probes, ' + ((rd.atEnd && rd.atEnd.backend) || '?') + ' at the end, PixiJS failures ' + (rd.pixiFails || 0));
    /* the render overlay is never a page layer: PixiJS shows it, or #canvas without PixiJS (POSTR-RETIRE-B) */
    if (rd && ((rd.atProbe && rd.atProbe.overlayOnPage) || (rd.atEnd && rd.atEnd.overlayOnPage))) probeProblems.push('the render overlay canvas is on the page (overlayOnPage)');
    log('  page errors: ' + res.errorCount);
    res.errors.forEach(e => log('    ' + e));
    probeProblems.forEach(e => log('    PROBE ' + e));
    log('  log errors (warning only): ' + res.logErrorCount);
    res.logErrors.slice(0, 15).forEach(e => log('    ' + e));
    if (res.logErrorCount) warnings.push(mode + ': ' + res.logErrorCount + ' log errors');
    const ok = res.errorCount === 0 && probeProblems.length === 0;
    if (!ok) failed = true;
    summary.push(mode + ': ' + (ok ? 'ok' : 'FAILED') + ' (probes ok ' + probeOk + ', skipped ' + probeSkipped + ', page errors ' + res.errorCount + ', probe problems ' + probeProblems.length + ', log errors ' + res.logErrorCount + ')');
    return lines;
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
