/* #138: the Legend Mod 10th anniversary banner of the main menu. LmModAnniversaryCelebration
 * (engine/core/ui/gui-context-chat.js, the celebration entry point of the boot) loads it through the shared
 * loader only on 19 February 2027, Greek time (isLegendModTenthAnniversary there owns the date).
 *
 * Strictly optional: nothing in the game waits for it, and it adds nothing to the packet, world, renderer
 * or input paths. It waits for a safe menu (the menuVisibility hook: the menu up, no game played, the
 * boot screen gone, the tab visible), checks the date again right before it inserts anything, and shows
 * once per page. It never opens during a match. Close, Escape (with the focus inside it), the game
 * starting, the end of the day or an error end it for the page: its hook, listeners, timer and element
 * are removed, so respawns, menu reopening and server changes do not bring it back.
 * Not modal and no backdrop: the menu under it keeps working and nothing is hidden. Its logo is the only
 * download; a failed logo is dropped. The news page news/legend-mod-10-years.html stays up every day. */
(function () {
    'use strict';
    var ID = 'lmModAnniversary';
    var STORY = 'https://www.legendmod.ml/news/legend-mod-10-years.html';
    var LOGO = 'https://www.legendmod.ml/LMexpress/assets/icons/iconmod3.png';
    var state: 'waiting' | 'open' | 'done' = 'waiting';
    var panel: HTMLElement | null = null;
    var expiry: number | undefined;
    var bootObs: MutationObserver | null = null;

    function eligible(): boolean {
        return typeof isLegendModTenthAnniversary === 'function' && isLegendModTenthAnniversary(Date.now());
    }
    /* the menu is up and no game is played: as app-menu-visibility.js menuShown, plus the game's own state */
    function safeMenu(): boolean {
        if (document.hidden) return false;
        var lm = window.legendmod;
        if (lm && lm.play) return false;
        var ov = document.getElementById('overlays');
        if (!ov || ov.style.display === 'none') return false;
        return ov.offsetParent !== null || ov.offsetHeight > 0;
    }
    function text(key: string): string {
        return typeof lmT === 'function' ? lmT(key) : '';
    }
    function el<K extends keyof HTMLElementTagNameMap>(tag: K, key: string | null, css: Partial<CSSStyleDeclaration>): HTMLElementTagNameMap[K] {
        var node = document.createElement(tag);
        if (key) {
            node.setAttribute('data-i18n', key);
            node.textContent = text(key);
        }
        Object.assign(node.style, css);
        return node;
    }

    function finish(): void {
        if (state === 'done') return;
        state = 'done';
        if (window._lmHooks) window._lmHooks.off('menuVisibility', onMenu);
        document.removeEventListener('visibilitychange', onTab);
        if (bootObs) { bootObs.disconnect(); bootObs = null; }
        if (expiry !== undefined) { clearTimeout(expiry); expiry = undefined; }
        var p = panel;
        panel = null;
        if (p) {
            p.removeEventListener('keydown', onKey);
            if (p.parentNode) p.parentNode.removeChild(p);
        }
    }
    function onMenu(d: LmHookMap['menuVisibility']): void {
        if (d.visible) tryShow();
        else if (state === 'open') finish();   /* a game started: never shown during a match */
    }
    function onTab(): void {
        if (!document.hidden) tryShow();
    }
    function onKey(ev: KeyboardEvent): void {
        /* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
        var ws = window.LMWinStack;
        if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(ev) : ev.key === 'Escape' || ev.key === 'Esc')) return;
        ev.stopPropagation();   /* the menu's own Escape does not run as well */
        finish();
    }
    /* the boot screen covers the menu at first: wait until it is removed (as the first-visit language chooser) */
    function waitForBoot(boot: HTMLElement): void {
        if (bootObs || !boot.parentNode || typeof MutationObserver === 'undefined') return;
        bootObs = new MutationObserver(function () {
            if (document.getElementById('lm-boot')) return;
            if (bootObs) { bootObs.disconnect(); bootObs = null; }
            tryShow();
        });
        bootObs.observe(boot.parentNode, { childList: true });
    }
    function tryShow(): void {
        if (state !== 'waiting') return;
        if (!eligible()) { finish(); return; }
        var boot = document.getElementById('lm-boot');
        if (boot) { waitForBoot(boot); return; }
        if (!safeMenu()) return;
        if (document.getElementById(ID)) { finish(); return; }   /* one at most */
        try { show(); } catch (e) {
            console.warn('[LM] anniversary banner', e);
            finish();
        }
    }

    function show(): void {
        var narrow = (window.innerWidth || 0) < 480;
        var p = el('section', null, {
            position: 'fixed', top: '8px', left: '50%', transform: 'translateX(-50%)', zIndex: '1040',
            boxSizing: 'border-box', width: '560px', maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100vh - 16px)',
            overflowY: 'auto', padding: narrow ? '10px 12px' : '14px 18px', borderRadius: '10px',
            border: '2px solid #d4af37', color: '#fff8e1', textAlign: 'center', pointerEvents: 'auto',
            background: 'linear-gradient(160deg, #3b2a06 0%, #1b1303 55%, #4a3508 100%)',
            boxShadow: '0 0 24px rgba(212, 175, 55, 0.55), inset 0 0 0 1px rgba(255, 236, 160, 0.25)'
        });
        /* below the notch of a phone where the browser knows it (an unknown value leaves the 8px) */
        p.style.top = 'max(8px, env(safe-area-inset-top))';
        p.id = ID;
        p.setAttribute('role', 'dialog');
        p.setAttribute('aria-modal', 'false');
        p.setAttribute('aria-labelledby', ID + 'Title');
        p.setAttribute('aria-describedby', ID + 'Text');

        var logo = el('img', null, { display: 'block', width: '320px', maxWidth: '100%', height: 'auto', margin: '0 auto 6px' });
        logo.alt = '';   /* decorative: the title says it */
        logo.width = 649;
        logo.height = 133;
        logo.decoding = 'async';
        logo.addEventListener('error', function () { if (logo.parentNode) logo.parentNode.removeChild(logo); });
        logo.src = LOGO;

        var title = el('h2', 'misc.modAnnivTitle', {
            margin: '0 0 4px', fontSize: narrow ? '22px' : '28px', fontWeight: 'bold', color: '#ffd54f',
            textShadow: '0 1px 0 #7a5a00, 0 0 12px rgba(255, 213, 79, 0.6)'
        });
        title.id = ID + 'Title';
        var dates = el('p', 'misc.modAnnivDates', { margin: '0 0 8px', fontSize: '13px', letterSpacing: '1px', color: '#f3e2a9' });
        var body = el('p', 'misc.modAnnivText', { margin: '0 0 12px', fontSize: narrow ? '13px' : '15px', lineHeight: '1.4' });
        body.id = ID + 'Text';

        var actions = el('div', null, { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' });
        var story = el('a', 'misc.modAnnivLink', {
            display: 'inline-block', minHeight: '40px', lineHeight: '24px', padding: '8px 14px', borderRadius: '4px',
            background: 'linear-gradient(#ffe082, #d4af37)', color: '#2a1d05', fontWeight: 'bold', textDecoration: 'none'
        });
        story.href = STORY;
        story.target = '_blank';
        story.rel = 'noopener noreferrer';
        var close = el('button', 'misc.close', { minHeight: '40px', minWidth: '88px', cursor: 'pointer' });
        close.type = 'button';
        close.className = 'btn btn-danger';
        close.addEventListener('click', finish);
        actions.appendChild(story);
        actions.appendChild(close);

        p.appendChild(logo);
        p.appendChild(title);
        p.appendChild(dates);
        p.appendChild(body);
        p.appendChild(actions);
        p.addEventListener('keydown', onKey);
        document.body.appendChild(p);
        panel = p;
        state = 'open';
        var still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!still && typeof p.animate === 'function') {
            p.animate([{ opacity: 0, marginTop: '-12px' }, { opacity: 1, marginTop: '0px' }], { duration: 450, easing: 'ease-out' });
        }
        /* keyboard users reach it at once; a focused box (the nick) keeps its focus */
        var active = document.activeElement;
        if (!active || active === document.body) close.focus({ preventScroll: true });
    }

    /* the day's end removes it, also while it is open (a page left open across midnight) */
    var left = typeof LM_MOD_ANNIVERSARY !== 'undefined' ? LM_MOD_ANNIVERSARY.end - Date.now() : 0;
    if (window._lmModAnniversaryRan || !eligible() || left <= 0) return;
    window._lmModAnniversaryRan = true;   /* a second run of this file (another loader id) adds nothing */
    expiry = setTimeout(finish, Math.min(left, 2073600000));
    if (window._lmHooks) window._lmHooks.on('menuVisibility', onMenu);
    document.addEventListener('visibilitychange', onTab);
    tryShow();
})();
