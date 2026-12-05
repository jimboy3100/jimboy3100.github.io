/* Self-test of the resource ledgers (developers/tests/lib/resource-ledger.ts) and of the listener
 * bookkeeping of developers/tests/lib/fakedom.ts: a listener, a timeout, an interval, an animation
 * frame, a socket, an observer and an object URL are added, the snapshot diff counts each of them,
 * and after they are all given back the diff is {} again. A leak (a listener or an observer never
 * taken off) stays in the diff.
 * node developers/tests/resourceledger.js */
'use strict';
import R = require('./lib/resource-ledger');
import fakedom = require('./lib/fakedom');

let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/* ---- add then remove one of each: the diff is back to {} ---- */
{
    const L = R.ledger(), g = L.globals() as {
        setTimeout(f: () => void, ms?: number): number; setInterval(f: () => void, ms?: number): number;
        clearTimeout(id: number): void; clearInterval(id: number): void;
        requestAnimationFrame(f: (ts: number) => void): number; cancelAnimationFrame(id: number): void;
        addEventListener(t: string, f: unknown): void; removeEventListener(t: string, f: unknown): void;
        WebSocket: R.LedgerSocketClass; MutationObserver: R.LedgerObserverClass; ResizeObserver: R.LedgerObserverClass;
    };
    const base = L.snapshot();
    check('a fresh ledger has nothing pending', Object.values(base).every((v) => v === 0) && same(L.diff(base), {}), JSON.stringify(base));
    const onKey = (): void => { }, target = {};
    let ticks = 0, framesRun = 0, seen = 0;
    g.addEventListener('keydown', onKey);
    g.addEventListener('keydown', onKey); /* the same function twice is one listener, as in the DOM */
    const to = g.setTimeout(() => { }, 1000), iv = g.setInterval(() => { ticks++; }, 100);
    const raf = g.requestAnimationFrame(() => { framesRun++; });
    const ws = new g.WebSocket('wss://example.invalid/');
    const mo = new g.MutationObserver(() => { seen++; }), ro = new g.ResizeObserver(() => { seen++; });
    mo.observe(target); ro.observe(target);
    const url = L.objectURLs.createObjectURL({ size: 1 });
    const added = L.diff(base);
    check('the diff counts each added resource', same(added, { timeouts: 1, intervals: 1, frames: 1, listeners: 1, sockets: 1, observers: 2, objectURLs: 1 }), JSON.stringify(added));
    L.clock.advance(250);
    L.observers.notify([{ type: 'attributes' }], target);
    check('the interval runs on the fake clock, the observers are notified', ticks === 2 && seen === 2, ticks + '/' + seen);
    g.removeEventListener('keydown', onKey);
    g.clearTimeout(to); g.clearInterval(iv);
    g.cancelAnimationFrame(raf);
    ws.close();
    mo.disconnect(); ro.unobserve(target);
    L.objectURLs.revokeObjectURL(url);
    check('after removing the listener, interval, observer and the rest the diff is {}', same(L.diff(base), {}), JSON.stringify(L.diff(base)));
    check('a cancelled frame never runs', (L.frames.step(), framesRun === 0), framesRun);
}

/* ---- what is not given back stays in the diff ---- */
{
    const L = R.ledger(), base = L.snapshot();
    const f = (): void => { };
    L.listeners.add('resize', f);
    L.clock.setInterval(() => { }, 50);
    new L.observers.IntersectionObserver(() => { }).observe({});
    const frame = L.frames.requestAnimationFrame(() => { L.frames.requestAnimationFrame(() => { }); });
    L.frames.step();
    const ws = new L.sockets.WebSocket('wss://example.invalid/');
    let closed = 0;
    ws.onclose = (ev) => { closed = ev.code; };
    L.sockets.drop(ws);
    check('a leaked listener, interval, observer and re-armed frame stay in the diff, a dropped socket does not',
        same(L.diff(base), { intervals: 1, frames: 1, listeners: 1, observers: 1 }) && closed === 1006 && frame === 1, JSON.stringify(L.diff(base)) + ' ' + closed);
    check('diff() of two snapshots is b - a over the keys of both', same(R.diff({ a: 1, b: 2 }, { b: 2, c: 3 }), { a: -1, c: 3 }));
}

/* ---- fakedom: removeEventListener really removes, listenerCount counts what is left ---- */
{
    const doc = fakedom.makeDoc(), el = doc.createElement('div');
    const a = (): void => { }, b = (): void => { };
    el.addEventListener('click', a); el.addEventListener('click', b); el.addEventListener('keyup', a);
    doc.addEventListener('visibilitychange', a);
    check('fakedom: listenerCount counts per type and in all', el.listenerCount('click') === 2 && el.listenerCount() === 3 && doc.listenerCount() === 1,
        el.listenerCount('click') + '/' + el.listenerCount() + '/' + doc.listenerCount());
    let ran = 0;
    const once = (): void => { ran++; el.removeEventListener('click', once); };
    el.addEventListener('click', once);
    (el._ls.click || []).forEach((f) => f());
    (el._ls.click || []).forEach((f) => f());
    el.removeEventListener('click', a); el.removeEventListener('keyup', a); el.removeEventListener('click', b);
    doc.removeEventListener('visibilitychange', a);
    el.removeEventListener('click', b); /* removing twice is harmless */
    check('fakedom: removeEventListener takes the listener off (a handler can remove itself while the list runs)',
        ran === 1 && el.listenerCount() === 0 && doc.listenerCount() === 0, ran + '/' + el.listenerCount() + '/' + doc.listenerCount());
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
