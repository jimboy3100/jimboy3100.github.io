/* Internal hook channel (event-driven EV-2): window._lmHooks of LMexpress/engine/core/boot/lib-guard.js,
 * run in a vm next to the real LMEvents. Dispatch is synchronous and in registration order; payloads are
 * passed as they are (not frozen, no context) and are delivered while _lmReplayQuiet is set (LMEvents
 * delivers nothing then); a throwing listener does not stop the next one and is warned once; off removes;
 * has() is false while a hook has no listener; emit does nothing while nobody listens; LMEvents (_has,
 * its listeners) is unaffected by hook listeners. node developers/tests/lmhooks.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');

const src = sourcePaths.readSource('LMexpress/engine/core/boot/lib-guard.js');

let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + String(info) + ')'));
    if (!c) fail++;
};

type Listener = (data: unknown) => unknown;
interface Hooks {
    _lm: number;
    on(name: string | number, fn: Listener | string): Hooks;
    off(name: string, fn: Listener): Hooks;
    emit(name: string, data?: unknown): void;
    has(name: string): boolean;
}
interface Events {
    on(name: string, fn: Listener): Events;
    off(name: string, fn: Listener): Events;
    emit(name: string, data: Record<string, unknown>): void;
    _has(name: string): boolean;
}
interface Ctx {
    window?: Ctx;
    console: { warn(...a: unknown[]): void };
    _lmHooks?: Hooks;
    LMEvents?: Events;
    _lmReplayQuiet?: boolean;
    Object: ObjectConstructor;
    WeakSet: WeakSetConstructor;
}

const evStart = src.indexOf('/* LMEvents: hooks for user scripts');
const hkStart = src.indexOf('/* _lmHooks:');
const hkEnd = src.indexOf('/* lmStateCell:');
check('_lmHooks follows LMEvents in lib-guard.js', evStart > 0 && hkStart > evStart && hkEnd > hkStart, [evStart, hkStart, hkEnd].join());
if (!(evStart > 0 && hkStart > evStart && hkEnd > hkStart)) process.exit(1);
const eventsBlock = src.slice(evStart, hkStart), hooksBlock = src.slice(hkStart, hkEnd);

function make() {
    const warns: string[] = [];
    const ctx: Ctx = { console: { warn: (...a: unknown[]) => { warns.push(a.map(String).join(' ')); } }, Object, WeakSet };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(eventsBlock, ctx);
    vm.runInContext(hooksBlock, ctx);
    const H = ctx._lmHooks, E = ctx.LMEvents;
    if (!H || !E) throw new Error('lib-guard.js did not create _lmHooks and LMEvents');
    return { ctx, H, E, warns };
}

/* the object: frozen, non-enumerable and non-configurable on window, kept when the file runs again */
{
    const t = make();
    const d = Object.getOwnPropertyDescriptor(t.ctx, '_lmHooks');
    check('window._lmHooks exists with on / off / emit / has', !!t.H && t.H._lm === 1 &&
        ['on', 'off', 'emit', 'has'].every(k => typeof Reflect.get(t.H, k) === 'function'));
    check('frozen, not writable, not configurable, not enumerable (internal: not a public name)', Object.isFrozen(t.H) && !!d &&
        d.writable === false && d.configurable === false && d.enumerable === false);
    const seen: string[] = [];
    t.H.on('again', () => { seen.push('first'); });
    vm.runInContext(hooksBlock, t.ctx);
    t.H.emit('again');
    check('running the file again keeps the first object and its listeners', t.ctx._lmHooks === t.H && seen.join() === 'first');
    check('on and off are chainable; a non-string name or a non-function listener is ignored',
        t.H.on(1, () => { }) === t.H && t.H.on('x', 'not a function') === t.H && !t.H.has('x') && !t.H.has('1') &&
        t.H.off('none', () => { }) === t.H);
}

/* dispatch: synchronous, in registration order, the payload as it is */
{
    const t = make();
    const order: string[] = [];
    const payload = { n: 1, inner: { v: 2 } };
    const got: unknown[] = [];
    t.H.on('step', (d) => { order.push('a'); got.push(d); });
    t.H.on('step', () => { order.push('b'); });
    t.H.on('other', () => { order.push('other'); });
    t.H.on('step', () => { order.push('c'); });
    t.H.emit('step', payload);
    check('dispatch is synchronous and in registration order (only the hook emitted)', order.join() === 'a,b,c', order.join());
    check('the payload is passed as it is: same object, not frozen, no context added',
        got[0] === payload && !Object.isFrozen(payload) && !Object.isFrozen(payload.inner) && !('context' in payload));
    const late: string[] = [];
    const lateFn = () => { late.push('late'); };
    const first = () => { late.push('first'); t.H.on('mid', lateFn); t.H.off('mid', second); };
    const second = () => { late.push('second'); };
    t.H.on('mid', first); t.H.on('mid', second);
    t.H.emit('mid');
    const run1 = late.join();
    late.length = 0;
    t.H.emit('mid');
    check('a listener added or removed during an emit takes effect from the next emit', run1 === 'first,second' && late.join() === 'first,late', run1 + ' / ' + late.join());
}

/* the quiet replay rebuild: hooks are delivered, LMEvents is not */
{
    const t = make();
    const heard: string[] = [];
    t.H.on('replayWorldReset', () => { heard.push('hook'); });
    t.E.on('spawn', () => { heard.push('event'); });
    t.ctx._lmReplayQuiet = true;
    t.H.emit('replayWorldReset', {});
    t.E.emit('spawn', { time: 1 });
    check('delivered while _lmReplayQuiet is set (LMEvents stays quiet then)', heard.join() === 'hook', heard.join());
}

/* a throwing listener: isolated, warned once */
{
    const t = make();
    const ran: string[] = [];
    const boom = () => { ran.push('boom'); throw new Error('listener broke'); };
    t.H.on('tick', boom);
    t.H.on('tick', () => { ran.push('next'); });
    let threw = false;
    try { t.H.emit('tick', 1); t.H.emit('tick', 2); t.H.emit('tick', 3); } catch (e) { threw = true; }
    check('a throwing listener does not stop the next one, nor reach the emitter', !threw && ran.join() === 'boom,next,boom,next,boom,next', ran.join());
    const mine = t.warns.filter(w => /"tick" hook listener failed/.test(w));
    check('the failure is warned once, however often it throws', mine.length === 1 && t.warns.length === 1 && /listener broke/.test(mine[0]), t.warns.join(' | '));
}

/* off, has */
{
    const t = make();
    check('has() is false for a hook nobody listens to', t.H.has('step') === false && t.H.has('') === false);
    const calls: string[] = [];
    const a = () => { calls.push('a'); }, b = () => { calls.push('b'); };
    t.H.on('step', a).on('step', b);
    check('has() is true while it has a listener', t.H.has('step') === true);
    t.H.off('step', a);
    t.H.emit('step');
    check('off removes that listener only', calls.join() === 'b' && t.H.has('step') === true, calls.join());
    t.H.off('step', b);
    t.H.emit('step');
    check('off of the last listener: nothing is called, has() is false again', calls.join() === 'b' && t.H.has('step') === false, calls.join());
}

/* no listener: emit does nothing, not even read the payload */
{
    const t = make();
    let touched = 0;
    const spy = new Proxy({}, {
        get() { touched++; return undefined; }, has() { touched++; return false; }, ownKeys() { touched++; return []; },
        getOwnPropertyDescriptor() { touched++; return undefined; }, getPrototypeOf() { touched++; return null; }
    });
    t.H.emit('nobody', spy);
    t.H.on('somebody', () => { });
    t.H.emit('nobody', spy);
    check('emit with no listener returns at once (the payload is not touched)', touched === 0 && t.warns.length === 0, touched);
}

/* LMEvents is unaffected by hook listeners, and the other way round */
{
    const t = make();
    const heard: string[] = [];
    t.H.on('spawn', () => { heard.push('hook'); });
    check('LMEvents._has is unaffected by a hook listener of the same name', t.E._has('spawn') === false && t.H.has('spawn') === true);
    t.E.emit('spawn', { time: 1 });
    check('an LMEvents emit does not reach hook listeners', heard.length === 0, heard.join());
    t.E.on('death', () => { heard.push('event'); });
    check('_lmHooks.has is unaffected by an LMEvents listener', t.H.has('death') === false && t.E._has('death') === true);
    t.H.emit('death', {});
    t.H.emit('spawn', {});
    check('a hook emit does not reach LMEvents listeners', heard.join() === 'hook', heard.join());
}

console.log(fail ? fail + ' FAILED' : 'all _lmHooks checks passed');
process.exit(fail ? 1 : 0);
