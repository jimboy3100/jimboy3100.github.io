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
  if (fail.length > 20) fail = fail.slice(0, 20).concat(['...']);
  return { fail, info };
})()
