/* #254 Bug Intelligence, offline fixtures (synthetic data only, no network, a few seconds):
 *  1. the client: the error groups of rooms/private-rooms.js (normalized signature, bounded map, origin
 *     classes, no private value in a group, Copy debug info lists them);
 * Run: node developers/tests/bugintel.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourceAst = require('./lib/source-ast');

const root = path.resolve(__dirname, '../..');
let failed = 0, passed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    if (ok) { passed++; console.log('PASS ' + name); }
    else { failed++; console.log('FAIL ' + name + (detail === undefined ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); }
}
const J = (v: unknown): string => JSON.stringify(v);

/* 1. client error groups */
interface Group { key: string; kind: string; cls: string; src: string; text: string; at: string[]; build: string; first: number; last: number; n: number }
interface Groups { byKey: Record<string, Group>; list: Group[]; dropped: number }
{
    const pr = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
    const ctx: Record<string, unknown> = {
        Math, Number, String, JSON, Object, Date, navigator: { userAgent: 'TestAgent/1.0' },
        location: { host: 'www.legendmod.ml', hostname: 'www.legendmod.ml' }, OgVer: '3.999', LMVersion: '2.0',
        innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, document: { querySelector: () => null },
        legendmod: { serverType: 'private' }, _lmRecentErrors: [] as string[],
        _lmErrorGroups: { byKey: {}, list: [], dropped: 0 }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(['LM_ERROR_GROUPS_MAX', 'LM_FIRST_PARTY_HOSTS', 'lmNormalizeErrorText', 'lmErrorSource', 'lmErrorFrames',
        'lmNoteErrorGroup', 'lmDebugReport', 'lmDebugReportMinimal'].map((s) => pr.symbol(s)).join('\n'), ctx);
    const note = (kind: string, msg: unknown, file: unknown, line: unknown, stack: unknown, tag = ''): Group | null =>
        (vm.runInContext('lmNoteErrorGroup', ctx) as (...a: unknown[]) => Group | null)(kind, msg, file, line, stack, tag, 1000);
    const groups = (): Groups => ctx['_lmErrorGroups'] as Groups;
    const reset = (): void => { ctx['_lmErrorGroups'] = { byKey: {}, list: [], dropped: 0 }; };

    const lmFile = 'https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999';
    const stack = (line: number): string => "TypeError: Cannot read properties of undefined (reading 'mass')\n" +
        '    at drawCells (' + lmFile + ':' + line + ':17)\n    at Object.frame (' + lmFile + ':' + (line + 40) + ':5)\n' +
        '    at https://agar.io/agario.core.js:1:2';
    for (let i = 0; i < 10000; i++) note('error', "Cannot read properties of undefined (reading 'mass')", lmFile, 120 + (i % 3), stack(120 + (i % 3)));
    const g = groups();
    const first = g.list[0];
    check('BGI-08 a repeated identical error (10,000 times, line numbers of other builds) is one group with an exact count',
        g.list.length === 1 && !!first && first.n === 10000 && first.cls === 'first' && first.src === 'LMexpress/engine/core/render/render-frame.js' &&
        first.text === 'Cannot read properties of undefined (reading `mass`)' && first.at[0] === 'LMexpress/engine/core/render/render-frame.js:120 drawCells' &&
        first.at.length === 2 && first.build === '3.999', J(g.list));

    note('error', "Cannot read properties of undefined (reading 'skin')", lmFile, 120, stack(120).replace("'mass'", "'skin'"));
    note('error', "Cannot read properties of undefined (reading 'mass')", lmFile, 900, stack(900).replace('drawCells', 'drawFood'));
    note('rejection', "Cannot read properties of undefined (reading 'mass')", '', 0, stack(120));
    check('BGI-05 different faults stay apart: another property, another function, a rejection',
        groups().list.length === 4, J(groups().list.map((x) => x.key)));

    reset();
    const secret = ['SyntheticNick42', 'ROOMSECRET9', 'tok_SYNTH_abcdefghijklmnopqrstuvwxyz', 'synthetic.person@example.invalid', '203.0.113.77'];
    note('error', 'Unknown skin "SyntheticNick42" at wss://example.invalid/ROOMSECRET9?token=tok_SYNTH_abcdefghijklmnopqrstuvwxyz', lmFile, 5, '');
    note('error', "join failed 'SyntheticNick42' synthetic.person@example.invalid from 203.0.113.77 tok_SYNTH_abcdefghijklmnopqrstuvwxyz", lmFile, 6, '');
    note('rejection', '"SyntheticNick42"', '', 0, '');
    const all = J(groups().list);
    check('BGI-04 no private value in a group: addresses, quoted values, mails, numbers and long ids are taken out',
        secret.every((s) => all.indexOf(s) < 0) && J(groups().list.map((x) => x.text)) === J(['Unknown skin ? at <url>', 'join failed ? <email> from # #', '?']), all);

    reset();
    note('error', 'Script error.', '', 0, '');
    note('error', 'boom', 'chrome-extension://abcdef/content.js', 3, '');
    note('error', 'boom', 'https://cdn.example.invalid/lib.js', 3, '');
    note('error', 'boom', 'https://agar.io/agario.core.js', 3, '');
    note('resource', '', '', 0, '', 'IMG');
    note('resource', '', '', 0, '', 'SCRIPT');
    note('error', 'boom', 'https://jimboy3100.github.io/LMexpress/a.js?x=1', 3, '');
    const cls = groups().list.map((x) => x.cls + ':' + x.src);
    check('BGI-02 origin classes: cross-origin, extension and other origins are external, failed resources their own class (tag only, no address), first-party hosts first',
        J(cls) === J(['ext:cross-origin', 'ext:extension', 'ext:other-origin', 'resource:img', 'resource:script', 'first:LMexpress/a.js']) &&
        groups().list.length === 6, J(cls));

    reset();
    for (let i = 0; i < 60; i++) note('error', 'fault kind ' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)), lmFile, 1, '');
    for (let i = 0; i < 5; i++) note('error', 'fault kind AA', lmFile, 1, '');
    check('BGI-03 at most 50 groups; the other errors only counted, a known group still counts',
        groups().list.length === 50 && groups().dropped === 10 && (groups().list[0] || { n: 0 }).n === 6, J([groups().list.length, groups().dropped]));

    const minimal = String(vm.runInContext('lmDebugReportMinimal()', ctx));
    ctx['LMSmallTools'] = { redactReport: (t: string) => t };
    const full = String(vm.runInContext('lmDebugReport()', ctx));
    check('Copy debug info: the full report lists the groups (most frequent first), the fixed-field report counts them only',
        /Error groups: 50, occurrences 55, not grouped 10/.test(minimal) && /Error groups \(50, 10 more errors not grouped\):\n {2}6x first error LMexpress\/engine\/core\/render\/render-frame\.js: fault kind AA/.test(full),
        [minimal, full.slice(0, 600)]);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
