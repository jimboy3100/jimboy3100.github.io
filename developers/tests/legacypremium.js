/* Premium for the players of the builds before 2026-11-28, with the real functions cut out of
 * LMexpress.js: once per browser, a browser with "timesopened" (stored by every build since 2017)
 * and no lasting licence gets proLicenceUID "permanent" and one thank-you toast; an existing licence
 * stays, a fresh browser only gets the marker, a second start does nothing. The licence checks
 * that clear a giveaway or Mega FFA licence leave "permanent" alone.
 * node developers/tests/legacypremium.js */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath, readLoaderModules } = require('./lib/source-paths');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(__dirname, '..', '..');
function readBootJs(relJs, relTs) {
    try {
        const { loadCompiler, compileClassic } = require('../tools/build-typescript.js');
        return compileClassic(loadCompiler(), fs.readFileSync(path.join(repo, relTs), 'utf8'), relTs).replace(/\r\n/g, '\n');
    } catch (_) {
        return _lmReadSource(path.join(repo, relJs)).replace(/\r\n/g, '\n');
    }
}
const prem = _lmReadSource(path.join(repo, 'LMexpress', 'modules', 'boot', 'premium.js')).replace(/\r\n/g, '\n');
const bstate = readBootJs(path.join('LMexpress', 'modules', 'boot', 'boot-state.js'), path.join('LMexpress', 'modules', 'boot', 'boot-state.ts'));
const binit = readBootJs(path.join('LMexpress', 'modules', 'boot', 'init.js'), path.join('LMexpress', 'modules', 'boot', 'init.ts'));
/* the MODULES order of the real loader (readSource gives the modules bundle, whose header comments name both files) */
const lmxModules = readLoaderModules();
let fail = 0;
function check(name, ok, info) {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}
const cut = (src, start, end) => { const a = src.indexOf(start); const b = src.indexOf(end, a); return a < 0 || b < 0 ? '' : src.slice(a, b); };

const src = cut(prem, 'function _lmLegacyPremiumCheck(ls) {', "window.proLicenceUID = localStorage.getItem('proLicenceUID');");
check('check found, before the licence and timesopened are read (premium.js loads before boot-state.js)', src.length > 0 &&
    lmxModules.indexOf('boot/premium.js') !== -1 && lmxModules.indexOf('boot/premium.js') < lmxModules.indexOf('boot/boot-state.js') &&
    bstate.indexOf("readBootValue('timesopened')") >= 0);

function store(init) {
    const m = new Map(Object.entries(init || {}));
    return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
function run(ls, toastr) {
    const toasts = [];
    const ctx = { window: {}, localStorage: ls, setTimeout: () => { }, Date };
    ctx.window.lmT = k => k;
    if (toastr !== false) ctx.window.toastr = ctx.toastr = { warning: t => { toasts.push(t); return { css: () => { } }; } };
    ctx._lmxT = k => k;
    vm.createContext(ctx);
    /* the real start lines: the check, then the toast */
    vm.runInContext(src, ctx);
    return toasts;
}

let ls = store();
let t = run(ls);
check('fresh browser: marker only, no licence, no toast', /^\d{4}-\d\d-\d\d$/.test(ls.getItem('lmLegacyCheck')) && ls.getItem('proLicenceUID') === null && t.length === 0);

ls = store({ timesopened: '57' });
t = run(ls);
check('earlier user without Premium: permanent licence, one thank-you toast', ls.getItem('proLicenceUID') === 'permanent' && t.length === 1 && t[0] === 'pkg.legpremw.thanks');
t = run(ls);
check('second start: nothing', ls.getItem('proLicenceUID') === 'permanent' && t.length === 0);
ls.removeItem('proLicenceUID');
t = run(ls);
check('second start after the licence was removed: not given again', ls.getItem('proLicenceUID') === null && t.length === 0);

ls = store({ timesopened: '0', proLicenceUID: 'null' });
t = run(ls);
check('stored "null" licence counts as none', ls.getItem('proLicenceUID') === 'permanent' && t.length === 1);

ls = store({ timesopened: '3', proLicenceUID: 'Donator2019' });
t = run(ls);
check('earlier user with Premium: licence unchanged, marker, no toast', ls.getItem('proLicenceUID') === 'Donator2019' && ls.getItem('lmLegacyCheck') !== null && t.length === 0);

ls = store({ timesopened: '3', proLicenceUID: 'Give' });
t = run(ls);
check('a giveaway licence (it ends) becomes permanent', ls.getItem('proLicenceUID') === 'permanent' && t.length === 1);

ls = store({ timesopened: '9' });
const ctxNoToast = run(ls, false);
check('without toastr the licence is still given (toast waits)', ls.getItem('proLicenceUID') === 'permanent' && ctxNoToast.length === 0);

/* the licence checks that clear licences leave "permanent" alone */
const pu = cut(prem, 'function PremiumUsers() {', 'function PremiumUsersLMscore() {');
const init = cut(binit, 'function initializeLM(modVersion) {', '/* by their agar.io text key too');
function premiumRun(lic) {
    const m = store({ proLicenceUID: lic });
    const ctx = { window: { proLicenceUID: lic, agarioUID: 'u1' }, localStorage: m, console, toastr: { warning: () => ({ css: () => { } }) }, _lmxT: k => k,
        ProLicenceUsersTable: { ProLicenceUsers: {} } };
    vm.createContext(ctx);
    /* initializeLM up to its Mega FFA clean-up */
    vm.runInContext(pu + init + '}\nPremiumUsers(); initializeLM();', ctx);
    return [ctx.window.proLicenceUID, m.getItem('proLicenceUID')];
}
check('PremiumUsers and initializeLM keep "permanent"', JSON.stringify(premiumRun('permanent')) === '["permanent","permanent"]', premiumRun('permanent'));
check('(control) a giveaway licence not in the table is cleared', premiumRun('Give')[0] === null);

const lang = fs.readFileSync(path.join(repo, 'languages', 'lm-en.js'), 'utf8');
check('toast text in the English pack', lang.includes('pkg.legpremw.thanks') && /Full Map/.test(lang) && /Watermarks/.test(lang));

/* #80 Appendix AX: boot-state storage resilience, readBootValue/failedReads tracking, and premium ordering trace */
function runBootState(opts) {
    opts = opts || {};
    const reads = [], writes = [], warns = [], toasts = [];
    let promos = 0;
    const data = new Map(Object.entries(opts.init || {}));
    const lsObj = {
        getItem(k) {
            reads.push(k);
            if (opts.throwRead && (opts.throwRead === true || opts.throwRead.has(k))) throw new Error('read denied: ' + k);
            return data.has(k) ? data.get(k) : null;
        },
        setItem(k, v) {
            writes.push([k, String(v)]);
            if (opts.throwWrite && (opts.throwWrite === true || opts.throwWrite.has(k))) throw new Error('write denied: ' + k);
            data.set(k, String(v));
        },
        removeItem(k) { data.delete(k); }
    };
    const ctx = {
        window: null,
        console: { warn(...a) { warns.push(a.join(' ')); }, log() { }, error() { } },
        location: { hostname: 'play.example.test', href: 'https://play.example.test/' },
        performance: { timeOrigin: 1700000000000 },
        sessionStorage: { getItem: () => null, setItem() { } },
        getParameterByName: () => null,
        setTimeout: () => { },
        Date,
        lmT: k => k,
        _lmxT: k => k,
        toastr: { warning: t => { toasts.push(['warning', t]); return { css: () => { } }; }, error: t => { toasts.push(['error', t]); return { css: () => { } }; } },
        LMLegendFFAPromo: () => { promos++; }
    };
    ctx.window = ctx;
    if (opts.throwStorageGetter) {
        Object.defineProperty(ctx, 'localStorage', { get() { throw new Error('storage disabled'); } });
    } else {
        ctx.localStorage = lsObj;
    }
    vm.createContext(ctx);
    if (opts.runPremium) vm.runInContext(src, ctx);
    vm.runInContext(bstate, ctx);
    return { ctx, data, reads, writes, warns, toasts, get promos() { return promos; } };
}

/* 1) Healthy premium-before-boot-state trace */
const axHealthy = runBootState({ init: { timesopened: '5' }, runPremium: true });
check('AX: healthy premium.js grants permanent before boot-state increments timesopened',
    axHealthy.ctx.LM && axHealthy.ctx.LM.boot && typeof axHealthy.ctx.LM.boot.loadersettings === 'function' &&
    axHealthy.data.get('proLicenceUID') === 'permanent' && axHealthy.data.get('timesopened') === '6' &&
    axHealthy.warns.length === 0 &&
    axHealthy.writes.findIndex(w => w[0] === 'proLicenceUID') < axHealthy.writes.findIndex(w => w[0] === 'timesopened'));

/* 2) Single unreadable key ('timesopened'): exports succeed, warns once, no overwrite with '0', unaffected keys preserved */
const axDenyCounter = runBootState({ init: { timesopened: '42', gamemode: ':ffa' }, throwRead: new Set(['timesopened']) });
check('AX: unreadable timesopened exports LM.boot.*, warns once, preserves stored value without overwriting 0',
    typeof axDenyCounter.ctx.LM.boot.loadersettings === 'function' &&
    axDenyCounter.warns.length === 1 &&
    axDenyCounter.ctx.timesopened === null &&
    axDenyCounter.ctx.previousMode === ':ffa' &&
    !axDenyCounter.writes.some(w => w[0] === 'timesopened') &&
    axDenyCounter.data.get('timesopened') === '42');

/* 3) Full storage read denial + storage getter denial: exports succeed, suppresses notices/writes for unreadable keys */
for (const mode of [{ name: 'all getItem throw', throwRead: true }, { name: 'localStorage getter throws', throwStorageGetter: true }]) {
    const axDenied = runBootState({ throwRead: mode.throwRead, throwStorageGetter: mode.throwStorageGetter });
    axDenied.ctx.timesopened = 10;
    axDenied.ctx.LM.boot.loadersettings();
    check('AX (' + mode.name + '): exports LM.boot.*, warns once, suppresses shortcut/promo & writes on unreadable keys',
        typeof axDenied.ctx.LM.boot.loadersettings === 'function' &&
        typeof axDenied.ctx.LM.boot.onLegendWebsite === 'function' &&
        axDenied.warns.length === 1 &&
        JSON.stringify(axDenied.ctx.userData) === '{}' &&
        axDenied.toasts.length === 0 && axDenied.promos === 0 &&
        !axDenied.writes.some(w => ['timesopened', 'checkonlyonce', 'checkonlytfourtheenth'].includes(w[0])));
}

/* 4) Write denial on metadata keys: exports succeed, in-memory flow works, warns once */
const axWriteDeny = runBootState({ init: { timesopened: '3' }, throwWrite: new Set(['timesopened', 'checkonlyonce', 'checkonlytfourtheenth']) });
axWriteDeny.ctx.LM.boot.loadersettings();
check('AX: metadata setItem denial keeps exports, in-memory flow, and single warning',
    typeof axWriteDeny.ctx.LM.boot.loadersettings === 'function' &&
    axWriteDeny.ctx.timesopened === 4 &&
    axWriteDeny.ctx.checkonlyonce === 'true' &&
    axWriteDeny.ctx.checkonlytfourtheenth === 'true' &&
    axWriteDeny.toasts.length === 1 && axWriteDeny.promos === 1 &&
    axWriteDeny.warns.length === 1);

/* 5) Re-execution idempotence */
const readsBeforeRepeat = axHealthy.reads.length;
const writesBeforeRepeat = axHealthy.writes.length;
vm.runInContext(bstate, axHealthy.ctx);
check('AX: repeated boot-state execution is a no-op',
    axHealthy.reads.length === readsBeforeRepeat && axHealthy.writes.length === writesBeforeRepeat);

console.log(fail ? 'FAILED ' + fail : 'ALL OK');
process.exit(fail ? 1 : 0);
