/* Small helpers the Node tests share (one copy each):
 *   braceBlock(src, start, from?)   the code from `start` to the brace that closes its first block,
 *                                   every brace counted (also those in strings and comments)
 *   codeBlock(src, head, from?)     the same, braces in comments and strings skipped
 *   needBlock(src, head, file)      codeBlock, or an Error naming the file
 *   TestCell                        the fields and constructor of the game's cell class (ogarbasicassembly)
 *                                   for the stand-in cell classes of the tests
 *   advanceClock(clock, ms, frameMs?) a virtual clock { now, timers, frames } moved on: its timers in time
 *                                   order and the animation frames every frameMs (default 16) ms
 *   sccs(graph, order?)             the strongly connected groups of more than one node of a graph
 *   loadNamespace(ctx)              modules/utils/_namespace.js run in a vm context, as the first file of
 *                                   every module list: window.LM and window.lmWinGet / lmWinSet
 *   actionPolicySource() / loadActionPolicy(ctx)  the manual action policy (runtime-globals.js
 *                                   LmActionPolicy, lmActionPolicy) as source / run in a vm context
 *   coordSpacesSource() / loadCoordSpaces(ctx)  the coordinate converter (spect/coords.js
 *                                   LmCoordSpaces, lmCoords), the same way
 *   realStoreRules()                window.lmStoreRules of the real _namespace.js (#269 section rules)
 *   realLmUtil(storage?, over?)     window.lmUtil of the real _namespace.js for a harness that stubs the
 *                                   page: every helper over one storage stand-in, `over` replacing single ones
 *   realSettingModel()              lmSetting / lmSettingValue of the real engine/core/settings/map-settings.js
 *                                   (LM_SETTINGS_SCHEMA, the defaults) run in a context of its own
 * const { codeBlock } = require('./lib/test-helpers.js'); */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

/* from `start` (searched from index `from`) to the brace that closes the first block that opens at or
 * after it, counting every brace; null when `start` is not found or the block does not close */
function braceBlock(src: string, start: string, from?: number): string | null {
    const i = src.indexOf(start, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    return null;
}

/* a function, method or statement: from `head` (searched from index `from`) to the brace that closes
 * the block opening at its last character or after it; braces in comments and strings are skipped.
 * null when `head` is not found or the block does not close */
function codeBlock(src: string, head: string, from?: number): string | null {
    const i = src.indexOf(head, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = src.indexOf('{', i + Math.max(0, head.length - 1)); k >= 0 && k < src.length; k++) {
        const ch = src[k], nx = src[k + 1];
        if (ch === '/' && nx === '/') { k = src.indexOf('\n', k); if (k < 0) return null; continue; }
        if (ch === '/' && nx === '*') { k = src.indexOf('*/', k + 2) + 1; if (k < 1) return null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; continue; }
        if (ch === '{') d++;
        else if (ch === '}' && !--d) return src.slice(i, k + 1);
    }
    return null;
}

/* codeBlock, or an Error: 'not found in <file>: <head>' or 'unclosed block: <head>' */
function needBlock(src: string, head: string, file: string): string {
    if (src.indexOf(head) < 0) throw new Error('not found in ' + file + ': ' + head);
    const b = codeBlock(src, head);
    if (b === null) throw new Error('unclosed block: ' + head);
    return b;
}

/* the fields and constructor of the game's cell class (ogarbasicassembly); a test's stand-in class
 * extends it with its own removeCell */
class TestCell<Id = number> {
    id: Id; x: number; y: number; size: number; color: string; isFood: boolean; isVirus: boolean;
    targetX: number; targetY: number; targetSize: number; isPlayerCell = false; targetNick = ''; skin: string | null = null;
    removed?: boolean;
    constructor(id: Id, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) {
        this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus;
        this.targetX = x; this.targetY = y; this.targetSize = size;
    }
}

interface ClockTimer {
    f: () => void;
    at: number;
}
/* a virtual clock: the time, the pending timers (in any order) and the requested animation frames */
interface FrameClock {
    now: number;
    timers: ClockTimer[];
    frames: Array<(now: number) => void>;
}
/* moves the clock on by ms: each timer runs at its time, the requested frames every frameMs ms
 * (16 when not given; 1000 / fps for a frame rate) */
function advanceClock(c: FrameClock, ms: number, frameMs?: number): void {
    const end = c.now + ms, fm = frameMs || 16;
    for (let g = 0; g < 100000 && c.now < end; g++) {
        c.timers.sort((x, y) => x.at - y.at);
        const nf = (Math.floor(c.now / fm + 1e-9) + 1) * fm, nt = c.timers.length ? c.timers[0].at : Infinity;
        c.now = Math.max(c.now, Math.min(nt, nf, end));
        const due = c.timers.length && c.timers[0].at <= c.now ? c.timers.shift() : undefined;
        if (due) { due.f(); continue; }
        if (c.now === nf) { const f = c.frames; c.frames = []; f.forEach((cb) => cb(c.now)); }
    }
}

/* the strongly connected groups of more than one node (Tarjan), each sorted; the nodes are visited in
 * `order` (default: the graph's key order) and the groups come in the order they close */
function sccs(g: Map<string, Set<string>>, order?: Iterable<string>): string[][] {
    let idx = 0; const st: string[] = [], on = new Set<string>(), ix = new Map<string, number>(), low = new Map<string, number>(), out: string[][] = [];
    const visit = (v: string): void => {
        ix.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
        for (const w of g.get(v) || []) {
            if (!ix.has(w)) { visit(w); low.set(v, Math.min(low.get(v) || 0, low.get(w) || 0)); }
            else if (on.has(w)) low.set(v, Math.min(low.get(v) || 0, ix.get(w) || 0));
        }
        if (low.get(v) === ix.get(v)) {
            const c: string[] = [];
            while (st.length) {
                const w = st.pop();
                if (w === undefined) break;
                on.delete(w); c.push(w);
                if (w === v) break;
            }
            if (c.length > 1) out.push(c.sort());
        }
    };
    for (const v of order || g.keys()) if (!ix.has(v)) visit(v);
    return out;
}

/* modules/utils/_namespace.js run in the vm context ctx (its window: ctx.window), as every module list
 * loads it first: window.LM with its sub-namespaces and the one dynamic page-global access the modules
 * call, window.lmWinGet / lmWinSet */
function loadNamespace(ctx: vm.Context): void {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'LMexpress', 'modules', 'utils', '_namespace.js'), 'utf8'), ctx);
}

/* the manual action policy of the main player and the Multibox units (engine/core/boot/runtime-globals.js:
 * class LmActionPolicy and its one instance, lmActionPolicy, #253 RC-05) run in the vm context ctx, for a
 * harness that runs the real send code of either (sendPosition, sendCursor, the splits, the act router) */
function actionPolicySource(): string {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
    const cls = codeBlock(src, 'class LmActionPolicy {'), inst = 'var lmActionPolicy = new LmActionPolicy();';
    if (!cls || src.indexOf(inst) < 0) throw new Error('runtime-globals.js: class LmActionPolicy / lmActionPolicy not found');
    return cls + '\n' + inst + '\n';
}
function loadActionPolicy(ctx: vm.Context): void {
    vm.runInContext(actionPolicySource(), ctx);
}
/* the coordinate-space converter (engine/spect/coords.js: class LmCoordSpaces and its one instance,
 * lmCoords, #253 RC-06) for a harness that runs the real camera, cursor, map-circle, Rotate Map or
 * connection-transform code; the old global wrappers (lmMainCentre ...) are cut by the harness itself */
function coordSpacesSource(): string {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'LMexpress', 'engine', 'spect', 'coords.js'), 'utf8').replace(/\r\n/g, '\n');
    const cls = codeBlock(src, 'var LmCoordSpaces = class LmCoordSpaces {'), inst = 'var lmCoords = new LmCoordSpaces();';
    if (!cls || src.indexOf(inst) < 0) throw new Error('coords.js: class LmCoordSpaces / lmCoords not found');
    return cls + ';\n' + inst + '\n';
}
function loadCoordSpaces(ctx: vm.Context): void {
    vm.runInContext(coordSpacesSource(), ctx);
}

/* the localStorage a harness stands in for: what modules/utils/_namespace.js calls on it */
interface LmStorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; }
/* window.lmUtil of modules/utils/_namespace.js (LmUtilsBase in developers/types/lm-globals.d.ts) */
interface LmUtilReal {
    lsGet(k: string): string | null;
    lsSet(k: string, v: string): boolean;
    lsRead(k: string): { ok: boolean; value: string | null };
    lsWritable(k: string): boolean;
    lsGetJson(k: string): unknown;
    lsSetJson(k: string, v: unknown): boolean;
    pad2(n: number): string;
    [helper: string]: unknown;
}

/* window.lmUtil of the real modules/utils/_namespace.js, run in a context of its own, for a harness that
 * stands in for the page around real module code: a helper added to _namespace.js reaches every such
 * harness, so a module that starts calling it does not meet a stub without it. Every storage helper
 * (lsGet, lsSet, lsRead, lsWritable, lsGetJson, lsSetJson) reads and writes `storage` at each call, as
 * the page's helpers read localStorage: a storage stand-in, or a function that returns the one in use
 * (the localStorage of the harness's own context, swapped or blocked during a check); null, or a
 * function that returns none, is a storage that cannot be used (reads null or { ok: false }, writes false); omitted, an empty
 * storage of its own. `over` replaces only the helpers a check controls (a helper that throws, a time
 * format); the storage helpers it leaves read the same storage. */
function realLmUtil(storage?: LmStorageLike | null | (() => unknown), over?: Partial<LmUtilReal>): LmUtilReal {
    let use: () => unknown;
    if (typeof storage === 'function') use = storage;
    else if (storage !== undefined) use = () => storage;
    else {
        const own = new Map<string, string>();
        const mem: LmStorageLike = { getItem: (k) => (own.has(k) ? own.get(k)! : null), setItem: (k, v) => { own.set(k, String(v)); } };
        use = () => mem;
    }
    const win: { lmUtil?: LmUtilReal; lmStore?: unknown } = Object.defineProperty({}, 'localStorage', { get: use });
    /* #269: the helpers read and write the storage itself at each call (no page store, window.lmStore, between them and
     * it): the checks that run the one stored document make their own page store */
    const direct = (): LmStorageLike & { removeItem?(k: string): void } => {
        const s = use() as (LmStorageLike & { removeItem?(k: string): void }) | null | undefined;
        if (!s) throw new Error('SecurityError: no storage');
        return s;
    };
    win.lmStore = {
        getItem: (k: string) => direct().getItem(k),
        setItem: (k: string, v: string) => { direct().setItem(k, v); },
        removeItem: (k: string) => { const s = direct(); if (typeof s.removeItem === 'function') s.removeItem(k); }
    };
    loadNamespace(vm.createContext({ window: win }));
    if (!win.lmUtil) throw new Error('modules/utils/_namespace.js set no window.lmUtil');
    return Object.assign(win.lmUtil, over);
}

/* window.lmStoreRules of the real modules/utils/_namespace.js (#269: the section rules of export, import and sync), run in
 * a context of its own, for a harness that runs settings-io.js or settings-sync-frame.js without the page's store */
function realStoreRules(): unknown {
    const win: { lmStoreRules?: unknown } = {};
    loadNamespace(vm.createContext({ window: win }));
    if (!win.lmStoreRules) throw new Error('modules/utils/_namespace.js set no window.lmStoreRules');
    return win.lmStoreRules;
}

/* the settings model of the real engine/core/settings/map-settings.js (#253 Workstream D): lmSetting(key) (the
 * schema's range, menu and shipped default, fit) and lmSettingValue, for a harness that runs a script reading a
 * setting's definition (engine/gamepad.js) without the whole page. The file runs once per call in a context of
 * its own with the few page values its top level reads. */
interface LmSettingModelReal {
    lmSetting(key: string): { key: string; def: unknown; range: readonly [number, number, number] | null; fit(v: unknown): unknown } | null;
    lmSettingValue(key: string, value: unknown): unknown;
}
function realSettingModel(): LmSettingModelReal {
    const root = path.join(__dirname, '..', '..', '..');
    const win: Record<string, unknown> = { navigator: { language: 'en' }, displayText: {}, defaultSettings: { mainColor: '#01d9cc' } };
    win['window'] = win;
    const ctx = vm.createContext(win);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.js'), 'utf8'), ctx, { filename: 'map-settings.js' });
    if (typeof win['lmSetting'] !== 'function') throw new Error('map-settings.js set no lmSetting');
    return { lmSetting: win['lmSetting'] as LmSettingModelReal['lmSetting'], lmSettingValue: win['lmSettingValue'] as LmSettingModelReal['lmSettingValue'] };
}

/* fail loudly if a top-level async Promise chain never settles before Node drains its event loop */
function finishPromise(p: Promise<unknown>, onDone: () => void, label = 'async checks'): void {
    let settled = false;
    process.once('beforeExit', () => {
        if (settled) return;
        console.log('FAIL ' + label + ': unsettled promise drained event loop without completion');
        process.exitCode = 1;
    });
    void p.then(() => {
        settled = true;
        onDone();
    }, (e: unknown) => {
        settled = true;
        console.log('FAIL ' + label + ' rejected: ' + (e instanceof Error && e.stack ? e.stack : String(e)));
        process.exit(1);
    });
}

/* The scenario groups of a large suite (reconnect, mbswap; #253 workstream G). The suite keeps its shared
 * fixtures at the top level; at(name) marks where each group starts, in the order given here, and on() guards
 * each scenario block. `node <suite>.js --group=a,b` runs the fixtures and those groups only, `--groups` lists
 * them; without either every group runs, so the full run is the complete suite as before. done() at the end
 * fails a run in which a declared group was never reached (no scenario can drop out of the full run). */
interface ScenarioGroups { at(name: string): void; on(): boolean; done(): void; readonly partial: boolean }
function scenarioGroups(names: readonly string[], argv: readonly string[] = process.argv): ScenarioGroups {
    if (argv.includes('--groups')) { console.log(names.join('\n')); process.exit(0); }
    const arg = argv.find(a => a.startsWith('--group='));
    const want = arg ? arg.slice('--group='.length).split(',').filter(Boolean) : names.slice();
    const unknown = want.filter(w => !names.includes(w));
    if (unknown.length || !want.length) throw new Error('unknown scenario group ' + unknown.join(',') + ' (the groups: ' + names.join(', ') + ')');
    if (arg) console.log('scenario groups: ' + want.join(', ') + ' (' + want.length + ' of ' + names.length + ')');
    let cur = -1;
    return {
        at(name: string): void {
            if (names.indexOf(name) !== cur + 1) throw new Error('scenario group ' + name + ' is not the next one declared');
            cur++;
        },
        on(): boolean {
            const name = names[cur];
            if (name === undefined) throw new Error('a scenario block before the first scenario group');
            return want.includes(name);
        },
        done(): void {
            if (cur !== names.length - 1) throw new Error('scenario groups not reached: ' + names.slice(cur + 1).join(', '));
        },
        partial: want.length < names.length
    };
}

const api = { braceBlock, codeBlock, needBlock, TestCell, advanceClock, sccs, loadNamespace, actionPolicySource, loadActionPolicy, coordSpacesSource, loadCoordSpaces, realLmUtil, realStoreRules, realSettingModel, finishPromise, scenarioGroups };
export = api;
