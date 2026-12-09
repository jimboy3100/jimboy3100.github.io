"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.day = void 0;
const day_1 = require("../../contracts/day");
const january02_1 = require("./january02");
exports.day = (0, day_1.defineDay)({ date: '01-02', revision: 1, schema: 1,
    capabilities: ['source.agario.live', 'ownership', 'lifecycle', 'world.mass', 'combat.eats', 'split.confirmed', 'virus.remote', 'interference'],
    create: initial => new january02_1.January02(initial), restore: january02_1.restoreProgress,
    project(f) { const w = f.world; if (!w || !f.splitInteractions)
        throw Error('Missing split/virus/world evidence'); return { life: f.life, segment: f.stream, seq: f.seq, at: f.at, localLife: f.localLife, ownedLives: f.ownedLives, eligible: f.eligible, continuity: f.continuity, spawnConfirmed: f.spawnConfirmed, ownMass: w.mass, ownCount: w.count, events: f.splitInteractions }; },
    objectives: (p, s) => (0, january02_1.objectives)(p, s).map(o => ({ id: o.id, label: o.id.replace(/-/g, " "), current: o.value, target: o.target, done: o.value >= o.target, unit: o.unit })),
});
