// @ts-check
/* app-theme-controls.js — the Theme tab of the settings menu (its control builders and setThemeMenu).
 * Moved unchanged from LMexpress/engine/core/settings/settings-theme.js (ARCH-A16): the settings
 * layer keeps the theme data; this file merges its members into the same Settings object.
 */
(function () {
    var Settings = window.Settings;
    window._lmMergeDescriptors(Settings, {
        /* #253 ROOT-A11-05: the one presentation refresh of a theme value's controls in the Theme tab, from its live
         * value (defaultSettings): the colour picker, the slider (its change moves the rangeslider knob) and its value
         * text, the text box or list, the switch (its change moves the Switchery). Not the player's input: the Theme
         * tab's auto-save does not count it (_lmThemeQuiet). The cursor list follows setTheme (setCustomCursor). */
        showThemeControl(k: string) {
            if (typeof $ !== 'function') return;
            var ds: LmThemeByName = defaultSettings, v = ds[k], text = v == null ? '' : String(v);
            var quiet = this._lmThemeQuiet;
            this._lmThemeQuiet = true;
            try {
                var pk = $('#theme .' + k + '-picker');
                if (pk.length && pk.colorpicker) {
                    /* #253 ROOT-A11-05: a picker not made yet (its panel not shown: data-lm-lazy) is not made for this. Its
                     * box takes the value (the picker reads it when it is made) and its colour's own setter runs, as the
                     * picker's changeColor would (setTheme does not cover all of them: setMiniMapSectorsColor) */
                    var lazy = true;
                    pk.each(function (this: HTMLElement) { if (!this.hasAttribute('data-lm-lazy')) lazy = false; });
                    if (lazy) {
                        pk.find('input').val(text);
                        var cbk = pk.data<LmThemeSetter | '' | undefined>('lmThemeCb');
                        if (cbk && typeof this[cbk] === 'function') this[cbk]();
                    } else pk.colorpicker('setValue', text);
                }
                var sl = $('#' + k + '-slider');
                if (sl.length && sl.closest('#theme').length) {
                    sl.val(text).trigger('change');
                    $('#' + k + '-value').text(text);
                }
                var box = $('#theme input[type=text]#' + k + ', #theme select#' + k);
                if (box.length) box.val(text);
                var cb = $('#theme input[type=checkbox]#' + k);
                if (cb.length) cb.prop('checked', v === true).trigger('change');
            } finally {
                this._lmThemeQuiet = quiet;
            }
        },
        /* #253 ROOT-A11-01: the one application of a set of theme values (an import, a pulled sync or a restored
         * history entry, the Theme Workshop's preview, Keep and Revert). Each value is written (how 'fit': through the
         * one theme write lmThemeWrite, a refused value is left out; 'as-is': a value its caller already checked, with
         * its ogario copy), its controls are shown (showThemeControl), a value a control's own event wrote in another
         * form (a colour picker gives its own format) is put back, and the theme is applied once (setTheme; its error
         * goes to the caller). None of it is the player's input (_lmThemeQuiet). Returns the keys written. */
        lmThemeApply(values: Record<string, unknown>, how: 'fit' | 'as-is'): string[] {
            var ds: LmThemeByName = defaultSettings, done: Record<string, unknown> = {}, keys: string[] = [];
            for (var k in values) {
                if (!Object.prototype.hasOwnProperty.call(values, k)) continue;
                var v = how === 'fit' ? lmThemeWrite(k, values[k]) : values[k];
                if (v === undefined) continue;
                if (how !== 'fit') { ds[k] = v; lmThemeMirror(k); }
                done[k] = v;
                keys.push(k);
            }
            var quiet = this._lmThemeQuiet;
            this._lmThemeQuiet = true;
            try {
                for (var i = 0; i < keys.length; i++) { try { this.showThemeControl(keys[i]!); } catch (eUi) { } }
                for (var j = 0; j < keys.length; j++) {
                    var kj = keys[j]!;
                    if (ds[kj] !== done[kj]) { ds[kj] = done[kj]; lmThemeMirror(kj); }
                }
                this.setTheme();
                if (typeof this.setFoodColor === 'function') this.setFoodColor();
            } finally {
                this._lmThemeQuiet = quiet;
            }
            return keys;
        },
        addPresetBox(id: string, name: string, options: Record<string, { readonly name: string }>, value: string, callback: LmThemeValueSetter) {
            var ds: LmThemeByName = defaultSettings;
            for (var option in $(id).append('<div class=\"preset-box\"><span class=\"title-box\">' + _lmG1e(textLanguage[name]) + '</span><div class=\"select-wrapper\"><select id=\"' + _lmG1e(name) + '\" class=\"form-control\"></select></div></div>'), options) {
                options.hasOwnProperty(option) && $('#' + name).append('<option value=\"' + _lmG1e(option) + '\">' + _lmG1e(options[option]['name']) + '</option>');
            }
            $('#' + name).val(ds[value]);
            var app = this;
            $('#' + name).on('change',  function (this: HTMLSelectElement) {
                var id = this.value;
                ds[value] = id;
                app[callback](id);
            });
        },
        _lmAddThemeColorBox(id: string, name: string, callback: LmThemeSetter | undefined, format: 'hex' | 'rgba') {
            var ds: LmThemeByName = defaultSettings;
            $(id).append('<div class=\"color-box\"><span class=\"title-box\">' + _lmG1e(textLanguage[name]) + '</span><div class=\"input-group ' + _lmG1e(name) + '-picker\"><input type=\"text\" id=\"' + _lmG1e(name) + '\" class=\"form-control\" /><span class=\"input-group-addon\"><i></i></span></div></div>');
            /* Value set as a property before the colorpicker reads it: imported theme values must not be parsed as HTML. */
            $(id + ' .' + name + '-picker input').val(ds[name] == null ? '' : String(ds[name]));
            var app = this;
            var pk = $(id + ' .' + name + '-picker');
            /* the colour's own setter, for a value shown while the picker is not made yet (showThemeControl) */
            pk.data('lmThemeCb', callback || '');
            /* #121: the colour picker of a Theme sub-panel is made when that panel is first shown
             * (application._lmLazyWidgets, as its switches and sliders), not at boot: about 85
             * pickers, each its popup markup in the page. It reads the box's value when it is made.
             * Until then the element's 'colorpicker' data is a stand-in: code that calls the plugin
             * on it ($(..).colorpicker('setValue', v): an import, the Theme workshop) makes the
             * real picker first and then runs the call on it, as before. */
            var make = function (el: Element) { $(el).removeData('colorpicker').colorpicker({ 'format': format }); };
            var A = window.application;
            if (A && typeof A._lmLazyWidgets === 'function') {
                A._lmLazyWidgets(pk.get(), 'colorpicker-' + format, make);
                pk.each(function (this: HTMLElement) {
                    if (!this.hasAttribute('data-lm-lazy')) return;
                    var el = this, stand: Record<string, (...args: unknown[]) => unknown> = {};
                    ['setValue', 'getValue', 'update', 'show', 'hide', 'enable', 'disable', 'destroy'].forEach(function (m) {
                        stand[m] = function () {
                            if ($(el).data('colorpicker') === stand) { el.removeAttribute('data-lm-lazy'); make(el); }
                            var real = $(el).data<Record<string, (...args: unknown[]) => unknown> | undefined>('colorpicker');
                            return real && real !== stand && typeof real[m] === 'function' ? real[m].apply(real, Array.prototype.slice.call(arguments)) : undefined;
                        };
                    });
                    $(el).data('colorpicker', stand);
                });
            } else pk.each(function (this: HTMLElement) { make(this); });
            pk.on('changeColor.colorpicker', /* @param {{ color: { toHex(): string, toRGB(): { r: number, g: number, b: number, a: number } } }} evt the colorpicker event (vendor plugin) */ function (evt: { color: { toHex(): string, toRGB(): { r: number, g: number, b: number, a: number } } }) {
                var val: string;
                if (format === 'rgba') {
                    var color = evt.color.toRGB();
                    val = 'rgba(' + color['r'] + ',' + color['g'] + ',' + color['b'] + ',' + color['a'] + ')';
                } else {
                    val = evt.color.toHex();
                }
                /* the one theme write (lmThemeWrite), with its ogario copy */
                if (lmThemeWrite(name, val) === undefined) return;
                if (callback) app[callback]();
            });
        },
        addColorBox(id: string, name: string, callback?: LmThemeSetter) {
            this._lmAddThemeColorBox(id, name, callback, 'hex');
        },
        addRgbaColorBox(id: string, name: string, callback?: LmThemeSetter) {
            this._lmAddThemeColorBox(id, name, callback, 'rgba');
        },
        /* HEX colour fields (owner order 2026-12-15; the setting hexColorFields, off by default): a text field
         * under the selected-colour bar of every in-game colour picker (the popup of the vendor
         * bootstrap-colorpicker: the Theme colour boxes, among them the own-cell ring colours mbRingColorP1..P6,
         * the profile colour; not the shop's custom skin border, which has its own field, data-lm-own-hex). One owner for all of them: the pickers' own
         * showPicker / changeColor events on the document (setThemeMenu). Off, no field is made and one made
         * before goes (setSettings, and the next time its picker opens). A value is applied through the
         * picker's setValue, so the box's own changeColor handler saves it as a drag does.
         * The value of a field: #RGB, #RRGGBB or (a picker with alpha) #RRGGBBAA, the # optional; the
         * colour as the picker takes it ('#rrggbb' or 'rgba(r,g,b,a)'), null when it is not valid. */
        _lmHexParse(text: string, alpha: boolean): string | null {
            var m = /^\s*#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})\s*$/i.exec(text == null ? '' : String(text));
            if (!m) return null;
            var h = m[1]!.toLowerCase();
            if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
            if (h.length === 6) return '#' + h;
            if (!alpha) return null;
            var n = function (i: number) { return parseInt(h.slice(i, i + 2), 16); };
            return 'rgba(' + n(0) + ',' + n(2) + ',' + n(4) + ',' + Math.round(n(6) / 255 * 100) / 100 + ')';
        },
        /* the text of a picker's colour: #RRGGBB, with AA after it when the picker has alpha and the colour is not opaque */
        _lmHexOf(color: LmColorpickerColor, alpha: boolean): string {
            var c = color.toRGB();
            var two = function (v: number) { return ('0' + Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16)).slice(-2); };
            var a = Number(c.a);
            return ('#' + two(c.r) + two(c.g) + two(c.b) + (alpha && a >= 0 && a < 1 ? two(a * 255) : '')).toUpperCase();
        },
        _lmHexFieldsOn(): boolean {
            return typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings && defaultmapsettings.hexColorFields === true;
        },
        /* a field marked valid or not (its border and aria-invalid) */
        _lmHexMark(field: HTMLInputElement, ok: boolean) {
            field.classList.toggle('lm-cp-hex-bad', !ok);
            if (ok) field.removeAttribute('aria-invalid'); else field.setAttribute('aria-invalid', 'true');
            field.style.borderColor = ok ? '#888' : '#e5484d';
        },
        /* the picker's colour into its field */
        _lmHexShow(field: HTMLInputElement, cp: LmColorpickerInst) {
            if (!cp.color) return;
            field.value = this._lmHexOf(cp.color, field.getAttribute('data-lm-alpha') === '1');
            this._lmHexMark(field, true);
        },
        /* the field's value into the picker (Enter, or leaving a changed field); an invalid value is marked and not applied */
        _lmHexApply(field: HTMLInputElement, cp: LmColorpickerInst): boolean {
            var v = this._lmHexParse(field.value, field.getAttribute('data-lm-alpha') === '1');
            if (v === null || typeof cp.setValue !== 'function') { this._lmHexMark(field, false); return false; }
            cp.setValue(v);
            this._lmHexShow(field, cp);
            return true;
        },
        /* the field of a picker's popup, made under its selected-colour bar */
        _lmHexFieldAdd(cp: LmColorpickerInst, box: HTMLElement): HTMLInputElement {
            var app = this;
            var alpha = box.classList.contains('colorpicker-with-alpha');
            var f = document.createElement('input');
            f.type = 'text';
            f.className = 'lm-cp-hex';
            f.maxLength = alpha ? 10 : 8;
            f.placeholder = alpha ? '#RRGGBBAA' : '#RRGGBB'; /* i18n-ok: the format itself */
            f.setAttribute('data-lm-alpha', alpha ? '1' : '0');
            f.setAttribute('aria-label', lmT('settings.hexColorField'));
            f.setAttribute('data-i18n-aria-label', 'settings.hexColorField');
            f.setAttribute('autocomplete', 'off');
            f.setAttribute('autocapitalize', 'off');
            f.setAttribute('spellcheck', 'false');
            f.setAttribute('enterkeyhint', 'done');
            var s = f.style;
            s.display = 'block'; s.clear = 'both'; s.boxSizing = 'border-box'; s.width = '100%'; s.height = '26px';
            s.marginTop = '5px'; s.padding = '1px 4px'; s.font = '16px monospace'; s.color = '#111'; s.background = '#fff';
            s.border = '1px solid #888'; s.borderRadius = '3px';
            /* a press in the field reaches neither the picker (it keeps the focus where it is and drags) nor the
             * document (it closes the picker): the field takes the focus and the keyboard, by mouse and by touch */
            var keep = function (e: Event) { e.stopPropagation(); };
            f.addEventListener('mousedown', keep);
            f.addEventListener('touchstart', keep, { passive: true });
            f.addEventListener('input', function () { app._lmHexMark(f, f.value.trim() === '' || app._lmHexParse(f.value, alpha) !== null); });
            f.addEventListener('change', function () { app._lmHexApply(f, cp); });
            f.addEventListener('keydown', function (e: KeyboardEvent) {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                e.stopPropagation();
                app._lmHexApply(f, cp);
            });
            /* the box's text input had the focus: the picker closed as it left; it stays open for the field */
            f.addEventListener('focus', function () {
                if (box.classList.contains('colorpicker-hidden') && typeof cp.show === 'function') cp.show();
            });
            /* leaving the field for a place outside the picker and its box (Tab) closes the picker, as a click outside does */
            f.addEventListener('blur', function (e: FocusEvent) {
                var to = e.relatedTarget instanceof Node ? e.relatedTarget : null, el = cp.element && cp.element[0];
                if (to && !box.contains(to) && !(el && el.contains(to)) && box.classList.contains('colorpicker-visible') && typeof cp.hide === 'function') cp.hide();
            });
            var bar = box.querySelector('.colorpicker-color');
            box.insertBefore(f, bar ? bar.nextSibling : null);
            return f;
        },
        /* a picker's showPicker or changeColor: its field made (opening, setting on) and following the
         * picker, or removed (setting off) */
        _lmHexFieldEvent(type: string, el: Element | null) {
            if (!el) return;
            var cp = $(el).data<LmColorpickerInst | undefined>('colorpicker');
            var box = cp && cp.picker ? cp.picker[0] : undefined;
            if (!cp || !box) return;
            var field = box.querySelector<HTMLInputElement>('input.lm-cp-hex');
            /* a picker with a HEX field of its own (the shop's skin border, data-lm-own-hex, #271) never gets a second one */
            if (!this._lmHexFieldsOn() || el.closest('[data-lm-own-hex]')) { if (field && field.parentNode) field.parentNode.removeChild(field); return; }
            if (!field) {
                if (type !== 'showPicker') return;
                field = this._lmHexFieldAdd(cp, box);
            }
            this._lmHexShow(field, cp);
        },
        /* the setting changed (setSettings): off, every field goes at once; on, an open picker gets one now */
        _lmHexFieldsApply() {
            var app = this;
            if (!this._lmHexFieldsOn()) {
                Array.prototype.forEach.call(document.querySelectorAll('input.lm-cp-hex'), function (f: HTMLInputElement) { if (f.parentNode) f.parentNode.removeChild(f); });
                return;
            }
            Array.prototype.forEach.call(document.querySelectorAll('.colorpicker-element'), function (el: HTMLElement) {
                var cp = $(el).data<LmColorpickerInst | undefined>('colorpicker');
                var box = cp && cp.picker ? cp.picker[0] : undefined;
                if (box && box.classList.contains('colorpicker-visible')) app._lmHexFieldEvent('showPicker', el);
            });
        },
        addSliderBox(id: string, name: string, min: number, max: number, step: number | string, callback?: LmThemeSetter) {
            var ds: LmThemeByName = defaultSettings;
            /* the range and step come from the theme schema, not from the call; a call may only
             * narrow the range (hudScale: its top for the screen), and gives the step of a setting
             * that takes any value in its range */
            var _lmRule = Object.prototype.hasOwnProperty.call(LM_THEME_SCHEMA, name) && Array.isArray(LM_THEME_SCHEMA[name]) ?  ((LM_THEME_SCHEMA[name]) as readonly [number, number, number]) : null; /* an array rule: [min, max, step] */
            if (_lmRule) {
                var _lmLo = Number(min), _lmTop = Number(max), _lmStep = Number(step);
                min = Number.isFinite(_lmLo) && _lmLo > _lmRule[0] && _lmLo <= _lmRule[1] ? _lmLo : _lmRule[0];
                max = Number.isFinite(_lmTop) && _lmTop >= min && _lmTop < _lmRule[1] ? _lmTop : _lmRule[1];
                step = _lmRule[2] > 0 ? _lmRule[2] : (_lmStep > 0 ? _lmStep : 'any');
            }
            // $(id).append('<div class=\"slider-box\"><div class=\"box-label\"><span class=\"value-label\">' + textLanguage[name] + ': </span><span id=\"' + name + '-value\" class=\"value\">' + defaultSettings[name] + '</span></div><input id=\"' + name + '-slider\" type=\"range\" min=\"' + min + '\" max=\"' + max + '\" step=\"' + step + '\" value=\"' + defaultSettings[name] + '\"></div>');
            $(id).append(`<div class="slider-box">
                              <div class="box-label">
                                  <span class="value-label">
                                      ${_lmG1e(textLanguage[name])}
                                  </span>
                                  <span id="${_lmG1e(name)}-value" class="value"></span>
                              </div>
                              <input id="${_lmG1e(name)}-slider" type="range" min="${Number(min)}" max="${Number(max)}" step="${step === 'any' ? 'any' : Number(step)}">
                          </div>
                          `);
            /* Values set as text/property: imported theme values must not be parsed as HTML. */
            $('#' + name + '-value').text(ds[name]);
            $('#' + name + '-slider').val(ds[name]);
            var app = this;
            $('#' + name + '-slider').on('input',  function (this: HTMLInputElement) {
                /* the one theme write (lmThemeWrite): fitted again, as a value set from a script (val() + input)
                 * may be off the steps, with its ogario copy */
                var t = parseFloat($(this).val());
                var fit = lmThemeWrite(name, Number.isFinite(t) ? t : undefined);
                if (fit === undefined) return;
                $('#' + name + '-value').text(String(fit));
                if (callback) app[callback]();
            });
        },
        /* A theme switch (a boolean theme setting), like the Settings switches; the Theme tab saves it
         * shortly after a change (its input / change handler) */
        addThemeCheckBox(id: string, name: string, callback?: LmThemeSetter) {
            var ds: LmThemeByName = defaultSettings;
            $(id).append('<label class="lm-theme-switch" style="float:left;padding:6px 0;"><span class="lm-theme-switch-name">' + _lmG1e(this._lmThemeText(name)) + '</span> <input type="checkbox" class="js-switch" id="' + _lmG1e(name) + '"></label>');
            $('#' + name).prop('checked', ds[name] === true);
            var app = this;
            $('#' + name).on('change',  function (this: HTMLInputElement) {
                if (ds[name] === this.checked || lmThemeWrite(name, this.checked) === undefined) return;
                if (callback) app[callback]();
            });
        },
        /* a theme label, or its English text when the language has none */
        _lmThemeText(name: string): string {
            return textLanguage[name] || (typeof displayText !== 'undefined' && displayText['en'] && displayText['en'][name]) || name;
        },
        /* the placeholder's text key */
        addInputBox(id: string, name: string, holder: string, callback: LmThemeSetter) {
            var ds: LmThemeByName = defaultSettings;
            $(id).append('<div class=\"input-box\"><span class=\"title-box\">' + _lmG1e(textLanguage[name]) + '</span><input id=\"' + _lmG1e(name) + '\" class=\"form-control\" ' + _lmG1a('placeholder', holder) + ' /></div>');
            /* Set the value as a property: imported settings must not be parsed as HTML. */
            $('#' + name).val(ds[name] == null ? '' : String(ds[name]));
            var app = this;
            $('#' + name).on('input',  function (this: HTMLInputElement) {
                /* the one theme write (lmThemeWrite): a value the setting refuses changes nothing */
                if (lmThemeWrite(name, this.value) === undefined) return;
                app[callback]();
            });
            /* the reset button to the theme default (the Settings tab's helper; its input event runs the
             * setter above and the Theme tab's save) */
            var menuApp = window.application;
            if (menuApp && typeof menuApp._lmAddInputReset === 'function') menuApp._lmAddInputReset(document.getElementById(name), (LM_THEME_DEFAULTS as LmThemeByName)[name], 'input');
        },
        addCursorBox(id: string, url: string) {
            if (url === defaultSettings.customCursor) {
                $(id).append('<div class=\"cursor-box\"><a href=\"#\" class=\"active\"><img src=\"' + _lmG1e(url) + '\"></a></div>');
            } else {
                $(id).append('<div class=\"cursor-box\"><a href=\"#\"><img src=\"' + _lmG1e(url) + '\"></a></div>');
            }
        },
        addFontBox(id: string, name: string, callback?: LmThemeSetter) {
            var ds: LmThemeByName = defaultSettings;
            $(id).append('<div class=\"font-box\"><span class=\"title-box\">' + _lmG1e(textLanguage[name]) + '</span><div class=\"select-wrapper\"><select id=\"' + _lmG1e(name) + '\" class=\"form-control\"></select></div></div>');
            /* the choices of LM_THEME_FONTS (theme-presets.js): each family, and its bold when it has one */
            var opts = '';
            LM_THEME_FONTS.forEach(function (f) {
                opts += '<option value=\"' + _lmG1e(f.key) + '\">' + _lmG1e(f.label) + '</option>';
                if (f.bold) opts += '<option value=\"' + _lmG1e(f.key + '-bold') + '\">' + _lmG1e(f.label + ' Bold') + '</option>'; /* i18n-ok: font names */
            });
            $('#' + name).append(opts);
            $('#' + name).val(ds[name]);
            var app = this;
            /* the preview starts with the first use of a font select (pointer over it, a tap, keyboard focus),
             * so the fonts it shows are not loaded at startup */
            $('#' + name).one('mouseenter pointerdown focusin', function () { app._lmFontSelectPreview(); });
            $('#' + name).on('change',  function (this: HTMLSelectElement) {
                var appi = this.value;
                app.setFont(name, appi);
                if (callback) app[callback]();
            });
        },
        /* Font select preview: each option of every font select is shown in its own family and weight (the
         * native select keeps its keyboard use and its accessible names; a phone's own picker may show them
         * in its font). Once, on the first use of a font select: the lazily loaded fonts are loaded then. */
        _lmFontSelectPreview() {
            if (this._lmFontPreview) return;
            this._lmFontPreview = true;
            var app = this;
            LM_THEME_FONTS.forEach(function (f) { app._lmThemeFontLoad(f); });
            $('.font-box select option').each(function (this: HTMLOptionElement) {
                this.style.fontFamily = app._lmThemeFont(this.value).family + ', sans-serif';
                this.style.fontWeight = String(app.setFontWeight(this.value));
            });
        },
        setThemeMenu() {
            //var t = this;
            $('#theme').append('<ul class=\"submenu-tabs\"><li class=\"theme-main-tab active\"><a href=\"#theme-main\" class=\"active ogicon-paint-format\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['basicTheming']) +
                '\"></a></li><li class=\"theme-menu-tab\"><a href=\"#theme-menu\" class=\"ogicon-menu\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['menuTheming']) +
                //
                //'\"></a></li><li class=\"theme-menu-tab\"><a href=\"#theme-menu\" class=\"ogicon-trophy\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.menuTheming +
                //
                '\"></a></li><li class=\"theme-hud-tab\"><a href=\"#theme-hud\" class=\"ogicon-display\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['hudTheming']) +
                '\"></a></li><li class=\"theme-chat-tab\"><a href=\"#theme-chat\" class=\"ogicon-bubbles\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['chatTheming']) +
                '\"></a></li><li class=\"theme-minimap-tab\"><a href=\"#theme-minimap\" class=\"ogicon-location2\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['miniMapTheming']) +
                '\"></a></li><li class=\"theme-images-tab\"><a href=\"#theme-images\" class=\"ogicon-compass\" data-toggle=\"tab-tooltip\" title=\"' + _lmG1e(textLanguage['imagesTheming']) +
                '\"></a></li></ul><div id=\"theme-main\" class=\"submenu-panel\"></div><div id=\"theme-menu\" class=\"submenu-panel\"></div><div id=\"theme-hud\" class=\"submenu-panel\"></div><div id=\"theme-chat\" class=\"submenu-panel\"></div><div id=\"theme-minimap\" class=\"submenu-panel\"></div><div id=\"theme-images\" class=\"submenu-panel\"></div>');
            /* the Theme search (the shared list search, application._lmListSearch): typing looks in all six parts
             * (shown together, lm-ts-all, ogario.v3.css), a part's name shows all its rows; clearing it or a part tab
             * shows the chosen part again. quiet: its typing is no theme change (the auto-save below) */
            var appl = window.application;
            if (appl && typeof appl._lmListSearch === 'function') {
                var themeEl = document.getElementById('theme');
                var partTitle = function (sec: HTMLElement): string {
                    var a = $('#theme > .submenu-tabs a[href="#' + sec.id + '"]');
                    return a.attr('data-original-title') || a.attr('title') || '';
                };
                var ts = appl._lmListSearch({
                    id: 'lm-theme-search', emptyId: 'lm-ts-empty', placeholder: 'settings.searchThemes', abovePanel: true, quiet: true,
                    sections: function () { return $('#theme > .submenu-panel').get(); },
                    items: function (sec) { return $(sec).children().get(); },
                    head: partTitle,
                    before: function (q) { if (themeEl) themeEl.classList.toggle('lm-ts-all', !!q); return 0; },
                    after: function () {
                        $('#theme > .submenu-panel').each(function (this: HTMLElement) {
                            if (this.getClientRects().length) { try { appl._lmPanelWidgets(this); } catch (eW) { } }
                        });
                        try { $('#theme .submenu-panel').perfectScrollbar('update'); } catch (eP) { }
                    }
                });
                $('#theme > .submenu-tabs').after(ts.box, ts.empty).on('click', 'a', function () { ts.reset(); });
            }
            /* the shipped game and menu presets are in the Theme workshop (ogario/modules/themeworkshop.js),
             * whose button goes at the top of this part */
            this.addColorBox('#theme-main', 'bgColor', 'setBgColor');
            this.addColorBox('#theme-main', 'bordersColor');
            this.addColorBox('#theme-main', 'borderGlowColor');
            this.addColorBox('#theme-main', 'gridColor');
            this.addColorBox('#theme-main', 'sectorsColor');
            this.addColorBox('#theme-main', 'namesColor');
            this.addColorBox('#theme-main', 'namesStrokeColor');
            this.addColorBox('#theme-main', 'massColor');
            this.addColorBox('#theme-main', 'massStrokeColor');
            this.addColorBox('#theme-main', 'virusColor');
            this.addColorBox('#theme-main', 'virusStrokeColor');
            this.addColorBox('#theme-main', 'mVirusColor');
            this.addColorBox('#theme-main', 'mVirusStrokeColor');
            this.addColorBox('#theme-main', 'virusHarmlessColor');
            this.addColorBox('#theme-main', 'virusGlowColor');
            this.addColorBox('#theme-main', 'foodColor', 'setFoodColor');
            this.addColorBox('#theme-main', 'teammatesIndColor', 'setIndicatorColor');
            /* the multibox player colours P1..P6 (lmMbSlotColor) */
            for (var _lmMbC = 1; _lmMbC <= 6; _lmMbC++) this.addColorBox('#theme-main', 'mbRingColorP' + _lmMbC);
            this.addColorBox('#theme-main', 'cursorTrackingColor');
            this.addColorBox('#theme-main', 'splitRangeColor');
            /* #236: the x8 class (it can triple-split you) before the x4 one, equal size after "bigger" */
            this.addColorBox('#theme-main', 'enemyBTSTEColor');
            this.addColorBox('#theme-main', 'enemyBSTEDColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemyBSTEColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemyBColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemyEqualColor');
            this.addColorBox('#theme-main', 'enemySColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemySSTEColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemySSTEDColor'); //Sonia2
            this.addColorBox('#theme-main', 'safeAreaColor');
            this.addColorBox('#theme-main', 'dangerAreaColor');
            this.addColorBox('#theme-main', 'ghostCellsColor');
            this.addFontBox('#theme-main', 'namesFont');
            this.addFontBox('#theme-main', 'massFont');
            this.addFontBox('#theme-main', 'sectorsFont');
            this.addSliderBox('#theme-main', 'sectorsX', 2, 10, 1, 'setSectorsCount');
            this.addSliderBox('#theme-main', 'sectorsY', 2, 10, 1, 'setSectorsCount');
            this.addSliderBox('#theme-main', 'sectorsFontSize', 200, 2000, 10);
            this.addSliderBox('#theme-main', 'namesScale', 0.5, 2, 0.1);
            this.addSliderBox('#theme-main', 'massScale', 1, 5, 1);
            this.addSliderBox('#theme-main', 'virMassScale', 1, 5, 1);
            this.addSliderBox('#theme-main', 'strokeScale', 1, 4, 0.1);
            this.addSliderBox('#theme-main', 'foodSize', 1, 50, 1, 'setFoodColor');
            this.addSliderBox('#theme-main', 'virusSpikesRatio', 0.03, 0.8, 0.01);
            this.addSliderBox('#theme-main', 'virusSpikesSize', 1, 60, 1);
            this.addSliderBox('#theme-main', 'gameBrightness', 50, 150, 5, 'setGameFilter');
            this.addSliderBox('#theme-main', 'gameSaturation', 0, 200, 5, 'setGameFilter');
            this.addSliderBox('#theme-main', 'cellBrightness', -100, 100, 5);
            this.addSliderBox('#theme-main', 'cellSaturation', -100, 100, 5);
            this.addSliderBox('#theme-main', 'virusStrokeSize', 2, 40, 1);
            this.addSliderBox('#theme-main', 'bordersWidth', 2, 200, 2);
            this.addSliderBox('#theme-main', 'borderGlowSize', 0, 40, 1);
            this.addSliderBox('#theme-main', 'virusGlowSize', 0, 40, 1);
            this.addSliderBox('#theme-main', 'cursorTrackingSize', 2, 20, 1);
            this.addSliderBox('#theme-main', 'mbRingWidth', 2, 20, 1);
            this.addSliderBox('#theme-main', 'rainbowMapBordersSpeed', 0.2, 5, 0.2);
            this.addSliderBox('#theme-main', 'sectorsWidth', 2, 200, 2);
            this.addSliderBox('#theme-main', 'cellsAlpha', 0.01, 1, 0.01);
            this.addSliderBox('#theme-main', 'skinsAlpha', 0.01, 1, 0.01);
            this.addSliderBox('#theme-main', 'virusAlpha', 0, 1, 0.01);
            this.addSliderBox('#theme-main', 'textAlpha', 0.1, 1, 0.01);
            this.addSliderBox('#theme-main', 'ghostCellsAlpha', 0.01, 1, 0.01);
            this.addPresetBox('#theme-main', 'indicators', indicatorMenus, 'indicators', 'changeIndicators');
            this.addSliderBox('#theme-menu', 'menuOpacity', 0.1, 1, 0.01, 'setMenuOpacity');
            this.addSliderBox('#theme-menu', 'menuBlur', 0, 8, 0.5, 'setMenuBlur');
            this.addColorBox('#theme-menu', 'menuMainColor', 'setMenuMainColor');
            this.addColorBox('#theme-menu', 'menuBtnTextColor', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'menuPanelColor', 'setMenuPanelColor');
            this.addColorBox('#theme-menu', 'menuPanelColor2', 'setMenuPanelColor');
            this.addColorBox('#theme-menu', 'menuTextColor', 'setMenuTextColor');
            this.addColorBox('#theme-menu', 'menuTextColor2', 'setMenuTextColor');
            this.addColorBox('#theme-menu', 'btn1Color', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn1Color2', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn2Color', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn2Color2', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn3Color', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn3Color2', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn4Color', 'setMenuButtons');
            this.addColorBox('#theme-menu', 'btn4Color2', 'setMenuButtons');
            this.addInputBox('#theme-menu', 'menuBg', 'game1.ph.imageUrl', 'setMenuBg');
            this.addColorBox('#theme-hud', 'hudMainColor', 'setHudColors');
            this.addRgbaColorBox('#theme-hud', 'hudColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'hudTextColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'statsHudColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'timeHudColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'top5MassColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'lbMeColor', 'setHudColors');
            this.addColorBox('#theme-hud', 'lbTeammateColor2', 'setHudColors');
            this.addFontBox('#theme-hud', 'hudFont', 'setHudFont');
            var hudScaleLimit = _lmHudScaleLimit();
            /* from 0.3 like the phone's two-finger HUD zoom and the theme schema: from 0.5 a pinched
             * 0.3 showed the thumb at 0.5 next to the label 0.3 */
            this.addSliderBox('#theme-hud', 'hudScale', 0.3, hudScaleLimit, 0.01, 'setHudScale');
            this.addSliderBox('#theme-hud', 'hudTransparency', 0.3, 1, 0.01, 'setHudTransparency');
            /* HUD text size next to the HUD scale it multiplies: a gameplay setting (its key and
             * storage stay, ogario/modules/accessibility.js applies it), so the gameplay slider */
            if (window.application && typeof window.application.addSliderBox === 'function') window.application.addSliderBox('#theme-hud', 'a11yHudTextScale');
            this.addThemeCheckBox('#theme-hud', 'hudRoundedCorners', 'setHudCorners');
            this.addRgbaColorBox('#theme-chat', 'messageColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'messageTextColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'messageTimeColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'messageNickColor', 'setChatColors');
            this.addRgbaColorBox('#theme-chat', 'commandsColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'commandsTextColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'commandsTimeColor', 'setChatColors');
            this.addColorBox('#theme-chat', 'commandsNickColor', 'setChatColors');
            this.addRgbaColorBox('#theme-chat', 'chatBoxColor', 'setChatColors');
            this.addSliderBox('#theme-chat', 'chatScale', 1, 2, 0.01, 'setChatScale');
            this.addSliderBox('#theme-chat', 'chatTextScale', 0.6, 2, 0.01, 'setChatScale');
            this.addColorBox('#theme-minimap', 'miniMapSectorsColor', 'setMiniMapSectorsColor');
            this.addColorBox('#theme-minimap', 'miniMapSectorColor');
            this.addColorBox('#theme-minimap', 'miniMapNickColor');
            this.addColorBox('#theme-minimap', 'miniMapNickStrokeColor');
            this.addColorBox('#theme-minimap', 'miniMapMyCellColor');
            this.addColorBox('#theme-minimap', 'miniMapMyCellStrokeColor');
            this.addColorBox('#theme-minimap', 'miniMapTeammatesColor');
            this.addColorBox('#theme-minimap', 'miniMapDeathLocationColor');
            this.addColorBox('#theme-minimap', 'miniMapGuidesColor');
            this.addColorBox('#theme-minimap', 'miniMapGhostCellsColor');
            this.addFontBox('#theme-minimap', 'miniMapFont', 'setMiniMapFont');
            this.addFontBox('#theme-minimap', 'miniMapNickFont');
            this.addSliderBox('#theme-minimap', 'miniMapWidth', 120, 400, 2, 'setMiniMapWidth');
            this.addSliderBox('#theme-minimap', 'miniMapSectorsOpacity', 0, 1, 0.01, 'setMiniMapSectorsOpacity');
            this.addSliderBox('#theme-minimap', 'miniMapNickSize', 8, 16, 1);
            this.addSliderBox('#theme-minimap', 'miniMapNickStrokeSize', 0, 6, 1);
            this.addSliderBox('#theme-minimap', 'miniMapMyCellSize', 4, 10, 0.5);
            this.addSliderBox('#theme-minimap', 'miniMapMyCellStrokeSize', 0, 10, 1);
            this.addSliderBox('#theme-minimap', 'miniMapTeammatesSize', 4, 10, 0.5);
            this.addSliderBox('#theme-minimap', 'miniMapGhostCellsAlpha', 0.01, 1, 0.01);
            this.addInputBox('#theme-images', 'customBackground', 'game1.ph.imageUrl', 'setCustomBackground');
            this.addInputBox('#theme-images', 'customMapLogo', 'game1.ph.imageUrl', 'setCustomBackground');
            this.addSliderBox('#theme-images', 'backgroundAlpha', 0, 1, 0.01);
            this.addPresetBox('#theme-images', 'graphics', graphicMenus, 'graphics', 'changeGraphics');
            this.addInputBox('#theme-images', 'customCursor', 'game1.ph.cursorUrl', 'setCustomCursor');
            /*this.addInputBox('.facebook-panel', 'FacebookIDs', `e.g. 123456789012345:John K,543210987654321:Jimbo`, `setFBIDs`);*/
            for (var e = 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_', i = 0; i < 42; i++) i < 9 ? this.addCursorBox('#theme-images', e + '0' + (i + 1) + '.cur') : this.addCursorBox('#theme-images', e + '' + (i + 1) + '.cur');
            $(document).on('click', '#theme-images .cursor-box a',  function (this: HTMLElement, e: Event) {
                e.preventDefault();
                var i = $('img', this).attr('src');
                defaultSettings.customCursor = i;
                Settings.setCustomCursor();
                /* a change event, so the Theme tab saves it like its other controls (a cursor
                 * picked here was lost on reload unless Save was pressed) */
                $('#customCursor').val(i).trigger('change');
                $('#theme-images .cursor-box a').removeClass('active');
                $(this).addClass('active');
            });
            /* HEX colour fields: every in-game colour picker (made now or later), by its own events */
            $(document).on('showPicker.lmHexField changeColor.lmHexField', function (e: LmJqEvent) {
                Settings._lmHexFieldEvent(e.type, e.target instanceof Element ? e.target : null);
            });
            /* Theme changes are saved shortly after the player changes a colour, slider or
             * option in this tab (as the Settings tab saves on every change), so the tab has no
             * Save button. Only user input here triggers it, so values that other code changes
             * for itself are never written. */
            var _lmThemeSaveT: number | null = null;
            /* a full or blocked storage: the change is in effect but not kept, the player is told
             * once until a save works again (as the Settings tab's save) */
            var _lmThemeUnsaved = false;
            var _lmThemeAutoSave = function () {
                try {
                    Settings.saveThemeSettings();
                    _lmThemeUnsaved = false;
                } catch (eS) {
                    if (!_lmThemeUnsaved) { try { if (window.toastr) toastr.warning(lmT(Settings._lmThemeReadBlocked ? 'game1.storage.themePaused' : 'modules.smalltools.storageFull')); } catch (eW) { } }
                    _lmThemeUnsaved = true;
                }
            };
            /* the auto-save, 600 ms after the last change (also a refused Restore theme's, restoreThemeSettings) */
            Settings._lmThemeSaveSoon = function () {
                clearTimeout(((_lmThemeSaveT) as number)); /* clearTimeout(null) does nothing */
                _lmThemeSaveT = setTimeout(function () { _lmThemeSaveT = null; _lmThemeAutoSave(); }, 600);
            };
            $(document).on('changeColor.colorpicker input change', '#theme input, #theme select, #theme .input-group', function () {
                /* the Theme workshop setting the controls for a preview or its Revert is not input */
                if (Settings._lmThemeQuiet) return;
                if (Settings._lmThemeSaveSoon) Settings._lmThemeSaveSoon();
            });
            /* a pending auto-save is dropped (restoreThemeSettings); true: one was waiting */
            Settings._lmThemeSaveCancel = function () {
                var was = _lmThemeSaveT != null;
                clearTimeout(((_lmThemeSaveT) as number)); /* clearTimeout(null) does nothing */
                _lmThemeSaveT = null;
                return was;
            };
            /* a pending auto-save is done now (the Theme workshop, before a preview changes the controls) */
            Settings.lmFlushThemeSave = function () {
                if (!_lmThemeSaveT) return;
                clearTimeout(_lmThemeSaveT);
                _lmThemeSaveT = null;
                _lmThemeAutoSave();
            };
            /* leaving or reloading the page before the wait is over: the change is saved now, as the
             * Settings tab's pending save and the Hotkeys window do (it was lost) */
            window.addEventListener('pagehide', function () {
                if (_lmThemeSaveT == null || typeof Settings.lmFlushThemeSave !== 'function') return;
                /* #264: this stages a new section after the store's earlier pagehide flush. */
                try { Settings.lmFlushThemeSave(); }
                finally { if (window.lmStore) window.lmStore.flush(); }
            });
            $('#theme').append('<div class=\"restore-settings\"><a href=\"#\" id=\"lm-restore-theme\">' + _lmG1e(textLanguage['restoreThemeSettings']) + '</a></div>'),
                $(document).on('click', '#theme .restore-settings a',  function (e: Event) {
                    e.preventDefault();
                    /* one click wiped the whole theme and reloaded: ask first */
                    if (!window.confirm(lmT('game1.theme.resetAsk'))) return;
                    /* (a pending auto-save is dropped there) */
                    Settings.restoreThemeSettings();
                }), $('.skin').colorpicker({
                    'format': 'hex',
                    'input': '#color'
                });
        },
    });
    window._lmCore_app_theme_controls = true;
})();
