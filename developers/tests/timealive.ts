/* Time alive (Settings > Stats "Time alive"): from the first own cell to the moment none is left,
 * with the real code cut out of ogario/ogario.v4.js: lmTimeAlive, the stats line (displayStats,
 * _lmAliveText), removeCell's own-cell block, the connection flush, onPlayerSpawn's reset line and
 * onPlayerDeath (what the session line, personal bests, match history and the death event record).
 * Spawn -> starts at the first own cell, split / merge -> goes on, death -> stops and keeps its value,
 * respawn -> starts from 0, server change -> 0, spectating / menu -> nothing shown; multibox: the
 * controlled unit's own time, measured from its first own cell to its death (spect.js _lmAdoptOwn /
 * terminate) also with the stats line off, and each unit life counted as the main player's are
 * (lmMbUnitLifeEnd: session line, personal bests, match history with its slot while controlled;
 * LMEvents playerDied with its mass, time and scope before the focus moves on). The main player's
 * death keeps Pause and permanent feed while you steer a living unit (application._lmLifeInputEnd),
 * a unit's death ends them when it was the one you control.
 * node developers/tests/timealive.js [ogario.v4.js] [spect.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { braceBlock } = testHelpers;

const v4 = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const spx = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('spect.js'))).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
const block = (start: string, from?: number, srcText?: string): string | null => braceBlock(srcText || v4, start, from);
const noop = () => { };
const rawSrc: Record<string, string | null | undefined> = {
    fn: block('function lmTimeAlive(p, n, now) {'),
    text: block('        _lmAliveText(p, n) {'),
    stats: block('        displayStats() {'),
    remove: block("if (lmIdxRemove(LM.playerCells, this, '_playerIdx')) {"),
    flush: block('if (_connectionLevelFlush && this === window.legendmod) {'),
    spawn: (v4.match(/\n\s*(if \(window\.legendmod && legendmod\._lmAliveEnd\)\s*lmTimeAlive\(legendmod, -1\);)/) || [])[1],
    death: block('        onPlayerDeath() {'),
    inputEnd: block('        _lmLifeInputEnd('),
    lifeEnd: block('function lmMbUnitLifeEnd(sp, active, now) {'),
    session: block('function _lmSessionStats(update) {'),
    bests: block('function _lmPersonalBests(update) {'),
    history: block('function _lmMatchHistory(add) {'),
    hostOnly: block('function _lmHostOnly(u) {'),
    adopt: block('    _lmAdoptOwn(cell) {', 0, spx),
    clearElTimer: block('    _lmClearElStartupTimer() {', 0, spx),
    terminate: block('    terminate(reason) {', 0, spx),
    unitSync: block('    _lmUnitSync(why) {', 0, spx),
    focusTo: block('    _lmFocusTo(target, why) {', 0, spx)
};
const missing = Object.keys(rawSrc).filter((k) => !rawSrc[k]);
if (missing.length) { console.log('FAIL code not found: ' + missing.join(', ')); process.exit(1); }
const src = rawSrc as Record<string, string>;
/* each parser's own-cell add is followed by lmTimeAlive(<parser>, <parser>.playerCells.length) */
const adds = (v4.match(/indexedPush\((this|self)\.playerCells, \w+, '_playerIdx'\);\n\s*lmTimeAlive\(\1, \1\.playerCells\.length\);/g) || []).length;
const allAdds = (v4.match(/indexedPush\((this|self)\.playerCells, /g) || []).length;
check('every own-cell add (' + allAdds + ' parsers) starts the time alive', adds === allAdds && allAdds >= 4, adds + '/' + allAdds);

interface OwnCell { id: number }
interface AliveUnit {
    number: number; slotId: number; slotEpoch: number; player: boolean; active: boolean | null;
    connectionGeneration: number; playerCellIDs: number[]; playerMass: number; playerScore: number;
    _lmAdoptOwn(c: { id: number; spectator: number; _lmGen: number }): void;
    terminate(reason?: string): void;
}
interface TimeCtx {
    Math: Math; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; Number: NumberConstructor;
    console: { log(): void; warn(): void };
    Date: { now(): number };
    window?: TimeCtx;
    legendmod: {
        playerCells: OwnCell[]; playerCellIDs: number[]; play: boolean; playerScore: number; playerCellsMulti?: unknown[]; gameMode?: string; ws?: string;
        isLegendWorld?: boolean; decayInfo?: Record<string, unknown>;
    };
    LM: TimeCtx['legendmod'];
    ogario: TimeCtx['legendmod'];
    spects: AliveUnit[];
    getActiveSpect: (n: number) => AliveUnit | undefined;
    defaultmapsettings: { showStats: boolean; showStatsAlive: boolean; showStatsDecayInfo?: boolean | undefined };
    drawRender: Record<string, unknown>;
    Languageletter49: string; Languageletter366: string;
    lmT: (k: string) => string;
    $: (sel?: string) => { hide(): void; show(): void; text(): string; val(): string };
    lmIdxRemove: (arr: OwnCell[], c: OwnCell) => boolean;
    quickSwapDelete: (arr: OwnCell[], i: number) => OwnCell[];
    lmTimeAlive?: (p: unknown, n?: number) => number;
    [k: string]: unknown;
}

let T = 1000000;
const ctx: TimeCtx = {
    Math, JSON, Object, Array, String, Number, console: { log: noop, warn: noop },
    Date: { now: () => T },
    legendmod: { playerCells: [], playerCellIDs: [], play: false, playerScore: 0 },
    LM: null as unknown as TimeCtx['legendmod'],
    ogario: null as unknown as TimeCtx['legendmod'],
    spects: [],
    getActiveSpect: (n: number) => ctx.spects.find((s) => s && s.number === n),
    defaultmapsettings: { showStats: true, showStatsAlive: true },
    drawRender: {},
    Languageletter49: 'Mass', Languageletter366: 'Score',
    lmT: (k) => k,
    $: () => ({ hide: noop, show: noop, text: () => '', val: () => '' }),
    lmIdxRemove: (arr, c) => { const i = arr.indexOf(c); if (i < 0) return false; arr.splice(i, 1); return true; },
    quickSwapDelete: (arr, i) => arr.splice(i, 1)
};
ctx.window = ctx;
const LM = ctx.legendmod;
ctx.LM = ctx.ogario = LM;
vm.createContext(ctx);
vm.runInContext(src.fn, ctx);
const app = vm.runInContext('({' + src.text + ',' + src.stats + '})', ctx) as { statsHUD: { innerHTML: string }; _displayStatsInterval: number; displayStats(): void };
app.statsHUD = { innerHTML: '' };
app._displayStatsInterval = 1;
const removeCell = vm.runInContext('(function () { ' + src.remove + ' })', ctx) as (this: OwnCell) => void;
const flush = vm.runInContext('(function (_connectionLevelFlush) { ' + src.flush + ' })', ctx) as (this: TimeCtx['legendmod'], v: boolean) => void;
const spawnLine = vm.runInContext('(function () { ' + src.spawn + ' })', ctx) as () => void;
const line = (): string => { app.displayStats(); return app.statsHUD.innerHTML; };
const shown = (): number | null => { const m = /⏱ (\d+):(\d\d)/.exec(line()); return m ? +m[1] * 60 + +m[2] : null; };
/* the parsers: the spawn packet (onPlayerSpawn), an own cell added, an own cell removed */
const spawn = (): void => { LM.play = true; spawnLine(); };
let nextId = 1;
const addOwn = (): OwnCell => { const c = { id: nextId++ }; LM.playerCellIDs.push(c.id); LM.playerCells.push(c); ctx.lmTimeAlive!(LM, LM.playerCells.length); return c; };
const removeOwn = (c: OwnCell): void => { removeCell.call(c); };

/* EL HUD: the decay shown is the controlled living player's own (spect.ts _lmElDecay), never the
 * main socket's for a unit */
{
    const dms = ctx.defaultmapsettings, old = dms.showStatsDecayInfo;
    dms.showStatsDecayInfo = true; ctx._lmG1e = (s: string) => s;
    LM.isLegendWorld = true; LM.decayInfo = { active: true, decayScore: 80, multiplier: 100, decayIntervalSecs: 4 };
    const p2 = { number: 2, active: true, _lmElDecayAt: T, _lmElDecay: { active: true, decayScore: 90, multiplier: 150, decayIntervalSecs: 4, inDangerZone: true, dangerPhaseSecs: 40 } };
    /* a unit as the stats line reads it (number, life, decay); getActiveSpect finds it by number */
    Object.assign(ctx, { spects: [p2] }); ctx.multiboxPlayerEnabled = 0;
    check('EL HUD: P1 displays its own baseline', line().includes('0.80%/4s'), line());
    ctx.multiboxPlayerEnabled = 2;
    check('EL HUD: P2 displays its own effective decay and danger', line().includes('1.35%/4s') && line().includes('40s') && !line().includes('0.80%'), line());
    p2._lmElDecayAt = T - 5001;
    check('EL HUD: stale P2 data never falls back to P1', !line().includes('%/4s'), line());
    p2._lmElDecayAt = T; p2.active = false;
    check('EL HUD: dead selected unit shows no stale personal decay', !line().includes('%/4s'), line());
    ctx.multiboxPlayerEnabled = 0; ctx.spects = []; LM.isLegendWorld = false; delete LM.decayInfo; dms.showStatsDecayInfo = old;
}

/* 1. before the first own cell, spectating and in the menu: nothing */
check('menu: no time alive shown', shown() === null);
spawn();
T += 3000;
check('spawn packet without an own cell yet: nothing shown, 0', shown() === null && ctx.lmTimeAlive!(LM) === 0);
const c1 = addOwn();
T += 5000;
check('first own cell: counts from it (5 s, not 8 s)', shown() === 5, line());
/* 2. split and merge go on */
const c2 = addOwn(); const c3 = addOwn();
T += 10000;
removeOwn(c2); removeOwn(c3);
T += 2000;
check('split and merge: the life goes on (17 s)', shown() === 17, line());
/* 3. death: stops at the last own cell, the value stays for the death handling */
T += 1000;
removeOwn(c1);
const frozen = ctx.lmTimeAlive!(LM);
LM.play = false;
T += 600;
check('death: stopped at the last own cell (18 s) and kept', frozen === 18000 && ctx.lmTimeAlive!(LM) === 18000);
check('dead / spectating: nothing shown', shown() === null);
/* the real death handler, 600 ms later (Expanding Land's death animation) */
{
    const calls: {
        playerDied?: { mass?: number; msAlive?: number; scope?: string };
        death?: { msAlive?: number; unit?: number; scope?: string };
        session?: number;
        best?: number;
        history?: number;
        [k: string]: unknown;
    } = {};
    const g: {
        Math: Math; Date: { now(): number }; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; Number: NumberConstructor;
        console: { log(): void; warn(): void };
        window?: unknown; legendmod?: TimeCtx['legendmod'];
        lmTimeAlive?: TimeCtx['lmTimeAlive'];
        lmDeathScope?: (u: unknown) => string;
        LMEvents?: { _has(): boolean; emit(n: string, e: Record<string, unknown>): void };
        defaultmapsettings?: { matchHistory: boolean };
        ogario?: { playerScore: number; play: boolean; pause?: boolean };
        _lmSessionStats?: (u: { ms: number }) => void;
        _lmPersonalBests?: (u: { ms: number }) => Record<string, unknown>;
        _lmMatchHistory?: (r: { ms: number }) => void;
        lmMbPlayerEvent?: (type: string, p: unknown, reason: unknown, extra: Record<string, unknown>) => void;
        $?: () => { text(): string; val(): string; hide(): void };
        __env?: Record<string, unknown>;
        multiboxPlayerEnabled?: number | null;
        getActiveSpect?: (n: number) => { number: number; player: boolean; active: boolean } | null;
        lmMbAlive?: (p: { player: boolean; active: boolean } | null) => boolean;
    } = { Math, Date: ctx.Date, JSON, Object, Array, String, Number, console: { log: noop, warn: noop } };
    g.window = g; g.legendmod = LM;
    g.lmTimeAlive = ctx.lmTimeAlive;
    g.lmDeathScope = (u) => 'scope-of-' + u;
    g.LMEvents = { _has: () => true, emit: (n, e) => { calls[n] = e; } };
    g.defaultmapsettings = { matchHistory: true };
    g.ogario = { playerScore: 900, play: true };
    g._lmSessionStats = (u) => { calls.session = u.ms; };
    g._lmPersonalBests = (u) => { calls.best = u.ms; return {}; };
    g._lmMatchHistory = (r) => { calls.history = r.ms; };
    g.lmMbPlayerEvent = (type, _p, _reason, extra) => { calls[type] = extra; };
    g.$ = () => ({ text: () => '', val: () => '', hide: noop });
    g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: () => noop });
    vm.createContext(g);
    const h = vm.runInContext('with (__env) { ({' + src.death + ',\n' + src.inputEnd + '}) }', g) as {
        pause?: boolean; feedIntervalPerm?: number | null; _lmLastDeathAt?: number;
        sendPlayerDeath?: () => void; updateDeathLocations?: () => void; unlockButtons?: () => void; autoResp?: () => void;
        onPlayerDeath(): void;
    };
    Object.assign(h, { sendPlayerDeath: noop, updateDeathLocations: noop, unlockButtons: noop, autoResp: noop });
    h.pause = true; g.ogario.pause = true; h.feedIntervalPerm = 5;
    h.onPlayerDeath();
    check('main player controlled dies: Pause and permanent feed end with its life', (h.pause as boolean) === false && (g.ogario.pause as boolean) === false && (h.feedIntervalPerm as number | null) === null);
    check('LMEvents playerDied of the main player: its mass, time alive and scope',
        !!calls.playerDied && calls.playerDied.mass === 900 && calls.playerDied.msAlive === 18000 && calls.playerDied.scope === 'scope-of-0', JSON.stringify(calls.playerDied));
    check('death handling records the life (18 s, not 18.6 s): session, best, history, death event',
        calls.session === 18000 && calls.best === 18000 && calls.history === 18000 && !!calls.death && calls.death.msAlive === 18000, JSON.stringify(calls));
    check('death event: the main player (unit 0) with its scope', !!calls.death && calls.death.unit === 0 && calls.death.scope === 'scope-of-0', JSON.stringify(calls.death));
    /* the game-over packet before the last own cell is removed: the life ends at the handler */
    T += 1000;
    spawn(); const g1 = addOwn(); T += 4000;
    g.ogario.play = true; h._lmLastDeathAt = 0;
    /* ... while you steer a living multibox unit: its Pause and permanent feed go on */
    const steered = { number: 18, player: true, active: true };
    g.multiboxPlayerEnabled = 18;
    g.getActiveSpect = (n) => (n === 18 ? steered : null);
    g.lmMbAlive = (p) => !!p && p.player === true && p.active === true;
    h.pause = true; g.ogario.pause = true; h.feedIntervalPerm = 7;
    h.onPlayerDeath();
    T += 500; removeOwn(g1);
    check('game-over packet first: the life ends there (4 s) and stays when the cell goes', calls.session === 4000 && ctx.lmTimeAlive!(LM) === 4000, JSON.stringify(calls));
    check('main player dies while you steer a living unit: Pause and permanent feed go on', (h.pause as boolean) === true && (g.ogario.pause as boolean) === true && (h.feedIntervalPerm as number | null) === 7);
    T += 1000;
    spawn(); const g2 = addOwn(); T += 1000;
    g.ogario.play = true; h._lmLastDeathAt = 0; steered.active = false;
    h.onPlayerDeath();
    removeOwn(g2);
    check('    ... the unit you steer is dead too: they end', (h.pause as boolean) === false && (h.feedIntervalPerm as number | null) === null);
    g.multiboxPlayerEnabled = null;
}
/* 4. respawn: from 0 at the next first own cell */
LM.play = false;
T += 2000;
spawn();
T += 700;
check('respawn, no own cell yet: the old life is gone (0, nothing shown)', ctx.lmTimeAlive!(LM) === 0 && shown() === null);
addOwn();
T += 2000;
check('respawn: counts from 0 (2 s)', shown() === 2, line());
/* 5. server change / lost connection: the connection flush forgets the life */
flush.call(LM, false);
check('a flush that keeps the connection (clear all) keeps the life', ctx.lmTimeAlive!(LM) === 2000);
flush.call(LM, true);
LM.playerCells.length = 0; LM.playerCellIDs.length = 0; LM.play = false;
check('server change: 0, nothing shown', ctx.lmTimeAlive!(LM) === 0 && shown() === null);
spawn(); T += 1500; addOwn(); T += 3000;
check('first life on the new server: from 0 (3 s)', shown() === 3, line());
/* 6. multibox: the controlled unit's own time, with the real spect.js spawn (_lmAdoptOwn) and
 * death (terminate), and what its life records (lmMbUnitLifeEnd) */
const store = (m: Map<string, string>) => ({ getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } });
const ss = new Map<string, string>(), ls = new Map<string, string>(), ev: Array<Record<string, unknown>> = [], order: string[] = [];
Object.assign(ctx, {
    sessionStorage: store(ss), localStorage: store(ls), document: { getElementById: () => null }, URL,
    lmSpectIdx: () => ({ push: (a: unknown[], c: unknown) => a.push(c), remove: (a: unknown[], c: unknown) => { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }),
    profiles: [], lmUnitProfileIdx: () => 0, lmPreloadUnitSkin: noop, loadMultiCellSkin: noop,
    lmMbSlotOf: (p: { slotId?: number }) => (p === (LM as unknown) ? 1 : p.slotId),
    lmDeathScope: () => 'unit',
    lmMbAlive: (p: { player?: boolean; active?: boolean } | null) => !!p && (p === (LM as unknown) ? !!LM.play : p.player === true && p.active === true),
    lmMbFallbackUnit: () => 0,
    lmSetMbUnit: (u: number) => { order.push('focus' + u); ctx.multiboxPlayerEnabled = +u || null; },
    lmMbPlayerEvent: (type: string, p: { slotId: number; number: number }, _reason: unknown, extra?: Record<string, unknown>) => { order.push(type); ev.push(Object.assign({ type, slot: p.slotId, active: ctx.multiboxPlayerEnabled === p.number }, extra || {})); },
    application: { showMenu: noop, _lmLifeInputEnd() { order.push('inputEnd'); } },
    LMEvents: { _has: () => true, emit: (n: string, d: Record<string, unknown>) => ev.push(Object.assign({ type: n }, d)) }
});
LM.playerCellsMulti = []; LM.gameMode = ':ffa'; LM.ws = 'wss://srv.example:443/x?token=1';
ctx.$ = (sel) => ({ hide: noop, show: noop, text: () => (sel === '#gamemode option:selected' ? 'FFA' : ''), val: () => '' });
vm.runInContext([sourcePaths.NET_TICK_PER_ENTRY, src.session, src.bests, src.history, src.hostOnly, src.lifeEnd, 'function _lmMatchHistoryRefreshOpen() { }'].join('\n'), ctx);
const Unit = vm.runInContext('(class Unit { constructor(n, slot) { this.number = n; this.slotId = slot; this.slotEpoch = 1; this.player = true; this.active = null; this.connectionGeneration = 1; this.playerCellIDs = []; this.playerMass = 0; this.playerScore = 0; }\n' +
    'getOwnPlayerCells() { return this._lmOwn || (this._lmOwn = []); }\n_lmOwnsId() { return true; }\nsendCursor() { }\n' + src.adopt + '\n' + src.clearElTimer + '\n' + src.terminate + '\n' + src.unitSync + '\n' + src.focusTo + '\n})', ctx) as new (n: number, slot: number) => AliveUnit;
const unit = new Unit(18, 3);
ctx.spects.push(unit);
ctx.multiboxPlayerEnabled = 18;
ctx.defaultmapsettings.showStatsAlive = false; /* the stats line off: the time is measured anyway */
line();
T += 1000;
check('unit not spawned: nothing shown', shown() === null);
const uCell = () => ({ id: nextId++, spectator: 18, _lmGen: 1 });
unit._lmAdoptOwn(uCell());
T += 6000;
ctx.defaultmapsettings.showStatsAlive = true;
check('unit alive: its own time from its first own cell, also with the stats line off until then (6 s)', shown() === 6, line());
/* #74 INV31-B: one stats refresh resolves the controlled unit once (getActiveSpect) and reads mass,
 * score, time alive, split count, BSTE..PTE and the ping from it; the line itself is unchanged */
{
    const lookup = ctx.getActiveSpect;
    let lookups = 0;
    ctx.getActiveSpect = (n: number) => { lookups++; return lookup(n); };
    const ds = ctx.defaultmapsettings as unknown as Record<string, boolean>;
    const opts = ['showStatsMass', 'showStatsN16', 'showStatsESTE', 'showStatsEMTE', 'showStatsMTE', 'showStatsSTE', 'showStatsTTE', 'showStatsPTE', 'showStatsFPS'];
    opts.forEach((k) => { ds[k] = true; });
    Object.assign(unit, { playerMass: 850, playerScore: 900, playerSplitCells: 4, BSTE: 11, BMTE: 12, MTE: 13, STE: 14, TTE: 15, PTE: 16, ping: 42 });
    Object.assign(ctx.drawRender, { fps: 60, ping: 99 });
    Object.assign(ctx, { performance: { now: () => T }, lmMultiboxControlledPlayer: () => 3, lmMbSlotColor: () => '#0f0', lmMbUnits: () => [unit], _lmMbList: [] });
    const html = line();
    check('#74 INV31-B: one controlled-unit lookup per stats refresh, every unit value and its ping in the line',
        lookups === 1 && html === 'Mass: 850 | Score: 900 | ⏱ 0:06 | 4/16 | ◎◎➛◉: 11 | ◎➛◉: 12 | ◉➛◎: 13 | ◉◉➛◎: 14 | ◉➚◉: 15 | ➚◎➘: 16 | FPS: 60 | PING: 42 | <span style="color:#0f0;font-weight:bold">[MB 3/2]</span>', lookups + ' ' + html);
    lookups = 0;
    ctx.multiboxPlayerEnabled = 77; /* a unit that is gone: no unit value, the main ping */
    const gone = line();
    check('#74 INV31-B: a missing controlled unit: one lookup, no unit value, the main player\'s ping', lookups === 1 && gone.indexOf('850') === -1 && gone.indexOf('PING: 99 | ') !== -1, lookups + ' ' + gone);
    ctx.multiboxPlayerEnabled = 18;
    opts.forEach((k) => { delete ds[k]; });
    Object.assign(unit, { playerMass: 0, playerScore: 0, playerSplitCells: 0, BSTE: 0, BMTE: 0, MTE: 0, STE: 0, TTE: 0, PTE: 0, ping: null });
    ctx.getActiveSpect = lookup;
}
unit.playerScore = 900; unit.playerMass = 850;
ev.length = 0; order.length = 0;
/* a replay being recorded: the recording format has no marker type for a unit (its events are
 * the main player's d / s / k / v / p / f), so a unit's death adds none */
const recEv: string[] = [];
ctx._lmRecLive = true; ctx._lmRecEv = (t: string) => recEv.push(t);
unit.terminate();
ctx._lmRecLive = false;
check('replay recording: no event of the main player for a unit death (format unchanged)', recEv.length === 0, recEv.join());
T += 3000;
check('unit dead: the focus back on the main player (its time, 13 s), the value of the unit kept (6 s)', shown() === 13 && ctx.lmTimeAlive!(unit) === 6000, line());
const died = ev.find((e) => e.type === 'playerDied');
check('LMEvents playerDied of the unit: its best mass and time alive, sent before the focus moves on (active)',
    !!died && died.mass === 900 && died.msAlive === 6000 && died.scope === 'unit' && died.active === true && order.indexOf('playerDied') < order.indexOf('focus0'), JSON.stringify(died) + ' ' + order.join());
const sess = JSON.parse(ss.get('lmSessionStats') || '{}') as { g?: number; b?: number; t?: number };
const best = JSON.parse(ls.get('lmPersonalBests') || '{}') as { g?: number; m?: number; t?: number };
const hist = JSON.parse(ls.get('lmMatchHistory') || '[]') as Array<{ slot?: number; mass?: number; ms?: number; server?: string; mode?: string; killer?: unknown }>;
check('the unit\'s life counts: session line (1 game, best 900, 6 s) and personal bests', sess.g === 1 && sess.b === 900 && sess.t === 6000 && best.g === 1 && best.m === 900 && best.t === 6000, JSON.stringify([sess, best]));
check('the controlled unit\'s life in the match history with its slot (P3), server host only', hist.length === 1 && hist[0].slot === 3 && hist[0].mass === 900 && hist[0].ms === 6000 && hist[0].server === 'srv.example' && hist[0].mode === 'FFA' && hist[0].killer === null, JSON.stringify(hist));
check('the controlled unit died: its Pause, permanent feed and keys end (application._lmLifeInputEnd)', order.indexOf('inputEnd') !== -1, order.join());
ctx.multiboxPlayerEnabled = 0;
check('back on the main player: its own time went on (13 s)', shown() === 13, line());
/* a second terminate of the same life (a later packet): nothing counted twice */
unit.terminate();
check('a second terminate of that life records nothing more', JSON.parse(ss.get('lmSessionStats')!).g === 1 && JSON.parse(ls.get('lmMatchHistory')!).length === 1);
/* a background life (the main player controlled and alive): counted, no match history, the main player's Pause stays */
unit._lmAdoptOwn(uCell());
T += 4000;
unit.playerScore = 2000;
order.length = 0; ev.length = 0;
unit.terminate();
check('a new best mass of a unit life: LMEvents personalBest with its slot', ev.some((e) => e.type === 'personalBest' && e.slot === 3 && e.mass === 2000 && e.massRecord === true), JSON.stringify(ev));
check('background unit\'s life: counted (2 games, best 2000), no match history record, the main player\'s Pause and feed untouched',
    JSON.parse(ss.get('lmSessionStats')!).g === 2 && JSON.parse(ss.get('lmSessionStats')!).b === 2000 && JSON.parse(ls.get('lmMatchHistory')!).length === 1 && order.indexOf('inputEnd') === -1, order.join());
check('    ... its new life measured from 0 (4 s)', ctx.lmTimeAlive!(unit) === 4000);
/* a lost socket is no death: the time stops, nothing is recorded */
unit._lmAdoptOwn(uCell());
T += 2000;
ev.length = 0;
unit.terminate('disconnect');
check('lost socket: the time stops (2 s), no life recorded, no playerDied', ctx.lmTimeAlive!(unit) === 2000 && JSON.parse(ss.get('lmSessionStats')!).g === 2 && !ev.some((e) => e.type === 'playerDied'));
/* practice arena: no stats */
ctx.LMPractice = { on: true };
unit._lmAdoptOwn(uCell());
T += 1000;
unit.terminate();
check('practice arena: a unit life records nothing', JSON.parse(ss.get('lmSessionStats')!).g === 2);
ctx.LMPractice = null;

console.log(failed ? failed + ' FAILED' : 'all ok');
process.exit(failed ? 1 : 0);
