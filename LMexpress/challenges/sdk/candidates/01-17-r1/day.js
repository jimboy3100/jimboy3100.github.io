"use strict";
/* Day 17 monthly candidate: The Art of Survival. Pure committed-evidence rules. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = { survival: 600000, escapes: 5, comeback: 1, fragmented: 3, master: 1800000 };
    const keys = Object.keys(limits);
    const empty = () => ({ survival: 0, escapes: 0, comeback: 0, fragmented: 0, master: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid Day 17 checkpoint');
        const p = empty();
        for (const k of keys) {
            const n = raw[k];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > limits[k])
                throw Error('Invalid ' + k);
            p[k] = n;
        }
        return p;
    }
    const mask = (p) => keys.reduce((m, k, i) => m | (p[k] === limits[k] ? 1 << i : 0), 0);
    const mass = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
    function point(c) {
        const { x, y, r, mass: m } = c;
        return x !== undefined && y !== undefined && r !== undefined && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(r) && r > 0 && mass(m) ? { id: c.id, x, y, r, mass: m } : null;
    }
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function nearest(own, e) {
        let cell = own[0], d = dist(cell, e), gap = d - cell.r - e.r;
        for (let i = 1; i < own.length; i++) {
            const c = own[i], n = dist(c, e), g = n - c.r - e.r;
            if (g < gap) {
                cell = c;
                d = n;
                gap = g;
            }
        }
        return { cell, gap, distance: d };
    }
    class Survival17 {
        p;
        previous = null;
        elapsed = 0;
        top = false;
        drop = null;
        recover = 0;
        escape = null;
        cooldown = 0;
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.previous = null;
            this.elapsed = 0;
            this.top = false;
            this.drop = null;
            this.recover = 0;
            this.escape = null;
            this.cooldown = 0;
        }
        best(k, n) { this.p[k] = Math.max(this.p[k], Math.min(limits[k], Math.floor(n))); }
        acceptMask(f) {
            const w = f.world, o = f.observed, combat = f.combat, c = f.consumption, rank = f.rank;
            if (!w || !w.cells || w.intervalMs === undefined || !o || !o.source || !o.units || !o.ownCells || !o.cells || !o.party || !combat || !c || !rank)
                throw Error('Missing Day 17 evidence');
            const src = o.source, party = o.party, own = o.ownCells, dt = w.intervalMs;
            if (!mass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 64 || w.cells.length !== w.count || own.length !== w.count ||
                !Number.isFinite(dt) || dt < 0 || dt > 1000 || !Number.isInteger(src.cellsMax) || src.cellsMax < 1 || src.cellsMax > 64 ||
                !Number.isInteger(src.revision) || src.revision < 1 || o.cells.length > 512 || combat.length > 256 || c.length > 4096 || o.units.length > 64)
                throw Error('Invalid Day 17 evidence bounds');
            const ids = new Set(w.cells.map(x => x.id)), positions = new Set(own.map(x => x.id));
            if (ids.size !== w.count || positions.size !== w.count || w.cells.some(x => x.owner !== f.localLife || !mass(x.mass)) ||
                own.some(x => !ids.has(x.id) || !Number.isFinite(x.x) || !Number.isFinite(x.y) || !Number.isFinite(x.r) || x.r <= 0 || !mass(x.mass)) ||
                combat.some(x => !mass(x.mass)) || c.some(x => !mass(x.mass)))
                throw Error('Invalid Day 17 cell or mass evidence');
            const hostile = combat.reduce((n, x) => n + (x.kind === 'loss' && x.victimOwner === f.localLife && A.independent(f, x.eaterOwner) ? x.mass : 0), 0);
            const unknown = combat.some(x => x.kind === 'unknown-loss' || (x.kind === 'loss' && (x.victimOwner !== f.localLife || !A.independent(f, x.eaterOwner)))) ||
                c.some(x => x.kind === 'own.removed' || (x.kind === 'loss' && (x.by === 'unknown' || x.by === 'ownUnit')) || (x.kind === 'eat' && x.target === 'ownUnit'));
            const loss = c.filter(x => x.kind === 'loss' && x.by === 'cell').reduce((n, x) => n + x.mass, 0);
            if (!f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1 || o.units.length !== 1 ||
                o.units[0].life !== f.localLife || !o.units[0].earning || o.units[0].state !== 'alive' || party.token || party.relayClaims !== 0 || party.membership === 'claimed' ||
                src.game !== 'agario' || (src.mode !== ':ffa' && src.mode !== 'agario.ffa') || o.incomplete.length || w.count === 0 || w.count > src.cellsMax || unknown || loss !== hostile) {
                this.resetContinuity();
                return mask(this.p);
            }
            let prev = this.previous;
            const delta = prev ? f.at - prev.at : 0;
            if (prev && (delta < 0 || delta > 1000 || dt > delta || (delta > 0 && dt === 0) || prev.revision !== src.revision)) {
                this.resetContinuity();
                prev = null;
            }
            if (prev)
                this.elapsed = Math.min(limits.master, this.elapsed + dt);
            if (rank.fresh && rank.owner === f.localLife && rank.rank !== null && Number.isInteger(rank.rank) && rank.rank >= 1 && rank.rank <= 5)
                this.top = true;
            this.best('survival', this.elapsed);
            if (this.top)
                this.best('master', this.elapsed);
            if (!this.p.comeback && prev) {
                if (this.recover && w.mass >= this.recover) {
                    this.p.comeback = 1;
                    this.recover = 0;
                }
                if (!this.recover && !this.p.comeback) {
                    if (this.drop && (f.at - this.drop.at > 10000 || w.mass >= this.drop.baseline))
                        this.drop = null;
                    if (hostile > 0 && prev.mass >= 1000 && !this.drop)
                        this.drop = { baseline: prev.mass, lost: 0, at: f.at };
                    if (this.drop) {
                        this.drop.lost += hostile;
                        if (w.mass * 4 <= this.drop.baseline && this.drop.lost * 4 >= this.drop.baseline * 3) {
                            this.recover = this.drop.baseline;
                            this.drop = null;
                        }
                    }
                }
            }
            this.previous = { at: f.at, revision: src.revision, mass: w.mass };
            if (this.p.escapes < limits.escapes || this.p.fragmented < limits.fragmented)
                this.updateEscape(f, own, o.cells, w.mass, c.some(x => x.kind === 'loss' || x.kind === 'merge' || x.kind === 'own.added'), ids);
            return mask(this.p);
        }
        updateEscape(f, own, deltas, total, broken, ids) {
            const e = this.escape;
            if (e) {
                if (broken || own.length !== e.own.size || own.some(c => !e.own.has(c.id)) || f.at - e.start > 5000 ||
                    deltas.some(d => d.id === e.enemy.id && (d.change === 'removed' || d.change === 'eaten'))) {
                    this.escape = null;
                    return;
                }
                const d = deltas.find(d => d.id === e.enemy.id && d.type === 'player' && (d.change === 'add' || d.change === 'update') && d.owner === null);
                const enemy = d ? point(d) : null;
                if (enemy && f.at - e.start >= 500) {
                    const current = nearest(own, enemy), fromStart = nearest(own, e.enemy);
                    // All surviving original cells must have moved away from the original threat;
                    // enemy retreat or disappearance by itself cannot satisfy this predicate.
                    if (current.gap >= e.gap + 2 * e.radius && fromStart.gap >= e.gap + e.radius &&
                        own.every(c => { const initial = e.own.get(c.id); return dist(c, e.enemy) >= initial.distance + initial.radius && dist(c, enemy) >= 3 * (c.r + enemy.r); })) {
                        if (e.solo)
                            this.best('escapes', this.p.escapes + 1);
                        if (e.fragmented)
                            this.best('fragmented', this.p.fragmented + 1);
                        this.escape = null;
                        this.cooldown = f.at + 5000;
                    }
                }
                return;
            }
            if (broken || f.at < this.cooldown)
                return;
            let candidate = null;
            for (const d of deltas) {
                if (d.type !== 'player' || d.owner !== null || ids.has(d.id) || (d.change !== 'add' && d.change !== 'update'))
                    continue;
                const enemy = point(d);
                if (!enemy)
                    continue;
                const n = nearest(own, enemy);
                const solo = this.p.escapes < limits.escapes && enemy.mass >= total * 1.5;
                const fragmented = this.p.fragmented < limits.fragmented && own.length >= 8 && enemy.mass >= n.cell.mass * 1.5;
                if ((!solo && !fragmented) || n.gap < 0 || n.distance > 2.5 * (n.cell.r + enemy.r))
                    continue;
                if (!candidate || n.gap < candidate.gap)
                    candidate = { enemy, start: f.at, own: new Map(own.map(c => [c.id, { distance: dist(c, enemy), radius: c.r }])), gap: n.gap, radius: n.cell.r, solo, fragmented };
            }
            this.escape = candidate;
        }
    }
    const capabilities = ['combat.eats', 'consumption.own', 'lifecycle', 'observe.cell-deltas', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells', 'world.interval', 'world.mass'];
    const labels = { survival: 'Best uninterrupted survival', escapes: 'Verified danger escapes', comeback: 'Complete hostile-loss recovery', fragmented: 'Verified eight-cell escapes', master: 'Best continuous survival with Top 5 reached' };
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-17', revision: 1, schema: 1, capabilities, create: initial => new Survival17(initial), restore, project: f => f,
        objectives: (p, slot) => {
            const k = keys[slot - 1], timed = k === 'survival' || k === 'master';
            return [{ id: k, label: labels[k], current: timed ? Math.floor(p[k] / 1000) : p[k], target: timed ? limits[k] / 1000 : limits[k], done: p[k] === limits[k], unit: timed ? 'seconds' : 'count' }];
        }
    }));
})();
