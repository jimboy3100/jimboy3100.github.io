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
import vm = require('vm');

function globalContext<T extends Record<string, unknown>>(props?: T): vm.Context & T {
    const vmConsts = (vm as unknown as { constants?: { DONT_CONTEXTIFY?: unknown } }).constants;
    const flag = vmConsts && vmConsts.DONT_CONTEXTIFY;
    if (!flag) return vm.createContext(props || {}) as vm.Context & T;
    const createCtx = vm.createContext as (contextObject?: unknown) => vm.Context;
    const g = createCtx(flag) as vm.Context & Record<string, unknown>;
    for (const k of Object.keys(props || {})) {
        const d = Object.getOwnPropertyDescriptor(g, k);
        if (d && !d.writable && !d.set && !d.configurable) continue;
        Object.defineProperty(g, k, {
            value: (props as Record<string, unknown>)[k],
            writable: true,
            enumerable: true,
            configurable: true
        });
    }
    return g as vm.Context & T;
}

const api = { globalContext };
export = api;
