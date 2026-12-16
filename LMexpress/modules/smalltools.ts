// @ts-check
/* Legend Mod small tools: radial command menu, the key check of the Hotkeys window, the HUD hide of Show/hide HUD (Alt+H, the former screenshot mode) with its capture and the
 * screenshot window. (The skin collections window is gone: its kept skin links became player profiles
 * in the skins panel.)
 * Everything is off until used: windows and hotkeys without default keys
 * (all listed in the Hotkeys window). Nothing runs per frame while no tool is open.
 * Stored data, each in its own localStorage key, checked when read:
 *   lmRadialMenu      the commands of the radial menu (hotkey ids, up to 8)
 *   lmSmallTools      screenshot options
 * It also takes private data out of the text of Settings > "Copy debug info" (redactReport).
 */
(function () {
    'use strict';
    var W = window;
    if (W._lmSmallToolsLoaded) return;
    /* the shared helpers (utils/_namespace.js, first on every page): own property, stored JSON. #212: a
     * key with a refused read this session (the storage threw: its window showed the defaults) is
     * written again only once lmUtil.lsWritable says it reads as not there, so a save never replaces
     * the radial menu or screenshot options that were not read (a later read does not clear it: the
     * options shown may still be the defaults) */
    var own = W.lmUtil.hasOwn, unread: Record<string, boolean> = {};
    /** @param {string} k @returns {unknown} stored JSON (checked by the caller); null when missing, unread or not JSON */
    function lsGet(k: string): unknown {
        var rd = W.lmUtil.lsRead(k);
        if (!rd.ok) unread[k] = true;
        /* #212: stored text that is not JSON reads as nothing and the next save replaces it: one raw copy first */
        try { return rd.value ? JSON.parse(rd.value) : null; } catch (e) { if (typeof W.lmUtil.lsKeepBroken === 'function') W.lmUtil.lsKeepBroken(k, rd.value); return null; }
    }
    /** @param {string} k @param {unknown} v @returns {boolean} false when full or blocked, or its read failed */
    function lsSet(k: string, v: unknown): boolean {
        if (unread[k]) { if (!W.lmUtil.lsWritable(k)) return false; unread[k] = false; }
        return W.lmUtil.lsSetJson(k, v);
    }
    W._lmSmallToolsLoaded = true;
    var D = W.document;

    /** @typedef {{ id: string, root: HTMLElement, body: HTMLElement, foot: HTMLElement, backdrop: HTMLElement, onClose?: () => void }} StWin  the open window (openWin) */
    /** @typedef {{ root: HTMLElement, els: HTMLElement[], items: string[], cx: number, cy: number, dead: number, sel: number, hold: boolean, t0: number, raf: number, mx?: number, my?: number }} StRing  the open radial menu (ringOpen) */
    /** @typedef {{ hidden: Element[], path: Node[] }} StHide  the elements hidden by the HUD hide and the ancestors of the kept canvases (hideAround) */
    /** @typedef {{ h: StHide, chip: HTMLElement, scope: LmFeatureScope }} StShot  the HUD hide while on (shotOn); scope: its observer, hook, timer and page listeners (#267) */
    /** @typedef {{ lb: boolean, map: boolean }} StShotOpts  screenshot options (cleanShotOpts) */

    /** @param {unknown} o @param {string} k */
    type StWin = { id: string, root: HTMLElement, body: HTMLElement, foot: HTMLElement, backdrop: HTMLElement, onClose?: () => void };
    type StRing = { root: HTMLElement, els: HTMLElement[], items: string[], cx: number, cy: number, dead: number, sel: number, hold: boolean, t0: number, raf: number, mx?: number, my?: number };
    type StHide = { hidden: Element[], path: Node[] };
    type StShot = { h: StHide, chip: HTMLElement, scope: LmFeatureScope };
    type StShotOpts = { lb: boolean, map: boolean };
    /* the test of LM.utils.isObject (utils/object.js), kept here: feature-loaders.js loads this file at
     * boot, which can be before LMexpress.js has run the utils modules (helperowners.js keeps them equal) */
    /** @param {unknown} o @returns {o is Record<string, unknown>} */
    function isObj(o: unknown): o is Record<string, unknown> { return !!o && typeof o === 'object' && !Array.isArray(o); }

    /* Texts from the language packs (developers/i18n/src, keys modules.smalltools.*): the chosen
     * language, else English. vars fill {0} {1}. A few labels are the same as settings / hotkey labels
     * and use those keys. */
    var TP = 'modules.smalltools.';
    /** @type {Record<string, string>} */
    var SHARED: Record<string, string> = { close: 'settings.close', shotStart: 'settings.hk-showHUD', shotHelp: 'pkg.mg.shotHelp', shotTainted: 'pkg.mg.shotTainted' };
    /** @param {string} k @param {unknown} [vars] lmT's vars */
    function t(k: string, vars?: unknown) { return typeof W.lmT === 'function' ? W.lmT(own(SHARED, k) ? SHARED[k] : TP + k, vars) : k; }
    function langDir() { return W.LMi18n && W.LMi18n.dir ? W.LMi18n.dir() : 'ltr'; }

    /* ═══ Pure helpers (developers/tests/smalltools.js) ═══ */

    var HK_RE = /^hk-[A-Za-z0-9_-]{1,40}$/;
    var RADIAL_MAX = 8;
    /* commands that cannot be put on the ring (the ring itself) */
    var RADIAL_SKIP = { 'hk-radialMenu': 1 };

    /* the stored ring: up to 8 distinct hotkey ids; exists(id) drops commands that are gone */
    /** @param {unknown} raw stored JSON (lmRadialMenu) or the editor's values, checked below @param {(id: string) => boolean} [exists] @returns {string[]} */
    function cleanRadial(raw: unknown, exists?: (id: string) => boolean): string[] {
        var list = isObj(raw) && Array.isArray((raw as Record<string, unknown>)['items']) ? (raw as { items: unknown[] }).items : (Array.isArray(raw) ? raw : []);
        var out = [], seen = /** @type {Record<string, number>} */ (({}) as Record<string, number>);
        for (var i = 0; i < list.length && out.length < RADIAL_MAX; i++) {
            var id = list[i];
            if (typeof id !== 'string' || !HK_RE.test(id) || own(RADIAL_SKIP, id) || own(seen, id)) continue;
            if (exists && !exists(id)) continue;
            seen[id] = 1;
            out.push(id);
        }
        return out;
    }

    /* Which of n ring sectors the offset (dx, dy) points at (screen y grows down). Sector 0 is at
     * the top, then clockwise. -1 inside the dead zone or without sectors. */
    /** @param {number} dx @param {number} dy @param {number} n @param {number} dead @returns {number} */
    function pickSector(dx: number, dy: number, n: number, dead: number): number {
        dx = +dx || 0; dy = +dy || 0; n = n | 0;
        if (n < 1) return -1;
        if (Math.sqrt(dx * dx + dy * dy) < (dead > 0 ? dead : 0)) return -1;
        if (n === 1) return 0;
        var a = Math.atan2(dx, -dy);
        if (a < 0) a += Math.PI * 2;
        var step = Math.PI * 2 / n;
        return Math.floor((a + step / 2) / step) % n;
    }
    /* centre angle of sector i (radians, 0 = up, clockwise) */
    /** @param {number} i @param {number} n */
    function sectorAngle(i: number, n: number) { return n > 0 ? i * Math.PI * 2 / n : 0; }

    /* Key names as the hotkeys window stores them (CTRL+ / ALT+ prefixes).
     * 'block': the browser keeps the shortcut, the game never gets the key.
     * 'warn': the browser may still act (some systems, full screen, Alt menus). */
    /** @type {Record<string, string[]>} */
    var BROWSER_KEYS: Record<string, string[]> = {
        'CTRL+W': ['block', 'closeTab'], 'CTRL+T': ['block', 'newTab'], 'CTRL+N': ['block', 'newWindow'],
        'CTRL+TAB': ['block', 'switchTabs'], 'ALT+TAB': ['block', 'switchWindows'], 'ALT+F4': ['block', 'closeWindow'],
        'CTRL+Q': ['warn', 'quit'], 'CTRL+SHIFT': ['warn', 'layout'],
        'F11': ['warn', 'fullscreen'], 'F12': ['warn', 'devtools'],
        'ALT': ['warn', 'menuBar'], 'META': ['warn', 'systemMenu'], 'MENU': ['warn', 'contextMenu'],
        'ALT+D': ['warn', 'addressBar'], 'ALT+F': ['warn', 'browserMenu'], 'ALT+E': ['warn', 'browserMenu']
    };
    /* what the browser does with a key of BROWSER_KEYS, in the chosen language ("closes the tab") */
    /** @param {string[]} b */
    function browserWhat(b: string[]) { return t('bk.' + b[1]); }
    /* Legend Mod keeps no key outside the Hotkeys window (owner 2026-12-15): Esc is "Close window"'s default only */

    /* Report text without private data: the strings in secrets (nicks, clan tags, skin URLs,
     * ids) wherever they appear, key=value pairs of tokens / passwords / ids, JWTs, long hex or
     * base64 strings, e-mail and IP addresses, and URLs (except a few known hosts, without query).
     * opts.keepHosts: other URLs keep scheme, host and port (a game server address helps a bug
     * report) but lose path and query (room tokens, skin file names), and IPs are kept. */
    var KEEP_HOSTS = /^(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io|agar\.io|expanding\.land|cdnjs\.cloudflare\.com|code\.jquery\.com)$/i;
    /** @param {unknown} text @param {unknown} secrets @param {{ keepHosts?: boolean }} [opts] @returns {string} */
    function redact(text: unknown, secrets: unknown, opts?: { keepHosts?: boolean }): string {
        var keepHosts = !!(opts && opts.keepHosts);
        var s = String(text == null ? '' : text);
        if (Array.isArray(secrets)) {
            secrets.filter(function (x): x is string { return typeof x === 'string' && x.trim().length >= 3; })
                .map(function (x) { return x.trim(); })
                .sort(function (a, b) { return b.length - a.length; })
                .forEach(function (x) { s = s.split(x).join('[redacted]'); });
        }
        s = s.replace(/\b((?:access_?|refresh_?|id_?|auth_?|session_?|api_?)?token|auth(?:orization)?|bearer|pass(?:word|wd)?|secret|session(?:id)?|sid|api_?key|key|uid|user_?id|account_?id|fb_?id|facebook_?ids?|email|nick(?:name)?|skin(?:url)?|code)(["']?\s*[:=]\s*["']?)[^\s"'&,;}\]]+/gi, '$1$2[redacted]');
        s = s.replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]+/g, 'Bearer [redacted]');
        s = s.replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[token]');
        s = s.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '[email]');
        s = s.replace(/\b(wss?|https?):\/\/([^\/\s"'<>?#]+)([^\s"'<>?#]*)(?:[?#][^\s"'<>]*)?/gi, function (_all: string, sch: string, host: string, path: string) {
            var h = host.replace(/:\d+$/, '').replace(/^[^@]*@/, '');
            if (KEEP_HOSTS.test(h)) return sch + '://' + h + path;
            return keepHosts ? sch + '://' + host.replace(/^[^@]*@/, '') + (path && path !== '/' ? '/[path]' : '') : '[url]';
        });
        if (!keepHosts) s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[ip]');
        s = s.replace(/\b[a-f0-9]{24,}\b/gi, '[id]');
        s = s.replace(/[A-Za-z0-9+\/_-]{40,}={0,2}/g, '[token]');
        return s;
    }

    /** @param {unknown} raw stored JSON (lmSmallTools), checked by isObj @returns {StShotOpts} */
    function cleanShotOpts(raw: unknown): StShotOpts {
        return { lb: isObj(raw) && (raw as Record<string, unknown>)['lb'] === true, map: isObj(raw) && (raw as Record<string, unknown>)['map'] === true };
    }

    var core = {
        cleanRadial: cleanRadial, pickSector: pickSector, sectorAngle: sectorAngle, RADIAL_MAX: RADIAL_MAX,
        BROWSER_KEYS: BROWSER_KEYS, redact: redact,
        cleanShotOpts: cleanShotOpts
    };
    /* window.LMSmallTools: the functions are added below (read by the hotkeys, settings and tests) */
    /** @type {{ _core: typeof core } & Record<string, unknown>} */
    var api: { _core: typeof core } & Record<string, unknown> = W.LMSmallTools = { _core: core };
    if (!D || !D.createElement) return;

    /* ═══ Shared bits ═══ */

    /** @param {unknown} s @returns {string} */
    function plain(s: unknown): string {
        if (s == null) return '';
        return String(s).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
    }
    /* plain text through the one owner, LM.ui.toast (theme/ui-kit.js), looked up when shown (this file can
     * load before it): escaped for toastr's HTML, nothing shown without toastr or its escaper (fails closed) */
    /** @param {'success' | 'info' | 'error'} kind @param {unknown} msg */
    function toast(kind: 'success' | 'info' | 'error', msg: unknown) {
        var u = W.LM && W.LM.ui;
        if (u && typeof u.toast === 'function') u.toast(kind, msg);
    }
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string): HTMLElementTagNameMap[K] {
        /* the one element builder, LM.ui.el (theme/ui-kit.js), looked up when called (this file can load first) */
        var u = W.LM && W.LM.ui; if (!u || !u.el) throw new TypeError('smalltools: LM.ui.el (theme/ui-kit.js) is not loaded');
        return u.el(tag, css, text);
    };
    function colors() {
        var ds = W.defaultSettings || {};
        var ok = /** @param {unknown} v @param {string} d @returns {string} */ function (v: unknown, d: string): string { return typeof v === 'string' && /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%]+\)$/i.test(v) ? v : d; };
        var r = { mc: ok(ds.menuMainColor, '#01d9cc'), pc: ok(ds.menuPanelColor, '#00243e'), pc2: ok(ds.menuPanelColor2, '#002f52'), tc: ok(ds.menuTextColor, '#ffffff'), tc2: ok(ds.menuTextColor2, '#8096a7') };
        /* CSS variables set by the menu theme, so open windows follow a theme change; the
         * current value is the fallback (all consumers are DOM styles, none draws on a canvas) */
        return { mc: 'var(--lm-mc,' + r.mc + ')', pc: 'var(--lm-pc,' + r.pc + ')', pc2: 'var(--lm-pc2,' + r.pc2 + ')', tc: 'var(--lm-tc,' + r.tc + ')', tc2: 'var(--lm-tc2,' + r.tc2 + ')' };
    }
    function settings() { return W.legendmod5 || W.defaultmapsettings || {}; }
    function noMotion() { return !!settings().reducedMotion; }
    function isTouch() {
        try { return !!(W.matchMedia && W.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in W; } catch (e) { return false; }
    }
    /** @param {string} id @returns {string} */
    function hkLabel(id: string): string {
        var hc = W.hotkeysCommand, c = hc && hc[id];
        if (!c) return id;
        if (c.type === 'command') {
            var txt = plain((W.chatCommand || {})[id.replace(/^hk-/, '')]);
            return t('quickChat', id.replace(/^hk-comm/, '')) + (txt ? ': ' + txt : '');
        }
        var l = '';
        try { l = plain(c.label); } catch (e) { }
        return l || id;
    }
    /** @param {string} id */
    function hkExists(id: string) { var hc = W.hotkeysCommand; return !!(hc && own(hc, id) && hc[id] && typeof hc[id].keyDown === 'function'); }
    /* a key, mouse button or gamepad button holding the command (ogario.v4.js, gamepad.js) */
    /** @param {string} id */
    function heldElsewhere(id: string) { try { return typeof W._lmHotkeyHeld === 'function' && !!W._lmHotkeyHeld(id); } catch (e) { return false; } }
    /* press a hotkey command briefly (hold commands get their release after 250 ms). The input that
     * holds a hold command owns its release: then this neither presses it again nor releases it */
    /* #276 A6-IN-06: the release timer of a command's tap: a second tap within the 250 ms moves the one release to its
     * own end (the first tap's timer ended the second tap's hold early, and the command was released twice) */
    var tapUp: Record<string, ReturnType<typeof setTimeout>> = {};
    /** @param {string} id */
    function runHotkey(id: string) {
        const hc = W.hotkeysCommand, c = hc && hc[id];
        if (!c || typeof c.keyDown !== 'function') return;
        var hold = typeof c.keyUp === 'function';
        if (hold && heldElsewhere(id)) return;
        try { c.keyDown(); } catch (e) { console.warn('[LM tools] ' + id, e); }
        /* the release through the input owner (#266 FX-INPUT-02: no keyUp while an input holds it); a keyUp gone by
         * then threw into the empty catch; the test skips it (the same no-op) */
        if (hold && own(tapUp, id)) clearTimeout(tapUp[id]);
        if (hold) tapUp[id] = setTimeout(function () {
            delete tapUp[id];
            try {
                if (typeof W._lmCommandUp === 'function') W._lmCommandUp(id);
                else if (!heldElsewhere(id) && c.keyUp) c.keyUp();
            } catch (e) { }
        }, 250);
    }

    var styleDone = false;
    function addStyle() {
        if (styleDone) return;
        styleDone = true;
        /* the shared window look (LMexpress.js) */
        if (typeof W.lmUiKit === 'function') W.lmUiKit();
        var c = colors();
        var s = D.createElement('style');
        s.id = 'lm-st-style';
        s.textContent =
            // i18n-ok: CSS
            '.lm-st-win select,.lm-st-win input[type=text],.lm-st-win input[type=search]{background:var(--lm-w-field,' + c.pc2 + ');color:' + c.tc + ';border:1px solid ' + c.pc2 + ';border-radius:var(--lm-radius-s,4px);height:var(--lm-w-ctl,30px);font-size:var(--lm-w-fs,12px);padding:0 6px;min-width:0;box-sizing:border-box;}' +
            '.lm-st-win input[type=checkbox]{width:18px;height:18px;margin:0 8px 0 0;flex:none;}' +
            '.lm-st-win label{font-weight:400;margin:0;display:flex;align-items:center;min-height:var(--lm-w-ctl,30px);cursor:pointer;}' +
            // i18n-ok: CSS
            '.lm-st-win .lm-st-btn{flex:none;cursor:pointer;min-height:var(--lm-w-ctl,30px);padding:0 12px;border-radius:var(--lm-radius-s,4px);border:1px solid ' + c.pc2 + ';background:var(--lm-w-btn,rgba(255,255,255,0.05));color:inherit;font-size:var(--lm-w-fs,12px);font-family:inherit;}' +
            '.lm-st-win .lm-st-btn:hover{background:var(--lm-w-btn-h,rgba(255,255,255,0.12));}' +
            // i18n-ok: CSS
            '.lm-st-win .lm-st-btn.main{background:' + c.mc + ';color:' + c.pc + ';border-color:' + c.mc + ';font-weight:700;}' +
            '.lm-st-win .lm-st-help{opacity:.8;font-size:var(--lm-w-fs-s,11px);line-height:1.45;margin:0 0 8px;}' +
            '.lm-st-row{display:flex;align-items:center;gap:8px;margin:0 0 6px;}' +
            /* screenshot mode: only the game view and the exit chip stay visible */
            '.lm-shot-hide{visibility:hidden !important;}' +
            'body.lm-shot-on #toast-container{visibility:hidden !important;}' +
            /* HUD font, weight and scale (Theme > HUD); the tap targets stay at least 30 px */
            '#lm-shot-chip{position:fixed;right:8px;bottom:8px;z-index:999996;display:flex;gap:6px;transition:opacity .4s;font-size:calc(12px * var(--lm-hud-scale,1));}' +
            '#lm-shot-chip div{cursor:pointer;min-width:max(30px,calc(34px * var(--lm-hud-scale,1)));height:max(30px,calc(34px * var(--lm-hud-scale,1)));line-height:max(30px,calc(34px * var(--lm-hud-scale,1)));padding:0 10px;border-radius:17px;text-align:center;background:var(--lm-hud-bg,rgba(0,0,0,0.55));color:var(--lm-hud-tc,#fff);border:1px solid rgba(255,255,255,0.35);box-sizing:border-box;}' +
            '#lm-shot-chip.idle{opacity:.18;}' +
            /* a setting or hotkey row found by LMSmallTools.jump */
            // i18n-ok: CSS
            '.lm-st-flash{outline:3px solid ' + c.mc + ' !important;outline-offset:1px;}' +
            '#lm-radial{position:fixed;left:0;top:0;right:0;bottom:0;z-index:999994;cursor:crosshair;touch-action:none;}' +
            '#lm-radial .lm-rd-item{position:absolute;transform:translate(-50%,-50%);max-width:calc(120px * var(--lm-hud-scale,1));padding:4px 8px;border-radius:var(--lm-radius,6px);background:var(--lm-hud-bg,rgba(0,0,0,0.72));color:var(--lm-hud-tc,#fff);font-family:inherit;font-weight:var(--lm-hud-fw,600);font-size:calc(12px * var(--lm-hud-scale,1));text-align:center;border:2px solid rgba(255,255,255,0.25);white-space:normal;line-height:1.25;pointer-events:none;}' +
            '#lm-radial .lm-rd-item.on{background:' + c.mc + ';color:' + c.pc + ';border-color:#fff;}' +
            '#lm-radial .lm-rd-ring{position:absolute;border-radius:50%;border:2px dashed rgba(255,255,255,0.35);pointer-events:none;box-sizing:border-box;}' +
            '#lm-radial .lm-rd-dot{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#fff;pointer-events:none;}';
        D.head.appendChild(s);
    }

    /* One window at a time; a tap outside or Esc closes it. Fits a 915x412 phone. */
    /** @type {StWin | null} */
    var win: StWin | null = null;
    function closeWin() {
        if (!win) return;
        var w = win;
        win = null;
        if (escCtl) escCtl.closed();
        [w.backdrop, w.root].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
        if (w.onClose) try { w.onClose(); } catch (e) { }
    }
    /* Esc closes the window only (it does not open the menu as well); typing in the window's fields runs no
     * hotkeys anyway (the key handler skips text fields). The Hotkeys window's "Close window" key (#233); with
     * another window open that closes on Esc, only the one in front closes: the shared window controller
     * (LM.ui.windowControl, modal-chrome.js) */
    var escCtl: LmWindowControlApi | null = null;
    function winCtl(): LmWindowControlApi | null {
        var u = W.LM && W.LM.ui;
        if (!escCtl && u && u.windowControl) escCtl = u.windowControl({ root: function () { return win ? win.root : null; }, close: closeWin, shown: function () { return !!win; } });
        return escCtl;
    }
    /** @param {string} id @param {string} title @param {number} [width] @returns {StWin} */
    function openWin(id: string, title: string, width?: number): StWin {
        closeWin();
        addStyle();
        var c = colors();
        var backdrop = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:999991;background:rgba(0,0,0,0.55);');
        backdrop.id = id + '-backdrop';
        backdrop.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeWin(); });
        /* _lmEsc: the window closes on Esc (winstack.js) */
        var root = /** @type {HTMLDivElement & { _lmEsc?: boolean }} */ ((el('div', 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:' + (width || 560) + 'px;max-width:calc(100vw - 16px);' +
            'max-height:calc(100vh - 16px);display:flex;flex-direction:column;box-sizing:border-box;z-index:999992;' +
            'background:var(--lm-w-bg,' + c.pc + ');border:1px solid ' + c.pc2 + ';border-top:3px solid ' + c.mc + ';border-radius:var(--lm-radius,6px);' +
            'box-shadow:0 8px 32px rgba(0,0,0,0.5);color:' + c.tc + ';font-family:inherit;font-size:var(--lm-w-fs,12px);overflow:hidden;text-align:left;')) as HTMLDivElement & { _lmEsc?: boolean });
        root.id = id;
        root._lmEsc = true;
        root.classList.add('lm-modal-container', 'lm-w', 'lm-st-win');
        root.dir = langDir();
        var head = el('div', 'flex:none;display:flex;align-items:center;gap:8px;padding:var(--lm-w-hpad,4px 6px 4px 12px);border-bottom:1px solid ' + c.pc2 + ';background:var(--lm-w-head,linear-gradient(180deg,' + c.pc2 + ' 0%,' + c.pc + ' 100%));');
        head.appendChild(el('div', 'flex:1;min-width:0;font-size:var(--lm-w-title,15px);font-weight:700;color:' + c.mc + ';letter-spacing:1px;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title));
        var x = el('div', 'flex:none;cursor:pointer;font-size:18px;color:' + c.tc2 + ';width:var(--lm-w-x,36px);height:var(--lm-w-x,36px);display:flex;align-items:center;justify-content:center;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,0.06));', '✕');
        x.className = 'lm-st-close';
        x.title = t('close');
        x.setAttribute('role', 'button');
        x.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeWin(); });
        /* the keyboard reaches and presses it too (LM.ui.pressable, modal-chrome.js) */
        var pu = W.LM && W.LM.ui;
        if (pu && pu.pressable) pu.pressable(x);
        head.appendChild(x);
        root.appendChild(head);
        var body = el('div', 'flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:var(--lm-w-pad,8px 12px 12px);');
        root.appendChild(body);
        var foot = el('div', 'flex:none;display:flex;flex-wrap:wrap;gap:var(--lm-w-gap,6px);justify-content:flex-end;padding:6px 12px;border-top:1px solid ' + c.pc2 + ';');
        root.appendChild(foot);
        /* clicks inside must not reach the game (mouse split / feed) */
        ['mousedown', 'pointerdown', 'touchstart', 'wheel', 'mousewheel', 'DOMMouseScroll'].forEach(function (ev) {
            root.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
        });
        D.body.appendChild(backdrop);
        D.body.appendChild(root);
        win = { id: id, root: root, body: body, foot: foot, backdrop: backdrop };
        var wc = winCtl();
        if (wc) wc.opened();
        return win;
    }
    /** @param {string} text @param {boolean} main @param {(e: MouseEvent) => void} onClick */
    function button(text: string, main: boolean, onClick: (e: MouseEvent) => void) {
        var b = el('button', '', text);
        b.type = 'button';
        b.className = 'lm-st-btn' + (main ? ' main' : '');
        b.addEventListener('click', function (e) { e.preventDefault(); onClick(e); });
        return b;
    }
    /** @param {string} text @param {boolean} on @param {(on: boolean) => void} onChange */
    function check(text: string, on: boolean, onChange: (on: boolean) => void) {
        var l = el('label'), cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !!on;
        cb.addEventListener('change', function () { onChange(cb.checked); });
        l.appendChild(cb);
        l.appendChild(D.createTextNode(text));
        return l;
    }
    /** @param {string} id */
    function isOpen(id: string) { return !!(win && win.id === id); }

    /* ═══ 1. Radial command menu ═══ */

    var RADIAL_KEY = 'lmRadialMenu';
    function radialItems() { return cleanRadial(lsGet(RADIAL_KEY), hkExists); }
    /** @type {StRing | null} */
    var ring: StRing | null = null;
    /** @param {MouseEvent & Partial<Pick<TouchEvent, 'touches' | 'changedTouches'>>} e */
    function ringPos(e: MouseEvent & Partial<Pick<TouchEvent, 'touches' | 'changedTouches'>>) {
        if (e && e.touches && e.touches[0]) return [e.touches[0].clientX, e.touches[0].clientY];
        if (e && e.changedTouches && e.changedTouches[0]) return [e.changedTouches[0].clientX, e.changedTouches[0].clientY];
        return [e.clientX, e.clientY];
    }
    /** @param {number} i */
    function ringSelect(i: number) {
        if (!ring || ring.sel === i) return;
        ring.sel = i;
        for (var k = 0; k < ring.els.length; k++) ring.els[k].className = 'lm-rd-item' + (k === i ? ' on' : '');
    }
    /** @param {number} x @param {number} y */
    function ringPoint(x: number, y: number) {
        if (!ring) return;
        ring.mx = x; ring.my = y;
        ringSelect(pickSector(x - ring.cx, y - ring.cy, ring.items.length, ring.dead));
    }
    /** @param {boolean} run */
    function ringClose(run: boolean) {
        if (!ring) return;
        var r = ring;
        ring = null;
        if (r.raf) cancelAnimationFrame(r.raf);
        W.removeEventListener('keydown', ringKey, true);
        if (r.root.parentNode) r.root.parentNode.removeChild(r.root);
        if (run && r.sel >= 0 && r.items[r.sel]) runHotkey(r.items[r.sel]);
    }
    /** @param {KeyboardEvent} e */
    function ringKey(e: KeyboardEvent) {
        if (ring && closeKey(e)) { e.preventDefault(); e.stopPropagation(); ringClose(false); }
    }
    /* the Hotkeys window's "Close window" key (hk-closeWindow, Escape by default; LMWinStack.closeKey), Escape
     * without the window stack: a rebound key closes these, Escape bound to another command runs only that one */
    /** @param {KeyboardEvent} e */
    function closeKey(e: KeyboardEvent): boolean {
        var ws = W.LMWinStack;
        return ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27;
    }
    /* the right stick of the first connected pad (window.LMGamepad) */
    function ringPad() {
        if (!ring) return;
        ring.raf = requestAnimationFrame(ringPad);
        var g = W.LMGamepad;
        if (!g || typeof g.pads !== 'function') return;
        var p = g.pads()[0];
        if (!p || !p.axes || p.axes.length < 4) return;
        var x = +p.axes[2] || 0, y = +p.axes[3] || 0;
        if (Math.sqrt(x * x + y * y) < 0.5) return;
        ringSelect(pickSector(x, y, ring.items.length, 0));
    }
    /** @param {boolean} hold */
    function ringOpen(hold: boolean) {
        /* #276 A6-IN-05: a second input holding the radial menu's command (E, then mouse 4) keeps the held ring open;
         * a press closes only a ring a short tap left open (or one opened another way) */
        if (ring) { if (hold && ring.hold) return; ringClose(false); return; }
        var items = radialItems();
        if (!items.length) { toast('info', t('radialEmpty')); openRadialEditor(); return; }
        addStyle();
        var vw = W.innerWidth, vh = W.innerHeight;
        var R = Math.max(70, Math.min(130, Math.min(vw, vh) / 2 - 50));
        var lm = W.legendmod || {};
        var cx = typeof lm.clientX === 'number' && lm.clientX > 0 ? lm.clientX : vw / 2;
        var cy = typeof lm.clientY === 'number' && lm.clientY > 0 ? lm.clientY : vh / 2;
        cx = Math.min(vw - R - 50, Math.max(R + 50, cx));
        cy = Math.min(vh - R - 24, Math.max(R + 24, cy));
        var root = el('div');
        root.id = 'lm-radial';
        var rg = el('div');
        rg.className = 'lm-rd-ring';
        rg.style.cssText = 'left:' + (cx - R) + 'px;top:' + (cy - R) + 'px;width:' + (2 * R) + 'px;height:' + (2 * R) + 'px;';
        root.appendChild(rg);
        var dot = el('div');
        dot.className = 'lm-rd-dot';
        dot.style.left = cx + 'px';
        dot.style.top = cy + 'px';
        root.appendChild(dot);
        var els = items.map(function (id, i) {
            var a = sectorAngle(i, items.length);
            var it = el('div', 'left:' + Math.round(cx + Math.sin(a) * R) + 'px;top:' + Math.round(cy - Math.cos(a) * R) + 'px;', hkLabel(id));
            it.className = 'lm-rd-item';
            root.appendChild(it);
            return it;
        });
        ring = { root: root, els: els, items: items, cx: cx, cy: cy, dead: Math.min(28, R * 0.3), sel: -1, hold: !!hold, t0: Date.now(), raf: 0 };
        /* the layer takes the mouse: the game cursor stays where it was while choosing */
        root.addEventListener('mousemove', function (e) { ringPoint(e.clientX, e.clientY); });
        root.addEventListener('pointerdown', function (e) {
            e.preventDefault(); e.stopPropagation();
            var p = ringPos(e);
            ringPoint(p[0], p[1]);
            /* the layer is removed when ring is cleared: its listeners only run while ring is set */
            if (!/** @type {StRing} */ ((ring) as StRing).hold) ringClose(true);
        });
        /* #276 A6-IN-08: the old wheel events too (mousewheel, Firefox's DOMMouseScroll): the game's zoom listens to them */
        ['mousedown', 'mouseup', 'click', 'contextmenu', 'touchstart', 'wheel', 'mousewheel', 'DOMMouseScroll'].forEach(function (ev) {
            var passive = ev === 'touchstart' || ev === 'wheel' || ev === 'mousewheel' || ev === 'DOMMouseScroll';
            root.addEventListener(ev, function (e) { e.stopPropagation(); if (!passive) e.preventDefault(); }, passive ? { passive: true } : false);
        });
        D.body.appendChild(root);
        W.addEventListener('keydown', ringKey, true);
        ring.raf = requestAnimationFrame(ringPad);
    }
    /* key released: run the command pointed at; a short tap leaves the ring open for a click */
    function ringRelease() {
        if (!ring || !ring.hold) return;
        if (ring.sel >= 0) { ringClose(true); return; }
        if (Date.now() - ring.t0 < 350) { ring.hold = false; return; }
        ringClose(false);
    }

    function openRadialEditor() {
        var w = openWin('lm-st-radial', t('radialTitle'), 620);
        w.body.appendChild(el('p', '', t('radialHelp'))).className = 'lm-st-help';
        var hc = W.hotkeysCommand || {};
        var ids = Object.keys(hc).filter(function (id) { return HK_RE.test(id) && !own(RADIAL_SKIP, id) && hkExists(id); });
        var opts = ids.map(function (id) { return [id, hkLabel(id)]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); });
        var cur = radialItems();
        var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr));gap:6px 12px;');
        /** @type {HTMLSelectElement[]} */
        var sels: HTMLSelectElement[] = [];
        for (var i = 0; i < RADIAL_MAX; i++) {
            var row = el('div');
            row.className = 'lm-st-row';
            row.style.margin = '0';
            row.appendChild(el('span', 'flex:none;width:52px;opacity:.8;', t('slot', i + 1)));
            var s = el('select', 'flex:1;');
            s.id = 'lm-st-radial-' + i;
            var o0 = el('option', '', t('none'));
            o0.value = '';
            s.appendChild(o0);
            opts.forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; s.appendChild(op); });
            s.value = cur[i] || '';
            row.appendChild(s);
            grid.appendChild(row);
            sels.push(s);
        }
        w.body.appendChild(grid);
        w.foot.appendChild(button(t('reset'), false, function () { sels.forEach(function (s) { s.value = ''; }); }));
        w.foot.appendChild(button(t('save'), true, function () {
            var list = cleanRadial(sels.map(function (s) { return s.value; }), hkExists);
            if (!lsSet(RADIAL_KEY, { v: 1, items: list })) { toast('error', t('storageFull')); return; }
            toast('success', t('radialSaved'));
            closeWin();
        }));
        w.foot.appendChild(button(t('close'), false, closeWin));
    }

    /* ═══ 3. HUD hide (Show/hide HUD, Alt+H: application.setShowHUD) + capture ═══ */

    var SHOT_KEY = 'lmSmallTools';
    function shotOpts() { var r = lsGet(SHOT_KEY); return cleanShotOpts(r && (r as Record<string, unknown>)['shot']); }
    /** @param {StShotOpts} o */
    function saveShotOpts(o: StShotOpts) {
        var r = lsGet(SHOT_KEY);
        r = isObj(r) ? r : {};
        (r as Record<string, unknown>)['shot'] = cleanShotOpts(o);
        lsSet(SHOT_KEY, r);
    }
    /* #212 two tabs: an option changed in the window is put over the options stored now (read again),
     * not over the ones the window read when it opened, so another tab's change of the other option
     * stays; the tab that changes an option last wins it. One tab: the same bytes as before. */
    /** @param {keyof StShotOpts} k @param {boolean} v */
    function setShotOpt(k: keyof StShotOpts, v: boolean) {
        var c = shotOpts();
        c[k] = v;
        saveShotOpts(c);
    }
    /** @type {StShot | null} */
    var shot: StShot | null = null;
    function gameCanvases() {
        var dr = W.drawRender, list = /** @type {HTMLCanvasElement[]} */ (([]) as HTMLCanvasElement[]);
        /* (the render overlay is off the page: drawn in the PixiJS canvas, or on #canvas without PixiJS) */
        if (dr) [dr.backgroundCanvas, dr.canvas, dr.glCanvas].forEach(function (c) { if (c && c.tagName === 'CANVAS' && list.indexOf(c) < 0) list.push(c); });
        if (!list.length) {
            var main = D.getElementById('canvas');
            if (main) list.push(/** @type {HTMLCanvasElement} */ ((main) as HTMLCanvasElement)); /* #canvas is the game canvas */
        }
        return list;
    }
    /* PixiJS's canvas (#legendmod-pixi, render-pixi-init.ts _lmPixiSetCanvas) is kept too while it
     * waits hidden for its adoption: marked hidden, the GPU scene would stay invisible after it */
    /** @param {Element[]} keep @returns {StHide} */
    function hideAround(keep: Element[]): StHide {
        var px = D.getElementById('legendmod-pixi');
        if (px && keep.indexOf(px) < 0) keep = keep.concat([px]);
        var hidden = /** @type {Element[]} */ (([]) as Element[]), path = /** @type {Node[]} */ (([]) as Node[]);
        keep.forEach(function (n) { for (var p = /** @type {Node | null} */ ((n) as Node | null); p && p !== D.body && p !== D.documentElement; p = p.parentNode) if (path.indexOf(p) < 0) path.push(p); });
        path.forEach(function (n) {
            var par = n.parentNode;
            if (!par) return;
            for (var c = par.firstElementChild; c; c = c.nextElementSibling) {
                if (path.indexOf(c) >= 0 || c.id === 'lm-shot-chip' || /^(SCRIPT|STYLE|LINK|META)$/.test(c.tagName) || c.classList.contains('lm-shot-hide')) continue;
                c.classList.add('lm-shot-hide');
                hidden.push(c);
            }
        });
        return { hidden: hidden, path: path };
    }
    function shotOn() {
        if (shot) return;
        addStyle();
        closeWin();
        var keep = gameCanvases();
        var h = hideAround(keep);
        var chip = el('div');
        chip.id = 'lm-shot-chip';
        /* toasts are hidden in this mode: the hint sits in the chip for a few seconds */
        var hint = el('div', 'cursor:default;background:rgba(0,0,0,0.7);', t('shotHint'));
        chip.appendChild(hint);
        setTimeout(function () { if (hint.parentNode) hint.parentNode.removeChild(hint); }, 3500);
        var cap = el('div', '', t('shotCapture'));
        cap.id = 'lm-shot-cap';
        cap.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); capture(); });
        var x = el('div', '', '✕');
        x.id = 'lm-shot-x';
        x.title = t('close');
        x.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); shotOff(); });
        chip.appendChild(cap);
        chip.appendChild(x);
        ['mousedown', 'pointerdown', 'touchstart'].forEach(function (ev) { chip.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
        D.body.appendChild(chip);
        D.body.classList.add('lm-shot-on');
        /* new page elements (toasts, windows) stay hidden too */
        var mo = null;
        try {
            mo = new MutationObserver(function (recs) {
                if (!shot) return;
                recs.forEach(function (r) {
                    /* #270 HUD-02: an element hidden here that left the page is let go (it was held until the mode ended) */
                    for (var j = 0; r.removedNodes && j < r.removedNodes.length; j++) {
                        var gone = h.hidden.indexOf(r.removedNodes[j] as Element);
                        if (gone >= 0) h.hidden.splice(gone, 1);
                    }
                    for (var i = 0; i < r.addedNodes.length; i++) {
                        /* used as an Element only after the nodeType === 1 check below */
                        var n = /** @type {Element} */ ((r.addedNodes[i]) as Element);
                        /* a game canvas stays (PixiJS's, adopted later, and the renderer's); LM's own canvases, such as the HUD's
                         * edge arrows (#lm-hh-edge, made on first use), are hidden as they are at the start of this mode (#257 TT-R21) */
                        var gameCv = n.tagName === 'CANVAS' && (n.id === 'legendmod-pixi' || gameCanvases().indexOf(n as HTMLCanvasElement) >= 0);
                        if (n.nodeType === 1 && n.id !== 'lm-shot-chip' && n.id !== 'lm-st-shot-preview' && !/^(SCRIPT|STYLE|LINK)$/.test(n.tagName) && !gameCv && h.path.indexOf(n) < 0 && !n.classList.contains('lm-shot-hide')) {
                            n.classList.add('lm-shot-hide');
                            h.hidden.push(n);
                        }
                    }
                });
            });
            mo.observe(D.body, { childList: true });
            /* #270 HUD-02: a game canvas inside another element: that element's new children are hidden too, as its
             * others were at the start (hideAround) */
            var moIn = mo;
            h.path.forEach(function (p) { var par = p.parentNode; if (par && par !== D.body && par.nodeType === 1) moIn.observe(par, { childList: true }); });
        } catch (e) { }
        /* the menu opening (a death on any server, a lost connection) shows the HUD again, as Esc
         * does: under the hide it opened invisible and clicks and taps went to the game. Started
         * with the menu open (a capture of the game behind it), the menu stays hidden. */
        /* the menu owner's menuVisibility hook (app-menu-visibility.js, #266 FX-UI-01): it reports the menu's effective
         * visibility once per change, MC's nick dialog included (an #overlays observer of its own missed that) */
        /* the mode's observer, hook, idle timer and page listeners: one lifecycle scope (#267), disposed by shotOff */
        var sc = W.lmUtil.scope('smallTools.shot');
        var obs = mo;
        if (obs) sc.add(function () { obs!.disconnect(); });
        sc.hook(W._lmHooks, 'menuVisibility', function (d) { if (d.visible) shotOff(); });
        if (noMotion()) chip.style.transition = 'none';
        var idleOff = function () { };
        var wake = function () { chip.classList.remove('idle'); idleOff(); idleOff = sc.timeout(function () { chip.classList.add('idle'); }, 2500); };
        sc.listen(W, 'mousemove', wake, true);
        sc.listen(W, 'touchstart', wake, { capture: true, passive: true });
        sc.listen(W, 'keydown', shotKey, true);
        shot = { h: h, chip: chip, scope: sc };
        wake();
    }
    function shotOff() {
        if (!shot) return;
        var s = shot;
        shot = null;
        s.h.hidden.forEach(function (n) { n.classList.remove('lm-shot-hide'); });
        s.scope.dispose();
        if (s.chip.parentNode) s.chip.parentNode.removeChild(s.chip);
        D.body.classList.remove('lm-shot-on');
    }
    /* the close key (Esc by default) leaves screenshot mode only (it does not open the menu as well) */
    /** @param {KeyboardEvent} e */
    function shotKey(e: KeyboardEvent) {
        if (shot && closeKey(e)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (D.getElementById('lm-st-shot-preview')) closePreview(); else shotOff();
        }
    }
    /* Runs cb right after the next drawn frame, in the same task: a WebGL canvas without
     * preserveDrawingBuffer still holds the picture then. Uses the frame hook of the render loop
     * (window._lmAfterFrame; an earlier hook keeps running). */
    /** @param {() => void} cb */
    function afterFrame(cb: () => void) {
        var prev = W._lmAfterFrame, done = false, to = 0;
        var finish = function () {
            if (done) return;
            done = true;
            clearTimeout(to);
            if (W._lmAfterFrame === hook) W._lmAfterFrame = prev;
            cb();
        };
        var hook = function () {
            if (prev) { try { prev(); } catch (e) { } }
            finish();
        };
        W._lmAfterFrame = hook;
        /* no frame (hidden tab, render loop stopped): capture what is there */
        to = setTimeout(finish, 700);
    }
    /** @param {DOMRect} r @param {DOMRect} base @param {number} sx @param {number} sy @returns {number[]} */
    function rectIn(r: DOMRect, base: DOMRect, sx: number, sy: number): number[] { return [(r.left - base.left) * sx, (r.top - base.top) * sy, r.width * sx, r.height * sy]; }
    /** @template {Element} T @param {T | null} n @returns {n is T} */
    function shown<T extends Element>(n: T | null): n is T {
        if (!n || !n.getBoundingClientRect) return false;
        var cs = W.getComputedStyle(n);
        if (cs.display === 'none' || +cs.opacity === 0) return false;
        var r = n.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }
    /** @param {CanvasRenderingContext2D} ctx @param {Element} node @param {DOMRect} base @param {number} sx @param {number} sy */
    function drawHudBox(ctx: CanvasRenderingContext2D, node: Element, base: DOMRect, sx: number, sy: number) {
        var cs = W.getComputedStyle(node), r = rectIn(node.getBoundingClientRect(), base, sx, sy);
        var bg = cs.backgroundColor;
        ctx.save();
        ctx.fillStyle = bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg) ? bg : 'rgba(0,0,0,0.4)';
        ctx.fillRect(r[0], r[1], r[2], r[3]);
        ctx.restore();
        return r;
    }
    /** @param {CanvasRenderingContext2D} ctx @param {DOMRect} base @param {number} sx @param {number} sy */
    function drawLeaderboard(ctx: CanvasRenderingContext2D, base: DOMRect, sx: number, sy: number) {
        var lb = D.getElementById('leaderboard-hud');
        if (!shown(lb)) return;
        var r = drawHudBox(ctx, lb, base, sx, sy);
        var lines = /** @type {Array<[string, CSSStyleDeclaration]>} */ (([]) as Array<[string, CSSStyleDeclaration]>), h5 = lb.querySelector('h5'), data = D.getElementById('leaderboard-data');
        if (h5) lines.push([plain(h5.textContent), W.getComputedStyle(h5)]);
        if (data) for (var c = data.firstElementChild; c; c = c.nextElementSibling) lines.push([plain(c.textContent), W.getComputedStyle(c)]);
        var y = r[1] + 4 * sy, pad = 8 * sx;
        ctx.save();
        ctx.beginPath();
        ctx.rect(r[0], r[1], r[2], r[3]);
        ctx.clip();
        ctx.textBaseline = 'top';
        lines.forEach(function (l, i) {
            var fs = (parseFloat(l[1].fontSize) || 14) * sy;
            ctx.font = (i === 0 ? '700 ' : '400 ') + fs + 'px ' + (l[1].fontFamily || 'sans-serif');
            ctx.fillStyle = l[1].color || '#fff';
            ctx.textAlign = i === 0 ? 'center' : 'left';
            ctx.fillText(l[0], i === 0 ? r[0] + r[2] / 2 : r[0] + pad, y, r[2] - pad * 2);
            y += fs * 1.35;
        });
        ctx.restore();
    }
    /** @param {CanvasRenderingContext2D} ctx @param {DOMRect} base @param {number} sx @param {number} sy */
    function drawMinimap(ctx: CanvasRenderingContext2D, base: DOMRect, sx: number, sy: number) {
        var hud = D.getElementById('minimap-hud');
        if (!shown(hud)) return;
        /* the minimap is not redrawn while screenshot mode hides it (app-skin-upload.js): draw it now */
        var app = W.application, dms = W.defaultmapsettings;
        if (shot && dms && dms.showMiniMap && app && typeof app.drawMiniMap === 'function') { try { app.drawMiniMap(); } catch (e) { } }
        drawHudBox(ctx, hud, base, sx, sy);
        var cs = hud.querySelectorAll('canvas');
        for (var i = 0; i < cs.length; i++) {
            if (!shown(cs[i])) continue;
            var r = rectIn(cs[i].getBoundingClientRect(), base, sx, sy);
            try { ctx.drawImage(cs[i], r[0], r[1], r[2], r[3]); } catch (e) { }
        }
    }
    function stamp() {
        var d = new Date(), p = W.lmUtil.pad2;
        return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    }
    var capturing = false;
    /** @param {(err: unknown, blob?: Blob, canvas?: HTMLCanvasElement | null) => void} [done] */
    function capture(done?: (err: unknown, blob?: Blob, canvas?: HTMLCanvasElement | null) => void) {
        /* one capture at a time: a callback of a refused request is answered at once (#146 LM-B72:
         * it was never called) */
        if (capturing) { if (done) done(new Error('busy')); return; }
        capturing = true;
        var opts = shotOpts();
        afterFrame(function () {
            var out = /** @type {HTMLCanvasElement | null} */ ((null) as HTMLCanvasElement | null), err = null;
            try { out = composeShot(opts); } catch (e) { err = e; }
            if (!out) {
                capturing = false;
                toast('error', t('shotFailed'));
                if (done) done(err || new Error('no canvas'));
                return;
            }
            var fail = /** @param {unknown} e a thrown value (a SecurityError for a tainted canvas) or null */ function (e: unknown) {
                capturing = false;
                toast('error', e && (e as { name?: unknown }).name === 'SecurityError' ? t('shotTainted') : t('shotFailed'));
                if (done) done(e || new Error('toBlob'));
            };
            try {
                out.toBlob(function (blob) {
                    capturing = false;
                    if (!blob) { fail(null); return; }
                    try { saveShot(blob); } catch (e) { toast('error', t('shotFailed')); }
                    if (done) done(null, blob, out);
                }, 'image/png');
            } catch (e) { fail(e); }
        });
    }
    /* The canvases modules put right after #canvas at its z-index (Practice, Replay Studio overlays,
     * as render-pixi-init.ts _lmPixiExtras finds them), shown and not under the HUD hide. */
    /** @param {HTMLCanvasElement} main @param {HTMLCanvasElement[]} known @returns {HTMLCanvasElement[]} */
    function overlaysAfter(main: HTMLCanvasElement, known: HTMLCanvasElement[]): HTMLCanvasElement[] {
        var out: HTMLCanvasElement[] = [], z = main.style.zIndex;
        if (!z) return out;
        for (var n = main.nextElementSibling; n; n = n.nextElementSibling) {
            if (n.tagName !== 'CANVAS' || known.indexOf(n as HTMLCanvasElement) >= 0) continue;
            var c = n as HTMLCanvasElement;
            if (c.style.zIndex !== z || !(c.width > 0 && c.height > 0) || !shown(c) || W.getComputedStyle(c).visibility === 'hidden') continue;
            out.push(c);
        }
        return out;
    }
    /* All game layers in their stacking order onto one canvas of the main canvas' pixel size.
     * PixiJS draws #canvas (its bridge) and the module overlays in its own canvas: while that canvas is
     * shown, #canvas (filter opacity(0)) is left out, not hidden by a ctx.filter some browsers lack.
     * The other renderers add the overlays right above #canvas: every renderer saves what is seen. */
    /** @param {StShotOpts} opts @returns {HTMLCanvasElement | null} */
    function composeShot(opts: StShotOpts): HTMLCanvasElement | null {
        /* a game layer hidden by its visibility is not seen either (as overlaysAfter judges the overlays;
         * shown() itself leaves visibility out for the HUD boxes the screenshot mode hides): #146 LM-B71 */
        var dr = W.drawRender, all = gameCanvases(), shownAll = all.filter(function (c) {
            if (!shown(c)) return false;
            var v = W.getComputedStyle(c).visibility;
            return v !== 'hidden' && v !== 'collapse';
        });
        if (!shownAll.length) return null;
        var main = (dr && dr.canvas) || shownAll[0];
        var px = dr && dr._lmPixi, pxOn = !!(px && px.canvas && shownAll.indexOf(px.canvas) >= 0);
        if (px && px.canvas && all.indexOf(px.canvas) < 0) all.push(px.canvas);
        var layers: HTMLCanvasElement[] = [];
        shownAll.forEach(function (c) {
            if (c !== main) layers.push(c);
            else if (!pxOn) layers = layers.concat([c], overlaysAfter(c, all));
        });
        if (!layers.length) return null;
        var base = main.getBoundingClientRect();
        var w = main.width || Math.round(base.width), h = main.height || Math.round(base.height);
        if (!(w > 0 && h > 0)) return null;
        var sx = w / (base.width || w), sy = h / (base.height || h);
        var out = D.createElement('canvas');
        out.width = w;
        out.height = h;
        /* a new canvas always gives its 2d context */
        var ctx = /** @type {CanvasRenderingContext2D} */ ((out.getContext('2d')) as CanvasRenderingContext2D);
        var bg = W.getComputedStyle(D.body).backgroundColor;
        ctx.fillStyle = bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg) ? bg : '#000';
        ctx.fillRect(0, 0, w, h);
        layers.forEach(function (c) {
            var r = rectIn(c.getBoundingClientRect(), base, sx, sy);
            var f = W.getComputedStyle(c).filter;
            ctx.save();
            if (f && f !== 'none' && 'filter' in ctx) ctx.filter = f;
            ctx.drawImage(c, r[0], r[1], r[2], r[3]);
            ctx.restore();
        });
        if (opts.map) drawMinimap(ctx, base, sx, sy);
        if (opts.lb) drawLeaderboard(ctx, base, sx, sy);
        return out;
    }
    var previewUrl: string | null = null;
    /** @param {string} url */
    function releaseShot(url: string) {
        setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    }
    /** @param {Blob} blob */
    function saveShot(blob: Blob) {
        closePreview();
        var url = URL.createObjectURL(blob), name = 'legendmod-' + stamp() + '.png';
        /* phones (and the expanding.land frame) often ignore downloads: show the picture to keep */
        if (isTouch()) {
            previewUrl = url;
            try { showPreview(url, name); }
            catch (e) { closePreview(); throw e; }
            return;
        }
        try {
            var a = el('a');
            a.href = url;
            a.download = name;
            a.style.display = 'none';
            D.body.appendChild(a);
            try { a.click(); }
            finally { a.remove(); }
        } finally { releaseShot(url); }
        toast('success', t('shotSaved'));
    }
    function closePreview() {
        var p = D.getElementById('lm-st-shot-preview');
        if (p && p.parentNode) p.parentNode.removeChild(p);
        var url = previewUrl;
        previewUrl = null;
        if (url) releaseShot(url);
    }
    /** @param {string} url @param {string} name */
    function showPreview(url: string, name: string) {
        var c = colors();
        var p = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:999997;background:rgba(0,0,0,0.8);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:8px;box-sizing:border-box;color:#fff;font:12px sans-serif;');
        p.id = 'lm-st-shot-preview';
        /* full screen: not a window (.lm-modal-container would give it a window's border and corners);
         * lm-st-win only for the button style */
        p.classList.add('lm-st-win');
        p.dir = langDir();
        var img = el('img', 'max-width:100%;max-height:calc(100% - 60px);object-fit:contain;border:1px solid rgba(255,255,255,0.3);');
        img.src = url;
        img.alt = name;
        p.appendChild(img);
        p.appendChild(el('div', 'opacity:.85;text-align:center;', t('shotPreview')));
        var row = el('div', 'display:flex;gap:8px;');
        var a = el('a', 'display:inline-block;line-height:30px;text-decoration:none;background:' + c.mc + ';color:' + c.pc + ';', t('save'));
        a.className = 'lm-st-btn main';
        a.href = url;
        a.download = name;
        row.appendChild(a);
        row.appendChild(button(t('close'), false, closePreview));
        p.appendChild(row);
        ['mousedown', 'pointerdown', 'touchstart'].forEach(function (ev) { p.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
        D.body.appendChild(p);
    }
    /* ═══ The menu at a setting, the Hotkeys window at a command (LMSmallTools.jump) ═══ */

    function showMenu() {
        try {
            var ov = D.getElementById('overlays');
            if ((!ov || ov.style.display === 'none' || !ov.offsetHeight) && W.application && typeof W.application.showMenu === 'function') W.application.showMenu();
        } catch (e) { }
    }
    /** @param {Element | null} node */
    function flash(node: Element | null) {
        if (!node) return;
        try { node.scrollIntoView({ block: 'center' }); } catch (e) { try { node.scrollIntoView(); } catch (e2) { } }
        node.classList.add('lm-st-flash');
        setTimeout(function () { node.classList.remove('lm-st-flash'); }, noMotion() ? 3000 : 2400);
    }
    /* the menu's Hotkeys tab at a command's row (the field is not focused: a key press would rebind it);
     * the tab opens through the shared menu tab path (switchMenuTabs) */
    /** @param {string} cmd */
    function jumpHotkey(cmd: string) {
        /* #248: the category that holds the row first (a row of another category is hidden) */
        var hs = W.hotkeysSetup;
        try { if (hs && typeof hs._lmHkReveal === 'function') hs._lmHkReveal(cmd); } catch (e) { }
        var hkWin = D.getElementById('hotkeys');
        if (hkWin && !(hkWin.offsetWidth || hkWin.offsetHeight)) {
            showMenu();
            var link = /** @type {HTMLElement | null} */ ((D.querySelector('.hotkeys-link')) as HTMLElement | null);
            if (link) link.click();
        }
        setTimeout(function () {
            var input = D.getElementById(cmd);
            var row = input && input.closest ? input.closest('.row') : null;
            flash(row || input);
            try { if (W.jQuery) (W.jQuery as LmJQueryStatic)('#hotkeys .submenu-panel').perfectScrollbar('update'); /* window.jQuery: untyped, tested */ } catch (e) { }
        }, 550);
    }
    /** @param {string} id */
    function jumpSetting(id: string) {
        /* a control of the Hotkeys tab */
        var hkEl = D.getElementById(id);
        if (hkEl && hkEl.closest && hkEl.closest('#hotkeys')) { jumpHotkey(id); return; }
        showMenu();
        /* #226: the setting's category first (a search that hides its row is cleared), then the tab, whose
         * opening makes the switches and sliders now shown */
        var app = W.application;
        try { if (app && typeof app._lmSettingsReveal === 'function') app._lmSettingsReveal(id); } catch (e) { }
        var tab = /** @type {HTMLElement | null} */ ((D.querySelector('.menu-tabs a[href="#og-settings"]')) as HTMLElement | null);
        if (tab) tab.click();
        /* a slider's id is its setting's with -slider */
        setTimeout(function () { var n = D.getElementById(id) || D.getElementById(id + '-slider'); flash(n && n.closest ? n.closest('.preset-box, label, div') || n : n); }, 300);
    }

    function openShotWindow() {
        var w = openWin('lm-st-shot', t('shotTitle'), 420);
        w.body.appendChild(el('p', '', t('shotHelp'))).className = 'lm-st-help';
        var o = shotOpts();
        w.body.appendChild(check(t('shotLb'), o.lb, function (v) { setShotOpt('lb', v); }));
        w.body.appendChild(check(t('shotMap'), o.map, function (v) { setShotOpt('map', v); }));
        w.foot.appendChild(button(t('shotStart'), false, function () { shotOn(); }));
        w.foot.appendChild(button(t('shotCapture'), true, function () { closeWin(); capture(); }));
        w.foot.appendChild(button(t('close'), false, closeWin));
    }

    /* ═══ Private data out of Settings > "Copy debug info" ═══ */

    function secretsNow() {
        var out = /** @type {string[]} */ (([]) as string[]), add = /** @param {unknown} s */ function (s: unknown) { if (typeof s === 'string' && s.trim()) out.push(s.trim()); };
        (Array.isArray(W.profiles) ? W.profiles : []).forEach(function (p) { if (p) { add(p.nick); add(p.clanTag); add(p.skinURL); } });
        var o = W.ogarcopythelb;
        if (o) { add(o.nick); add(o.clanTag); add(o.skinURL); }
        ['nick', 'clantag', 'skin'].forEach(function (id) { var n = /** @type {HTMLInputElement | null} */ ((D.getElementById(id)) as HTMLInputElement | null); if (n) add(n.value); });
        var s = settings();
        if (typeof s.FacebookIDs === 'string') s.FacebookIDs.split(/[\s,;]+/).forEach(add);
        return out;
    }
    /** @param {unknown} text */
    function redactReport(text: unknown) { return redact(text, secretsNow(), { keepHosts: true }); }

    /* ═══ Wiring ═══ */

    /** @type {Record<string, () => void>} */
    var WINS: Record<string, () => void> = { radial: openRadialEditor, screenshot: openShotWindow };
    /** @type {Record<string, string>} */
    var WIN_IDS: Record<string, string> = { radial: 'lm-st-radial', screenshot: 'lm-st-shot' };
    api['open'] = /** @param {string} name */ function (name: string) { if (own(WINS, name)) WINS[name](); };
    api['toggle'] = /** @param {string} name */ function (name: string) { if (!own(WINS, name)) return; if (isOpen(WIN_IDS[name])) closeWin(); else WINS[name](); };
    api['close'] = closeWin;
    api['isOpen'] = /** @param {string} [name] */ function (name?: string) { return name ? isOpen(WIN_IDS[name]) : !!win; };
    api['radialDown'] = function () { ringOpen(true); };
    api['radialUp'] = ringRelease;
    api['radialOpen'] = function () { return !!ring; };
    api['radialPoint'] = ringPoint;
    api['radialClose'] = function () { ringClose(false); };
    api['shotToggle'] = function () { if (shot) shotOff(); else shotOn(); };
    api['shotOn'] = shotOn;
    api['shotOff'] = shotOff;
    api['shotActive'] = function () { return !!shot; };
    api['capture'] = capture;
    api['compose'] = function () { return composeShot(shotOpts()); };
    api['redactReport'] = redactReport;
    /* Checked by the hotkeys window when a key is pressed for a command (ogario.v4.js setHotkey):
     * null = fine; { level: 'block' } = the browser keeps that key, so it is refused;
     * { level: 'warn' } = allowed, but the browser may still act on it. */
    api['keyCheck'] = /** @param {string | null | undefined} key the key name as the hotkeys window stores it */ function (key: string | null | undefined) {
        key = String(key || '');
        /* what: the reason in the chosen language; msg: the whole message for the toast */
        var res = /** @param {string} level @param {string} what */ function (level: string, what: string) { return { level: level, what: what, msg: t(level === 'block' ? 'kcBlock' : 'kcWarn', [key, what]) }; };
        if (own(BROWSER_KEYS, key)) {
            var b = BROWSER_KEYS[key];
            if (b[0] === 'block' || b[0] === 'warn') return res(b[0], browserWhat(b));
        }
        return null;
    };
    /* the menu at a setting or the Hotkeys window at a command's row, highlighted (the Settings
     * search's Hotkeys hints) */
    api['jump'] = /** @param {unknown} id */ function (id: unknown) {
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return false;
        addStyle();
        jumpSetting(id);
        return true;
    };

    /* Language change: an open window is built again in the new language, the HUD hide chip follows. */
    if (W.LMi18n && typeof W.LMi18n.onChange === 'function') W.LMi18n.onChange(function () {
        try {
            if (win) for (var n in WIN_IDS) if (own(WIN_IDS, n) && WIN_IDS[n] === win.id) { WINS[n](); break; }
            var cap = D.getElementById('lm-shot-cap'), sx = D.getElementById('lm-shot-x');
            if (cap) cap.textContent = t('shotCapture');
            if (sx) sx.title = t('close');
        } catch (e) { }
    });
})();
