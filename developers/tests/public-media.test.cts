'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
const { test } = nodeTest;

interface FakeNode {
    tagName: string;
    parentElement: FakeNode | null;
    isConnected: boolean;
    hidden: boolean;
    open: boolean;
    display: string;
    matches(s: string): boolean;
    getAttribute(k: string): string | null;
    hasAttribute(k: string): boolean;
    setAttribute(k: string, v: string): void;
    removeAttribute(k: string): void;
    writes(): number;
}
interface FakeDoc {
    hidden?: boolean;
    querySelectorAll(): FakeNode[];
    addEventListener?: (k: string, fn: () => void) => void;
    removeEventListener?: (k: string) => void;
}
interface FakeObserver {
    cb: () => void;
    nodes: FakeNode[];
    closed?: boolean;
    observe(n: FakeNode): void;
    disconnect(): void;
}
interface FakeWindow {
    getComputedStyle(p: FakeNode): { display: string };
    MutationObserver: new (cb: () => void) => FakeObserver;
    addEventListener(k: string, fn: () => void): void;
    removeEventListener(k: string): void;
}
interface PublicMediaMod {
    load(node: FakeNode): boolean;
    unload(node: FakeNode): boolean;
    watch(doc: FakeDoc, win: FakeWindow, opts?: { roots?: FakeNode[]; onSync?: (suspended: boolean, visible: (n: FakeNode) => boolean) => void }): () => void;
}
const media = require('../../lib/lm-public-media.js') as PublicMediaMod;

function node(tag: string, parent: FakeNode | null = null, classes: string[] = []): FakeNode {
    const attrs = new Map<string, string>();
    let writes = 0;
    return {
        tagName: tag, parentElement: parent, isConnected: true, hidden: false, open: true, display: 'block',
        matches(this: FakeNode, s: string) {
            return s.split(',').some(k => k === '.skins-wrapper' ? classes.includes(k) : k === 'details' ? tag === 'DETAILS' : k === '[hidden]' ? this.hidden : false);
        },
        getAttribute(k: string) { return attrs.get(k) ?? null; },
        hasAttribute(k: string) { return attrs.has(k); },
        setAttribute(k: string, v: string) { attrs.set(k, v); if (k === 'src') writes++; },
        removeAttribute(k: string) { attrs.delete(k); if (k === 'src') writes++; },
        writes: () => writes
    };
}
function env() {
    const panel = node('DIV', null, ['.skins-wrapper']), outer = node('DETAILS', panel), inner = node('DETAILS', outer);
    const frame = node('IFRAME', inner);
    frame.setAttribute('data-src', '/video');
    const doc: FakeDoc = { querySelectorAll: () => [frame] };
    let observer: FakeObserver | undefined;
    const events = new Map<string, () => void>();
    const win: FakeWindow = {
        getComputedStyle: p => ({ display: p.display }),
        MutationObserver: class {
            cb: () => void;
            nodes: FakeNode[];
            closed?: boolean;
            constructor(cb: () => void) { this.cb = cb; this.nodes = []; observer = this; }
            observe(n: FakeNode) { this.nodes.push(n); }
            disconnect() { this.closed = true; }
        },
        addEventListener: (k, fn) => { events.set(k, fn); },
        removeEventListener: k => { events.delete(k); }
    };
    const requireObserver = (): FakeObserver => {
        if (!observer) throw new Error('Expected MutationObserver');
        return observer;
    };
    return { panel, outer, inner, frame, doc, win, events, sync: () => requireObserver().cb(), observer: requireObserver };
}
test('load/unload are idempotent and preserve source', () => {
    const e = env(); assert.equal(media.load(e.frame), true); assert.equal(media.load(e.frame), false);
    assert.equal(media.unload(e.frame), true); assert.equal(media.unload(e.frame), false);
    assert.equal(e.frame.getAttribute('data-src'), '/video'); assert.equal(e.frame.writes(), 2);
});
test('hidden panels and nested disclosures never activate', () => {
    const e = env(); e.panel.display = 'none'; e.inner.open = false;
    media.watch(e.doc, e.win);
    assert.equal(e.frame.writes(), 0);
    e.panel.display = 'block'; e.sync(); assert.equal(e.frame.writes(), 0);
    e.inner.open = true; e.sync(); assert.equal(e.frame.getAttribute('src'), '/video');
    e.outer.open = false; e.sync(); assert.equal(e.frame.hasAttribute('src'), false);
    e.outer.open = true; e.sync(); assert.equal(e.frame.writes(), 3);
    e.panel.hidden = true; e.sync(); assert.equal(e.frame.hasAttribute('src'), false);
    assert.equal(e.observer().nodes.length, 3);
});
test('pagehide suspends and pageshow restores only eligible media', () => {
    const e = env(); let stopped = 0;
    media.watch(e.doc, e.win, { roots: [e.panel], onSync(suspended, visible) { if (suspended || !visible(e.panel)) stopped++; } });
    assert.equal(e.frame.hasAttribute('src'), true);
    const pagehide = e.events.get('pagehide');
    if (!pagehide) throw new Error('Expected pagehide listener');
    pagehide(); assert.equal(e.frame.hasAttribute('src'), false);
    e.sync(); assert.equal(e.frame.hasAttribute('src'), false);
    e.inner.open = false;
    const pageshow = e.events.get('pageshow');
    if (!pageshow) throw new Error('Expected pageshow listener');
    pageshow(); assert.equal(e.frame.hasAttribute('src'), false);
    e.inner.open = true; e.sync(); assert.equal(e.frame.hasAttribute('src'), true); assert.equal(stopped, 2);
});
test('dispose removes observers and listeners and unloads media', () => {
    const e = env(); const dispose = media.watch(e.doc, e.win);
    dispose(); dispose(); assert.equal(e.events.size, 0);
    assert.equal(e.observer().closed, true); assert.equal(e.frame.hasAttribute('src'), false);
    e.sync(); assert.equal(e.frame.hasAttribute('src'), false);
});
test('hidden browser tabs unload only decorative animations and restore them when visible', () => {
    const e = env(), video = node('IFRAME', e.inner);
    video.setAttribute('data-src', '/ordinary-video');
    e.frame.setAttribute('data-lm-media-pause-hidden', '');
    e.doc.querySelectorAll = () => [e.frame, video];
    const events = new Map<string, () => void>();
    e.doc.addEventListener = (k, fn) => { events.set(k, fn); };
    e.doc.removeEventListener = k => { events.delete(k); };
    const dispose = media.watch(e.doc, e.win);
    assert.equal(e.frame.getAttribute('src'), '/video');
    assert.equal(video.getAttribute('src'), '/ordinary-video');
    const vis = events.get('visibilitychange');
    if (!vis) throw new Error('Expected visibilitychange listener');
    e.doc.hidden = true; vis();
    assert.equal(e.frame.hasAttribute('src'), false);
    assert.equal(video.getAttribute('src'), '/ordinary-video');
    e.doc.hidden = false; vis();
    assert.equal(e.frame.getAttribute('src'), '/video');
    dispose(); assert.equal(events.size, 0);
});
