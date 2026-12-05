/* "Copy debug info": one report for a bug report, with the real lmDebugReport / lmCopyDebugInfo of
 * LMexpress/engine/core/rooms/private-rooms.js (Settings > Copy debug info in app-menu.js), with
 * private data taken out (LMSmallTools.redactReport). No performance report any more. The copy goes
 * through the real LM.utils.copyText (modules/utils/clipboard.js), loaded first as on the page.
 * node developers/tests/debugreport.js */
'use strict';
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource } = sourcePaths;

const roomsSrc = _lmReadSource('LMexpress/engine/core/rooms/private-rooms.js');
const clipboardSrc = _lmReadSource('LMexpress/modules/utils/clipboard.js');
/* setUI binds the Settings link (app-ui-bindings.js, out of app-menu.js: #80 E2) */
const appMenuSrc = _lmReadSource('LMexpress/engine/core/app/app-ui-bindings.js');
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface PageOpts {
    perf?: boolean;
    redact?: boolean;
    clip?: 'ok' | 'refuse';
    execOk?: boolean;
}
interface DebugCtx {
    OgVer: string;
    LMVersion: string;
    location: { hostname: string };
    navigator: { userAgent: string; clipboard?: { writeText(t: string): Promise<void> } };
    innerWidth: number;
    innerHeight: number;
    devicePixelRatio: number;
    legendmod: { ws: string; serverType: string };
    _lmRecentErrors: string[];
    document: Record<string, unknown>;
    console: { log(t: string): void };
    toastr: { success(t: string): void; warning(t: string): void };
    lmT(k: string): string;
    addEventListener(): void;
    LMPerf?: { report(): string };
    LMSmallTools?: { redactReport(t: string): string };
    _clip?: string;
    window?: DebugCtx;
    lmDebugReport?: () => string;
    lmCopyDebugInfo?: () => void;
}

function page(opts: PageOpts = {}) {
    const toasts: Array<[string, string]> = [], logs: string[] = [];
    const selectorMap: Record<string, { value: string }> = { '#region': { value: 'EU' }, '#gamemode': { value: ':ffa' } };
    const ctx: DebugCtx = {
        OgVer: '9.999', LMVersion: '2', location: { hostname: 'www.legendmod.ml' }, navigator: { userAgent: 'UA/1' }, innerWidth: 915, innerHeight: 412, devicePixelRatio: 2,
        legendmod: { ws: 'wss://el.example/el-room/SECRET123?t=tok', serverType: 'expandingland' },
        _lmRecentErrors: ['12:00:00 boom'],
        document: {
            readyState: 'loading',
            addEventListener() { },
            querySelector: (s: string) => selectorMap[s] || null,
            createElement: () => ({ style: {}, select() { }, remove() { } }), body: { appendChild() { }, removeChild() { } }, execCommand: () => !!opts.execOk
        },
        console: { log: (t) => logs.push(t) },
        toastr: { success: (t) => toasts.push(['success', t]), warning: (t) => toasts.push(['warning', t]) },
        lmT: (k) => k,
        addEventListener() { }
    };
    /* a leftover LMPerf (an old script still on the page) is not read any more */
    if (opts.perf) ctx.LMPerf = { report: () => 'Legend Mod 9.999 performance report\nFPS: 60 nick SECRETNICK' };
    if (opts.redact !== false) ctx.LMSmallTools = { redactReport: (t) => t.replace(/SECRET[A-Z0-9]*/g, '[hidden]') };
    if (opts.clip) ctx.navigator.clipboard = { writeText: (t) => { ctx._clip = t; return opts.clip === 'refuse' ? Promise.reject(new Error('no')) : Promise.resolve(); } };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(clipboardSrc, ctx);
    vm.runInContext(roomsSrc, ctx);
    return { ctx, toasts, logs };
}
(async () => {
    let p = page();
    const reportFn = p.ctx.lmDebugReport;
    if (!reportFn) throw new Error('lmDebugReport missing');
    let t = reportFn();
    check('general part: build, page, screen, server, errors', /^Legend Mod build 9\.999, loader 2\n/.test(t) && t.indexOf('Screen: 915x412 @2') >= 0 &&
        t.indexOf('region EU, mode :ffa') >= 0 && t.indexOf('Last errors (1):\n  12:00:00 boom') >= 0);
    check('private data out', t.indexOf('SECRET') < 0 && t.indexOf('/el-room/[hidden]') >= 0);
    check('the general part alone, no performance report', t.indexOf('performance report') < 0 && /Last errors \(1\):\n  12:00:00 boom$/.test(t));
    t = page({ perf: true }).ctx.lmDebugReport!();
    check('an LMPerf left on the page adds nothing', t.indexOf('performance report') < 0 && /Last errors \(1\):\n  12:00:00 boom$/.test(t));

    p = page({ clip: 'ok' });
    p.ctx.lmCopyDebugInfo!();
    await new Promise((r) => setTimeout(r, 0));
    check('copy: the clipboard gets the report, success toast', p.ctx._clip === p.ctx.lmDebugReport!() && p.toasts.length === 1 && p.toasts[0][0] === 'success' && p.toasts[0][1] === 'game1.set.debugCopied');
    p = page({ clip: 'refuse', execOk: true });
    p.ctx.lmCopyDebugInfo!();
    await new Promise((r) => setTimeout(r, 0));
    check('copy: a refused clipboard falls back to a hidden text box', p.toasts.length === 1 && p.toasts[0][0] === 'success');
    p = page({ execOk: false });
    p.ctx.lmCopyDebugInfo!();
    check('copy: nothing works -> warning and the text in the console', p.toasts.length === 1 && p.toasts[0][0] === 'warning' && p.logs.length === 1 && p.logs[0].indexOf('Legend Mod build') === 0);

    check('Settings link uses it', /"#lm-copy-debug", (?:\/\*\*[^*]*\*\/ )?function \(ev\) \{\r?\n[^}]*lmCopyDebugInfo\(\);/.test(appMenuSrc));
    console.log(fail ? fail + ' FAILED' : 'all debug report checks passed');
    process.exit(fail ? 1 : 0);
})();
