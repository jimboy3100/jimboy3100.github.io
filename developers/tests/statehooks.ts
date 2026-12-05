/* State owners with change hooks (event-driven EV-6). Free spectate (EVT-6b): lmSetFreeSpectate of
 * LMexpress/engine/core/boot/lib-guard.js is the one writer of a connection's isFreeSpectate:
 *   - the TypeScript sources (and the hand-written scripts) assign isFreeSpectate nowhere else
 *     (comments and strings skipped); a self-test shows the scan finds each form of assignment
 *   - the main connection's writers (ws-actions.ts, ws-client.ts, world-session.ts,
 *     app-play-controls.ts) and spect.ts call it at each site that wrote the flag
 *   - the setter, with the real _lmHooks in a vm: one freeSpectateChange hook per real change with
 *     the connection and the new value, none for a set to the same value (an unset flag counts as
 *     off), none while nobody listens
 *   - the real ws-actions.js (sendFreeSpectate, sendSpectate, _lmSpawnEndsSpectate) and the real
 *     Spect#sendFreeSpectate of spect.js: one hook per change, none for a repeated end or a send
 *     that did not go out
 *   - LMmobile.js: the free spectate button follows the main connection's hook (lit / unlit at once,
 *     a unit's change leaves it), and its 500 ms poll no longer checks free spectate
 * node developers/tests/statehooks.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import jsscan = require('./lib/jsscan');
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');

const ROOT = sourcePaths.ROOT;
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + String(info) + ')'));
    if (!c) fail++;
};

/* ---------------------------------------------------------------- the one writer, in the sources */
/* every assignment to isFreeSpectate in a source text: a = (not == / =>), a compound one (+=, ||=,
 * ??=, ...) and the quoted key (x['isFreeSpectate'] = ...); comments and strings do not count */
const WRITE = /(?<![\w$])isFreeSpectate\s*(?:\*\*|<<|>>>|>>|&&|\|\||\?\?|[-+*/%&|^])?=(?![=>])/g;
const QUOTED = /\[\s*(['"`])isFreeSpectate\1\s*\]\s*(?:\*\*|<<|>>>|>>|&&|\|\||\?\?|[-+*/%&|^])?=(?![=>])/g;
function writesIn(src: string): number[] {
    if (src.indexOf('isFreeSpectate') < 0) return [];
    const code = jsscan.scan(src).code;
    const at: number[] = [];
    for (const m of code.matchAll(WRITE)) at.push(m.index);
    /* the quoted key is blanked in code: found in the source where code keeps its bracket */
    for (const m of src.matchAll(QUOTED)) if (code[m.index] === '[') at.push(m.index);
    return at.sort((a, b) => a - b);
}
{
    const sample = [
        'a.isFreeSpectate = true;', 'this.isFreeSpectate=false', 'x.isFreeSpectate ||= y;', 'x.isFreeSpectate ??= 1;',
        'x["isFreeSpectate"] = 1;', "x['isFreeSpectate'] &&= 0;"
    ];
    const ignored = [
        'if (a.isFreeSpectate === b) {}', 'if (a.isFreeSpectate == b) {}', 'var o = { isFreeSpectate: false };',
        '/* this.isFreeSpectate = x */', '// this.isFreeSpectate = x', 'var s = "this.isFreeSpectate = x";', 'var f = isFreeSpectate => 1;',
        'if (a.isFreeSpectate !== b) {}'
    ];
    const found = sample.map((s) => writesIn(s).length);
    const none = ignored.map((s) => writesIn(s).length);
    check('self-test: the scan finds each form of assignment (=, ||=, ??=, a quoted key, &&=)', found.every((n) => n === 1), found.join());
    check('self-test: comparisons, object keys, comments, strings and arrow parameters are no assignment', none.every((n) => n === 0), none.join());
}

const reg: { sources: { source: string; output: string }[] } = JSON.parse(read('developers/typescript.sources.json'));
const outputs = new Set(reg.sources.map((s) => s.output));
const tsFiles = reg.sources.map((s) => s.source).filter((s) => !s.startsWith('developers/'));
/* the hand-written scripts (no TypeScript source) of the page areas */
const handJs = ['LMexpress', 'LMmobile', 'lib', 'ExampleScripts'].filter((d) => fs.existsSync(path.join(ROOT, d)))
    .flatMap((d) => jsscan.listJs(ROOT, d, /(?:^|\/)(?:vendor|node_modules)\/|\.min\.js$/)).filter((f) => !outputs.has(f));
const SETTER_FILE = 'LMexpress/engine/core/boot/lib-guard.ts';
const libGuardTs = read(SETTER_FILE);
const setterTs = testHelpers.codeBlock(libGuardTs, 'function lmSetFreeSpectate(');
const setterAt = setterTs ? libGuardTs.indexOf(setterTs) : -1;
check('lib-guard.ts has lmSetFreeSpectate', setterAt > 0);
const outside: string[] = [];
let inSetter = 0;
for (const f of tsFiles.concat(handJs)) {
    const src = read(f);
    for (const at of writesIn(src)) {
        if (f === SETTER_FILE && setterTs && at > setterAt && at < setterAt + setterTs.length) { inSetter++; continue; }
        outside.push(f + ':' + jsscan.lineAt(src, at));
    }
}
check('isFreeSpectate is assigned only inside lmSetFreeSpectate (' + tsFiles.length + ' TypeScript sources, ' + handJs.length + ' hand-written scripts)',
    outside.length === 0 && inSetter === 1, outside.join(', ') + ' / in the setter: ' + inSetter);

/* the sites that wrote the flag call the setter (ws-actions 4, spect 5, the others 1 each) */
{
    const calls = (rel: string): number => (jsscan.scan(read(rel)).code.match(/(?<![\w$.])lmSetFreeSpectate\(/g) || []).length;
    const want: [string, number][] = [
        ['LMexpress/engine/core/world/ws-actions.ts', 4], ['LMexpress/engine/spect.ts', 5], ['LMexpress/engine/core/world/ws-client.ts', 1],
        ['LMexpress/engine/core/world/world-session.ts', 1], ['LMexpress/engine/core/app/app-play-controls.ts', 1]
    ];
    const got = want.map(([f]) => calls(f));
    check('the writers call it: ws-actions 4, spect 5, ws-client, world-session and app-play-controls 1 each',
        got.every((n, i) => n === want[i][1]), want.map(([f], i) => path.basename(f) + ' ' + got[i]).join(', '));
}

/* ---------------------------------------------------------------- the setter and its hook */
interface Hooks { on(name: 'freeSpectateChange', fn: (d: Change) => void): Hooks; has(name: string): boolean }
interface FsConn { isFreeSpectate?: boolean | undefined; [k: string]: unknown }
interface Change { conn: FsConn; on: boolean }
interface Ctx {
    window?: Ctx;
    console: { warn(...a: unknown[]): void };
    Object: ObjectConstructor;
    WeakSet: WeakSetConstructor;
    _lmHooks?: Hooks;
    lmSetFreeSpectate?: (conn: FsConn | null | undefined, on: unknown) => boolean;
    [k: string]: unknown;
}
const libGuard = read('LMexpress/engine/core/boot/lib-guard.js');
const hkStart = libGuard.indexOf('/* _lmHooks:'), hkEnd = libGuard.indexOf('/* lmStateCell:');
const setterJs = testHelpers.codeBlock(libGuard, 'function lmSetFreeSpectate(');
check('lib-guard.js: _lmHooks and lmSetFreeSpectate found', hkStart > 0 && hkEnd > hkStart && !!setterJs);
if (!(hkStart > 0 && hkEnd > hkStart && setterJs)) { console.log('RESULT: FAIL'); process.exit(1); }
function make(extra?: Record<string, unknown>) {
    const ctx: Ctx = Object.assign({ console: { warn() { } }, Object, WeakSet }, extra || {});
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(libGuard.slice(hkStart, hkEnd) + '\n' + setterJs, ctx);
    const H = ctx._lmHooks, set = ctx.lmSetFreeSpectate;
    if (!H || !set) throw new Error('lib-guard.js did not define _lmHooks and lmSetFreeSpectate');
    const seen: Change[] = [];
    const listen = (): void => { H.on('freeSpectateChange', (d) => { seen.push(d); }); };
    return { ctx, H, set, seen, listen };
}
{
    const t = make();
    const c: FsConn = { isFreeSpectate: false };
    check('no listener: the flag is written, the change reported, nothing emitted', t.set(c, true) === true && c.isFreeSpectate === true && t.seen.length === 0 && !t.H.has('freeSpectateChange'));
    t.listen();
    const r = [t.set(c, true), t.set(c, false), t.set(c, false), t.set(c, true), t.set(c, true)];
    check('one hook per real change, none for the same value (true, false, false, true, true from true)',
        r.join() === 'false,true,false,true,false' && t.seen.map((d) => d.on).join() === 'false,true' && t.seen.every((d) => d.conn === c),
        r.join() + ' / ' + t.seen.map((d) => d.on).join());
    t.seen.length = 0;
    const u: FsConn = {};
    const r2 = [t.set(u, false), t.set(u, 0), t.set(u, 'yes')];
    check('an unset flag is off: setting it off writes false with no hook; a truthy value is on (a boolean is stored)',
        r2.join() === 'false,false,true' && u.isFreeSpectate === true && t.seen.length === 1 && t.seen[0].conn === u && t.seen[0].on === true, r2.join());
    check('no connection: nothing written, no hook', t.set(null, true) === false && t.set(undefined, true) === false && t.seen.length === 1);
}

/* ---------------------------------------------------------------- the real writers */
{
    const t = make({ setTimeout() { } });
    t.listen();
    const sent: number[] = [];
    vm.runInContext('var legendmod = window.legendmod = { serverType: "agario", isFreeSpectate: false, isSpectateEnabled: false, _isWorldSpectating: false, isLegendWorld: false };' +
        'window._lmMergeDescriptors = function (t, s) { Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)); return t; };', t.ctx);
    vm.runInContext(read('LMexpress/engine/core/world/ws-actions.js'), t.ctx);
    const LM: FsConn & {
        sendFreeSpectate(): void; sendSpectate(): void; _lmSpawnEndsSpectate(): void; sendAction(a: number): boolean;
        serverType: string; isLegendWorld: boolean; _isWorldSpectating: boolean;
    } = vm.runInContext('legendmod', t.ctx);
    LM.sendAction = (a: number) => { sent.push(a); return true; };
    const ons = (): string => t.seen.map((d) => (d.conn === LM ? '' : '?') + d.on).join();
    LM.sendFreeSpectate(); LM.sendFreeSpectate();
    check('ws-actions.js sendFreeSpectate: Q twice, two hooks (on, off) for the main connection', ons() === 'true,false' && sent.join() === '18,18', ons() + ' / ' + sent.join());
    t.seen.length = 0;
    LM.sendFreeSpectate(); LM._lmSpawnEndsSpectate(); LM._lmSpawnEndsSpectate();
    check('ws-actions.js _lmSpawnEndsSpectate: a spawn ends free spectate with one hook; the next spawn sends none', ons() === 'true,false' && LM.isFreeSpectate === false, ons());
    t.seen.length = 0;
    LM.sendSpectate();
    check('ws-actions.js sendSpectate with free spectate off: no hook', t.seen.length === 0 && sent[sent.length - 1] === 1, ons());
    LM.sendFreeSpectate(); LM.sendSpectate();
    check('ws-actions.js sendSpectate from free spectate: the follow camera, one hook for the end', ons() === 'true,false' && LM.isFreeSpectate === false, ons());
    t.seen.length = 0;
    LM.isLegendWorld = true; LM._isWorldSpectating = true;
    LM.sendFreeSpectate();
    check('ws-actions.js: Q in Expanding Land World Spectate goes to the follow camera, free spectate stays off: no hook', t.seen.length === 0 && LM.isFreeSpectate === false, ons());
    LM.isLegendWorld = false; LM.serverType = 'senpa';
    LM.sendFreeSpectate(); LM.sendSpectate();
    check('ws-actions.js Senpa (mode byte): free roam on and back to the follow camera, two hooks', ons() === 'true,false', ons());
}
{
    const spect = sourcePaths.readSource('LMexpress/engine/spect.js');
    const body = testHelpers.codeBlock(spect, '    sendFreeSpectate(want) {');
    check('spect.js Spect#sendFreeSpectate found', !!body);
    if (body) {
        const t = make();
        t.listen();
        let ok = true;
        const U: FsConn & { sendFreeSpectate(want?: boolean): boolean } = vm.runInContext('({' + body + ', sendAction: function () { return _ok(); }, sendCursor: function () {}, staticX: 3 })', Object.assign(t.ctx, { _ok: () => ok }));
        const r = [U.sendFreeSpectate(true), U.sendFreeSpectate(true), U.sendFreeSpectate(), U.sendFreeSpectate(false)];
        check('spect.js Spect#sendFreeSpectate: on, on again, toggle off, off again: two hooks for the unit',
            r.join() === 'true,true,true,true' && t.seen.map((d) => d.on).join() === 'true,false' && t.seen.every((d) => d.conn === U), t.seen.map((d) => d.on).join());
        t.seen.length = 0;
        ok = false;
        check('spect.js: a free spectate request that did not go out changes nothing and sends no hook', U.sendFreeSpectate(true) === false && U.isFreeSpectate === false && t.seen.length === 0);
    }
}

/* ---------------------------------------------------------------- LMmobile.js: the button follows the hook */
{
    const mob = read('LMmobile/LMmobile.js');
    const poll = mob.match(/setInterval\(function \(\) \{ if \(!document\.hidden\) \{([^}]*)\} \}, 500\);/);
    check('LMmobile.js: the 500 ms poll no longer checks free spectate', !!poll && poll[1].indexOf('syncFreeSpec') < 0 && /syncAiPause\(\)/.test(poll[1]), poll ? poll[1] : 'poll not found');
    const sync = testHelpers.codeBlock(mob, 'function syncFreeSpec() {');
    /* the subscription: its statement, up to the button's build after it */
    const subAt = mob.indexOf("window._lmHooks.on('freeSpectateChange'"), subEnd = subAt > 0 ? mob.indexOf('buildFreeSpecButton();', subAt) : -1;
    const sub = subAt > 0 && subEnd > subAt ? mob.slice(subAt, subEnd) : '';
    check('LMmobile.js: syncFreeSpec and its freeSpectateChange subscription found', !!sync && !!sub);
    if (sync && sub) {
        const t = make();
        const cls = new Set<string>();
        const btn = { classList: { contains: (k: string) => cls.has(k), toggle: (k: string, on: boolean) => { if (on) cls.add(k); else cls.delete(k); } } };
        const main: FsConn = { isFreeSpectate: false }, unit: FsConn = { isFreeSpectate: false };
        Object.assign(t.ctx, { legendmod: main, bFreeSpec: btn });
        vm.runInContext(sync + '\n' + sub, t.ctx);
        t.set(main, true);
        const lit = cls.has('lm-active');
        t.set(unit, false); t.set(unit, true);
        const unitLeft = cls.has('lm-active');
        t.set(main, false);
        check('the free spectate button lights at the main connection\'s change and goes out at its end; a unit\'s change leaves it',
            lit && unitLeft && !cls.has('lm-active'), [lit, unitLeft, cls.has('lm-active')].join());
    }
}

if (fail) { console.log(fail + ' check(s) FAILED'); console.log('RESULT: FAIL'); process.exit(1); }
console.log('RESULT: PASS');
