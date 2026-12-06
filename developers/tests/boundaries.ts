/* Dependency direction guard (owner plan "new 7", sections 2 and 12C: enforced module boundaries).
 * developers/tests/fixtures/boundaries.json lists the directions that are not allowed, mapped to
 * today's folders. Each rule names the files it applies to ("from": path prefixes) and what they
 * must not use:
 *   tokens   code patterns (regular expressions on the code without comments and strings), e.g.
 *            the DOM (document., $(, jQuery) or a toast;
 *   names    calls of the functions another part defines (definedIn: path prefixes): the methods it
 *            merges into LM / drawRender and its LM.X = function (any call: this.x(, drawRender.x(), its
 *            window.X and file-scope globals (a bare call, window.x( or LM.<...>.x(), jsscan.js. A function
 *            local to the part's IIFE is not reachable by name from another file, so it is not watched.
 *            Names also defined outside definedIn (anywhere, local ones included), or shorter than 5
 *            letters, are left out (too generic). "each": every folder directly under definedIn (but
 *            "except") is a part of its own, whose files must not call the names of the other folders.
 *            "reads": a global also counts when it is only read (window.x / LM.<...>.x, typeof included);
 *   writes   assignments to a state field (regular expressions used as written, e.g. \.gameMode\s*=(?!=)),
 *            outside the field's "owner" files (path prefixes), which are not scanned;
 *   members  reads and writes of another part's private members (._name / window._name) whose name is
 *            assigned (or defined as a function or method) only under definedIn; names of 4 letters or
 *            less are left out. "except": folders inside definedIn that are not part of it (their
 *            names count as defined outside, and the rule applies to their files).
 * The uses that existed when the check was added are the rule's "debt" (file: count). A file using
 * more than its debt fails; a file using less is an improvement (lower the debt:
 * node developers/tests/boundaries.js --update, which never raises it). A debt key that is a folder
 * listed in the fixture's "pool" (engine/core/render/, which the renderer retirement reshapes) counts
 * the files under it together: moving a use between them is neutral, removing one lowers it.
 * A use that is right for a reason the scan cannot see goes into the rule's "allow" as "file|what":
 * "reason" ("*|what": in every file).
 * Self-test (every run): each pattern of a tokens / writes rule must hit the rule's "sample" (and none
 * its "clean" code); a names / members rule must find a generated use of a watched name and not the
 * same text in a comment or a string; each "selftest" candidate of the fixture (a line added to a copy
 * of a real file, or to a new file) must add one use beyond the debt.
 * Scanned: LMexpress/ and LMmobile/ (the phone script; "from" / "definedIn" may name LMmobile/ too).
 * node developers/tests/boundaries.js [--list] [--update]   (--list: every use with its line) */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');

type ScanResult = ReturnType<typeof jsscan.scan>;
interface BoundaryRule {
    id: string;
    rule: string;
    fix: string;
    from: string[];
    tokens?: string[];
    names?: { definedIn: string[]; reads?: boolean; each?: boolean; except?: string[] };
    writes?: string[];
    owner?: string[];
    members?: { definedIn: string[]; except?: string[] };
    sample?: string;
    clean?: string;
    allow?: Record<string, string>;
    debt?: Record<string, number>;
}
interface BoundarySelfTest {
    rule: string;
    file: string;
    insert: string;
}
interface BoundariesConfig {
    about?: string;
    pool?: string[];
    selftest?: BoundarySelfTest[];
    rules: BoundaryRule[];
}
interface BoundaryPattern {
    what?: string;
    group?: boolean;
    re: RegExp;
}
interface CompiledRule {
    rule: BoundaryRule;
    /* the patterns for a file (an "each" rule watches the names of the other folders) */
    patsFor: (f: string) => BoundaryPattern[];
    /* a file the rule applies to: under "from", not under definedIn (names / members), not an owner (writes) */
    applies: (f: string) => boolean;
    /* for the generated self-test: a watched name and a file it is watched in */
    probe: [string, string] | null;
}
type Use = [string, number];

const ROOT = path.join(__dirname, '..', '..');
const RULES = path.join(__dirname, 'fixtures', 'boundaries.json');
const SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const cfg = JSON.parse(fs.readFileSync(RULES, 'utf8')) as BoundariesConfig;
const under = (rel: string, prefixes: readonly string[]): boolean => prefixes.some((p) => rel === p || rel.indexOf(p) === 0);
const POOL = cfg.pool || [];

const files = jsscan.listJs(ROOT, 'LMexpress', SKIP).concat(jsscan.listJs(ROOT, 'LMmobile', SKIP));
const scanned = new Map<string, ScanResult>();
/* members: ._name assignments (= and the compound forms, not == / ===) and functions / methods named _name */
const MEMBER_DEF = /\.\s*(_[A-Za-z$][\w$]*)\s*(?:[-+*/%&|^]|<<|>>>?|\*\*|&&|\|\||\?\?)?=(?!=)/g;
/* names: every definition (defsOf, to leave out the names defined in more than one part), the merged
 * methods and LM.X = function (methodDefsOf) and the window / file-scope globals (globalDefsOf) */
const defsOf = new Map<string, Set<string>>(), methodDefsOf = new Map<string, Set<string>>(), globalDefsOf = new Map<string, Set<string>>();
const memberDefsOf = new Map<string, Set<string>>();
for (const f of files) {
    const res = jsscan.scan(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    scanned.set(f, res);
    const d = new Set<string>(), m = new Set<string>(), g = new Set<string>();
    for (const a of jsscan.windowAssignments(res)) g.add(a.name);
    for (const fn of res.fns) if (fn.top && fn.name) (fn.kind === 'global' || fn.kind === 'lm' ? m : d).add(fn.name);
    for (const t of jsscan.topDeclarations(jsscan.fileScopeCode(res))) g.add(t.name);
    for (const n of m) d.add(n);
    for (const n of g) d.add(n);
    defsOf.set(f, d);
    methodDefsOf.set(f, m);
    globalDefsOf.set(f, g);
    const md = new Set<string>();
    for (const m of res.code.matchAll(MEMBER_DEF)) if (m[1]) md.add(m[1]);
    for (const fn of res.fns) if (fn.name && fn.name[0] === '_' && fn.kind !== 'expr' && fn.kind !== 'arrow') md.add(fn.name);
    memberDefsOf.set(f, md);
}

const ID = /^[A-Za-z_$][\w$]*$/;
const esc = (s: string): string => s.replace(/[$]/g, '\\$');
let fail = 0;
const out: string[] = [];
const check = (n: string, c: boolean, more?: string): void => { out.push((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const lowered: string[] = [];
let write = false;

/* the names defined under definedIn and nowhere else that is scanned (long enough to be specific) */
const watchedNames = (defs: Map<string, Set<string>>, definedIn: readonly string[], except?: readonly string[]): string[] => {
    const inside = new Set<string>(), outside = new Set<string>();
    for (const [f, d] of defs) for (const n of d) (under(f, definedIn) && !under(f, except || []) ? inside : outside).add(n);
    return [...inside].filter((n) => !outside.has(n) && n.length >= 5 && ID.test(n)).sort();
};
const regex = (rule: BoundaryRule, src: string, shown: string): RegExp | null => {
    try { return new RegExp(src, 'g'); } catch (e) {
        check(rule.id + ': ' + shown + ' is a valid regular expression', false, (e instanceof Error ? e.message : String(e)) + ': fix it in developers/tests/fixtures/boundaries.json');
        return null;
    }
};
/* the call patterns of the names defined under definedIn: a merged method or LM.X = function in any call
 * (drawRender.x(, this.x(, LM.x(; not Object.x( and the other built-ins), a window / file-scope global bare, as window.x( or LM.<...>.x(; both
 * also through x.call( / x.apply( / x.bind( */
const CALL = '\\s*(?:\\(|\\.\\s*(?:call|apply|bind)\\s*\\()';
const reachable = (definedIn: readonly string[]): { methods: Set<string>; globals: Set<string> } => {
    const methods = new Set<string>(), globals = new Set<string>();
    for (const [f, m] of methodDefsOf) if (under(f, definedIn)) for (const n of m) methods.add(n);
    for (const [f, g] of globalDefsOf) if (under(f, definedIn)) for (const n of g) if (!methods.has(n)) globals.add(n);
    return { methods, globals };
};
const callPatterns = (watched: readonly string[], definedIn: readonly string[], reads?: boolean): BoundaryPattern[] => {
    const { methods, globals } = reachable(definedIn), pats: BoundaryPattern[] = [];
    const anyCall = watched.filter((n) => methods.has(n)), globalCall = watched.filter((n) => globals.has(n) && !methods.has(n));
    const alt = (list: readonly string[]): string => '(' + list.map(esc).join('|') + ')';
    const VIA = '\\bwindow\\s*\\.\\s*|\\bLM(?:\\s*\\.\\s*[A-Za-z_$][\\w$]*)*\\s*\\.\\s*';
    /* not a method of a built-in (Object.create( is not application.create() */
    if (anyCall.length) pats.push({ group: true, re: new RegExp('(?:^|[^\\w$])(?<!\\b(?:Object|Array|Math|JSON|Number|String|Promise|Reflect|Date|console)\\s*\\.\\s*)' + alt(anyCall) + CALL, 'g') });
    if (globalCall.length && !reads) pats.push({ group: true, re: new RegExp('(?:^|[^\\w$.]|' + VIA + ')' + alt(globalCall) + CALL, 'g') });
    /* reads: any use through window. / LM., and a bare call (the two never overlap) */
    if (globalCall.length && reads) pats.push({ group: true, re: new RegExp('(?:' + VIA + ')' + alt(globalCall) + '(?![\\w$])', 'g') },
        { group: true, re: new RegExp('(?:^|[^\\w$.])' + alt(globalCall) + CALL, 'g') });
    return pats;
};
/* the names defined under definedIn (merged methods, LM.X = function, window / file-scope globals) and nowhere else */
const watchedCalls = (definedIn: readonly string[]): string[] => {
    const { methods, globals } = reachable(definedIn);
    return watchedNames(defsOf, definedIn).filter((n) => methods.has(n) || globals.has(n));
};
const compile = (rule: BoundaryRule): CompiledRule => {
    const pats: BoundaryPattern[] = [];
    let probe: [string, string] | null = null;
    /* a token that starts with a name must start a name in the code (not end one, not follow a dot),
     * or follow window. (window.document. / window.$( / window.toastr. / window.alert( are the same use) */
    if (rule.tokens) for (const t of rule.tokens) {
        const re = regex(rule, (t[0] === '\\' && t[1] === '.' ? '' : '(?:^|[^\\w$.]|\\bwindow\\.)') + '(?:' + t + ')', t);
        if (re) pats.push({ what: t, re });
    }
    /* a write pattern is used as written: it says itself what may come before the field */
    if (rule.writes) for (const t of rule.writes) {
        const re = regex(rule, t, t);
        if (re) pats.push({ what: t, re });
    }
    /* "each": the files of a folder must not call the names defined only in the other folders */
    const each = rule.names && rule.names.each ? rule.names : null;
    if (each) {
        const groups = [...new Set(files.map((f) => {
            const p = each.definedIn.find((d) => f.indexOf(d) === 0), rest = p ? f.slice(p.length) : '';
            return p && rest.indexOf('/') > 0 ? p + rest.slice(0, rest.indexOf('/') + 1) : '';
        }))].filter((g) => g && !under(g, each.except || [])).sort();
        const byGroup = new Map<string, BoundaryPattern[]>();
        let total = 0;
        for (const g of groups) {
            const watched = watchedCalls(groups.filter((o) => o !== g));
            total += watched.length;
            if (!watched.length) continue;
            byGroup.set(g, callPatterns(watched, groups.filter((o) => o !== g), each.reads));
            if (!probe) probe = [watched[0] || '', g + 'selftest.js'];
        }
        const groupOf = (f: string): string => groups.find((g) => f.indexOf(g) === 0) || '';
        check(rule.id + ': the ' + groups.length + ' folders under ' + each.definedIn.join(', ') + ' define names to watch (' + total + ')', total > 0, 'no definitions found: fix "definedIn" in developers/tests/fixtures/boundaries.json');
        return { rule, probe, patsFor: (f) => byGroup.get(groupOf(f)) || [], applies: (f) => under(f, rule.from) && groupOf(f) !== '' };
    }
    if (rule.names) {
        const definedIn = rule.names.definedIn;
        const watched = watchedCalls(definedIn);
        check(rule.id + ': ' + definedIn.join(', ') + ' defines names to watch (' + watched.length + ')', watched.length > 0, 'no definitions found: fix "definedIn" in developers/tests/fixtures/boundaries.json');
        if (watched.length) { pats.push(...callPatterns(watched, definedIn, rule.names.reads)); probe = [watched[0] || '', '']; }
    }
    if (rule.members) {
        const definedIn = rule.members.definedIn;
        const watched = watchedNames(memberDefsOf, definedIn, rule.members.except);
        check(rule.id + ': ' + definedIn.join(', ') + ' defines private members to watch (' + watched.length + ')', watched.length > 0, 'no definitions found: fix "definedIn" in developers/tests/fixtures/boundaries.json');
        /* every read or write of the member, through any object (window._x, this._x, conn._x) */
        if (watched.length) { pats.push({ group: true, re: new RegExp('\\.\\s*(' + watched.map(esc).join('|') + ')(?![\\w$])', 'g') }); probe = [watched[0] || '', '']; }
    }
    const exempt = (rule.names ? rule.names.definedIn : []).concat(rule.members ? rule.members.definedIn : [], rule.owner || []);
    /* members.except: folders inside definedIn that are not part of it (render/ inside engine/) */
    const kept = (rule.members && rule.members.except) || [];
    return { rule, probe, patsFor: () => pats, applies: (f) => under(f, rule.from) && (!under(f, exempt) || under(f, kept)) };
};
/* the uses of a rule in one file's code: [what, offset]; what: the name, or the matched text such as
 * document. / $( / toastr. / .gameMode= as --list prints it; allowed uses are left out */
const usesIn = (c: CompiledRule, f: string, code: string, noAllow?: boolean): Use[] => {
    const found: Use[] = [];
    const allow = noAllow ? undefined : c.rule.allow;
    for (const p of c.patsFor(f)) for (const m of code.matchAll(p.re)) {
        if (!m[0]) continue;
        const what = p.group ? (m[1] || '') : m[0].replace(/^(?:[^\w$.]|window\.)/, '').replace(/\s+/g, '');
        if (allow && (allow[f + '|' + what] || allow['*|' + what])) continue;
        found.push([what, m.index ?? 0]);
    }
    return found;
};
/* the debt key a file counts under: its own key, else the pooled folder it is in, else itself */
const keyOf = (debt: Record<string, number>, f: string): string => {
    if (debt[f] !== undefined) return f;
    for (const p of POOL) if (f.indexOf(p) === 0) return p;
    return f;
};
const perKey = (debt: Record<string, number>, uses: Map<string, Use[]>): Map<string, number> => {
    const m = new Map<string, number>();
    for (const [f, u] of uses) { const k = keyOf(debt, f); m.set(k, (m.get(k) || 0) + u.length); }
    return m;
};

const compiled = cfg.rules.map(compile);

/* self-test, part 1: each pattern hits the rule's sample and none hits its clean code; a names /
 * members rule finds a generated use of a watched name, not the same text in a comment or a string */
for (const c of compiled) {
    const r = c.rule;
    if (r.tokens || r.writes) {
        if (r.sample === undefined) { check(r.id + ': self-test sample', false, 'add "sample": code that every tokens / writes pattern of this rule hits, in developers/tests/fixtures/boundaries.json'); continue; }
        const hit = jsscan.scan(r.sample).code;
        const missed = c.patsFor('').filter((p) => !p.group && ![...hit.matchAll(p.re)].some((m) => m[0])).map((p) => p.what);
        const clean = r.clean === undefined ? [] : usesIn(c, '', jsscan.scan(r.clean).code, true).map((u) => u[0]);
        check(r.id + ': self-test (each pattern hits the sample' + (r.clean === undefined ? '' : ', none the clean code') + ')', missed.length === 0 && clean.length === 0,
            (missed.length ? 'no hit in "sample": ' + missed.join('  ') : '') + (clean.length ? ' hits in "clean": ' + clean.join('  ') : '') + '\n       a broken regular expression? fix it in developers/tests/fixtures/boundaries.json');
    }
    if (c.probe) {
        const [n, pf] = c.probe, call = r.names ? '()' : '';
        const sample = r.names ? 'window.' + n + '();\n' + n + '.call(null);\n' : 'window.' + n + ';\nthis.' + n + ' = 1;\n';
        const ignored = '// window.' + n + call + '\nvar s = "window.' + n + call + '";\n';
        const got = usesIn(c, pf, jsscan.scan(sample).code, true).length, quiet = usesIn(c, pf, jsscan.scan(ignored).code, true).length;
        check(r.id + ': self-test (' + n + ': 2 uses found, none in a comment or a string)', got === 2 && quiet === 0, 'found ' + got + ' and ' + quiet + ': the generated pattern is broken (developers/tests/boundaries.ts)');
    }
}

/* the uses of every rule, per file */
const usesOf = new Map<string, Map<string, Use[]>>();
for (const c of compiled) {
    const uses = new Map<string, Use[]>();
    let nFrom = 0;
    for (const f of files) {
        if (!c.applies(f)) continue;
        nFrom++;
        const res = scanned.get(f);
        const u = res ? usesIn(c, f, res.code) : [];
        if (u.length) uses.set(f, u);
    }
    if (!nFrom) check(c.rule.id + ': "from" matches files', false, 'no file under ' + c.rule.from.join(', ') + ': a folder moved? fix "from" in developers/tests/fixtures/boundaries.json');
    usesOf.set(c.rule.id, uses);
}

/* self-test, part 2: each candidate of the fixture (a line added to a copy of a file, or to a new file) is caught */
for (const t of cfg.selftest || []) {
    const c = compiled.find((x) => x.rule.id === t.rule);
    const exists = fs.existsSync(path.join(ROOT, t.file));
    const name = 'self-test: ' + t.rule + ' catches ' + t.insert + ' added to ' + (exists ? 'a copy of ' : 'a new ') + t.file;
    if (!c) { check(name, false, 'no rule "' + t.rule + '" in developers/tests/fixtures/boundaries.json'); continue; }
    if (!c.applies(t.file)) { check(name, false, 'the rule does not apply to ' + t.file + ': fix "selftest" in developers/tests/fixtures/boundaries.json'); continue; }
    const orig = exists ? fs.readFileSync(path.join(ROOT, t.file), 'utf8') : '';
    const before = usesIn(c, t.file, jsscan.scan(orig).code).length, after = usesIn(c, t.file, jsscan.scan(orig + '\n' + t.insert + '\n').code).length;
    const debt = c.rule.debt || {}, key = keyOf(debt, t.file);
    const keyUses = perKey(debt, usesOf.get(c.rule.id) || new Map<string, Use[]>()).get(key) || 0;
    check(name, after === before + 1 && keyUses - before + after > (debt[key] || 0),
        'uses ' + before + ' -> ' + after + ', debt of ' + key + ': ' + (debt[key] || 0) + ' (the candidate must add one use beyond the debt)');
}

for (const c of compiled) {
    const rule = c.rule, uses = usesOf.get(rule.id) || new Map<string, Use[]>();
    /* a new rule (no debt yet) takes today's uses as its debt (a pooled folder as one key); --update only lowers it */
    if (!rule.debt) {
        const initDebt: Record<string, number> = {};
        const now = perKey({}, uses);
        for (const k of [...now.keys()].sort()) { const v = now.get(k); if (v) initDebt[k] = v; }
        rule.debt = initDebt;
        write = true;
    }
    const debt = rule.debt;
    const counts = perKey(debt, uses);
    const over = [...counts].filter(([k, n]) => n > (debt[k] || 0)).map(([k, n]) => k + ': ' + n + ' (debt ' + (debt[k] || 0) + ')');
    const total = [...counts.values()].reduce((a, b) => a + b, 0), debtTotal = Object.values(debt).reduce((a, b) => a + b, 0);
    check(rule.id + ': ' + rule.rule + ' (' + total + ' uses in ' + uses.size + ' files, debt ' + debtTotal + ')', over.length === 0,
        over.join('\n       ') + '\n       ' + rule.fix + '\n       Intended? Add "file|what": "reason" to this rule\'s "allow" in developers/tests/fixtures/boundaries.json.' +
        (args.has('--list') ? '' : '\n       node developers/tests/boundaries.js --list shows each use with its line.'));
    if (args.has('--list')) {
        const lines: string[] = [];
        for (const [f, u] of uses) { const res = scanned.get(f); for (const [what, at] of u) lines.push(f + ':' + (res ? jsscan.lineAt(res.src, at + 1) : 0) + ' ' + what); }
        if (lines.length) out.push('       ' + lines.join('\n       '));
    }
    const less = Object.keys(debt).filter((k) => (counts.get(k) || 0) < (debt[k] || 0));
    if (less.length) lowered.push(rule.id + ': ' + less.join(', '));
    if (args.has('--update')) {
        const nextDebt: Record<string, number> = {};
        for (const k of Object.keys(debt)) { const v = Math.min(debt[k] || 0, counts.get(k) || 0); if (v) nextDebt[k] = v; }
        rule.debt = nextDebt;
        write = true;
    }
}
if (write) fs.writeFileSync(RULES, JSON.stringify(cfg, null, 1) + '\n');
console.log('scanned ' + files.length + ' files, ' + cfg.rules.length + ' rules in ' + (Date.now() - t0) + ' ms');
console.log(out.join('\n'));
if (lowered.length && !args.has('--update')) console.log('improvement: fewer uses than the debt in ' + lowered.join('; ') + '; lower the debt: node developers/tests/boundaries.js --update');
if (fail) process.exit(1);
console.log('boundaries ok');
