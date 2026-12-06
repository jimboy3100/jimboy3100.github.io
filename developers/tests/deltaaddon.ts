/* LMexpress/addons/LmAddonForDelta.user.js (the Legend addon for Delta) runs in a vm with a stub DOM, toastr,
 * WebSocket and a fake clock: chat commands ([url], [img], [yut], [discord], [tag]) from a player named
 * '<img src=x onerror=1>' put no player text unescaped into the toast HTML, every link is https, the lm-ws relay
 * socket is single-instance, the settings-button poll stops once the buttons exist, and the public copy
 * ExampleScripts/LmAddonForDelta.user.js is the build byte for byte.
 * node developers/tests/deltaaddon.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const root = path.join(__dirname, '..', '..');
const SRC = 'LMexpress/addons/LmAddonForDelta.user.js';
const COPY = 'ExampleScripts/LmAddonForDelta.user.js';
const RELAY = 'wss://api.legendmod.ml/lm-ws';
let fail = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fail++; };

/* ---- fake clock ---- */
interface FakeTimer { id: number; at: number; every: number; fn: () => void }
let now = 0, nextId = 1;
const timers = new Map<number, FakeTimer>();
const errors: string[] = [];
const addTimer = (fn: unknown, ms: unknown, every: boolean): number => {
    const id = nextId++, d = Math.max(0, Number(ms) || 0);
    if (typeof fn === 'function') timers.set(id, { id, at: now + d, every: every ? Math.max(1, d) : 0, fn: fn as () => void });
    return id;
};
const clearTimer = (id: unknown): void => { timers.delete(Number(id)); };
const flush = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
async function advance(ms: number): Promise<void> {
    const end = now + ms;
    await flush();
    for (;;) {
        let next: FakeTimer | null = null;
        for (const t of timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
        if (!next) break;
        now = next.at;
        if (next.every) next.at += next.every; else timers.delete(next.id);
        try { next.fn(); } catch (e) { errors.push(String(e && typeof e === 'object' && 'stack' in e ? (e as { stack?: string }).stack : e)); }
        await flush();
    }
    now = end;
}

/* ---- stub DOM: answers only the selectors a test registers ---- */
const ids: Record<string, StubEl> = {};
const docSel: Record<string, StubEl> = {};
const docAll: Record<string, StubEl[]> = {};
class StubEl {
    tagName: string;
    id = ''; className = ''; textContent = ''; innerText = ''; innerHTML = ''; value = '';
    removed = false;
    parentElement: StubEl | null = null;
    children: StubEl[] = [];
    dataset: Record<string, string> = {};
    style: Record<string, unknown> = { setProperty(): void { } };
    sel: Record<string, StubEl> = {};
    all: Record<string, StubEl[]> = {};
    classList = {
        contains: (c: string): boolean => this.className.split(/\s+/).includes(c),
        add: (): void => { }, remove: (): void => { }, toggle: (): void => { }
    };
    constructor(tag: string) { this.tagName = tag.toUpperCase(); }
    querySelector(s: string): StubEl | null { return this.sel[s] || null; }
    querySelectorAll(s: string): StubEl[] { return this.all[s] || []; }
    appendChild<T extends StubEl>(c: T): T { this.children.push(c); c.parentElement = this; if (c.id) ids[c.id] = c; return c; }
    insertBefore<T extends StubEl>(c: T): T { return this.appendChild(c); }
    insertAdjacentHTML(): void { }
    addEventListener(): void { }
    removeEventListener(): void { }
    dispatchEvent(): boolean { return true; }
    setAttribute(): void { }
    getAttribute(): null { return null; }
    closest(): null { return null; }
    matches(): boolean { return false; }
    remove(): void { this.removed = true; }
}
class StubInput extends StubEl { }
class StubSelect extends StubEl { }
const el = (tag: string, props?: Partial<StubEl>): StubEl => Object.assign(new StubEl(tag), props || {});
const body = el('body'), head = el('head');
const document = {
    body, head, documentElement: el('html'), readyState: 'complete',
    getElementById: (id: string): StubEl | null => ids[id] || null,
    querySelector: (s: string): StubEl | null => docSel[s] || null,
    querySelectorAll: (s: string): StubEl[] => docAll[s] || [],
    createElement: (t: string): StubEl => new StubEl(t),
    addEventListener(): void { }, removeEventListener(): void { }
};

/* ---- stub toastr and WebSocket ---- */
interface Toast { type: string; html: string; title: string }
const toasts: Toast[] = [];
const toastr: Record<string, unknown> = {};
for (const type of ['info', 'warning', 'error', 'success']) toastr[type] = (html: unknown, title?: unknown): void => { toasts.push({ type, html: String(html), title: String(title || '') }); };
interface StubSocket {
    url: string; readyState: number; closed: number;
    onopen: (() => void) | null; onmessage: ((m: unknown) => void) | null; onclose: (() => void) | null;
}
const sockets: StubSocket[] = [];
class FakeWS implements StubSocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    url: string; readyState = 0; closed = 0; binaryType = '';
    onopen: (() => void) | null = null; onmessage: ((m: unknown) => void) | null = null; onclose: (() => void) | null = null;
    constructor(url: unknown) { this.url = String(url); sockets.push(this); }
    addEventListener(): void { }
    send(): void { }
    close(): void { this.closed++; this.readyState = 3; }
}
const store = (): Record<string, unknown> => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => (m.has(k) ? m.get(k) : null), setItem: (k: string, v: unknown) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } };
};
const quiet = { log(): void { }, info(): void { }, warn(): void { }, debug(): void { }, error: (...a: unknown[]): void => { errors.push('console.error: ' + a.map(String).join(' ')); } };

/* the page as the addon sees it: Delta's server form (no HUD to build: lm-over-root exists) and its chat */
ids['lm-over-root'] = el('div', { id: 'lm-over-root' });
docSel['select[name="region"]'] = Object.assign(new StubSelect('select'), { value: 'eu-central' });
docSel['input[name="serverToken"]'] = Object.assign(new StubInput('input'), { value: '' });
const NICK = '<img src=x onerror=1>';
const ATTACK = '"/onerror=alert(1)//';
const messages = [
    '[url]' + ATTACK + '[/url]',
    '[img]' + ATTACK + '[/img]',
    '[yut]' + ATTACK + '[/yut]',
    '[discord]' + ATTACK + '[/discord]',
    '[url]https://example.com/' + ATTACK + '[/url]',
    '[img]https://imgur.com/abc' + ATTACK + '[/img]',
    "[img]https://example.com/a'-alert(1)-'" + ATTACK + '.png[/img]',
    '[yut]https://youtu.be/abcdefgh' + ATTACK + '[/yut]',
    '[discord]https://discord.gg/abc' + ATTACK + '[/discord]',
    '[url]http://example.com/' + ATTACK + '[/url]',
    '[url]javascript:alert(1)//' + ATTACK + '[/url]',
    '[tag]' + NICK + ATTACK + '[/tag]'
];
const VALID = 6; /* the five https payloads with a host name, and the tag */
const lis = messages.map((text) => {
    const li = Object.assign(new StubEl('li'), { className: 'message' });
    li.sel['.nick'] = el('span', { textContent: NICK + ': ' });
    li.sel['.text'] = el('span', { textContent: text });
    return li;
});
const chat = el('ul');
chat.all['li.message'] = lis;
docSel['.chat-messages-container ul.chatmessages'] = chat;

const sandbox: Record<string, unknown> = {
    document, toastr, console: quiet, URL, URLSearchParams, TextEncoder, TextDecoder,
    WebSocket: FakeWS, HTMLElement: StubEl, HTMLInputElement: StubInput, HTMLSelectElement: StubSelect,
    MutationObserver: class { observe(): void { } disconnect(): void { } },
    Event: class { constructor(public type: string) { } },
    localStorage: store(), sessionStorage: store(),
    navigator: { language: 'en-US', languages: ['en-US'], userAgent: 'node' },
    location: { href: 'https://agar.io/', origin: 'https://agar.io', pathname: '/', search: '', hash: '' },
    history: { replaceState(): void { } },
    fetch: (): Promise<never> => Promise.reject(new Error('offline test')),
    alert(): void { }, open(): null { return null; }, addEventListener(): void { },
    setTimeout: (fn: unknown, ms: unknown) => addTimer(fn, ms, false), setInterval: (fn: unknown, ms: unknown) => addTimer(fn, ms, true),
    clearTimeout: clearTimer, clearInterval: clearTimer,
    requestAnimationFrame: (fn: unknown) => addTimer(fn, 16, false)
};
const ctx = vm.createContext(sandbox);
const win = vm.runInContext('this', ctx) as Record<string, unknown> & { LM_MASTER?: { socket: StubSocket | null } };
win.window = win;

const src = fs.readFileSync(path.join(root, SRC), 'utf8');

/* a tag opens at every '<' and is well formed: names and "values" without quotes or angle brackets */
const TAG = /^<\/?[a-z][a-z0-9]*(?:\s+[a-z][a-z0-9-]*(?:="[^"<>]*")?)*\s*\/?>/i;
function tagsOf(html: string): string[] | null {
    const out: string[] = [];
    for (let i = html.indexOf('<'); i >= 0; i = html.indexOf('<', i + 1)) {
        const m = TAG.exec(html.slice(i));
        if (!m) return null;
        out.push(m[0]);
    }
    return out;
}
const attrs = (tag: string): [string, string][] => Array.from(tag.matchAll(/\s([a-z][a-z0-9-]*)(?:="([^"]*)")?/gi), (m) => [m[1]!.toLowerCase(), m[2] || ''] as [string, string]);

(async () => {
    vm.runInContext(src, ctx, { filename: SRC });

    /* boot (500 ms poll, geo lookup, 1.2 s) and the chat observer (300 ms poll) */
    await advance(2500);
    const ours = (): Toast[] => toasts.filter((t) => t.html.startsWith('<div id="lm_toast_'));
    const relay = (): StubSocket[] => sockets.filter((s) => s.url === RELAY);

    const chatToasts = ours();
    check('chat: one toast per well-formed https command, none for the others (' + chatToasts.length + ')', chatToasts.length === VALID);
    check('chat: the parsed messages are removed from the chat', lis.every((li) => li.removed));
    (win.toastr as Record<string, (m: string, t: string) => void>).info!('[url]https://example.org/' + ATTACK + '[/url]', NICK);
    check('toastr hook: a command inside a toast is parsed too', ours().length === VALID + 1);

    const all = ours();
    check("toasts: no '<img src=x' (the nick is text)", all.every((t) => !/<img src=x/i.test(t.html)) && all.every((t) => t.html.includes('&lt;img src=x onerror=1&gt;')));
    const parsed = all.map((t) => tagsOf(t.html));
    check('toasts: every tag well formed, no unescaped quote inside an attribute value', parsed.every((p) => !!p));
    const allAttrs = parsed.flatMap((p) => (p || []).flatMap(attrs));
    check('toasts: no inline event handler attribute', allAttrs.every(([n]) => !/^on/.test(n)));
    const links = allAttrs.filter(([n]) => n === 'href' || n === 'src');
    check('toasts: every href and src is https (' + links.length + ')', links.length >= 6 && links.every(([, v]) => /^https:\/\/[a-z0-9.-]+\//i.test(v)));
    check('toasts: the payload stays text in the link (quote percent-encoded or escaped)', all.some((t) => t.html.includes('https://example.com/%22/onerror=alert(1)//')));

    /* lm-ws relay socket: one at a time */
    check('relay: boot opens one socket', relay().length === 1);
    const ws1 = relay()[0]!;
    ws1.readyState = 3;
    ws1.onclose!(); ws1.onclose!(); /* two reconnects queued: the second initNetwork finds the first one's socket CONNECTING */
    await advance(5000);
    const ws2 = relay()[1];
    check('relay: two initNetwork calls while CONNECTING create one socket', relay().length === 2 && !!ws2 && ws2.readyState === 0 && win.LM_MASTER!.socket === ws2);
    check('relay: the replaced socket is detached and closed', ws1.onopen === null && ws1.onmessage === null && ws1.onclose === null && ws1.closed === 1);
    ws2!.readyState = 1; ws2!.onopen!();
    ws2!.readyState = 3; ws2!.onclose!();
    await advance(5000);
    const ws3 = relay()[2];
    check('relay: a closed socket is replaced by one live socket with handlers', relay().length === 3 && !!ws3 && win.LM_MASTER!.socket === ws3 &&
        typeof ws3.onopen === 'function' && typeof ws3.onmessage === 'function' && typeof ws3.onclose === 'function' && ws2!.onclose === null);

    /* the 2.5 s settings-button poll ends once the cloud buttons exist (the body observer covers re-renders) */
    const polls = (): number => Array.from(timers.values()).filter((t) => t.every === 2500).length;
    check('settings poll: running while the buttons are missing', polls() === 1);
    ids['lm-cloud-upload-btn'] = el('button'); ids['lm-cloud-download-btn'] = el('button');
    await advance(2500);
    check('settings poll: stopped once the buttons exist', polls() === 0);

    check('no exception in the addon timers' + (errors.length ? ': ' + errors[0] : ''), errors.length === 0);

    const a = fs.readFileSync(path.join(root, SRC)), b = fs.readFileSync(path.join(root, COPY));
    check('public copies byte-equal: ' + COPY + ' = ' + SRC, a.equals(b));

    console.log('\n' + (fail ? 'FAIL: ' + fail + ' failure(s)' : 'ALL PASS'));
    process.exit(fail ? 1 : 0);
})().catch((e: unknown) => { console.log('FAIL suite ran without exceptions: ' + String(e && typeof e === 'object' && 'stack' in e ? (e as { stack?: string }).stack : e)); process.exit(1); });
