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
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/autoplay.js'));
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

interface TCell {
    id: number; x: number; y: number; size: number; mass: number; nick: string; name: string; color: string;
    targetX: number; targetY: number; targetSize: number; targetNick: string;
    isVirus?: boolean; isFood?: boolean; removed?: boolean; isPlayerCell?: boolean; isPlayerCellMulti?: boolean;
    spectator?: number;
}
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
interface TWorld { LM: TLm; log: string[]; hud: string[]; logs: string[]; clock: { t: number }; calc(): string; }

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
        playerCells: ownCells, cells: ownCells.concat(others), food: food || [], playerNick: 'Me',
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
        application: { lastSentClanTag: opt.clanTag || '' }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { filename: 'autoplay.js' });
    ctx.legendmod = LM;
    ctx.teammatenicks = opt.mates || [];
    return {
        LM, log, hud, logs, clock,
        calc() { log.length = 0; vm.runInContext('calcTarget()', ctx); return log.join('; '); }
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
    check('AP-01 prey then danger: the escape aim, no split', w.calc() === 'aim 7000,7000', w.log.join('; '));
    w = world([own(0, 0, 200)], [danger(), prey()]);
    check('AP-01 danger then prey: the escape aim, no chase, no split', w.calc() === 'aim 7000,7000', w.log.join('; '));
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
    check('AP-01 food, teammate, danger and prey in 24 orders: the same escape, no split or eject', seen.size === 1 && seen.has('aim 7000,7000'), [...seen].join(' | '));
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

console.log(failed ? '\n' + failed + ' FAILED' : '\nall autoplay checks passed');
process.exitCode = failed ? 1 : 0;
