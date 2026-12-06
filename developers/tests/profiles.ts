/* Settings presets, the settings export / import of the module configuration keys and the
 * player profiles (the move of the old Skin collections into them), against the real code of
 * ogario/ogario.v4.js. The settings profiles (named sets, Compare, automatic switching, backups)
 * are removed: their stored keys are neither exported nor imported, the loader deletes them.
 * node developers/tests/profiles.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import i18n = require('./lib/i18n-env');
import sourceAst = require('./lib/source-ast');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(main, 'ogario.v4.js');

interface StorageMock {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
    _map: Map<string, string>;
}
/* a localStorage that throws like a full one once it holds more than `limit` characters */
function makeStorage(limit: number): StorageMock {
    const m = new Map<string, string>();
    const size = (): number => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
    return {
        getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
        setItem: (k: string, v: string) => {
            v = String(v);
            const old = m.get(k);
            m.set(k, v);
            if (limit && size() > limit) {
                if (old === undefined) m.delete(k); else m.set(k, old);
                throw new Error('QuotaExceededError');
            }
        },
        removeItem: (k: string) => { m.delete(k); },
        _map: m
    };
}
interface PresetInfo {
    key: string;
    tip?: string;
    lbl?: Record<string, string>;
    set: Record<string, unknown>;
}
interface ProfRec {
    nick: string;
    clanTag?: string;
    skinURL: string;
    color?: string;
    fav?: boolean;
}
interface ProfilesRootCtx extends vm.Context {
    window: ProfilesRootCtx;
    localStorage: StorageMock;
    LM_SETTINGS_DEFAULTS: Record<string, unknown>;
    LM_EXPORT_KEYS?: string[];
    lmSettingValue: (k: string, v: unknown) => unknown;
    lmMergeSkinCollections?: (col: unknown, list: ProfRec[], extra: ProfRec[], fixed: number[], colHex: string) => { added: number; hidden: number };
    lmProfileMatches?: unknown;
    lmMbSlotsPack?: (slots: unknown) => { v: number; slots: Array<number | null> };
    lmMbSlotsRead?: (raw: unknown, n: number) => Array<number | null> | null;
    lmExportExtras?: (s: StorageMock) => Record<string, unknown>;
    lmImportExtras?: (data: Record<string, unknown>, set: (k: string, t: string) => void, rem: (k: string) => void, d?: unknown, get?: (k: string) => string | null) => void;
    application: { lmPresets: Record<string, PresetInfo> };
}
const ctx = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { } } as unknown as ProfilesRootCtx;
ctx.window = ctx;
ctx.localStorage = makeStorage(0);
vm.createContext(ctx);
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
/* the real schemas and validators (defaultmapsettings + LM_SETTINGS_DEFAULTS + lmSettingValue, the export registry) */
vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), ctx);
vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), ctx);
vm.runInContext(mainAst.span('defaultmapsettings', 'profiles'), ctx);
/* the presets of Settings (the one list of starter setups), as the menu publishes them */
vm.runInContext('(function () {\n' + mainAst.span('presets') + '\nwindow.application = { lmPresets: presets }; })();', ctx);
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' [' + String(info) + ']'));
    if (!c) fail++;
};
const D = ctx.LM_SETTINGS_DEFAULTS;
const J = (v: unknown): string => JSON.stringify(v);
// ── the settings profiles are gone from the code, the hotkeys, the menu and the language packs
check('settings profiles removed: no module, no loader, no button, no hotkey', !fs.existsSync(_lmResolvePath('ogario/modules/' + 'profiles.js')) &&
    !/modules\/profiles\.js|LMProfiles|lm-profiles-open/.test(main) && !/'hk-lmProfilesWindow':/.test(_lmReadSource(_lmResolvePath('ogario/' + 'hotkeysCommand.js'))));
check('settings profiles removed: texts gone from the packs', ['modules.profiles.title', 'lmSettingsProfiles', 'settings.hk-lmProfilesWindow', 'pkg.pt.gpMoved', 'game1.set.profilesLoading'].every(k => i18n.t(k) === k));
/* the player profile badges (P1..P4 on the profile boxes) were removed right after their CSS was injected:
 * no badge CSS in the core or skins/skins.css, and choosing a profile still updates the multibox slots */
check('profile badges: no badge CSS left (core, skins.css), setProfile still updates the multibox slots',
    !/mb-badge|updateProfileBadges|_mbBadgeCSSInjected/.test(main) && !/mb-badge/.test(fs.readFileSync(path.join(root, 'skins', 'skins.css'), 'utf8')) &&
    /if \(allocated\)[\s\S]{0,120}this\.ensureMbSlots\s*\(\);/.test(mainAst.span('setProfile')) &&
    /this\._lmCommitProfileSelection\s*\(\);/.test(mainAst.span('ensureMbSlots')) &&
    /lmMbSlotsPack\s*\(this\.mbSlots\)/.test(mainAst.span('_lmCommitProfileSelection')));
{
    /* the loader deletes what the removed feature kept */
    const at = main.indexOf("['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending']");
    const end = at >= 0 ? main.indexOf('\n', main.indexOf('catch', at)) : -1;
    const line = at >= 0 && end >= 0 ? main.slice(main.lastIndexOf('try {', at), end) : '';
    const ls = makeStorage(0);
    ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending', 'ogarioPlayerProfiles', 'lmPresetUndo'].forEach(k => ls.setItem(k, '1'));
    if (line) vm.runInNewContext(line, { localStorage: ls });
    check('stored settings profiles, rules, backups and Undo deleted; player profiles and Undo preset kept', !!line && J([...ls._map.keys()].sort()) === J(['lmPresetUndo', 'ogarioPlayerProfiles']));
}

// ── the Settings presets: the one list of starter setups
const PR = ctx.application.lmPresets;
const tplIds = Object.keys(PR || {});
check('eight presets: the five of Settings + FFA, Teams, Multibox', J(tplIds) === J(['competitive', 'battery', 'streamer', 'reducedMotion', 'cleanHud', 'ffa', 'teams', 'multibox']));
/* the six built-in templates of the removed settings profiles (3.656): nothing of them is lost */
const OLD_TPL: Record<string, Record<string, unknown>> = {
    ffa: { oppColors: true, oppRings: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showTop5: false, showTargeting: false },
    teams: { showTop5: true, teammatesInd: true, showTargeting: true, showMiniMap: true, showMiniMapGhostCells: true, hideTeammatesNames: false, oneColoredTeammates: false, showChat: true },
    /* its two ring switches are gone: the ring on the player you control has no settings */
    multibox: { mbSwitchAfterDeath: true, mbAutoRespawn: false, mbInactive: 'move', middleMultiViewWhenClose: true, cameraSmoothLerp: true },
    streaming: { streamMode: true, hideSkinUrl: true, hidecountry: true, showChatImages: false, showChatVideos: false, showDevConsole: false },
    mobile: { fpsLimit: 60, jellyPhisycs: false, videoSkins: false, highDPI: false, showGhostCells: false, borderGlow: false, virusGlow: false, suckAnimation: false, showBgSectors: false, hudBlur: 0 },
    competitive: { oppColors: true, oppRings: true, virColors: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showStatsFPS: true, showStatsPPS: true } /* its splitPrediction: always part of the cursor line now */
};
Object.keys(OLD_TPL).forEach(id => {
    const to = ({ streaming: 'streamer', mobile: 'battery' } as Record<string, string>)[id] || id, set = PR[to] && PR[to].set;
    const lost = set ? Object.keys(OLD_TPL[id]).filter(k => set[k] !== OLD_TPL[id][k]) : ['(no preset)'];
    check('old template ' + id + ': every value is in the preset ' + to, lost.length === 0 || (console.log('   lost: ' + lost.join(', ')), false));
});
/* what the presets did before (3.656) still happens (except the removed 25 FPS menu cap) */
const OLD_PRESET: Record<string, Record<string, unknown>> = {
    battery: { fpsLimit: 60, jellyPhisycs: false, videoSkins: false, animatedRainbowColor: false, rainbowMapBorders: false, borderGlow: false, virusGlow: false, suckAnimation: false, showGhostCells: false, hudBlur: 0 },
    streamer: { hidecountry: true, showChat: false, showChatImages: false, showChatVideos: false, showDevConsole: false }
};
Object.keys(OLD_PRESET).forEach(id => {
    check('preset ' + id + ': its old values are kept', Object.keys(OLD_PRESET[id]).every(k => PR[id].set[k] === OLD_PRESET[id][k]));
});
check('Streamer: an honest tip (what it turns on, not a privacy guarantee) in the packs, labels for the settings without a menu label',
    PR.streamer.tip === 'pkg.pt.streamerTip' && /not a privacy guarantee/.test(i18n.t('pkg.pt.streamerTip')) && /Stream mode/.test(i18n.t('pkg.pt.streamerTip')) &&
    i18n.t('pkg.pt.streamerTip', null, 'el') !== i18n.t('pkg.pt.streamerTip') && i18n.t(PR.streamer.lbl!.streamMode) !== PR.streamer.lbl!.streamMode && i18n.t(PR.streamer.lbl!.hideSkinUrl) !== PR.streamer.lbl!.hideSkinUrl);
check('preset names: from the packs in every language', tplIds.every(id => i18n.t(PR[id].key) !== PR[id].key && ['el', 'ru', 'zh', 'ja', 'it'].every(l => !!i18n.t(PR[id].key, null, l))));
tplIds.forEach(id => {
    const set = PR[id].set;
    const bad = Object.keys(set).filter(k => !Object.prototype.hasOwnProperty.call(D, k) || ctx.lmSettingValue(k, set[k]) !== set[k]);
    check('preset ' + id + ': every key is a gameplay setting with a valid value', bad.length === 0 || (console.log('   bad: ' + bad.join(', ')), false));
});

// ── settings export / import: one list of the module configuration keys (round trip)
{
    const exp = typeof ctx.lmExportExtras === 'function' ? ctx.lmExportExtras : null;
    const imp = typeof ctx.lmImportExtras === 'function' ? ctx.lmImportExtras : null;
    check('export registry: lmExportExtras / lmImportExtras exist', !!(exp && imp && Array.isArray(ctx.LM_EXPORT_KEYS)));
    if (exp && imp) {
        const src = makeStorage(0);
        const conf: Record<string, unknown> = {
            lmHudLayouts: { v: 1, active: 'A', list: [{ name: 'A', c: {} }] },
            lmThemeWorkshop: { v: 1, themes: [] }, 'lm-director': { speed: 3 },
            'lm-director-bookmarks': [{ x: 1, y: 2 }], lmPracticeCfg: { bots: 4 }, lmAnalyticsGoals: { v: 1, custom: [] },
            lmGamepad: { v: 1, map: [] }, 'lm-mobile-prefs': { btnScale: 1 }, 'lm-mobile-layouts': { v: 1 }, lmPresetUndo: { s: {} },
            /* the radial menu's commands and the screenshot options */
            lmRadialMenu: { v: 1, items: ['hk-feed'] }, lmSmallTools: { shot: { lb: true, map: false } }
        };
        const priv: Record<string, unknown> = { lmAnalyticsGames: [{ m: 1 }], lmAnalyticsTracks: [{ t: 1 }], lmPracticeStore: { best: 1 }, 'lm-director-watch': ['nick'], lmSettingsBackups: [{ t: 1 }], ogarioPlayerProfiles: [1] };
        Object.keys(conf).concat(Object.keys(priv)).forEach(k => src.setItem(k, J(conf[k] || priv[k])));
        const out = JSON.parse(J(exp(src))) as Record<string, unknown>;
        check('export: every configuration key is carried', Object.keys(conf).every(k => J(out[k]) === J(conf[k])) || (console.log('   missing: ' + Object.keys(conf).filter(k => J(out[k]) !== J(conf[k])).join(', ')), false));
        check('export: no history, statistics, watch list or backups', Object.keys(priv).every(k => !(k in out)));
        src.setItem('lm-zoom-bookmarks', '[1,0,3]');
        check('export: the removed zoom bookmarks are not carried', !('lm-zoom-bookmarks' in exp(src)));
        /* settings profiles are removed: what an older version kept is neither exported nor imported */
        const srcP = makeStorage(0);
        ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmGamepadPending'].forEach(k => srcP.setItem(k, J(k === 'lmSettingsProfilesRules' ? { enabled: true } : [{ id: 'p1', name: 'P', data: { s: { showMass: true } } }])));
        const outP = JSON.parse(J(exp(srcP))) as Record<string, unknown>;
        check('export: no settings profiles, rules or backups', ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmGamepadPending'].every(k => !(k in outP)));
        const dstP = makeStorage(0);
        imp({ lmSettingsProfiles: [{ id: 'p1', name: 'P', data: { s: { showMass: true } } }], lmSettingsProfilesRules: { enabled: true } }, (k, t) => dstP.setItem(k, t), k => dstP.removeItem(k));
        check('import: the settings profiles of an older export are not written', dstP.getItem('lmSettingsProfiles') === null && dstP.getItem('lmSettingsProfilesRules') === null);
        /* the removed custom macros */
        src.setItem('lmCustomMacros', J({ v: 1, slots: [{ name: 'm', steps: [{ a: 'split' }] }] }));
        check('export: the custom macros are not carried', !('lmCustomMacros' in exp(src)));
        /* the old skin collections are player profiles now: never exported, but an older export
         * still brings them in (they become profiles on the reload after the import) */
        const srcC = makeStorage(0);
        srcC.setItem('lmSkinCollections', J({ v: 1, items: { 'https://s.example/a.png': { s: true } } }));
        check('export: no skin collections (they are player profiles now)', !('lmSkinCollections' in (JSON.parse(J(exp(srcC))) as Record<string, unknown>)));
        const dstC = makeStorage(0);
        imp({ lmSkinCollections: { v: 1, items: { 'https://s.example/a.png': { s: true } } } }, (k, t) => dstC.setItem(k, t), k => dstC.removeItem(k));
        check('import: an older export still brings its skin collections in', dstC.getItem('lmSkinCollections') === J({ v: 1, items: { 'https://s.example/a.png': { s: true } } }));
        const dst = makeStorage(0);
        dst.setItem('lmPerfBackup', '{"old":1}');
        dst.setItem('lmHudLayouts', '{"keep":1}');
        imp(out, (k, t) => dst.setItem(k, t), k => dst.removeItem(k));
        check('import: round trip restores every configuration key', Object.keys(conf).every(k => dst.getItem(k) === J(conf[k])));
        const dst2 = makeStorage(0);
        dst2.setItem('lmPerfBackup', '{"old":1}');
        dst2.setItem('lmHudLayouts', '{"keep":1}');
        imp({ lmHudLayouts: [1, 2], 'lm-zoom-bookmarks': [1, 0, 3] }, (k, t) => dst2.setItem(k, t), k => dst2.removeItem(k));
        check('import: a value of the wrong type is not written', dst2.getItem('lmHudLayouts') === '{"keep":1}');
        check('import: the zoom bookmarks of an older export are not written', dst2.getItem('lm-zoom-bookmarks') === null);
        imp({ lmCustomMacros: { v: 1, slots: [{ name: 'm', steps: [] }] } }, (k, t) => dst2.setItem(k, t), k => dst2.removeItem(k));
        check('import: the custom macros of an older export are not written', dst2.getItem('lmCustomMacros') === null);
        /* the removed Performance mode: its copy is neither exported nor imported */
        {
            const srcPm = makeStorage(0);
            srcPm.setItem('lmPerfBackup', J({ jellyPhisycs: true }));
            check('export: no Performance mode copy', !('lmPerfBackup' in exp(srcPm)));
        }
        {
            const dstPm = makeStorage(0);
            imp({ lmPerfBackup: { jellyPhisycs: true } }, (k, t) => dstPm.setItem(k, t), k => dstPm.removeItem(k));
            check('import: the Performance mode copy of an older export is not written', dstPm.getItem('lmPerfBackup') === null);
        }
        /* the removed Command Centre: stars left in this browser are not exported, and an older
         * export that has them writes nothing (and no error) */
        const src3 = makeStorage(0);
        src3.setItem('lmCommandCentre', J({ fav: ['hk:hk-feed', 'opt:showMass'], recent: ['hk:hk-split'] }));
        const out3 = JSON.parse(J(exp(src3))) as Record<string, unknown>;
        check('export: no Command Centre stars', !('lmCommandCentre' in out3));
        const dst3 = makeStorage(0);
        let impErr: unknown = null;
        try { imp({ lmCommandCentre: { fav: ['hk:hk-feed'] } }, (k, t) => dst3.setItem(k, t), k => dst3.removeItem(k), null, k => dst3.getItem(k)); } catch (e) { impErr = e; }
        check('import: old Command Centre stars are ignored', !impErr && dst3.getItem('lmCommandCentre') === null);
        /* Notifications: the muted categories go, the read mark and the list filter stay per device */
        const src4 = makeStorage(0);
        src4.setItem('lmNotificationPrefs', J({ readId: 40, muted: { chat: true }, cat: 'chat', type: 'all' }));
        const out4 = JSON.parse(J(exp(src4))) as Record<string, unknown>;
        check('export: the muted notification categories only', J(out4.lmNotificationPrefs) === J({ muted: { chat: true } }));
        const dst4 = makeStorage(0);
        dst4.setItem('lmNotificationPrefs', J({ readId: 3, muted: {}, cat: 'all', type: 'all' }));
        imp(out4, (k, t) => dst4.setItem(k, t), k => dst4.removeItem(k), null, k => dst4.getItem(k));
        check('import: muted categories come in, this device keeps its read mark', dst4.getItem('lmNotificationPrefs') === J({ readId: 3, muted: { chat: true }, cat: 'all', type: 'all' }));
        /* Settings > Voice: the chat prefix and the speech language, stored as plain text (not JSON) */
        const src5 = makeStorage(0);
        src5.setItem('prefix', 'VX');
        src5.setItem('lang', 'ja');
        const out5 = JSON.parse(J(exp(src5))) as Record<string, unknown>;
        check('export: the voice prefix and language', out5.prefix === 'VX' && out5.lang === 'ja');
        check('export: a device that never set them exports none', !('prefix' in (JSON.parse(J(exp(makeStorage(0)))) as Record<string, unknown>)) && !('lang' in (JSON.parse(J(exp(makeStorage(0)))) as Record<string, unknown>)));
        const dst5 = makeStorage(0);
        dst5.setItem('prefix', 'old');
        dst5.setItem('lang', 'de');
        imp(out5, (k, t) => dst5.setItem(k, t), k => dst5.removeItem(k));
        check('import: the voice prefix and language come in as text', dst5.getItem('prefix') === 'VX' && dst5.getItem('lang') === 'ja');
        imp({ prefix: 'x'.repeat(40), lang: '"><b>' }, (k, t) => dst5.setItem(k, t), k => dst5.removeItem(k));
        imp({ prefix: 7, lang: ['ja'] }, (k, t) => dst5.setItem(k, t), k => dst5.removeItem(k));
        check('import: a voice value that does not fit, or none, leaves this device\'s', dst5.getItem('prefix') === 'VX' && dst5.getItem('lang') === 'ja');
        imp({ lang: 'default' }, (k, t) => dst5.setItem(k, t), k => dst5.removeItem(k));
        check('import: the voice language All', dst5.getItem('lang') === 'default');
    }
}

// ── player profiles: the move of the old Skin collections into them (no favourite stars, no search)
{
    const M = ctx.lmMergeSkinCollections;
    check('skin collections move: helper exists, the profile search is gone', typeof M === 'function' && typeof ctx.lmProfileMatches === 'undefined');
    if (typeof M === 'function') {
        const prof = (n: string, s: string, extra?: Partial<ProfRec>): ProfRec => Object.assign({ nick: n, clanTag: '', skinURL: s, color: '#fff' }, extra || {});
        const mk = (): ProfRec[] => [prof('Me', 'https://s.example/me.png'), prof('Profile #2', ''), prof('Profile #3', ''), prof('Profile #4', '')];
        const col = {
            v: 1, folders: ['Fun'], items: {
                'https://s.example/me.png': { f: '', t: [], s: true },
                'https://s.example/a.png': { f: 'Fun', t: ['red'], s: false },
                ' https://s.example/b.png ': { f: '', t: ['clan war'], s: true },
                'https://s.example/c.png': { f: '', t: [], s: false },
                'https://s.example/d.png': { f: '', t: [], s: false },
                'bad<url>': { s: true }, 'https://s.example/e.png': 'x'
            }
        };
        const list = mk(), extra: ProfRec[] = [];
        let res = M(JSON.parse(J(col)), list, extra, [1, 0], '#123');
        check('skin collections move: every kept link is in a profile once (' + J(res) + ')', res.added === 4 && J(list.concat(extra).map(p => p.skinURL).filter(Boolean).sort()) === J(['https://s.example/a.png', 'https://s.example/b.png', 'https://s.example/c.png', 'https://s.example/d.png', 'https://s.example/me.png']));
        check('skin collections move: the selected profile 2 is not used, the free ones are', list[1].skinURL === '' && list[2].skinURL !== '' && list[3].skinURL !== '');
        check('skin collections move: favourites get the visible profiles first, no fav field', list[2].skinURL === 'https://s.example/b.png' && list.concat(extra).every(p => !('fav' in p)));
        check('skin collections move: a favourite already in a profile changes nothing there', J(list[0]) === J(mk()[0]));
        check('skin collections move: folder or first tag becomes the nick, else the default one', list[2].nick === 'clan war' && list.concat(extra).some(p => p.skinURL === 'https://s.example/a.png' && p.nick === 'Fun') && list.concat(extra).some(p => p.skinURL === 'https://s.example/d.png' && /^Profile #\d+$/.test(p.nick)));
        check('skin collections move: no room left -> hidden profiles with the given colour', res.hidden === 2 && extra.length === 2 && extra.every(p => p.color === '#123' && p.clanTag === '' && !('f' in p)));
        const before = J([list, extra]);
        res = M(JSON.parse(J(col)), list, extra, [1, 0], '#123');
        check('skin collections move: running it again adds nothing', res.added === 0 && J([list, extra]) === before);
        const bad = [null, 'x', 5, [], { items: [] }, { items: 'x' }, { v: 1 }];
        check('skin collections move: an empty or broken value changes nothing', bad.every(v => { const l = mk(), e: ProfRec[] = []; const r = M(v, l, e, [0], '#fff'); return r.added === 0 && J(l) === J(mk()) && e.length === 0; }));
        const many: { items: Record<string, object> } = { items: {} };
        for (let i = 0; i < 700; i++) many.items['https://s.example/m' + i + '.png'] = {};
        const l2 = mk(), e2: ProfRec[] = [];
        check('skin collections move: at most the 500 the old window kept', M(many, l2, e2, [0], '#fff').added === 500 && l2.length + e2.length === 501);
        // an old starred but otherwise unused profile is free for a link
        const l3 = [prof('Me', 'x'), prof('Profile #2', '', { fav: true })], e3: ProfRec[] = [];
        check('skin collections move: an old fav field does not keep a profile', M({ items: { 'https://s.example/z.png': {} } }, l3, e3, [0], '#fff').added === 1 && l3[1].skinURL === 'https://s.example/z.png' && e3.length === 0);
        check('profile texts: the move notices in the packs, Greek differs; star and search texts gone', ['pkg.skcol.moved', 'pkg.skcol.movedHidden'].every(k => i18n.t(k) !== k && i18n.t(k, null, 'el') !== i18n.t(k)) &&
            ['pkg.skcol.star', 'pkg.skcol.unstar', 'pkg.skcol.search', 'pkg.skcol.none'].every(k => i18n.t(k) === k));
        check('profile texts: the move notice points to no star or favourites', !/star|\*|favourite/i.test(i18n.t('pkg.skcol.moved')) && !/\u03b1\u03c3\u03c4\u03ad\u03c1\u03b9|\u03b1\u03b3\u03b1\u03c0\u03b7\u03bc\u03ad\u03bd\u03b1/.test(i18n.t('pkg.skcol.moved', null, 'el')));
    }
}

/* multibox slots (application.mbSlots, index slot - 1) with the real ensureMbSlots / syncFromMbSlots /
 * selectProfile / setProfileCount and the player registry (lmMbPlayers, lmMbCapacity, lmMbProfileIdx) */
{
    const src = main.replace(/\r\n/g, '\n');
    const blk = (start: string): string => {
        const i = src.indexOf(start);
        if (i < 0) throw new Error('not found: ' + start);
        for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) {
            if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
        }
        throw new Error('unterminated: ' + start);
    };
    const evA = src.indexOf('/* LMEvents: hooks'), ev = src.slice(evA, src.indexOf('window.OgVer', evA));
    const meth = ['        ensureMbSlots(stageOnly) {', '        _lmPublishMbAllocation(was) {', '        _lmCommitProfileSelection() {', '        _lmProfileStorageFailed() {', '        _lmCommitProfilePartition(next, extra, visibleRaw, extraRaw, extraChanged, hiddenFirst, tail) {',
        '        syncFromMbSlots() {', '        assignMbSlot(slot, value) {', '        _lmRefreshP1ProfileSkin() {', '        _lmPromoteProfile(value) {', '        prevProfile() {', '        nextProfile() {', '        selectProfile(value) {',
        '        setProfileCount() {'].filter((s) => s !== '        _lmRefreshP1ProfileSkin() {' || src.indexOf(s) >= 0).map(blk).join(',\n');
    const slotsPackFn = blk('function lmMbSlotsPack(slots) {');
    interface SlotUnit {
        number: number;
        player: boolean;
        slotId: number;
        slotEpoch: number;
        socket: object | null;
        active?: boolean | null;
        reconnectTimer?: number;
        _lmFocusClaimed?: boolean;
        n?: number;
        at?: number | null;
        _lmRefreshProfileSkin?(): void;
        connectionGeneration?: number;
        _own?: Array<{ skin: string; _lmProfileSkin?: boolean }>;
        nicks?: string[];
    }
    interface SlotsApp {
        selectedProfile: number;
        selectedOldProfile: number;
        mbSlots: Array<number | null>;
        _lmMbAskSlot?: number;
        _lmMbPlain?: boolean;
        _lmProfColorT?: number | null;
        _lmHiddenSel?: { fo: number } | null;
        customSkinsMap: Record<string, unknown>;
        customSkinsCache: Record<string, unknown>;
        ensureMbSlots(): void;
        setProfile(): void;
        assignMbSlot(slot: number, value: number): void;
        prevProfile(): void;
        nextProfile(): void;
        selectProfile(value: number): void;
        setProfileCount(): void;
        setProfileboxShadow(): void;
        updateProfileSlotTags(): void;
        _lmMbSlotState(sl: number): number;
        mbAddPlayer(): SlotUnit | null;
        saveProfileFields(stageOnly?: boolean): void;
        checkSkinURL(u: string): string;
        _lmSliderKnob?(id: string): void;
        saveSettings(v: unknown, k: string): void;
        _lmRefreshP1ProfileSkin(): void;
        customSkinKey(nick: string, col: string, key: string, nameOnly: boolean, own: boolean): string | null;
        _lmSkinSet(k: string, url: string, vanilla: boolean): void;
        cacheCustomSkin(n: string, c: string, u: string): void;
        clearOwnCustomSkin(n: string, c: string): void;
        _lmMbSlotsLoad(adopt?: boolean, stored?: unknown): boolean;
        _lmSpawnSkins?(): void;
    }
    interface SlotsCtx extends vm.Context {
        window: SlotsCtx;
        localStorage: StorageMock;
        defaultmapsettings: { multiboxAmount: number; profileNumber: number; multiBoxShadow: boolean };
        defaultSettings?: Record<string, string> | undefined;
        application: SlotsApp;
        profiles: ProfRec[];
        legendmod: { playerCells?: Array<{ targetNick?: string; color?: string; skin: string; _lmProfileSkin?: boolean }> };
        ogarcopythelb?: ProfRec;
        lmMbPlayers: {
            activeSlot: number;
            slots: Array<SlotUnit | null>;
            reserve(): { slotId: number; slotEpoch: number };
            attach(u: SlotUnit): void;
            count(): number;
            get(sl: number): SlotUnit | null;
            _rebuild(): void;
        };
        lmMbProfileIdx(u: Partial<SlotUnit> | SlotsCtx['legendmod'] | null): number;
        lmSetMbUnit(n: number): void;
        lmMbRemoveUnit(u: SlotUnit | null, why: string): void;
        spects: SlotUnit[];
        tags: Record<string, { label: string; off: boolean; ctl: boolean }>;
        cssText: string;
        notes: string[];
        menu: { shown: number; hidden: number };
        clicks: Record<string, (this: { className: string }) => void>;
        $?: unknown;
        setTimeout?: (fn: () => void) => number;
        clearTimeout?: (id: number) => void;
        _colorCb?: () => void;
        lmSpawnReRegister(): void;
        lmUnitSocket103(): void;
        lmTimers: Array<() => void>;
        core: { regs: string[] };
        UserVanillaSkin?: string;
        lmMbSlotsPack(s: unknown): { v: number; slots: Array<number | null> };
        lmMbSlotsRead(r: unknown, n: number): Array<number | null> | null;
        css: Record<string, string>;
        LM_MB_RING_DEFAULT_COLORS: Record<number, string>;
        _fail?: string | null;
        _pre?: string[];
        _reg?: string[];
        shown(): string;
        states(): string;
        unit(): SlotUnit;
    }
    const mk = (cap: number, n: number): SlotsCtx => {
        const c = { console, Math, Date, JSON, Object, Array, Number, Map, Set, lmT: (k: string) => k, localStorage: makeStorage(0) } as unknown as SlotsCtx;
        c.window = c;
        vm.createContext(c);
        vm.runInContext(ev, c);
        vm.runInContext(slotsPackFn + '\nvar defaultmapsettings = window.defaultmapsettings = { multiboxAmount: ' + cap + ', profileNumber: ' + n + ', multiBoxShadow: false };\n' +
            '/* lmSettingSet (setting-writer.js, STATE-11) over this stub */ function lmSettingSet(k, v, why, save) { defaultmapsettings[k] = v; if (save !== false) window.application.saveSettings(defaultmapsettings, "ogarioSettings"); return true; }\n' +
            'var ogario = {};\n' +
            'var profiles = []; for (var i = 0; i < ' + n + '; i++) profiles.push({ nick: "p" + i, skinURL: "s" + i });\n' +
            'function $() { return { length: 0 }; }\n' +
            'var application = window.application = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [], setPlayerSettings() { }, saveProfileFields() { }, setProfile(allocated) { if (allocated) this._lmPublishMbAllocation(this._lmMbWas || null); else this.ensureMbSlots(); },\n' +
            ' setProfileboxShadow() { }, eraseProfileboxShadow() { }, saveSettings() { }, profiling() { }, _lmFitProfiles(k, _raw, stage) { while (profiles.length < k) profiles.push({ nick: "p" + profiles.length, skinURL: "s" + profiles.length }); profiles.length = k; if (stage) return stage(profiles.slice(), [], null, null, false, false); return true; },\n' + meth + ' };', c);
        return c;
    };
    {
        /* Owner (MB-UI): a fresh setup assigns P1 and P2 only; Settings "Maximum Multibox players" is a
         * limit for Add Player and assigns nothing, whatever its value (an old saved 3, 4 or 6) */
        const c = mk(3, 12), a = c.application;
        a.ensureMbSlots();
        check('multibox slots: Settings "Maximum Multibox players" 3 (an old saved value): P1 and P2 only, P3 unassigned (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[0,1]');
        c.defaultmapsettings.multiboxAmount = 6;
        a.ensureMbSlots();
        check('multibox slots: the maximum raised to 6: no slot given a profile, nothing opened (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[0,1]' && c.lmMbPlayers.count() === 1);
        a.assignMbSlot(4, 3);
        a.assignMbSlot(3, 2);
        c.defaultmapsettings.multiboxAmount = 2;
        a.ensureMbSlots();
        const low = J(a.mbSlots);
        c.defaultmapsettings.multiboxAmount = 6;
        a.ensureMbSlots();
        check('multibox slots: P3 / P4 given profiles (explicit): kept when the maximum is lowered to 2 and raised to 6 again, nothing more assigned (' + low + ' ' + J(a.mbSlots) + ')',
            low === '[0,1,2,3]' && J(a.mbSlots) === '[0,1,2,3]' && c.lmMbPlayers.count() === 1);
        {
            const c4 = mk(4, 12);
            c4.application.ensureMbSlots();
            check('multibox slots: an old saved 4: P1 / P2 only, it opens nothing', J(c4.application.mbSlots) === '[0,1]' && c4.lmMbPlayers.count() === 1);
            const c2 = mk(2, 12);
            c2.application.ensureMbSlots();
            check('multibox slots: the shipped 2 gives P1 and P2 a profile, no other slot one', J(c2.application.mbSlots) === '[0,1]');
        }
        {
            /* MB3 / owner MB-UI: the corner badges of the profile circles (updateProfileSlotTags) and the
             * right-click P1..P6 choices read one participation test (_lmMbSlotState, the registry): P1
             * always plays, P2..P6 while a unit of ours holds the slot (a dead one too); controlled
             * outlined (*), playing as it is, not playing dimmed (~). Only a slot with a profile has a
             * badge; the separate P1..P6 panel above the circles is gone */
            const tagged = (cap: number, n?: number): SlotsCtx => {
                const tc = mk(cap, n || 12);
                const ui = vm.runInContext('({' + ['        updateProfileSlotTags() {', '        _lmMbSlotState(sl) {'].map(blk).join(',\n') + '})', tc) as Partial<SlotsApp>;
                Object.keys(ui).forEach((k) => { (tc.application as unknown as Record<string, unknown>)[k] = (ui as Record<string, unknown>)[k]; });
                vm.runInContext('var tags = window.tags = {}, cssOn = window.cssOn = [];\n' +
                    'var document = window.document = { getElementById: function (id) { return cssOn.indexOf(id) >= 0 ? {} : null; }, createElement: function () { return {}; },\n' +
                    '  head: { appendChild: function (x) { cssOn.push(x.id); window.cssText = x.textContent; } } };\n' +
                    '$ = function (sel) {\n' +
                    '  if (sel === "#skins") return { length: 1, find: function () { return { remove: function () { for (var k in tags) delete tags[k]; } }; } };\n' +
                    '  var m = /^#profile-(\\d+)$/.exec(sel);\n' +
                    '  if (m) return { length: 1, closest: function () { return { length: 1, k: m[1], remove: function () { } }; } };\n' +
                    '  if (sel.indexOf("<span") === 0) { var t = { off: false, ctl: false, css: function () { return t; }, attr: function () { return t; },\n' +
                    '    addClass: function (n) { if (/lm-mb-slot-off/.test(n)) t.off = true; if (/lm-mb-slot-ctl/.test(n)) t.ctl = true; return t; },\n' +
                    '    text: function (s) { t.label = s; return t; }, appendTo: function (b) { tags[b.k] = t; return t; } }; return t; }\n' +
                    '  return { length: 0 };\n' +
                    '};', tc);
                tc.shown = () => { tc.application.updateProfileSlotTags(); return Object.keys(tc.tags).sort((x, y) => Number(x) - Number(y)).map((k) => k + ':' + tc.tags[k].label + (tc.tags[k].off ? '~' : '') + (tc.tags[k].ctl ? '*' : '')).join(' '); };
                tc.states = () => J([1, 2, 3, 4, 5, 6].map((sl) => tc.application._lmMbSlotState(sl)));
                tc.unit = () => { const r = tc.lmMbPlayers.reserve(); const u: SlotUnit = { number: r.slotId - 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {}, active: true }; tc.lmMbPlayers.attach(u); tc.spects.push(u); tc.application.ensureMbSlots(); return u; };
                return tc;
            };
            const f = tagged(2), fa = f.application;
            fa.ensureMbSlots();
            check('MB-UI badges: maximum 2, single play: P1 controlled (outlined), P2 dimmed (not playing), no other badge (' + f.shown() + ' ' + f.states() + ')',
                f.shown() === '0:P1* 1:P2~' && f.states() === '[2,0,0,0,0,0]' && /\.lm-mb-slot-off\{[^}]*dashed/.test(f.cssText) && /\.lm-mb-slot-ctl\{[^}]*2px solid/.test(f.cssText));
            const u2 = f.unit();
            check('    ... two players (P2 open): P1 and P2 bright, P1 controlled, P3..P6 dimmed choices and no badge (' + f.shown() + ' ' + f.states() + ')',
                f.shown() === '0:P1* 1:P2' && f.states() === '[2,1,0,0,0,0]');
            f.lmSetMbUnit(u2.number);
            check('    ... Tab (P2 controlled): P2 outlined, P1 normal, no profile moved (' + f.shown() + ' ' + J(fa.mbSlots) + ')', f.shown() === '0:P1 1:P2*' && J(fa.mbSlots) === '[0,1]');
            f.defaultmapsettings.multiboxAmount = 6;
            fa.ensureMbSlots();
            check('    ... the maximum 6 with two playing: still two bright badges, four dimmed choices, nothing assigned (' + f.shown() + ' ' + f.states() + ')',
                f.shown() === '0:P1 1:P2*' && f.states() === '[1,2,0,0,0,0]' && J(fa.mbSlots) === '[0,1]');
            u2.active = false;
            check('    ... P2 dead but in the session: still playing (its death is the roster\'s dot) (' + f.states() + ')', f.states() === '[1,2,0,0,0,0]');
            u2.active = true;
            fa.assignMbSlot(3, 5);
            fa.assignMbSlot(5, 6);
            check('    ... P3 / P5 given profiles (right-click): their badges dimmed until they play (' + f.shown() + ')', f.shown() === '0:P1 1:P2* 5:P3~ 6:P5~' && J(fa.mbSlots) === '[0,1,5,null,6]');
            const u3 = f.unit(), u4 = f.unit();
            const four = f.shown(), p4 = fa.mbSlots[3];
            check('    ... P3 and P4 opened: P3 bright with its own profile, P4 (none kept) given the first free one, P5 still dimmed (' + four + ' ' + J(fa.mbSlots) + ')',
                four === '0:P1 1:P2* 2:P4 5:P3 6:P5~' && p4 === 2);
            f.lmMbRemoveUnit(u3, 'removed');
            fa.ensureMbSlots();
            check('    ... P3 removed: its profile kept and dimmed, P4 keeps its slot and profile (' + f.shown() + ')',
                f.shown() === '0:P1 1:P2* 2:P4 5:P3~ 6:P5~' && J(fa.mbSlots) === '[0,1,5,2,6]' && f.lmMbPlayers.get(4) === u4 && f.states() === '[1,2,0,1,0,0]');
            const n3 = f.unit();
            check('    ... P3 added again: the same slot plays its saved profile again (' + f.shown() + ')', n3.slotId === 3 && f.lmMbProfileIdx(n3) === 5 && f.shown() === '0:P1 1:P2* 2:P4 5:P3 6:P5~');
            vm.runInContext('for (var t = 0; t < 4; t++) spects.push({ number: 20 + t, player: false, slotId: 3 + t, active: true, socket: {} });', f);
            n3.socket = null;
            n3.reconnectTimer = 1;
            fa.ensureMbSlots();
            check('    ... Full Map on (four passive tiles) and P3 reconnecting: nothing reassigned, P3 still playing (' + J(fa.mbSlots) + ' ' + f.states() + ')',
                J(fa.mbSlots) === '[0,1,5,2,6]' && f.states() === '[1,2,1,1,0,0]');
            const one = tagged(2, 1);
            one.application.selectedOldProfile = 0;
            one.application.ensureMbSlots();
            check('    ... one profile: P2 unassigned (no free profile), no badge, not on P1\'s (' + one.shown() + ')', one.shown() === '0:P1*' && J(one.application.mbSlots) === '[0]');
            const sw = tagged(2), swa = sw.application;
            swa.ensureMbSlots();
            swa.assignMbSlot(5, 0);
            check('    ... P1\'s profile given to an unassigned P5: P5 gets it, P1 takes a free profile, never none (' + J(swa.mbSlots) + ' ' + sw.shown() + ')',
                swa.selectedProfile === 2 && J(swa.mbSlots) === '[2,1,null,null,0]' && sw.shown() === '0:P5~ 1:P2~ 2:P1*');
            swa.assignMbSlot(2, 0);
            check('    ... given again to P2: P2 and P5 swap (the right-click menu\'s rule) (' + J(swa.mbSlots) + ')', J(swa.mbSlots) === '[2,0,null,null,1]');
            /* the profile count cuts P6's profile away: P6 unassigned; an import (new slots, then setProfile
             * as _lmImportProfilesLive / _lmImportLive run it) shows its slots, dimmed while they do not play */
            const dl = tagged(2), dla = dl.application;
            dla.ensureMbSlots();
            dla.assignMbSlot(6, 11);
            dl.defaultmapsettings.profileNumber = 10;
            dla.setProfileCount();
            check('MB-UI: P6 given profile 11, the profile count 12 -> 10: P6 unassigned again, no badge (' + J(dla.mbSlots) + ' ' + dl.shown() + ')', J(dla.mbSlots) === '[0,1]' && dl.shown() === '0:P1* 1:P2~');
            const im = tagged(2), ima = im.application;
            ima.mbSlots = [3, 4, null, null, null, 2];
            ima.selectedProfile = 3;
            ima.selectedOldProfile = 4;
            ima.setProfile();
            check('    ... an import with P1 3 / P2 4 / P6 2: those badges, P2 / P6 dimmed (not playing), nothing assigned to P3..P5 (' + im.shown() + ')',
                im.shown() === '2:P6~ 3:P1* 4:P2~' && J(ima.mbSlots) === '[3,4,null,null,null,2]');
            check('MB-UI: the separate P1..P6 panel is gone; the right-click P1..P6 choices take the participation state and give a waiting Add Player its profile',
                src.indexOf('lm-mb-slot-cfg') < 0 && src.indexOf('_lmMbSlotCfg') < 0 &&
                /lm-mb-slot-off', !st\)[\s\S]{0,80}lm-mb-slot-ctl', st === 2\)/.test(src) && /app\._lmMbAskSlot === targetSlot && app\._lmMbAskPick\(profIdx\)/.test(src));
        }
        {
            /* Owner (MB-UI): Add Player (the roster's +) and a profile chosen together. The lowest free
             * slot with a saved profile opens with it; without one the user chooses in the profile list
             * first (_lmMbAsk: the menu, a notice) and the player opens then; another playing player's
             * profile is refused; no profile free: a new profile or the default look */
            const flow = (cap: number, n: number): SlotsCtx => {
                const fc = mk(cap, n);
                const am = ['        _lmMbSlotState(sl) {', '        _lmMbAsk(slot) {', '        _lmMbAskTargetCurrent(slot) {', '        _lmMbAskPick(idx) {', '        _lmMbAskEnd(open) {', '        _lmMbAskFirst() {', '        _lmMbStart() {',
                    '        mbEnable() {', '        mbAddPlayer() {'].map(blk).join(',\n');
                const ui = vm.runInContext('({' + am + '})', fc) as Partial<SlotsApp>;
                Object.keys(ui).forEach((k) => { (fc.application as unknown as Record<string, unknown>)[k] = (ui as Record<string, unknown>)[k]; });
                vm.runInContext('var notes = window.notes = [], menu = window.menu = { shown: 0, hidden: 0 }, clicks = window.clicks = {}, legendmod = window.legendmod = { play: true }, LM = legendmod, ogario = { play: true }, document = window.document = {};\n' +
                    'var toastr = { info: function (m, t, o) { notes.push("info:" + m); return { length: 1, m: m, onHidden: o && o.onHidden }; }, warning: function (m) { notes.push("warn:" + m); }, clear: function (n) { notes.push("clear"); if (n && typeof n.onHidden === "function") n.onHidden(); } };\n' +
                    'function lmT(k, v) { return k + (v ? ":" + v.join() : ""); } function _lmTH(k) { return k; } function _lmG1tag(t, k, v) { return "[" + t + "] " + lmT(k, v); }\n' +
                    'function play() { } $ = function (sel) { var o = { length: 0, val: function () { return o; }, text: function () { return o; }, off: function () { return o; },\n' +
                    '  on: function (t, s, fn) { clicks[t] = fn; return o; } }; return o; };\n' +
                    'application.showMenu = function () { menu.shown++; }; application.hideMenu = function () { menu.hidden++; };\n' +
                    'window.addBox = function () { var r = lmMbPlayers.reserve(); if (!r) return null; application.ensureMbSlots(); var u = { number: r.slotId + 10, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {}, active: null };\n' +
                    '  lmMbPlayers.attach(u); spects.push(u); return u; };', fc);
                fc.application.ensureMbSlots();
                return fc;
            };
            const fc = flow(6, 12), fa = fc.application;
            const p2 = fa.mbAddPlayer();
            check('MB-UI Add Player: multibox off, P2 has its profile (the pair): P2 opens at once, nothing asked (' + J(fa.mbSlots) + ')',
                !!p2 && p2.slotId === 2 && fc.lmMbProfileIdx(p2) === 1 && !fa._lmMbAskSlot && fc.notes.length === 0 && fc.menu.shown === 0);
            const got = fa.mbAddPlayer();
            check('    ... + for P3 (no profile): nothing opens, the menu opens on the profile list with a notice naming P3 (' + J(fc.notes) + ')',
                got === null && fc.lmMbPlayers.count() === 2 && fa._lmMbAskSlot === 3 && fc.menu.shown === 1 && /^info:.*game1\.hud\.mbAskPick:3$/.test(fc.notes[0]) && J(fa.mbSlots) === '[0,1]');
            const pendingNotes = fc.notes.length, pendingMenu = fc.menu.shown;
            fa.mbAddPlayer();
            check('MB-UI repeat Add during same pending question opens nothing and keeps notice',
                fa._lmMbAskSlot === 3 && fc.notes.length === pendingNotes &&
                fc.menu.shown === pendingMenu && fc.lmMbPlayers.count() === 2);
            fa.selectProfile(0);
            fa.selectProfile(1);
            check('    ... P1\'s and P2\'s profiles clicked: refused (never borrowed), still waiting, nothing opened (' + J(fc.notes.slice(1)) + ')',
                fc.notes.filter((x) => /^warn:.*mbAskTaken:1,3$/.test(x)).length === 1 && fc.notes.filter((x) => /^warn:.*mbAskTaken:2,3$/.test(x)).length === 1 &&
                fa._lmMbAskSlot === 3 && fc.lmMbPlayers.count() === 2 && J(fa.mbSlots) === '[0,1]');
            fa.selectProfile(5);
            const p3 = fc.lmMbPlayers.get(3);
            check('    ... profile 5 clicked: P3 gets it and opens with it, the wait and its notice end, the menu closes again (' + J(fa.mbSlots) + ')',
                !!p3 && fc.lmMbProfileIdx(p3) === 5 && J(fa.mbSlots) === '[0,1,5]' && !fa._lmMbAskSlot && fc.notes.indexOf('clear') >= 0 && fc.menu.hidden === 1 && p3._lmFocusClaimed === true);
            fa.assignMbSlot(4, 7);
            const n0 = fc.notes.length, p4 = fa.mbAddPlayer();
            check('    ... P4 given profile 7 beforehand (right-click), then +: P4 opens with it at once, nothing asked', !!p4 && p4.slotId === 4 && fc.lmMbProfileIdx(p4) === 7 && fc.notes.length === n0);
            fc.lmMbRemoveUnit(p3, 'removed');
            const back = fa.mbAddPlayer();
            check('    ... P3 removed and + again: P3 comes back with its saved profile, P4 untouched (' + J(fa.mbSlots) + ')',
                !!back && back.slotId === 3 && fc.lmMbProfileIdx(back) === 5 && fc.lmMbPlayers.get(4) === p4 && J(fa.mbSlots) === '[0,1,5,7]' && fc.notes.length === n0);
            fc.defaultmapsettings.multiboxAmount = 2;
            fa.ensureMbSlots();
            fc.defaultmapsettings.multiboxAmount = 6;
            fa.ensureMbSlots();
            check('    ... the maximum changed 6 -> 2 -> 6: no profile reassigned, no player opened or closed', J(fa.mbSlots) === '[0,1,5,7]' && fc.lmMbPlayers.count() === 4);
            const w = flow(6, 12), wa = w.application;
            wa.mbAddPlayer();
            wa.mbAddPlayer();
            w.lmMbPlayers.reserve();
            check('    ... the slot taken otherwise while it waits: a click is an ordinary one again (P1 takes it)', (wa.selectProfile(4), !wa._lmMbAskSlot && wa.selectedProfile === 4 && w.lmMbPlayers.count() === 3));
            const stale = flow(6, 12), sa = stale.application;
            const oldP2 = sa.mbAddPlayer();
            sa.mbAddPlayer();
            stale.lmMbRemoveUnit(oldP2, 'removed');
            const oldSlots = J(sa.mbSlots), oldProfile = sa.selectedProfile;
            sa.selectProfile(5);
            check('stale P3 request after removal of P2 does not open or assign another player',
                stale.lmMbPlayers.count() === 1 && !sa._lmMbAskSlot &&
                J(sa.mbSlots) === oldSlots && sa.selectedProfile === oldProfile);
            const deliberate = sa.mbAddPlayer();
            check('deliberate Add after cancellation reuses P2', !!deliberate && deliberate.slotId === 2);
            const capped = flow(6, 12), ca = capped.application;
            ca.mbAddPlayer();
            ca.mbAddPlayer();
            capped.defaultmapsettings.multiboxAmount = 2;
            const cappedSlots = J(ca.mbSlots);
            ca.selectProfile(5);
            check('capacity reduction cancels pending P3 before profile assignment',
                capped.lmMbPlayers.count() === 2 && !ca._lmMbAskSlot && J(ca.mbSlots) === cappedSlots);
            const plainStale = flow(6, 2), psa = plainStale.application;
            const plainOldP2 = psa.mbAddPlayer();
            psa.mbAddPlayer();
            plainStale.lmMbRemoveUnit(plainOldP2, 'removed');
            plainStale.clicks['click.lmMbAsk'].call({ className: 'btn lm-mb-ask-plain' });
            check('stale Default look does not open P2 or carry a pending plain slot',
                plainStale.lmMbPlayers.count() === 1 && !psa._lmMbAskSlot && !psa._lmMbPlain);
            /* no profile free (two profiles for P1 / P2): the notice offers the default look or a new profile */
            const z = flow(6, 2), za = z.application;
            za.mbAddPlayer();
            const asked = za.mbAddPlayer();
            check('MB-UI Add Player, every profile in use: the notice offers a new profile and the default look, nothing opened (' + J(z.notes) + ')',
                asked === null && za._lmMbAskSlot === 3 && /mbAskNone:3/.test(z.notes[0]) && /lm-mb-ask-new/.test(z.notes[0]) && /lm-mb-ask-plain/.test(z.notes[0]) && typeof z.clicks['click.lmMbAsk'] === 'function');
            z.clicks['click.lmMbAsk'].call({ className: 'btn lm-mb-ask-plain' });
            const plain = z.lmMbPlayers.get(3);
            check('    ... "Default look": P3 opens without a profile (the default look), no other player\'s taken (' + J(za.mbSlots) + ')',
                !!plain && z.lmMbProfileIdx(plain) === -1 && J(za.mbSlots) === '[0,1]' && !za._lmMbAskSlot);
            za.setProfileCount = function () { vm.runInContext('profiles.push({ nick: "new", skinURL: "" });', z); };
            za.saveSettings = function () { };
            const knobs: string[] = [];
            za._lmSliderKnob = function (id: string) { knobs.push(id); };
            za.mbAddPlayer();
            z.clicks['click.lmMbAsk'].call({ className: 'btn lm-mb-ask-new' });
            const made = z.lmMbPlayers.get(4);
            check('    ... "New profile" for P4: the profile count one higher (its slider knob moved too), P4 gets the new profile and opens with it (' + J(za.mbSlots) + ')',
                z.defaultmapsettings.profileNumber === 3 && J(knobs) === '["profileNumber"]' && !!made && z.lmMbProfileIdx(made) === 2 && J(za.mbSlots) === '[0,1,null,2]');
        }
        /* the click tests below: P3 and P4 with profiles of their own */
        a.assignMbSlot(3, 2);
        a.assignMbSlot(4, 3);
        a.assignMbSlot(5, 4);
        a.assignMbSlot(6, 5);
        /* only P1 plays: ordinary profile clicks promote the chosen profile to P1 and shift P2..P6
         * in most-recent-selection order up to 6 */
        a.selectProfile(1);
        check('two players: the second profile clicked becomes P1 and shifts P2 (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[1,0,2,3,4,5]' && a.selectedProfile === 1 && a.selectedOldProfile === 0);
        a.selectProfile(7);
        check('    ... a new profile becomes P1 and shifts P2..P5, evicting the oldest P6 (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[7,1,0,2,3,4]' && a.selectedOldProfile === 1);
        a.selectProfile(2);
        check('    ... promoting an existing profile removes its earlier slot and shifts P1..P3 ahead of it, keeping P5 / P6 (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[2,7,1,0,3,4]');
    }
    /* MB-R10: one allocator (ensureMbSlots), lmMbProfileIdx only reads, no player plays another one's profile */
    {
        const spSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
        const blkOf = (t: string, start: string): string => {
            const i = t.indexOf(start);
            if (i < 0) throw new Error('not found: ' + start);
            for (let k = t.indexOf('{', i), d = 0; k < t.length; k++) {
                if (t[k] === '{') d++; else if (t[k] === '}' && !--d) return t.slice(i, k + 1);
            }
            throw new Error('unterminated: ' + start);
        };
        const idxs = (c: SlotsCtx): number[] => [1, 2, 3, 4, 5, 6].map((sl) => c.lmMbProfileIdx(sl === 1 ? c.legendmod : c.lmMbPlayers.get(sl)));
        const open = (c: SlotsCtx, k: number): void => {
            for (let i = 0; i < k; i++) {
                const r = c.lmMbPlayers.reserve();
                const u: SlotUnit = { number: r.slotId - 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} };
                c.lmMbPlayers.attach(u);
                c.spects.push(u);
            }
        };
        const unique = (v: number[]): boolean => v.every((p, i) => p < 0 || v.indexOf(p) === i);
        {
            /* the auditor's fixture: 6 profiles, the pair 2 / 3, nothing assigned yet, P3..P6 open */
            const c = mk(6, 6), a = c.application;
            c.legendmod = {};
            a.selectedProfile = 2;
            a.selectedOldProfile = 3;
            a.mbSlots = [];
            open(c, 5);
            const v = idxs(c);
            check('MB-R10: nothing assigned, P3..P6 open: no two players read the same profile (' + J(v) + ')', unique(v) && v[0] === 2 && v[1] === 3);
            a.ensureMbSlots();
            check('    ... ensureMbSlots gives each its own, the first free: P3 0, P4 1, P5 4, P6 5 (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,0,1,4,5]' && J(a.mbSlots) === '[2,3,0,1,4,5]');
        }
        {
            /* Add Player (spect.js addBox, also under mbAddPlayer / mbEnable): the new slot gets its profile before it can spawn */
            const c = mk(6, 6) as SlotsCtx & { addBox(): SlotUnit | null }, a = c.application;
            c.legendmod = {};
            vm.runInContext('class Spect { constructor(o) { this.player = o.player; this.slotId = o.slotId; this.slotEpoch = o.slotEpoch; this.number = o.slotId - 1; this.socket = {}; } closeConnection() { } }\n' +
                blkOf(spSrc, 'function addBox() {'), c);
            a.selectedProfile = 2;
            a.selectedOldProfile = 3;
            a.mbSlots = [];
            const got: Array<number | string> = [];
            for (let i = 0; i < 5; i++) { const u = c.addBox(); got.push(u ? c.lmMbProfileIdx(u) : 'none'); }
            check('MB-R10: addBox: every new player has its own profile, the first free (P2..P6 ' + J(got) + ')', J(got) === '[3,0,1,4,5]' && J(a.mbSlots) === '[2,3,0,1,4,5]');
        }
        {
            /* an explicit profile (P4 2) and no free one left (3 profiles): P3 is unassigned, never P4's */
            const c = mk(2, 3), a = c.application;
            c.legendmod = {};
            open(c, 3);
            a.mbSlots = [0, 1, null, 2];
            check('MB-R10: P1 0, P2 1, P4 2 (explicit), no profile left: P3 unassigned, not a copy of P4\'s (' + J(idxs(c).slice(0, 4)) + ')', J(idxs(c).slice(0, 4)) === '[0,1,-1,2]');
            a.ensureMbSlots();
            check('    ... ensureMbSlots: still none for P3, P4 keeps 2 (' + J(a.mbSlots) + ')', J(idxs(c).slice(0, 4)) === '[0,1,-1,2]' && J(a.mbSlots) === '[0,1,null,2]');
            a.mbSlots = [0, 1, 1, 1];
            check('    ... a profile two later slots hold: the first of them plays it, the other none', J(idxs(c).slice(0, 4)) === '[0,1,-1,-1]');
            a.mbSlots = [];
            a.selectedOldProfile = 0;
            check('    ... nothing assigned and the pair one profile: P2 none (not P1\'s)', c.lmMbProfileIdx(c.lmMbPlayers.get(2)) === -1);
        }
        {
            /* MB-R10 (round 5): the read is strict: only a whole index of an existing profile counts, any
             * other entry is unassigned (-1, the default look), never passed on as an index */
            const c = mk(6, 6), a = c.application;
            c.legendmod = {};
            open(c, 5);
            a.selectedProfile = 2;
            a.selectedOldProfile = 3;
            a.mbSlots = [2, 3, null, null, null, null];
            check('MB-R10 strict: [2,3,null x4] before the allocator: P3..P6 unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,-1,-1,-1,-1]');
            a.ensureMbSlots();
            check('    ... ensureMbSlots then gives them 0, 1, 4, 5 (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,0,1,4,5]');
            a.mbSlots = [2, 3, 99, 2.5, '5' as unknown as number, 5];
            check('MB-R10 strict: [2,3,99,2.5,"5",5] with six profiles: [2,3,-1,-1,-1,5] (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,-1,-1,-1,5]');
            a.mbSlots = [0, NaN, Infinity, -1, 1.5, 6];
            check('MB-R10 strict: NaN, Infinity, negative, fraction, one past the last profile: unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[0,-1,-1,-1,-1,-1]');
            a.mbSlots = [NaN, 1];
            a.selectedProfile = 0;
            check('MB-R10 strict: an invalid P1 entry: P1 unassigned, P2 keeps its own (' + J(idxs(c).slice(0, 2)) + ')', J(idxs(c).slice(0, 2)) === '[-1,1]');
            a.mbSlots = [];
            a.selectedProfile = 99;
            a.selectedOldProfile = 1;
            check('MB-R10 strict: nothing assigned, a selected profile beyond the list: P1 unassigned, P2 the second selected (' + J(idxs(c).slice(0, 2)) + ')', J(idxs(c).slice(0, 2)) === '[-1,1]');
            a.selectedProfile = 0;
            a.mbSlots = [0, 1, 2, 3, 4, 5];
            vm.runInContext('profiles.length = 4;', c);
            check('MB-R10 strict: the profile list cut to 4: P5 / P6 unassigned until the allocator runs (' + J(idxs(c)) + ')', J(idxs(c)) === '[0,1,2,3,-1,-1]');
            vm.runInContext('profiles.length = 0;', c);
            check('MB-R10 strict: no profile at all: every player unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[-1,-1,-1,-1,-1,-1]');
            vm.runInContext('for (var i = 0; i < 6; i++) profiles.push({ nick: "p" + i, skinURL: "s" + i });', c);
            check('MB-R10 strict: a Full Map tile / spectator (player false) plays no profile', c.lmMbProfileIdx({ player: false, number: 30 }) === -1);
            check('MB-R10 strict: a slot past 6 or not whole plays none', c.lmMbProfileIdx({ player: true, slotId: 7 }) === -1 && c.lmMbProfileIdx({ player: true, slotId: 2.5 }) === -1);
            check('MB-R10 strict: an assigned slot not open yet (the UI asks by slot, no registry) reads its profile', c.lmMbProfileIdx({ slotId: 4 }) === 3);
            const app0 = c.application;
            (c as unknown as { application: SlotsApp | null }).application = null;
            check('MB-R10 strict: no application yet: P1 the first profile, a unit none', c.lmMbProfileIdx(c.legendmod) === 0 && c.lmMbProfileIdx({ slotId: 2 }) === -1);
            c.application = app0;
        }
        {
            /* the maximum lowered (6 -> 4) with P5 / P6 open, then the profile count cut their profiles away */
            const c = mk(6, 14), a = c.application;
            c.legendmod = {};
            a.ensureMbSlots();
            open(c, 5);
            a.mbSlots = [0, 1, 2, 3, 11, 12];
            c.defaultmapsettings.multiboxAmount = 4;
            c.defaultmapsettings.profileNumber = 10;
            a.setProfileCount();
            check('MB-R10: maximum 4, the profile count 14 -> 10: P5 / P6 (open above the maximum) get a free profile each (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[0,1,2,3,4,5]' && J(idxs(c)) === '[0,1,2,3,4,5]');
            c.lmMbPlayers.slots[6] = null;
            c.lmMbPlayers._rebuild();
            a.mbSlots = [0, 1, 2, 3, 4];
            a.ensureMbSlots();
            check('    ... a slot above the maximum that is not open gets none', J(a.mbSlots) === '[0,1,2,3,4]');
        }
        {
            /* MB-01/02, the owner's example (profiles A..F = 0..5): P2 = A and P4 = B chosen, the others
             * automatic. ensureMbSlots in three passes: the chosen ones first (P1 / P2 the selected pair,
             * P3 on what they were given), then what a slot had, then the first free profile for the rest;
             * an automatic slot never takes a profile a later slot was given */
            const c = mk(6, 6), a = c.application;
            c.legendmod = {};
            open(c, 5);
            a.selectedProfile = 2;
            a.selectedOldProfile = 0;
            a.mbSlots = [2, 0, null, 1, null, null];
            a.ensureMbSlots();
            check('MB-01: P2 = A, P4 = B chosen, the rest automatic: P1 C, P2 A, P3 D, P4 B, P5 E, P6 F, no two alike (' + J(a.mbSlots) + ')',
                J(a.mbSlots) === '[2,0,3,1,4,5]' && J(idxs(c)) === '[2,0,3,1,4,5]' && unique(idxs(c)));
            const kept = J(a.mbSlots);
            a.ensureMbSlots();
            check('    ... run again with nothing changed: no slot moves', J(a.mbSlots) === kept);
            /* the same choices made with the keys / clicks (assignMbSlot) from the start */
            const c2 = mk(6, 6), a2 = c2.application;
            c2.legendmod = {};
            a2.ensureMbSlots();
            open(c2, 5);
            a2.assignMbSlot(2, 0);
            a2.assignMbSlot(4, 1);
            const v2 = idxs(c2);
            check('    ... chosen with assignMbSlot: P2 A, P4 B, every player its own profile (' + J(a2.mbSlots) + ')',
                a2.mbSlots[1] === 0 && a2.mbSlots[3] === 1 && J(v2) === J(a2.mbSlots) && unique(v2) && v2.every((p) => p >= 0));
            /* fewer profiles (4) than players: the chosen ones kept, the rest the free ones, then none (never a copy) */
            const c3 = mk(6, 4), a3 = c3.application;
            c3.legendmod = {};
            open(c3, 5);
            a3.selectedProfile = 2;
            a3.selectedOldProfile = 0;
            a3.mbSlots = [2, 0, null, 1, null, null];
            a3.ensureMbSlots();
            check('    ... 4 profiles for 6 players: P1 C, P2 A, P3 D, P4 B, P5 / P6 unassigned, not a shared profile (' + J(idxs(c3)) + ')',
                J(idxs(c3)) === '[2,0,3,1,-1,-1]' && unique(idxs(c3)));
            /* MB-02: the allocator runs on a choice, a slot or the profile list changing, never per frame:
             * no frame-time code (renderers, the frame's hide step, the camera / HUD, the profile reader) calls it */
            const eng = path.join(root, 'LMexpress', 'engine', 'core');
            const frameFiles = fs.readdirSync(path.join(eng, 'render')).map((f) => path.join(eng, 'render', f))
                .concat(['mb-feed-match.js', 'mb-looks.js', 'mb-twins.js', 'mb-observations.js', 'mb-motion-conf.js', 'mb-food-store.js', 'mb-food-frame.js', 'mb-food-dedup.js', 'mb-camera-hud.js', 'mb-ghosts.js'].map((f) => path.join(eng, 'multibox', f)));
            const callers = frameFiles.filter((f) => /\.js$/.test(f) && fs.readFileSync(f, 'utf8').indexOf('ensureMbSlots(') >= 0);
            const reader = mainAst.span('lmMbProfileIdx', 'window.lmMbProfileIdx');
            check('MB-02: no frame-time code calls ensureMbSlots, lmMbProfileIdx only reads (' + callers.map((f) => path.basename(f)).join() + ')',
                callers.length === 0 && reader.length > 0 && reader.indexOf('ensureMbSlots') < 0 && !/mbSlots\s*=[^=]/.test(reader));
        }
        {
            /* MB-01: a unit in play whose profile the allocator changes (ensureMbSlots, setProfileCount)
             * gets its look again through its own refresh (Spect._lmRefreshProfileSkin); one whose
             * profile stays is not touched */
            const units = (c: SlotsCtx, k: number): SlotUnit[] => {
                const out: SlotUnit[] = [];
                for (let i = 0; i < k; i++) {
                    const r = c.lmMbPlayers.reserve();
                    const u: SlotUnit = {
                        number: r.slotId - 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {}, n: 0, at: null,
                        _lmRefreshProfileSkin() { this.n!++; this.at = c.lmMbProfileIdx(this); }
                    };
                    c.lmMbPlayers.attach(u);
                    c.spects.push(u);
                    out.push(u);
                }
                return out;
            };
            const c = mk(6, 12), a = c.application;
            c.legendmod = {};
            const [p2, p3, p4] = units(c, 3);
            a.mbSlots = [0, 1, null, 3];
            a.ensureMbSlots();
            check('MB-01: ensureMbSlots gives a playing P3 a profile: P3 shows it at once (refreshed with ' + p3.at + '), P2 / P4 (unchanged) not refreshed (' + J([p2.n, p3.n, p4.n]) + ')',
                a.mbSlots[2] === 2 && p3.n! >= 1 && p3.at === 2 && p2.n === 0 && p4.n === 0);
            p2.n = p3.n = p4.n = 0;
            a.ensureMbSlots();
            check('    ... run again, nothing changed: nobody refreshed', p2.n === 0 && p3.n === 0 && p4.n === 0);
            const c2 = mk(6, 14), a2 = c2.application;
            c2.legendmod = {};
            a2.ensureMbSlots();
            const [q2, q3, q4] = units(c2, 3);
            a2.mbSlots = [0, 1, 12, 3];
            c2.defaultmapsettings.profileNumber = 10;
            a2.setProfileCount();
            check('    ... the profile count cut P3\'s profile (12) away: P3 refreshed with its new one (' + q3.at + '), P2 / P4 kept theirs, not refreshed (' + J([q2.n, q3.n, q4.n]) + ')',
                a2.mbSlots[2]! < 10 && q3.n! >= 1 && q3.at === a2.mbSlots[2] && q2.n === 0 && q4.n === 0);
            /* P1 too: a playing P1 whose profile the cut moves (12 -> 0) shows its new profile now
             * (application._lmRefreshP1ProfileSkin); a dead P1 (no cells) or an unchanged one is not touched */
            const c3 = mk(6, 14), a3 = c3.application;
            c3.legendmod = { playerCells: [{ skin: '' }] };
            a3.selectedProfile = 12;
            a3.selectedOldProfile = 1;
            a3.ensureMbSlots();
            let n1 = 0;
            a3._lmRefreshP1ProfileSkin = function () { n1++; };
            c3.defaultmapsettings.profileNumber = 10;
            a3.setProfileCount();
            check('    ... the cut moved a playing P1 off profile 12: P1 refreshed (' + n1 + ', now ' + a3.selectedProfile + ')', a3.selectedProfile < 10 && n1 >= 1);
            n1 = 0;
            a3.ensureMbSlots();
            check('    ... run again, P1 unchanged: not refreshed', n1 === 0);
            c3.legendmod.playerCells = [];
            a3.selectedProfile = 3;
            n1 = 0;
            a3.ensureMbSlots();
            check('    ... P1 without cells (dead): its profile changes, nothing to refresh', n1 === 0);
        }
        /* Ordinary clicks and prev / next keys promote to P1 and shift P2..P6 regardless of focus,
         * leaving activeSlot unchanged; prev / next navigate relative to P1 */
        for (const k of [1, 2]) {
            const c = mk(6, 12), a = c.application;
            c.legendmod = {};
            a.ensureMbSlots();
            open(c, k);
            c.lmSetMbUnit(1);
            a.nextProfile();
            const afterKey = J(a.mbSlots), focusKey = c.lmMbPlayers.activeSlot;
            a.selectProfile(7);
            const afterClick = J(a.mbSlots), focusClick = c.lmMbPlayers.activeSlot;
            a.prevProfile();
            const afterPrev = J(a.mbSlots), focusPrev = c.lmMbPlayers.activeSlot;
            check('ordinary selection: ' + (k + 1) + ' players, P2 controlled: next, click and prev promote P1 and shift P2..P6 while focus stays P2 (' + afterKey + ' ' + afterClick + ' ' + afterPrev + ')',
                afterKey === (k === 1 ? '[1,0]' : '[1,0,2]') && afterClick === (k === 1 ? '[7,1,0]' : '[7,1,0,2]') && afterPrev === (k === 1 ? '[6,7,1,0]' : '[6,7,1,0,2]') &&
                a.selectedProfile === 6 && focusKey === 2 && focusClick === 2 && focusPrev === 2);
            c.lmSetMbUnit(0);
            a.nextProfile();
            check('    ... P1 controlled: next key promotes P1 and keeps focus P1 (' + J(a.mbSlots) + ')',
                J(a.mbSlots) === (k === 1 ? '[7,6,1,0]' : '[7,6,1,0,2]') && a.selectedProfile === 7 && c.lmMbPlayers.activeSlot === 1);
        }
        {
            const c = mk(6, 12), a = c.application;
            a.ensureMbSlots();
            vm.runInContext('lmMbPlayers = null;', c);
            let ok = true;
            try { a.selectProfile(3); a.nextProfile(); } catch (_e) { ok = false; }
            check('ordinary selection: no player registry: a click and the keys still promote P1 (' + J(a.mbSlots) + ')', ok && a.selectedProfile === 4 && J(a.mbSlots) === '[4,3,0,1]');
        }
        {
            /* delayed colorpicker save: clicking another profile before the 250 ms timer fires saves
             * outgoing edits once on the outgoing P1 and cancels the timer so stale DOM values never leak */
            const c = mk(4, 6), a = c.application;
            const fields: Record<string, string> = { '#nick': 'NewNick', '#clantag': 'TAG', '#skin': 'newSkin', '#color': '#abcdef' };
            const pending: Array<{ id: number; fn: () => void; cancelled: boolean }> = [];
            let cleared = 0;
            c.document = {};
            c.$ = (sel: unknown) => {
                if (sel === c.document) return { on(this: unknown, ev: string, _sub: string, cb: () => void) { if (ev === 'changeColor.colorpicker') c._colorCb = cb; return this; } };
                return { length: 1, val: (v?: string) => (v !== undefined ? (fields[String(sel)] = v) : fields[String(sel)]) };
            };
            c.setTimeout = (fn: () => void) => { const id = pending.length + 1; pending.push({ id, fn, cancelled: false }); return id; };
            c.clearTimeout = (id: number) => { const t = pending.find((x) => x.id === id); if (t) { t.cancelled = true; cleared++; } };
            a.checkSkinURL = (u: string) => u;
            a.saveProfileFields = vm.runInContext('({' + blk('        saveProfileFields(stageOnly) {') + '}).saveProfileFields', c) as SlotsApp['saveProfileFields'];
            const pickerSrc = mainAst.span('/application/setUI/app._lmProfColorT', "$(document).on('change')");
            vm.runInContext('(function (app) {\n' + pickerSrc + '\n})(application);', c);
            a.ensureMbSlots();
            c._colorCb!();
            const armedId = a._lmProfColorT;
            let calls = 0;
            const origSaveFields = a.saveProfileFields;
            a.saveProfileFields = function (this: SlotsApp) { calls++; return origSaveFields.apply(this, arguments as unknown as [boolean?]); };
            a.selectProfile(2);
            pending.forEach((t) => { if (!t.cancelled) t.fn(); });
            check('delayed colorpicker save: promoting P1 saves outgoing edits onto old P1 once and cancels pending timer',
                calls === 1 && cleared >= 1 && !!armedId && !a._lmProfColorT && c.profiles[0].color === '#abcdef' && c.profiles[0].nick === 'NewNick' &&
                c.profiles[2].color === undefined && a.selectedProfile === 2, J([calls, cleared, a._lmProfColorT, c.profiles[0], c.profiles[2]]));
        }
        {
            /* MB-R06: P1 given a profile without a skin: its cells keep their own skin lookup (not '' with the guard) */
            const c = mk(6, 12), a = c.application;
            a.ensureMbSlots();
            const cell: { skin: string; _lmProfileSkin?: boolean } = { skin: 'srv' };
            c.legendmod = { playerCells: [cell] };
            c.profiles[5].skinURL = '';
            a.assignMbSlot(1, 4);
            const withSkin = [cell.skin, cell._lmProfileSkin];
            a.assignMbSlot(1, 5);
            check('MB-R06: P1 to a profile with a skin: its cells show it; then to one without: the skin they had, no profile guard (' + J([withSkin, cell.skin, cell._lmProfileSkin]) + ')',
                J(withSkin) === '["s4",true]' && cell.skin === 'srv' && !cell._lmProfileSkin);
        }
        {
            /* MB-R02: P1 and P2 play one nick and P1's profile has no skin: P1's cells (their nick's lookup,
             * the real application.customSkinKey every renderer asks) never show P2's custom or video skin;
             * P2's cells keep it (it is their own URL). P1 swapped mid-life from that skin's profile to the
             * skinless one (assignMbSlot): the skin P1 spawned with stayed under the nick (onPlayerSpawn
             * caches it there), so P1 showed the profile P2 now plays until it died; a unit socket's login
             * answer (spect.js case 103) wrote it there again. The owned vanilla skin (the normal account
             * skin lookup) stays. */
            const skinM = ['        customSkinKey(nick, color, skinKey, nameOnly, own) {', '        _lmSkinAt(key, custom, vanilla) {', '        _lmSkinKeys(nick, color, hexColor) {',
                '        _lmSkinCacheKey(skinUrl) {', '        cacheCustomSkin(nick, color, skinUrl, vanilla) {', '        _lmSkinSet(key, url, vanilla) {', '        clearOwnCustomSkin(nick, color) {'].map(blk).join(',\n');
            const clan = /\nvar _RE_CLAN_TAG = [^\n]*/.exec(src);
            const sps = _lmReadSource('ogario/spect.js').replace(/\r\n/g, '\n'), c103 = sps.indexOf('            case 103:'), c104 = sps.indexOf('            case 114:', c103); /* the case after 103 */
            /* onPlayerSpawn's re-register of the skins, 200 ms after the spawn (its setTimeout) */
            const rgA = src.indexOf('            // Force re-register skins for main player'), rgB = src.indexOf('}, 200);', rgA);
            if (!clan || c103 < 0 || c104 < 0 || rgA < 0 || rgB < 0) check('MB-R02: skin lookup, spect.js case 103 and the spawn re-register found', false);
            else for (const X of ['https://skins.test/p2.png', 'https://skins.test/p2.mp4']) {
                const kind = /mp4$/.test(X) ? 'video' : 'custom';
                const scene = (p1Skin: string, p2Skin: string) => {
                    const sc = mk(6, 12), sa = sc.application;
                    vm.runInContext(clan[0] + '\nvar LM = { gameMode: ":ffa" }; Object.assign(defaultmapsettings, { customSkins: true, vanillaSkins: false, ownVanillaSkin: true, videoSkins: true });\n' +
                        'var ogario = { play: true, playerColor: "#ff0000" }, ogarcopythelb = {}; function lmSpectTrace() { }\n' +
                        'Object.assign(application, {' + skinM + ',\n customSkinsMap: Object.create(null), customSkinsCache: {}, teamSkinUrl() { return null; }, checkSkinURL(u) { return u; },\n' +
                        ' loadSkin(cache, u) { cache[u] = { url: u }; } });\n' +
                        'function lmUnitSocket103() { switch (103) {\n' + sps.slice(c103, c104) + '} }\n' +
                        'var lmTimers = []; function setTimeout(f) { lmTimers.push(f); return lmTimers.length; }\n' +
                        'var core = { regs: [], registerSkin(n, a, u) { this.regs.push(n + "=" + u); } };\n' +
                        'function lmSpawnReRegister() { (function () {\n' + src.slice(rgA, rgB + 8) + '\n}).call(application); }', sc);
                    sc.profiles[0] = { nick: 'Same', color: '#ff0000', skinURL: p1Skin };
                    sc.profiles[1] = { nick: 'Same', color: '#00ff00', skinURL: p2Skin };
                    sa.ensureMbSlots();
                    /* P1 spawns with profile 0 (onPlayerSpawn: its skin under its nick; none: the nick's own skins cleared) */
                    sc.ogarcopythelb = { nick: 'Same', skinURL: p1Skin };
                    if (p1Skin) sa.cacheCustomSkin('Same', '#ff0000', p1Skin); else sa.clearOwnCustomSkin('Same', '#ff0000');
                    const p1 = { targetNick: 'Same', color: '#ff0000', skin: '' };
                    sc.legendmod = { playerCells: [p1] };
                    return {
                        c: sc, a: sa, p1,
                        key: (cell: { targetNick: string; color: string; skin: string }) => sa.customSkinKey(cell.targetNick, cell.color, cell.skin, false, true)
                    };
                };
                {
                    const t = scene('', X), p2 = { targetNick: 'Same', color: '#00ff00', skin: X, _lmProfileSkin: true };
                    t.c.UserVanillaSkin = 'https://vanilla.test/own';
                    t.a._lmSkinSet('Same', 'https://vanilla.test/own?', true);
                    t.a._lmRefreshP1ProfileSkin();
                    t.c.lmUnitSocket103();
                    check('MB-R02 (' + kind + '): P1 skinless, P2 with a ' + kind + ' skin, one nick: P1 shows its own vanilla skin, P2 its skin (' + J([t.key(t.p1), t.key(p2)]) + ')',
                        t.key(t.p1) === 'https://vanilla.test/own?' && t.key(p2) === X);
                    delete t.a.customSkinsMap.Same;
                    check('    ... no vanilla skin either: P1 none (' + t.key(t.p1) + ')', t.key(t.p1) === null);
                }
                {
                    const t = scene(X, '');
                    t.a.assignMbSlot(2, 0);
                    const p2 = { targetNick: 'Same', color: '#00ff00', skin: X, _lmProfileSkin: true };
                    const afterSwap = t.key(t.p1);
                    t.c.lmUnitSocket103();
                    check('MB-R02 (' + kind + '): playing P1 gives its skin profile to P2 and takes the skinless one: P1 no longer shows the ' + kind + ' skin P2 now plays, also after a unit socket\'s login (' +
                        J([t.a.mbSlots.slice(0, 2), afterSwap, t.key(t.p1), t.key(p2)]) + ')',
                        J(t.a.mbSlots.slice(0, 2)) === '[1,0]' && afterSwap === null && t.key(t.p1) === null && t.key(p2) === X);
                }
                {
                    /* the swap within 200 ms of P1's spawn: the spawn's re-register runs after it */
                    const t = scene(X, '');
                    t.c.lmSpawnReRegister();
                    t.a.assignMbSlot(2, 0);
                    const p2 = { targetNick: 'Same', color: '#00ff00', skin: X, _lmProfileSkin: true };
                    t.c.lmTimers.splice(0).forEach((f) => f());
                    check('MB-R02 (' + kind + '): P1 swaps its skin profile to P2 within 200 ms of its spawn: the spawn\'s re-register does not put the ' + kind + ' skin back under P1\'s nick (' +
                        J([t.key(t.p1), t.key(p2), t.c.core.regs]) + ')', t.key(t.p1) === null && t.key(p2) === X && t.c.core.regs.length === 0);
                    const k = scene(X, '');
                    k.c.lmSpawnReRegister();
                    k.a.customSkinsMap = Object.create(null) as Record<string, unknown>;
                    k.c.lmTimers.splice(0).forEach((f) => f());
                    check('    ... no swap: the re-register caches and registers P1\'s skin under its nick as before (' + J([k.key(k.p1), k.c.core.regs.length]) + ')',
                        k.key(k.p1) === X && k.c.core.regs.length >= 1 && k.c.core.regs.every((r) => r === 'Same=' + X));
                }
            }
        }
    }
    {
        const c = mk(4, 12), a = c.application, reg = c.lmMbPlayers;
        a.ensureMbSlots();
        const mkUnit = (ctxObj: SlotsCtx, n: number): SlotUnit => {
            const r = ctxObj.lmMbPlayers.reserve();
            const u: SlotUnit = { number: n, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} };
            ctxObj.lmMbPlayers.attach(u);
            ctxObj.spects.push(u);
            return u;
        };
        const u2 = mkUnit(c, 1), u3 = mkUnit(c, 16);
        c.lmSetMbUnit(16);
        a.selectProfile(9);
        check('an optional player (P3) open and controlled: ordinary click promotes 9 to P1 and shifts [0,1] -> [9,0,1] while focus stays P3 (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[9,0,1]' &&
            a.selectedProfile === 9 && a.selectedOldProfile === 0 && reg.activeSlot === 3 && c.lmMbProfileIdx(u2) === 0 && c.lmMbProfileIdx(u3) === 1);
        c.lmSetMbUnit(0);
        a.selectProfile(8);
        check('    ... P1 controlled: 8 promotes to P1 and shifts prior slots (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[8,9,0,1]' && a.selectedProfile === 8 && a.selectedOldProfile === 9 && reg.activeSlot === 1);
        /* Separate profile-count shrink fixture: P3 holds out-of-range profile 11 before 12 -> 10 shrink */
        const c2 = mk(4, 12), a2 = c2.application;
        mkUnit(c2, 1);
        const u3b = mkUnit(c2, 16);
        a2.mbSlots = [0, 1, 11, 4];
        a2.selectedProfile = 0;
        a2.selectedOldProfile = 1;
        a2.ensureMbSlots();
        c2.defaultmapsettings.profileNumber = 10;
        a2.setProfileCount();
        check('the profile count cut (12 -> 10, profile 11 gone): P1 / P2 keep selection, P3 (11 gone) gets a free one, P4 keeps 4 (' + J(a2.mbSlots) + ')',
            a2.mbSlots[0] === 0 && a2.mbSlots[1] === 1 && a2.mbSlots[2]! < 10 && [0, 1, 4].indexOf(a2.mbSlots[2]!) === -1 && a2.mbSlots[3] === 4 && c2.lmMbProfileIdx(u3b) === a2.mbSlots[2]);
    }
    /* MB-03 asynchronous skin assignment, with the real assignMbSlot / lmMbRemoveUnit and spect.js
     * lmPreloadUnitSkin / _lmAdoptOwn / _lmRefreshProfileSkin / handleSendNick / _lmSpawn /
     * _lmArmAutoResp (downloads finished by hand, in any order; timers run by hand): a skin download
     * is published under its link (customSkinsCache) and never applied to a player, the own cells
     * carry the link of the profile their slot has now. So a download that finishes late, or one of a
     * removed player, changes no player's skin, and a delayed spawn of a removed unit or of a slot
     * given to another unit (slotEpoch, connectionGeneration, lmMbPlayers.isCurrent) sends nothing. */
    {
        const spSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
        const spBlk = (start: string): string => {
            const i = spSrc.indexOf(start);
            if (i < 0) throw new Error('not found in spect.js: ' + start);
            for (let k = spSrc.indexOf('{', i), d = 0; k < spSrc.length; k++) {
                if (spSrc[k] === '{') d++; else if (spSrc[k] === '}' && !--d) return spSrc.slice(i, k + 1);
            }
            throw new Error('unterminated in spect.js: ' + start);
        };
        const fns = ['function lmUnitProfileIdx(spect) {', 'function loadMultiCellSkin(spect) {', 'function lmPreloadUnitSkin(url) {'].map(spBlk).join('\n');
        {
            /* an older core without lmMbProfileIdx: a slot of no profile (null) is -1, the unassigned value
             * (ids.d.ts), not null; an assigned slot its profile, a unit past the slots the selected profile */
            const oc = { application: { mbSlots: [0, null, 4], selectedOldProfile: 3 } };
            vm.createContext(oc);
            const f = vm.runInContext('(function () { var lmMbProfileIdx; ' + spBlk('function lmUnitProfileIdx(spect) {') + '\nreturn lmUnitProfileIdx; })()', oc) as (sp: { number: number }) => number;
            const got = [f({ number: 0 }), f({ number: 1 }), f({ number: 2 }), f({ number: 5 })];
            check('MB-03: lmUnitProfileIdx on an older core: an empty slot gives -1 (unassigned), others their profile (' + J(got) + ')', J(got) === J([0, -1, 4, 3]));
        }
        const ms = ['_lmAdoptOwn(cell) {', '_lmClearElStartupTimer() {', '_lmRefreshProfileSkin() {', 'handleSendNick() {', '_lmElInitialPending(now) {', '_lmSpawnReady() {', '_lmSpawnOk(kind) {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {', '_lmSelectionObsolete() {', '_lmCancelSelectionResp() {',
            '_lmRecovered() {', '_lmArmAutoResp(delay, kind) {', '_lmCancelAutoResp() {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmPendBound() {',
            /* class members (4 spaces) and the members unit-own.js merges into Spect.prototype (8 spaces) */
            '_lmUnitSync(why) {', '_lmFocusTo(target, why) {'].map((m) => spBlk((spSrc.indexOf('\n    ' + m) >= 0 ? '\n    ' : '\n        ') + m).slice(1)).join('\n');
        const consts = ['LM_MB_SPAWN_GAP_MS', 'LM_MB_AUTORESP_FALLBACK_MS'].map((n) => (spSrc.match(new RegExp('^var ' + n + ' = .*;$', 'm')) || [''])[0]).join('\n');
        interface AsynUnit extends SlotUnit {
            _lmHasSpawned?: boolean;
            _own: Array<{ skin: string; _lmProfileSkin?: boolean }>;
            nicks: string[];
            _lmAdoptOwn(c: { id: number; spectator: number; _lmGen?: number | undefined; color: string; skin: string; _lmProfileSkin?: boolean | undefined }): void;
            _lmArmAutoResp(d: number): boolean;
        }
        const c = mk(6, 12) as SlotsCtx & {
            Unit: new (n: number) => AsynUnit;
            lmPreloadUnitSkin(u: string): void;
            mbAutoRespawn?: boolean;
            defaultmapsettings: SlotsCtx['defaultmapsettings'] & { mbAutoRespawn?: boolean };
        };
        const a = c.application, reg = c.lmMbPlayers as SlotsCtx['lmMbPlayers'] & { release(id: number, ep: number): void };
        const pend: string[] = [], timers: Array<() => void> = [];
        a.ensureMbSlots();
        c.console = Object.assign({}, console, { log() { } });
        c.legendmod = { gameMode: ':ffa', playerCellsMulti: [] } as unknown as SlotsCtx['legendmod'];
        c.defaultmapsettings.mbAutoRespawn = true;
        c.setTimeout = (fn: () => void) => { timers.push(fn); return timers.length; };
        c.clearTimeout = () => { };
        a.customSkinsCache = {};
        (a as unknown as { loadSkin(cache: Record<string, unknown>, url: string): void }).loadSkin = (_cache, url) => { if (pend.indexOf(url) < 0) pend.push(url); };
        const done = (url: string): void => { pend.splice(pend.indexOf(url), 1); a.customSkinsCache[url] = { src: url }; };
        vm.runInContext(consts + '\n' + fns + '\nfunction lmSpectIdx() { return { push: function (arr, x) { arr.push(x); } }; }\n' +
            'var _lmGenSeq = 0;\nvar Unit = class { constructor(n) { var r = lmMbPlayers.reserve(); this.player = true; this.number = n; this.slotId = r.slotId; this.slotEpoch = r.slotEpoch;\n' +
            ' this.connectionGeneration = ++_lmGenSeq; this.socket = {}; this.connectionOpened = true; this.integrity = false; this.active = null; this._own = []; this.nicks = [];\n' +
            ' lmMbPlayers.attach(this); spects.push(this); }\n' +
            ' getOwnPlayerCells() { return this._own; } _lmOwnsId() { return true; } sendCursor() { } isSocketOpen() { return !!this.socket; }\n' +
            ' sendNick(n) { this.nicks.push(n); return true; }\n' +
            ' closeConnection() { this.closedByUser = true; this.connectionGeneration = ++_lmGenSeq; this.socket = null; }\n' + ms + ' };\nwindow.Unit = Unit;', c);
        const cellOf = (u: AsynUnit, id: number) => ({ id, spectator: u.number, _lmGen: u.connectionGeneration, color: '#ff0000', skin: 'srv' as string, _lmProfileSkin: false as boolean | undefined });
        {
            /* A then B: the profile changed twice while the unit plays, B's skin comes first, A's last */
            const p2 = new c.Unit(1), cell = cellOf(p2, 1);
            p2._lmAdoptOwn(cell);
            a.assignMbSlot(2, 7);
            a.assignMbSlot(2, 8);
            const both = pend.indexOf('s7') >= 0 && pend.indexOf('s8') >= 0;
            done('s8');
            done('s7');
            check('MB-03: P2 given profile A then B while it plays, B\'s skin loaded first and A\'s last: P2 shows B (' + J([cell.skin, c.lmMbProfileIdx(p2)]) + ')',
                both && cell.skin === 's8' && cell._lmProfileSkin === true && c.lmMbProfileIdx(p2) === 8 && p2._own.every((x) => x.skin === 's8'));
            /* P2 removed while its skin loads, a new P2 in the same slot with another profile */
            a.assignMbSlot(2, 9);
            const oldEpoch = p2.slotEpoch;
            c.lmMbRemoveUnit(p2, 'removed');
            a.assignMbSlot(2, 10);
            const q2 = new c.Unit(2), qc = cellOf(q2, 2);
            q2._lmAdoptOwn(qc);
            const fresh = q2.slotId === 2 && q2.slotEpoch !== oldEpoch && reg.get(2) === q2 && pend.indexOf('s9') >= 0;
            done('s10');
            done('s9');
            check('MB-03: P2 removed while its skin loads, a new P2 (new slotEpoch) with another profile: the old download finishes last and the new P2 shows its own (' + J([qc.skin, cell.skin]) + ')',
                fresh && qc.skin === 's10' && c.lmMbProfileIdx(q2) === 10 && q2._own.length === 1 && cell.skin === 's9');
        }
        {
            /* delayed spawn: P3 dies, its auto-respawn armed; P3 removed (its timer runs anyway, a late
             * callback), a new P3 in the slot. Then P4 dies, its timer armed, and its slot given to a new
             * unit while the old object still has its socket */
            const p3 = new c.Unit(5);
            p3._lmAdoptOwn(cellOf(p3, 3));
            p3.active = false;
            p3._own.length = 0;
            p3._lmHasSpawned = true;
            const t0 = timers.length, armed = p3._lmArmAutoResp(0) === true && timers.length === t0 + 1;
            c.lmMbRemoveUnit(p3, 'removed');
            const n3 = new c.Unit(6);
            n3.active = false;
            n3._lmHasSpawned = true;
            timers.slice(t0).forEach((fn) => fn());
            const p4 = new c.Unit(7);
            p4._lmAdoptOwn(cellOf(p4, 4));
            p4.active = false;
            p4._own.length = 0;
            p4._lmHasSpawned = true;
            const t1 = timers.length, armed4 = p4._lmArmAutoResp(0) === true;
            reg.release(p4.slotId, p4.slotEpoch);
            const n4 = new c.Unit(8);
            n4.active = false;
            timers.slice(t1).forEach((fn) => fn());
            check('MB-03: a delayed auto-respawn after its slot was recreated (unit removed / slot given to a new unit): nothing sent by the old unit, the new one not spawned by it (' +
                J([p3.nicks, n3.nicks, p4.nicks, n4.nicks]) + ')',
                armed && armed4 && n3.slotId === 3 && n4.slotId === 4 && p3.nicks.length === 0 && n3.nicks.length === 0 && p4.nicks.length === 0 && n4.nicks.length === 0);
        }
    }
    /* the Multibox players' profiles kept for the next load (lmMbProfileSlots: { v: 1, slots: [P1..P6] }),
     * with the real setProfile / _lmMbSlotsLoad / ensureMbSlots / selectProfile / setProfileCount /
     * setProfileboxShadow; reload() is a new page on the same storage (the saved pair read as
     * loadProfiles reads it, then _lmMbSlotsLoad and setProfile, as init runs them) */
    {
        const pack = ctx.lmMbSlotsPack, read = ctx.lmMbSlotsRead;
        check('stored form: the slots P1..P6 as profile numbers or null, nothing after the last one, at most six', typeof pack === 'function' && typeof read === 'function' &&
            J(pack!([3, 7, null, 5])) === J({ v: 1, slots: [3, 7, null, 5] }) && J(pack!([1, 2, null, null])) === J({ v: 1, slots: [1, 2] }) &&
            J(pack!([0, 1, 2, 3, 4, 5, 6, 7]).slots) === '[0,1,2,3,4,5]' && J(pack!([1, 'x', -1, 2.5, {}, 4])) === J({ v: 1, slots: [1, null, null, null, null, 4] }) && J(pack!('x')) === J({ v: 1, slots: [] }));
        check('stored form read: nothing usable is null (none saved yet), a profile not in the list is null', [null, 'x', 5, [], { v: 1 }, { slots: 'x' }].every(v => read!(v, 10) === null) &&
            J(read!({ v: 1, slots: [0, 20, 4, 'x', 9] }, 10)) === '[0,null,4,null,9]');
        const rls = mainAst.span('readLocalStorageJSON');
        const helpers = blk('function lmMbSlotsPack(slots) {') + '\n' + blk('function lmMbSlotsRead(raw, n) {') + '\n' +
            /* the slot colours and their one reader (lmMbSlotColor), up to LM_MB_RING_SIZE */
            mainAst.span('LM_MB_RING_DEFAULT_COLORS', 'LM_MB_RING_SIZE');
        const all = ['        setProfile(allocated) {', '        _lmMbSlotsLoad(adopt, stored) {', '        ensureMbSlots(stageOnly) {', '        _lmPublishMbAllocation(was) {', '        _lmCommitProfileSelection() {',
            '        _lmReadProfileValue(key, fallback) {', '        _lmProfileStorageFailed() {', '        _lmCommitProfilePartition(next, extra, visibleRaw, extraRaw, extraChanged, hiddenFirst, tail) {', '        syncFromMbSlots() {', '        eraseProfileboxShadow() {',
            '        setProfileboxShadow() {', '        _lmMbSlotState(sl) {', '        assignMbSlot(slot, value) {', '        _lmRefreshP1ProfileSkin() {', '        _lmPromoteProfile(value) {', '        selectProfile(value) {', '        setProfileCount() {']
            .filter((s) => s !== '        _lmRefreshP1ProfileSkin() {' || src.indexOf(s) >= 0).map(blk).join(',\n');
        const page = (ls: StorageMock, cap: number, n: number, shadow?: boolean): SlotsCtx => {
            const c = { console: { log() { }, warn() { }, error: console.error }, Math, Date, JSON, Object, Array, Number, Map, Set, parseInt, isFinite, localStorage: ls, lmT: (k: string) => k, css: {} } as unknown as SlotsCtx;
            c.window = c;
            vm.createContext(c);
            vm.runInContext(ev, c);
            vm.runInContext(rls + '\n' + helpers + '\n' +
                'var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: ' + cap + ', profileNumber: ' + n + ', multiBoxShadow: ' + !!shadow + ' };\n' +
                'function lmSettingSet(k, v, why, save) { defaultmapsettings[k] = v; if (save !== false) window.application.saveSettings(defaultmapsettings, "ogarioSettings"); return true; }\n' +
                'var ogario = {};\n' +
                'var profiles = []; for (var i = 0; i < ' + n + '; i++) profiles.push({ nick: "p" + i, clanTag: "", skinURL: "s" + i, color: "#1100" + (10 + i) });\n' +
                'function $(sel) { var o = { length: 0, val: function () { return o; }, text: function () { return o; }, colorpicker: function () { return o; }, removeClass: function () { return o; }, addClass: function () { return o; },\n' +
                '  css: function (k, v) { if (sel.indexOf("#profile-") === 0) window.css[sel.slice(9)] = v; return o; } }; return o; }\n' +
                'var application = window.application = { selectedProfile: 0, selectedOldProfile: 0, mbSlots: [], setPlayerSettings() { }, saveProfileFields() { }, setProfile() { }, setSkinPreview() { }, profiling() { },\n' +
                ' _lmFitProfiles(k, _raw, stage) { profiles.length = k; if (stage) return stage(profiles.slice(), [], null, null, false, false); return true; }, saveSettings(v, k) { localStorage.setItem(k, JSON.stringify(v)); },\n' + all + ' };', c);
            return c;
        };
        /* a load as init runs it: the pair as loadProfiles reads and checks it, then the saved slots, then setProfile */
        const reload = (ls: StorageMock, cap: number, n: number, shadow?: boolean): SlotsCtx => {
            const c = page(ls, cap, n, shadow), a = c.application;
            const num = (k: string, d: number): number => { const v = parseInt(String(JSON.parse(ls.getItem(k) || 'null')), 10); return isFinite(v) ? v : d; };
            a.selectedProfile = num('ogarioSelectedProfile', 0);
            a.selectedOldProfile = num('ogarioSelectedOldProfile', 0);
            if (!(a.selectedProfile >= 0 && a.selectedProfile < n)) a.selectedProfile = 0;
            if (!(a.selectedOldProfile >= 0 && a.selectedOldProfile < n)) a.selectedOldProfile = a.selectedProfile;
            a._lmMbSlotsLoad();
            a.setProfile();
            return c;
        };
        const saved = (ls: StorageMock): { v: number; slots: Array<number | null> } | null =>
            JSON.parse(ls.getItem('lmMbProfileSlots') || 'null') as { v: number; slots: Array<number | null> } | null;
        check('loadProfiles reads the saved slots after the saved pair (and before the nick of P1 is set)', /'ogarioSelectedOldProfile',[\s\S]*this\.selectedOldProfile =\s*this\.selectedProfile;\s*\}[\s\S]*this\._lmMbSlotsLoad\s*\([^)]*slotsValue\)[\s\S]*if \(!ogario\.play && profiles\[this\.selectedProfile\]\)/.test(mainAst.span('loadProfiles', '_lmSkinCollectionsToProfiles')));
        {
            /* an older version's save: the pair only */
            const ls = makeStorage(0);
            ls.setItem('ogarioSelectedProfile', '4');
            ls.setItem('ogarioSelectedOldProfile', '2');
            const c = reload(ls, 3, 12), a = c.application;
            check('migration from the saved pair: P1 / P2 are the pair, P3 unassigned (the maximum 3 assigns nothing), all of it saved', J(a.mbSlots) === '[4,2]' && J(saved(ls)) === J({ v: 1, slots: [4, 2] }) &&
                ls.getItem('ogarioSelectedProfile') === '4' && ls.getItem('ogarioSelectedOldProfile') === '2', J(a.mbSlots));
            const c2 = reload(ls, 3, 12);
            check('    ... the next load: the same players with the same profiles', J(c2.application.mbSlots) === '[4,2]');
            ls.setItem('lmMbProfileSlots', '{broken');
            const c3 = reload(ls, 3, 12);
            check('    ... a damaged save: the pair again, no error', J(c3.application.mbSlots) === '[4,2]');
        }
        {
            const ls = makeStorage(0);
            const c = reload(ls, 6, 12), a = c.application, reg = c.lmMbPlayers;
            const r3 = reg.reserve(), r4 = reg.reserve();
            reg.attach({ number: 1, player: true, slotId: r3.slotId, slotEpoch: r3.slotEpoch, socket: {} });
            const u3: SlotUnit = { number: 2, player: true, slotId: r4.slotId, slotEpoch: r4.slotEpoch, socket: {} };
            reg.attach(u3);
            c.spects.push(reg.get(2)!, u3);
            c.lmSetMbUnit(2);
            a.selectProfile(9);
            let saves2 = 0, spCalls2 = 0;
            const origSave = a.saveSettings.bind(a), origSp = a.setProfile.bind(a);
            a.saveSettings = (v, k) => { saves2++; origSave(v, k); };
            a.setProfile = () => { spCalls2++; origSp(); };
            a.selectProfile(9);
            a.saveSettings = origSave;
            a.setProfile = origSp;
            check('P3 open and controlled, profile 9 clicked: [9,0,1] saved, second same click is a no-op (' + J(saved(ls)) + ')',
                J(saved(ls)!.slots) === J([9, 0, 1]) && c.lmMbProfileIdx(u3) === 1 && saves2 === 0 && spCalls2 === 0 && reg.activeSlot === 3);
            const d = reload(ls, 6, 12);
            check('    ... the next load: P1..P6 keep the promoted order, nothing is opened (no unit, no socket)', J(d.application.mbSlots) === '[9,0,1]' &&
                d.lmMbPlayers.count() === 1 && d.spects.length === 0 && d.application.selectedProfile === 9 && d.application.selectedOldProfile === 0);
            const e = reload(ls, 2, 12);
            check('    ... loaded with the shipped maximum 2: all assigned IDs kept without sockets (' + J(e.application.mbSlots) + ')', J(e.application.mbSlots) === '[9,0,1]' && J(saved(ls)!.slots) === '[9,0,1]' && e.lmMbPlayers.count() === 1 && e.spects.length === 0);
        }
        {
            /* an older version changed the pair after the slots were saved: the pair wins, a later player
             * that had one of its profiles gets another one, the others keep theirs */
            const ls = makeStorage(0);
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [4, 2, 7, 8] }));
            ls.setItem('ogarioSelectedProfile', '7');
            ls.setItem('ogarioSelectedOldProfile', '4');
            const c = reload(ls, 4, 12);
            check('saved pair changed by an older version: P1 7 / P2 4 from it, P3 (had 7, now P1 has it) unassigned, not given another automatically, P4 keeps 8 (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[7,4,null,8]');
        }
        {
            const ls = makeStorage(0);
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 99, 'x', -1, 3], token: 'secret', socket: 1, mass: 500, lifeGeneration: 3 }));
            const c = reload(ls, 4, 12);
            check('a damaged slot is unassigned (not given a profile automatically), one above the maximum keeps a valid one (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[0,1,null,null,null,3]');
            check('only profile numbers are saved: no token, socket, mass or generation kept', J(Object.keys(saved(ls)!).sort()) === '["slots","v"]' && !/secret|socket|mass|Generation/.test(ls.getItem('lmMbProfileSlots')!));
            const out = ctx.lmExportExtras!(ls);
            check('export: the slots go with the settings, profile numbers only', J(out.lmMbProfileSlots) === J({ v: 1, slots: [0, 1, null, null, null, 3] }));
            const src2 = makeStorage(0);
            src2.setItem('lmMbProfileSlots', J({ v: 1, slots: [1, 2], token: 'secret' }));
            check('export: a stray field in the stored value is not exported', J(ctx.lmExportExtras!(src2).lmMbProfileSlots) === J({ v: 1, slots: [1, 2] }));
            const dst = makeStorage(0);
            dst.setItem('lmMbProfileSlots', J({ v: 1, slots: [3, 4, 5] }));
            ctx.lmImportExtras!({ lmHudLayouts: { v: 1 } }, (k, t) => dst.setItem(k, t), k => dst.removeItem(k), null, k => dst.getItem(k));
            check('import: an older export (no slots) keeps this device\'s', dst.getItem('lmMbProfileSlots') === J({ v: 1, slots: [3, 4, 5] }));
            ctx.lmImportExtras!({ lmMbProfileSlots: { v: 1, slots: [5, 6, 7, 8], token: 'x' } }, (k, t) => dst.setItem(k, t), k => dst.removeItem(k), null, k => dst.getItem(k));
            check('import: the export\'s slots are written, without a stray field', J(saved(dst)) === J({ v: 1, slots: [5, 6, 7, 8] }));
            /* the import applied at once (_lmImportLive: _lmMbSlotsLoad(true), setProfile): P1 / P2 of the import are the pair */
            dst.setItem('ogarioSelectedProfile', '0');
            dst.setItem('ogarioSelectedOldProfile', '1');
            const d = reload(dst, 4, 12), da = d.application;
            check('    ... a load before it is applied: this device\'s pair wins (an older version may have changed it)', J(da.mbSlots) === '[0,1,7,8]');
            dst.setItem('lmMbProfileSlots', J({ v: 1, slots: [5, 6, 7, 8] }));
            const adopted = da._lmMbSlotsLoad(true);
            da.setProfile();
            check('    ... applied: P1..P4 as imported, the pair follows (also stored), nothing opened', adopted === true && J(da.mbSlots) === '[5,6,7,8]' && da.selectedProfile === 5 && da.selectedOldProfile === 6 &&
                dst.getItem('ogarioSelectedProfile') === '5' && dst.getItem('ogarioSelectedOldProfile') === '6' && d.lmMbPlayers.count() === 1);
            check('import applied live when the slots changed (no reload needed)', /var adoptImportedSlots = touched\.indexOf\('lmMbProfileSlots'\) !== -1;[\s\S]*if \(!importedProfiles && adoptImportedSlots\) \{[\s\S]*var keepSlots = app\.mbSlots;[\s\S]*var importedSlots = app\._lmReadProfileValue\('lmMbProfileSlots', null\);[\s\S]*if \(app\._lmMbSlotsLoad\(true, importedSlots\)\) \{\s*app\.setProfile\(\);/.test(src) &&
                !/this\.mbSlots = \[\];\s*this\.setProfile\(\);/.test(blk('        _lmImportProfilesLive(adoptSlots, strict) {')));
        }
        {
            /* MB-R10: an import whose slots are not usable (_lmMbSlotsLoad(true) false, mbSlots emptied):
             * the live import (its real block) keeps this device's slots and still runs ensureMbSlots */
            const live = blk("                    if (!importedProfiles && adoptImportedSlots) {");
            const ls = makeStorage(0);
            ls.setItem('ogarioSelectedProfile', '2');
            ls.setItem('ogarioSelectedOldProfile', '3');
            const e = reload(ls, 6, 6), ea = e.application;
            for (let i = 0; i < 5; i++) { const r = e.lmMbPlayers.reserve(); e.lmMbPlayers.attach({ number: i + 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} }); }
            const runImport = (): void => { e._fail = null; vm.runInContext('(function (app, importedProfiles, adoptImportedSlots, wasSlotsPending, verifyImportedSelection, fail) {\n' + live + '\n})(application, false, true, false, function () {}, function (k) { window._fail = k; });', e); };
            const idx = (): string => J([2, 3, 4, 5, 6].map((sl) => e.lmMbProfileIdx(e.lmMbPlayers.get(sl))));
            ea.mbSlots = [];
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: 'x' }));
            runImport();
            check('import with unusable slots, nothing assigned (mbSlots []), P3..P6 open: each its own, the first free (P2..P6 ' + idx() + ')',
                !e._fail && J(ea.mbSlots) === '[2,3,0,1,4,5]' && idx() === '[3,0,1,4,5]' && J(saved(ls)!.slots) === '[2,3,0,1,4,5]');
            ea.mbSlots = [2, 3, 5, 4, 1, 0];
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: 'x' }));
            runImport();
            check('    ... the players keep the profiles they play (this device\'s slots, saved again)', !e._fail && J(ea.mbSlots) === '[2,3,5,4,1,0]' && J(saved(ls)!.slots) === '[2,3,5,4,1,0]');
        }
        {
            /* the profile count cut a saved profile: safe remap (a free one), never a profile that is not there */
            const ls = makeStorage(0);
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 11, 3] }));
            ls.setItem('ogarioSelectedProfile', '0');
            ls.setItem('ogarioSelectedOldProfile', '1');
            const c = reload(ls, 4, 10);
            check('a saved profile above the profile count: that slot unassigned (not open: no free one given), the others keep theirs (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[0,1,null,3]');
        }
        {
            /* shrink -> expand profileNumber with the real setProfile / ensureMbSlots: when the old profile
             * collided with fallback P1 (0 === 0), ensureMbSlots moves selectedOldProfile to 1 (or 2 if P3
             * holds 1); _lmHiddenSel must keep its fallback fo aligned so expanding restores the cut profile,
             * while manual selection or direct mutation clears it. */
            const cutTo = (c: SlotsCtx, n: number): void => { c.defaultmapsettings.profileNumber = n; c.application.setProfileCount(); };
            const setup = (cap: number, n: number, slots: number[] | null, p: number, o: number) => {
                const ls = makeStorage(0);
                if (slots) ls.setItem('lmMbProfileSlots', J({ v: 1, slots }));
                ls.setItem('ogarioSelectedProfile', String(p));
                ls.setItem('ogarioSelectedOldProfile', String(o));
                const c = reload(ls, cap, n), a = c.application;
                vm.runInContext('var _lmTestExtra = []; application._lmFitProfiles = function (k, _raw, stage) {' +
                    ' while (profiles.length < k && _lmTestExtra.length) profiles.push(_lmTestExtra.shift());' +
                    ' while (profiles.length < k) profiles.push({ nick: "p" + profiles.length, clanTag: "", skinURL: "s" + profiles.length, color: "#110010" });' +
                    ' if (profiles.length > k) _lmTestExtra = profiles.splice(k).concat(_lmTestExtra);' +
                    ' if (stage) return stage(profiles.slice(), [], null, null, false, false); return true; };', c);
                return { c, a };
            };
            {
                const { c, a } = setup(2, 30, null, 25, 0);
                cutTo(c, 10);
                const shrunk = [a.selectedProfile, a.selectedOldProfile, a._lmHiddenSel && a._lmHiddenSel.fo, J(a.mbSlots)];
                cutTo(c, 30);
                check('shrink/expand (25, 0) 30 -> 10 -> 30 with real setProfile: fallback fo tracked through ensureMbSlots and 25/0 restored (' + J(shrunk) + ' -> ' + J([a.selectedProfile, a.selectedOldProfile, a.mbSlots]) + ')',
                    shrunk[0] === 0 && shrunk[1] === 1 && shrunk[2] === 1 && shrunk[3] === '[0,1]' &&
                    a.selectedProfile === 25 && a.selectedOldProfile === 0 && J(a.mbSlots) === '[25,0]' && a._lmHiddenSel === null);
            }
            {
                const { c, a } = setup(4, 30, [25, 0, 1], 25, 0);
                cutTo(c, 10);
                const shrunk = [a.selectedProfile, a.selectedOldProfile, a._lmHiddenSel && a._lmHiddenSel.fo, J(a.mbSlots)];
                cutTo(c, 30);
                check('shrink/expand (25, 0) with P3 holding 1: fallback moves to 2 and 30 restores [25,0,1] (' + J(shrunk) + ' -> ' + J([a.selectedProfile, a.selectedOldProfile, a.mbSlots]) + ')',
                    shrunk[0] === 0 && shrunk[1] === 2 && shrunk[2] === 2 && shrunk[3] === '[0,2,1]' &&
                    a.selectedProfile === 25 && a.selectedOldProfile === 0 && J(a.mbSlots) === '[25,0,1]' && a._lmHiddenSel === null);
            }
            {
                const { c, a } = setup(2, 30, null, 25, 15);
                cutTo(c, 20);
                cutTo(c, 10);
                cutTo(c, 20);
                cutTo(c, 30);
                check('multi-step drag (25, 15) 30 -> 20 -> 10 -> 20 -> 30 restores both',
                    a.selectedProfile === 25 && a.selectedOldProfile === 15 && J(a.mbSlots) === '[25,15]' && a._lmHiddenSel === null);

                const s2 = setup(2, 30, null, 0, 25);
                cutTo(s2.c, 20);
                cutTo(s2.c, 10);
                cutTo(s2.c, 20);
                cutTo(s2.c, 30);
                check('multi-step drag (0, 25) 30 -> 20 -> 10 -> 20 -> 30 preserves hidden P2 until 30',
                    s2.a.selectedProfile === 0 && s2.a.selectedOldProfile === 25 && J(s2.a.mbSlots) === '[0,25]' && s2.a._lmHiddenSel === null);

                const s3 = setup(2, 30, null, 15, 25);
                cutTo(s3.c, 10);
                cutTo(s3.c, 20);
                const mid = [s3.a.selectedProfile, s3.a.selectedOldProfile, !!s3.a._lmHiddenSel];
                cutTo(s3.c, 30);
                check('multi-step drag (15, 25) 30 -> 10 -> 20 -> 30 restores P1 at 20 and P2 at 30 (' + J(mid) + ')',
                    mid[0] === 15 && mid[1] === 1 && mid[2] === true &&
                    s3.a.selectedProfile === 15 && s3.a.selectedOldProfile === 25 && J(s3.a.mbSlots) === '[15,25]' && s3.a._lmHiddenSel === null);
            }
            {
                const { c, a } = setup(2, 30, null, 25, 0);
                cutTo(c, 10);
                a.selectProfile(5);
                const clearedOnSelect = a._lmHiddenSel === null;
                cutTo(c, 30);
                check('manual selectProfile while hidden clears _lmHiddenSel and keeps 5 on expand',
                    clearedOnSelect && a.selectedProfile === 5 && a.selectedOldProfile === 0 && a._lmHiddenSel === null);
            }
            {
                const { c, a } = setup(2, 30, null, 25, 0);
                cutTo(c, 10);
                a.assignMbSlot(2, 6);
                const clearedOnAssign = a._lmHiddenSel === null;
                cutTo(c, 30);
                check('manual assignMbSlot while hidden clears _lmHiddenSel and keeps P2=6 on expand',
                    clearedOnAssign && a.selectedProfile === 0 && a.selectedOldProfile === 6 && J(a.mbSlots) === '[0,6]' && a._lmHiddenSel === null);
            }
            {
                const { c, a } = setup(2, 30, null, 25, 0);
                cutTo(c, 10);
                a.selectedProfile = 5;
                cutTo(c, 30);
                check('direct selectedProfile change while hidden does not jump back to 25 and clears _lmHiddenSel',
                    a.selectedProfile === 5 && a._lmHiddenSel === null);
            }
        }
        {
            /* "Players glow": the profiles of the players that play now (_lmMbSlotState, the badges' test):
             * P1 / P2 as before (their profile colour), P3 on in their slot colour; whatever the maximum */
            const ls = makeStorage(0);
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 2, 3, 4] }));
            ls.setItem('ogarioSelectedProfile', '0');
            ls.setItem('ogarioSelectedOldProfile', '1');
            const c = reload(ls, 4, 12, true), a = c.application, col = c.LM_MB_RING_DEFAULT_COLORS;
            a.setProfileboxShadow();
            check('players glow: maximum 4, P1 alone plays: only P1 glows (P2..P5 kept, not playing) (' + J(c.css) + ')',
                c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '' && c.css['2'] === '' && c.css['3'] === '' && c.css['4'] === '');
            const r = c.lmMbPlayers.reserve(), r3 = c.lmMbPlayers.reserve();
            c.lmMbPlayers.attach({ number: 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: null });
            c.lmMbPlayers.attach({ number: 2, player: true, slotId: r3.slotId, slotEpoch: r3.slotEpoch, socket: null });
            c.spects.push(c.lmMbPlayers.get(2)!, c.lmMbPlayers.get(3)!);
            c.defaultmapsettings.multiboxAmount = 2;
            a.setProfileboxShadow();
            check('    ... P2 / P3 open (P3 above the maximum 2): P1 / P2 in their profile colour, P3 in its slot colour, P4 / P5 none (' + J(c.css) + ')',
                c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '0px 0px 20px#110011' && c.css['2'] === '0px 0px 20px ' + col[3] && c.css['3'] === '' && c.css['4'] === '');
            /* P3's colour chosen in the theme (lmMbSlotColor, as its ring); P1 / P2 keep their profile colour */
            const keepTheme = c.defaultSettings;
            c.defaultSettings = { mbRingColorP1: '#999999', mbRingColorP3: '#334455' };
            a.setProfileboxShadow();
            c.defaultSettings = keepTheme;
            check('    ... P3 in the slot colour chosen in the theme, P1 / P2 still in their profile colour (' + J(c.css) + ')',
                c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '0px 0px 20px#110011' && c.css['2'] === '0px 0px 20px #334455');
            a.selectedOldProfile = 0;
            a.mbSlots = [0, 0, 0];
            a.setProfileboxShadow();
            check('    ... a profile of several players glows once, for the first of them', c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '' && c.css['2'] === '');
        }
        {
            /* onPlayerSpawn's skin preload (its 200 ms timer run at once): P1 / P2 and the slots Add Player may
             * open (the maximum) or open now; a slot above the maximum and not open keeps its profile, nothing loaded */
            /* var self = this; through its setTimeout(function () { ... }, 200); */
            const spawnTimer = mainAst.through('onPlayerSpawn/self', 'setTimeout()');
            const ls = makeStorage(0);
            ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 2, 3, 4, 5] }));
            ls.setItem('ogarioSelectedProfile', '0');
            ls.setItem('ogarioSelectedOldProfile', '1');
            const c = reload(ls, 4, 12), a = c.application, pre: string[] = [], reg: string[] = [];
            vm.runInContext('var ogarcopythelb = { nick: "", skinURL: "" }, ogario = {}, core = { registerSkin(n, a, u) { window._reg.push(n + "=" + u); } };\n' +
                'function lmPreloadUnitSkin(u) { window._pre.push(u); }\n' + 'application._lmSpawnSkins = function () { var setTimeout = function (f) { f(); };\n' + spawnTimer + '\n};', c);
            c._pre = pre;
            c._reg = reg;
            (a as unknown as { cacheCustomSkin(): void }).cacheCustomSkin = function () { };
            a._lmSpawnSkins!();
            check('spawn skin preload: P1 registered, P2..P4 (within the maximum 4) preloaded, P5 / P6 (above it, not open) not (' + J(pre) + ')',
                /\}, 200\);$/.test(spawnTimer) && J(reg) === '["p0=s0"]' && J(pre) === '["s1","s2","s3"]');
            c.defaultmapsettings.multiboxAmount = 2;
            pre.length = 0;
            const r = c.lmMbPlayers.reserve(), r4 = c.lmMbPlayers.reserve(), r5 = c.lmMbPlayers.reserve();
            c.lmMbPlayers.attach({ number: 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: null });
            c.lmMbPlayers.attach({ number: 2, player: true, slotId: r4.slotId, slotEpoch: r4.slotEpoch, socket: null });
            c.lmMbPlayers.attach({ number: 3, player: true, slotId: r5.slotId, slotEpoch: r5.slotEpoch, socket: null });
            c.lmMbPlayers.slots[3] = null;
            a._lmSpawnSkins!();
            check('    ... the maximum 2: P2 and the open P4 only (P3 closed, P5 / P6 above it) (' + J(pre) + ')', J(pre) === '["s1","s3"]');
        }
    }
    check('settings load / import open no connection: only enable and Add Player call addBox',
        (src.match(/\badd\(\)/g) || []).length === 2 && /add \? add\(\) : null/.test(blk('        _lmMbStart() {')) && /add \? add\(\) : null/.test(blk('        mbAddPlayer() {')) &&
        !/\baddBox\(\)/.test(src));
}

// ── a multibox unit's own cell takes its profile's colour; a profile without one keeps the server's
//    colour (spect.js _lmAdoptOwn stored an explicit black, black-cells [10])
{
    const sp = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
    const a = sp.indexOf('    _lmAdoptOwn(cell) {');
    let i = sp.indexOf('{', a), depth = 0, body: string | null = null;
    for (; a >= 0 && i < sp.length; i++) {
        if (sp[i] === '{') depth++;
        else if (sp[i] === '}' && --depth === 0) { body = sp.slice(a, i + 1); break; }
    }
    check('unit colour: _lmAdoptOwn found in spect.js', !!body);
    if (body) {
        const noop = (): void => { };
        interface UnitColorCell {
            id: number;
            spectator: number;
            _lmGen: number;
            color?: string;
            _lmRawColor?: string | null;
            targetNick?: string;
            _lmSrvName?: string;
            skin?: string;
            _lmProfileSkin?: boolean;
        }
        interface UnitColorCtx extends vm.Context {
            legendmod: { gameMode: string; playerCellsMulti: unknown[] };
            profiles: Array<{ nick?: string; color?: string; skinURL?: string }>;
            lmUnitProfileIdx: () => number;
            $?: () => { val(): string };
            lmPreloadUnitSkin?: (u: string) => void;
        }
        const c: UnitColorCtx = {
            console: { log: noop },
            legendmod: { gameMode: ':ffa', playerCellsMulti: [] },
            profiles: [],
            lmUnitProfileIdx: () => 0,
            lmSpectIdx: () => ({ push: (arr: unknown[], x: unknown) => arr.push(x) }),
            lmPreloadUnitSkin: noop,
            loadMultiCellSkin: noop
        };
        vm.createContext(c);
        const Unit = vm.runInContext('(class { constructor() { this.number = 2; this.connectionGeneration = 1; this.active = true; this._own = []; }\n' +
            'getOwnPlayerCells() { return this._own; }\n_lmOwnsId() { return true; }\nsendCursor() { }\n' + body + '\n})', c) as new () => {
                nick?: string;
                playerColor?: string;
                _lmAdoptOwn(cell: UnitColorCell): void;
            };
        const adopt = (prof: { nick: string; color?: string }, cellColor: string, raw: string | null, mode?: string) => {
            c.profiles[0] = prof;
            c.legendmod.gameMode = mode || ':ffa';
            const u = new Unit(), cell: UnitColorCell = { id: 1, spectator: 2, _lmGen: 1, color: cellColor, _lmRawColor: raw };
            u._lmAdoptOwn(cell);
            return [cell.color, u.playerColor];
        };
        const J2 = (v: unknown): string => JSON.stringify(v);
        check('unit colour: the profile colour when it has one', J2(adopt({ nick: 'P2', color: '#12ab34' }, '#ff0000', '#ff0000')) === J2(['#12ab34', '#12ab34']));
        check('unit colour: a profile without a colour: the server colour, never black', J2(adopt({ nick: 'P2', color: '' }, '#ff0000', '#ee0000')) === J2(['#ee0000', '#ee0000']) &&
            J2(adopt({ nick: 'P2' }, '#00ff00', null)) === J2(['#00ff00', '#00ff00']));
        check('unit colour: Teams keeps the server team colour', J2(adopt({ nick: 'P2', color: '#12ab34' }, '#0000ff', '#0000ee', ':teams')) === J2(['#0000ee', '#0000ee']));
        check('unit colour: no explicit black fallback left in spect.js', !/_mbProf\.color \|\| ['"]#000000['"]/.test(sp));
        /* the nick an own cell shows: the one the unit spawned with (handleSendNick sets unit.nick), not
         * the profile's when they differ; the profile's only when none was sent; the server's name stays */
        const nickOf = (sent?: string) => {
            c.profiles[0] = { nick: 'Prof', skinURL: 'skP' };
            c.legendmod.gameMode = ':ffa';
            const u = new Unit(), cell: UnitColorCell = { id: 1, spectator: 2, _lmGen: 1, targetNick: 'srv', _lmSrvName: 'srv' };
            if (sent !== undefined) u.nick = sent;
            u._lmAdoptOwn(cell);
            return [cell.targetNick, u.nick, cell._lmSrvName, cell.skin];
        };
        check('unit nick: an own cell shows the nick sent (not the profile\'s), keeps the server name and the profile skin', J2(nickOf('Sent')) === J2(['Sent', 'Sent', 'srv', 'skP']));
        check('unit nick: no nick sent (an older caller): the profile\'s', J2(nickOf()) === J2(['Prof', 'Prof', 'srv', 'skP']));
        const hsn = (sp.match(/    handleSendNick\(\) \{[\s\S]*?\n    \}/) || [''])[0];
        check('unit nick: the spawn nick does not depend on "Players glow" (multiBoxShadow is the glow only)', !!hsn && !/multiBoxShadow/.test(hsn));
        /* MB-R10: a unit without a profile of its own (lmMbProfileIdx -1) spawns with no other
         * player's nick or skin: not profile 0's, not the main nick */
        {
            const pre: string[] = [];
            c.$ = () => ({ val: () => 'MainNick' });
            c.lmPreloadUnitSkin = (u: string) => { pre.push(u); };
            const NickUnit = vm.runInContext('(class { sendNick(n) { this.sent = n; return true; }\n' + hsn + '\n})', c) as new () => { sent?: string; handleSendNick(): void };
            const spawnNick = (idx: number, prof: { nick: string; skinURL: string }): [string | undefined, number] => {
                c.profiles.length = 0;
                c.profiles.push({ nick: 'P1nick', skinURL: 'sk0' }, prof);
                c.lmUnitProfileIdx = () => idx;
                pre.length = 0;
                const u = new NickUnit();
                u.handleSendNick();
                return [u.sent, pre.length];
            };
            check('unit spawn: unassigned (no free profile): no nick or skin of another profile (' + J2(spawnNick(-1, { nick: 'P2nick', skinURL: 'sk1' })) + ')', J2(spawnNick(-1, { nick: 'P2nick', skinURL: 'sk1' })) === J2(['', 0]));
            check('unit spawn: its own profile\'s nick and skin; a profile without a nick: the main nick, as before',
                J2(spawnNick(1, { nick: 'P2nick', skinURL: 'sk1' })) === J2(['P2nick', 1]) && J2(spawnNick(1, { nick: '', skinURL: '' })) === J2(['MainNick', 0]));
            c.lmUnitProfileIdx = () => 0;
        }
        /* MB-R06: the profile changed to one without a skin while the unit plays (_lmRefreshProfileSkin):
         * its cells look as at adoption with that profile (the server's skin), not '' under the guard */
        {
            /* up to the closing brace at its own indent (unit-own.js merges it with 8 spaces) */
            const rb = (sp.match(/\n( +)_lmRefreshProfileSkin\(\) \{[\s\S]*?\n\1\}/) || [''])[0];
            check('unit skin: _lmRefreshProfileSkin found in spect.js', !!rb);
            if (rb) {
                const RUnit = vm.runInContext('(class { constructor() { this.number = 2; this.connectionGeneration = 1; this.active = true; this._own = []; }\n' +
                    'getOwnPlayerCells() { return this._own; }\n_lmOwnsId() { return true; }\nsendCursor() { }\n' + body + '\n' + rb + '\n})', c) as new () => {
                        nick?: string;
                        _lmAdoptOwn(c: UnitColorCell): void;
                        _lmRefreshProfileSkin(): void;
                    };
                c.legendmod.gameMode = ':ffa';
                c.profiles.length = 0;
                c.profiles.push({ nick: 'P2', skinURL: 'skA' });
                const u = new RUnit(), cell: UnitColorCell = { id: 1, spectator: 2, _lmGen: 1, color: '#ff0000', skin: 'srvskin' };
                u.nick = 'P2';
                u._lmAdoptOwn(cell);
                const adopted = cell.skin;
                c.profiles[0] = { nick: 'P2', skinURL: '' };
                u._lmRefreshProfileSkin();
                const noSkin = [cell.skin, cell._lmProfileSkin];
                c.profiles[0] = { nick: 'P2', skinURL: 'skB' };
                u._lmRefreshProfileSkin();
                check('unit skin: profile skin at adoption, a profile without one: the server skin (as at adoption), another one: its skin (' + J2([adopted, noSkin, cell.skin]) + ')',
                    adopted === 'skA' && J2(noSkin) === J2(['srvskin', true]) && cell.skin === 'skB');
                const fresh: UnitColorCell = { id: 2, spectator: 2, _lmGen: 1, color: '#ff0000', skin: '' };
                c.profiles[0] = { nick: 'P2', skinURL: 'skA' };
                const u2 = new RUnit();
                u2.nick = 'P2';
                u2._lmAdoptOwn(fresh);
                c.profiles[0] = { nick: 'P2', skinURL: '' };
                u2._lmRefreshProfileSkin();
                check('    ... no server skin either: none, the old profile\'s skin is gone', fresh.skin === '' && fresh._lmProfileSkin === true);
            }
        }
    }
}

// ── a profile colour from a stored or imported file is a colour only: setMenu wrote it into the
// menu's HTML (value="' + ogarcopythelb.color + '"), so '"><img onerror=...>' ran on every load
{
    const store = makeStorage(0);
    const c: vm.Context & { window?: unknown; ogarcopythelb?: ProfRec; application?: unknown } = {
        console, JSON, Math, Object, Array, Number, String, isFinite, parseInt,
        setTimeout() { }, clearTimeout() { }, localStorage: store
    };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(mainAst.span('readLocalStorageJSON'), c);
    vm.runInContext('var ogario = {}; var defaultmapsettings = { profileNumber: 4 }; function lmSettingSet(k, v, why, save) { defaultmapsettings[k] = v; if (save !== false) application.saveSettings(defaultmapsettings, "ogarioSettings"); return true; } var defaultSettings = { mainColor: "#01d9cc" }; var profiles = []; var ogarcopythelb = {};' +
        'function lmMbSlotsRead() { return null; } function lmMergeSkinCollections() { return {}; }', c);
    const app = vm.runInContext('({' + mainAst.span('loadProfiles', 'setProfile') +
        '\n _lmMbSlotsLoad() {}, saveSettings(v, k) { localStorage.setItem(k, JSON.stringify(v)); }, profiling() {} })', c) as { loadProfiles(): void };
    c.application = app;
    const evil = '"><img src=x onerror=alert(1)>';
    store.setItem('ogarioPlayerProfiles', JSON.stringify([{ nick: 'a', clanTag: '', skinURL: '', color: evil }, { nick: 'b', clanTag: '', skinURL: '', color: '#A1b2C3' }, { nick: 'e', clanTag: '', skinURL: '', color: '' }]));
    /* a hidden profile (a lower profile count) comes back through _lmFitProfiles */
    store.setItem('ogarioPlayerProfilesExtra', JSON.stringify([{ nick: 'c', clanTag: '', skinURL: '', color: 'red"><script>x()</script>' }]));
    store.setItem('ogarioSelectedProfile', '0');
    app.loadProfiles();
    const P = vm.runInContext('profiles', c) as ProfRec[];
    check('profile colour: an imported colour that is not #rrggbb becomes the default (loaded and restored hidden profile), a real one and none (empty: the server colour) are kept',
        c.ogarcopythelb!.color === '#01d9cc' && P[0].color === '#01d9cc' && P[1].color === '#A1b2C3' && P[2].color === '' && P[3].nick === 'c' && P[3].color === '#01d9cc' &&
        (JSON.parse(store.getItem('ogarioPlayerProfiles')!) as ProfRec[])[0].color === '#01d9cc', J(P.map(p => p.color)));
    store.setItem('ogarioPlayerProfiles', JSON.stringify([[], { nick: 'valid', clanTag: '', skinURL: '', color: '' }]));
    store.setItem('ogarioPlayerProfilesExtra', JSON.stringify([[]]));
    app.loadProfiles();
    const normalized = JSON.parse(store.getItem('ogarioPlayerProfiles')!) as ProfRec[];
    check('profile arrays: malformed visible and restored hidden entries persist as complete records',
        normalized[0].nick === 'Profile #1' && normalized[1].nick === 'valid' && normalized[2].nick === 'Profile #3' &&
        normalized.every(p => !Array.isArray(p) && typeof p.skinURL === 'string' && typeof p.color === 'string'));
    /* the skin row as setMenu builds it (the real line), with a colour that slipped through anyway */
    /* the argument of $(".nick").after(...) */
    const afterCall = mainAst.findAs('$(".nick").after()', mainAst.ts.isExpressionStatement).expression;
    const arg = mainAst.ts.isCallExpression(afterCall) ? afterCall.arguments[0].getText(mainAst.sf) : '';
    const html = vm.runInNewContext(arg, { _lmG1a: (a: string) => ' ' + a + '="x"', ogarcopythelb: { color: evil } }) as string;
    const setMenu = mainAst.symbol('application/setMenu').replace(/\s+/g, '');
    check('setMenu: the colour is set with .val(), not written into the skin row\'s HTML (no extra element)',
        html.indexOf('<img') < 0 && html.indexOf('onerror') < 0 && (html.match(/</g) || []).length === (html.replace(evil, '').match(/</g) || []).length &&
        /<input type="hidden" id="color" maxlength="7" \/>/.test(html) && setMenu.indexOf("$('#color').val(ogarcopythelb.color);") > 0, html);
    /* #80 permanent fault: the stored profiles cannot be read at all (a storage that throws on
     * every read): the profile writes pause and stay paused, nothing is written over them */
    const realGet = store.getItem, realSetP = store.setItem, pWrites: string[] = [];
    const warn = console.warn;
    store.getItem = (k: string) => { if (k === 'ogarioPlayerProfiles' || k === 'ogarioPlayerProfilesExtra') throw new Error('SecurityError'); return realGet(k); };
    store.setItem = (k: string, v: string) => { pWrites.push(k); return realSetP(k, v); };
    const pa = app as unknown as { loadProfiles(): void; _lmFitProfiles(n: number): unknown; _lmProfileWriteBlocked?: boolean };
    console.warn = () => { };
    try {
        pa.loadProfiles();
        const fit1 = pa._lmFitProfiles(10), fit2 = pa._lmFitProfiles(20);
        check('#80 permanent fault: unreadable profiles pause the profile writes; every later fit is refused and nothing is written',
            pa._lmProfileWriteBlocked === true && fit1 === false && fit2 === false &&
            pWrites.filter(k => k.indexOf('ogarioPlayerProfiles') === 0 || k === 'ogarioSelectedProfile' || k === 'ogarioSelectedOldProfile').length === 0, pWrites);
    } finally {
        console.warn = warn;
        store.getItem = realGet; store.setItem = realSetP;
    }
}

console.log(fail ? fail + ' failed' : 'all profiles checks passed');
process.exit(fail ? 1 : 0);
