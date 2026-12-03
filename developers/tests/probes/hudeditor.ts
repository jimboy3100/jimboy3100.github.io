// HUD editor: nothing applied without a layout; the editor opens and fits the screen, the
// leaderboard is dragged, saved, the default HUD comes back, the layout is re-applied, off-screen
// values are clamped, Reset (one box, all) works; at the end everything is as before.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  /* the module is a script tag of its own, loaded after the game started (bounded wait) */
  for (let hw = 0; hw < 100 && !window.LMHudEditor; hw++) await sleep(100);
  interface HudRect { l: number; t: number; w: number; h: number }
  interface HudEntry { h?: string; v?: string; x?: number; y?: number; s?: number }
  interface HudEditorExt {
    active(): string;
    open(): void;
    get(name: string): { c: Record<string, HudEntry> } | null;
    applyLayout(name: string, save?: boolean): void;
    saveLayout(name: string, data: Record<string, unknown>): void;
    deleteLayout(name: string): void;
    refreshNow(): void;
    components: Array<{ id: string }>;
    owns(id: string): boolean;
    _internal: { reset(): void };
  }
  interface HudEditorUIExt {
    isOpen(): boolean;
    close(save?: boolean): void;
    _measure(id: string): { ghost?: boolean; union: { left: number; top: number; width: number; height: number } } | null;
    _draft(): Record<string, HudEntry | undefined>;
  }
  const HE = window.LMHudEditor as unknown as HudEditorExt | undefined;
  if (!HE) return { fail: ['LMHudEditor missing (ogario/modules/hudeditor.js not loaded)'] };
  const KEY = 'lmHudLayouts';
  let savedRaw: string | null = null;
  try { savedRaw = localStorage.getItem(KEY); } catch (e) { }
  const ui = (): HudEditorUIExt | undefined => window.LMHudEditorUI as unknown as HudEditorUIExt | undefined;
  const isOpen = (): boolean => !!(ui() && ui()!.isOpen());
  const rect = (el: HTMLElement): HudRect => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const near = (a: HudRect, b: HudRect, tol: number): boolean => Math.abs(a.l - b.l) <= tol && Math.abs(a.t - b.t) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.h - b.h) <= tol;
  const openEditor = async (): Promise<boolean> => {
    HE.open();
    for (let i = 0; i < 50 && !isOpen(); i++) await sleep(100);
    await sleep(450);
    return isOpen();
  };
  const click = (sel: string): boolean => { const b = document.querySelector(sel) as HTMLElement | null; if (!b) { fail.push(sel + ' missing'); return false; } b.click(); return true; };
  const allOnScreen = (what: string): void => {
    const bad: string[] = [];
    HE.components.forEach((c) => {
      /* the popups grow with the number of toasts: only checked where a layout places them */
      if (c.id === 'popups' && !HE.owns('popups')) return;
      const m = ui() && ui()!._measure(c.id);
      if (!m || m.ghost) return;
      const u = m.union;
      if (u.left < -1 || u.top < -1 || u.left + u.width > innerWidth + 1 || u.top + u.height > innerHeight + 1)
        bad.push(c.id + ' [' + [u.left, u.top, u.width, u.height].map(Math.round).join(',') + ']');
    });
    if (bad.length) fail.push(what + ': off screen ' + bad.join(' '));
  };

  if (HE.active()) fail.push('a layout is active by default');
  if (document.getElementById('lm-hud-layout')) fail.push('layout stylesheet present without a layout');
  if (window.hotkeysCommand && hotkeysCommand['hk-hudEditor']) fail.push('hotkey hk-hudEditor still there (removed)');
  if (!document.getElementById('lm-he-open')) fail.push('Edit HUD button missing in Theme > HUD');
  const lb = document.getElementById('leaderboard-hud');
  if (!lb) return { fail: fail.concat(['#leaderboard-hud missing']) };
  /* The leaderboard is live: rows come and go (sent by the server, cleared by a reconnect) and a
   * phone fits the box to its rows every 2.5 s (LMmobile fitLeaderboard), so a rect taken earlier
   * only holds while the content and the page's own scale are the same. Otherwise the box is checked
   * by its anchor: the normal place is the top right corner; a moved box keeps the edge or centre
   * its layout entry is anchored to, and its width (the layout sets its scale). Either way no layout
   * rule is left on the normal box and the page's own transform is given back. */
  const lbSig = (): string => { const d = document.getElementById('leaderboard-data'); return [lb.offsetWidth, lb.offsetHeight, d ? d.offsetWidth : 0, d ? d.offsetHeight : 0, lb.style.transform].join(); };
  const lbNow = (): { r: HudRect; sig: string } => ({ r: rect(lb), sig: lbSig() });
  const changed = (ref: { r: HudRect; sig: string }, what: string): boolean => {
    if (lbSig() === ref.sig) return false;
    const list = (info.lbChanged as string[] | undefined) || (info.lbChanged = []);
    list.push(what + ' ' + ref.sig + ' > ' + lbSig());
    return true;
  };
  const atHome = (what: string): boolean => {
    const r = rect(lb), b = before.r, css = document.getElementById('lm-hud-layout');
    if (lb.dataset.lmHeT != null || (css && (css.textContent || '').indexOf('#leaderboard-hud{') >= 0)) return false;
    if (!changed(before, what)) return near(r, b, 2);
    return Math.abs(r.l + r.w - b.l - b.w) <= 2 && Math.abs(r.t - b.t) <= 2;
  };
  /* the point of a box a layout entry keeps: its left / right edge or centre, top / bottom or centre */
  const ax = (q: HudRect, e: HudEntry): number => e.h === 'l' ? q.l : e.h === 'r' ? q.l + q.w : q.l + q.w / 2;
  const ay = (q: HudRect, e: HudEntry): number => e.v === 't' ? q.t : e.v === 'b' ? q.t + q.h : q.t + q.h / 2;
  const atMoved = (what: string): boolean => {
    const r = rect(lb), b = moved!.r, l = HE.get('Probe layout'), e = l && l.c.leaderboard;
    if (!changed(moved!, what)) return near(r, b, 2);
    if (!e || !e.h) return false;
    return Math.abs(ax(r, e) - ax(b, e)) <= 2 && Math.abs(ay(r, e) - ay(b, e)) <= 2 && Math.abs(r.w - b.w) <= 2;
  };
  /* a phone: the phone code (LMmobile) is loaded and has fitted the leaderboard (it does every 2.5 s
   * and on resize), so the normal place is the phone one */
  if (matchMedia('(pointer: coarse)').matches) {
    const tw = Date.now();
    const host = (): { reposition?: () => void } | undefined => window._lmMobileHost as unknown as { reposition?: () => void } | undefined;
    while (!(host() && host()!.reposition) && Date.now() - tw < 20000) await sleep(100);
    info.phoneWait = Date.now() - tw;
    if (host() && host()!.reposition) host()!.reposition!();
  }
  const before = lbNow();
  let moved: { r: HudRect; sig: string } | null = null;
  info.viewport = [innerWidth, innerHeight];
  info.lbBefore = before.r;

  try {
    if (!(await openEditor())) { fail.push('editor did not open'); return { fail, info }; }
    const panel = document.getElementById('lm-he-p')!;
    const pr = panel.getBoundingClientRect();
    info.panel = [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)];
    if (pr.left < 0 || pr.top < 0 || pr.right > innerWidth + 1 || pr.bottom > innerHeight + 1) fail.push('editor panel does not fit the screen');
    ['.lm-he-done', '.lm-he-x'].forEach((s) => {
      const b = panel.querySelector(s), r = b && b.getBoundingClientRect();
      if (!r || r.width < 28 || r.height < 28) fail.push(s + ' too small for touch');
    });
    const rows = panel.querySelectorAll('.lm-he-c').length;
    if (rows !== HE.components.length) fail.push('component list has ' + rows + ' rows');
    /* phones fold the full stats line (shown by a tap on the phone stats): it can still be placed */
    const phStats = document.getElementById('lm-stats'), stEl = document.getElementById('stats-hud');
    info.phone = !!phStats;
    if (phStats && stEl && stEl.getBoundingClientRect().width < 1) {
      const sm = ui()!._measure('stats');
      if (!sm || !sm.ghost) fail.push('phone: the folded stats line has no frame (cannot be placed)');
    }
    /* every frame can be grabbed: at its centre it is on top, or a smaller frame lies over it */
    const fArea = (el: HTMLElement): number => el.offsetWidth * el.offsetHeight;
    Array.prototype.forEach.call(document.querySelectorAll('#lm-he .lm-he-f'), (f: HTMLElement) => {
      if (f.style.display === 'none') return;
      const b = f.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return;
      const hit = document.elementFromPoint(x, y) as HTMLElement | null;
      const hf = hit && hit.closest ? hit.closest('.lm-he-f') as HTMLElement | null : null;
      /* the panel, or the popups themselves (they are drawn above the editor) */
      if (hit && hit.closest && (hit.closest('#lm-he-p') || hit.closest('#toast-container'))) return;
      if (hf !== f && !(hf && fArea(hf) < fArea(f))) fail.push('frame ' + f.getAttribute('data-id') + ' covered by ' + (hf ? hf.getAttribute('data-id') : (hit && (hit.id || hit.className))));
    });
    /* the frame names are readable: no label on another label or under a resize handle (boxes that
     * share a corner drew their labels at the same spot) */
    interface BoxRect { id: string | null; l: number; t: number; r: number; b: number }
    const labs: BoxRect[] = [], hds: BoxRect[] = [];
    const rr = (el: Element): BoxRect => {
      const b = el.getBoundingClientRect();
      return { id: (el.parentNode as HTMLElement).getAttribute('data-id'), l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    Array.prototype.forEach.call(document.querySelectorAll('#lm-he .lm-he-f'), (f: HTMLElement) => {
      if (f.style.display === 'none') return;
      const lab = f.querySelector('.lm-he-l');
      if (lab) labs.push(rr(lab));
      const h = f.querySelector('.lm-he-rs');
      if (h && getComputedStyle(h).display !== 'none') hds.push(rr(h));
    });
    const over = (a: BoxRect, b: BoxRect): boolean => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    labs.forEach((a, i) => {
      labs.forEach((b, j) => { if (i < j && over(a, b)) fail.push('label ' + a.id + ' overlaps label ' + b.id); });
      hds.forEach((h) => { if (over(a, h)) fail.push('label ' + a.id + ' under the handle of ' + h.id); });
      if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1) fail.push('label ' + a.id + ' off screen');
    });
    const frame = document.querySelector('#lm-he .lm-he-f[data-id="leaderboard"]') as HTMLElement | null;
    if (!frame || frame.style.display === 'none') fail.push('no frame for the leaderboard');
    else {
      const fb = frame.getBoundingClientRect(), r0 = rect(lb);
      const x0 = fb.left + fb.width / 2, y0 = fb.top + Math.min(30, fb.height / 2);
      const dx = -Math.round(innerWidth * 0.3), dy = 30;
      const pe = (type: string, x: number, y: number): void => {
        frame.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      };
      pe('pointerdown', x0, y0);
      pe('pointermove', x0 + dx / 2, y0 + dy / 2);
      pe('pointermove', x0 + dx, y0 + dy);
      pe('pointerup', x0 + dx, y0 + dy);
      await sleep(60);
      moved = lbNow();
      const mr = moved.r;
      info.lbMoved = mr;
      /* measured at the point the new entry keeps (the same as left / top while the rows stay the same) */
      const de = ui()!._draft().leaderboard;
      if (!de || !de.h) fail.push('drag not in the draft');
      else if (Math.abs(ax(mr, de) - ax(r0, de) - dx) > 12 || Math.abs(ay(mr, de) - ay(r0, de) - dy) > 12) fail.push('leaderboard did not follow the drag (' + Math.round(ax(mr, de) - ax(r0, de)) + ',' + Math.round(ay(mr, de) - ay(r0, de)) + ' for ' + dx + ',' + dy + ', ' + JSON.stringify(r0) + ' > ' + JSON.stringify(mr) + ')');
      const fb2 = frame.getBoundingClientRect();
      if (Math.abs(fb2.left - lb.getBoundingClientRect().left) > 80) fail.push('frame did not follow the box');
    }
    allOnScreen('while editing');
    (document.querySelector('#lm-he-p .lm-he-name') as HTMLInputElement).value = 'Probe layout';
    click('#lm-he-p .lm-he-save');
    if (HE.active() !== 'Probe layout') fail.push('Save did not activate the layout (' + HE.active() + ')');
    click('#lm-he-p .lm-he-done');
    await sleep(80);
    if (isOpen()) fail.push('Done did not close the editor');
    if (document.getElementById('lm-he')) fail.push('editor overlay left behind');
    if (moved && !atMoved('closed')) fail.push('saved layout not kept after closing (' + JSON.stringify(rect(lb)) + ')');

    HE.applyLayout('', true);
    await sleep(30);
    if (document.getElementById('lm-hud-layout')) fail.push('default HUD: stylesheet still there');
    if (!atHome('default HUD')) fail.push('default HUD: leaderboard not back (' + JSON.stringify(rect(lb)) + ')');
    HE.applyLayout('Probe layout', true);
    await sleep(30);
    if (moved && !atMoved('re-applied')) fail.push('re-applied layout differs (' + JSON.stringify(rect(lb)) + ')');

    /* saved far off screen (another screen size): clamped on apply */
    HE.saveLayout('Probe far', {
      leaderboard: { h: 'l', x: 9000, v: 'b', y: -9000, s: 1 },
      minimap: { h: 'r', x: -500, v: 't', y: 9000, s: 2 },
      stats: { h: 'c', x: 9000, v: 'c', y: 0, s: 1 },
      chatBox: { h: 'l', x: -300, v: 'b', y: 5000, s: 1.5 },
      time: { h: 'r', x: 3000, v: 'b', y: 3000, s: 3 }
    });
    HE.applyLayout('Probe far', true);
    await sleep(60);
    allOnScreen('far layout');

    /* Reset one box (Cancel keeps the saved layout), then Reset all + Done */
    HE.applyLayout('Probe layout', true);
    if (!(await openEditor())) fail.push('editor did not open again');
    else {
      const rb = document.querySelector('#lm-he-p .lm-he-c[data-id="leaderboard"] .lm-he-b:last-child') as HTMLElement | null;
      if (!rb) fail.push('reset button missing');
      else {
        rb.click();
        await sleep(30);
        if (ui()!._draft().leaderboard) fail.push('reset did not drop the leaderboard');
        if (!atHome('reset')) fail.push('reset: leaderboard not at its normal place (' + JSON.stringify(rect(lb)) + ')');
      }
      click('#lm-he-p .lm-he-x');
      await sleep(30);
      if (HE.active() !== 'Probe layout' || (moved && !atMoved('cancel'))) fail.push('Cancel did not keep the saved layout');
    }
    if (!(await openEditor())) fail.push('editor did not open a third time');
    else {
      click('#lm-he-p .lm-he-resetall');
      await sleep(30);
      if (Object.keys(ui()!._draft()).length) fail.push('Reset all left entries');
      if (!atHome('reset all')) fail.push('Reset all: leaderboard not back (' + JSON.stringify(rect(lb)) + ')');
      click('#lm-he-p .lm-he-done');
      await sleep(30);
      if (document.getElementById('lm-hud-layout')) fail.push('empty layout still writes a stylesheet');
    }
    allOnScreen('after reset');
  } finally {
    try { if (isOpen()) ui()!.close(false); } catch (e) { fail.push('close: ' + e); }
    HE.applyLayout('', true);
    HE.deleteLayout('Probe layout');
    HE.deleteLayout('Probe far');
    try { if (savedRaw === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, savedRaw); } catch (e) { }
    HE._internal.reset();
    HE.refreshNow();
  }
  if (document.getElementById('lm-hud-layout')) fail.push('stylesheet left after the probe');
  if (!atHome('end')) fail.push('leaderboard not back at the end (' + JSON.stringify(rect(lb)) + ')');
  return { fail, info };
})()
