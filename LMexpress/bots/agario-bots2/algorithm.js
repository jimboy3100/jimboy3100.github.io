// Packet cipher and LZ4 decoder: botcore.js (shared with Legend Mod's browser bots).
try { module.exports = require('./botcore').algorithm; } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') module.exports = require('../botcore').algorithm; else throw e; }
