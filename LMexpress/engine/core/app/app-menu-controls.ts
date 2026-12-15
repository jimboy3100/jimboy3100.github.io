// @ts-check
/* app-menu-controls.js — The setting controls of the menu: addOption, addOptions, addOptionTo, the hotkey
 * controls, addInputBox, addChoiceBox, addSliderBox and setLang.
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-menu.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.7 UI Builder ─── */
        addOption(id, name, text, checked) {
            $(id).append('<label><input type=\"checkbox\" id=\"' + this.escapeHTML(name) + '\" class=\"js-switch\"> ' + this.escapeHTML(text) + '</label>');
            $('#' + name).prop('checked', checked);
        },
        /* A label, or its English text when the language has none (Polish showed "undefined"). */
        _lmMenuText(key) {
            return textLanguage[key] || (typeof displayText !== 'undefined' && displayText['en'] && displayText['en'][key]) || key;
        },
        /* head: optional text key for the heading. The box keeps 'section' as its class, which
         * the probes and the modules use to find it. */
        addOptions(options, section, head) {
            if (options) {
                $('#og-options').append('<div class=\"options-box ' + this.escapeHTML(section) + '\"><h5 class=\"menu-main-color\" data-lm-key=\"' + this.escapeHTML(head || section) + '\">' + this.escapeHTML(this._lmMenuText(head || section)) + '</h5></div>');
                for (var i = 0; i < options.length; i++) {
                    var option = options[i];
                    if (defaultmapsettings.hasOwnProperty(option)) {
                        $('.' + section).append('<label data-lm-key=\"' + this.escapeHTML(option) + '\">' + this.escapeHTML(this._lmMenuText(option)) + ' <input type=\"checkbox\" class=\"js-switch\" id=\"' + this.escapeHTML(option) + '\"></label>');
                        $('#' + option).prop('checked', /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[option]);
                    }
                }
            }
        },
        /* One more switch in an options box made by addOptions (same markup). */
        addOptionTo(section, option) {
            if (!defaultmapsettings.hasOwnProperty(option)) return;
            $(section).append('<label data-lm-key=\"' + this.escapeHTML(option) + '\">' + this.escapeHTML(this._lmMenuText(option)) + ' <input type=\"checkbox\" class=\"js-switch\" id=\"' + this.escapeHTML(option) + '\"></label>');
            $('#' + option).prop('checked', /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[option]);
        },
        /* The row of the Settings tab that holds setting k (its switch label, slider box or text / choice
         * box), or null: the lookup of the "Needs: ..." tooltip */
        _lmOptionRow(k) {
            var el = document.getElementById(k + '-slider') || document.getElementById(k);
            if (!el || !$(el).closest('#og-options').length) return null;
            var it = $(el).closest('.slider-box, .input-box, label');
            return it.length ? it : null;
        },
        /* The gamepad in the Hotkeys window, above the keys: every input
         * binding is there and none is in Settings (owner's rule). Mouse buttons are bound in the
         * key fields themselves (hotkeysSetup.mouseKeys), gamepad buttons too ('PAD A', pressed on
         * the pad; LMexpress/engine/gamepad.js); gamepad support is always on. */
        buildHotkeysControls() {
            var cfg = $('#hotkeys-cfg');
            if (!cfg.length || document.getElementById('lm-hk-controls')) return;
            /* the first child is a heading, so the old row-index selectors of
             * LMexpress/utils/LanguagePackHandler.js (#hotkeys-cfg>div>div:nth-child(1)) still meet the key rows only */
            var box = $('<div id="lm-hk-controls"></div>');
            /** @param {string} key @param {string} sec */
            var head = function (key: string, sec: string) {
                return $('<h5 class="lm-hk-head menu-main-color"></h5>').attr({ 'data-i18n': key, 'data-lm-sec': sec }).text(lmT(key));
            };
            box.append(head('modules.gamepadui.title', 'lmHkGamepad'));
            /* Gamepad window: sensitivity, dead zone, triggers, vibration and a live test (the
             * buttons are bound in the key fields below; LMexpress/engine/gamepad.js loads
             * LMexpress/modules/gamepad-ui.js the first time it opens) */
            var gpRow = $('<div class="row lm-hk-ctl lm-hk-btnrow"></div>');
            $('<button type="button" id="lm-gamepad-btn" class="btn btn-sm btn-block btn-primary"></button>')
                .attr('data-i18n', 'settings.gamepadWindow').text(lmT('settings.gamepadWindow'))
                .appendTo(gpRow)
                .on('click', /** @param {Event} e */ function (e: Event) {
                    e.preventDefault();
                    if (window.LMGamepad && typeof window.LMGamepad.openWindow === 'function') window.LMGamepad.openWindow();
                    else if (window.toastr) toastr.info(lmT('game1.set.gamepadLoading'));
                });
            box.append(gpRow);
            cfg.prepend(box);
            box.after(head('pkg.hk.keyboard', 'lmHkKeyboard'));
            if (!document.getElementById('lm-hk-controls-style')) {
                var st = document.createElement('style');
                st.id = 'lm-hk-controls-style';
                /* #248: the headings as the Settings and Theme tabs' (.agario-panel h5: 12px, bold, upper case, centred,
                 * the menu's line under it), without their space below (the rows are compact) */
                st.textContent = '#hotkeys-cfg .lm-hk-head{display:block;margin:0}' +
                    '#hotkeys-cfg #lm-hk-controls{display:block;width:100%}' +
                    '#hotkeys-cfg div.row.lm-hk-btnrow{padding:8px 2%}' +
                    '#hotkeys-cfg .lm-hk-btnrow .btn{white-space:normal}' +
                    /* a key and mouse buttons in one field: smaller text, its title has it all */
                    '#hotkeys-cfg .custom-key-in{text-overflow:ellipsis}' +
                    '#hotkeys-cfg .custom-key-in[data-lm-two]{font-size:10px;padding-left:2px;padding-right:2px}';
                document.head.appendChild(st);
            }
        },
        addInputBox(id, name, holder, _callback) {
            var _i18nMap: Record<string, string> = { customBgSectorsSymbol: 'settings.customBgSectorsSymbol' };
            var _i18nKey = _i18nMap[name] || '';
            var _lbl = textLanguage[name] || (_i18nKey ? lmT(_i18nKey) : '') || name;
            var _attr = _i18nKey ? ' data-i18n="' + this.escapeHTML(_i18nKey) + '"' : '';
            $(id).append('<div class=\"input-box\"><span class=\"title-box\"' + _attr + '>' + this.escapeHTML(_lbl) + '</span><input id=\"' + this.escapeHTML(name) + '\" class=\"form-control\" ' + _lmG1a('placeholder', holder) + ' /></div>');
            /* Set the value as a property: imported settings must not be parsed as HTML. */
            $('#' + name).val(defaultmapsettings[name] == null ? '' : String(defaultmapsettings[name]));
            var app = this;
            /* sound URL boxes: every key created a new Audio and fetched the half-typed URL
             * (media errors) and saved all settings; apply when typing pauses or on leaving */
            /** @type {number | null} */
            var _lmT: number | null = null;
            /** @param {HTMLInputElement} el */
            /* #232 ARCH-01: through setSettings like a switch: the value fitted (lmSettingWrite: an old sound
             * address mapped), the player's choice under an override, the copy in ogario, settingApplied, the
             * save; the key's case there runs the box's setter (_callback) when the value changed (each box
             * has one: settings.js checks it). The text was written here unchecked, and the setter and a
             * save ran even for the same text. */
            var apply = function (el: HTMLInputElement) {
                clearTimeout(_lmT);
                _lmT = null;
                app.setSettings(name, el.value);
            };
            $('#' + name).on('input', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                var el = this;
                clearTimeout(_lmT);
                _lmT = setTimeout(function () { apply(el); }, 600);
            }).on('change', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                apply(this);
            });
            var _lmDef = lmSetting(name);
            this._lmAddInputReset(document.getElementById(name), _lmDef ? _lmDef.def : undefined, 'change');
        },
        /* The small reset button inside a text box (this addInputBox and the Theme tab's): it puts the
         * default value back into the box and fires the box's own event (change: Settings, input: Theme), so
         * the existing setter and save run as for typed text; a broken sound or image URL needs no paste.
         * The button sits in a wrapper around the input, so the box keeps its title and input order. */
        _lmAddInputReset(input, value, eventName) {
            if (!input || !(input instanceof HTMLInputElement) || !input.parentNode) return;
            if (!document.getElementById('lm-input-reset-style')) {
                var st = document.createElement('style');
                st.id = 'lm-input-reset-style';
                /* #217: the button clears the tab's scroll rail (perfect-scrollbar, 15 px at the panel's right edge,
                 * shown over the boxes while the pointer is in the panel): at right:3px a click on it hit the rail */
                st.textContent = '.lm-input-reset-wrap{position:relative;display:block}' +
                    '.lm-input-reset-wrap>input.form-control{padding-right:40px}' +
                    '.lm-input-reset{position:absolute;right:18px;top:50%;transform:translateY(-50%);padding:1px 5px;margin:0;border:0;background:none;color:inherit;opacity:.5;font-size:13px;line-height:1;cursor:pointer}' +
                    '.lm-input-reset:hover,.lm-input-reset:focus{opacity:1}';
                document.head.appendChild(st);
            }
            var def = value == null ? '' : String(value);
            var wrap = document.createElement('span');
            wrap.className = 'lm-input-reset-wrap';
            input.parentNode.insertBefore(wrap, input);
            wrap.appendChild(input);
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'lm-input-reset';
            btn.textContent = '↺';
            btn.title = lmT('settings.resetSett');
            btn.setAttribute('aria-label', btn.title);
            btn.setAttribute('data-i18n-title', 'settings.resetSett');
            btn.setAttribute('data-i18n-aria-label', 'settings.resetSett');
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                if (input.value === def) return;
                input.value = def;
                input.dispatchEvent(new Event(eventName, { bubbles: true }));
            });
            wrap.appendChild(btn);
        },
        /* A setting with a few named values as one dropdown (Mass format, Game stats position, Cell
         * physics). The select has the setting's id, so the Settings search, the presets and the profiles
         * find it as they find a slider, and a change goes through setSettings like a switch.
         * Its options and their names are the setting's menu in LM_SETTINGS_SCHEMA, its title settings.<name>.
         * The older form addChoiceBox(id, name, label, choices) of scripts (#253 RECHECK-253-01) still works: its
         * title key and its [value, text key] pairs are used as before, each value checked by the setting's model
         * (one the setting refuses is left out). It shows the player's choice (lmSettingsUserView, _lmChoiceSync),
         * not a value an override forces for a while. */
        addChoiceBox(id: string, name: LmSettingKey, oldLabel?: string, oldChoices?: [string | number, string][]) {
            var def = lmSetting(name);
            if (!def || document.getElementById(name)) return;
            /* a pair's value is kept when the setting takes it unchanged (LmSetting.exact: a numeric setting's value
             * may come as its number string, "60" as an <option> value; blank, malformed, off-range and off-step
             * values are left out, not clamped: #253 RECHECK-253-03); the first of two equal values stays, with its
             * text (RECHECK-253-04: equal values gave one option each) */
            var d = def, seen: Record<string, true> = Object.create(null) as Record<string, true>, menu: [string, string][] | null = Array.isArray(oldChoices)
                ? oldChoices.reduce(function (out: [string, string][], c) {
                    var v = Array.isArray(c) ? d.exact(c[0]) : undefined;
                    if (v !== undefined && !seen[String(v)]) { seen[String(v)] = true; out.push([String(v), String(c[1])]); }
                    return out;
                }, [])
                : def.menuEntries();
            if (!menu || !menu.length) return;
            var app = this, num = typeof def.def === 'number', label = typeof oldLabel === 'string' && oldLabel ? oldLabel : 'settings.' + name;
            var box = $('<div class="input-box lm-choice-box"></div>');
            $('<span class="title-box"></span>').attr('data-i18n', label).text(lmT(label)).appendTo(box);
            var sel = $('<select class="form-control"></select>').attr('id', name).appendTo(box);
            menu.forEach(function (c) {
                $('<option></option>').attr({ value: c[0], 'data-i18n': c[1] }).text(lmT(c[1])).appendTo(sel);
            });
            sel.val(String(def.saved()));
            sel.on('change', /** @this {HTMLSelectElement} */ function (this: HTMLSelectElement) {
                app.setSettings(name, num ? Number(this.value) : this.value);
            });
            $(id).append(box);
        },
        /* a choice's dropdown shows the player's choice: the value a save keeps (lmSettingsUserView, the
         * live value while nothing is held), not one an override forces for a while (autoplay: Classic
         * cell physics). Read only: lmSettingWrite wrote the choice's old copies already (#266 FX-SET-02) */
        _lmChoiceSync(name) {
            var sel = /** @type {HTMLSelectElement | null} used only when it is a SELECT */ ((document.getElementById(name)) as HTMLSelectElement | null);
            var def = lmSetting(name);
            if (!def || !sel || sel.tagName !== 'SELECT') return;
            var v = String(def.saved());
            if (sel.value !== v) sel.value = v;
        },
        /* addSliderBox(id, name[, callback]): the range and step are the setting's in the schema (lmSetting). The old
         * form addSliderBox(id, name, min, max, step[, callback]) still works for scripts: its min / max / step are
         * used only for a name without a range in the schema */
        addSliderBox(id: string, name: LmSettingKey, minOrCallback?: number | LmAppCallback, max?: number, step?: number | string, callback?: LmAppCallback) {
            var min: number | undefined;
            if (typeof minOrCallback === 'string') callback = minOrCallback;
            else min = minOrCallback;
            var _lmDef = lmSetting(name), _lmRule = _lmDef ? _lmDef.range : null;
            if (_lmRule) { min = _lmRule[0]; max = _lmRule[1]; step = _lmRule[2] > 0 ? _lmRule[2] : 'any'; }
            $(id).append('<div class=\"slider-box\"><div class=\"box-label\"><span class=\"value-label\" data-lm-key=\"' + this.escapeHTML(name) + '\">' + this.escapeHTML(this._lmMenuText(name)) + ': </span><span id=\"' + this.escapeHTML(name) + '-value\" class=\"value\"></span></div><input id=\"' + this.escapeHTML(name) + '-slider\" type=\"range\" min=\"' + Number(min) + '\" max=\"' + Number(max) + '\" step=\"' + (step === 'any' ? 'any' : Number(step)) + '\"></div>');
            var app = this;
            /* The slider's range is the setting's valid range: a stored or imported value outside
             * it (animation delay -10, gamepad dead zone 4) or between its steps is brought onto
             * it and saved, so the game and the slider show the same value. */
            var _lmMin = Number(min), _lmMax = Number(max), _lmCur = defaultmapsettings[name];
            if (_lmDef && Number.isFinite(_lmMin) && Number.isFinite(_lmMax) && _lmMin <= _lmMax) {
                var _lmFit = _lmDef.fit(_lmCur);
                if (_lmFit === undefined) _lmFit = _lmDef.def;
                else if (!_lmRule && typeof _lmFit === 'number') _lmFit = Math.min(_lmMax, Math.max(_lmMin, _lmFit));
                /* a repair (#232 ARCH-01 lmSettingWrite: with its copy in ogario), then saved */
                if (_lmFit !== _lmCur && lmSettingWrite(name, _lmFit, 'repair')) {
                    try { app.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (eFit) { }
                }
            }
            /* Values set as text/property: imported settings must not be parsed as HTML. */
            $('#' + name + '-value').text(defaultmapsettings[name]);
            $('#' + name + '-slider').val(defaultmapsettings[name]);
            /* dragging wrote all settings to localStorage dozens of times a second: save once
             * the slider rests (_lmSettingsSaveSoon: 400 ms) and right away on release ('change'; the
             * save takes the pending one's place) */
            $('#' + name + '-slider').on('change', function () {
                app.saveSettings(defaultmapsettings, 'ogarioSettings');
            });
            /* setSettings shows a value set any other way on this slider and runs its callback */
            if (defaultmapsettings.hasOwnProperty(name)) (app._lmSliderCb || (app._lmSliderCb = {}))[name] = callback || null;
            $('#' + name + '-slider').on('input', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                if (app._lmKnobSync) return;
                /* the schema again: a value set from a script (val() + input) may be off the steps */
                var t = parseFloat($(this).val());
                var fit = _lmDef ? _lmDef.fit(t) : (Number.isFinite(t) ? t : undefined);
                if (fit === undefined) return;
                t = /** @type {number} a slider's setting is a number */ ((fit) as number);
                if (app._lmSliderCb && Object.prototype.hasOwnProperty.call(app._lmSliderCb, name)) {
                    /* as a switch: the callback runs once there; the save waits until the slider rests */
                    var was = app._lmSliderInput;
                    app._lmSliderInput = true;
                    try { app.setSettings(name, t); } finally { app._lmSliderInput = was; }
                } else {
                    $('#' + name + '-value').text(t);
                    /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[/** @type {string} */ ((name) as string)] = t;
                    if (ogario.hasOwnProperty(name)) ogario[String(name)] = t;
                    if (callback) app[callback]();
                }
                app._lmSettingsSaveSoon();
            });
        },
        setLang() {
            /* agar.io's page texts (LMexpress/i18n.js) follow the chosen language themselves now (agario.json
             * has all of them); this copied the Polish labels over the English ones. */
        },
    });
    window._lmCore_app_menu_controls = true;
})();
