// @ts-check
/* app-theme-apply.js — the theme appliers: they put the theme settings on the page (CSS, menu, HUD, chat, minimap).
 * Moved unchanged from LMexpress/engine/core/settings/settings-theme.js (ARCH-A16): the settings
 * layer keeps the theme data; this file merges its members into the same Settings object.
 */
(function () {
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(Settings, {
        addCustomCSS(name: LmThemeCssName, css: string) {
            var style: LmThemeStyle = this[name] || (this[name] = $("<style type='text/css'>").appendTo('head'));
            /* text, not html: the CSS is built from (importable) theme values, and jQuery's html()
             * falls back to append() for strings containing <script/<style, which runs the scripts. */
            if (style.text() !== css) style.text(css);
            /* a menu / HUD theme setter: open Legend pages get the new theme (LMexpress.js, debounced) */
            if (typeof window.lmThemeChanged === 'function' && /^(menu\w*CSS|lmWinCSS|hudCSS|hudFontVarCSS|hudScaleVarCSS)$/.test(name)) window.lmThemeChanged();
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
        /* the teammate indicator pictures (normal, heart, smile) in teammatesIndColor; setTheme makes
         * them again, so an import, a Theme Workshop preset or an Undo changes them at once (TH-R03:
         * only the colour picker did, an imported colour showed after a reload). Optional pictures: a
         * failure is only logged, as in drawRender.init, so it never stops the start, a theme import or
         * its save (#211 review) */
        setIndicatorColor() {
            if (drawRender && typeof drawRender.preDrawIndicator === 'function') {
                try { drawRender.preDrawIndicator(); }
                catch (e) { console.warn('[LM] Teammate indicator preparation failed:', e); }
            }
        },
        setCustomBackground() {
            if (drawRender) drawRender._lmBgDirty = true;
            if (defaultSettings.customBackground) {
                //$('body').css('background-image', 'url(' + defaultSettings.customBackground + ')')
                //$("#canvas").css('background-size', 'cover');
            } else {
                //$('body').css('background-image', 'none');
            }
        },
        setCustomCursor() {
            var url = _lmCssUrl(defaultSettings.customCursor);
            /* #276 THEME-R02: the page root carries the cursor and every element inherits it, so a
             * feature's own cursor (Multibox roster grip, HUD Editor move/grab, minimap crosshair,
             * links, resizers, disabled buttons) keeps its cursor for itself and its children, which
             * *{... !important} overrode; text fields go back to the browser's text cursor. No cursor
             * chosen: no rule. */
            var css = url !== 'none' ? 'html{cursor:' + url + ', auto}' +
                ':where(input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image]),textarea,[contenteditable]:not([contenteditable=false])){cursor:auto}' : '';
            this.addCustomCSS('cursorCSS', css);
            /* the cursor list marks the cursor in use (an address typed in the box, a profile): it
             * kept marking the one picked before */
            var cur = defaultSettings.customCursor;
            $('#theme-images .cursor-box a').each( function (this: HTMLElement) { $(this).toggleClass('active', !!cur && $('img', this).attr('src') === cur); });
        },
        setMenu() {
            this.setMenuOpacity();
            this.setMenuBlur();
            this.setMenuMainColor();
            this.setMenuPanelColor();
            this.setMenuTextColor();
            this.setMenuButtons();
            this.setMenuBg();
        },
        changeIndicators(_value: string) { },
        /* the skin canvas size follows at once: canvases made at another size are made again as
         * they are drawn (application._lmSkinRedepth, #74 PX-SKIN-VARIANT-DEMAND A) */
        changeGraphics(_value: string) {
            if (application && typeof application._lmSkinDepthNow === 'function') application._lmSkinDepthNow(true);
        },
        setMenuOpacity() {
            /* the menu fades; Export/Import opens over it, so it stays opaque
             * (a dim backdrop behind it, see lmWinCSS) instead of showing the menu through */
            $('#helloContainer').css('opacity', defaultSettings.menuOpacity);
            this.addCustomCSS('lmWinCSS',
                /* in the stylesheet, not inline (the Hotkeys tab's key fields below are built after the theme is applied) */
                '#exp-imp{opacity:1;border-top-width:3px;border-radius:var(--lm-radius,6px);box-shadow:0 0 0 100vmax rgba(0,0,0,.55),0 8px 32px rgba(0,0,0,.5)}' +
                /* an unbound key slot is a quiet field; the button colour marks bound keys only */
                '#hotkeys-cfg .custom-key-in:placeholder-shown{background-color:var(--lm-pc2,#002f52);border-color:var(--lm-tc2,#8096a7)}' +
                /* windows and pages that fade with the menu read the opacity from here */
                ':root{--lm-op:' + _lmCssNum(defaultSettings.menuOpacity, 0.1, 1, 0.96) + '}');
        },
        setMenuBlur() {
            var blur = _lmCssNum(defaultSettings.menuBlur, 0, 8, 0);
            this.addCustomCSS('menuBlurCSS', Number(blur) > 0
                ? '#main-menu,.agario-side-panel{backdrop-filter:blur(' + blur + 'px);-webkit-backdrop-filter:blur(' + blur + 'px)}'
                : '');
        },
        setMenuMainColor() {
            var S = lmThemeEffective();
            var css = '::-moz-selection{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}::selection{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}.menu-main-color,.main-color,#quick-menu a:hover,.quick,.quick:focus,.menu-tabs a:hover,.menu-tabs .active,.submenu-tabs a:hover,.submenu-tabs .active,#stats center,#exp-imp h1{color:' + _lmCssVal(S.menuMainColor, '') + '}#exp-bar .progress-bar-striped,.quick:hover,.rangeslider__fill{background-color:' + _lmCssVal(S.menuMainColor, '') + '}.quick.lm-quick-on{box-shadow:0 0 0 2px ' + _lmCssVal(S.menuMainColor, '') + '}#main-menu,.agario-side-panel,#exp-imp{border-color:' + _lmCssVal(S.menuMainColor, '') + '}.picker-emoji-content::-webkit-scrollbar-thumb,.ps-scrollbar-y{background-color:' + _lmCssVal(S.menuMainColor, '') + '!important}';
            /* Switchery paints a switch's colour inline when it is created, so a later theme change
             * never reached the switches: the switched-on colour now follows the theme */
            var swc = _lmCssVal(S.menuMainColor, '#01d9cc');
            css += 'input:checked+.switchery{background-color:' + swc + '!important;border-color:' + swc + '!important;box-shadow:' + swc + ' 0 0 0 16px inset!important}';
            this.addCustomCSS('menuMainColorCSS', css);
            this._lmMenuVars();
        },
        /* #266 FX-SET-05: the one writer of the menu colour variables on :root (--lm-mc, --lm-pc, --lm-pc2, --lm-tc,
         * --lm-tc2: windows and modules read them) and of the window accent derived from them (--lm-w-acc, ui-kit.js
         * uiAccent). Inline on <html>, once: no :root rule copy, no later re-write, no style observer */
        _lmMenuVars() {
            var S = lmThemeEffective();
            try {
                var r = document.documentElement.style;
                r.setProperty('--lm-mc', _lmCssVal(S.menuMainColor, '#01d9cc'));
                r.setProperty('--lm-pc', _lmCssVal(S.menuPanelColor, '#00243e'));
                r.setProperty('--lm-pc2', _lmCssVal(S.menuPanelColor2, '#002f52'));
                r.setProperty('--lm-tc', _lmCssVal(S.menuTextColor, '#ffffff'));
                r.setProperty('--lm-tc2', _lmCssVal(S.menuTextColor2, '#8096a7'));
            } catch (e) { }
            var lmT = window.LM && window.LM.theme;
            if (lmT && typeof lmT.uiAccent === 'function') lmT.uiAccent();
        },
        setMenuPanelColor() {
            var S = lmThemeEffective();
            var css = '#main-menu,.agario-side-panel,#exp-imp{background-color: ' + _lmCssVal(S.menuPanelColor, '') + '}label:hover,.emoji-selectables,.agario-panel input,#UserProfileID2a, .agario-panel select,.agario-side-panel input,.agario-side-panel select,.input-group-addon,.nick .input-group-btn,.skin .input-group-btn,#stream-mode,#hide-url,.menu-tabs a:hover,.menu-tabs .active,.submenu-tabs,#exp-bar .progress,#quick-menu a:hover,.quick,.select-wrapper,#hotkeys-cfg div.row:hover,#hotkeys-cfg .command-in,#exp-imp-settings textarea,.restore-settings{background-color: ' + _lmCssVal(S.menuPanelColor2, '') + '}.agario-panel h5,.agario-side-panel h5,#stats h2,.menu-tabs,.submenu-tabs,#skins a.default,#stats hr,#hotkeys-cfg div.row, #exp-imp h1{border-color: ' + _lmCssVal(S.menuPanelColor2, '') + '}.quick:hover,#skins a,#profiles{color:' + _lmCssVal(S.menuPanelColor2, '') + '}input.stream-mode,input.hide-url{color:' + _lmCssVal(S.menuPanelColor2, '') + '!important}';
            /* The open list of every dropdown never takes the theme: Chrome draws it from the option's
             * colours (or the select's, over white), and theme text on the theme or the browser's white
             * could not be read (grey panels, light themes). Dark text on white, as in the browser, for
             * every window (the one rule for this: windows add none of their own). Not in the main
             * panel (#main-panel: game mode, region, server list): there the owner wants the list as
             * before, in the solid colours of its closed box (the select's panel and text colours) */
            css += 'select option:not(#main-panel option),select optgroup:not(#main-panel optgroup){background-color:#fff!important;color:#1a1a1a!important}select option:checked:not(#main-panel option){background-color:#d3e3fd!important}select option:disabled:not(#main-panel option){color:#6b6b6b!important}';
            this.addCustomCSS('menuPanelColorCSS', css);
            this._lmMenuVars();
        },
        setMenuTextColor() {
            var S = lmThemeEffective();
            var css = '.agario-panel,.agario-side-panel,.agario-panel input,.agario-panel select,#UserProfileID2a, .agario-side-panel input,.agario-side-panel select,.input-group-addon,.dark .yt-username,#stream-mode,#hide-url,.menu-tabs a,.submenu-tabs a,#skins a.default:hover,#quick-menu a,#prev-profile.default:hover,#next-profile.default:hover,#statsText,#hotkeys-cfg .command-in,#exp-imp{color:' + _lmCssVal(S.menuTextColor, '') + '}#skins a.default:hover{border-color:' + _lmCssVal(S.menuTextColor, '') + '}::-webkit-input-placeholder{color:' + _lmCssVal(S.menuTextColor2, '') + '!important}::-moz-placeholder{color:' + _lmCssVal(S.menuTextColor2, '') + '!important}#user-id-tag,#UserProfileID2a, #version-tag,#statsSubtext,#exp-imp textarea,.restore-settings a,.restore-settings a:hover{color:' + _lmCssVal(S.menuTextColor2, '') + '}#hotkeys-cfg .command-in,#theme .color-box{border-color:' + _lmCssVal(S.menuTextColor2, '') + '}';
            this.addCustomCSS('menuTextColorCSS', css);
            this._lmMenuVars();
        },
        setMenuButtons() {
            var css = 'a,a:hover{color:' + _lmCssVal(defaultSettings.btn1Color, '') + '}.btn,#hotkeys-cfg .custom-key-in{color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}.btn-primary{background-color:' + _lmCssVal(defaultSettings.btn1Color, '') + '!important}.btn-primary:active,.btn-primary:disabled,.btn-primary:focus,.btn-primary:hover{background-color:' + _lmCssVal(defaultSettings.btn1Color2, '') + '!important}.btn-success{background-color:' + _lmCssVal(defaultSettings.btn2Color, '') + '!important}.btn-success:active,.btn-success:disabled,.btn-success:focus,.btn-success:hover{background-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + '!important}.btn-warning{background-color:' + _lmCssVal(defaultSettings.btn3Color, '') + '!important}.btn-warning:active,.btn-warning:disabled,.btn-warning:focus,.btn-warning:hover{background-color:' + _lmCssVal(defaultSettings.btn3Color2, '') + '!important}.btn-danger{background-color:' + _lmCssVal(defaultSettings.btn4Color, '') + '!important}.btn-danger:active,.btn-danger:disabled,.btn-danger:focus,.btn-danger:hover{background-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + '!important}#hotkeys-cfg .custom-key-in{background-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + ';border-color:' + _lmCssVal(defaultSettings.btn4Color2, '') + '}';
            /* #276 A1-THEME-03: Bootstrap's state rules of the four themed buttons (.btn-primary.active, :hover, :focus, an
             * open dropdown ...: master.css) set white text and their own background over the button text colour and
             * colour 2; the same states with the theme's values, one class more specific (inline styles still win) */
            ([['primary', 'btn1Color2'], ['success', 'btn2Color2'], ['warning', 'btn3Color2'], ['danger', 'btn4Color2']] as [string, LmThemeKey][]).forEach(function (bt) {
                var b = '.btn.btn-' + bt[0], st = b + '.active,' + b + '.focus,' + b + ':active,' + b + ':focus,' + b + ':hover,.open>' + b + '.dropdown-toggle';
                css += st + '{color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}' +
                    '.btn-' + bt[0] + '.active,.btn-' + bt[0] + '.focus,.open>.dropdown-toggle.btn-' + bt[0] + '{background-color:' + _lmCssVal(defaultSettings[bt[1]], '') + '!important}';
            });
            /* .btn-info (Theme Workshop, many Legend buttons) used Bootstrap's own light blue: it takes
             * button colour 2. Not !important, so buttons styled inline (e.g. transparent) keep their look */
            css += '.btn.btn-info{background-color:' + _lmCssVal(defaultSettings.btn2Color, '') + ';border-color:' + _lmCssVal(defaultSettings.btn2Color, '') + ';color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}.btn.btn-info:active,.btn.btn-info:focus,.btn.btn-info:hover{background-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + ';border-color:' + _lmCssVal(defaultSettings.btn2Color2, '') + ';color:' + _lmCssVal(defaultSettings.menuBtnTextColor, '') + '}';
            /* .btn-default, the neutral button of every Legend panel and window (Cancel, Small Tools, the plugin
             * and preset buttons): Bootstrap's white face under the themed white .btn text was white on white.
             * The menu text colour on a light tint of it, a panel colour 2 edge; the one rule for all of them */
            css += '.btn.btn-default{color:var(--lm-tc,#fff)!important;background-color:var(--lm-w-btn,rgba(255,255,255,.12))!important;border:1px solid var(--lm-pc2,rgba(255,255,255,.2))!important}' +
                '.btn.btn-default:active,.btn.btn-default:focus,.btn.btn-default:hover{color:var(--lm-tc,#fff)!important;background-color:var(--lm-w-btn-h,rgba(255,255,255,.2))!important}';
            /* information pop-ups (toastr info) were always #018cf6, the default of button colour 1 */
            css += '#toast-container>.toast-info{background-color:' + _lmCssVal(defaultSettings.btn1Color, '') + '}';
            var cv = function (k: LmThemeKey, d: string) { return _lmCssVal(defaultSettings[k], d); };
            css += ':root{--lm-btn-tc:' + cv('menuBtnTextColor', '#ffffff') +
                ';--lm-btn1:' + cv('btn1Color', '#018cf6') + ';--lm-btn1b:' + cv('btn1Color2', '#0176ce') +
                ';--lm-btn2:' + cv('btn2Color', '#00b9e8') + ';--lm-btn2b:' + cv('btn2Color2', '#0099c0') +
                ';--lm-btn3:' + cv('btn3Color', '#8d5fe6') + ';--lm-btn3b:' + cv('btn3Color2', '#814ee3') +
                ';--lm-btn4:' + cv('btn4Color', '#bf00aa') + ';--lm-btn4b:' + cv('btn4Color2', '#a80096') + '}';
            this.addCustomCSS('menuButtonsCSS', css);
        },
        setMenuBg() {
            $('#menuBg').val(defaultSettings.menuBg);
            var bgUrl = _lmCssUrl(defaultSettings.menuBg);
            if (bgUrl !== 'none') {
                $('.menu-panel, .agario-side-panel, #exp-imp').css('background-image', bgUrl);
                this.addCustomCSS('menuBgCSS', '.menu-panel,.agario-side-panel,#exp-imp{background-image:' + bgUrl + '!important;background-size:100vw 100vh!important;background-attachment:fixed!important;background-position:center!important}');
            } else {
                $('.menu-panel, .agario-side-panel, #exp-imp').css('background-image', 'none');
                this.addCustomCSS('menuBgCSS', '');
            }
            this.addCustomCSS('menuBgVarCSS', ':root{--lm-menu-bg:' + bgUrl + '}');
        },
        setHud() {
            this.setHudColors();
            this.setHudFont();
            this.setHudScale();
            this.setHudTransparency();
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
            var cb =  ((document.getElementById('hudRoundedCorners')) as HTMLInputElement | null);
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
                '.agario-party,.agario-side-panel,#skins-panel,#quick-menu,#exp-bar,#exp-bar .progress,#legendAdImg,#stats-hud,#time-hud{border-radius:' + R + '!important}' + // i18n-ok: CSS
                '.menu-tabs,#main-panel,#profile,#legend,#og-settings,#theme,#hotkeys{border-radius:' + R + ' ' + R + ' 0 0!important}' + // i18n-ok: CSS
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
            var mc = _lmCssVal(S.hudMainColor, '#01d9cc');
            /* ".hud,.hud-b,#.emoji-picker" was not a valid selector list, so the browser dropped the
             * whole rule and the HUD background colour setting never reached the HUD */
            /* #lm-target-actions: the Team Target actions take the HUD's look (owner 2026-12-14): HUD text from #target-hud
             * (.hud), the HUD accent for their icons and active item; owner 2026-12-15: their text in the HUD text colour
             * of the leaderboard and Team list rows, their status line (#target-status, .hud-main-color) in the title colour */
            var css = '.hud-main-color,#top5-hud a,#target-panel-hud a:hover,#target-panel-hud a.active,#message-menu a,#lm-target-actions a>span[aria-hidden="true"],#lm-target-actions a.active{color:' + _lmCssVal(S.hudMainColor, '') + '}.hud,' +
                '.hud-b,.hud-c,.emoji-picker{background-color:' + _lmCssVal(S.hudColor, '') + '}.hud,.hud-b,.hud-c,#top5-hud a:hover,#target-panel-hud a,#lm-target-actions a{color:' + _lmCssVal(S.hudTextColor, '') + '}.stats-hud-color{color:' + _lmCssVal(S.statsHudColor, '') + '}.time-hud-color{color:' + _lmCssVal(S.timeHudColor, '') + '}.top5-mass-color{color:' + _lmCssVal(S.top5MassColor, '') + '}#leaderboard-positions .me{color:' + _lmCssVal(S.lbMeColor, '') + '}#leaderboard-positions .teammate{color:' + _lmCssVal(S.lbTeammateColor2, '') + '}';
            /* the bars as the team top 5 builds them: effective HUD accent without reading picker DOM */
            $('.top5-mass-bar').css('background-color', mc);
            /* in-game panels (HUD helpers, death recap, ...) read these; --lm-top5-mc: the HUD shortcut buttons' hover
             * (ui/button-hover.js, #266 FX-UI-26) */
            css += ':root{--lm-hud-mc:' + mc + ';--lm-hud-bg:' + _lmCssVal(S.hudColor, 'rgba(0,0,0,0.4)') + ';--lm-hud-tc:' + _lmCssVal(S.hudTextColor, '#ffffff') + ';--lm-top5-mc:' + _lmCssVal(S.top5MassColor, 'transparent') + '}';
            this.addCustomCSS('hudCSS', css);
        },
        setHudTransparency() {
            var op = _lmCssNum(defaultSettings.hudTransparency, 0.3, 1, 1);
            this.addCustomCSS('hudTransparencyCSS', Number(op) < 1
                ? '#leaderboard-hud,#top5-hud,#minimap-hud,#stats-hud,#time-hud,#pause-hud{opacity:' + op + '}'
                : '');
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
        setHudScale(value) {
            /* #266 FX-UI-14: a new value from outside the Theme slider (the phone pinch, in steps finer than the
             * slider's): the one writer of hudScale, the slider and its label (the scale shown on this screen), and
             * the Theme tab's save 600 ms after the last change. The pinch wrote them, and saved on its own timer. */
            if (typeof value === 'number' && isFinite(value)) {
                var prev = defaultSettings.hudScale;
                defaultSettings.hudScale = value;
                if (typeof ogario !== 'undefined' && ogario) ogario.hudScale = value;
                var shownNow = _lmHudScaleNow();
                $('#hudScale-slider').val(shownNow);
                $('#hudScale-value').text(Math.round(shownNow * 100) / 100);
                if (value !== prev) {
                    if (typeof this._lmThemeSaveSoon === 'function') this._lmThemeSaveSoon();
                    else { try { this.saveThemeSettings(); } catch (e) { } }
                }
            }
            /* Issue #8: a value saved on a bigger screen is shown at most at this screen's slider
             * top, so the HUD does not overflow. Only the shown scale is limited: hudScale keeps
             * the player's value (it was overwritten, and the next theme save lost it on every screen). */
            var hs = _lmHudScaleNow();
            var t = Math.round(20 * hs);
            var e = Math.round(200 * hs);
            var a = Math.floor(530 * hs);
            var n = Math.floor(85 * hs);
            var r = Math.floor(20 * hs);
            $('#overlays-hud').css('font-size', t + 'px');
            /* HUD parts outside #overlays-hud scale with these: each sizes its text as calc(Npx * var(--lm-hud-scale))
             * (a 20 px font on their boxes did nothing: their texts have their own sizes) */
            /* #219 the interface scale (_lmUiScale, 1 at the default hudScale): the phone stylesheet sizes its HUD
             * boxes with --lm-ui-scale and the windows with --lm-win-scale (LMmobile.js). The windows only get
             * smaller than designed (they are laid out to fit the screen at 1); lm-ui-scaled is on only while
             * they are scaled, so at 1 no window gets a transform. */
            var ui = _lmUiScale(), win = Math.min(1, ui);
            this.addCustomCSS('hudScaleVarCSS', ':root{--lm-hud-scale:' + _lmCssNum(hs, 0.3, 2, 1) + ';--lm-hud-fs:' + t + 'px;--lm-ui-scale:' + _lmCssNum(ui, 0.1, 3, 1) + ';--lm-win-scale:' + _lmCssNum(win, 0.1, 1, 1) + '}');
            if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.toggle('lm-ui-scaled', win !== 1);
            var timeHud = $('#time-hud');
            timeHud.width(e);
            /* phones size the leaderboard and the teamboard themselves with an inline !important
             * transform (LMmobile.js: the leaderboard fit, the tablet scale); a plain write here
             * replaced it and the phone stylesheet's size showed instead (tablet teamboard 0.9 -> 0.75,
             * a fitted leaderboard back over the buttons) */
            var phoneSized = function (id: string) {
                var el = typeof document !== 'undefined' && document.getElementById(id);
                return !!(el && el.style && el.style.getPropertyPriority('transform') === 'important');
            };
            if (!phoneSized('leaderboard-hud')) $('#leaderboard-hud').css('transform', 'scale(' + hs + ')');
            /* smaller when that leaderboard would reach over the minimap */
            if (window.application && typeof window.application._lmLbFit === 'function') window.application._lmLbFit();
            if (!phoneSized('top5-hud')) $('#top5-hud').css('transform', 'scale(' + hs + ')');
            timeHud.css('top', a + 'px');
            /* the clock's own top without a leaderboard above it; with one it goes just below it (_lmClockClear) */
            window._lmClockTop = a;
            $('#pause-hud').css('top', n + 'px');
            $('#target-hud').css('padding-top', r + 'px');
            /* (a HUD layout keeps the resized boxes on screen: its ResizeObserver, #266 FX-UI-07) */
            /* #219 phones: the leaderboard fit and the controls around the minimap follow the new sizes
             * (once in the next frame while pinching) */
            var mh = window._lmMobileHost;
            if (mh && typeof mh.uiScaleChanged === 'function') mh.uiScaleChanged();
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
            /* a stored saturation may be text (an imported theme): unknown until it is checked */
            var b = +defaultSettings.gameBrightness || 100, raw: unknown = defaultSettings.gameSaturation;
            var s = (raw !== '' && raw != null && isFinite(+raw)) ? +raw : 100;
            var css = (b === 100 && s === 100) ? '' : 'body > canvas{filter:brightness(' + b + '%) saturate(' + s + '%);}';
            var el = document.getElementById('lm-game-filter');
            /* the style element is in the document head */
            if (!css) { if (el)  ((el.parentNode) as Node).removeChild(el); return; }
            if (!el) { el = document.createElement('style'); el.id = 'lm-game-filter'; document.head.appendChild(el); }
            if (el.textContent !== css) el.textContent = css;
        },
        setChatScale() {
            var textMult = Number(defaultSettings.chatTextScale);
            if (!Number.isFinite(textMult) || textMult <= 0) textMult = 1;
            var message = Math.round(14 * defaultSettings.chatScale * textMult);
            var toastContainer = Math.round(280 * defaultSettings.chatScale);
            var messageBox = Math.round(350 * defaultSettings.chatScale);
            var chatBox = Math.round(300 * defaultSettings.chatScale);
            var userList = Math.floor(14 * defaultSettings.chatScale);
            $('#message-box, #messages, #toast-container, #chat-box').css('font-size', message + 'px');
            $('#messages, #toast-container, #chat-box').width(toastContainer);
            $('#message-box').width(messageBox);
            $('#chat-box').height(chatBox);
            $('.user-list').css('padding-left', userList + 'px');
            var css = '#toast-container{width:' + toastContainer + 'px;font-size:' + message + 'px}' +
                /* #146 LM-C13: the chosen width no wider than the screen (chat size 2 made the line box 700px
                 * and the chat 560px: past a 640px phone, and 350px already past a 320px one); the text keeps
                 * its size and wraps. 20px: their 10px left edge; 36px: the line box's 10px padding and a margin */
                '#messages,#toast-container,#chat-box{max-width:calc(100vw - 20px)}#message-box{max-width:calc(100vw - 36px)}';
            this.addCustomCSS('chatScaleCSS', css);
            /* (a HUD layout keeps the resized chat boxes on screen: its ResizeObserver, #266 FX-UI-07) */
        },
        setMiniMap() {
            this.setMiniMapFont();
            /* the theme applied again (setTheme: a preset, the Theme workshop, a sync pull, an Undo)
             * with the width the big minimap enlarged: it stays enlarged (only another width, e.g. the
             * slider, ends it) */
            if (this._lmMiniBigW && defaultSettings.miniMapWidth === this._lmMiniBigOrig) this._lmMiniMapFit();
            else this.setMiniMapWidth();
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
            /* a slider change (or another theme width) replaces the temporary enlarged width */
            this._lmMiniBigW = 0;
            this._lmMiniMapFit();
        },
        /* the minimap box and, before the first frame, its canvases at the effective geometry
         * (settings-theme.js lmMiniMapW / lmMiniMapTop: the big minimap or the chosen width); the
         * chosen width's top is derived here (20 px per 200) */
        _lmMiniMapFit() {
            defaultSettings.miniMapTop = Math.round(20 * (defaultSettings.miniMapWidth / 200));
            var _lmMw = Number(this.lmMiniMapW()), _lmMh = _lmMw + this.lmMiniMapTop();
            $('#minimap-hud').css({
                'width': _lmMw,
                'height': _lmMh
            });
            /* Until the first minimap frame (no game connected yet) both canvases kept the browser's
             * 300 x 150 default: wider than a smaller minimap, they reached past the screen edge (not
             * seen, but the HUD editor counts them, so its frame went off screen and a moved minimap
             * was kept 69 px from the edge). Sized as drawMiniMap sizes them; once it draws, it does. */
            if (!application || !application.miniMap) {
                var _lmMc =  ((document.getElementById('minimap')) as HTMLCanvasElement | null), _lmMs =  ((document.getElementById('minimap-sectors')) as HTMLCanvasElement | null);
                if (_lmMw > 18) {
                    if (_lmMc && (_lmMc.width !== _lmMw || _lmMc.height !== _lmMh)) { _lmMc.width = _lmMw; _lmMc.height = _lmMh; }
                    if (_lmMs && (_lmMs.width !== _lmMw - 18 || _lmMs.height !== _lmMh)) { _lmMs.width = _lmMw - 18; _lmMs.height = _lmMh; }
                }
            }
            /* (a moved minimap, HUD layout, is kept on screen when it grows: the layout's ResizeObserver, #266 FX-UI-07) */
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
    });
    window._lmCore_app_theme_apply = true;
})();
