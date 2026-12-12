"use strict";
/* January 15 candidate, NOT PUBLISHED. The assistance view is a proposed
 * portable capability and is not offered by the current Legend Mod adapter. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = Object.freeze({ survival: 180000, cells: 10, attacks: 5, mass: 10000, rank: 120000 });
    const keys = Object.keys(limits);
    function empty() { return { survival: 0, cells: 0, attacks: 0, mass: 0, rank: 0 }; }
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid January 15 checkpoint');
        const p = empty();
        for (const k of keys) {
            const v = raw[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k])
                throw Error('Invalid ' + k);
            p[k] = v;
        }
        return p;
    }
    function mask(p) { return keys.reduce((m, k, i) => m | (p[k] === limits[k] ? 1 << i : 0), 0); }
    class January15 {
        p;
        active = false;
        life = '';
        stream = '';
        previousAt = null;
        wasTop = false;
        run = empty();
        attack = null;
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.active = false;
            this.previousAt = null;
            this.wasTop = false;
            this.run = empty();
            this.attack = null;
            // Retain the life identity: a repeated spawn flag cannot reopen a disqualified life.
        }
        acceptMask(f) {
            const a = f.assistance, w = f.world, combat = f.combat, events = f.splitInteractions, rank = f.rank;
            const newLife = this.life !== f.life || this.stream !== f.stream;
            if (newLife) {
                this.resetContinuity();
                this.life = f.life;
                this.stream = f.stream;
                this.active = f.spawnConfirmed === true;
            }
            if (!this.active || !a || a.complete !== true || a.unassistedSinceSpawn !== true ||
                f.ownedLives.length !== 1 || f.ownedLives[0] !== f.localLife) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!w || !Number.isSafeInteger(w.mass) || w.mass < 0 || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
                w.intervalMs === undefined || !Number.isSafeInteger(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
                !combat || !events || !rank)
                throw Error('Missing or invalid January 15 evidence');
            const prev = this.previousAt, dt = prev === null ? 0 : f.at - prev;
            if (prev !== null && (dt < 0 || dt > 1000 || w.intervalMs > dt || (dt > 0 && w.intervalMs === 0))) {
                this.resetContinuity();
                return mask(this.p);
            }
            const top = rank.fresh === true && rank.owner === f.localLife && rank.rank !== null && rank.rank >= 1 && rank.rank <= 3;
            const enemies = combat.filter(e => e.kind === 'enemy' && e.eaterOwner === f.localLife && A.independent(f, e.victimOwner));
            // Last committed death packet may contain captures, but cannot credit alive time or mass.
            this.run.cells = Math.min(limits.cells, this.run.cells + enemies.length);
            if (w.count > 0) {
                this.run.mass = Math.min(limits.mass, Math.max(this.run.mass, w.mass));
                if (prev !== null)
                    this.run.survival = Math.min(limits.survival, this.run.survival + w.intervalMs);
                this.run.rank = top && this.wasTop && prev !== null ? Math.min(limits.rank, this.run.rank + w.intervalMs) : 0;
            }
            else
                this.run.rank = 0;
            // Count a confirmed manual split once, only if a later commit proves a capture
            // by one of its newly born children within 1 second. A new split or loss cancels.
            const splits = events.filter(e => e.kind === 'split');
            if (splits.length || combat.some(e => e.kind !== 'enemy') || events.some(e => e.kind === 'unknown-loss' || e.kind === 'loss' || e.kind === 'virus'))
                this.attack = null;
            else if (this.attack) {
                const elapsed = f.at - this.attack.at;
                if (elapsed > 1000)
                    this.attack = null;
                else if (elapsed > 0 && enemies.some(e => this.attack.children.includes(e.eater))) {
                    this.run.attacks = Math.min(limits.attacks, this.run.attacks + 1);
                    this.attack = null;
                }
            }
            if (splits.length === 1 && combat.length === 0 && events.length === 1 && w.count > 0) {
                const s = splits[0];
                if (s.kind === 'split' && s.owner === f.localLife && s.children.length > 0 && s.children.length <= 16)
                    this.attack = { at: f.at, children: s.children.slice() };
            }
            for (const k of keys)
                this.p[k] = Math.max(this.p[k], this.run[k]);
            this.previousAt = f.at;
            this.wasTop = top && w.count > 0;
            if (!w.count)
                this.resetContinuity();
            return mask(this.p);
        }
    }
    const capabilities = ['assistance.none', 'combat.eats', 'interference', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'split.confirmed', 'world.interval', 'world.mass'];
    const labels = { survival: 'Best continuous survival', cells: 'Most enemy cells in one life', attacks: 'Most manual split attacks in one life', mass: 'Best unassisted mass', rank: 'Best continuous top-three time' };
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-15', revision: 1, schema: 1, capabilities, create: initial => new January15(initial), restore,
        project: f => f, objectives: (p, slot) => {
            const k = keys[slot - 1];
            return [{ id: k, label: labels[k], current: p[k], target: limits[k], done: p[k] === limits[k], unit: k === 'mass' ? 'mass' : k === 'survival' || k === 'rank' ? 'ms' : 'count' }];
        }
    }));
})();
