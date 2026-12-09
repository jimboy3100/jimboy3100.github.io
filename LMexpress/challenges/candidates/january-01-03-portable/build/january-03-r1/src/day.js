"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.day = void 0;
const day_1 = require("../../contracts/day");
const january03_1 = require("./january03");
exports.day = (0, day_1.defineDay)({ date: '01-03', revision: 1, schema: 1,
    capabilities: ['source.agario.live', 'ownership', 'lifecycle', 'combat.eats', 'split.confirmed', 'party.ownership', 'split.lineage', 'jump.motion', 'event.time-bounds', 'interference', 'source.agario.party'],
    create: initial => new january03_1.January03(initial), restore: january03_1.restoreProgress,
    project(f) { const c = f.cooperativeMotion; if (!c)
        throw Error('Missing cooperative motion evidence'); return { stream: f.stream, seq: f.seq, localLife: f.localLife, ownedLives: f.ownedLives, eligible: f.eligible, continuous: f.continuity, events: c.events, alive: c.alive, donorLeaves: c.donorLeaves }; },
    objectives: (p, s) => (0, january03_1.objectives)(p, s).map(o => ({ ...o, unit: 'count' })),
});
