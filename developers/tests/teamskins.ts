/* Teammates' custom skins on their cells: a name skin (the "bait" flag) never replaces a skin
 * already set for the name, and a teammate's cell draws the skin its team list row shows even
 * when the nick entry of customSkinsMap is gone or holds a name skin. vanillaskins,
 * getCustomSkin and the team skin helpers are taken directly from the canonical modular files under
 * LMexpress/engine/core/.
 * node developers/tests/teamskins.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import skinresEnv = require('./lib/skinres-env');
const { readSource: _lmReadSource } = sourcePaths;

const runtimeGlobalsSrc = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js');
const teamPanelsSrc = _lmReadSource('LMexpress/engine/core/ui/team-panels.js');
const themePresetsSrc = _lmReadSource('LMexpress/engine/core/settings/theme-presets.js');
/* app-core.js and the owners split out of it (#80 E2) */
const appCoreSrc = ['app-core', 'app-input-actions', 'app-visibility', 'app-respawn', 'app-spectator-controls', 'app-multibox', 'app-multibox-roster', 'app-visual-controls', 'app-hud', 'app-chat-state', 'app-menu-visibility', 'app-settings-storage'].map((n) => _lmReadSource('LMexpress/engine/core/app/' + n + '.js')).join('\n');
/* app-skins.js and the skin owners split out of it (#80 E2) */
const appSkinsSrc = ['app-skins', 'app-skin-jobs', 'app-skin-lookup', 'app-minimap', 'app-cell-style', 'app-party-state', 'app-server-session'].map((n) => _lmReadSource('LMexpress/engine/core/app/' + n + '.js')).join('\n');
const worldCellUpdatesSrc = _lmReadSource('LMexpress/engine/core/world/world-cell-updates.js');
const renderWebglCellsSrc = _lmReadSource('LMexpress/engine/core/render/render-pixi-cell-pack.js');
const leaderboardSrc = _lmReadSource('LMexpress/engine/core/world/leaderboard.js');
/* app-chat-upload.js and the owners split out of it (#80 E2) */
const appChatUploadSrc = ['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => _lmReadSource('LMexpress/engine/core/app/' + n + '.js')).join('\n');
const appPpv7Src = _lmReadSource('LMexpress/engine/core/app/app-ppv7.js');
/* app-menu.js and the menu owners split out of it (#80 E2) */
const appMenuSrc = ['app-menu', 'app-menu-controls', 'app-menu-build', 'app-ui-bindings', 'app-menu-panels', 'app-play-controls'].map((n) => _lmReadSource('LMexpress/engine/core/app/' + n + '.js')).join('\n');

function bodyEnd(src: string, openIdx: number, openCh = '{', closeCh = '}'): number {
    let d = 0, prevTok = '';
    const tplDepths: number[] = [];
    for (let k = openIdx; k < src.length; k++) {
        const ch = src[k], nx = src[k + 1];
        if (ch === '/' && nx === '/') { const nl = src.indexOf('\n', k + 2); k = nl < 0 ? src.length : nl; continue; }
        if (ch === '/' && nx === '*') { k = src.indexOf('*/', k + 2) + 1; continue; }
        if (ch === "'" || ch === '"') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; prevTok = ch; continue; }
        if (openCh === '{' && ch === '`') {
            for (k++; k < src.length; k++) {
                if (src[k] === '\\') { k++; continue; }
                if (src[k] === '$' && src[k + 1] === '{') { tplDepths.push(d); d++; prevTok = '{'; k++; break; }
                if (src[k] === '`') { prevTok = '`'; break; }
            }
            continue;
        }
        if (ch === '/' && '(=[:,!&|?{};~^+-*%<>'.includes(prevTok)) {
            let inClass = false;
            for (k++; k < src.length; k++) {
                if (src[k] === '\\') { k++; continue; }
                if (src[k] === '[') inClass = true;
                else if (src[k] === ']') inClass = false;
                else if (src[k] === '/' && !inClass) break;
            }
            prevTok = '/';
            continue;
        }
        if (ch === openCh) d++;
        else if (ch === closeCh) {
            d--;
            if (openCh === '{' && tplDepths.length && d === tplDepths[tplDepths.length - 1]) {
                tplDepths.pop();
                for (k++; k < src.length; k++) {
                    if (src[k] === '\\') { k++; continue; }
                    if (src[k] === '$' && src[k + 1] === '{') { tplDepths.push(d); d++; prevTok = '{'; k++; break; }
                    if (src[k] === '`') { prevTok = '`'; break; }
                }
                continue;
            }
            if (d === 0) return k + 1;
        }
        if (!/\s/.test(ch)) {
            if (/[A-Za-z0-9_$]/.test(ch)) {
                let j = k;
                while (j + 1 < src.length && /[A-Za-z0-9_$]/.test(src[j + 1])) j++;
                const w = src.slice(k, j + 1);
                prevTok = /^(?:return|throw|case|else|typeof|void|delete|in|instanceof|new|do)$/.test(w) ? '=' : 'w';
                k = j;
            } else prevTok = ch;
        }
    }
    throw Error('unbalanced at ' + openIdx);
}
function fn(src: string, name: string): string {
    const i = src.indexOf('\nfunction ' + name + '(');
    if (i < 0) throw Error(name + ' not found');
    return src.slice(i + 1, bodyEnd(src, src.indexOf('{', i)));
}
function method(src: string, name: string): string {
    let i = src.indexOf('\n        ' + name + '(');
    if (i < 0) i = src.indexOf('\n        ' + name + ': function (');
    if (i < 0) throw Error(name + ' not found');
    const pStart = src.indexOf('(', i + 9);
    const pEnd = bodyEnd(src, pStart, '(', ')');
    const bStart = src.indexOf('{', pEnd);
    return name + ': function ' + src.slice(pStart, bodyEnd(src, bStart));
}

interface TeamSkinsCtx {
    console: Console;
    window?: TeamSkinsCtx;
    _lmTeamSkins?: { exact: Set<string> } | null;
    lmTeamSkinMap: (list: unknown[] | null, norm?: (u: string) => string, blank?: Record<string, number>) => { exact: Set<string> };
    lmTeamSkinFor: (map: unknown, nick: string, loose: boolean, fallback: string | null) => string | null;
    application: {
        customSkinsMap: Record<string, string>;
        nickSkinSeen?: unknown;
        checkSkinURL(u: string): string;
        teamSkinUrl(nick: string, loose?: boolean): string | null;
        cacheCustomSkin(nick: string, color: string, url: string): void;
        getCustomSkin(nick: string, color: string, skin: string | null): string | null;
    };
    legendmod: { vanillaskins(nick: string, skin: string | null, color: string): void };
}

const rawCtx: { console: Console; window?: unknown } = { console };
rawCtx.window = rawCtx;
vm.createContext(rawCtx);
/* the real skin resolver (vanillaskins asks it for flag URLs) */
const skinRes = skinresEnv(rawCtx as unknown as Parameters<typeof skinresEnv>[0], runtimeGlobalsSrc);
vm.runInContext(skinRes.accessor + [
    fn(teamPanelsSrc, 'lmLooseNick'), fn(teamPanelsSrc, 'lmTeamSkinMap'), fn(teamPanelsSrc, 'lmTeamSkinFor'),
    fn(themePresetsSrc, 'LowerCase'), fn(runtimeGlobalsSrc, 'makeUpperCaseAfterUnderline')
].join('\n') +
    '\nvar _RE_CLAN_TAG = /^\\[.*?\\]\\s*|^\\u2104[^\\s]*\\s*/g;' +
    '\nvar drawRender = {};' +
    '\nvar legendflags = ["bait", "2ch"];' +
    '\nvar LM = { gameMode: ":ffa" };' +
    '\nvar core = { registerSkin: function () { } };' +
    '\nvar application = {' + [
        method(appSkinsSrc, '_lmSkinKeys'), method(appCoreSrc, 'checkSkinURL'), method(appSkinsSrc, 'teamSkinUrl'),
        method(appSkinsSrc, 'cacheCustomSkin'), method(appSkinsSrc, '_lmSkinSet'), method(appSkinsSrc, '_lmSkinAt'),
        method(appSkinsSrc, 'getCustomSkin'), method(appSkinsSrc, 'customSkinKey'), method(appSkinsSrc, '_lmSkinCacheKey')
    ].join(',\n') +
    ', customSkinsMap: {}, customSkinsCache: {}, loadSkin: function () { }, _lmTouchSkin: function () { },' +
    ' getCachedSkin: function (cache, url) { return url; } };' +
    '\nvar legendmod = {' + method(worldCellUpdatesSrc, 'vanillaskins') + '};', rawCtx);

const ctx = rawCtx as unknown as TeamSkinsCtx;
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
const A = ctx.application, V = ctx.legendmod;
const FLAG = 'https://www.legendmod.ml/agario/live/flags/bait.png';
const CUSTOM = 'https://i.imgur.com/AbCdE12.png';
const reset = (): void => { A.customSkinsMap = {}; A.nickSkinSeen = null; ctx._lmTeamSkins = null; };

/* ---- name skins never replace a skin set for the name ---- */
reset();
A.cacheCustomSkin('bait', '#000000', CUSTOM);          /* teammate data from the relay */
V.vanillaskins('bait', '%doge', '#ff0000');            /* his cell comes with an agar.io skin id */
check('a teammate "bait" keeps his custom skin when his cell carries a skin id', A.customSkinsMap.bait === CUSTOM);
check('...and his cell draws it (not the bait flag)', A.getCustomSkin('bait', '#ff0000', '%doge') === CUSTOM);
V.vanillaskins('bait', null, '#ff0000');
check('...also for a cell without a skin id', A.getCustomSkin('bait', '#ff0000', null) === CUSTOM);
reset();
V.vanillaskins('bait', '%doge', '#ff0000');
check('a player "bait" without a custom skin still gets the bait flag', A.customSkinsMap.bait === FLAG && A.getCustomSkin('bait', '#ff0000', '%doge') === FLAG);
A.cacheCustomSkin('bait', '#000000', CUSTOM);
check('teammate data arriving after the flag replaces it', A.getCustomSkin('bait', '#ff0000', '%doge') === CUSTOM);

/* ---- the team list's skins for teammates' cells ---- */
const fancy = ['\uA7A6\u03C3\u0432\u03B9\u0274c\u03B9\u0442\u03C3 \u2726', '\u0126ell\u2661', '\u2726 \uA7A6\u03C3\u0432\u03B9\u0274\u043D\u03C3', 'bait'];
const top5 = [
    { nick: fancy[0], skin: 'https://i.imgur.com/Aaaaaaa.png' },
    { nick: fancy[1], skin: 'i.imgur.com/Bbbbbbb.png' },          /* raw relay value: checkSkinURL makes it https */
    { nick: fancy[2], skinURL: 'https://i.imgur.com/Ccccccc.png', skin: '' }, /* a temporary (socket 3) teammate */
    { nick: 'bait', skin: CUSTOM },
    { nick: 'blank one', skin: 'https://i.imgur.com/Ddddddd.png' },
    { nick: 'no skin', skin: '' },
    { nick: '', skin: 'https://i.imgur.com/Eeeeeee.png' }
];
const blank = { 'https://i.imgur.com/Ddddddd.png': 1 };
reset();
ctx._lmTeamSkins = ctx.lmTeamSkinMap(top5, (u) => A.checkSkinURL(u), blank);
check('the map flushed: teammates\' cells still draw their team list skins',
    A.getCustomSkin(fancy[0], '#00ff00', null) === 'https://i.imgur.com/Aaaaaaa.png' &&
    A.getCustomSkin(fancy[1], '#00ff00', '%huncho') === 'https://i.imgur.com/Bbbbbbb.png' &&
    A.getCustomSkin(fancy[2], '#00ff00', '') === 'https://i.imgur.com/Ccccccc.png');
A.customSkinsMap.bait = FLAG;
check('a teammate\'s team list skin wins over a name skin under his nick', A.getCustomSkin('bait', '#00ff00', '%doge') === CUSTOM);
check('a blank (transparent or black) team skin is not used', A.getCustomSkin('blank one', '#00ff00', null) === null);
check('teammates without a skin or a name add nothing', !ctx._lmTeamSkins!.exact.has('no skin') && !ctx._lmTeamSkins!.exact.has(''));
check('a cell without a name gets no team skin', A.getCustomSkin('', '#00ff00', null) === null && A.teamSkinUrl('') === null);
check('other players are not affected', A.getCustomSkin('Huncho', '#00ff00', null) === null);
/* nick on the cell without the decoration the team list has */
check('cell nick without the team list symbols: the teammate\'s skin (loose match)',
    A.getCustomSkin('\uA7A6\u03C3\u0432\u03B9\u0274c\u03B9\u0442\u03C3', '#00ff00', null) === 'https://i.imgur.com/Aaaaaaa.png' &&
    A.getCustomSkin('\uA7A6\u03C3\u0432\u03B9\u0274\u043D\u03C3', '#00ff00', null) === 'https://i.imgur.com/Ccccccc.png');
A.customSkinsMap['\uA7A6\u03C3\u0432\u03B9\u0274c\u03B9\u0442\u03C3'] = 'https://i.imgur.com/Own1234.png';
check('a loose match never replaces a skin set for the exact nick', A.getCustomSkin('\uA7A6\u03C3\u0432\u03B9\u0274c\u03B9\u0442\u03C3', '#00ff00', null) === 'https://i.imgur.com/Own1234.png');
const amb = ctx.lmTeamSkinMap([{ nick: 'Rob \u2726', skin: 'https://i.imgur.com/Rob1111.png' }, { nick: '\u2726Rob', skin: 'https://i.imgur.com/Rob2222.png' }]);
check('two teammates with the same loose nick: no loose match', ctx.lmTeamSkinFor(amb, 'Rob', true, null) === null && ctx.lmTeamSkinFor(amb, 'Rob \u2726', false, null) === 'https://i.imgur.com/Rob1111.png');
check('no team list: nothing changes', ctx.lmTeamSkinFor(null, 'bait', false, null) === null && ctx.lmTeamSkinMap(null).exact.size === 0);

/* ---- every renderer asks the team list the same way ---- */
/* both WebGL skin lookups (cell batch and the per-cell helper) call the one shared lookup,
 * application.customSkinKey (behind getCustomSkin, i.e. Canvas2D and the teamboard), which asks
 * the team list exactly and loosely; no renderer keeps its own copy that can drift */
/* (_lk: the cell, or the own cell a main copy is drawn for, cell._lmOwnProxy) */
const shared = renderWebglCellsSrc.split(/application\.customSkinKey\(_lk\.targetNick, _lk\.color, _lk\.skin/).length - 1;
const keyFn = method(appSkinsSrc, 'customSkinKey');
check('both WebGL skin lookups use the shared lookup', shared === 2 && renderWebglCellsSrc.indexOf('teamSkinUrl(cell.targetNick') < 0);
check('the shared lookup uses the team list skins (exact and loose)', /this\.teamSkinUrl\(nick\)/.test(keyFn) && /this\.teamSkinUrl\(nick, true\)/.test(keyFn));
check('the team skins are rebuilt with the teammate nick set', /_lmTeammateNickSet = new Set\(window\.teammatenicks\);\n\s*\/\*[^\n]*\*\/\n\s*window\._lmTeamSkins = lmTeamSkinMap\(application\.top5/.test(leaderboardSrc));

/* ── the teammate target HUD (setTargetStatus, updateTarget and the team list click, real code): with
 * Show targeting off a target change showed the HUD again and the team list with skins (every row a
 * target link) still targeted; a target without a ready skin asked the offline cdn.ogario.ovh for its
 * blank picture on every update ── */
{
  const chk = (n: string, c: boolean, info?: unknown) => check(n + (c || info === undefined ? '' : '  [' + info + ']'), c);

  /* jQuery stand-in: remembers the last show/hide and attr per selector */
  const shown: Record<string, boolean> = {}, attrs: Record<string, unknown> = {};
  interface JqObj {
      _attr?: unknown;
      show(): JqObj; hide(): JqObj; text(): JqObj; html(): JqObj; css(): JqObj;
      addClass(): JqObj; removeClass(): JqObj; attr(k: string, v?: unknown): unknown;
  }
  const $ = (sel: string): JqObj => {
      const j: JqObj = {
          show() { shown[sel] = true; return j; }, hide() { shown[sel] = false; return j; }, text() { return j; }, html() { return j; }, css() { return j; },
          addClass() { return j; }, removeClass() { return j; }, attr(k, v) { if (v === undefined) return j._attr; attrs[sel + ' ' + k] = v; return j; }
      };
      return j;
  };
  interface TargetApp {
      escapeHTML(s: string): string;
      shortMassFormat(m: number): string;
      calculateMapSector(): string;
      customSkinsCache: Record<string, unknown>;
      loadSkin(): void;
      targeting: boolean;
      setTargetStatus(s: number): void;
      updateTarget(nick: string, url: string, x: number, y: number, m: number, c: string): void;
      user?: unknown;
  }
  const tctx: {
      $: typeof $; console: Console; Number: NumberConstructor; String: StringConstructor;
      defaultmapsettings: { showTargeting: boolean };
      ogario: { resetTargetPosition(): void; setTargetPosition(): void };
      textLanguage: { targetNotSet: string }; Languageletter369: string;
      application: Partial<TargetApp>; legendmod: Record<string, unknown>; Settings: Record<string, unknown>; drawRender: Record<string, unknown>; hotkeysSetup: Record<string, unknown>; core: Record<string, unknown>;
      window?: unknown;
      _lmCore_app_skins?: boolean; _lmCore_app_chat_upload?: boolean;
  } = {
      $, console, Number, String,
      defaultmapsettings: { showTargeting: false },
      ogario: { resetTargetPosition() { }, setTargetPosition() { } },
      textLanguage: { targetNotSet: 'not set' }, Languageletter369: 'dead',
      application: {}, legendmod: {}, Settings: {}, drawRender: {}, hotkeysSetup: {}, core: {}
  };
  tctx.window = tctx;
  vm.createContext(tctx);
  const libGuardSrc = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js');
  const mergeStart = libGuardSrc.indexOf('window._lmMergeDescriptors = function');
  const mergeEnd = libGuardSrc.indexOf('window._lmCore_boot_lib_guard', mergeStart);
  if (mergeStart < 0 || mergeEnd < 0) throw new Error('registration owner missing');
  vm.runInContext(libGuardSrc.slice(mergeStart, mergeEnd), tctx);
  vm.runInContext(appSkinsSrc, tctx);
  vm.runInContext(appChatUploadSrc, tctx);
  const app = tctx.application as TargetApp;
  const userDesc = Object.getOwnPropertyDescriptor(app, 'user');
  chk('app-skins and app-chat-upload descriptor registration preserves module markers and getters',
      tctx._lmCore_app_skins === true && tctx._lmCore_app_chat_upload === true && !!(userDesc && typeof userDesc.get === 'function'),
      JSON.stringify({ skins: tctx._lmCore_app_skins, chat: tctx._lmCore_app_chat_upload, userGetter: !!(userDesc && userDesc.get) }));
  /* #80 E2: the private closures stay whole after the owner split: the replay join state is declared
   * once, in app-server-session.js with getWS and recreateWS; the one XML escaper of the skin upload
   * and the user accessor once, in app-skin-upload.js with generateStrictFooter and uploadCustomSkin */
  {
      const count = (s: string, t: string): number => s.split(t).length - 1;
      const session = _lmReadSource('LMexpress/engine/core/app/app-server-session.js');
      const upload = _lmReadSource('LMexpress/engine/core/app/app-skin-upload.js');
      chk('the replay join state is one closure with getWS and recreateWS (app-server-session.js)',
          count(appSkinsSrc, 'var replayJoinSeq = 0;') === 1 && count(appSkinsSrc, 'var _lmPendingReplay = null;') === 1 &&
          count(session, 'var replayJoinSeq = 0;') === 1 && count(session, 'var _lmPendingReplay = null;') === 1 &&
          session.indexOf('        getWS(ws) {') >= 0 && session.indexOf('        recreateWS(') >= 0);
      chk('one _lmEscapeSkinXml and one user accessor, in the closure of their callers (app-skin-upload.js)',
          count(appChatUploadSrc, 'function _lmEscapeSkinXml(') === 1 && count(upload, 'function _lmEscapeSkinXml(') === 1 &&
          count(appChatUploadSrc, "Object.defineProperty(application, 'user'") === 1 && count(upload, "Object.defineProperty(application, 'user'") === 1 &&
          upload.indexOf('        generateStrictFooter(') >= 0 && upload.indexOf('        uploadCustomSkin(') >= 0);
  }
  Object.assign(app, {
      escapeHTML: (s: string) => s, shortMassFormat: (m: number) => String(m), calculateMapSector: () => 'A1',
      customSkinsCache: {}, loadSkin() { }, targeting: false
  });

  /* 1. Show targeting off */
  app.setTargetStatus(1);
  chk('targeting off: a live target does not show the target HUD', shown['#target-hud'] !== true, String(shown['#target-hud']));
  app.setTargetStatus(2);
  chk('targeting off: a dead target does not show the target HUD', shown['#target-hud'] !== true, String(shown['#target-hud']));
  app.setTargetStatus(0);
  tctx.defaultmapsettings.showTargeting = true;
  app.setTargetStatus(1);
  chk('targeting on: a live target shows the target HUD', shown['#target-hud'] === true);
  app.setTargetStatus(0);
  app.setTargetStatus(2);
  chk('targeting on: a dead target shows the target HUD', shown['#target-hud'] === true);

  /* 2. the team list row click (the real handler) */
  {
      const key = '$(document).on("click", "#top5-pos .set-target", ';
      const i = appMenuSrc.indexOf(key);
      chk('team list target click handler found', i >= 0);
      /* the handler may start with its JSDoc (@this): skip it, the cut begins at `function` */
      let at = i + key.length;
      const docMatch = /^\/\*\*[\s\S]*?\*\/\s*/.exec(appMenuSrc.slice(at, at + 200));
      if (docMatch) at += docMatch[0].length;
      const fsrc = appMenuSrc.slice(at, bodyEnd(appMenuSrc, appMenuSrc.indexOf('{', at)));
      const targets: number[] = [];
      const c2 = {
          app: { setTarget: (id: number) => targets.push(id) }, defaultmapsettings: { showTargeting: false }, parseInt,
          $: () => ({ attr: () => '777001' })
      };
      vm.createContext(c2);
      const handler = vm.runInContext('(' + fsrc + ')', c2) as (ev: { preventDefault(): void }) => void;
      handler({ preventDefault() { } });
      chk('targeting off: a click on a team list row with skins targets nothing', targets.length === 0, 'targets ' + targets.join(','));
      c2.defaultmapsettings.showTargeting = true;
      handler({ preventDefault() { } });
      chk('targeting on: the click targets that teammate', targets.length === 1 && targets[0] === 777001);
  }

  /* 3. no skin, or a skin not loaded yet: the blank picture of our site */
  const blankUrl = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png';
  app.updateTarget('Mate', '', 100, 100, 500, '#ff0000');
  chk('a target without a skin shows the blank picture from www.legendmod.ml', attrs['#target-skin img src'] === blankUrl, attrs['#target-skin img src']);
  delete attrs['#target-skin img src'];
  app.updateTarget('Mate', 'https://www.legendmod.ml/skins/notloaded.png', 100, 100, 500, '#ff0000');
  chk('a target whose skin is still loading shows the same blank picture', attrs['#target-skin img src'] === blankUrl, attrs['#target-skin img src']);
  chk('the HUD markup uses that same picture', appMenuSrc.indexOf('<span id="target-skin"><img src="' + blankUrl + '"') >= 0);
}

/* ── #63, #64, #67: changeTarget dead-target cleanup, targetLbgpi reset/retention, target skin dedup/retry ── */
{
  let fakeNow = 100000;
  const realDate = Date;
  const domAttrs: Record<string, unknown> = {}, loadCalls: string[] = [];
  interface Jq2 {
      show(): Jq2; hide(): Jq2; text(): Jq2; html(): Jq2; css(): Jq2; addClass(): Jq2; removeClass(): Jq2;
      attr(k: string, v?: unknown): unknown;
  }
  const jq = (sel: string): Jq2 => {
    const j: Jq2 = {
      show() { return j; }, hide() { return j; }, text() { return j; }, html() { return j; },
      css() { return j; }, addClass() { return j; }, removeClass() { return j; },
      attr(k, v) { if (v === undefined) return domAttrs[sel + ' ' + k]; domAttrs[sel + ' ' + k] = v; return j; }
    };
    return j;
  };
  class FakeDate extends realDate { static override now() { return fakeNow; } }
  const dctx: {
    $: typeof jq; console: Console; Number: NumberConstructor; String: StringConstructor; Set: SetConstructor; Math: Math;
    Date: typeof FakeDate; loadCalls: string[];
    defaultmapsettings: { showTargeting: boolean };
    ogario: { resetTargetPosition(): void; setTargetPosition(): void };
    textLanguage: { targetNotSet: string }; Languageletter369: string;
    window?: unknown;
  } = {
    $: jq, console, Number, String, Set, Math, Date: FakeDate, loadCalls,
    defaultmapsettings: { showTargeting: true },
    ogario: { resetTargetPosition() { }, setTargetPosition() { } },
    textLanguage: { targetNotSet: 'not set' }, Languageletter369: 'dead'
  };
  dctx.window = dctx;
  vm.createContext(dctx);
  const app = vm.runInContext('({' + [
    method(appChatUploadSrc, 'setTarget'),
    method(appChatUploadSrc, 'setTargetStatus'),
    method(appChatUploadSrc, 'setTargetingInfo'),
    method(appChatUploadSrc, 'changeTarget'),
    method(appChatUploadSrc, 'updateTarget'),
    method(appSkinsSrc, '_lmSkinShown'),
    method(appPpv7Src, 'checkPlayerID'),
    method(appSkinsSrc, '_lmSkinCacheKey')
  ].join(',') + ', escapeHTML: function (s) { return s; }, shortMassFormat: function (m) { return String(m); }, calculateMapSector: function () { return "A1"; },' +
    ' customSkinsCache: {}, _pendingSkinLoads: new Set(), _failedSkinURLs: {}, _failedSkinRetries: {},' +
    ' loadSkin: function (cache, url) { loadCalls.push(url); }, teamPlayers: [], targetID: 0, targeting: false })', dctx) as {
    teamPlayers: Array<{ id: number; nick: string; skinURL: string; x: number; y: number; mass: number; color: string; alive: boolean; lbgpi?: number } | undefined>;
    targetStatus: number; targetID: number; targetLbgpi: number | undefined; targetSkinURL: string;
    _failedSkinURLs: Record<string, number>; customSkinsCache: Record<string, { naturalWidth: number }>;
    setTarget(id: number): void; changeTarget(): void; setTargetStatus(s: number): void;
    updateTarget(nick: string, url: string, x: number, y: number, m: number, c: string, lbgpi?: number): void;
  };

  // #63 changeTarget: all dead clears, wrap works, sparse array works, single alive reselects itself, missing clears
  const p1 = { id: 1, nick: 'A', skinURL: '', x: 0, y: 0, mass: 100, color: '#111', alive: false };
  const p2 = { id: 2, nick: 'B', skinURL: '', x: 0, y: 0, mass: 100, color: '#222', alive: false };
  app.teamPlayers = [p1, p2];
  app.setTarget(1);
  app.changeTarget();
  const clearedAllDead = app.targetStatus === 0 && app.targetID === 0;

  p1.alive = true;
  app.teamPlayers = [p1];
  app.setTarget(1);
  app.changeTarget();
  const singleAliveKept = app.targetStatus === 1 && app.targetID === 1;

  const p3 = { id: 3, nick: 'C', skinURL: '', x: 0, y: 0, mass: 100, color: '#333', alive: true, lbgpi: 3 };
  app.teamPlayers = [undefined, p1, undefined, p3];
  app.changeTarget();
  const sparseNext = app.targetID === 3;
  app.changeTarget();
  const sparseWrap = app.targetID === 1;
  app.teamPlayers = [p1, p2];
  app.targetID = 999; // missing target
  app.changeTarget();
  const missingPicksFirst = (app.targetID as number) === 1;
  app.teamPlayers = [];
  app.targetID = 999;
  app.changeTarget();
  const emptyClears = app.targetStatus === 0 && (app.targetID as number) === 0;
  check('#63 changeTarget clears when all teammates dead, wraps sparse arrays, preserves single-alive',
    clearedAllDead && singleAliveKept && sparseNext && sparseWrap && missingPicksFirst && emptyClears);

  // #67 targetLbgpi reset on switch/cancel, retained on same-target metadata omission
  app.teamPlayers = [p3, p2];
  app.setTarget(3); // lbgpi: 3
  const lbgpiSet = app.targetLbgpi === 3;
  app.updateTarget('C', '', 50, 60, 200, '#333'); // same target omits lbgpi
  const lbgpiRetained = app.targetLbgpi === 3;
  p2.alive = true;
  app.setTarget(2); // target B without lbgpi
  const lbgpiResetOnSwitch = app.targetLbgpi === undefined;
  app.updateTarget('B', '', 50, 60, 200, '#222', 4);
  app.setTargetStatus(0);
  const lbgpiClearedOnCancel = app.targetLbgpi === undefined;
  check('#67 targetLbgpi retains across same-target updates, resets on target change and cancellation',
    lbgpiSet && lbgpiRetained && lbgpiResetOnSwitch && lbgpiClearedOnCancel);

  // #64 target skin loading deduplicates repeated position updates, allows switch & cooldown retry, updates once cached
  loadCalls.length = 0;
  const u1 = 'https://www.legendmod.ml/skins/a.png', u2 = 'https://www.legendmod.ml/skins/b.png';
  app.updateTarget('C', u1, 1, 2, 100, '#fff');
  app.updateTarget('C', u1, 3, 4, 110, '#fff');
  app.updateTarget('C', u1, 5, 6, 120, '#fff');
  const dedupOnce = loadCalls.length === 1 && app.targetSkinURL === '';
  app.updateTarget('C', u2, 5, 6, 120, '#fff');
  app.updateTarget('C', u1, 5, 6, 120, '#fff');
  const reloadOnSwitch = loadCalls.length === 3 && loadCalls[1] === u2 && loadCalls[2] === u1;
  app._failedSkinURLs[u1] = fakeNow;
  app.updateTarget('C', u1, 7, 8, 125, '#fff'); // in 30s backoff
  const backoffBlocked = loadCalls.length === 3;
  fakeNow += 31000;
  app.updateTarget('C', u1, 9, 10, 130, '#fff'); // past backoff -> retries
  const retryAfterBackoff = loadCalls.length === 4;
  app.customSkinsCache[u1] = { naturalWidth: 64 };
  app.updateTarget('C', u1, 11, 12, 140, '#fff');
  const cachedShown = app.targetSkinURL === u1 && domAttrs['#target-skin img src'] === u1 && loadCalls.length === 4;
  check('#64 updateTarget deduplicates skin loads while pending, supports target switch, cooldown retry and ready display',
    dedupOnce && reloadOnSwitch && backoffBlocked && retryAfterBackoff && cachedShown);
}

console.log(failed ? 'FAILED ' + failed : 'all ok');
process.exit(failed ? 1 : 0);
