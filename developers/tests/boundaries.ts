/* Dependency direction guard (owner plan "new 7", sections 2 and 12C: enforced module boundaries).
 * developers/tests/fixtures/boundaries.json lists the directions that are not allowed, mapped to
 * today's folders. Each rule names the files it applies to ("from": path prefixes) and what they
 * must not use:
 *   tokens   code patterns (regular expressions on the code without comments and strings), e.g.
 *            the DOM (document., $(, jQuery) or a toast;
 *   names    calls of the functions another part defines (definedIn: path prefixes): its window.X
 *            globals, top-level functions and the methods it merges into LM / drawRender (jsscan.js).
 *            Names also defined outside definedIn, or shorter than 5 letters, are left out (too generic).
 * The uses that existed when the check was added are the rule's "debt" (file: count). A file using
 * more than its debt fails; a file using less is an improvement (lower the debt:
 * node developers/tests/boundaries.js --update, which never raises it). A use that is right for a
 * reason the scan cannot see goes into the rule's "allow" as "file|what": "reason".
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
    names?: { definedIn: string[] };
    allow?: Record<string, string>;
    debt?: Record<string, number>;
}
interface BoundariesConfig {
    about?: string;
    rules: BoundaryRule[];
}
interface BoundaryPattern {
    what?: string;
    names?: boolean;
    re: RegExp;
}

const ROOT = path.join(__dirname, '..', '..');
const RULES = path.join(__dirname, 'fixtures', 'boundaries.json');
const SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const cfg = JSON.parse(fs.readFileSync(RULES, 'utf8')) as BoundariesConfig;
const under = (rel: string, prefixes: readonly string[]): boolean => prefixes.some((p) => rel === p || rel.indexOf(p) === 0);

const files = jsscan.listJs(ROOT, 'LMexpress', SKIP).concat(jsscan.listJs(ROOT, 'LMmobile', SKIP));
const scanned = new Map<string, ScanResult>();
const needed = new Set<string>();
for (const r of cfg.rules) for (const f of files) if (under(f, r.from) || (r.names && under(f, r.names.definedIn))) needed.add(f);
/* every file defines names (to drop the generic ones), only the files of the rules are scanned fully */
const defsOf = new Map<string, Set<string>>();
for (const f of files) {
    const res = jsscan.scan(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (needed.has(f)) scanned.set(f, res);
    const d = new Set<string>();
    for (const a of jsscan.windowAssignments(res)) d.add(a.name);
    for (const fn of res.fns) if (fn.top && fn.name) d.add(fn.name);
    for (const t of jsscan.topDeclarations(jsscan.fileScopeCode(res))) d.add(t.name);
    defsOf.set(f, d);
}

const ID = /^[A-Za-z_$][\w$]*$/;
const esc = (s: string): string => s.replace(/[$]/g, '\\$');
let fail = 0;
const out: string[] = [];
const check = (n: string, c: boolean, more?: string): void => { out.push((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const lowered: string[] = [];
let write = false;
for (const rule of cfg.rules) {
    const pats: BoundaryPattern[] = [];
    /* a token that starts with a name must start a name in the code (not end one, not follow a dot),
     * or follow window. (window.document. / window.$( / window.toastr. / window.alert( are the same use) */
    if (rule.tokens) for (const t of rule.tokens) pats.push({ what: t, re: new RegExp((t[0] === '\\' && t[1] === '.' ? '' : '(?:^|[^\\w$.]|\\bwindow\\.)') + '(?:' + t + ')', 'g') });
    if (rule.names) {
        const inside = new Set<string>(), outside = new Set<string>();
        const definedIn = rule.names.definedIn;
        for (const [f, d] of defsOf) for (const n of d) (under(f, definedIn) ? inside : outside).add(n);
        const list = [...inside].filter((n) => !outside.has(n) && n.length >= 5 && ID.test(n)).sort();
        /* one pattern for all names: a call, bare or as a member (drawRender.x(, this.x(, window.x(),
         * also through x.call( / x.apply( / x.bind( */
        check(rule.id + ': ' + rule.names.definedIn.join(', ') + ' defines names to watch (' + list.length + ')', list.length > 0, 'no definitions found: fix "definedIn" in developers/tests/fixtures/boundaries.json');
        if (list.length) pats.push({ names: true, re: new RegExp('(?:^|[^\\w$])(' + list.map(esc).join('|') + ')\\s*(?:\\(|\\.\\s*(?:call|apply|bind)\\s*\\()', 'g') });
    }
    const uses = new Map<string, number>(), lines: string[] = [];
    let nFrom = 0;
    for (const f of files) {
        if (!under(f, rule.from) || (rule.names && under(f, rule.names.definedIn))) continue;
        nFrom++;
        const res = scanned.get(f);
        if (!res) continue;
        let n = 0;
        for (const p of pats) for (const m of res.code.matchAll(p.re)) {
            /* what was used: the name, or the matched text (document. / $( / toastr. / .sendMessage() */
            const what = p.names ? m[1] : m[0].replace(/^(?:[^\w$.]|window\.)/, '').replace(/\s+/g, '');
            if (rule.allow && rule.allow[f + '|' + what]) continue;
            n++;
            if (args.has('--list')) lines.push(f + ':' + jsscan.lineAt(res.src, (m.index ?? 0) + 1) + ' ' + what);
        }
        if (n) uses.set(f, n);
    }
    if (!nFrom) check(rule.id + ': "from" matches files', false, 'no file under ' + rule.from.join(', ') + ': a folder moved? fix "from" in developers/tests/fixtures/boundaries.json');
    /* a new rule (no debt yet) takes today's uses as its debt; --update only lowers it */
    if (!rule.debt) {
        const initDebt: Record<string, number> = {};
        for (const f of [...uses.keys()].sort()) { const v = uses.get(f); if (v !== undefined) initDebt[f] = v; }
        rule.debt = initDebt;
        write = true;
    }
    const debt = rule.debt;
    const over = [...uses].filter(([f, n]) => n > (debt[f] || 0)).map(([f, n]) => f + ': ' + n + ' (debt ' + (debt[f] || 0) + ')');
    const total = [...uses.values()].reduce((a, b) => a + b, 0), debtTotal = Object.values(debt).reduce((a, b) => a + b, 0);
    check(rule.id + ': ' + rule.rule + ' (' + total + ' uses in ' + uses.size + ' files, debt ' + debtTotal + ')', over.length === 0,
        over.join('\n       ') + '\n       ' + rule.fix + '\n       Intended? Add "file|what": "reason" to this rule\'s "allow" in developers/tests/fixtures/boundaries.json.' +
        (args.has('--list') ? '' : '\n       node developers/tests/boundaries.js --list shows each use with its line.'));
    if (args.has('--list') && lines.length) out.push('       ' + lines.join('\n       '));
    const less = Object.keys(debt).filter((f) => (uses.get(f) || 0) < debt[f]);
    if (less.length) lowered.push(rule.id + ': ' + less.join(', '));
    if (args.has('--update')) {
        const nextDebt: Record<string, number> = {};
        for (const f of Object.keys(debt)) { const v = Math.min(debt[f], uses.get(f) || 0); if (v) nextDebt[f] = v; }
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
