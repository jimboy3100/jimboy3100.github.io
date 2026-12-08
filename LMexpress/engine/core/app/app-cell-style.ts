// @ts-check
/* app-cell-style.js — The virus colours and the automatic hiding of cell information (setVirusColor,
 * setVirusStrokeColor, setAutoHideCellInfo).
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-minimap.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /*            drawTeammatesInd(ctx, e, i, s) {
                        this.indicator && ctx.drawImage(this.indicator, e - 45, i - s - 90);
                    }, 
        drawCellInfo(ctx, e, s, o, a, n, r, l, h, c, u, d) {
            //if (!n && !h && (ctx.globalAlpha = i.globalAlpha, defaultmapsettings.teammatesInd && d && !l && a <= 200 && this.drawTeammatesInd(ctx, s, o, a), !defaultmapsettings.noNames || defaultmapsettings.showMass)) {
            if (!n && !h && (ctx.globalAlpha = ogario.globalAlpha, defaultmapsettings.teammatesInd && d && !l && a <= 200 && drawRender.drawTeammatesInd(ctx, s, o, a), !defaultmapsettings.noNames || defaultmapsettings.showMass)) {
                var f = false;
                if (l || r || !(f = this.setAutoHideCellInfo(a)) || !defaultmapsettings.autoHideNames || !defaultmapsettings.autoHideMass) {
                    var m = null;
                    if (!this.cells.hasOwnProperty(e)) return (m = new ogarbasicassembly(s, o, r, l, defaultmapsettings.shortMass, defaultmapsettings.virMassShots)).setMass(a), m.setNick(c), void(this.cells[e] = m);
                    (m = this.cells[e]).update(s, o, a, r, l, c),
                        m.setDrawing(defaultmapsettings.optimizedNames, defaultmapsettings.shortMass, defaultmapsettings.virMassShots, defaultmapsettings.namesStroke, defaultmapsettings.massStroke),
                        m.setDrawingScale(ogario.viewScale, defaultSettings.namesScale, defaultSettings.massScale, defaultSettings.virMassScale, defaultSettings.strokeScale),
                        ctx.globalAlpha = defaultSettings.textAlpha, defaultmapsettings.noNames || f && defaultmapsettings.autoHideNames || l && defaultmapsettings.hideMyName || d && defaultmapsettings.hideTeammatesNames || m.drawNick(ctx, defaultSettings.namesColor, defaultSettings.namesFontFamily, defaultSettings.namesFontWeight, defaultSettings.namesStrokeColor),
                        !defaultmapsettings.showMass || f && defaultmapsettings.autoHideMass || l && defaultmapsettings.hideMyMass || defaultmapsettings.hideEnemiesMass && !l && !r || m.drawMass(ctx, defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, defaultSettings.massStrokeColor) && (window.ExternalScripts && window.legendmod5.mergeTimer && m.drawMerge(ctx, defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, defaultSettings.massStrokeColor));
                }
            }
        },*/
        setVirusColor(size) {
            const floor = Math.floor(size * size / 100);
            if (floor > 183) {
                return '#C80000';
            }
            return defaultSettings.virusColor;
        },
        setVirusStrokeColor(size) {
            /* against the player you control: the selected unit while it has own cells (compareCells,
             * as its split ranges and stats), also with the main player dead; else the main player */
            const _lmVu = ogario._lmUnitPlaying ? getActiveSpect(window.multiboxPlayerEnabled) : null;
            const _lmVp = _lmVu || ogario;
            if ((ogario.play || _lmVp !== ogario) && _lmVp.playerMaxMass !== 0) {
                const floor = Math.floor(size * size / 100);
                const _lmVDiv = this.selectBiggestCell ? _lmVp.playerMaxMass : _lmVp.playerMinMass;
                if (!_lmVDiv) return defaultSettings.virusStrokeColor;
                const biggestCell = floor / _lmVDiv;
                if (biggestCell > 0.76) {
                    return '#FFDC00';
                }
                /* #137: harmless (the theme's virusHarmlessColor, pink by default, as Delta) when that
                 * player already has the most cells: the virus cannot pop it, touching it only eats it */
                const _lmVn = _lmVu ? (_lmVu._lmOwn ? _lmVu._lmOwn.length : 0) : ogario.playerCells.length;
                if (_lmVn > 0 && _lmVn >= this.lmMaxPlayerCells()) {
                    return defaultSettings.virusHarmlessColor || '#ff69b4';
                }
                return '#C80000';
            }
            return defaultSettings.virusStrokeColor;
        },
        /* The most cells a player can have (a virus cannot pop a player that has them all): the agar.io
         * client configuration's maxPlayerCells on agar.io (getAgarGameplayCapabilities, a local
         * prediction, config-values.js), else 16. Read per virus per frame, so the value is kept for
         * one second (and while the server type and game mode stay the same): no capability snapshot
         * is built per frame. The same rule as autoplay's _apMaxCells (autoplay.js, #129 AP-17). */
        lmMaxPlayerCells() {
            const LM = window.legendmod;
            const now = Date.now();
            const memo = this._lmMaxCellsMemo || (this._lmMaxCellsMemo = { at: -Infinity, type: '', mode: '', n: 16 });
            const type = LM ? String(LM.serverType || '') : '';
            const mode = LM ? String(LM.gameMode || '') : '';
            if (now - memo.at < 1000 && memo.type === type && memo.mode === mode) return memo.n;
            memo.at = now;
            memo.type = type;
            memo.mode = mode;
            const cap = type === 'agario' && typeof window.getAgarGameplayCapabilities === 'function' ? window.getAgarGameplayCapabilities(undefined) : null;
            const m = cap ? cap.maxPlayerCells : null;
            memo.n = typeof m === 'number' && Number.isSafeInteger(m) && m > 0 ? m : 16;
            return memo.n;
        },
        setAutoHideCellInfo(t) {
            return t <= 40 || ogario.viewScale < 0.5 && t < 550 && t < 25 / ogario.viewScale;
        },
    });
    window._lmCore_app_cell_style = true;
})();
