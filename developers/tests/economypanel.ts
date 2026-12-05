/* Live Economy Panel (modules/economy/economy-panel.js with economy-helpers.js, rewards.js and
 * challenges.js) in a vm with a stubbed jQuery: the hourly / daily rows before a login, the paid
 * New quest button only while no quest runs, the 7 h brew countdown, a brew / open / New quest
 * that was not sent, and the private-room gate of the panel, Claim All and the challenge claim; the
 * GameConfiguration index of config-index.js against the old single function's (diff-configindex.json).
 * node developers/tests/economypanel.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import path = require('path');
import fakedom = require('./lib/fakedom');
import differential = require('./lib/differential');
const { readSource: _lmReadSource } = sourcePaths;
const { makeDoc } = fakedom;

const modDir = path.join(__dirname, '..', '..', 'LMexpress', 'modules');
const dir = path.join(modDir, 'economy');
const read = (f: string): string => _lmReadSource(path.join(dir, f));
const ns = _lmReadSource(path.join(modDir, 'utils', '_namespace.js'));
const esc = _lmReadSource(path.join(modDir, 'utils', 'html-escape.js'));
const helpers = read('economy-helpers.js'), panel = read('economy-panel.js'), rewards = read('rewards.js'), challenges = read('challenges.js');
let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !extra ? '' : '  -> ' + extra)); if (!c) fail++; };

interface EconomyCtx {
    console: { log(): void; warn(): void; error(): void };
    Date: DateConstructor;
    Math: Math;
    Number: NumberConstructor;
    String: StringConstructor;
    Object: ObjectConstructor;
    JSON: JSON;
    parseInt: typeof parseInt;
    setTimeout: () => number;
    setInterval: () => number;
    document: unknown;
    $: (sel: unknown) => unknown;
    toastr: { info(m: string): void; error(m: string): void; warning(m: string): void; success(m: string): void };
    _lmUR: (k: string, v?: unknown[]) => string;
    _lmUE: (k: string, v?: unknown[]) => string;
    _lmRestoreWhenPurchaseSettled: () => void;
    getAgarConfigIndex: () => Record<string, unknown>;
    getAgarTimedEventInfo: (id: string) => { purchaseId: string; currentPrice: number; currency: string } | null;
    formatAgarCurrency: (a: number, c: string) => string;
    application: { user: { coins: number; dna: number; potionsStatus: Record<string, unknown> }; activateTimedEvent?: (id: string) => boolean };
    LM: { theme: { getModalTheme(): Record<string, unknown> } };
    window?: EconomyCtx;
    _lmTimedEventState?: Record<string, unknown>;
    _lmActiveQuests?: Array<{ expiresAt: number }>;
    _lmPotionBusy?: Record<number, number>;
    renderAgarEconomyPanel?: (n: number) => void;
    lmAccountReady?: () => boolean;
    brewPotion?: (s?: unknown) => boolean;
    openPotion?: (s?: unknown) => boolean;
    softPurchase?: (id?: unknown) => boolean;
    _lmRoomShopOff?: () => boolean;
    claimDailyChallenge?: (s: unknown) => boolean;
    claimGifts?: () => boolean;
    questActivationReq?: () => boolean;
    getLiveTimedEventSecondsRemaining?: () => number;
    _lmDailyChallenges?: { day: number; challenges: Array<{ slot: number; completed: boolean; claimed: boolean }> };
    legendmod?: { isLegendWorld: boolean };
    claimAllRewardsAndGifts?: () => void;
    _lmBuildDailyChallengesSection?: (t: Record<string, string>) => { className?: string; children?: unknown[]; onclick?: () => void; disabled?: boolean } | null;
    [k: string]: unknown;
}

function makeCtx() {
    let lastHtml = '';
    const handlers: Record<string, (this: Record<string, unknown>, e: { preventDefault(): void; stopPropagation(): void }) => unknown> = {};
    const panelObj = { length: 1, css() { return this; }, html(h: string) { lastHtml = h; return this; }, insertAfter() { return this; } };
    const docJq = { off() { return this; }, on(_ev: string, sel: string, f: typeof handlers[string]) { handlers[sel] = f; return this; } };
    const document = { hidden: true, addEventListener() { }, getElementById: () => null };
    const pageJq = function (sel: unknown) {
        if (sel === '#profile') return { length: 1, find() { return { not() { return { length: 0 }; } }; }, append() { } };
        if (sel === '#lm-economy-status-panel') return panelObj;
        if (sel === document) return docJq;
        return { length: 0 };
    };
    const toasts: Array<[string, string]> = [];
    const ctx: EconomyCtx = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, Number, String, Object, JSON, parseInt,
        setTimeout: () => 0, setInterval: () => 1, document, $: pageJq,
        toastr: { info: m => toasts.push(['info', m]), error: m => toasts.push(['error', m]), warning: m => toasts.push(['warning', m]), success: m => toasts.push(['success', m]) },
        _lmUR: (k, v) => k + (v ? '(' + v.join(',') + ')' : ''),
        _lmUE: (k, v) => k + (v ? '(' + v.join(',') + ')' : ''),
        _lmRestoreWhenPurchaseSettled() { },
        getAgarConfigIndex: () => ({}),
        getAgarTimedEventInfo: id => (id === 'dailyQuest' ? { purchaseId: '1_quest_activation_24h', currentPrice: 90, currency: 'coin' } : null),
        formatAgarCurrency: (a, c) => a + ' ' + c,
        application: { user: { coins: 1000, dna: 0, potionsStatus: {} } },
        LM: { theme: { getModalTheme: () => ({}) } }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(ns + '\n' + esc, ctx);
    vm.runInContext(helpers, ctx);
    vm.runInContext(panel, ctx);
    /* a click on a clicked element with these attributes (jQuery $(this)) */
    const click = (sel: string, attrs: Record<string, string>) => {
        const el = {}, jq = { attr: (k: string) => attrs[k], prop() { return this; }, css() { return this; }, text() { return ''; }, hasClass: () => false, addClass() { return this; } };
        ctx.$ = x => (x === el ? jq : pageJq(x));
        try { return handlers[sel].call(el, { preventDefault() { }, stopPropagation() { } }); } finally { ctx.$ = pageJq; }
    };
    return { ctx, html: () => lastHtml, handlers, toasts, click };
}
const now = Date.now();

/* EM-4: a logout empties the timed events: both rows wait for the server, not "ready" */
{
    const r = makeCtx();
    r.ctx._lmTimedEventState = Object.create(null);
    r.ctx.renderAgarEconomyPanel!(5);
    const h = r.html();
    check('logged out: hourly and daily rows wait for the server', !/>ready</.test(h) && (h.match(/>waitingServer</g) || []).length === 2,
        'ready x' + (h.match(/>ready</g) || []).length + ', waitingServer x' + (h.match(/>waitingServer</g) || []).length);
    r.ctx._lmTimedEventState = { hourlyBonus: { readyAt: now } };
    r.ctx.renderAgarEconomyPanel!(5);
    check('logged in, no dailyQuest event: both rows ready', (r.html().match(/>ready</g) || []).length === 2);
}

/* EM-2: the paid New quest button only while no quest runs (official WAITING) */
{
    const r = makeCtx();
    r.ctx._lmTimedEventState = { hourlyBonus: { readyAt: now + 1000e3 }, dailyQuest: { readyAt: now + 20 * 3600e3 } };
    r.ctx._lmActiveQuests = [{ expiresAt: now + 20 * 3600e3 }];
    r.ctx.renderAgarEconomyPanel!(5);
    check('a quest runs: no paid New quest button', !/lm-timed-event-skip-buy/.test(r.html()));
    r.ctx._lmActiveQuests = [{ expiresAt: now - 1000 }];
    r.ctx.renderAgarEconomyPanel!(5);
    check('no quest runs, next one later: the paid New quest button', /lm-timed-event-skip-buy/.test(r.html()));
}

/* EM-5: a 7 h brew (rare potion) is not shown as 419:59 */
{
    const r = makeCtx();
    r.ctx._lmTimedEventState = { hourlyBonus: { readyAt: now } };
    r.ctx.application.user.potionsStatus = { potion1: { productId: 'potion_rare', status: 2, readyAt: now + 419 * 60e3 + 59e3 } };
    r.ctx.renderAgarEconomyPanel!(5);
    const m = r.html().match(/tabular-nums;">([^<]*)</);
    check('7 h brew: hours, not minutes:seconds', !!m && !/^\d+:\d\d$/.test(m[1]) && /durH\(6\)/.test(m[1]), m && m[1]);
    r.ctx.application.user.potionsStatus = { potion1: { productId: 'potion_common', status: 2, readyAt: now + 5 * 60e3 } };
    r.ctx.renderAgarEconomyPanel!(5);
    const m2 = r.html().match(/tabular-nums;">([^<]*)</);
    check('5 min brew: still minutes:seconds', !!m2 && /^0[45]:\d\d$/.test(m2[1]), m2 && m2[1]);
}

/* EM-3: brew / open / New quest not sent (login not confirmed yet): no Brewing / Opening toast,
 * the slot is free again, the login-wait warning */
for (const action of ['brew', 'open']) {
    const r = makeCtx();
    r.ctx.lmAccountReady = () => false;
    r.ctx.brewPotion = () => false;
    r.ctx.openPotion = () => false;
    r.click('.lm-potion-action', { 'data-slot': '1', 'data-action': action });
    check(action + ' not sent: no ' + action + 'ing toast, the login-wait warning, slot free',
        !r.toasts.some(t => /brewingSlot|openingSlot/.test(t[1])) && r.toasts.some(t => t[0] === 'warning' && /loginWaitConnected/.test(t[1])) &&
        !r.ctx._lmPotionBusy![1], JSON.stringify(r.toasts));
    r.ctx.lmAccountReady = () => true;
    r.ctx.brewPotion = () => true;
    r.ctx.openPotion = () => true;
    r.toasts.length = 0;
    r.click('.lm-potion-action', { 'data-slot': '2', 'data-action': action });
    check(action + ' sent: its toast, slot busy', r.toasts.some(t => /brewingSlot|openingSlot/.test(t[1])) && r.ctx._lmPotionBusy![2] > 0);
}
{
    const r = makeCtx();
    r.ctx.lmAccountReady = () => false;
    r.ctx.softPurchase = () => false;
    r.click('.lm-timed-event-skip-buy', { 'data-event-id': 'dailyQuest', 'data-purchase-id': '1_quest_activation_24h' });
    check('New quest not sent: the login-wait warning', r.toasts.some(t => t[0] === 'warning' && /loginWaitConnected/.test(t[1])), JSON.stringify(r.toasts));
}

/* EM-1: in a private room nothing is sent (the room's notice instead) */
{
    const r = makeCtx();
    let gate = 0;
    const sent: string[] = [];
    r.ctx._lmRoomShopOff = () => { gate++; return true; };
    r.ctx.lmAccountReady = () => true;
    r.ctx.softPurchase = id => { sent.push('buy ' + id); return true; };
    r.ctx.brewPotion = s => { sent.push('brew ' + s); return true; };
    r.ctx.openPotion = s => { sent.push('open ' + s); return true; };
    r.ctx.application.activateTimedEvent = id => { sent.push('event ' + id); return true; };
    r.click('.lm-potion-skip-buy', { 'data-purchase-id': '1_potion_common_skip_brew_slot_1', 'data-potion-id': 'potion_common', 'data-slot': '1' });
    r.click('.lm-timed-event-skip-buy', { 'data-event-id': 'dailyQuest', 'data-purchase-id': '1_quest_activation_24h' });
    r.click('.lm-potion-action', { 'data-slot': '1', 'data-action': 'brew' });
    r.click('.lm-potion-action', { 'data-slot': '2', 'data-action': 'open' });
    check('private room: potion skip, New quest, brew, open send nothing', sent.length === 0 && gate === 4, sent.join(', ') + ' / gate x' + gate);

    r.ctx.claimDailyChallenge = s => { sent.push('challenge ' + s); return true; };
    r.ctx.claimGifts = () => { sent.push('gift'); return true; };
    r.ctx.questActivationReq = () => { sent.push('quest'); return true; };
    r.ctx.getLiveTimedEventSecondsRemaining = () => 0;
    r.ctx._lmDailyChallenges = { day: 1, challenges: [{ slot: 1, completed: true, claimed: false }] };
    r.ctx.legendmod = { isLegendWorld: true };
    vm.runInContext(rewards, r.ctx);
    r.ctx.claimAllRewardsAndGifts!();
    check('private room: Claim All sends nothing', sent.length === 0 && gate === 5, sent.join(', '));

    r.ctx.document = makeDoc();
    vm.runInContext(challenges, r.ctx);
    const sec = r.ctx._lmBuildDailyChallengesSection!({ tc: '#fff', tc2: '#ccc', b1: '#00f', b2: '#00f', btc: '#fff' });
    interface FindEl { className?: string; children?: FindEl[]; onclick?: () => void; disabled?: boolean }
    const find = (el: FindEl): FindEl | undefined => (/lm-daily-claim/.test(el.className || '') ? el : (el.children || []).map(find).find(Boolean));
    const btn = sec && find(sec as FindEl);
    if (btn && btn.onclick) btn.onclick();
    check('private room: the daily challenge claim sends nothing', !!btn && sent.length === 0 && gate === 6 && !btn.disabled, sent.join(', '));
}

/* #80 G6: GameConfiguration index builder source-identity, null-prototype & key coercion invariants */
{
    const ciSrc = _lmReadSource(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'agar-config', 'config-index.js'));
    const first = { id: 'item', type: 'first', value: 1 };
    const last = { id: 'item', type: 'last', value: 2 };
    const g1 = { referencePurchaseId: 'price', value: 1 };
    const g2 = { referencePurchaseId: 'price', value: 2 };
    const zero = { key: 0, value: false };
    const falseKey = { key: false, value: 0 };
    const blank = { key: ' ', value: 5 };
    const padded = { key: '  x  ', value: 6 };
    const proto = { id: '__proto__', value: 7 };
    const sections: Record<string, unknown[]> = Object.create(null);
    sections['Wallet - Products'] = [first, last, proto];
    sections['Wallet - Amount Variable Prices'] = [g1, null, g2];
    sections['Default Settings - Gameplay'] = [zero, falseKey, blank, padded];
    sections['Default Settings - Party Mode'] = [zero, falseKey, blank, padded];
    interface ConfigIndex {
        walletProductById: Record<string, unknown>;
        amountVariablePricesByRef: Record<string, unknown[]>;
        gameplaySettingByKey: Record<string, unknown>;
        partySettingByKey: Record<string, unknown>;
    }
    const gCtx: {
        Object: ObjectConstructor;
        String: StringConstructor;
        Array: ArrayConstructor;
        Number: NumberConstructor;
        Math: Math;
        JSON: JSON;
        getAgarConfigSection: (name: string) => unknown[];
        window?: unknown;
        rebuildAgarConfigIndex?: () => ConfigIndex;
        _agarConfigIndex?: ConfigIndex;
    } = {
        Object, String, Array, Number, Math, JSON,
        getAgarConfigSection: (name) => sections[name] || []
    };
    gCtx.window = gCtx;
    vm.createContext(gCtx);
    vm.runInContext(ciSrc, gCtx);
    const idx = gCtx.rebuildAgarConfigIndex!();
    check('G6: config-index last-wins, __proto__ safety, null prototype, grouping, and key coercion invariants',
        !!idx &&
        idx.walletProductById.item === last &&
        idx.walletProductById.__proto__ === proto &&
        Object.getPrototypeOf(idx.walletProductById) === null &&
        idx.amountVariablePricesByRef.price.length === 2 &&
        idx.amountVariablePricesByRef.price[0] === g1 &&
        idx.amountVariablePricesByRef.price[1] === g2 &&
        idx.gameplaySettingByKey['0'] === zero &&
        idx.gameplaySettingByKey.false === falseKey &&
        idx.gameplaySettingByKey[' '] === undefined &&
        idx.gameplaySettingByKey.x === padded &&
        idx.partySettingByKey['0'] === undefined &&
        idx.partySettingByKey.false === undefined &&
        idx.partySettingByKey[' '] === blank &&
        idx.partySettingByKey['  x  '] === padded &&
        gCtx._agarConfigIndex === idx);
}

/* ARCH-A9: rebuildAgarConfigIndex (one builder per section, run from a table) gives what the single function of
 * cf79cd21a gave on the same sections: names asked for, every index key in order, row identity, null prototypes */
{
    const ciSrc = _lmReadSource(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'agar-config', 'config-index.js'));
    type ConfigIndexRun = ReturnType<typeof differential.runConfigIndex>;
    const fx = differential.fixture<{ sections: Record<string, unknown>; result: ConfigIndexRun }>('diff-configindex.json');
    const run = differential.runConfigIndex(ciSrc, fx.sections);
    const fieldsOf = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v)) : {});
    const was = fieldsOf(fx.result.index), now = fieldsOf(run.index);
    const fields = Object.keys(was).concat(Object.keys(now).filter((k) => !(k in was)));
    const differs = fields.filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
    check('ARCH-A9: config-index gives the recorded index of the old rebuildAgarConfigIndex (diff-configindex.json)',
        JSON.stringify(run) === JSON.stringify(fx.result),
        differs.length ? 'index fields differ: ' + differs.join(', ') : 'calls, key order, stored or withoutAccessor differ');
    /* the fixture leaves Default Settings - Battle R. out (the missing-section case), so its builder's field is
     * checked here: a served row lands in battleRoyaleSettingByKey and nowhere else */
    const br = 'Default Settings - Battle R.';
    const brRun = differential.runConfigIndex(ciSrc, { [br]: [{ key: ' br ', value: 1 }] });
    const brFields = fieldsOf(brRun.index);
    const filled = Object.keys(brFields).filter((k) => Object.keys(fieldsOf(brFields[k])).some((x) => x !== '$plain'));
    check('ARCH-A9: Default Settings - Battle R. rows go to battleRoyaleSettingByKey only',
        filled.join() === 'battleRoyaleSettingByKey' && fieldsOf(brFields.battleRoyaleSettingByKey).br === '@' + br + '#0',
        'filled: ' + filled.join(', '));
}

console.log(fail ? fail + ' failed' : 'all economy panel checks passed');
process.exit(fail ? 1 : 0);
