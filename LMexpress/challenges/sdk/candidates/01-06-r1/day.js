"use strict";
/* January 6 candidate, revision 1. Pure grouped-day rules; no shared SDK changes. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = { surgical: 15, double: 10, chaos: 5, sixteen: 3, pro: 1 };
    const keys = Object.keys(limits);
    const empty = () => ({ surgical: 0, double: 0, chaos: 0, sixteen: 0, pro: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid pro checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid pro checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k])
                throw Error('Invalid pro counter ' + k);
            p[k] = v;
        }
        return p;
    }
    const mask = (p) => keys.reduce((m, k, i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0);
    const validMass = (n) => Number.isFinite(n) && n >= 0 && n <= 1e9;
    class January06 {
        constructor(initial = empty()) {
            this.life = empty();
            this.enemy = 0;
            this.prev = null;
            this.attack = null;
            this.chaos = null;
            this.sixteen = null;
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.life = empty();
            this.enemy = 0;
            this.prev = null;
            this.attack = null;
            this.chaos = null;
            this.sixteen = null;
        }
        credit(k) {
            this.p[k] = Math.min(limits[k], this.p[k] + 1);
            this.life[k] = Math.min(limits[k], this.life[k] + 1);
        }
        acceptMask(f) {
            const w = f.world, rank = f.rank, combat = f.combat, con = f.consumption, interactions = f.splitInteractions;
            if (!w || !w.cells || w.births === undefined || !rank || !combat || !con || !interactions)
                throw Error('Missing pro evidence');
            if (!validMass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 16 ||
                !Number.isInteger(w.births) || w.births < 0 || w.births > 16 || w.cells.length !== w.count ||
                combat.length > 4096 || con.length > 4096 || interactions.length > 4096 ||
                !Number.isSafeInteger(rank.epoch) || rank.epoch < 0 ||
                !Number.isInteger(rank.population) || rank.population < 0 ||
                (rank.rank !== null && (!Number.isInteger(rank.rank) || rank.rank < 1)))
                throw Error('Invalid pro world');
            const ids = new Set(), victims = new Set(), merges = new Set(), losses = new Set();
            let invalid = false, lost = false, virus = false, enemy = 0;
            const captures = [], splits = [];
            for (const c of w.cells) {
                if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0 || c.owner !== f.localLife)
                    throw Error('Invalid own cell');
                ids.add(c.id);
            }
            for (const e of combat) {
                if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                    !validMass(e.mass) || e.mass <= 0)
                    throw Error('Invalid pro combat');
                victims.add(e.victim);
                if (e.kind === 'enemy') {
                    if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner))
                        invalid = true;
                    else {
                        captures.push(e);
                        enemy += e.mass;
                    }
                }
                else if (e.kind === 'merge') {
                    if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife)
                        invalid = true;
                    merges.add(e.victim);
                }
                else if (e.kind === 'loss') {
                    if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner))
                        invalid = true;
                    losses.add(e.victim);
                    lost = true;
                }
                else if (e.kind === 'unknown-loss')
                    invalid = true;
                else
                    throw Error('Unknown pro combat kind');
            }
            for (const c of con) {
                if (!validMass(c.mass))
                    throw Error('Invalid pro consumption');
                if (c.kind === 'eat') {
                    if (c.target === 'ownUnit')
                        invalid = true;
                    if (c.target === 'virus')
                        virus = true;
                }
                else if (c.kind === 'loss') {
                    lost = true;
                    if (c.by === 'unknown' || c.by === 'ownUnit')
                        invalid = true;
                }
                else if (c.kind === 'own.removed')
                    invalid = true;
                else if (c.kind !== 'merge' && c.kind !== 'own.added')
                    throw Error('Unknown pro consumption');
            }
            for (const s of interactions) {
                if (s.kind === 'split') {
                    if (!A.identity(s.action) || s.owner !== f.localLife || !validMass(s.beforeMass) ||
                        !Number.isInteger(s.beforeCount) || s.beforeCount < 1 || s.beforeCount > 16 ||
                        !s.children.length || s.children.length > 16 ||
                        new Set(s.children).size !== s.children.length || s.children.some(id => !A.identity(id)))
                        throw Error('Invalid split');
                    splits.push(s);
                }
                else if (s.kind === 'unknown-loss')
                    invalid = true;
                else if (s.kind === 'loss')
                    lost = true;
                else if (s.kind !== 'capture' && s.kind !== 'virus')
                    throw Error('Unknown split interaction');
            }
            if (!f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1 || invalid || !w.count) {
                this.resetContinuity();
                return mask(this.p);
            }
            const now = f.at, old = this.prev, next = { at: now, mass: w.mass, count: w.count, ids };
            if (!old || now <= old.at || now - old.at > 1000) {
                this.resetContinuity();
                this.prev = next;
                return mask(this.p);
            }
            const born = Array.from(ids).filter(id => !old.ids.has(id));
            const gone = Array.from(old.ids).filter(id => !ids.has(id));
            const split = splits.length === 1 ? splits[0] : null;
            const confirmed = !!split && !virus && !lost && merges.size === 0 &&
                split.beforeCount === old.count && split.beforeMass === old.mass &&
                split.children.length === born.length && born.length === w.births &&
                born.length <= old.count && split.children.every(id => born.includes(id)) &&
                gone.length === 0 && w.count === old.count + born.length;
            // Never credit unexplained births/removals, ambiguous steps or same-packet split captures.
            if (born.length !== w.births || (born.length > 0 && !confirmed) || (splits.length > 0 && !confirmed) ||
                gone.some(id => !merges.has(id) && !losses.has(id)) ||
                Array.from(merges).some(id => !old.ids.has(id) || ids.has(id)) ||
                Array.from(losses).some(id => !old.ids.has(id) || ids.has(id)) || virus) {
                this.resetContinuity();
                this.prev = next;
                return mask(this.p);
            }
            this.enemy = Math.min(15000, this.enemy + enemy);
            if (lost) {
                this.attack = null;
                this.chaos = null;
                this.sixteen = null;
            }
            else {
                // A second confirmed split turns the first attempt into a double, never a second award.
                if (confirmed && split) {
                    const a = this.attack;
                    if (a && a.steps === 1 && a.initialCount === 1 && a.captured === null && now - a.start <= 2000 &&
                        old.count === 2 && w.count === 4 && split.children.length === 2) {
                        a.steps = 2;
                        a.last = now;
                        a.children = new Set(split.children);
                        a.gained = 0;
                    }
                    else {
                        this.attack = null;
                        if (split.beforeMass >= 800) {
                            this.attack = { start: now, last: now, mass: split.beforeMass, steps: 1, initialCount: split.beforeCount,
                                children: new Set(split.children), gained: 0, captured: null };
                        }
                    }
                }
                else if (this.attack) {
                    const a = this.attack;
                    if (a.captured === null) {
                        if (now - a.last > 2000)
                            this.attack = null;
                        else {
                            const qualifying = captures.filter(e => a.children.has(e.eater) && old.ids.has(e.eater));
                            if (a.steps === 1 ? qualifying.some(e => e.mass >= a.mass * .15) :
                                (a.gained += qualifying.reduce((sum, e) => sum + e.mass, 0)) >= a.mass * .15)
                                a.captured = now;
                        }
                    }
                    if (this.attack && a.captured !== null && now - a.captured >= (a.steps === 1 ? 3000 : 5000)) {
                        this.credit(a.steps === 1 ? 'surgical' : 'double');
                        this.attack = null;
                    }
                }
                // Both bounding commits must contain at least eight own cells.
                if (old.count < 8 || w.count < 8 || confirmed || merges.size > 0)
                    this.chaos = null;
                else {
                    if (this.chaos && now - this.chaos.at > 20000)
                        this.chaos = null;
                    if (enemy > 0) {
                        if (!this.chaos)
                            this.chaos = { at: now, mass: 0 };
                        this.chaos.mass += enemy;
                        if (this.chaos.mass >= 1000) {
                            this.credit('chaos');
                            this.chaos = null;
                        }
                    }
                }
                // Four full confirmed doubling steps from one cell, combat while at sixteen,
                // then only proven natural merges down to four or fewer.
                if (confirmed && split) {
                    if (old.count === 1 && w.count === 2)
                        this.sixteen = { reached: false, mass: 0 };
                    else if (!this.sixteen || this.sixteen.reached || w.count !== old.count * 2)
                        this.sixteen = null;
                    if (this.sixteen && w.count === 16)
                        this.sixteen.reached = true;
                }
                else if (this.sixteen) {
                    const s = this.sixteen;
                    if (!s.reached && w.count !== old.count)
                        this.sixteen = null;
                    else if (s.reached) {
                        if (old.count === 16 && w.count === 16 && merges.size === 0)
                            s.mass = Math.min(2000, s.mass + enemy);
                        if (w.count < old.count && s.mass < 2000)
                            this.sixteen = null;
                        else if (w.count <= 4 && s.mass >= 2000 && merges.size === old.count - w.count) {
                            this.credit('sixteen');
                            this.sixteen = null;
                        }
                    }
                }
            }
            if (this.life.surgical >= 5 && this.life.double >= 2 && this.life.chaos >= 1 && this.life.sixteen >= 1 &&
                this.enemy >= 15000 && rank.fresh && rank.owner === f.localLife && rank.rank !== null && rank.rank <= 3 &&
                rank.population >= 3)
                this.p.pro = 1;
            this.prev = next;
            return mask(this.p);
        }
    }
    const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh', 'source.agario.live', 'split.confirmed', 'world.cells', 'world.mass'];
    const names = ['Precision attacks', 'Offensive double splits', 'Fragmented attacks', 'Sixteen-cell sequences', 'Professional performances'];
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-06', revision: 1, schema: 1, capabilities, create: p => new January06(p), restore, project: f => f,
        objectives: (p, s) => {
            const k = keys[s - 1], current = p[k], target = limits[k];
            return [{ id: k, label: names[s - 1], current, target, done: current >= target, unit: 'count' }];
        }
    }));
})();
