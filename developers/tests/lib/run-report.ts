/* The report of one smoke page of developers/tests/run.js (a mode, or one part of it with --jobs): its
 * smoke.js result (result.json, progress.json in the page's output folder) as the lines run.js prints, the
 * summary line, the warnings and whether the run fails. Pure apart from reading those two files, so the
 * selection and probe matrix of developers/tests/release-gate.test.cts can call it without Chrome.
 * A probe that returns { skip: reason } (it cannot run here, e.g. no live game connection offline) is a
 * "skip", not a failure, except a phone probe's 'not the phone run' in the mobile run (the phone emulation
 * did not take): that is a FAIL. With requireProbes (run.js --require-probes) the page fails unless
 * smoke.js exited 0 and every probe of its list passed: no skip, none missing, none out of time. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

/* what runNode (lib/node-run.ts) gives back of a smoke.js run */
export interface SmokeRun {
    status: number | null;
    stdout?: string;
    stderr?: string;
    error?: Error | null;
}
export interface RunTask {
    mode: string;
    list: string[];
    label: string;
}
export interface TaskOutcome {
    t: RunTask;
    r: SmokeRun;
    out: string;
    limit: number;
    head: string;
}
export interface ProbeEntry {
    err?: string;
    fail?: string[];
    skip?: string | boolean;
    info?: unknown;
}
export interface SmokeTimeoutInfo {
    probe?: string;
    probeSecs?: number;
    secs?: number;
}
export interface SmokeResultJson {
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
export interface ReportOptions {
    /* run.js --jobs: above 1 the page's head line is part of its report */
    jobs: number;
    /* run.js --require-probes */
    requireProbes: boolean;
}
export interface TaskReport {
    lines: string[];
    summary: string;
    warnings: string[];
    failed: boolean;
}
interface SmokeProgress { probe?: string; at?: number; start?: number }

/* one probe result: 'FAIL' (err or fail entries), 'skip' (it returned { skip: reason }: it could not run
 * here, e.g. no live game connection offline; not a failure) or 'ok'. In the mobile run a phone probe's
 * skip 'not the phone run' is a FAIL: the phone emulation did not take (a skip in the desktop run). */
export function probeStatus(p: ProbeEntry, mobile: boolean): string {
    return (p.err || (p.fail && p.fail.length) || (mobile && p.skip === 'not the phone run')) ? 'FAIL' : p.skip ? 'skip' : 'ok';
}

export function reportTask({ t, r, out, limit, head }: TaskOutcome, opt: ReportOptions): TaskReport {
    const lines: string[] = [], warnings: string[] = [];
    const log = (s: string): void => { lines.push(s); };
    if (opt.jobs > 1) log(head);
    const mode = t.label;
    const text = (r.stdout || '') + (r.stderr || '');
    const resFile = path.join(out, 'result.json');
    const timedOut = r.status === 4 && fs.existsSync(resFile);
    if ((r.status !== 0 && !timedOut) || !fs.existsSync(resFile)) {
        log(text.trim());
        /* which probe was running (smoke.js keeps it in progress.json while the probes run) */
        let prog: SmokeProgress | null = null;
        try { const p: SmokeProgress = JSON.parse(fs.readFileSync(path.join(out, 'progress.json'), 'utf8')); prog = p; } catch (_e) { }
        if (prog && prog.probe && prog.at !== undefined && prog.start !== undefined) log(mode + ': probe ' + prog.probe + ' was running (for ' + Math.round((Date.now() - prog.at) / 1000) + ' s, ' + Math.round((Date.now() - prog.start) / 1000) + ' s after the probes started)');
        log(mode + ': smoke run failed (exit ' + r.status + (r.error ? ', ' + r.error.message : '') + ')');
        return { lines, summary: mode + ': smoke run FAILED', warnings, failed: true };
    }
    const res: SmokeResultJson = JSON.parse(fs.readFileSync(resFile, 'utf8'));
    let probe: Record<string, ProbeEntry> | null = null;
    const probeProblems: string[] = [];
    let probeOk = 0, probeSkipped = 0;
    try { const p: Record<string, ProbeEntry> | null = typeof res.probe === 'string' ? JSON.parse(res.probe) : null; probe = p; } catch (_e) { }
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
    /* --require-probes: smoke.js exited 0 and every probe of the list passed (no skip, none missing or out of time) */
    if (opt.requireProbes && (r.status !== 0 || !t.list.length || probeOk !== t.list.length || probeSkipped !== 0))
        probeProblems.push('required probes incomplete: ' + probeOk + '/' + t.list.length + ' passed; skipped ' + probeSkipped + '; exit ' + r.status);
    log('  page errors: ' + res.errorCount);
    res.errors.forEach(e => log('    ' + e));
    probeProblems.forEach(e => log('    PROBE ' + e));
    log('  log errors (warning only): ' + res.logErrorCount);
    res.logErrors.slice(0, 15).forEach(e => log('    ' + e));
    if (res.logErrorCount) warnings.push(mode + ': ' + res.logErrorCount + ' log errors');
    const ok = res.errorCount === 0 && probeProblems.length === 0;
    return {
        lines, warnings, failed: !ok,
        summary: mode + ': ' + (ok ? 'ok' : 'FAILED') + ' (probes ok ' + probeOk + ', skipped ' + probeSkipped + ', page errors ' + res.errorCount + ', probe problems ' + probeProblems.length + ', log errors ' + res.logErrorCount + ')'
    };
}
