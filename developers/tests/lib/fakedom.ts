/* A small fake document for running a module in a vm (developers/tests/ccpoll.js and the other
 * *poll.js tests): elements with children, ids, attributes and listeners; getElementById searches
 * the tree, querySelector finds '#id' selectors only. removeEventListener really removes, and
 * listenerCount(type?) on an element or the document counts what is still added (all types without
 * an argument), so a test can see a listener that is never taken off. */
'use strict';
import vm = require('vm');

interface FakeStyle {
    cssText: string;
    setProperty(k: string, v: string): void;
    removeProperty(k: string): void;
    [prop: string]: unknown;
}
interface FakeTextNode {
    textContent: string;
    parentNode: FakeElement | null;
}
type FakeChild = FakeElement | FakeTextNode;
interface FakeElement {
    tagName: string;
    id: string;
    className: string;
    textContent: string;
    title: string;
    type: string;
    value?: string;
    children: FakeChild[];
    parentNode: FakeElement | null;
    style: FakeStyle;
    dataset: Record<string, string>;
    attrs: Record<string, string>;
    _ls: Record<string, ((ev?: unknown) => void)[]>;
    readonly firstChild: FakeChild | null;
    readonly nextSibling: FakeChild | null;
    classList: {
        add(...cls: string[]): void;
        remove(...cls: string[]): void;
        toggle(cls: string, force?: boolean): void;
        contains(cls: string): boolean;
    };
    appendChild<T extends FakeChild>(c: T): T;
    insertBefore<T extends FakeChild>(c: T, ref: FakeChild | null): T;
    removeChild<T extends FakeChild>(c: T): T;
    setAttribute(k: string, v: string): void;
    getAttribute(k: string): string | null;
    removeAttribute(k: string): void;
    hasAttribute(k: string): boolean;
    addEventListener(t: string, f: (ev?: unknown) => void): void;
    removeEventListener(t: string, f?: (ev?: unknown) => void): void;
    listenerCount(t?: string): number;
    querySelector(sel: string): FakeElement | null;
    querySelectorAll(sel: string): FakeElement[];
    contains(x: FakeChild | null): boolean;
    closest(sel: string): FakeElement | null;
    getContext(): Record<string, unknown>;
    getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
    focus(): void;
    blur(): void;
    [key: string]: unknown;
}
interface FakeDocument {
    _ls: Record<string, ((ev?: unknown) => void)[]>;
    hidden: boolean;
    readyState: string;
    createElement(t: string): FakeElement;
    createElementNS?: (ns: string, t: string) => FakeElement;
    createTextNode(t: string): FakeTextNode;
    documentElement: FakeElement;
    body: FakeElement;
    head: FakeElement;
    getElementById(id: string): FakeElement | null;
    querySelector(sel: string): FakeElement | null;
    querySelectorAll(sel?: string): FakeElement[];
    addEventListener(t: string, f: (ev?: unknown) => void): void;
    removeEventListener(t?: string, f?: (ev?: unknown) => void): void;
    listenerCount(t?: string): number;
    activeElement: FakeElement;
}
interface FakeEvents {
    on(n: string, f: (d?: unknown) => void): void;
    off(n: string, f: (d?: unknown) => void): void;
    emit(n: string, d?: unknown): void;
    _has(n: string): boolean;
}
interface FakeEnvResult {
    ctx: Record<string, unknown>;
    doc: FakeDocument;
    intervals: Map<number, { f: () => void; ms: number }>;
    started(): number;
    flush(): void;
    tick(): void;
    evs: Record<string, ((d?: unknown) => void)[]>;
    run(src: string): unknown;
}

type FakeListeners = Record<string, ((ev?: unknown) => void)[]>;
/* a new list without f (the handlers being run keep their own copy), like the DOM's removeEventListener */
function removeListener(ls: FakeListeners, t: string | undefined, f: ((ev?: unknown) => void) | undefined): void {
    if (t === undefined || !f || !ls[t]) return;
    ls[t] = ls[t].filter(x => x !== f);
}
function countListeners(ls: FakeListeners, t?: string): number {
    if (t !== undefined) return (ls[t] || []).length;
    let n = 0;
    for (const k of Object.keys(ls)) n += (ls[k] || []).length;
    return n;
}

function makeEl(_doc: FakeDocument, tag?: string): FakeElement {
    const el: FakeElement = {
        tagName: String(tag || 'div').toUpperCase(), id: '', className: '', textContent: '', title: '', type: '',
        children: [], parentNode: null, style: { cssText: '', setProperty() { }, removeProperty() { } }, dataset: {}, attrs: {},
        _ls: {},
        get firstChild() { return this.children[0] || null; },
        get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.children.indexOf(this); return p.children[i + 1] || null; },
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild<T extends FakeChild>(c: T): T { return el.insertBefore(c, null); },
        insertBefore<T extends FakeChild>(c: T, ref: FakeChild | null): T {
            if (c.parentNode) c.parentNode.removeChild(c);
            const i = ref ? el.children.indexOf(ref) : -1;
            if (i >= 0) el.children.splice(i, 0, c); else el.children.push(c);
            c.parentNode = el; return c;
        },
        removeChild<T extends FakeChild>(c: T): T { el.children = el.children.filter(x => x !== c); c.parentNode = null; return c; },
        setAttribute(k: string, v: string) { el.attrs[k] = String(v); if (k === 'id') el.id = String(v); },
        getAttribute(k: string) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k] : null; },
        removeAttribute(k: string) { delete el.attrs[k]; },
        hasAttribute(k: string) { return Object.prototype.hasOwnProperty.call(el.attrs, k); },
        addEventListener(t: string, f: (ev?: unknown) => void) { (el._ls[t] = el._ls[t] || []).push(f); },
        removeEventListener(t: string, f?: (ev?: unknown) => void) { removeListener(el._ls, t, f); },
        listenerCount(t?: string) { return countListeners(el._ls, t); },
        querySelector() { return null; }, querySelectorAll() { return []; },
        contains(x: FakeChild | null) { for (; x; x = x.parentNode) if (x === el) return true; return false; },
        closest() { return null; },
        getContext() { return new Proxy({} as Record<string, unknown>, { get: (o, k) => (typeof k === 'string' && k in o ? o[k] : () => { }), set: (o, k, v) => { if (typeof k === 'string') o[k] = v; return true; } }); },
        getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
        focus() { }, blur() { }
    };
    return el;
}

function makeDoc(): FakeDocument {
    const doc = { _ls: {}, hidden: false, readyState: 'complete' } as unknown as FakeDocument;
    doc.createElement = (t: string) => makeEl(doc, t);
    doc.createTextNode = (t: string) => ({ textContent: String(t), parentNode: null });
    doc.documentElement = makeEl(doc, 'html');
    doc.documentElement.style.setProperty = (k: string, v: string) => { doc.documentElement.style[k] = v; };
    doc.body = makeEl(doc, 'body');
    doc.head = makeEl(doc, 'head');
    doc.documentElement.appendChild(doc.head);
    doc.documentElement.appendChild(doc.body);
    const find = (el: FakeElement, id: string): FakeElement | null => {
        if (el.id === id) return el;
        for (const c of el.children || []) {
            if ('tagName' in c) {
                const r = find(c, id);
                if (r) return r;
            }
        }
        return null;
    };
    doc.getElementById = (id: string) => find(doc.documentElement, id);
    doc.querySelector = (sel: string) => (/^#[\w-]+$/.test(sel) ? doc.getElementById(sel.slice(1)) : null);
    doc.querySelectorAll = () => [];
    doc.addEventListener = (t: string, f: (ev?: unknown) => void) => { (doc._ls[t] = doc._ls[t] || []).push(f); };
    doc.removeEventListener = (t?: string, f?: (ev?: unknown) => void) => { removeListener(doc._ls, t, f); };
    doc.listenerCount = (t?: string) => countListeners(doc._ls, t);
    doc.activeElement = doc.body;
    return doc;
}

/* a window for one module: counted setInterval / clearInterval, setTimeout run by flush(),
 * an LMEvents with on / off / emit, settings in legendmod5 (= defaultmapsettings) */
function makeEnv(settings?: Record<string, unknown>, extra?: Record<string, unknown>): FakeEnvResult {
    const doc = makeDoc();
    const intervals = new Map<number, { f: () => void; ms: number }>();
    let nextId = 1, started = 0;
    const timeouts: (() => void)[] = [];
    const evs: Record<string, ((d?: unknown) => void)[]> = {};
    const events: FakeEvents = {
        on(n: string, f: (d?: unknown) => void) { (evs[n] = evs[n] || []).push(f); },
        off(n: string, f: (d?: unknown) => void) { evs[n] = (evs[n] || []).filter(x => x !== f); },
        emit(n: string, d?: unknown) { (evs[n] || []).slice().forEach(f => f(d)); },
        _has(n: string) { return !!(evs[n] && evs[n].length); }
    };
    const ctx: Record<string, unknown> = Object.assign({
        console, Date, Math, JSON,
        document: doc,
        setInterval(f: () => void, ms: number) { const id = nextId++; intervals.set(id, { f, ms }); started++; return id; },
        clearInterval(id: number) { intervals.delete(id); },
        setTimeout(f: () => void) { timeouts.push(f); return nextId++; },
        clearTimeout() { },
        requestAnimationFrame(_f: () => void) { return nextId++; },
        cancelAnimationFrame() { },
        localStorage: (() => {
            const d: Record<string, string> = {};
            return {
                getItem: (k: string) => (k in d ? d[k] : null),
                setItem: (k: string, v: string) => { d[k] = String(v); },
                removeItem: (k: string) => { delete d[k]; }
            };
        })(),
        innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
        addEventListener() { }, removeEventListener() { },
        getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', fontSize: '12px' }),
        defaultmapsettings: Object.assign({}, settings || {}),
        LMEvents: events
    }, extra || {});
    ctx['window'] = ctx;
    ctx['legendmod5'] = ctx['defaultmapsettings'];
    vm.createContext(ctx);
    const flush = (): void => { for (let n = 0; n < 5 && timeouts.length; n++) timeouts.splice(0).forEach(f => { try { f(); } catch (_e) { } }); };
    /* one period of each running interval */
    const tick = (): void => { Array.from(intervals.values()).forEach(t => { try { t.f(); } catch (_e) { } }); };
    const run = (src: string): unknown => vm.runInContext(src, ctx);
    return { ctx, doc, intervals, started: () => started, flush, tick, evs, run };
}

const api = { makeEl, makeDoc, makeEnv };
export = api;
