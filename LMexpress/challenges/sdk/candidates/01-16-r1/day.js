"use strict";
/* January 16: unpublished API 3 candidate. Only committed evidence. */
(function () {
    'use strict';
    const caps = { hunter: 5, survival: 20000, shield: 2, capacity: 3, predator: 3, mass: 2500, master: 1 };
    const keys = Object.keys(caps);
    const empty = () => ({ hunter: 0, survival: 0, shield: 0, capacity: 0, predator: 0, mass: 0, master: 0 });
    const A = DailyTrophies.authoring;
    const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'observe.cell-deltas', 'observe.consumption', 'observe.own-cells', 'observe.source', 'observe.units', 'ownership', 'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.interval', 'world.mass'];
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid January 16 checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid January 16 fields');
        for (const k of keys) {
            const n = r[k];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > caps[k])
                throw Error('Invalid ' + k);
            p[k] = n;
        }
        if (p.master && (p.predator !== 3 || p.mass !== 2500))
            throw Error('Inconsistent master checkpoint');
        return p;
    }
    function mask(p) {
        return (p.hunter === 5 ? 1 : 0) | (p.survival === 20000 ? 2 : 0) | (p.shield === 2 ? 4 : 0) | (p.capacity === 3 ? 8 : 0) | (p.master ? 16 : 0);
    }
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const finiteMass = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
    function point(d, t) {
        const { x, y, r, mass } = d;
        if (x === undefined || y === undefined || r === undefined || mass === undefined ||
            !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0 || !finiteMass(mass))
            return null;
        return { id: d.id, x, y, r, mass, t };
    }
    function covered(own, enemy, virus) {
        const dx = enemy.x - own.x, dy = enemy.y - own.y, den = dx * dx + dy * dy;
        if (den <= 0)
            return false;
        const t = ((virus.x - own.x) * dx + (virus.y - own.y) * dy) / den;
        if (t <= 0 || t >= 1)
            return false;
        return Math.hypot(virus.x - own.x - t * dx, virus.y - own.y - t * dy) <= virus.r &&
            distance(own, virus) > own.r + virus.r * .5 && distance(enemy, virus) > enemy.r * .5;
    }
    class January16 {
        p;
        previous = null;
        survival = null;
        maximum = 0;
        shield = null;
        shieldCooldown = 0;
        viruses = new Map();
        opportunities = [];
        predator = 0;
        captured = 0;
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.previous = null;
            this.survival = null;
            this.maximum = 0;
            this.shield = null;
            this.shieldCooldown = 0;
            this.viruses.clear();
            this.opportunities = [];
            this.predator = 0;
            this.captured = 0;
        }
        best(k, n) { this.p[k] = Math.max(this.p[k], Math.min(caps[k], Math.floor(n))); }
        acceptMask(f) {
            const w = f.world, o = f.observed, c = f.consumption, combat = f.combat, s = f.splitInteractions;
            if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !o || !o.source || !o.units || !o.ownCells || !o.cells || !o.eats || !c || !combat || !s)
                throw Error('Missing January 16 evidence');
            const src = o.source, interval = w.intervalMs;
            if (!finiteMass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 64 ||
                w.cells.length !== w.count || o.ownCells.length !== w.count || !Number.isInteger(w.births) || w.births < 0 ||
                !Number.isFinite(interval) || interval < 0 || interval > 1000 || !Number.isInteger(src.cellsMax) || src.cellsMax < 1 || src.cellsMax > 64 ||
                !Number.isInteger(src.revision) || src.revision < 1)
                throw Error('Invalid January 16 frame');
            // Validate the frame's required observations before changing durable or transient state.
            if (o.cells.length > 512 || o.eats.length > 256 || c.length > 4096 || combat.length > 256 || s.length > 512)
                throw Error('January 16 bounds exceeded');
            const ownIds = new Set(w.cells.map(x => x.id));
            if (ownIds.size !== w.count || w.cells.some(x => x.owner !== f.localLife || !finiteMass(x.mass)) ||
                o.ownCells.some(x => !ownIds.has(x.id) || !Number.isFinite(x.x) || !Number.isFinite(x.y) || !Number.isFinite(x.r) || x.r <= 0 || !finiteMass(x.mass)))
                throw Error('Invalid own cell evidence');
            let virusCount = 0, unsafe = false, lost = false, merged = false;
            for (const e of c) {
                if (!finiteMass(e.mass))
                    throw Error('Invalid consumption mass');
                if (e.kind === 'eat' && e.target === 'virus' && e.mass > 0)
                    virusCount++;
                if (e.kind === 'eat' && e.target === 'ownUnit')
                    unsafe = true;
                if (e.kind === 'loss') {
                    lost = true;
                    if (e.by === 'unknown' || e.by === 'ownUnit')
                        unsafe = true;
                }
                if (e.kind === 'own.removed') {
                    unsafe = true;
                    lost = true;
                }
                if (e.kind === 'merge')
                    merged = true;
            }
            const virusIds = new Set();
            for (const e of o.eats) {
                if (!finiteMass(e.mass))
                    throw Error('Invalid observed eat');
                if (e.victimType === 'virus' && e.eaterOwner === f.localLife && e.mass > 0)
                    virusIds.add(e.victim);
            }
            if (virusIds.size !== virusCount)
                unsafe = true;
            if (combat.some(e => !finiteMass(e.mass)))
                throw Error('Invalid combat mass');
            if (combat.some(e => e.kind === 'unknown-loss'))
                unsafe = true;
            const eligible = src.game === 'agario' && (src.mode === ':ffa' || src.mode === 'agario.ffa') && src.features.includes('virus') &&
                f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 && o.units.length === 1 &&
                o.units[0].life === f.localLife && o.units[0].earning && o.units[0].state === 'alive' &&
                o.incomplete.length === 0 && w.count > 0 && w.count <= src.cellsMax && !unsafe;
            if (!eligible) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.previous, dt = old ? f.at - old.at : 0;
            const adjacent = !!old && dt >= 0 && dt <= 1000 && Math.abs(interval - dt) < .001 && old.revision === src.revision;
            if (old && !adjacent)
                this.resetContinuity();
            this.previous = { at: f.at, count: w.count, revision: src.revision };
            // Single consumption is a complete committed event, so it may count on a joined life.
            this.best('hunter', this.p.hunter + virusCount);
            if (this.survival) {
                if (!adjacent || w.mass < this.survival.mass * .85)
                    this.survival = null;
                else {
                    this.survival.elapsed += interval;
                    this.best('survival', this.survival.elapsed);
                    if (this.p.survival === caps.survival)
                        this.survival = null;
                }
            }
            if (!this.survival && this.p.survival < caps.survival && adjacent && old && old.count < 8 && w.count >= 8 &&
                w.births > 0 && virusCount > 0 && !s.some(e => e.kind === 'split') && !lost)
                this.survival = { mass: w.mass, elapsed: 0 };
            // Three subsequent virus eats while remaining at the rule profile's maximum.
            if (!adjacent || !old || old.count !== src.cellsMax || w.count !== src.cellsMax || lost || merged || w.births > 0)
                this.maximum = 0;
            else {
                this.maximum += virusCount;
                this.best('capacity', this.maximum);
            }
            if (this.p.shield < caps.shield)
                this.updateShield(f, o.ownCells, o.cells, lost || merged || w.births > 0);
            if (!this.p.master)
                this.updatePredator(f, s, combat);
            return mask(this.p);
        }
        updateShield(f, ownCells, deltas, broken) {
            // Conservative one-cell geometry trial. Only current remote position updates and a
            // recently observed virus are used. Unknown owner is not promoted to a proven identity.
            for (const [id, v] of this.viruses)
                if (f.at - v.t > 3000)
                    this.viruses.delete(id);
            const opponents = [];
            for (const d of deltas) {
                if (d.type === 'virus') {
                    if (d.change === 'removed' || d.change === 'eaten') {
                        this.viruses.delete(d.id);
                        continue;
                    }
                    const v = point(d, f.at);
                    if (v) {
                        if (this.viruses.size >= 64 && !this.viruses.has(v.id)) {
                            this.viruses.clear();
                            this.shield = null;
                            return;
                        }
                        this.viruses.set(v.id, v);
                    }
                }
                else if (d.type === 'player' && d.owner === null && (d.change === 'add' || d.change === 'update')) {
                    const v = point(d, f.at);
                    if (v)
                        opponents.push(v);
                }
            }
            if (broken || ownCells.length !== 1) {
                this.shield = null;
                return;
            }
            const local = { ...ownCells[0], t: f.at };
            const a = this.shield;
            if (a) {
                const virus = this.viruses.get(a.virus), enemy = opponents.find(e => e.id === a.enemy);
                if (!virus || local.id !== a.own || f.at - a.start > 3000 ||
                    deltas.some(d => d.id === a.enemy && (d.change === 'removed' || d.change === 'eaten'))) {
                    this.shield = null;
                    return;
                }
                if (enemy && f.at - a.start >= 500 && distance(local, enemy) >= a.distance + 2 * a.radius &&
                    distance(local, { x: a.enemyX, y: a.enemyY }) >= a.distance + a.radius &&
                    distance(local, enemy) >= 3 * (local.r + enemy.r)) {
                    this.best('shield', this.p.shield + 1);
                    this.shield = null;
                    this.shieldCooldown = f.at + 5000;
                }
                return;
            }
            if (f.at < this.shieldCooldown)
                return;
            // Choose one nearby threatening nonlocal cell; avoid pairwise scans of the whole view.
            let enemy, best = Infinity;
            for (const e of opponents) {
                const d = distance(local, e);
                if (e.mass >= local.mass * 1.25 && d >= local.r + e.r && d <= 3 * (local.r + e.r) && d < best) {
                    enemy = e;
                    best = d;
                }
            }
            if (!enemy)
                return;
            for (const v of this.viruses.values()) {
                if (f.at - v.t <= 1000 && covered(local, enemy, v)) {
                    this.shield = { enemy: enemy.id, virus: v.id, own: local.id, start: f.at, distance: best, radius: local.r, enemyX: enemy.x, enemyY: enemy.y };
                    break;
                }
            }
        }
        updatePredator(f, events, combat) {
            this.opportunities = this.opportunities.filter(e => f.at - e.at <= 3000);
            // Only a later commit capturing the exact observed eater with the same independent
            // owner counts; no inference that another fragment belongs to that player.
            for (const e of combat) {
                if (e.kind !== 'enemy' || e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner) || e.mass <= 0)
                    continue;
                const i = this.opportunities.findIndex(p => p.owner === e.victimOwner && p.eater === e.victim && p.at < f.at);
                if (i < 0)
                    continue;
                this.opportunities.splice(i, 1);
                this.predator = Math.min(3, this.predator + 1);
                this.captured = Math.min(2500, this.captured + e.mass);
                this.best('predator', this.predator);
                this.best('mass', this.captured);
                if (this.predator >= 3 && this.captured >= 2500) {
                    this.p.master = 1;
                    this.opportunities = [];
                    return;
                }
            }
            for (const e of events) {
                if (e.kind !== 'virus' || !e.ordinaryNearby || !A.independent(f, e.eaterOwner) || e.beforeMass <= 0 ||
                    this.opportunities.some(p => p.virus === e.virus || p.eater === e.eater))
                    continue;
                if (this.opportunities.length >= 8) {
                    this.opportunities = [];
                    return;
                }
                this.opportunities.push({ owner: e.eaterOwner, eater: e.eater, virus: e.virus, at: f.at });
            }
        }
    }
    function objectives(p, slot) {
        const row = (id, label, unit = 'count', scale = 1) => ({ id, label, current: Math.floor(p[id] / scale), target: caps[id] / scale, done: p[id] >= caps[id], unit });
        switch (slot) {
            case 1: return [row('hunter', 'Viruses consumed')];
            case 2: return [row('survival', 'Best uninterrupted survival', 'seconds', 1000)];
            case 3: return [row('shield', 'Observed cover escapes')];
            case 4: return [row('capacity', 'Viruses at maximum cell count')];
            case 5: return [row('predator', 'Matched virus and capture sequences'), row('mass', 'Matched enemy mass', 'mass'), row('master', 'Both targets in one continuous life')];
        }
    }
    DailyTrophies.registerDay(A.defineGroupedDay({ date: '01-16', revision: 1, schema: 1, capabilities, create: initial => new January16(initial), restore, project: f => f, objectives }));
})();
