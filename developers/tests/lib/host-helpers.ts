/* The engine's server address helpers (_lmAddrParts, _lmServerKey, _lmAddrHostIs of
 * LMexpress/engine/core/stats/history-badges.js), read from that file, for the tests that run
 * ws-client.js / app-menu.js / server-search.js / auto-join.js / server-browser.js code in a stubbed
 * scope (the page has them from history-badges.js, which loads first).
 * hostHelpers() -> { _lmAddrParts, _lmAddrHostIs, _lmServerKey } */
'use strict';
import sourcePaths = require('./source-paths');
const { readSource } = sourcePaths;

interface AddrParts {
    host: string;
    port: string;
    path?: string;
}
interface HostHelpersApi {
    _lmAddrParts(url: string): AddrParts | null;
    _lmAddrHostIs(host: string, domain: string): boolean;
    _lmServerKey(u: unknown, arena?: boolean): string;
}

let cached: HostHelpersApi | null = null;

function hostHelpers(): HostHelpersApi {
    if (cached) return cached;
    const src = readSource('LMexpress/engine/core/stats/history-badges.js').replace(/\r\n/g, '\n');
    const a = src.indexOf('function _lmAddrParts('), end = 'window._lmAddrHostIs = _lmAddrHostIs;', b = src.indexOf(end, a);
    const k = src.indexOf('function _lmServerKey(', a);
    if (a < 0 || b < 0 || k < 0 || k > b) throw new Error('code not found: _lmAddrParts / _lmServerKey / _lmAddrHostIs in history-badges.js');
    const body = src.slice(a, b).replace(/^window\._lm\w+ = _lm\w+;$/gm, '');
    const fn = new Function('URL', body + '\nreturn { _lmAddrParts: _lmAddrParts, _lmAddrHostIs: _lmAddrHostIs, _lmServerKey: _lmServerKey };') as (u: typeof URL) => HostHelpersApi;
    cached = fn(URL);
    return cached;
}

const api = { hostHelpers };
export = api;
