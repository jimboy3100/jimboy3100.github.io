/* Player names used as keys: a nick, skin name or effect sender such as "constructor",
 * "toString", "valueOf", "hasOwnProperty", "__proto__", "at", "map" or "length" finds
 * nothing it was not given, never throws and never changes a prototype. The maps are built
 * as ogario/ogario.v4.js builds them (their initial values and resets are evaluated from the
 * source) and go through the real functions: the application's skin lookups
 * (cacheCustomSkin, customSkinKey, getCustomSkin, checkSkinsMap, clearOwnCustomSkin),
 * legendmod.vanillaskins, the special effect relay (Socket3updateTeamPlayerSpfc) and
 * animateCustomSkin. The cell colours by nick go through the real packet handler in
 * practice.js.
 * node developers/tests/playerkeys.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import skinresEnv = require('./lib/skinres-env');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
const NICKS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'at', 'map', 'length', 'isPrototypeOf', 'join'];

function body(i: number): number {
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return k + 1;
    }
    throw Error('unbalanced at ' + i);
}
/* optional: helpers that older versions do not have */
function fn(name: string, optional?: boolean): string {
    const i = src.indexOf('\nfunction ' + name + '(');
    if (i < 0 && optional) return '';
    if (i < 0) throw Error(name + ' not found');
    return src.slice(i + 1, body(i));
}
function method(name: string, _prop?: boolean, optional?: boolean): string | null {
    try { return srcAst.symbol(name); }
    catch (_) { if (optional) return null; throw Error(name + ' not found'); }
}
/* the expression a map starts with (or is reset to) in the source */
function init(re: RegExp): string {
    const m = re.exec(src);
    if (!m) throw Error('initial value not found: ' + re);
    return m[1];
}
const INIT: Record<string, string> = {
    customSkinsMap: init(/\n {8}customSkinsMap: ([^\n]+),\n/),
    flushSkinsMap: init(/\n {8}flushSkinsMap\(\) \{[^]*?this\.customSkinsMap = ([^;\n]+);/),
    cellcolors: init(/\n {8}cellcolors: ([^\n]+),\n/),
    cellcolorsReset: init(/if \(scope !== 'connection-keep-spect' && !mainOnly\)\s+this\.cellcolors = ([^;\n]+);/),
    SpecialEffectPlayers: init(/\nSpecialEffectPlayers = ([^;\n]+);/)
};
if (src.indexOf('\n        vanillaSkinKeys: ') >= 0) {
    INIT.vanillaSkinKeys = init(/\n {8}vanillaSkinKeys: ([^\n]+),\n/);
    INIT.flushVanillaSkinKeys = init(/\n {8}flushSkinsMap\(\) \{[^]*?this\.vanillaSkinKeys = ([^;\n]+);/);
}
const make = (k: string) => (new Function('return ' + INIT[k])()) as Record<string, unknown>;
/* a nick key of the map finds nothing before anything was stored under it */
const clean = (m: Record<string, unknown>): boolean => NICKS.every((n) => m[n] === undefined || (n === '__proto__' && m[n] === null));
for (const k of Object.keys(INIT)) check(k + ': a nick key finds nothing in a new map (' + INIT[k] + ')', clean(make(k)));
/* VanillaSkinUrlMap has one builder (ogario/skinresolver.js buildVanillaMap, and the engine's
 * stand-in without it): built from the real configuration, a nick key finds nothing */
{
    const rctx = { console, window: null as unknown };
    rctx.window = rctx;
    vm.createContext(rctx);
    const rs = skinresEnv(rctx, src) as { resolver: { buildVanillaMap(eq: unknown[], o: Record<string, unknown>): Record<string, unknown> } };
    const conf = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'agario', 'live', 'GameConfiguration.json'), 'utf8')) as { gameConfig: Record<string, unknown[]> }).gameConfig;
    const eq = conf['Gameplay - Equippable Skins'];
    check('VanillaSkinUrlMap (resolver builder, real configuration): a nick key finds nothing', clean(rs.resolver.buildVanillaMap(eq, {})) && clean(rs.resolver.buildVanillaMap([], {})));
    const sctx = { console, window: null as unknown };
    sctx.window = sctx;
    vm.createContext(sctx);
    vm.runInContext((skinresEnv(sctx, src, { resolver: false }) as { accessor: string }).accessor + fn('makeUpperCaseAfterUnderline') + '\nvar document = { createElement: function () { return {}; }, head: { appendChild: function () { } } };', sctx);
    check('VanillaSkinUrlMap (engine stand-in builder): a nick key finds nothing', clean((vm.runInContext('_lmSkinRes()', sctx) as { buildVanillaMap(eq: unknown[], o: Record<string, unknown>): Record<string, unknown> }).buildVanillaMap(eq, {})));
}

interface PkCtx {
    console: Console;
    escape: typeof escape;
    unescape: typeof unescape;
    decodeURIComponent: typeof decodeURIComponent;
    window?: PkCtx;
    application?: {
        cacheCustomSkin(n: string, c: string, u: string, f?: boolean): void;
        customSkinKey(n: string, c: string, s: string, a?: boolean, b?: boolean): string | null;
        getCustomSkin(n: string, c: string, s: string): string | null;
        checkSkinsMap(n: string, c: string): boolean;
        clearOwnCustomSkin(n: string, c: string): void;
        flushSkinsMap(): void;
        nickSkinSeen?: Record<string, unknown>;
        customSkinsMap: Record<string, unknown>;
        vanillaSkinKeys: Record<string, unknown>;
        loads: unknown[];
    };
    legendmod?: { vanillaskins(n: string, s: string | null, c: string): void };
    core?: { registerSkin(n: string | null, id: string | null, u: string, a?: number | boolean, b?: number): void };
    customskinsarray?: Record<string, { customskinanimated?: boolean }>;
    FreeSkins?: Array<{ id: string; image: string }>;
    LM_CUSTOM_SKINS_CDN?: string;
    defaultmapsettings?: { customSkins: boolean; vanillaSkins: boolean; ownVanillaSkin: boolean; noSkins: boolean };
    LMSkinResolver?: unknown;
    Socket3updateTeamPlayerSpfc?: (d: { id: string; x: string }) => void;
    animateCustomSkin?: (id: string, skin: string) => void;
}

/* ---- the application's skin lookups ---- */
const ctx: PkCtx = { console, escape, unescape, decodeURIComponent };
ctx.window = ctx;
vm.createContext(ctx);
const skinRes = skinresEnv(ctx, src) as { accessor: string };
vm.runInContext(skinRes.accessor + [fn('lmLooseNick'), fn('lmTeamSkinMap'), fn('lmTeamSkinFor'), fn('LowerCase'), fn('makeUpperCaseAfterUnderline'),
    fn('Socket3updateTeamPlayerSpfc'), fn('animateCustomSkin'), fn('lmSkinsShown', true)].join('\n') +
    '\nvar _RE_CLAN_TAG = /^\\[.*?\\]\\s*|^\\u2104[^\\s]*\\s*/g;' +
    '\nvar drawRender = {};' +
    '\nvar legendflags = ["bait", "usa"];' +
    '\nvar LM = { gameMode: ":ffa", showCustomSkins: true };' +
    '\nvar defaultmapsettings = { customSkins: true, vanillaSkins: true, ownVanillaSkin: false, noSkins: false };' +
    '\nvar ogario = {}, RecordedArenasSpecifications = {};' +
    '\nvar core = {' + (method('registerSkin', false, true) || 'registerSkin: function () { }') + '};\nvar customskinsarray = {};\nvar customskinsname = "";' +
    '\nvar SpecialEffectPlayers = ' + INIT.SpecialEffectPlayers + ';' +
    '\nvar animatedskins = { legend_clan: { id: "legend_clan", frames: [{ id: "abc", delay: 0.1 }] } };' +
    '\nwindow.VanillaSkinUrlMap = Object.create(null);' +
    '\nwindow.VanillaSkinUrlMap["%doge"] = "https://jimboy3000.github.io/vanillaskins/doge.png";' +
    '\nvar application = {' + [method('_lmSkinKeys'), method('checkSkinURL', true), method('teamSkinUrl'), method('registerSkinId', false, true), method('cacheCustomSkin'),
        method('getCustomSkin'), method('_lmSkinCacheKey', false, true), method('customSkinKey'), method('checkSkinsMap'), method('clearOwnCustomSkin'), method('flushSkinsMap'),
        method('_lmSkinSet', false, true), method('_lmSkinAt', false, true)].filter(Boolean).join(',\n') +
    ', customSkinsMap: ' + INIT.customSkinsMap + ', vanillaSkinKeys: ' + (INIT.vanillaSkinKeys || '{}') + ', customSkinsCache: {}, loads: [], loadSkin: function (c, u) { this.loads.push(u); }, _lmTouchSkin: function () { },' +
    ' getCachedSkin: function (cache, url) { return url; } };' +
    '\nvar legendmod = {' + method('vanillaskins') + '};', ctx);
const A = ctx.application!, V = ctx.legendmod!;
const OP = Object.getOwnPropertyNames(Object.prototype).sort().join();
const AP = Object.getOwnPropertyNames(Array.prototype).sort().join();
const protoIntact = (): boolean => Object.getOwnPropertyNames(Object.prototype).sort().join() === OP && Object.getOwnPropertyNames(Array.prototype).sort().join() === AP &&
    ({} as { polluted?: unknown }).polluted === undefined && Object.getPrototypeOf({}) === Object.prototype &&
    !!vm.runInContext('Object.getOwnPropertyNames(Object.prototype).length === ' + Object.getOwnPropertyNames(Object.prototype).length + ' && ({}).polluted === undefined', ctx);
const url = (n: string): string => 'https://i.imgur.com/' + Buffer.from(n).toString('hex') + '.png';
const errOf = (f: () => void): string => { try { f(); return ''; } catch (e) { return String(e && (e as Error).message || e); } };
{
    A.cacheCustomSkin('bob', '#ff0000', url('bob'));
    let bad: string[] = [];
    for (const n of NICKS) {
        const e = errOf(() => {
            const k = A.customSkinKey(n, '#ff0000', '');
            const g = A.getCustomSkin(n, '#ff0000', '');
            const h = A.checkSkinsMap(n, '#ff0000');
            const s = A.customSkinKey('someone', '#ff0000', n);
            if (k !== null || g !== null || h !== false || s !== null) bad.push(n + ' -> ' + [typeof k, typeof g, h, typeof s].join('/'));
        });
        if (e) bad.push(n + ' threw ' + e);
    }
    check('no skin for these nicks (or skin names) until one is set for them', bad.length === 0, bad.join('; '));
    check('  a normal nick keeps its skin', A.getCustomSkin('bob', '#ff0000', '') === url('bob') && A.checkSkinsMap('bob', '#ff0000') === true);

    bad = [];
    for (const n of NICKS) {
        const e = errOf(() => A.cacheCustomSkin(n, '#00ff00', url(n)));
        if (e) bad.push(n + ' threw ' + e);
    }
    for (const n of NICKS) {
        const e = errOf(() => {
            if (A.getCustomSkin(n, '#00ff00', '') !== url(n) || A.customSkinKey(n, '#00ff00', '') !== url(n) || A.checkSkinsMap(n, '#00ff00') !== true) bad.push(n + ' -> ' + A.getCustomSkin(n, '#00ff00', ''));
        });
        if (e) bad.push(n + ' threw ' + e);
    }
    check('a skin set for each of these nicks is found under it', bad.length === 0, bad.join('; '));
    const e2 = errOf(() => { if (A.checkSkinsMap('nobody', '#00ff00') !== false) bad.push('nobody found'); });
    check('  with "hasOwnProperty" stored as a nick, other nicks are still looked up', !e2 && bad.length === 0, e2 || bad.join('; '));
    check('  a normal nick keeps its skin', A.getCustomSkin('bob', '#ff0000', '') === url('bob'));
    check('  no prototype changed', protoIntact());

    bad = [];
    for (const n of NICKS) {
        const e = errOf(() => { A.clearOwnCustomSkin(n, '#00ff00'); if (A.checkSkinsMap(n, '#00ff00') !== false || A.getCustomSkin(n, '#00ff00', '') !== null) bad.push(n); });
        if (e) bad.push(n + ' threw ' + e);
    }
    check('clearing the own skin of these nicks removes it', bad.length === 0, bad.join('; '));
    if (A.flushSkinsMap) errOf(() => A.flushSkinsMap());
    check('  the map after a flush: these nicks find nothing', clean(A.customSkinsMap) && A.getCustomSkin('constructor', '', '') === null);
}

/* ---- legendmod.vanillaskins: skin names and nicks from the server ---- */
{
    ctx.FreeSkins = [{ id: 'free1', image: 'free1.png' }];
    const bad: string[] = [];
    for (const n of NICKS) {
        const e = errOf(() => { V.vanillaskins(n, n, '#123456'); V.vanillaskins(n, '', '#123456'); V.vanillaskins('someone', '%' + n, '#123456'); });
        if (e) bad.push(n + ' threw ' + e);
        const seen = A.nickSkinSeen && A.nickSkinSeen[n];
        if (seen !== undefined && typeof seen !== 'string') bad.push(n + ' seen ' + typeof seen);
        if (A.customSkinsMap[n] !== undefined && typeof A.customSkinsMap[n] !== 'string') bad.push(n + ' mapped ' + typeof A.customSkinsMap[n]);
    }
    for (const u of A.loads) if (typeof u !== 'string' || !/^https?:\/\//.test(u)) bad.push('loads ' + String(u).slice(0, 40));
    check('vanillaskins with these nicks and skin names: no throw, nothing but URLs stored and loaded', bad.length === 0, bad.join('; '));
    V.vanillaskins('dog', '%doge', '#123456');
    check('  a real skin name still resolves', A.customSkinKey('dog', '#123456', '%doge') === 'https://jimboy3000.github.io/vanillaskins/doge.png');
    /* a level skin id: the configuration's picture (choco_golem.png), not the base-name guess
     * Choco_Golem.png, which is no file */
    vm.runInContext('window.VanillaSkinUrlMap["%choco_golem_level_1"] = "https://jimboy3000.github.io/vanillaskins/choco_golem.png";', ctx);
    V.vanillaskins('golem', '%choco_golem_level_1', '#123456');
    const golem = A.customSkinKey('golem', '#123456', '%choco_golem_level_1');
    check('  a level skin id shows the configuration picture (' + golem + ')', golem === 'https://jimboy3000.github.io/vanillaskins/choco_golem.png');
    check('  no prototype changed', protoIntact());
}

/* ---- special effects from teammates, animated skins ---- */
{
    const bad: string[] = [];
    for (const n of NICKS) {
        const e = errOf(() => ctx.Socket3updateTeamPlayerSpfc!({ id: n, x: 'Hat;' + n }));
        if (e) bad.push(n + ' threw ' + e);
        else if ((vm.runInContext('SpecialEffectPlayers', ctx) as Record<string, unknown>)[n] !== 'Hat;' + n) bad.push(n + ' not stored');
    }
    check('special effects relayed for these nicks: stored under the nick, no throw', bad.length === 0, bad.join('; '));
    const e3 = errOf(() => ctx.Socket3updateTeamPlayerSpfc!({ id: '__proto__', x: 'legend_clan' }));
    check('  an effect naming an animated skin for "__proto__": the animated skin list keeps its prototype', !e3 &&
        !!vm.runInContext('Object.getPrototypeOf(animatedskins) === Object.prototype && !Object.prototype.hasOwnProperty.call(animatedskins, "id")', ctx), e3);
    const e4 = errOf(() => { for (const n of NICKS) ctx.animateCustomSkin!('eve', n); });
    check('  an animated skin id such as "constructor" names no animated skin', !e4 && vm.runInContext('animatedskins.eve === undefined', ctx) === true, e4);
    ctx.animateCustomSkin!('eve', 'legend_clan');
    check('  a real animated skin id still applies', vm.runInContext('animatedskins.eve === animatedskins.legend_clan', ctx) === true);
    check('  no prototype changed', protoIntact());
}

/* ---- #91 CV-01 / CV-02 / CV-04 / CV-11: official player-created drawings ---- */
{
    A.flushSkinsMap();
    A.loads.length = 0;
    const realId = '%custom_1a6113a4-8cfc-4f5b-9de6-38c150bba606_e7ed0605-832c-4f5b-9de6-38c150bba606';
    const expectedRealUrl = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_1a6113a4-8cfc-4f5b-9de6-38c150bba606_e7ed0605-832c-4f5b-9de6-38c150bba606.png';
    ctx.LM_CUSTOM_SKINS_CDN = 'https://configs.agario.miniclippt.com/live/custom_skins';

    /* CV-01: unregistered official drawing resolves dynamically without prior vanillaskins() and creates no nick aliases */
    const unreg = A.customSkinKey('DynUser', '#123456', realId, false, false);
    check('#91 CV-01: unregistered official drawing resolves to canonical CDN URL without nickname aliases',
        unreg === expectedRealUrl && A.customSkinsMap[realId] === expectedRealUrl &&
        A.vanillaSkinKeys[realId] === expectedRealUrl && A.customSkinsMap['DynUser'] === undefined && A.customSkinsMap[realId + '#000000'] === undefined, String(unreg));

    /* CV-02: flag/free collision ("usa" with explicit official drawing vs "usa" without skinKey) */
    const sampleId = '%custom_Aa123_Bb456';
    const sampleUrl = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_Aa123_Bb456.png';
    V.vanillaskins('usa', null, '#ff0000');
    V.vanillaskins('usa', sampleId, '#00ff00');
    const usaDrawing = A.customSkinKey('usa', '#00ff00', sampleId, false, false);
    const usaFlagOnly = A.customSkinKey('usa', '#ff0000', '', false, false);
    check('#91 CV-02: flag nick with explicit official drawing gets drawing; nameless/empty still gets flag',
        usaDrawing === sampleUrl && /\/flags\/usa\.png$/.test(String(usaFlagOnly)), usaDrawing + ' | ' + usaFlagOnly);

    /* CV-02: same nick with different explicit official drawings never mix */
    V.vanillaskins('Alice', '%custom_One_1', '#111111');
    V.vanillaskins('Alice', '%custom_Two_2', '#222222');
    check('#91 CV-02: same nick players keep distinct explicit official drawings',
        A.customSkinKey('Alice', '#111111', '%custom_One_1') === 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_One_1.png' &&
        A.customSkinKey('Alice', '#222222', '%custom_Two_2') === 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_Two_2.png' &&
        A.customSkinsMap['Alice'] === undefined);

    /* CV-02: genuine LM custom override wins when customSkins=true; vanilla-only falls back to official drawing */
    A.cacheCustomSkin('Bait', '#ff0000', 'https://i.imgur.com/mate.png', false);
    const lmWin = A.customSkinKey('Bait', '#ff0000', sampleId, false, false);
    ctx.defaultmapsettings!.customSkins = false;
    const vanillaOnly = A.customSkinKey('Bait', '#ff0000', sampleId, false, false);
    ctx.defaultmapsettings!.customSkins = true;
    /* CV-01: vanillaSkins=false & ownVanillaSkin gating */
    ctx.defaultmapsettings!.vanillaSkins = false;
    ctx.defaultmapsettings!.ownVanillaSkin = false;
    const offOther = A.customSkinKey('NoVan', '#123456', '%custom_Off_1', false, false);
    ctx.defaultmapsettings!.ownVanillaSkin = true;
    const offOwnFalse = A.customSkinKey('NoVan', '#123456', '%custom_Off_1', false, false);
    const offOwnTrue = A.customSkinKey('NoVan', '#123456', '%custom_Off_1', false, true);
    ctx.defaultmapsettings!.vanillaSkins = true;
    ctx.defaultmapsettings!.ownVanillaSkin = false;
    check('#91 CV-01/02: LM custom override & vanilla/ownVanilla gates respected',
        lmWin === 'https://i.imgur.com/mate.png' && vanillaOnly === sampleUrl && offOther === null && offOwnFalse === null &&
        offOwnTrue === 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_Off_1.png',
        [lmWin, vanillaOnly, offOther, offOwnFalse, offOwnTrue].join(' | '));

    /* CV-04: after flushSkinsMap & late resolver recovery */
    A.flushSkinsMap();
    const savedRes = ctx.LMSkinResolver;
    ctx.LMSkinResolver = null;
    const stubMiss = A.customSkinKey('LateUser', '#123456', '%custom_Late_9', false, false);
    const notCachedEmpty = !Object.prototype.hasOwnProperty.call(A.customSkinsMap, '%custom_Late_9');
    ctx.LMSkinResolver = savedRes;
    const afterRecover = A.customSkinKey('LateUser', '#123456', '%custom_Late_9', false, false);
    check('#91 CV-04: resolver stub does not cache empty failure; recovers immediately after restore/flush',
        stubMiss === null && notCachedEmpty && afterRecover === 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_Late_9.png',
        [stubMiss, notCachedEmpty, afterRecover].join(' | '));

    /* CV-11: core.registerSkin ID-only bridge vs legacy nameTrigger */
    if (typeof ctx.core!.registerSkin === 'function' && ctx.core!.registerSkin.toString().indexOf('customskinsarray') >= 0) {
        A.flushSkinsMap();
        A.loads.length = 0;
        const bId = '%custom_Bridge_Aa1';
        const bUrl = 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_Bridge_Aa1.png';
        ctx.core!.registerSkin(null, bId, bUrl + '?', 2, 0);
        const loadsAfterBridge = A.loads.length;
        ctx.core!.registerSkin(null, '%custom_Evil_1', 'https://evil.example/x.png', 2, 0);
        const loadsAfterEvil = A.loads.length;
        ctx.core!.registerSkin('LegacyNick', null, 'https://i.imgur.com/legacy.png', true);
        check('#91 CV-11: core.registerSkin ID-only registers canonical official drawing cleanly without legacy nickname pollution or mismatched external URLs',
            A.customSkinsMap[bId] === bUrl && A.vanillaSkinKeys[bId] === bUrl && ctx.customskinsarray![bId] === undefined &&
            A.customSkinsMap['%custom_Evil_1'] === undefined && loadsAfterBridge === 1 && loadsAfterEvil === 1 &&
            !!ctx.customskinsarray!['LegacyNick'] && ctx.customskinsarray!['LegacyNick'].customskinanimated === true &&
            A.customSkinsMap['LegacyNick'] === 'https://i.imgur.com/legacy.png',
            JSON.stringify({ m: A.customSkinsMap[bId], vk: A.vanillaSkinKeys[bId], arrB: ctx.customskinsarray![bId], evil: A.customSkinsMap['%custom_Evil_1'], loadsAfterBridge, loadsAfterEvil, leg: ctx.customskinsarray!['LegacyNick'] }));
    }
}

console.log(failed ? failed + ' player key check(s) FAILED' : 'playerkeys ok');
process.exit(failed ? 1 : 0);
