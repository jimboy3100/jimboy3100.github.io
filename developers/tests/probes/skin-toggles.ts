// The skin options in the real page, by the Settings switch and by the hotkey: Vanilla skins off
// hides the agar.io skins (flag names, skin ids) and keeps every custom skin, the own one included
// (setVanillaSkins emptied the skins map, so the own custom skin was gone until the next spawn and
// the agar.io skins came back with the next cell update); the "Toggle skins" hotkey's vanilla-only
// mode shows the agar.io skins (it showed none); the choice is saved for the next load. Each press of
// the skins hotkeys names the mode it entered in one toast ("Skins: custom only", "Skins: off").
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const A = window.application as unknown as typeof application & {
    _lmSkinsToast?: { length: number; find(s: string): { text(): string }; text(): string; 0?: Node };
    vanillaSkinKeys?: Record<string, unknown>;
  };
  const L = window.legendmod;
  const ms = window.defaultmapsettings;
  if (!A || !L || !ms || typeof A.customSkinKey !== 'function' || typeof L.vanillaskins !== 'function') return { fail: ['skin functions missing'], info };
  const keys = ['customSkins', 'vanillaSkins', 'ownVanillaSkin', 'noSkins'] as const;
  const msRec = ms as unknown as Record<string, boolean>;
  const before: Record<string, boolean> = {};
  keys.forEach((k) => { before[k] = msRec[k]; });
  const showBefore = L.showCustomSkins;
  const mapBefore: Record<string, string> = {};
  for (const mk in A.customSkinsMap) mapBefore[mk] = A.customSkinsMap[mk];
  const vkBefore: Record<string, string> = {};
  if (A.vanillaSkinKeys) for (const vk in A.vanillaSkinKeys) vkBefore[vk] = String(A.vanillaSkinKeys[vk]);
  const vmapBefore = window.VanillaSkinUrlMap;
  const C_OWN = 'https://example.invalid/lm-probe-own-custom.png', V_ID = 'https://example.invalid/lm-probe-vanilla.png';
  const stored = (): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem('ogarioSettings') || '{}') as Record<string, unknown>; } catch (e) { return {}; } };
  const box = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
  const flip = (id: string, on: boolean): void => { const el = box(id)!; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  /* what a renderer draws for a cell: its gate, then the one lookup */
  const gate = (): boolean => typeof lmSkinsShown === 'function' ? lmSkinsShown() : !!(ms.customSkins && L.showCustomSkins); /* (older versions: the old gate) */
  const draw = (nick: string, skin: string | null, own: boolean): string | null => gate() ? A.customSkinKey(nick, '#00ff00', skin, false, own) : null;
  function seed(): void {
    A.cacheCustomSkin('LMProbeMe', '#00ff00', C_OWN);         /* own custom skin, as onPlayerSpawn */
    L.vanillaskins('Albania', null, '#ff0000');                /* name skin (flag or free agar.io skin) */
    L.vanillaskins('LMProbeSpider', '%lmprobe', '#ff0000');    /* agar.io skin id */
  }
  try {
    window.VanillaSkinUrlMap = Object.assign({}, vmapBefore || {}, { '%lmprobe': V_ID });
    if (!box('vanillaSkins') || !box('customSkins')) throw new Error('skin checkboxes missing');
    flip('noSkins', false); flip('customSkins', true); flip('vanillaSkins', true); flip('ownVanillaSkin', false);
    seed();
    const flag = draw('Albania', null, false);
    if (!flag) fail.push('both on: no name skin (flag / free skin) for Albania');
    if (draw('LMProbeSpider', '%lmprobe', false) !== V_ID) fail.push('both on: no agar.io skin for a skin id');
    if (draw('LMProbeMe', '%lmprobe', true) !== C_OWN) fail.push('both on: own custom skin not drawn');

    /* the Settings switch */
    flip('vanillaSkins', false);
    seed();
    const settingsOff = { albania: draw('Albania', null, false), id: draw('LMProbeSpider', '%lmprobe', false), own: draw('LMProbeMe', '%lmprobe', true) };
    info.settingsOff = settingsOff;
    if (ms.vanillaSkins !== false) fail.push('Settings switch did not turn Vanilla skins off');
    if (settingsOff.albania || settingsOff.id) fail.push('Settings: Vanilla skins off still draws agar.io skins ' + JSON.stringify(settingsOff));
    if (settingsOff.own !== C_OWN) fail.push('Settings: Vanilla skins off lost the own custom skin');
    if (A.customSkinsMap.LMProbeMe !== C_OWN) fail.push('Settings: Vanilla skins off emptied the skins map');
    if (stored().vanillaSkins !== false) fail.push('Vanilla skins off is not saved');
    flip('ownVanillaSkin', true);
    flip('customSkins', false);
    if (draw('LMProbeMe', '%lmprobe', true) !== V_ID) fail.push('Own vanilla skin when no custom: the own agar.io skin is not drawn');
    if (draw('LMProbeSpider', '%lmprobe', false) !== null) fail.push('Own vanilla skin when no custom: other players got agar.io skins');
    flip('ownVanillaSkin', false); flip('customSkins', true); flip('vanillaSkins', true);

    /* the hotkey: both -> custom only -> vanilla only -> both */
    const hk = typeof hotkeysCommand === 'object' && hotkeysCommand && hotkeysCommand['hk-toggleSkins'];
    if (!hk) throw new Error('hk-toggleSkins missing');
    /* the toast of the last skins hotkey press: on screen, with the text of the mode entered */
    const toastIs = (label: string, k: string): void => {
      const want = lmT('pkg.q4.' + k), t = A._lmSkinsToast, got = t && t.length ? (t.find('.toast-message').text() || t.text()) : '';
      if (!want || want === 'pkg.q4.' + k || got !== want || !t || !t[0] || !document.body.contains(t[0])) fail.push(label + ': toast "' + got + '", expected "' + want + '"');
      const toasts = (info.toasts as string[] | undefined) || (info.toasts = []);
      toasts.push(got);
    };
    hk.keyDown();
    seed();
    if (!(ms.customSkins === true && ms.vanillaSkins === false && box('vanillaSkins')!.checked === false)) fail.push('hotkey 1: not custom only');
    if (draw('Albania', null, false) !== null || draw('LMProbeSpider', '%lmprobe', false) !== null) fail.push('hotkey 1 (custom only): agar.io skins still drawn');
    if (draw('LMProbeMe', '%lmprobe', true) !== C_OWN) fail.push('hotkey 1 (custom only): own custom skin lost');
    if (stored().vanillaSkins !== false || stored().customSkins !== true) fail.push('hotkey 1: not saved');
    toastIs('hotkey 1', 'skinsCustom');
    hk.keyDown();
    if (!(ms.customSkins === false && ms.vanillaSkins === true)) fail.push('hotkey 2: not vanilla only');
    toastIs('hotkey 2', 'skinsVanilla');
    if (draw('LMProbeSpider', '%lmprobe', false) !== V_ID || !draw('Albania', null, false)) fail.push('hotkey 2 (vanilla only): agar.io skins not drawn');
    if (draw('LMProbeMe', '%lmprobe', true) !== V_ID) fail.push('hotkey 2 (vanilla only): the own cell does not show its agar.io skin');
    hk.keyDown();
    if (!(ms.customSkins === true && ms.vanillaSkins === true)) fail.push('hotkey 3: not both');
    toastIs('hotkey 3', 'skinsBoth');
    /* Show/hide skins: off, then the mode shown again */
    const hkShow = hotkeysCommand['hk-showSkins'];
    if (!hkShow) throw new Error('hk-showSkins missing');
    hkShow.keyDown();
    toastIs('Show/hide skins off', 'skinsOff');
    hkShow.keyDown();
    toastIs('Show/hide skins on', 'skinsBoth');
    if (ms.noSkins !== false) fail.push('Show/hide skins twice: No skins still on');
    if (draw('LMProbeMe', '%lmprobe', true) !== C_OWN) fail.push('hotkey 3 (both): own custom skin lost');
  } catch (e) {
    const err = e as Error | null;
    fail.push(String((err && err.stack) || e).split('\n').slice(0, 3).join(' | '));
  } finally {
    try {
      keys.forEach((k) => { const el = box(k); if (el && el.checked !== !!before[k]) flip(k, !!before[k]); msRec[k] = before[k]; });
      L.showCustomSkins = showBefore;
      A.customSkinsMap = mapBefore;
      A.vanillaSkinKeys = vkBefore as unknown as typeof A.vanillaSkinKeys;
      if (vmapBefore === undefined) delete window.VanillaSkinUrlMap; else window.VanillaSkinUrlMap = vmapBefore;
      if (A.saveSettings) A.saveSettings(ms, 'ogarioSettings');
    } catch (e) { fail.push('restore: ' + e); }
  }
  return { fail, info };
})()
