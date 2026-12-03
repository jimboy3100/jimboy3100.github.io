'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
const { test } = nodeTest;

const source = fs.readFileSync(path.join(__dirname, '../../lib/lm-public-site.js'), 'utf8');

interface ThemeApi {
    subscribe(fn: (dark: boolean, pref: string | null) => void): () => void;
    isDark(): boolean;
    setPreference(pref: string): boolean;
    toggle(): void;
    reset(): void;
}
interface StorageEventLike {
    key: string | null;
    storageArea: unknown;
}
interface FakeWindow {
    LMPublicTheme?: ThemeApi;
    localStorage: {
        getItem(k: string): string | null;
        setItem(k: string, v: string): void;
        removeItem(k: string): void;
    };
    matchMedia(): {
        matches: boolean;
        addListener?: (...args: Array<(() => void) | string>) => void;
        addEventListener?: (...args: Array<(() => void) | string>) => void;
    };
    addEventListener(k: string, f: (ev: StorageEventLike) => void): void;
}

function boot({ saved = null, dark = false, denied = false, legacy = false, themeOnly = true }: {
    saved?: string | null;
    dark?: boolean;
    denied?: boolean;
    legacy?: boolean;
    themeOnly?: boolean;
} = {}) {
    const events = new Map<string, Array<(ev: StorageEventLike) => void>>();
    const mediaEvents: Array<() => void> = [];
    let value: string | null = saved, writes = 0;
    const classes = new Set<string>(['lm-themed-root']);
    const storage = {
        getItem() { if (denied) throw Error('denied'); return value; },
        setItem(_k: string, v: string) { if (denied) throw Error('denied'); writes++; value = v; },
        removeItem() { if (denied) throw Error('denied'); writes++; value = null; }
    };
    const media: {
        matches: boolean;
        addListener?: (...args: Array<(() => void) | string>) => void;
        addEventListener?: (...args: Array<(() => void) | string>) => void;
    } = { matches: dark };
    const registerMedia = (...args: Array<(() => void) | string>): void => {
        const last = args[args.length - 1];
        if (typeof last === 'function') mediaEvents.push(last);
    };
    if (legacy) media.addListener = registerMedia;
    else media.addEventListener = registerMedia;
    const win: FakeWindow = {
        localStorage: storage,
        matchMedia: () => media,
        addEventListener(k, f) { const list = events.get(k) || []; list.push(f); events.set(k, list); }
    };
    const doc = {
        currentScript: { hasAttribute: () => themeOnly },
        readyState: 'loading',
        documentElement: { classList: { toggle(k: string, v?: boolean) { if (v) classes.add(k); else classes.delete(k); } } },
        addEventListener() { }
    };
    const context = vm.createContext({ window: win, document: doc, console: { error() { } } });
    const run = (): void => { vm.runInContext(source, context); };
    run();
    if (!win.LMPublicTheme) throw new Error('Expected LMPublicTheme');
    return {
        api: win.LMPublicTheme, classes, run, events, mediaEvents, writes: () => writes,
        system(v: boolean) { media.matches = v; mediaEvents.forEach(f => f()); },
        storage(v: string | null, key: string | null = 'theme', area: unknown = storage) {
            value = v;
            for (const f of events.get('storage') || []) f({ key, storageArea: area });
        }
    };
}
test('website preference follows OS until explicitly selected', () => {
    const b = boot(); const states: Array<[boolean, string | null]> = []; b.api.subscribe((dark, pref) => states.push([dark, pref]));
    b.system(true); b.api.toggle(); b.system(false); b.system(true); b.api.reset();
    assert.deepEqual(states, [[false, null], [true, null], [false, 'light'], [true, null]]);
    assert.equal(b.writes(), 2);
});
test('existing preference, invalid values and one transition per click', () => {
    const b = boot({ saved: 'dark' }); let n = 0; b.api.subscribe(() => n++);
    assert.equal(b.api.isDark(), true); assert.equal(b.api.setPreference('other'), false);
    b.api.setPreference('dark'); assert.equal(n, 1);
    b.api.toggle(); assert.equal(n, 2); assert.equal(b.writes(), 1);
    assert.equal(boot({ saved: 'invalid', dark: true }).api.isDark(), true);
});
test('cross-tab preference updates, clear and unrelated storage ignored', () => {
    const b = boot({ dark: true }); let n = 0; b.api.subscribe(() => n++);
    b.storage('light', 'unrelated'); b.storage('light', 'theme', {}); assert.equal(n, 1);
    b.storage('light'); assert.equal(b.api.isDark(), false);
    b.storage('light'); assert.equal(n, 2);
    b.storage(null, null); assert.equal(b.api.isDark(), true); assert.equal(n, 3);
});
test('storage denial, legacy media API and subscriber failure', () => {
    const b = boot({ denied: true, legacy: true }); let n = 0;
    b.api.subscribe(() => { throw Error('consumer'); });
    const off = b.api.subscribe(() => n++);
    b.system(true); b.api.toggle(); off(); b.api.toggle();
    assert.equal(n, 3); assert.equal(b.api.isDark(), true);
});
test('theme-only loader preserves game theme classes and is idempotent', () => {
    const b = boot({ dark: true }); const api = b.api; b.run();
    assert.equal(api, b.api); assert.equal(b.events.get('storage')?.length, 1);
    assert.equal(b.mediaEvents.length, 1); assert.deepEqual([...b.classes], ['lm-themed-root']);
});
test('documentation adapter updates only its compatibility class', () => {
    const b = boot({ themeOnly: false, dark: true });
    assert.equal(b.classes.has('lm-web-dark'), true);
    b.api.toggle();
    assert.equal(b.classes.has('lm-web-dark'), false);
    assert.equal(b.classes.has('lm-themed-root'), true);
});
