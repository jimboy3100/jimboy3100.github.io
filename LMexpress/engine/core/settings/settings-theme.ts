// @ts-check
/* settings-theme.js — Settings object, theme data: load / save / restore and the font names.
 * The Theme tab is app/app-theme-controls.js, the page appliers app/app-theme-apply.js (ARCH-A16).
 * Extracted from LMexpress/engine/ogario.v4.js (L25295-L26105).
 */
(function () {
    /* an empty object until world-state.js fills it */
    window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var application = window.application;
    /* the theme Settings object (LmSettingsTheme): its members are added at run time (_lmMergeDescriptors below) */
    var Settings = window.Settings;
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
        /* #212 the HUD pictures and titles (LM_THEME_HUD_KEYS): per theme key, the value its own key holds as
         * far as this tab knows (read or written: a save writes the own key only for another value), the own
         * keys whose read was refused (written only once they read as not there, lmUtil.lsWritable) and the
         * value the fields and the HUD show (setHudPictures applies only another one) */
        _lmHudKept: null,
        _lmHudUnread: null,
        _lmHudShown: null,
        /* true until loadThemeSettings reads the stored theme: a save before that wrote the
         * default theme over it, so it is refused (saveThemeSettings throws, as when unreadable) */
        _lmThemeLoadPending: true,
        loadThemeSettings() {
            this._lmThemeLoadPending = false;
            let storage = null;
            /* #212 review: the text this load reads (or its migration writes), what a save compares with (lmBagLoad) */
            var _lmRead: { raw: string | null } = { raw: null };
            try { storage = readLocalStorageJSON('ogarioThemeSettings', null, true, _lmRead); }
            catch (e) {
                this._lmThemeReadBlocked = true;
                console.warn('[LM] Theme settings unavailable; persistence paused until reload or explicit import.');
            }
            if (
                storage !== null &&
                (
                    typeof storage !== 'object' ||
                    Array.isArray(storage)
                )
            ) {
                /* #212: JSON that is no theme object (the defaults replace it at the next save): one raw copy first */
                try { window.lmUtil.lsKeepBroken('ogarioThemeSettings', (window.lmStore || window.localStorage).getItem('ogarioThemeSettings')); } catch (eKeep) { }
                storage = null;
            }
            /* #212 review: the keys stored before the fold (a key it takes out is retired, never written back) */
            var _lmStoredKeys = storage ? Object.keys(storage) : [];
            /* the old Chat Position: a corner other than bottom left goes once into the HUD layout */
            if (!this._lmThemeReadBlocked && storage) {
                try {
                    if (lmHudAdoptOld(storage, true, true)) {
                        try { var _lmFolded = JSON.stringify(storage); (window.lmStore || window.localStorage).setItem('ogarioThemeSettings', _lmFolded); _lmRead.raw = _lmFolded; } catch (eCp) { }
                    }
                } catch (e) {
                    this._lmThemeReadBlocked = true;
                    console.warn('[LM] Theme migration unavailable; persistence paused.');
                }
            }
            const ds: LmThemeByName = defaultSettings;
            for (const setup in defaultSettings) {
                if (defaultSettings.hasOwnProperty(setup)) {
                    if (storage && Object.prototype.hasOwnProperty.call(storage, setup)) {
                        /* a stored (e.g. imported) value that does not fit its setting keeps the
                         * default; a number is put on its slider's range and step, a colour must be
                         * a plain colour value (LM_THEME_SCHEMA; a NaN size or a "12" string broke
                         * the layout maths) */
                        var _lmThemeLoaded = lmThemeValue(setup, storage[setup]);
                        if (_lmThemeLoaded !== undefined) ds[setup] = _lmThemeLoaded;
                    }
                    if (ogario.hasOwnProperty(setup)) {
                        ogario[setup] = ds[setup];
                    }
                }
            }
            /* #236: a theme stored before a key existed keeps its look (the x8 opponent colour: its x4 one) */
            if (storage && typeof lmThemeInherit === 'function') {
                lmThemeInherit(storage, ds).forEach(function (k) { if (ogario.hasOwnProperty(k)) ogario[k] = ds[k]; });
            }
            /* #212: the HUD pictures and titles, theme values now: an own key with another usable value wins */
            var _lmHudFolded = this._lmHudFold();
            /* the Tools tab button Rounded / Square HUD (localStorage MAINBTBtn, "true" = rounded) became
             * Theme > HUD "Rounded corners": the choice comes along once (a square one too, rounded is the
             * default now), then the old key goes (saved first: a full storage keeps both as they were) */
            if (this._lmThemeReadBlocked) return;
            /* #212: the store and this tab's theme as read: what a save compares with (lmBagText); the stored keys
             * this version does not know are written back as they are, the retired ones (LM_THEME_RETIRED) and those
             * the fold took out are not */
            if (typeof lmBagLoad === 'function') {
                var _lmLoaded: Record<string, unknown> | null = storage;
                lmBagLoad('ogarioThemeSettings', _lmRead.raw, lmBagRows(defaultSettings), _lmLoaded,
                    LM_THEME_RETIRED.concat(_lmStoredKeys.filter(function (k) { return !_lmLoaded || !Object.prototype.hasOwnProperty.call(_lmLoaded, k); })));
            }
            var _lmOldCorners = null;
            try { _lmOldCorners = window.localStorage.getItem('MAINBTBtn'); } catch (eOc) { }
            if (_lmOldCorners !== null) {
                try {
                    if ((_lmOldCorners === 'true' || _lmOldCorners === 'false') && !(storage && Object.prototype.hasOwnProperty.call(storage, 'hudRoundedCorners'))) {
                        defaultSettings.hudRoundedCorners = _lmOldCorners === 'true';
                        this.saveThemeSettings();
                        /* #264: setItem stages the new theme; do not retire the old flag until it is durable. */
                        if (window.lmStore && window.lmStore.flush() !== true) throw new Error('[LM] HUD corners migration not stored.');
                    }
                    window.localStorage.removeItem('MAINBTBtn');
                } catch (eOc2) { }
            }
            /* the folded pictures and titles saved once into the stored theme (the own keys stay as they are) */
            if (_lmHudFolded) { try { this.saveThemeSettings(); } catch (eHf) { } }
        },
        /* #212: the own keys of the HUD pictures and titles read into the theme (defaultSettings): an own key
         * that is there wins (an older version or an older import wrote it, or this version with the theme);
         * a missing one or a refused read leaves the theme value.
         * Writes nothing; true when a theme value changed. */
        _lmHudFold() {
            var ds: LmThemeByName = defaultSettings, kept: Record<string, string> = {}, unread: Record<string, boolean> = {}, folded = false;
            for (var tk in LM_THEME_HUD_KEYS) {
                var rd = window.lmUtil.lsRead(LM_THEME_HUD_KEYS[tk]);
                if (!rd.ok) unread[tk] = true;
                else if (rd.value !== null) {
                    /* one the theme does not take (lmThemeValue): the theme value is empty and the own key
                     * keeps it (shown from there as before, never written over by a theme save); a serialized
                     * 'null' or 'undefined' (the settings import of before 2026 wrote it for a field the imported
                     * file did not have) is empty */
                    var fit = lmThemeValue(tk, rd.value === 'null' || rd.value === 'undefined' ? '' : rd.value), v = typeof fit === 'string' ? fit : '';
                    if (ds[tk] !== v) { ds[tk] = v; folded = true; }
                }
                /* a missing own key holds nothing: a theme value that is not empty is written there at the next save */
                kept[tk] = rd.ok && rd.value === null ? '' : String(ds[tk]);
            }
            this._lmHudKept = kept;
            this._lmHudUnread = unread;
            this._lmHudShown = Object.assign({}, kept);
            for (tk in kept) this._lmHudShown[tk] = String(ds[tk]);
            return folded;
        },
        /* #212: before a theme save, the own key of each HUD picture or title this tab changed (t: the theme to save).
         * The own key wins at the next load (_lmHudFold), so the two are committed together (#212 F05): the own keys
         * first, and when one cannot be written (a refused write, or a read refused so far and the key still there or
         * unreadable) the ones written here are put back and it throws, before the theme is written (the save fails
         * as with a full storage). Returns the undo of what it wrote, for a refused theme write. An own key is put back
         * only while it still holds what this save wrote (another tab's newer value stays). A put-back storage refuses
         * too (a refused theme write and then a refused put-back, #212 review 7657333880) leaves the new value in the own
         * key: it stays noted as written (kept), the save still throws (the Theme tab and the Workshop tell the player),
         * and the next load folds the own key in, so the theme shows the new value, never a mix; localStorage has no
         * transaction to do better. */
        _lmHudKeep(t: LmThemeByName, plan?: LmSyncHudPlan) {
            var kept = this._lmHudKept, unread = this._lmHudUnread || {};
            var done: { key: string, tk: string, v: string, prev: string | null, was: string, unread: boolean }[] = [];
            var read = function (key: string): LmStorageRead {
                return plan ? { ok: Object.prototype.hasOwnProperty.call(plan.sections, key), value: plan.sections[key] ?? null } : window.lmUtil.lsRead(key);
            };
            var undo = function () {
                for (var i = done.length - 1; i >= 0; i--) {
                    var d = done[i];
                    var back = true;
                    try {
                        if (plan) delete plan.updates[d.key];
                        else if ((window.lmStore || window.localStorage).getItem(d.key) === d.v) {
                            if (d.prev === null) (window.lmStore || window.localStorage).removeItem(d.key);
                            else (window.lmStore || window.localStorage).setItem(d.key, d.prev);
                        }
                    } catch (e) { back = false; }
                    if (!back) continue;
                    if (kept) kept[d.tk] = d.was;
                    if (d.unread) unread[d.tk] = true;
                }
                done.length = 0;
            };
            if (!kept) return undo;
            for (var tk in LM_THEME_HUD_KEYS) {
                var v = t[tk], key = LM_THEME_HUD_KEYS[tk];
                if (typeof v !== 'string') continue;
                /* #276 A5-PERSIST-14: a value an explicit action set (an import, a preset, Keep: lmBagTouch) is written
                 * also when it equals this tab's old one, while the own key holds another (another tab's newer one,
                 * which the next load would show) */
                if (v === kept[tk]) {
                    if (!(plan && plan.touched && plan.touched.indexOf(tk) >= 0) && (typeof lmBagTouched !== 'function' || !lmBagTouched('ogarioThemeSettings', tk))) continue;
                    var cur = read(key);
                    if (cur.ok && (cur.value === v || (cur.value === null && v === ''))) continue;
                }
                var wasUnread = !!unread[tk];
                var rd = read(key);
                if (wasUnread && (!rd.ok || rd.value !== null)) { undo(); throw new Error('[LM] HUD picture key ' + key + ' was not read; the theme is not saved.'); }
                if (!rd.ok || (!plan && !window.lmUtil.lsSet(key, v))) { undo(); throw new Error('[LM] HUD picture key ' + key + ' cannot be written; the theme is not saved.'); }
                if (plan) plan.updates[key] = v;
                done.push({ key: key, tk: tk, v: v, prev: rd.value, was: kept[tk], unread: wasUnread });
                unread[tk] = false;
                kept[tk] = v;
            }
            return undo;
        },
        /* #212: a HUD picture or title field changed (hud-bg.js; it wrote its own key): the theme value follows and
         * the theme is saved. A value the theme does not take (too long, not a picture address) leaves the
         * theme value empty: the own key keeps it, and no theme save writes over it. false: the theme save was
         * refused (full or blocked storage, the theme not read), so the field's own setter tells the player. */
        _lmHudSet(key: string, val: string): boolean {
            var kept = this._lmHudKept, shown = this._lmHudShown, ds: LmThemeByName = defaultSettings, tk = '';
            if (!kept || !shown) return true;
            for (var k in LM_THEME_HUD_KEYS) if (LM_THEME_HUD_KEYS[k] === key) tk = k;
            if (!tk) return true;
            var fit = lmThemeValue(tk, val), v = typeof fit === 'string' ? fit : '';
            shown[tk] = v;
            if (window.lmUtil.lsGet(key) === val || typeof fit !== 'string') kept[tk] = v;
            if (ds[tk] === v) return true;
            ds[tk] = v;
            try { this.saveThemeSettings(); } catch (e) { return false; }
            return true;
        },
        /* #212: the fields and the HUD show the theme's pictures and titles (a preset, an import, the Theme
         * Workshop, its preview): only one that differs from what they show; nothing is stored here */
        setHudPictures() {
            var shown = this._lmHudShown, ds: LmThemeByName = defaultSettings, th = window.LM && window.LM.theme;
            if (!shown || !th || typeof th.hudApply !== 'function') return;
            for (var tk in LM_THEME_HUD_KEYS) {
                var v = ds[tk];
                if (typeof v !== 'string' || v === shown[tk]) continue;
                shown[tk] = v;
                th.hudApply(LM_THEME_HUD_KEYS[tk], v);
            }
        },
        saveThemeSettings() {
            /* #266 FX-UI-40: a theme previewed by the Theme workshop (themeworkshop.js) is not saved: its preview mode
             * says so here (a newer change ends the preview first and is saved) */
            if (typeof this._lmThemeSaveGate === 'function' && this._lmThemeSaveGate() === false) return;
            if (this._lmThemeReadBlocked || this._lmThemeLoadPending) throw new Error('[LM] Theme storage was not read; reload or import before saving.');
            /* the big minimap (lmToggleBigMinimap) is no theme value: defaultSettings keeps the chosen width (#253 ROOT-A11-03) */
            var _lmTs = defaultSettings;
            /* #212: another tab's changes stay (map-settings.js lmBagText); a refused read or write throws and notes nothing */
            if (typeof lmBagText === 'function') {
                var _lmTsRows = lmBagRows(_lmTs), io = window.LM && window.LM.settings, v2 = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && io && io.syncV2SaveTheme;
                var _lmTsW = v2 ? v2(_lmTs, _lmTsRows, plan => this._lmHudKeep(_lmTs, plan)) :
                    lmBagText('ogarioThemeSettings', (window.lmStore || window.localStorage).getItem('ogarioThemeSettings'), _lmTs, _lmTsRows);
                if (!_lmTsW) throw new Error('[LM] Versioned theme settings save refused.');
                if (!v2) {
                    /* #212: write the raw HUD mirrors first; roll them back if the theme save is refused. */
                    var _lmHudUndo = this._lmHudKeep(_lmTs);
                    try { if (_lmTsW.text !== null) (window.lmStore || window.localStorage).setItem('ogarioThemeSettings', _lmTsW.text); }
                    catch (eTw) { _lmHudUndo(); throw eTw; }
                }
                lmBagNote('ogarioThemeSettings', _lmTsW.text, _lmTsRows, _lmTsW.kept, _lmTsW.gone, _lmTsW.extra);
                /* #212 review: the history records what was written (a merge: from the stored copy it went over) */
                lmBagHistory('ogarioThemeSettings', _lmTsW, _lmTs);
                return;
            }
            var _lmHudUndo2 = this._lmHudKeep(_lmTs);
            try { (window.lmStore || window.localStorage).setItem('ogarioThemeSettings', JSON.stringify(_lmTs)); }
            catch (eTw2) { _lmHudUndo2(); throw eTw2; }
            var _histMod = window.LM && window.LM.settings;
            if (_histMod && typeof _histMod.recordHistory === 'function') _histMod.recordHistory('ogarioThemeSettings', _lmTs, true);
        },
        /* Enlarge the minimap to ~1.8x (at most 600 px and 80% of the smaller window side), call again to
         * restore. Temporary (#253 ROOT-A11-03): only the effective geometry below changes, the chosen width
         * (defaultSettings and its ogario mirror) stays, so nothing saves, exports or captures the big one;
         * moving the width slider or another theme width ends it. */
        lmToggleBigMinimap() {
            if (this._lmMiniBigW) {
                this._lmMiniBigW = 0;
            } else {
                var _lmO = defaultSettings.miniMapWidth;
                var _lmB = Math.min(Math.round(_lmO * 1.8), 600, Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.8));
                if (!(_lmB > _lmO)) return;
                this._lmMiniBigOrig = _lmO;
                this._lmMiniBigW = _lmB;
            }
            this._lmMiniMapFit();
        },
        /* #270 MM-06: the big minimap's width again for the window as it is now (a rotation, a smaller or larger
         * window): the same rule as the toggle, with the window's size now; when it is no longer bigger than the
         * chosen width, it ends. The viewport resize owner calls this (input-handlers.js _lmScheduleViewportResize). */
        _lmMiniBigRefit() {
            if (!this._lmMiniBigW) return;
            var _lmO = this._lmMiniBigOrig || defaultSettings.miniMapWidth;
            var _lmB = Math.min(Math.round(_lmO * 1.8), 600, Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.8));
            if (!(_lmB > _lmO)) _lmB = 0;
            if (_lmB === this._lmMiniBigW) return;
            this._lmMiniBigW = _lmB;
            this._lmMiniMapFit();
        },
        /* The effective minimap geometry, the one reader of everything that draws, sizes or maps the minimap
         * (app-minimap.js, app-theme-apply.js _lmMiniMapFit): the enlarged width while the big minimap is on,
         * else the chosen width; the top band follows the width (setMiniMapWidth's 20 px per 200) */
        lmMiniMapW(): number {
            return this._lmMiniBigW || defaultSettings.miniMapWidth;
        },
        lmMiniMapTop(): number {
            var big = this._lmMiniBigW;
            return big ? Math.round(20 * (big / 200)) : defaultSettings.miniMapTop;
        },
        restoreThemeSettings() {
            /* a Theme Workshop preview ends first */
            if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
            /* a waiting auto-save of the Theme tab must not write the old theme back (also when a
             * script calls this without the tab's link); saved again when the reset is refused and nothing reloads
             * (#264 DCE-10c: it was lost, also at pagehide, as Restore settings' was, #265 MED-SETTINGS-RESET-PENDING) */
            var pendingSave = typeof this._lmThemeSaveCancel === 'function' && this._lmThemeSaveCancel() === true;
            /* #276 A5-PERSIST-13: with cross-domain sync on, the reset is stamped and sent (settings-io.js syncNoteThemeReset),
             * so the pull after the reload does not bring another site's older theme back */
            var reset = application._lmResetStoredSettings(['ogarioThemeSettings', 'MAINBTBtn'], function () {
                var ls = window.LM && window.LM.settings;
                return ls && typeof ls.syncNoteThemeReset === 'function' ? ls.syncNoteThemeReset() : true;
            });
            if (!reset && pendingSave && typeof this._lmThemeSaveSoon === 'function') this._lmThemeSaveSoon();
        },
        setFont(id: string, fontFamily: string) {
            var ds: LmThemeByName = defaultSettings;
            ds[id] = fontFamily;
            ds[id + 'Family'] = this.setFontFamily(fontFamily);
            ds[id + 'Weight'] = this.setFontWeight(fontFamily);
            /* a family play.html does not load at startup: its stylesheet now (text shows the fallback font
             * until its faces arrive) */
            this._lmThemeFontLoad(this._lmThemeFont(String(fontFamily || '')));
            lmThemeMirror(id + 'Family');
            lmThemeMirror(id + 'Weight');
        },
        setFontFamily(name: string): string {
            return this._lmThemeFont(String(name || '')).family;
        },
        /* the LM_THEME_FONTS entry of a font select value, by the value's start as before ('roboto-bold' is
         * Roboto); Ubuntu (the first entry) for any other value */
        _lmThemeFont(name: string): LmThemeFont {
            for (var i = LM_THEME_FONTS.length - 1; i > 0; i--) {
                var f = LM_THEME_FONTS[i];
                if (f && name.indexOf(f.key) === 0) return f;
            }
            return LM_THEME_FONTS[0] as LmThemeFont;
        },
        /* Loads a font of LM_THEME_FONTS with a css query (one play.html does not load at startup): its
         * Google Fonts stylesheet is added once, then its faces are asked for (document.fonts.load, each
         * weight), so they arrive by the next frames and the font revision of runtime-globals.js draws the
         * labels again. Nothing waits for it: until then, or when it fails, text keeps the fallback font; a
         * failed stylesheet is removed, so a later choice tries again. */
        _lmThemeFontLoad(font: LmThemeFont) {
            var q = font.css;
            if (!q || typeof document === 'undefined' || !document || !document.head) return;
            var done = this._lmFontCss || (this._lmFontCss = {});
            if (done[q]) return;
            var key: string = q, fam = font.family, weights = font.bold ? ['400', '700'] : ['400'];
            done[key] = true;
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=' + key + '&display=swap';
            link.onload = function () {
                var fs = document.fonts;
                if (!fs || typeof fs.load !== 'function') return;
                weights.forEach(function (w) {
                    try { fs.load(w + ' 16px ' + fam).catch(function () { }); } catch (e) { }
                });
            };
            link.onerror = function () {
                delete done[key];
                if (link.parentNode) link.parentNode.removeChild(link);
            };
            document.head.appendChild(link);
        },
        setFontWeight(name: string): number {
            if (name.indexOf('bold') != -1) {
                return 700;
            }
            return 400;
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
            this.setIndicatorColor();
            this.setHudPictures();
        },
        init() {
            this.loadThemeSettings();
        }
    });
    window.legendmod5 = defaultmapsettings;
    window._lmCore_settings_theme = true;
})();
