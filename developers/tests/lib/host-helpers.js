/* The engine's server address helpers (_lmAddrParts, _lmAddrHostIs of
 * LMexpress/engine/core/stats/history-badges.js), read from that file, for the tests that run
 * ws-client.js / app-menu.js code in a stubbed scope (the page has them from history-badges.js,
 * which loads first). hostHelpers() -> { _lmAddrParts, _lmAddrHostIs } */
'use strict';
const { readSource } = require('./source-paths');

let cached = null;
function hostHelpers() {
    if (cached) return cached;
    const src = readSource('LMexpress/engine/core/stats/history-badges.js').replace(/\r\n/g, '\n');
    const a = src.indexOf('function _lmAddrParts('), end = 'window._lmAddrHostIs = _lmAddrHostIs;', b = src.indexOf(end, a);
    if (a < 0 || b < 0) throw new Error('code not found: _lmAddrParts / _lmAddrHostIs in history-badges.js');
    const body = src.slice(a, b).replace(/^window\._lm\w+ = _lm\w+;$/gm, '');
    cached = new Function('URL', body + '\nreturn { _lmAddrParts: _lmAddrParts, _lmAddrHostIs: _lmAddrHostIs };')(URL);
    return cached;
}
module.exports = { hostHelpers };
