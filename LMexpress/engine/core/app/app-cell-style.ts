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
                if (_lmVn > 0 && _lmVn >= this.lmMaxPlayerCells(_lmVp)) {
                    return defaultSettings.virusHarmlessColor || '#ff69b4';
                }
                return '#C80000';
            }
            return defaultSettings.virusStrokeColor;
        },
        /* The most cells a player can have, the one value of the piece limit: the harmless virus above
         * (a virus cannot pop a player that has them all), the stats line's "n/limit" (app-hud.js), the
         * x16 / non16 sounds (mb-camera-hud.js lmPieceSound) and autoplay's virus check (autoplay.js).
         * On agar.io: the client configuration's maxPlayerCells (getAgarGameplayCapabilities, a local
         * prediction, config-values.js), else 16; read per virus per frame, so it is kept for one second
         * (and while the server type and game mode stay the same): no capability snapshot per frame.
         * Elsewhere no server announces its limit (no private-server, Expanding Land or other protocol
         * carries one; private servers run 16, 32, 64...): it is learnt per connection, the most own
         * cells that player's connection has shown (lmPieceCount), at least 16. A new connection (a
         * reconnect, another server) learns it again.
         * p: the player (the main client or a multibox unit); none: the main client. */
        /** @param {LmConnection | LmMbUnit} [p] @returns {number} */
        lmMaxPlayerCells(p?: LmConnection | LmMbUnit) {
            const LM = window.legendmod;
            const type = LM ? String(LM.serverType || '') : '';
            if (type === 'agario') {
                const now = Date.now();
                const memo = this._lmMaxCellsMemo || (this._lmMaxCellsMemo = { at: -Infinity, type: '', mode: '', n: 16, known: false });
                const mode = String(LM.gameMode || '');
                if (now - memo.at < 1000 && memo.type === type && memo.mode === mode) return memo.n;
                memo.at = now;
                memo.type = type;
                memo.mode = mode;
                const cap = typeof window.getAgarGameplayCapabilities === 'function' ? window.getAgarGameplayCapabilities(undefined) : null;
                const m = cap ? cap.maxPlayerCells : null;
                memo.known = typeof m === 'number' && Number.isSafeInteger(m) && m > 0;
                memo.n = memo.known ? /** @type {number} checked just before */ ((m) as number) : 16;
                return memo.n;
            }
            const who = p || LM;
            const seen = who && who._lmPieceGen === this._lmPieceGenOf(who) ? (who._lmPieceMax || 0) : 0;
            return seen > 16 ? seen : 16;
        },
        /* whether lmMaxPlayerCells(p) is the limit the client configuration names (agar.io's
         * maxPlayerCells), not the fallback 16 or the most cells seen on this connection: the stats
         * line marks the other ones as inferred (n/~16, #210 SET-R01) */
        /** @param {LmConnection | LmMbUnit} [p] @returns {boolean} */
        lmMaxPlayerCellsKnown(p?: LmConnection | LmMbUnit): boolean {
            this.lmMaxPlayerCells(p);
            const LM = window.legendmod;
            return !!(LM && String(LM.serverType || '') === 'agario' && this._lmMaxCellsMemo && this._lmMaxCellsMemo.known);
        },
        /* the learning of lmMaxPlayerCells: n own cells of player p now (called with every own-cell count
         * of the main client and of each multibox unit, lmPieceSound); kept per connection generation */
        /** @param {LmConnection | LmMbUnit} p @param {number} n */
        lmPieceCount(p: LmConnection | LmMbUnit, n: number) {
            const gen = this._lmPieceGenOf(p);
            if (p._lmPieceGen !== gen) {
                p._lmPieceGen = gen;
                p._lmPieceMax = 0;
            }
            if (n > (p._lmPieceMax || 0)) p._lmPieceMax = n;
        },
        /* a player's connection generation: the main client's _connectSeq, a Spect unit's
         * connectionGeneration (a Spect has no _connectSeq; as lmNativeServerNow) */
        /** @param {LmConnection | LmMbUnit} p @returns {number} */
        _lmPieceGenOf(p: LmConnection | LmMbUnit): number {
            return p._connectSeq === undefined && typeof p.connectionGeneration === 'number' ? p.connectionGeneration : (p._connectSeq || 0);
        },
        setAutoHideCellInfo(t) {
            return t <= 40 || ogario.viewScale < 0.5 && t < 550 && t < 25 / ogario.viewScale;
        },
    });
    window._lmCore_app_cell_style = true;
})();
