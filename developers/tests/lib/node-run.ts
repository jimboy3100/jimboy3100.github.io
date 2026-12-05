/* Parallel node child processes, shared by developers/tests/run.js (syntax checks, --node) and
 * developers/tools/verify.js (--jobs): runNode starts one node process and resolves like spawnSync,
 * pool runs a function over a list at most n at once, jobCount reads a --jobs value. Nothing is
 * executed when this file is loaded. */
'use strict';
import cp = require('node:child_process');

export interface NodeRunOpts {
    env?: NodeJS.ProcessEnv;
    cwd?: string;
    timeout?: number;
}
export interface NodeRunResult {
    status: number | null;
    stdout: string;
    stderr: string;
    error: Error | null;
    missing?: boolean;
}

/* a node child process as a promise: { status, stdout, stderr, error } like spawnSync (status null
 * and an error after the timeout) */
export function runNode(argv: readonly string[], opts?: NodeRunOpts): Promise<NodeRunResult> {
    return new Promise(resolve => {
        let stdout = '', stderr = '', error: Error | null = null, timer: ReturnType<typeof setTimeout> | null = null;
        const p = cp.spawn(process.execPath, [...argv], { env: (opts && opts.env) || process.env, ...(opts && opts.cwd ? { cwd: opts.cwd } : {}) });
        p.stdout.on('data', (d: Buffer | string) => { stdout += d; });
        p.stderr.on('data', (d: Buffer | string) => { stderr += d; });
        p.on('error', (e: Error) => { error = e; });
        const timeoutMs = opts && opts.timeout;
        if (timeoutMs) timer = setTimeout(() => { error = new Error('timed out after ' + Math.round(timeoutMs / 1000) + ' s'); try { p.kill(); } catch (_e) { } }, timeoutMs);
        p.on('close', (code: number | null) => { if (timer) clearTimeout(timer); resolve({ status: error ? null : code, stdout, stderr, error }); });
    });
}

/* runs fn over items, at most n at once; results in item order */
export async function pool<T, R>(items: readonly T[], n: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
    const res = new Array<R>(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(Math.max(1, n), items.length) }, async () => {
        while (next < items.length) { const i = next++; res[i] = await fn(items[i] as T, i); }
    }));
    return res;
}

/* the number of parallel jobs of a --jobs value: def when absent, else the whole number, at least 1
 * (1 for a value that is not a number) */
export function jobCount(raw: string | undefined, def: number): number {
    const n = Math.floor(Number(raw === undefined || raw === '' ? def : raw));
    return n >= 1 ? n : 1;
}
