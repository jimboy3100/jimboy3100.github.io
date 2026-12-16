// @ts-check
/* Legend Mod Gamepad window: stick / zoom / trigger tuning and a live controller test with dead
 * zone calibration (the buttons are bound in the Hotkeys window, like keys and mouse buttons).
 * Loaded by LMexpress/engine/gamepad.js (LMGamepad.openWindow) the first time the window opens; it only
 * shows and edits what LMGamepad keeps.
 * While the window is open the pad's buttons are only shown here, not used in the game.
 * Sized for a 915x412 phone screen: the body scrolls, the cross and a tap outside close it.
 */
(function () {
    'use strict';
    if (window._lmGamepadUILoaded) return;
    window._lmGamepadUILoaded = true;

    /* texts: developers/i18n/src (modules.gamepadui.*); vars: { l: .., r: .. } for {l} {r} */
    var P = 'modules.gamepadui.';
    /** @param {string} k @param {unknown} [vars] @returns {string} */
    function t(k: string, vars?: unknown): string { return typeof window.lmT === 'function' ? window.lmT(P + k, vars) : k; }
    /* button names: the letters printed on a pad stay, the D-pad directions are translated */
    /** @type {Record<string, string>} */
    var DPAD: Record<string, string> = { 'D-pad up': 'dpadUp', 'D-pad down': 'dpadDown', 'D-pad left': 'dpadLeft', 'D-pad right': 'dpadRight' };
    /** @param {string} name @returns {string} */
    function buttonTitle(name: string): string { return Object.prototype.hasOwnProperty.call(DPAD, name) ? t('dpad', [t(DPAD[name])]) : name; }
    /** @param {string} name @returns {string} */
    function buttonChip(name: string): string { return Object.prototype.hasOwnProperty.call(DPAD, name) ? '\u271a ' + t(DPAD[name]) : name; }
    /** @param {HTMLElement | null} e */
    function setDir(e: HTMLElement | null) {
        try { if (e && window.LMi18n && window.LMi18n.dir) e.setAttribute('dir', window.LMi18n.dir()); } catch (er) { }
    }

    var MEASURE_MS = 2000;
    /** @type {[keyof LmGamepadNumOpts, number, number, number][]} */
    /* [key, min, max, step]: the range of each setting in LM_SETTINGS_SCHEMA (#253 D, lmSetting; this window loads after the core) */
    var SLIDER_KEYS: (keyof LmGamepadNumOpts)[] = ['gamepadDeadzone', 'gamepadMoveRange', 'gamepadMoveCurve', 'gamepadZoomSens', 'gamepadTrigger'];
    var SLIDERS: [keyof LmGamepadNumOpts, number, number, number][] = SLIDER_KEYS.map(function (k): [keyof LmGamepadNumOpts, number, number, number] {
        var def = lmSetting(k), r = def && def.range;
        if (!r) throw new Error('gamepad-ui: no range for ' + k);
        return [k, r[0], r[1], r[2]];
    });
    /** @type {(keyof LmGamepadBoolOpts)[]} */
    var TOGGLES: (keyof LmGamepadBoolOpts)[] = ['gamepadInvertX', 'gamepadInvertY', 'gamepadInvertZoom', 'gamepadVibrate'];

    /** @typedef {{ mc: string, pc: string, pc2: string, tc: string, tc2: string }} LmGpColors */
    /** @typedef {{ box: HTMLDivElement, cv: HTMLCanvasElement, val: HTMLDivElement }} LmGpStickEl */
    /** @typedef {HTMLDivElement & { _on?: boolean }} LmGpChipEl */
    /** @typedef {HTMLDivElement & { _lmEscTop?: boolean }} LmGpModal */
    /** @typedef {{ chips: LmGpChipEl[], info: HTMLDivElement, ls: LmGpStickEl, rs: LmGpStickEl, res: HTMLDivElement, use: HTMLButtonElement, padsKey: string | null }} LmGpLive */

    /** @type {LmGpModal | null} */
    type LmGpColors = { mc: string, pc: string, pc2: string, tc: string, tc2: string };
    type LmGpStickEl = { box: HTMLDivElement, cv: HTMLCanvasElement, val: HTMLDivElement };
    type LmGpChipEl = HTMLDivElement & { _on?: boolean };
    type LmGpModal = HTMLDivElement & { _lmEscTop?: boolean };
    type LmGpLive = { chips: LmGpChipEl[], info: HTMLDivElement, ls: LmGpStickEl, rs: LmGpStickEl, res: HTMLDivElement, use: HTMLButtonElement, padsKey: string | null, suggestion: { pad: number, padId: string, value: number } | null };
    var modal: LmGpModal | null = null;
    /** @type {HTMLDivElement | null} */
    var backdrop: HTMLDivElement | null = null;
    /** @type {HTMLDivElement | null} */
    var body: HTMLDivElement | null = null;
    /** @type {HTMLDivElement | null} */
    var tabsEl: HTMLDivElement | null = null;
    /** @type {HTMLDivElement | null} */
    var msgEl: HTMLDivElement | null = null;
    /** @type {'tuning' | 'test'} */
    var tab: 'tuning' | 'test' = 'tuning';
    var raf = 0;
    /** @type {LmGpLive | null} */
    var live: LmGpLive | null = null;       // elements the live loop updates on the current tab
    var testPad = -1;      // pad index shown on the Test tab
    /** @type {{ until: number, left: number, right: number } | null} */
    var measure: { until: number, left: number, right: number, pad: number, padId: string } | null = null;    // { until, left, right, pad } while measuring drift

    /** @returns {LmGamepad | null} */
    function G(): LmGamepad | null {
        return window.LMGamepad || null;
    }

    /* colors() gives CSS (var(--lm-x, current) so the open window follows a theme change);
     * colors(true) gives the resolved colours for the stick canvas */
    /** @param {boolean} [raw] @returns {LmGpColors} */
    function colors(raw?: boolean): LmGpColors {
        /* the theme as shown (an expansion's colours while it is on), not only the saved one */
        var ds = /** @type {{ menuMainColor?: string, menuPanelColor?: string, menuPanelColor2?: string, menuTextColor?: string, menuTextColor2?: string }} */ ((typeof window.lmThemeEffective === 'function' && window.lmThemeEffective() ||
            (typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : {})) as { menuMainColor?: string, menuPanelColor?: string, menuPanelColor2?: string, menuTextColor?: string, menuTextColor2?: string });
        var r = {
            mc: ds.menuMainColor || '#01d9cc', pc: ds.menuPanelColor || '#00243e', pc2: ds.menuPanelColor2 || '#002f52',
            tc: ds.menuTextColor || '#ffffff', tc2: ds.menuTextColor2 || '#8096a7'
        };
        if (raw) return r;
        return { mc: 'var(--lm-mc,' + r.mc + ')', pc: 'var(--lm-pc,' + r.pc + ')', pc2: 'var(--lm-pc2,' + r.pc2 + ')', tc: 'var(--lm-tc,' + r.tc + ')', tc2: 'var(--lm-tc2,' + r.tc2 + ')' };
    }

    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string): HTMLElementTagNameMap[K] {
        /* the one element builder, LM.ui.el (theme/ui-kit.js), looked up when called (this file can load first) */
        var u = window.LM && window.LM.ui; if (!u || !u.el) throw new TypeError('gamepad-ui: LM.ui.el (theme/ui-kit.js) is not loaded');
        return u.el(tag, css, text);
    };

    /** @param {string} text @param {string} [cls] @returns {HTMLButtonElement} */
    function btn(text: string, cls?: string): HTMLButtonElement {
        var b = el('button', '', text);
        b.type = 'button';
        b.className = 'btn btn-sm ' + (cls || 'btn-primary');
        return b;
    }

    /** @param {number} v @returns {number} */
    function round2(v: number): number {
        return Math.round(v * 100) / 100;
    }

    /* #270 INPUT-06: a slider value shown live (input) whose release (change) never came: the window closed during the
     * drag, a cancelled pointer, the page left. It is the value the player sees and plays with, so it is saved once,
     * as a release saves it, when the window closes or the page goes (settlePreview) */
    var previewed: Partial<LmGamepadOpts> | null = null;
    function settlePreview(): void {
        var p = previewed, g = G();
        previewed = null;
        if (p && g && Object.keys(p).length) g.setOpts(p);
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function () {
        if (!previewed || !Object.keys(previewed).length) return;
        /* #264: the store's earlier pagehide flush cannot include this newly staged tuning value. */
        try { settlePreview(); }
        finally { if (window.lmStore) window.lmStore.flush(); }
    });

    /** @param {string} [text] */
    function note(text?: string) {
        if (!msgEl) return;
        msgEl.textContent = text || '';
        msgEl.style.display = text ? '' : 'none';
    }

    /** @param {LmGpColors} c */
    function addStyle(c: LmGpColors) {
        /* the shared window look (LMexpress.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        if (document.getElementById('lm-gp-style')) return;
        var s = document.createElement('style');
        s.id = 'lm-gp-style';
        s.textContent =
            // i18n-ok: CSS
            '#lm-gp-modal select,#lm-gp-modal input[type=text]{background:var(--lm-w-field,' + c.pc2 + ');color:' + c.tc + ';border:1px solid ' + c.pc2 + ';border-radius:var(--lm-radius-s,4px);height:var(--lm-w-ctl,30px);font-size:var(--lm-w-fs,12px);padding:0 6px;min-width:0;}' +
            '#lm-gp-modal input[type=range]{width:100%;height:28px;margin:0;}' +
            '#lm-gp-modal input[type=checkbox]{width:18px;height:18px;margin:0 8px 0 0;flex:none;}' +
            '#lm-gp-modal .btn{min-height:var(--lm-w-ctl,30px);font-size:var(--lm-w-fs,12px);}' +
            '#lm-gp-modal label{font-weight:400;margin:0;}' +
            '#lm-gp-modal .lm-gp-chip{flex:none;min-width:62px;box-sizing:border-box;padding:0 6px;height:26px;line-height:26px;border-radius:var(--lm-radius-s,4px);text-align:center;font-size:var(--lm-w-fs-s,11px);font-weight:700;background:var(--lm-w-btn-h,rgba(255,255,255,0.08));transition:background .05s;}' +
            // i18n-ok: CSS
            '#lm-gp-modal .lm-gp-chip.on{background:' + c.mc + ';color:' + c.pc + ';}';
        document.head.appendChild(s);
    }

    /** @param {LmGpColors} c @returns {HTMLDivElement} */
    function buildTuning(c: LmGpColors): HTMLDivElement {
        var g = /** @type {LmGamepad} */ ((G()) as LmGamepad);
        var o = g.getOpts();
        var wrap = el('div');
        /* #146 LM-C17: a column no wider than the body (min(260px,100%)): below a 302px screen the 260px
         * minimum ran past it and the sliders scrolled sideways; wider screens keep their columns */
        var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:4px 16px;');
        SLIDERS.forEach(function (d) {
            var k = d[0];
            var box = el('div', 'min-width:0;');
            var top = el('div', 'display:flex;justify-content:space-between;gap:8px;font-size:12px;');
            top.appendChild(el('span', 'overflow:hidden;text-overflow:ellipsis;', t(k)));
            var val = el('span', 'color:' + c.mc + ';font-weight:700;', String(o[k]));
            val.id = 'lm-gp-val-' + k;
            top.appendChild(val);
            var r = /** @type {LmRoomRangeInput} */ ((document.createElement('input')) as LmRoomRangeInput);
            r.type = 'range';
            r.id = 'lm-gp-' + k;
            r.min = d[1];
            r.max = d[2];
            r.step = d[3];
            r.value = o[k];
            /* live while dragging, saved on release (or by settlePreview when no release comes) */
            r.addEventListener('input', function () {
                var v = parseFloat(r.value);
                val.textContent = String(v);
                (previewed || (previewed = {}))[k] = v;
                if (window.legendmod5) lmSettingSet(k, v, 'gamepad preview', false);
            });
            r.addEventListener('change', function () {
                /** @type {Partial<LmGamepadOpts>} */
                var p: Partial<LmGamepadOpts> = {};
                p[k] = parseFloat(r.value);
                if (previewed) delete previewed[k];
                g.setOpts(p);
            });
            box.appendChild(top);
            box.appendChild(r);
            grid.appendChild(box);
        });
        wrap.appendChild(grid);
        var tg = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:6px 16px;margin-top:8px;');
        TOGGLES.forEach(function (k) {
            var lab = el('label', 'display:flex;align-items:center;cursor:pointer;font-size:12px;min-height:28px;');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.id = 'lm-gp-' + k;
            cb.checked = !!o[k];
            cb.addEventListener('change', function () {
                /** @type {Partial<LmGamepadOpts>} */
                var p: Partial<LmGamepadOpts> = {};
                p[k] = cb.checked;
                g.setOpts(p);
            });
            lab.appendChild(cb);
            lab.appendChild(el('span', '', t(k)));
            tg.appendChild(lab);
        });
        wrap.appendChild(tg);
        var foot = el('div', 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;');
        var vib = btn(t('testVibration'), 'btn-primary');
        vib.id = 'lm-gp-vibrate';
        var vibAttempt = 0;
        vib.addEventListener('click', function () {
            var attempt = ++vibAttempt, message = msgEl;
            note('');
            /* only a pad that played the rumble counts: one whose effect the browser rejected did not vibrate */
            var list = g.pads(), left = list.length, any = false;
            /** @param {boolean} ok */
            var settled = function (ok: boolean) {
                if (ok) any = true;
                if (--left === 0 && !any && attempt === vibAttempt && msgEl === message && vib.isConnected !== false) note(t('noVibration'));
            };
            if (!left) note(t('noVibration'));
            list.forEach(function (p) { if (!g.testRumble(p, settled)) settled(false); });
        });
        var reset = btn(t('resetTuning'), 'btn-warning');
        reset.id = 'lm-gp-reset-tuning';
        reset.addEventListener('click', function () { previewed = null; g.resetOpts(); show('tuning'); });
        foot.appendChild(vib);
        foot.appendChild(reset);
        wrap.appendChild(foot);
        live = null;
        return wrap;
    }

    /** @param {LmGpColors} c @param {string} title @param {string} id @returns {LmGpStickEl} */
    function stickBox(c: LmGpColors, title: string, id: string): LmGpStickEl {
        var box = el('div', 'display:flex;flex-direction:column;align-items:center;gap:2px;');
        box.appendChild(el('div', 'font-size:11px;color:' + c.tc2 + ';', title));
        var cv = document.createElement('canvas');
        cv.width = 96;
        cv.height = 96;
        cv.id = id;
        cv.style.cssText = 'width:96px;height:96px;';
        box.appendChild(cv);
        var v = el('div', 'font-size:11px;font-family:monospace;', '0.00, 0.00');
        v.setAttribute('dir', 'ltr');
        box.appendChild(v);
        return { box: box, cv: cv, val: v };
    }

    /** @param {LmGpStickEl} s @param {number} x @param {number} y @param {number} dz @param {LmGpColors} c */
    function drawStick(s: LmGpStickEl, x: number, y: number, dz: number, c: LmGpColors) {
        var ctx = s.cv.getContext && s.cv.getContext('2d');
        if (!ctx) return;
        var r = 44, cx = 48, cy = 48;
        ctx.clearRect(0, 0, 96, 96);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath(); ctx.arc(cx, cy, r * dz, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
        var m = Math.sqrt(x * x + y * y);
        ctx.fillStyle = m > dz ? c.mc : c.tc2;
        ctx.beginPath(); ctx.arc(cx + Math.max(-1, Math.min(1, x)) * r, cy + Math.max(-1, Math.min(1, y)) * r, 6, 0, Math.PI * 2); ctx.fill();
        s.val.textContent = (x < 0 ? '' : ' ') + x.toFixed(2) + ', ' + (y < 0 ? '' : ' ') + y.toFixed(2);
    }

    /** @param {LmGpColors} c @returns {HTMLDivElement} */
    function buildTest(c: LmGpColors): HTMLDivElement {
        var g = /** @type {LmGamepad} */ ((G()) as LmGamepad);
        var wrap = el('div');
        var info = el('div', 'font-size:12px;margin-bottom:6px;');
        info.id = 'lm-gp-pads';
        wrap.appendChild(info);
        var chipRow = el('div', 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;');
        /** @type {LmGpChipEl[]} */
        var chips: LmGpChipEl[] = [];
        g.BUTTON_NAMES.forEach(function (name) {
            /** @type {LmGpChipEl} */
            var chip: LmGpChipEl = el('div', '', buttonChip(name));
            chip.className = 'lm-gp-chip';
            chip.title = buttonTitle(name);
            chips.push(chip);
            chipRow.appendChild(chip);
        });
        wrap.appendChild(chipRow);
        var sticks = el('div', 'display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px;');
        var ls = stickBox(c, t('leftStick'), 'lm-gp-stick-l');
        var rs = stickBox(c, t('rightStick'), 'lm-gp-stick-r');
        sticks.appendChild(ls.box);
        sticks.appendChild(rs.box);
        var cal = el('div', 'flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px;');
        var mb = btn(t('measure'), 'btn-primary');
        mb.id = 'lm-gp-measure';
        var res = el('div', 'font-size:12px;');
        res.id = 'lm-gp-drift';
        var use = btn('', 'btn-success');
        use.id = 'lm-gp-use-deadzone';
        use.style.display = 'none';
        mb.addEventListener('click', function () {
            var pads = g.pads();
            var selected = pads.find(function (p) { return p.index === testPad; }) || pads[0];
            if (live && live.use === use) live.suggestion = null;
            if (!selected) { measure = null; use.style.display = 'none'; res.textContent = t('noPad'); return; }
            testPad = selected.index;
            measure = { until: Date.now() + MEASURE_MS, left: 0, right: 0, pad: testPad, padId: selected.id };
            use.style.display = 'none';
            res.textContent = t('measuring');
        });
        use.addEventListener('click', function () {
            var lv = live;
            if (!lv || lv.use !== use || !lv.suggestion) return;
            var sug = lv.suggestion, current = g.pads().find(function (p) { return p.index === testPad; });
            /* The pad may change between the last live frame and this click. */
            if (!current || current.index !== sug.pad || current.id !== sug.padId) {
                lv.suggestion = null; use.style.display = 'none'; res.textContent = current ? '' : t('noPad'); return;
            }
            var v = sug.value;
            if (!(v > 0)) return;
            g.setOpts({ gamepadDeadzone: v });
            note(t('deadzoneSet', { s: v }));
        });
        cal.appendChild(mb);
        cal.appendChild(res);
        cal.appendChild(use);
        cal.appendChild(el('div', 'font-size:11px;color:' + c.tc2 + ';', t('paused')));
        sticks.appendChild(cal);
        wrap.appendChild(sticks);
        live = { chips: chips, info: info, ls: ls, rs: rs, res: res, use: use, padsKey: null, suggestion: null };
        return wrap;
    }

    /* pads line on the Test tab, rebuilt only when the connected pads change */
    /** @param {LmGpColors} c @param {Gamepad[]} list */
    function padsInfo(c: LmGpColors, list: Gamepad[]) {
        var g = /** @type {LmGamepad} */ ((G()) as LmGamepad);
        var lv = /** @type {LmGpLive} */ ((live) as LmGpLive);
        var key = list.map(function (p) { return p.index + ':' + p.id; }).join('|');
        if (lv.padsKey === key) return;
        lv.padsKey = key;
        var info = lv.info;
        while (info.firstChild) info.removeChild(info.firstChild);
        if (!list.length) { info.appendChild(el('div', 'color:' + c.tc2 + ';', t('noPad'))); return; }
        if (!list.some(function (p) { return p.index === testPad; })) testPad = list[0].index;
        list.forEach(function (p) {
            var row = el('label', 'display:flex;align-items:center;gap:6px;cursor:pointer;min-height:24px;');
            if (list.length > 1) {
                var rb = document.createElement('input');
                rb.type = 'radio';
                rb.name = 'lm-gp-pad';
                rb.checked = p.index === testPad;
                rb.addEventListener('change', function () { if (rb.checked) testPad = p.index; });
                row.appendChild(rb);
            }
            row.appendChild(el('span', 'color:' + c.mc + ';font-weight:700;flex:none;', t('pad', [p.index + 1])));
            row.appendChild(el('span', 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', String(p.id || '').slice(0, 120)));
            row.appendChild(el('span', 'flex:none;font-size:11px;color:' + c.tc2 + ';',
                (p.mapping === 'standard' ? t('standard') : t('otherMapping')) + ', ' + t(g.canVibrate(p) ? 'vibrationYes' : 'vibrationNo')));
            info.appendChild(row);
        });
    }

    function tick() {
        raf = 0;
        if (!modal) return;
        var g = G();
        var c = colors();
        var list = g ? g.pads() : [];
        var lv = live;
        if (g && lv && lv.chips) {
            /** @type {Record<number, boolean>} */
            var down: Record<number, boolean> = {};
            var gp = g, chips = lv.chips, hasInfo = !!lv.info;
            list.forEach(function (p) {
                if (hasInfo && p.index !== testPad && list.length > 1) return;
                var b = p.buttons || [];
                for (var i = 0; i < chips.length; i++) if (gp.buttonDown(b[i], i)) down[i] = true;
            });
            for (var j = 0; j < chips.length; j++) {
                var on = !!down[j];
                if (chips[j]._on !== on) { chips[j]._on = on; chips[j].className = 'lm-gp-chip' + (on ? ' on' : ''); }
            }
        }
        if (g && lv && lv.info) {
            padsInfo(c, list);
            /** @type {Gamepad | null} */
            var pad: Gamepad | null = null;
            for (var k = 0; k < list.length; k++) if (list[k].index === testPad) pad = list[k];
            /* A finished recommendation belongs to the measured device, not its reused slot. */
            if (lv.suggestion && (!pad || pad.index !== lv.suggestion.pad || pad.id !== lv.suggestion.padId)) {
                lv.suggestion = null; lv.use.style.display = 'none'; lv.res.textContent = pad ? '' : t('noPad');
            }
            var a = pad && pad.axes ? pad.axes : [];
            /** @param {number} i @returns {number} */
            var ax = function (i: number): number { var v = Number(a[i]); return isFinite(v) ? v : 0; };
            var dz = g.getOpts().gamepadDeadzone;
            var cr = colors(true);
            drawStick(lv.ls, ax(0), ax(1), dz, cr);
            drawStick(lv.rs, ax(2), ax(3), dz, cr);
            /* LT / RT pull on their chips */
            var gp2 = g, lvChips = lv.chips;
            [6, 7].forEach(function (i) {
                var b = pad && pad.buttons && pad.buttons[i];
                var v = b && typeof b.value === 'number' ? b.value : 0;
                var txt = gp2.BUTTON_NAMES[i] + (v > 0 && v < 1 ? ' ' + v.toFixed(2) : '');
                if (lvChips[i].textContent !== txt) lvChips[i].textContent = txt;
            });
            /* #264 DCE-12a: the drift of the one pad measured: another pad chosen (or put in its place) measures
             * again from its start; no pad left ends it (a suggestion mixed two pads, or came from none) */
            if (measure && !pad) {
                measure = null;
                lv.res.textContent = t('noPad');
            } else if (measure && pad && (pad.index !== measure.pad || pad.id !== measure.padId)) {
                /* A new device can reuse the same browser gamepad slot. Never mix its drift with the old one. */
                measure = { until: Date.now() + MEASURE_MS, left: 0, right: 0, pad: pad.index, padId: pad.id };
            }
            if (measure) {
                if (pad) {
                    measure.left = Math.max(measure.left, Math.sqrt(ax(0) * ax(0) + ax(1) * ax(1)));
                    measure.right = Math.max(measure.right, Math.sqrt(ax(2) * ax(2) + ax(3) * ax(3)));
                }
                if (Date.now() >= measure.until) {
                    var sug = g.suggestDeadzone(Math.max(measure.left, measure.right));
                    lv.res.textContent = t('drift', { l: round2(measure.left).toFixed(2), r: round2(measure.right).toFixed(2), s: sug.toFixed(2) });
                    lv.use.textContent = t('use', { s: sug.toFixed(2) });
                    lv.suggestion = { pad: measure.pad, padId: measure.padId, value: sug };
                    lv.use.style.display = '';
                    measure = null;
                }
            }
        }
        raf = requestAnimationFrame(tick);
    }

    /** @param {'tuning' | 'test'} name */
    function show(name: 'tuning' | 'test') {
        if (!modal) return;
        tab = name;
        measure = null;
        var c = colors();
        var tb = /** @type {HTMLDivElement} */ ((tabsEl) as HTMLDivElement);
        for (var i = 0; i < tb.children.length; i++) {
            var b = /** @type {HTMLElement} */ ((tb.children[i]) as HTMLElement);
            var on = b.getAttribute('data-tab') === name;
            b.style.background = on ? c.mc : 'var(--lm-w-btn,rgba(255,255,255,0.05))';
            b.style.color = on ? c.pc : c.tc2;
            b.style.fontWeight = on ? '700' : '400';
        }
        note('');
        var bd = /** @type {HTMLDivElement} */ ((body) as HTMLDivElement);
        while (bd.firstChild) bd.removeChild(bd.firstChild);
        live = null;
        var f = name === 'test' ? buildTest : buildTuning;
        bd.appendChild(f(c));
    }

    /* #253 UI5-03: a modal dialog like the other windows, through the shared window controller (LM.ui.windowControl,
     * modal-chrome.js): the Hotkeys window's "Close window" key (#233) closes it, the focus goes into it when it
     * opens, Tab stays inside, and the focus comes back to what had it when it closes */
    var escCtl: LmWindowControlApi | null = null;
    function winCtl(): LmWindowControlApi | null {
        var u = window.LM && window.LM.ui;
        if (!escCtl && u && u.windowControl) escCtl = u.windowControl({ root: function () { return modal; }, close: close, modal: true });
        return escCtl;
    }
    /* a div control the keyboard presses too (LM.ui.pressable, modal-chrome.js) */
    function pressable(b: HTMLElement, role: string): void {
        var u = window.LM && window.LM.ui;
        if (u && u.pressable) u.pressable(b, role);
    }

    function close() {
        settlePreview();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        measure = null;
        live = null;
        if (escCtl) escCtl.closed();
        if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
        if (backdrop && backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        modal = backdrop = body = tabsEl = msgEl = null;
        var g = G();
        if (g) g.setSuspended(false);
    }

    function open() {
        var g = G();
        if (!g) return;
        if (modal) close();
        var c = colors();
        addStyle(c);
        g.setSuspended(true);
        /* a tap outside the window closes it */
        backdrop = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:999994;background:rgba(0,0,0,0.55);');
        backdrop.id = 'lm-gp-backdrop';
        backdrop.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
        modal = el('div', 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:720px;max-width:calc(100vw - 16px);' +
            'height:auto;max-height:calc(100vh - 16px);display:flex;flex-direction:column;box-sizing:border-box;z-index:999995;' +
            'background:var(--lm-w-bg,' + c.pc + ');border:1px solid ' + c.pc2 + ';border-top:3px solid ' + c.mc + ';border-radius:var(--lm-radius,6px);' +
            'box-shadow:0 8px 32px rgba(0,0,0,0.5);color:' + c.tc + ';font-family:inherit;font-size:var(--lm-w-fs,12px);overflow:hidden;text-align:left;');
        modal.id = 'lm-gp-modal';
        /* above every window: the windows under it leave Esc to it (winstack.js escFor), as under
         * the HUD editor and Discover (one Esc closed it and the window under it) */
        modal._lmEscTop = true;
        modal.classList.add('lm-modal-container', 'lm-w');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', t('title'));
        setDir(modal);
        var head = el('div', 'flex:none;display:flex;align-items:center;gap:8px;padding:var(--lm-w-hpad,6px 8px 6px 12px);border-bottom:1px solid ' + c.pc2 + ';background:var(--lm-w-head,linear-gradient(180deg,' + c.pc2 + ' 0%,' + c.pc + ' 100%));');
        head.appendChild(el('div', 'font-size:var(--lm-w-title,15px);font-weight:700;color:' + c.mc + ';letter-spacing:1px;text-transform:uppercase;flex:none;', '\ud83c\udfae ' + t('title')));
        tabsEl = el('div', 'flex:1;min-width:0;display:flex;align-items:center;gap:4px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none;');
        (/** @type {['tuning' | 'test', string][]} */ ((([['tuning', t('tabTuning')], ['test', t('tabTest')]])) as ['tuning' | 'test', string][])).forEach(function (d) {
            var b = el('div', 'flex:none;cursor:pointer;font-size:var(--lm-w-fs,12px);padding:0 10px;height:var(--lm-w-ctl,30px);line-height:var(--lm-w-ctl,30px);border-radius:var(--lm-radius-s,4px);border:1px solid ' + c.pc2 + ';', d[1]);
            b.id = 'lm-gp-tab-' + d[0];
            b.setAttribute('data-tab', d[0]);
            b.addEventListener('click', function (e) { e.stopPropagation(); show(d[0]); });
            pressable(b, 'tab');
            /** @type {HTMLDivElement} */ ((tabsEl) as HTMLDivElement).appendChild(b);
        });
        head.appendChild(tabsEl);
        var x = el('div', 'flex:none;cursor:pointer;font-size:18px;color:' + c.tc2 + ';width:var(--lm-w-x,34px);height:var(--lm-w-x,34px);display:flex;align-items:center;justify-content:center;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,0.06));', '\u2715');
        x.id = 'lm-gp-close';
        x.title = t('close');
        x.setAttribute('aria-label', t('close'));
        x.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
        pressable(x, 'button');
        head.appendChild(x);
        modal.appendChild(head);
        msgEl = el('div', 'flex:none;padding:4px 12px;font-size:12px;color:' + c.mc + ';border-bottom:1px solid ' + c.pc2 + ';');
        msgEl.id = 'lm-gp-msg';
        msgEl.style.display = 'none';
        modal.appendChild(msgEl);
        body = el('div', 'flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:var(--lm-w-pad,8px 12px 12px);');
        modal.appendChild(body);
        /* the wheel and mouse buttons over the window or its backdrop are not game input: the
         * wheel zoomed the game behind it (document.body's wheel handler) and a mouse button bound
         * in the Hotkeys window ran its command on a click on a tab, the cross or the backdrop
         * (window.onmousedown); the shared shield of the other windows (LM.ui.shield, theme/ui-kit.js) */
        var u = window.LM && window.LM.ui;
        if (u && u.shield) { u.shield(backdrop); u.shield(modal); }
        document.body.appendChild(backdrop);
        document.body.appendChild(modal);
        show(tab);
        var wc = winCtl();
        if (wc) wc.opened();
        raf = requestAnimationFrame(tick);
    }

    /* a language change while the window is open: build it again on the same tab */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () { if (modal) open(); });

    window.LMGamepadUI = {
        open: open,
        close: close,
        isOpen: function () { return !!modal; },
        show: function (name) { if (modal) show(name); }
    };
})();
