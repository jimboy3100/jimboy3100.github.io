/* Settings presets, the settings export / import of the module configuration keys and the
 * player profiles (the move of the old Skin collections into them), against the real code of
 * ogario/ogario.v4.js. The settings profiles (named sets, Compare, automatic switching, backups)
 * are removed: their stored keys are neither exported nor imported, the loader deletes them.
 * node developers/tests/profiles.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const i18n = require('./lib/i18n-env');
const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js');
const cut = (a, b) => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };

/* a localStorage that throws like a full one once it holds more than `limit` characters */
function makeStorage(limit) {
  const m = new Map();
  const size = () => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { v = String(v); const old = m.get(k); m.set(k, v); if (limit && size() > limit) { if (old === undefined) m.delete(k); else m.set(k, old); throw new Error('QuotaExceededError'); } },
    removeItem: k => { m.delete(k); },
    _map: m
  };
}
const ctx = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { } };
ctx.window = ctx;
ctx.localStorage = makeStorage(0);
vm.createContext(ctx);
i18n(ctx);
/* the real schemas and validators (defaultmapsettings + LM_SETTINGS_DEFAULTS + lmSettingValue, the export registry) */
vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
/* the presets of Settings (the one list of starter setups), as the menu publishes them */
vm.runInContext('(function () {\n' + cut('                var presets = {', '                application.lmPresets = presets;') + '\nwindow.application = { lmPresets: presets }; })();', ctx);
let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const D = ctx.LM_SETTINGS_DEFAULTS;
const J = v => JSON.stringify(v);
// ── the settings profiles are gone from the code, the hotkeys, the menu and the language packs
check('settings profiles removed: no module, no loader, no button, no hotkey', !fs.existsSync(_lmResolvePath('ogario/modules/' + 'profiles.js')) &&
  !/modules\/profiles\.js|LMProfiles|lm-profiles-open/.test(main) && !/'hk-lmProfilesWindow':/.test(_lmReadSource(_lmResolvePath('ogario/' + 'hotkeysCommand.js'))));
check('settings profiles removed: texts gone from the packs', ['modules.profiles.title', 'lmSettingsProfiles', 'settings.hk-lmProfilesWindow', 'pkg.pt.gpMoved', 'game1.set.profilesLoading'].every(k => i18n.t(k) === k));
/* the player profile badges (P1..P4 on the profile boxes) were removed right after their CSS was injected:
 * no badge CSS in the core or skins/skins.css, and choosing a profile still updates the multibox slots */
check('profile badges: no badge CSS left (core, skins.css), setProfile still updates the multibox slots',
  !/mb-badge|updateProfileBadges|_mbBadgeCSSInjected/.test(main) && !/mb-badge/.test(fs.readFileSync(path.join(root, 'skins', 'skins.css'), 'utf8')) &&
  /this\.ensureMbSlots\(\);\s*try \{ this\.saveSettings\(lmMbSlotsPack\(this\.mbSlots\), 'lmMbProfileSlots'\); \} catch \(e\) \{ \}\s*\},/.test(cut('        setProfile() {', '        ensureMbSlots() {')));
{
  /* the loader deletes what the removed feature kept */
  const at = main.indexOf("['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending']");
  const line = at >= 0 ? main.slice(main.lastIndexOf('try {', at), main.indexOf('\n', at)) : '';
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
const OLD_TPL = {
  ffa: { oppColors: true, oppRings: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showTop5: false, showTargeting: false },
  teams: { showTop5: true, teammatesInd: true, showTargeting: true, showMiniMap: true, showMiniMapGhostCells: true, hideTeammatesNames: false, oneColoredTeammates: false, showChat: true },
  /* its two ring switches are gone: the ring on the player you control has no settings */
  multibox: { mbSwitchAfterDeath: true, mbAutoRespawn: false, mbInactive: 'move', middleMultiViewWhenClose: true, cameraSmoothLerp: true },
  streaming: { streamMode: true, hideSkinUrl: true, hidecountry: true, showChatImages: false, showChatVideos: false, showDevConsole: false },
  mobile: { fpsLimit: 60, jellyPhisycs: false, videoSkins: false, highDPI: false, showGhostCells: false, borderGlow: false, virusGlow: false, suckAnimation: false, showBgSectors: false, hudBlur: 0 },
  competitive: { oppColors: true, oppRings: true, virColors: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showStatsFPS: true, showStatsPPS: true } /* its splitPrediction: always part of the cursor line now */
};
Object.keys(OLD_TPL).forEach(id => {
  const to = { streaming: 'streamer', mobile: 'battery' }[id] || id, set = PR[to] && PR[to].set;
  const lost = set ? Object.keys(OLD_TPL[id]).filter(k => set[k] !== OLD_TPL[id][k]) : ['(no preset)'];
  check('old template ' + id + ': every value is in the preset ' + to, lost.length === 0 || !console.log('   lost: ' + lost.join(', ')));
});
/* what the presets did before (3.656) still happens (except the removed 25 FPS menu cap) */
const OLD_PRESET = {
  battery: { fpsLimit: 60, jellyPhisycs: false, videoSkins: false, animatedRainbowColor: false, rainbowMapBorders: false, borderGlow: false, virusGlow: false, suckAnimation: false, showGhostCells: false, hudBlur: 0 },
  streamer: { hidecountry: true, showChat: false, showChatImages: false, showChatVideos: false, showDevConsole: false }
};
Object.keys(OLD_PRESET).forEach(id => {
  check('preset ' + id + ': its old values are kept', Object.keys(OLD_PRESET[id]).every(k => PR[id].set[k] === OLD_PRESET[id][k]));
});
check('Streamer: an honest tip (what it turns on, not a privacy guarantee) in the packs, labels for the settings without a menu label',
  PR.streamer.tip === 'pkg.pt.streamerTip' && /not a privacy guarantee/.test(i18n.t('pkg.pt.streamerTip')) && /Stream mode/.test(i18n.t('pkg.pt.streamerTip')) &&
  i18n.t('pkg.pt.streamerTip', null, 'el') !== i18n.t('pkg.pt.streamerTip') && i18n.t(PR.streamer.lbl.streamMode) !== PR.streamer.lbl.streamMode && i18n.t(PR.streamer.lbl.hideSkinUrl) !== PR.streamer.lbl.hideSkinUrl);
check('preset names: from the packs in every language', tplIds.every(id => i18n.t(PR[id].key) !== PR[id].key && ['el', 'ru', 'zh', 'ja', 'it'].every(l => !!i18n.t(PR[id].key, null, l))));
tplIds.forEach(id => {
  const set = PR[id].set;
  const bad = Object.keys(set).filter(k => !Object.prototype.hasOwnProperty.call(D, k) || ctx.lmSettingValue(k, set[k]) !== set[k]);
  check('preset ' + id + ': every key is a gameplay setting with a valid value', bad.length === 0 || !console.log('   bad: ' + bad.join(', ')));
});

// ── settings export / import: one list of the module configuration keys (round trip)
{
  const fn = (n) => typeof ctx[n] === 'function' ? ctx[n] : null;
  const exp = fn('lmExportExtras'), imp = fn('lmImportExtras');
  check('export registry: lmExportExtras / lmImportExtras exist', !!(exp && imp && Array.isArray(ctx.LM_EXPORT_KEYS)));
  if (exp && imp) {
    const src = makeStorage(0);
    const conf = {
      lmHudLayouts: { v: 1, active: 'A', list: [{ name: 'A', c: {} }] },
      lmThemeWorkshop: { v: 1, themes: [] }, 'lm-director': { speed: 3 },
      'lm-director-bookmarks': [{ x: 1, y: 2 }], lmPracticeCfg: { bots: 4 }, lmAnalyticsGoals: { v: 1, custom: [] },
      lmGamepad: { v: 1, map: [] }, 'lm-mobile-prefs': { btnScale: 1 }, 'lm-mobile-layouts': { v: 1 }, lmPresetUndo: { s: {} },
      /* the radial menu's commands and the screenshot options */
      lmRadialMenu: { v: 1, items: ['hk-feed'] }, lmSmallTools: { shot: { lb: true, map: false } }
    };
    const priv = { lmAnalyticsGames: [{ m: 1 }], lmAnalyticsTracks: [{ t: 1 }], lmPracticeStore: { best: 1 }, 'lm-director-watch': ['nick'], lmSettingsBackups: [{ t: 1 }], ogarioPlayerProfiles: [1] };
    Object.keys(conf).concat(Object.keys(priv)).forEach(k => src.setItem(k, J(conf[k] || priv[k])));
    const out = JSON.parse(J(exp(src)));
    check('export: every configuration key is carried', Object.keys(conf).every(k => J(out[k]) === J(conf[k])) || (console.log('   missing: ' + Object.keys(conf).filter(k => J(out[k]) !== J(conf[k])).join(', ')), false));
    check('export: no history, statistics, watch list or backups', Object.keys(priv).every(k => !(k in out)));
    src.setItem('lm-zoom-bookmarks', '[1,0,3]');
    check('export: the removed zoom bookmarks are not carried', !('lm-zoom-bookmarks' in exp(src)));
    /* settings profiles are removed: what an older version kept is neither exported nor imported */
    const srcP = makeStorage(0);
    ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmGamepadPending'].forEach(k => srcP.setItem(k, J(k === 'lmSettingsProfilesRules' ? { enabled: true } : [{ id: 'p1', name: 'P', data: { s: { showMass: true } } }])));
    const outP = JSON.parse(J(exp(srcP)));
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
    check('export: no skin collections (they are player profiles now)', !('lmSkinCollections' in JSON.parse(J(exp(srcC)))));
    const dstC = makeStorage(0);
    imp({ lmSkinCollections: { v: 1, items: { 'https://s.example/a.png': { s: true } } } }, (k, t) => dstC.setItem(k, t), k => dstC.removeItem(k));
    check('import: an older export still brings its skin collections in', dstC.getItem('lmSkinCollections') === J({ v: 1, items: { 'https://s.example/a.png': { s: true } } }));
    const dst = makeStorage(0);
    dst.setItem('lmPerfBackup', '{"old":1}'); dst.setItem('lmHudLayouts', '{"keep":1}');
    imp(out, (k, t) => dst.setItem(k, t), k => dst.removeItem(k));
    check('import: round trip restores every configuration key', Object.keys(conf).every(k => dst.getItem(k) === J(conf[k])));
    const dst2 = makeStorage(0);
    dst2.setItem('lmPerfBackup', '{"old":1}'); dst2.setItem('lmHudLayouts', '{"keep":1}');
    imp({ lmHudLayouts: [1, 2], 'lm-zoom-bookmarks': [1, 0, 3] }, (k, t) => dst2.setItem(k, t), k => dst2.removeItem(k));
    check('import: a value of the wrong type is not written', dst2.getItem('lmHudLayouts') === '{"keep":1}');
    check('import: the zoom bookmarks of an older export are not written', dst2.getItem('lm-zoom-bookmarks') === null);
    imp({ lmCustomMacros: { v: 1, slots: [{ name: 'm', steps: [] }] } }, (k, t) => dst2.setItem(k, t), k => dst2.removeItem(k));
    check('import: the custom macros of an older export are not written', dst2.getItem('lmCustomMacros') === null);
    /* the removed Performance mode: its copy is neither exported nor imported */
    { const srcPm = makeStorage(0); srcPm.setItem('lmPerfBackup', J({ jellyPhisycs: true })); check('export: no Performance mode copy', !('lmPerfBackup' in exp(srcPm))); }
    { const dstPm = makeStorage(0); imp({ lmPerfBackup: { jellyPhisycs: true } }, (k, t) => dstPm.setItem(k, t), k => dstPm.removeItem(k)); check('import: the Performance mode copy of an older export is not written', dstPm.getItem('lmPerfBackup') === null); }
    /* the removed Command Centre: stars left in this browser are not exported, and an older
     * export that has them writes nothing (and no error) */
    const src3 = makeStorage(0);
    src3.setItem('lmCommandCentre', J({ fav: ['hk:hk-feed', 'opt:showMass'], recent: ['hk:hk-split'] }));
    const out3 = JSON.parse(J(exp(src3)));
    check('export: no Command Centre stars', !('lmCommandCentre' in out3));
    const dst3 = makeStorage(0);
    let impErr = null;
    try { imp({ lmCommandCentre: { fav: ['hk:hk-feed'] } }, (k, t) => dst3.setItem(k, t), k => dst3.removeItem(k), null, k => dst3.getItem(k)); } catch (e) { impErr = e; }
    check('import: old Command Centre stars are ignored', !impErr && dst3.getItem('lmCommandCentre') === null);
    /* Notifications: the muted categories go, the read mark and the list filter stay per device */
    const src4 = makeStorage(0);
    src4.setItem('lmNotificationPrefs', J({ readId: 40, muted: { chat: true }, cat: 'chat', type: 'all' }));
    const out4 = JSON.parse(J(exp(src4)));
    check('export: the muted notification categories only', J(out4.lmNotificationPrefs) === J({ muted: { chat: true } }));
    const dst4 = makeStorage(0);
    dst4.setItem('lmNotificationPrefs', J({ readId: 3, muted: {}, cat: 'all', type: 'all' }));
    imp(out4, (k, t) => dst4.setItem(k, t), k => dst4.removeItem(k), null, k => dst4.getItem(k));
    check('import: muted categories come in, this device keeps its read mark', dst4.getItem('lmNotificationPrefs') === J({ readId: 3, muted: { chat: true }, cat: 'all', type: 'all' }));
    /* Settings > Voice: the chat prefix and the speech language, stored as plain text (not JSON) */
    const src5 = makeStorage(0);
    src5.setItem('prefix', 'VX'); src5.setItem('lang', 'ja');
    const out5 = JSON.parse(J(exp(src5)));
    check('export: the voice prefix and language', out5.prefix === 'VX' && out5.lang === 'ja');
    check('export: a device that never set them exports none', !('prefix' in JSON.parse(J(exp(makeStorage(0))))) && !('lang' in JSON.parse(J(exp(makeStorage(0))))));
    const dst5 = makeStorage(0);
    dst5.setItem('prefix', 'old'); dst5.setItem('lang', 'de');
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
    const prof = (n, s, extra) => Object.assign({ nick: n, clanTag: '', skinURL: s, color: '#fff' }, extra || {});
    const mk = () => [prof('Me', 'https://s.example/me.png'), prof('Profile #2', ''), prof('Profile #3', ''), prof('Profile #4', '')];
    const col = { v: 1, folders: ['Fun'], items: {
      'https://s.example/me.png': { f: '', t: [], s: true },
      'https://s.example/a.png': { f: 'Fun', t: ['red'], s: false },
      ' https://s.example/b.png ': { f: '', t: ['clan war'], s: true },
      'https://s.example/c.png': { f: '', t: [], s: false },
      'https://s.example/d.png': { f: '', t: [], s: false },
      'bad<url>': { s: true }, 'https://s.example/e.png': 'x'
    } };
    let list = mk(), extra = [];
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
    check('skin collections move: an empty or broken value changes nothing', bad.every(v => { const l = mk(), e = []; const r = M(v, l, e, [0], '#fff'); return r.added === 0 && J(l) === J(mk()) && e.length === 0; }));
    const many = { items: {} };
    for (let i = 0; i < 700; i++) many.items['https://s.example/m' + i + '.png'] = {};
    const l2 = mk(), e2 = [];
    check('skin collections move: at most the 500 the old window kept', M(many, l2, e2, [0], '#fff').added === 500 && l2.length + e2.length === 501);
    // an old starred but otherwise unused profile is free for a link
    const l3 = [prof('Me', 'x'), prof('Profile #2', '', { fav: true })], e3 = [];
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
  const blk = (start) => { const i = src.indexOf(start); if (i < 0) throw new Error('not found: ' + start); for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
  const evA = src.indexOf('/* LMEvents: hooks'), ev = src.slice(evA, src.indexOf('window.OgVer', evA));
  const meth = ['        ensureMbSlots() {', '        syncFromMbSlots() {', '        assignMbSlot(slot, value) {', '        _lmRefreshP1ProfileSkin() {', '        _lmMbNavSlot() {', '        prevProfile() {', '        nextProfile() {', '        selectProfile(value) {',
    '        setProfileCount() {'].filter((s) => (s !== '        _lmMbNavSlot() {' && s !== '        _lmRefreshP1ProfileSkin() {') || src.indexOf(s) >= 0).map(blk).join(',\n');
  const mk = (cap, n) => {
    const c = { console, Math, Date, JSON, Object, Array, Number, Map, Set };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(ev, c);
    vm.runInContext('var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: ' + cap + ', profileNumber: ' + n + ', multiBoxShadow: false };\n' +
      'var profiles = []; for (var i = 0; i < ' + n + '; i++) profiles.push({ nick: "p" + i, skinURL: "s" + i });\n' +
      'function $() { return { length: 0 }; }\n' +
      'var application = window.application = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [], setPlayerSettings() { }, setProfile() { this.ensureMbSlots(); },\n' +
      ' setProfileboxShadow() { }, eraseProfileboxShadow() { }, saveSettings() { }, profiling() { }, _lmFitProfiles(k) { profiles.length = k; },\n' + meth + ' };', c);
    return c;
  };
  {
    const c = mk(3, 12), a = c.application;
    a.ensureMbSlots();
    check('multibox slots: Settings "Maximum Multibox players" 3 (an old saved value) gives P1, P2 and P3 a profile (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[0,1,2]');
    c.defaultmapsettings.multiboxAmount = 6; a.ensureMbSlots();
    check('multibox slots: six, each its own profile (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[0,1,2,3,4,5]');
    c.defaultmapsettings.multiboxAmount = 4; a.ensureMbSlots();
    check('multibox slots: the maximum lowered 6 -> 4: P5 / P6 keep their profiles (no slot loses one), nothing opens', J(a.mbSlots) === '[0,1,2,3,4,5]' && c.lmMbPlayers.count() === 1);
    {
      const c4 = mk(4, 12);
      c4.application.ensureMbSlots();
      check('multibox slots: an old saved 4 is four slots (it opens nothing)', J(c4.application.mbSlots) === '[0,1,2,3]' && c4.lmMbPlayers.count() === 1);
      c4.defaultmapsettings.multiboxAmount = 2; c4.application.ensureMbSlots();
      const low = J(c4.application.mbSlots);
      c4.defaultmapsettings.multiboxAmount = 4; c4.application.ensureMbSlots();
      check('multibox slots: the shipped 2 (P1 + P2) after 4: P3 / P4 keep theirs, the same again when it is raised (' + low + ')', low === '[0,1,2,3]' && J(c4.application.mbSlots) === '[0,1,2,3]');
      const c2 = mk(2, 12);
      c2.application.ensureMbSlots();
      check('multibox slots: the shipped 2 gives P1 and P2 a profile, no other slot one', J(c2.application.mbSlots) === '[0,1]');
    }
    {
      /* MB3 (owner: "I still see only P1, P2 and P3"): the corner tags of the profile circles
       * (updateProfileSlotTags) name every slot that has a profile, P1..P6: a profile given to P4..P6
       * with the right-click menu (it always offers P1..P6) above Settings "Maximum Multibox players"
       * is tagged too, dimmed (Add Player does not open it), and in full once the maximum is raised */
      const tagged = (cap, n) => {
        const c = mk(cap, n || 12);
        const ui = vm.runInContext('({' + ['        updateProfileSlotTags() {', '        _lmMbSlotCfg(rows, over, cols) {'].filter((h) => src.indexOf(h) >= 0).map(blk).join(',\n') + '})', c);
        Object.keys(ui).forEach((k) => { c.application[k] = ui[k]; });
        /* a small DOM for the profile panel (#skins-panel > #skins) and the six slot controls */
        vm.runInContext('var tags = window.tags = {};\n' +
          'function lmT(k, a) { return k + (a ? ":" + a.join() : ""); }\n' +
          'function mkEl(tag) { var kids = [], e = { tagName: tag, id: "", className: "", title: "", value: "", selected: false, disabled: false, style: {}, attrs: {}, parentNode: null, on: {},\n' +
          '  get children() { return kids; }, get firstChild() { return kids[0] || null; },\n' +
          '  get textContent() { return kids.length ? kids.map(function (x) { return x.textContent; }).join("") : e._t || ""; }, set textContent(v) { kids.length = 0; e._t = String(v); },\n' +
          '  appendChild: function (x) { x.parentNode = e; kids.push(x); return x; }, insertBefore: function (x, r) { var i = kids.indexOf(r); x.parentNode = e; if (i < 0) kids.push(x); else kids.splice(i, 0, x); return x; },\n' +
          '  setAttribute: function (k, v) { e.attrs[k] = String(v); }, getAttribute: function (k) { return k in e.attrs ? e.attrs[k] : null; }, addEventListener: function (t, f) { e.on[t] = f; } }; return e; }\n' +
          'var skinsPanel = window.skinsPanel = mkEl("div"), skinsEl = mkEl("div"); skinsPanel.id = "skins-panel"; skinsEl.id = "skins"; skinsPanel.appendChild(skinsEl);\n' +
          'var document = window.document = { getElementById: function (id) { return id === "skins-panel" ? skinsPanel : id === "skins" ? skinsEl : skinsPanel.children.filter(function (x) { return x.id === id; })[0] || null; },\n' +
          '  createElement: mkEl, head: { appendChild: function () { } } };\n' +
          '$ = function (sel) {\n' +
          '  if (sel === "#skins") return { length: 1, find: function () { return { remove: function () { for (var k in tags) delete tags[k]; } }; } };\n' +
          '  var m = /^#profile-(\\d+)$/.exec(sel);\n' +
          '  if (m) return { length: 1, closest: function () { return { length: 1, k: m[1], remove: function () { } }; } };\n' +
          '  if (sel.indexOf("<span") === 0) { var t = { off: false, css: function () { return t; }, attr: function () { return t; }, addClass: function (n) { if (/lm-mb-slot-off/.test(n)) t.off = true; return t; },\n' +
          '    text: function (s) { t.label = s; return t; }, appendTo: function (b) { tags[b.k] = t; return t; } }; return t; }\n' +
          '  return { length: 0 };\n' +
          '};', c);
        c.shown = () => Object.keys(c.tags).sort((x, y) => x - y).map((k) => k + ':' + c.tags[k].label + (c.tags[k].off ? '~' : '')).join(' ');
        /* the six slot controls as drawn: P<slot>:<name shown or -><~ dimmed>, and their lists */
        c.box = () => c.skinsPanel.children.filter((x) => x.id === 'lm-mb-slot-cfg')[0] || null;
        c.cfg = () => { const b = c.box(); return !b ? 'none' : b.children.map((l) => { const sel = l.children.filter((x) => x.tagName === 'select')[0];
          return 'P' + (sel && sel.getAttribute('data-lm-mb-slot')) + ':' + (/lm-mb-slot-none/.test(l.className) ? '-' : l.children.filter((x) => /lm-mb-slot-n/.test(x.className))[0].textContent) + (/lm-mb-slot-off/.test(l.className) ? '~' : ''); }).join(' '); };
        c.pick = (slot, idx) => { const b = c.box(), sel = b.children[slot - 1].children.filter((x) => x.tagName === 'select')[0]; sel.value = String(idx); b.on.change({ target: sel }); };
        return c;
      };
      const c = tagged(3), a = c.application, shown = c.shown;
      a.ensureMbSlots();
      const t3 = shown();
      a.assignMbSlot(4, 5); a.assignMbSlot(5, 6); a.assignMbSlot(6, 7);
      const t6 = shown();
      check('MB3 slot tags: maximum 3, P4..P6 given profiles 5, 6, 7 (right-click): every circle of a slot is tagged, P4..P6 dimmed (' + t3 + ' | ' + t6 + ')',
        t3 === '0:P1 1:P2 2:P3' && J(a.mbSlots) === '[0,1,2,5,6,7]' && t6 === '0:P1 1:P2 2:P3 5:P4~ 6:P5~ 7:P6~');
      c.defaultmapsettings.multiboxAmount = 6; a.ensureMbSlots();
      const tUp = shown();
      c.defaultmapsettings.multiboxAmount = 3; a.ensureMbSlots();
      check('    ... the maximum raised to 6: P4..P6 in full; lowered to 3 again: dimmed, still tagged (' + tUp + ' | ' + shown() + ')',
        tUp === '0:P1 1:P2 2:P3 5:P4 6:P5 7:P6' && shown() === t6);
      const c6 = tagged(6);
      c6.application.ensureMbSlots();
      check('    ... maximum 6 on a fresh load: P1..P6 on the first six circles (' + c6.shown() + ')', c6.shown() === '0:P1 1:P2 2:P3 3:P4 4:P5 5:P6');
      /* GP-13 (MB-UI-01): the six player slots always have their own controls on top of the profile
       * panel (before #skins), whatever the maximum and whoever plays: the profile's nick or an explicit
       * "Unassigned", dimmed above the maximum; picking a profile there assigns it (assignMbSlot) and
       * opens, focuses or allocates nothing else. P2 is read through the authoritative lookup
       * (lmMbProfileIdx), not the old selectedOldProfile */
      const f2 = tagged(2), f2a = f2.application;
      f2a.ensureMbSlots();
      const fresh2 = f2.cfg(), first = !!f2.box() && f2.skinsPanel.children[0] === f2.box();
      const opts = f2.box() ? f2.box().children[3].children.filter((x) => x.tagName === 'select')[0].children : [];
      check('GP-13 slot controls: maximum 2 on a fresh load: six controls on top of the profile panel, P3..P6 unassigned and dimmed (' + fresh2 + ')',
        first && fresh2 === 'P1:p0 P2:p1 P3:-~ P4:-~ P5:-~ P6:-~' && opts.length === 13 && opts[0].disabled && opts[0].selected && opts[1].textContent === '1. p0 (P1)' && opts[3].textContent === '3. p2');
      const players0 = f2.lmMbPlayers.count(), active0 = f2.lmMbPlayers.activeSlot;
      if (f2.box()) f2.pick(6, 9);
      const p6 = f2.cfg();
      check('    ... P6 given profile 9 there: saved, shown dimmed (above the maximum), no player opened or focused (' + p6 + ')',
        J(f2a.mbSlots) === '[0,1,null,null,null,9]' && p6 === 'P1:p0 P2:p1 P3:-~ P4:-~ P5:-~ P6:p9~' && f2.lmMbPlayers.count() === players0 && f2.lmMbPlayers.activeSlot === active0);
      f2.defaultmapsettings.multiboxAmount = 6; f2a.ensureMbSlots();
      check('    ... the maximum raised to 6: P6 keeps 9, P3..P5 get free profiles, nothing dimmed (' + f2.cfg() + ')', f2.cfg() === 'P1:p0 P2:p1 P3:p2 P4:p3 P5:p4 P6:p9' && J(f2a.mbSlots) === '[0,1,2,3,4,9]');
      f2.defaultmapsettings.multiboxAmount = 3; f2a.ensureMbSlots();
      check('    ... lowered to 3: every assignment kept, P4..P6 dimmed (' + f2.cfg() + ')', f2.cfg() === 'P1:p0 P2:p1 P3:p2 P4:p3~ P5:p4~ P6:p9~');
      const f3 = tagged(3);
      f3.application.ensureMbSlots();
      check('    ... maximum 3 on a fresh load: P4..P6 unassigned and dimmed (' + f3.cfg() + ')', f3.cfg() === 'P1:p0 P2:p1 P3:p2 P4:-~ P5:-~ P6:-~');
      const few = tagged(6, 3);
      few.application.ensureMbSlots();
      check('    ... three profiles, maximum 6: P4..P6 unassigned, still shown, no profile shared (' + few.cfg() + ')', few.cfg() === 'P1:p0 P2:p1 P3:p2 P4:- P5:- P6:-' && J(few.application.mbSlots) === '[0,1,2]');
      const one = tagged(2, 1);
      one.application.selectedOldProfile = 0; one.application.ensureMbSlots();
      check('    ... one profile: P2 shown unassigned (no free profile), not as P1\'s (' + one.cfg() + ' | ' + one.shown() + ')', one.cfg() === 'P1:p0 P2:- P3:-~ P4:-~ P5:-~ P6:-~' && one.shown() === '0:P1');
      const sw = tagged(2), swa = sw.application;
      swa.ensureMbSlots();
      if (sw.box()) sw.pick(5, 0); else swa.assignMbSlot(5, 0);
      check('    ... P1\'s profile picked for an unassigned P5: P5 gets it, P1 takes a free profile, never none (' + J(swa.mbSlots) + ' ' + sw.cfg() + ')',
        swa.selectedProfile === 2 && J(swa.mbSlots) === '[2,1,null,null,0]' && sw.cfg() === 'P1:p2 P2:p1 P3:-~ P4:-~ P5:p0~ P6:-~');
      if (sw.box()) sw.pick(2, 0); else swa.assignMbSlot(2, 0);
      check('    ... picked again for P2: P2 and P5 swap (the right-click menu\'s rule) (' + J(swa.mbSlots) + ')', J(swa.mbSlots) === '[2,0,null,null,1]');
      /* GP-13 (MB-UI-01 acceptance): the controls follow every change of the canonical slots. The
       * profile count cuts P6's profile away (setProfileCount, its "delete"): P6 unassigned, its list
       * without the cut profiles; an import (new profiles and slots, then setProfile as
       * _lmImportProfilesLive / _lmImportLive run it) and a reload with those slots saved show the
       * same; Full Map tiles (passive spectators, player false) and Multibox off change nothing:
       * every control still there, none taken by a tile, no player opened */
      const dl = tagged(2), dla = dl.application;
      dla.ensureMbSlots();
      dl.pick(6, 11);
      const had = dl.cfg();
      dl.defaultmapsettings.profileNumber = 10; dla.setProfileCount();
      const optsN = dl.box().children[5].children.filter((x) => x.tagName === 'select')[0].children.length;
      check('GP-13 slot controls: P6 given profile 11, the profile count 12 -> 10: P6 unassigned again, its list the 10 profiles left (' + had + ' | ' + dl.cfg() + ')',
        had === 'P1:p0 P2:p1 P3:-~ P4:-~ P5:-~ P6:p11~' && dl.cfg() === 'P1:p0 P2:p1 P3:-~ P4:-~ P5:-~ P6:-~' && J(dla.mbSlots) === '[0,1]' && optsN === 11);
      const im = tagged(2), ima = im.application;
      ima.ensureMbSlots();
      vm.runInContext('profiles.forEach(function (p, i) { p.nick = "imp" + i; });', im);
      ima.mbSlots = [3, 4, null, null, null, 2]; ima.selectedProfile = 3; ima.selectedOldProfile = 4;
      ima.setProfile();
      const imp = im.cfg();
      const rl = tagged(2), rla = rl.application;
      vm.runInContext('profiles.forEach(function (p, i) { p.nick = "imp" + i; });', rl);
      rla.mbSlots = [3, 4, null, null, null, 2]; rla.selectedProfile = 3; rla.selectedOldProfile = 4;
      rla.setProfile();
      check('    ... an import (new nicks, P1 3 / P2 4 / P6 2) and a reload with those slots: the controls show them, no stale name (' + imp + ' | ' + rl.cfg() + ')',
        imp === 'P1:imp3 P2:imp4 P3:-~ P4:-~ P5:-~ P6:imp2~' && rl.cfg() === imp);
      const fm = tagged(3), fma = fm.application;
      fma.ensureMbSlots();
      const fm0 = fm.cfg(), n0 = fm.lmMbPlayers.count();
      vm.runInContext('window.multiboxPlayerEnabled = false; for (var t = 0; t < 4; t++) spects.push({ number: 20 + t, player: false, slotId: 3 + t, active: true, socket: {} });', fm);
      fma.ensureMbSlots();
      check('    ... Full Map on (four passive tiles), Multibox off: the six controls unchanged, no tile taken for a player, none opened (' + fm.cfg() + ')',
        fm0 === 'P1:p0 P2:p1 P3:p2 P4:-~ P5:-~ P6:-~' && fm.cfg() === fm0 && fm.lmMbPlayers.count() === n0 && J(fma.mbSlots) === '[0,1,2]');
      /* the nick or skin typed into the menu (saveProfileFields, on every input / change of the
       * fields): the controls show it at once; a save that changes neither redraws nothing */
      const ed = tagged(2), eda = ed.application;
      eda.saveProfileFields = vm.runInContext('({' + blk('        saveProfileFields() {') + '})', ed).saveProfileFields;
      eda.checkSkinURL = (s) => s;
      vm.runInContext('var fields = window.fields = { "#nick": "p0", "#clantag": "", "#skin": "s0", "#color": "#123456" }, _lm$ = $;\n' +
        '$ = function (sel) { return sel in fields ? { length: 1, val: function () { return fields[sel]; } } : _lm$(sel); };', ed);
      eda.ensureMbSlots();
      let draws = 0;
      const upd = eda.updateProfileSlotTags;
      eda.updateProfileSlotTags = function () { draws++; return upd.apply(this, arguments); };
      eda.saveProfileFields();
      const same = draws;
      ed.fields['#nick'] = 'Renamed'; eda.saveProfileFields();
      const named = ed.cfg();
      ed.fields['#skin'] = 'https://s.example/new.png'; eda.saveProfileFields();
      const pic = ed.box().children[0].children.filter((x) => /lm-mb-slot-img/.test(x.className))[0].style.backgroundImage;
      ed.fields['#color'] = '#654321'; eda.saveProfileFields();
      check('GP-13 slot controls: P1\'s nick and skin typed in the menu: shown at once (' + named + ', ' + pic + '); a save that changes neither (or only the colour, not shown) redraws nothing (' + draws + ' redraws)',
        same === 0 && named === 'P1:Renamed P2:p1 P3:-~ P4:-~ P5:-~ P6:-~' && pic === 'url("https://s.example/new.png")' && draws === 2);
    }
    /* only P1 plays (P1 controlled): a click gives P1 that profile; a slot that had it takes P1's
     * (assignMbSlot, the one rule of clicks and keys, MB-R08) */
    a.selectProfile(1);
    check('two players: the second profile clicked swaps P1 and P2 (' + J(a.mbSlots) + ')', J(a.mbSlots.slice(0, 2)) === '[1,0]' && a.selectedProfile === 1 && a.selectedOldProfile === 0);
    a.selectProfile(7);
    check('    ... a new profile becomes P1, P2 keeps its own (no cascade: the same rule as with more players) (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[7,0,2,3,4,5]' && a.selectedOldProfile === 0);
    a.selectProfile(2);
    check('    ... the profile P3 had becomes P1, P3 takes P1\'s, P4 (and P5 / P6 above the maximum) keep their own (' + J(a.mbSlots) + ')', J(a.mbSlots) === '[2,0,7,3,4,5]');
  }
  /* MB-R10: one allocator (ensureMbSlots), lmMbProfileIdx only reads, no player plays another one's profile */
  {
    const spSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
    const blkOf = (t, start) => { const i = t.indexOf(start); if (i < 0) throw new Error('not found: ' + start); for (let k = t.indexOf('{', i), d = 0; k < t.length; k++) { if (t[k] === '{') d++; else if (t[k] === '}' && !--d) return t.slice(i, k + 1); } };
    const idxs = (c) => [1, 2, 3, 4, 5, 6].map((sl) => c.lmMbProfileIdx(sl === 1 ? c.legendmod : c.lmMbPlayers.get(sl)));
    const open = (c, k) => { for (let i = 0; i < k; i++) { const r = c.lmMbPlayers.reserve(); const u = { number: r.slotId - 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} }; c.lmMbPlayers.attach(u); c.spects.push(u); } };
    const unique = (v) => v.every((p, i) => p < 0 || v.indexOf(p) === i);
    {
      /* the auditor's fixture: 6 profiles, the pair 2 / 3, nothing assigned yet, P3..P6 open */
      const c = mk(6, 6), a = c.application;
      c.legendmod = {};
      a.selectedProfile = 2; a.selectedOldProfile = 3; a.mbSlots = [];
      open(c, 5);
      const v = idxs(c);
      check('MB-R10: nothing assigned, P3..P6 open: no two players read the same profile (' + J(v) + ')', unique(v) && v[0] === 2 && v[1] === 3);
      a.ensureMbSlots();
      check('    ... ensureMbSlots gives each its own, the first free: P3 0, P4 1, P5 4, P6 5 (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,0,1,4,5]' && J(a.mbSlots) === '[2,3,0,1,4,5]');
    }
    {
      /* Add Player (spect.js addBox, also under mbAddPlayer / mbEnable): the new slot gets its profile before it can spawn */
      const c = mk(6, 6), a = c.application;
      c.legendmod = {};
      vm.runInContext('class Spect { constructor(o) { this.player = o.player; this.slotId = o.slotId; this.slotEpoch = o.slotEpoch; this.number = o.slotId - 1; this.socket = {}; } closeConnection() { } }\n' +
        blkOf(spSrc, 'function addBox() {'), c);
      a.selectedProfile = 2; a.selectedOldProfile = 3; a.mbSlots = [];
      const got = [];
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
      a.mbSlots = []; a.selectedOldProfile = 0;
      check('    ... nothing assigned and the pair one profile: P2 none (not P1\'s)', c.lmMbProfileIdx(c.lmMbPlayers.get(2)) === -1);
    }
    {
      /* MB-R10 (round 5): the read is strict: only a whole index of an existing profile counts, any
       * other entry is unassigned (-1, the default look), never passed on as an index */
      const c = mk(6, 6), a = c.application;
      c.legendmod = {};
      open(c, 5);
      a.selectedProfile = 2; a.selectedOldProfile = 3; a.mbSlots = [2, 3, null, null, null, null];
      check('MB-R10 strict: [2,3,null x4] before the allocator: P3..P6 unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,-1,-1,-1,-1]');
      a.ensureMbSlots();
      check('    ... ensureMbSlots then gives them 0, 1, 4, 5 (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,0,1,4,5]');
      a.mbSlots = [2, 3, 99, 2.5, '5', 5];
      check('MB-R10 strict: [2,3,99,2.5,"5",5] with six profiles: [2,3,-1,-1,-1,5] (' + J(idxs(c)) + ')', J(idxs(c)) === '[2,3,-1,-1,-1,5]');
      a.mbSlots = [0, NaN, Infinity, -1, 1.5, 6];
      check('MB-R10 strict: NaN, Infinity, negative, fraction, one past the last profile: unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[0,-1,-1,-1,-1,-1]');
      a.mbSlots = [NaN, 1]; a.selectedProfile = 0;
      check('MB-R10 strict: an invalid P1 entry: P1 unassigned, P2 keeps its own (' + J(idxs(c).slice(0, 2)) + ')', J(idxs(c).slice(0, 2)) === '[-1,1]');
      a.mbSlots = []; a.selectedProfile = 99; a.selectedOldProfile = 1;
      check('MB-R10 strict: nothing assigned, a selected profile beyond the list: P1 unassigned, P2 the second selected (' + J(idxs(c).slice(0, 2)) + ')', J(idxs(c).slice(0, 2)) === '[-1,1]');
      a.selectedProfile = 0;
      a.mbSlots = [0, 1, 2, 3, 4, 5]; vm.runInContext('profiles.length = 4;', c);
      check('MB-R10 strict: the profile list cut to 4: P5 / P6 unassigned until the allocator runs (' + J(idxs(c)) + ')', J(idxs(c)) === '[0,1,2,3,-1,-1]');
      vm.runInContext('profiles.length = 0;', c);
      check('MB-R10 strict: no profile at all: every player unassigned (' + J(idxs(c)) + ')', J(idxs(c)) === '[-1,-1,-1,-1,-1,-1]');
      vm.runInContext('for (var i = 0; i < 6; i++) profiles.push({ nick: "p" + i, skinURL: "s" + i });', c);
      check('MB-R10 strict: a Full Map tile / spectator (player false) plays no profile', c.lmMbProfileIdx({ player: false, number: 30 }) === -1);
      check('MB-R10 strict: a slot past 6 or not whole plays none', c.lmMbProfileIdx({ player: true, slotId: 7 }) === -1 && c.lmMbProfileIdx({ player: true, slotId: 2.5 }) === -1);
      check('MB-R10 strict: an assigned slot not open yet (the UI asks by slot, no registry) reads its profile', c.lmMbProfileIdx({ slotId: 4 }) === 3);
      const app0 = c.application;
      c.application = null;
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
      c.lmMbPlayers.slots[6] = null; c.lmMbPlayers._rebuild();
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
      a.selectedProfile = 2; a.selectedOldProfile = 0; a.mbSlots = [2, 0, null, 1, null, null];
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
      a3.selectedProfile = 2; a3.selectedOldProfile = 0; a3.mbSlots = [2, 0, null, 1, null, null];
      a3.ensureMbSlots();
      check('    ... 4 profiles for 6 players: P1 C, P2 A, P3 D, P4 B, P5 / P6 unassigned, not a shared profile (' + J(idxs(c3)) + ')',
        J(idxs(c3)) === '[2,0,3,1,-1,-1]' && unique(idxs(c3)));
      /* MB-02: the allocator runs on a choice, a slot or the profile list changing, never per frame:
       * no frame-time code (renderers, the frame's hide step, the camera / HUD, the profile reader) calls it */
      const eng = path.join(root, 'LMexpress', 'engine', 'core');
      const frameFiles = fs.readdirSync(path.join(eng, 'render')).map((f) => path.join(eng, 'render', f))
        .concat(['mb-food-dedup.js', 'mb-camera-hud.js', 'mb-ghosts.js'].map((f) => path.join(eng, 'multibox', f)));
      const callers = frameFiles.filter((f) => /\.js$/.test(f) && fs.readFileSync(f, 'utf8').indexOf('ensureMbSlots(') >= 0);
      const reader = src.slice(src.indexOf('function lmMbProfileIdx('), src.indexOf('window.lmMbProfileIdx = lmMbProfileIdx;'));
      check('MB-02: no frame-time code calls ensureMbSlots, lmMbProfileIdx only reads (' + callers.map((f) => path.basename(f)).join() + ')',
        callers.length === 0 && reader.length > 0 && reader.indexOf('ensureMbSlots') < 0 && !/mbSlots\s*=[^=]/.test(reader));
    }
    {
      /* MB-01: a unit in play whose profile the allocator changes (ensureMbSlots, setProfileCount)
       * gets its look again through its own refresh (Spect._lmRefreshProfileSkin); one whose
       * profile stays is not touched */
      const units = (c, k) => { const out = []; for (let i = 0; i < k; i++) { const r = c.lmMbPlayers.reserve(); const u = { number: r.slotId - 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {}, n: 0, at: null,
        _lmRefreshProfileSkin() { this.n++; this.at = c.lmMbProfileIdx(this); } }; c.lmMbPlayers.attach(u); c.spects.push(u); out.push(u); } return out; };
      const c = mk(6, 12), a = c.application;
      c.legendmod = {};
      const [p2, p3, p4] = units(c, 3);
      a.mbSlots = [0, 1, null, 3];
      a.ensureMbSlots();
      check('MB-01: ensureMbSlots gives a playing P3 a profile: P3 shows it at once (refreshed with ' + p3.at + '), P2 / P4 (unchanged) not refreshed (' + J([p2.n, p3.n, p4.n]) + ')',
        a.mbSlots[2] === 2 && p3.n >= 1 && p3.at === 2 && p2.n === 0 && p4.n === 0);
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
        a2.mbSlots[2] < 10 && q3.n >= 1 && q3.at === a2.mbSlots[2] && q2.n === 0 && q4.n === 0);
      /* P1 too: a playing P1 whose profile the cut moves (12 -> 0) shows its new profile now
       * (application._lmRefreshP1ProfileSkin); a dead P1 (no cells) or an unchanged one is not touched */
      const c3 = mk(6, 14), a3 = c3.application;
      c3.legendmod = { playerCells: [{}] };
      a3.selectedProfile = 12; a3.selectedOldProfile = 1; a3.ensureMbSlots();
      let n1 = 0;
      a3._lmRefreshP1ProfileSkin = function () { n1++; };
      c3.defaultmapsettings.profileNumber = 10;
      a3.setProfileCount();
      check('    ... the cut moved a playing P1 off profile 12: P1 refreshed (' + n1 + ', now ' + a3.selectedProfile + ')', a3.selectedProfile < 10 && n1 >= 1);
      n1 = 0; a3.ensureMbSlots();
      check('    ... run again, P1 unchanged: not refreshed', n1 === 0);
      c3.legendmod.playerCells = []; a3.selectedProfile = 3; n1 = 0; a3.ensureMbSlots();
      check('    ... P1 without cells (dead): its profile changes, nothing to refresh', n1 === 0);
    }
    /* MB-R08: clicks and the prev / next keys change the player you control, with two players as with three */
    for (const k of [1, 2]) {
      const c = mk(6, 12), a = c.application;
      c.legendmod = {};
      a.ensureMbSlots();
      open(c, k);
      c.lmSetMbUnit(1);
      a.nextProfile();
      const afterKey = J(a.mbSlots);
      a.selectProfile(7);
      const afterClick = J(a.mbSlots);
      a.prevProfile();
      check('MB-R08: ' + (k + 1) + ' players, P2 controlled: next key, a click and the prev key change P2, P1 keeps its profile (' + afterKey + ' ' + afterClick + ' ' + J(a.mbSlots) + ')',
        afterKey === '[0,2,1,3,4,5]' && afterClick === '[0,7,1,3,4,5]' && J(a.mbSlots) === '[0,6,1,3,4,5]' && a.selectedProfile === 0);
      c.lmSetMbUnit(0);
      a.nextProfile();
      check('    ... P1 controlled: the key changes P1', a.mbSlots[0] === 1 && a.selectedProfile === 1);
    }
    {
      const c = mk(6, 12), a = c.application;
      a.ensureMbSlots();
      vm.runInContext('lmMbPlayers = null;', c);
      let ok = true;
      try { a.selectProfile(3); a.nextProfile(); } catch (e) { ok = false; }
      check('MB-R08: no player registry: a click and the keys still work on P1 (' + J(a.mbSlots) + ')', ok && a.selectedProfile === 4);
    }
    {
      /* MB-R06: P1 given a profile without a skin: its cells keep their own skin lookup (not '' with the guard) */
      const c = mk(6, 12), a = c.application;
      a.ensureMbSlots();
      const cell = { skin: 'srv' };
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
      const sps = _lmReadSource('ogario/spect.js').replace(/\r\n/g, '\n'), c103 = sps.indexOf('            case 103:'), c104 = sps.indexOf('            case 104:', c103);
      /* onPlayerSpawn's re-register of the skins, 200 ms after the spawn (its setTimeout) */
      const rgA = src.indexOf('            // Force re-register skins for main player'), rgB = src.indexOf('}, 200);', rgA);
      if (!clan || c103 < 0 || c104 < 0 || rgA < 0 || rgB < 0) check('MB-R02: skin lookup, spect.js case 103 and the spawn re-register found', false);
      else for (const X of ['https://skins.test/p2.png', 'https://skins.test/p2.mp4']) {
        const kind = /mp4$/.test(X) ? 'video' : 'custom';
        const scene = (p1Skin, p2Skin) => {
          const c = mk(6, 12), a = c.application;
          vm.runInContext(clan[0] + '\nvar LM = { gameMode: ":ffa" }; Object.assign(defaultmapsettings, { customSkins: true, vanillaSkins: false, ownVanillaSkin: true, videoSkins: true });\n' +
            'var ogario = { play: true, playerColor: "#ff0000" }, ogarcopythelb = {}; function lmSpectTrace() { }\n' +
            'Object.assign(application, {' + skinM + ',\n customSkinsMap: Object.create(null), customSkinsCache: {}, teamSkinUrl() { return null; }, checkSkinURL(u) { return u; },\n' +
            ' loadSkin(cache, u) { cache[u] = { url: u }; } });\n' +
            'function lmUnitSocket103() { switch (103) {\n' + sps.slice(c103, c104) + '} }\n' +
            'var lmTimers = []; function setTimeout(f) { lmTimers.push(f); return lmTimers.length; }\n' +
            'var core = { regs: [], registerSkin(n, a, u) { this.regs.push(n + "=" + u); } };\n' +
            'function lmSpawnReRegister() { (function () {\n' + src.slice(rgA, rgB + 8) + '\n}).call(application); }', c);
          c.profiles[0] = { nick: 'Same', color: '#ff0000', skinURL: p1Skin };
          c.profiles[1] = { nick: 'Same', color: '#00ff00', skinURL: p2Skin };
          a.ensureMbSlots();
          /* P1 spawns with profile 0 (onPlayerSpawn: its skin under its nick; none: the nick's own skins cleared) */
          c.ogarcopythelb = { nick: 'Same', skinURL: p1Skin };
          if (p1Skin) a.cacheCustomSkin('Same', '#ff0000', p1Skin); else a.clearOwnCustomSkin('Same', '#ff0000');
          const p1 = { targetNick: 'Same', color: '#ff0000', skin: '' };
          c.legendmod = { playerCells: [p1] };
          return { c, a, p1, key: (cell) => a.customSkinKey(cell.targetNick, cell.color, cell.skin, false, true) };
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
          k.a.customSkinsMap = Object.create(null);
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
    const mkUnit = (n) => { const r = reg.reserve(); const u = { number: n, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} }; reg.attach(u); c.spects.push(u); return u; };
    const u2 = mkUnit(1), u3 = mkUnit(16);
    c.lmSetMbUnit(16);
    a.selectProfile(9);
    check('an optional player (P3) open and controlled: the click gives P3 that profile only (' + J(a.mbSlots) + ')', J(a.mbSlots.slice(0, 3)) === '[0,1,9]' &&
      a.selectedProfile === 0 && a.selectedOldProfile === 1 && c.lmMbProfileIdx(u3) === 9 && c.lmMbProfileIdx(u2) === 1);
    c.lmSetMbUnit(0);
    a.selectProfile(8);
    check('    ... P1 controlled: P1 gets it, no cascade into the living P2 (' + J(a.mbSlots) + ')', J(a.mbSlots.slice(0, 3)) === '[8,1,9]' && a.selectedProfile === 8 && a.selectedOldProfile === 1);
    /* the profile count cut from 12 to 10 while a skin of P3's profile still loads: P3's profile is gone, it
     * gets another one; P4 keeps its own; a unit's skin is loaded by its link, so the picture
     * that arrives later belongs to no slot */
    a.mbSlots[3] = 4;
    a.selectedProfile = 0;
    c.defaultmapsettings.profileNumber = 10;
    a.setProfileCount();
    check('the profile count cut (12 -> 10, two profiles gone): P1 / P2 from the selection, P3 (profile 9 gone) gets a free one, P4 keeps 4 (' + J(a.mbSlots) + ')',
      a.mbSlots[0] === 0 && a.mbSlots[1] === 1 && a.mbSlots[2] < 10 && [0, 1, 4].indexOf(a.mbSlots[2]) === -1 && a.mbSlots[3] === 4 && c.lmMbProfileIdx(u3) === a.mbSlots[2]);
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
    const spBlk = (start) => { const i = spSrc.indexOf(start); if (i < 0) throw new Error('not found in spect.js: ' + start); for (let k = spSrc.indexOf('{', i), d = 0; k < spSrc.length; k++) { if (spSrc[k] === '{') d++; else if (spSrc[k] === '}' && !--d) return spSrc.slice(i, k + 1); } };
    const fns = ['function lmUnitProfileIdx(spect) {', 'function loadMultiCellSkin(spect) {', 'function lmPreloadUnitSkin(url) {'].map(spBlk).join('\n');
    const ms = ['_lmAdoptOwn(cell) {', '_lmRefreshProfileSkin() {', 'handleSendNick() {', '_lmSpawnReady() {', '_lmSpawnOk(kind) {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {',
      '_lmRecovered() {', '_lmArmAutoResp(delay, kind) {', '_lmCancelAutoResp() {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmPendBound() {',
      '_lmUnitSync(why) {', '_lmFocusTo(target, why) {'].map((m) => spBlk('\n    ' + m).slice(1)).join('\n');
    const consts = ['LM_MB_SPAWN_GAP_MS', 'LM_MB_AUTORESP_FALLBACK_MS'].map((n) => (spSrc.match(new RegExp('^var ' + n + ' = .*;$', 'm')) || [''])[0]).join('\n');
    const c = mk(6, 12), a = c.application, reg = c.lmMbPlayers, pend = [], timers = [];
    a.ensureMbSlots();
    c.console = Object.assign({}, console, { log() { } });
    c.legendmod = { gameMode: ':ffa', playerCellsMulti: [] };
    c.defaultmapsettings.mbAutoRespawn = true;
    c.setTimeout = (fn) => { timers.push(fn); return timers.length; };
    c.clearTimeout = () => { };
    a.customSkinsCache = {};
    a.loadSkin = (cache, url) => { if (pend.indexOf(url) < 0) pend.push(url); };
    const done = (url) => { pend.splice(pend.indexOf(url), 1); a.customSkinsCache[url] = { src: url }; };
    vm.runInContext(consts + '\n' + fns + '\nfunction lmSpectIdx() { return { push: function (arr, x) { arr.push(x); } }; }\n' +
      'var _lmGenSeq = 0;\nvar Unit = class { constructor(n) { var r = lmMbPlayers.reserve(); this.player = true; this.number = n; this.slotId = r.slotId; this.slotEpoch = r.slotEpoch;\n' +
      ' this.connectionGeneration = ++_lmGenSeq; this.socket = {}; this.connectionOpened = true; this.integrity = false; this.active = null; this._own = []; this.nicks = [];\n' +
      ' lmMbPlayers.attach(this); spects.push(this); }\n' +
      ' getOwnPlayerCells() { return this._own; } _lmOwnsId() { return true; } sendCursor() { } isSocketOpen() { return !!this.socket; }\n' +
      ' sendNick(n) { this.nicks.push(n); return true; }\n' +
      ' closeConnection() { this.closedByUser = true; this.connectionGeneration = ++_lmGenSeq; this.socket = null; }\n' + ms + ' };\nwindow.Unit = Unit;', c);
    const cellOf = (u, id) => ({ id, spectator: u.number, _lmGen: u.connectionGeneration, color: '#ff0000', skin: 'srv' });
    {
      /* A then B: the profile changed twice while the unit plays, B's skin comes first, A's last */
      const p2 = new c.Unit(1), cell = cellOf(p2, 1);
      p2._lmAdoptOwn(cell);
      a.assignMbSlot(2, 7);
      a.assignMbSlot(2, 8);
      const both = pend.indexOf('s7') >= 0 && pend.indexOf('s8') >= 0;
      done('s8'); done('s7');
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
      done('s10'); done('s9');
      check('MB-03: P2 removed while its skin loads, a new P2 (new slotEpoch) with another profile: the old download finishes last and the new P2 shows its own (' + J([qc.skin, cell.skin]) + ')',
        fresh && qc.skin === 's10' && c.lmMbProfileIdx(q2) === 10 && q2._own.length === 1 && cell.skin === 's9');
    }
    {
      /* delayed spawn: P3 dies, its auto-respawn armed; P3 removed (its timer runs anyway, a late
       * callback), a new P3 in the slot. Then P4 dies, its timer armed, and its slot given to a new
       * unit while the old object still has its socket */
      const p3 = new c.Unit(5);
      p3._lmAdoptOwn(cellOf(p3, 3));
      p3.active = false; p3._own.length = 0; p3._lmHasSpawned = true;
      const t0 = timers.length, armed = p3._lmArmAutoResp(0) === true && timers.length === t0 + 1;
      c.lmMbRemoveUnit(p3, 'removed');
      const n3 = new c.Unit(6);
      n3.active = false; n3._lmHasSpawned = true;
      timers.slice(t0).forEach((fn) => fn());
      const p4 = new c.Unit(7);
      p4._lmAdoptOwn(cellOf(p4, 4));
      p4.active = false; p4._own.length = 0; p4._lmHasSpawned = true;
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
      J(pack([3, 7, null, 5])) === J({ v: 1, slots: [3, 7, null, 5] }) && J(pack([1, 2, null, null])) === J({ v: 1, slots: [1, 2] }) &&
      J(pack([0, 1, 2, 3, 4, 5, 6, 7]).slots) === '[0,1,2,3,4,5]' && J(pack([1, 'x', -1, 2.5, {}, 4])) === J({ v: 1, slots: [1, null, null, null, null, 4] }) && J(pack('x')) === J({ v: 1, slots: [] }));
    check('stored form read: nothing usable is null (none saved yet), a profile not in the list is null', [null, 'x', 5, [], { v: 1 }, { slots: 'x' }].every(v => read(v, 10) === null) &&
      J(read({ v: 1, slots: [0, 20, 4, 'x', 9] }, 10)) === '[0,null,4,null,9]');
    const rls = cut('function readLocalStorageJSON(key, fallbackValue) {', '/* ─── Persistent Skin & Audio Storage');
    const helpers = blk('function lmMbSlotsPack(slots) {') + '\n' + blk('function lmMbSlotsRead(raw, n) {') + '\n' +
      src.slice(src.indexOf('var LM_MB_RING_DEFAULT_COLORS'), src.indexOf('\n', src.indexOf('var LM_MB_RING_DEFAULT_COLORS')));
    const all = ['        setProfile() {', '        _lmMbSlotsLoad(adopt) {', '        ensureMbSlots() {', '        syncFromMbSlots() {', '        eraseProfileboxShadow() {',
      '        setProfileboxShadow() {', '        assignMbSlot(slot, value) {', '        _lmRefreshP1ProfileSkin() {', '        _lmMbNavSlot() {', '        selectProfile(value) {', '        setProfileCount() {']
      .filter((s) => (s !== '        _lmMbNavSlot() {' && s !== '        _lmRefreshP1ProfileSkin() {') || src.indexOf(s) >= 0).map(blk).join(',\n');
    const page = (ls, cap, n, shadow) => {
      const c = { console: { log() { }, warn() { }, error: console.error }, Math, Date, JSON, Object, Array, Number, Map, Set, parseInt, isFinite, localStorage: ls, css: {} };
      c.window = c;
      vm.createContext(c);
      vm.runInContext(ev, c);
      vm.runInContext(rls + '\n' + helpers + '\n' +
        'var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: ' + cap + ', profileNumber: ' + n + ', multiBoxShadow: ' + !!shadow + ' };\n' +
        'var profiles = []; for (var i = 0; i < ' + n + '; i++) profiles.push({ nick: "p" + i, clanTag: "", skinURL: "s" + i, color: "#1100" + (10 + i) });\n' +
        'function $(sel) { var o = { length: 0, val: function () { return o; }, colorpicker: function () { return o; }, removeClass: function () { return o; }, addClass: function () { return o; },\n' +
        '  css: function (k, v) { if (sel.indexOf("#profile-") === 0) window.css[sel.slice(9)] = v; return o; } }; return o; }\n' +
        'var application = window.application = { selectedProfile: 0, selectedOldProfile: 0, mbSlots: [], setPlayerSettings() { }, setSkinPreview() { }, profiling() { },\n' +
        ' _lmFitProfiles(k) { profiles.length = k; }, saveSettings(v, k) { localStorage.setItem(k, JSON.stringify(v)); },\n' + all + ' };', c);
      return c;
    };
    /* a load as init runs it: the pair as loadProfiles reads and checks it, then the saved slots, then setProfile */
    const reload = (ls, cap, n, shadow) => {
      const c = page(ls, cap, n, shadow), a = c.application;
      const num = (k, d) => { const v = parseInt(JSON.parse(ls.getItem(k) || 'null'), 10); return isFinite(v) ? v : d; };
      a.selectedProfile = num('ogarioSelectedProfile', 0);
      a.selectedOldProfile = num('ogarioSelectedOldProfile', 0);
      if (!(a.selectedProfile >= 0 && a.selectedProfile < n)) a.selectedProfile = 0;
      if (!(a.selectedOldProfile >= 0 && a.selectedOldProfile < n)) a.selectedOldProfile = a.selectedProfile;
      a._lmMbSlotsLoad();
      a.setProfile();
      return c;
    };
    const saved = (ls) => JSON.parse(ls.getItem('lmMbProfileSlots') || 'null');
    check('loadProfiles reads the saved slots after the saved pair (and before the nick of P1 is set)', /'ogarioSelectedOldProfile',[\s\S]*this\.selectedOldProfile =\s*this\.selectedProfile;\s*\}\s*\/\*[^*]*\*\/\s*this\._lmMbSlotsLoad\(\);\s*if \(profiles\[this\.selectedProfile\]\)/.test(src.slice(src.indexOf('        loadProfiles() {'), src.indexOf('        _lmSkinCollectionsToProfiles() {'))));
    {
      /* an older version's save: the pair only */
      const ls = makeStorage(0);
      ls.setItem('ogarioSelectedProfile', '4'); ls.setItem('ogarioSelectedOldProfile', '2');
      const c = reload(ls, 3, 12), a = c.application;
      check('migration from the saved pair: P1 / P2 are the pair, P3 the first free profile, all of it saved', J(a.mbSlots) === '[4,2,0]' && J(saved(ls)) === J({ v: 1, slots: [4, 2, 0] }) &&
        ls.getItem('ogarioSelectedProfile') === '4' && ls.getItem('ogarioSelectedOldProfile') === '2', J(a.mbSlots));
      const c2 = reload(ls, 3, 12);
      check('    ... the next load: the same players with the same profiles', J(c2.application.mbSlots) === '[4,2,0]');
      ls.setItem('lmMbProfileSlots', '{broken');
      const c3 = reload(ls, 3, 12);
      check('    ... a damaged save: the pair again, no error', J(c3.application.mbSlots) === '[4,2,0]');
    }
    {
      const ls = makeStorage(0);
      const c = reload(ls, 6, 12), a = c.application, reg = c.lmMbPlayers;
      const r3 = reg.reserve(), r4 = reg.reserve();
      reg.attach({ number: 1, player: true, slotId: r3.slotId, slotEpoch: r3.slotEpoch, socket: {} });
      const u3 = { number: 2, player: true, slotId: r4.slotId, slotEpoch: r4.slotEpoch, socket: {} };
      reg.attach(u3);
      c.spects.push(reg.get(2), u3);
      c.lmSetMbUnit(2);
      a.selectProfile(9);
      a.selectProfile(9);
      check('P3 open and controlled, profile 9 chosen for it: saved for P3 only (' + J(saved(ls)) + ')', J(saved(ls).slots) === J([0, 1, 9, 3, 4, 5]) && c.lmMbProfileIdx(u3) === 9);
      const d = reload(ls, 6, 12);
      check('    ... the next load: P1..P6 have the same profiles, nothing is opened (no unit, no socket)', J(d.application.mbSlots) === '[0,1,9,3,4,5]' &&
        d.lmMbPlayers.count() === 1 && d.spects.length === 0 && d.application.selectedProfile === 0 && d.application.selectedOldProfile === 1);
      const e = reload(ls, 2, 12);
      check('    ... loaded with the shipped maximum 2: P3..P6 keep theirs (saved as they were), P1 / P2 play', J(e.application.mbSlots) === '[0,1,9,3,4,5]' && J(saved(ls).slots) === '[0,1,9,3,4,5]');
    }
    {
      /* an older version changed the pair after the slots were saved: the pair wins, a later player
       * that had one of its profiles gets another one, the others keep theirs */
      const ls = makeStorage(0);
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [4, 2, 7, 8] }));
      ls.setItem('ogarioSelectedProfile', '7'); ls.setItem('ogarioSelectedOldProfile', '4');
      const c = reload(ls, 4, 12);
      check('saved pair changed by an older version: P1 7 / P2 4 from it, P3 (had 7) a free one, P4 keeps 8 (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[7,4,0,8]');
    }
    {
      const ls = makeStorage(0);
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 99, 'x', -1, 3], token: 'secret', socket: 1, mass: 500, lifeGeneration: 3 }));
      const c = reload(ls, 4, 12);
      check('a damaged slot gets a free profile, one above the maximum keeps a valid one (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[0,1,2,4,null,3]');
      check('only profile numbers are saved: no token, socket, mass or generation kept', J(Object.keys(saved(ls)).sort()) === '["slots","v"]' && !/secret|socket|mass|Generation/.test(ls.getItem('lmMbProfileSlots')));
      const out = ctx.lmExportExtras(ls);
      check('export: the slots go with the settings, profile numbers only', J(out.lmMbProfileSlots) === J({ v: 1, slots: [0, 1, 2, 4, null, 3] }));
      const src2 = makeStorage(0);
      src2.setItem('lmMbProfileSlots', J({ v: 1, slots: [1, 2], token: 'secret' }));
      check('export: a stray field in the stored value is not exported', J(ctx.lmExportExtras(src2).lmMbProfileSlots) === J({ v: 1, slots: [1, 2] }));
      const dst = makeStorage(0);
      dst.setItem('lmMbProfileSlots', J({ v: 1, slots: [3, 4, 5] }));
      ctx.lmImportExtras({ lmHudLayouts: { v: 1 } }, (k, t) => dst.setItem(k, t), k => dst.removeItem(k), null, k => dst.getItem(k));
      check('import: an older export (no slots) keeps this device\'s', dst.getItem('lmMbProfileSlots') === J({ v: 1, slots: [3, 4, 5] }));
      ctx.lmImportExtras({ lmMbProfileSlots: { v: 1, slots: [5, 6, 7, 8], token: 'x' } }, (k, t) => dst.setItem(k, t), k => dst.removeItem(k), null, k => dst.getItem(k));
      check('import: the export\'s slots are written, without a stray field', J(saved(dst)) === J({ v: 1, slots: [5, 6, 7, 8] }));
      /* the import applied at once (_lmImportLive: _lmMbSlotsLoad(true), setProfile): P1 / P2 of the import are the pair */
      dst.setItem('ogarioSelectedProfile', '0'); dst.setItem('ogarioSelectedOldProfile', '1');
      const d = reload(dst, 4, 12), da = d.application;
      check('    ... a load before it is applied: this device\'s pair wins (an older version may have changed it)', J(da.mbSlots) === '[0,1,7,8]');
      dst.setItem('lmMbProfileSlots', J({ v: 1, slots: [5, 6, 7, 8] }));
      const adopted = da._lmMbSlotsLoad(true);
      da.setProfile();
      check('    ... applied: P1..P4 as imported, the pair follows (also stored), nothing opened', adopted === true && J(da.mbSlots) === '[5,6,7,8]' && da.selectedProfile === 5 && da.selectedOldProfile === 6 &&
        dst.getItem('ogarioSelectedProfile') === '5' && dst.getItem('ogarioSelectedOldProfile') === '6' && d.lmMbPlayers.count() === 1);
      check('import applied live when the slots changed (no reload needed)', /if \(changed\('lmMbProfileSlots'\)\) \{\s*try \{\s*var keepSlots = app\.mbSlots;\s*if \(app\._lmMbSlotsLoad\(true\)\) \{\s*app\.setProfile\(\);/.test(src) &&
        !/this\.mbSlots = \[\];\s*this\.setProfile\(\);/.test(blk('        _lmImportProfilesLive() {')));
    }
    {
      /* MB-R10: an import whose slots are not usable (_lmMbSlotsLoad(true) false, mbSlots emptied):
       * the live import (its real block) keeps this device's slots and still runs ensureMbSlots */
      const live = blk("                if (changed('lmMbProfileSlots')) {");
      const ls = makeStorage(0);
      ls.setItem('ogarioSelectedProfile', '2'); ls.setItem('ogarioSelectedOldProfile', '3');
      const e = reload(ls, 6, 6), ea = e.application;
      for (let i = 0; i < 5; i++) { const r = e.lmMbPlayers.reserve(); e.lmMbPlayers.attach({ number: i + 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, socket: {} }); }
      const runImport = () => { e._fail = null; vm.runInContext('(function (app, changed, fail) {\n' + live + '\n})(application, function () { return true; }, function (k) { window._fail = k; });', e); };
      const idx = () => [2, 3, 4, 5, 6].map((sl) => e.lmMbProfileIdx(e.lmMbPlayers.get(sl)));
      ea.mbSlots = [];
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: 'x' }));
      runImport();
      check('import with unusable slots, nothing assigned (mbSlots []), P3..P6 open: each its own, the first free (P2..P6 ' + J(idx()) + ')',
        !e._fail && J(ea.mbSlots) === '[2,3,0,1,4,5]' && J(idx()) === '[3,0,1,4,5]' && J(saved(ls).slots) === '[2,3,0,1,4,5]');
      ea.mbSlots = [2, 3, 5, 4, 1, 0];
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: 'x' }));
      runImport();
      check('    ... the players keep the profiles they play (this device\'s slots, saved again)', !e._fail && J(ea.mbSlots) === '[2,3,5,4,1,0]' && J(saved(ls).slots) === '[2,3,5,4,1,0]');
    }
    {
      /* the profile count cut a saved profile: safe remap (a free one), never a profile that is not there */
      const ls = makeStorage(0);
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 11, 3] }));
      ls.setItem('ogarioSelectedProfile', '0'); ls.setItem('ogarioSelectedOldProfile', '1');
      const c = reload(ls, 4, 10);
      check('a saved profile above the profile count: that slot gets a free one, the others keep theirs (' + J(c.application.mbSlots) + ')', J(c.application.mbSlots) === '[0,1,2,3]');
    }
    {
      /* "Players glow": P1 / P2 as before (their profile colour), P3 on in their slot colour */
      const ls = makeStorage(0);
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 2, 3, 4] }));
      ls.setItem('ogarioSelectedProfile', '0'); ls.setItem('ogarioSelectedOldProfile', '1');
      const c = reload(ls, 4, 12, true), a = c.application, col = c.LM_MB_RING_DEFAULT_COLORS;
      a.setProfileboxShadow();
      check('players glow: P1 / P2 in their profile colour as before, P3 / P4 in their slot colour, P5 (above the maximum, not open) none',
        c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '0px 0px 20px#110011' && c.css['2'] === '0px 0px 20px ' + col[3] && c.css['3'] === '0px 0px 20px ' + col[4] && c.css['4'] === '' && c.css['5'] === '', J(c.css));
      c.defaultmapsettings.multiboxAmount = 2;
      a.setProfileboxShadow();
      check('    ... the shipped maximum 2: only P1 and P2, as before', c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '0px 0px 20px#110011' && c.css['2'] === '' && c.css['3'] === '');
      const r = c.lmMbPlayers.reserve(), r3 = c.lmMbPlayers.reserve();
      c.lmMbPlayers.attach({ number: 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch });
      c.lmMbPlayers.attach({ number: 2, player: true, slotId: r3.slotId, slotEpoch: r3.slotEpoch });
      a.setProfileboxShadow();
      check('    ... P3 still open above the maximum: it keeps its glow in its slot colour', c.css['2'] === '0px 0px 20px ' + col[3] && c.css['3'] === '');
      a.selectedOldProfile = 0; a.mbSlots = [0, 0, 0];
      a.setProfileboxShadow();
      check('    ... a profile of several players glows once, for the first of them', c.css['0'] === '0px 0px 20px#110010' && c.css['1'] === '' && c.css['2'] === '');
    }
    {
      /* onPlayerSpawn's skin preload (its 200 ms timer run at once): P1 / P2 and the slots Add Player may
       * open (the maximum) or open now; a slot above the maximum and not open keeps its profile, nothing loaded */
      const sp = src.slice(src.indexOf('        onPlayerSpawn() {'), src.indexOf('        onPlayerDeath() {'));
      const i0 = sp.indexOf('            var self = this;'), i1 = sp.indexOf('}, 200);', i0);
      const ls = makeStorage(0);
      ls.setItem('lmMbProfileSlots', J({ v: 1, slots: [0, 1, 2, 3, 4, 5] }));
      ls.setItem('ogarioSelectedProfile', '0'); ls.setItem('ogarioSelectedOldProfile', '1');
      const c = reload(ls, 4, 12), a = c.application, pre = [], reg = [];
      vm.runInContext('var ogarcopythelb = { nick: "", skinURL: "" }, ogario = {}, core = { registerSkin(n, a, u) { window._reg.push(n + "=" + u); } };\n' +
        'function lmPreloadUnitSkin(u) { window._pre.push(u); }\n' + 'application._lmSpawnSkins = function () { var setTimeout = function (f) { f(); };\n' + sp.slice(i0, i1 + 8) + '\n};', c);
      c._pre = pre; c._reg = reg;
      a.cacheCustomSkin = function () { };
      a._lmSpawnSkins();
      check('spawn skin preload: P1 registered, P2..P4 (within the maximum 4) preloaded, P5 / P6 (above it, not open) not (' + J(pre) + ')',
        i0 > 0 && i1 > i0 && J(reg) === '["p0=s0"]' && J(pre) === '["s1","s2","s3"]');
      c.defaultmapsettings.multiboxAmount = 2; pre.length = 0;
      const r = c.lmMbPlayers.reserve(), r4 = c.lmMbPlayers.reserve(), r5 = c.lmMbPlayers.reserve();
      c.lmMbPlayers.attach({ number: 1, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch });
      c.lmMbPlayers.attach({ number: 2, player: true, slotId: r4.slotId, slotEpoch: r4.slotEpoch });
      c.lmMbPlayers.attach({ number: 3, player: true, slotId: r5.slotId, slotEpoch: r5.slotEpoch });
      c.lmMbPlayers.slots[3] = null;
      a._lmSpawnSkins();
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
  let i = sp.indexOf('{', a), depth = 0, body = null;
  for (; a >= 0 && i < sp.length; i++) {
    if (sp[i] === '{') depth++;
    else if (sp[i] === '}' && --depth === 0) { body = sp.slice(a, i + 1); break; }
  }
  check('unit colour: _lmAdoptOwn found in spect.js', !!body);
  if (body) {
    const noop = () => { };
    const c = { console: { log: noop }, legendmod: { gameMode: ':ffa', playerCellsMulti: [] }, profiles: [], lmUnitProfileIdx: () => 0,
      lmSpectIdx: () => ({ push: (arr, x) => arr.push(x) }), lmPreloadUnitSkin: noop, loadMultiCellSkin: noop };
    vm.createContext(c);
    const Unit = vm.runInContext('(class { constructor() { this.number = 2; this.connectionGeneration = 1; this.active = true; this._own = []; }\n' +
      'getOwnPlayerCells() { return this._own; }\n_lmOwnsId() { return true; }\nsendCursor() { }\n' + body + '\n})', c);
    const adopt = (prof, cellColor, raw, mode) => {
      c.profiles[0] = prof; c.legendmod.gameMode = mode || ':ffa';
      const u = new Unit(), cell = { id: 1, spectator: 2, _lmGen: 1, color: cellColor, _lmRawColor: raw };
      u._lmAdoptOwn(cell);
      return [cell.color, u.playerColor];
    };
    const J2 = (v) => JSON.stringify(v);
    check('unit colour: the profile colour when it has one', J2(adopt({ nick: 'P2', color: '#12ab34' }, '#ff0000', '#ff0000')) === J2(['#12ab34', '#12ab34']));
    check('unit colour: a profile without a colour: the server colour, never black', J2(adopt({ nick: 'P2', color: '' }, '#ff0000', '#ee0000')) === J2(['#ee0000', '#ee0000']) &&
      J2(adopt({ nick: 'P2' }, '#00ff00', null)) === J2(['#00ff00', '#00ff00']));
    check('unit colour: Teams keeps the server team colour', J2(adopt({ nick: 'P2', color: '#12ab34' }, '#0000ff', '#0000ee', ':teams')) === J2(['#0000ee', '#0000ee']));
    check('unit colour: no explicit black fallback left in spect.js', !/_mbProf\.color \|\| ['"]#000000['"]/.test(sp));
    /* the nick an own cell shows: the one the unit spawned with (handleSendNick sets unit.nick), not
     * the profile's when they differ; the profile's only when none was sent; the server's name stays */
    const nickOf = (sent) => {
      c.profiles[0] = { nick: 'Prof', skinURL: 'skP' }; c.legendmod.gameMode = ':ffa';
      const u = new Unit(), cell = { id: 1, spectator: 2, _lmGen: 1, targetNick: 'srv', _lmSrvName: 'srv' };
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
      const pre = [];
      c.$ = () => ({ val: () => 'MainNick' });
      c.lmPreloadUnitSkin = (u) => pre.push(u);
      const NickUnit = vm.runInContext('(class { sendNick(n) { this.sent = n; return true; }\n' + hsn + '\n})', c);
      const spawnNick = (idx, prof) => { c.profiles.length = 0; c.profiles.push({ nick: 'P1nick', skinURL: 'sk0' }, prof); c.lmUnitProfileIdx = () => idx; pre.length = 0; const u = new NickUnit(); u.handleSendNick(); return [u.sent, pre.length]; };
      check('unit spawn: unassigned (no free profile): no nick or skin of another profile (' + J2(spawnNick(-1, { nick: 'P2nick', skinURL: 'sk1' })) + ')', J2(spawnNick(-1, { nick: 'P2nick', skinURL: 'sk1' })) === J2(['', 0]));
      check('unit spawn: its own profile\'s nick and skin; a profile without a nick: the main nick, as before',
        J2(spawnNick(1, { nick: 'P2nick', skinURL: 'sk1' })) === J2(['P2nick', 1]) && J2(spawnNick(1, { nick: '', skinURL: '' })) === J2(['MainNick', 0]));
      c.lmUnitProfileIdx = () => 0;
    }
    /* MB-R06: the profile changed to one without a skin while the unit plays (_lmRefreshProfileSkin):
     * its cells look as at adoption with that profile (the server's skin), not '' under the guard */
    {
      const r = sp.indexOf('    _lmRefreshProfileSkin() {');
      const rb = r < 0 ? '' : (sp.slice(r).match(/^    _lmRefreshProfileSkin\(\) \{[\s\S]*?\n    \}/) || [''])[0];
      check('unit skin: _lmRefreshProfileSkin found in spect.js', !!rb);
      if (rb) {
        const RUnit = vm.runInContext('(class { constructor() { this.number = 2; this.connectionGeneration = 1; this.active = true; this._own = []; }\n' +
          'getOwnPlayerCells() { return this._own; }\n_lmOwnsId() { return true; }\nsendCursor() { }\n' + body + '\n' + rb + '\n})', c);
        c.legendmod.gameMode = ':ffa';
        c.profiles.length = 0; c.profiles.push({ nick: 'P2', skinURL: 'skA' });
        const u = new RUnit(), cell = { id: 1, spectator: 2, _lmGen: 1, color: '#ff0000', skin: 'srvskin' };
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
        const fresh = { id: 2, spectator: 2, _lmGen: 1, color: '#ff0000', skin: '' };
        c.profiles[0] = { nick: 'P2', skinURL: 'skA' };
        const u2 = new RUnit(); u2.nick = 'P2'; u2._lmAdoptOwn(fresh);
        c.profiles[0] = { nick: 'P2', skinURL: '' };
        u2._lmRefreshProfileSkin();
        check('    ... no server skin either: none, the old profile\'s skin is gone', fresh.skin === '' && fresh._lmProfileSkin === true);
      }
    }
  }
}

console.log(fail ? fail + ' failed' : 'all profiles checks passed');
process.exit(fail ? 1 : 0);
