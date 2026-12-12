"use strict";
/* January 10, revision 1. Unpublished API 3 candidate.
 * Rules only; no DOM, network, timers, storage or game mutation. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const keys = ['rush', 'hunter', 'unsplit', 'strike', 'king'];
    const target = { rush: 3, hunter: 3, unsplit: 3, strike: 10, king: 1 };
    const labels = ['Five-minute growth runs', 'Ten-capture lives', 'Single-cell top-five lives', 'Confirmed split-child captures', 'Five-minute first-place run'];
    const empty = () => ({ rush: 0, hunter: 0, unsplit: 0, strike: 0, king: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid January 10 checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid January 10 checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k])
                throw Error('Invalid January 10 counter: ' + k);
            p[k] = v;
        }
        return p;
    }
    function mask(p) { return keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0); }
    function mass(n) { return Number.isFinite(n) && n >= 0 && n <= 1e9; }
    function integer(n, min, max) {
        return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
    }
    class January10 {
        constructor(initial = empty()) {
            this.life = '';
            this.whole = false;
            this.small = false;
            this.one = false;
            this.elapsed = 0;
            this.captures = new Set();
            this.enemyMass = 0;
            this.previous = null;
            this.strike = null;
            this.firstMs = 0;
            this.heldFive = false;
            this.done = { rush: false, hunter: false, unsplit: false };
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        add(k) { this.p[k] = Math.min(target[k], this.p[k] + 1); }
        resetContinuity() {
            this.whole = this.small = this.one = false;
            this.elapsed = this.enemyMass = this.firstMs = 0;
            this.captures.clear();
            this.previous = null;
            this.strike = null;
            this.heldFive = false;
        }
        acceptMask(f) {
            const w = f.world, r = f.rank, o = f.observed, combat = f.combat, con = f.consumption, interactions = f.splitInteractions;
            if (!w || !r || !o || !o.units || !o.party || !combat || !con || !interactions ||
                !mass(w.mass) || !integer(w.count, 0, 16) ||
                typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
                !integer(r.epoch, 0, Number.MAX_SAFE_INTEGER) || !integer(r.population, 0, Number.MAX_SAFE_INTEGER) ||
                !integer(r.listed, 0, Number.MAX_SAFE_INTEGER) || typeof r.fresh !== 'boolean' || typeof r.outside !== 'boolean' ||
                (r.rank !== null && !integer(r.rank, 1, Number.MAX_SAFE_INTEGER)) ||
                combat.length > 4096 || con.length > 4096 || interactions.length > 4096)
                throw Error('Missing or invalid January 10 evidence');
            const victims = new Set(), enemies = [];
            let unsafe = false, lost = false, split = null, splitCount = 0;
            for (const e of combat) {
                if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                    !mass(e.mass) || e.mass === 0)
                    throw Error('Invalid combat record');
                victims.add(e.victim);
                if (e.kind === 'enemy') {
                    if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner))
                        unsafe = true;
                    else
                        enemies.push(e);
                }
                else if (e.kind === 'loss') {
                    if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner))
                        unsafe = true;
                    lost = true;
                }
                else if (e.kind === 'unknown-loss')
                    unsafe = true;
                else if (e.kind === 'merge') {
                    if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife)
                        unsafe = true;
                }
                else
                    throw Error('Unknown combat kind');
            }
            for (const c of con) {
                if (!mass(c.mass))
                    throw Error('Invalid consumption record');
                if (c.kind === 'eat' && (c.target === 'ejected' || c.target === 'ownUnit'))
                    unsafe = true;
                if (c.kind === 'loss' && (c.by === 'unknown' || c.by === 'ownUnit'))
                    unsafe = true;
                if (c.kind === 'loss' && c.by === 'cell')
                    lost = true;
            }
            for (const e of interactions) {
                if (e.kind === 'unknown-loss')
                    unsafe = true;
                else if (e.kind === 'split') {
                    if (!A.identity(e.action) || e.owner !== f.localLife || !mass(e.beforeMass) ||
                        !integer(e.beforeCount, 1, 16) || e.children.length < 1 || e.children.length > 16 ||
                        !e.children.every(c => A.identity(c)) || new Set(e.children).size !== e.children.length)
                        throw Error('Invalid split record');
                    splitCount++;
                    split = { at: f.at, children: e.children.slice() };
                }
                else if (e.kind === 'loss') {
                    if (!mass(e.mass) || !mass(e.eaterMass) || !A.identity(e.victim) || !A.identity(e.eater))
                        throw Error('Invalid split loss');
                    if (e.victimOwner === f.localLife)
                        lost = true;
                }
                else if (e.kind === 'capture') {
                    if (!mass(e.mass) || !A.identity(e.victim) || !A.identity(e.eater))
                        throw Error('Invalid split capture');
                }
                else if (e.kind === 'virus') {
                    if (!mass(e.beforeMass) || !A.identity(e.eater) || !A.identity(e.virus))
                        throw Error('Invalid virus record');
                }
                else
                    throw Error('Unknown interaction');
            }
            const u = o.units[0];
            const solo = f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 &&
                o.incomplete.length === 0 && o.units.length === 1 && !!u && u.earning && u.life === f.localLife &&
                u.state === 'alive' && u.cells === w.count &&
                !o.party.token && o.party.relayClaims === 0 && o.party.membership !== 'claimed' && !unsafe && w.count > 0;
            if (this.life !== f.life) {
                this.resetContinuity();
                this.life = f.life;
                this.done = { rush: false, hunter: false, unsplit: false };
                this.whole = solo && f.spawnConfirmed; // start at the observed frame, not its preceding interval
                this.small = this.whole && w.mass <= 300;
                this.one = this.small && w.count === 1 && splitCount === 0;
            }
            if (!solo) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.previous, dt = old ? f.at - old.at : 0;
            const adjacent = !!old && dt >= 0 && dt <= 2000 && w.intervalMs <= dt;
            if (old && !adjacent)
                this.resetContinuity();
            if (adjacent && this.whole) {
                // The interval is credited by the adapter. Use elapsed monotonic time for the five-minute deadline.
                this.elapsed += dt;
                for (const e of enemies) {
                    if (this.captures.size >= 256 || e.mass < 100 || this.captures.has(e.victim))
                        continue;
                    this.captures.add(e.victim);
                    this.enemyMass = Math.min(1e9, this.enemyMass + e.mass);
                }
            }
            if (w.count !== 1 || splitCount > 0)
                this.one = false;
            const ranked = r.fresh && r.owner === f.localLife && r.listed >= 10 && r.population >= 10 && r.rank !== null;
            if (this.whole && this.small && !this.done.rush && this.elapsed <= 300000 && w.mass >= 10000 && this.enemyMass >= 5000) {
                this.add('rush');
                this.done.rush = true;
            }
            if (this.whole && !this.done.hunter && this.captures.size >= 10 && this.enemyMass >= 5000) {
                this.add('hunter');
                this.done.hunter = true;
            }
            if (this.whole && this.one && !this.done.unsplit && ranked && r.rank !== null && r.rank <= 5 && w.mass >= 5000 && this.enemyMass >= 2000) {
                this.add('unsplit');
                this.done.unsplit = true;
            }
            // Only a later commit can prove a capture by the exact child of the previous confirmed split.
            // Another split, loss or gap cancels the previous attempt. One credit per split, not per victim.
            if (!adjacent || lost || splitCount > 0 || (this.strike && f.at - this.strike.at > 2000))
                this.strike = null;
            if (this.strike && enemies.some(e => e.mass >= 500 && this.strike.children.includes(e.eater))) {
                this.add('strike');
                this.strike = null;
            }
            if (adjacent && !lost && splitCount === 1 && split)
                this.strike = split;
            const first = ranked && r.rank === 1 && w.mass >= 10000;
            if (!adjacent || !old || !old.first || !first || old.epoch !== r.epoch || (dt > 0 && w.intervalMs === 0))
                this.firstMs = 0;
            else
                this.firstMs = Math.min(300000, this.firstMs + w.intervalMs);
            if (this.whole && this.firstMs >= 300000)
                this.heldFive = true;
            if (this.whole && this.heldFive && this.captures.size >= 10 && this.enemyMass >= 5000)
                this.add('king');
            this.previous = { at: f.at, first, epoch: r.epoch };
            return mask(this.p);
        }
    }
    const capabilities = ['combat.eats', 'consumption.own', 'lifecycle', 'observe.party', 'observe.units', 'ownership', 'rank.fresh', 'source.agario.live', 'split.confirmed', 'world.interval', 'world.mass'];
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-10', revision: 1, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
        create: initial => new January10(initial), restore, project: f => f,
        objectives: (p, slot) => {
            const k = keys[slot - 1], current = p[k], goal = target[k];
            return [{ id: k, label: labels[slot - 1], current, target: goal, done: current >= goal, unit: 'count' }];
        }
    }));
})();
