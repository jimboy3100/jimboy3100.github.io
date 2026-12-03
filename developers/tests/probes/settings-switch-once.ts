// One real click on a Settings switch runs its setting once, with the new value. Switchery sent a
// change with the box's old value first (the box is in a label, which then ticks it), so every
// click ran the setting twice, first backwards.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const ms = window.defaultmapsettings, A = window.application;
  if (typeof window.__lmInput !== 'function') return { fail: ['the harness has no real input (window.__lmInput)'], info };
  const sleep = (t: number): Promise<void> => new Promise((r) => { setTimeout(r, t); });
  const frames = (): Promise<void> => new Promise((r) => { requestAnimationFrame(() => { requestAnimationFrame(() => { r(); }); }); });
  const mobile = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let seq = 0;
  const real = (x: number, y: number): Promise<boolean> => new Promise((res) => {
    const id = 'sw1-' + (++seq) + '-' + Date.now();
    const t = setTimeout(() => { res(false); }, 15000);
    window.__lmInputDone = (i: string) => { if (i === id) { clearTimeout(t); res(true); } };
    window.__lmInput!(JSON.stringify({ id, type: mobile ? 'tap' : 'click', x, y }));
  });
  const shown = (el: HTMLElement | null): boolean => !!(el && el.getClientRects().length && el.getBoundingClientRect().height > 0);
  const hc = document.getElementById('helloContainer'), ov = document.getElementById('overlays');
  const hcHidden = !shown(hc), ovHidden = !shown(ov);
  const activeTab = $('.menu-tabs li.active a').first();
  const aside: Array<[HTMLElement, string]> = [];
  $('.modal.in, .modal[style*="block"]').each(function (this: HTMLElement) { aside.push([this, this.style.display]); this.style.display = 'none'; });
  const keys = ['noNames'];
  const msRec = ms as unknown as Record<string, unknown>;
  const keep: Record<string, unknown> = {};
  keys.forEach((k) => { keep[k] = msRec[k]; });
  const calls: string[] = [];
  const origSet = A.setSettings;
  /* a click on the switch, as a player does (the Switchery knob in the setting's row) */
  const press = async (id: string): Promise<void> => {
    const sw = $('#' + id).closest('label').find('.switchery')[0] as HTMLElement | undefined;
    if (!sw) { fail.push('no switch for ' + id); return; }
    sw.scrollIntoView({ block: 'center' });
    await frames();
    const r = sw.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y) as (HTMLElement & { src?: string }) | null;
    if (!hit || !(hit === sw || sw.contains(hit))) fail.push(id + ': switch covered by ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className + (hit.src ? ' ' + String(hit.src).slice(0, 80) : '') : 'nothing'));
    calls.length = 0;
    await real(x, y);
    await sleep(400);
  };
  try {
    if (ovHidden) $(ov).show();
    if (hcHidden) $(hc).show();
    $('.settings-tab a').first().trigger('click');
    await sleep(300);
    A.setSettings = function (this: LmApplication, id: string, v: unknown): unknown {
      calls.push(id + '=' + v);
      return (origSet as unknown as (...args: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]);
    } as typeof A.setSettings;
    /* a plain switch: one call with the new value */
    const nn = ms.noNames;
    await press('noNames');
    info.noNames = calls.slice();
    if (calls.join() !== 'noNames=' + !nn) fail.push('one click on No names ran: ' + (calls.join(', ') || 'nothing') + ' (expected noNames=' + !nn + ' once)');
    await press('noNames');
    if (ms.noNames !== nn) fail.push('No names not back after a second click');
  } catch (e) {
    const err = e as Error | null;
    fail.push('error: ' + ((err && err.message) || e));
  } finally {
    A.setSettings = origSet;
    /* the settings as they were */
    keys.forEach((k) => {
      if (msRec[k] === keep[k]) return;
      const cb = document.getElementById(k) as HTMLInputElement | null;
      if (cb && cb.type === 'checkbox') { cb.checked = !!keep[k]; cb.dispatchEvent(new Event('change', { bubbles: true })); }
      else if ($('#' + k + '-slider').length) $('#' + k + '-slider').val(keep[k]).trigger('input').trigger('change');
      else msRec[k] = keep[k];
    });
    try { A.saveSettings(ms, 'ogarioSettings'); } catch (e) { }
    aside.forEach((a) => { a[0].style.display = a[1]; });
    if (activeTab.length) activeTab.trigger('click');
    if (hcHidden) $(hc).hide();
    if (ovHidden) $(ov).hide();
  }
  return { fail, info };
})()
