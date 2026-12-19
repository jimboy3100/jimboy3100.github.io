/* Autoplay decisions (LMexpress/engine/autoplay.js calcTarget, #129): the real script runs in a vm
 * on simulated observations, with a fake clock and a recording transport (sendPosition /
 * sendAction / sendSplit / sendEject write to a log; no socket, no server, nothing goes out).
 * Checked: one consistent aim and action whatever order the cells come in (a danger always wins over
 * a chase, a split or eject only with its own aim), no action after an aim that did not go out (a
 * refused send, a replay, a dance that sends another point), the protocol's own split (Senpa), a
 * refused action consumes no cooldown, and the sandwich case judged on all dangers.
 * node developers/tests/autoplay.js [autoplay.js] */
'use strict';
import vm = require('vm');
import os = require('os');
import sourcePaths = require('./lib/source-paths');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/autoplay.js'));
/* the one ownership read of another of your players' cells (mb-ghosts.js, mb-players.js), real code */
const mbGhosts = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/multibox/mb-ghosts.js'), 'mb-ghosts.js');
const mbPlayers = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/multibox/mb-players.js'), 'mb-players.js');
const ownership = [mbGhosts.symbol('_lmMbOwnLive'), mbGhosts.symbol('lmMbOwnUnitCell'), mbPlayers.symbol('lmMbUnitValid'),
    'function lmUnitCellId(raw, n) { return raw * 100 + n; }'].join('\n');
/* the one piece-limit owner (app-cell-style.js application.lmMaxPlayerCells / lmPieceCount), the whole real file, and the
 * piece sounds that teach it (mb-camera-hud.js lmPieceSound) */
const cellStyle = _lmReadSource('LMexpress/engine/core/app/app-cell-style.js');
const pieceSound = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/multibox/mb-camera-hud.js'), 'mb-camera-hud.js').symbol('lmPieceSound');
/* the one Expanding Land client test (el-teams.js), real code: Party cooperation's place gate (#249) */
const elClient = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/world/el-teams.js'), 'el-teams.js').symbol('_isExpandingLandClient');
const mergeDescriptors ='window._lmMergeDescriptors = function (o, d) { Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)); return o; };';
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

interface TCell {
    id: number; x: number; y: number; size: number; mass: number; nick: string; name: string; color: string;
    targetX: number; targetY: number; targetSize: number; targetNick: string;
    isVirus?: boolean; isFood?: boolean; removed?: boolean; isPlayerCell?: boolean; isPlayerCellMulti?: boolean;
    spectator?: number; _lmOwner?: TUnit; _lmGen?: number; _lmOwnProxy?: TCell;
}
/* a multibox unit (spect.js) as the ownership read sees it */
interface TUnit { player: boolean; number: number; connectionGeneration: number; _lmOwnsId(id: number): boolean; }
interface TOpts {
    /* the transport refuses the aim (nothing goes out, nothing stamped) */
    aimRefused?: boolean;
    /* sendAction reports nothing sent */
    actionRefused?: boolean;
    /* not a live connection (a replay): sendPosition sends nothing */
    notLive?: boolean;
    /* a dance / straight line sends its own point instead of the autoplay aim */
    dance?: boolean;
    serverType?: string;
    leaderboard?: string[];
    clanTag?: string;
    mates?: string[];
    /* the team relay's players (application.teamPlayers: nick, place in the minimap's frame, age in
     * ms); unset: one fresh record at each cell of a teammate's nick */
    team?: { nick: string; x: number; y: number; age?: number }[];
    playerNick?: string;
    /* the multibox units listed in window.spects (the ownership read is loaded) */
    units?: TUnit[];
    /* the agar.io client configuration's maxPlayerCells (getAgarGameplayCapabilities) */
    maxPlayerCells?: number;
    /* the most own cells the main player's connection has shown (application.lmPieceCount) */
    piecesSeen?: number;
}
interface TLm {
    playerCells: TCell[]; cells: TCell[]; food: TCell[]; playerNick: string;
    mapMinX: number; mapMinY: number; mapMaxX: number; mapMaxY: number;
    leaderboard: { nick: string }[]; playerSize: number; playerX: number; playerY: number; play: boolean;
    vector: boolean[][]; vnr: number; serverType: string; _connectSeq: number; _lmLife: number;
    _lmLastCursorAt?: number; _lmLastCursorX?: number; _lmLastCursorY?: number;
    translateX(x: number): number; translateY(y: number): number;
    sendPosition(cell?: TCell | null, t2?: { x?: number; y?: number } | null): false | void;
    sendAction(a: number): boolean; sendSplit(): boolean; sendEject(): boolean; _senpaCanSend(): boolean;
}
interface TWorld { LM: TLm; log: string[]; hud: string[]; logs: string[]; clock: { t: number }; calc(): string; run(code: string): unknown; ctx: Record<string, unknown>; }

let nextId = 1;
function cell(x: number, y: number, mass: number, nick: string, extra?: Partial<TCell>): TCell {
    const size = Math.sqrt(mass * 100);
    return Object.assign({ id: nextId++, x, y, size, mass, nick, name: nick, color: '#ffffff', targetX: x, targetY: y, targetSize: size, targetNick: nick }, extra || {});
}
function own(x: number, y: number, mass: number): TCell { return cell(x, y, mass, 'Me', { isPlayerCell: true }); }

function world(ownCells: TCell[], others: TCell[], food?: TCell[], o?: TOpts): TWorld {
    const opt: TOpts = o || {};
    const log: string[] = [], hud: string[] = [], logs: string[] = [];
    const clock = { t: 10000 };
    let stamp = 0;
    const LM: TLm = {
        playerCells: ownCells, cells: ownCells.concat(others), food: food || [], playerNick: opt.playerNick === undefined ? 'Me' : opt.playerNick,
        mapMinX: -7000, mapMinY: -7000, mapMaxX: 7000, mapMaxY: 7000,
        leaderboard: (opt.leaderboard || []).map((nick) => ({ nick })),
        playerSize: ownCells.reduce((s, c) => s + c.size, 0), playerX: 0, playerY: 0, play: true,
        vector: [[false, false]], vnr: 0, serverType: opt.serverType || 'agar', _connectSeq: 1, _lmLife: 1,
        translateX: (x) => -x, translateY: (y) => -y,
        sendPosition(c, t2) {
            if (opt.notLive) return false;
            const x = t2 && Number.isFinite(t2.x) ? Number(t2.x) : c ? c.x : NaN;
            const y = t2 && Number.isFinite(t2.y) ? Number(t2.y) : c ? c.y : NaN;
            if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
            if (opt.aimRefused) { log.push('aim-refused ' + x + ',' + y); return undefined; }
            const v = this.vector[this.vnr]!;
            const sx = opt.dance ? 50000 : v[0] ? this.translateX(x) : x, sy = opt.dance ? 0 : v[1] ? this.translateY(y) : y;
            log.push('aim ' + sx + ',' + sy);
            this._lmLastCursorAt = ++stamp;
            this._lmLastCursorX = sx;
            this._lmLastCursorY = sy;
            return undefined;
        },
        sendAction(a) { log.push('act ' + a); return !opt.actionRefused; },
        sendSplit() { log.push('split'); return !opt.actionRefused; },
        sendEject() { log.push('eject'); return !opt.actionRefused; },
        _senpaCanSend() { return true; }
    };
    const $ = (): { html(s: string): void; text(): void; show(): void; hide(): void } => ({ html: (s: string) => { hud.push(s); }, text: () => { }, show: () => { }, hide: () => { } });
    const ctx: Record<string, unknown> = {
        console: { log: (...a: unknown[]) => { logs.push(a.join(' ')); }, warn: () => { }, error: () => { } },
        performance: { now: () => clock.t },
        $, lmT: (k: string, a: unknown) => k + ' ' + JSON.stringify(a), _lmG1e: (s: unknown) => String(s),
        application: {
            /* the pause HUD's owner (app-spectator-controls.js, #266 FX-INPUT-11): Auto Play's note goes there */
            _lmPauseHudNote: (kind: string, html: string) => { if (kind === 'auto') hud.push(html); },
            lastSentClanTag: opt.clanTag || '',
            teamPlayers: (opt.team || others.filter((c) => (opt.mates || []).includes(c.targetNick)).map((c) => ({ nick: c.targetNick, x: c.targetX, y: c.targetY })))
                .map((r: { nick: string; x: number; y: number; age?: number }) => ({ nick: r.nick, x: r.x, y: r.y, mass: 100, alive: true, updateTime: Date.now() - (r.age || 0) }))
        },
        /* the log of the real transport (sendPosition of ws-aim-auth.js, the manual-input checks) */
        _tLog: (s: string) => { log.push(s); }
    };
    if (opt.maxPlayerCells !== undefined) ctx['getAgarGameplayCapabilities'] = () => ({ maxPlayerCells: opt.maxPlayerCells });
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { filename: 'autoplay.js' });
    vm.runInContext(elClient, ctx, { filename: 'el-teams.js' });
    vm.runInContext(mergeDescriptors + '\n' + cellStyle, ctx, { filename: 'app-cell-style.js' });
    ctx['legendmod'] = LM;
    if (opt.piecesSeen !== undefined) {
        const app = ctx['application'] as { lmPieceCount?: (p: TLm, n: number) => void };
        if (typeof app.lmPieceCount === 'function') app.lmPieceCount(LM, opt.piecesSeen);
    }
    ctx['teammatenicks'] = opt.mates || [];
    if (opt.units) {
        ctx['spects'] = opt.units;
        vm.runInContext(ownership, ctx, { filename: 'ownership.js' });
    }
    return {
        LM, log, hud, logs, clock, ctx,
        calc() { log.length = 0; vm.runInContext('calcTarget()', ctx); return log.join('; '); },
        run(code) { return vm.runInContext(code, ctx); }
    };
}
function perms<T>(a: T[]): T[][] {
    if (a.length < 2) return [a.slice()];
    const out: T[][] = [];
    a.forEach((x, i) => { perms(a.slice(0, i).concat(a.slice(i + 1))).forEach((p) => out.push([x].concat(p))); });
    return out;
}

// ── AP-01: one aim and only its own action, whatever the order of the cells
{
    const prey = (): TCell => cell(200, 30, 50, 'Prey');
    const danger = (): TCell => cell(-200, -30, 600, 'Danger');
    let w = world([own(0, 0, 200)], [prey(), danger()]);
    check('AP-01 prey then danger: the escape aim, no split', w.calc() === 'aim 7000,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [danger(), prey()]);
    check('AP-01 danger then prey: the escape aim, no chase, no split', w.calc() === 'aim 7000,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [prey()]);
    check('AP-01 a prey alone: its aim and then the split', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    /* food, a teammate to feed, a danger and a prey in all 24 orders: one result */
    const seen = new Set<string>();
    perms([0, 1, 2, 3]).forEach((p) => {
        const cells = [cell(100, -300, 100, 'Mate'), cell(-300, -50, 1000, 'Big'), cell(250, 40, 60, 'Prey')];
        const order = p.filter((i) => i < 3).map((i) => cells[i]!);
        const pw = world([own(0, 0, 300)], order, [cell(50, 50, 1, '', { isFood: true })], { clanTag: 'T', mates: ['Mate'] });
        seen.add(pw.calc());
    });
    check('AP-01 food, teammate, danger and prey in 24 orders: the same escape, no split or eject', seen.size === 1 && seen.has('aim 7000,0'), [...seen].join(' | '));
}

// ── AP-04: no action after an aim that did not go out
{
    const prey = (): TCell => cell(200, 30, 50, 'Prey');
    let w = world([own(0, 0, 200)], [prey()], [], { aimRefused: true });
    check('AP-04 refused aim: no split', w.calc() === 'aim-refused 200,30', w.log.join('; '));
    w = world([own(0, 0, 200)], [prey()], [], { notLive: true });
    check('AP-04 not a live connection (replay): nothing sent, no split', w.calc() === '', w.log.join('; '));
    w = world([own(0, 0, 200)], [prey()], [], { dance: true });
    check('AP-04 another point went out (dance): no split toward it', w.calc() === 'aim 50000,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [prey()], [], {});
    w.LM.vector = [[true, true]];
    check('AP-04 Rotate Map: the transport turns the aim, the split follows it', w.calc() === 'aim -200,-30; act 17', w.log.join('; '));
}

// ── AP-10: the protocol's own split and eject; a refused action consumes no cooldown
{
    let w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')], [], { serverType: 'senpa' });
    check('AP-10 Senpa: the split goes through sendSplit (opcode 22), not a raw 17', w.calc() === 'aim 200,30; split', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')], [], { actionRefused: true });
    w.calc();
    w.clock.t += 40;
    check('AP-10 a split that did not go out starts no cooldown: the next update tries again', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
    w.calc();
    w.clock.t += 40;
    check('AP-10 a split that went out: 2 s cooldown, the aim still goes out', w.calc() === 'aim 200,30', w.log.join('; '));
}

// ── AP-13: the sandwich case on all dangers, not on neighbours in the cells' order
{
    const results = new Set<string>();
    let announced = 0;
    perms([0, 1, 2]).forEach((p) => {
        const d = [cell(300, 300, 600, 'A'), cell(320, -280, 600, 'M'), cell(-280, -320, 600, 'B')];
        const w = world([own(0, 0, 200)], p.map((i) => d[i]!));
        results.add(w.calc());
        if (w.hud.some((h) => /game2\.apDanger/.test(h))) announced++;
    });
    check('AP-13 three dangers in 6 orders: one escape', results.size === 1, [...results].join(' | '));
    check('AP-13 the opposite pair is found in every order', announced === 6, announced);
}

// ── AP-02 / AP-03 / AP-11: own cells by the cell, other players' cells by the ownership read, the main connection's observations only
{
    let w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Me')]);
    check('AP-02 an enemy named like you (600 mass, 100 away): escape', w.calc() === 'aim -7000,-2899', w.log.join('; '));
    w = world([cell(0, 0, 200, '', { isPlayerCell: true })], [cell(100, 50, 600, '')], [], { playerNick: '' });
    check('AP-02 your nick empty: an unnamed danger is still a danger', w.calc() === 'aim -7000,-2899', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Me')]);
    check('AP-02 a small enemy named like you: chased and split on like any other', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    const unit: TUnit = { player: true, number: 2, connectionGeneration: 5, _lmOwnsId: (id) => id === 900 };
    const p2 = cell(100, 50, 600, 'P2', { id: 900, isPlayerCell: true, isPlayerCellMulti: true, spectator: 2, _lmOwner: unit, _lmGen: 5 });
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'P2', { _lmOwnProxy: p2 })], [cell(50, 0, 1, '', { isFood: true })], { units: [unit] });
    check('AP-03 the main copy of your P2 (a valid unit, its generation and id): no escape from it, the food', w.calc() === 'aim 50,0', w.log.join('; '));
    const old = cell(100, 50, 600, 'P2', { id: 901, isPlayerCell: true, isPlayerCellMulti: true, spectator: 2, _lmOwner: unit, _lmGen: 4 });
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'P2', { _lmOwnProxy: old })], [], { units: [unit] });
    check('AP-03 a proxy of an old generation is not yours: a danger', w.calc() === 'aim -7000,-2899', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Slot', { isPlayerCell: true, isPlayerCellMulti: true })], [cell(-50, 0, 1, '', { isFood: true })], { units: [] });
    check('AP-03 a small cell flagged as yours but not confirmed: never chased or split on', w.calc() === 'aim -50,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Tile', { spectator: 7 })], [cell(50, 0, 1, '', { isFood: true })]);
    check('AP-11 a cell of another connection (Full Map tile, unit): not read', w.calc() === 'aim 50,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Gone', { removed: true }), cell(-100, 50, 600, 'NaN', { x: NaN })], [cell(50, 0, 1, '', { isFood: true }), cell(20, 0, 1, '', { isFood: true, removed: true })]);
    check('AP-11 removed cells and cells without a place: not read', w.calc() === 'aim 50,0', w.log.join('; '));
}

// ── AP-05 / AP-06: the virus shot at a top-5 danger
{
    const virus = (x: number, y: number): TCell => cell(x, y, 100, '', { isVirus: true });
    let w = world([own(0, 0, 300)], [virus(300, 300), cell(450, 450, 1000, 'Top')], [], { leaderboard: ['Top'] });
    const ticks: string[] = [];
    for (let i = 0; i < 4; i++) { ticks.push(w.calc()); w.clock.t += 40; }
    check('AP-05 the virus shot: one eject per 100 ms, the aim stays on the virus (ticks 40 ms apart)',
        ticks.join(' | ') === 'aim 300,300; act 21 | aim 300,300 | aim 300,300 | aim 300,300; act 21', ticks.join(' | '));
    w = world([own(0, 0, 150), own(10, 0, 100)], [virus(300, 300), cell(450, 450, 1000, 'Top')], [], { leaderboard: ['Top'] });
    check('AP-05 the virus shot keeps 200 mass: a 150 biggest cell aims, does not eject', w.calc() === 'aim 300,300', w.log.join('; '));
    w = world([own(0, 0, 300)], [virus(300, 300), cell(-450, -450, 1000, 'Top')], [], { leaderboard: ['Top'] });
    check('AP-06 the top player on the opposite side of the virus: no shot, the escape (not through the virus)', w.calc() === 'aim -7000,7000', w.log.join('; '));
    w = world([own(0, 0, 300)], [virus(300, -300), cell(450, -450, 1000, 'Top')], [], { leaderboard: ['Top'] });
    check('AP-06 virus and top player in the same lower-right quadrant: the shot', w.calc() === 'aim 300,-300; act 21', w.log.join('; '));
}

// ── AP-07 / AP-08 / AP-17: the server's record of each cell, every piece of yours, the most cells
{
    /* drawn values missing or old: mass 0 (not drawn yet), name hidden, the drawn place behind */
    let w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Danger', { mass: 0, nick: '' })]);
    check('AP-07 a danger not drawn yet (mass label 0, name hidden): escape', w.calc() === 'aim -7000,-2899', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Danger', { x: 3000, y: 3000 })]);
    check('AP-07 a danger whose drawn place lags (background tab): its server place counts', w.calc() === 'aim -7000,-2899', w.log.join('; '));
    w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate', { nick: '' })], [], { clanTag: 'T', mates: ['Mate'] });
    check('AP-07 a teammate with its name hidden: fed (the server name)', w.calc() === 'aim 100,-300; act 21', w.log.join('; '));
    const virusRun = (label: number): string => {
        const vw = world([own(0, 0, 110)], [cell(150, 0, 100, '', { isVirus: true, mass: label })], [cell(-60, 0, 1, '', { isFood: true })]);
        return vw.calc();
    };
    const shots = virusRun(7), pixi = virusRun(100);
    check('AP-07 a 110 mass cell at a 100 mass virus: the same under Canvas2D (label 7 shots) and PixiJS (label 100), no flight (it cannot pop)',
        shots === pixi && shots === 'aim -60,0', shots + ' | ' + pixi);
    /* one 1000 and one 100 mass piece; a 300 mass enemy near the small one */
    w = world([own(0, 0, 1000), own(300, 0, 100)], [cell(450, 0, 300, 'Enemy')]);
    check('AP-08 an enemy that can eat your small piece is a danger, not a prey', w.calc() === 'aim -7000,0', w.log.join('; '));
    w = world([own(0, 0, 1000)], [cell(450, 0, 300, 'Enemy')]);
    check('AP-08 the same enemy with one big cell: split-eaten as before', w.calc() === 'aim 450,0; act 17', w.log.join('; '));
    const sixteen = (): TCell[] => Array.from({ length: 16 }, () => own(0, 0, 200));
    w = world(sixteen(), [cell(150, 0, 100, '', { isVirus: true })], [cell(-60, 0, 1, '', { isFood: true })], { serverType: 'agario', maxPlayerCells: 32 });
    check('AP-17 16 cells where the server allows 32 (agar.io configuration): the virus is avoided', w.calc() === 'aim -7000,0', w.log.join('; '));
    w = world(sixteen(), [cell(150, 0, 100, '', { isVirus: true })], [cell(-60, 0, 1, '', { isFood: true })], { serverType: 'agario' });
    check('AP-17 16 cells, no configured limit: 16 as before, no virus to avoid', w.calc() === 'aim -60,0', w.log.join('; '));
    /* a private server announces no limit: the most own cells this connection has shown (32) is the limit, at least 16;
     * another connection learns it again */
    w = world(sixteen(), [cell(150, 0, 100, '', { isVirus: true })], [cell(-60, 0, 1, '', { isFood: true })], { piecesSeen: 32 });
    check('AP-17 16 cells on a private server where this connection has shown 32: the virus is avoided', w.calc() === 'aim -7000,0', w.log.join('; '));
    w.LM._connectSeq++;
    w.clock.t += 40;
    check('AP-17 the same after a reconnect (a new connection learns again): 16, no virus to avoid', w.calc() === 'aim -60,0', w.log.join('; '));
    w = world(sixteen(), [cell(150, 0, 100, '', { isVirus: true })], [cell(-60, 0, 1, '', { isFood: true })], { serverType: 'agario', piecesSeen: 32 });
    check('AP-17 agar.io keeps its configured limit (16 without one), whatever was seen', w.calc() === 'aim -60,0', w.log.join('; '));
    /* the x16 / non16 sounds use the same limit: a private server (64 pieces) seen at 32 on this connection */
    {
        const sounds: string[] = [];
        const sLm: Record<string, unknown> = { serverType: 'ffa', gameMode: ':ffa', _connectSeq: 1, playerX: 0 };
        const sCtx: Record<string, unknown> = { Object, Number, isFinite, Date, legendmod: sLm, defaultmapsettings: { x16Sound: true, non16Sound: true },
            application: { playSound: (s: string) => { sounds.push(s); }, _lmOptSound: (k: string) => k } };
        sCtx['window'] = sCtx;
        vm.createContext(sCtx);
        vm.runInContext(mergeDescriptors + '\n' + cellStyle + '\n' + pieceSound, sCtx);
        const step = vm.runInContext('(function (n, alive) { lmPieceSound(legendmod, n, alive); })', sCtx) as (n: number, alive: boolean) => void;
        [4, 16, 20, 32, 20].forEach((n) => step(n, true));
        step(0, false);
        [4, 16, 32].forEach((n) => step(n, true));
        const life2 = sounds.join();
        sLm['_connectSeq'] = 2;
        step(0, false);
        sounds.length = 0;
        [4, 16].forEach((n) => step(n, true));
        check('piece sounds: x16 at the limit this connection has shown (16 at first, then 32), non16 below it, no sound at each new highest count; a new connection starts at 16',
            life2 === 'x16,non16,x16' && sounds.join() === 'x16', life2 + ' | ' + sounds.join());
    }
}

// ── AP-18 / AP-19: the HUD note and the console; autoplay's state per life, connection and switch-on
{
    const mate = cell(100, -300, 100, 'Mate');
    let w = world([own(0, 0, 300)], [mate], [], { clanTag: 'T', mates: ['Mate'] });
    for (let i = 0; i < 5; i++) { w.calc(); w.clock.t += 40; mate.targetX += 7; mate.x += 7; }
    check('AP-18 feeding a teammate: nothing in the console', w.logs.length === 0, w.logs.join(' | '));
    check('AP-18 feeding a moving teammate for 160 ms: one HUD write (same kind: at most every 200 ms)', w.hud.length === 1, w.hud.length);
    w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
    w.calc();
    w.clock.t += 40;
    w.LM._lmLife++;
    check('AP-19 a new life: the split cooldown of the last life is gone', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    w.clock.t += 40;
    w.LM._connectSeq++;
    check('AP-19 a reconnect / server change: the same', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    w.clock.t += 40;
    w.run('window.autoPlay = true; window.autoPlay = false; window.autoPlay = true;');
    check('AP-19 autoplay switched off and on: starts clean', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
    w.clock.t += 40;
    w.run('window.autoPlay = true;');
    check('AP-19 the same life, still on: the 2 s split cooldown holds', w.calc() === 'aim 200,30', w.log.join('; '));
}

// ── your own input first (the issue's user input priority, AP-B11): the real transport (sendPosition of
// ws-aim-auth.js) with autoplay on; a crazy double split holds autoplay's aim, your held feed its actions
{
    const aimSrc = _lmReadSource('LMexpress/engine/core/world/ws-aim-auth.js');
    const head = '        sendPosition(cell, target2, specialcommand, periodic, forAction) {';
    const st = aimSrc.indexOf(head);
    const mm = st < 0 ? null : /\n        [A-Za-z_$][\w$]*\([^)]*\) \{\n/.exec(aimSrc.slice(st + head.length));
    const sendPos = mm ? aimSrc.slice(st, st + head.length + mm.index).trim().replace(/,\s*$/, '') : null;
    if (!sendPos) check('sendPosition found in ws-aim-auth.js', false);
    else {
        /* autoplay on, the agar.io family's aim (opcode 16 through sendMessage), no rotation */
        const real = (setup: string): TWorld => {
            const w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
            w.run('var LM = legendmod; window.userBots = {}; window.autoPlay = true;\n' +
                'Object.assign(legendmod, { ' + sendPos + ',\n' +
                ' isSocketOpen() { return true; }, _lmConnIs() { return true; }, clientKey: 1, integrity: false, protocolKey: 0,\n' +
                ' cursorX: 4000, cursorY: 1000, createView(n) { return new DataView(new ArrayBuffer(n)); },\n' +
                ' sendMessage(v) { _tLog("aim " + v.getInt32(1, true) + "," + v.getInt32(5, true)); return true; } });\n' + setup);
            return w;
        };
        let w = real('');
        check('manual first: the real transport, nothing held: the aim and its split', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
        w = real('window.lockPosition = true; window._lmLockBy = { to: legendmod };');
        check('manual first: a crazy double split held for this player: no autoplay aim between its splits, no split after it', w.calc() === '', w.log.join('; '));
        w = real('window.lockPosition = true; window._lmLockBy = { to: {} };');
        check('manual first: a crazy double split held for another of your players: autoplay goes on', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
        /* without autoplay: the hold and the cursor as before */
        w = real('window.autoPlay = false; window.lockPosition = true; window._lmLockBy = { to: legendmod };');
        w.log.length = 0;
        w.run('legendmod.sendPosition()');
        const held = w.log.join('; ');
        w.run('window.lockPosition = false; window._lmLockBy = null; legendmod.sendPosition()');
        check('manual first: autoplay off, the hold and then the cursor as before', held === '' && w.log.join('; ') === 'aim 4000,1000', held + ' | ' + w.log.join('; '));
    }
    let w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
    w.run('application.macroFeedActive = true;');
    check('manual first: your held feed runs: the aim, no autoplay split', w.calc() === 'aim 200,30', w.log.join('; '));
    w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate')], [], { clanTag: 'T', mates: ['Mate'] });
    w.run('application.feedIntervalPerm = 5;');
    check('manual first: your permanent feed runs: no autoplay teammate eject on top of it', w.calc() === 'aim 100,-300', w.log.join('; '));
    w.run('application.feedIntervalPerm = null;');
    w.clock.t += 200;
    check('manual first: the feed ended: autoplay feeds again', w.calc() === 'aim 100,-300; act 21', w.log.join('; '));
}

// ── your own input first: a split macro (double, triple, 16 split) of the real _lmSplitRun
// (app-input-actions.js): no autoplay split or eject between its splits, again after its end
{
    const actSrc = _lmReadSource('LMexpress/engine/core/app/app-input-actions.js');
    const head = '        _lmSplitRun(gaps, send, guard, done) {';
    const st = actSrc.indexOf(head);
    const mm = st < 0 ? null : /\n        [A-Za-z_$][\w$]*\([^)]*\) \{\n/.exec(actSrc.slice(st + head.length));
    const runSrc = mm ? actSrc.slice(st, st + head.length + mm.index).trim().replace(/,\s*$/, '') : null;
    if (!runSrc) check('_lmSplitRun found in app-input-actions.js', false);
    else {
        const w = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
        w.run('var _tT = []; function setTimeout(f, ms) { _tT.push(f); return _tT.length; } function lmClockMs() { return performance.now(); }\n' +
            'Object.assign(application, { ' + runSrc + ' });\n' +
            'application._lmSplitRun([0, 40, 80], function () { _tLog("macro split"); }, false);');
        check('manual first: a double / triple / 16 split macro runs: the autoplay aim, no autoplay split between its splits', w.calc() === 'aim 200,30', w.log.join('; '));
        const rest: string[] = [];
        for (let i = 0; i < 2; i++) { w.clock.t += 40; w.log.length = 0; w.run('_tT.shift()()'); rest.push(w.log.join('; ')); }
        check('manual first: the macro sends its own splits, then ends', rest.join(' | ') === 'macro split | macro split', rest.join(' | '));
        w.clock.t += 40;
        check('manual first: the macro ended: autoplay splits again', w.calc() === 'aim 200,30; act 17', w.log.join('; '));
        /* #146 LM-B05: a macro whose split did not go out (core.act refused it, the send failed) ends there:
         * no later split is due, done runs once and autoplay's hold ends at once (it sent the rest and held) */
        const w2 = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
        w2.run('var _tT = []; function setTimeout(f, ms) { _tT.push(f); return _tT.length; } function lmClockMs() { return performance.now(); }\n' +
            'Object.assign(application, { ' + runSrc + ' });\n' +
            'application._lmSplitRun([0, 40, 80], function () { _tLog("refused split"); return false; }, false, function () { _tLog("done"); });\n' +
            '_tLog("timers " + _tT.length + " busy " + (application._lmSplitBusyUntil || 0));');
        check('#146 LM-B05: a split macro whose first split is refused ends: no further split, done once, no autoplay hold',
            w2.log.join('; ') === 'refused split; done; timers 0 busy 0', w2.log.join('; '));
        const w3 = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
        w3.run('var _tT = [], _tN = 0; function setTimeout(f, ms) { _tT.push(f); return _tT.length; } function lmClockMs() { return performance.now(); }\n' +
            'Object.assign(application, { ' + runSrc + ' });\n' +
            'application._lmSplitRun([0, 40, 80], function () { _tN++; _tLog("split " + _tN); return _tN < 2; }, false, function () { _tLog("done"); });');
        w3.clock.t += 40; w3.run('_tT.shift()(); _tLog("timers " + _tT.length);');
        check('#146 LM-B05: a split macro whose second split is refused sends no third', w3.log.join('; ') === 'split 1; split 2; done; timers 0', w3.log.join('; '));
        /* #146 LM-B34: overlapping macros (a focus switch starts one for the next player): the first one
         * ending early (its second send throws) leaves the protection of the one still running, which
         * ends it at its own end */
        const w4 = world([own(0, 0, 200)], [cell(200, 30, 50, 'Prey')]);
        w4.run('var _tT = []; function setTimeout(f, ms) { _tT.push(f); return _tT.length; } function lmClockMs() { return performance.now(); }\n' +
            'Object.assign(application, { ' + runSrc + ' });\n' +
            'var _aN = 0; application._lmSplitRun([0, 100, 300], function () { if (++_aN === 2) throw new Error("stop"); }, false);');
        w4.clock.t += 10;
        w4.run('application._lmSplitRun([0, 200], function () { _tLog("B split"); }, false);');
        w4.clock.t += 90;
        w4.run('try { _tT.shift()(); } catch (e) { }');
        w4.clock.t += 50; w4.log.length = 0;
        const during = w4.calc();
        w4.clock.t += 60; w4.log.length = 0;
        w4.run('_tT.shift()()');
        const bSplit = w4.log.join('; ');
        w4.clock.t += 200; w4.log.length = 0;
        const afterAll = w4.calc();
        check('#146 LM-B34: the first of two overlapping macros ending early keeps the running one\'s protection (no autoplay split), cleared at its end',
            during === 'aim 200,30' && bSplit === 'B split' && afterAll === 'aim 200,30; act 17', during + ' | ' + bSplit + ' | ' + afterAll);
    }
}
// ── AP-09: the corner split only when no piece lands where a bigger cell can eat it
{
    /* top-left corner, a danger 1000 below you near the left wall (far enough for the thrown half) */
    const scene = (extra: TCell[]): TWorld => world([own(-6600, -6600, 200)], [cell(-6600, -5600, 600, 'Danger')].concat(extra));
    const first = scene([]).calc();
    const m = /^aim (-?\d+),(-?\d+); act 17$/.exec(first);
    check('AP-09 cornered, nothing where the half lands: the corner split as before', !!m, first);
    if (m) {
        const dx = Number(m[1]) + 6600, dy = Number(m[2]) + 6600, d = Math.sqrt(dx * dx + dy * dy);
        /* a 240 mass cell (cannot eat your 200, can eat a 100 half) where the thrown half lands */
        const w = scene([cell(-6600 + dx / d * 760, -6600 + dy / d * 760, 240, 'Waiting')]);
        check('AP-09 cornered, a cell that can eat the half where it lands: the escape, no split', w.calc() === 'aim ' + m[1] + ',' + m[2], w.log.join('; '));
    }
}

// ── AP-14: the escape is the safest of 16 headings, not a corner by the danger's signs
{
    let w = world([own(0, 0, 200)], [cell(300, 0, 600, 'Danger')]);
    check('AP-14 a danger straight to the right: straight left (it was the corner, 45 degrees off)', w.calc() === 'aim -7000,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(300, 10, 600, 'Danger'), cell(-400, -400, 100, '', { isVirus: true })], [cell(1000, 1000, 1, '', { isFood: true })]);
    const r = w.calc();
    const m = /^aim (-?\d+),(-?\d+)$/.exec(r);
    /* the old corner (-7000,-7000) ran over the virus that pops you */
    const offVirus = !!m && (() => {
        const ux = Number(m[1]), uy = Number(m[2]), l = Math.sqrt(ux * ux + uy * uy);
        for (let s = 0; s <= 1000; s += 50) { if (Math.hypot(ux / l * s + 400, uy / l * s + 400) < 100 + 141) return false; }
        return ux < 0;
    })();
    check('AP-14 a virus on the old corner path: an escape away from the danger that passes clear of it', offVirus, r);
}

// ── AP-15: no food, no observation, a new life
{
    let w = world([own(3000, 2000, 200)], []);
    check('AP-15 your cell, nothing in view, no food: toward the middle of the map (no aim went out: the last one was kept)', w.calc() === 'aim 0,0', w.log.join('; '));
    w = world([], [], [cell(50, 0, 1, '', { isFood: true })]);
    check('AP-15 no cell of yours yet (dead, before the spawn): nothing goes out, not even toward the food', w.calc() === '', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(100, 50, 600, 'Danger')]);
    w.calc();
    w.LM.playerCells = [];
    w.LM._lmLife++;
    check('AP-15 a new life with no cell yet: no escape of the last life goes out', w.calc() === '', w.log.join('; '));
}

// ── AP-16: a teammate's nick is a teammate only where the team relay reports him
{
    const food = (): TCell[] => [cell(50, 0, 1, '', { isFood: true })];
    let w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate')], food(), { clanTag: 'T', mates: ['Mate'], team: [{ nick: 'Mate', x: 3000, y: 3000 }] });
    check('AP-16 a teammate\'s nick far from where the relay reports him: not fed, not chased (the food)', w.calc() === 'aim 50,0', w.log.join('; '));
    w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate')], food(), { clanTag: 'T', mates: ['Mate'], team: [{ nick: 'Mate', x: 150, y: -250 }] });
    check('AP-16 the relay reports him there: fed', w.calc() === 'aim 100,-300; act 21', w.log.join('; '));
    w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate')], food(), { clanTag: 'T', mates: ['Mate'], team: [{ nick: 'Mate', x: 150, y: -250, age: 5000 }] });
    check('AP-16 a relay report 5 s old: unconfirmed, not fed', w.calc() === 'aim 50,0', w.log.join('; '));
    w = world([own(0, 0, 300)], [cell(100, -300, 100, 'Mate')], food(), { clanTag: 'T', mates: ['Mate'], team: [] });
    check('AP-16 the nick listed, no relay record of it: not fed', w.calc() === 'aim 50,0', w.log.join('; '));
}
// ── owner 2026-12-14: double splits, survival first, food-dense farming
{
    /* a 120 mass prey 500 past your 1000 mass cell's edge: past one split's window (320), within a double split's (640) */
    const far = (): TCell => cell(926, 0, 120, 'Far');
    let w = world([own(0, 0, 1000)], [far()]);
    const t1 = w.calc();
    w.clock.t += 20;
    const t2 = w.calc();
    w.clock.t += 20;
    const t3 = w.calc();
    w.clock.t += 40;
    const t4 = w.calc();
    check('double split: the first split, none before the macro gap (40 ms), the second at it, then the 2 s cooldown',
        [t1, t2, t3, t4].join(' | ') === 'aim 926,0; act 17 | aim 926,0 | aim 926,0; act 17 | aim 926,0', [t1, t2, t3, t4].join(' | '));
    w = world([own(0, 0, 1000)], [far()]);
    w.calc();
    w.clock.t += 400;
    check('double split: a decision more than 150 ms late sends no second split (no late burst)', w.calc() === 'aim 926,0', w.log.join('; '));
    w = world([own(0, 0, 1000)], [far()]);
    w.calc();
    w.clock.t += 40;
    w.LM.cells.push(cell(-500, 0, 3000, 'Danger'));
    const esc = w.calc();
    w.clock.t += 40;
    w.LM.cells.pop();
    check('double split: a danger between the splits: the escape, the second split dropped', /^aim -?\d+,-?\d+$/.test(esc) && esc !== 'aim 926,0' && w.calc() === 'aim 926,0', esc + ' | ' + w.log.join('; '));
    w = world([own(0, 0, 1000)], [cell(500, 0, 120, 'Near')]);
    w.calc();
    w.clock.t += 40;
    check('double split: a prey within one split\'s window: one split only', w.calc() === 'aim 500,0', w.log.join('; '));
    w = world([own(0, 0, 1000)], [far(), cell(1300, 0, 400, 'Lurker')]);
    check('double split: a cell that can eat a quarter where it lands: the chase, no split', w.calc() === 'aim 926,0', w.log.join('; '));
    w = world([own(0, 0, 1000)], [cell(926, 0, 300, 'Big prey')]);
    check('double split: a prey a quarter could not eat (300 of 1000): not split on, left alone as before', w.calc() === 'aim 0,0', w.log.join('; '));

    /* survival first */
    const food = (): TCell[] => [cell(-50, 0, 1, '', { isFood: true })];
    w = world([own(0, 0, 200)], [cell(300, 0, 50, 'Prey')], food());
    check('survival: a prey alone: split on as before', w.calc() === 'aim 300,0; act 17', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(300, 0, 50, 'Prey'), cell(1200, 0, 600, 'Behind')], food());
    check('survival: a prey before a bigger cell that would reach you there (not yet a danger here): no chase, the food', w.calc() === 'aim -50,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(1350, 0, 1100, 'Giant')], food());
    check('survival: a cell over 5 times you past its single split\'s reach, within its double split\'s: escape', w.calc() === 'aim -7000,0', w.log.join('; '));
    w = world([own(0, 0, 30)], [cell(150, 0, 100, '', { isVirus: true })], [cell(-60, 0, 1, '', { isFood: true })]);
    check('survival: a virus is no danger to a small cell (it eats nothing): the food', w.calc() === 'aim -60,0', w.log.join('; '));

    /* food-dense farming */
    const cluster = (cx: number): TCell[] => [[30, 0], [0, 20], [0, -20], [-30, 0], [-20, 30], [20, -30]].map(([dx, dy]) => cell(cx + dx!, dy!, 1, '', { isFood: true }));
    w = world([own(0, 0, 200)], [], [cell(100, 0, 1, '', { isFood: true })].concat(cluster(-500)));
    check('farming: the nearest pellet of the heading with the most food, not the nearest pellet', w.calc() === 'aim -470,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(-500, 0, 100, '', { isVirus: true })], [cell(100, 0, 1, '', { isFood: true })].concat(cluster(-500)));
    check('farming: pellets on a virus that pops you are not counted: the lone pellet', w.calc() === 'aim 100,0', w.log.join('; '));
    w = world([own(0, 0, 200)], [], cluster(-500).concat(cluster(500), [cell(560, 0, 1, '', { isFood: true })]));
    const f1 = w.calc();
    w.LM.food.push(cell(-560, 0, 1, '', { isFood: true }), cell(-560, 10, 1, '', { isFood: true }));
    w.clock.t += 40;
    const f2 = w.calc();
    check('farming: the heading is kept while it scores 0.8 of the best (no swinging between two clusters)', f1 === 'aim 470,0' && f2 === 'aim 470,0', f1 + ' | ' + f2);
    const many: TCell[] = [];
    for (let i = 0; i < 5000; i++) many.push(cell(-300 - (i % 50), (i % 7) - 3, 1, '', { isFood: true }));
    w = world([own(0, 0, 200)], [], [cell(100, 0, 1, '', { isFood: true })].concat(many));
    const t0 = process.hrtime.bigint();
    const big = w.calc();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    check('farming: 5001 pellets (at most 1024 counted): one decision, the cluster heading', big === 'aim -300,-3' || /^aim -3\d\d,-?\d$/.test(big), big + ' ' + ms.toFixed(2) + ' ms');
}
// ── #137 gap 3: stuck detection (no progress for 3 s while going for a point: a new heading for 1.5 s)
{
    /* the cell does not move (pressed into something): the food far to the right stays out of reach */
    const w = world([own(0, 0, 200)], [], [cell(2000, 0, 1, '', { isFood: true })]);
    const seen: { t: number; r: string }[] = [];
    for (let i = 0; i <= 120; i++) { seen.push({ t: w.clock.t - 10000, r: w.calc() }); w.clock.t += 40; }
    const firstOther = seen.find((s) => s.r !== 'aim 2000,0');
    check('#137 stuck: the food aim for the first 3 s', !!firstOther && firstOther.t === 3000, firstOther ? firstOther.t + ' ' + firstOther.r : 'none');
    const m = firstOther ? /^aim (-?\d+),(-?\d+)$/.exec(firstOther.r) : null;
    const away = !!m && Number(m[1]) / Math.hypot(Number(m[1]), Number(m[2])) <= 0.7;
    check('#137 stuck: a new heading, not within 45 degrees of the way it could not go, to the wall', away && (Math.abs(Number(m![1])) === 7000 || Math.abs(Number(m![2])) === 7000), firstOther && firstOther.r);
    const held = seen.filter((s) => s.t >= 3000 && s.t < 4500);
    check('#137 stuck: the heading is held for 1.5 s, no split or eject with it', held.length > 30 && held.every((s) => s.r === firstOther!.r), held.map((s) => s.r).join(' | '));
    const after = seen.filter((s) => s.t >= 4500);
    check('#137 stuck: then the food again, watched anew (no second heading at once)', after.length > 5 && after.every((s) => s.r === 'aim 2000,0'), after.map((s) => s.r).join(' | '));
    /* a danger during the held heading: the escape wins (safety first) */
    w.clock.t += 3000;
    w.calc();
    const held2 = w.calc();
    w.LM.cells.push(cell(300, 0, 600, 'Danger'));
    check('#137 stuck: a danger during the new heading: the escape from it', held2 !== 'aim 2000,0' && w.calc() === 'aim -7000,0', held2 + ' | ' + w.log.join('; '));
}
{
    /* moving on: no stuck */
    const me = own(0, 0, 200);
    const w = world([me], [], [cell(6000, 0, 1, '', { isFood: true })]);
    const out = new Set<string>();
    for (let i = 0; i <= 150; i++) { out.add(w.calc()); w.clock.t += 40; me.targetX += 30; me.x += 30; }
    check('#137 stuck: a cell that moves on toward its food is never stuck', out.size === 1 && out.has('aim 6000,0'), [...out].join(' | '));
    /* a big cell (5000 mass) at its full speed (2.2 * radius^-0.44 units per ms): some 370 in 3 s,
     * less than 3/4 of its radius (530); it was taken as stuck every 4.5 s */
    const big = own(-3000, 0, 5000), bv = 2.2 * Math.pow(big.size, -0.44) * 40;
    const bw = world([big], [], [cell(6000, 0, 1, '', { isFood: true })]);
    const bout = new Set<string>();
    for (let i = 0; i <= 250; i++) { bout.add(bw.calc()); bw.clock.t += 40; big.targetX += bv; big.x += bv; }
    check('#137 stuck: a big cell going at its full speed for a far point is never stuck', bout.size === 1 && bout.has('aim 6000,0'), [...bout].join(' | '));
    /* a rest (no food, at the middle) is no stuck */
    const r = world([own(0, 0, 200)], []);
    const rest = new Set<string>();
    for (let i = 0; i <= 150; i++) { rest.add(r.calc()); r.clock.t += 40; }
    check('#137 stuck: resting at the middle with no food is no stuck', rest.size === 1 && rest.has('aim 0,0'), [...rest].join(' | '));
}

// ── #137 gap 3: autoplay for every multibox player (a unit's own cells, view and socket)
{
    interface TSpect {
        number: number; player: boolean; active: boolean; connectionGeneration: number; _lmLife: number; _lmWorldAt: number;
        isFreeSpectate: boolean; held: boolean; own: TCell[]; seen: TCell[];
        /* AP249-F07: its own connection (unit-socket.js): the address it opened, its identified server type, its socket */
        ws?: string; _lmServerType?: string | null; socket?: { _lmPractice?: boolean; readyState?: number };
        getOwnPlayerCells(): TCell[]; transformReady(): boolean; _lmCentreOk(): boolean; _lmAimHeld(): boolean; _lmOwnsId(id: number): boolean;
        convertX(x: number): number; convertY(y: number): number; sendPosition(x: number, y: number): boolean; sendAction(a: number): boolean;
    }
    /* a playing unit n: its own cells and what its socket sees (spectator n), its raw frame 1000 off
     * the world's (convertX / Y), its sends in the world's log as "u<n> ..." */
    const unitOf = (w: TWorld, n: number, ownCells: TCell[], seen: TCell[]): TSpect => {
        const u: TSpect = {
            number: n, player: true, active: true, connectionGeneration: 3, _lmLife: 1, _lmWorldAt: 1, isFreeSpectate: false, held: false, own: ownCells, seen,
            /* (an Expanding Land unit on the main address: it counts only where the main connection is there too) */
            ws: 'wss://el.example.invalid', _lmServerType: 'expandingland', socket: { readyState: 1 },
            getOwnPlayerCells() { return this.own; }, transformReady: () => true, _lmCentreOk: () => true,
            _lmAimHeld() { return this.held; }, _lmOwnsId: () => true,
            convertX: (x) => Math.round(x + 1000), convertY: (y) => Math.round(y + 1000),
            sendPosition(x, y) { w.log.push('u' + n + ' aim ' + x + ',' + y); return true; },
            sendAction(a) { w.log.push('u' + n + ' act ' + a); return true; }
        };
        ownCells.forEach((c) => { c.spectator = n; c.isPlayerCell = c.isPlayerCellMulti = true; c._lmOwner = u as unknown as TUnit; });
        seen.forEach((c) => { c.spectator = n; });
        const sps = (w.ctx['spects'] as TSpect[] | undefined) || [];
        sps.push(u);
        w.ctx['spects'] = sps;
        w.ctx['lmObsOfSource'] = (src: number): Set<TCell> | null => { const s = sps.find((x) => x.number === src); return s ? new Set(s.own.concat(s.seen)) : null; };
        w.ctx['multiboxPlayerEnabled'] = 0;
        w.ctx['_u' + n] = u;
        w.run('window.autoPlay = true;');
        return u;
    };
    const tick = (w: TWorld, u: TSpect): string => { w.log.length = 0; const r = w.run('lmApUnitTick(_u' + u.number + ')'); return r + ': ' + w.log.join('; '); };
    let w = world([own(0, 0, 200)], []);
    let u = unitOf(w, 2, [own(3000, 0, 200)], [cell(3200, 30, 50, 'Prey')]);
    check('#137 P2 on autoplay while you steer P1: it chases a prey of its own view on its own socket (its frame), P1 sends nothing', tick(w, u) === 'true: u2 aim 4200,1030; u2 act 17', w.log.join('; '));
    w = world([own(0, 0, 200)], []);
    u = unitOf(w, 2, [own(3000, 0, 200)], [cell(3300, 0, 600, 'Danger')]);
    check('#137 P2 flees a danger it sees by itself', tick(w, u) === 'true: u2 aim -6000,1000', w.log.join('; '));
    w = world([own(0, 0, 200)], [cell(3300, 0, 600, 'Danger')]);
    u = unitOf(w, 2, [own(3000, 0, 200)], [cell(3100, 0, 1, '', { isFood: true })]);
    check('#137 P2 reads only its own socket: a danger the main connection sees is not in its view, it eats its food', tick(w, u) === 'true: u2 aim 4100,1000', w.log.join('; '));
    w = world([own(0, 0, 600)], []);
    u = unitOf(w, 2, [own(300, 0, 200)], [cell(5, 3, 600, 'P1copy'), cell(400, 50, 1, '', { isFood: true })]);
    check('#137 your P1 as P2\'s socket sees it (same place and size): no danger, P2 eats its food', tick(w, u) === 'true: u2 aim 1400,1050', w.log.join('; '));
    w.LM.play = false;
    w.LM.playerCells = [];
    u._lmWorldAt++;
    const notP1 = tick(w, u);
    check('#137 the same cell when P1 does not play: a danger, P2 flees', /^true: u2 aim -?\d+,-?\d+$/.test(notP1) && notP1 !== 'true: u2 aim 1400,1050', notP1);
    w = world([own(0, 0, 200)], []);
    u = unitOf(w, 2, [own(3000, 0, 200)], [cell(3200, 30, 50, 'Prey')]);
    w.ctx['multiboxPlayerEnabled'] = 2;
    /* AP249-F01: on a server without permission (here agar.io) the unit you control is yours, as before #249 */
    const notHere = tick(w, u);
    Object.assign(w.LM, { serverType: 'expandingland', isLegendWorld: true, ws: 'wss://el.example.invalid' });
    u._lmWorldAt++;
    const here = tick(w, u);
    check('AP249-F01 the unit you control is driven only where automation is allowed: not on agar.io (you steer it), on Expanding Land yes (one global switch)',
        notHere === 'false: ' && here === 'true: u2 aim 4200,1030; u2 act 17', notHere + ' | ' + here);
    Object.assign(w.LM, { serverType: 'agario', isLegendWorld: false });
    /* AP249-F07 (review 7715941293): the unit you control is driven only when ITS OWN connection is at the permitted
     * place: a Practice main connection with a unit whose socket is no Practice stand-in, an Expanding Land main
     * connection with a unit still on another server, not identified as Expanding Land, or a Practice stand-in:
     * not driven (fail closed); its own Expanding Land socket on the main address: driven */
    {
        const wx = world([own(0, 0, 200)], []);
        const ux = unitOf(wx, 2, [own(3000, 0, 200)], [cell(3200, 30, 50, 'Prey')]) as TSpect & { socket?: { _lmPractice?: boolean }; ws?: string; _lmServerType?: string | null };
        wx.ctx['multiboxPlayerEnabled'] = 2;
        const at = (lm: Record<string, unknown>, unit: Record<string, unknown>): string => {
            Object.assign(wx.LM, { serverType: 'agario', isLegendWorld: false, socket: { readyState: 1 }, ws: '' }, lm);
            delete ux.socket; delete ux.ws; delete ux._lmServerType;
            Object.assign(ux, unit);
            ux._lmWorldAt++;
            return tick(wx, ux);
        };
        const EL = { serverType: 'expandingland', isLegendWorld: true, ws: 'wss://el-a.example.invalid' };
        const r = {
            practiceMixed: at({ serverType: 'private', socket: { _lmPractice: true } }, { socket: { readyState: 1 } }),
            practiceOwn: at({ serverType: 'private', socket: { _lmPractice: true } }, { socket: { _lmPractice: true } }),
            elOtherServer: at(EL, { socket: {}, _lmServerType: 'expandingland', ws: 'wss://el-b.example.invalid' }),
            elUnidentified: at(EL, { socket: {}, _lmServerType: null, ws: EL.ws }),
            elStandIn: at(EL, { socket: { _lmPractice: true }, _lmServerType: 'expandingland', ws: EL.ws }),
            elOwn: at(EL, { socket: {}, _lmServerType: 'expandingland', ws: EL.ws })
        };
        check('AP249-F07 the unit you control is driven only by its own permitted connection: Practice main with a non-Practice unit, Expanding Land main with a unit on another server, unidentified or a Practice stand-in: not driven; its own Practice or Expanding Land socket: driven',
            r.practiceMixed === 'false: ' && r.elOtherServer === 'false: ' && r.elUnidentified === 'false: ' && r.elStandIn === 'false: ' &&
            /^true: u2 aim/.test(r.practiceOwn) && /^true: u2 aim/.test(r.elOwn), JSON.stringify(r));
    }
    /* AP249-F10 (review 7720646722): the switch on, the main connection on delt.io (window.autoPlay reads false there):
     * no unit is driven; a unit whose own socket is a delt.io one (its Delta link) neither, wherever the main connection
     * is. Denial only: on agar.io with no Delta link the same unit is driven (control). After a unit's decision no
     * reference to its cells or state stays in autoplay (_apOwn, _apMine, _apSt) */
    {
        const wd = world([own(0, 0, 200)], []);
        const ud = unitOf(wd, 2, [own(3000, 0, 200)], [cell(3200, 30, 50, 'Prey')]) as TSpect & { _lmDl?: object | null };
        wd.ctx['lmDeltio'] = { noAuto: () => wd.LM.serverType === 'deltio' };
        const at = (type: string, dl: object | null): string => { wd.LM.serverType = type; ud._lmDl = dl; ud._lmWorldAt++; return tick(wd, ud); };
        const r = { agar: at('agario', null), mainDelt: at('deltio', null), unitDelt: at('agario', {}), back: at('agario', null) };
        const effective = wd.run('window.autoPlay') as boolean;
        const kept = wd.run('[_apOwn.size, _apMine.length, _apSt === _apMainSt].join()') as string;
        check('AP249-F10 never automatic on delt.io: the switch on and the main connection on delt.io (autoPlay reads false): no unit driven; a unit on its own delt.io socket: not driven; agar.io, no Delta link: driven; nothing of the unit kept after its decision',
            /^true: u2 aim/.test(r.agar) && r.mainDelt === 'false: ' && r.unitDelt === 'false: ' && /^true: u2 aim/.test(r.back) && effective === true && kept === '0,0,true',
            JSON.stringify({ r, effective, kept }));
    }
    /* AP249-F02: a new socket (or life) whose first world update has the old timestamp decides at once */
    u.connectionGeneration++;
    w.ctx['multiboxPlayerEnabled'] = 0;
    const sameStamp = tick(w, u);
    check('AP249-F02 a new socket with the same world timestamp: its decision at once, its state clean (no stale "already decided")',
        sameStamp === 'true: u2 aim 4200,1030; u2 act 17', sameStamp);
    const sp = u as unknown as { _lmRemoved?: boolean; closedByUser?: boolean; isSocketOpen?: () => boolean };
    const gate: string[] = [];
    for (const k of ['removed', 'closed', 'socket'] as const) {
        u._lmWorldAt++;
        if (k === 'removed') sp._lmRemoved = true; else if (k === 'closed') sp.closedByUser = true; else sp.isSocketOpen = () => false;
        gate.push(tick(w, u));
        delete sp._lmRemoved; delete sp.closedByUser; delete sp.isSocketOpen;
    }
    w.run(ownership);                                   /* the real registry test (mb-players.js lmMbUnitValid) */
    const spl = w.ctx['spects'] as TSpect[];
    spl.splice(spl.indexOf(u), 1);
    u._lmWorldAt++;
    gate.push(tick(w, u));
    spl.push(u);
    check('AP249-F02 the ownership boundary of every unit decision: a removed, closed, socket-closed unit or one no longer in the Multibox registry is not driven',
        gate.every((g) => g === 'false: '), gate.join(' | '));
    u._lmLife++;
    w.ctx['multiboxPlayerEnabled'] = 0;
    w.run('window.autoPlay = false;');
    check('#137 autoplay off: no unit is driven', tick(w, u) === 'false: ', w.log.join('; '));
    w.run('window.autoPlay = true;');
    u.held = true;
    check('#137 the unit\'s own crazy double split holds its aim: nothing goes out', tick(w, u) === 'true: ', w.log.join('; '));
    u.held = false;
    u._lmWorldAt++;
    check('#137 a new world update of the unit: its decision', tick(w, u) === 'true: u2 aim 4200,1030; u2 act 17', w.log.join('; '));
    w.clock.t += 40;
    check('#137 no new world update since: nothing more goes out (the server keeps the aim)', tick(w, u) === 'true: ', w.log.join('; '));
    u._lmWorldAt++;
    w.LM.cells.push(cell(200, 30, 50, 'Prey'));
    const mainSplit = w.calc();
    const unitAfter = tick(w, u);
    check('#137 cooldowns per player: the unit\'s 2 s split cooldown holds while P1 splits on its own prey', unitAfter === 'true: u2 aim 4200,1030' && mainSplit === 'aim 200,30; act 17', mainSplit + ' | ' + unitAfter);
    u._lmLife++;
    u._lmWorldAt++;
    check('#137 a new life of the unit: its own state starts clean', tick(w, u) === 'true: u2 aim 4200,1030; u2 act 17', w.log.join('; '));
    const u3 = unitOf(w, 3, [own(-3000, 0, 200)], [cell(-3200, 0, 600, 'Danger3')]);
    u._lmWorldAt++;
    const r3 = tick(w, u3), r2 = tick(w, u);
    check('#137 P3 and P2 decide each on their own view', r3 === 'true: u3 aim 8000,1000' && r2 === 'true: u2 aim 4200,1030', r3 + ' | ' + r2);

    /* #249: autoplay has no player limit of its own; it follows the Multibox registry (#240: as many
     * players as profiles). 14 units P2-P15 on autoplay decide each on its own view; one global
     * switch (owner): taking control of P9, then P14, stops none of them; a unit that is not playing
     * (dead, closed) is not driven; off stops every one; another player's copy in a unit's view (P9 in
     * P2's) is no danger, also above P6 */
    {
        const wm = world([own(0, 0, 200)], []);
        const units: TSpect[] = [];
        for (let n = 2; n <= 15; n++) { const x = -6000 + n * 800; units.push(unitOf(wm, n, [own(x, 3000, 200)], [cell(x + 100, 3000, 1, '', { isFood: true })])); }
        const want = (u: TSpect): string => 'true: u' + u.number + ' aim ' + (-6000 + u.number * 800 + 1100) + ',4000';
        const next = (): string[] => units.map((u) => { u._lmWorldAt++; return tick(wm, u); });
        /* (taking control keeps a unit on autoplay where automation is allowed: Expanding Land, AP249-F01) */
        Object.assign(wm.LM, { serverType: 'expandingland', isLegendWorld: true, ws: 'wss://el.example.invalid' });
        const all = units.map((u) => tick(wm, u));
        check('#249 14 units P2-P15 on autoplay: each eats the food of its own view on its own socket', all.every((r, i) => r === want(units[i]!)), all.join(' | '));
        wm.ctx['multiboxPlayerEnabled'] = 9;
        const sel = next();
        check('#249 you take control of P9: all 14 stay on autoplay (one global switch)', sel.every((r, i) => r === want(units[i]!)), sel.join(' | '));
        wm.ctx['multiboxPlayerEnabled'] = 14;
        const sel2 = next();
        check('#249 you take P14 instead: still all 14 on autoplay', sel2.every((r, i) => r === want(units[i]!)), sel2.join(' | '));
        wm.ctx['multiboxPlayerEnabled'] = 0;
        units[4]!.player = false;
        units[5]!.active = false;
        const gone = next();
        check('#249 a dead unit (P6) and a closed one (P7) are not driven, the others are', gone.every((r, i) => i === 4 || i === 5 ? r === 'false: ' : r === want(units[i]!)), gone.join(' | '));
        units[4]!.player = true;
        units[5]!.active = true;
        wm.run('window.autoPlay = false;');
        const off = next();
        check('#249 autoplay off: none of the 14 is driven', off.every((r) => r === 'false: '), off.join(' | '));
        const wf = world([own(0, -6000, 200)], []);
        const p9 = unitOf(wf, 9, [own(300, -3000, 600)], []);
        const p2 = unitOf(wf, 2, [own(0, -3000, 200)], [cell(305, -2997, 600, 'P9copy'), cell(100, -2950, 1, '', { isFood: true })]);
        const fr = tick(wf, p2);
        check('#249 your P9 as P2\'s socket sees it: no danger, P2 eats its food', fr === 'true: u2 aim 1100,-1950' && !!p9, fr);
    }

    /* #146 LM-COMB-AP-HAZARD-01: the other-own-player match (_apFriend: place and size) is for player cells only:
     * a virus (or ejected mass) where P1 is, of P1's size, stays in the unit's view; P1's copy is still dropped */
    {
        const wh = world([own(0, 0, 100)], []);
        unitOf(wh, 2, [own(3000, 0, 100)], []);
        const seenBy = (c: TCell): unknown => { c.spectator = 2; wh.ctx['_hc'] = c; return wh.run('(function () { _apU = _u2; _apFriends(); var r = _apSeen(_hc); _apU = null; return r; })()'); };
        const virus = seenBy(cell(25, 0, 100, '', { isVirus: true }));
        const ejected = seenBy(Object.assign(cell(25, 0, 100, ''), { isEjected: true }));
        const copy = seenBy(cell(25, 0, 100, 'Me'));
        const farVirus = seenBy(cell(400, 0, 100, '', { isVirus: true }));
        check('#146 LM-COMB-AP-HAZARD-01 a unit sees a virus / ejected mass at P1\'s place and size (no own-player match); P1\'s copy is still no cell of its view',
            virus === true && ejected === true && copy === false && farVirus === true, JSON.stringify([virus, ejected, copy, farVirus]));
    }

    /* #146 LM-B25: Rotate Map orientation flip invalidates cached stuck/escape heading for both main and unit */
    const wf = world([own(3000, 0, 200)], [], [cell(3600, 0, 1, '', { isFood: true })]);
    wf.LM.vector = [[false, false], [true, false], [true, true], [false, true]];
    for (let i = 0; i <= 76; i++) { wf.calc(); wf.clock.t += 40; } /* build active escUntil hold in +X direction */
    const preFlipAim = wf.calc();
    (wf.LM as { _lmCoordRev?: number })._lmCoordRev = 1;
    wf.LM.vnr = 1;
    const postFlipAim = wf.calc();
    const uFlip = unitOf(wf, 4, [own(3000, 0, 200)], [cell(3600, 0, 1, '', { isFood: true })]);
    for (let i = 0; i <= 76; i++) { uFlip._lmWorldAt++; tick(wf, uFlip); wf.clock.t += 40; }
    const uPre = tick(wf, uFlip);
    (wf.LM as { _lmCoordRev?: number })._lmCoordRev = 2;
    wf.LM.vnr = 2;
    uFlip._lmWorldAt++;
    const uPost = tick(wf, uFlip);
    check('#146 LM-B25: Rotate Map coordinate revision invalidates cached stuck escape hold for main player and multibox unit',
        preFlipAim !== postFlipAim && uPre !== uPost && postFlipAim === 'aim -3600,0' && uPost === 'true: u4 aim 4600,1000',
        JSON.stringify({ preFlipAim, postFlipAim, uPre, uPost }));

    /* #146 RA-08-V02: crazyDoubleSplit on imsolo/agar2 unlocks immediately and schedules no timer when
     * core.doubleSplit returns false or throws; nested replacement retains nested lock token ownership */
    {
        const timers: Array<{ fn: () => void; ms: number }> = [];
        let dblRes: unknown = false, dblThrow = false, nested: (() => void) | null = null;
        const iaCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            LM: { serverType: 'imsolo' },
            ogario: {},
            defaultmapsettings: {},
            lockPosition: false,
            _lmLockBy: null as unknown,
            _lmActiveUnit: { target: { tag: 1 } },
            lmActiveUnit: () => iaCtx['_lmActiveUnit'],
            _lmSplitDelay: () => 50,
            core: {
                doubleSplit: () => {
                    if (nested) { const fn = nested; nested = null; fn(); }
                    if (dblThrow) throw new Error('boom');
                    return dblRes;
                }
            },
            setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; },
            clearTimeout() { },
            application: {},
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
        };
        iaCtx['window'] = iaCtx;
        vm.createContext(iaCtx);
        const iaSrc = _lmReadSource('LMexpress/engine/core/app/app-input-actions.js');
        const iaSyms = sourceAst.symbols(iaSrc, 'app-input-actions.js');
        /* the aim lock's owner (#266 FX-INPUT-08) with the split */
        const iaApp = vm.runInContext('({' + iaSyms.symbol('crazyDoubleSplit') + ',' + iaSyms.symbol('_lmAimLock') + '})', iaCtx) as { crazyDoubleSplit(): void };

        iaApp.crazyDoubleSplit();
        const falseClean = iaCtx['lockPosition'] === false && iaCtx['_lmLockBy'] === null && timers.length === 0;

        dblThrow = true;
        let threw = false;
        try { iaApp.crazyDoubleSplit(); } catch (e) { threw = true; }
        dblThrow = false;
        const throwClean = threw && iaCtx['lockPosition'] === false && iaCtx['_lmLockBy'] === null && timers.length === 0;

        dblRes = true;
        nested = () => {
            iaCtx['_lmActiveUnit'] = { target: { tag: 2 } };
            iaApp.crazyDoubleSplit();
        };
        const outerTok = iaCtx['_lmLockBy'] = null;
        void outerTok;
        iaApp.crazyDoubleSplit();
        if (timers[1]) timers[1].fn(); /* timer[0] is inner, timer[1] is stale outer timer; must NOT unlock nested tag 2 */
        const nestedKept = timers.length === 2 && iaCtx['lockPosition'] === true &&
            !!iaCtx['_lmLockBy'] && ((iaCtx['_lmLockBy'] as { to?: { tag?: number } }).to?.tag === 2);
        check('#146 RA-08-V02: crazyDoubleSplit unlocks without timer on false/throw and preserves nested replacement lock ownership',
            falseClean && throwClean && nestedKept, JSON.stringify({ falseClean, throwClean, nestedKept, timers: timers.length }));
    }

    /* #146 RA-08-V03: sendPosition aim attempt/commit sequence guards against synchronous reentrancy */
    {
        const waSrc = _lmReadSource('LMexpress/engine/core/world/ws-aim-auth.js');
        const waCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Date, Math, Number, DataView, ArrayBuffer,
            lmMbFocused: () => waCtx['lm'],
            lmMbInactiveMode: () => 'hold',
            lmPlayerPoint: () => null,
            lmSendViewBytes: () => true,
            multiboxPlayerEnabled: 0,
            multiboxFollowMouse: false,
            autoPlay: false,
            followStraight: false,
            lockPosition: false,
            userBots: { startedBots: false, isAlive: false },
            window: null as unknown
        };
        waCtx['window'] = waCtx;
        vm.createContext(waCtx);
        const lmStub = {
            play: true, socket: { readyState: 1 }, _connectSeq: 1, _lmLife: 1, protocolKey: 1, integrity: false,
            vector: [[0, 0]], vnr: 0, cursorX: 100, cursorY: 200, targetX: 0, targetY: 0, distX: 0, distY: 0,
            lineSplitActive: false, targeting: false, pause: false, _lmSpecLb: null, _lmSpecCell: null,
            isSocketOpen: () => true, _lmConnIs: (s: string) => s === 'live',
            translateX: (x: number) => x, translateY: (y: number) => y,
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: () => true
        };
        waCtx['legendmod'] = lmStub;
        waCtx['lm'] = lmStub;
        waCtx['_lmMergeDescriptors'] = (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
        vm.runInContext(waSrc, waCtx, { filename: 'ws-aim-auth.js' });

        let hook: (() => void) | null = null;
        let sendRes = true;
        const lmConn = waCtx['legendmod'] as typeof lmStub & {
            cursorX: number; cursorY: number; _lmLastCursorX?: number | undefined; _lmLastCursorY?: number | undefined;
            sendPosition(c?: unknown, t?: unknown, sc?: unknown, p?: boolean, fa?: boolean): unknown;
        };
        lmConn.sendMessage = () => {
            if (hook) { const fn = hook; hook = null; fn(); }
            return sendRes;
        };
        const resetPos = (x: number, y: number) => {
            lmConn.cursorX = x; lmConn.cursorY = y;
            lmConn._lmLastCursorX = undefined; lmConn._lmLastCursorY = undefined;
            sendRes = true;
        };

        resetPos(100, 200);
        hook = () => { lmConn.cursorX = 999; lmConn.sendPosition(undefined, undefined, undefined, false, true); };
        const rCommitDiff = lmConn.sendPosition(undefined, undefined, undefined, false, true);
        const keepNestedDiff = lmConn._lmLastCursorX === 999 && rCommitDiff === false;

        resetPos(100, 200);
        hook = () => { lmConn.cursorX = 100; lmConn.sendPosition(undefined, undefined, undefined, false, true); };
        const rCommitSame = lmConn.sendPosition(undefined, undefined, undefined, false, true);
        const keepNestedSame = lmConn._lmLastCursorX === 100 && rCommitSame === false;

        resetPos(100, 200);
        hook = () => { sendRes = false; lmConn.cursorX = 999; lmConn.sendPosition(undefined, undefined, undefined, false, true); sendRes = true; };
        const rNestedReject = lmConn.sendPosition(undefined, undefined, undefined, false, true);
        const outerRecordsWire = lmConn._lmLastCursorX === 100 && rNestedReject === false;

        check('#146 RA-08-V03: sendPosition sequence guards preserve nested commit and detect superseded outer intent',
            keepNestedDiff && keepNestedSame && outerRecordsWire,
            JSON.stringify({ rCommitDiff, rCommitSame, rNestedReject, lastX: lmConn._lmLastCursorX }));
    }
}
// ── #249 Party cooperation (owner 7687097597, 7687261180, 7687270515): the real autoplay drives
// Multibox units P2-Pn in the Practice simulator (practice-sim.js: its physics, no server, no socket),
// each unit deciding on its own view; the team is who you started, by ownership
{
    interface PsCell { id: number; k: number; o: number; x: number; y: number; m: number; r: number; dead: boolean; born: number; bd: number; src?: number; }
    interface PsPlayer { idx: number; cells: PsCell[]; mx: number; my: number; splitQ: number; ejectQ: number; }
    interface PsWorld { tick: number; half: number; cells: PsCell[]; players: PsPlayer[]; ex: Record<string, unknown>; rnd(): number; }
    interface PsSim {
        K_PLAYER: number; K_FOOD: number; K_VIRUS: number; K_EJECT: number; TICK_MS: number;
        createWorld(c: unknown, o?: { bare?: boolean }): PsWorld; step(w: PsWorld): void; hash(w: PsWorld): string;
        newPlayer(w: PsWorld, o: { name?: string }): PsPlayer;
        addCell(w: PsWorld, k: number, o: PsPlayer | null, x: number, y: number, m: number, extra?: Record<string, unknown>): PsCell;
    }
    interface PUnit {
        number: number; player: boolean; active: boolean; isFreeSpectate: boolean; connectionGeneration: number; slotEpoch: number; _lmLife: number; _lmWorldAt: number;
        socket: { _lmPractice?: boolean }; ws?: string; _lmServerType?: string | null; p: PsPlayer; own: TCell[]; seen: TCell[]; sent: string[];
        getOwnPlayerCells(): TCell[]; transformReady(): boolean; _lmCentreOk(): boolean; _lmAimHeld(): boolean; _lmOwnsId(id: number): boolean;
        convertX(x: number): number; convertY(y: number): number; sendPosition(x: number, y: number): boolean; sendAction(a: number): boolean;
    }
    interface PStats {
        intended: number; unintended: number; fed: number; feedSplits: number; ejects: number; deaths: number; carriers: Set<number>; maxMs: number; decisions: number; slow: number;
        /* the team's mass ledger: pellets eaten, mass ejected (18 a cell), ejected mass eaten, viruses eaten */
        food: number; ejOut: number; ejIn: number; virusIn: number;
        /* AP249-F03 provenance (the simulator's own events, recorded at birth, before any eating): the
         * blobs of a feed send (payload) eaten by its intended carrier, by its donor, by anyone else,
         * gone otherwise; the pieces of a split-feed created, eaten by the intended carrier (the donor
         * still alive), by anyone else, gone otherwise; sends that made nothing; refused sends */
        payload: number; received: number; selfRecovered: number; otherReceived: number; retiredPayload: number;
        splitCreated: number; splitDelivered: number; splitOther: number; splitRetired: number;
        ejectAttempts: number; uncreated: number; refused: number; refusedCycles: number[];
        /* the plans the engine let pass to the carrier's split (feed -> split) and those of them with no
         * mass the simulator delivered from that plan's supporter to its carrier */
        accepted: number; falseAccepted: number;
    }
    const PS = require(_lmResolvePath('ogario/modules/' + 'practice-sim.js')) as PsSim;
    /* where it plays: the owner's Expanding Land (default), a Practice run's stand-in socket, or agar.io;
     * refuse: the transport refuses every feed action (split or eject toward the carrier) */
    const arena = (mode: string, specs: { x: number; y: number; m: number }[], o?: { food?: number; viruses?: [number, number][]; enemies?: [number, number, number][]; seed?: number; server?: 'el' | 'practice' | 'agario'; refuse?: boolean }) => {
        const opt = o || {};
        const sim = PS.createWorld({ exercise: 'free', mapSize: 6000, seed: opt.seed || 7 }, { bare: true });
        const w = world([], []);
        w.LM.play = false;
        const server = opt.server || 'practice';
        Object.assign(w.LM, { gameMode: mode, mapMinX: -sim.half, mapMinY: -sim.half, mapMaxX: sim.half, mapMaxY: sim.half },
            server === 'el' ? { serverType: 'expandingland', isLegendWorld: true, ws: 'wss://el.example.invalid' } : server === 'practice' ? { serverType: 'private', socket: { _lmPractice: true } } : { serverType: 'agario', isLegendWorld: false });
        for (let i = 0; i < (opt.food === undefined ? 700 : opt.food); i++) PS.addCell(sim, PS.K_FOOD, null, (sim.rnd() * 2 - 1) * sim.half * 0.97, (sim.rnd() * 2 - 1) * sim.half * 0.97, 1);
        (opt.viruses || []).forEach(([x, y]) => PS.addCell(sim, PS.K_VIRUS, null, x, y, 100));
        (opt.enemies || []).forEach(([x, y, m]) => { const e = PS.newPlayer(sim, { name: 'E' }); PS.addCell(sim, PS.K_PLAYER, e, x, y, m); e.mx = x; e.my = y; });
        const st: PStats = { intended: 0, unintended: 0, fed: 0, feedSplits: 0, ejects: 0, deaths: 0, carriers: new Set(), maxMs: 0, decisions: 0, slow: 0, food: 0, ejOut: 0, ejIn: 0, virusIn: 0,
            payload: 0, received: 0, selfRecovered: 0, otherReceived: 0, retiredPayload: 0, splitCreated: 0, splitDelivered: 0, splitOther: 0, splitRetired: 0,
            ejectAttempts: 0, uncreated: 0, refused: 0, refusedCycles: [], accepted: 0, falseAccepted: 0 };
        const units: PUnit[] = [];
        const byIdx = new Map<number, PUnit>();
        /* a feed send's intent (donor and intended carrier, by simulator player), kept from the send to the
         * birth of its piece or blobs; then by the piece's or blob's id until it is eaten or gone */
        type Intent = { donor: number; receiver: number; plan: string };
        const splitAsk = new Map<number, Intent>(), ejectAsk = new Map<number, Intent>();
        const feedIds = new Map<number, Intent>(), blobs = new Map<number, Intent & { mass: number }>();
        /* each plan (one feed phase: its state, cycle, carrier and supporter) and the mass the simulator delivered in it from its supporter to its carrier */
        const planKey = (v: { sig: string; cycle: number; carrier: number; supporter: number }): string => v.sig + '#' + v.cycle + '#' + v.carrier + '#' + v.supporter;
        const delivered = new Map<string, number>();
        const deliver = (key: string, m: number): void => { delivered.set(key, (delivered.get(key) || 0) + m); };
        const mapCell = (c: PsCell, n: number, ownCell: boolean): TCell => {
            const nick = c.k === PS.K_PLAYER ? 'Q' + c.o : '';
            return { id: c.id, x: c.x, y: c.y, size: c.r, mass: c.m, nick, name: nick, color: '#fff', targetX: c.x, targetY: c.y, targetSize: c.r, targetNick: nick,
                isFood: c.k === PS.K_FOOD, isVirus: c.k === PS.K_VIRUS, ...(c.k === PS.K_EJECT ? { isEjected: true } : {}), spectator: n,
                ...(ownCell ? { isPlayerCell: true, isPlayerCellMulti: true } : {}) } as TCell;
        };
        /* each unit's view: its own cells and what lies within 2200 + 3 radii of its centre */
        const observe = (): void => {
            units.forEach((u) => {
                const live = u.p.cells.filter((c) => !c.dead);
                u.own = live.map((c) => mapCell(c, u.number, true));
                if (!live.length) { u.seen = []; return; }
                let cx = 0, cy = 0, rr = 0;
                live.forEach((c) => { cx += c.x; cy += c.y; rr = Math.max(rr, c.r); });
                cx /= live.length; cy /= live.length;
                const lim = 2200 + 3 * rr;
                u.seen = sim.cells.filter((c) => !c.dead && c.o !== u.p.idx && Math.abs(c.x - cx) < lim && Math.abs(c.y - cy) < lim).map((c) => mapCell(c, u.number, false));
            });
        };
        specs.forEach((s, i) => {
            const n = i + 2, p = PS.newPlayer(sim, { name: 'P' + n });
            PS.addCell(sim, PS.K_PLAYER, p, s.x, s.y, s.m);
            p.mx = s.x; p.my = s.y;
            const u: PUnit = {
                number: n, player: true, active: true, isFreeSpectate: false, connectionGeneration: 1, slotEpoch: 1, _lmLife: 1, _lmWorldAt: 0, socket: { _lmPractice: server === 'practice' }, p, own: [], seen: [], sent: [],
                ...(server === 'el' ? { ws: 'wss://el.example.invalid', _lmServerType: 'expandingland' } : {}),
                getOwnPlayerCells() { return this.own; }, transformReady: () => true, _lmCentreOk: () => true, _lmAimHeld: () => false, _lmOwnsId: () => true,
                convertX: (x) => x, convertY: (y) => y,
                sendPosition(x, y) { this.sent.push('aim'); p.mx = x; p.my = y; return true; },
                sendAction(a) {
                    const pr = party(), target = units.find((v) => v.number === pr.carrier);
                    if (pr.phase === 1 && pr.supporter === n && target && target !== this && (a === 17 || a === 21)) {
                        if (opt.refuse) { st.refused++; st.refusedCycles.push(pr.cycle); this.sent.push('refused ' + a); return false; }
                        const intent = { donor: p.idx, receiver: target.p.idx, plan: planKey(pr) };
                        if (a === 17) { splitAsk.set(p.idx, intent); st.feedSplits++; } else { ejectAsk.set(p.idx, intent); st.ejectAttempts++; }
                    }
                    this.sent.push('act ' + a);
                    if (a === 17) p.splitQ = Math.min(8, p.splitQ + 1);
                    else if (a === 21) { p.ejectQ = Math.min(4, p.ejectQ + 1); st.ejects++; }
                    return true;
                }
            };
            units.push(u);
            byIdx.set(p.idx, u);
        });
        w.ctx['spects'] = units;
        w.ctx['multiboxPlayerEnabled'] = 0;
        w.ctx['lmObsOfSource'] = (src: number): Set<TCell> | null => { const u = units.find((x) => x.number === src); return u ? new Set(u.own.concat(u.seen)) : null; };
        w.run('window.autoPlay = true;');
        const unitTick = w.run('lmApUnitTick') as (u: PUnit) => boolean;
        interface PartyView { phase: number; carrier: number; supporter: number; cycle: number; sig: string; sent: number; roles: Record<number, string>; recharge: Record<number, { floor: number; dropped: boolean }>; }
        const party = (): PartyView => w.run('_apParty') as PartyView;
        const team = (o2: number): boolean => byIdx.has(o2);
        /* AP249-F03: a split-feed's piece is tagged at its birth (onSplit runs inside the step, before any
         * eating), so a piece born and eaten in the same tick is still known; eaten by its intended carrier
         * while its donor keeps a cell: delivered; by anyone else: misdirected */
        sim.ex['onSplit'] = (_w: PsWorld, p: PsPlayer): void => {
            const intent = splitAsk.get(p.idx);
            if (!intent) return;
            splitAsk.delete(p.idx);
            p.cells.forEach((c) => { if (!c.dead && c.born === sim.tick && c.bd > 0) { feedIds.set(c.id, intent); st.splitCreated++; } });
        };
        sim.ex['onKill'] = (_w: PsWorld, A: PsCell, B: PsCell): void => {
            const intent = feedIds.get(B.id);
            if (intent) {
                feedIds.delete(B.id);
                const donor = byIdx.get(intent.donor);
                if (A.o === intent.receiver && B.o === intent.donor && donor && donor.p.cells.some((c) => !c.dead && c.id !== B.id)) {
                    st.intended += B.m; st.splitDelivered++;
                    deliver(intent.plan, B.m);
                    return;
                }
                st.splitOther++;
            }
            if (team(A.o) && team(B.o)) st.unintended++;
        };
        sim.ex['onEjectEaten'] = (_w: PsWorld, A: PsCell, B: PsCell): void => {
            const intent = blobs.get(B.id);
            if (intent) {
                blobs.delete(B.id);
                if (A.o === intent.receiver) { st.received += B.m; deliver(intent.plan, B.m); }
                else if (A.o === intent.donor) st.selfRecovered += B.m;
                else st.otherReceived += B.m;
            }
            if (!team(A.o)) return;
            st.ejIn += B.m;
            if (B.src !== undefined && team(B.src) && A.o !== B.src) st.fed += B.m;
        };
        sim.ex['onFood'] = (_w: PsWorld, A: PsCell, B: PsCell): void => { if (team(A.o)) st.food += B.m; };
        sim.ex['onEject'] = (_w: PsWorld, p: PsPlayer, n: number): void => {
            if (!team(p.idx)) return;
            st.ejOut += n * 18;
            const intent = ejectAsk.get(p.idx);
            if (!intent) return;
            ejectAsk.delete(p.idx);
            sim.cells.forEach((c) => { if (!c.dead && c.k === PS.K_EJECT && c.src === p.idx && c.born === sim.tick) { blobs.set(c.id, { ...intent, mass: c.m }); st.payload += c.m; } });
        };
        sim.ex['onPop'] = (_w: PsWorld, A: PsCell, V: PsCell): void => { if (team(A.o)) st.virusIn += V.m; };
        const step = (): void => {
            observe();
            const pr = party();
            units.forEach((u) => {
                u._lmWorldAt++;
                u.sent.length = 0;
                const was = party().phase;
                const t0 = process.hrtime.bigint();
                unitTick(u);
                const ms = Number(process.hrtime.bigint() - t0) / 1e6;
                st.decisions++;
                if (ms > st.maxMs) st.maxMs = ms;
                if (ms > 5) st.slow++;
                /* feed -> split is the engine's acceptance of a transfer: the simulator must have delivered mass in that plan */
                const after = party();
                if (was === 1 && after.phase === 2) { st.accepted++; if (!((delivered.get(planKey(after)) || 0) > 0)) st.falseAccepted++; }
            });
            if (pr.carrier > 0) st.carriers.add(pr.carrier);
            PS.step(sim);
            /* an accepted send that made no piece or blob is no transfer; a tracked piece or blob gone
             * without being eaten (merged, popped, compacted) is retired, never delivered */
            st.uncreated += splitAsk.size + ejectAsk.size;
            splitAsk.clear(); ejectAsk.clear();
            if (feedIds.size || blobs.size) {
                const live = new Set(sim.cells.filter((c) => !c.dead).map((c) => c.id));
                feedIds.forEach((_i, id) => { if (!live.has(id)) { feedIds.delete(id); st.splitRetired++; } });
                blobs.forEach((i, id) => { if (!live.has(id)) { blobs.delete(id); st.retiredPayload += i.mass; } });
            }
            units.forEach((u) => { if (u.player && !u.p.cells.some((c) => !c.dead)) { u.player = false; st.deaths++; } });
            w.clock.t += PS.TICK_MS;
        };
        const teamMass = (): number => units.reduce((s2, u) => s2 + u.p.cells.filter((c) => !c.dead).reduce((a, c) => a + c.m, 0), 0);
        const run = (ticks: number): void => { for (let i = 0; i < ticks; i++) step(); };
        const until = (f: () => boolean, max: number): boolean => { for (let i = 0; i < max; i++) { if (f()) return true; step(); } return f(); };
        /* every created piece and every tracked blob has one disposition (or is still on its way) */
        const accounted = (): boolean => st.splitCreated === st.splitDelivered + st.splitOther + st.splitRetired + feedIds.size &&
            Math.abs(st.payload - (st.received + st.selfRecovered + st.otherReceived + st.retiredPayload + [...blobs.values()].reduce((s2, b) => s2 + b.mass, 0))) < 0.01;
        return { w, sim, units, st, party, step, run, until, teamMass, observe, unitTick, accounted };
    };

    /* two players, then six: cycles, rotating carriers, transfers, no teammate eaten */
    const two = arena(':party', [{ x: -550, y: 0, m: 600 }, { x: 550, y: 100, m: 500 }]);
    const m2 = two.teamMass();
    two.run(1500);
    const p2 = two.party(), e2 = two.teamMass();
    check('#249 Party, 2 players, 60 s: condition-based plan, no mandatory rotating carrier',
        p2.cycle >= 1 && two.st.carriers.has(2) && two.st.fed + two.st.intended > 0,
        JSON.stringify({ cycle: p2.cycle, carriers: [...two.st.carriers], fed: Math.round(two.st.fed), splitFed: Math.round(two.st.intended), feedSplits: two.st.feedSplits }));
    /* the team's mass is conserved to its ledger (pellets + ejected mass eaten + viruses eaten - 18 per
     * cell ejected); teammates eating teammates move mass within the team */
    const ledger = (a: { st: PStats }, before: number, after: number): string => {
        const s = a.st, expect = before + s.food + s.ejIn + s.virusIn - s.ejOut;
        return JSON.stringify({ before: Math.round(before), after: Math.round(after), food: Math.round(s.food), ejOut: s.ejOut, ejIn: Math.round(s.ejIn), virusIn: s.virusIn, off: Math.round((after - expect) * 1000) / 1000,
            feedLoss: s.ejOut ? Math.round((1 - s.fed / s.ejOut) * 100) + '%' : '-' });
    };
    const kept = (a: { st: PStats }, before: number, after: number): boolean => Math.abs(after - (before + a.st.food + a.st.ejIn + a.st.virusIn - a.st.ejOut)) < 0.01;
    check('#249 Party, 2 players: no teammate cell eaten unintended, nobody died, the team mass follows its ledger (food in, 18 out per eject, 14 in)',
        two.st.unintended === 0 && two.st.deaths === 0 && kept(two, m2, e2), JSON.stringify({ unintended: two.st.unintended, deaths: two.st.deaths }) + ' ' + ledger(two, m2, e2));
    const six = arena(':party', [0, 1, 2, 3, 4, 5].map((i) => ({ x: Math.round(Math.cos(i * 1.047) * 1600), y: Math.round(Math.sin(i * 1.047) * 1600), m: 300 + i * 100 })),
        { viruses: [[0, 0], [700, -700], [-900, 500]] });
    const m6 = six.teamMass();
    six.run(2250);
    const p6 = six.party(), e6 = six.teamMass();
    check('#249 Party, 6 players (P2-P7) and 3 viruses, 90 s: coordination without requiring every player to carry',
        six.st.carriers.size > 0 && Object.keys(p6.roles).length === 6,
        JSON.stringify({ cycle: p6.cycle, carriers: [...six.st.carriers], fed: Math.round(six.st.fed), splitFed: Math.round(six.st.intended) }));
    check('#249 Party, 6 players: no teammate cell eaten unintended, nobody died, exact mass ledger',
        six.st.unintended === 0 && six.st.deaths === 0 && kept(six, m6, e6),
        JSON.stringify({ unintended: six.st.unintended, deaths: six.st.deaths }) + ' ' + ledger(six, m6, e6));
    /* AP249-F12 (#249 review 7730773195): the decision time is wall-clock, so it depends on the host's load (73 ms and 108 ms
     * maxima on a busy machine): printed as a measurement, not a pass condition. The bounds themselves are the deterministic
     * AP249-F05 / F08 admission checks below; #256 owns the browser measurement */
    console.log('#249 Party decision time (wall clock, measured, not a pass condition; ' + os.cpus().length + ' CPUs, node ' + process.version + '): 2 players ' +
        two.st.decisions + ' decisions, max ' + two.st.maxMs.toFixed(2) + ' ms; 6 players ' + six.st.decisions + ' decisions, max ' + six.st.maxMs.toFixed(2) + ' ms; over 5 ms: ' + (two.st.slow + six.st.slow));

    /* AP249-F03: the outcome of every feed, from the simulator's own events (never from a send) */
    const outcome = (a: ReturnType<typeof arena>): string => JSON.stringify({ accepted: a.st.accepted, falseAccepted: a.st.falseAccepted,
        splitCreated: a.st.splitCreated, splitDelivered: a.st.splitDelivered, splitMass: Math.round(a.st.intended), splitOther: a.st.splitOther, splitRetired: a.st.splitRetired,
        ejectSends: a.st.ejectAttempts, payload: a.st.payload, received: a.st.received, selfRecovered: a.st.selfRecovered, otherReceived: a.st.otherReceived,
        retiredPayload: a.st.retiredPayload, uncreated: a.st.uncreated, unintended: a.st.unintended, deaths: a.st.deaths });
    console.log('#249 F03 outcomes, 2 players 60 s: ' + outcome(two));
    console.log('#249 F03 outcomes, 6 players 90 s: ' + outcome(six));
    check('AP249-F03 every feed has an outcome: each split-feed piece and each fed blob was eaten by its intended carrier, by its donor, by someone else, or is gone or on its way (2 and 6 players)',
        two.accounted() && six.accounted() && two.st.payload + six.st.payload > 0, outcome(two) + ' ' + outcome(six));
    check('AP249-F03 the carrier splits only after mass the simulator delivered from that plan\'s supporter to it (no acceptance from a send or a gain alone)',
        two.st.falseAccepted === 0 && six.st.falseAccepted === 0 && two.st.accepted + six.st.accepted > 0, outcome(two) + ' ' + outcome(six));
    /* a refused feed (the transport says no) ends its plan: no retry in the same plan, nothing counted */
    {
        const rf = arena(':party', [{ x: -550, y: 0, m: 700 }, { x: 550, y: 0, m: 500 }], { refuse: true, food: 0 });
        rf.run(400);
        const per = new Map<number, number>();
        rf.st.refusedCycles.forEach((c) => per.set(c, (per.get(c) || 0) + 1));
        check('AP249-F03 a refused feed ends its plan: one refused send per plan, no send counted, nothing received, no split',
            rf.st.refused > 1 && [...per.values()].every((v) => v === 1) && rf.st.ejOut === 0 && rf.st.accepted === 0 && rf.st.received === 0 && rf.accounted(),
            JSON.stringify({ refused: rf.st.refused, perPlan: [...per.entries()].slice(0, 8), ejOut: rf.st.ejOut, accepted: rf.st.accepted }));
    }

    /* mode isolation: in FFA the Party code changes nothing (the same run with it stubbed out), in :party it does */
    const same = (mode: string): boolean => {
        const specs = [{ x: -550, y: 0, m: 600 }, { x: 550, y: 100, m: 500 }];
        const a = arena(mode, specs), b = arena(mode, specs);
        b.w.run('_apPartyTeam = function () { _apPartyClear(); return 0; };');
        a.run(500); b.run(500);
        return PS.hash(a.sim) === PS.hash(b.sim) && a.st.ejects === b.st.ejects;
    };
    const ffa = arena(':ffa', [{ x: -900, y: 0, m: 600 }, { x: 900, y: 300, m: 500 }]);
    ffa.run(500);
    check('#249 Party mode isolation: FFA plays exactly as without the Party code (same world after 20 s), no feeding; :party differs',
        same(':ffa') && same(':experimental') && !same(':party') && ffa.st.ejects === 0 && ffa.party().sig === '', JSON.stringify({ ejects: ffa.st.ejects, sig: ffa.party().sig }));

    /* the place gate (owner): :party cooperation only on Expanding Land and in Practice; on agar.io
     * (a third-party server) the Party code stays off and Autoplay plays as in FFA */
    {
        const specs = [{ x: -550, y: 0, m: 600 }, { x: 550, y: 100, m: 500 }];
        const on = (server: 'el' | 'practice' | 'agario', stub?: boolean): { a: ReturnType<typeof arena>; sig: string } => {
            const a = arena(':party', specs, { server });
            if (stub) a.w.run('_apPartyTeam = function () { _apPartyClear(); return 0; };');
            a.run(400);
            return { a, sig: a.party().sig };
        };
        const ag = on('agario'), agStub = on('agario', true), el = on('el'), pr = on('practice');
        check('#249 Party place gate: Expanding Land and Practice cooperate; agar.io (a third-party server) has no Party role',
            ag.sig === '' && ag.a.st.ejects === 0 && ag.a.st.carriers.size === 0 && PS.hash(ag.a.sim) === PS.hash(agStub.a.sim) &&
            el.sig !== '' && el.a.st.carriers.size > 0 && pr.sig !== '' && pr.a.st.carriers.size > 0,
            JSON.stringify({ agario: [ag.sig, ag.a.st.ejects, ag.a.st.carriers.size], el: [el.sig, el.a.st.carriers.size], practice: [pr.sig, pr.a.st.carriers.size] }));
    }

    /* the guard: a big P2 farms food behind a small P3 */
    const guard = (mode: string): PStats => { const g = arena(mode, [{ x: -700, y: 0, m: 1200 }, { x: 0, y: 0, m: 90 }], { food: 0 }); for (let i = 0; i < 40; i++) PS.addCell(g.sim, PS.K_FOOD, null, 500 + (i % 8) * 25, (i >> 3) * 25 - 50, 1); g.run(250); return g.st; };
    const gp = guard(':party'), gf = guard(':ffa');
    check('#249 Party: a big player farming past a small teammate never eats it (FFA, unchanged, ignores own players: ' + gf.unintended + ' eaten there)',
        gp.unintended === 0 && gp.deaths === 0, JSON.stringify(gp));

    /* clean stop: a feeder leaves, the carrier leaves, autoplay off, the carrier in danger */
    const three = (): ReturnType<typeof arena> => arena(':party', [{ x: -550, y: 0, m: 700 }, { x: 550, y: 0, m: 500 }, { x: 0, y: 900, m: 500 }]);
    let a3 = three();
    const inFeed = a3.until(() => a3.party().phase === 1, 400);
    /* the feeder of the coordinator's plan is its supporter (one transfer plan, #249 coordination) */
    const s3 = a3.party().supporter;
    const feeder = a3.units.find((u) => u.number === s3)!;
    feeder.active = false;
    a3.step();
    /* (a copy: _apParty is the live state, the run below may plan again after the settle time) */
    const afterLeave = (({ phase, carrier, cycle, sig }) => ({ phase, carrier, cycle, sig }))(a3.party());
    const quiet = a3.units.filter((u) => u.active).every((u) => !u.sent.includes('act 21'));
    a3.run(25);
    check('#249 Party: a feeder leaves (closed) during the feed: the cycle stops at once (on their own, no carrier, same turn), no feed goes out',
        inFeed && afterLeave.phase === 0 && afterLeave.carrier === -1 && afterLeave.cycle === 0 && quiet,
        JSON.stringify({ inFeed, afterLeave, quiet }));
    a3 = three();
    a3.until(() => a3.party().phase === 1, 400);
    a3.units.find((u) => u.number === a3.party().carrier)!.player = false;
    a3.step();
    check('#249 Party: the carrier leaves (dead): the cycle stops', a3.party().phase === 0 && a3.party().carrier === -1, JSON.stringify(a3.party()));
    a3 = three();
    a3.until(() => a3.party().phase === 1, 400);
    a3.w.run('window.autoPlay = false;');
    a3.observe();
    const offTicks = a3.units.map((u) => { u._lmWorldAt++; return a3.unitTick(u); });
    a3.w.run('window.autoPlay = true;');
    a3.step();
    check('#249 Party: autoplay off (manual control) stops every player at once; on again starts clean (on their own, cycle 0)',
        offTicks.every((r) => r === false) && a3.party().phase === 0 && a3.party().cycle === 0, JSON.stringify({ offTicks, party: a3.party() }));
    a3 = three();
    a3.until(() => a3.party().phase === 1, 400);
    const cd = a3.party().carrier, cc = a3.party().cycle, cu = a3.units.find((u) => u.number === cd)!, cb = cu.p.cells[0]!;
    const enemy = PS.newPlayer(a3.sim, { name: 'E' });
    PS.addCell(a3.sim, PS.K_PLAYER, enemy, cb.x + cb.r + 300, cb.y, cb.m * 3);
    enemy.mx = cb.x + cb.r + 300; enemy.my = cb.y;
    a3.step();
    check('#249 Party: the carrier in danger flees and ends the cycle (the next member carries next)',
        a3.party().phase === 3 && a3.party().cycle === cc + 1 && cu.sent.includes('aim') && !cu.sent.includes('act 21'), JSON.stringify(a3.party()));

    /* the main player (P1) is a member too: as the carrier it holds, P2 feeds it; FFA as before */
    const p1 = (mode: string, stub?: boolean): string => {
        const w = world([own(1000, 0, 500)], []);
        Object.assign(w.LM, { gameMode: mode, serverType: 'private', socket: { _lmPractice: true } });
        if (stub) w.run('_apPartyTeam = function () { _apPartyClear(); return 0; };');
        const u = { number: 2, player: true, active: true, isFreeSpectate: false, connectionGeneration: 1, slotEpoch: 1, _lmLife: 1, _lmWorldAt: 1, socket: { _lmPractice: true }, own: [own(1600, 0, 450)], log: w.log,
            getOwnPlayerCells() { return this.own; }, transformReady: () => true, _lmCentreOk: () => true, _lmAimHeld: () => false, _lmOwnsId: () => true,
            convertX: (x: number) => x + 1000, convertY: (y: number) => y + 1000,
            sendPosition(x: number, y: number) { w.log.push('u2 aim ' + x + ',' + y); return true; }, sendAction(a: number) { w.log.push('u2 act ' + a); return true; } };
        u.own.forEach((c) => { c.spectator = 2; c.isPlayerCellMulti = true; });
        w.ctx['spects'] = [u];
        w.ctx['_u2'] = u;
        w.ctx['lmObsOfSource'] = () => new Set(u.own.concat([cell(1000, 0, 500, 'Me', { spectator: 2 })]));
        w.run('window.autoPlay = true;');
        const r: string[] = [w.calc()];
        w.log.length = 0; w.run('lmApUnitTick(_u2)'); r.push(w.log.join('; '));
        w.clock.t += 280; u._lmWorldAt++;
        r.push(w.calc());
        w.log.length = 0; w.run('lmApUnitTick(_u2)'); r.push(w.log.join('; '));
        return r.join(' | ');
    };
    const pp = p1(':party'), pf = p1(':ffa'), pfs = p1(':ffa', true);
    check('#249 Party: P1 is the first carrier and holds (its own place), P2 feeds it (aim at P1 and eject); in FFA both play as without the Party code',
        /aim 1000,0/.test(pp) && /u2 act (17|21)/.test(pp) && pf === pfs && !/act 21/.test(pf), pp + ' || ' + pf + ' || ' + pfs);

    /* #249 coordination: direct phase tests on the same roster/owned-cell observations. These
     * isolate the transition contract from pathfinding and the Practice physics. */
    {
        const a = arena(':party', [
            { x: 0, y: 0, m: 1000 }, { x: 900, y: 0, m: 600 }, { x: 0, y: -900, m: 200 },
            { x: 2900, y: 0, m: 500 }, { x: 0, y: 1300, m: 500 }, { x: -900, y: 0, m: 450 }
        ], { food: 0 });
        const sample = (unsafe = -1): void => {
            a.observe();
            a.w.ctx['_unsafeSlot'] = unsafe;
            a.w.run('for (var u of spects) { _apPartyTeam(u); if (_apTeamN >= 2) _apPartyRole(performance.now(), u.number === _unsafeSlot); _apPartyClear(); }');
        };
        sample(7);
        a.w.clock.t += 280; sample(7);
        const first = a.party(), roleSet = Object.values(first.roles).sort().join(',');
        check('#249 coordination: all six dynamic responsibilities; strongest ready carrier, nearest ready supporter',
            first.phase === 1 && first.carrier === 2 && first.supporter === 3 &&
            roleSet === 'carrier,farmer,recovering,reserve,scout,supporter', JSON.stringify(first.roles));
        /* No receipt, no split, even after the safety timeout. */
        a.w.clock.t += 8001; sample(7);
        check('#249 coordination: timeout cancels the plan, never starts a split', a.party().phase !== 2 && a.party().sent === 0);
        const b = three();
        /* (each member's role on its own view: _apOthers is what its decision read) */
        const tick = (): void => {
            b.observe();
            b.w.run('for (var u of spects) { _apPartyTeam(u); _apOthers.length = 0; u.seen.forEach(function (x) { if (!x.isFood) _apOthers.push(x); });' +
                ' if (_apTeamN >= 2) _apPartyRole(performance.now(), false); _apPartyClear(); } _apOthers.length = 0;');
        };
        const mass = (u: PUnit, value: number): void => { const c = u.p.cells[0]!; c.m = value; c.r = Math.sqrt(value * 100); };
        tick(); b.w.clock.t += 280; tick();
        const carrier = b.party().carrier, donor = b.party().supporter;
        const c = b.units.find(u => u.number === carrier)!, d = b.units.find(u => u.number === donor)!;
        b.w.ctx['_donorSlot'] = donor;
        b.w.run('_apPartyTeam(spects.find(u => u.number === _donorSlot)); _apPartySent(false, performance.now()); _apPartyClear()');
        tick();
        check('#249 coordination: same snapshot after successful send does not release donor recharge', !!b.party().recharge[donor]);
        /* AP249-F03: the carrier gains 50 (pellets) and the supporter loses 54, but nothing reached the
         * carrier in its own view: no transfer, no split (the observed gain alone let it split before) */
        mass(c, c.p.cells[0]!.m + 50); mass(d, d.p.cells[0]!.m - 54);
        b.w.clock.t += 40; tick();
        check('AP249-F03 a gain of the carrier and a loss of the supporter without anything seen reaching the carrier: no transfer, no split',
            b.party().phase === 1 && (b.w.run('_apParty.recv') as number) === 0, JSON.stringify({ phase: b.party().phase }));
        /* three blobs (42) touch the carrier in its view, then are gone at its next decision (eaten there) */
        const cc0 = c.p.cells[0]!;
        const bl = [0, 1, 2].map((k) => PS.addCell(b.sim, PS.K_EJECT, null, cc0.x + cc0.r * 0.9 * Math.cos(k), cc0.y + cc0.r * 0.9 * Math.sin(k), 14));
        b.w.clock.t += 40; tick();
        const watched = b.w.run('_apParty.wId.length') as number;
        bl.forEach((x) => { x.dead = true; });
        mass(c, c.p.cells[0]!.m + 42);
        b.w.clock.t += 40; tick();
        check('#249 coordination: what reached the carrier, the supporter\'s loss and the carrier\'s gain permit the split phase; no elapsed-time-only trigger',
            watched === 3 && b.party().phase === 2 && b.party().carrier === carrier && b.party().recharge[donor]?.dropped === true, JSON.stringify({ watched, phase: b.party().phase }));
        b.w.run('_apParty.split = true'); b.w.clock.t += 40; tick();
        const other = b.units.find(u => u.number !== carrier && u.number !== donor)!;
        mass(other, 2000);
        b.w.clock.t += 1100; tick(); b.w.clock.t += 280; tick();
        check('#249 coordination: larger healthy member does not rotate a viable carrier; spent donor stays out',
            b.party().carrier === carrier && b.party().supporter !== donor && !!b.party().recharge[donor]);
        const beforeSig = b.party().sig;
        other.slotEpoch++;
        b.w.clock.t += 40; tick();
        check('#249 coordination: slot reuse with unchanged number invalidates all old roles, samples and transfer state',
            b.party().sig !== beforeSig && b.party().phase === 0 && b.party().carrier === -1 && !Object.keys(b.party().recharge).length);
        const sig2 = b.party().sig; other.connectionGeneration++;
        b.w.clock.t += 40; tick();
        check('#249 coordination: same-slot reconnect starts a new plan', b.party().sig !== sig2 && b.party().phase === 0);
        const sig3 = b.party().sig; other._lmLife++;
        b.w.clock.t += 40; tick();
        check('#249 coordination: same-slot respawn starts a new plan', b.party().sig !== sig3 && b.party().phase === 0);
        b.w.run('window.autoPlay = false;');
        check('#249 coordination: global OFF synchronously clears state even without another decision',
            b.party().sig === '' && b.party().carrier === -1 && !Object.keys(b.party().roles).length);
        const far = arena(':party', [{ x: -2500, y: 0, m: 700 }, { x: 2500, y: 0, m: 500 }], { food: 0 });
        const sampleFar = (): void => { far.observe(); far.w.run('for (var u of spects) { _apPartyTeam(u); _apPartyRole(performance.now(), false); _apPartyClear(); }'); };
        sampleFar(); far.w.clock.t += 60000; sampleFar();
        check('#249 coordination: no elapsed-time-only feed when teammates are distant', far.party().phase === 0 && far.party().supporter === -1);
        far.units[1]!.socket = {};
        sampleFar();
        check('#249 coordination: a non-Practice unit is not admitted by a local main socket', far.party().sig === '');
    }

    /* 15 players (P2-P16) of 16 cells each: one decision's team is bounded by the players you started */
    {
        const big = arena(':party', Array.from({ length: 15 }, (_, i) => ({ x: -5000 + i * 700, y: 2000, m: 3200 })), { food: 2000 });
        big.units.forEach((u) => { const c0 = u.p.cells[0]!; c0.m = 200; c0.r = Math.sqrt(20000); for (let k = 1; k < 16; k++) PS.addCell(big.sim, PS.K_PLAYER, u.p, c0.x + (k % 4) * 30, c0.y + (k >> 2) * 30, 200); });
        big.observe();
        const tm = big.w.run('_apPartyTeam(spects[0]); var n = _apTmC.length; _apPartyClear(); n') as number;
        big.run(25);
        /* AP249-F12: the team a decision reads is the bound (a count); its wall-clock time is printed, not a pass condition */
        check('#249 Party: 15 players of 16 cells: a decision reads 14 x 16 teammate cells, nothing kept after it',
            tm === 14 * 16 && (big.w.run('_apTmC.length') as number) === 0, 'teammate cells ' + tm);
        console.log('#249 Party, 15 players of 16 cells (wall clock, measured, not a pass condition): max ' + big.st.maxMs.toFixed(2) + ' ms over ' + big.st.decisions + ' decisions');
    }

    /* #249 movement: the supporter's way to its place by the carrier keeps every cell of yours off every
     * teammate cell and off the viruses that pop you; a fragmented carrier gets no feed */
    {
        const a = arena(':party', [{ x: 0, y: 0, m: 600 }, { x: 1200, y: 0, m: 500 }, { x: -1200, y: 0, m: 500 }], { food: 0 });
        const setup = '_apPartyTeam(spects[1]); _apMine = spects[1].own; _apOthers.length = 0; spects[1].seen.forEach(function (x) { if (!x.isFood) _apOthers.push(x); });';
        const done = '_apPartyClear(); _apMine = []; _apOthers.length = 0;';
        a.observe(); a.w.run(setup);
        const out = a.w.run('_apPartyRouteClear(1800, 0)'), through = a.w.run('_apPartyRouteClear(-1800, 0)');
        a.w.run(done);
        PS.addCell(a.sim, PS.K_VIRUS, null, 1700, 0, 100);
        a.observe(); a.w.run(setup);
        const virus = a.w.run('_apPartyRouteClear(1800, 0)'), away = a.w.run('_apPartyRouteClear(1200, 700)');
        a.w.run(done);
        check('#249 movement: a route past a teammate\'s cell or past a virus that pops you is refused, a clear one goes',
            out === true && through === false && virus === false && away === true, JSON.stringify({ out, through, virus, away }));
    }
    {
        const a = three();
        const fed = a.until(() => a.party().phase === 1 && a.party().sent > 0, 800);
        const car = a.units.find((u) => u.number === a.party().carrier)!, sup = a.units.find((u) => u.number === a.party().supporter)!;
        const c0 = car.p.cells[0]!, half = c0.m / 2;
        c0.m = half; c0.r = Math.sqrt(half * 100);
        PS.addCell(a.sim, PS.K_PLAYER, car.p, c0.x, c0.y + c0.r * 2 + 40, half);
        /* (feeds of the plan's supporter to this carrier while the carrier is in pieces) */
        let acts = 0;
        for (let i = 0; i < 25; i++) {
            const pr = a.party(), split = pr.carrier === car.number && pr.supporter === sup.number && car.p.cells.filter((c) => !c.dead).length > 1;
            a.step();
            if (split && sup.sent.some((s) => s === 'act 21' || s === 'act 17')) acts++;
        }
        check('#249 movement: a fragmented carrier gets no feed: its supporter plays on its own (no piece of it to run into)',
            fed && acts === 0 && a.st.unintended === 0, JSON.stringify({ fed, acts, unintended: a.st.unintended }));
    }
    /* the real decision loop in the Practice physics: a fragmented member, a virus, 2 to 10 players */
    for (const n of [2, 3, 6, 10]) {
        const a = arena(':party', Array.from({ length: n }, (_, i) => ({ x: i === 0 ? 0 : Math.round(1500 * Math.cos((i - 1) * 2 * Math.PI / Math.max(1, n - 1))),
            y: i === 0 ? 0 : Math.round(1500 * Math.sin((i - 1) * 2 * Math.PI / Math.max(1, n - 1))), m: 500 })), { food: 0, viruses: [[700, 400]] });
        const u1 = a.units[1]!, c1 = u1.p.cells[0]!;
        c1.m = 250; c1.r = Math.sqrt(25000);
        PS.addCell(a.sim, PS.K_PLAYER, u1.p, c1.x, c1.y + 300, 250);
        a.run(150);
        const inside = a.units.every((u) => u.p.cells.every((c) => c.dead || (Number.isFinite(c.x + c.y) && Math.abs(c.x) <= a.sim.half && Math.abs(c.y) <= a.sim.half)));
        const last = a.units[n - 1]!;
        last.active = false; last._lmWorldAt++;
        const retired = !a.unitTick(last);
        a.w.run('window.autoPlay = false;');
        const off = a.units.every((u) => { u._lmWorldAt++; return !a.unitTick(u); });
        check('#249 movement: ' + n + ' players (a fragmented one, a virus), 6 s: all inside the map, nobody died, no teammate eaten; a retired one is not driven; off stops all',
            inside && a.st.deaths === 0 && a.st.unintended === 0 && retired && off && a.accounted(), JSON.stringify({ inside, deaths: a.st.deaths, unintended: a.st.unintended, retired, off }));
    }

    /* the 2-player run above found it: a carrier's cyclic split toward the map's middle while it sat there
     * had no direction (the server threw the half one way, onto its teammate) */
    {
        const w = world([own(0, 0, 800)], []);
        w.run('_apMine = legendmod.playerCells; _apOthers.length = 0;');
        const none = w.run('_apSplitSafe({ x: 0, y: 0 }, 1)'), dir = w.run('_apSplitSafe({ x: 900, y: 0 }, 1)');
        w.run('_apMine = [];');
        check('#249 a split aimed at the cell\'s own centre (no direction: the server picks one) is refused; with a direction it is judged as before',
            none === false && dir === true, JSON.stringify({ none, dir }));
    }

    /* AP249-F05 (LM-R01): the units' decisions of one 40 ms window stay within _AP_UNIT_BUDGET_MS, every
     * unit gets its turn. Deterministic: each decision costs a fixed time on the test clock */
    {
        const bud = (n: number, cost: number, rounds: number) => {
            const a = arena(':party', Array.from({ length: n }, (_, i) => ({ x: -2400 + (i % 9) * 600, y: -2400 + Math.floor(i / 9) * 700, m: 300 })), { food: 100 });
            const per: number[] = [], when = new Map<number, number[]>();
            let r = 0;
            a.w.ctx['_tCost'] = (slot: number): void => { a.w.clock.t += cost; per[r] = (per[r] || 0) + 1; (when.get(slot) || when.set(slot, []).get(slot)!).push(r); };
            a.w.run('var _apDecide0 = _apDecide; _apDecide = function (u, st, m, g, l, f, c) { _apDecide0(u, st, m, g, l, f, c); _tCost(u ? u.number : 1); };');
            a.observe();
            for (r = 0; r < rounds; r++) {
                a.units.forEach((u) => { u._lmWorldAt++; a.unitTick(u); });
                a.w.clock.t += 40;
            }
            return { a, per, when };
        };
        const big = bud(53, 2, 60), K = 4, S = Math.ceil(53 / K);
        /* (AP249-F08: the 53 new lives come in over their first windows, at most twice the budget each; the steady turn is
         * measured from the window after the last of them first decided) */
        const st0 = Math.max(...big.a.units.map((u) => Math.min(...(big.when.get(u.number) || [0])))) + 1;
        const after = big.per.slice(st0), gaps: number[] = [];
        big.when.forEach((rs) => rs.forEach((x, i) => { if (i && rs[i - 1]! >= st0) gaps.push(x - rs[i - 1]!); }));
        const each = big.a.units.every((u) => (big.when.get(u.number) || []).filter((x) => x >= st0).length >= 3);
        check('AP249-F05 53 units of 2 ms each: at most ' + K + ' decisions (8 ms) per 40 ms window, each unit in turn every ' + (S - 1) + ' or ' + S + ' windows (none twice before the others)',
            Math.max(...after.map((v) => v || 0)) <= K && each && Math.min(...gaps) >= S - 1 && Math.max(...gaps) <= S,
            JSON.stringify({ perWindow: after.slice(0, 20), gapMin: Math.min(...gaps), gapMax: Math.max(...gaps), each }));
        const small = bud(6, 1, 12);
        check('AP249-F05 6 units of 1 ms each fit the budget: every unit decides at every world update, as before',
            small.per.every((v) => v === 6), JSON.stringify(small.per));
        /* a switch-on of all 53 (off, then on) is bounded too: they come in turn */
        const total = (): number => [...big.when.values()].reduce((s2, v) => s2 + v.length, 0);
        big.a.w.run('window.autoPlay = false; window.autoPlay = true;');
        big.a.w.clock.t += 40;
        const n0 = total();
        big.a.units.forEach((u) => { u._lmWorldAt++; big.a.unitTick(u); });
        const onWin = total() - n0;
        check('AP249-F05 autoplay switched on with 53 units: the first window takes at most ' + K + ' decisions (the others keep their aim until their turn)',
            onWin >= 1 && onWin <= K, String(onWin));
        big.a.w.clock.t += 40;
        /* a fresh life decides at once, even in a full window; off still stops every unit at once */
        const u9 = big.a.units[9]!;
        u9._lmLife++;
        for (let i = 0; i < 6; i++) { big.a.units[i]!._lmWorldAt++; big.a.unitTick(big.a.units[i]!); }
        const before = (big.when.get(u9.number) || []).length;
        u9._lmWorldAt++; big.a.unitTick(u9);
        const fresh = (big.when.get(u9.number) || []).length === before + 1;
        big.a.w.run('window.autoPlay = false;');
        const off = big.a.units.every((u) => { u._lmWorldAt++; return !big.a.unitTick(u); });
        check('AP249-F05 a new life decides at once in a full window; autoplay off stops all 53 at once', fresh && off, JSON.stringify({ fresh, off }));
        /* AP249-F08 (review 7715941293): a unit's whole entry is counted (the collection of its view too, not only the
         * decision), and a burst of new lives is bounded too (_AP_UNIT_FRESH_MS, twice the budget): 53 units starting
         * together come in over the next windows in slot order, each once, none left out */
        {
            const fx = bud(8, 1, 0);
            const obsF = fx.a.w.ctx['lmObsOfSource'] as (n: number) => Set<TCell> | null;
            fx.a.w.ctx['lmObsOfSource'] = (n: number): Set<TCell> | null => { fx.a.w.clock.t += 3; return obsF(n); };
            fx.a.w.clock.t += 40;
            const t0 = fx.a.w.clock.t;
            fx.a.units.forEach((u) => { u._lmWorldAt++; fx.a.unitTick(u); });
            const elapsed = fx.a.w.clock.t - t0, spent = Number(fx.a.w.run('_apWinSpent')), admitted = fx.per[0] || 0;
            const burst = bud(53, 2, 16);
            const firstSeen = burst.a.units.map((u) => Math.min(...(burst.when.get(u.number) || [99])));
            check('AP249-F08 a unit\'s time is its whole entry (3 ms collecting its view + 1 ms deciding: the window records what it took) and new lives stop at twice the budget (4 of 8 in the first window); 53 new lives at 2 ms: at most 8 decisions (16 ms) in any window, each life\'s first decision within 13 windows (at least 4 new lives a window beside the 8 ms of the others)',
                admitted === 4 && Math.abs(spent - elapsed) < 1e-9 && elapsed === 16 && Math.max(...burst.per.map((v) => v || 0)) <= 8 && Math.max(...firstSeen) <= 12 && firstSeen.every((x) => x >= 0),
                JSON.stringify({ admitted, spent, elapsed, burst: burst.per.slice(0, 16), lastFirst: Math.max(...firstSeen) }));
        }
        /* AP249-F09: a throw while a unit's view is collected (after a pellet was taken) leaves no reference in the
         * scratch lists, releases the deciding unit, counts the time spent, and the error still reaches the caller */
        {
            const fx = bud(2, 1, 1);
            const food = { id: 1, x: 0, y: 0, size: 5, isFood: true } as unknown as TCell;
            fx.a.w.ctx['lmObsOfSource'] = (): unknown => ({ forEach(cb: (c: TCell) => void): void { cb(food); fx.a.w.clock.t += 2; throw new Error('collect'); } });
            fx.a.w.clock.t += 40;
            const u0 = fx.a.units[0]!;
            u0._lmLife++; u0._lmWorldAt++;
            let thrown = '';
            try { fx.a.unitTick(u0); } catch (e) { thrown = String((e as Error).message); }
            const after = { thrown, food: fx.a.w.run('_apUFood.length'), cells: fx.a.w.run('_apUCells.length'), u: fx.a.w.run('_apU'), spent: fx.a.w.run('_apWinSpent') };
            check('AP249-F09 a throw in the collection: the error reaches the caller, the scratch lists are empty, no unit is left deciding and the time is counted',
                after.thrown === 'collect' && after.food === 0 && after.cells === 0 && after.u === null && after.spent === 2, JSON.stringify(after));
        }

    }
    /* a decision that overran the budget (a dense view) is not followed at once by another: the first decision of
     * a window is always admitted, so without the cool-down a 30 ms decision would hold every window. Deterministic
     * clock: 3 units, every decision 30 ms, 20 rounds of 40 ms; the time spent deciding stays a quarter of the span */
    {
        const run = (budget: string): { spent: number; span: number; n: number } => {
            const a = arena(':party', [0, 1, 2].map((i) => ({ x: -600 + i * 600, y: 0, m: 300 })), { food: 100 });
            let n = 0;
            a.w.ctx['_tCost'] = (): void => { a.w.clock.t += 30; n++; };
            a.w.run('var _apDecide0 = _apDecide; _apDecide = function (u, st, m, g, l, f, c) { _apDecide0(u, st, m, g, l, f, c); _tCost(); };');
            a.w.run('_AP_UNIT_BUDGET_MS = ' + budget + ';');
            a.observe();
            const t0 = a.w.clock.t;
            for (let r = 0; r < 20; r++) { a.units.forEach((u) => { u._lmWorldAt++; a.unitTick(u); }); a.w.clock.t += 40; }
            return { spent: n * 30, span: a.w.clock.t - t0, n };
        };
        const on = run('8'), off = run('Infinity');
        check('a slow decision (30 ms, over the 8 ms budget) is followed by a wait: decisions take at most a third of the time (budget off: they take all of it)',
            on.spent / on.span <= 1 / 3 && on.n >= 3 && off.n === 20 && off.spent / off.span > 0.4, JSON.stringify({ on, off }));
    }
    /* AP249-F05: offline aggregate measurement (printed, not a pass mark: wall clock on a shared machine).
     * P2-P(n+1) units in :party, 4 pieces each, every unit sees the others, 150 pellets; every unit's
     * entry in slot order as one net tick runs them. Without the bound (the budget off): the time of one
     * whole round; with it: the decisions' time per 40 ms window and how often each unit decides. In a
     * vm (its globals are slower than a page's), not a browser frame budget */
    {
        const { performance: perf } = require('perf_hooks') as { performance: { now(): number } };
        const q = (v: number[], p: number): number => { if (!v.length) return 0; const s = v.slice().sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))]!.toFixed(2); };
        const rows: string[] = [];
        for (const n of [2, 3, 6, 10, 15, 30, 53]) {
            const make = () => {
                const a = arena(':party', Array.from({ length: n }, (_, i) => ({ x: -2200 + (i % 9) * 500, y: -2200 + Math.floor(i / 9) * 700, m: 200 })), { food: 150 });
                a.units.forEach((u) => { const c = u.p.cells[0]!; for (let k = 1; k < 4; k++) PS.addCell(a.sim, PS.K_PLAYER, u.p, c.x + (k % 2) * 130, c.y + Math.floor(k / 2) * 130, 100); });
                a.observe();
                a.w.ctx['performance'] = { now: () => perf.now() };
                return a;
            };
            const base = make();
            base.w.run('_AP_UNIT_BUDGET_MS = Infinity;');
            const round: number[] = [];
            for (let r = 0; r < 6; r++) {
                const t = perf.now();
                base.units.forEach((u) => { u._lmWorldAt++; base.unitTick(u); });
                if (r) round.push(perf.now() - t);
            }
            const heap0 = process.memoryUsage().heapUsed;
            const b = make(), win = new Map<number, number>(), cnt = new Map<number, number>(), times = new Map<number, number>();
            b.w.ctx['_tWin'] = (ms: number, slot: number): void => { const k = b.w.run('_apWin') as number; win.set(k, (win.get(k) || 0) + ms); cnt.set(k, (cnt.get(k) || 0) + 1); times.set(slot, (times.get(slot) || 0) + 1); };
            b.w.run('var _apDecide1 = _apDecide; _apDecide = function (u, st, m, g, l, f, c) { var t = performance.now(); _apDecide1(u, st, m, g, l, f, c); _tWin(performance.now() - t, u ? u.number : 1); };');
            /* the first decision of each new socket (at once, unbounded: their first aim), then autoplay
             * off and on (a switch-on of all units: bounded) and 12 windows of 40 ms, one world update
             * per unit in each (as the server's ticks), the rest of the window idle */
            b.units.forEach((u) => { u._lmWorldAt++; b.unitTick(u); });
            const first = [...win.values()].reduce((s2, v) => s2 + v, 0);
            win.clear(); cnt.clear(); times.clear();
            b.w.run('window.autoPlay = false; window.autoPlay = true;');
            const t0 = perf.now();
            for (let k = 0; k < 12; k++) {
                const ws0 = perf.now();
                b.units.forEach((u) => { u._lmWorldAt++; b.unitTick(u); });
                while (perf.now() - ws0 < 40) { /* the rest of the window */ }
            }
            const span = perf.now() - t0, ws = [...win.keys()].sort((x, y) => x - y);
            const wMs = ws.map((k) => win.get(k)!), wN = ws.map((k) => cnt.get(k)!);
            const K = b.w.run('_apWinK') as number, cost = b.w.run('_apUnitCost') as number;
            b.w.run('window.autoPlay = false;');
            const clean = (b.w.run('_apTmC.length === 0 && _apTeamN === 0') as boolean) && (base.w.run('_apTmC.length === 0') as boolean);
            const perUnit = b.units.map((u) => (times.get(u.number) || 0) * 1000 / span);
            rows.push(JSON.stringify({ n, round: { p50: q(round, 0.5), max: q(round, 1) }, firstAimsMs: +first.toFixed(1), bounded: { windowMs: { p50: q(wMs, 0.5), p95: q(wMs, 0.95), max: q(wMs, 1) },
                perWindow: q(wN, 0.5), K: Number.isFinite(K) ? K : 'all', costMs: +cost.toFixed(2), decisionsPerUnitPerS: { min: q(perUnit, 0), p50: q(perUnit, 0.5) } },
                heapDeltaKB: Math.round((process.memoryUsage().heapUsed - heap0) / 1024), clean }));
        }
        rows.forEach((r) => console.log('#249 F05 aggregate ' + r));
    }

    /* the physics the cycle relies on (simulator values, not verified live constants): a split-feed passes
     * the half whole, an eject gives 14 for 18, teammates under 1.25 times each other never eat each other */
    {
        const sim = PS.createWorld({ exercise: 'free', mapSize: 6000, seed: 3 }, { bare: true });
        const a = PS.newPlayer(sim, { name: 'A' }), b = PS.newPlayer(sim, { name: 'B' });
        PS.addCell(sim, PS.K_PLAYER, a, 0, 0, 1000); a.mx = 0; a.my = 0;
        PS.addCell(sim, PS.K_PLAYER, b, 600, 0, 600); b.mx = 0; b.my = 0;
        const mass = (p: PsPlayer): number => p.cells.filter((c) => !c.dead).reduce((s2, c) => s2 + c.m, 0);
        b.splitQ = 1; PS.step(sim); b.mx = 2000; b.my = 0;
        for (let i = 0; i < 40; i++) PS.step(sim);
        const split = [Math.round(mass(a)), Math.round(mass(b))];
        const e = PS.createWorld({ exercise: 'free', mapSize: 6000, seed: 3 }, { bare: true });
        const f = PS.newPlayer(e, { name: 'F' }), c = PS.newPlayer(e, { name: 'C' });
        PS.addCell(e, PS.K_PLAYER, f, 0, 0, 400); f.mx = 250; f.my = 0;
        PS.addCell(e, PS.K_PLAYER, c, 700, 0, 500); c.mx = 700; c.my = 0;
        for (let i = 0; i < 30; i++) { if (i % 3 === 0) f.ejectQ = 1; PS.step(e); }
        for (let i = 0; i < 30; i++) PS.step(e);
        const ej = [Math.round(mass(f)), Math.round(mass(c))];
        const q = PS.createWorld({ exercise: 'free', mapSize: 6000, seed: 3 }, { bare: true });
        const g = PS.newPlayer(q, { name: 'G' }), h = PS.newPlayer(q, { name: 'H' });
        PS.addCell(q, PS.K_PLAYER, g, 0, 0, 500); g.mx = 0; g.my = 0;
        PS.addCell(q, PS.K_PLAYER, h, 10, 0, 420); h.mx = 10; h.my = 0;
        for (let i = 0; i < 25; i++) PS.step(q);
        check('#249 Party physics (simulator): a split-feed passes the half whole (1000 + 300, 300 kept), 10 ejects give 140 for 180, cells under 1.25 times each other overlap uneaten',
            split[0] === 1300 && split[1] === 300 && ej[0] === 220 && ej[1] === 640 && mass(g) === 500 && mass(h) === 420, JSON.stringify({ split, ej, g: mass(g), h: mass(h) }));
    }
}
console.log(failed ? '\n' + failed + ' FAILED' : '\nall autoplay checks passed');
process.exitCode = failed ? 1 : 0;
