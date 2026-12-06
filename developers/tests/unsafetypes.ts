/* Unsafe types guard (owner architecture plan, typed contracts). In the files the type checks read
 * (the "files" of the six developers/tsconfig.*.json), the two separately built native templates,
 * the loader sources and every developers/types declaration (developers/tests/lib/unsafe-inventory.ts:
 * a missing one fails, a native source outside them is scanned and fails as unregistered) it counts:
 *   - checker directives (ts-ignore, ts-expect-error, ts-nocheck with '@'): there are none and there
 *     must be none (AGENTS.md); any one fails;
 *   - `any` in a type: in a .js file each `any` inside the {...} type of a JSDoc tag (@type {any},
 *     @param {Record<string, any>} x, @typedef {{ slot: any }} ...) and its JSDoc spellings {*} and
 *     {?}, also as a part (Object<string, *>, Array<?>, {*=}); in a .d.ts each `any` of the code
 *     (comments and quoted strings left out). The type `Function` counts as an `any` too in both (it
 *     takes any arguments and returns any; write the signature: function(string): void, () => void).
 * The `any` counts per file are compared with developers/tests/fixtures/unsafetypes-baseline.json:
 * a file with more than its baseline fails (a file not in it has 0). Fewer is printed as an
 * improvement; then lower the baseline: node developers/tests/unsafetypes.js --update (it never
 * raises a count and refuses to write from an incomplete scan, with a directive or an unregistered
 * native source; an `any` that has to stay goes in by hand, with a comment at the code saying why
 * and the reason in the commit).
 * Type assertions (TS-05) in each native source, from the syntax tree (lib/unsafe-inventory.ts
 * nativeAssertions): `as` (not `as const`), `as unknown as` chains, `<T>` (not `<const>`) and the
 * non-null `!`. Per file and kind they are compared with developers/tests/fixtures/assertions-baseline.json
 * the same way (more fails, fewer is an improvement, --update only lowers and drops a deleted file);
 * the production and test (developers/tests) totals are printed.
 * A typed replacement of a removed `any` keeps its consumer fixture (CONTRACT_FIXTURES): the valid
 * uses compile against developers/types, each invalid use gives exactly its expected diagnostic.
 * The public API (MI-12) has its own: developers/tests/fixtures/public-api-usage.ts uses every name and
 * member of developers/tests/fixtures/public-api.json (count checked), compiles, and its invalid uses
 * each give their own diagnostic; a use still typed `any` must be in its STILL_ANY list.
 * node developers/tests/unsafetypes.js [--update] [--list] */
'use strict';
import assert = require('node:assert/strict');
import fs = require('fs');
import path = require('path');
import tsApi = require('typescript');
import unsafeInventory = require('./lib/unsafe-inventory');
import publicUsage = require('./fixtures/public-api-usage');

interface BuildTsLoader {
    loadCompiler(): typeof tsApi;
}
interface InventoryApi {
    inventory(root: string, opts: { sizes: false }): { exist: Set<string> };
}

const { CONFIGS, planUnsafeScan, parseBaseline, nativeAny, assertBaselineUpdate,
    ASSERTION_KINDS, ASSERTION_LABELS, zeroAssertions, assertionTotal, nativeScan, nativeAssertions, assertionScope,
    parseAssertionBaseline, assertionRises, lowerAssertionBaseline } = unsafeInventory;
const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const BASE = path.join(__dirname, 'fixtures', 'unsafetypes-baseline.json');
const ASSERT_BASE = path.join(__dirname, 'fixtures', 'assertions-baseline.json');
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const rel = (p: string): string => path.relative(ROOT, p).split(path.sep).join('/');

/* the files: the explicit roots of the six configs, the templates, loader sources and declarations */
const snapshot = (require('../audit/inventory.js') as InventoryApi).inventory(ROOT, { sizes: false });
const plan = planUnsafeScan(CONFIGS.map((name) => ({
    name, data: JSON.parse(fs.readFileSync(path.join(DEV, name), 'utf8')) as unknown
})), snapshot.exist);
const scanErrors = plan.missing.map((p) => 'Missing required source: ' + p);
const unowned = plan.unownedNative.map((p) => 'Unregistered native source: ' + p);

const DIRECTIVE = new RegExp('@' + 'ts-(?:ignore|expect-error|nocheck)\\b', 'g');
const ANY = /\bany\b/g;
const noStrings = (s: string): string => s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
const count = (s: string, re: RegExp): number => (s.match(re) || []).length;
/* the JSDoc spellings of any: {*} and {?} (the unknown type), also as a part ({Object<string, *>},
 * {Array<?>}, {*=}, {function(*): *}); ?string (nullable) and string? are not */
const JSDOC_ANY = /(?:^|[<,|(:\[{])\s*[*?]\s*(?=$|[>,|)\]}=])/g;
/* the type Function: callable with anything, returns any (a property such as x.Function is not it) */
const FUNCTION = /(?<![\w$.])Function\b(?![\w$])/g;
/* a JSDoc type: its \n * continuation marks out, strings blanked; the number of any in it */
const jsdocAny = (t: string): number => { const s = noStrings(t.replace(/\n\s*\*(?!\/)/g, '\n')); return count(s, ANY) + count(s, JSDOC_ANY) + count(s, FUNCTION); };

/* the type expressions of the JSDoc tags of a .js file: the balanced {...} after @tag */
function jsdocTypes(src: string): string[] {
    const out: string[] = [];
    for (const m of src.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
        const c = m[0];
        const tag = /@[A-Za-z]+\s*\{/g;
        let t: RegExpExecArray | null;
        while ((t = tag.exec(c))) {
            let i = t.index + t[0].length, depth = 1;
            const start = i;
            for (; i < c.length && depth; i++) { if (c[i] === '{') depth++; else if (c[i] === '}') depth--; }
            out.push(c.slice(start, i - 1));
            tag.lastIndex = i;
        }
    }
    return out;
}

/* native TS types are counted with the pinned compiler; the JS/JSDoc and declaration lexical counts stay */
const compiler = (require('../tools/build-typescript.js') as BuildTsLoader).loadCompiler();
const anyCounts: Record<string, number> = {};
const assertionCounts: Record<string, ReturnType<typeof zeroAssertions>> = {};
const directives: string[] = [];
let checked = 0;
for (const f of plan.files) {
    if (!snapshot.exist.has(f)) continue; /* reported in scanErrors */
    try {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        const d = count(src, DIRECTIVE);
        if (d) directives.push(f + ': ' + d);
        /* a native source is parsed once: its `any` and its type assertions */
        const native = /\.(?:[cm]?ts|tsx)$/i.test(f) ? nativeScan(compiler, src, f) : null;
        /* a declaration keeps its lexical count unless the syntax tree finds more (no silent lowering) */
        const n = /\.d\.[cm]?ts$/i.test(f)
            ? Math.max(((c: string) => count(c, ANY) + count(c, FUNCTION))(noStrings(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''))),
                native ? native.any : 0)
            : jsdocTypes(src).reduce((a, t) => a + jsdocAny(t), 0) + (native ? native.any : 0);
        if (n) anyCounts[f] = n;
        if (native && assertionTotal(native.assertions)) assertionCounts[f] = native.assertions;
        checked++;
    } catch (e: unknown) {
        scanErrors.push(f + ': ' + (e instanceof Error ? e.message : String(e)));
    }
}
const total = Object.values(anyCounts).reduce((a, n) => a + n, 0);
if (args.has('--list')) for (const [f, n] of Object.entries(anyCounts)) console.log(n + '\t' + f);

/* a missing or malformed baseline is an error, never a new starting point */
const base = parseBaseline(JSON.parse(fs.readFileSync(BASE, 'utf8')) as unknown);
const was = (f: string): number => base[f] ?? 0;
const rose = Object.keys(anyCounts).filter((f) => anyCounts[f] > was(f)).map((f) => f + ': ' + anyCounts[f] + ' (baseline ' + was(f) + ')');
const fell = Object.keys(base).filter((f) => (anyCounts[f] || 0) < was(f));
/* the assertion ratchet: per file and kind; the totals per scope (production, test) */
const assertBase = parseAssertionBaseline(JSON.parse(fs.readFileSync(ASSERT_BASE, 'utf8')) as unknown);
const assertRose = assertionRises(assertionCounts, assertBase);
const assertFell = Object.keys(assertBase).filter((f) => ASSERTION_KINDS.some((k) => (assertionCounts[f]?.[k] ?? 0) < assertBase[f][k]));
function assertionTotals(rows: Record<string, ReturnType<typeof zeroAssertions>>): string {
    const sum = { production: zeroAssertions(), test: zeroAssertions() };
    for (const [f, c] of Object.entries(rows)) for (const k of ASSERTION_KINDS) sum[assertionScope(f)][k] += c[k];
    const line = (c: ReturnType<typeof zeroAssertions>): string => ASSERTION_KINDS.map((k) => '`' + ASSERTION_LABELS[k] + '` ' + c[k]).join(', ');
    return 'production ' + line(sum.production) + '; tests ' + line(sum.test);
}

/* the scope, baseline and update contracts of developers/tests/lib/unsafe-inventory.ts on tiny fixtures */
function assertInventoryContracts(): void {
    const { TEMPLATES } = unsafeInventory;
    const config = (files: unknown[] = ['../lib/demo.ts']): { name: string; data: unknown }[] =>
        CONFIGS.map((name) => ({ name, data: { files } }));
    const roots = ['lib/demo.ts', ...TEMPLATES];
    const run = (c = config(), p: string[] = roots): ReturnType<typeof planUnsafeScan> => planUnsafeScan(c, new Set(p));
    assert.deepEqual(run(), { files: roots.slice().sort(), missing: [], unownedNative: [] });
    const generated = 'developers/i18n/generated/extension-texts.ts';
    assert(run(config(['./i18n/generated/extension-texts.ts']), [generated, ...TEMPLATES]).files.includes(generated));
    assert.deepEqual(run(config(), roots.slice(0, -1)).missing, [TEMPLATES[1]]);
    assert.deepEqual(run(config(), [...TEMPLATES]).missing, ['lib/demo.ts']);
    const fresh = ['new.cts', 'new.mts', 'new.ts', 'new.tsx'];
    const withNew = run(config(), [...roots, ...fresh]);
    assert.deepEqual(withNew.unownedNative, fresh);
    assert(fresh.every((x) => withNew.files.includes(x)));
    const nested = ['developers/loader/x/n.ts', 'developers/types/x/n.d.mts'];
    const withNested = run(config(), [...roots, ...nested]);
    assert(nested.every((x) => withNested.files.includes(x)) && !withNested.unownedNative.length);
    assert.throws(() => run(config().slice(1)), /Missing compiler config/);
    assert.throws(() => run([...config(), config()[0]]), /duplicate config/);
    assert.throws(() => run(config([])), /Missing explicit files/);
    assert.throws(() => run(config(['../lib/demo.ts', '../lib/./demo.ts'])), /duplicate compiler root/);
    for (const bad of ['../../outside.ts', 'C:/x.ts', '/x.ts', '..\\x.ts', '../x.png']) assert.throws(() => run(config([bad])));
    assert.equal(parseBaseline({ any: { 'lib/a.ts': 13 } })['lib/a.ts'], 13);
    for (const bad of [-1, 1.5, '1', null]) assert.throws(() => parseBaseline({ any: { 'a.ts': bad } }));
    assert.throws(() => parseBaseline({ any: { '../x.ts': 1 } }));
    assert.equal(nativeAny(compiler, 'type A = any; type F = Function; type Q = globalThis.Function;', 'a.ts'), 3);
    assert.equal(nativeAny(compiler, 'const x = { any: 1, Function: 2 }; const y = "any Function";', 'a.ts'), 0);
    assert.equal(nativeAny(compiler, 'const view = <div>{value as any}</div>;', 'a.tsx'), 1);
    assert.equal(nativeAny(compiler, 'declare const x: any; declare const fn: Function;', 'a.d.mts'), 2);
    assert.throws(() => nativeAny(compiler, 'type X = ;', 'a.ts'));
    assertBaselineUpdate([], [], [], []);
    for (let i = 0; i < 4; i++) {
        const lists: string[][] = [[], [], [], []];
        lists[i] = ['failure'];
        assert.throws(() => assertBaselineUpdate(lists[0], lists[1], lists[2], lists[3]));
    }
    assertAssertionContracts();
}

/* the assertion ratchet (TS-05) on a tiny source: what counts, that one more `as X`, `as unknown as`
 * or `!` in a file fails against its baseline, and that --update refuses to raise a count */
function assertAssertionContracts(): void {
    const counts = (src: string, file = 'lib/demo.ts'): ReturnType<typeof zeroAssertions> => nativeAssertions(compiler, src, file);
    const demo = [
        'declare const v: unknown, w: string | null;',
        'const a = v as string;',
        'const b = (v as unknown) as number[];',
        'const c = w!.length;',
        "const d = ['x'] as const;",
        'let e!: number;',
        'export { a, b, c, d, e };'
    ].join('\n');
    assert.deepEqual(counts(demo), { as: 3, unknownAs: 1, angle: 0, nonNull: 1 });
    assert.deepEqual(counts('declare const v: unknown; const a = <string>v; const b = <const>[1]; export { a, b };'), { as: 0, unknownAs: 0, angle: 1, nonNull: 0 });
    assert.deepEqual(counts('declare const v: unknown; const view = <div>{v as string}</div>; export { view };', 'a.tsx'), { as: 1, unknownAs: 0, angle: 0, nonNull: 0 });
    assert.deepEqual(counts('const s = "x as unknown as y!"; // z as T, w!\nexport { s };'), zeroAssertions());
    assert.throws(() => counts('const x = (;'), /Cannot parse/);
    const base = parseAssertionBaseline({ files: { 'lib/demo.ts': lowerAssertionBaseline({ 'lib/demo.ts': counts(demo) }, { 'lib/demo.ts': counts(demo) })['lib/demo.ts'] } });
    assert.deepEqual(base['lib/demo.ts'], counts(demo));
    assert.deepEqual(assertionRises({ 'lib/demo.ts': counts(demo) }, base), []);
    const added: Array<[string, string]> = [
        ['declare const x: unknown; export const y = x as Date;', 'as'],
        ['declare const x: number; export const y = x as unknown as string;', 'as unknown as'],
        ['declare const x: Date | null; export const y = x!;', '!']
    ];
    for (const [line, label] of added) {
        const more = { 'lib/demo.ts': counts(demo + '\n' + line) };
        const rose = assertionRises(more, base);
        assert(rose.some((r) => r.includes('`' + label + '`')), 'one more `' + label + '` fails: ' + rose.join('; '));
        assert.throws(() => lowerAssertionBaseline(more, base), /Cannot raise the assertion baseline/);
    }
    assert(assertionRises({ 'lib/new.ts': counts('export const n = (1 as number)!;') }, base).length === 2, 'a new file has a baseline of 0');
    /* --update lowers, drops a file at 0 or no longer scanned, never writes a raised kind */
    const lower = lowerAssertionBaseline({ 'lib/demo.ts': counts('declare const v: unknown; export const a = v as string;') }, { ...base, 'lib/gone.ts': base['lib/demo.ts'] });
    assert.deepEqual(lower, { 'lib/demo.ts': { as: 1 } });
    assert.deepEqual(lowerAssertionBaseline({ 'lib/demo.ts': zeroAssertions() }, base), {});
    assert.throws(() => lowerAssertionBaseline({ 'lib/demo.ts': { ...counts(demo), as: 2, angle: 1 } }, base), /<T>/);
    for (const bad of [{ as: -1 }, { as: 1.5 }, { as: '1' }, { cast: 1 }]) assert.throws(() => parseAssertionBaseline({ files: { 'lib/demo.ts': bad } }));
    for (const p of ['../x.ts', 'lib/x.js']) assert.throws(() => parseAssertionBaseline({ files: { [p]: { as: 1 } } }));
    assert.throws(() => parseAssertionBaseline({ any: {} }));
}

let fail = 0;
const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
console.log('scanned ' + checked + '/' + plan.files.length + ' files (the ' + CONFIGS.length + ' tsconfig roots, ' + unsafeInventory.TEMPLATES.length +
    ' native templates, developers/loader and developers/types; ' + unowned.length + ' unregistered native) in ' + (Date.now() - t0) + ' ms');
if (args.has('--update')) {
    let assertRows: ReturnType<typeof lowerAssertionBaseline>;
    try {
        assertBaselineUpdate(scanErrors, directives, [...rose, ...assertRose], unowned);
        assertRows = lowerAssertionBaseline(assertionCounts, assertBase);
    } catch (e: unknown) {
        console.log('FAIL --update only lowers the baselines from a complete scan (type the files with more `any` or assertions, or raise the count in ' + rel(BASE) + ' or ' + rel(ASSERT_BASE) + ' by hand with the reason in the commit):\n       ' +
            (e instanceof Error ? e.message : String(e)).split('\n').join('\n       '));
        process.exit(1);
    }
    fs.writeFileSync(BASE, JSON.stringify({
        about: '`any` in the types of each file the type check reads (developers/tests/unsafetypes.js). A file with more fails. Lower it when an `any` is typed: node developers/tests/unsafetypes.js --update (it never raises a count).',
        any: anyCounts
    }, null, 1) + '\n');
    console.log('baseline written: ' + total + ' `any` in ' + Object.keys(anyCounts).length + ' files');
    /* one line per file: a diff shows which file moved */
    fs.writeFileSync(ASSERT_BASE, '{\n "about": ' + JSON.stringify('Type assertions in each native source the type check reads (developers/tests/unsafetypes.js, TS-05): `as` (not `as const`), `as unknown as` chains (unknownAs), `<T>` (angle) and the non-null `!` (nonNull); a kind left out is 0. A file with more of a kind fails. Lower it when an assertion is removed: node developers/tests/unsafetypes.js --update (it never raises a count; a deleted file drops its entry).') +
        ',\n "files": {\n' + Object.entries(assertRows).map(([f, row]) => '  ' + JSON.stringify(f) + ': ' + JSON.stringify(row)).join(',\n') + '\n }\n}\n');
    console.log('assertion baseline written: ' + Object.keys(assertRows).length + ' files (' + assertionTotals(assertionCounts) + ')');
    process.exit(0);
}
try { assertInventoryContracts(); check('unsafe-type inventory contracts pass', true); } catch (e: unknown) {
    check('unsafe-type inventory contracts pass', false, e instanceof Error ? e.message : String(e));
}
check('all required sources read and parsed', scanErrors.length === 0, scanErrors.join('\n       '));
check('no unregistered native source in the unsafe-type scan', unowned.length === 0,
    unowned.join('\n       ') + '\n       register it in its compiler config (or a reviewed owner) first');
check('no @' + 'ts-ignore / @' + 'ts-expect-error / @' + 'ts-nocheck (' + directives.length + ' files)', directives.length === 0,
    directives.join('\n       ') + '\n       fix the type with JSDoc (a cast with a comment where the code has checked the value) instead');
check('no file has more `any` in its types than its baseline (' + total + ' now, baseline ' + Object.values(base).reduce((a, n) => a + n, 0) + ')', rose.length === 0,
    rose.join('\n       ') + '\n       give the value its type; an `any` that has to stay gets a comment saying why and goes into ' + rel(BASE) + ' by hand');
check('no file has more type assertions than its baseline (' + assertionTotals(assertionCounts) + '; baseline ' + assertionTotals(assertBase) + ')', assertRose.length === 0,
    assertRose.join('\n       ') + '\n       check the value instead (a type guard, a typed helper); an assertion that has to stay gets a comment saying why and goes into ' + rel(ASSERT_BASE) + ' by hand');

/* Typed replacements of a removed `any` (#114): each consumer fixture is compiled with the pinned
 * compiler against developers/types/lm-globals.d.ts and the options of developers/tsconfig.check.json.
 * The valid uses compile without a diagnostic in the fixture; each invalid use must give exactly its
 * own expected diagnostic on its own line (not just any compiler error). */
interface ContractFixture { name: string; valid: string[]; invalid: Array<[string, number]> }
const CONTRACT_FIXTURES: ContractFixture[] = [{
    name: 'LMDeathRecap, getAgarConfigSection, FB (#114 AA)',
    valid: [
        'declare const cell: LmCell;',
        'LMDeathRecap.sync();',
        'window.LMDeathRecap.eat(cell, cell, false, true, 24);',
        "LMDeathRecap.card(document.body, { mc: '#fff' });",
        'const k = LMDeathRecap.killer();',
        'if (k) { const n: string | null = k.nick; const exact: boolean = k.exact; void n; void exact; }',
        'const r = LMDeathRecap._pure.makeRing(128);',
        'LMDeathRecap._pure.ringPush(r, 1, 100, 2, -1, null, 0);',
        "const ev = LMDeathRecap._test.event('eaten', 1, 20, null, 100);",
        'const steps = LMDeathRecap._pure.summarise(r, [ev, null, undefined], 10, k);',
        'const label: string = LMDeathRecap._pure.stepLabel(steps[0]); void label;',
        'const last: LmRecapSummary | null = LMDeathRecap.lastOf(2); void last;',
        'LMDeathRecap._test.onSpawn(); LMDeathRecap._test.onDeath(); LMDeathRecap._test.onPlayerDied();',
        "const section = window.getAgarConfigSection('Gameplay - XP to Level');",
        'if (Array.isArray(section)) { const row: unknown = section[0]; void row; }',
        "self.FB.init({ appId: 123, cookie: true, xfbml: true, status: true, version: 'v3.2' });",
        "self.FB.getLoginStatus(function (res: LmFbLoginStatus | null | undefined) { if (res && res.status === 'connected') return; });",
        'self.FB.getLoginStatus(function (res: { status?: string; authResponse?: { accessToken?: string; userID?: string } | null } | null | undefined) { if (res && res.authResponse && res.authResponse.userID) return; }, true);',
        "self.FB.login(function (res: LmFbLoginStatus | null | undefined) { if (res && res.status) return; }, { scope: 'public_profile, email' });",
        "self.FB.api('/me/picture?width=180&height=180', function (images: LmFbPicture | null | undefined) { if (images && images.data && images.data.url) return; });",
        "FB.api('/me', { fields: 'first_name, last_name, gender, id' }, function (res: LmFbMe | null | undefined) { return res && res.id; });",
        "FB.api('/me/friends', function (response: { data?: LmFbFriend[] } | null | undefined) { if (response && response.data) return; }, { scope: 'user_friends' });",
        "FB.api('me/friends', 'GET', { fields: 'id, name, picture' }, function (response: unknown) { if (response != null) return; });"
    ],
    invalid: [
        ['LMDeathRecap.nonexistent();', 2339],
        ["LMDeathRecap.lastOf('2');", 2345],
        ["declare const c0: LmCell; LMDeathRecap.eat(c0, c0, false, true, '20');", 2345],
        ['LMDeathRecap._pure.ringPush(LMDeathRecap._pure.makeRing(128), 1, 2, 3, 4, 42);', 2345],
        ["LMDeathRecap._test.event('eaten', '1');", 2345],
        ["window.getAgarConfigSection('Gameplay - XP to Level').length;", 2571],
        ['FB.nonexistent();', 2339],
        ["FB.init({ appId: true, cookie: true, xfbml: true, status: true, version: 'v3.2' });", 2322],
        ["FB.login(function (response: number) { void response; }, { scope: 'public_profile' });", 2345],
        ["FB.api('/me', { fields: 'id' }, function (response: number) { void response; });", 2769],
        ["FB.api('me/friends', 'POST', { fields: 'id' }, function (response: unknown) { void response; });", 2345],
        ['window.LMDeathRecap.nonexistent();', 2339],
        ['self.FB.nonexistent();', 2339]
    ]
}, {
    /* the raw GameConfiguration envelope: gameConfig and every other field stay unknown; readers take
     * Object() views (shop-config-validation, shop-config-loader, skin-grid-helpers, config-economy) */
    name: 'LmGameConfiguration raw envelope (#114 AD)',
    valid: [
        "const literal: LmGameConfiguration = { gameConfig: { 'Gameplay - Free Skins': [] }, clientVersion: 1 }; void literal;",
        'const empty: LmGameConfiguration = {}; void empty;',
        'declare const shopLM: LmModules;',
        'function envelopeOf(info: unknown): LmGameConfiguration | null { return info && typeof info === \'object\' ? Object(info) : null; }',
        'function iapMap(config: LmGameConfiguration | null | undefined): Record<string, string> | null {',
        '    const map: Record<string, string> = {};',
        '    if (!config || !config.gameConfig) return null;',
        '    const sections: Record<string, unknown> = Object(config.gameConfig);',
        "    const rows = sections['Wallet - In-App Purchases'];",
        '    if (!rows) return null;',
        '    const rowList: Record<string, unknown> = Object(rows);',
        '    for (let i = 0; i < Number(rowList.length); i++) {',
        '        const rawRow = rowList[i];',
        '        if (!rawRow) continue;',
        '        const row: Record<string, unknown> = Object(rawRow);',
        '        const idView: Record<string, unknown> = Object(row.id);',
        '        const id = (row.id && idView._value) || row.id;',
        '        if (id) map[String(id)] = String(row.bundleId || \'\');',
        '    }',
        '    return map;',
        '}',
        "const shown = envelopeOf(JSON.parse('{}')); if (shown && shown.gameConfig) { window.GameConfiguration = shown; shopLM.shop?._lmTagConfigProvenance?.(shown, 'u', true); void iapMap(shown); void shopLM.shop?._lmIAPBundleMap?.(shown); }",
        'function freeSkinIds(gc: LmGameConfiguration): unknown[] { const freeRows: Record<string, unknown> = Object(Object(gc.gameConfig)[\'Gameplay - Free Skins\']); const ids: unknown[] = []; for (let p = 0; p < Number(freeRows.length); p++) ids.push(Object(freeRows[p]).id); return ids; }',
        'void freeSkinIds;'
    ],
    invalid: [
        ["((c: LmGameConfiguration) => c.gameConfig['Wallet - In-App Purchases']);", 18046],
        ['((c: LmGameConfiguration) => c.gameConfig.length);', 18046],
        ['((c: LmGameConfiguration) => c.unchecked());', 18046],
        ['((c: LmGameConfiguration) => { const rows: unknown = c.gameConfig; return rows[0]; });', 18046],
        ['((c: LmGameConfiguration) => { const s: string = c.gameConfig; return s; });', 2322],
        ['((c: LmGameConfiguration) => { const n: number = c.clientVersion; return n; });', 2322],
        ['((c: LmGameConfiguration) => { const m: Record<string, unknown> = c.gameConfig; return m; });', 2322],
        ['((c: LmGameConfiguration) => { const a: unknown[] = c.gameConfig; return a; });', 2322]
    ]
}, {
    /* the engine's side of LMEvents (modules.d.ts): emit takes an event of LmEventMap and its data
     * without context (lib-guard.js adds it); the multibox player events go through a name of their union */
    name: 'LMEvents.emit typed by LmEventMap (EVT-1)',
    valid: [
        "window.LMEvents.emit('spawn', { time: 1 });",
        "window.LMEvents.emit('death', { time: 1, mass: 2, msAlive: 3, unit: 0, scope: 'all' });",
        "window.LMEvents.emit('split', { time: 1, count: 2, before: 1 });",
        "window.LMEvents.emit('split', { time: 1, count: 2, before: 1, unit: 3 });",
        "window.LMEvents.emit('personalBest', { time: 1, mass: 2, msAlive: 3, massRecord: true, timeRecord: false });",
        "window.LMEvents.emit('replayStop', { reason: 'left' });",
        "window.LMEvents.emit('settingsChange', { key: 'showGrid', value: true });",
        'declare const playerEvent: LmPlayerEventName, playerData: Omit<LmPlayerEvent, keyof LmEventBase>;',
        'window.LMEvents.emit(playerEvent, playerData);',
        "window.LMEvents.on('death', function (e) { const m: number = e.mass; const c: LmEventContext = e.context; void m; void c; });"
    ],
    invalid: [
        ["window.LMEvents.emit('death', { time: 1 });", 2345],
        ["window.LMEvents.emit('spawn', { time: 'x' });", 2322],
        ["window.LMEvents.emit('nosuch', {});", 2345],
        ["window.LMEvents.emit('spawn', { time: 1, context: 'live' });", 2353],
        ["window.LMEvents.emit('replayStop', { reason: 'gone' });", 2322],
        ["window.LMEvents.emit('spawn');", 2554]
    ]
}, {
    /* the engine objects on window (MI-02): window.Settings (LmSettingsTheme, settings.d.ts), window.core
     * (LmCore, app-core.d.ts), window.hotkeysSetup and its alias legendmod6 (LmHotkeysSetup, input.d.ts),
     * window.spects (spect.d.ts) and window.master (LmMaster, config.d.ts), no longer Window's any index */
    name: 'Engine objects on Window: Settings, core, hotkeysSetup, spects, master (MI-02)',
    valid: [
        'window.Settings.setTheme();',
        "window.Settings.addCustomCSS('hudCSS', '#hud { }');",
        "window.Settings.addColorBox('#theme-main', 'bgColor', 'setBgColor');",
        'const sent: boolean = window.core.split(null); void sent;',
        "window.hotkeysSetup.lastPressedKey = 'Q';",
        'const alias: LmHotkeysSetup = window.legendmod6; void alias;',
        'const units: Spect[] = window.spects; void units;',
        'const m: LmMaster = window.master; void m;'
    ],
    invalid: [
        ['window.Settings.noSuch();', 2339],
        ['window.hotkeysSetup.lastPressedKey = 1;', 2322],
        ['window.core.noSuch;', 2339],
        ["window.Settings.addCustomCSS('noSuchCSS', '');", 2345],
        ["window.Settings.addColorBox('#theme-main', 'bgColor', 'noSuchSetter');", 2345],
        ['window.legendmod6.saveHotkeys(1);', 2554]
    ]
}, {
    /* $ and jQuery (TS-08): the reviewed structural LmJQueryStatic / LmJQuery of config.d.ts, no longer
     * `any`; what stays untyped (val() and text() reads, the elements, window.$ / window.jQuery) is
     * LmJqUntypedValue there */
    name: '$ and jQuery: LmJQueryStatic / LmJQuery, the core, statics and plugins (TS-08)',
    valid: [
        "const id: string = $('#x').attr('id'); void id;",
        "const html: string = $('#x').html() + $('#x').css('color'); void html;",
        "const n: number = $('#x').length + $('#x').outerHeight() + $('#x').scrollTop() + $('#x').index(); void n;",
        "const on: boolean = $('#x').prop('checked') && $('#x').is(':visible') && $('#x').hasClass('a'); void on;",
        "$('#x').css({ display: 'none', opacity: 0.5 }).addClass('a').removeClass('b').toggleClass('c', true).show().hide(200);",
        "$('<div>', { id: 'x', text: 'y' }).appendTo('body').fadeIn(300, function () { void 0; });",
        "$(document).on('click', '#x', function (this: HTMLElement, e: LmJqEvent) { e.preventDefault(); $(this).closest('div').find('a').first().text('b'); });",
        "$('#x').on('keydown', function (this: HTMLInputElement, e: KeyboardEvent) { void e.key; void this.value; }).off('keyup');",
        "$('#x').on('click', function (e) { const t: HTMLElement = e.target; void t; });",
        "$('#x').each(function (this: HTMLElement, i: number, el: HTMLElement) { void i; void el.id; void this.id; });",
        "$('#x').val(5).trigger('change'); $('#x').text(null).html('<b></b>').attr('title', 1).data('k', { a: 1 });",
        "const stored: string = $('#x').data('filter'); void stored;",
        "$('#x').perfectScrollbar('update'); $('#x').perfectScrollbar({ suppressScrollX: true }).perfectScrollbar('destroy');",
        "$('#x').colorpicker({ format: 'hex' }).on('changeColor.colorpicker', function (ev: { color: { toHex(): string } }) { void ev.color.toHex(); });",
        "$('#x').colorpicker('setValue', '#fff'); $('#x').tooltip({ container: 'body' }).popover('hide'); $('#x').rangeslider('update', true);",
        "$('#x').draggable({ start: function () { $(this).addClass('dragging'); } });",
        "if (typeof $.fn.perfectScrollbar === 'function' && !$.fn.perfectScrollbar._lmStandIn) void 0;",
        "$.ajax({ url: '/a', dataType: 'json', success: function (data: { ok: boolean }) { void data.ok; } }).fail(function (xhr) { void xhr.status; });",
        "$.get('/a', function (code: string) { void code.length; }, 'text');",
        "const s: string = $.trim(' a ') + jQuery.trim(1); void s;",
        "const o = $.extend({ a: 1 }, { b: 'c' }); const b: string = o.b; void b;",
        "$.each(['a', 'b'], function (i: number, v: string) { void i; void v.length; });",
        "jQuery('#x').text('a').appendTo(document.body); $(window).on('resize', function () { void 0; });",
        "$(function ($: LmJQueryStatic) { $('#x').hide(); });",
        "const xhr: LmUserDataXhr = $.ajax('/c', { success: function (r: unknown) { void r; } }); void xhr;"
    ],
    invalid: [
        ["$('#x').noSuch();", 2339],
        ['$.noSuch();', 2339],
        ["const n: number = $('#x').attr('id');", 2322],
        ["const b: boolean = $('#x').html();", 2322],
        ["$('#x').addClass(5);", 2345],
        ["$('#x').hasClass(true);", 2345],
        ["$('#x').perfectScrollbar(5);", 2345],
        ["$('#x').on(5, function () { void 0; });", 2769],
        ['$.ajax({ url: 5 });', 2769],
        ['jQuery.trim({});', 2345],
        ["$('#x').fadeIn(300, 5);", 2345],
        ['$.fn.perfectScrollbar = 5;', 2322]
    ]
}, {
    /* the custom page events (dom-events.d.ts, registry developers/tests/fixtures/dom-events.json):
     * a listener gets the event's detail type from DocumentEventMap / WindowEventMap without a cast */
    name: 'Custom page events typed by DocumentEventMap / WindowEventMap (EV-7)',
    valid: [
        "document.addEventListener('leaguesInfoUpdate', function (e) { const last: boolean | undefined = e.detail.isLastWeek; void last; });",
        "document.addEventListener('lm-vip-status-updated', (e) => { const a: boolean = e.detail.current.active; const p: LmVipStatusDetail | null = e.detail.previous; void a; void p; });",
        "document.addEventListener('lm-active-quests-updated', (e) => { const q: LmActiveQuest[] = e.detail; void q; });",
        "document.addEventListener('battleRoyalePhaseUpdate', (e) => { const p = e.detail; if (p) { const id: number | undefined = p.phaseId; void id; } });",
        "document.addEventListener('lm-engine-startup-settled', (e) => { const ev: Event = e; void ev; });",
        "window.addEventListener('lmx-write-page', (e) => { const html: string = e.detail; void html; });"
    ],
    invalid: [
        ["document.addEventListener('leaguesInfoUpdate', (e) => { const s: string = e.detail.isLastWeek; void s; });", 2322],
        ["document.addEventListener('lm-vip-status-updated', (e) => { const n: number = e.detail.current.active; void n; });", 2322],
        ["document.addEventListener('battleRoyalePhaseUpdate', (e) => { void e.detail.phaseId; });", 18047],
        ["document.addEventListener('lm-engine-startup-settled', (e) => { void e.detail; });", 2339],
        ["window.addEventListener('lmx-write-page', (e) => { const n: number = e.detail; void n; });", 2322]
    ]
}];
/* a module file of the given text (its own declarations stay local, the page globals come from
 * lm-globals.d.ts) compiled alone with lm-globals.d.ts and the options of developers/tsconfig.check.json,
 * except noUnusedLocals / noUnusedParameters: an invalid use binds a local only to show its type error */
function contractProgram(file: string, text: string): { program: tsApi.Program; sf: tsApi.SourceFile } {
    const cfg = compiler.getParsedCommandLineOfConfigFile(path.join(DEV, 'tsconfig.check.json'), {}, {
        ...compiler.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(compiler.flattenDiagnosticMessageText(d.messageText, ' ')); }
    });
    if (!cfg) throw new Error('developers/tsconfig.check.json not read');
    const options: tsApi.CompilerOptions = { ...cfg.options, noEmit: true, incremental: false, noUnusedLocals: false, noUnusedParameters: false };
    delete options.tsBuildInfoFile;
    const host = compiler.createCompilerHost(options);
    const same = (f: string): boolean => path.resolve(f) === file;
    const getSourceFile = host.getSourceFile.bind(host), fileExists = host.fileExists.bind(host), readFile = host.readFile.bind(host);
    host.getSourceFile = (f, lang, ...rest) => (same(f) ? compiler.createSourceFile(f, text, lang) : getSourceFile(f, lang, ...rest));
    host.fileExists = (f) => same(f) || fileExists(f);
    host.readFile = (f) => (same(f) ? text : readFile(f));
    const program = compiler.createProgram([path.join(DEV, 'types', 'lm-globals.d.ts'), file], options, host);
    const sf = program.getSourceFile(file);
    if (!sf) throw new Error('contract fixture not compiled');
    return { program, sf };
}
function contractDiagnostics(lines: string[], tag: string): Array<{ line: number; code: number; text: string }> {
    const { program, sf } = contractProgram(path.join(DEV, 'types', '__contract-' + tag + '.ts'), lines.join('\n') + '\nexport {};\n');
    return [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)].map((d) => ({
        line: sf.getLineAndCharacterOfPosition(d.start || 0).line, code: d.code, text: compiler.flattenDiagnosticMessageText(d.messageText, ' ')
    }));
}
for (const fx of CONTRACT_FIXTURES) {
    try {
        const valid = contractDiagnostics(fx.valid, 'valid');
        check('typed contract ' + fx.name + ': ' + fx.valid.length + ' valid uses compile', valid.length === 0,
            valid.map((d) => (d.line + 1) + ': TS' + d.code + ' ' + d.text).join('\n       '));
        const problems = invalidUseProblems(fx.invalid);
        check('typed contract ' + fx.name + ': ' + fx.invalid.length + ' invalid uses each give their own diagnostic', problems.length === 0,
            problems.join('\n       '));
    } catch (e: unknown) {
        check('typed contract ' + fx.name + ' compiled', false, e instanceof Error ? e.message : String(e));
    }
}
/* each invalid use on its own line: exactly its expected diagnostic there, none after the last line */
function invalidUseProblems(uses: ReadonlyArray<readonly [string, number]>): string[] {
    const invalid = contractDiagnostics(uses.map((x) => x[0]), 'invalid');
    const wrong = uses.map(([src, code], i) => ({ src, code, got: invalid.filter((d) => d.line === i).map((d) => d.code) }))
        .filter((x) => x.got.length !== 1 || x.got[0] !== x.code)
        .map((x) => x.src + ' expected TS' + x.code + ', got ' + (x.got.length ? x.got.map((c) => 'TS' + c).join(' ') : 'no error'));
    const stray = invalid.filter((d) => d.line >= uses.length).map((d) => (d.line + 1) + ': TS' + d.code + ' ' + d.text);
    const seen = new Set<string>(), repeated = uses.filter(([src]) => seen.has(src) || !seen.add(src)).map(([src]) => src + ' is listed twice');
    return [...wrong, ...stray, ...repeated];
}

/* The public API signature contract (MI-12): developers/tests/fixtures/public-api-usage.ts uses every
 * public name of developers/tests/fixtures/public-api.json (not its addonGlobals: addons make those for
 * themselves), every documented member there and the documented extras below, each as a window.<name>
 * chain in its VALID_USES, which compile as one module with lm-globals.d.ts alone: no diagnostic. Its
 * INVALID_USES each give exactly their own diagnostic. A use that still resolves to `any` (Window's index signature) must be in its
 * STILL_ANY, and a name typed since is printed as an improvement (take it out of STILL_ANY). */
const PUBLIC_USAGE = 'developers/tests/fixtures/public-api-usage.ts';
/* documented uses that are not members in public-api.json: gamepad.user.js saves the theme settings */
const PUBLIC_EXTRA_USES = ['Settings.saveThemeSettings'];
/* a { name: string[] } part of public-api.json */
const ownValue = (o: unknown, key: string): unknown => (o && typeof o === 'object' ? Object.getOwnPropertyDescriptor(o, key)?.value : undefined);
function nameLists(raw: unknown, part: string): Record<string, string[]> {
    const v = ownValue(raw, part);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('public-api.json: no ' + part);
    const out: Record<string, string[]> = {};
    for (const k of Object.keys(v)) {
        const list = ownValue(v, k);
        if (!Array.isArray(list) || !list.every((x): x is string => typeof x === 'string')) throw new Error('public-api.json: ' + part + '.' + k + ' is not a list of names');
        out[k] = list;
    }
    return out;
}
/* the window.<a>.<b>... chain of a property access (null when it does not start at window) */
function windowChain(node: tsApi.Expression): string | null {
    const parts: string[] = [];
    let e: tsApi.Expression = node;
    while (compiler.isPropertyAccessExpression(e)) { parts.unshift(e.name.text); e = e.expression; }
    return compiler.isIdentifier(e) && e.text === 'window' && parts.length ? parts.join('.') : null;
}
try {
    const snap: unknown = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'public-api.json'), 'utf8'));
    const addonGlobals = nameLists(snap, 'addonGlobals');
    const globals = Object.keys(nameLists(snap, 'public')).filter((n) => !Object.prototype.hasOwnProperty.call(addonGlobals, n));
    const members = Object.entries(nameLists(snap, 'members')).flatMap(([obj, list]) => list.map((m) => obj + '.' + m));
    const required = [...globals, ...members, ...PUBLIC_EXTRA_USES];
    const { program, sf } = contractProgram(path.join(DEV, 'types', '__contract-public-api.ts'), publicUsage.VALID_USES + '\nexport {};\n');
    const valid = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
    /* the first use of each chain */
    const uses = new Map<string, tsApi.Expression>();
    const visit = (n: tsApi.Node): void => {
        if (compiler.isPropertyAccessExpression(n)) { const c = windowChain(n); if (c && !uses.has(c)) uses.set(c, n); }
        compiler.forEachChild(n, visit);
    };
    visit(sf);
    const missing = required.filter((n) => !uses.has(n));
    check('typed contract public API: ' + required.length + ' valid uses compile', valid.length === 0,
        valid.map((d) => 'VALID_USES line ' + (sf.getLineAndCharacterOfPosition(d.start || 0).line + 1) + ': TS' + d.code + ' ' + compiler.flattenDiagnosticMessageText(d.messageText, ' ')).join('\n       '));
    check('public API fixture uses each name of public-api.json (' + globals.length + ' globals, ' + members.length + ' members) and ' + PUBLIC_EXTRA_USES.length +
        ' documented extra: ' + (required.length - missing.length) + ' of ' + required.length, missing.length === 0,
        'no window.<name> use in ' + PUBLIC_USAGE + ' VALID_USES: ' + missing.join(', ') + '\n       add the use the way its consumer makes it');
    const checker = program.getTypeChecker();
    const anyNow = required.filter((n) => { const u = uses.get(n); return !!u && (checker.getTypeAtLocation(u).flags & compiler.TypeFlags.Any) !== 0; });
    const stillAny = publicUsage.STILL_ANY;
    const listed = new Set(stillAny);
    const untypedNew = anyNow.filter((n) => !listed.has(n));
    const bad = [...stillAny.filter((n) => !required.includes(n)).map((n) => n + ' is not a public name'),
        ...stillAny.filter((n, i) => stillAny.indexOf(n) !== i).map((n) => n + ' is listed twice')];
    check('public API uses through Window\'s any index: ' + anyNow.length + ' of ' + required.length + ', none outside STILL_ANY', untypedNew.length + bad.length === 0,
        [...untypedNew.map((n) => n + ' resolves to any: declare its type (developers/types/public-api.d.ts)'), ...bad].join('\n       '));
    const typedSince = stillAny.filter((n) => required.includes(n) && !anyNow.includes(n));
    if (typedSince.length) console.log('improvement: ' + typedSince.length + ' public name(s) typed since (' + typedSince.slice(0, 6).join(', ') + '); take them out of STILL_ANY in ' + PUBLIC_USAGE + ' and add their invalid uses');
    const invalid = publicUsage.INVALID_USES;
    const problems = invalidUseProblems(invalid);
    check('typed contract public API: ' + invalid.length + ' invalid uses each give their own diagnostic', invalid.length > 0 && problems.length === 0,
        problems.join('\n       '));
} catch (e: unknown) {
    check('typed contract public API compiled', false, e instanceof Error ? e.message : String(e));
}
if (fell.length) console.log('improvement: ' + fell.length + ' file(s) with fewer `any` than the baseline (' + fell.slice(0, 6).join(', ') + '); lower it: node developers/tests/unsafetypes.js --update');
if (assertFell.length) console.log('improvement: ' + assertFell.length + ' file(s) with fewer type assertions than the baseline (' + assertFell.slice(0, 6).join(', ') + '); lower it: node developers/tests/unsafetypes.js --update');
if (fail) process.exit(1);
console.log('unsafetypes ok');
