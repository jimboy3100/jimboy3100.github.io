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
            const _lmVp = ogario._lmUnitPlaying && getActiveSpect(window.multiboxPlayerEnabled) || ogario;
            if ((ogario.play || _lmVp !== ogario) && _lmVp.playerMaxMass !== 0) {
                const floor = Math.floor(size * size / 100);
                const _lmVDiv = this.selectBiggestCell ? _lmVp.playerMaxMass : _lmVp.playerMinMass;
                if (!_lmVDiv) return defaultSettings.virusStrokeColor;
                const biggestCell = floor / _lmVDiv;
                if (biggestCell > 0.76) {
                    return '#FFDC00';
                }
                return '#C80000';
            }
            return defaultSettings.virusStrokeColor;
        },
        setAutoHideCellInfo(t) {
            return t <= 40 || ogario.viewScale < 0.5 && t < 550 && t < 25 / ogario.viewScale;
        },
    });
    window._lmCore_app_cell_style = true;
})();
