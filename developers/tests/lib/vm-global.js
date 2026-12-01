/* A vm context whose global is an ordinary global object (vm.constants.DONT_CONTEXTIFY, Node 22.8+),
 * with the given properties put on it, for node tests that run engine code in a vm many times.
 * vm.createContext(sandbox) puts an interceptor on every global read and write of the code it runs
 * (each goes through the sandbox object), which made camera, Full Map and parser loops 5-10 times
 * slower than the code itself. Here the returned object IS the context's global: what the test sets on
 * it is a global of the code, and the code's var / function declarations and global writes are
 * properties of it, as with a sandbox. Globals that cannot be written (Infinity, NaN, undefined)
 * keep the context's own, which are the same values. Older Node: vm.createContext(props).
 *   const { globalContext } = require('./lib/vm-global');
 *   const ctx = globalContext({ console, Math });   vm.runInContext(src, ctx); */
'use strict';
const vm = require('vm');

function globalContext(props) {
    const flag = vm.constants && vm.constants.DONT_CONTEXTIFY;
    if (!flag) return vm.createContext(props || {});
    const g = vm.createContext(flag);
    for (const k of Object.keys(props || {})) {
        const d = Object.getOwnPropertyDescriptor(g, k);
        if (d && !d.writable && !d.set && !d.configurable) continue;
        Object.defineProperty(g, k, { value: props[k], writable: true, enumerable: true, configurable: true });
    }
    return g;
}

module.exports = { globalContext };
