// @ts-check
/* Legend Mod gamepad / controller support (standard browser Gamepad API).
 * Always on: it reads the pads only while one is connected (gamepadconnected starts the frame
 * loop, which ends when none is left), so without a controller it costs nothing. The old option
 * "gamepadEnabled" is ignored (old imports may still have it).
 * The buttons are bound in the Hotkeys window like keys and mouse buttons: a key field takes a
 * pad button pressed while it has the focus ('PAD A' ... next to its key), Save keeps it, Close
 * undoes it, Restore gives the default buttons. Stick sensitivity, triggers, inverted axes,
 * vibration and the live test are in the Gamepad window (Hotkeys window > Gamepad;
 * LMexpress/modules/gamepad-ui.js, loaded the first time it opens).
 * The button map is kept in localStorage 'lmGamepad' (JSON, checked on load); the sliders and
 * toggles are ordinary gameplay settings (gamepad* in defaultmapsettings).
 */
(function () {
    'use strict';
    if (window._lmGamepadLoaded) return;
    window._lmGamepadLoaded = true;

    /* Standard mapping button index -> action.
     * 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 10 LS, 11 RS, 12-15 D-pad.
     * An action is a hotkey id from hotkeysCommand ('hk-...', keyDown on press, keyUp on release),
     * 'menu' (Start: the menu, like Esc, while no command is on it) or 'none'. These defaults are
     * the fixed map from before the buttons could be changed. */
    /* the texts come from the language packs (developers/i18n/src/game2.json); the key itself when the
     * translations are not loaded (unit tests) */
    /** @param {string} key @returns {string} */
    function T(key: string): string { return window.lmT ? window.lmT(key) : key; }
    /* button names: letters and LB/RB/LT/RT/LS/RS are printed on the pads (i18n-ok); the rest is translated,
     * read anew each time (LMGamepad.BUTTON_NAMES is a getter) so a language change shows at once */
    /** @returns {string[]} */
    function buttonNames(): string[] {
        return ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', T('game2.gpBack'), T('game2.gpStart'), 'LS', 'RS', // i18n-ok: pad labels
            T('game2.gpUp'), T('game2.gpDown'), T('game2.gpLeft'), T('game2.gpRight')];
    }
    var BUTTON_NAMES = buttonNames();
    var BUTTON_COUNT = BUTTON_NAMES.length;
    /* the key names of the buttons in the hotkeys fields, like 'MOUSE RIGHT' (i18n-ok: key names) */
    var KEY_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
    var START = 9;
    /** @type {Record<number, string>} */
    var DEFAULT_MAP: Record<number, string> = {
        0: 'hk-split',        // A
        1: 'hk-macroFeed',    // B (held: macro feed)
        2: 'hk-doubleSplit',  // X
        3: 'hk-quickResp',    // Y (quick respawn, as its key)
        4: 'hk-multiboxswap', // LB (existing units only)
        5: 'hk-split16',      // RB
        9: 'menu'             // Start (toggle menu, like Esc)
    };
    /* The gamepad's own actions of older versions are the hotkey commands that do the same: a
     * stored or imported map is read with these (saved again only when it changes). */
    /** @type {Record<string, string>} */
    var OLD_ACTIONS: Record<string, string> = { split: 'hk-split', feed: 'hk-macroFeed', doubleSplit: 'hk-doubleSplit', split16: 'hk-split16', multiboxSwap: 'hk-multiboxswap', respawn: 'hk-quickResp' };
    /** @type {Record<number, number>} */
    var TRIGGERS: Record<number, number> = { 6: 1, 7: 1 };  // LT, RT: analog, pressed from the trigger threshold
    var AXIS_MOVE_X = 0, AXIS_MOVE_Y = 1, AXIS_ZOOM = 3;
    var ZOOM_INTERVAL = 50;  // ms between zoom wheel steps
    var ZOOM_STRENGTH = 24;  // wheel deltaY at full tilt per step (120 = one mouse wheel notch)
    /* actions that still work while the menu is open */
    /** @type {Record<string, number>} */
    var MENU_ACTIONS: Record<string, number> = { menu: 1, 'hk-quickResp': 1, 'hk-closeWindow': 1 };
    var STORE_KEY = 'lmGamepad';
    /* the tuning settings: [min, max, default] for numbers, the default for toggles, read from the settings
     * model (#253 Workstream D: lmSetting, the range and shipped default of LM_SETTINGS_SCHEMA; this file loads
     * after the core). LMGamepad.OPTS keeps this shape for scripts. The defaults give the behaviour from before
     * they existed (stick range 0.45 of the screen, linear, zoom 24 per step, triggers at half way, no vibration). */
    var NUM_OPTS: (keyof LmGamepadNumOpts)[] = ['gamepadDeadzone', 'gamepadMoveRange', 'gamepadMoveCurve', 'gamepadZoomSens', 'gamepadTrigger'];
    var BOOL_OPTS: (keyof LmGamepadBoolOpts)[] = ['gamepadInvertX', 'gamepadInvertY', 'gamepadInvertZoom', 'gamepadVibrate'];
    var OPTS: LmGamepadOptsDef = (function (): LmGamepadOptsDef {
        var o: Record<string, [number, number, number] | boolean> = {};
        NUM_OPTS.forEach(function (k) {
            var s = window.lmSetting(k), r = s && s.range;
            if (!s || !r || typeof s.def !== 'number') throw new Error('gamepad: no range for ' + k);
            o[k] = [r[0], r[1], s.def];
        });
        BOOL_OPTS.forEach(function (k) {
            var s = window.lmSetting(k);
            if (!s || typeof s.def !== 'boolean') throw new Error('gamepad: no default for ' + k);
            o[k] = s.def;
        });
        /* every key of LmGamepadOptsDef set just above */
        return o as unknown as LmGamepadOptsDef;
    })();

    var running = false;
    /* per pad index: its buttons' last state, the frame that last saw it; reused each frame (no garbage) */
    var prevPressed: (boolean[] | null)[] = [], padSeen: number[] = [], frameNo = 0, padList: Gamepad[] = [], holdWanted: Record<string, boolean> = {};
    var padIds: (string | null)[] = [];
    var holdActive: Record<string, boolean> = {}; // command -> dispatched down, not yet retired
    var holdFocus: Record<string, number> = {}; // focus generation of the dispatched hold
    var holdEpoch: Record<string, number> = {}; // ordinary feed life generation
    type PadHold = { command: string; focus: number; epoch: number };
    /* A physical press owns its original command and focus, never a later binding or player.
     * Revoked presses remain physically down in prevPressed until a genuine release. */
    var holdOwn: ((PadHold | null)[] | null)[] = [];
    /* Ordinary feed press epoch preserved across blur/visibility edge resets (#74 vs RA-08-V01)
     * until physical release (!isDown) or pad disconnect/replacement. */
    var downFeedEpoch: ((number | undefined)[] | null)[] = [];
    var holdRevision = 0; // invalidates collection if a synchronous callback cuts all holds
    var rebase = false; // the page was left: the next sample reads the buttons without pressing (#266 FX-INPUT-04)
    /** @type {[number, number] | null} */
    var lastMove: [number, number] | null = null;
    var aimPt = { x: 0, y: 0, mass: 0 }; // the controlled player on screen, filled each frame (lmPlayerPoint)
    var lastZoomAt = 0;
    var announced: Record<number, string> = {};        // pad index -> id of the pad announced there
    var lastPadIndex = -1;   // pad that pressed a button last (vibration on death)
    var suspended = false;   // the Gamepad window is open: buttons are tested there, not used
    /** @type {Record<number, string> | null} */
    var map: Record<number, string> | null = null;          // current button map (from storage, else the defaults)

    /* the shared own-property test (utils/_namespace.js, first on every page) */
    var hasOwn = window.lmUtil.hasOwn;

    /* an action name that can be stored, else null (an old own action is its hotkey command) */
    /** @param {unknown} a @returns {string | null} */
    function cleanAction(a: unknown): string | null {
        if (typeof a !== 'string') return null;
        if (a === 'none' || a === 'menu') return a;
        if (hasOwn(OLD_ACTIONS, a)) return OLD_ACTIONS[a];
        return /^hk-[A-Za-z0-9_-]{1,40}$/.test(a) ? a : null;
    }

    /* what a button without a command does: Start opens the menu, the others nothing */
    /** @param {number} i @returns {string} */
    function freed(i: number): string { return i === START ? 'menu' : 'none'; }

    /* a full map (one entry per button) from anything: unusable entries keep their default. A
     * command merged into another or removed (the core's lmRenameOldHotkeys, the same rule as for
     * the keys) is renamed, or its button is free. */
    /** @param {unknown} m @returns {Record<number, string>} */
    function cleanMap(m: unknown): Record<number, string> {
        /** @type {Record<number, string>} */
        var out: Record<number, string> = {};
        var ok = m && typeof m === 'object' && !Array.isArray(m);
        var rec = /** @type {Record<string, unknown>} */ ((m) as Record<string, unknown>);
        for (var i = 0; i < BUTTON_COUNT; i++) {
            var v = ok && hasOwn(rec, String(i)) ? cleanAction(rec[i]) : null;
            out[i] = v || (hasOwn(DEFAULT_MAP, i) ? DEFAULT_MAP[i] : 'none');
        }
        if (typeof window.lmRenameOldHotkeys === 'function') {
            try {
                /** @type {Record<string, string>} */
                var hk: Record<string, string> = {};
                for (var j = 0; j < BUTTON_COUNT; j++) if (/^hk-/.test(out[j])) hk['PAD ' + j] = out[j];
                if (window.lmRenameOldHotkeys(hk)) {
                    for (var k = 0; k < BUTTON_COUNT; k++) if (/^hk-/.test(out[k])) out[k] = hasOwn(hk, 'PAD ' + k) ? hk['PAD ' + k] : freed(k);
                }
            } catch (e) { }
        }
        return out;
    }

    /* one tuning value made to fit, or undefined when it cannot be used */
    /** @param {string} k @param {unknown} v @returns {number | boolean | undefined} */
    function cleanOpt(k: string, v: unknown): number | boolean | undefined {
        if (!hasOwn(OPTS, k)) return undefined;
        var d = OPTS[/** @type {keyof LmGamepadOpts} */ ((k) as keyof LmGamepadOpts)];
        if (typeof d === 'boolean') return typeof v === 'boolean' ? v : undefined;
        if (typeof v !== 'number' || !isFinite(v)) return undefined;
        /* the settings model of the core (range and slider step), so a value set here is the
         * one the menu slider shows and the next load keeps */
        var s = window.lmSetting(k), w = s ? s.fit(v) : undefined;
        return typeof w === 'number' ? w : undefined;
    }

    /** @param {unknown} o @returns {Partial<LmGamepadOpts>} */
    function cleanOpts(o: unknown): Partial<LmGamepadOpts> {
        /** @type {Record<string, number | boolean>} */
        var out: Record<string, number | boolean> = {};
        if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
        var rec = /** @type {Record<string, unknown>} */ ((o) as Record<string, unknown>);
        for (var k in OPTS) {
            if (!hasOwn(rec, k)) continue;
            var v = cleanOpt(k, rec[k]);
            if (v !== undefined) out[k] = v;
        }
        return out;
    }

    /* the stored config ({ v, map }) checked: anything else gives the defaults */
    /** @param {unknown} c @returns {{ v: number, map: Record<number, string> }} */
    function cleanConfig(c: unknown): { v: number, map: Record<number, string> } {
        var out = { v: 1, map: cleanMap(null) };
        if (!c || typeof c !== 'object' || Array.isArray(c)) return out;
        out.map = cleanMap(/** @type {{ map?: unknown }} */ ((c) as { map?: unknown }).map);
        return out;
    }

    /** @returns {Storage | null} */
    /* #269: through the one stored document (lmGamepad is its section) */
    function storage(): LmStoreApi | Storage | null {
        try { return window.lmStore || window.localStorage || null; } catch (e) { return null; }
    }

    /* the last read of the button map failed (the storage threw, #212): the default map serves this
     * session, and save() replaces nothing that was not read (lmUtil.lsWritable) */
    var mapUnread = false;
    function load() {
        /** @type {unknown} */
        var c: unknown = null;
        var rd = window.lmUtil.lsRead(STORE_KEY);
        mapUnread = !rd.ok;
        try { if (rd.value) c = JSON.parse(rd.value); } catch (e) { c = null; }
        /* #212: a stored map that is not JSON or no object (the defaults replace it at the next save): one raw copy first */
        if (rd.value && !(c && typeof c === 'object' && !Array.isArray(c)) && typeof window.lmUtil.lsKeepBroken === 'function') window.lmUtil.lsKeepBroken(STORE_KEY, rd.value);
        /* the named setups of older versions (settings profiles are removed): dropped once */
        var old = !!(c && typeof c === 'object' && Object.prototype.hasOwnProperty.call(c, 'profiles'));
        map = cleanConfig(c).map;
        /* #212: the store and this tab's buttons as read: what a save compares with (map-settings.js lmBagText) */
        if (rd.ok && typeof lmBagNote === 'function') lmBagNote(STORE_KEY, rd.value, lmBagRows(map));
        if (old) save();
    }

    /* #212 two tabs: the stored map with the buttons this tab changed since it last read or wrote it put
     * over it (the tab that changes a button last wins it); a button the stored map lacks or cannot use is
     * this tab's. Gone or damaged: this tab's map, as before. */
    function mergeMap(stored: Record<string, unknown> | null, seen: LmBagSeen, m: Record<number, string>, rows: Record<string, string>): LmBagWrite {
        var sm = stored ? stored['map'] : null;
        if (!sm || typeof sm !== 'object' || Array.isArray(sm)) return { text: JSON.stringify({ v: 1, map: m }), kept: false, gone: null };
        /* an object checked above: its own keys are read only */
        var rec = sm as Readonly<Record<string, unknown>>, src = cleanMap(sm);
        /** @type {Record<number, string>} */
        var out: Record<number, string> = {}, kept = false;
        for (var i = 0; i < BUTTON_COUNT; i++) {
            var k = String(i);
            if (lmBagMine(seen, rows, k) || !hasOwn(rec, k) || !cleanAction(rec[k])) out[i] = m[i];
            else { out[i] = src[i]; if (src[i] !== m[i]) kept = true; }
        }
        return { text: JSON.stringify({ v: 1, map: out }), kept: kept, gone: null };
    }

    /* the one JSON store (lmStore) writes in batches: its flush says whether the write was kept */
    function flushed(ls: LmStoreApi | Storage): boolean {
        return ls !== window.lmStore || !window.lmStore || window.lmStore.flush() !== false;
    }
    /* false when the storage is full or blocked, or its earlier read failed (the change still applies
     * until a reload) */
    /** @returns {boolean} */
    function save(): boolean {
        if (mapUnread) { if (!window.lmUtil.lsWritable(STORE_KEY)) return false; mapUnread = false; }
        try {
            var ls = storage();
            if (!ls) return false;
            var cfg = { v: 1, map: map };
            /* #212: the buttons another tab changed stay (map-settings.js lmBagText, mergeMap); a refused
             * read or write notes nothing */
            if (typeof lmBagText === 'function' && map) {
                var m = map, rows = lmBagRows(m);
                var w = lmBagText(STORE_KEY, ls.getItem(STORE_KEY), cfg, rows, function (stored, seen) { return mergeMap(stored, seen, m, rows); });
                if (w.text !== null) ls.setItem(STORE_KEY, w.text);
                /* #270 INPUT-03: kept only once the batched store wrote it (as the keys' save, #269): a refused write
                 * leaves the Hotkeys window's pad change to save (and say so) */
                if (!flushed(ls)) return false;
                lmBagNote(STORE_KEY, w.text, rows, w.kept, null);
            } else {
                ls.setItem(STORE_KEY, JSON.stringify(cfg));
                if (!flushed(ls)) return false;
            }
            return true;
        } catch (e) { return false; }
    }

    /** @returns {Record<string, unknown> | null} */
    function settings(): Record<string, unknown> | null {
        return window.legendmod5 || null;
    }

    var optRaw = new Map<string, unknown>(), optVal = new Map<string, unknown>(); // last reads: a frame boxes no number
    /* stick dead zone from the settings slider (its range in the schema), else the default */
    /** @returns {number} */
    function deadZone(): number {
        return opt('gamepadDeadzone');
    }

    /* a tuning value from the settings, else its default */
    /**
     * @template {keyof LmGamepadOpts} K
     * @param {K} k
     * @returns {LmGamepadOpts[K]}
     */
    function opt<K extends keyof LmGamepadOpts>(k: K): LmGamepadOpts[K] {
        var s = settings(), raw = s ? s[k] : undefined;
        if (optRaw.get(k) !== raw || !optVal.has(k)) {
            var v = s ? cleanOpt(k, raw) : undefined, d = OPTS[k];
            optRaw.set(k, raw); optVal.set(k, v !== undefined ? v : typeof d === 'boolean' ? d : d[2]);
        }
        return /** @type {LmGamepadOpts[K]} */ ((optVal.get(k)) as LmGamepadOpts[K]);
    }

    /** @returns {LmGamepadOpts} */
    function currentOpts(): LmGamepadOpts {
        /** @type {Record<string, number | boolean>} */
        var o: Record<string, number | boolean> = {};
        for (var k in OPTS) o[k] = opt(/** @type {keyof LmGamepadOpts} */ ((k) as keyof LmGamepadOpts));
        return /** @type {LmGamepadOpts} */ ((/** @type {unknown} */ (((o)) as unknown)) as LmGamepadOpts);
    }

    /* writes tuning values into the gameplay settings and saves them like the menu does */
    /** @param {unknown} o */
    function applyOpts(o: unknown) {
        var s = settings();
        if (!s) return;
        var c = /** @type {Record<string, number | boolean>} */ ((cleanOpts(o)) as Record<string, number | boolean>);
        /* #276 A6-IN-13: a new trigger threshold changes which pulls count as pressed, no trigger moved: the next sample
         * only reads the buttons (a trigger held still at .40 started its command when the threshold went to .30) */
        if (Object.prototype.hasOwnProperty.call(c, 'gamepadTrigger') && c['gamepadTrigger'] !== opt('gamepadTrigger')) rebase = true;
        /* #232 ARCH-01: the one validated write (the player's choice under an override, the copy in ogario) */
        for (var k in c) {
            if (typeof window.lmSettingWrite === 'function') window.lmSettingWrite(k, c[k], 'user');
            else s[k] = c[k];
        }
        try {
            var a = window.application;
            if (a && a.saveSettings) a.saveSettings(s, 'ogarioSettings');
        } catch (e) { }
        /* (the dead zone slider is only in the Gamepad window, not in the menu) */
        watchDeath();
    }

    /** @returns {Gamepad[]} */
    function pads(): Gamepad[] {
        /* reused (no caller keeps it); filled by index, then cut: length 0 and push would drop and
         * reallocate its store every frame */
        var list = padList, n = 0;
        try {
            var g = navigator.getGamepads ? navigator.getGamepads() : [];
            for (var i = 0; g && i < g.length; i++) {
                var gp = g[i];
                if (gp && gp.connected !== false) list[n++] = gp;
            }
        } catch (e) { }
        list.length = n;
        return list;
    }

    /** @param {unknown} s @returns {string} */
    function esc(s: unknown): string {
        /* LM.utils.escapeHtml (_lmG1e) with the output as before: '/' as &#x2F;, '`' as it is (& is escaped
         * first, so each entity comes from its own character) */
        return _lmG1e(String(s)).replace(/&#96;/g, '`').replace(/\//g, '&#x2F;');
    }

    /** @param {Gamepad | null | undefined} pad */
    function announce(pad: Gamepad | null | undefined) {
        if (!pad || announced[pad.index] === pad.id) return;
        announced[pad.index] = pad.id;
        try { if (window.toastr) window.toastr.info(T('game2.gpConnected') + ' ' + esc(pad.id)); } catch (e) { }
    }

    /** @returns {HTMLElement | null} */
    function canvasEl(): HTMLElement | null {
        return document.getElementById('canvas');
    }

    /** @returns {boolean} */
    function menuOpen(): boolean {
        /* #197: the menu's effective visibility (app-menu-visibility.js: #overlays and the menu inside it), so
         * Start after MC's hideMenu (the menu hidden inside a laid out #overlays) shows the menu again */
        var a = app();
        if (a && typeof a._lmMenuVisibleNow === 'function') return a._lmMenuVisibleNow();
        var ov = document.getElementById('overlays');
        if (!ov || ov.style.display === 'none') return false;
        return ov.offsetParent !== null || ov.offsetHeight > 0;
    }

    /** @returns {boolean} */
    function typing(): boolean {
        var a = /** @type {HTMLElement | null} */ ((document.activeElement) as HTMLElement | null);
        if (!a) return false;
        var t = a.tagName;
        return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || a.isContentEditable === true;
    }

    /** @param {number} x @param {number} y */
    function mouseAt(x: number, y: number) {
        var c = canvasEl();
        if (!c) return;
        c.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }

    /* same events as the mobile pinch zoom (LMmobile.js wheel()) */
    /** @param {number} dy */
    function wheel(dy: number) {
        var c = canvasEl();
        if (!c) return;
        var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
        /** @type {WheelEventInit & { detail?: number }} */
        var o: WheelEventInit & { detail?: number } = { deltaY: dy, deltaMode: 0, clientX: cx, clientY: cy, bubbles: true, cancelable: true };
        c.dispatchEvent(new WheelEvent('wheel', o));
        o.detail = dy > 0 ? 1 : -1;
        c.dispatchEvent(new WheelEvent('mousewheel', o));
        try {
            var ff = /** @type {Event & { detail?: number, axis?: number }} */ ((new Event('DOMMouseScroll', { bubbles: true, cancelable: true })) as Event & { detail?: number, axis?: number });
            ff.detail = dy / 120;
            ff.axis = 2;
            document.dispatchEvent(ff);
        } catch (e) { }
    }

    /** @returns {Record<string, LmHotkeyCommand> | null} */
    function hotkeys(): Record<string, LmHotkeyCommand> | null {
        return window.hotkeysCommand || (typeof hotkeysCommand !== 'undefined' ? hotkeysCommand : null);
    }

    /** @param {string} id @returns {LmHotkeyCommand | null} */
    function hotkey(id: string): LmHotkeyCommand | null {
        try {
            var h = hotkeys();
            return h && hasOwn(h, id) ? h[id] : null;
        } catch (e) { return null; }
    }

    /** @param {string} id @param {boolean} [up] @returns {boolean} */
    function hk(id: string, up?: boolean): boolean {
        try {
            /* a release goes through the input owner: the keyUp on the command's last release (#266 FX-INPUT-02) */
            if (up && typeof window._lmCommandUp === 'function') return window._lmCommandUp(id);
            var c = hotkey(id);
            var f = c && (up ? c.keyUp : c.keyDown);
            if (typeof f === 'function') { f.call(c); return true; }
        } catch (e) { }
        return false;
    }

    /* a hotkey with a keyUp is held (macro feed, scan trick...): down while the button is */
    /** @param {string} id @returns {boolean} */
    function isHold(id: string): boolean {
        if (id === 'hk-macroFeed') return true;
        var c = hotkey(id);
        return !!(c && typeof c.keyUp === 'function');
    }

    /** @returns {LmApplication | null} */
    function app(): LmApplication | null {
        return window.application || null;
    }

    /** @param {Gamepad | null | undefined} pad @returns {boolean} */
    function canVibrate(pad: Gamepad | null | undefined): boolean {
        return !!(pad && (dualRumble(pad) || (pad.hapticActuators && pad.hapticActuators[0] && typeof pad.hapticActuators[0].pulse === 'function')));
    }

    /* the pad's actuator, when it plays 'dual-rumble' (a browser that lists the actuator's effects without it would
     * reject the effect; a browser with no list is tried) */
    /** @param {Gamepad} pad @returns {GamepadHapticActuator | null} */
    function dualRumble(pad: Gamepad): GamepadHapticActuator | null {
        var a = pad.vibrationActuator;
        if (!a || typeof a.playEffect !== 'function') return null;
        var fx = a.effects;
        return fx && typeof fx.indexOf === 'function' && fx.indexOf('dual-rumble') < 0 ? null : a;
    }

    /* short rumble where the browser and the pad have one; only with the option on, except
     * the window's test button (force). true when a rumble was started; settled(ok) then follows once: ok only
     * when the pad played it (a rejected effect, or a pulse that answers false, did not vibrate) */
    /** @param {Gamepad | null | undefined} pad @param {number} ms @param {number} strength @param {boolean} [force] @param {(ok: boolean) => void} [settled] @returns {boolean} */
    function rumble(pad: Gamepad | null | undefined, ms: number, strength: number, force?: boolean, settled?: (ok: boolean) => void): boolean {
        if (!pad || (!force && !opt('gamepadVibrate'))) return false;
        try {
            var a = dualRumble(pad);
            /** @type {Promise<unknown> | null} */
            var r: Promise<unknown> | null = null;
            if (a) {
                r = a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strength, weakMagnitude: strength });
            } else if (pad.hapticActuators && pad.hapticActuators[0] && typeof pad.hapticActuators[0].pulse === 'function') {
                r = pad.hapticActuators[0].pulse(strength, ms);
            } else return false;
            var tell = function (ok: boolean) { if (settled) { var s = settled; settled = undefined; try { s(ok); } catch (e) { } } };
            if (r && typeof r.then === 'function') r.then(function (v) { tell(v !== false); }, function () { tell(false); });
            else tell(true);
            return true;
        } catch (e) { }
        return false;
    }

    /** @param {number} i @returns {Gamepad | null} */
    function padByIndex(i: number): Gamepad | null {
        var list = pads();
        for (var p = 0; p < list.length; p++) if (list[p].index === i) return list[p];
        return list[0] || null;
    }

    /** @param {string} action @returns {boolean} */
    function isSplit(action: string): boolean {
        return /^hk-/.test(action) && /split/i.test(action) && !/^hk-show/.test(action);
    }

    function focusNow(): number {
        var reg = window.lmMbPlayers;
        return reg ? +reg.focusSeq || 0 : 0;
    }
    function commandFocus(id: string): number {
        /* the input owner's one list of the holds a change of the player you control ends (#266 FX-INPUT-03: the
         * copy kept here for an older input-handlers.js is gone; both ship in the same release) */
        return typeof window._lmInputHoldFocus === 'function' ? window._lmInputHoldFocus(id) : -1;
    }
    function feedEpoch(id: string): number {
        return id === 'hk-macroFeed' ? window._lmFeedInputEpoch || 0 : 0;
    }
    function liveOwner(id: string): PadHold | null {
        var focus = commandFocus(id);
        for (var pi = 0; pi < holdOwn.length; pi++) {
            var owners = holdOwn[pi];
            if (!owners) continue;
            for (var bi = 0; bi < owners.length; bi++) {
                var owner = owners[bi];
                if (owner && owner.command === id && owner.epoch === feedEpoch(id) && (focus < 0 || owner.focus === focus)) return owner;
            }
        }
        return null;
    }
    /* A cancelled radial hold closes without executing the selected action. A stale player hold
     * has already ended in application._lmFocusInputEnd; never send its keyUp to the new player. */
    function finishHold(id: string, cancelled: boolean) {
        var focus = commandFocus(id);
        if (cancelled && id === 'hk-radialMenu') cutRadial();
        holdActive[id] = false;
        if (holdEpoch[id] === feedEpoch(id) && (focus < 0 || holdFocus[id] === focus)) hk(id, true);
    }
    function gameBlocked(): boolean {
        return away() || suspended || typing() || menuOpen() || hudEditing();
    }
    /* #276 A6-IN-03: the HUD editor is open (it hides the menu and keeps the keys and the mouse from the game): the pad
     * plays no command either, its holds end, a button held across it starts nothing until pressed again */
    function hudEditing(): boolean {
        var he = window.LMHudEditor;
        try { return !!(he && typeof he.isEditing === 'function' && he.isEditing()); } catch (e) { return false; }
    }
    function setHolds(wanted: Record<string, boolean>) {
        var id;
        for (id in holdActive) {
            if (!holdActive[id]) continue;
            if (gameBlocked()) { cancelHolds(); return; }
            var focus = commandFocus(id);
            if (!wanted[id] || holdEpoch[id] !== feedEpoch(id) || (focus >= 0 && holdFocus[id] !== focus)) finishHold(id, false);
        }
        for (id in wanted) {
            if (!wanted[id] || holdActive[id]) continue;
            /* Earlier releases may have synchronously changed focus, menu or bindings. */
            var owner = liveOwner(id);
            if (!owner) continue;
            if (gameBlocked()) { cancelHolds(); return; }
            holdActive[id] = true;
            holdFocus[id] = owner.focus;
            holdEpoch[id] = owner.epoch;
            hk(id, false);
        }
        if (gameBlocked()) cancelHolds();
    }
    /* Revoke admissions as well as dispatch state, retaining physical edge history. */
    function cancelHolds() {
        holdRevision++;
        for (var pi = 0; pi < holdOwn.length; pi++) {
            var owners = holdOwn[pi];
            if (owners) owners.length = 0;
        }
        for (var id in holdWanted) holdWanted[id] = false;
        for (var id in holdActive) if (holdActive[id]) finishHold(id, true);
    }
    /* A disconnect is not a button release. Retire only commands without a surviving owner,
     * before a replacement pad can claim that index (including identical-model reconnects). */
    function dropPad(index: number) {
        prevPressed[index] = null;
        holdOwn[index] = null;
        downFeedEpoch[index] = null;
        padIds[index] = null;
        for (var id in holdActive) if (holdActive[id] && !liveOwner(id)) finishHold(id, true);
    }

    function toggleMenu() {
        var a = app();
        if (!a) return;
        if (menuOpen()) { if (a.hideMenu) a.hideMenu(); }
        else if (a.showMenu) a.showMenu(0, 'user');
    }

    /* a button press runs the same command as its key; the pad's own limits: the swap only between
     * existing units, and Start toggles the menu */
    /** @param {string} action */
    function run(action: string) {
        var a = app();
        switch (action) {
            case 'hk-multiboxswap':
                /* only swap between existing units: with none, multiboxswap() would open a new connection */
                if (a && a.multiboxswap && window.spects && window.spects.length && window.legendmod && window.legendmod.multiBoxPlayerExists) a.multiboxswap();
                break;
            case 'menu':
                toggleMenu();
                break;
            default:
                /* a hotkey without keyUp: one press */
                if (/^hk-/.test(action)) hk(action, false);
        }
    }

    /* A hold cut while its button may still be down (the menu, Start, typing, a key field, the Gamepad
     * window, the page losing the focus) is no let-go: the radial menu the pad holds closes without
     * running the command pointed at, as on Esc and when the window loses the focus (input-handlers.js
     * _lmReleaseHeldInputs). Call before the holds go up; a real release of the button still runs it. */
    function cutRadial() {
        if (!holdActive['hk-radialMenu']) return;
        var st = window.LMSmallTools;
        try { if (st && typeof st['radialClose'] === 'function') st['radialClose'](); } catch (e) { }
    }

    function release() {
        cancelHolds();
        prevPressed = [];
        holdOwn = [];
        downFeedEpoch = [];
        padIds = [];
        lastMove = null;
    }

    /** @param {GamepadButton | null | undefined} b @returns {boolean} */
    function pressed(b: GamepadButton | null | undefined): boolean {
        return !!(b && (b.pressed || (typeof b.value === 'number' && b.value > 0.5)));
    }

    /* button i down. LT and RT go by the trigger threshold when the pad reports how far they
     * are pulled (a digital trigger reports 1, or 0 with 'pressed'). */
    /** @param {GamepadButton | null | undefined} b @param {number} i @param {number} thr @returns {boolean} */
    function buttonDown(b: GamepadButton | null | undefined, i: number, thr: number): boolean {
        if (!b) return false;
        if (TRIGGERS[i] && typeof b.value === 'number' && b.value > 0) return b.value >= thr;
        return pressed(b);
    }

    /* stick (x, y) -> offset from the screen centre as a part of the stick range (-1..1 each),
     * or null inside the dead zone. Curve 1 is linear; above 1 small tilts move less. */
    /** @param {unknown} x @param {unknown} y @param {number} dz @param {number} curve @param {boolean} [invX] @param {boolean} [invY] @returns {[number, number] | null} */
    function stickOffset(x: unknown, y: unknown, dz: number, curve: number, invX?: boolean, invY?: boolean): [number, number] | null {
        var nx = Number(x) || 0;
        var ny = Number(y) || 0;
        var m = Math.sqrt(nx * nx + ny * ny);
        if (!(m > dz)) return null;
        var t = Math.min(1, (m - dz) / (1 - dz));
        if (curve !== 1) t = Math.pow(t, curve);
        var k = t / m;
        return [(invX ? -nx : nx) * k, (invY ? -ny : ny) * k];
    }

    /* dead zone for a stick that drifts this far at rest: the drift plus a margin, rounded up to
     * the slider step and kept in the slider range */
    /** @param {unknown} drift @returns {number} */
    function suggestDeadzone(drift: unknown): number {
        var d = Number(drift);
        if (!isFinite(d) || d < 0) d = 0;
        var v = Math.ceil((d + 0.05) * 100 - 1e-6) / 100;
        return Math.min(OPTS.gamepadDeadzone[1], Math.max(OPTS.gamepadDeadzone[0], v));
    }

    /* the page has no focus (another app or tab): the pad acts on nothing. Its buttons are still
     * read below, so one held while away does not fire when the focus comes back. */
    function away() {
        if (document.hidden) return true;
        try { return document.hasFocus ? !document.hasFocus() : false; } catch (e) { return false; }
    }

    /* one sample per animation frame; a command that throws (menu, Multibox switch, aim point) ends
     * neither the loop nor leaves a held command down: its holds are released and the next frame
     * reads the pads again (#229, LM-R01: one failing command cannot stop the pad for the page) */
    function frame() {
        var again = false;
        try {
            again = sample();
        } catch (e) {
            try { cancelHolds(); } catch (e2) { }
            again = running;
        }
        if (again) requestAnimationFrame(frame);
    }

    /* reads every pad once: false when no pad is left (the loop ends) */
    function sample(): boolean {
        var list = pads();
        if (!list.length) { running = false; release(); watchDeath(); return false; }
        if (!map) load();
        var m = /** @type {Record<number, string>} */ ((map) as Record<number, string>);
        /* the first sample after the page was left only reads the buttons (leave: no press on return) */
        var off = away() || suspended || rebase;
        rebase = false;
        /* a key field of the Hotkeys window has the focus: a pressed button is bound to its command */
        var field = off ? null : bindField();
        var blockAll = off || !!field || (typing() && !menuOpen());
        var blockGame = off || !!field || typing() || menuOpen();
        var thr = opt('gamepadTrigger');
        var revision = holdRevision;
        var moved = false;
        var zoomed = false;
        frameNo++;
        /* Retire missing/replaced pads before admitting any new press in this sample. */
        for (var p = 0; p < list.length; p++) {
            var pad = list[p];
            padSeen[pad.index] = frameNo;
            if (prevPressed[pad.index] && padIds[pad.index] !== pad.id) dropPad(pad.index);
            padIds[pad.index] = pad.id;
        }
        for (var pi = 0; pi < prevPressed.length; pi++) {
            if (prevPressed[pi] && padSeen[pi] !== frameNo) dropPad(pi);
        }
        if (holdRevision !== revision || gameBlocked()) blockGame = true;
        /* #225 3C: the sample's time (Gamepad.timestamp) while its actions run: the role timing's input source */
        var padTs = 0;
        for (var p = 0; p < list.length; p++) {
            var pad = list[p];
            var pts = +pad.timestamp || 0;
            if (pts > padTs) padTs = pts;
            announce(pad);
            var buttons = pad.buttons || [];
            var prev = prevPressed[pad.index] || (prevPressed[pad.index] = []);
            var own = holdOwn[pad.index] || (holdOwn[pad.index] = []);
            var downEpoch = downFeedEpoch[pad.index] || (downFeedEpoch[pad.index] = []);
            for (var bi = 0; bi < BUTTON_COUNT; bi++) {
                var action = m[bi];
                var isDown = buttonDown(buttons[bi], bi, thr);
                var was = !!prev[bi];
                prev[bi] = isDown;
                if (!isDown) downEpoch[bi] = undefined;
                if (!isDown || blockGame || field) own[bi] = null;
                if (field) {
                    if (isDown && !was) bindPress(field, bi);
                    continue;
                }
                if (!action || action === 'none') continue;
                if (action.indexOf('hk-') === 0 && isHold(action)) {
                    var curEpoch = feedEpoch(action);
                    if (action === 'hk-macroFeed') {
                        if (isDown && !was && downEpoch[bi] === undefined) downEpoch[bi] = curEpoch;
                        if (isDown && !was && !blockGame && (downEpoch[bi] === undefined || downEpoch[bi] === curEpoch)) {
                            own[bi] = { command: action, focus: focusNow(), epoch: curEpoch };
                            lastPadIndex = pad.index;
                        }
                    } else if (isDown && !was && !blockGame) {
                        own[bi] = { command: action, focus: focusNow(), epoch: curEpoch };
                        lastPadIndex = pad.index;
                    }
                    continue;
                }
                if (!isDown || was) continue; // edge trigger
                if (blockAll) continue;
                if (blockGame && !MENU_ACTIONS[action]) continue;
                lastPadIndex = pad.index;
                window._lmPadInputTs = pts;
                try { run(action); } finally { window._lmPadInputTs = 0; }
                if (isSplit(action)) rumble(pad, 60, 0.4);
                /* #146 LM-B53 (pass 14b): Start opened the menu (or Quick Respawn changed it) in this
                 * sample: the later buttons, sticks and pads of the same sample, and the holds already
                 * collected, go by the new state. Only ever stricter within one sample, so a menu closed
                 * here does not replay the gameplay presses that were already skipped. */
                if (!blockGame && (holdRevision !== revision || gameBlocked())) blockGame = true;
            }
            var dz = deadZone();
            var axes = pad.axes || [];
            if (!blockGame && !moved) {
                /* released stick: no event, the cell keeps the last direction (like mobile) */
                var o = stickOffset(axes[AXIS_MOVE_X], axes[AXIS_MOVE_Y], dz, opt('gamepadMoveCurve'), opt('gamepadInvertX'), opt('gamepadInvertY'));
                if (o) {
                    var r = Math.min(window.innerWidth, window.innerHeight) * opt('gamepadMoveRange');
                    /* around the player you control on screen, not the window centre: with "View on
                     * middle of the players" the camera is between the players and the stick
                     * steered the controlled one off its direction (half right went left) */
                    var at = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, true, aimPt) : null;
                    var px = (at ? at.x : window.innerWidth / 2) + o[0] * r, py = (at ? at.y : window.innerHeight / 2) + o[1] * r;
                    moved = true;
                    if (!lastMove || Math.abs(lastMove[0] - px) > 0.5 || Math.abs(lastMove[1] - py) > 0.5) {
                        lastMove = [px, py];
                        mouseAt(px, py);
                    }
                }
            }
            if (!blockGame) {
                /* P1 fix #72: guard zoom with a flag like movement, so a second
                 * controller's zoom axis doesn't conflict with the first. Its own winner (#146 LM-B52,
                 * pass 14b): one pad's movement does not take the zoom of another. */
                if (!zoomed) {
                    var z = Number(axes[AXIS_ZOOM]) || 0;
                    var now = Math.abs(z) > dz ? Date.now() : 0; // the clock only for a tilted axis
                    if (now && now - lastZoomAt >= ZOOM_INTERVAL) {
                        lastZoomAt = now;
                        zoomed = true;
                        wheel((opt('gamepadInvertZoom') ? -z : z) * ZOOM_STRENGTH * opt('gamepadZoomSens'));
                    }
                }
            }
        }
        /* stick back in the dead zone (or blocked): forget the last position, so pushing it to
         * the same place again moves the cell (the mouse may have moved it meanwhile) */
        if (!moved) lastMove = null;
        /* Collect after every pad and every synchronous action: the menu may have opened or the
         * controlled player may have changed after an earlier button was sampled. */
        if (blockGame || holdRevision !== revision || gameBlocked()) {
            cancelHolds();
        } else {
            for (var id in holdWanted) holdWanted[id] = false;
            for (var pi = 0; pi < holdOwn.length; pi++) {
                var owners = holdOwn[pi];
                if (!owners) continue;
                for (var bi = 0; bi < owners.length; bi++) {
                    var owner = owners[bi];
                    if (!owner) continue;
                    var focus = commandFocus(owner.command);
                    if (owner.epoch !== feedEpoch(owner.command) || (focus >= 0 && owner.focus !== focus)) owners[bi] = null;
                    else holdWanted[owner.command] = true;
                }
            }
            window._lmPadInputTs = padTs;
            try { setHolds(holdWanted); } finally { window._lmPadInputTs = 0; }
        }
        return true;
    }

    /* Focus lost while Feed (or another held hotkey) is held: the frames stop with the tab
     * hidden, so release here (the keyboard and mouse have the same on blur) */
    function leave() {
        cancelHolds();
        lastMove = null;
        /* #266 FX-INPUT-04 (decided: no press on return): a button held across the time away does not press when the
         * page comes back, whether the frames went on while away (blur: sample() reads the buttons with the page away)
         * or stopped (a hidden tab: the first sample after the return only reads them). Before, leave() cleared the
         * buttons' last state here (#74), so a hidden tab pressed a held button on return and a blur did not. */
        rebase = true;
    }
    window.addEventListener('blur', leave);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) leave();
        else start();
    });
    /* #229 G2: a frame where getGamepads() listed no pad ends the loop while the pad stays connected
     * (no new gamepadconnected comes): the page getting the focus back or shown again starts it once
     * more (start() does nothing while it runs or with no pad: no polling) */
    window.addEventListener('focus', function () { start(); });

    function start() {
        if (running || !pads().length) return;
        running = true;
        watchDeath();
        requestAnimationFrame(frame);
    }

    window.addEventListener('gamepadconnected', /** @param {GamepadEvent} e */ function (e: GamepadEvent) {
        if (e && e.gamepad) announce(e.gamepad);
        start();
    });
    window.addEventListener('gamepaddisconnected', /** @param {GamepadEvent} e */ function (e: GamepadEvent) {
        if (!e || !e.gamepad) return;
        if (announced[e.gamepad.index] === e.gamepad.id) delete announced[e.gamepad.index];
        /* Ignore a late disconnect for a different pad already seen at this index. */
        if (padIds[e.gamepad.index] == null || padIds[e.gamepad.index] === e.gamepad.id) dropPad(e.gamepad.index);
    });
    /* vibration on death (option, off by default). Listens only while the option is on and a
     * pad is read: the game skips building an event nobody listens to. With multibox the death of
     * the player you control ('playerDied' active: the main player or a unit), or the last of your
     * players (scope 'all'); a background player's death while you steer another one does not. */
    var deathOn = false;
    /** @param {LmEventMap['playerDied']} [e] */
    function onDeath(e?: LmEventMap['playerDied']) {
        if (e && !e.active && e.scope !== 'all') return;
        if (!suspended && pads().length) rumble(padByIndex(lastPadIndex), 300, 0.8);
    }
    function watchDeath() {
        var want = running && opt('gamepadVibrate');
        if (want === deathOn) return;
        try {
            var E = window.LMEvents;
            if (!E || typeof E.on !== 'function') return;
            if (want) E.on('playerDied', onDeath); else E.off('playerDied', onDeath);
            deathOn = want;
        } catch (e) { }
    }

    /* #270 INPUT-01: Vibrate on death set from Settings, an import, a history Restore or a profile (setSettings'
     * settingApplied), not only from the Gamepad window: the death listener follows it */
    if (window._lmHooks && typeof window._lmHooks.on === 'function') {
        window._lmHooks.on('settingApplied', function (d) { if (d && d.key === 'gamepadVibrate') watchDeath(); });
    }

    /* a pad already connected when this file loaded (no polling: gamepadconnected starts the
     * loop for any pad connected later) */
    start();

    /* ── The Hotkeys window binds the buttons (ogario.v4.js hotkeysSetup) ── */
    /** @returns {LmHotkeysSetup | null} */
    function hkSetup(): LmHotkeysSetup | null { return window.legendmod6 || null; }
    /* the key field of the Hotkeys window that has the focus, else null */
    /** @returns {Element | null} */
    function bindField(): Element | null {
        var a = document.activeElement;
        if (!a || a.tagName !== 'INPUT' || !a.id || !/^hk-/.test(a.id) || !a.classList || !a.classList.contains('custom-key-in')) return null;
        return a.closest && a.closest('#hotkeys') ? a : null;
    }
    /** @param {Element} field @param {number} i */
    function bindPress(field: Element, i: number) {
        var h = hkSetup();
        try { if (h && typeof h.setHotkey === 'function') h.setHotkey('PAD ' + KEY_NAMES[i], field.id); } catch (e) { }
    }
    /* the fields show the buttons again (this file loaded after the window) */
    function fieldsChanged() {
        var h = hkSetup();
        try { if (h && typeof h.showAllKeys === 'function') h.showAllKeys(); } catch (e) { }
    }
    /* 'PAD A' -> 0, else -1 */
    /** @param {string} key @returns {number} */
    function padIndex(key: string): number {
        var m = /^PAD ([A-Z]+)$/.exec(String(key || ''));
        return m ? KEY_NAMES.indexOf(m[1]) : -1;
    }
    /* the buttons of a command, as key names */
    /** @param {string} cmd @returns {string[]} */
    function keysOf(cmd: string): string[] {
        if (!map) load();
        var m = /** @type {Record<number, string>} */ ((map) as Record<number, string>);
        /** @type {string[]} */
        var out: string[] = [];
        for (var i = 0; i < BUTTON_COUNT; i++) if (m[i] === cmd) out.push('PAD ' + KEY_NAMES[i]);
        return out;
    }
    /* a command's buttons are free (Start: the menu again); in memory until commit (the Hotkeys window saves it right after) */
    /** @param {string} cmd */
    function freeCommand(cmd: string) {
        if (!map) load();
        var m = /** @type {Record<number, string>} */ ((map) as Record<number, string>);
        cancelHolds();
        for (var i = 0; i < BUTTON_COUNT; i++) if (m[i] === cmd) m[i] = freed(i);
    }

    /* the Gamepad window: LMexpress/modules/gamepad-ui.js, loaded the first time it opens by the one
     * feature loader (window._lmLoader.load, engine/core/loader/feature-loaders.js; a failed load is
     * tried again on the next open) */
    var uiLoading = false;

    function openWindow() {
        var ui = window.LMGamepadUI;
        if (ui && typeof ui.open === 'function') {
            ui.open();
            return;
        }
        if (uiLoading) return;
        uiLoading = true;
        var L = window._lmLoader;
        /* absolute: on agar.io (the extension writes play.html there) a "/ogario/..." path pointed at agar.io */
        (L && L.load ? L.load('gamepadUI', 'https://www.legendmod.ml/LMexpress/modules/gamepad-ui.js') : Promise.reject(new Error('[LM] no feature loader'))).then(function () {
            uiLoading = false;
            if (window.LMGamepadUI && typeof window.LMGamepadUI.open === 'function') window.LMGamepadUI.open();
        }, function () {
            uiLoading = false;
            try { if (window.toastr) window.toastr.error(T('game2.gpUiFailed')); } catch (e) { }
        });
    }

    load();

    window.LMGamepad = {
        get BUTTON_NAMES() { return buttonNames(); },
        KEY_NAMES: KEY_NAMES,
        OPTS: OPTS,
        defaultMap: function () { return cleanMap(null); },
        getMap: function () { if (!map) load(); return cleanMap(map); },
        /* one button (index) to an action; false when either is not one */
        setButton: function (i, action) {
            i = Number(i);
            var a = cleanAction(action);
            if (!(i >= 0 && i < BUTTON_COUNT) || i !== Math.floor(i) || !a) return false;
            if (!map) load();
            var m = /** @type {Record<number, string>} */ ((map) as Record<number, string>);
            if (m[i] === a) return true;
            /* a hotkey held on the button being changed goes up first */
            cancelHolds();
            m[i] = a;
            save();
            fieldsChanged();
            return true;
        },
        /* the default buttons; temp: in memory only (the Hotkeys window's Restore saves them itself) */
        resetMap: function (temp) {
            cancelHolds();
            map = cleanMap(null);
            /* #212 review: a Reset replaces every button: the save writes them all (a merge kept another tab's) */
            if (typeof lmBagTouch === 'function') lmBagTouch(STORE_KEY);
            if (!temp) { save(); fieldsChanged(); }
        },
        /* The Hotkeys window: 'PAD A' ... are the key names of the buttons. bind() puts a button on
         * a command (its other button goes: one per command, like the mouse buttons) and returns
         * what the button ran before; free() frees a command's buttons. Both only in memory until
         * commit(), which the window's auto-save calls; restore(snapshot) puts a getMap() copy back
         * and saves it. */
        padIndex: padIndex,
        keysOf: keysOf,
        bind: function (i, cmd) {
            if (!(i >= 0 && i < BUTTON_COUNT) || i !== Math.floor(i) || typeof cmd !== 'string' || !/^hk-[A-Za-z0-9_-]{1,40}$/.test(cmd)) return null;
            if (!map) load();
            var m = /** @type {Record<number, string>} */ ((map) as Record<number, string>);
            var was = m[i];
            freeCommand(cmd);
            m[i] = cmd;
            return was;
        },
        free: freeCommand,
        commit: function () { return save(); },
        restore: function (snap) {
            if (!snap || typeof snap !== 'object') return;
            var m = cleanMap(snap);
            if (map && JSON.stringify(m) === JSON.stringify(map)) return;
            cancelHolds();
            map = m;
            /* #212 review: the snapshot replaces every button, as a Reset */
            if (typeof lmBagTouch === 'function') lmBagTouch(STORE_KEY);
            save();
        },
        getOpts: currentOpts,
        setOpts: applyOpts,
        resetOpts: function () {
            /** @type {Record<string, number | boolean>} */
            var o: Record<string, number | boolean> = {};
            for (var k in OPTS) {
                var d = OPTS[/** @type {keyof LmGamepadOpts} */ ((k) as keyof LmGamepadOpts)];
                o[k] = typeof d === 'boolean' ? d : d[2];
            }
            applyOpts(o);
        },
        /* Gamepad window open: the buttons are only shown there, not used in the game */
        setSuspended: function (on) {
            /* #276 A6-IN-13: back from the Gamepad window the first sample only reads the buttons (as after leaving the
             * page): a button pressed there, unsampled, started its command as a new press */
            if (suspended && !on) rebase = true;
            suspended = !!on;
            if (suspended) { cancelHolds(); lastMove = null; }
        },
        buttonDown: function (b, i) { return buttonDown(b, i, opt('gamepadTrigger')); },
        /* true while a button holds this hotkey command (the radial menu does not release it); with
         * focus >= 0 only a hold that started at that lmMbPlayers.focusSeq (input-handlers.js _lmInputHeld) */
        isHeld: function (id, focus) { return !!(hasOwn(holdActive, id) && holdActive[id] && holdEpoch[id] === feedEpoch(id) && (typeof focus !== 'number' || focus < 0 || holdFocus[id] === focus)); },
        cancelHolds: cancelHolds,
        suggestDeadzone: suggestDeadzone,
        testRumble: function (pad, settled) { return rumble(pad, 250, 0.7, true, settled); },
        canVibrate: canVibrate,
        pads: pads,
        openWindow: openWindow,
        /* checks and pure helpers (developers/tests/mbswap.js) */
        _cleanConfig: cleanConfig,
        _cleanOpt: cleanOpt,
        _stickOffset: stickOffset,
        _buttonDown: buttonDown
    };
    /* the Hotkeys window built before this file loaded shows the buttons now */
    fieldsChanged();
})();
