// Hotkey commands are defined and the hotkeys table is populated.
(async () => {
  let fail: string[] = [];
  const info: Record<string, unknown> = {};
  if (typeof hotkeysCommand !== 'object' || !hotkeysCommand) return { fail: ['hotkeysCommand missing'] };
  if (typeof hotkeys !== 'object' || !hotkeys) return { fail: ['hotkeys missing'] };
  const ids = Object.keys(hotkeysCommand);
  info['commands'] = ids.length;
  const bound = Object.keys(hotkeys).length;
  info['bound'] = bound;
  if (ids.length < 50) fail.push('only ' + ids.length + ' hotkey commands');
  if (bound < 20) fail.push('only ' + bound + ' bound hotkeys');
  ids.forEach((id) => {
    const c = hotkeysCommand[id]!; // id is one of its own keys
    let label: string;
    try { label = c.label; } catch (e) { fail.push(id + ': label throws ' + e); return; }
    if (typeof label !== 'string' || !label) fail.push(id + ': no label');
    if (typeof c.defaultKey !== 'string') fail.push(id + ': defaultKey not a string');
    if (c.keyDown != null && typeof c.keyDown !== 'function') fail.push(id + ': keyDown not a function');
    if (c.keyUp != null && typeof c.keyUp !== 'function') fail.push(id + ': keyUp not a function');
  });
  Object.keys(hotkeys).forEach((k) => {
    if (k !== 'spec-messageKey' && k !== 'spec-freeSpectate' && k !== '' && !(hotkeys[k]! in hotkeysCommand)) fail.push('key ' + k + ' bound to unknown ' + hotkeys[k]);
  });
  info['rows'] = $('#hotkeys-cfg').find('input').length;
  // #197: the keys are in the menu's Hotkeys tab (a scrolling panel with a Restore row), not a window
  if (!$('#main-menu > #hotkeys.menu-panel > .submenu-panel > #hotkeys-cfg').length) fail.push('#hotkeys-cfg not in the Hotkeys tab panel');
  if (!$('#hotkeys > .restore-settings > #reset-hotkeys').length) fail.push('Restore row missing');
  if ($('#hotkeys-cfg .custom-key-in').filter(function (this: HTMLElement) { return this.className !== 'custom-key-in form-control input-sm'; }).length) fail.push('key field class changed');
  // #197 review: the headings' help is a focusable bootstrap tip; the menu hidden on any path leaves no key field focused
  const heads = $('#hotkeys-cfg .lm-hk-head[data-lm-sec]');
  info['helpHeads'] = heads.length;
  if (heads.length !== 2) fail.push('expected 2 Hotkeys headings, found ' + heads.length);
  heads.each(function (this: HTMLElement) {
    if (this.getAttribute('tabindex') !== '0') fail.push('heading ' + this.getAttribute('data-lm-sec') + ' not focusable');
    if (!$(this).data('bs.tooltip')) fail.push('heading ' + this.getAttribute('data-lm-sec') + ' has no tip');
  });
  if ($('#reset-hotkeys').text() !== lmT('pkg.hksave.restore')) fail.push('Restore text is ' + JSON.stringify($('#reset-hotkeys').text()));
  const ov = document.getElementById('overlays');
  const field = document.querySelector('#hotkeys-cfg .custom-key-in') as HTMLInputElement | null;
  if (ov && field) {
    const was = ov.style.display;
    $('.hotkeys-link').first().trigger('click');
    field.focus();
    const focusedBefore = document.activeElement === field;
    $('#overlays').hide();
    await new Promise((r) => setTimeout(r, 120));
    info['hideBlur'] = { focusedBefore, focusedAfter: document.activeElement === field };
    if (focusedBefore && document.activeElement === field) fail.push('a key field kept the focus after the menu was hidden');
    ov.style.display = was;
    $('a[href="#main-panel"]').first().trigger('click');
  }
  // #197 review R06/R07/R08 with real key events and the real bootstrap tip (menu shown, Hotkeys tab open)
  try {
    const w8 = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    const ovEl = document.getElementById('overlays');
    const head = document.querySelector('#hotkeys-cfg .lm-hk-head[data-lm-sec="lmHkKeyboard"]') as HTMLElement | null;
    if (ovEl && head) {
      const ovWas = ovEl.style.display;
      ovEl.style.display = 'block';
      $('.hotkeys-link').first().trigger('click'); await w8(150);
      const tipText = (): string => { const id = head.getAttribute('aria-describedby'); const t = id ? document.getElementById(id) : null; return t ? String(t.querySelector('.tooltip-inner')!.textContent) : ''; };
      // R06: Tab, Enter and Space on the focused heading run no command (the bound commands are watched)
      const watched: Record<string, number> = {};
      const restoreCmds: Array<() => void> = [];
      ['TAB', 'ENTER', 'SPACE'].forEach((k) => {
        const id = hotkeys[k];
        const c = id ? hotkeysCommand[id] : null;
        if (c && typeof c.keyDown === 'function') { const kd = c.keyDown; watched[k] = 0; c.keyDown = function () { watched[k]!++; }; restoreCmds.push(() => { c.keyDown = kd; }); }
      });
      head.focus(); await w8(400);
      const r06: Record<string, boolean> = {};
      for (const [key, code] of [['Tab', 9], ['Enter', 13], [' ', 32]] as Array<[string, number]>) {
        const ev = new KeyboardEvent('keydown', { key, keyCode: code, which: code, bubbles: true, cancelable: true } as KeyboardEventInit);
        head.dispatchEvent(ev);
        document.dispatchEvent(new KeyboardEvent('keyup', { key, keyCode: code, which: code, bubbles: true } as KeyboardEventInit));
        r06[key === ' ' ? 'Space' : key] = key === 'Tab' ? !ev.defaultPrevented : true;
      }
      restoreCmds.forEach((f) => f());
      info['r197watched'] = watched;
      if (Object.keys(watched).some((k) => watched[k]! > 0)) fail.push('#197 R06 a gameplay command ran from the focused heading: ' + JSON.stringify(watched));
      if (!r06['Tab']) fail.push('#197 R06 Tab on the heading was cancelled (no focus move)');
      // R08: focus shows; Enter keeps it, Enter again closes; click opens and keeps, a second click closes
      // a headless page without the window focus fires no focus / blur events for focus(): they are sent as the browser does
      head.dispatchEvent(new FocusEvent('blur')); await w8(400);
      if (tipText()) fail.push('#197 R08 tip still open after blur');
      head.dispatchEvent(new FocusEvent('focus')); await w8(400);
      const onFocus = !!tipText();
      head.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true } as KeyboardEventInit)); await w8(400);
      const kept = !!tipText();
      head.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true } as KeyboardEventInit)); await w8(400);
      const closedByKey = !tipText();
      head.click(); await w8(400);
      const clickOpen = !!tipText();
      head.click(); await w8(400);
      const clickClosed = !tipText();
      if (!onFocus || !kept || !closedByKey || !clickOpen || !clickClosed) fail.push('#197 R08 tip state ' + JSON.stringify({ onFocus, kept, closedByKey, clickOpen, clickClosed }));
      // R07: the open tip shows the new language at once
      const i18n = window.LMi18n;
      if (i18n && typeof i18n.setLang === 'function') {
        head.click(); await w8(400);
        const lang0 = i18n.lang(), other = lang0 === 'el' ? 'de' : 'el';
        const t0 = tipText();
        await new Promise<void>((r) => { i18n.setLang(other, () => r()); setTimeout(r, 3000); }); await w8(300);
        const t1 = tipText();
        if (!t1 || t1 === t0 || t1.indexOf(lmT('settings.hk-inst-assign')) < 0) fail.push('#197 R07 the open tip did not change language: ' + JSON.stringify([t0.slice(0, 30), t1.slice(0, 30)]));
        await new Promise<void>((r) => { i18n.setLang(lang0, () => r()); setTimeout(r, 3000); }); await w8(300);
        head.click(); await w8(400);
      }
      head.dispatchEvent(new FocusEvent('blur')); head.blur();
      ovEl.style.display = ovWas;
      $('a[href="#main-panel"]').first().trigger('click');
    } else info['r197Skipped'] = 'no overlays or heading';
  } catch (e) { fail.push('#197 review probe: ' + e); }
  // #197 R09: on a phone (LMmobile loaded) a dismissal that hides only the menu inside #overlays (MC's hideMenu, the start of a
  // Play fade) is "hidden" for LMmobile at once: lm-menu off, lm-mobile-playing on for a touch-only phone; shown again: back
  try {
    const host = window._lmMobileHost, hc = document.getElementById('helloContainer'), ov = document.getElementById('overlays');
    const app = window.application;
    if (host && hc && ov && app && typeof app._lmMenuVisibleNow === 'function') {
      const w8 = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
      const ovWas = ov.style.display, hcWas = hc.style.display;
      ov.style.display = 'block'; hc.style.display = 'block'; await w8(200);
      const before = { core: app._lmMenuVisibleNow(), menu: document.body.classList.contains('lm-menu') };
      hc.style.display = 'none'; await w8(200);
      const hidden = { core: app._lmMenuVisibleNow(), menu: document.body.classList.contains('lm-menu'), ovLaidOut: ov.getClientRects().length > 0 };
      hc.style.display = 'block'; await w8(200);
      const again = { core: app._lmMenuVisibleNow(), menu: document.body.classList.contains('lm-menu') };
      ov.style.display = ovWas; hc.style.display = hcWas; await w8(200);
      info['r197R09'] = { before, hidden, again };
      if (!before.core || !before.menu) fail.push('#197 R09 the shown menu is not lm-menu: ' + JSON.stringify(before));
      if (hidden.core || hidden.menu) fail.push('#197 R09 the menu inside hidden (overlay laid out) still counts as shown on the phone: ' + JSON.stringify(hidden));
      if (!again.core || !again.menu) fail.push('#197 R09 the menu shown again is not lm-menu: ' + JSON.stringify(again));
    } else info['r197R09Skipped'] = 'no LMmobile host';
  } catch (e) { fail.push('#197 R09 probe: ' + e); }
  // #248: seven category tabs over the one list; each shows only its rows, every command is in one category, a jump opens its category
  try {
    const hs = window.hotkeysSetup;
    const ov248 = document.getElementById('overlays'), ov248Was = ov248 ? ov248.style.display : '';
    if (ov248) ov248.style.display = 'block';
    $('.hotkeys-link').first().trigger('click');
    await new Promise((r) => setTimeout(r, 600));
    const links = Array.from(document.querySelectorAll('#hotkeys > .submenu-tabs.lm-hk-cats a[data-lm-hk-cat]')) as HTMLElement[];
    const rows = Array.from(document.querySelectorAll('#hotkeys-cfg > [data-lm-hk-cat]')) as HTMLElement[];
    const untagged = Array.from(document.querySelectorAll('#hotkeys-cfg > .row:not([data-lm-hk-cat])')).length;
    const fieldIds = Array.from(document.querySelectorAll('#hotkeys-cfg .custom-key-in')).map((e) => e.id);
    const missing = ids.filter((id) => fieldIds.indexOf(id) < 0);
    const dup = fieldIds.filter((v, i) => fieldIds.indexOf(v) !== i);
    if (links.length !== 7) fail.push('#248 expected 7 Hotkeys category tabs, found ' + links.length);
    if (untagged || missing.length || dup.length) fail.push('#248 rows ' + JSON.stringify({ untagged, missing, dup }));
    const shown: Record<string, number> = {};
    for (const a of links) {
      a.click();
      const c = a.getAttribute('data-lm-hk-cat') || '';
      const vis = rows.filter((r) => r.getClientRects().length > 0);
      shown[c] = vis.length;
      if (!vis.length || vis.some((r) => r.getAttribute('data-lm-hk-cat') !== c)) fail.push('#248 category ' + c + ' shows other rows or none');
      if (a.getAttribute('aria-selected') !== 'true' || !a.classList.contains('active')) fail.push('#248 tab ' + c + ' not marked');
    }
    info['hkCats'] = shown;
    if (window.LMSmallTools && typeof window.LMSmallTools['jump'] === 'function' && hs) {
      window.LMSmallTools['jump']('hk-bots-ai');
      if (hs._lmHkCat !== 'bots') fail.push('#248 a jump to hk-bots-ai opened ' + hs._lmHkCat);
    }
    // #248 review HK248-R01: a focused category tab by the keyboard: Left / Right move the focus and the category
    // (wrapping), Home / End the first / last, Up / Down stay; none runs the team command bound to it (arrows by default)
    const spied: string[] = [], kept: [LmHotkeyCommand, LmHotkeyCommand['keyDown']][] = [];
    ['LEFT', 'RIGHT', 'UP', 'DOWN', 'HOME', 'END'].forEach((k) => {
      const id = hotkeys[k], c = id ? hotkeysCommand[id] : undefined;
      if (id && c) { kept.push([c, c.keyDown]); c.keyDown = () => { spied.push(k + ':' + id); }; }
    });
    try {
      const keyOn = (el: HTMLElement, key: string, keyCode: number) => {
        el.focus();
        for (const type of ['keydown', 'keyup']) {
          const ev = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
          Object.defineProperty(ev, 'keyCode', { get: () => keyCode });
          Object.defineProperty(ev, 'which', { get: () => keyCode });
          el.dispatchEvent(ev);
        }
      };
      const n = links.length, at = (i: number) => links[((i % n) + n) % n]!;
      const want = (el: HTMLElement, what: string) => {
        if (document.activeElement !== el || !hs || hs._lmHkCat !== el.getAttribute('data-lm-hk-cat') || el.getAttribute('aria-selected') !== 'true')
          fail.push('#248 R01 ' + what + ': focus ' + (document.activeElement && document.activeElement.getAttribute('data-lm-hk-cat')) + ', category ' + (hs && hs._lmHkCat));
      };
      links.forEach((a, i) => { keyOn(a, 'ArrowRight', 39); want(at(i + 1), 'Right from ' + i); });
      links.forEach((a, i) => { keyOn(a, 'ArrowLeft', 37); want(at(i - 1), 'Left from ' + i); });
      keyOn(at(3), 'Home', 36); want(at(0), 'Home');
      keyOn(at(3), 'End', 35); want(at(n - 1), 'End');
      at(2).click(); keyOn(at(2), 'ArrowUp', 38); keyOn(at(2), 'ArrowDown', 40); want(at(2), 'Up / Down');
      info['hkCatKeys'] = { spied: spied.slice() };
      if (spied.length) fail.push('#248 R01 a focused category tab ran commands: ' + spied.join());
    } finally { kept.forEach(([c, fn]) => { c.keyDown = fn; }); }
    if (links[0]) links[0].click();
    $('a[href="#main-panel"]').first().trigger('click');
    if (ov248) ov248.style.display = ov248Was;
  } catch (e) { fail.push('#248 probe: ' + e); }
  // #248 review HK248-R03: each shown row's default key text (its Range rectangle) stays inside the Default column, left of
  // Assigned, at the text scales 1, 1.3 and 1.6 (accessibility.js); BACKSPACE, CTRL+Q and CTRL+M among the rows measured;
  // the text is whole, shown (no clipping or hiding) and its full name the cell's title
  try {
    const a11y = window.LMAccessibility;
    const st = (window.legendmod5 || window.defaultmapsettings || {}) as Record<string, unknown>;
    const scaleWas = st['a11yTextScale'];
    const ovR3 = document.getElementById('overlays'), ovR3Was = ovR3 ? ovR3.style.display : '';
    if (ovR3) ovR3.style.display = 'block';
    $('.hotkeys-link').first().trigger('click');
    await new Promise((r) => setTimeout(r, 300));
    const links = Array.from(document.querySelectorAll('#hotkeys > .submenu-tabs.lm-hk-cats a[data-lm-hk-cat]')) as HTMLElement[];
    const worst: Record<string, number> = {}, seen: Record<string, boolean> = {};
    const must = ['hk-serverSearch', 'hk-comm26', 'hk-comm27'];
    try {
      for (const k of [1, 1.3, 1.6]) {
        st['a11yTextScale'] = k;
        if (a11y && typeof a11y.sync === 'function') a11y.sync(true);
        await new Promise((r) => setTimeout(r, 50));
        for (const a of links) {
          a.click();
          const rows = Array.from(document.querySelectorAll('#hotkeys-cfg > .row')) as HTMLElement[];
          for (const row of rows) {
            if (!row.getClientRects().length) continue;
            const cell = row.querySelector('.default-key') as HTMLElement | null, assigned = row.querySelector('.custom-key') as HTMLElement | null;
            const field = row.querySelector('.custom-key-in') as HTMLElement | null;
            if (!cell || !assigned || !field) continue;
            const name = (cell.textContent || '');
            if (!name) continue;
            const id = field.id;
            const range = document.createRange();
            range.selectNodeContents(cell);
            const tr = range.getBoundingClientRect(), cr = cell.getBoundingClientRect(), ar = assigned.getBoundingClientRect();
            const into = Math.round((tr.right - Math.min(cr.right, ar.left)) * 100) / 100;
            const cs = getComputedStyle(cell);
            if (into > 0.5) fail.push('#248 R03 ' + id + ' default ' + name + ' at ' + k + ': ' + into + 'px into Assigned');
            if (tr.width <= 0 || tr.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none' || cs.textOverflow === 'ellipsis' || cs.overflow === 'hidden' || cs.whiteSpace === 'nowrap')
              fail.push('#248 R03 ' + id + ' default ' + name + ' at ' + k + ' is cut or hidden ' + JSON.stringify({ w: tr.width, h: tr.height, v: cs.visibility, o: cs.overflow, ws: cs.whiteSpace }));
            if (cell.getAttribute('title') !== name) fail.push('#248 R03 ' + id + ' default title ' + JSON.stringify(cell.getAttribute('title')) + ' for ' + name);
            worst[k] = Math.max(worst[k] || 0, into);
            if (must.indexOf(id) >= 0) seen[id + '@' + k] = true;
          }
        }
      }
    } finally {
      st['a11yTextScale'] = scaleWas;
      if (a11y && typeof a11y.sync === 'function') a11y.sync(true);
      if (links[0]) links[0].click();
      $('a[href="#main-panel"]').first().trigger('click');
      if (ovR3) ovR3.style.display = ovR3Was;
    }
    info['hkR03'] = { worst, seen: Object.keys(seen).length };
    if (Object.keys(seen).length !== 9) fail.push('#248 R03 not every long default measured at the 3 scales: ' + Object.keys(seen).join());
  } catch (e) { fail.push('#248 R03 probe: ' + e); }
  if (fail.length > 20) fail = fail.slice(0, 20).concat(['...']);
  return { fail, info };
})()
