// A cell seen by a bot: botcore.js (shared with Legend Mod's browser bots).
interface BotEntityCtor {
    new (): {
        id: number;
        x: number;
        y: number;
        size: number;
        name: string;
        isVirus: boolean;
        isPellet: boolean;
    };
}
let entityCore: { Entity: BotEntityCtor };
try {
    entityCore = require('./botcore') as { Entity: BotEntityCtor };
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        entityCore = require('../botcore') as { Entity: BotEntityCtor };
    } else {
        throw e;
    }
}
export = entityCore.Entity;
