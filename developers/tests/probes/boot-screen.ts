// Loading screen (play.html #lm-boot): shown while the scripts load, gone once the menu is there,
// and it blocks clicks until actual init and required scripts are ready.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 40 && document.getElementById('lm-boot'); w++) await sleep(250);
  const boot = document.getElementById('lm-boot');
  info['gone'] = !boot;
  if (boot) fail.push('loading screen still there after the page loaded (opacity ' + boot.style.opacity + ')');
  if (typeof window._lmBootHide !== 'function') fail.push('_lmBootHide missing: the loading screen script did not run');
  const status = window._lmBootStatus;
  info['status'] = status;
  if (!status || status.stage !== 'ready' || status.initState !== 'ready' || status.pending || status.failed || status.executionFailed || !((status.loaded || 0) > 5) || status.loaded !== status.required) fail.push('boot counters/readiness inconsistent');
  if (!document.getElementById('main-menu')) fail.push('no #main-menu (the screen waits for it)');
  /* its text is in the language chosen in Legend Mod (languagemod), when one was chosen */
  let lm = 0;
  try { lm = parseInt(localStorage.getItem('languagemod') || '', 10) || 0; } catch (e) { }
  info['lang'] = window._lmBootLang;
  if (!(typeof window._lmBootLang === 'number' && window._lmBootLang >= 1 && window._lmBootLang <= 16)) fail.push('loading screen language not set (' + window._lmBootLang + ')');
  else if (lm >= 1 && lm <= 16 && window._lmBootLang !== lm) fail.push('loading screen language ' + window._lmBootLang + ', chosen ' + lm);
  return { fail, info };
})()
