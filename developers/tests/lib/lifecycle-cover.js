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
const fs = require('fs'), vm = require('vm');

function attach(ctx) {
    const R = ctx.lmMbPlayers;
    /* the real Spect (a stand-in without the tile machine, as lib/mbplayers.js has: no tile part) */
    const C0 = vm.runInContext('typeof Spect === "function" ? Spect : null', ctx);
    const C = C0 && Array.isArray(C0._lmTileTable) && typeof C0.prototype._lmTileTo === 'function' ? C0 : null;
    const units = new Set(), unitSteps = new Map(), tileSteps = new Map(), problems = [];
    let lagSteps = 0, lagMax = 0, steps = 0, rosterReads = 0, rosterOffline = 0;
    const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    const sync0 = R.unitSync;
    R.unitSync = function (u, why) {
        const from = u && u._lmUnitState !== undefined ? u._lmUnitState : 0;
        const r = sync0.apply(this, arguments);
        if (u && u.player === true) {
            units.add(u);
            if (u._lmUnitState !== from) bump(unitSteps, from + '|' + why + '|' + u._lmUnitState);
        }
        return r;
    };
    const tileTo0 = C && C.prototype._lmTileTo;
    if (tileTo0) {
        C.prototype._lmTileTo = function (next, why) {
            const from = this._lmTileState === undefined ? 'none' : this._lmTileState;
            const r = tileTo0.apply(this, arguments);
            if (r) bump(tileSteps, from + '|' + why + '|' + this._lmTileState);
            return r;
        };
    }
    /* the state _lmTileStateNow would write now, without writing it */
    const tileNow = (s) => {
        let st = null;
        s._lmTileTo = (n) => { st = n; return false; };
        try { s._lmTileStateNow(); } finally { delete s._lmTileTo; }
        return st === null ? s._lmTileState : st;
    };
    const name = (n) => R.stateNames[n] || String(n);
    let ill0 = R.illegalSteps || 0, tIll0 = C ? C._lmTileIllegal || 0 : 0, label0 = '', liveReads = 0, liveOffline = 0;
    /* AUTH-3: every read of the written status (lmMbStatus(u, true): lmSetMbUnit's takes inside the
     * handlers, the roster) is compared, at that moment, with the one the flags give; a difference
     * is a problem of the step it ran in (liveReads / liveOffline: how many were compared / offline) */
    const status0 = typeof ctx.lmMbStatus === 'function' ? ctx.lmMbStatus : null;
    if (status0) {
        ctx.lmMbStatus = function (p, written) {
            const r = status0.apply(this, arguments);
            if (written === true && p && p !== ctx.legendmod) {
                const f = status0.call(this, p);
                liveReads++;
                if (r === 'offline') liveOffline++;
                if (f !== r) problems.push((label0 || 'before the first step') + ': unit ' + p.number + ' status read written ' + r + ' (' + name(p._lmUnitState) + '), flags ' + f);
            }
            return r;
        };
    }
    /* AUTH-3: the readers of _lmDeadIdle (Spect#_lmSpawn, a socket's hello / login answer; respawn) find
     * the unit's state written already: at their entry the written state equals the derived one
     * (entryReads: how many entries were compared) */
    const P = C0 && C0.prototype, entry0 = {};
    let entryReads = 0;
    for (const m of ['_lmSpawn', 'respawn']) {
        if (!P || typeof P[m] !== 'function') continue;
        entry0[m] = P[m];
        P[m] = function (kind) {
            /* _lmSpawn reads _lmDeadIdle for a socket's own spawns only ('hello', 'login') */
            if (this && this.player === true && this._lmUnitState !== undefined && (m === 'respawn' || kind === 'hello' || kind === 'login')) {
                entryReads++;
                const d = R.unitState(this);
                if (d !== this._lmUnitState) problems.push((label0 || 'before the first step') + ': unit ' + this.number + ' ' + m + '(' + (arguments[0] || '') + ') entered with written ' + name(this._lmUnitState) + ', flags ' + name(d));
            }
            return entry0[m].apply(this, arguments);
        };
    }
    /* one scenario step: fn, then the four checks; label names it in a problem */
    function step(label, fn) {
        steps++;
        label0 = label;
        if (fn) fn();
        const list = ctx.spects || [];
        for (const u of list) if (u && u.player === true) units.add(u);
        const drift = [];
        for (const u of units) {
            if (u._lmUnitState !== undefined && u._lmUnitState !== R.unitState(u)) drift.push(u.number + ' written ' + name(u._lmUnitState) + ', flags ' + name(R.unitState(u)));
        }
        if (R.stateDrift()) drift.push('stateDrift ' + R.stateDrift());
        if (drift.length) problems.push(label + ': drift ' + drift.join(', '));
        /* AUTH-2: the roster's offline from the written state = the one from the flags: the units it
         * shows (lmMbUnits) and every unit recorded (also one removed, or a scene's unit kept out of the slots) */
        if (status0) {
            const roster = [], seen = new Set(units);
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
            const lag = [];
            for (const s of list) {
                if (!s || s.player || typeof s._lmTileStateNow !== 'function') continue;
                const now = tileNow(s);
                if (now !== s._lmTileState) lag.push('spectator ' + s.number + ' written ' + s._lmTileState + ', now ' + now);
            }
            if (lag.length) {
                lagSteps++; lagMax = Math.max(lagMax, lag.length);
                problems.push(label + ': tile state lag ' + lag.join(', '));
            }
        }
        /* LM_LC_TRACE=1: each step's unit and tile states (developer use) */
        if (process.env.LM_LC_TRACE) console.log('  LC ' + label + ': ' + [...units].map((u) => u.number + ' ' + name(u._lmUnitState)).join(', ') + ' | ' + list.filter((s) => s && !s.player).map((s) => s._lmTileState).join(','));
        const v = R.checkInvariants();
        if (v) problems.push(label + ': invariant ' + R.invNames[R.invFirst] + ' (unit ' + R.invUnit + ')');
    }
    /* the rows used, the rows never used, the steps no row allows */
    function report(tag) {
        const T = R.unitTable, A = -1;
        const unit = { rows: T.map((r) => [r[0] === A ? '*' : name(r[0]), r[1], name(r[2]), 0]), missing: {} };
        for (const [k, n] of unitSteps) {
            const [f, why, t] = k.split('|'), from = +f, to = +t;
            let hit = T.findIndex((r) => r[1] === why && r[2] === to && r[0] === from);
            if (hit < 0) hit = T.findIndex((r) => r[1] === why && r[2] === to && r[0] === A);
            if (hit >= 0) unit.rows[hit][3] += n;
            else unit.missing[name(from) + ' -' + why + '-> ' + name(to)] = n;
        }
        const tile = { rows: [], missing: {}, pairs: {} };
        if (C) {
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
        const out = { tag: tag || '', steps, unit, tile, tileLagSteps: lagSteps, tileLagMax: lagMax, rosterReads, rosterOffline, liveReads, liveOffline, entryReads, problems: problems.slice() };
        if (process.env.LM_LC_COVER) fs.appendFileSync(process.env.LM_LC_COVER, JSON.stringify(out) + '\n');
        return out;
    }
    function detach() {
        R.unitSync = sync0;
        if (status0) ctx.lmMbStatus = status0;
        for (const m in entry0) P[m] = entry0[m];
        if (tileTo0) C.prototype._lmTileTo = tileTo0;
    }
    return { step, report, detach, problems, units };
}

/* one line: rows used of each table, steps missing from them */
function summary(rep) {
    const used = (t) => t.rows.filter((r) => r[3] > 0).length + '/' + t.rows.length;
    return 'unit rows ' + used(rep.unit) + ', tile rows ' + used(rep.tile) + ', missing ' +
        (Object.keys(rep.unit.missing).concat(Object.keys(rep.tile.missing)).join('; ') || 'none') + ', tile lag steps ' + rep.tileLagSteps + '/' + rep.steps +
        ', roster status written vs flags ' + (rep.rosterReads || 0) + ' reads (offline ' + (rep.rosterOffline || 0) + ')' +
        ', live written status reads (takes) ' + (rep.liveReads || 0) + ' (offline ' + (rep.liveOffline || 0) + ')' +
        ', _lmSpawn / respawn entered with the state written ' + (rep.entryReads || 0);
}
/* the per-row sums of several reports (rows by their index: one table version) */
function merge(reps) {
    const out = JSON.parse(JSON.stringify(reps[0]));
    out.tag = reps.map((r) => r.tag).join('+');
    for (const r of reps.slice(1)) {
        out.steps += r.steps;
        for (const k of ['unit', 'tile']) {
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

/* Every vm context of a suite (vm.createContext wrapped once, by the first watch() call: call it
 * before the suite makes its contexts) that runs the real mb-players.js: at the end of the suite
 * (end()) the unit machine of each must show no illegal step (lmMbPlayers.illegalSteps: refused by
 * lmMbPlayers.unitTo, or applied under window._lmMbLenient) and no drift (stateDrift(): every unit
 * in spects written as its flags give). A fixture that sets a unit's flags by hand writes the state
 * they give (put()), as the real code does where it changes them (Spect#_lmUnitSync). A check that
 * makes an illegal step on purpose takes it back (forgive()). */
const made = [];
let watched = false;
function watch() {
    if (watched) return;
    watched = true;
    const cc0 = vm.createContext;
    vm.createContext = function () {
        const r = cc0.apply(this, arguments);
        /* where the suite made it (file:line), named in a failure */
        const at = (String(new Error().stack).split('\n').slice(2).find((l) => !/[\\/]lib[\\/]/.test(l)) || '').replace(/^.*[\\/]/, '').replace(/\)$/, '');
        made.push({ c: r, at });
        return r;
    };
}
/** @returns {{ contexts: number, illegal: number, drift: number, last: string }} */
function end() {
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
function put(R, u) {
    if (u && u.player === true) u._lmUnitState = R.unitState(u);
    return u;
}
/* the illegal steps a check made on purpose since n0 (lmMbPlayers.illegalSteps then) taken back */
function forgive(R, n0) {
    R.illegalSteps = n0;
}

module.exports = { attach, merge, summary, watch, end, put, forgive };
