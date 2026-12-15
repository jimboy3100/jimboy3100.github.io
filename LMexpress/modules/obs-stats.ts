// @ts-check
/* Legend Mod OBS statistics output (#124): a small window that shows only your own numbers (mass,
 * rank, cells, time alive; optionally the slot you control and how many of your players live), for
 * an OBS Studio "Window Capture" source. Hidden and opt-in: its one entry is a plain link at the end
 * of Settings > Stats (no HUD control, popup, toolbar, Discover card or hotkey); this file is loaded
 * the first time that link is clicked (feature-loaders.js window.LMObsStats stand-in).
 *
 * Off by default and never started by a setting: only the Start button of its panel starts it, so an
 * imported profile, a cloud sync or a preset cannot. The saved settings (obsStatsFields, obsStatsLayout,
 * obsStatsBg, obsStatsFontSize, obsStatsOther) say only what the window shows and how.
 * While it is stopped (also once this file is loaded) nothing runs: no listener, timer or window.
 * While it runs:
 *   - one LMEvents listener (dirty) on the documented events that change what is shown, and one
 *     pending timer at most: an update at most every 500 ms after a change (2 a second) and a
 *     heartbeat every second (time alive moves on); unchanged text is not written again;
 *   - the numbers are read at that tick from the owners (the player you control: lmMbPlayers,
 *     lmMbAlive, lmTimeAlive; the leaderboard place of the main player) into a snapshot built by a
 *     positive allowlist of numbers (buildSnapshot): no nick, tag, skin, server, chat, coordinates,
 *     other players, party code, token or account id ever reaches the window;
 *   - the window is an about:blank popup of this page (same origin, written directly through the
 *     DOM with textContent: no message channel, so nothing else can feed or read it); its numbers
 *     fade out by themselves 3 s after the last heartbeat (a Web Animation in that window), so a
 *     game tab that crashed or froze leaves no stale numbers on stream;
 *   - Stop, closing the window, leaving or reloading the page (pagehide) end it and blank the window.
 * Multibox: the numbers are those of the player you control (its own mass, cells and time alive);
 * the rank is the main player's leaderboard place, shown only while you control the main player
 * (a unit has none). Practice and replays show nothing unless "Also in Practice and Replay" is on
 * (then labelled); a replay never shows a time alive (its clock is not the game's).
 * Nothing is sent to any server, no external script or font is used.
 */
(function () {
    'use strict';
    if (window._lmObsStatsLoaded) return;
    window._lmObsStatsLoaded = true;

    /* texts: developers/i18n/src/pkg-obs.json */
    var P = 'pkg.obs.';
    /** @param {string} k @returns {string} */
    function t(k: string): string { return typeof window.lmT === 'function' ? window.lmT(P + k) : k; }

    type ObsField = 'mass' | 'rank' | 'cells' | 'time' | 'slot' | 'living';
    type ObsState = 'playing' | 'spectating' | 'menu' | 'disconnected';
    type ObsLayout = 'row' | 'stack' | 'minimal';
    type ObsBg = 'green' | 'magenta' | 'black' | 'theme';
    /* what the window may show: numbers and two words, nothing else */
    type ObsSnapshot = {
        readonly context: LmEventContext;
        readonly state: ObsState;
        readonly mass: number | null;
        readonly rank: number | null;
        readonly cells: number | null;
        readonly aliveSeconds: number | null;
        readonly activeSlot: number | null;
        readonly livingPlayers: number | null;
    };
    /* the raw readings (unknown: whatever the engine holds) */
    type ObsRaw = { context: unknown; state: unknown; mass: unknown; rank: unknown; cells: unknown; aliveMs: unknown; slot: unknown; living: unknown };
    type ObsLine = { readonly label: string; readonly value: string };
    type ObsOpts = { fields: ObsField[]; layout: ObsLayout; bg: ObsBg; font: number; other: boolean };
    type ObsSession = {
        win: Window;
        root: HTMLElement;
        anim: Animation | null;
        timer: number | null;
        timerAt: number;
        lastAt: number;
        lastText: string;
        lookKey: string;
        writes: number;
    };

    var FIELDS: ObsField[] = ['mass', 'rank', 'cells', 'time', 'slot', 'living'];
    var DEFAULT_FIELDS: ObsField[] = ['mass', 'rank', 'cells', 'time'];
    /* the look settings' definitions (#253 Workstream D: lmSetting, LM_SETTINGS_SCHEMA; this file loads after the core):
     * their choices, range and default are the schema's, not a copy here */
    function setting(k: 'obsStatsLayout' | 'obsStatsBg' | 'obsStatsFontSize'): LmSetting {
        var s = window.lmSetting(k);
        if (!s) throw new Error('obs-stats: no setting ' + k);
        return s;
    }
    /* the schema's choices of a list setting (obsStatsLayout, obsStatsBg) */
    var LAYOUTS = (setting('obsStatsLayout').rule!.choices || []) as ObsLayout[];
    var BGS = (setting('obsStatsBg').rule!.choices || []) as ObsBg[];
    var MIN_MS = 500;       /* at most 2 updates a second */
    var BEAT_MS = 1000;     /* heartbeat: time alive moves on, the window's fade-out is re-armed */
    var TTL_MS = 3000;      /* the window blanks itself 3 s after the last heartbeat */
    var WIN_NAME = 'lm-obs-stats';
    /* the documented events that change what is shown (developers/LMEvents.md) */
    var EVENTS: LmEventName[] = ['spawn', 'death', 'massUpdate', 'leaderboard', 'multiboxSwap', 'playerAdded', 'playerRemoved',
        'playerSpawned', 'playerDied', 'playerDisconnected', 'disconnect', 'serverChange', 'connectionReady', 'replayStart', 'replayStop'];

    /* ---------- pure helpers (also used by developers/tests/settings.js) ---------- */

    /** a whole number in [0, max], else null @param {unknown} n @param {number} max @returns {number | null} */
    function stat(n: unknown, max: number): number | null {
        return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? Math.floor(n) : null;
    }
    /** a leaderboard place: 0 is "not listed" (null) @param {unknown} n @returns {number | null} */
    function asRank(n: unknown): number | null {
        var r = stat(n, 100000);
        return r === null || r === 0 ? null : r;
    }
    /** the saved field list: only known fields, each once, in the fixed order; not a text: the default
     * @param {unknown} s @returns {ObsField[]} */
    function parseFields(s: unknown): ObsField[] {
        if (typeof s !== 'string') return DEFAULT_FIELDS.slice();
        var want = s.slice(0, 200).split(',').map(function (x) { return x.trim(); });
        return FIELDS.filter(function (f) { return want.indexOf(f) >= 0; });
    }
    /** @param {unknown} v @returns {ObsLayout} */
    function asLayout(v: unknown): ObsLayout { return setting('obsStatsLayout').orDefault(v) as ObsLayout; }
    /** @param {unknown} v @returns {ObsBg} */
    function asBg(v: unknown): ObsBg { return setting('obsStatsBg').orDefault(v) as ObsBg; }
    /** @param {unknown} v @returns {number} */
    function asFont(v: unknown): number { var s = setting('obsStatsFontSize'); return (typeof v === 'number' && Number.isFinite(v) ? s.fit(v) : s.def) as number; }

    /** The snapshot, by a positive allowlist: each field is read on its own and checked; nothing of
     * the raw object is copied. Not playing: no numbers at all. @param {ObsRaw} r @returns {ObsSnapshot} */
    function buildSnapshot(r: ObsRaw): ObsSnapshot {
        var ctx: LmEventContext = r.context === 'practice' ? 'practice' : r.context === 'replay' ? 'replay' : 'live';
        var st: ObsState = r.state === 'playing' ? 'playing' : r.state === 'spectating' ? 'spectating' : r.state === 'disconnected' ? 'disconnected' : 'menu';
        var play = st === 'playing';
        var slot = stat(r.slot, 54), ms = stat(r.aliveMs, 7 * 24 * 3600 * 1000);
        return Object.freeze({
            context: ctx,
            state: st,
            mass: play ? stat(r.mass, 1e9) : null,
            rank: play ? asRank(r.rank) : null,
            cells: play ? stat(r.cells, 100000) : null,
            /* a replay's own clock is not the game's: no time alive there */
            aliveSeconds: play && ctx !== 'replay' && ms !== null ? Math.floor(ms / 1000) : null,
            activeSlot: play && slot !== null && slot >= 1 ? slot : null,
            livingPlayers: play ? stat(r.living, 54) : null
        });
    }
    /** @param {number} sec @returns {string} */
    function fmtTime(sec: number): string {
        var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
        return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    /** @param {number} n @returns {string} */
    function fmtNum(n: number): string {
        var u = window.lmUtil;
        return u && typeof u.fmtInt === 'function' ? u.fmtInt(n) : String(n);
    }
    /** What the window shows: one line per chosen field ('-' for a number not known now), after a
     * Practice / Replay tag when those are shown; none (a blank window) while not playing, or in
     * Practice and replays without the option.
     * @param {ObsSnapshot} s @param {ObsField[]} fields @param {boolean} other @returns {ObsLine[]} */
    function formatLines(s: ObsSnapshot, fields: ObsField[], other: boolean): ObsLine[] {
        if (s.state !== 'playing' || (s.context !== 'live' && !other)) return [];
        var out: ObsLine[] = [];
        if (s.context !== 'live') out.push({ label: '', value: t(s.context === 'practice' ? 'tagPractice' : 'tagReplay') });
        fields.forEach(function (f) {
            var v: string;
            if (f === 'mass') v = s.mass === null ? '-' : fmtNum(s.mass);
            else if (f === 'rank') v = s.rank === null ? '-' : '#' + s.rank;
            else if (f === 'cells') v = s.cells === null ? '-' : String(s.cells);
            else if (f === 'time') v = s.aliveSeconds === null ? '-' : fmtTime(s.aliveSeconds);
            else if (f === 'slot') v = s.activeSlot === null ? '-' : 'P' + s.activeSlot;
            else v = s.livingPlayers === null ? '-' : String(s.livingPlayers);
            out.push({ label: t('f.' + f), value: v });
        });
        return out;
    }
    /* the preview's numbers: made up, nothing is read */
    var SYNTHETIC: ObsSnapshot = buildSnapshot({ context: 'live', state: 'playing', mass: 12345, rank: 3, cells: 7, aliveMs: 154000, slot: 1, living: 1 });

    /* ---------- reading the game (at a tick only, never per frame) ---------- */

    /** @returns {ObsRaw} */
    function readRaw(): ObsRaw {
        var E = window.LMEvents, api = E && E.api, LM = window.legendmod || null;
        var ctx: LmEventContext = api ? api.getContext() : 'live';
        var living = typeof lmMbLiving === 'function' ? lmMbLiving() : (api && api.isPlaying() ? 1 : 0);
        /* the player you control (lmMbPlayers.activeSlot: 1 the main player, 2-54 a unit, #240) */
        var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null;
        var slot = reg && +reg.activeSlot >= 1 ? +reg.activeSlot : 1;
        var p = slot > 1 && reg ? reg.get(slot) : LM;
        var current = !!p && (p === LM || (typeof lmMbUnitValid === 'function' ? lmMbUnitValid(p) : !!reg && reg.get(slot) === p));
        var alive = current && !!p && (typeof lmMbAlive === 'function' ? lmMbAlive(p) : p === LM && !!LM && !!LM.play);
        var hasOpenSock = function (o: { isSocketOpen?: () => boolean; socket?: { readyState?: number } | null } | null | undefined): boolean {
            return !!o && (typeof o.isSocketOpen === 'function' ? o.isSocketOpen() : !!o.socket && o.socket.readyState === 1);
        };
        var selectedOpen = ctx !== 'live' || hasOpenSock(p);
        var livingOpen = ctx !== 'live' ||
            (!!LM && hasOpenSock(LM) && (typeof lmMbAlive === 'function' ? lmMbAlive(LM) : !!LM.play)) ||
            (!!reg && typeof reg.get === 'function' && [2, 3, 4, 5, 6].some(function (k) {
                var u = reg!.get(k);
                return !!u && (typeof lmMbUnitValid !== 'function' || lmMbUnitValid(u)) &&
                    (typeof lmMbAlive === 'function' ? lmMbAlive(u) : false) && hasOpenSock(u);
            }));
        var state: ObsState;
        if (alive && selectedOpen) state = 'playing';
        else if (ctx === 'live' && !livingOpen && (living === 0 || !LM || typeof LM.isSocketOpen !== 'function' || !LM.isSocketOpen() || selectedOpen === false)) state = 'disconnected';
        else if (living > 0 && livingOpen) state = 'playing';
        else {
            var ss = typeof lmSessionType === 'function' ? lmSessionType() : '';
            state = ss === 'spectate' || ss === 'worldSpectate' ? 'spectating' : 'menu';
        }
        var raw: ObsRaw = { context: ctx, state: state, mass: null, rank: null, cells: null, aliveMs: null, slot: null, living: living };
        if (state !== 'playing' || !LM) return raw;
        raw.slot = slot;
        if (!p || !alive || !selectedOpen) return raw;
        if (p === LM) {
            raw.mass = LM.playerMass;
            raw.cells = LM.playerCells ? LM.playerCells.length : null;
            raw.rank = LM.playerPosition;
        } else {
            raw.mass = p.playerMass;
            raw.cells = p.playerCellIDs ? p.playerCellIDs.length : null;
        }
        /* the life's own clock (history-badges.js; NaN: only read) */
        if (typeof lmTimeAlive === 'function') raw.aliveMs = lmTimeAlive(p, NaN);
        return raw;
    }

    /** the saved look and fields (settings; read at each tick: a change shows at once)
     * @returns {ObsOpts} */
    var _optFieldsRaw: unknown = null, _optFields: ObsField[] = DEFAULT_FIELDS.slice();
    function opts(): ObsOpts {
        var s = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings : null;
        var fr = s ? s.obsStatsFields : undefined;
        if (fr !== _optFieldsRaw) { _optFieldsRaw = fr; _optFields = parseFields(fr); }
        return {
            fields: _optFields,
            layout: asLayout(s ? s.obsStatsLayout : undefined),
            bg: asBg(s ? s.obsStatsBg : undefined),
            font: asFont(s ? s.obsStatsFontSize : undefined),
            other: !!(s && s.obsStatsOther)
        };
    }

    /* ---------- the look (CSSOM only: no style element or HTML is written into the window) ---------- */

    /** the theme's colours as values (the capture window has no CSS variables of this page)
     * @returns {{ mc: string, pc: string }} */
    function themeColors(): { mc: string, pc: string } {
        var ds = (typeof window.lmThemeEffective === 'function' && window.lmThemeEffective() ||
            (typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : {})) as { menuMainColor?: string, menuPanelColor?: string };
        var hex = /^#[0-9a-fA-F]{3,8}$/;
        return { mc: hex.test(String(ds.menuMainColor || '')) ? String(ds.menuMainColor) : '#01d9cc', pc: hex.test(String(ds.menuPanelColor || '')) ? String(ds.menuPanelColor) : '#00243e' };
    }
    var BG_COLOR: Record<ObsBg, string> = { green: '#00ff00', magenta: '#ff00ff', black: '#000000', theme: '' };
    /** @param {HTMLElement} body @param {HTMLElement} root @param {ObsOpts} o @param {{ mc: string, pc: string }} [tc] */
    function applyLook(body: HTMLElement, root: HTMLElement, o: ObsOpts, tc?: { mc: string, pc: string }) {
        var c = tc || themeColors();
        body.style.margin = '0';
        body.style.overflow = 'hidden';
        body.style.background = BG_COLOR[o.bg] || c.pc;
        var rs = root.style;
        rs.display = 'flex';
        rs.flexDirection = o.layout === 'stack' ? 'column' : 'row';
        rs.flexWrap = 'wrap';
        rs.alignItems = o.layout === 'stack' ? 'flex-start' : 'baseline';
        rs.gap = o.layout === 'stack' ? '0.15em' : '0.4em 1.1em';
        rs.padding = '0.3em 0.5em';
        rs.fontFamily = 'Ubuntu, "Segoe UI", Arial, sans-serif';
        rs.fontWeight = '700';
        rs.fontSize = o.font + 'px';
        rs.lineHeight = '1.2';
        rs.color = '#ffffff';
        rs.textShadow = '0 0 2px #000, 0 0 2px #000, 1px 1px 0 #000';
        root.setAttribute('data-lm-label', c.mc);
    }
    /** the lines into root, as text nodes (label in the theme colour, value in white)
     * @param {HTMLElement} root @param {ObsLine[]} lines @param {boolean} labels */
    function draw(root: HTMLElement, lines: ObsLine[], labels: boolean) {
        var d = root.ownerDocument, mc = root.getAttribute('data-lm-label') || '#01d9cc';
        while (root.firstChild) root.removeChild(root.firstChild);
        for (var i = 0; i < lines.length; i++) {
            var row = d.createElement('div');
            row.style.whiteSpace = 'nowrap';
            if (labels && lines[i].label) {
                var l = d.createElement('span');
                l.style.color = mc;
                l.style.marginRight = '0.3em';
                l.textContent = lines[i].label;
                row.appendChild(l);
            }
            var v = d.createElement('span');
            v.textContent = lines[i].value;
            row.appendChild(v);
            root.appendChild(row);
        }
    }

    /* ---------- the session (one at a time; started only by the Start button) ---------- */

    var cur: ObsSession | null = null;
    /* the last stopped session (Clear blanks its window while it is open) */
    var last: ObsSession | null = null;
    /* the panel's state line: 'off', 'running', 'stopped', 'closed', 'blocked', 'unsupported', 'failed' */
    var status = 'off';
    var statusCb: (() => void) | null = null;
    /** @param {string} s */
    function setStatus(s: string) {
        status = s;
        if (statusCb) { try { statusCb(); } catch (e) { } }
    }
    /* the one listener of all events: something changed, update soon */
    function dirty() { if (cur) schedule(cur, true); }
    function onPageHide() { stop('stopped'); }

    /** @param {ObsSession} s @param {boolean} soon */
    function schedule(s: ObsSession, soon: boolean) {
        if (cur !== s) return;
        var now = Date.now(), at = soon ? Math.max(now, s.lastAt + MIN_MS) : s.lastAt + BEAT_MS;
        if (s.timer !== null) {
            if (s.timerAt <= at) return;
            clearTimeout(s.timer);
        }
        s.timerAt = at;
        s.timer = setTimeout(function () { s.timer = null; tick(s); }, Math.max(0, at - now));
    }
    /** re-arm the window's own fade-out (the heartbeat) @param {ObsSession} s */
    function arm(s: ObsSession) {
        if (s.anim) { s.anim.currentTime = 0; s.anim.play(); return; }
        if (typeof s.root.animate !== 'function') return;
        s.anim = s.root.animate([{ opacity: 1 }, { opacity: 1, offset: 0.97 }, { opacity: 0 }], { duration: TTL_MS, fill: 'forwards' });
    }
    /** @param {ObsSession} s */
    function tick(s: ObsSession) {
        if (cur !== s) return;
        var w = s.win;
        if (w.closed) { stop('closed'); return; }
        s.lastAt = Date.now();
        try {
            /* the look key holds the theme colours too: a theme change while running repaints the window */
            var o = opts(), tc = themeColors(), look = o.layout + '|' + o.bg + '|' + o.font + '|' + tc.mc + '|' + tc.pc, lines = formatLines(buildSnapshot(readRaw()), o.fields, o.other);
            if (look !== s.lookKey) { s.lookKey = look; applyLook(w.document.body, s.root, o, tc); s.lastText = '\u0000'; }
            var text = lines.map(function (l) { return l.label + '\u0001' + l.value; }).join('\u0002') + (o.layout === 'minimal' ? '' : '\u0003');
            if (text !== s.lastText) { s.lastText = text; draw(s.root, lines, o.layout !== 'minimal'); s.writes++; }
            arm(s);
        } catch (e) {
            /* the window went away or was navigated elsewhere: stop, never into the game */
            stop('failed');
            return;
        }
        schedule(s, false);
    }
    /** Start: opens (or takes again) the capture window and shows the first numbers at once.
     * Only from the panel's Start button. @returns {boolean} */
    function start(): boolean {
        if (cur) return true;
        var w: Window | null = null;
        try { w = window.open('', WIN_NAME, 'popup=yes,width=560,height=170'); } catch (e) { w = null; }
        if (!w) { setStatus('blocked'); return false; }
        var root: HTMLElement;
        try {
            var d = w.document;
            d.title = t('winTitle');
            var body = d.body || d.documentElement.appendChild(d.createElement('body'));
            while (body.firstChild) body.removeChild(body.firstChild);
            root = d.createElement('div');
            body.appendChild(root);
        } catch (e) {
            /* a window of that name that shows another site: not ours to write into */
            setStatus('unsupported');
            return false;
        }
        var s: ObsSession = { win: w, root: root, anim: null, timer: null, timerAt: 0, lastAt: 0, lastText: '\u0000', lookKey: '', writes: 0 };
        cur = s;
        var E = window.LMEvents;
        if (E) for (var i = 0; i < EVENTS.length; i++) E.on(EVENTS[i], dirty);
        window.addEventListener('pagehide', onPageHide);
        setStatus('running');
        tick(s);
        return cur === s;
    }
    /** Stop: no listener, timer or page handler stays; the window is blanked (it stays open, so the
     * OBS source keeps it). @param {string} [why] */
    function stop(why?: string) {
        var s = cur;
        if (!s) return;
        cur = null;
        last = s;
        if (s.timer !== null) clearTimeout(s.timer);
        s.timer = null;
        var E = window.LMEvents;
        if (E) for (var i = 0; i < EVENTS.length; i++) {
            try { E.off(EVENTS[i], dirty); } catch (e) { }
        }
        window.removeEventListener('pagehide', onPageHide);
        try {
            if (s.anim) s.anim.cancel();
            if (!s.win.closed) draw(s.root, [], false);
        } catch (e) { /* the window is gone: nothing left to blank */ }
        setStatus(why || 'stopped');
    }
    /* Clear: blank the window now (a running output writes its numbers again at the next update) */
    function clear() {
        var s = cur || last;
        if (!s) return;
        try {
            /* a stopped output's window only while it is still open (no window is opened for this) */
            if (!s.win.closed) draw(s.root, [], false);
            s.lastText = '';
        } catch (e) { }
    }

    /* ---------- the panel (Settings > Stats > OBS link) ---------- */

    var panel: HTMLDivElement | null = null;
    /** @param {string} k @param {unknown} v */
    function save(k: string, v: unknown) {
        var app = window.application;
        if (app && typeof app.setSettings === 'function') app.setSettings(k, v);
    }
    function open() {
        var LM = window.LM, ui = LM && LM.ui;
        if (!ui || typeof ui.createModalOverlay !== 'function' || typeof ui.el !== 'function') return;
        var prevModal = document.getElementById('lm-obs-modal');
        if (prevModal && prevModal.parentNode) prevModal.parentNode.removeChild(prevModal);
        var ov = ui.createModalOverlay('lm-obs-modal', 1000000);
        panel = ov;
        var box = document.createElement('div');
        box.className = 'lm-modal-container';
        box.style.cssText = 'width:520px;background:var(--lm-pc,#00243e);color:var(--lm-tc,#fff);';
        var head = document.createElement('div');
        head.className = 'lm-modal-header';
        var title = document.createElement('div');
        title.className = 'lm-modal-title';
        title.textContent = t('title');
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'lm-modal-close';
        x.textContent = '\u00d7';
        x.setAttribute('aria-label', t('close'));
        x.addEventListener('click', function () { ov.remove(); });
        head.appendChild(title);
        head.appendChild(x);
        var body = document.createElement('div');
        body.className = 'lm-modal-body';
        body.style.cssText = 'font-size:12px;line-height:1.5;';
        box.appendChild(head);
        box.appendChild(body);
        ov.appendChild(box);
        /* the one element builder, LM.ui.el (theme/ui-kit.js, as createModalOverlay above) */
        var mk = ui.el;
        body.appendChild(mk('p', 'margin:0 0 8px;opacity:.85;', t('intro')));
        /* state and the three actions: always here */
        var st = mk('div', 'margin:0 0 8px;font-weight:700;');
        body.appendChild(st);
        var acts = mk('div', 'display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;');
        /** @param {string} k @param {string} cls @param {() => void} fn */
        var btn = function (k: string, cls: string, fn: () => void) {
            var b = mk('button', '', t(k));
            b.type = 'button';
            b.className = 'btn btn-sm ' + cls;
            b.addEventListener('click', function (e) { e.preventDefault(); fn(); });
            acts.appendChild(b);
            return b;
        };
        var bStart = btn('start', 'btn-primary', function () { start(); });
        var bStop = btn('stop', 'btn-danger', function () { stop('stopped'); });
        /* btn-primary like Start: btn-default drew white text on a white button in the LM theme (owner 2026-12-15) */
        btn('clear', 'btn-primary', function () { clear(); });
        body.appendChild(acts);
        var showStatus = function () {
            st.textContent = t('st.' + status);
            bStart.disabled = !!cur;
            bStop.disabled = !cur;
        };
        statusCb = function () { if (panel && panel.isConnected) showStatus(); else statusCb = null; };
        showStatus();
        /* what is shown and how (saved settings: a change shows in the running window at its next update) */
        var o = opts();
        var prev = mk('div', 'margin:0 0 10px;padding:6px;border-radius:var(--lm-radius-s,4px);min-height:40px;overflow:hidden;');
        var prevIn = mk('div');
        prev.appendChild(prevIn);
        var showPreview = function () {
            var oo = opts();
            applyLook(prev, prevIn, oo);
            prev.style.margin = '0 0 10px';
            prevIn.style.fontSize = Math.min(oo.font, 28) + 'px';
            draw(prevIn, formatLines(SYNTHETIC, oo.fields, oo.other), oo.layout !== 'minimal');
        };
        var fl = mk('div', 'display:flex;flex-wrap:wrap;gap:4px 12px;margin:0 0 6px;');
        FIELDS.forEach(function (f) {
            var lab = mk('label', 'font-weight:400;margin:0;display:flex;align-items:center;gap:4px;');
            var cb = mk('input');
            cb.type = 'checkbox';
            cb.checked = o.fields.indexOf(f) >= 0;
            cb.addEventListener('change', function () {
                var cur2 = opts().fields.filter(function (x) { return x !== f; });
                if (cb.checked) cur2.push(f);
                save('obsStatsFields', FIELDS.filter(function (x) { return cur2.indexOf(x) >= 0; }).join(','));
                showPreview();
            });
            lab.appendChild(cb);
            lab.appendChild(document.createTextNode(t('f.' + f)));
            fl.appendChild(lab);
        });
        body.appendChild(mk('div', 'font-weight:700;margin:0 0 2px;', t('fields')));
        body.appendChild(fl);
        /** @param {string} k @param {string} key @param {string[]} values @param {string} now */
        var choice = function (k: string, key: string, values: string[], now: string) {
            var row = mk('label', 'font-weight:400;margin:0 12px 6px 0;display:inline-flex;align-items:center;gap:6px;', t(k));
            var sel = mk('select', 'color:#000;');
            values.forEach(function (v) {
                var op = mk('option', '', t(k + '.' + v));
                op.value = v;
                sel.appendChild(op);
            });
            sel.value = now;
            sel.addEventListener('change', function () { save(key, sel.value); showPreview(); });
            row.appendChild(sel);
            body.appendChild(row);
        };
        choice('layout', 'obsStatsLayout', LAYOUTS, o.layout);
        choice('bg', 'obsStatsBg', BGS, o.bg);
        var fs = mk('label', 'font-weight:400;margin:0 12px 6px 0;display:inline-flex;align-items:center;gap:6px;', t('font'));
        var fi = mk('input', 'width:60px;color:#000;');
        fi.type = 'number';
        fi.min = String(setting('obsStatsFontSize').range![0]);
        fi.max = String(setting('obsStatsFontSize').range![1]);
        fi.step = String(setting('obsStatsFontSize').range![2]);
        fi.value = String(o.font);
        fi.addEventListener('change', function () { var n = asFont(Math.round(Number(fi.value))); fi.value = String(n); save('obsStatsFontSize', n); showPreview(); });
        fs.appendChild(fi);
        body.appendChild(fs);
        var ot = mk('label', 'font-weight:400;margin:0 0 8px;display:flex;align-items:center;gap:6px;');
        var oc = mk('input');
        oc.type = 'checkbox';
        oc.checked = o.other;
        oc.addEventListener('change', function () { save('obsStatsOther', oc.checked); showPreview(); });
        ot.appendChild(oc);
        ot.appendChild(document.createTextNode(t('other')));
        body.appendChild(ot);
        body.appendChild(mk('div', 'font-weight:700;margin:0 0 2px;', t('preview')));
        body.appendChild(prev);
        showPreview();
        /* setup help, closed until asked for (a native disclosure: a tap, Enter or Space opens it) (#229 N03) */
        var help = mk('details', 'margin:0 0 4px;');
        help.appendChild(mk('summary', 'display:list-item;font-weight:700;margin:0 0 4px;cursor:pointer;', t('helpTitle')));
        ['help1', 'help2', 'help3', 'help4'].forEach(function (k) { help.appendChild(mk('p', 'margin:0 0 6px;opacity:.85;', t(k))); });
        body.appendChild(help);
        (document.body || document.documentElement).appendChild(ov);
    }

    window.LMObsStats = {
        open: open,
        start: start,
        stop: stop,
        clear: clear,
        running: function () { return !!cur; },
        status: function () { return status; },
        _pure: { stat: stat, asRank: asRank, parseFields: parseFields, buildSnapshot: buildSnapshot, formatLines: formatLines, fmtTime: fmtTime, readRaw: readRaw },
        /* for developers/tests/settings.js: the running session's numbers */
        _test: {
            /** @returns {{ writes: number, timer: boolean, text: string } | null} */
            session: function () { return cur ? { writes: cur.writes, timer: cur.timer !== null, text: cur.lastText } : null; },
            events: EVENTS
        }
    } satisfies LmObsStatsApi;
})();
