/* Internal hook channel (event-driven EV-2): window._lmHooks of LMexpress/engine/core/boot/lib-guard.js,
 * run in a vm next to the real LMEvents. Dispatch is synchronous and in registration order; payloads are
 * passed as they are (not frozen, no context) and are delivered while _lmReplayQuiet is set (LMEvents
 * delivers nothing then); a throwing listener does not stop the next one and is warned once; off removes;
 * has() is false while a hook has no listener; emit does nothing while nobody listens; LMEvents (_has,
 * its listeners) is unaffected by hook listeners. settingApplied (EVT-9): the real setSettings of
 * app-menu.js sends it and the real mergetimer.js and app-visibility.js react to their keys, once per change,
 * also in a preset batch, never to the same value again; the real render-backend-pref.js (EVT-9b) shows the
 * renderer choice for renderBackend and its copies and switches the renderer only for another
 * renderBackend. node developers/tests/lmhooks.js */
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

/* settingApplied (event-driven EV-9, EVT-9): app-menu.js setSettings sends it after its switch, and the
 * owners of the moved reactions listen: mergetimer.js (mergeTimer, mergeRings, hudMergeSound) and
 * app-visibility.js (noSkins, the display toggles: app-skins.ts may not grow, size-baseline.json). The real setSettings, the real map-settings.js values and the real owner files
 * run in one page next to the real _lmHooks. Each moved key reacts exactly once to setSettings and to a
 * preset batch, not at all to the same value again; the switch of setSettings lost those 4 cases.
 * EVT-9b: the renderer (renderBackend, pixiRenderer, webgl2Acceleration) moved to render-backend-pref.js,
 * 3 more cases gone. */
{
    interface Applied { key: string; value: unknown; previous: unknown; same: boolean }
    interface Host {
        setSettings(id: string, checked: unknown): void;
        _lmOptionUi(key: string): void;
        _lmLoadOptSounds(): void;
        _lmChoiceSync(key: string): void;
        saveSettings(): void;
        _lmSliderCb: Record<string, string>;
        _lmBatchSave?: boolean;
        noSkins?: boolean;
    }
    interface MoveSettings { mergeTimer: boolean; mergeRings: boolean; hudMergeSound: boolean; noSkins: boolean; showGrid: boolean }
    interface SkinFlags { showCustomSkins: boolean; showCustomSkin: boolean }
    interface PageCtx extends Ctx {
        defaultmapsettings?: MoveSettings;
        legendmod5?: MoveSettings;
        application?: Host;
        legendmod?: SkinFlags;
        core?: { setSkins(on: boolean): void };
        ogario?: Record<string, unknown>;
        _lmMergeDescriptors?: () => void;
        drawRender?: { _lmPixiSettingChanged(): void };
    }
    const menu = sourcePaths.readSource('LMexpress/engine/core/app/app-menu.js').replace(/\r\n/g, '\n');
    const mStart = menu.indexOf('        setSettings(id, checked) {'), mEnd = menu.indexOf('        _lmOptionUi(key) {', mStart);
    const ms = sourcePaths.readSource('LMexpress/engine/core/settings/map-settings.js').replace(/\r\n/g, '\n');
    const msStart = ms.indexOf('var defaultmapsettings = {'), msEnd = ms.indexOf('\nvar profiles = [];', msStart);
    const found = mStart > 0 && mEnd > mStart && msStart >= 0 && msEnd > msStart;
    check('settingApplied: setSettings (app-menu.js) and the settings (map-settings.js) are found', found, [mStart, mEnd, msStart, msEnd].join());
    if (!found) process.exit(1);
    const setSettingsSrc = menu.slice(mStart, mEnd);

    /* the switch of setSettings: 43 cases before EVT-9, 4 of them moved to their owners, then the
     * renderer's 3 (EVT-9b) */
    const MOVED = ['mergeTimer', 'mergeRings', 'hudMergeSound', 'noSkins'];
    const RENDERER = ['renderBackend', 'pixiRenderer', 'webgl2Acceleration'];
    const sw = setSettingsSrc.slice(setSettingsSrc.indexOf('switch (id) {'));
    const cases = (sw.match(/^\s*case '[^']+':/gm) || []).map((c) => c.trim().slice(6, -2));
    check('the switch of setSettings has 43 - 4 - 3 = 36 cases, none of the moved keys, no renderer key (EVT-9b)',
        cases.length === 36 && MOVED.concat(RENDERER).every((k) => cases.indexOf(k) < 0) && !/lmRenderBackend/.test(setSettingsSrc),
        cases.length + ' ' + MOVED.concat(RENDERER).filter((k) => cases.indexOf(k) >= 0).join());

    const t = make();
    const ctx: PageCtx = t.ctx;
    vm.runInContext(ms.slice(msStart, msEnd), ctx);
    const S = ctx.defaultmapsettings;
    if (!S) { check('map-settings.js made defaultmapsettings', false); process.exit(1); }
    ctx.legendmod5 = S;
    ctx.ogario = {};
    /* own: the switch setSettings shows for the key it sets; ui: a switch shown by a reaction */
    const own: string[] = [], ui: string[] = [], skins: boolean[] = [];
    let sounds = 0, saves = 0, cur = '';
    const host: Host = vm.runInContext('({\n' + setSettingsSrc + '\n})', ctx);
    host._lmOptionUi = (k) => { (k === cur ? own : ui).push(k); };
    host._lmLoadOptSounds = () => { sounds++; };
    const choices: string[] = [];
    let switches = 0;
    host._lmChoiceSync = (k) => { choices.push(k); };
    ctx.drawRender = { _lmPixiSettingChanged() { switches++; } };
    host.saveSettings = () => { saves++; };
    host._lmSliderCb = {};
    const lm: SkinFlags = { showCustomSkins: true, showCustomSkin: true };
    ctx.application = host;
    ctx.legendmod = lm;
    ctx.core = { setSkins(on) { skins.push(on); } };
    ctx._lmMergeDescriptors = () => { };
    vm.runInContext(sourcePaths.readSource('LMexpress/engine/core/app/app-visibility.js'), ctx);
    vm.runInContext(sourcePaths.readSource('LMexpress/engine/mergetimer.js'), ctx);
    vm.runInContext(sourcePaths.readSource('LMexpress/engine/core/settings/render-backend-pref.js'), ctx);
    check('mergetimer.js, app-visibility.js and render-backend-pref.js listen to settingApplied', t.H.has('settingApplied'));

    const sent: Applied[] = [];
    t.H.on('settingApplied', (d) => { sent.push(Object.assign({ key: '', value: null, previous: null, same: false }, d)); });
    const set = (k: string, v: unknown): void => { cur = k; try { host.setSettings(k, v); } finally { cur = ''; } };
    /* the reaction of each moved key, counted by what only its owner does: the other countdown's
     * switch (mergetimer.js), the merge sound loaded (mergetimer.js), the core's skins (app-visibility.js) */
    const reactions = (): Record<string, number> => ({
        mergeTimer: ui.filter((k) => k === 'mergeRings').length,
        mergeRings: ui.filter((k) => k === 'mergeTimer').length,
        hudMergeSound: sounds,
        noSkins: skins.length
    });
    const reset = (): void => {
        S.mergeTimer = false; S.mergeRings = false; S.hudMergeSound = false; S.noSkins = false;
        own.length = 0; ui.length = 0; skins.length = 0; sounds = 0; saves = 0; sent.length = 0;
    };
    const J = JSON.stringify;
    /* the four moved settings now (read through a call: the checks run after setSettings changed them) */
    const now = (): string => J([S.mergeTimer, S.mergeRings, S.hudMergeSound, S.noSkins]);
    const only = (k: string): string => J(MOVED.reduce((o: Record<string, number>, m) => { o[m] = m === k ? 1 : 0; return o; }, {}));

    /* one key at a time through setSettings: the other countdown is on before each, so the merge
     * timer and the rings have something to turn off */
    const one: Record<string, string> = {};
    for (const k of MOVED) {
        reset();
        if (k === 'mergeTimer') S.mergeRings = true;
        if (k === 'mergeRings') S.mergeTimer = true;
        set(k, true);
        one[k] = J([J(reactions()) === only(k), sent.length, sent.length && sent[0].key, sent.length && sent[0].same, saves, J(own)]);
    }
    check('setSettings: each moved key reacts exactly once, only its own reaction (one settingApplied, same false, one save)',
        MOVED.every((k) => one[k] === J([true, 1, k, false, 1, J([k])])), J(one));
    reset();
    S.mergeRings = true;
    set('mergeTimer', true);
    set('noSkins', true);
    check('  its effects: the timer on turns the rings off; No skins on hides the custom skins and the core\'s skins',
        now() === J([true, false, false, true]) && host.noSkins === true && lm.showCustomSkins === false && lm.showCustomSkin === false && J(skins) === J([false]));

    /* the same value again: settingApplied (same: true), no reaction */
    reset();
    S.mergeTimer = true; S.mergeRings = true; S.hudMergeSound = true; S.noSkins = true;
    for (const k of MOVED) set(k, true);
    check('the same value again: settingApplied with same: true for each key, no reaction at all',
        J(reactions()) === J({ mergeTimer: 0, mergeRings: 0, hudMergeSound: 0, noSkins: 0 }) && sent.length === 4 &&
        sent.every((d) => d.same === true && d.value === true && d.previous === true),
        J(reactions()) + ' ' + sent.length);
    check('  the switch of each still shows its value (setSettings itself), nothing else is touched',
        J(own) === J(MOVED) && ui.length === 0 && [S.mergeTimer, S.mergeRings, S.hudMergeSound, S.noSkins].every((v) => v === true));

    /* a preset batch (app-menu-build.js setOpt: only the values that differ, one save at the end) */
    reset();
    S.mergeRings = true;
    const showGrid0 = S.showGrid;
    host._lmBatchSave = true;
    const preset: Record<string, boolean> = { mergeTimer: true, hudMergeSound: true, noSkins: true, showGrid: !showGrid0 };
    for (const k of Object.keys(preset)) if (Reflect.get(S, k) !== preset[k]) set(k, preset[k]);
    const b1 = reactions(), saves1 = saves;
    const preset2: Record<string, boolean> = { mergeRings: true, mergeTimer: false };
    for (const k of Object.keys(preset2)) if (Reflect.get(S, k) !== preset2[k]) set(k, preset2[k]);
    host._lmBatchSave = false;
    const b2 = reactions();
    check('a preset batch: each moved key reacts exactly once, nothing is saved during the batch',
        J(b1) === J({ mergeTimer: 1, mergeRings: 0, hudMergeSound: 1, noSkins: 1 }) && saves1 === 0 &&
        J(b2) === J({ mergeTimer: 1, mergeRings: 1, hudMergeSound: 1, noSkins: 1 }) && saves === 0 &&
        J(sent.map((d) => d.key)) === J(['mergeTimer', 'hudMergeSound', 'noSkins', 'showGrid', 'mergeRings']),
        J(b1) + ' ' + J(b2) + ' ' + saves + ' ' + J(sent.map((d) => d.key)));
    check('  its result: the rings on (the second preset) turned the timer off, so the timer was not set again',
        now() === J([false, true, true, true]));
    S.showGrid = showGrid0;

    /* the renderer (EVT-9b, render-backend-pref.js): the Renderer select shows the choice for
     * renderBackend and for each of its read-only copies, the same value again too; only another value
     * of renderBackend switches the renderer (drawRender._lmPixiSettingChanged), once */
    const rb0 = Reflect.get(S, 'renderBackend');
    choices.length = 0; switches = 0; sent.length = 0;
    set('renderBackend', 'canvas');
    const rb1 = J([J(choices), switches]);
    set('renderBackend', 'canvas');
    const rb2 = J([J(choices), switches]);
    set('pixiRenderer', false);
    set('webgl2Acceleration', true);
    const rb3 = J([J(choices), switches]);
    check('the renderer: another renderBackend switches it once; the same again and its copies only show the choice',
        rb1 === J([J(['renderBackend']), 1]) && rb2 === J([J(['renderBackend', 'renderBackend']), 1]) &&
        rb3 === J([J(['renderBackend', 'renderBackend', 'renderBackend', 'renderBackend']), 1]) &&
        J(sent.map((d) => d.key)) === J(['renderBackend', 'renderBackend', 'pixiRenderer', 'webgl2Acceleration']),
        [rb1, rb2, rb3, J(sent.map((d) => d.key))].join(' '));
    choices.length = 0;
    set('renderBackend', rb0);
    check('  back to the first renderer: switched again, the select shows it', switches === 2 && J(choices) === J(['renderBackend']), switches + ' ' + J(choices));

    /* not a gameplay setting (no key of LM_SETTINGS_DEFAULTS): nothing is sent */
    sent.length = 0;
    set('performanceMode', true);
    check('setSettings of an unknown key: no settingApplied', sent.length === 0);
}

console.log(fail ? fail + ' FAILED' : 'all _lmHooks checks passed');
process.exit(fail ? 1 : 0);
