"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.day = void 0;
const day_1 = require("../../contracts/day");
const january01_1 = require("./january01");
exports.day = (0, day_1.defineDay)({ date: '01-01', revision: 1, schema: 1,
    capabilities: ['source.agario.live', 'ownership', 'lifecycle', 'world.cells', 'combat.accounting', 'combat.eats', 'merge.natural', 'rank.fresh'],
    create: initial => new january01_1.January01(initial), restore: january01_1.restoreProgress,
    project(f) {
        const w = f.world, r = f.rank;
        if (!w || !w.cells || w.births === undefined || !r || !f.combat)
            throw Error('Missing world/combat/rank evidence');
        return { life: f.life, segment: f.stream, seq: f.seq, at: f.at, localLife: f.localLife, ownedLives: f.ownedLives, eligible: f.eligible, continuity: f.continuity, spawnConfirmed: f.spawnConfirmed, ownBirths: w.births, own: w.cells, eats: f.combat, rankOwner: r.owner, rank: r.rank, rankFresh: r.fresh, population: r.population, rankEpoch: r.epoch };
    },
    objectives: (p, s) => (0, january01_1.objectives)(p, s).map(o => ({ id: o.id, label: o.id.replace(/-/g, " "), current: o.value, target: o.target, done: o.value >= o.target, unit: o.unit })),
    settle: (m, complete) => m.closeCombatSegment(complete).reduce((mask, slot) => mask | (1 << (slot - 1)), 0),
});
