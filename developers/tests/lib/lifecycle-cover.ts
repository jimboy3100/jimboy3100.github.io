/* Lifecycle coverage for the Node tests (owner plan "authoritative lifecycle", step 1: observe only).
 * In a vm context that runs the real mb-players.js and spect.js it records every step the code writes
 * to a unit's _lmUnitState (lmMbPlayers.unitSync: spect.js Spect#_lmUnitSync, lmMbRemoveUnit) and to
 * a spectator's _lmTileState (Spect#_lmTileTo), as [from, why, to]. After each scenario step (step())
 * it checks: the written unit state equals the derived one (lmMbPlayers.stateDrift() for the units in
 * spects, and the same test for every unit recorded, also one already out of spects), no illegal unit
 * step (lmMbPlayers.illegalSteps), no illegal tile step (Spect._lmTileIllegal), no invariant broken
 * (lmMbPlayers.checkInvariants()), and (AUTH-2) the roster's status of every unit it shows read from the
 * written state (lmMbStatus(u, true): offline is FAILED / REMOVED) equals the one its flags give
 * (lmMbStatus(u): no socket, no reconnect timer), so a drift of that first authoritative read fails
 * loudly (rosterReads / rosterOffline: how many were compared / offline). AUTH-3: every spectator's
 * written state (_lmTileState) equals the one _lmTileStateNow would write now (Spect#_lmTileSync writes
 * it where its inputs change: socket open / close, a world update, the tile tick; a difference, lag,
 * fails, tileLagSteps / tileLagMax count it); and every read of the written status inside the code
 * (lmSetMbUnit's takes: lmMbStatus(u, true)) equals the flags' at that moment (liveReads / liveOffline).
 * report() gives which rows of lmMbPlayers.unitTable / Spect._lmTileTable were used, which
 * never (dead in these scenes) and the steps no row allows (missing). Nothing the code does changes:
 * the three wrappers call the originals with the same arguments and return what they return.
 * LM_LC_COVER=<file>: every report() is also appended to that file as one JSON line (the aggregate of
 * several suites).
 *   const LC = require('./lib/lifecycle-cover');
 *   const rec = LC.attach(ctx); rec.step('drop', () => ...); rec.problems; LC.summary(rec.report('ingamespect'));
 *   LC.merge(reports) (the per-row sums of several reports) */
'use strict';
import fs = require('fs');
import vm = require('vm');

interface LcUnit {
    number: number;
    player?: boolean;
    _lmUnitState?: number;
    _lmTileState?: unknown;
    _lmTileStateNow?: () => void;
    _lmTileTo?: (next: unknown) => boolean;
}
interface LcMbPlayers {
    unitSync(u: LcUnit | null | undefined, why: string): unknown;
    unitState(u: LcUnit): number;
    stateDrift(): number;
    checkInvariants(): boolean;
    illegalSteps?: number;
    illegalLast?: string;
    stateNames: Record<number, string>;
    invNames: Record<string, string>;
    invFirst: string;
    invUnit: unknown;
    unitTable: [number, string, number][];
}
interface LcSpectCtor {
    _lmTileTable?: [unknown, unknown, unknown][];
    _lmTileIllegal?: number;
    _lmTileIllegalLast?: string;
    _lmTileIs(pattern: unknown, value: unknown): boolean;
    prototype: {
        _lmTileTo?: (next: unknown, why: string) => unknown;
        _lmSpawn?: (kind: unknown) => unknown;
        respawn?: (kind?: unknown) => unknown;
        [key: string]: unknown;
    };
}
interface LcContext extends vm.Context {
    lmMbPlayers: LcMbPlayers;
    spects?: LcUnit[];
    legendmod?: LcUnit;
    lmMbStatus?: (p: LcUnit, written?: boolean) => string;
    lmMbUnits?: (arr: LcUnit[]) => LcUnit[];
}
interface CoverSection {
    rows: [unknown, unknown, unknown, number][];
    missing: Record<string, number>;
    pairs?: Record<string, number>;
}
interface CoverReport {
    tag: string;
    steps: number;
    unit: CoverSection;
    tile: CoverSection & { pairs: Record<string, number> };
    tileLagSteps: number;
    tileLagMax: number;
    rosterReads: number;
    rosterOffline: number;
    liveReads: number;
    liveOffline: number;
    entryReads: number;
    problems: string[];
}

function attach(ctx: LcContext) {
    const R = ctx.lmMbPlayers;
    /* the real Spect (a stand-in without the tile machine, as lib/mbplayers.js has: no tile part) */
    const C0 = vm.runInContext('typeof Spect === "function" ? Spect : null', ctx) as LcSpectCtor | null;
    const C = C0 && Array.isArray(C0._lmTileTable) && typeof C0.prototype._lmTileTo === 'function' ? C0 : null;
    const units = new Set<LcUnit>(), unitSteps = new Map<string, number>(), tileSteps = new Map<string, number>(), problems: string[] = [];
    let lagSteps = 0, lagMax = 0, steps = 0, rosterReads = 0, rosterOffline = 0;
    const bump = (m: Map<string, number>, k: string): void => { m.set(k, (m.get(k) || 0) + 1); };
    const sync0 = R.unitSync;
    R.unitSync = function (this: unknown, u: LcUnit | null | undefined, why: string) {
        const from = u && u._lmUnitState !== undefined ? u._lmUnitState : 0;
        const r = sync0.apply(this, arguments as unknown as [LcUnit | null | undefined, string]);
        if (u && u.player === true) {
            units.add(u);
            if (u._lmUnitState !== from) bump(unitSteps, from + '|' + why + '|' + u._lmUnitState);
        }
        return r;
    };
    const tileTo0 = C && C.prototype._lmTileTo;
    if (tileTo0 && C) {
        C.prototype._lmTileTo = function (this: LcUnit, _next: unknown, why: string) {
            const from = this._lmTileState === undefined ? 'none' : this._lmTileState;
            const r = tileTo0.apply(this, arguments as unknown as [unknown, string]);
            if (r) bump(tileSteps, String(from) + '|' + why + '|' + String(this._lmTileState));
            return r;
        };
    }
    /* the state _lmTileStateNow would write now, without writing it */
    const tileNow = (s: LcUnit): unknown => {
        let st: unknown = null;
        s._lmTileTo = (n: unknown) => { st = n; return false; };
        try { s._lmTileStateNow!(); } finally { delete s._lmTileTo; }
        return st === null ? s._lmTileState : st;
    };
    const name = (n: number | undefined): string => (n !== undefined ? R.stateNames[n] : undefined) || String(n);
    let ill0 = R.illegalSteps || 0, tIll0 = C ? C._lmTileIllegal || 0 : 0, label0 = '', liveReads = 0, liveOffline = 0;
    const status0 = typeof ctx.lmMbStatus === 'function' ? ctx.lmMbStatus : null;
    if (status0) {
        ctx.lmMbStatus = function (this: unknown, p: LcUnit, written?: boolean) {
            const r = status0.apply(this, arguments as unknown as [LcUnit, boolean?]);
            if (written === true && p && p !== ctx.legendmod) {
                const f = status0.call(this, p);
                liveReads++;
                if (r === 'offline') liveOffline++;
                if (f !== r) problems.push((label0 || 'before the first step') + ': unit ' + p.number + ' status read written ' + r + ' (' + name(p._lmUnitState) + '), flags ' + f);
            }
            return r;
        };
    }
    const P = C0 && C0.prototype, entry0: Record<string, (kind?: unknown) => unknown> = {};
    let entryReads = 0;
    for (const m of ['_lmSpawn', 'respawn'] as const) {
        if (!P || typeof P[m] !== 'function') continue;
        const orig = P[m] as (this: LcUnit, kind?: unknown) => unknown;
        entry0[m] = orig;
        P[m] = function (this: LcUnit, kind?: unknown) {
            /* _lmSpawn reads _lmDeadIdle for a socket's own spawns only ('hello', 'login') */
            if (this && this.player === true && this._lmUnitState !== undefined && (m === 'respawn' || kind === 'hello' || kind === 'login')) {
                entryReads++;
                const d = R.unitState(this);
                if (d !== this._lmUnitState) problems.push((label0 || 'before the first step') + ': unit ' + this.number + ' ' + m + '(' + (arguments[0] || '') + ') entered with written ' + name(this._lmUnitState) + ', flags ' + name(d));
            }
            return orig.apply(this, arguments as unknown as [unknown]);
        };
    }
    /* one scenario step: fn, then the four checks; label names it in a problem */
    function step(label: string, fn?: () => void): void {
        steps++;
        label0 = label;
        if (fn) fn();
        const list = ctx.spects || [];
        for (const u of list) if (u && u.player === true) units.add(u);
        const drift: string[] = [];
        for (const u of units) {
            if (u._lmUnitState !== undefined && u._lmUnitState !== R.unitState(u)) drift.push(u.number + ' written ' + name(u._lmUnitState) + ', flags ' + name(R.unitState(u)));
        }
        if (R.stateDrift()) drift.push('stateDrift ' + R.stateDrift());
        if (drift.length) problems.push(label + ': drift ' + drift.join(', '));
        if (status0) {
            const roster: string[] = [], seen = new Set<LcUnit>(units);
            if (typeof ctx.lmMbUnits === 'function') for (const u of ctx.lmMbUnits([])) seen.add(u);
            for (const u of seen) {
                const a = status0(u), b = status0(u, true);
                rosterReads++;
                if (b === 'offline') rosterOffline++;
                if (a !== b) roster.push(u.number + ' flags ' + a + ', written ' + b + ' (' + name(u._lmUnitState) + ')');
            }
            if (roster.length) problems.push(label + ': roster status ' + roster.join(', '));
        }
        const ill = (R.illegalSteps || 0) - ill0;
        if (ill) problems.push(label + ': ' + ill + ' illegal unit step(s), last ' + R.illegalLast);
        ill0 = R.illegalSteps || 0;
        if (C) {
            const t = (C._lmTileIllegal || 0) - tIll0;
            if (t) problems.push(label + ': ' + t + ' illegal tile step(s), last ' + C._lmTileIllegalLast);
            tIll0 = C._lmTileIllegal || 0;
            const lag: string[] = [];
            for (const s of list) {
                if (!s || s.player || typeof s._lmTileStateNow !== 'function') continue;
                const now = tileNow(s);
                if (now !== s._lmTileState) lag.push('spectator ' + s.number + ' written ' + String(s._lmTileState) + ', now ' + String(now));
            }
            if (lag.length) {
                lagSteps++; lagMax = Math.max(lagMax, lag.length);
                problems.push(label + ': tile state lag ' + lag.join(', '));
            }
        }
        if (process.env['LM_LC_TRACE']) console.log('  LC ' + label + ': ' + [...units].map((u) => u.number + ' ' + name(u._lmUnitState)).join(', ') + ' | ' + list.filter((s) => s && !s.player).map((s) => s._lmTileState).join(','));
        const v = R.checkInvariants();
        if (v) problems.push(label + ': invariant ' + R.invNames[R.invFirst] + ' (unit ' + R.invUnit + ')');
    }
    /* the rows used, the rows never used, the steps no row allows */
    function report(tag?: string): CoverReport {
        const T = R.unitTable, A = -1;
        const unit: CoverSection = { rows: T.map((r) => [r[0] === A ? '*' : name(r[0]), r[1], name(r[2]), 0]), missing: {} };
        for (const [k, n] of unitSteps) {
            const [f, why, t] = k.split('|'), from = +f, to = +t;
            let hit = T.findIndex((r) => r[1] === why && r[2] === to && r[0] === from);
            if (hit < 0) hit = T.findIndex((r) => r[1] === why && r[2] === to && r[0] === A);
            if (hit >= 0) unit.rows[hit][3] += n;
            else unit.missing[name(from) + ' -' + why + '-> ' + name(to)] = n;
        }
        const tile: CoverSection & { pairs: Record<string, number> } = { rows: [], missing: {}, pairs: {} };
        if (C && C._lmTileTable) {
            const TT = C._lmTileTable;
            tile.rows = TT.map((r) => [r[0], r[1], r[2], 0]);
            for (const [k, n] of tileSteps) {
                const [from, why, to] = k.split('|');
                tile.pairs[from + ' -' + why + '-> ' + to] = n;
                const hit = TT.findIndex((r) => r[1] === why && C._lmTileIs(r[2], to) && (r[0] === '*' || C._lmTileIs(r[0], from)));
                if (hit >= 0) tile.rows[hit][3] += n;
                else tile.missing[from + ' -' + why + '-> ' + to] = n;
            }
        }
        const out: CoverReport = { tag: tag || '', steps, unit, tile, tileLagSteps: lagSteps, tileLagMax: lagMax, rosterReads, rosterOffline, liveReads, liveOffline, entryReads, problems: problems.slice() };
        if (process.env['LM_LC_COVER']) fs.appendFileSync(process.env['LM_LC_COVER'], JSON.stringify(out) + '\n');
        return out;
    }
    function detach(): void {
        R.unitSync = sync0;
        if (status0) ctx.lmMbStatus = status0;
        if (P) for (const m in entry0) P[m] = entry0[m];
        if (tileTo0 && C) C.prototype._lmTileTo = tileTo0;
    }
    return { step, report, detach, problems, units };
}

/* one line: rows used of each table, steps missing from them */
function summary(rep: CoverReport): string {
    const used = (t: CoverSection): string => t.rows.filter((r) => r[3] > 0).length + '/' + t.rows.length;
    return 'unit rows ' + used(rep.unit) + ', tile rows ' + used(rep.tile) + ', missing ' +
        (Object.keys(rep.unit.missing).concat(Object.keys(rep.tile.missing)).join('; ') || 'none') + ', tile lag steps ' + rep.tileLagSteps + '/' + rep.steps +
        ', roster status written vs flags ' + (rep.rosterReads || 0) + ' reads (offline ' + (rep.rosterOffline || 0) + ')' +
        ', live written status reads (takes) ' + (rep.liveReads || 0) + ' (offline ' + (rep.liveOffline || 0) + ')' +
        ', _lmSpawn / respawn entered with the state written ' + (rep.entryReads || 0);
}

/* the per-row sums of several reports (rows by their index: one table version) */
function merge(reps: readonly CoverReport[]): CoverReport {
    const out = JSON.parse(JSON.stringify(reps[0])) as CoverReport;
    out.tag = reps.map((r) => r.tag).join('+');
    for (const r of reps.slice(1)) {
        out.steps += r.steps;
        for (const k of ['unit', 'tile'] as const) {
            r[k].rows.forEach((row, i) => { if (out[k].rows[i]) out[k].rows[i][3] += row[3]; });
            for (const m in r[k].missing) out[k].missing[m] = (out[k].missing[m] || 0) + r[k].missing[m];
        }
        for (const p in r.tile.pairs) out.tile.pairs[p] = (out.tile.pairs[p] || 0) + r.tile.pairs[p];
        out.tileLagSteps += r.tileLagSteps;
        out.tileLagMax = Math.max(out.tileLagMax, r.tileLagMax);
        out.rosterReads += r.rosterReads; out.rosterOffline += r.rosterOffline;
        out.liveReads = (out.liveReads || 0) + (r.liveReads || 0); out.liveOffline = (out.liveOffline || 0) + (r.liveOffline || 0);
        out.entryReads = (out.entryReads || 0) + (r.entryReads || 0);
        out.problems = out.problems.concat(r.problems);
    }
    return out;
}

const made: { c: LcContext; at: string }[] = [];
let watched = false;
function watch(): void {
    if (watched) return;
    watched = true;
    const cc0 = vm.createContext;
    vm.createContext = function (this: unknown) {
        const r = cc0.apply(this, arguments as unknown as [vm.Context?]) as LcContext;
        /* where the suite made it (file:line), named in a failure */
        const at = (String(new Error().stack).split('\n').slice(2).find((l) => !/[\\/]lib[\\/]/.test(l)) || '').replace(/^.*[\\/]/, '').replace(/\)$/, '');
        made.push({ c: r, at });
        return r;
    };
}
function end(): { contexts: number; illegal: number; drift: number; last: string } {
    const out = { contexts: 0, illegal: 0, drift: 0, last: '' };
    for (const m of made) {
        const c = m.c, R = c && c.lmMbPlayers;
        if (!R || typeof R.stateDrift !== 'function') continue;
        out.contexts++;
        out.illegal += R.illegalSteps || 0;
        if (R.illegalSteps && R.illegalLast) out.last += ' | ' + R.illegalLast + ' (' + m.at + ')';
        const d = R.stateDrift();
        if (!d) continue;
        out.drift += d;
        for (const u of c.spects || []) {
            if (u && u.player === true && u._lmUnitState !== undefined && u._lmUnitState !== R.unitState(u)) out.last += ' | drift (' + m.at + '): unit ' + u.number + ' written ' + R.stateNames[u._lmUnitState] + ', flags ' + R.stateNames[R.unitState(u)];
        }
    }
    return out;
}
/* a fixture's hand-set flags: the unit written as they give (no lifecycle step) */
function put(R: LcMbPlayers, u: LcUnit | null | undefined): LcUnit | null | undefined {
    if (u && u.player === true) u._lmUnitState = R.unitState(u);
    return u;
}
/* the illegal steps a check made on purpose since n0 (lmMbPlayers.illegalSteps then) taken back */
function forgive(R: LcMbPlayers, n0: number): void {
    R.illegalSteps = n0;
}

const api = { attach, merge, summary, watch, end, put, forgive };
export = api;
