/* Notification centre + sound mixer checks: runs ogario/modules/notifications.js in a vm
 * with a stub toastr and localStorage (no DOM: the bell and panel are not built).
 * node developers/tests/notifications.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
import fakedom = require('./lib/fakedom');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { makeEnv } = fakedom;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'notifications.js'));
/* the mixer's vol is the core's _lmVol01 (engine/core/app/video-skins.js, loaded before
 * feature-loaders.js on every page): the test loads the owner's own function, not a copy */
const volOwner = (/\nfunction _lmVol01\(v\) \{[\s\S]*?\n\}/.exec(_lmReadSource(_lmResolvePath('LMexpress/engine/core/app/video-skins.js'))) || [''])[0];

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface StorageStub {
    data: Record<string, string>;
    getItem(k: string): string | null;
    setItem(k: string, v: unknown): void;
    removeItem(k: string): void;
}
function makeStorage(limit?: number): StorageStub {
    const data: Record<string, string> = {};
    return {
        data,
        getItem: k => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
        setItem: (k, v) => {
            const s = String(v);
            const used = Object.keys(data).reduce((sum, x) => sum + (x === k ? 0 : data[x].length), 0);
            if (limit && used + s.length > limit) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
            data[k] = s;
        },
        removeItem: k => { delete data[k]; }
    };
}

interface ToastItem { id: number; t: number; type: string; category: string; text: string }
interface NotifCore {
    MAX_TEXT: number;
    DUCK_LEVEL: number; DUCK_MS: number; DUCK_MAX_MS: number;
    catLabel(c: string): string;
    typeLabel(t: string): string;
    candidateSpots(w: number, h: number, size: number): Array<[number, number]>;
    stripHtml(s: unknown): string;
    detectCategory(html: string, plain: string): string;
    wrapToastr(t: unknown): boolean;
    serializeStore(d: unknown, limit: number): string;
    parseStore(s: string): { items: Array<{ id: number; m: string }>; nextId: number };
    parsePrefs(s: string): { readId: number; muted: Record<string, boolean>; cat: string; type: string };
    sanitizeItems(items: unknown[]): unknown[];
    filterItems(items: unknown[], cat: string, type: string): Array<{ m: string }>;
    mixVolume(base: number, ch: unknown, master: unknown, duck?: number): number;
    vol(v: unknown): number;
}
interface NotifApi {
    _core: NotifCore;
    categories: string[];
    _bellPlace(): { x: number; y: number } | null;
    items(): ToastItem[];
    unread(): number;
    markAllRead(): void;
    clear(): void;
    setMuted(c: string, on: boolean): void;
    isMuted(c: string): boolean;
    showAlways(type: string, msg: string, title?: string, opts?: Record<string, unknown>): unknown;
    open(): void; close(): void;
    reloadPrefs(): void; refresh(): void;
    channelVolume(c: string): number;
    videoVolume(level: number): number;
    soundVolume(c: string): number;
    play(a: unknown, c: string, gain?: unknown): undefined;
    duckPlayback?(a: unknown, c: string, p: Promise<void>): void;
}
interface ToastToken { css?(): ToastToken; length?: number }
interface ToastrStub {
    clear(): void;
    _lmNotifWrapped?: boolean;
    success(msg: string, title?: string, o?: Record<string, unknown>): ToastToken;
    info(msg: string, title?: string, o?: Record<string, unknown>): ToastToken;
    warning(msg: string, title?: string, o?: Record<string, unknown>): ToastToken;
    error(msg: string, title?: string, o?: Record<string, unknown>): ToastToken;
    [k: string]: unknown;
}
interface NotifCtx {
    toastr: ToastrStub;
    localStorage: Pick<StorageStub, 'getItem' | 'setItem'> & { removeItem?(k: string): void };
    legendmod5: { notificationCentre: boolean; volMaster?: number; volChat?: number; volGameplay?: number; volVideo?: number; audioDucking?: boolean };
    jQuery(): { length: number; css(): unknown; jquery: string };
    setTimeout(f: () => void): number;
    clearTimeout(): void;
    Date: DateConstructor | { now(): number };
    Math: Math; Number: NumberConstructor; JSON: JSON; String: StringConstructor; Array: ArrayConstructor; Object: ObjectConstructor;
    addEventListener?: (n: string, f: () => void) => void;
    removeEventListener?: () => void;
    document?: unknown;
    window?: NotifCtx;
    LMNotifications?: NotifApi;
    LMi18n?: { setLang(l: string, opts?: { save?: boolean }): void };
    _lmSettingsReload?: boolean;
    videoSkinPlayer?: { u: { paused: boolean; volume: number } };
    [k: string]: unknown;
}
interface BootOpts {
    storage?: Pick<StorageStub, 'getItem' | 'setItem'> & { removeItem?(k: string): void };
    settings?: Record<string, unknown>;
    ev?: Record<string, Array<() => void>>;
    page?: Record<string, unknown>;
}

function boot(opts?: BootOpts) {
    const o = opts || {};
    const shown: Array<{ t: string; msg: string; title: string | undefined; o: Record<string, unknown> | undefined; self: unknown }> = [];
    const toastToken: ToastToken = { css() { return this; } };
    const toastr: Partial<ToastrStub> = {};
    (['success', 'info', 'warning', 'error'] as const).forEach(t => {
        toastr[t] = function (this: unknown, msg: string, title?: string, opt?: Record<string, unknown>) { shown.push({ t, msg, title, o: opt, self: this }); return toastToken; };
    });
    toastr.clear = () => {};
    const timers: Array<() => void> = [];
    const ctx: NotifCtx = {
        toastr: toastr as ToastrStub,
        localStorage: o.storage || makeStorage(),
        legendmod5: Object.assign({ notificationCentre: true }, o.settings || {}),
        jQuery: () => ({ length: 0, css() { return this; }, jquery: 'stub' }),
        setTimeout: (f) => { timers.push(f); return timers.length; },
        clearTimeout: () => {},
        Date, Math, Number, JSON, String, Array, Object
    };
    /* window events (pagehide) when the test asks for them */
    if (o.ev) { const evMap = o.ev; ctx.addEventListener = (n, f) => { (evMap[n] = evMap[n] || []).push(f); }; }
    /* a stub page (document, window size) when the test builds the bell */
    if (o.page) Object.assign(ctx, o.page);
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    vm.runInContext(volOwner, ctx);
    for (const f of ['utils/_namespace.js', 'utils/html-escape.js', 'theme/ui-kit.js']) vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + f)), ctx); /* LM.ui.el */
    vm.runInContext(src, ctx);
    const flush = (): void => { const q = timers.splice(0); q.forEach(f => f()); };
    const api = ctx.LMNotifications!;
    return { ctx, api, core: api._core, shown, toastr: toastr as ToastrStub, toastToken, flush };
}

/* 0. labels: the settings texts of the language packs, following a language change */
{
    const { core, ctx } = boot();
    check('labels: category and type from the packs', core.catLabel('party') === i18n.t('settings.lmNotifCatParty') && core.typeLabel('error') === i18n.t('settings.lmNotifTypeError') && core.catLabel('party') !== 'settings.lmNotifCatParty');
    check('labels: unknown category / type fall back to Other / Info', core.catLabel('nope') === i18n.t('settings.lmNotifCatOther') && core.typeLabel('nope') === i18n.t('settings.lmNotifTypeInfo'));
    ctx.LMi18n!.setLang('el', { save: false });
    check('labels: Greek after a language change', core.catLabel('party') === i18n.t('settings.lmNotifCatParty', null, 'el') && core.catLabel('party') !== i18n.t('settings.lmNotifCatParty'));
    ctx.LMi18n!.setLang('en', { save: false });
}

/* 0b. the bell's spot uses its drawn size (32 px times the HUD scale): at HUD scale 1.5 (48 px)
 * it stays on screen (placed as 32 px, it stood 8 px off the right edge of a 300 px wide window) */
{
    const { core } = boot();
    check('bell: every spot for a 48 px bell is on screen', [[300, 200], [801, 603], [1366, 768]].every(([w, h]) => core.candidateSpots(w, h, 48).every(([x, y]) => x >= 0 && y >= 0 && x + 48 <= w && y + 48 <= h)));
    const el = () => ({ style: {}, children: [] as unknown[], appendChild() {}, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {} }, offsetWidth: 48, offsetHeight: 48 });
    const body = el();
    const doc = { body, head: el(), documentElement: { clientWidth: 300, clientHeight: 200 }, createElement: el, getElementById: () => null };
    const b = boot({ page: { document: doc, innerWidth: 300, innerHeight: 200, setInterval: () => 1, clearInterval() {} } });
    const at = b.api._bellPlace();
    check('bell: a 48 px bell is placed inside a 300 px window (' + JSON.stringify(at) + ')', !!at && at.x + 48 <= 300 && at.y + 48 <= 200);
}

/* 1. HTML stripping */
{
    const { core } = boot();
    check('strip: tags removed, entities decoded', core.stripHtml('<b>[SERVER]:</b> Reward &amp; more &#x1F381; &lt;x&gt;') === '[SERVER]: Reward & more \u{1F381} <x>');
    check('strip: script/style content dropped', core.stripHtml('a<script>alert(1)</script>b<style>p{}</style>c') === 'a b c');
    check('strip: attributes with > inside quotes do not leak handlers', !/onerror/i.test(core.stripHtml('<img src=x onerror="alert(1)">hi')));
    check('strip: stray < kept as text, no markup', core.stripHtml('1 < 2 and 3 > 2') === '1 2 and 3 > 2' || core.stripHtml('1 < 2 and 3 > 2') === '1 < 2 and 3 > 2');
    check('strip: br and blocks become spaces', core.stripHtml('one<br>two<div>three</div>four') === 'one two three four');
    check('strip: control chars and bad code points removed', core.stripHtml('a&#0;b&#xD800;c\u0007d') === 'abc d');
    check('strip: comments removed', core.stripHtml('x<!-- <b>y</b> -->z') === 'x z');
    check('strip: non-strings', core.stripHtml(null) === '' && core.stripHtml(5) === '5' && core.stripHtml({}) === '');
    check('strip: jQuery-like object uses text()', core.stripHtml({ text: () => 'from jq' }) === 'from jq');
    const long = core.stripHtml('x'.repeat(1000));
    check('strip: capped at MAX_TEXT with ellipsis', long.length === core.MAX_TEXT && long.endsWith('…'));
}

/* 2. category detection */
{
    const { core } = boot();
    const cat = (html: string) => core.detectCategory(html, core.stripHtml(html));
    check('cat: [SETTINGS]: tag', cat('<b>[SETTINGS]:</b> Saved') === 'settings');
    check('cat: [PARTY]: tag', cat('<b>[PARTY]:</b> Invalid Agar.io Party code.') === 'party');
    check('cat: [AUTH]: tag -> connection', cat('<b>[AUTH]:</b> Unexpected disconnect detected.') === 'connection');
    check('cat: badge unlocked -> achievements', cat('<b>\u{1F3C5}</b> Badge unlocked: Hunter') === 'achievements');
    check('cat: personal best', cat('New best! 12000 mass') === 'bests');
    check('cat: party invitation via [PARTY]', cat('<b>[PARTY]:</b> Bob invited you to a party. Click to join.') === 'party');
    check('cat: [SERVER] invitation by content', cat('<b>[SERVER]:</b> Invitation reward received!') === 'party');
    check('cat: replay', cat('Replays are recorded again from the next server you join.') === 'replay');
    check('cat: [SERVER] disconnect -> connection', cat('<b>[SERVER]:</b> User disconnected. Ping error') === 'connection');
    check('cat: connection lost', cat('Connection to the server was lost. Press Play to reconnect.') === 'connection');
    check('cat: chat popup by markup wins over words', cat('<span class="message-nick" style="color:red">Bob: </span><span class="message-text">party invite replay</span>') === 'chat');
    check('cat: command popup', cat('<span class="command-nick">Bob: </span><span class="command-text">Feed me</span>') === 'chat');
    check('cat: [CHAT]: tag', cat('<b>[CHAT]:</b> Chat is not connected, message not sent.') === 'chat');
    check('cat: export/import -> settings', cat('Settings exported to clipboard') === 'settings');
    check('cat: other', cat('<b>[POTION]:</b> Potion brewed') === 'other');
    check('cat: unknown tag falls back to the text', cat('<b>[SERVER]:</b> Activating reward link...') === 'other');
}

/* 3. wrapper: identical behaviour, return values, recording */
{
    const b = boot();
    const r = b.toastr.warning('<b>[SERVER]:</b> Facebook login NOT allowed', 'T', { closeButton: true });
    check('wrap: original called with the same arguments', b.shown.length === 1 && b.shown[0].msg === '<b>[SERVER]:</b> Facebook login NOT allowed' && b.shown[0].title === 'T' && b.shown[0].o!.closeButton === true);
    check('wrap: same return value (chainable .css)', r === b.toastToken);
    check('wrap: this is toastr', b.shown[0].self === b.toastr);
    check('wrap: wrapped once', b.core.wrapToastr(b.toastr) === false);
    const items = b.api.items();
    check('record: one item, plain text with title', items.length === 1 && items[0].text === 'T: [SERVER]: Facebook login NOT allowed' && items[0].type === 'warning');
    check('record: time is a timestamp', Math.abs(items[0].t - Date.now()) < 5000);
    check('unread count', b.api.unread() === 1);
    b.api.markAllRead();
    check('mark all read', b.api.unread() === 0);
    b.toastr.info('Replay only: watch a replay first.');
    check('unread after a new one', b.api.unread() === 1 && b.api.items()[1].category === 'replay');
    b.api.clear();
    check('clear', b.api.items().length === 0 && b.api.unread() === 0);
}

/* 4. option off: pass-through, nothing stored */
{
    const storage = makeStorage();
    const b = boot({ settings: { notificationCentre: false }, storage });
    const r = b.toastr.error('<b>[ERROR]:</b> x');
    b.flush();
    check('off: toast shown, same return value', b.shown.length === 1 && r === b.toastToken);
    check('off: nothing recorded or written', b.api.items().length === 0 && storage.getItem('lmNotifications') === null);
}

/* 5. muted category: recorded, not shown, still chainable */
{
    const b = boot();
    b.api.setMuted('chat', true);
    const r = b.toastr.success('<span class="message-nick">Bob: </span><span class="message-text">hi</span>');
    check('mute: toast not shown', b.shown.length === 0);
    check('mute: recorded anyway', b.api.items().length === 1 && b.api.items()[0].category === 'chat' && b.api.items()[0].text === 'Bob: hi');
    check('mute: returns a chainable empty set', !!(r && typeof r.css === 'function' && r.length === 0));
    b.toastr.info('<b>[SETTINGS]:</b> other categories still show');
    check('mute: other categories shown', b.shown.length === 1);
    b.api.setMuted('chat', false);
    b.toastr.success('<span class="message-nick">A: </span>x');
    check('unmute: shown again', b.shown.length === 2);
    check('default: nothing muted', boot().api.categories.every(c => !boot().api.isMuted(c)));
}

/* 5a. showAlways (the chat box's user lists, the mute / unmute answers): shown although its
 * category is muted, recorded once; with the option off shown and not recorded */
{
    const b = boot();
    b.api.setMuted('other', true);
    b.toastr.info('Muted users: none');
    check('showAlways: a plain toast of the muted category is held back', b.shown.length === 0);
    const r = b.api.showAlways('error', 'Muted users: <strong>Bob</strong>', 'T', { closeButton: true });
    check('showAlways: shown with its title and options', b.shown.length === 1 && b.shown[0].t === 'error' && b.shown[0].title === 'T' && !!b.shown[0].o && b.shown[0].o.closeButton === true);
    check('showAlways: returns the toast', r === b.toastToken);
    check('showAlways: recorded once', b.api.items().length === 2 && b.api.items()[1].text.indexOf('Bob') >= 0);
    check('showAlways: unknown type does nothing', b.api.showAlways('nope', 'x') === undefined && b.shown.length === 1);
    const off = boot({ settings: { notificationCentre: false } });
    off.api.showAlways('info', 'x');
    check('showAlways: option off: shown, not recorded', off.shown.length === 1 && off.api.items().length === 0);
}

/* 5b. the panel's mute boxes follow LMNotifications.setMuted while the panel is built (until
 * 3.693 they kept the state they were built with), with a small stand-in for the page */
{
    const b = boot();
    interface PanelEl {
        tagName: string; children: PanelEl[]; style: Record<string, unknown>; classList: { add(): void };
        ev: Record<string, Array<(e: unknown) => void>>; parentNode: PanelEl | null;
        type?: string; checked?: boolean;
        setAttribute(): void; addEventListener(n: string, f: (e: unknown) => void): void; removeEventListener(): void;
        appendChild(c: PanelEl): PanelEl; removeChild(c: PanelEl): PanelEl;
        readonly firstChild: PanelEl | null;
    }
    const mk = (tag: string): PanelEl => {
        const e: PanelEl = { tagName: tag, children: [], style: {}, classList: { add() { } }, ev: {}, parentNode: null,
            setAttribute() { }, addEventListener(n, f) { (e.ev[n] = e.ev[n] || []).push(f); }, removeEventListener() { },
            appendChild(c) { c.parentNode = e; e.children.push(c); return c; }, removeChild(c) { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; return c; },
            get firstChild() { return e.children[0] || null; } };
        return e;
    };
    const body = mk('body'), head = mk('head');
    b.ctx.document = { body, head, createElement: mk, createDocumentFragment: () => mk('frag'), createTextNode: (t: string) => ({ textContent: t }), getElementById: () => null };
    b.ctx.addEventListener = () => {}; b.ctx.removeEventListener = () => {};
    b.api.open();
    const all: PanelEl[] = [];
    const walk = (e: PanelEl): void => { all.push(e); (e.children || []).forEach(walk); };
    walk(body);
    const boxes = all.filter(e => e.type === 'checkbox');
    const i = b.api.categories.indexOf('chat');
    check('mute boxes: one per category in the panel', boxes.length === b.api.categories.length && i >= 0 && boxes[i].checked === false);
    b.api.setMuted('chat', true);
    check('mute boxes: setMuted while the panel is built ticks its box', boxes[i].checked === true);
    b.api.close();
    b.api.setMuted('chat', false);
    check('mute boxes: also while the panel is closed (it is kept, hidden)', boxes[i].checked === false && !b.api.isMuted('chat'));
    boxes[i].checked = true;
    boxes[i].ev.change.forEach(f => f({}));
    check('mute boxes: a tick in the panel still mutes', b.api.isMuted('chat'));
}

/* 6. caps, storage, validation */
{
    const storage = makeStorage();
    const b = boot({ storage });
    for (let i = 0; i < 260; i++) b.toastr.info('n' + i);
    b.flush();
    const items = b.api.items();
    check('cap: last 200 kept', items.length === 200 && items[0].text === 'n60' && items[199].text === 'n259');
    const stored = JSON.parse(storage.getItem('lmNotifications')!) as { items: unknown[] };
    check('stored: valid JSON with 200 items', stored.items.length === 200);
    const b2 = boot({ storage });
    check('reload: items restored', b2.api.items().length === 200 && b2.api.items()[199].text === 'n259');
    b2.toastr.info('after reload');
    check('reload: ids continue', b2.api.items()[199].id === 261);

    const ser = b.core.serializeStore({ nextId: 999, items: Array.from({ length: 200 }, (_, i) => ({ id: i + 1, t: 1, ty: 'info', c: 'other', m: 'x'.repeat(300) })) }, 20000);
    const parsedSer = JSON.parse(ser) as { items: Array<{ id: number }> };
    check('size cap: JSON under the byte limit, oldest dropped', ser.length <= 20000 && parsedSer.items.length > 0 && parsedSer.items.slice(-1)[0].id === 200);

    const p = b.core.parseStore(JSON.stringify({ nextId: 5, items: [
        { id: 1, t: 10, ty: 'info', c: 'other', m: 'ok' },
        { id: 2, t: 10, ty: 'bogus', c: 'other', m: 'bad type' },
        { id: 3, t: 10, ty: 'info', c: 'nope', m: 'bad cat' },
        { id: 4, t: 'x', ty: 'info', c: 'other', m: 'bad time' },
        { id: 1, t: 10, ty: 'info', c: 'other', m: 'duplicate id' },
        { id: 6, t: 10, ty: 'error', c: 'chat', m: '<b>kept as text</b>' },
        null, 7, 'x'
    ] }));
    check('validate: bad entries dropped', p.items.length === 2 && p.items[0].m === 'ok' && p.items[1].id === 6);
    check('validate: nextId past the last id', p.nextId === 7);
    check('validate: garbage JSON -> empty', b.core.parseStore('{not json').items.length === 0 && b.core.parseStore('null').items.length === 0 && b.core.parseStore('[1,2]').items.length === 0);
    const pr = b.core.parsePrefs(JSON.stringify({ readId: -3, muted: { chat: true, other: 'yes', evil: true }, cat: 'zzz', type: 'error' }));
    check('validate prefs', pr.readId === 0 && pr.muted.chat === true && !pr.muted.other && !pr.muted.evil && pr.cat === 'all' && pr.type === 'error');
}

/* 7. storage full / blocked */
{
    const storage = makeStorage(3000);
    const b = boot({ storage });
    for (let i = 0; i < 100; i++) b.toastr.info('message number ' + i + ' ' + 'y'.repeat(40));
    let threw = false;
    try { b.flush(); } catch (_e) { threw = true; }
    check('full storage: no exception', !threw);
    check('full storage: still in memory', b.api.items().length === 100);
    const blocked = { getItem(): string | null { throw new Error('blocked'); }, setItem(): void { throw new Error('blocked'); } };
    let ok = true;
    try { const b3 = boot({ storage: blocked }); b3.toastr.info('x'); b3.flush(); ok = b3.shown.length === 1 && b3.api.items().length === 1; } catch (_e) { ok = false; }
    check('blocked storage: toasts and recording work', ok);
}

/* 8. filters */
{
    const b = boot();
    b.toastr.info('<b>[SETTINGS]:</b> a');
    b.toastr.error('<b>[SETTINGS]:</b> b');
    b.toastr.error('Connection lost');
    const f = b.core.filterItems(b.core.sanitizeItems(b.api.items().map(i => ({ id: i.id, t: i.t, ty: i.type, c: i.category, m: i.text }))), 'settings', 'error');
    check('filter: category + type', f.length === 1 && f[0].m === '[SETTINGS]: b');
    const all = b.core.filterItems(b.api.items().map(i => ({ id: i.id, t: i.t, ty: i.type, c: i.category, m: i.text })), 'all', 'all');
    check('filter: newest first', all.length === 3 && all[0].m === 'Connection lost');
}

/* 8b. Export / Import Settings carries the muted categories and reloads the page: a list save still
 * waiting at pagehide (a toast in the last second) keeps what the import wrote */
{
    const ev: Record<string, Array<() => void>> = {}, storage = makeStorage();
    const b = boot({ storage, ev });
    b.api.setMuted('chat', true);
    b.toastr.info('a toast just before the import');
    /* the import: this device's read mark and filter stay, the muted categories come from the file */
    const p = JSON.parse(storage.getItem('lmNotificationPrefs')!) as { muted: Record<string, boolean> };
    p.muted = { party: true };
    storage.setItem('lmNotificationPrefs', JSON.stringify(p));
    b.ctx._lmSettingsReload = true;
    (ev.pagehide || []).forEach(f => f());
    const after = JSON.parse(storage.getItem('lmNotificationPrefs')!) as { muted: Record<string, boolean> };
    check('import + reload: the imported muted categories stay', JSON.stringify(after.muted) === JSON.stringify({ party: true }));
    check('import + reload: the pending list save is still written', (JSON.parse(storage.getItem('lmNotifications') || '{}') as { items: unknown[] }).items.length === 1);
    /* without an import the pending save writes as before */
    const ev2: Record<string, Array<() => void>> = {}, st2 = makeStorage();
    const b2 = boot({ storage: st2, ev: ev2 });
    b2.toastr.info('x');
    (ev2.pagehide || []).forEach(f => f());
    check('pagehide: the pending list save is written', (JSON.parse(st2.getItem('lmNotifications') || '{}') as { items: unknown[] }).items.length === 1);
}

/* 8c. The import applies without a reload (app-menu.js _lmImportLive calls reloadPrefs): the
 * imported muted categories survive the next save (the import's own toast, 1 s later); the read
 * mark stays this device's */
{
    const st = makeStorage();
    st.setItem('lmNotificationPrefs', JSON.stringify({ muted: { party: true } }));
    const b = boot({ storage: st });
    b.toastr.info('hello'); b.flush();
    b.api.markAllRead();
    const cur = JSON.parse(st.getItem('lmNotificationPrefs')!) as Record<string, unknown>;
    st.setItem('lmNotificationPrefs', JSON.stringify(Object.assign(cur, { muted: { chat: true, other: true } })));
    b.api.reloadPrefs();
    b.toastr.success('Settings imported');
    b.flush();
    const after = JSON.parse(st.getItem('lmNotificationPrefs')!) as { muted: Record<string, boolean>; readId: number };
    check('live import: the imported muted categories survive the next save', JSON.stringify(after.muted) === JSON.stringify({ chat: true, other: true }) &&
        b.api.isMuted('chat') && !b.api.isMuted('party'));
    check('live import: the read mark stays this device\'s', after.readId === 1);
}

/* 9. volume math */
{
    const { core } = boot();
    check('mix: defaults unchanged', core.mixVolume(0.37, 1, 1, 1) === 0.37 && core.mixVolume(1, undefined, undefined) === 1);
    check('mix: channel x master', Math.abs(core.mixVolume(1, 0.5, 0.5, 1) - 0.25) < 1e-12);
    check('mix: ducking', Math.abs(core.mixVolume(0.8, 1, 1, core.DUCK_LEVEL) - 0.8 * core.DUCK_LEVEL) < 1e-12);
    check('mix: clamped to 0..1', core.mixVolume(3, 1, 1) === 1 && core.mixVolume(-1, 1, 1) === 0 && core.mixVolume(1, 7, 1) === 1 && core.mixVolume(1, -2, 1) === 0);
    check('mix: NaN base -> 0, bad setting -> 1', core.mixVolume(NaN, 1, 1) === 0 && core.mixVolume(0.5, 'x', null) === 0.5);
    check('mix: numeric strings', Math.abs(core.mixVolume(1, '0.5', '1') - 0.5) < 1e-12);
    /* one sound-setting normalization (#80 F3): vol is the core's _lmVol01, same boundaries */
    const b = boot();
    check('vol: one owner (LMNotifications._core.vol === the core _lmVol01)', volOwner !== '' && typeof b.ctx._lmVol01 === 'function' && b.ctx._lmVol01 === b.core.vol);
    const cases: Array<[unknown, number]> = [[0, 0], [1, 1], [0.25, 0.25], [-1, 0], [3, 1], ['', 1], [' ', 0], ['0', 0], ['0.25', 0.25], ['bad', 1],
        [null, 1], [undefined, 1], [NaN, 1], [Infinity, 1], [-Infinity, 1], [false, 1], [true, 1], [{}, 1], [[], 1]];
    const badVol = cases.filter(([v, want]) => !Object.is(core.vol(v), want) && !(want === 0 && core.vol(v) === 0));
    check('vol: empty text 1, a space 0, NaN 1, -1 0, 3 1 and the other boundaries' + (badVol.length ? ': ' + badVol.map(c => String(c[0])).join(',') : ''), badVol.length === 0);
}

/* 10. mixer API with settings, ducking: only for sounds that really play and can be heard */
(async () => {
    const tick = () => new Promise<void>(r => setImmediate(r));
    const b = boot({ settings: { volMaster: 0.5, volChat: 0.4, volGameplay: 1, volVideo: 0.5, audioDucking: false } });
    check('channel: chat', Math.abs(b.api.channelVolume('chat') - 0.2) < 1e-12);
    check('channel: gameplay', b.api.channelVolume('gameplay') === 0.5);
    check('channel: unknown = master', b.api.channelVolume('whatever') === 0.5);
    /* a leftover volVideo (the removed second video slider) is not used: the level x master */
    check('video: level x master only', Math.abs(b.api.videoVolume(0.8) - 0.4) < 1e-12);
    check('video: no video channel any more (master)', b.api.channelVolume('video') === 0.5);
    let T = Date.now();
    b.ctx.Date = { now: () => T };
    const v = { paused: false, volume: 0.6 };
    b.ctx.videoSkinPlayer = { u: v };
    interface SoundStub {
        volume: number; muted: boolean; paused: boolean; ended: boolean; duration: number; currentTime: number;
        L: Record<string, Array<() => void>>;
        refuse?: boolean;
        addEventListener(n: string, f: () => void): void;
        fire(n: string): void;
        play(): Promise<void>;
    }
    /* an Audio stand-in: play() resolves or rejects, ended / error listeners */
    const sound = (o?: Partial<SoundStub>): SoundStub => {
        const a: SoundStub = Object.assign({
            volume: 1, muted: false, paused: true, ended: false, duration: NaN, currentTime: 0, L: {} as Record<string, Array<() => void>>,
            addEventListener(n: string, f: () => void) { (a.L[n] = a.L[n] || []).push(f); },
            fire(n: string) { (a.L[n] || []).forEach(f => f()); },
            play() { if (a.refuse) return Promise.reject(new Error('NotAllowedError')); a.paused = false; return Promise.resolve(); }
        }, o || {});
        return a;
    };
    const low = () => Math.abs(b.api.videoVolume(0.8) - 0.4 * b.core.DUCK_LEVEL) < 1e-12;
    const normal = () => Math.abs(b.api.videoVolume(0.8) - 0.4) < 1e-12;
    b.api.play(sound(), 'chat'); await tick();
    check('ducking off: video untouched', v.volume === 0.6 && normal());
    b.ctx.legendmod5.audioDucking = true;
    b.api.soundVolume('chat');
    check('ducking: asking for a volume alone does not duck (nothing plays yet)', v.volume === 0.6 && normal());
    b.api.play(sound(), 'gameplay'); await tick();
    check('ducking: gameplay sounds do not duck', v.volume === 0.6 && normal());
    b.ctx.legendmod5.volChat = 0;
    b.api.play(sound(), 'chat'); await tick();
    check('ducking: a muted channel (volume 0) does not duck', v.volume === 0.6 && normal());
    b.ctx.legendmod5.volChat = 0.4;
    b.api.play(sound({ muted: true }), 'chat'); await tick();
    check('ducking: a muted element does not duck', v.volume === 0.6 && normal());
    b.api.play(sound({ refuse: true }), 'chat'); await tick();
    check('ducking: a refused play() does not duck', v.volume === 0.6 && normal());
    const s1 = sound();
    b.api.play(s1, 'chat');
    check('ducking: not before play() succeeded', v.volume === 0.6);
    await tick();
    check('ducking: playing video lowered once the sound plays', Math.abs(v.volume - 0.6 * b.core.DUCK_LEVEL) < 1e-12);
    check('ducking: video volume timer keeps it low', low());
    b.api.play(sound(), 'commands'); await tick();
    check('ducking: a second sound does not lower it twice', Math.abs(v.volume - 0.6 * b.core.DUCK_LEVEL) < 1e-12);
    T += b.core.DUCK_MS + 10;
    check('ducking: unknown length: back to normal after DUCK_MS', normal());
    /* bounded by the sound's length, ended / error */
    b.api.play(sound({ duration: 0.4 }), 'chat'); await tick();
    check('ducking: short sound ducks', low());
    T += 450;
    check('ducking: short sound: back to normal after its length (0.4 s)', normal());
    const s2 = sound({ duration: 3 });
    b.api.play(s2, 'chat'); await tick();
    T += 500;
    s2.fire('ended');
    check('ducking: ended: back to normal at once', normal());
    const s3 = sound();
    b.api.play(s3, 'chat'); await tick();
    s3.fire('error');
    check('ducking: error: back to normal at once', normal());
    b.api.play(sound({ duration: 600 }), 'notifications'); await tick();
    T += b.core.DUCK_MAX_MS + 10;
    check('ducking: a long sound ducks at most DUCK_MAX_MS', normal());
    /* overlapping: the latest deadline counts, an early end of one keeps the other */
    const long = sound({ duration: 5 }), short = sound({ duration: 0.3 });
    b.api.play(long, 'chat'); await tick();
    T += 100;
    b.api.play(short, 'chat'); await tick();
    T += 1000;
    check('ducking: overlap: a shorter later sound keeps the longer deadline', low());
    short.fire('ended');
    check('ducking: overlap: the other sound ending keeps this duck', low());
    T += 4000;
    check('ducking: overlap: back to normal after the long one', normal());
    /* the core path: application.playSound asks soundVolume, plays, then duckPlayback */
    const s4 = sound({ duration: 1 });
    s4.volume = b.api.soundVolume('chat');
    if (typeof b.api.duckPlayback === 'function') b.api.duckPlayback(s4, 'chat', s4.play()); await tick();
    check('ducking: duckPlayback for the core sounds', typeof b.api.duckPlayback === 'function' && low());
    /* optional gain (third argument): channel x gain, clamped 0..1; old two-argument calls unchanged */
    {
        const g = boot({ settings: { volMaster: 0.5, volChat: 0.4, volGameplay: 1, audioDucking: false } });
        const a = sound(); g.api.play(a, 'gameplay');
        check('gain: omitted = channel volume', a.volume === 0.5);
        const a2 = sound(); g.api.play(a2, 'gameplay', 0.4);
        check('gain: channel x gain', Math.abs(a2.volume - 0.2) < 1e-12);
        const a3 = sound(); g.api.play(a3, 'chat', 5);
        check('gain: above 1 clamped (never louder than the channel)', Math.abs(a3.volume - 0.2) < 1e-12);
        const a4 = sound(); g.api.play(a4, 'chat', -1);
        check('gain: below 0 = silent', a4.volume === 0);
        const a5 = sound(); g.api.play(a5, 'chat', 'x');
        check('gain: not a number = 1', Math.abs(a5.volume - 0.2) < 1e-12);
        g.ctx.legendmod5.volChat = 0;
        const a6 = sound(); g.api.play(a6, 'chat', 1);
        check('gain: a muted channel stays silent', a6.volume === 0);
        check('gain: play returns nothing as before', g.api.play(sound(), 'chat', 0.5) === undefined);
    }
    const d = boot();
    check('defaults: every channel 1, video unchanged', ['chat', 'commands', 'gameplay', 'video', 'notifications'].every(c => d.api.channelVolume(c) === 1) && d.api.videoVolume(0.42) === 0.42);

    /* Existing fake-DOM polling/lifecycle cases, consolidated from the separate runner. */
    {
        function mkToastr(): ToastrStub {
            const t: Partial<ToastrStub> = {};
            (['success', 'info', 'warning', 'error'] as const).forEach(k => { t[k] = function () { return { css() { return this; } }; }; });
            t.clear = () => {};
            return t as ToastrStub;
        }

        function suite(_label: string, srcCode: string) {
            const res: Record<string, boolean> = {};
            const e = makeEnv({ notificationCentre: false }, { toastr: mkToastr(), jQuery: () => ({ length: 0, css() { return this; } }) });
            i18n(e.ctx);
            e.run(srcCode);
            e.flush();
            const N = e.ctx.LMNotifications as NotifApi;
            const dms = e.ctx.defaultmapsettings as Record<string, unknown>;
            res.noTimerOff = e.intervals.size === 0 && !e.doc.getElementById('lm-notif-bell');
            /* a toastr made again while off */
            e.ctx.toastr = mkToastr();
            /* a profile turns it on: bell and one timer at once */
            dms.notificationCentre = true;
            (e.ctx.LMEvents as { emit(n: string, d: unknown): void }).emit('settingsChange', { key: 'notificationCentre', value: true });
            e.flush();
            res.onBell = !!e.doc.getElementById('lm-notif-bell');
            res.onTimer = e.intervals.size === 1;
            res.rewrapped = !!(e.ctx.toastr as ToastrStub)._lmNotifWrapped;
            /* toastr made again while on: wrapped by the next look */
            e.ctx.toastr = mkToastr();
            e.tick();
            res.rewrappedOn = !!(e.ctx.toastr as ToastrStub)._lmNotifWrapped && e.intervals.size === 1;
            /* turned off by a script (refresh): bell and timer gone */
            dms.notificationCentre = false;
            N.refresh();
            e.flush();
            res.offGone = !e.doc.getElementById('lm-notif-bell') && e.intervals.size === 0;
            /* switch on again, settings set behind its back to off: the next look removes the bell and stops */
            dms.notificationCentre = true;
            N.refresh();
            res.onAgain = e.intervals.size === 1 && !!e.doc.getElementById('lm-notif-bell');
            dms.notificationCentre = false;
            e.tick();
            res.lookStops = !e.doc.getElementById('lm-notif-bell') && e.intervals.size === 0;
            /* another key: nothing */
            dms.notificationCentre = true;
            (e.ctx.LMEvents as { emit(n: string, d: unknown): void }).emit('settingsChange', { key: 'showGrid', value: true });
            e.flush();
            res.otherKey = e.intervals.size === 0 && !e.doc.getElementById('lm-notif-bell');
            return res;
        }

        const r = suite('current', src);
        check('option off: no setInterval, no bell', r.noTimerOff);
        check('settingsChange notificationCentre on: bell and one timer at once', r.onBell && r.onTimer);
        check('a toastr made again while off is wrapped when it is turned on', r.rewrapped);
        check('while on, a toastr made again is wrapped by the 2 s look', r.rewrappedOn);
        check('switch off (refresh): bell and timer gone', r.offGone);
        check('switch on again: one timer; option off behind its back: the next look removes the bell and stops', r.onAgain && r.lookStops);
        check('another key changes nothing', r.otherKey);
    }

    console.log(fail ? fail + ' failed' : 'all notification checks passed');
    process.exit(fail ? 1 : 0);
})();
