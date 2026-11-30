// A cell seen by a bot: botcore.js (shared with Legend Mod's browser bots).
try { module.exports = require('./botcore').Entity; } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') module.exports = require('../botcore').Entity; else throw e; }
