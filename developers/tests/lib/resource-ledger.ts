/* Resource ledgers for leak tests (developers/tests/soak.js and others): fakes that keep every
 * resource a module takes until it gives it back, so a test can count what is left after a round.
 * - clock(): pending setTimeout / setInterval, run in time order by advance(ms);
 * - listeners(): added event listeners per type (addEventListener / removeEventListener);
 * - sockets(): a fake WebSocket class whose open instances are kept until close() or drop();
 * - frames(): requestAnimationFrame / cancelAnimationFrame, step() runs the pending frames once;
 * - observers(): MutationObserver / ResizeObserver / IntersectionObserver, observing until
 *   unobserve() of every target or disconnect();
 * - objectURLs(): URL.createObjectURL / revokeObjectURL;
 * - ledger(): one of each, snapshot() of all counts and diff(a, b) of two snapshots (only the
 *   counts that changed, so a round that gives everything back diffs to {}).
 * Nothing is executed when this file is loaded. */
'use strict';

export interface TimerEntry { fn: () => void; at: number; every: number }
export interface Clock {
    now: number; seq: number; live: Map<number, TimerEntry>;
    setTimeout(fn: () => void, ms?: number): number;
    setInterval(fn: () => void, ms?: number): number;
    clear(id: number): void;
    advance(ms: number): void;
    count(): { to: number; iv: number };
}
/* a fake clock that keeps every pending timeout and interval */
export function clock(): Clock {
    const c: Clock = {
        now: 1e9, seq: 0, live: new Map<number, TimerEntry>(),
        setTimeout: (fn, ms) => { const id = ++c.seq; c.live.set(id, { fn, at: c.now + (+ms! || 0), every: 0 }); return id; },
        setInterval: (fn, ms) => { const id = ++c.seq; c.live.set(id, { fn, at: c.now + Math.max(1, +ms! || 0), every: Math.max(1, +ms! || 0) }); return id; },
        clear: (id) => { c.live.delete(id); },
        advance: (ms) => {
            const end = c.now + ms;
            for (let fired = 0; ; fired++) {
                if (fired > 200000) throw new Error('timers keep firing: a leak');
                let id = 0, t: TimerEntry | null = null;
                for (const [k, v] of c.live) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
                if (!t) break;
                c.now = t.at;
                if (t.every) t.at += t.every; else c.live.delete(id);
                t.fn();
            }
            c.now = end;
        },
        count: () => { let to = 0, iv = 0; for (const v of c.live.values()) { if (v.every) iv++; else to++; } return { to, iv }; }
    };
    return c;
}

export interface Listeners {
    m: Map<string, Set<unknown>>;
    add(t: string, f: unknown): void;
    remove(t: string, f: unknown): void;
    size(): number;
}
/* added listeners per event type; the same function twice for one type counts once, as in the DOM */
export function listeners(): Listeners {
    const m = new Map<string, Set<unknown>>();
    return {
        m,
        add(t: string, f: unknown) { if (!m.has(t)) m.set(t, new Set()); m.get(t)!.add(f); },
        remove(t: string, f: unknown) { if (m.has(t)) m.get(t)!.delete(f); },
        size(): number { let n = 0; for (const s of m.values()) n += s.size; return n; }
    };
}

export interface LedgerSocket {
    url: string; readyState: number; sent: number;
    onopen?: () => void; onclose?: (ev: { code: number }) => void; onmessage?: unknown;
    CONNECTING: number; OPEN: number; CLOSING: number; CLOSED: number;
    send(): void; close(): void;
}
export interface LedgerSocketClass {
    new(url: string): LedgerSocket;
    readonly CONNECTING: number; readonly OPEN: number; readonly CLOSING: number; readonly CLOSED: number;
}
export interface Sockets {
    WebSocket: LedgerSocketClass;
    live: Set<LedgerSocket>;
    /* the server drops the socket: closed, out of the ledger, its onclose sees the code */
    drop(s: LedgerSocket, code?: number): void;
    size(): number;
}
/* a fake WebSocket: an instance is in live from its construction until close() or drop() */
export function sockets(): Sockets {
    const live = new Set<LedgerSocket>();
    class WS implements LedgerSocket {
        url: string; readyState = 0; sent = 0;
        onopen?: () => void; onclose?: (ev: { code: number }) => void; onmessage?: unknown;
        static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
        CONNECTING!: number; OPEN!: number; CLOSING!: number; CLOSED!: number;
        constructor(url: string) { this.url = url; live.add(this); }
        send() { this.sent++; }
        close() { if (this.readyState !== 3) { this.readyState = 3; live.delete(this); } }
    }
    WS.prototype.CONNECTING = 0; WS.prototype.OPEN = 1; WS.prototype.CLOSING = 2; WS.prototype.CLOSED = 3;
    return {
        WebSocket: WS, live,
        drop(s, code) { s.readyState = 3; live.delete(s); if (s.onclose) s.onclose({ code: code === undefined ? 1006 : code }); },
        size: () => live.size
    };
}

export interface Frames {
    live: Map<number, (ts: number) => void>;
    requestAnimationFrame(fn: (ts: number) => void): number;
    cancelAnimationFrame(id: number): void;
    /* runs every frame pending now once (a frame it requests waits for the next step) */
    step(ts?: number): void;
    size(): number;
}
export function frames(now?: () => number): Frames {
    const live = new Map<number, (ts: number) => void>();
    let seq = 0;
    return {
        live,
        requestAnimationFrame(fn) { const id = ++seq; live.set(id, fn); return id; },
        cancelAnimationFrame(id) { live.delete(id); },
        step(ts) {
            const t = ts === undefined ? (now ? now() : 0) : ts;
            const due = [...live];
            live.clear();
            for (const [, fn] of due) fn(t);
        },
        size: () => live.size
    };
}

export interface LedgerObserver {
    readonly targets: Set<unknown>;
    observe(target: unknown): void;
    unobserve(target: unknown): void;
    disconnect(): void;
    takeRecords(): unknown[];
}
export type LedgerObserverClass = new (cb: (entries: unknown[], observer: LedgerObserver) => void) => LedgerObserver;
export interface Observers {
    MutationObserver: LedgerObserverClass;
    ResizeObserver: LedgerObserverClass;
    IntersectionObserver: LedgerObserverClass;
    /* the observers observing at least one target */
    live: Set<LedgerObserver>;
    /* calls every live observer (of a target, when one is given) with the entries */
    notify(entries?: unknown[], target?: unknown): void;
    size(): number;
}
export function observers(): Observers {
    const live = new Set<LedgerObserver>();
    const callbacks = new Map<LedgerObserver, (entries: unknown[], observer: LedgerObserver) => void>();
    class Obs implements LedgerObserver {
        readonly targets = new Set<unknown>();
        constructor(cb: (entries: unknown[], observer: LedgerObserver) => void) { callbacks.set(this, cb); }
        observe(target: unknown) { this.targets.add(target); live.add(this); }
        unobserve(target: unknown) { this.targets.delete(target); if (!this.targets.size) live.delete(this); }
        disconnect() { this.targets.clear(); live.delete(this); }
        takeRecords(): unknown[] { return []; }
    }
    class MutationObs extends Obs { }
    class ResizeObs extends Obs { }
    class IntersectionObs extends Obs { }
    return {
        MutationObserver: MutationObs, ResizeObserver: ResizeObs, IntersectionObserver: IntersectionObs, live,
        notify(entries, target) {
            for (const o of [...live]) if (target === undefined || o.targets.has(target)) callbacks.get(o)!(entries || [], o);
        },
        size: () => live.size
    };
}

export interface ObjectURLs {
    live: Map<string, unknown>;
    createObjectURL(obj: unknown): string;
    revokeObjectURL(url: string): void;
    size(): number;
}
export function objectURLs(): ObjectURLs {
    const live = new Map<string, unknown>();
    let seq = 0;
    return {
        live,
        createObjectURL(obj) { const url = 'blob:ledger/' + (++seq); live.set(url, obj); return url; },
        revokeObjectURL(url) { live.delete(String(url)); },
        size: () => live.size
    };
}

export type Snapshot = Record<string, number>;
/* the counts that differ between two snapshots, as b - a; {} when nothing changed */
export function diff(a: Snapshot, b: Snapshot): Snapshot {
    const d: Snapshot = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const v = (b[k] || 0) - (a[k] || 0);
        if (v) d[k] = v;
    }
    return d;
}

export interface Ledger {
    clock: Clock; listeners: Listeners; sockets: Sockets; frames: Frames; observers: Observers; objectURLs: ObjectURLs;
    /* the browser globals of these fakes, to assign onto a vm context or a fake window */
    globals(): Record<string, unknown>;
    snapshot(): Snapshot;
    diff(a: Snapshot, b?: Snapshot): Snapshot;
}
export function ledger(): Ledger {
    const C = clock(), L = listeners(), W = sockets(), F = frames(() => C.now), O = observers(), U = objectURLs();
    const snapshot = (): Snapshot => {
        const c = C.count();
        return { timeouts: c.to, intervals: c.iv, frames: F.size(), listeners: L.size(), sockets: W.size(), observers: O.size(), objectURLs: U.size() };
    };
    return {
        clock: C, listeners: L, sockets: W, frames: F, observers: O, objectURLs: U,
        globals: () => ({
            setTimeout: C.setTimeout, setInterval: C.setInterval, clearTimeout: C.clear, clearInterval: C.clear,
            requestAnimationFrame: F.requestAnimationFrame, cancelAnimationFrame: F.cancelAnimationFrame,
            addEventListener: L.add, removeEventListener: L.remove,
            WebSocket: W.WebSocket,
            MutationObserver: O.MutationObserver, ResizeObserver: O.ResizeObserver, IntersectionObserver: O.IntersectionObserver
        }),
        snapshot,
        diff: (a, b) => diff(a, b || snapshot())
    };
}
