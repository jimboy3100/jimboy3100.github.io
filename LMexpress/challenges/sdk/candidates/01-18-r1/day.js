"use strict";
/* Day 18 monthly candidate: The Art of the Comeback. Pure API 3 rules. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring, L = DailyTrophies.limits;
    const keys = ['phoenix', 'rebuild', 'return', 'revenge', 'king'];
    const empty = () => ({ phoenix: 0, rebuild: 0, return: 0, revenge: 0, king: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid Day 18 checkpoint');
        const p = empty();
        for (const k of keys) {
            const n = raw[k];
            if (n !== 0 && n !== 1)
                throw Error('Invalid ' + k);
            p[k] = n;
        }
        return p;
    }
    const mask = (p) => keys.reduce((m, k, i) => m | (p[k] === 1 ? 1 << i : 0), 0);
    const mass = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
    class Comeback18 {
        p;
        previous = null;
        attack = null;
        phoenix = 0;
        rebuild = false;
        returnRun = null;
        kingRun = null;
        revenge = null;
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.previous = null;
            this.attack = null;
            this.phoenix = 0;
            this.rebuild = false;
            this.returnRun = null;
            this.kingRun = null;
            this.revenge = null;
        }
        rankRun(a, f) {
            return { epoch: a.rank.epoch, seq: f.seq, deadline: f.at + 30000, outsideEpoch: null };
        }
        advanceRank(run, r, f, target, key) {
            if (!run || this.p[key])
                return null;
            if (run.outsideEpoch === null) {
                if (f.at > run.deadline)
                    return null;
                if (f.seq > run.seq && r.outside && r.epoch !== run.epoch)
                    run.outsideEpoch = r.epoch;
            }
            else if (r.rank !== null && r.rank <= target && r.epoch !== run.outsideEpoch) {
                this.p[key] = 1;
                return null;
            }
            return run;
        }
        acceptMask(f) {
            const w = f.world, o = f.observed, c = f.consumption, combat = f.combat, r = f.rank;
            if (!f.eligible || !f.continuity || o?.incomplete.length) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!w || !w.cells || w.intervalMs === undefined || !o || !o.source || !o.units || !o.party || !c || !combat || !r || r.listed === undefined || r.outside === undefined)
                throw Error('Missing Day 18 evidence');
            const src = o.source, party = o.party, unit = o.units[0], dt = w.intervalMs;
            if (!mass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > L.ownCellsMax || w.cells.length !== w.count ||
                !Number.isFinite(dt) || dt < 0 || dt > 1000 || !Number.isSafeInteger(src.revision) || src.revision < 1 ||
                !Number.isSafeInteger(src.cellsMax) || src.cellsMax < 1 || src.cellsMax > L.ownCellsMax ||
                c.length > L.consumptionMax || combat.length > L.combatMax ||
                !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 ||
                !Number.isSafeInteger(r.population) || r.population < 0 ||
                (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1 || r.rank > r.population)) ||
                typeof r.fresh !== 'boolean' || typeof r.outside !== 'boolean')
                throw Error('Invalid Day 18 evidence');
            const ids = new Set(w.cells.map(x => x.id));
            if (ids.size !== w.count || w.cells.some(x => x.owner !== f.localLife || !mass(x.mass) || x.mass <= 0) ||
                w.cells.reduce((n, x) => n + x.mass, 0) !== w.mass || c.some(x => !mass(x.mass)) || combat.some(x => !mass(x.mass)))
                throw Error('Invalid Day 18 cell accounting');
            let hostile = 0, loss = 0, unsafe = false;
            const victims = new Set(), attackers = new Map();
            for (const e of c) {
                if (e.kind === 'loss') {
                    if (e.by === 'cell')
                        loss += e.mass;
                    else
                        unsafe = true;
                }
                if (e.kind === 'own.removed' || (e.kind === 'eat' && e.target === 'ownUnit'))
                    unsafe = true;
            }
            for (const e of combat) {
                if (victims.has(e.victim) || e.mass <= 0 || e.eater === e.victim)
                    unsafe = true;
                victims.add(e.victim);
                if (e.kind === 'loss') {
                    if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner) || !e.eaterOwner)
                        unsafe = true;
                    else {
                        const known = attackers.get(e.eater);
                        if (known && known !== e.eaterOwner)
                            unsafe = true;
                        hostile += e.mass;
                        attackers.set(e.eater, e.eaterOwner);
                    }
                }
                else if (e.kind === 'unknown-loss')
                    unsafe = true;
                else if (e.kind === 'enemy' && (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)))
                    unsafe = true;
                else if (e.kind === 'merge' && (e.eaterOwner !== f.localLife || e.victimOwner !== f.localLife))
                    unsafe = true;
            }
            const eligible = src.game === 'agario' && (src.mode === ':ffa' || src.mode === 'agario.ffa') &&
                A.validOwnership(f) && f.ownedLives.length === 1 && o.units.length === 1 && unit?.life === f.localLife && unit.earning &&
                unit.state === 'alive' && unit.mass === w.mass && unit.cells === w.count && !party.token && party.relayClaims === 0 &&
                party.membership !== 'claimed' && party.mode === src.mode && w.count > 0 && w.count <= src.cellsMax && w.mass > 0 &&
                !unsafe && hostile === loss;
            if (!eligible) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.previous, elapsed = old ? f.at - old.at : 0;
            const adjacent = !!old && elapsed >= 0 && elapsed <= 1000 && Math.abs(elapsed - dt) < .001 && old.revision === src.revision && old.life === f.life && old.stream === f.stream;
            if (!adjacent)
                this.resetContinuity();
            // Unknown rank is never treated as absence from the leaderboard.
            const rank = { epoch: r.epoch, rank: r.fresh && r.owner === f.localLife && r.population >= 10 && r.listed >= 10 ? r.rank : null,
                outside: r.fresh && r.outside && r.rank === null && r.listed >= 10 };
            this.previous = { at: f.at, revision: src.revision, mass: w.mass, ids, rank, life: f.life, stream: f.stream };
            if (!adjacent || !old)
                return mask(this.p);
            if (combat.some(e => e.kind === 'loss' && (!old.ids.has(e.victim) || ids.has(e.victim)))) {
                this.resetContinuity();
                return mask(this.p);
            }
            // Fixed pre-loss baseline, at most ten seconds; both actual drop and hostile loss.
            if (this.attack && (f.at - this.attack.at > 10000 || old.mass >= this.attack.base))
                this.attack = null;
            if (!this.attack && hostile > 0 && old.mass >= 1000)
                this.attack = { base: old.mass, lost: 0, at: f.at, rank: old.rank };
            const a = this.attack;
            if (a) {
                a.lost = Math.min(a.base, a.lost + hostile);
                if (!this.p.phoenix && !this.phoenix && a.base >= 2000 && a.lost * 10 >= a.base * 9 && w.mass * 10 <= a.base)
                    this.phoenix = a.base;
                if (!this.p.rebuild && !this.rebuild && a.base >= 1000 && a.lost * 5 >= a.base * 4 && w.mass < 200)
                    this.rebuild = true;
                if (!this.p.return && !this.returnRun && a.rank.rank !== null && a.rank.rank <= 10 && a.lost * 4 >= a.base && w.mass * 4 <= a.base * 3)
                    this.returnRun = this.rankRun(a, f);
                if (!this.p.king && !this.kingRun && a.base >= 5000 && a.rank.rank !== null && a.rank.rank <= 5 && a.lost * 4 >= a.base * 3 && w.mass * 4 <= a.base)
                    this.kingRun = this.rankRun(a, f);
            }
            if (this.phoenix && w.mass >= this.phoenix) {
                this.p.phoenix = 1;
                this.phoenix = 0;
            }
            if (this.rebuild && w.mass >= 5000) {
                this.p.rebuild = 1;
                this.rebuild = false;
            }
            this.returnRun = this.advanceRank(this.returnRun, rank, f, 5, 'return');
            this.kingRun = this.advanceRank(this.kingRun, rank, f, 1, 'king');
            if (this.revenge && f.at > this.revenge.deadline)
                this.revenge = null;
            if (this.revenge) {
                const v = this.revenge;
                if (f.seq > v.seq && combat.some(e => e.kind === 'enemy' && e.victim === v.attacker && e.victimOwner === v.owner && e.eaterOwner === f.localLife))
                    v.matched = true;
                if (v.matched && w.mass >= v.base) {
                    this.p.revenge = 1;
                    this.revenge = null;
                }
            }
            // One independent attacker incarnation, not guessed remote siblings or lineage.
            if (!this.p.revenge && !this.revenge && old.mass >= 3000 && hostile * 2 >= old.mass && w.mass * 2 <= old.mass && attackers.size === 1) {
                const [attacker, owner] = attackers.entries().next().value;
                if (!victims.has(attacker))
                    this.revenge = { base: old.mass, attacker, owner, seq: f.seq, deadline: f.at + 180000, matched: false };
            }
            return mask(this.p);
        }
    }
    const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells', 'world.interval', 'world.mass'];
    const labels = { phoenix: 'Complete 90% loss recovery', rebuild: 'Rebuild from below 200 to 5,000', return: 'Return to Top 5 after falling out', revenge: 'Capture attacker and recover mass', king: 'Reach first place after severe defeat' };
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-18', revision: 1, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
        create: initial => new Comeback18(initial), restore, project: f => f,
        objectives: (p, slot) => { const k = keys[slot - 1]; return [{ id: k, label: labels[k], current: p[k], target: 1, done: p[k] === 1, unit: 'count' }]; }
    }));
})();
