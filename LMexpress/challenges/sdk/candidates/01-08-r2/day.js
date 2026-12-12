/* January 8 r2: local Party play, no inferred remote identity or recipient. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = Object.freeze({ survival: 1, feeding: 3, captures: 20, captureMass: 5000, crown: 1, top: 1 });
    const keys = Object.keys(limits);
    const empty = () => ({ survival: 0, feeding: 0, captures: 0, captureMass: 0, crown: 0, top: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid Party checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid Party checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > limits[k] || (k !== 'captureMass' && !Number.isSafeInteger(v)))
                throw Error('Invalid Party counter ' + k);
            p[k] = v;
        }
        return p;
    }
    function mask(p) { return (p.survival ? 1 : 0) | (p.feeding >= 3 ? 2 : 0) | (p.captures >= 20 && p.captureMass >= 5000 ? 4 : 0) | (p.crown ? 8 : 0) | (p.top ? 16 : 0); }
    class PartyLocalDay {
        constructor(initial = empty()) {
            this.life = '';
            this.spawn = false;
            this.fed = false;
            this.last = null;
            this.survivalMs = 0;
            this.topMs = 0;
            this.feedCount = 0;
            this.crownAt = null;
            this.crownCount = 0;
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        resetContinuity() { this.last = null; this.survivalMs = 0; this.topMs = 0; this.feedCount = 0; this.crownAt = null; this.crownCount = 0; this.spawn = false; }
        acceptMask(f) {
            const w = f.world, r = f.rank, o = f.observed, u = o?.units?.[0], party = o?.party, inputs = o?.inputs, consumption = f.consumption;
            if (!w || !r || !o || !u || !party || !inputs || !consumption || w.intervalMs === undefined) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!Number.isFinite(w.mass) || w.mass < 0 || w.mass > 1e9 || !Number.isInteger(w.count) || w.count < 0 || w.count > 16 ||
                !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 || !Number.isSafeInteger(r.epoch) || r.epoch < 0 ||
                (r.rank !== null && (!Number.isInteger(r.rank) || r.rank < 1)) || inputs.length > 4096 || consumption.length > 4096)
                throw Error('Invalid Party world');
            let ejects = 0, captures = 0, captureMass = 0, unsafe = false;
            for (const i of inputs) {
                if (!A.identity(i.life) || !Number.isFinite(i.t) || i.t < 0)
                    throw Error('Invalid Party input');
                if (i.life !== f.localLife)
                    unsafe = true;
                else if (i.action === 'eject')
                    ejects++;
            }
            for (const c of consumption) {
                if (!Number.isFinite(c.mass) || c.mass < 0 || c.mass > 1e9)
                    throw Error('Invalid Party consumption');
                if (c.kind === 'eat' && c.target === 'ownUnit' || c.kind === 'loss' && c.by === 'ownUnit')
                    unsafe = true;
                if (c.kind === 'eat' && c.target === 'cell' && c.mass >= 100) {
                    captures++;
                    captureMass += c.mass;
                }
            }
            const eligible = f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 && o.incomplete.length === 0 &&
                o.units?.length === 1 && u.life === f.localLife && u.earning && u.input && u.state === 'alive' && u.cells === w.count && u.mass === w.mass &&
                w.count > 0 && party.mode === ':party' && party.token && party.relayClaims > 0 && party.membership === 'claimed' && !unsafe;
            if (this.life !== f.life) {
                this.resetContinuity();
                this.life = f.life;
                this.fed = false;
                this.spawn = eligible && f.spawnConfirmed;
            }
            if (!eligible) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.last, dt = old ? f.at - old.at : 0;
            const adjacent = !!old && dt > 0 && dt <= 2000 && w.intervalMs > 0 && w.intervalMs <= dt;
            if (old && !adjacent)
                this.resetContinuity();
            const fresh = r.fresh && r.owner === f.localLife && r.rank !== null;
            const rank = fresh ? r.rank : null;
            if (adjacent && old) {
                this.survivalMs = old.mass >= 1000 && w.mass >= 1000 ? Math.min(300000, this.survivalMs + w.intervalMs) : 0;
                if (this.survivalMs >= 300000)
                    this.p.survival = 1;
                // Sent eject requests are intent, not successful pellets or a recipient.
                if (old.mass < 300 || w.mass < 300)
                    this.feedCount = 0;
                if (this.spawn && !this.fed && old.mass >= 300 && w.mass >= 300) {
                    this.feedCount += ejects;
                    if (this.feedCount >= 50) {
                        this.p.feeding = Math.min(3, this.p.feeding + 1);
                        this.fed = true;
                    }
                }
                this.p.captures = Math.min(20, this.p.captures + captures);
                this.p.captureMass = Math.min(5000, this.p.captureMass + captureMass);
                if (this.crownAt !== null && (f.at - this.crownAt > 300000 || !fresh || old.mass < 300 || w.mass < 300)) {
                    this.crownAt = null;
                    this.crownCount = 0;
                }
                if (this.crownAt !== null && old.mass >= 300 && w.mass >= 300) {
                    this.crownCount += ejects;
                    if (this.crownCount >= 50)
                        this.p.crown = 1;
                }
                if (this.crownAt === null && rank === 1 && old.rank !== 1) {
                    this.crownAt = f.at;
                    this.crownCount = 0;
                }
                this.topMs = fresh && old.fresh && rank !== null && rank <= 3 && old.rank !== null && old.rank <= 3 && old.epoch === r.epoch && old.mass >= 3000 && w.mass >= 3000 ? Math.min(60000, this.topMs + w.intervalMs) : 0;
                if (this.topMs >= 60000)
                    this.p.top = 1;
            }
            else if (rank === 1) {
                this.crownAt = f.at;
                this.crownCount = 0;
            }
            this.last = { at: f.at, mass: w.mass, rank, epoch: r.epoch, fresh };
            return mask(this.p);
        }
    }
    const capabilities = ["consumption.own", "lifecycle", "observe.input", "observe.party", "observe.source", "observe.units", "ownership", "rank.fresh", "source.agario.live", "source.agario.party-local", "world.interval", "world.mass"];
    function rows(p, s) {
        const row = (id, label, unit = 'count') => ({ id, label, current: p[id], target: limits[id], done: p[id] >= limits[id], unit });
        switch (s) {
            case 1: return [row('survival', 'Five-minute Party survival')];
            case 2: return [row('feeding', 'Lives with 50 eject requests')];
            case 3: return [row('captures', 'Captured player cells'), row('captureMass', 'Captured player mass', 'mass')];
            case 4: return [row('crown', 'First-place feeding effort')];
            case 5: return [row('top', 'One-minute personal top three')];
        }
    }
    DailyTrophies.registerDay(A.defineGroupedDay({ date: '01-08', revision: 2, schema: 1, capabilities, create: initial => new PartyLocalDay(initial), restore, project: f => f, objectives: rows }));
})();
