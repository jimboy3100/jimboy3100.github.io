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
}
interface TLm {
    playerCells: TCell[]; cells: TCell[]; food: TCell[]; playerNick: string;
    mapMinX: number; mapMinY: number; mapMaxX: number; mapMaxY: number;
    leaderboard: { nick: string }[]; playerSize: number; playerX: number; playerY: number; play: boolean;
    vector: boolean[][]; vnr: number; serverType: string; _connectSeq: number; _lmLife: number;
    _lmLastCursorAt?: number; _lmLastCursorX?: number; _lmLastCursorY?: number;
    translateX(x: number): number; translateY(y: number): number;
    sendPosition(cell?: TCell | null, t2?: { x?: number; y?: number } | null): false | void;
    sendAction(a: number): boolean; sendSplit(): void; sendEject(): void; _senpaCanSend(): boolean;
}
interface TWorld { LM: TLm; log: string[]; hud: string[]; logs: string[]; clock: { t: number }; calc(): string; run(code: string): unknown; }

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
        sendSplit() { log.push('split'); },
        sendEject() { log.push('eject'); },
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
    if (opt.maxPlayerCells !== undefined) ctx.getAgarGameplayCapabilities = () => ({ maxPlayerCells: opt.maxPlayerCells });
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { filename: 'autoplay.js' });
    ctx.legendmod = LM;
    ctx.teammatenicks = opt.mates || [];
    if (opt.units) {
        ctx.spects = opt.units;
        vm.runInContext(ownership, ctx, { filename: 'ownership.js' });
    }
    return {
        LM, log, hud, logs, clock,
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
    const head = '        sendPosition(cell, target2, specialcommand, periodic) {';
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
console.log(failed ? '\n' + failed + ' FAILED' : '\nall autoplay checks passed');
process.exitCode = failed ? 1 : 0;
