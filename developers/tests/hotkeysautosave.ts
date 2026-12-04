/* Hotkeys window auto-save: runs the real hotkeysSetup of ogario/ogario.v4.js with the real
 * ogario/gamepad.js. A key, a mouse or pad button, DEL and a chat command text are saved 600 ms
 * after the change (one save for a burst, none for a repeated press), the key works at once,
 * Close saves a waiting change and keeps it, Restore asks first, and the window has no Save button.
 * node developers/tests/hotkeysautosave.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const v4 = _lmReadSource('ogario/ogario.v4.js');
const gpSrc = _lmReadSource(_lmResolvePath('ogario/' + 'gamepad.js'));
const a = v4.indexOf('    var hotkeysSetup = {'), b = v4.indexOf('\n    window.legendmod2 = drawRender;', a);
if (a < 0 || b < 0) { console.log('FAIL hotkeysSetup not found'); process.exit(1); }
const setupSrc = v4.slice(a, b);
/* the toasts escape with the engine's _lmG1e (stats/history-badges.js) and its owner utils/html-escape.js */
const g1eMatch = /^function _lmG1e\(s\) \{.*$/m.exec(v4);
if (!g1eMatch) { console.log('FAIL _lmG1e not found'); process.exit(1); }
const g1eSrc = g1eMatch[0];
const escSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'utils', 'html-escape.js'), 'utf8');

let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!c) fail++; };

interface FieldStub { id: string; cls: string; value: string; [k: string]: unknown }
interface HkSetupApi {
    loadHotkeys(): void;
    setHotkeysMenu(): void;
    refreshHotkeysMenu(): void;
    setHotkey(key: string, cmd: string): void;
    keysText(cmd: string): string;
    keysOf(cmd: string): string[];
    freeSpectateKey(): string;
    migrateBrowserSpecificHotkeys(): void;
    syncMessageKey(): void;
    migrateMouseControls(): void;
    getPressedKey(ev: Record<string, unknown>): string;
    saveHotkeys(): boolean;
    _lmCommitBindings(): boolean;
    _lmHotkeysLoadPending?: boolean;
    _lmHotkeysReadBlocked?: boolean;
    _lmPadDirty?: boolean;
    pad(): { commit(): boolean } | null;
}
class FakeEvent { type: string; constructor(t: string) { this.type = t; } }
class EmptyClass { }

function page(opts?: { store?: Record<string, string>; confirm?: boolean }) {
    const opt = opts || {};
    const store: Record<string, string> = Object.assign({}, opt.store || {});
    const timers: Array<{ id: number; f: () => void; ms: number }> = [];
    const handlers: Record<string, (ev?: unknown) => void> = {};
    const toasts: string[] = [], sets: string[] = [];
    let tid = 0, visible = true, bodyHtml = '', full = false, asked = 0;
    const E: Record<string, FieldStub> = {};
    const field = (id: string, cls: string): void => { E[id] = { id, cls, value: '' }; };
    ['hk-feed', 'hk-split', 'hk-chatMessage', 'hk-comm1', 'spec-freeSpectate'].forEach(id => field(id, 'custom-key-in'));
    field('comm1', 'command-in');
    const doc = { activeElement: null, hidden: false, hasFocus: () => true, getElementById: () => null, querySelector: () => null, addEventListener() { }, dispatchEvent() { } };
    const $ = function (sel: unknown) {
        let els: FieldStub[] = [];
        if (sel === doc) return { on(ev: string, s: string, f: (ev?: unknown) => void) { handlers[ev + ' ' + s] = f; } };
        if (sel && typeof sel === 'object') els = [sel as FieldStub];
        else if (typeof sel === 'string' && /^#[\w-]+$/.test(sel)) els = E[sel.slice(1)] ? [E[sel.slice(1)]] : [];
        else if (sel === '#hotkeys .command-in') els = Object.values(E).filter(e => e.cls === 'command-in');
        else if (sel === '#hotkeys-cfg .custom-key-in') els = Object.values(E).filter(e => e.cls === 'custom-key-in');
        const o: {
            _t?: unknown;
            val(v?: string): unknown;
            attr(n: string, ...rest: unknown[]): unknown;
            each(f: (this: FieldStub) => void): typeof o;
            append(h: string): typeof o;
            perfectScrollbar(): typeof o; closest(): typeof o; find(): typeof o;
            fadeOut(): typeof o; fadeIn(): typeof o; is(): boolean;
            text(t: unknown): typeof o; html(): string;
        } = {
            val(v?: string) { if (v === undefined) return els[0] && els[0].value; els.forEach(e => { e.value = v; }); return o; },
            attr(n: string, ...args: unknown[]) { if (args.length === 0) return els[0] && els[0][n]; return o; },
            each(f) { els.forEach(e => f.call(e)); return o; },
            append(h) { if (sel === 'body') bodyHtml += h; return o; },
            perfectScrollbar() { return o; }, closest() { return o; }, find() { return o; },
            fadeOut() { if (sel === '#hotkeys') visible = false; return o; },
            fadeIn() { if (sel === '#hotkeys') visible = true; return o; },
            is() { return visible; },
            text(t) { o._t = t; return o; }, html() { return String(o._t); }
        };
        return o;
    };
    const w: {
        $: typeof $; document: typeof doc; innerWidth: number; innerHeight: number;
        navigator: { getGamepads(): unknown[] };
        requestAnimationFrame(): void; setInterval(): void;
        setTimeout(f: () => void, ms: number): number;
        clearTimeout(id: number): void;
        Date: DateConstructor; Math: Math; Number: NumberConstructor; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; RegExp: RegExpConstructor; Error: ErrorConstructor;
        Event: typeof FakeEvent; MouseEvent: typeof EmptyClass; WheelEvent: typeof EmptyClass;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        confirm(): boolean;
        toastr: { info(m: string): void; warning(m: string): void; error(m: string): void };
        lmT: (k: string, v?: unknown[]) => string; _lmTH: (k: string) => string; escapeChar: Record<string, string>;
        readLocalStorageJSON(k: string, d: unknown): unknown;
        lmRenameOldHotkeys(m?: unknown): void; defineChatCommand(): void;
        chatCommand: Record<string, string>;
        hotkeysCommand: Record<string, { label: string; defaultKey: string; type?: string; keyDown(): void }>;
        defaultmapsettings: Record<string, unknown>; application: Record<string, unknown>; Settings: null; legendmod5: { gamepadEnabled: boolean };
        addEventListener(t: string, f: () => void): void; _L: Record<string, Array<() => void>>;
        window?: unknown; hs?: HkSetupApi; hotkeys?: Record<string, string>;
        LMGamepad?: { getMap(): Record<number, string>; defaultMap(): Record<number, string> };
    } = {
        $: $, document: doc, innerWidth: 1000, innerHeight: 800,
        navigator: { getGamepads: () => [] },
        requestAnimationFrame() { }, setInterval() { },
        setTimeout(f, ms) { const t = { id: ++tid, f, ms }; timers.push(t); return t.id; },
        clearTimeout(id) { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
        Date, Math, Number, JSON, Object, Array, String, RegExp, Error,
        Event: FakeEvent, MouseEvent: EmptyClass, WheelEvent: EmptyClass,
        localStorage: {
            getItem: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
            setItem(k, v) { if (full) throw new Error('QuotaExceededError'); sets.push(k); store[k] = String(v); },
            removeItem(k) { delete store[k]; }
        },
        confirm() { asked++; return opt.confirm !== false; },
        toastr: { info(m) { toasts.push('info:' + m); }, warning(m) { toasts.push('warn:' + m); }, error(m) { toasts.push('error:' + m); } },
        lmT: k => k, _lmTH: k => k, escapeChar: { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' },
        readLocalStorageJSON(k, d) { try { const v = store[k]; return v ? JSON.parse(v) as unknown : d; } catch { return d; } },
        lmRenameOldHotkeys() { }, defineChatCommand() { },
        chatCommand: { comm1: 'Hi' },
        hotkeysCommand: {
            'hk-feed': { label: 'Feed', defaultKey: 'W', keyDown() { } },
            'hk-split': { label: 'Split', defaultKey: 'SPACE', keyDown() { } },
            'hk-chatMessage': { label: 'Chat', defaultKey: 'ENTER', keyDown() { } },
            'hk-comm1': { label: '', defaultKey: '1', type: 'command', keyDown() { } }
        },
        defaultmapsettings: {}, application: {}, Settings: null, legendmod5: { gamepadEnabled: true },
        addEventListener(t, f) { (w._L[t] = w._L[t] || []).push(f); }, _L: {}
    };
    w.window = w;
    vm.createContext(w);
    vm.runInContext(escSrc, w);
    vm.runInContext(g1eSrc, w);
    vm.runInContext(gpSrc, w);
    vm.runInContext(setupSrc + '\nwindow.hs = hotkeysSetup;', w);
    const hs = w.hs!;
    hs.loadHotkeys();
    hs.setHotkeysMenu();
    hs.refreshHotkeysMenu();
    sets.length = 0;
    return {
        w, hs, store, timers, handlers, toasts, sets, E,
        get bodyHtml() { return bodyHtml; }, get visible() { return visible; }, set visible(v) { visible = v; },
        set full(v: boolean) { full = v; }, get asked() { return asked; },
        run() { const q = timers.splice(0); q.forEach(t => t.f()); return q; },
        stored(k?: string) { try { return JSON.parse(store[k || 'ogarioHotkeys']) as Record<string, unknown>; } catch { return null; } },
        click(sel: string) { handlers['click ' + sel]({ preventDefault() { } }); }
    };
}

/* the window: Restore and Close, no Save button */
const p = page();
check('no Save button in the Hotkeys window', !/save-hotkeys/.test(p.bodyHtml) && /reset-hotkeys/.test(p.bodyHtml) && /close-hotkeys/.test(p.bodyHtml));
check('no Save click handler', !p.handlers['click #save-hotkeys']);

/* change a key: works at once, stored 600 ms later, one save for a repeated press */
p.hs.setHotkey('F9', 'hk-feed');
check('new key in effect at once', p.w.hotkeys!.F9 === 'hk-feed' && !p.w.hotkeys!.W, p.w.hotkeys);
check('not written on the keystroke itself', p.sets.indexOf('ogarioHotkeys') < 0);
check('one save waits 600 ms', p.timers.length === 1 && p.timers[0].ms === 600, p.timers.map(t => t.ms));
p.hs.setHotkey('F9', 'hk-feed');
p.hs.setHotkey('F8', 'hk-split');
check('a burst of changes waits for one save', p.timers.length === 1);
p.run();
let st = p.stored()!;
check('change -> stored', st && st.F9 === 'hk-feed' && st.F8 === 'hk-split' && !st.W && !st.SPACE, st);
check('stored once for the burst', p.sets.filter(k => k === 'ogarioHotkeys').length === 1, p.sets);
check('the field shows the new key', p.E['hk-feed'].value === 'F9', p.E['hk-feed'].value);

/* a reload loads it */
p.hs.loadHotkeys();
check('loads again after a reload', p.w.hotkeys!.F9 === 'hk-feed' && p.hs.keysText('hk-feed') === 'F9');

/* clear (DEL, Backspace sends DEL too) */
p.sets.length = 0;
p.hs.setHotkey('DEL', 'hk-feed');
check('clear in effect at once', !Object.keys(p.w.hotkeys!).some(k => k !== 'spec-messageKey' && p.w.hotkeys![k] === 'hk-feed'));
p.run();
st = p.stored()!;
check('clear -> stored', st && !Object.keys(st).some(k => st[k] === 'hk-feed'), st);

/* a mouse button */
p.hs.setHotkey('MOUSE 4', 'hk-split');
p.run();
check('mouse button -> stored', p.stored()!['MOUSE 4'] === 'hk-split' && p.stored()!.F8 === 'hk-split');

/* a gamepad button on the same row */
p.hs.setHotkey('PAD B', 'hk-feed');
check('pad button in effect at once', p.w.LMGamepad!.getMap()[1] === 'hk-feed');
check('pad button waits for the save', p.timers.length === 1);
p.run();
let gp = p.stored('lmGamepad') as { map?: Record<number, string> } | null;
check('pad button -> stored', !!(gp && gp.map && gp.map[1] === 'hk-feed'), gp);
p.hs.setHotkey('DEL', 'hk-feed');
p.run();
gp = p.stored('lmGamepad') as { map?: Record<number, string> } | null;
check('DEL frees the pad button and it is stored', !!(gp && gp.map && gp.map[1] !== 'hk-feed'), gp && gp.map);

/* a chat command text */
p.E.comm1.value = 'Hello team';
p.handlers['input #hotkeys .command-in']();
check('chat command text waits 600 ms', p.timers.length === 1 && p.timers[0].ms === 600);
p.run();
check('chat command text -> stored and in effect', ((p.stored('ogarioCommands') || {}) as { comm1?: string }).comm1 === 'Hello team' && p.w.chatCommand.comm1 === 'Hello team');

/* Close keeps the change and saves one still waiting */
p.hs.setHotkey('F7', 'hk-feed');
check('waiting before Close', p.timers.length === 1 && p.stored()!.F7 !== 'hk-feed');
p.click('#close-hotkeys');
check('Close saves the waiting change at once', p.stored()!.F7 === 'hk-feed' && p.timers.length === 0);
check('Close keeps the change in effect', p.w.hotkeys!.F7 === 'hk-feed');
check('Close closes', p.visible === false);
p.hs.loadHotkeys();
check('kept after a reload', p.w.hotkeys!.F7 === 'hk-feed');

/* leaving the page saves a waiting change */
p.hs.setHotkey('F6', 'hk-split');
(p.w._L.pagehide || []).forEach(f => f());
check('pagehide saves a waiting change', p.stored()!['F6'] === 'hk-split');

/* full storage: said once, the key still works */
p.full = true;
p.toasts.length = 0;
p.hs.setHotkey('F5', 'hk-feed');
p.hs.setHotkey('F4', 'hk-split');
p.run();
check('full storage: one error toast, key works', p.toasts.filter(t => /^error:/.test(t)).length === 1 && p.w.hotkeys!.F5 === 'hk-feed', p.toasts);
p.full = false;
p.click('#close-hotkeys');
check('Close saves what the full storage refused', p.stored()!.F5 === 'hk-feed');
p.sets.length = 0;
p.click('#close-hotkeys');
check('Close without a change writes nothing', p.sets.length === 0, p.sets);

/* an import wrote gamepad buttons (they take effect at the next load): a later key change saves the
 * keys but not the old pad map over them; a pad change in the window still saves the map */
const importedMap = Object.assign({}, p.w.LMGamepad!.defaultMap(), { 2: 'hk-split' });
const imported = JSON.stringify({ v: 1, map: importedMap });
p.store.lmGamepad = imported;
p.hs.setHotkey('F3', 'hk-feed');
p.run();
check('import then a key change: key stored, imported pad buttons kept', p.stored()!.F3 === 'hk-feed' && p.store.lmGamepad === imported, p.store.lmGamepad);
p.hs.setHotkey('PAD A', 'hk-feed');
p.run();
check('a pad change after it still saves the map', ((p.stored('lmGamepad') || {}) as { map: Record<number, string> }).map[0] === 'hk-feed');

/* Restore asks first */
let q = page({ confirm: false });
q.hs.setHotkey('F9', 'hk-feed');
q.run();
q.click('#reset-hotkeys');
check('restore asks', q.asked === 1);
check('restore declined: nothing changes', q.w.hotkeys!.F9 === 'hk-feed' && q.stored()!.F9 === 'hk-feed');
q = page({ confirm: true, store: { ogarioHotkeys: JSON.stringify({ F9: 'hk-feed', SPACE: 'hk-split', ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER' }) } });
q.hs.setHotkey('PAD A', 'hk-split');
q.run();
q.click('#reset-hotkeys');
st = q.stored()!;
check('restore confirmed: defaults in effect and stored at once', q.asked === 1 && q.w.hotkeys!.W === 'hk-feed' && !q.w.hotkeys!.F9 && st.W === 'hk-feed' && !st.F9 && q.timers.length === 0, st);
gp = q.stored('lmGamepad') as { map?: Record<number, string> } | null;
check('restore confirmed: default pad buttons stored', !!(gp && JSON.stringify(gp.map) === JSON.stringify(q.w.LMGamepad!.defaultMap())));

/* the "Free spectate" row: hotkeys['spec-freeSpectate'] is a key name, no command, so its key may
 * also run a command (Double split on Q while playing); keyboard keys only, saved like a key */
{
    const r = page(), fk = () => r.hs.freeSpectateKey();
    check('free spectate: defaults on Q, the row shows Q', r.w.hotkeys!['spec-freeSpectate'] === 'Q' && fk() === 'Q' && r.E['spec-freeSpectate'].value === 'Q', r.w.hotkeys);
    r.hs.setHotkey('E', 'hk-split');
    r.toasts.length = 0;
    r.hs.setHotkey('Q', 'hk-feed');
    check('a command bound to Q keeps free spectate on Q (no toast about it)', r.w.hotkeys!.Q === 'hk-feed' && fk() === 'Q' && r.hs.keysText('hk-feed') === 'Q' &&
        !r.toasts.some(t => /hkMoved|hkUnbound/.test(t)), [r.w.hotkeys, r.toasts]);
    r.toasts.length = 0;
    r.hs.setHotkey('E', 'spec-freeSpectate');
    check('the row bound to E: moved, the command on E keeps E, Q stays the command\'s', fk() === 'E' && r.w.hotkeys!.E === 'hk-split' && r.w.hotkeys!.Q === 'hk-feed' &&
        r.E['spec-freeSpectate'].value === 'E' && r.hs.keysOf('hk-split').join() === 'E' && !r.toasts.length, [r.w.hotkeys, r.toasts]);
    r.hs.setHotkey('F2', 'hk-split');
    check('the command moved off E: free spectate stays on E', fk() === 'E' && !r.w.hotkeys!.E, r.w.hotkeys);
    r.run();
    check('the row\'s key -> stored', r.stored()!['spec-freeSpectate'] === 'E', r.stored());
    for (const k of ['MOUSE 4', 'MOUSE LEFT', 'CTRL+E', 'ALT+Q', 'CTRL']) {
        r.toasts.length = 0;
        r.hs.setHotkey(k, 'spec-freeSpectate');
        check('the row refuses ' + k + ' (said so), keeps E', fk() === 'E' && !r.w.hotkeys![k] && r.E['spec-freeSpectate'].value === 'E' &&
            r.toasts.join() === 'warn:settings.hk-freeSpectateKeysOnly', [r.w.hotkeys, r.toasts]);
    }
    /* export / import: the stored hotkeys go out and come back as they are, with the import's steps */
    const exported = r.store.ogarioHotkeys;
    const s = page({ store: { ogarioHotkeys: exported } });
    check('a saved row loads again (also an imported save)', s.hs.freeSpectateKey() === 'E' && s.E['spec-freeSpectate'].value === 'E');
    s.w.hotkeys = JSON.parse(exported) as Record<string, string>;
    s.hs.migrateBrowserSpecificHotkeys(); s.hs.syncMessageKey(); s.hs.migrateMouseControls(); s.hs.refreshHotkeysMenu();
    check('    ... the import\'s steps keep it', s.hs.freeSpectateKey() === 'E' && s.E['spec-freeSpectate'].value === 'E', s.w.hotkeys);
    r.hs.setHotkey('DEL', 'spec-freeSpectate');
    check('DEL clears the row: no free spectate key, the commands keep theirs', fk() === '' && r.w.hotkeys!['spec-freeSpectate'] === '' && r.E['spec-freeSpectate'].value === '' &&
        r.w.hotkeys!.Q === 'hk-feed', r.w.hotkeys);
    r.run();
    r.hs.loadHotkeys();
    check('    ... stored and still cleared after a reload (not Q again)', r.stored()!['spec-freeSpectate'] === '' && fk() === '', r.stored());
    r.hs.setHotkey('E', 'spec-freeSpectate');
    check('    ... a key on the cleared row', fk() === 'E');
    r.click('#reset-hotkeys');
    check('Restore: free spectate back on Q, stored, the row shows it', fk() === 'Q' && r.stored()!['spec-freeSpectate'] === 'Q' && r.E['spec-freeSpectate'].value === 'Q', r.stored());
    const o = page({ store: { ogarioHotkeys: JSON.stringify({ W: 'hk-feed', E: 'hk-split' }), ogarioHotkeysKnown: JSON.stringify(['hk-feed', 'hk-split', 'hk-chatMessage', 'hk-comm1']) } });
    check('old save without the row: free spectate on Q, the row shows Q', o.hs.freeSpectateKey() === 'Q' && o.E['spec-freeSpectate'].value === 'Q' && o.hs.keysText('hk-feed') === 'W');
}

/* IN-1: Cmd (Meta) + a key is the browser's or the system's shortcut (Cmd+C, Cmd+1), never a
 * hotkey; the Meta keys keep their names, keys without Cmd are as before */
{
    const r = page(), k = (code: number, o?: Record<string, unknown>) => r.hs.getPressedKey(Object.assign({ keyCode: code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }, o || {}));
    check('Cmd+C, Cmd+1, Cmd+Ctrl+E: no key', k(67, { metaKey: true }) === '' && k(49, { metaKey: true }) === '' && k(69, { metaKey: true, ctrlKey: true }) === '');
    check('the Meta keys themselves keep their names', k(91, { metaKey: true }) === 'META' && k(92, { metaKey: true }) === 'META' && k(93, { metaKey: true }) === 'MENU');
    check('without Cmd: C, 1, CTRL+E as before', k(67) === 'C' && k(49) === '1' && k(69, { ctrlKey: true }) === 'CTRL+E');
}
/* #106: Quick Respawn Backquote / TILDE normalization across non-US keyCodes + Meta/modifier + remap */
{
    const r = page(), k = (o: Record<string, unknown>) => r.hs.getPressedKey(Object.assign({ keyCode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }, o || {}));
    check('#106: Backquote normalizes to TILDE regardless of non-US keyCode (191/220/223/226) and legacy 192',
        [191, 220, 223, 226].every(kc => k({ code: 'Backquote', keyCode: kc }) === 'TILDE') && k({ keyCode: 192 }) === 'TILDE');
    check('    ... Backquote honors Ctrl/Alt modifiers and Meta still blocks it',
        k({ code: 'Backquote', keyCode: 192, ctrlKey: true }) === 'CTRL+TILDE' &&
        k({ code: 'Backquote', keyCode: 223, altKey: true }) === 'ALT+TILDE' &&
        k({ code: 'Backquote', keyCode: 192, metaKey: true }) === '');
    /* the name the keyCode gives set on another action (a binding made with that physical key before
     * Backquote became TILDE): it stays that key, with or without Ctrl; other layouts unaffected */
    r.hs.setHotkey('\\', 'hk-feed');
    r.hs.setHotkey('CTRL+/', 'hk-split');
    check('#106 QR-07: the physical Backquote key keeps a binding set under its keyCode name (\\, CTRL+/), never stolen for TILDE',
        k({ code: 'Backquote', keyCode: 220 }) === '\\' && k({ code: 'Backquote', keyCode: 191, ctrlKey: true }) === 'CTRL+/' &&
        k({ code: 'Backquote', keyCode: 191 }) === 'TILDE' && k({ code: 'Backquote', keyCode: 223 }) === 'TILDE' &&
        k({ code: 'Backslash', keyCode: 220 }) === '\\' && k({ code: 'Backquote', keyCode: 192 }) === 'TILDE');
    const chatKey = r.w.hotkeys!['spec-messageKey'];
    r.w.hotkeys!['spec-messageKey'] = "'";
    check('    ... nor the chat row key', k({ code: 'Backquote', keyCode: 222 }) === "'");
    r.w.hotkeys!['spec-messageKey'] = chatKey;
    r.hs.setHotkey('F6', 'hk-quickResp');
    check('    ... Quick Respawn remap to F6 updates binding and drops TILDE ownership',
        r.w.hotkeys!['F6'] === 'hk-quickResp' && r.w.hotkeys!['TILDE'] !== 'hk-quickResp');
}
/* IN-3: a mouse button bound on the chat row before its key is never the chat input's send key
 * (no key event names it): the key is, also after a reload */
{
    const r = page();
    r.hs.setHotkey('DEL', 'hk-chatMessage');
    r.hs.setHotkey('MOUSE 4', 'hk-chatMessage');
    check('chat row: only MOUSE 4: no send key in the chat input', r.w.hotkeys!['spec-messageKey'] === '', r.w.hotkeys!['spec-messageKey']);
    r.hs.setHotkey('ENTER', 'hk-chatMessage');
    check('chat row MOUSE 4 then ENTER: Enter is the send key, the button stays bound', r.w.hotkeys!['spec-messageKey'] === 'ENTER' && r.w.hotkeys!['MOUSE 4'] === 'hk-chatMessage', r.w.hotkeys);
    r.run();
    r.hs.loadHotkeys();
    check('    ... also after a reload', r.w.hotkeys!['spec-messageKey'] === 'ENTER', r.w.hotkeys!['spec-messageKey']);
}
/* Sticky cells take the left and right button on the game: binding one of them says so at once;
 * the wheel / buttons 4-5, or Sticky cells off, bind without that warning */
{
    const r = page();
    r.w.defaultmapsettings.stickyCell = true;
    r.hs.setHotkey('MOUSE RIGHT', 'hk-split');
    r.hs.setHotkey('MOUSE LEFT', 'hk-feed');
    const sw = r.toasts.filter(t => t.indexOf('warn:pkg.hor0w.stickyMouse') === 0);
    check('sticky cells on: binding the right or left button warns, the binding is kept', sw.length === 2 && r.w.hotkeys!['MOUSE RIGHT'] === 'hk-split' && r.w.hotkeys!['MOUSE LEFT'] === 'hk-feed', r.toasts);
    r.toasts.length = 0;
    r.hs.setHotkey('MOUSE 4', 'hk-chatMessage');
    r.w.defaultmapsettings.stickyCell = false;
    r.hs.setHotkey('F7', 'hk-split'); r.hs.setHotkey('MOUSE RIGHT', 'hk-split');
    check('no sticky warning for button 4, nor with sticky cells off', !r.toasts.some(t => t.indexOf('stickyMouse') >= 0), r.toasts);
}
/* a command that loses its key is named in the toast escaped (labels can be player-typed): the one escaper, _lmG1e */
{
    const r = page();
    r.w.lmT = (k, v) => k + (v ? ':' + v.join('|') : '');
    r.w.hotkeysCommand['hk-feed'].label = '<b>"Feed"&\'';
    r.hs.setHotkey('W', 'hk-split');
    const t = r.toasts.filter(x => /hkMoved|hkUnbound/.test(x));
    check('the moved key toast escapes the label (& < > " \')', t.length === 1 && t[0].indexOf('&lt;b&gt;&quot;Feed&quot;&amp;&#39;') !== -1 && t[0].indexOf('<b>') === -1, r.toasts);
}
/* the chord itself (real window.onmousedown / onmouseup): with sticky cells on the right button
 * holds the sticky flag and its bound command does not run; off, the command runs */
{
    const ma = v4.indexOf('    var _lmMouseHeld = {};'), mb = v4.indexOf('    window.onbeforeunload', ma);
    if (ma < 0 || mb < 0) check('mouse handlers found', false);
    else {
        const runs: string[] = [];
        const m: {
            hotkeys: Record<string, string>; keyBlind: Record<string, unknown>; defaultmapsettings: { stickyCell: boolean };
            application: Record<string, unknown>; drawRender: { RMB?: boolean };
            LM: { _lmSpecClickAt(): void }; document: { addEventListener(): void }; addEventListener(): void;
            $: () => { is(): boolean };
            hotkeysSetup: { inputClassName: string; mouseKey(w: number): string };
            hotkeysCommand: Record<string, { keyDown(): void; keyUp: null }>;
            window?: unknown;
            onmousedown?: (ev: unknown) => void;
            onmouseup?: (ev: unknown) => void;
        } = {
            hotkeys: { 'MOUSE RIGHT': 'hk-split' }, keyBlind: {}, defaultmapsettings: { stickyCell: true }, application: {}, drawRender: {},
            LM: { _lmSpecClickAt() { } }, document: { addEventListener() { } }, addEventListener() { },
            $: () => ({ is: () => false }),
            hotkeysSetup: { inputClassName: 'custom-key-in', mouseKey: w => ({ 1: 'MOUSE LEFT', 3: 'MOUSE RIGHT' } as Record<number, string>)[w] || '' },
            hotkeysCommand: { 'hk-split': { keyDown() { runs.push('split'); }, keyUp: null } }
        };
        m.window = m;
        vm.createContext(m);
        vm.runInContext(v4.slice(ma, mb), m);
        const ev = { which: 3, button: 2, target: {}, preventDefault() { } };
        m.onmousedown!(ev);
        check('sticky cells on: right button holds the sticky flag, its command does not run', m.drawRender.RMB === true && runs.length === 0, runs);
        m.onmouseup!(ev);
        m.defaultmapsettings.stickyCell = false;
        m.onmousedown!(ev); m.onmouseup!(ev);
        check('sticky cells off: the right button runs its command', (m.drawRender.RMB as boolean | undefined) === false && runs.length === 1, runs);
    }
}

/* #80 AM5 / AN2..AN3: malformed persisted hotkey maps (shadowed hasOwnProperty, prototype keys, non-strings, collision order) */
{
    const msSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'settings', 'map-settings.js'), 'utf8').replace(/\r\n/g, '\n');
    const rStart = msSrc.indexOf('function lmRenameOldHotkeys(map) {');
    const rEnd = msSrc.indexOf('\n/* The killer shown by', rStart);
    const renameFnSrc = msSrc.slice(rStart, rEnd);
    const r = page({
        store: {
            ogarioHotkeys: '{"hasOwnProperty":"hk-zoom1","__proto__":"hk-zoom1","constructor":"hk-feed","W":"hk-zoomRecall1","Q":"hk-feed","R":123,"spec-messageKey":"ENTER","spec-freeSpectate":""}',
            ogarioCommands: '{"hasOwnProperty":"bad","comm1":"Safe comm"}',
            ogarioHotkeysKnown: '["hk-zoom1","hk-feed"]'
        }
    });
    vm.runInContext(renameFnSrc, r.w);
    r.hs.loadHotkeys();
    const badObjMap: Record<string, unknown> = { W: 'hk-zoomRecall1' };
    Object.defineProperty(badObjMap, 'constructor', { value: { toString() { throw new Error('bad toString'); } }, enumerable: true, configurable: true });
    r.w.lmRenameOldHotkeys(badObjMap);
    check('#80 AN2/3: malformed hotkey save with shadowed hasOwnProperty/non-strings loads safely, preserves W -> hk-zoom1 and commands',
        r.w.hotkeys!.W === 'hk-zoom1' && r.w.hotkeys!.Q === 'hk-feed' && r.w.hotkeys!.R === undefined &&
        !Object.prototype.hasOwnProperty.call(r.w.hotkeys!, 'hasOwnProperty') &&
        !Object.prototype.hasOwnProperty.call(r.w.hotkeys!, 'constructor') &&
        r.w.hotkeys!['spec-freeSpectate'] === '' &&
        r.w.chatCommand.comm1 === 'Safe comm' &&
        r.hs.keysOf('hk-feed').join() === 'Q' &&
        badObjMap.W === 'hk-zoom1' && !Object.prototype.hasOwnProperty.call(badObjMap, 'constructor') &&
        (r.hs.syncMessageKey(), r.w.hotkeys!['spec-messageKey'] !== undefined), r.w.hotkeys);
}

/* #80 BI7.2: no save before the stored keys are read; the gamepad map commits on its own; a
 * refused settings save of the mouse migration announces the old switches again */
{
    const r = page({ store: { ogarioHotkeys: JSON.stringify({ F2: 'hk-feed' }), ogarioCommands: JSON.stringify({ comm1: 'Mine' }) } });
    const before = JSON.stringify(r.store);
    r.hs._lmHotkeysLoadPending = true;
    const preLoad = r.hs.saveHotkeys();
    check('before the stored hotkeys and commands are read: a save is refused, nothing written',
        /_lmHotkeysLoadPending: true,/.test(setupSrc) && preLoad === false && JSON.stringify(r.store) === before);
    r.hs.loadHotkeys();
    check('...the load ends the wait', (r.hs._lmHotkeysLoadPending as boolean | undefined) === false && r.w.hotkeys!.F2 === 'hk-feed');
    let commits = 0, padOk = true;
    r.hs.pad = () => ({ commit() { commits++; return padOk; } });
    r.hs._lmHotkeysReadBlocked = true; r.hs._lmPadDirty = true; r.toasts.length = 0;
    const blockedKeys = r.hs.saveHotkeys();
    check('keys unreadable: the gamepad map is still committed (its own record), the save reports the keys',
        blockedKeys === false && commits === 1 && (r.hs._lmPadDirty as boolean | undefined) === false && r.toasts.join() === 'error:game1.storage.hotkeysPaused', r.toasts);
    r.hs._lmHotkeysReadBlocked = false; r.hs._lmPadDirty = true; padOk = false; r.toasts.length = 0;
    const padRefused = r.hs.saveHotkeys();
    check('gamepad map refused: reported, kept for the next save', padRefused === false && commits === 2 && r.hs._lmPadDirty === true &&
        r.toasts.join() === 'error:modules.smalltools.storageFull', r.toasts);
    r.hs.pad = () => null; r.hs._lmPadDirty = false;
    const announced: Array<Record<string, unknown>> = [];
    const wc = r.w as unknown as Record<string, unknown>;
    wc.lmSettingsUserView = () => r.w.defaultmapsettings;
    wc.lmSettingsCommit = (v: Record<string, unknown>) => { announced.push({ mouseSplit: v.mouseSplit }); };
    r.w.defaultmapsettings.mouseSplit = true;
    r.w.application.saveSettings = (v: Record<string, unknown>) => { announced.push({ mouseSplit: v.mouseSplit }); throw new Error('QuotaExceededError'); };
    r.hs.migrateMouseControls();
    check('mouse migration whose settings save is refused: the switch back on and announced on again',
        r.w.defaultmapsettings.mouseSplit === true && JSON.stringify(announced) === JSON.stringify([{ mouseSplit: false }, { mouseSplit: true }]), announced);
}

/* #80 permanent fault: the stored hotkeys cannot be read at all (every read throws): the key
 * saves stay refused for the whole session, the stored keys are never written over */
{
    const r = page({ store: { ogarioHotkeys: JSON.stringify({ F2: 'hk-feed' }) } });
    const real = r.w.readLocalStorageJSON;
    r.w.readLocalStorageJSON = (k: string, d: unknown) => { if (k === 'ogarioHotkeys') throw new Error('SecurityError'); return real(k, d); };
    r.hs.loadHotkeys();
    const before = r.store.ogarioHotkeys;
    r.toasts.length = 0;
    r.hs.setHotkey('F9', 'hk-feed'); r.run();
    r.hs.setHotkey('F8', 'hk-split'); r.run();
    check('unreadable hotkeys: the read latch holds, every later key save is refused and nothing is written',
        r.hs._lmHotkeysReadBlocked === true && r.hs._lmCommitBindings() === false && r.store.ogarioHotkeys === before &&
        r.toasts.length > 0 && r.toasts.every(t => t === 'error:game1.storage.hotkeysPaused'), r.toasts);
}

process.exit(fail ? 1 : 0);
