#!/usr/bin/env node
/* Strict-flag candidates ratchet (TS-21): node developers/tools/typecheck.js --candidates, or directly
 * node developers/tools/typecheck-candidates.js (the verify entry tools/typecheck-candidates).
 * developers/tsconfig.check.json is compiled again once per candidate flag it does not enable yet
 * (noUncheckedIndexedAccess, noPropertyAccessFromIndexSignature; the pinned TypeScript as a library, no incremental
 * cache). The errors each flag adds are counted per file and compared with
 * developers/tests/fixtures/strict-candidates-baseline.json: a file with more errors than its baseline fails, and a
 * file not listed has 0 and is locked there (new modules and moved code included). Each run proves the check: a
 * candidate program where the first root gets one index read of each kind appended must rise on every counted flag,
 * naming that file.
 *   --update   lowers the baseline (drops deleted files and all-zero entries; never raises a count). Only when the
 *              baseline file is absent does it write the current counts as the first baseline.
 * A flag tsconfig.check.json enables is promoted: it is not counted any more, and the baseline may hold no count for it.
 *   node developers/tools/typecheck.js --candidates [--update] */
'use strict';
import path = require('path');
import fs = require('fs');
import wt = require('worker_threads');
import tc = require('./typecheck');

type TsCompiler = typeof import('typescript');
type Options = import('typescript').CompilerOptions;
type BaseProgram = ReturnType<typeof tc.anyFlowProgram>;
const CANDIDATE_FLAGS = ['noUncheckedIndexedAccess', 'noPropertyAccessFromIndexSignature'] as const;
type CandidateFlag = typeof CANDIDATE_FLAGS[number];
type CandidateCounts = Record<CandidateFlag, number>;
type CandidateFiles = Record<string, CandidateCounts>;
interface CandidateResult {
    files: CandidateFiles;
    totals: CandidateCounts;
    zeroRoots: CandidateCounts;
    roots: string[];
    flags: CandidateFlag[];
}
const CANDIDATES_BASELINE = path.join(__dirname, '..', 'tests', 'fixtures', 'strict-candidates-baseline.json');
/* the key of an error with no file */
const GLOBAL_KEY = '(global)';
/* appended to a root by the contract: one possibly-undefined array read, one property read through a string index */
const CANDIDATE_PROBE = '\n;declare const __lmCandArr: number[]; __lmCandArr[0].toFixed(); ' +
    'declare const __lmCandIdx: { [k: string]: number }; __lmCandIdx.x.toFixed();\n';
const UPDATE_HINT = 'node developers/tools/typecheck.js --candidates --update';

const zeroCounts = (): CandidateCounts => ({ noUncheckedIndexedAccess: 0, noPropertyAccessFromIndexSignature: 0 });
const isFlag = (k: string): k is CandidateFlag => CANDIDATE_FLAGS.some((f) => f === k);
const message = (e: unknown): string => e instanceof Error ? e.message : String(e);
function flagOptions(flag: CandidateFlag): Options {
    const extra: Options = {};
    extra[flag] = true;
    return extra;
}

/* the candidate flags the options do not enable yet (one they enable is promoted and no longer counted) */
function activeFlags(options: Options): CandidateFlag[] {
    return CANDIDATE_FLAGS.filter((f) => options[f] !== true);
}

/* a promoted flag may hold no count in the baseline: drop it from CANDIDATE_FLAGS and the baseline together */
function promotedProblems(options: Options, baseline: CandidateFiles): string[] {
    const out: string[] = [];
    for (const flag of CANDIDATE_FLAGS) {
        if (options[flag] !== true) continue;
        const held = Object.keys(baseline).filter((name) => (baseline[name] || zeroCounts())[flag] > 0);
        if (held.length) {
            out.push('candidates: ' + flag + ' is enabled in developers/tsconfig.check.json (promoted) but the baseline still counts it in ' +
                held.length + ' files: drop it from CANDIDATE_FLAGS and from ' + tc.relPath(CANDIDATES_BASELINE));
        }
    }
    return out;
}

/* the errors of one diagnostic list per file (repository-relative path; GLOBAL_KEY without a file) into `files` */
function addErrors(ts: TsCompiler, files: CandidateFiles, flag: CandidateFlag, diags: readonly import('typescript').Diagnostic[]): number {
    let n = 0;
    for (const d of diags) {
        if (d.category !== ts.DiagnosticCategory.Error) continue;
        const key = d.file ? tc.relPath(d.file.fileName) : GLOBAL_KEY;
        const c = files[key] || zeroCounts();
        c[flag]++;
        files[key] = c;
        n++;
    }
    return n;
}

/* the errors per file of tsconfig.check.json with `flag` on (source files reused from base when given) */
function countFlag(ts: TsCompiler, flag: CandidateFlag, base?: BaseProgram): Record<string, number> {
    const program = base
        ? ts.createProgram({ rootNames: base.rootNames, options: { ...base.options, ...flagOptions(flag) }, oldProgram: base.program })
        : tc.anyFlowProgram(ts, tc.CONFIG, undefined, undefined, flagOptions(flag)).program;
    const files: CandidateFiles = {}, out: Record<string, number> = {};
    addErrors(ts, files, flag, ts.getPreEmitDiagnostics(program));
    for (const [name, c] of Object.entries(files)) out[name] = c[flag];
    return out;
}

/* the result of the per-flag counts: every root (at 0 unless counted), other files with errors, totals, roots at 0 */
function mergeCounts(rootPaths: string[], flags: CandidateFlag[], perFlag: Partial<Record<CandidateFlag, Record<string, number>>>): CandidateResult {
    const roots = rootPaths.slice().sort();
    const files: CandidateFiles = {};
    for (const r of roots) files[r] = zeroCounts();
    const totals = zeroCounts(), zeroRoots = zeroCounts();
    for (const flag of flags) {
        for (const [name, n] of Object.entries(perFlag[flag] || {})) {
            const c = files[name] || zeroCounts();
            c[flag] += n;
            files[name] = c;
            totals[flag] += n;
        }
        zeroRoots[flag] = roots.filter((r) => (files[r] || zeroCounts())[flag] === 0).length;
    }
    return { files, totals, zeroRoots, roots, flags };
}

/* the counts in this thread, one flag after the other */
function countCandidates(ts: TsCompiler, base: BaseProgram, flags: CandidateFlag[] = activeFlags(base.options)): CandidateResult {
    const perFlag: Partial<Record<CandidateFlag, Record<string, number>>> = {};
    for (const flag of flags) perFlag[flag] = countFlag(ts, flag, base);
    return mergeCounts(base.roots.map((f) => tc.relPath(f)), flags, perFlag);
}

/* one worker thread of this script per flag, so the compiles run side by side (a failure rejects) */
type FlagReport = { counts: Record<string, number> } | { error: string };
function countFlagInWorker(flag: CandidateFlag): Promise<Record<string, number>> {
    return new Promise<Record<string, number>>((resolve, reject) => {
        const w = new wt.Worker(__filename, { workerData: { lmCandidateFlag: flag } });
        w.once('message', (m: FlagReport) => 'error' in m ? reject(new Error(m.error)) : resolve(m.counts));
        w.once('error', (e: Error) => reject(new Error('candidates ' + flag + ': ' + e.message)));
        w.once('exit', (code: number) => reject(new Error('candidates ' + flag + ': the worker exited with ' + code + ' without a result')));
    });
}
async function countFlagsInWorkers(flags: CandidateFlag[]): Promise<Partial<Record<CandidateFlag, Record<string, number>>>> {
    const counted = await Promise.all(flags.map((flag) => countFlagInWorker(flag)));
    const perFlag: Partial<Record<CandidateFlag, Record<string, number>>> = {};
    flags.forEach((flag, i) => { perFlag[flag] = counted[i] || {}; });
    return perFlag;
}

/* the baseline file: { about, flags, files: { path: { <flag>: n } } }; a missing flag is 0; throws on a malformed one */
function readCandidatesBaseline(file: string = CANDIDATES_BASELINE): CandidateFiles {
    const data = tc.configObject(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')), 'candidates baseline');
    const files = tc.configObject(data['files'], 'candidates baseline files');
    const out: CandidateFiles = {};
    for (const [name, raw] of Object.entries(files)) {
        const entry = tc.configObject(raw, 'candidates baseline ' + name), c = zeroCounts();
        for (const k of Object.keys(entry)) {
            if (!isFlag(k)) throw new Error('candidates baseline ' + name + ': ' + k + ' is not a candidate flag');
            const v = entry[k];
            if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new Error('candidates baseline ' + name + ': ' + k + ' is not a count');
            c[k] = v;
        }
        out[name] = c;
    }
    return out;
}

/* current against baseline: rises (fail, naming the file and flag), falls and stale entries (files no longer
 * counted, e.g. deleted ones; not a failure: --update drops them). A file not in the baseline is at 0 (locked). */
function compareCandidates(current: CandidateFiles, baseline: CandidateFiles): { rises: string[]; falls: string[]; stale: string[] } {
    const rises: string[] = [], falls: string[] = [];
    for (const name of Object.keys(current).sort()) {
        const now = current[name] || zeroCounts(), was = baseline[name] || zeroCounts();
        for (const k of CANDIDATE_FLAGS) {
            if (now[k] > was[k]) rises.push(name + ': ' + k + ' ' + now[k] + ' > baseline ' + was[k]);
            else if (now[k] < was[k]) falls.push(name + ': ' + k + ' ' + now[k] + ' < baseline ' + was[k]);
        }
    }
    const stale = Object.keys(baseline).filter((name) => !Object.prototype.hasOwnProperty.call(current, name)).sort();
    return { rises, falls, stale };
}

/* the lowered baseline: the current counts where none rose; stale and all-zero entries dropped; refuses a rise */
function lowerCandidatesBaseline(current: CandidateFiles, baseline: CandidateFiles): CandidateFiles {
    const { rises } = compareCandidates(current, baseline);
    if (rises.length) throw new Error('candidates: --update never raises a count:\n  ' + rises.join('\n  '));
    const out: CandidateFiles = {};
    for (const name of Object.keys(current).sort()) {
        const c = current[name] || zeroCounts();
        if (CANDIDATE_FLAGS.some((k) => c[k] > 0)) out[name] = { ...c };
    }
    return out;
}

function writeCandidatesBaseline(files: CandidateFiles, file: string = CANDIDATES_BASELINE): void {
    const data = {
        about: 'Strict-flag candidate errors (TS-21) of each file of developers/tsconfig.check.json compiled again with one more ' +
            'flag (node developers/tools/typecheck.js --candidates). A file with more fails (a file not listed has 0, locked). ' +
            'Lower it when a candidate error is fixed: ' + UPDATE_HINT + ' (it never raises a count). ' +
            'Never add to it to make new code pass.',
        flags: CANDIDATE_FLAGS,
        files
    };
    fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
}

/* the fixture contract: in a candidate where `file` gets CANDIDATE_PROBE appended, the comparison with the current
 * counts as baseline rises exactly once per counted flag, on that file */
function candidatesContract(ts: TsCompiler, base: BaseProgram, current: CandidateFiles, file: string,
    flags: CandidateFlag[] = activeFlags(base.options)): string[] {
    const name = tc.relPath(file);
    const original = base.program.getSourceFile(file);
    if (!original) return ['candidates contract: ' + name + ' is not in the program'];
    const counted: CandidateFiles = { [name]: zeroCounts() };
    for (const flag of flags) {
        const candidate = tc.candidateProgram(ts, base, file, original.text + CANDIDATE_PROBE, flagOptions(flag));
        const sf = candidate.getSourceFile(file);
        if (!sf) return ['candidates contract: ' + name + ' is not in the candidate program'];
        addErrors(ts, counted, flag, [...candidate.getSyntacticDiagnostics(sf), ...candidate.getSemanticDiagnostics(sf)]);
    }
    const { rises } = compareCandidates(counted, { [name]: current[name] || zeroCounts() });
    const want = flags.map((f) => name + ': ' + f + ' ');
    if (rises.length !== want.length || !want.every((w, i) => (rises[i] || '').startsWith(w))) {
        return ['candidates contract: appending an index read of each kind to ' + name + ' gave ' +
            (rises.length ? rises.join('; ') : 'no rise') + ' (expected one rise per flag: ' + flags.join(', ') + ', naming the file)'];
    }
    return [];
}

function totalsLine(r: CandidateResult, ms: number): string {
    return 'candidates: ' + CANDIDATE_FLAGS.map((f) => r.flags.indexOf(f) === -1 ? f + ' promoted (enabled in tsconfig.check.json)'
        : f + ' ' + r.totals[f] + ' (' + Object.keys(r.files).filter((n) => (r.files[n] || zeroCounts())[f] > 0).length + ' files, ' +
        r.zeroRoots[f] + ' of ' + r.roots.length + ' roots locked at 0)').join(', ') + ' (' + ms + ' ms)';
}

/* the command: resolves to the exit code, 0 or 1 */
async function main(argv: string[]): Promise<number> {
    const t0 = Date.now();
    const update = argv.indexOf('--update') !== -1;
    const rel = tc.relPath(CANDIDATES_BASELINE);
    try {
        const exists = fs.existsSync(CANDIDATES_BASELINE);
        if (!exists && !update) {
            console.log('candidates FAILED: ' + rel + ' is missing (only its very first write may create it; restore it from git)');
            return 1;
        }
        const baseline = exists ? readCandidatesBaseline() : null;
        const ts = tc.anyFlowCompiler();
        const config = ts.getParsedCommandLineOfConfigFile(tc.CONFIG, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined });
        const flags = activeFlags(config ? config.options : {});
        /* the flag programs compile in workers while this thread builds the base program for the contract */
        const pending = countFlagsInWorkers(flags);
        pending.catch(() => undefined);
        const base = tc.anyFlowProgram(ts);
        if (activeFlags(base.options).join() !== flags.join()) throw new Error('candidates: the flags of ' + tc.relPath(tc.CONFIG) + ' changed during the run');
        const result = mergeCounts(base.roots.map((f) => tc.relPath(f)), flags, await pending);
        console.log(totalsLine(result, Date.now() - t0));
        const first = base.roots[0];
        const problems = (baseline ? promotedProblems(base.options, baseline) : [])
            .concat(first ? candidatesContract(ts, base, result.files, first, result.flags) : ['candidates contract: tsconfig.check.json has no root']);
        const cmp = baseline ? compareCandidates(result.files, baseline) : { rises: [], falls: [], stale: [] };
        for (const r of cmp.rises) problems.push('candidates rise: ' + r);
        if (problems.length) {
            console.log(problems.join('\n'));
            console.log('candidates FAILED (' + problems.length + ' errors; fix the new index reads, never raise the baseline ' + rel + ')');
            return 1;
        }
        if (!baseline) {
            writeCandidatesBaseline(lowerCandidatesBaseline(result.files, result.files));
            console.log('candidates baseline created: ' + rel + ' (it was absent; from now on it only falls)');
        } else if (update) {
            writeCandidatesBaseline(lowerCandidatesBaseline(result.files, baseline));
            console.log('candidates baseline lowered: ' + rel + ' (' + cmp.falls.length + ' counts fell, ' + cmp.stale.length + ' stale entries dropped)');
        } else if (cmp.falls.length || cmp.stale.length) {
            for (const f of cmp.falls) console.log('  candidates improved: ' + f);
            for (const f of cmp.stale) console.log('  candidates stale baseline entry (file no longer counted): ' + f);
            console.log('  lower the baseline: ' + UPDATE_HINT);
        }
        console.log('candidates ok: no file rose, contract ok (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
        return 0;
    } catch (e: unknown) {
        console.log('candidates FAILED: ' + message(e));
        return 1;
    }
}

const api = { CANDIDATE_FLAGS, CANDIDATES_BASELINE, activeFlags, promotedProblems, countFlag, mergeCounts, countCandidates,
    readCandidatesBaseline, compareCandidates, lowerCandidatesBaseline, writeCandidatesBaseline, candidatesContract, main };
Object.assign(module.exports, api);

const workerData: unknown = wt.isMainThread ? null : wt.workerData;
const workerFlag = typeof workerData === 'object' && workerData !== null && 'lmCandidateFlag' in workerData ? workerData.lmCandidateFlag : null;
if (typeof workerFlag === 'string' && wt.parentPort) {
    let report: FlagReport;
    try {
        if (!isFlag(workerFlag)) throw new Error('candidates: ' + workerFlag + ' is not a candidate flag');
        report = { counts: countFlag(tc.anyFlowCompiler(), workerFlag) };
    } catch (e: unknown) { report = { error: message(e) }; }
    wt.parentPort.postMessage(report);
} else if (require.main === module) {
    void main(process.argv).then((code) => process.exit(code));
}
export = api;
