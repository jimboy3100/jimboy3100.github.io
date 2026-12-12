"use strict";
/* Day 16, revision 1: unpublished API 3 candidate. Only committed evidence. */
(function () {
    'use strict';
    const caps = { hunter: 15, recovery: 3, shield: 5, capacity: 10, farm: 1, predator: 5 };
    const keys = Object.keys(caps);
    const empty = () => ({ hunter: 0, recovery: 0, shield: 0, capacity: 0, farm: 0, predator: 0 });
    const A = DailyTrophies.authoring, L = DailyTrophies.limits;
    const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'observe.cell-deltas', 'observe.consumption', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.interval', 'world.mass'];
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid Day 16 checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid Day 16 fields');
        for (const k of keys) {
            const n = r[k];
            if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > caps[k])
                throw Error('Invalid ' + k);
            p[k] = n;
        }
        if (p.farm && p.capacity !== 10)
            throw Error('Inconsistent farming checkpoint');
        return p;
    }
    function mask(p) { return (p.hunter === 15 ? 1 : 0) | (p.recovery === 3 ? 2 : 0) | (p.shield === 5 ? 4 : 0) | (p.farm ? 8 : 0) | (p.predator === 5 ? 16 : 0); }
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
        recovery = false;
        maximum = 0;
        hunterIds = new Set();
        farmIds = new Set();
        creditedEnemies = new Set();
        shield = null;
        shieldCooldown = 0;
        viruses = new Map();
        opportunities = [];
        constructor(initial = empty()) { this.p = restore(initial); }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.previous = null;
            this.recovery = false;
            this.maximum = 0;
            this.shield = null;
            this.shieldCooldown = 0;
            this.viruses.clear();
            this.opportunities = [];
            this.farmIds.clear();
        }
        best(k, n) { this.p[k] = Math.max(this.p[k], Math.min(caps[k], n)); }
        add(k, n = 1) { this.best(k, this.p[k] + n); }
        acceptMask(f) {
            const w = f.world, o = f.observed, c = f.consumption, combat = f.combat, s = f.splitInteractions;
            if (!f.eligible || !f.continuity || o?.incomplete.length) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !o || !o.source || !o.units ||
                !o.ownCells || !o.cells || !o.eats || !o.party || !c || !combat || !s)
                throw Error('Missing Day 16 evidence');
            const src = o.source, interval = w.intervalMs;
            if (!finiteMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > L.ownCellsMax ||
                w.cells.length !== w.count || o.ownCells.length !== w.count || !Number.isSafeInteger(w.births) || w.births < 0 || w.births > w.count ||
                !Number.isFinite(interval) || interval < 0 || interval > 1000 || !Number.isSafeInteger(src.cellsMax) || src.cellsMax < 8 || src.cellsMax > L.ownCellsMax ||
                !Number.isSafeInteger(src.revision) || src.revision < 1)
                throw Error('Invalid Day 16 frame');
            if (o.cells.length > L.deltasMax || o.eats.length > L.eatsMax || c.length > L.consumptionMax || combat.length > L.combatMax || s.length > L.splitMax)
                throw Error('Day 16 bounds exceeded');
            const ownIds = new Map(w.cells.map(x => [x.id, x.mass]));
            if (ownIds.size !== w.count || new Set(o.ownCells.map(x => x.id)).size !== w.count ||
                w.cells.some(x => x.owner !== f.localLife || !finiteMass(x.mass)) ||
                w.cells.reduce((m, x) => m + x.mass, 0) !== w.mass ||
                o.ownCells.some(x => ownIds.get(x.id) !== x.mass || !Number.isFinite(x.x) || !Number.isFinite(x.y) || !Number.isFinite(x.r) || x.r <= 0 || !finiteMass(x.mass)))
                throw Error('Invalid own cell evidence');
            let virusCount = 0, unsafe = false, lost = false, merges = 0;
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
                    merges++;
            }
            const virusIds = new Set();
            let rawViruses = 0;
            for (const e of o.eats) {
                if (!finiteMass(e.mass))
                    throw Error('Invalid observed eat');
                if (e.victimType === 'virus' && e.eaterOwner === f.localLife && e.mass > 0) {
                    rawViruses++;
                    virusIds.add(e.victim);
                }
            }
            if (virusIds.size !== virusCount || rawViruses !== virusCount)
                unsafe = true;
            if (combat.some(e => !finiteMass(e.mass)))
                throw Error('Invalid combat mass');
            if (combat.some(e => e.kind === 'unknown-loss'))
                unsafe = true;
            if (combat.some(e => e.kind === 'loss'))
                lost = true;
            if (combat.filter(e => e.kind === 'merge').length !== merges)
                unsafe = true;
            const unit = o.units[0];
            const eligible = src.game === 'agario' && (src.mode === ':ffa' || src.mode === 'agario.ffa') && src.features.includes('virus') &&
                f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 && o.units.length === 1 &&
                unit?.life === f.localLife && unit.earning && unit.state === 'alive' && unit.cells === w.count && unit.mass === w.mass &&
                !o.party.token && o.party.relayClaims === 0 && o.party.membership !== 'claimed' && o.party.mode === src.mode &&
                o.incomplete.length === 0 && w.count > 0 && w.count <= src.cellsMax && w.mass > 0 && !unsafe;
            if (!eligible) {
                this.resetContinuity();
                return mask(this.p);
            }
            const old = this.previous, dt = old ? f.at - old.at : 0;
            const adjacent = !!old && dt >= 0 && dt <= 1000 && Math.abs(interval - dt) < .001 && old.revision === src.revision && old.life === f.life && old.stream === f.stream;
            if (!adjacent)
                this.resetContinuity();
            this.previous = { at: f.at, count: w.count, revision: src.revision, life: f.life, stream: f.stream };
            // An individually committed virus consumption can count on a joined life.
            for (const id of virusIds) {
                if (this.p.hunter >= 15)
                    break;
                if (!this.hunterIds.has(id)) {
                    this.hunterIds.add(id);
                    this.add('hunter');
                }
            }
            if (adjacent && old) {
                // The evidence builder marks ambiguous split/virus combinations incomplete.
                // A same-commit pop followed exclusively by natural merges is an observable pattern, not lineage.
                const manual = s.some(e => e.kind === 'split');
                if (this.recovery) {
                    if (lost || manual || w.births !== 0 || w.count !== old.count - merges)
                        this.recovery = false;
                    else if (w.count === 1 && old.count > 1 && merges > 0) {
                        this.add('recovery');
                        this.recovery = false;
                    }
                }
                if (!this.recovery && this.p.recovery < 3 && old.count < 8 && w.count >= 8 && virusCount === 1 &&
                    w.births === w.count - old.count && !manual && !lost && merges === 0)
                    this.recovery = true;
                // Each extra virus must arrive in an update that begins and ends at the cell cap.
                if (old.count !== src.cellsMax || w.count !== src.cellsMax || lost || merges > 0 || w.births > 0) {
                    this.maximum = 0;
                    this.farmIds.clear();
                }
                else {
                    for (const id of virusIds) {
                        if (this.maximum >= 10)
                            break;
                        if (!this.farmIds.has(id)) {
                            this.farmIds.add(id);
                            this.maximum++;
                        }
                    }
                    this.best('capacity', this.maximum);
                    if (this.maximum === 10 && w.mass >= 15000)
                        this.p.farm = 1;
                }
            }
            if (this.p.shield < 5)
                this.updateShield(f, o.ownCells, o.cells, o.eats, lost || merges > 0 || w.births > 0);
            if (this.p.predator < 5)
                this.updatePredator(f, s, combat, o.cells, o.eats);
            return mask(this.p);
        }
        updateShield(f, ownCells, deltas, eats, broken) {
            // Continuous complete deltas retain unchanged visible viruses until removal/eat.
            // Unknown owner is not promoted to a proven player identity.
            const opponents = new Map();
            for (const d of deltas) {
                if (d.type === 'virus') {
                    if (d.change === 'removed' || d.change === 'eaten') {
                        this.viruses.delete(d.id);
                        continue;
                    }
                    const v = point(d, f.at);
                    if (v) {
                        if (!this.viruses.has(v.id) && this.viruses.size >= 128) {
                            // Evict the oldest insertion, never grow a cache with the visible world.
                            const first = this.viruses.keys().next().value;
                            if (first !== undefined)
                                this.viruses.delete(first);
                        }
                        this.viruses.delete(v.id);
                        this.viruses.set(v.id, v);
                    }
                    else
                        this.viruses.delete(d.id);
                }
                else if (d.type === 'player' && (d.change === 'removed' || d.change === 'eaten' || d.owner !== null)) {
                    opponents.delete(d.id);
                }
                else if (d.type === 'player' && d.owner === null && (d.change === 'add' || d.change === 'update')) {
                    const v = point(d, f.at);
                    if (v)
                        opponents.set(v.id, v);
                    else
                        opponents.delete(d.id);
                }
            }
            for (const e of eats) {
                this.viruses.delete(e.victim);
                opponents.delete(e.victim);
            }
            if (broken || ownCells.length !== 1) {
                this.shield = null;
                return;
            }
            const local = { ...ownCells[0], t: f.at }, a = this.shield;
            if (a) {
                const virus = this.viruses.get(a.virus), enemy = opponents.get(a.enemy);
                if (!virus || local.id !== a.own || f.at - a.start > 3000 ||
                    deltas.some(d => d.id === a.enemy && (d.change === 'removed' || d.change === 'eaten')) || eats.some(e => e.victim === a.enemy)) {
                    this.shield = null;
                    return;
                }
                if (enemy && f.at - a.start >= 500 && distance(local, enemy) >= a.distance + 2 * a.radius &&
                    distance(local, { x: a.enemyX, y: a.enemyY }) >= a.distance + a.radius && distance(local, enemy) >= 3 * (local.r + enemy.r)) {
                    this.add('shield');
                    this.shield = null;
                    this.shieldCooldown = f.at + 5000;
                }
                return;
            }
            if (f.at < this.shieldCooldown)
                return;
            // One nearby nonlocal cell, not a quadratic scan of the visible world.
            let enemy, best = Infinity;
            for (const e of opponents.values()) {
                const d = distance(local, e);
                if (e.mass >= local.mass * 2 && d >= local.r + e.r && d <= 3 * (local.r + e.r) && d < best) {
                    enemy = e;
                    best = d;
                }
            }
            if (!enemy)
                return;
            for (const v of this.viruses.values()) {
                if (covered(local, enemy, v)) {
                    this.shield = { enemy: enemy.id, virus: v.id, own: local.id, start: f.at, distance: best, radius: local.r, enemyX: enemy.x, enemyY: enemy.y };
                    break;
                }
            }
        }
        updatePredator(f, events, combat, deltas, eats) {
            this.opportunities = this.opportunities.filter(e => f.at - e.at <= 10000);
            const latest = new Map();
            for (const e of events)
                if (e.kind === 'virus') {
                    // A later or ambiguous contact supersedes an earlier episode.
                    latest.set(e.eater, latest.has(e.eater) ? null : e);
                }
            const eaten = new Set();
            for (const e of combat) {
                if (e.kind !== 'enemy' || e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner))
                    continue;
                eaten.add(e.victim);
                const i = this.opportunities.findIndex(p => p.owner === e.victimOwner && p.eater === e.victim);
                if (i < 0)
                    continue;
                const p = this.opportunities[i];
                this.opportunities.splice(i, 1);
                // Packet order alone cannot establish chronology within a commit. Match the exact
                // cell and require a substantial but reduced mass, not guessed sibling fragments.
                if (this.p.predator < 5 && p.seq < f.seq && !latest.has(e.victim) && !this.creditedEnemies.has(e.victim) && e.mass >= p.mass * .5 && e.mass <= p.mass * .8) {
                    this.creditedEnemies.add(e.victim);
                    this.add('predator');
                }
            }
            const departed = new Set(deltas.filter(d => d.change === 'removed' || d.change === 'eaten').map(d => d.id));
            for (const e of eats)
                departed.add(e.victim);
            for (const id of eaten)
                departed.add(id);
            this.opportunities = this.opportunities.filter(p => !departed.has(p.eater));
            for (const [id, e] of latest) {
                this.opportunities = this.opportunities.filter(p => p.eater !== id);
                if (!e || departed.has(id) || this.creditedEnemies.has(id) || !e.ordinaryNearby || !A.independent(f, e.eaterOwner) || !finiteMass(e.beforeMass) || e.beforeMass <= 0 ||
                    this.opportunities.some(p => p.virus === e.virus))
                    continue;
                if (this.opportunities.length >= 8) {
                    this.opportunities = [];
                    return;
                }
                this.opportunities.push({ owner: e.eaterOwner, eater: id, virus: e.virus, at: f.at, seq: f.seq, mass: e.beforeMass });
            }
        }
    }
    function objectives(p, slot) {
        const row = (id, label) => ({ id, label, current: p[id], target: caps[id], done: p[id] >= caps[id], unit: 'count' });
        switch (slot) {
            case 1: return [row('hunter', 'Viruses consumed')];
            case 2: return [row('recovery', 'Completed virus-to-merge recoveries')];
            case 3: return [row('shield', 'Observed cover escapes')];
            case 4: return [row('capacity', 'Best uninterrupted extra virus count'), row('farm', '10 extra viruses and 15,000 mass in the same cap run')];
            case 5: return [row('predator', 'Matched post-virus captures')];
        }
    }
    DailyTrophies.registerDay(A.defineGroupedDay({ date: '01-16', revision: 1, schema: 2, capabilities, create: initial => new January16(initial), restore, project: f => f, objectives }));
})();
