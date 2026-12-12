/* The time limits of the node tests (fixtures/test-budgets.json), shared by run.js --node and
 * developers/tools/verify.js. Every test may take "quickSeconds" (10 s); a test that cannot meet that
 * today has a "slow" entry with its own "seconds" and the measurement behind it ("why"). With more than
 * one test running at once (--jobs above 1) each limit is multiplied by "jobsFactor". A test that passes
 * (or is a KNOWN failure) but takes longer than its limit is reported as OVER BUDGET and fails the run;
 * a time limit never skips a test (that is verify.js --budget S, a different thing). An entry that is
 * malformed or names no test stops the run. --test-budgets FILE reads another file, --test-budgets off
 * switches the limits off. The numbers may only go down: split a test that gets slower.
 * Nothing is executed here. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

export interface SlowEntry {
    readonly seconds: number;
    readonly why: string;
}
export interface TestBudgets {
    readonly quickSeconds: number;
    readonly jobsFactor: number;
    readonly slow: ReadonlyMap<string, SlowEntry>;
}

export const DEFAULT_FILE = path.join(__dirname, '..', 'fixtures', 'test-budgets.json');
/* a tool test of verify.js (tools/typecheck): a .js file of developers/tools */
const TOOL = /^tools\/[A-Za-z0-9_-]+$/;
const toolExists = (id: string): boolean => fs.existsSync(path.join(__dirname, '..', '..', id + '.js'));

function positive(v: unknown, at: string): number {
    if (typeof v !== 'number' || !(v > 0) || !Number.isFinite(v)) throw new Error(at + ' must be a number above 0');
    return v;
}
function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
/* the checked limits; known: the node test ids that exist (an entry naming another test, or a missing
 * tools/ file, fails) */
export function parseTestBudgets(data: unknown, known?: ReadonlySet<string>): TestBudgets {
    if (!isRecord(data)) throw new Error('test budgets: not an object');
    const extra = Object.keys(data).filter(k => !['about', 'quickSeconds', 'jobsFactor', 'slow'].includes(k));
    if (extra.length) throw new Error('test budgets: unknown field ' + extra.join(', '));
    const quickSeconds = positive(data['quickSeconds'], 'test budgets: "quickSeconds"');
    const jobsFactor = positive(data['jobsFactor'], 'test budgets: "jobsFactor"');
    if (jobsFactor < 1) throw new Error('test budgets: "jobsFactor" must be at least 1');
    if (!isRecord(data['slow'])) throw new Error('test budgets: "slow" must be an object');
    const slow = new Map<string, SlowEntry>();
    for (const [test, row] of Object.entries(data['slow'])) {
        const at = 'test budgets: slow "' + test + '"';
        if (!isRecord(row)) throw new Error(at + ': not an object');
        const more = Object.keys(row).filter(k => !['seconds', 'why'].includes(k));
        if (more.length) throw new Error(at + ': unknown field ' + more.join(', '));
        const seconds = positive(row['seconds'], at + ': "seconds"');
        if (seconds <= quickSeconds) throw new Error(at + ': ' + seconds + ' s is within quickSeconds; remove the entry');
        if (typeof row['why'] !== 'string' || !row['why'].trim()) throw new Error(at + ': "why" must be a non-empty string');
        if (TOOL.test(test) ? !toolExists(test) : known && !known.has(test)) throw new Error(at + ': no such node test');
        slow.set(test, { seconds, why: row['why'] });
    }
    return { quickSeconds, jobsFactor, slow };
}
/* the limits of a file, null for --test-budgets off */
export function loadTestBudgets(file: string | null = DEFAULT_FILE, known?: ReadonlySet<string>): TestBudgets | null {
    if (file === null) return null;
    let data: unknown;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e: unknown) { throw new Error('test budgets: cannot read ' + file + ': ' + (e instanceof Error ? e.message : String(e))); }
    return parseTestBudgets(data, known);
}
/* the seconds a test may take with this many jobs at once */
export function limitOf(budgets: TestBudgets, id: string, jobs: number): number {
    const entry = budgets.slow.get(id);
    const base = entry ? entry.seconds : budgets.quickSeconds;
    return jobs > 1 ? Math.round(base * budgets.jobsFactor * 10) / 10 : base;
}
/* the OVER BUDGET note of a run that took too long, '' within the limit or without limits */
export function overBudget(budgets: TestBudgets | null, id: string, jobs: number, seconds: number): string {
    if (!budgets) return '';
    const limit = limitOf(budgets, id, jobs);
    return seconds > limit ? 'OVER BUDGET ' + id + ' (' + seconds + ' s > ' + limit + ' s' + (jobs > 1 ? ', jobs ' + jobs : '') + ')' : '';
}
/* the slow tests first (longest limit first), then the rest in their order: one long test should not start last */
export function slowFirst<T>(budgets: TestBudgets | null, items: readonly T[], idOf: (item: T) => string): T[] {
    if (!budgets) return [...items];
    const secs = (t: T): number => { const e = budgets.slow.get(idOf(t)); return e ? e.seconds : 0; };
    return items.map((t, i) => ({ t, i, s: secs(t) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.t);
}
/* the --test-budgets FILE (or --test-budgets=FILE) of a command line, null for "off", else the fixture */
export function fileArg(argv: readonly string[]): string | null {
    const i = argv.indexOf('--test-budgets');
    let v: string | undefined;
    if (i >= 0) {
        v = argv[i + 1];
        if (!v || v.startsWith('--')) throw new Error('--test-budgets needs a file or off');
    } else {
        const eq = argv.find(a => a.startsWith('--test-budgets='));
        v = eq ? eq.slice('--test-budgets='.length) : undefined;
    }
    if (v === undefined) return DEFAULT_FILE;
    return v === 'off' ? null : path.resolve(v);
}
