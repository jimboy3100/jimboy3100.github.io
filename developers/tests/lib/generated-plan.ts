/* Pure planning for the generated-artifact guard (developers/tests/generated.ts): which generators'
 * compare-only commands run, and the ownership errors of the registry against the files present.
 * Exact outputs must exist even when unchanged, a glob output must match a present file, one output has
 * one owner (only the shared userscript has two), and a file marked as generated must be an output of
 * a generator: a header naming a generator is no ownership evidence. A generator's "edits" are files it
 * rewrites only in part (plain asset references, an icon sprite, a release anchor): they must exist and they
 * start its check like an output, but they give no ownership, so several generators and the file's owner
 * may edit one page. A generator with history "full" needs the whole Git history: a shallow clone skips it. */
'use strict';

interface GeneratorSpec {
    id: string;
    outputs: string[];
    inputs: string[];
    edits?: string[];
    check?: string[];
    needs?: string;
    history?: string;
    fix: string;
}
interface PlannedCheck {
    owner: GeneratorSpec;
    hit: string[];
    reason: 'all' | 'changed' | 'missing';
}
interface GeneratedPlan {
    errors: string[];
    checks: PlannedCheck[];
    skipped: GeneratorSpec[];
    owners: Map<string, string[]>;
}
interface PlanOptions {
    shallow?: boolean;
}
type Matcher = (patterns: string[]) => (p: string) => unknown;

const SHARED_OUTPUT = 'LMexpress/userscript-loader.js';
const SHARED_OWNERS = ['i18n-extension', 'loader-shared'];
function isShared(p: string, ids: readonly string[]): boolean {
    return p === SHARED_OUTPUT && ids.length === SHARED_OWNERS.length &&
        SHARED_OWNERS.every(id => ids.includes(id));
}
function exact(p: string): boolean { return !/[*?]/.test(p); }

function planGeneratedChecks(
    generators: readonly GeneratorSpec[],
    present: ReadonlySet<string>,
    marked: readonly string[],
    changed: readonly string[] | null,
    match: Matcher,
    options: PlanOptions = {}
): GeneratedPlan {
    const errors: string[] = [], checks: PlannedCheck[] = [], skipped: GeneratorSpec[] = [];
    const owners = new Map<string, string[]>();
    const ids = new Set<string>();
    const candidates = new Set(present);
    for (const g of generators) {
        if (ids.has(g.id)) errors.push('Duplicate generator: ' + g.id);
        ids.add(g.id);
        const edits = g.edits || [];
        if (!g.outputs.length && !edits.length) errors.push('Empty outputs: ' + g.id);
        if (new Set(g.outputs).size !== g.outputs.length)
            errors.push('Duplicate output pattern: ' + g.id);
        if (new Set(edits).size !== edits.length || edits.some(p => g.outputs.includes(p)))
            errors.push('Duplicate edit pattern: ' + g.id);
        if (g.history !== undefined && g.history !== 'full')
            errors.push('Unknown history requirement: ' + g.id + ' / ' + g.history);
        if (!g.check?.length || g.check.some(x => !x.trim()))
            errors.push('Missing compare-only command: ' + g.id);
        for (const p of g.outputs) if (exact(p)) candidates.add(p);
    }
    for (const g of generators) {
        const edits = g.edits || [];
        const outputMatch = match(g.outputs), touch = match([...g.inputs, ...g.outputs, ...edits]);
        for (const p of candidates) if (outputMatch(p)) {
            const previous = owners.get(p) || [];
            previous.push(g.id); owners.set(p, previous);
        }
        let missing = false;
        for (const p of [...g.outputs, ...edits]) {
            if (exact(p)) {
                if (!present.has(p)) { missing = true; errors.push(g.id + ': missing output ' + p); }
            } else {
                const one = match([p]);
                if (![...present].some(x => !!one(x))) { missing = true; errors.push(g.id + ': empty output pattern ' + p); }
            }
        }
        const hit = changed === null ? [] : changed.filter(p => !!touch(p));
        if (g.history === 'full' && options.shallow) skipped.push(g);
        else if (missing || changed === null || hit.length)
            checks.push({ owner: g, hit, reason: missing ? 'missing' : changed === null ? 'all' : 'changed' });
    }
    for (const [p, claims] of owners)
        if (claims.length > 1 && !isShared(p, claims))
            errors.push('Conflicting generated owners: ' + p + ' / ' + claims.join(', '));
    for (const p of marked) if (!owners.has(p))
        errors.push('Unowned generated marker: ' + p);
    return { errors, checks, skipped, owners };
}

/* one compare-only command per guard invocation: identical argument vectors share one run */
function commandKey(argv: readonly string[]): string {
    if (!argv.length || argv.some(x => !x.trim())) throw Error('Invalid compare command');
    return JSON.stringify(argv);
}

const api = { planGeneratedChecks, commandKey };
export = api;
