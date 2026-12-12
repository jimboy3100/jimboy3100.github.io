"use strict";
/* January 7 candidate, revision 1. Pure API 3 rules, not published.
 * Spiked-cell mass classes are objective definitions, NOT proof of a mothercell species.
 * No game changes, timers, storage, network, DOM or extra collector. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = Object.freeze({ heavy: 25, ordinary: 30, giant: 500, survivalMs: 120000, king: 1 });
    const keys = Object.keys(limits);
    const targets = ['food', 'virus', 'ejected', 'cell', 'ownUnit'];
    const lossKinds = ['cell', 'virus', 'ownUnit', 'unknown'];
    const empty = () => ({ heavy: 0, ordinary: 0, giant: 0, survivalMs: 0, king: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid Experimental checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid Experimental checkpoint keys');
        for (const k of keys) {
            const n = r[k];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > limits[k])
                throw Error('Invalid Experimental counter ' + k);
            p[k] = n;
        }
        return p;
    }
    function mask(p) {
        return keys.reduce((m, k, i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0);
    }
    function finiteMass(n) { return Number.isSafeInteger(n) && n >= 0 && n <= 1e9; }
    class January07 {
        constructor(initial = empty()) {
            this.life = '';
            this.wholeLife = false;
            this.heavy = 0;
            this.ordinary = 0;
            this.prev = null;
            this.survival = null;
            this.firstMs = 0;
            this.firstHeavy = 0;
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.wholeLife = false;
            this.heavy = 0;
            this.ordinary = 0;
            this.prev = null;
            this.survival = null;
            this.firstMs = 0;
            this.firstHeavy = 0;
        }
        best(k, n) { this.p[k] = Math.max(this.p[k], Math.min(limits[k], Math.floor(n))); }
        acceptMask(f) {
            const w = f.world, r = f.rank, o = f.observed, c = f.consumption;
            if (!w || !r || !o || !o.source || !c || w.intervalMs === undefined)
                throw Error('Missing Experimental evidence');
            const src = o.source, interval = w.intervalMs;
            if (!finiteMass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 16 ||
                (w.count === 0) !== (w.mass === 0) || !Number.isFinite(interval) || interval < 0 || interval > 1000 ||
                !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isInteger(r.population) || r.population < 0 ||
                !Number.isSafeInteger(src.revision) || src.revision < 1 || typeof r.fresh !== 'boolean' || (r.rank !== null && (!Number.isInteger(r.rank) || r.rank < 1 || r.rank > r.population)) ||
                !Array.isArray(c) || c.length > 4096 || !Array.isArray(o.incomplete))
                throw Error('Invalid Experimental evidence');
            let heavy = 0, ordinary = 0, giant = 0, spikes = 0, uncertain = false;
            // consumption.own is the SDK's packet-committed, earning-life consumption family.
            // Validate every record before mutating any attempt or durable progress.
            for (const ev of c) {
                if (!finiteMass(ev.mass))
                    throw Error('Invalid consumption mass');
                switch (ev.kind) {
                    case 'eat':
                        if (!targets.includes(ev.target))
                            throw Error('Invalid consumption target');
                        if (ev.target === 'virus' && ev.mass > 0) {
                            spikes++;
                            if (ev.mass > 220)
                                heavy++;
                            if (ev.mass <= 200)
                                ordinary++;
                            giant = Math.max(giant, ev.mass);
                        }
                        break;
                    case 'loss':
                        if (!lossKinds.includes(ev.by))
                            throw Error('Invalid loss category');
                        if (ev.by === 'unknown' || ev.by === 'ownUnit')
                            uncertain = true;
                        break;
                    case 'merge':
                    case 'own.added': break;
                    case 'own.removed':
                        uncertain = true;
                        break;
                    default: throw Error('Invalid consumption kind');
                }
            }
            const experimental = src.game === 'agario' && (src.mode === ':experimental' || src.mode === 'agario.experimental') && src.cellsMax === 16;
            const eligible = experimental && f.eligible && f.continuity && A.validOwnership(f) &&
                f.ownedLives.length === 1 && o.incomplete.length === 0 && !uncertain && w.count > 0;
            if (this.life !== f.life) {
                this.resetContinuity();
                this.life = f.life;
                this.wholeLife = eligible && f.spawnConfirmed;
            }
            if (!eligible) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.prev, dt = old ? f.at - old.at : 0;
            const adjacent = !!old && dt >= 0 && dt <= 1000 && Math.abs(interval - dt) <= .001 && old.sourceRevision === src.revision;
            if (old && !adjacent)
                this.resetContinuity();
            // One-life records start with an observed spawn and cannot be stitched after a gap.
            if (this.wholeLife) {
                this.heavy = Math.min(limits.heavy, this.heavy + heavy);
                this.ordinary = Math.min(limits.ordinary, this.ordinary + ordinary);
                this.best('heavy', this.heavy);
                this.best('ordinary', this.ordinary);
            }
            // A single positively observed eat needs no preceding frame; it is not guessed from mass gain.
            this.best('giant', giant);
            if (!adjacent)
                this.survival = null;
            if (this.survival && adjacent) {
                if (w.mass < this.survival.mass * .75)
                    this.survival = null;
                else {
                    this.survival.elapsed += interval;
                    this.best('survivalMs', this.survival.elapsed);
                    if (this.p.survivalMs >= limits.survivalMs)
                        this.survival = null;
                }
            }
            // Same committed update: a spiked cell consumed and count crossed to 16.
            // No assertion that a particular virus caused the split; the contract does not prove that.
            if (!this.survival && this.p.survivalMs < limits.survivalMs && adjacent && old &&
                old.count < 16 && w.count === 16 && spikes > 0)
                this.survival = { mass: w.mass, elapsed: 0 };
            const first = r.fresh && r.owner === f.localLife && r.rank === 1 && r.population >= 3;
            if (!first || !adjacent || !old || !old.first || old.epoch !== r.epoch) {
                this.firstMs = 0;
                this.firstHeavy = 0;
            }
            else {
                this.firstMs = Math.min(300000, this.firstMs + interval);
                this.firstHeavy = Math.min(5, this.firstHeavy + heavy);
                if (this.firstMs >= 300000 && this.firstHeavy >= 5)
                    this.best('king', 1);
            }
            this.prev = { at: f.at, count: w.count, first, epoch: r.epoch, sourceRevision: src.revision };
            return mask(this.p);
        }
    }
    const capabilities = ['consumption.own', 'lifecycle', 'observe.source', 'ownership', 'rank.fresh', 'source.agario.live', 'world.interval', 'world.mass'];
    const labels = ['Heavy spiked cells in one life', 'Small spiked cells in one life', 'Largest consumed spiked cell mass', 'Best continuous survival', 'Qualifying first-place run'];
    const units = ['count', 'count', 'mass', 'seconds', 'count'];
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-07', revision: 1, schema: 1, capabilities,
        create: initial => new January07(initial), restore, project: f => f,
        objectives: (p, s) => {
            const k = keys[s - 1], scale = k === 'survivalMs' ? 1000 : 1, current = Math.floor(p[k] / scale), target = limits[k] / scale;
            return [{ id: k === 'survivalMs' ? 'survival-seconds' : k, label: labels[s - 1], current, target, done: current >= target, unit: units[s - 1] }];
        }
    }));
})();
