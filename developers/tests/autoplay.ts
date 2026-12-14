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
const mergeDescriptors = 'window._lmMergeDescriptors = function (o, d) { Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)); return o; };';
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
        getOwnPlayerCells(): TCell[]; transformReady(): boolean; _lmCentreOk(): boolean; _lmAimHeld(): boolean; _lmOwnsId(id: number): boolean;
        convertX(x: number): number; convertY(y: number): number; sendPosition(x: number, y: number): boolean; sendAction(a: number): boolean;
    }
    /* a playing unit n: its own cells and what its socket sees (spectator n), its raw frame 1000 off
     * the world's (convertX / Y), its sends in the world's log as "u<n> ..." */
    const unitOf = (w: TWorld, n: number, ownCells: TCell[], seen: TCell[]): TSpect => {
        const u: TSpect = {
            number: n, player: true, active: true, connectionGeneration: 3, _lmLife: 1, _lmWorldAt: 1, isFreeSpectate: false, held: false, own: ownCells, seen,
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
    check('#249 the unit you control: one global switch, autoplay drives it too', tick(w, u) === 'true: u2 aim 4200,1030; u2 act 17', w.log.join('; '));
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
        const crazySym = sourceAst.symbols(iaSrc, 'app-input-actions.js').symbol('crazyDoubleSplit');
        const iaApp = vm.runInContext('({' + crazySym + '})', iaCtx) as { crazyDoubleSplit(): void };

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
console.log(failed ? '\n' + failed + ' FAILED' : '\nall autoplay checks passed');
process.exitCode = failed ? 1 : 0;
