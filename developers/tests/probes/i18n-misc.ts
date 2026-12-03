// Page and phone texts from the language packs (developers/i18n/src/misc.json): the marked texts of
// play.html are filled, and a language change (Greek here) updates them, the profile name included
// only while it is "Guest". Puts English back at the end without saving it.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const L = window.LMi18n;
  if (!L || typeof window.lmT !== 'function') return { fail: ['LMi18n / lmT missing'] };
  const buy = document.getElementById('buy-boost');
  if (!buy || buy.getAttribute('data-i18n') !== 'misc.page.buy') fail.push('BUY button not marked');
  else if (buy.textContent !== lmT('misc.page.buy')) fail.push('BUY text ' + buy.textContent + ', pack ' + lmT('misc.page.buy'));
  const pv = document.querySelector('#region option[value="Private"]');
  if (pv && pv.textContent !== lmT('misc.page.private')) fail.push('Private option text ' + pv.textContent);
  const prev = L.lang();
  let done = false;
  L.setLang('el', { save: false }, () => { done = true; });
  for (let w = 0; w < 50 && !done; w++) await sleep(100);
  if (!done) fail.push('Greek did not load');
  else {
    const el = (k: string): string | null => L.has(k, 'el') ? lmT(k) : null;
    if (buy && buy.textContent !== el('misc.page.buy')) fail.push('BUY not Greek after the change: ' + buy.textContent);
    const name = document.getElementById('UserProfileName1');
    info.name = name && name.textContent;
    if (name && name.getAttribute('data-i18n') === 'misc.page.guest' && name.textContent !== el('misc.page.guest')) fail.push('Guest not Greek');
    const split = document.querySelector('#lm-mc-r [data-i18n="misc.mobile.split"]');
    if (window.LM_IS_MOBILE) {
      if (!split) fail.push('phone SPLIT label not marked');
      else if (split.textContent !== el('misc.mobile.split')) fail.push('SPLIT not Greek: ' + split.textContent);
      const lab = document.querySelector('#lm-sp [data-i18n="misc.mobile.joystick"]');
      if (!lab || lab.textContent !== el('misc.mobile.joystick')) fail.push('phone settings label not Greek');
    }
  }
  done = false;
  L.setLang(prev || 'en', { save: false }, () => { done = true; });
  for (let w2 = 0; w2 < 50 && !done; w2++) await sleep(100);
  if (buy && buy.textContent !== lmT('misc.page.buy')) fail.push('BUY did not return to ' + (prev || 'en'));
  return { fail, info };
})()
