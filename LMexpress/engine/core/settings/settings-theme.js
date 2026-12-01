// @ts-check
/* settings-theme.js — Settings object (theme load/save/apply CSS builders).
 * Extracted from LMexpress/engine/ogario.v4.js (L25295-L26105).
 */
(function () {
    /* an empty object until world-state.js fills it */
    var LM = window.legendmod = /** @type {LmConnection} */ (window.legendmod || {});
    var application = window.application;
    /* the theme Settings object: its members are added at run time (_lmMergeDescriptors below, other files) */
    var Settings = window.Settings = /** @type {Record<string, any>} */ (window.Settings || {});
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(Settings, {
        menuMainColorCSS: null,
        menuPanelColorCSS: null,
        menuTextlColorCSS: null,
        menuButtonsCSS: null,
        hudCSS: null,
        chatCSS: null,
        chatScaleCSS: null,
        cursorCSS: null,
        loadThemeSettings() {
            let storage =
                readLocalStorageJSON(
                    'ogarioThemeSettings',
                    null
                );

            if (
                storage !== null &&
                (
                    typeof storage !== 'object' ||
                    Array.isArray(storage)
                )
            ) {
                storage = null;
            }
            /* the old Chat Position: a corner other than bottom left goes once into the HUD layout */
            if (storage && lmHudAdoptOld(storage, true)) {
                try { window.localStorage.setItem('ogarioThemeSettings', JSON.stringify(storage)); } catch (eCp) { }
            }
            for (const setup in defaultSettings) {
                if (defaultSettings.hasOwnProperty(setup)) {
                    if (storage && Object.prototype.hasOwnProperty.call(storage, setup)) {
                        /* a stored (e.g. imported) value that does not fit its setting keeps the
                         * default; a number is put on its slider's range and step, a colour must be
                         * a plain colour value (LM_THEME_SCHEMA; a NaN size or a "12" string broke
                         * the layout maths) */
                        var _lmThemeLoaded = lmThemeValue(setup, storage[setup]);
                        if (_lmThemeLoaded !== undefined) defaultSettings[setup] = _lmThemeLoaded;
                    }
                    if (ogario.hasOwnProperty(setup)) {
                        ogario[setup] = defaultSettings[setup];
                    }
                }
            }
            /* the Tools tab button Rounded / Square HUD (localStorage MAINBTBtn, "true" = rounded) became
             * Theme > HUD "Rounded corners": the choice comes along once (a square one too, rounded is the
             * default now), then the old key goes (saved first: a full storage keeps both as they were) */
            var _lmOldCorners = null;
            try { _lmOldCorners = window.localStorage.getItem('MAINBTBtn'); } catch (eOc) { }
            if (_lmOldCorners !== null) {
                try {
                    if ((_lmOldCorners === 'true' || _lmOldCorners === 'false') && !(storage && Object.prototype.hasOwnProperty.call(storage, 'hudRoundedCorners'))) {
                        defaultSettings.hudRoundedCorners = _lmOldCorners === 'true';
                        this.saveThemeSettings();
                    }
                    window.localStorage.removeItem('MAINBTBtn');
                } catch (eOc2) { }
            }
        },
        saveThemeSettings() {
            var _lmTs = defaultSettings;
            if (this._lmMiniBigOrig) {
                /* the enlarged minimap (hotkey) is temporary: save the normal width */
                _lmTs = $.extend({}, defaultSettings);
                _lmTs.miniMapWidth = this._lmMiniBigOrig;
                _lmTs.miniMapTop = Math.round(20 * this._lmMiniBigOrig / 200);
            }
            window.localStorage.setItem('ogarioThemeSettings', JSON.stringify(_lmTs));
        },
        /* Hotkey (no default key): enlarge the minimap to ~1.8x, press again to restore.
         * Not saved; moving the width slider ends it. */
        lmToggleBigMinimap() {
            if (this._lmMiniBigOrig) {
                defaultSettings.miniMapWidth = this._lmMiniBigOrig;
                this._lmMiniBigOrig = 0;
            } else {
                var _lmO = defaultSettings.miniMapWidth;
                var _lmB = Math.min(Math.round(_lmO * 1.8), 600, Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.8));
                if (!(_lmB > _lmO)) return;
                this._lmMiniBigOrig = _lmO;
                defaultSettings.miniMapWidth = _lmB;
            }
            if (ogario.hasOwnProperty('miniMapWidth')) ogario.miniMapWidth = defaultSettings.miniMapWidth;
            this._lmMiniBigBusy = true;
            try { this.setMiniMapWidth(); } finally { this._lmMiniBigBusy = false; }
        },
        restoreThemeSettings() {
            /* a Theme Workshop preview ends first */
            if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
            /* a blocked storage kept no theme: the reload shows the default one all the same */
            var _lmHad = true;
            try {
                _lmHad = window.localStorage.getItem('ogarioThemeSettings') !== null;
                if (_lmHad) window.localStorage.removeItem('ogarioThemeSettings');
            } catch (eR) { }
            if (_lmHad) {
                window._lmSettingsReload = true;
                window.location.reload();
            }
        },
        /** @param {string} name @param {string} css */
        addCustomCSS(name, css) {
            if (!this[name]) {
                this[name] = $("<style type='text/css'>").appendTo('head');
            }
            /* text, not html: the CSS is built from (importable) theme values, and jQuery's html()
             * falls back to append() for strings containing <script/<style, which runs the scripts. */
            this[name].text(css);
            /* a menu / HUD theme setter: open Legend pages get the new theme (LMexpress.js, debounced) */
            if (typeof window.lmThemeChanged === 'function' && /^(menu\w*CSS|lmWinCSS|hudCSS|hudFontVarCSS|hudScaleVarCSS)$/.test(name)) window.lmThemeChanged();
        },
        /** @param {string} id @param {string} name @param {Record<string, { readonly name: string }>} options @param {string} value @param {string} callback */
        addPresetBox(id, name, options, value, callback) {
            for (var option in $(id).append('<div class=\"preset-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><div class=\"select-wrapper\"><select id=\"' + name + '\" class=\"form-control\"></select></div></div>'), options) {
                options.hasOwnProperty(option) && $('#' + name).append('<option value=\"' + option + '\">' + options[option]['name'] + '</option>');
            }
            $('#' + name).val(defaultSettings[value]);
            var app = this;
            $('#' + name).on('change', /** @this {HTMLSelectElement} */ function () {
                var id = this.value;
                defaultSettings[value] = id;
                app[callback](id);
            });
        },
        /** @param {string} id @param {string} name @param {string} [callback] */
        addColorBox(id, name, callback) {
            $(id).append('<div class=\"color-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><div class=\"input-group ' + name + '-picker\"><input type=\"text\" id=\"' + name + '\" class=\"form-control\" /><span class=\"input-group-addon\"><i></i></span></div></div>');
            /* Value set as a property before the colorpicker reads it: imported theme values must not be parsed as HTML. */
            $(id + ' .' + name + '-picker input').val(defaultSettings[name] == null ? '' : String(defaultSettings[name]));
            if (callback) {
                var app = this;
                $(id + ' .' + name + '-picker').colorpicker({
                    'format': 'hex'
                }).on('changeColor.colorpicker', /** @param {any} id the colorpicker event (vendor plugin) */ function (id) {
                    defaultSettings[name] = id.color.toHex();
                    ogario.hasOwnProperty(name) && (ogario[name] = defaultSettings[name]);
                    app[callback]();
                });
            } else $(id + ' .' + name + '-picker').colorpicker({
                'format': 'hex'
            }).on('changeColor.colorpicker', /** @param {any} id the colorpicker event (vendor plugin) */ function (id) {
                defaultSettings[name] = id.color.toHex();
                if (ogario.hasOwnProperty(name)) {
                    ogario[name] = defaultSettings[name];
                }
            });
        },
        /** @param {string} id @param {string} name @param {string} [callback] */
        addRgbaColorBox(id, name, callback) {
            $(id).append('<div class=\"color-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><div class=\"input-group ' + name + '-picker\"><input type=\"text\" id=\"' + name + '\" class=\"form-control\" /><span class=\"input-group-addon\"><i></i></span></div></div>');
            /* Value set as a property before the colorpicker reads it: imported theme values must not be parsed as HTML. */
            $(id + ' .' + name + '-picker input').val(defaultSettings[name] == null ? '' : String(defaultSettings[name]));
            if (callback) {
                var app = this;
                $(id + ' .' + name + '-picker').colorpicker({
                    'format': 'rgba'
                }).on('changeColor.colorpicker', /** @param {any} ids the colorpicker event (vendor plugin) */ function (ids) {
                    var color = ids.color.toRGB();
                    defaultSettings[name] = 'rgba(' + color['r'] + ',' + color['g'] + ',' + color['b'] + ',' + color['a'] + ')';
                    if (ogario.hasOwnProperty(name)) {
                        ogario[name] = defaultSettings[name];
                    }
                    app[callback]();
                });
            } else {
                $(id + ' .' + name + '-picker').colorpicker({
                    'format': 'rgba'
                }).on('changeColor.colorpicker', /** @param {any} ids the colorpicker event (vendor plugin) */ function (ids) {
                    var color = ids.color.toRGB();
                    defaultSettings[name] = 'rgba(' + color['r'] + ',' + color['g'] + ',' + color['b'] + ',' + color['a'] + ')';
                    ogario.hasOwnProperty(name) && (ogario[name] = defaultSettings[name]);
                });
            }
        },
        /** @param {string} id @param {string} name @param {number} min @param {number} max @param {number | string} step @param {string} [callback] */
        addSliderBox(id, name, min, max, step, callback) {
            /* the range and step come from the theme schema, not from the call; a call may only
             * narrow the range (hudScale: its top for the screen), and gives the step of a setting
             * that takes any value in its range */
            var _lmRule = Object.prototype.hasOwnProperty.call(LM_THEME_SCHEMA, name) && Array.isArray(LM_THEME_SCHEMA[name]) ? /** @type {readonly [number, number, number]} */ (LM_THEME_SCHEMA[name]) : null; /* an array rule: [min, max, step] */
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
                                      ${textLanguage[name]}
                                  </span>
                                  <span id="${name}-value" class="value"></span>
                              </div>
                              <input id="${name}-slider" type="range" min="${min}" max="${max}" step="${step}">
                          </div>
                          `);
            /* Values set as text/property: imported theme values must not be parsed as HTML. */
            $('#' + name + '-value').text(defaultSettings[name]);
            $('#' + name + '-slider').val(defaultSettings[name]);
            var app = this;
            $('#' + name + '-slider').on('input', /** @this {HTMLInputElement} */ function () {
                /* the schema again: a value set from a script (val() + input) may be off the steps */
                var t = parseFloat($(this).val());
                var fit = Object.prototype.hasOwnProperty.call(LM_THEME_DEFAULTS, name) ? lmThemeValue(name, t) : (Number.isFinite(t) ? t : undefined);
                if (fit === undefined) return;
                /* a slider setting: its fitted value is a number */
                t = /** @type {number} */ (fit);
                $('#' + name + '-value').text(t);
                defaultSettings[name] = t;
                if (ogario.hasOwnProperty(name)) {
                    ogario[name] = t;
                }
                if (callback) app[callback]();
            });
        },
        /* A theme switch (a boolean theme setting), like the Settings switches; the Theme tab saves it
         * shortly after a change (its input / change handler) */
        /** @param {string} id @param {string} name @param {string} [callback] */
        addThemeCheckBox(id, name, callback) {
            $(id).append('<label class="lm-theme-switch" style="float:left;padding:6px 0;"><span class="lm-theme-switch-name">' + this._lmThemeText(name) + '</span> <input type="checkbox" class="js-switch" id="' + name + '"></label>');
            $('#' + name).prop('checked', defaultSettings[name] === true);
            var app = this;
            $('#' + name).on('change', /** @this {HTMLInputElement} */ function () {
                if (defaultSettings[name] === this.checked) return;
                defaultSettings[name] = this.checked;
                if (ogario.hasOwnProperty(name)) ogario[name] = defaultSettings[name];
                if (callback) app[callback]();
            });
        },
        /* a theme label, or its English text when the language has none */
        /** @param {string} name @returns {string} */
        _lmThemeText(name) {
            return textLanguage[name] || (typeof displayText !== 'undefined' && displayText.en && displayText.en[name]) || name;
        },
        /** @param {string} id @param {string} name @param {string} holder the placeholder's text key @param {string} callback */
        addInputBox(id, name, holder, callback) {
            $(id).append('<div class=\"input-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><input id=\"' + name + '\" class=\"form-control\" ' + _lmG1a('placeholder', holder) + ' /></div>');
            /* Set the value as a property: imported settings must not be parsed as HTML. */
            $('#' + name).val(defaultSettings[name] == null ? '' : String(defaultSettings[name]));
            var app = this;
            $('#' + name).on('input', /** @this {HTMLInputElement} */ function () {
                defaultSettings[name] = this.value;
                app[callback]();
            });
        },
        /** @param {string} id @param {string} url */
        addCursorBox(id, url) {
            if (url === defaultSettings.customCursor) {
                $(id).append('<div class=\"cursor-box\"><a href=\"#\" class=\"active\"><img src=\"' + url + '\"></a></div>');
            } else {
                $(id).append('<div class=\"cursor-box\"><a href=\"#\"><img src=\"' + url + '\"></a></div>');
            }
        },
        /** @param {string} id @param {string} fontFamily */
        setFont(id, fontFamily) {
            defaultSettings[id] = fontFamily;
            defaultSettings[id + 'Family'] = this.setFontFamily(fontFamily);
            defaultSettings[id + 'Weight'] = this.setFontWeight(fontFamily);
            if (ogario.hasOwnProperty(id + 'Family')) ogario[id + 'Family'] = defaultSettings[id + 'Family'];
            if (ogario.hasOwnProperty(id + 'Weight')) ogario[id + 'Weight'] = defaultSettings[id + 'Weight'];
        },
        /** @param {string} id @param {string} name @param {string} [callback] */
        addFontBox(id, name, callback) {
            $(id).append('<div class=\"font-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><div class=\"select-wrapper\"><select id=\"' + name + '\" class=\"form-control\"></select></div></div>');
            $('#' + name).append('<option value=\"ubuntu\">Ubuntu</option><option value=\"ubuntu-bold\">Ubuntu Bold</option>'); /* i18n-ok: font names */
            $('#' + name).append('<option value=\"roboto\">Roboto</option><option value=\"roboto-bold\">Roboto Bold</option>'); /* i18n-ok: font names */
            $('#' + name).append('<option value=\"oswald\">Oswald</option><option value=\"oswald-bold\">Oswald Bold</option>'); /* i18n-ok: font names */
            $('#' + name).append('<option value=\"shojumaru\">Shojumaru</option><option value=\"shojumaru-bold\">Shojumaru Bold</option>'); /* i18n-ok: font names */
            $('#' + name).append('<option value=\"allura\">Allura</option><option value=\"allura-bold\">Allura Bold</option>'); /* i18n-ok: font names */

            $('#' + name).val(defaultSettings[name]);
            var app = this;
            callback ? $('#' + name).on('change', /** @this {HTMLSelectElement} */ function () {
                var appi = this.value;
                app.setFont(name, appi);
                app[callback]();
            }) : $('#' + name).on('change', /** @this {HTMLSelectElement} */ function () {
                var appi = this.value;
                app.setFont(name, appi);
            });
        },
        /** @param {string} name @returns {string} */
        setFontFamily(name) {
            var tempFont;
            if (name.indexOf('roboto') === 0) {
                tempFont = 'Roboto';
            } else if (name.indexOf('oswald') === 0) {
                tempFont = 'Oswald';
            } else if (name.indexOf('shojumaru') === 0) {
                //console.log('font: shojumaru');
                tempFont = 'Shojumaru';
            } else if (name.indexOf('allura') === 0) {
                //console.log('font: allura');
                tempFont = 'Allura';
            }
            //					else (if t.indexOf('ubuntu')){
            else {
                tempFont = 'Ubuntu';
            }

            return tempFont;
            //return -1 != t.indexOf('roboto') ? 'Roboto' : -1 != t.indexOf('oswald') ? 'Oswald' : 'Ubuntu';
        },
        /** @param {string} name @returns {number} */
        setFontWeight(name) {
            if (name.indexOf('bold') != -1) {
                return 700;
            }
            return 400;
        },
        setThemeMenu() {
            //var t = this;
            $('#theme').append('<ul class=\"submenu-tabs\"><li class=\"theme-main-tab active\"><a href=\"#theme-main\" class=\"active ogicon-paint-format\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.basicTheming +
                '\"></a></li><li class=\"theme-menu-tab\"><a href=\"#theme-menu\" class=\"ogicon-menu\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.menuTheming +
                //
                //'\"></a></li><li class=\"theme-menu-tab\"><a href=\"#theme-menu\" class=\"ogicon-trophy\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.menuTheming +
                //
                '\"></a></li><li class=\"theme-hud-tab\"><a href=\"#theme-hud\" class=\"ogicon-display\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.hudTheming +
                '\"></a></li><li class=\"theme-chat-tab\"><a href=\"#theme-chat\" class=\"ogicon-bubbles\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.chatTheming +
                '\"></a></li><li class=\"theme-minimap-tab\"><a href=\"#theme-minimap\" class=\"ogicon-location2\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.miniMapTheming +
                '\"></a></li><li class=\"theme-images-tab\"><a href=\"#theme-images\" class=\"ogicon-compass\" data-toggle=\"tab-tooltip\" title=\"' + textLanguage.imagesTheming +
                '\"></a></li></ul><div id=\"theme-main\" class=\"submenu-panel\"></div><div id=\"theme-menu\" class=\"submenu-panel\"></div><div id=\"theme-hud\" class=\"submenu-panel\"></div><div id=\"theme-chat\" class=\"submenu-panel\"></div><div id=\"theme-minimap\" class=\"submenu-panel\"></div><div id=\"theme-images\" class=\"submenu-panel\"></div>');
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
            this.addColorBox('#theme-main', 'virusGlowColor');
            this.addColorBox('#theme-main', 'foodColor', 'setFoodColor');
            this.addColorBox('#theme-main', 'teammatesIndColor', 'setIndicatorColor');
            /* the multibox player colours P1..P6 (lmMbSlotColor) */
            for (var _lmMbC = 1; _lmMbC <= 6; _lmMbC++) this.addColorBox('#theme-main', 'mbRingColorP' + _lmMbC);
            this.addColorBox('#theme-main', 'cursorTrackingColor');
            this.addColorBox('#theme-main', 'splitRangeColor');
            this.addColorBox('#theme-main', 'enemyBSTEDColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemyBSTEColor'); //Sonia2
            this.addColorBox('#theme-main', 'enemyBColor'); //Sonia2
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
            this.addSliderBox('#theme-main', 'virusStrokeSize', 2, 40, 1);
            this.addSliderBox('#theme-main', 'bordersWidth', 2, 200, 2);
            this.addSliderBox('#theme-main', 'borderGlowSize', 0, 40, 1);
            this.addSliderBox('#theme-main', 'virusGlowSize', 0, 40, 1);
            this.addSliderBox('#theme-main', 'sectorsWidth', 2, 200, 2);
            this.addSliderBox('#theme-main', 'cellsAlpha', 0.01, 1, 0.01);
            this.addSliderBox('#theme-main', 'skinsAlpha', 0.01, 1, 0.01);
            this.addSliderBox('#theme-main', 'virusAlpha', 0, 1, 0.01);
            this.addSliderBox('#theme-main', 'textAlpha', 0.1, 1, 0.01);
            this.addSliderBox('#theme-main', 'ghostCellsAlpha', 0.01, 1, 0.01);
            this.addPresetBox('#theme-main', 'indicators', indicatorMenus, 'indicators', 'changeIndicators');
            this.addSliderBox('#theme-menu', 'menuOpacity', 0.1, 1, 0.01, 'setMenuOpacity');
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
            /* HUD text size next to the HUD scale it multiplies: a gameplay setting (its key and
             * storage stay, ogario/modules/accessibility.js applies it), so the gameplay slider */
            if (window.application && typeof window.application.addSliderBox === 'function') window.application.addSliderBox('#theme-hud', 'a11yHudTextScale', 1, 1.6, 0.05);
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
            this.addSliderBox('#theme-images', 'backgroundAlpha', 0, 1, 0.01);
            this.addPresetBox('#theme-images', 'graphics', graphicMenus, 'graphics', 'changeGraphics');
            this.addInputBox('#theme-images', 'customCursor', 'game1.ph.cursorUrl', 'setCustomCursor');
            /*this.addInputBox('.facebook-panel', 'FacebookIDs', `e.g. 123456789012345:John K,543210987654321:Jimbo`, `setFBIDs`);*/
            for (var e = 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_', i = 0; i < 42; i++) i < 9 ? this.addCursorBox('#theme-images', e + '0' + (i + 1) + '.cur') : this.addCursorBox('#theme-images', e + '' + (i + 1) + '.cur');
            $(document).on('click', '#theme-images .cursor-box a', /** @this {HTMLElement} @param {Event} e */ function (e) {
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
            /* Theme changes are saved shortly after the player changes a colour, slider or
             * option in this tab (as the Settings tab saves on every change), so the tab has no
             * Save button. Only user input here triggers it, so values that other code changes
             * for itself are never written. */
            /** @type {number | null} */
            var _lmThemeSaveT = null;
            /* a full or blocked storage: the change is in effect but not kept, the player is told
             * once until a save works again (as the Settings tab's save) */
            var _lmThemeUnsaved = false;
            var _lmThemeAutoSave = function () {
                try {
                    Settings.saveThemeSettings();
                    _lmThemeUnsaved = false;
                } catch (eS) {
                    if (!_lmThemeUnsaved) { try { if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull')); } catch (eW) { } }
                    _lmThemeUnsaved = true;
                }
            };
            $(document).on('changeColor.colorpicker input change', '#theme input, #theme select, #theme .input-group', function () {
                /* the Theme workshop setting the controls for a preview or its Revert is not input */
                if (Settings._lmThemeQuiet) return;
                clearTimeout(/** @type {number} */ (_lmThemeSaveT)); /* clearTimeout(null) does nothing */
                _lmThemeSaveT = setTimeout(function () { _lmThemeSaveT = null; _lmThemeAutoSave(); }, 600);
            });
            /* a pending auto-save is done now (the Theme workshop, before a preview changes the controls) */
            Settings.lmFlushThemeSave = function () {
                if (!_lmThemeSaveT) return;
                clearTimeout(_lmThemeSaveT);
                _lmThemeSaveT = null;
                _lmThemeAutoSave();
            };
            $('#theme').append('<div class=\"restore-settings\"><a href=\"#\" id=\"lm-restore-theme\">' + textLanguage.restoreThemeSettings + '</a></div>'),
                $(document).on('click', '#theme .restore-settings a', /** @param {Event} e */ function (e) {
                    e.preventDefault();
                    /* one click wiped the whole theme and reloaded: ask first */
                    if (!window.confirm(lmT('game1.theme.resetAsk'))) return; clearTimeout(/** @type {number} */ (_lmThemeSaveT)); /* a pending auto-save must not write the old theme back */
                    Settings.restoreThemeSettings();
                }), $('.skin').colorpicker({
                    'format': 'hex',
                    'input': '#color'
                });
        },
        setFonts() {
            this.setFont('namesFont', defaultSettings.namesFont);
            this.setFont('massFont', defaultSettings.massFont);
            this.setFont('sectorsFont', defaultSettings.sectorsFont);
        },
        setBgColor() {
            $('body').css('background-color', defaultSettings.bgColor);
        },
        /* the food colour and size callback: food is drawn with the current theme values each frame
         * (the pellet image of the removed optimizedFood setting is no longer used) */
        setFoodColor() { },
        setIndicatorColor() {
            if (drawRender) {
                drawRender.preDrawIndicator();
            }
        },
        setCustomBackground() {
            if (defaultSettings.customBackground) {
                //$('body').css('background-image', 'url(' + defaultSettings.customBackground + ')')
                //$("#canvas").css('background-size', 'cover'); 
            } else {
                //$('body').css('background-image', 'none');
            }
        },
        setCustomCursor() {
            /* the address comes from (importable) settings: quotes, brackets and spaces cannot close the url() */
            if (defaultSettings.customCursor) var css = '*{cursor:' + _lmCssUrl(defaultSettings.customCursor) + ', auto !important}';
            else css = '*{cursor: auto}';
            this.addCustomCSS('cursorCSS', css);
            /* the cursor list marks the cursor in use (an address typed in the box, a profile): it
             * kept marking the one picked before */
            var cur = defaultSettings.customCursor;
            $('#theme-images .cursor-box a').each(/** @this {HTMLElement} */ function () { $(this).toggleClass('active', !!cur && $('img', this).attr('src') === cur); });
        },
        setMenu() {
            this.setMenuOpacity();
            this.setMenuMainColor();
            this.setMenuPanelColor();
            this.setMenuTextColor();
            this.setMenuButtons();
            this.setMenuBg();
        },

        /** @param {string} value */
        changeIndicators(value) { },
        /** @param {string} value */
        changeGraphics(value) {

        },
        setMenuOpacity() {
            /* the menu fades; Hotkeys and Export/Import open over it, so they stay opaque
             * (a dim backdrop behind them, see lmWinCSS) instead of showing the menu through */
            $('#helloContainer').css('opacity', defaultSettings.menuOpacity);
            this.addCustomCSS('lmWinCSS',
                /* in the stylesheet, not inline: #hotkeys is built after the theme is applied */
                '#hotkeys,#exp-imp{opacity:1;border-top-width:3px;border-radius:var(--lm-radius,6px);box-shadow:0 0 0 100vmax rgba(0,0,0,.55),0 8px 32px rgba(0,0,0,.5)}' +
                /* an unbound key slot is a quiet field; the button colour marks bound keys only */
                '#hotkeys-cfg .custom-key-in:placeholder-shown{background-color:var(--lm-pc2,#002f52);border-color:var(--lm-tc2,#8096a7)}' +
                /* window title like the other LM windows; narrow screens need the row for the buttons */
                '#lm-hk-title{position:absolute;top:0;left:0;padding:26px 16px;font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;line-height:1;z-index:1002;pointer-events:none}' +
                '@media (max-width:1100px){#lm-hk-title{display:none}}' +
                /* windows and pages that fade with the menu read the opacity from here */
                ':root{--lm-op:' + _lmCssNum(defaultSettings.menuOpacity, 0.1, 1, 0.96) + '}');
        },
        setMenuMainColor() {
            var S = lmThemeEffective();
            var css = '::-moz-selection{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}::selection{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}.menu-main-color,.main-color,#quick-menu a:hover,.quick,.quick:focus,.menu-tabs a:hover,.menu-tabs .active,.submenu-tabs a:hover,.submenu-tabs .active,#stats center,#exp-imp h1{color:' + _lmCssVal(S.menuMainColor, '') + '}#exp-bar .progress-bar-striped,.quick:hover,.rangeslider__fill{background-color:' + _lmCssVal(S.menuMainColor, '') + '}.quick.lm-quick-on{box-shadow:0 0 0 2px ' + _lmCssVal(S.menuMainColor, '') + '}#main-menu,.agario-side-panel,#hotkeys,#exp-imp{border-color:' + _lmCssVal(S.menuMainColor, '') + '}.picker-emoji-content::-webkit-scrollbar-thumb,.ps-scrollbar-y{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}';
            css += ':root{--lm-mc:' + _lmCssVal(S.menuMainColor, '#01d9cc') + '}';
            /* Switchery paints a switch's colour inline when it is created, so a later theme change
             * never reached the switches: the switched-on colour now follows the theme */
            var swc = _lmCssVal(S.menuMainColor, '#01d9cc');
            css += 'input:checked+.switchery{background-color:' + swc + '!important;border-color:' + swc + '!important;box-shadow:' + swc + ' 0 0 0 16px inset!important}';
            this.addCustomCSS('menuMainColorCSS', css);
            /* Keep the inline --lm-mc in sync so it always wins over CSS fallbacks */
            try { document.documentElement.style.setProperty('--lm-mc', _lmCssVal(S.menuMainColor, '#01d9cc')); } catch(e){}
        },
        setMenuPanelColor() {
            var S = lmThemeEffective();
            var css = '#main-menu,.agario-side-panel,#hotkeys,#exp-imp{background-color: ' + _lmCssVal(S.menuPanelColor, '') + '}label:hover,.emoji-selectables,.agario-panel input,#UserProfileID2a, .agario-panel select,.agario-side-panel input,.agario-side-panel select,.input-group-addon,.nick .input-group-btn,.skin .input-group-btn,#stream-mode,#hide-url,.menu-tabs a:hover,.menu-tabs .active,.submenu-tabs,#exp-bar .progress,#quick-menu a:hover,.quick,.select-wrapper,#hotkeys-cfg div.row:hover,#hotkeys-cfg .command-in,#exp-imp-settings textarea,.restore-settings{background-color: ' + _lmCssVal(S.menuPanelColor2, '') + '}.agario-panel h5,.agario-side-panel h5,#stats h2,.menu-tabs,.submenu-tabs,#skins a.default,#stats hr,#hotkeys-cfg div.row, #exp-imp h1{border-color: ' + _lmCssVal(S.menuPanelColor2, '') + '}.quick:hover,#skins a,#profiles{color:' + _lmCssVal(S.menuPanelColor2, '') + '}input.stream-mode,input.hide-url{color:' + _lmCssVal(S.menuPanelColor2, '') + '!important}';
            css += ':root{--lm-pc:' + _lmCssVal(S.menuPanelColor, '#00243e') + ';--lm-pc2:' + _lmCssVal(S.menuPanelColor2, '#002f52') + '}';
            /* The open list of every dropdown never takes the theme: Chrome draws it from the option's
             * colours (or the select's, over white), and theme text on the theme or the browser's white
             * could not be read (grey panels, light themes). Dark text on white, as in the browser, for
             * every window (the one rule for this: windows add none of their own). Not in the main
             * panel (#main-panel: game mode, region, server list): there the owner wants the list as
             * before, in the solid colours of its closed box (the select's panel and text colours) */
            css += 'select option:not(#main-panel option),select optgroup:not(#main-panel optgroup){background-color:#fff!important;color:#1a1a1a!important}select option:checked:not(#main-panel option){background-color:#d3e3fd!important}select option:disabled:not(#main-panel option){color:#6b6b6b!important}';
            this.addCustomCSS('menuPanelColorCSS', css);
            /* Keep inline --lm-pc/pc2 in sync */
            try { var _r = document.documentElement.style; _r.setProperty('--lm-pc', _lmCssVal(S.menuPanelColor, '#00243e')); _r.setProperty('--lm-pc2', _lmCssVal(S.menuPanelColor2, '#002f52')); } catch(e){}
        },
        setMenuTextColor() {
            var S = lmThemeEffective();
            var css = '.agario-panel,.agario-side-panel,.agario-panel input,.agario-panel select,#UserProfileID2a, .agario-side-panel input,.agario-side-panel select,.input-group-addon,.dark .yt-username,#stream-mode,#hide-url,.menu-tabs a,.submenu-tabs a,#skins a.default:hover,#quick-menu a,#prev-profile.default:hover,#next-profile.default:hover,#statsText,#hotkeys,#hotkeys-cfg .command-in,#exp-imp{color:' + _lmCssVal(S.menuTextColor, '') + '}#skins a.default:hover{border-color:' + _lmCssVal(S.menuTextColor, '') + '}::-webkit-input-placeholder{color:' + _lmCssVal(S.menuTextColor2, '') + '!important}::-moz-placeholder{color:' + _lmCssVal(S.menuTextColor2, '') + '!important}#user-id-tag,#UserProfileID2a, #version-tag,#statsSubtext,#hotkeys-inst,#exp-imp textarea,.restore-settings a,.restore-settings a:hover{color:' + _lmCssVal(S.menuTextColor2, '') + '}#hotkeys-cfg .command-in,#theme .color-box{border-color:' + _lmCssVal(S.menuTextColor2, '') + '}';
            css += ':root{--lm-tc:' + _lmCssVal(S.menuTextColor, '#ffffff') + ';--lm-tc2:' + _lmCssVal(S.menuTextColor2, '#8096a7') + '}';
            this.addCustomCSS('menuTextColorCSS', css);
            /* Keep inline --lm-tc/tc2 in sync */
            try { var _r = document.documentElement.style; _r.setProperty('--lm-tc', _lmCssVal(S.menuTextColor, '#ffffff')); _r.setProperty('--lm-tc2', _lmCssVal(S.menuTextColor2, '#8096a7')); } catch(e){}
        },
        setMenuButtons() {
            var css = 'a,a:hover{color:' + _lmCssVal(defaultSettings.btn1Color, '') + '}.btn,#hotkeys-cfg .custom-key-in{color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}.btn-primary{background-color:' + _lmCssVal(defaultSettings.btn1Color, '') + '!important}.btn-primary:active,.btn-primary:disabled,.btn-primary:focus,.btn-primary:hover{background-color:' + _lmCssVal(defaultSettings.btn1Color2, '') + '!important}.btn-success{background-color:' + _lmCssVal(defaultSettings.btn2Color, '') + '!important}.btn-success:active,.btn-success:disabled,.btn-success:focus,.btn-success:hover{background-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + '!important}.btn-warning{background-color:' + _lmCssVal(defaultSettings.btn3Color, '') + '!important}.btn-warning:active,.btn-warning:disabled,.btn-warning:focus,.btn-warning:hover{background-color:' + _lmCssVal(defaultSettings.btn3Color2, '') + '!important}.btn-danger{background-color:' + _lmCssVal(defaultSettings.btn4Color, '') + '!important}.btn-danger:active,.btn-danger:disabled,.btn-danger:focus,.btn-danger:hover{background-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + '!important}#hotkeys-cfg .custom-key-in{background-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + ';border-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + '}';
            /* .btn-info (Theme Workshop, many Legend buttons) used Bootstrap's own light blue: it takes
             * button colour 2. Not !important, so buttons styled inline (e.g. transparent) keep their look */
            css += '.btn.btn-info{background-color:' + _lmCssVal(defaultSettings.btn2Color, '') + ';border-color:' + _lmCssVal(defaultSettings.btn2Color, '') + ';color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}.btn.btn-info:active,.btn.btn-info:focus,.btn.btn-info:hover{background-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + ';border-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + ';color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}';
            /* information pop-ups (toastr info) were always #018cf6, the default of button colour 1 */
            css += '#toast-container>.toast-info{background-color:' + _lmCssVal(defaultSettings.btn1Color, '') + '}';
            /** @param {string} k @param {string} d */
            var cv = function (k, d) { return _lmCssVal(defaultSettings[k], d); };
            css += ':root{--lm-btn-tc:' + cv('menuBtnTextColor', '#ffffff') +
                ';--lm-btn1:' + cv('btn1Color', '#018cf6') + ';--lm-btn1b:' + cv('btn1Color2', '#0176ce') +
                ';--lm-btn2:' + cv('btn2Color', '#00b9e8') + ';--lm-btn2b:' + cv('btn2Color2', '#0099c0') +
                ';--lm-btn3:' + cv('btn3Color', '#8d5fe6') + ';--lm-btn3b:' + cv('btn3Color2', '#814ee3') +
                ';--lm-btn4:' + cv('btn4Color', '#bf00aa') + ';--lm-btn4b:' + cv('btn4Color2', '#a80096') + '}';
            this.addCustomCSS('menuButtonsCSS', css);
        },
        setMenuBg() {
            $('#menuBg').val(defaultSettings.menuBg);
            if (defaultSettings.menuBg) {
                /* the URL comes from (importable) settings: quotes, brackets and spaces cannot close the url() */
                var bgUrl = _lmCssUrl(defaultSettings.menuBg);
                $('.menu-panel, .agario-side-panel, #hotkeys, #exp-imp').css('background-image', bgUrl);
                this.addCustomCSS('menuBgCSS', '.menu-panel,.agario-side-panel,#hotkeys,#exp-imp{background-image:' + bgUrl + '!important;background-size:100vw 100vh!important;background-attachment:fixed!important;background-position:center!important}');
            } else {
                $('.menu-panel, .agario-side-panel, #hotkeys, #exp-imp').css('background-image', 'none');
                this.addCustomCSS('menuBgCSS', '');
            }
            this.addCustomCSS('menuBgVarCSS', ':root{--lm-menu-bg:' + _lmCssUrl(defaultSettings.menuBg) + '}');
        },
        setHud() {
            this.setHudColors();
            this.setHudFont();
            this.setHudScale();
            this.setHudCorners();
        },
        /* Theme > HUD "Rounded corners" (hudRoundedCorners, rounded by default): --lm-radius (10px
         * rounded, 0 square) and one stylesheet gives the menu and HUD corners as multiples of it;
         * Legend windows use var(--lm-radius, 6px), so they follow too. --lm-radius-s is for their
         * buttons and fields. !important: ogario.v3.css comes later in the page with the same
         * selectors (.btn, .form-control...). */
        setHudCorners() {
            var rounded = defaultSettings.hudRoundedCorners === true;
            document.documentElement.style.setProperty('--lm-radius', rounded ? '10px' : '0px');
            document.documentElement.style.setProperty('--lm-radius-s', rounded ? '6px' : '0px');
            /* the switch follows a value set by a profile, a theme package or an import; a change
             * that does not bubble moves only its Switchery (no save, no other handler) */
            var cb = /** @type {HTMLInputElement | null} */ (document.getElementById('hudRoundedCorners'));
            if (cb && cb.checked !== rounded) {
                cb.checked = rounded;
                try { cb.dispatchEvent(new Event('change', { bubbles: false })); } catch (e) { }
            }
            /* open Legend pages follow the corners too (LMexpress.js) */
            if (typeof window.lmThemeChanged === 'function') window.lmThemeChanged();
            if (document.getElementById('RNCN')) return;
            var R = 'var(--lm-radius)', R15 = 'calc(var(--lm-radius) * 1.5)';
            $('head').append($('<style type="text/css" id="RNCN">').text(
                '.agario-panel,#main-menu,.center-container,.btn,.form-control,.input-group-addon,#chat-box,.input-group-sm>.input-group-addon,' +
                '.agario-party,.agario-side-panel,#skins-panel,#quick-menu,#exp-bar,#exp-bar .progress,#hotkeys,#legendAdImg,#stats-hud,#time-hud{border-radius:' + R + '!important}' + // i18n-ok: CSS
                '.menu-tabs,#main-panel,#profile,#legend,#og-settings,#theme{border-radius:' + R + ' ' + R + ' 0 0!important}' + // i18n-ok: CSS
                '.skin,.input-group-btn,.input-group.nick{border-radius:0 ' + R15 + ' ' + R15 + ' 0!important}' +
                /* round colour dots and profile picture when rounded, square when square */
                '.colorpicker-element .input-group-addon i,.colorpicker-element .add-on i{border-radius:calc(var(--lm-radius) * 5)!important}' +
                '.agario-profile-picture{border-radius:calc(var(--lm-radius) * 3.2)!important}' +
                '#menu-footer{border-radius:0 0 ' + R + ' ' + R + '!important}' + // i18n-ok: CSS
                '#leaderboard-hud,#dropDown,#dropDown2,#top5-hud,#target-hud{border-radius:' + R15 + '!important}' + // i18n-ok: CSS
                '#minimap-hud{border-radius:0 0 ' + R15 + ' ' + R15 + '!important}'));
        },
        setHudColors() {
            var S = lmThemeEffective();
            /* ".hud,.hud-b,#.emoji-picker" was not a valid selector list, so the browser dropped the
             * whole rule and the HUD background colour setting never reached the HUD */
            var css = '.hud-main-color,#top5-hud a,#target-panel-hud a:hover,#target-panel-hud a.active,#message-menu a{color:' + _lmCssVal(S.hudMainColor, '') + '}.hud,' +
                '.hud-b,.emoji-picker{background-color:' + _lmCssVal(S.hudColor, '') + '}.hud,.hud-b,#top5-hud a:hover,#target-panel-hud a{color:' + _lmCssVal(S.hudTextColor, '') + '}.stats-hud-color{color:' + _lmCssVal(S.statsHudColor, '') + '}.time-hud-color{color:' + _lmCssVal(S.timeHudColor, '') + '}.top5-mass-color{color:' + _lmCssVal(S.top5MassColor, '') + '}#leaderboard-positions .me{color:' + _lmCssVal(S.lbMeColor, '') + '}#leaderboard-positions .teammate{color:' + _lmCssVal(S.lbTeammateColor2, '') + '}';
            /* the bars as the team top 5 builds them: the HUD colour as shown (an expansion's while it is on) */
            $('.top5-mass-bar').css('background-color', _lmThemeOv ? S.hudMainColor : $('#hudMainColor')[0].value)
            /* in-game panels (HUD helpers, death recap, ...) read these */
            css += ':root{--lm-hud-mc:' + _lmCssVal(S.hudMainColor, '#01d9cc') + ';--lm-hud-bg:' + _lmCssVal(S.hudColor, 'rgba(0,0,0,0.4)') + ';--lm-hud-tc:' + _lmCssVal(S.hudTextColor, '#ffffff') + '}';
            this.addCustomCSS('hudCSS', css);
        },
        setHudFont() {
            this.setFont('hudFont', defaultSettings.hudFont);
            $('#overlays-hud').css({
                'font-family': defaultSettings.hudFontFamily,
                'font-weight': defaultSettings.hudFontWeight
            });
            /* HUD parts outside #overlays-hud (broadcast, practice HUD...) read the font from here */
            var ff = String(defaultSettings.hudFontFamily || 'Ubuntu').replace(/[^a-zA-Z0-9 ,'-]/g, '');
            this.addCustomCSS('hudFontVarCSS', ':root{--lm-hud-font:' + (ff || 'Ubuntu') + ';--lm-hud-fw:' + _lmCssNum(defaultSettings.hudFontWeight, 100, 900, 700) + '}' +
                /* the newer in-game parts are added to body, not #overlays-hud: same HUD font and weight
                 * (bell, broadcast, practice HUD, radial menu, screenshot chip);
                 * the notification list is a window (menu theme, lmUiKit in LMexpress.js) */
                '#lm-notif-bell,#lm-dir-bc,#lm-pr-hud,#lm-radial,#lm-shot-chip{font-family:var(--lm-hud-font,Ubuntu)!important;font-weight:var(--lm-hud-fw,700)}');
        },
        setHudScale() {
            /* Issue #8: a value saved on a bigger screen is shown at most at this screen's slider
             * top, so the HUD does not overflow. Only the shown scale is limited: hudScale keeps
             * the player's value (it was overwritten, and the next theme save lost it on every screen). */
            var hs = _lmHudScaleNow();
            var t = Math.round(20 * hs);
            var e = Math.round(200 * hs);
            var i = Math.floor(55 * hs);
            var o = Math.floor(6 * hs);
            var a = Math.floor(530 * hs);
            var n = Math.floor(85 * hs);
            var r = Math.floor(20 * hs);

            $('#overlays-hud').css('font-size', t + 'px');
            /* HUD parts outside #overlays-hud scale with these: each sizes its text as calc(Npx * var(--lm-hud-scale))
             * (a 20 px font on their boxes did nothing: their texts have their own sizes) */
            this.addCustomCSS('hudScaleVarCSS', ':root{--lm-hud-scale:' + _lmCssNum(hs, 0.3, 2, 1) + ';--lm-hud-fs:' + t + 'px}');
            var timeHud = $('#time-hud');
            timeHud.width(e);
            /* phones size the leaderboard and the teamboard themselves with an inline !important
             * transform (LMmobile.js: the leaderboard fit, the tablet scale); a plain write here
             * replaced it and the phone stylesheet's size showed instead (tablet teamboard 0.9 -> 0.75,
             * a fitted leaderboard back over the buttons) */
            /** @param {string} id */
            var phoneSized = function (id) {
                var el = typeof document !== 'undefined' && document.getElementById(id);
                return !!(el && el.style && el.style.getPropertyPriority('transform') === 'important');
            };
            if (!phoneSized('leaderboard-hud')) $('#leaderboard-hud').css('transform', 'scale(' + hs + ')');
            /* smaller when that leaderboard would reach over the minimap */
            if (window.application && typeof window.application._lmLbFit === 'function') window.application._lmLbFit();
            if (!phoneSized('top5-hud')) $('#top5-hud').css('transform', 'scale(' + hs + ')');
            timeHud.css('top', a + 'px');
            /* the clock's own top: it moves up from there only when the minimap would cover it (_lmClockClear) */
            window._lmClockTop = a;
            $('#pause-hud').css('top', n + 'px');
            $('#target-hud').css('padding-top', r + 'px');
            /* a HUD layout keeps the resized boxes on screen */
            if (window.LMHudEditor) window.LMHudEditor.refresh();
            /* the Theme tab's HUD scale label and slider show the scale drawn on this screen, on every
             * path (start, preset, import, slider, pinch): a stored 1.1 above a 0.9 top showed "1.1"
             * next to a thumb at 0.9. The stored value stays. */
            var hsSlider = $('#hudScale-value').text(String(Math.round(hs * 100) / 100)).closest('.slider-box').find('#hudScale-slider');
            if (hsSlider.length && parseFloat(String(hsSlider.val())) !== hs) hsSlider.val(hs);
            /* the menu scale follows hudScale at once (it was refitted only on the next resize) */
            _lmMenuFitQueue();
        },
        setChat() {
            this.setChatColors();
            this.setChatScale();
        },
        setChatColors() {
            var css = '#message,#messages li,.toast-success{background-color:' + _lmCssVal(defaultSettings.messageColor, '') + '}#message,.message-text,.toast-success .message-text{color:' + _lmCssVal(defaultSettings.messageTextColor, '') + '}.message-nick,.mute-user,.mute-user:hover,.toast-success .message-nick,.toast .mute-user,.toast .mute-user:hover{color:' + _lmCssVal(defaultSettings.messageNickColor, '') + '}.message-time{color:' + _lmCssVal(defaultSettings.messageTimeColor, '') + '}.toast-warning{background-color:' + _lmCssVal(defaultSettings.commandsColor, '') + '}.command-text,.toast-warning .command-text{color:' + _lmCssVal(defaultSettings.commandsTextColor, '') + '}.command-nick,.toast-warning .command-nick,.toast-warning .mute-user,.toast-warning .mute-user:hover{color:' + _lmCssVal(defaultSettings.commandsNickColor, '') + '}.command-time{color:' + _lmCssVal(defaultSettings.commandsTimeColor, '') + '}#chat-box{background-color:' + _lmCssVal(defaultSettings.chatBoxColor, '') + '}';
            this.addCustomCSS('chatCSS', css);
        },
        /* Brightness / saturation of the game view: one CSS rule for the full-screen game
         * canvases (body > canvas; the minimap is inside #minimap-hud). Both at 100: no filter. */
        setGameFilter() {
            var b = +defaultSettings.gameBrightness || 100, s = defaultSettings.gameSaturation;
            s = (s !== '' && s != null && isFinite(+s)) ? +s : 100;
            var css = (b === 100 && s === 100) ? '' : 'body > canvas{filter:brightness(' + b + '%) saturate(' + s + '%);}';
            var el = document.getElementById('lm-game-filter');
            /* the style element is in the document head */
            if (!css) { if (el) /** @type {Node} */ (el.parentNode).removeChild(el); return; }
            if (!el) { el = document.createElement('style'); el.id = 'lm-game-filter'; document.head.appendChild(el); }
            if (el.textContent !== css) el.textContent = css;
        },
        setChatScale() {
            var message = Math.round(14 * defaultSettings.chatScale);
            var toastContainer = Math.round(280 * defaultSettings.chatScale);
            var messageBox = Math.round(350 * defaultSettings.chatScale);
            var chatBox = Math.round(300 * defaultSettings.chatScale);
            var userList = Math.floor(14 * defaultSettings.chatScale);
            $('#message-box, #messages, #toast-container, #chat-box').css('font-size', message + 'px');
            $('#messages, #toast-container, #chat-box').width(toastContainer);
            $('#message-box').width(messageBox);
            $('#chat-box').height(chatBox);
            $('.user-list').css('padding-left', userList + 'px');
            var css = '#toast-container{width:' + toastContainer + 'px;font-size:' + message + 'px}';
            this.addCustomCSS('chatScaleCSS', css);
            if (window.LMHudEditor) window.LMHudEditor.refresh();
        },
        setMiniMap() {
            this.setMiniMapFont();
            this.setMiniMapWidth();
            this.setGameFilter();
            this.setMiniMapSectorsOpacity();
        },
        switchOnlineStatus() {
            if (defaultmapsettings.onlineStatus === true) {
                window.changeOnline(1);
            } else {
                window.changeOnline(0);
            }
        },
        setMiniMapFont() {
            this.setFont('miniMapFont', defaultSettings.miniMapFont);
            /* the minimap nicks are drawn from miniMapNickFontFamily / Weight: a preset, package or
             * import that sets only miniMapNickFont gets them here, as the list's change handler does */
            this.setFont('miniMapNickFont', defaultSettings.miniMapNickFont);
            if (application) {
                application.resetMiniMapSectors();
            }
        },
        setMiniMapWidth() {
            /* a slider change replaces the temporary enlarged width */
            if (!this._lmMiniBigBusy) this._lmMiniBigOrig = 0;
            var t = defaultSettings.miniMapWidth / 200;
            defaultSettings.miniMapTop = Math.round(20 * t);
            $('#minimap-hud').css({
                'width': defaultSettings.miniMapWidth,
                'height': defaultSettings.miniMapWidth + defaultSettings.miniMapTop
            });
            /* Until the first minimap frame (no game connected yet) both canvases kept the browser's
             * 300 x 150 default: wider than a smaller minimap, they reached past the screen edge (not
             * seen, but the HUD editor counts them, so its frame went off screen and a moved minimap
             * was kept 69 px from the edge). Sized as drawMiniMap sizes them; once it draws, it does. */
            if (!application || !application.miniMap) {
                var _lmMw = Number(defaultSettings.miniMapWidth), _lmMh = _lmMw + defaultSettings.miniMapTop;
                var _lmMc = /** @type {HTMLCanvasElement | null} */ (document.getElementById('minimap')), _lmMs = /** @type {HTMLCanvasElement | null} */ (document.getElementById('minimap-sectors'));
                if (_lmMw > 18) {
                    if (_lmMc && (_lmMc.width !== _lmMw || _lmMc.height !== _lmMh)) { _lmMc.width = _lmMw; _lmMc.height = _lmMh; }
                    if (_lmMs && (_lmMs.width !== _lmMw - 18 || _lmMs.height !== _lmMh)) { _lmMs.width = _lmMw - 18; _lmMs.height = _lmMh; }
                }
            }
            /* a moved minimap (HUD layout) is kept on screen when it grows (enlarge hotkey, slider) */
            if (window.LMHudEditor) window.LMHudEditor.refresh();

            if (application) {
                application.resetMiniMapSectors();
            }
        },
        setMiniMapSectorsColor() {
            if (application) {
                application.resetMiniMapSectors();
            }
        },
        /* Sectors X / Y: the minimap keeps its sector grid drawn once, so it is drawn again with the
         * new count (it kept the old grid while the sector name next to it used the new one) */
        setSectorsCount() {
            if (application) application.resetMiniMapSectors();
        },
        setMiniMapSectorsOpacity() {
            $('#minimap-sectors').css('opacity', defaultSettings.miniMapSectorsOpacity);
        },
        setTheme() {
            this.setFonts();
            this.setBgColor();
            this.setCustomBackground();
            this.setCustomCursor();
            this.setMenu();
            this.setHud();
            this.setChat();
            this.setMiniMap();
        },
        init() {
            this.loadThemeSettings();
        }
    });
    window.legendmod5 = defaultmapsettings;
    window._lmCore_settings_theme = true;
})();
