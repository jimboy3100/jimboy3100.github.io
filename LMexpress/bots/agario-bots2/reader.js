// Little-endian packet reader: botcore.js (shared with Legend Mod's browser bots).
try { module.exports = require('./botcore').Reader; } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') module.exports = require('../botcore').Reader; else throw e; }
