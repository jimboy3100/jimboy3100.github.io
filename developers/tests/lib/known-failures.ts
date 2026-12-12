/* The known failures of the node tests (fixtures/known-failures.json), shared by run.js --node and
 * developers/tools/verify.js. Each entry names a test (its id, lib/test-entrypoints.ts), why it fails,
 * who owns the fix and an expiry date (YYYY-MM-DD, the last day it may still fail); "lines" (optional)
 * are patterns every `FAIL ...` line of the test's output must match. A run reports such a failure as
 * KNOWN and does not fail on it. It still fails on:
 *  - a failing test that is not listed (FAIL);
 *  - a listed test that passes: a stale known failure, remove its entry;
 *  - a listed test run after its expiry date, failing or not;
 *  - a listed test whose output has a FAIL line outside its "lines", or none of them (a crash);
 *  - an entry that is malformed, repeated or names no test.
 * Nothing is executed here. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

export interface KnownFailure {
    readonly test: string;
    readonly reason: string;
    readonly owner: string;
    readonly expiry: string;
    readonly lines?: readonly string[];
}
export type KnownTable = ReadonlyMap<string, KnownFailure>;
export type Verdict = 'ok' | 'KNOWN' | 'FAIL';
export interface Judgement {
    readonly verdict: Verdict;
    readonly note: string;
}

export const DEFAULT_FILE = path.join(__dirname, '..', 'fixtures', 'known-failures.json');
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FAIL_LINE = /^\s*FAIL\b.*$/gm;
const FAIL_SUMMARY = /^\s*(?:\d+\s+FAILED|FAILED\s+\d+|RESULT:\s*FAIL)\b.*$/gm;

function text(row: Record<string, unknown>, key: string, at: string): string {
    const v = row[key];
    if (typeof v !== 'string' || !v.trim()) throw new Error(at + ': "' + key + '" must be a non-empty string');
    return v;
}
/* today as YYYY-MM-DD (UTC), the form of an expiry */
export function today(now: Date = new Date()): string {
    return now.toISOString().slice(0, 10);
}
/* the checked table, by test id; known: the test ids that exist (an entry naming another fails) */
export function parseKnownFailures(data: unknown, known?: ReadonlySet<string>): KnownTable {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('known failures: not an object');
    const list = (data as Record<string, unknown>)['failures'];
    if (!Array.isArray(list)) throw new Error('known failures: "failures" must be an array');
    const table = new Map<string, KnownFailure>();
    list.forEach((raw: unknown, i: number) => {
        let at = 'known failures[' + i + ']';
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(at + ': not an object');
        const row = raw as Record<string, unknown>;
        const test = text(row, 'test', at);
        at += ' (' + test + ')';
        const extra = Object.keys(row).filter(k => !['test', 'reason', 'owner', 'expiry', 'lines'].includes(k));
        if (extra.length) throw new Error(at + ': unknown field ' + extra.join(', '));
        const expiry = text(row, 'expiry', at);
        if (!DATE.test(expiry) || today(new Date(expiry + 'T00:00:00Z')) !== expiry) throw new Error(at + ': "expiry" must be a date YYYY-MM-DD');
        let lines: string[] | undefined;
        if (row['lines'] !== undefined) {
            if (!Array.isArray(row['lines']) || !row['lines'].length || !row['lines'].every((l: unknown) => typeof l === 'string' && l))
                throw new Error(at + ': "lines" must be a non-empty array of patterns');
            lines = row['lines'] as string[];
            for (const l of lines) { try { new RegExp(l); } catch (_e) { throw new Error(at + ': bad pattern in "lines": ' + l); } }
        }
        if (table.has(test)) throw new Error(at + ': listed twice');
        if (known && !known.has(test)) throw new Error(at + ': no such node test');
        table.set(test, { test, reason: text(row, 'reason', at), owner: text(row, 'owner', at), expiry, ...(lines ? { lines } : {}) });
    });
    return table;
}
export function loadKnownFailures(file: string = DEFAULT_FILE, known?: ReadonlySet<string>): KnownTable {
    let data: unknown;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e: unknown) { throw new Error('known failures: cannot read ' + file + ': ' + (e instanceof Error ? e.message : String(e))); }
    return parseKnownFailures(data, known);
}
/* the verdict on one test run: its exit status and output against its entry (if any) */
export function judge(entry: KnownFailure | undefined, passed: boolean, output: string, day: string = today()): Judgement {
    const fails = (output.match(FAIL_LINE) || []).map(l => l.trim());
    const badSummary = (output.match(FAIL_SUMMARY) || []).map(l => l.trim());
    if (!entry) {
        if (!passed) return { verdict: 'FAIL', note: '' };
        if (fails.length || badSummary.length) {
            const sample = (fails.length ? fails : badSummary).slice(0, 3).join(' | ');
            return { verdict: 'FAIL', note: 'exited 0 with FAIL output: ' + sample };
        }
        return { verdict: 'ok', note: '' };
    }
    if (passed) return { verdict: 'FAIL', note: 'stale known failure: it passes, remove its entry from fixtures/known-failures.json' };
    if (day > entry.expiry) return { verdict: 'FAIL', note: 'expired known failure (expiry ' + entry.expiry + ', owner ' + entry.owner + '): fix it, or renew the entry with a reason' };
    if (entry.lines) {
        const res = entry.lines.map(l => new RegExp(l));
        const fails = (output.match(FAIL_LINE) || []).map(l => l.trim());
        const other = fails.filter(l => !res.some(r => r.test(l)));
        if (other.length) return { verdict: 'FAIL', note: 'failure outside the known one: ' + other.slice(0, 3).join(' | ') };
        if (!fails.length) return { verdict: 'FAIL', note: 'none of the known failure lines appeared (exit without its FAIL lines)' };
    }
    return { verdict: 'KNOWN', note: 'known failure: ' + entry.reason + ' (owner ' + entry.owner + ', until ' + entry.expiry + ')' };
}
/* the --known-failures FILE (or --known-failures=FILE) of a command line, else the fixture */
export function fileArg(argv: readonly string[]): string {
    const i = argv.indexOf('--known-failures');
    if (i >= 0) {
        const v = argv[i + 1];
        if (!v || v.startsWith('--')) throw new Error('--known-failures needs a file');
        return path.resolve(v);
    }
    const eq = argv.find(a => a.startsWith('--known-failures='));
    return eq ? path.resolve(eq.slice('--known-failures='.length)) : DEFAULT_FILE;
}
