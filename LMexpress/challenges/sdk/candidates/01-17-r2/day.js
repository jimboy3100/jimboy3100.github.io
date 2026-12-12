/* Day 17 alternative unpublished API 3 candidate: The Art of the Comeback. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = { survive: 1, rebuild: 2000, stronger: 1, leaderboard: 1, repeat: 3 };
    const keys = Object.keys(limits);
    const empty = () => ({ survive: 0, rebuild: 0, stronger: 0, leaderboard: 0, repeat: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid comeback checkpoint');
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
    const validMass = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
    class Comeback17 {
        p;
        previous = null;
        episode = null;
        completed = 0;
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() { this.previous = null; this.episode = null; this.completed = 0; }
        best(k, n) { this.p[k] = Math.max(this.p[k], Math.min(limits[k], Math.floor(n))); }
        acceptMask(f) {
            const w = f.world, o = f.observed, c = f.consumption, combat = f.combat, r = f.rank;
            if (!w || !w.cells || w.intervalMs === undefined || !o || !o.source || !o.units || !o.party || !c || !combat || !r)
                throw Error('Missing comeback evidence');
            const src = o.source, party = o.party, dt = w.intervalMs;
            if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 64 || w.cells.length !== w.count ||
                !Number.isFinite(dt) || dt < 0 || dt > 1000 || !Number.isInteger(src.cellsMax) || src.cellsMax < 1 || src.cellsMax > 64 ||
                !Number.isInteger(src.revision) || src.revision < 1 || c.length > 4096 || combat.length > 256 || o.units.length > 64 ||
                new Set(w.cells.map(x => x.id)).size !== w.count || w.cells.some(x => x.owner !== f.localLife || !validMass(x.mass)) ||
                c.some(x => !validMass(x.mass)) || combat.some(x => !validMass(x.mass)))
                throw Error('Invalid comeback evidence');
            const hostile = combat.reduce((n, x) => n + (x.kind === 'loss' && x.victimOwner === f.localLife && A.independent(f, x.eaterOwner) ? x.mass : 0), 0);
            const loss = c.reduce((n, x) => n + (x.kind === 'loss' && x.by === 'cell' ? x.mass : 0), 0);
            const unknown = combat.some(x => x.kind === 'unknown-loss' || (x.kind === 'loss' && (x.victimOwner !== f.localLife || !A.independent(f, x.eaterOwner)))) ||
                c.some(x => x.kind === 'own.removed' || (x.kind === 'loss' && (x.by === 'unknown' || x.by === 'ownUnit')) || (x.kind === 'eat' && x.target === 'ownUnit'));
            if (!f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1 || o.units.length !== 1 ||
                o.units[0].life !== f.localLife || !o.units[0].earning || o.units[0].state !== 'alive' ||
                party.token || party.relayClaims !== 0 || party.membership === 'claimed' || src.game !== 'agario' ||
                (src.mode !== ':ffa' && src.mode !== 'agario.ffa') || o.incomplete.length || w.count === 0 || w.count > src.cellsMax ||
                w.mass === 0 || unknown || loss !== hostile) {
                this.resetContinuity();
                return mask(this.p);
            }
            let prev = this.previous;
            if (prev && (f.at - prev.at > 1000 || f.at < prev.at || dt > f.at - prev.at || (f.at > prev.at && dt === 0) || prev.revision !== src.revision)) {
                this.resetContinuity();
                prev = null;
            }
            const rank = r.fresh && r.owner === f.localLife && r.rank !== null && Number.isInteger(r.rank) && r.rank >= 1 ? r.rank : null;
            // SDK rankView intentionally uses owner=null for the fresh outside marker.
            const outside = r.fresh && r.owner === null && r.rank === null && r.outside === true && typeof r.listed === 'number' && r.listed >= 10;
            this.previous = { at: f.at, revision: src.revision, mass: w.mass, top: rank !== null && rank <= 10 };
            if (!prev)
                return mask(this.p);
            let e = this.episode;
            if (e && !e.qualified && (f.at - e.start > 10000 || w.mass >= e.baseline)) {
                this.episode = null;
                e = null;
            }
            if (hostile > 0 && prev.mass >= 1000 && (!e || e.recovered)) {
                e = { start: f.at, baseline: prev.mass, lost: 0, trough: prev.mass, qualified: false, severe: false, recovered: false, topBefore: prev.top, outside: false };
                this.episode = e;
            }
            if (!e)
                return mask(this.p);
            if (!e.recovered && f.at - e.start <= 10000 && hostile > 0) {
                e.lost += hostile;
                if (e.lost * 2 >= e.baseline && w.mass * 2 <= e.baseline) {
                    e.qualified = true;
                    e.trough = Math.min(e.trough, w.mass);
                }
                if (e.lost * 10 >= e.baseline * 7 && w.mass * 10 <= e.baseline * 3)
                    e.severe = true;
            }
            if (!e.qualified)
                return mask(this.p);
            if (!e.recovered && e.topBefore && outside)
                e.outside = true;
            this.best('rebuild', Math.max(0, w.mass - e.trough));
            if (!e.recovered && w.mass >= e.baseline) {
                e.recovered = true;
                this.best('survive', 1);
                this.completed = Math.min(limits.repeat, this.completed + 1);
                this.best('repeat', this.completed);
            }
            if (e.severe && w.mass * 4 >= e.baseline * 5)
                this.best('stronger', 1);
            if (e.outside && e.recovered && rank !== null && rank <= 5)
                this.best('leaderboard', 1);
            return mask(this.p);
        }
    }
    const capabilities = ['combat.eats', 'consumption.own', 'lifecycle', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells', 'world.interval', 'world.mass'];
    const labels = { survive: 'Completed hostile-loss recovery', rebuild: 'Mass regained after a verified loss', stronger: 'Completed 125% recovery after 70% loss', leaderboard: 'Returned from outside Top 10 to Top 5', repeat: 'Best comebacks in one continuous life' };
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-17', revision: 2, schema: 1, capabilities, revisions: { 'rank.fresh': 2 }, create: initial => new Comeback17(initial), restore, project: f => f,
        objectives: (p, slot) => { const k = keys[slot - 1]; return [{ id: k, label: labels[k], current: p[k], target: limits[k], done: p[k] === limits[k], unit: k === 'rebuild' ? 'mass' : 'count' }]; }
    }));
})();
