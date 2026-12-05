/* Page event registry (improvement EV-7: typed registry of the custom events Legend Mod dispatches).
 * Legend Mod's files signal each other with custom events on document (and a few on window, one through
 * jQuery). Every such event is listed in developers/tests/fixtures/dom-events.json with:
 *   target     document, window or jquery (jQuery's own event system: $(document).trigger / .on);
 *   owner      the file that owns the event (it dispatches it; other files may dispatch it too);
 *   listeners  the files that listen to it (addEventListener, or .on / .one for jquery), as the scan finds them;
 *   external   when nobody in Legend Mod listens: who does (agar.io's own page script, the extension's page writer);
 *   reason     when nobody listens at all: why it is still dispatched (public for user scripts: then
 *              developers/LMEvents.md documents it);
 *   injected   when the dispatch is code written into the page as a string (the loader bootstrap): what writes it.
 * The types of the events are developers/types/dom-events.d.ts (DocumentEventMap / WindowEventMap): its
 * keys equal the document / window events of the fixture.
 * Scanned: the .js files of LMexpress/ and LMmobile/ (vendor/, *.min.js, bots/agario-bots2/ and the generated
 * skin registry left out; developers/tests/lib/jsscan.js blanks comments and strings first):
 *   new CustomEvent('x' / new Event('x' (the receiver of the dispatchEvent around it gives the target),
 *   a call of a registered dispatch helper ("helpers": name -> file) with a literal name, and
 *   jQuery .trigger('x' / .triggerHandler('x'. A name of fixture "browser" (input, change, click...) is
 *   the browser's own event, not ours. new CustomEvent(name with a variable name is only allowed inside a helper.
 * Fails: a dispatched name that is not registered, a dispatch on another target than the registered one,
 * an event name built at run time outside a helper, a registered event nothing dispatches (unless
 * "injected"), an owner that does not dispatch it, listeners that differ from the scan (--update), an event
 * without listeners and without "external" or "reason" (an orphan), and a type map that differs from the
 * fixture. Self-test (every run): an injected unregistered dispatch, an orphan, a run-time name and a
 * wrong target must each fail, and a registered sample must pass.
 * node developers/tests/domevents.js [--list] [--update] [--inject FILE]
 *   --list         every event with its dispatch sites and listeners
 *   --update       rewrite the "listeners" lists from the scan (never adds or removes an event, never sets a reason)
 *   --inject FILE  scan FILE too (as LMexpress/injected/<name>.js): a dispatch there must be registered */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');

type Target = 'document' | 'window' | 'jquery';
interface EventEntry {
    target: Target;
    owner: string;
    listeners: string[];
    external?: string;
    reason?: string;
    injected?: string;
}
interface Registry {
    about?: string;
    browser: string[];
    helpers: Record<string, string>;
    events: Record<string, EventEntry>;
}
interface SourceFile { rel: string; src: string }
interface Site { file: string; line: number; target: Target | 'element' | 'unknown' }
interface ScanOut {
    dispatches: Map<string, Site[]>;
    listeners: Map<string, Set<string>>;
    dynamic: { file: string; line: number; fn: string }[];
}
interface TypeMaps { document: string[]; window: string[] }

const ROOT = path.join(__dirname, '..', '..');
const FIXTURE = path.join(__dirname, 'fixtures', 'dom-events.json');
const TYPES = path.join(ROOT, 'developers', 'types', 'dom-events.d.ts');
const SKIP = /^LMexpress\/(vendor|bots\/agario-bots2)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const ID = '[A-Za-z_$][\\w$]*';

/* the string literal whose opening quote is at code[q] (the code keeps the quotes, src the text) */
const literalAt = (r: ReturnType<typeof jsscan.scan>, q: number): string => r.src.slice(q + 1, r.code.indexOf(r.code[q], q + 1));

function scanSources(files: SourceFile[], helpers: Record<string, string>): ScanOut {
    const out: ScanOut = { dispatches: new Map(), listeners: new Map(), dynamic: [] };
    const addSite = (name: string, site: Site): void => { const a = out.dispatches.get(name); if (a) a.push(site); else out.dispatches.set(name, [site]); };
    const addListener = (name: string, file: string): void => { const s = out.listeners.get(name); if (s) s.add(file); else out.listeners.set(name, new Set([file])); };
    const helperNames = Object.keys(helpers);
    for (const f of files) {
        const r = jsscan.scan(f.src), code = r.code;
        /* the string constants of the file (var EVENT = 'x'): a listener may name its event through one */
        const consts = new Map<string, string>();
        for (const m of code.matchAll(new RegExp('\\b(?:var|let|const)\\s+(' + ID + ')\\s*=\\s*([\'"])', 'g'))) consts.set(m[1], literalAt(r, (m.index ?? 0) + m[0].length - 1));
        for (const m of code.matchAll(/\bnew\s+(?:window\.)?(?:CustomEvent|Event)\s*\(\s*(?:(['"`])|([A-Za-z_$]))/g)) {
            const at = m.index ?? 0, line = jsscan.lineAt(r.src, at);
            if (m[2]) {
                /* a name known only at run time: allowed inside a registered helper (the innermost function around it) */
                let inner: { name: string; start: number } | null = null;
                for (const fn of r.fns) if (fn.start < at && fn.end > at && (!inner || fn.start > inner.start)) inner = fn;
                const fnName = inner ? inner.name : '';
                if (!(fnName && helpers[fnName] === f.rel)) out.dynamic.push({ file: f.rel, line: line, fn: fnName || '(anonymous)' });
                continue;
            }
            const name = literalAt(r, at + m[0].length - 1);
            /* the receiver of the dispatchEvent( this event is the argument of */
            const head = /([\w$.]+)\s*\.\s*dispatchEvent\s*\(\s*$/.exec(code.slice(Math.max(0, at - 160), at));
            const recv = head ? head[1] : '';
            addSite(name, { file: f.rel, line: line, target: !head ? 'unknown' : recv === 'document' || recv === 'window.document' ? 'document' : recv === 'window' ? 'window' : 'element' });
        }
        for (const h of helperNames) {
            for (const m of code.matchAll(new RegExp('(?:^|[^\\w$])' + h.replace(/\$/g, '\\$') + '\\s*\\(\\s*([\'"])', 'g'))) {
                addSite(literalAt(r, (m.index ?? 0) + m[0].length - 1), { file: f.rel, line: jsscan.lineAt(r.src, m.index ?? 0), target: 'document' });
            }
        }
        for (const m of code.matchAll(/\.\s*trigger(?:Handler)?\s*\(\s*(['"])/g)) {
            addSite(literalAt(r, (m.index ?? 0) + m[0].length - 1), { file: f.rel, line: jsscan.lineAt(r.src, m.index ?? 0), target: 'jquery' });
        }
        for (const m of code.matchAll(new RegExp('\\.\\s*(addEventListener|on|one)\\s*\\(\\s*(?:([\'"])|(' + ID + ')\\s*,)', 'g'))) {
            const name = m[2] ? literalAt(r, (m.index ?? 0) + m[0].length - 1) : consts.get(m[3]);
            if (name) addListener((m[1] === 'addEventListener' ? '' : 'jquery:') + name, f.rel);
        }
    }
    return out;
}

/* the keys of interface DocumentEventMap / WindowEventMap in the declaration file */
function typeMaps(dts: string): TypeMaps {
    const keys = (iface: string): string[] => {
        const m = new RegExp('interface\\s+' + iface + '\\s*\\{([\\s\\S]*?)\\n\\}').exec(dts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''));
        return m ? [...m[1].matchAll(/^\s*['"]([^'"]+)['"]\s*:/gm)].map((k) => k[1]).sort() : [];
    };
    return { document: keys('DocumentEventMap'), window: keys('WindowEventMap') };
}

/* the problems of a scan against the registry and the type maps: { problems, orphans (with a reason) } */
function evaluate(scan: ScanOut, reg: Registry, maps: TypeMaps): { problems: string[]; explained: string[] } {
    const problems: string[] = [], explained: string[] = [];
    const browser = new Set(reg.browser), ev = reg.events;
    const where = (s: Site[]): string => s.slice(0, 3).map((x) => x.file + ':' + x.line).join(', ');
    for (const [name, sites] of scan.dispatches) {
        if (browser.has(name)) continue;
        const e = Object.prototype.hasOwnProperty.call(ev, name) ? ev[name] : null;
        if (!e) { problems.push('dispatched but not registered: ' + name + ' (' + where(sites) + '): add it to developers/tests/fixtures/dom-events.json with its owner and listeners (or an "external" / "reason") and its type to developers/types/dom-events.d.ts'); continue; }
        const wrong = sites.filter((s) => (s.target === 'document' || s.target === 'window' || s.target === 'jquery') && s.target !== e.target);
        if (wrong.length) problems.push(name + ': dispatched on ' + wrong[0].target + ' (' + where(wrong) + '), registered on ' + e.target);
        if (!sites.some((s) => s.file === e.owner)) problems.push(name + ': its owner ' + e.owner + ' does not dispatch it (dispatched in ' + where(sites) + ')');
    }
    for (const d of scan.dynamic) problems.push('event name built at run time in ' + d.file + ':' + d.line + ' (' + d.fn + '): dispatch a literal name, or register the function in "helpers" and its calls are read');
    for (const name of Object.keys(ev)) {
        const e = ev[name];
        if (!scan.dispatches.has(name) && !e.injected) problems.push('registered but nothing dispatches it: ' + name + ' (remove it from the fixture and the type map, or say where it is "injected")');
        const found = [...(scan.listeners.get((e.target === 'jquery' ? 'jquery:' : '') + name) || [])].sort();
        const listed = (e.listeners || []).slice().sort();
        if (found.join('|') !== listed.join('|')) problems.push(name + ': listeners ' + JSON.stringify(found) + ' differ from the fixture ' + JSON.stringify(listed) + ' (node developers/tests/domevents.js --update)');
        if (!found.length) {
            if (e.external || e.reason) explained.push(name);
            else problems.push('orphan: ' + name + ' (' + e.owner + ') has no listener, no "external" and no "reason": delete the dispatch or record why it stays');
        }
    }
    const want = (t: Target): string[] => Object.keys(ev).filter((n) => ev[n].target === t).sort();
    const typedTargets: ('document' | 'window')[] = ['document', 'window'];
    for (const t of typedTargets) {
        const typed = maps[t], reg2 = want(t);
        const missing = reg2.filter((n) => typed.indexOf(n) === -1), extra = typed.filter((n) => reg2.indexOf(n) === -1);
        if (missing.length || extra.length) problems.push((t === 'document' ? 'DocumentEventMap' : 'WindowEventMap') + ' of developers/types/dom-events.d.ts differs from the fixture: missing ' + JSON.stringify(missing) + ', not registered ' + JSON.stringify(extra));
    }
    return { problems, explained };
}

function readSources(): SourceFile[] {
    const rels = jsscan.listJs(ROOT, 'LMexpress', SKIP).concat(jsscan.listJs(ROOT, 'LMmobile', SKIP));
    return rels.map((rel) => ({ rel: rel, src: fs.readFileSync(path.join(ROOT, rel), 'utf8') }));
}

/* the self-test: each sample must fail for its reason, the clean sample must pass */
function selfTest(): string[] {
    const reg: Registry = {
        browser: ['change'],
        helpers: { fire: 'h.js' },
        events: {
            'lm-a': { target: 'document', owner: 'a.js', listeners: ['b.js'] },
            'lm-b': { target: 'window', owner: 'a.js', listeners: [], reason: 'public for scripts' }
        }
    };
    const maps: TypeMaps = { document: ['lm-a'], window: ['lm-b'] };
    const base: SourceFile[] = [
        { rel: 'a.js', src: "document.dispatchEvent(new CustomEvent('lm-a', { detail: 1 }));\nwindow.dispatchEvent(\n  new CustomEvent(\n    'lm-b'));\nel.dispatchEvent(new Event('change'));" },
        { rel: 'b.js', src: "document.addEventListener('lm-a', function (e) { return e; });\n/* document.dispatchEvent(new CustomEvent('lm-in-a-comment')) */ var s = \"new CustomEvent('lm-in-a-string')\";" },
        { rel: 'h.js', src: 'function fire(name, d) { document.dispatchEvent(new CustomEvent(name, { detail: d })); }' }
    ];
    const run = (files: SourceFile[], r: Registry): string[] => evaluate(scanSources(files, r.helpers), r, maps).problems;
    const out: string[] = [];
    const clean = run(base, reg);
    if (clean.length) out.push('self-test: the clean sample fails: ' + clean.join('; '));
    const cases: [string, SourceFile[], Registry, RegExp][] = [
        ['an injected unregistered dispatch', base.concat([{ rel: 'x.js', src: "document.dispatchEvent(new CustomEvent('lm-unregistered-sample'));" }]), reg, /not registered: lm-unregistered-sample/],
        ['an unregistered helper call', base.concat([{ rel: 'x.js', src: "fire('lm-helper-sample', 1);" }]), reg, /not registered: lm-helper-sample/],
        ['an orphan without a reason', base, { ...reg, events: { ...reg.events, 'lm-b': { target: 'window', owner: 'a.js', listeners: [] } } }, /orphan: lm-b/],
        ['a run-time name outside a helper', base.concat([{ rel: 'x.js', src: 'function g(n) { document.dispatchEvent(new Event(n)); }' }]), reg, /built at run time in x\.js/],
        ['a dispatch on the wrong target', base.concat([{ rel: 'x.js', src: "window.dispatchEvent(new CustomEvent('lm-a'));" }]), reg, /lm-a: dispatched on window/],
        ['a listener missing from the fixture', base.concat([{ rel: 'x.js', src: "document.addEventListener('lm-a', f);" }]), reg, /lm-a: listeners/],
        ['a registered event nothing dispatches', [base[1], base[2]], reg, /nothing dispatches it: lm-a/]
    ];
    for (const [what, files, r, re] of cases) {
        const p = run(files, r);
        if (!p.some((x) => re.test(x))) out.push('self-test: ' + what + ' was not caught (' + (p.join('; ') || 'no problem') + ')');
    }
    const typed = evaluate(scanSources(base, reg.helpers), reg, { document: ['lm-a', 'lm-c'], window: [] }).problems;
    if (!typed.some((x) => /DocumentEventMap .*not registered \["lm-c"\]/.test(x)) || !typed.some((x) => /WindowEventMap .*missing \["lm-b"\]/.test(x))) out.push('self-test: a type map that differs from the fixture was not caught');
    return out;
}

const api = { scanSources, typeMaps, evaluate, selfTest };
Object.assign(module.exports, api);

if (require.main === module) {
    const argv = process.argv.slice(2), args = new Set(argv);
    const t0 = Date.now();
    let fail = 0;
    const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
    const st = selfTest();
    check('self-test (unregistered dispatch, orphan, run-time name, wrong target, listener drift, stale entry, type map)', st.length === 0, st.join('\n       '));
    const reg: Registry = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    const files = readSources();
    const inj = argv.indexOf('--inject');
    if (inj !== -1) {
        const file = argv[inj + 1];
        if (!file) { console.log('--inject needs a file'); process.exit(2); }
        files.push({ rel: 'LMexpress/injected/' + path.basename(file).replace(/\.ts$/, '.js'), src: fs.readFileSync(path.resolve(file), 'utf8') });
    }
    const scan = scanSources(files, reg.helpers);
    if (args.has('--update')) {
        for (const name of Object.keys(reg.events)) {
            const e = reg.events[name];
            e.listeners = [...(scan.listeners.get((e.target === 'jquery' ? 'jquery:' : '') + name) || [])].sort();
        }
        fs.writeFileSync(FIXTURE, JSON.stringify(reg, null, 1) + '\n');
        console.log('listeners rewritten for ' + Object.keys(reg.events).length + ' events');
        process.exit(0);
    }
    if (args.has('--list')) {
        for (const name of Object.keys(reg.events).sort()) {
            const e = reg.events[name], sites = scan.dispatches.get(name) || [];
            console.log(name + ' [' + e.target + '] owner ' + e.owner + '\n    dispatched: ' + (sites.map((s) => s.file + ':' + s.line).join(', ') || e.injected || '-') +
                '\n    listeners: ' + ((e.listeners || []).join(', ') || '-') + (e.external ? '\n    external: ' + e.external : '') + (e.reason ? '\n    reason: ' + e.reason : ''));
        }
    }
    const { problems, explained } = evaluate(scan, reg, typeMaps(fs.readFileSync(TYPES, 'utf8')));
    const names = Object.keys(reg.events);
    console.log('scanned ' + files.length + ' files: ' + names.length + ' registered events (' + names.filter((n) => reg.events[n].target === 'document').length + ' document, ' +
        names.filter((n) => reg.events[n].target === 'window').length + ' window, ' + names.filter((n) => reg.events[n].target === 'jquery').length + ' jquery) in ' + (Date.now() - t0) + ' ms');
    console.log('without a Legend Mod listener, with an external listener or a reason: ' + explained.length + ' (' + explained.join(', ') + ')');
    const orphans = problems.filter((p) => /^orphan: /.test(p));
    check('orphans without a reason: ' + orphans.length, orphans.length === 0, orphans.join('\n       '));
    const rest = problems.filter((p) => !/^orphan: /.test(p));
    check('every dispatched event is registered, typed and its listeners recorded (' + rest.length + ' problems)', rest.length === 0, rest.join('\n       '));
    if (fail) { console.log(fail + ' FAILED'); process.exit(1); }
    console.log('domevents ok');
}
export = api;
