// @ts-check
/* render-2d-overlays.js — ghost cells, pre-drawn sprites, countFps, the frame loop render and init.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (drawHelpers..init); the other painters are
 * in the render-2d-*.js files loaded just before it (ARCH-OVERLAYS-SPLIT, render/README.md).
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var application = window.application;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawGhostCells(this: DrawRender2D, fallbackCtx?: CanvasRenderingContext2D) {
            if (defaultmapsettings.showGhostCells) {
                var ghostsCells = LM.ghostCells;
                if (!ghostsCells.length) return;
                /* An agar.io list (opcode 69, rawX) that has not come again for LM_GHOST_LIST_MAX_AGE:
                 * its players may be anywhere by now, so no ghost is drawn and no area is said to
                 * be covered by it (the lag margin grew past every view, so old ghosts were drawn
                 * everywhere). */
                var _ghostNow = Date.now();
                if (lmGhostListExpired(LM, _ghostNow)) return;
                /* Both renderers use the same matcher and visible geometry. Pixi draws
                 * on its under-cell layer; if its mask cannot be drawn, finish the whole
                 * ghost pass on the original Canvas2D context without matching twice. */
                var _showSkins = lmSkinsShown();

                /* Culled by the frame's view box (LM.camMin/Max: the camera's box of this frame,
                 * grown by calMinMax), the box the cells are culled by (isInView). It was built
                 * again here from camX/Y and moved to the main player's view (LM.viewX/Y) when the
                 * two were half a screen apart, so with the camera on a distant unit (or framing
                 * several) the ghosts on screen were culled and the ones round the main player
                 * kept. The camera, then the main view, stand in only when that box is not there. */
                var _vMinX = LM.camMinX, _vMinY = LM.camMinY, _vMaxX = LM.camMaxX, _vMaxY = LM.camMaxY;
                if (!(Number.isFinite(_vMinX) && Number.isFinite(_vMinY) && Number.isFinite(_vMaxX) && Number.isFinite(_vMaxY) &&
                    _vMinX <= _vMaxX && _vMinY <= _vMaxY)) {
                    var _cullingScale = this.scale || 1;
                    var _halfW = this.canvasWidth / _cullingScale / 2;
                    var _halfH = this.canvasHeight / _cullingScale / 2;
                    var _cx = this.camX, _cy = this.camY;
                    if (!Number.isFinite(_cx) || !Number.isFinite(_cy)) { _cx = LM.viewX || 0; _cy = LM.viewY || 0; }
                    _vMinX = _cx - _halfW; _vMaxX = _cx + _halfW;
                    _vMinY = _cy - _halfH; _vMaxY = _cy + _halfH;
                }

                /* The ghosts in view (standard viewport culling: skip if fully outside view),
                 * sorted by x into _gS (their x, y and size squared in _gX, _gY, _gR2);
                 * _gSlot[list index] is the ghost's place there (-1: not in view). Kept between
                 * frames. */
                var _gN = ghostsCells.length;
                var _gS = this._lmGhostS = _lmMbGrow(this._lmGhostS || new Int32Array(16), _gN);
                var _gSlot = this._lmGhostSlot = _lmMbGrow(this._lmGhostSlot || new Int32Array(16), _gN);
                var _gKind = _lmGhostKind = _lmMbGrow(_lmGhostKind, _gN), _gNames = _lmGhostNames, _gMe = _lmGhostMe = _lmMbGrow(_lmGhostMe, _gN);
                var _gX = _lmGhostX = _lmMbGrow(_lmGhostX, _gN);
                var _gY = _lmGhostY = _lmMbGrow(_lmGhostY, _gN);
                var _gR2 = _lmGhostR2 = _lmMbGrow(_lmGhostR2, _gN);
                var _gv = 0, _gMaxSz = 0, _gj;
                for (var length = 0; length < _gN; length++) {
                    _gSlot[length] = -1;
                    var ghost = ghostsCells[length];
                    if (!ghost) continue;
                    var x = ghost.x;
                    var y = ghost.y;
                    var sz = ghost.size || 50;
                    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                    if (x + sz < _vMinX || x - sz > _vMaxX || y + sz < _vMinY || y - sz > _vMaxY) {
                        continue;
                    }
                    if (sz > _gMaxSz) _gMaxSz = sz;
                    for (_gj = _gv++; _gj > 0 && _gX[_gj - 1] > x; _gj--) {
                        _gS[_gj] = _gS[_gj - 1];
                        _gX[_gj] = _gX[_gj - 1];
                        _gY[_gj] = _gY[_gj - 1];
                        _gR2[_gj] = _gR2[_gj - 1];
                    }
                    _gS[_gj] = length;
                    _gX[_gj] = x;
                    _gY[_gj] = y;
                    _gR2[_gj] = sz * sz;
                }
                for (_gj = 0; _gj < _gv; _gj++) {
                    length = _gS[_gj];
                    _gSlot[length] = _gj;
                    /* The name of an opcode-69 ghost is the leaderboard's (its label): 1 named, 2
                     * unnamed (an unnamed player's row), 3 named or unnamed (below); 0 not known
                     * (another server's list, or no row for it). Its row is the one of the board in effect when the list came,
                     * only while nothing says the order changed (lmGhostRowLevel: the current board
                     * may have moved since); the main player's row (id 'isPlayer') is taken as his
                     * ghost only when the next board showed it at that rank too (2: the two boards
                     * agree, stronger evidence, not proof), else it is a hypothesis like a name (1). */
                    var _gLv = ghostsCells[length].rawX !== undefined ? lmGhostRowLevel(LM, length) : 0;
                    var _gRow = _gLv && LM._lmGhostRows ? LM._lmGhostRows[length] : null, _gRow2 = _gLv === 3 && LM._lmGhostRowsNext ? LM._lmGhostRowsNext[length] : null;
                    var _gN2 = _gRow2 && _gRow2.nick ? _gRow2.nick : '';
                    _gNames[_gj] = _gRow && _gRow.nick ? _gRow.nick : '';
                    _lmGhostAlt[_gj] = _gN2;
                    /* one of two rows (3): two names, or a named row and an unnamed one (kind 3:
                     * that name or none) */
                    if (_gRow2 && !_gNames[_gj] && _gN2) { _gNames[_gj] = _gN2; _lmGhostAlt[_gj] = ''; }
                    _gKind[_gj] = !_gRow ? 0 : _gRow2 && !_gN2 !== !(_gRow.nick) ? 3 : _gNames[_gj] ? 1 : 2;
                    _gMe[_gj] = !_gRow ? 0 : _gRow2 ? (_gRow.id === 'isPlayer' || _gRow2.id === 'isPlayer' ? 1 : 0) : _gRow.id === 'isPlayer' ? _gLv : 0;
                }
                /* Skip the ghost when the real player is on screen: his cells lie inside the ghost's
                 * radius (LM.cellsId never existed, so this never ran). Only cells that can be his
                 * count (LM_GHOST_ID_MIN / MAX: their mass, summed per connection, is about his;
                 * proximity alone hid the ghost behind another player's cell): with a named ghost
                 * a cell with that server name (an unnamed cell is not his: it hid the ghost of a
                 * named player nearby), with an unnamed one an unnamed cell, with a ghost of
                 * another server any player cell; own and unit cells whatever their name. Cells of
                 * a name or of no name are grouped into players first (two players of one nick or
                 * two unnamed players are not added up; two of about his mass: drawn; pieces are one
                 * player's by one server colour on one connection, copies by the hide step's match,
                 * not by being near each other). Own and unit cells count only with the ghost's
                 * name, or for the row the leaderboard marks as the main player's (taken as his only
                 * when the next board shows it there too; else weighed against the other players
                 * there; the main connection's cells only while its updates are fresh). A cell of a Full
                 * Map spectator whose orientation is not verified, or that is stalled (_lmMbFeeds:
                 * not drawn, maybe mirrored or frozen; the frame's hide step test), hides nothing;
                 * an unverified or stalled unit's own cells neither (drawn where they may be wrong).
                 * Ejected mass never hides a ghost (a blob of 40+ is no player cell). A split
                 * player's pieces out of
                 * the ghost count too (LM_GHOST_REACH): own and unit cells, or a named ghost's
                 * name, within the reach with one of them inside it (for a name his group's biggest
                 * piece). A removed cell or a copy hidden by the hide step without a drawn copy in
                 * front of it hides nothing. One pass over LM.cells
                 * (_lmGhostMatch), not one per ghost. (The hide step's search index is not used: it is built only with other
                 * connections and only in frames that search a copy, and it holds the cells by
                 * their server positions moved on in time, not by where they are drawn.) */
                var _gSps = window.spects, _gConn = Math.max(1, _lmMbFeed.length);
                for (var _gs = 0; _gSps && _gs < _gSps.length; _gs++) {
                    if (_gSps[_gs] && _gSps[_gs].number >= _gConn) _gConn = (_gSps[_gs].number | 0) + 1;
                }
                /* each spectator's socket generation: a cell of an older one hides nothing */
                var _gGen = _lmGhostGen = _lmMbGrow(_lmGhostGen, _gConn);
                _gGen.fill(NaN, 0, _gConn);
                for (_gs = 0; _gSps && _gs < _gSps.length; _gs++) {
                    var _gSn = _gSps[_gs] && _gSps[_gs].number;
                    if (_gSn > 0 && _gSn < _gConn && Number.isFinite(_gSps[_gs].connectionGeneration)) _gGen[_gSn] = _gSps[_gs].connectionGeneration;
                }
                /* the main connection's: its cells carry the connection number (_lmGen = _connectSeq) */
                _gGen[0] = LM._connectSeq || 0;
                /* The main connection's cells stand for a player under an opcode-69 ghost only while
                 * its world updates are fresh (lmSrcMainFresh: the reconciliation's and the coverage's
                 * test, the last whole, valid world update; 0 on a new connection until its first).
                 * _lmMbFeeds takes the main connection as it is (its cells stay drawn and steered):
                 * through a stall they are frozen where the player was, no evidence he is there.
                 * Evaluated once per frame. Lists of other servers (no rawX) as before. */
                var _gMainOk = !(ghostsCells[0] && ghostsCells[0].rawX !== undefined) || lmSrcMainFresh(_ghostNow);
                /* the bound of his mass grows with the list's age (lmGhostMassMax) */
                if (_gv) _lmGhostMatch(LM.cells, _gv, _gMaxSz, _gConn, lmGhostMassMax(LM.ghostCellsTime > 0 ? Math.max(0, _ghostNow - LM.ghostCellsTime) : NaN), _gMainOk);

                this.ctx.beginPath();
                /* Info (skin, nick) is drawn after the ghost fill: drawn inside this loop it
                 * sat under the translucent glow of the fill. One list kept between frames, _gInfoN
                 * its numbers this frame (setting its length to 0 let the next push allocate again) */
                var _ghostInfo = this._lmGhostInfo || (this._lmGhostInfo = []), _gInfoN = 0;
                /* Where the server sends every player cell to a connection whose positions are
                 * right (the main server view, the server views of verified open spectators and
                 * units), filled once per frame on the first ghost that needs it. A ghost there
                 * without its player's cell is stale (he died or moved since the list): with the
                 * list's age the player may have moved LM_GHOST_TOL0 + LM_GHOST_SPEED per ms
                 * (spect.js), so the area is shrunk by that much. */
                var _ghostCov = this._lmGhostCov || (this._lmGhostCov = []);
                var _ghostCovF = false;
                var _ghostLag = LM.ghostCellsTime > 0 ? (typeof LM_GHOST_TOL0 === 'number' ? LM_GHOST_TOL0 : 60) +
                    (typeof LM_GHOST_SPEED === 'number' ? LM_GHOST_SPEED : 0.5) * Math.max(0, _ghostNow - LM.ghostCellsTime) : NaN;
                for (length = 0; length < _gN; length++) {
                    _gj = _gSlot[length];
                    if (_gj < 0) continue;
                    ghost = ghostsCells[length];
                    x = ghost.x;
                    y = ghost.y;
                    sz = ghost.size || 50;

                    /* his cells are there (_lmGhostMatch) */
                    if (_lmGhostHit[_gj] === 1) {
                        continue;
                    }
                    /* The main view is authoritative: the server sends every cell in it.
                     * If the main view is fresh and covers the ghost, and the matcher did
                     * not identify the ghost's player, the ghost is stale — either the
                     * player died or the cells nearby are other players. Spectator views
                     * are not authoritative (they may miss cells), so the conservative
                     * "no cells nearby" check applies only to them. */
                    if (_ghostLag === _ghostLag) {
                        /* Build the coverage arrays once per frame */
                        if (!_ghostCovF) {
                            _ghostCovF = true;
                            _ghostCov.length = 0;
                            /* the main server view only while the main socket's world updates are
                             * fresh (lmSrcMainFresh, the reconciliation's test; its last one is 0 on
                             * a new connection until that one's first) and its last one came at most
                             * LM_GHOST_COV_SLACK before the list: four finite numbers were taken
                             * as coverage through a stall of the main socket */
                            var _gMw = LM._lmLastWorldUpdate;
                            this._lmGhostMainCov = false;
                            if (Number.isFinite(LM.srvViewMinX) && Number.isFinite(LM.srvViewMinY) && Number.isFinite(LM.srvViewMaxX) && Number.isFinite(LM.srvViewMaxY) &&
                                /* _gMw: undefined before the first world update, which fails the >= test */
                                lmSrcMainFresh(_ghostNow) && /** @type {number} */ ((_gMw) as number) >= LM.ghostCellsTime - LM_GHOST_COV_SLACK) {
                                _ghostCov.push(LM.srvViewMinX, LM.srvViewMinY, LM.srvViewMaxX, LM.srvViewMaxY);
                                this._lmGhostMainCov = true;
                            }
                            /* one array kept between frames (it made two new ones per spectator) */
                            var _gRect = this._lmGhostCovR || (this._lmGhostCovR = [0, 0, 0, 0]);
                            if (_gSps) for (_gs = 0; _gs < _gSps.length; _gs++) {
                                var _gSp = _gSps[_gs];
                                if (!_gSp || typeof _gSp._lmServerViewDisplay !== 'function') continue;
                                /* its view says something only while it is fresh: a spectator covers
                                 * an area when its last world update came at most LM_GHOST_COV_SLACK
                                 * before the list and less than LM_GHOST_COV_MAX_AGE ago (a stalled
                                 * socket kept its last camera for good). The time of its last whole
                                 * world update (_lmWorldStamp), not of its last packet: a socket that
                                 * still gets packets but no world update has no current view. */
                                /* (on its own clock, performance.now(): #125 NET-10) */
                                if (typeof _gSp._lmCoverageOk === 'function' ? !_gSp._lmCoverageOk() : (!_gSp._lmFeedOk() || !_gSp.isSocketOpen())) continue;
                                /* a source the reconciliation leaves out (lmSrcContributes, the frame's
                                 * hide step test: stalled against the main socket, no world update for
                                 * LM_MB_STALL_MS, a dead player's view, no world update on this socket
                                 * yet) draws none of its cells, so its view cannot say a player is not there */
                                if (!lmSrcContributes(_gSp, _ghostNow)) continue;
                                var _gW = typeof _gSp._lmWorldStamp === 'function' ? _gSp._lmWorldStamp() : _gSp.time;
                                if (!(_gW >= LM.ghostCellsTime - LM_GHOST_COV_SLACK && _ghostNow - _gW < LM_GHOST_COV_MAX_AGE)) continue;
                                var _gR = _gSp._lmServerViewDisplay(_gRect);
                                if (_gR) _ghostCov.push(_gR[0], _gR[1], _gR[2], _gR[3]);
                            }
                        }
                        /* The main view is authoritative (every cell there): if it covers
                         * the ghost, the ghost is stale regardless of nearby cells */
                        if (this._lmGhostMainCov) {
                            if (x > _ghostCov[0] + _ghostLag && y > _ghostCov[1] + _ghostLag &&
                                x < _ghostCov[2] - _ghostLag && y < _ghostCov[3] - _ghostLag) continue;
                        }
                        /* For spectator-only coverage: only stale when no cell was found
                         * near the ghost (cells nearby means the matcher was uncertain,
                         * not that the player left). */
                        if (_lmGhostCnt[_gj] === 0 && _lmGhostCntH[_gj] === 0) {
                            var _ghostStale = false;
                            for (var _gk = 0; _gk < _ghostCov.length; _gk += 4) {
                                if (x > _ghostCov[_gk] + _ghostLag && y > _ghostCov[_gk + 1] + _ghostLag &&
                                    x < _ghostCov[_gk + 2] - _ghostLag && y < _ghostCov[_gk + 3] - _ghostLag) { _ghostStale = true; break; }
                            }
                            if (_ghostStale) continue;
                        }
                    }

                    /* EXPANDING LAND: deform ghost cell position (jelly ON = no-op) */
                    var _ghostPt = this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                    x = _ghostPt.x;
                    y = _ghostPt.y;

                    this.ctx.moveTo(x, y);
                    this.ctx.arc(x, y, sz, 0, this.pi2, false);
                    _ghostInfo[_gInfoN++] = length;
                    _ghostInfo[_gInfoN++] = x;
                    _ghostInfo[_gInfoN++] = y;
                    _ghostInfo[_gInfoN++] = sz;
                }
                this.ctx.fillStyle = defaultSettings.ghostCellsColor;
                this.ctx.globalAlpha = defaultSettings.ghostCellsAlpha;
                this.ctx.shadowColor = defaultSettings.ghostCellsColor;
                this.ctx.shadowBlur = 40;
                this.ctx.shadowOffsetX = 0;
                this.ctx.shadowOffsetY = 0;
                var _pxGhost = /** @type {LmPixiCtx2D} */ ((this.ctx) as LmPixiCtx2D);
                if (typeof _pxGhost._lmGhostFill === 'function') {
                    if (_pxGhost._lmGhostFill() === false && fallbackCtx && fallbackCtx !== this.ctx) {
                        _pxGhost.globalAlpha = 1;
                        _pxGhost.shadowBlur = 0;
                        this.ctx = fallbackCtx;
                        this.ctx.beginPath();
                        for (var _gf = 0; _gf < _gInfoN; _gf += 4) {
                            var _gx = _ghostInfo[_gf + 1], _gy = _ghostInfo[_gf + 2];
                            this.ctx.moveTo(_gx, _gy);
                            this.ctx.arc(_gx, _gy, _ghostInfo[_gf + 3], 0, this.pi2, false);
                        }
                        this.ctx.fillStyle = defaultSettings.ghostCellsColor;
                        this.ctx.globalAlpha = defaultSettings.ghostCellsAlpha;
                        this.ctx.shadowColor = defaultSettings.ghostCellsColor;
                        this.ctx.shadowBlur = 40;
                        this.ctx.shadowOffsetX = 0;
                        this.ctx.shadowOffsetY = 0;
                        this.ctx.fill();
                    }
                } else {
                    this.ctx.fill();
                }
                this.ctx.globalAlpha = 1;
                this.ctx.shadowBlur = 0;
                if (_gInfoN) {
                    this.ctx.textAlign = 'center';
                    this.ctx.fillStyle = defaultSettings.namesColor;
                    this.ctx.strokeStyle = defaultSettings.namesStrokeColor;
                    this.ctx.lineWidth = 4;
                    for (var _gi = 0; _gi < _gInfoN; _gi += 4) {
                        length = _ghostInfo[_gi];
                        var ghost = ghostsCells[length];
                        x = _ghostInfo[_gi + 1];
                        y = _ghostInfo[_gi + 2];
                        sz = _ghostInfo[_gi + 3];
                        /* World-space size: the context is already scaled by this.scale, so the
                         * old "* this.scale * 4" made the on-screen size grow with scale squared. */
                        this.nickScale = 1;
                        this.fontSize = Math.max(sz * 0.3, 26);
                        this.nickSize = ~~(this.fontSize * this.nickScale);
                        this.ctx.font = defaultSettings.namesFontWeight + " " + this.nickSize + "px " + defaultSettings.namesFontFamily;
                        var angle = Math.PI * 0.8;

                        /* Its player by the matcher's evidence (lmGhostName: the list's own row while
                         * nothing says the board order changed), never the current board's row of its
                         * rank: that row is another player's once ranks move (Beta's skin was drawn at
                         * Alpha's ghost). Not known: the generic label, no skin. No record field
                         * names an opcode-69 ghost (ghost.nick was never set). */
                        var _gName = lmGhostName(LM, length);
                        var ghostNick = _gName !== null ? _gName : lmT('game2.ghostCell');
                        /* Cache cleaned text on ghost cell — only recompute when nick changes */
                        if (!ghost._cleanedText || ghost._cleanedNick !== ghostNick) {
                            ghost._cleanedNick = ghostNick;
                            ghost._cleanedText = removeEmojis(ghostNick); // canvas text: no HTML escaping
                        }
                        this.ghostcellstext = ghost._cleanedText;
                        /* skin first, nick on top of it (a player's name only, never the generic label) */
                        if (_showSkins && _gName) {
                            var node = application.getCustomSkin(ghostNick, "#000000", undefined, true);
                            if (node) {
                                this.ctx.drawImage(node, x - sz, y - sz, sz * 2, sz * 2);
                            }
                        }
                        if (defaultmapsettings.ghostCellsNames) {
                            if (defaultmapsettings.fitLongNames && this.ghostcellstext && sz > 0) {
                                var ghostW = this.ctx.measureText(this.ghostcellstext).width;
                                var maxGhostW = sz * 2 * 1.4;
                                if (ghostW > maxGhostW && maxGhostW > 0) {
                                    var fitSz = Math.max(8, ~~(this.nickSize * (maxGhostW / ghostW)));
                                    this.ctx.font = defaultSettings.namesFontWeight + " " + fitSz + "px " + defaultSettings.namesFontFamily;
                                }
                            }
                            this.drawTextAlongArc(this.ctx, this.ghostcellstext, x, y, sz * this.pi2 / 6, angle, defaultmapsettings.namesStroke);
                        }
                    }
                }
            }
        },
        preDrawPellet() {
            this.pellet = null;
            var size = 10 + defaultSettings.foodSize;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 2 * size;
            canvas.height = 2 * size;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.beginPath();
            ctx.arc(size, size, size, 0, this.pi2, false);
            ctx.fillStyle = defaultSettings.foodColor;
            ctx.fill();
            this.pellet = new Image();
            this.pellet.src = canvas.toDataURL();
            canvas = null;
        },
        preDrawCellsColors(color) {
            /* no disc for a string that is no colour: the canvas would ignore it and cache black */
            if (lmColorInt(color) < 0) return;
            /* Store canvas directly — drawImage() accepts <canvas> as source.
             * Eliminates PNG encode (toDataURL) + async Image decode per color. */
            var size = 128;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 2 * size;
            canvas.height = 2 * size;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.beginPath();
            ctx.arc(size, size, size, 0, this.pi2, false);
            ctx.fillStyle = color;
            ctx.fill();
            /* Cap the cache (~256 KB per colour; random-colour servers have no limit). */
            if (!this._cellsColoredKeys) this._cellsColoredKeys = [];
            if (!this.cellsColored[color]) this._cellsColoredKeys.push(color);
            this.cellsColored[color] = canvas;
            while (this._cellsColoredKeys.length > 256) {
                delete this.cellsColored[/** @type {string} */ ((this._cellsColoredKeys.shift()) as string)]; /* length > 256 */
            }
        },
        /* the teammate indicator pictures; a canvas without a 2D context (refused or lost) keeps the
         * pictures there are and draws none (#211 review: setTheme calls this at the start) */
        preDrawIndicator() {
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 90;
            canvas.height = 50;
            var ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = '#000000';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(90, 0);
            ctx.lineTo(45, 50);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            this.indicator = new Image();
            this.indicator.src = canvas.toDataURL();
            canvas = null;
            /* setIndicatorColor() only calls this function: redraw the heart
             * and smile too so they follow the new colour. */
            this.preDrawHeartIndicator();
            this.preDrawSmileIndicator();
        },
        preDrawSmileIndicator() {
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 150;
            canvas.height = 150;
            var ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = defaultSettings.teammatesIndColor;
            ctx.beginPath();

            ctx.arc(75, 75, 50, 0, Math.PI * 2, true); // Outer circle
            ctx.moveTo(110, 75);
            ctx.arc(75, 75, 35, 0, Math.PI, false);  // Mouth (clockwise)
            ctx.moveTo(65, 65);
            ctx.arc(60, 65, 5, 0, Math.PI * 2, true);  // Left eye
            ctx.moveTo(95, 65);
            ctx.arc(90, 65, 5, 0, Math.PI * 2, true);  // Right eye
            ctx.stroke();
            this.smileIndicator = new Image();
            this.smileIndicator.src = canvas.toDataURL();
            canvas = null;
        },
        preDrawHeartIndicator() {
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 50;
            canvas.height = 50;
            var ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = '#000000';
            var d = Math.min(canvas.width, canvas.height);
            var k = 0;
            ctx.beginPath();

            ctx.moveTo(k, k + d / 4);
            ctx.quadraticCurveTo(k, k, k + d / 4, k);
            ctx.quadraticCurveTo(k + d / 2, k, k + d / 2, k + d / 4);
            ctx.quadraticCurveTo(k + d / 2, k, k + d * 3 / 4, k);
            ctx.quadraticCurveTo(k + d, k, k + d, k + d / 4);
            ctx.quadraticCurveTo(k + d, k + d / 2, k + d * 3 / 4, k + d * 3 / 4);
            ctx.lineTo(k + d / 2, k + d);
            ctx.lineTo(k + d / 4, k + d * 3 / 4);
            ctx.quadraticCurveTo(k, k + d / 2, k, k + d / 4);

            ctx.fill();
            ctx.stroke();
            this.heartIndicator = new Image();
            this.heartIndicator.src = canvas.toDataURL();
            canvas = null;
        },
        /* frames shown per second (submitted or Canvas, not failed ones), counted always: the FPS
         * stat only shows it (showStatsFPS, app-core.js); the merge timer beat hint (anti.js
         * celltimer), the commander animation (60 / fps) and the render time window read it too.
         * The window closes before this frame counts and is normalised by its real length; a
         * clock going back starts a new one */
        countFps() {
            var now = performance.now(), last = this.fpsLastRequest;
            if (last == null || !isFinite(last) || now < last) { this.fpsLastRequest = last = now; this.renderedFrames = 0; }
            var el = now - last;
            if (el >= 1000) {
                this.fps = Math.round(this.renderedFrames * 1000 / el);
                this.renderedFrames = 0;
                this.renderingDelay = 0;
                this.fpsLastRequest = this.fpsAt = now;
            }
            this.renderedFrames++;
        },
        /* #214: fps while it is a live count, else 0 (the phone stats line shows "--" then): its window
         * closed less than 2 s ago, the window counted now is the one that followed it (fpsAt, set
         * only with fps: a reset of the count at a resume, or a clock going back, starts a window that
         * did not make fps, so the value of before the pause is not shown again before a new second
         * is counted) and the page is not hidden. No count of its own: countFps's */
        fpsShown() {
            var at = this.fpsAt, fps = Number(this.fps) || 0;
            if (typeof at !== 'number' || this.fpsLastRequest !== at || !(fps > 0)) return 0;
            if (typeof document !== 'undefined' && document.hidden) return 0;
            var age = performance.now() - at;
            return age >= 0 && age < 2000 ? fps : 0;
        },
        //'renderFrame': async function() { //Sonia5
        //await this.sleep(4); //Sonia5				
        render() {
            /* one frame at a time: a direct call while a frame is pending and a call from inside a
             * frame are dropped (they started a second requestAnimationFrame chain) */
            if (drawRender._lmRendering || drawRender._lmRafPending) return;
            drawRender._lmRendering = true;
            /* the frame time requestAnimationFrame passes (jelly step cadence): it follows the
             * display refresh, the time the callback starts drifts with main thread work */
            drawRender._lmRafTs = +arguments[0] || 0;
            /* the role timing's RAF rows and outer scopes (core/world/profiler-net.js; off: this one check) */
            var _lmN = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null, _lmT0 = -1;
            /* a throwing profiler never costs the frame (LM-R01, #225 3A): this frame is then not timed */
            if (_lmN) { try { _lmT0 = _lmN.rafIn(drawRender._lmRafTs, +defaultmapsettings.fpsLimit); } catch (_lmNiE) { _lmN = null; } }
            /* #136 LAT-01: the shared 40 ms net tick's slot when a busy main thread held its timer
             * back (spect/net-tick.js due; on time: one clock read). An entry's error goes the
             * timer's way (thrown in a task of its own), not through this frame. */
            if (typeof lmNetTick !== 'undefined') {
                try { lmNetTick.due(); } catch (_lmTe) { setTimeout(function () { throw _lmTe; }, 0); }
            }
            /* Replay Studio rebuilds a seek or a step backwards in slices: the last frame stays on
             * screen until the world of the target is complete (0 except while a rebuild runs; an
             * end time, so it can never hold the picture for good) */
            var _lmHold = window._lmReplayHoldUntil;
            if (_lmHold && performance.now() < _lmHold) {
                drawRender._lmNextDrawAt = null; /* the FPS limit starts again from the next drawn frame */
                if (_lmN) { try { _lmN.rafOut(_lmT0, 2); } catch (e) { } } /* a Replay Studio hold (#225 PROF-09) */
                drawRender._lmRendering = false;
                drawRender._lmScheduleFrame();
                return;
            }
            /* Optional FPS limit (setting "FPS limit", 0 = off; _lmFrameDue): skip this display
             * refresh when it is not due yet. Camera and zoom use the real frame time, so movement
             * speed does not change. */
            if (!drawRender._lmFrameDue(drawRender._lmRafTs)) {
                if (_lmN) { try { _lmN.rafOut(_lmT0, 1); } catch (e) { } } /* an FPS-limit skip (#225 PROF-09) */
                drawRender._lmRendering = false;
                drawRender._lmScheduleFrame();
                return;
            }
            /* Always schedule the next frame (the finally below): one exception in renderFrame()
             * used to stop rendering permanently (frozen game). */
            var _lmFzDiag = window.clientProfiler && window.clientProfiler.freeze;
            var _lmFzOuter = 0, _lmPrepared = false, _lmOuterFailed = false;
            var _lmPrepEvidence: LmDiagEvidenceMap | null = null;
            try { if (_lmFzDiag && _lmFzDiag.diagnosticOnly && _lmFzDiag.enterScope) _lmFzOuter = _lmFzDiag.enterScope(2, 0); } catch (e) { }
            try {
                /* phones (LMmobile.js): their fainter grid and smaller food only while the frame is
                 * drawn, so the theme keeps the player's values; undone in the finally below */
                var _lmPv = window._lmPhoneVis;
                if (_lmPv) _lmPv(true);
                /* the hook of screenshot mode (LMexpress/modules/smalltools.js afterFrame) runs right
                 * after the frame, also when it throws (the error still goes to the handler below) */
                var _lmAf = window._lmAfterFrame;
                var _lmPrepMissing = false;
                drawRender._lmOuterTiming = true;
                var _lmFzFrame = 0;
                try { if (_lmFzOuter && _lmFzDiag && _lmFzDiag.enterScope) _lmFzFrame = _lmFzDiag.enterScope(3, 0); } catch (e) { }
                try {
                    /* An explicit false means the required Canvas2D input was unavailable.
                     * A normal legacy void return still means preparation completed. */
                    _lmPrepMissing = drawRender.renderFrame() === false;
                    _lmPrepared = !_lmPrepMissing;
                } finally {
                    try { if (_lmFzDiag && _lmFzDiag.leaveScope) _lmFzDiag.leaveScope(_lmFzFrame, !_lmPrepared); } catch (e) { }
                    drawRender._lmOuterTiming = false;
                    try {
                        /* the Practice and Replay Studio overlays of this frame, before the present
                         * uploads them as PixiJS extras (only on a prepared frame); timed with the
                         * role timing on (overlay: when a painter ran; its end starts pixiSubmit) */
                        var _lmTo = _lmN && _lmPrepared ? performance.now() : -1, _lmTa = -1, _lmTb = -1;
                        var _lmFzOv = 0;
                        try { if (_lmPrepared && _lmFzOuter && _lmFzDiag && _lmFzDiag.enterScope) _lmFzOv = _lmFzDiag.enterScope(6, 0); } catch (e) { }
                        var _lmOv = 0;
                        try { _lmOv = _lmPrepared ? drawRender._lmPaintFrameOverlays() : 0; }
                        finally { try { if (_lmFzDiag && _lmFzDiag.leaveScope) _lmFzDiag.leaveScope(_lmFzOv); } catch (e) { } }
                        if (_lmN && _lmTo >= 0) { _lmTa = performance.now(); if (_lmOv > 0) { try { _lmN.span(0, _lmTo, _lmTa); } catch (e) { } } }
                        /* the PixiJS stage, once per frame (render-pixi-init.js); its frame count
                         * (P.frames) is the only witness that a frame was submitted */
                        var _lmP = drawRender._lmPixi, _lmF0 = _lmP ? (_lmP.frames || 0) : 0;
                        if (_lmP) {
                            if (_lmPrepared) {
                                _lmP.prepareErr = 0;
                                try {
                                    var _lmFzSubmit = 0;
                                    try { if (_lmFzOuter && _lmFzDiag && _lmFzDiag.enterScope) _lmFzSubmit = _lmFzDiag.enterScope(7, 0); } catch (e) { }
                                    var _lmSubmitFailed = true;
                                    try { if (drawRender._lmPixiPresent() === false) _lmPrepared = false; _lmSubmitFailed = !_lmPrepared; }
                                    finally { try { if (_lmFzDiag && _lmFzDiag.leaveScope) _lmFzDiag.leaveScope(_lmFzSubmit, _lmSubmitFailed); } catch (e) { } }
                                    if (_lmN && _lmTa >= 0) { _lmTb = performance.now(); try { _lmN.span(1, _lmTa, _lmTb); } catch (e) { } }
                                } catch (_lmPxE) {
                                    _lmPrepared = false;
                                    if (drawRender._lmPixi === _lmP && typeof drawRender._lmPixiFail === 'function') {
                                        drawRender._lmPixiFail(_lmPxE);
                                    }
                                }
                            } else if (_lmPrepMissing) {
                                /* Missing shared 2D input is not a Pixi backend failure. */
                                _lmP.prepareErr = 0;
                            } else {
                                _lmP.prepareErr = (_lmP.prepareErr || 0) + 1;
                                if (_lmP.prepareErr >= 3 && !_lmP.lost && typeof drawRender._lmPixiFail === 'function') {
                                    /* Recovery can retire P before the outer catch runs. Capture its
                                     * actual backend and count, not the replacement's state. */
                                    var failedKind = typeof drawRender._lmPixiBackendOf === 'function' ? drawRender._lmPixiBackendOf(_lmP) : 'canvas2d';
                                    _lmPrepEvidence = {
                                        from: failedKind === 'webgl' || failedKind === 'webgpu' || failedKind === 'canvas' ? failedKind : 'canvas2d',
                                        to: 'none', cause: 'frame-error',
                                        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                                        frameErr: Math.max(0, Math.min(999, _lmP.prepareErr))
                                    };
                                    drawRender._lmPixiFail(new Error('three incomplete frame preparations'));
                                }
                            }
                        }
                        /* one outcome per drawn frame (D-14): submitted by PixiJS, shown by Canvas
                         * (PixiJS off or lost; no repaint is claimed), or failed (no second frame) */
                        drawRender._lmFrameOutcome = !_lmPrepared ? 'failed' : (_lmP && drawRender._lmPixi === _lmP && (_lmP.frames || 0) !== _lmF0) ? 'submitted' : 'canvas';
                        /* #244 R244-06: the video skins this frame showed are heard only by this outcome (a
                         * failed or unsubmitted frame lets none start or rise); a throw never fails the frame */
                        try { drawRender._lmVidFrameDone(drawRender._lmFrameOutcome); } catch (_lmVdE) { }
                        /* the role timing (a throwing profiler never fails the frame, LM-R01) */
                        if (_lmN) { try { if (_lmPrepared) _lmN.rafSubmit(drawRender._lmRafTs, drawRender._lmFrameOutcome === 'submitted' ? _lmTb : -1); else _lmN.rafFail(); } catch (_lmNsE) { } }
                        /* #121: the first frame shown after the main connection's first world update
                         * (user timing mark, once per connection: _lmND.worldShown) */
                        var _lmWd = _lmPrepared && window.legendmod ? window.legendmod._lmND : null;
                        if (_lmWd && _lmWd.worldApplied && !_lmWd.worldShown) { _lmWd.worldShown = true; try { performance.mark('lm:first-world-frame'); } catch (eMark) { } }
                        /* only shown frames count; a throwing profiler is not a failed frame */
                        if (_lmPrepared) { drawRender.countFps(); try { drawRender._lmFinishRenderTiming(drawRender.renderStarted); } catch (_lmTmE) { } }
                    } finally {
                        if (_lmAf) {
                            var _lmTf = _lmN ? performance.now() : -1;
                            var _lmFzAf = 0;
                            try { if (_lmFzOuter && _lmFzDiag && _lmFzDiag.enterScope) _lmFzAf = _lmFzDiag.enterScope(8, 0); } catch (e) { }
                            try { _lmAf(); if (_lmN) { try { _lmN.span(2, _lmTf, performance.now()); } catch (e) { } } }
                            catch (_lmAfE) {
                                _lmOuterFailed = true;
                                if (typeof window.lmDiagCode === 'function') {
                                    var _afPx = drawRender._lmPixi;
                                    var _afFrom = _afPx && !_afPx.lost && typeof drawRender._lmPixiBackendOf === 'function' ? drawRender._lmPixiBackendOf(_afPx) : 'canvas2d';
                                    var _afErrN = _afPx && typeof _afPx.prepareErr === 'number' ? Math.max(0, Math.min(999, _afPx.prepareErr)) : 1;
                                    window.lmDiagCode('caught.render', 'after-frame', undefined, {
                                        from: _afFrom === 'webgl' || _afFrom === 'webgpu' || _afFrom === 'canvas' ? _afFrom : 'canvas2d',
                                        to: 'none',
                                        cause: 'frame-error',
                                        stage: 'after-frame',
                                        errName: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errName === 'function' ? window.lmDiag.errName(_lmAfE) : 'Error',
                                        state: window.legendmod && window.legendmod.play ? 'playing' : 'offline',
                                        cells: window.legendmod && Array.isArray(window.legendmod.cells) ? Math.min(99, window.legendmod.cells.length) : 0,
                                        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                                        frameErr: _afErrN
                                    }, undefined, undefined, { error: _lmAfE });
                                }
                            } finally {
                                try { if (_lmFzDiag && _lmFzDiag.leaveScope) _lmFzDiag.leaveScope(_lmFzAf); } catch (e) { }
                            }
                        }
                    }
                }
            } catch (renderError) {
                _lmOuterFailed = true;
                /* #264 DCE-03 / DCE-14: a frame that threw and was survived (backend/vis/errCount captured before reset) */
                if (typeof window.lmDiagCode === 'function') {
                    var rPx = drawRender._lmPixi;
                    var rFrom = rPx && !rPx.lost && typeof drawRender._lmPixiBackendOf === 'function' ? drawRender._lmPixiBackendOf(rPx) : 'canvas2d';
                    var rErrN = rPx && typeof rPx.prepareErr === 'number' ? Math.max(0, Math.min(999, rPx.prepareErr)) : 1;
                    window.lmDiagCode('caught.render', 'frame', undefined, _lmPrepEvidence || {
                        from: rFrom === 'webgl' || rFrom === 'webgpu' || rFrom === 'canvas' ? rFrom : 'canvas2d',
                        to: 'none',
                        cause: 'frame-error',
                        stage: 'scene',
                        errName: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errName === 'function' ? window.lmDiag.errName(renderError) : 'Error',
                        state: window.legendmod && window.legendmod.play ? 'playing' : 'offline',
                        cells: window.legendmod && Array.isArray(window.legendmod.cells) ? Math.min(99, window.legendmod.cells.length) : 0,
                        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                        frameErr: rErrN
                    }, undefined, undefined, { error: renderError });
                }
                if (!drawRender._lastRenderErrorLog || Date.now() - drawRender._lastRenderErrorLog > 5000) {
                    drawRender._lastRenderErrorLog = Date.now();
                    console.error('[LM RENDER] Frame failed:', renderError);
                }
                /* (a thrown value without a stack: its String) */
                drawRender._lastRenderErrorMsg = String((renderError && /** @type {Error} */ ((renderError) as Error).stack) || renderError).slice(0, 300);
                /* renderFrame's save()/scale()/translate() may not have been
                 * restored: reset the 2D state so it does not compound into
                 * the next frames. */
                try {
                    var _rc = drawRender.ctx;
                    if (_rc) {
                        if (typeof _rc.reset === 'function') _rc.reset();
                        else _rc.setTransform(1, 0, 0, 1, 0, 0);
                        _rc.globalAlpha = 1;
                        _rc.globalCompositeOperation = 'source-over';
                        _rc.filter = 'none';
                    }
                } catch (_resetError) { }
            } finally {
                if (_lmPv) { try { _lmPv(false); } catch (_lmPvE) { } }
                /* A failed submission/preparation or caught after-frame exception is not a clean
                 * completed CPU-work observation. Intentional holds/skips never enter this scope. */
                try { if (_lmFzDiag && _lmFzDiag.leaveScope) _lmFzDiag.leaveScope(_lmFzOuter, !_lmPrepared || _lmOuterFailed); } catch (e) { }
                /* Freeze detector: connected and visible, but no world update for >1 s.
                 * Also detects short stalls (200–3000 ms) the old 3 s threshold missed. */
                try {
                    var _fl = window.legendmod;
                    var _flHasWorld = !!(_fl && (_fl.play || _fl.isSpectateEnabled === true) && !(_fl._lmKeepMainSuppressed && _fl._lmKeepMainSuppressed()) && !_fl._spawnTransitGate);
                    if (_fl && _fl._lmLastWorldUpdate && _flHasWorld && !document.hidden && _fl.isSocketOpen && _fl.isSocketOpen()) {
                        var _stNow = Date.now();
                        var _stMono = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : _stNow;
                        var _flSock = _fl.socket || null;
                        if (!drawRender._lmWorldWatchSince || drawRender._lmWorldWatchSock !== _flSock) {
                            drawRender._lmWorldWatchSince = _stNow;
                            drawRender._lmWorldWatchSock = _flSock;
                            drawRender._lmStallRafPrev = _stMono;
                            drawRender._lmStallRafGapMax = 0;
                            drawRender._lmStallRafN = 0;
                            drawRender._lmStallLastGap = 0;
                            drawRender._lmStallLastCompletedMs = 0;
                            drawRender._lmStallExposureMs = 0;
                            drawRender._lmStallExposureLast = _stNow;
                            drawRender._lmStallBaseSock = _flSock;
                            drawRender._lmStallBaseSeq = _fl._connectSeq || 0;
                        } else {
                            if (drawRender._lmStallExposureLast && _stNow > drawRender._lmStallExposureLast && _stNow - drawRender._lmStallExposureLast < 5000) {
                                drawRender._lmStallExposureMs = (drawRender._lmStallExposureMs || 0) + (_stNow - drawRender._lmStallExposureLast);
                            }
                            drawRender._lmStallExposureLast = _stNow;
                            if (drawRender._lmStallRafPrev && _stMono >= drawRender._lmStallRafPrev) {
                                var _rafStep = _stMono - drawRender._lmStallRafPrev;
                                if (_rafStep <= 300000 && _rafStep > (drawRender._lmStallRafGapMax || 0)) drawRender._lmStallRafGapMax = _rafStep;
                            }
                            drawRender._lmStallRafPrev = _stMono;
                            drawRender._lmStallRafN = (drawRender._lmStallRafN || 0) + 1;
                        }
                        if (drawRender._lmStallBaseWatch !== drawRender._lmWorldWatchSince || drawRender._lmStallBaseWorldAt !== _fl._lmLastWorldUpdate) {
                            drawRender._lmStallBaseWatch = drawRender._lmWorldWatchSince;
                            drawRender._lmStallBaseWorldAt = _fl._lmLastWorldUpdate;
                            drawRender._lmStallBaseBad = _fl._lmBadPktN || 0;
                            drawRender._lmStallBaseIgn = _fl._lmIgnPktN || 0;
                            drawRender._lmStallBaseAbr = _fl._lmAbortedPktN || 0;
                            drawRender._lmStallBaseWu = _fl._lmWuBadN || 0;
                        }
                        /* Do not count hidden-tab, held-multibox, spawn-gate, or pre-play duration toward a live stall */
                        var _stSince = Math.max(_fl._lmLastWorldUpdate || 0, window._tabShownAt || 0, drawRender._lmWorldWatchSince || 0);
                        var _gap = _stNow - _stSince;
                        if (_gap > 200) drawRender._lmStallLastGap = Math.max(drawRender._lmStallLastGap || 0, _gap);
                        var _emitWorldStall = function (stallKindEv: 'stall' | 'major-stall', whyTag: string) {
                            if (typeof window.lmDiagCode !== 'function') return;
                            if (window.lmDiag && typeof window.lmDiag.enabled === 'function' && !window.lmDiag.enabled()) {
                                window.lmDiagCode('world.stall', whyTag);
                                return;
                            }
                            var _stPx = drawRender._lmPixi, _stRen = _stPx && typeof drawRender._lmPixiBackendOf === 'function' ? drawRender._lmPixiBackendOf(_stPx) : '';
                            var _stFz = window.clientProfiler && window.clientProfiler.freeze;
                            var _wsStr = String(_fl.ws || '');
                            var _stSrv = _wsStr.indexOf('/el-room/') !== -1 ? 'room'
                                : (_fl.serverType === 'expandingland' || _fl.serverType === 'deltio' || _fl.serverType === 'senpa' || _fl.serverType === 'garix' || _fl.serverType === 'sigmally' || _fl.serverType === 'agario') ? _fl.serverType
                                : (String(_fl.serverType || '') === 'agar' || _fl.integrity) ? 'agario' : 'other';
                            var _nd = _fl._lmND;
                            var _cbAge = _nd && _nd.live !== false && (!_nd.seq || _nd.seq === (_fl._connectSeq || 0)) && _nd.msgAt > 0 && _stMono >= _nd.msgAt
                                ? Math.max(0, Math.min(300000, Math.round(_stMono - _nd.msgAt))) : undefined;
                            var _sameBase = drawRender._lmStallBaseSock === _flSock && drawRender._lmStallBaseSeq === (_fl._connectSeq || 0);
                            var _pRejD = _sameBase ? Math.max(0, Math.min(500, (_fl._lmBadPktN || 0) - (drawRender._lmStallBaseBad || 0))) : 0;
                            var _pIgnD = _sameBase ? Math.max(0, Math.min(500, (_fl._lmIgnPktN || 0) - (drawRender._lmStallBaseIgn || 0))) : 0;
                            var _pAbrD = _sameBase ? Math.max(0, Math.min(500, (_fl._lmAbortedPktN || 0) - (drawRender._lmStallBaseAbr || 0))) : 0;
                            var _wRejD = _sameBase ? Math.max(0, Math.min(500, (_fl._lmWuBadN || 0) - (drawRender._lmStallBaseWu || 0))) : 0;
                            var _rafGapMax = Math.max(0, Math.min(300000, Math.round(drawRender._lmStallRafGapMax || 0)));
                            var _rafN = Math.max(0, Math.min(500, Math.floor(drawRender._lmStallRafN || 0)));
                            // Sample only small, ordinary packet gaps; keep all major stalls,
                            // slow main-thread frames and packet rejection/abort evidence.
                            if (stallKindEv === 'stall' && _gap < 500 && _rafGapMax < 150 && !_pRejD && !_pIgnD && !_pAbrD && !_wRejD &&
                                typeof lmDiagRoutineCountOnly === 'function' && lmDiagRoutineCountOnly(whyTag, 'world.stall')) return;
                            var _stEv: LmDiagEvidenceMap = {
                                kind: stallKindEv,
                                ms: Math.max(0, Math.min(300000, Math.round(_gap))),
                                server: _stSrv,
                                gameMode: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.gameMode === 'function' ? window.lmDiag.gameMode(_fl) : 'custom',
                                role: window.lmSpecMode === 'full' ? 'fullmap' : (window.multiboxPlayerEnabled != null ? 'unit' : !_fl.play && _fl.isSpectateEnabled === true ? 'spectator' : 'main'),
                                state: _fl.play ? 'playing' : 'idle',
                                vis: 'visible',
                                ren: _stRen === 'webgpu' ? 'webgpu' : _stRen === 'canvas' || drawRender._lmPixiOff ? 'canvas' : _stPx ? 'webgl2' : 'other',
                                pps: _fl.ppsLastRequest && _stNow - _fl.ppsLastRequest > 2000 ? 0 : Math.max(0, Math.min(500, Math.round(Number(_fl.pps) || 0))),
                                bufKB: Math.max(0, Math.min(65536, Math.round(((_fl.socket && +_fl.socket.bufferedAmount) || 0) / 1024))),
                                fz: _stFz && (_stFz.on || _stFz.diagnosticOnly) ? 'on' : 'off',
                                ownCells: Array.isArray(_fl.playerCells) ? Math.max(0, Math.min(99, _fl.playerCells.length)) : 0,
                                mbUnits: Array.isArray(window.spects) ? Math.max(0, Math.min(99, window.spects.filter(function (s) { return s && s.player; }).length)) : 0,
                                suppressor: typeof _fl._lmKeepMainSuppressed === 'function' ? (_fl._lmKeepMainSuppressed() ? 'yes' : 'no') : 'na',
                                packetRejectedDelta: _pRejD,
                                packetIgnoredDelta: _pIgnD,
                                packetAbortedDelta: _pAbrD,
                                worldRejectedDelta: _wRejD,
                                rafGapMaxMs: _rafGapMax,
                                rafFrames: _rafN,
                                exposureS: Math.max(0, Math.min(86400, Math.round((drawRender._lmStallExposureMs || 0) / 1000)))
                            };
                            if (typeof _fl._lmLastRxOp === 'number' && _fl._lmLastRxOp >= 0 && _fl._lmLastRxOp <= 255) _stEv['rxOp'] = Math.floor(_fl._lmLastRxOp);
                            if (_cbAge !== undefined) _stEv['callbackAgeMs'] = _cbAge;
                            if ((_fl.lastPacketReceived || 0) > 0) _stEv['packetHandledAgeMs'] = Math.max(0, Math.min(300000, _stNow - (_fl.lastPacketReceived || 0)));
                            if ((_fl.lastValidPacket || 0) > 0) _stEv['validPacketAgeMs'] = Math.max(0, Math.min(300000, _stNow - (_fl.lastValidPacket || 0)));
                            if (window._tabShownAt) _stEv['visAgeMs'] = Math.max(0, Math.min(300000, _stNow - window._tabShownAt));
                            if (drawRender._lmStallLastCompletedMs && drawRender._lmStallLastCompletedMs > 0) {
                                _stEv['prevStallMs'] = Math.max(0, Math.min(300000, Math.round(drawRender._lmStallLastCompletedMs)));
                            }
                            var _stFzSum: LmDiagFreezeSummary | null = null;
                            try {
                                if (_stFz && (_stFz.on || _stFz.diagnosticOnly)) {
                                    if (typeof _stFz.summarizeInterval === 'function') {
                                        _stFzSum = _stFz.summarizeInterval(_stMono - _gap, _stMono);
                                    }
                                    if (_stFz.on && typeof _stFz.report === 'function') {
                                        var _sRep = _stFz.report();
                                        if (_sRep && Array.isArray(_sRep.incidents)) {
                                            _stEv['fzStalls'] = Math.max(0, Math.min(99, _sRep.incidents.length));
                                            var _sMax = 0;
                                            for (var _sfi = 0; _sfi < _sRep.incidents.length; _sfi++) {
                                                var _sInc = _sRep.incidents[_sfi];
                                                if (_sInc && typeof _sInc.stallMs === 'number' && _sInc.stallMs > _sMax) _sMax = _sInc.stallMs;
                                            }
                                            if (_sMax > 0) _stEv['fzMaxMs'] = Math.max(0, Math.min(300000, Math.round(_sMax)));
                                        }
                                    }
                                }
                            } catch (_eFz) { }
                            var _rejTotal = _pRejD + _wRejD + _pAbrD;
                            var _fzMeasured = _stFzSum ? (_stFzSum.measuredMs || 0) : 0;
                            var _fzUnattr = _stFzSum ? (_stFzSum.unattributedMs || 0) : 0;
                            var _fzLong = _stFzSum && _stFzSum.contributors ? (_stFzSum.contributors['browser.longtask'] || 0) : 0;
                            var _mainFrozen = _rafGapMax >= 150 || _fzLong >= 100 || ((Number(_stEv['fzStalls']) || 0) > 0 && (Number(_stEv['fzMaxMs']) || 0) >= 150);
                            var _renderSlow = !!(_stFzSum && _fzMeasured >= 100 && _fzMeasured >= _fzUnattr);
                            var _cbRecent = _cbAge !== undefined ? _cbAge < 150 : ((_fl.lastPacketReceived || 0) > 0 && _stNow - (_fl.lastPacketReceived || 0) < 150);
                            var _cbStalled = _cbAge !== undefined ? _cbAge >= 150 : ((_fl.lastPacketReceived || 0) > 0 && _stNow - (_fl.lastPacketReceived || 0) >= 150);
                            _stEv['stallKind'] = (_mainFrozen && _cbStalled && _rafN <= 1) ? 'main-thread-freeze'
                                : _renderSlow ? 'render-slow'
                                : _rejTotal > 0 ? 'packet-rejected'
                                : ((_cbStalled || _cbRecent) && _rafN >= 2 && _rafGapMax < 150) ? 'packet-gap'
                                : _mainFrozen ? 'main-thread-freeze' : 'unknown';
                            var _stOwner: LmDiagOwnerState = {
                                subject: 'world',
                                scope: 'affected-owner',
                                life: _fl.play ? 'playing' : _fl.isSpectateEnabled === true ? 'spectating' : 'menu',
                                sockState: 'open',
                                worldAgeB: typeof window.lmDiagBucketMs === 'function' ? window.lmDiagBucketMs(Math.max(0, _gap)) : 'unknown',
                                cellsB: Array.isArray(_fl.cells) && typeof window.lmDiagBucketCount === 'function' ? window.lmDiagBucketCount(_fl.cells.length) : 'unknown',
                                ownCellsB: Array.isArray(_fl.playerCells) && typeof window.lmDiagBucketCount === 'function' ? window.lmDiagBucketCount(_fl.playerCells.length) : 'unknown'
                            };
                            window.lmDiagCode('world.stall', whyTag, undefined, _stEv, (_fl as unknown as { _lmLastConnDiagEp?: number })._lmLastConnDiagEp || undefined, _stOwner, _stFzSum ? { freeze: _stFzSum } : undefined);
                        };
                        /* Short stall tracker: log stalls 200ms–3s that repeat; reset when a newer committed world update advances (_lmLastWorldUpdate) */
                        if (_gap > 200 && _gap <= 3000 && !drawRender._lmStallLogged) {
                            drawRender._lmStallLogged = _stNow;
                            drawRender._lmStallLastWorldAt = _fl._lmLastWorldUpdate;
                            drawRender._lmStallCount = (drawRender._lmStallCount || 0) + 1;
                            /* #264 DCE-03 / DCE-14: world update gap + measured rate/queue/renderer + active freeze summary (zero new profiling) */
                            _emitWorldStall('stall', _fl.play ? 'playing' : 'idle');
                            /* Only log every 3rd short stall to avoid console spam */
                            if (drawRender._lmStallCount % 3 === 1) {
                                console.warn('[LM STALL] No world update for ' + _gap + ' ms (#' + drawRender._lmStallCount + ')', {
                                    pps: _fl.pps, playing: !!_fl.play,
                                    heapMB: window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?',
                                    serverType: _fl.serverType
                                });
                            }
                        } else if (drawRender._lmStallLogged && (_gap < 100 || (_gap <= 200 && _fl._lmLastWorldUpdate > (drawRender._lmStallLastWorldAt || 0)))) {
                            if (drawRender._lmStallLastGap && drawRender._lmStallLastGap > 0) drawRender._lmStallLastCompletedMs = drawRender._lmStallLastGap;
                            drawRender._lmStallLastGap = 0;
                            drawRender._lmStallLogged = 0;
                            drawRender._lmStallRafGapMax = 0;
                            drawRender._lmStallRafN = 0;
                            drawRender._lmStallBaseBad = _fl._lmBadPktN || 0;
                            drawRender._lmStallBaseIgn = _fl._lmIgnPktN || 0;
                            drawRender._lmStallBaseAbr = _fl._lmAbortedPktN || 0;
                            drawRender._lmStallBaseWu = _fl._lmWuBadN || 0;
                        } else if (!drawRender._lmStallLogged && _gap <= 100) {
                            drawRender._lmStallRafGapMax = 0;
                            drawRender._lmStallRafN = 0;
                            drawRender._lmStallBaseBad = _fl._lmBadPktN || 0;
                            drawRender._lmStallBaseIgn = _fl._lmIgnPktN || 0;
                            drawRender._lmStallBaseAbr = _fl._lmAbortedPktN || 0;
                            drawRender._lmStallBaseWu = _fl._lmWuBadN || 0;
                        }
                        /* Major freeze: >3 s */
                        if (_gap > 3000 && !drawRender._lmFreezeLogged) {
                            drawRender._lmFreezeLogged = _stNow;
                            _emitWorldStall('major-stall', _fl.play ? 'major-playing' : 'major-idle');
                            /* host only: the address may carry a token */
                            var _flHost = (/^[a-z][a-z0-9+.\-]*:\/\/(?:[^\/?#@]*@)?(\[[^\]\/?#]*\]|[^\/?#:]+)/i.exec(String(_fl.ws || '')) || [])[1] || '';
                            console.warn('[LM FREEZE] No world update for ' + _gap + ' ms while connected', {
                                server: _flHost, serverType: _fl.serverType,
                                readyState: _fl.socket && _fl.socket.readyState,
                                bufferedAmount: _fl.socket && _fl.socket.bufferedAmount,
                                pps: _fl.pps, playing: !!_fl.play,
                                heapMB: window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?',
                                mainPlayerDeadMbActive: !!window.mainPlayerDeadMbActive,
                                spawnTransitGate: !!_fl._spawnTransitGate,
                                lastRenderError: drawRender._lastRenderErrorMsg || null
                            });
                        } else if (_gap < 1000 && drawRender._lmFreezeLogged) {
                            console.warn('[LM FREEZE] World updates resumed after ' + (_stNow - drawRender._lmFreezeLogged + 3000) + ' ms');
                            if (drawRender._lmStallLastGap && drawRender._lmStallLastGap > 0) drawRender._lmStallLastCompletedMs = drawRender._lmStallLastGap;
                            drawRender._lmStallLastGap = 0;
                            drawRender._lmFreezeLogged = 0;
                        }
                    } else {
                        drawRender._lmWorldWatchSince = 0;
                        drawRender._lmWorldWatchSock = null;
                        drawRender._lmStallExposureLast = 0;
                    }
                } catch (_freezeCheckError) { }
                /* the play buttons follow whether the server works (changes only) */
                try {
                    if (typeof lmPlayGate === 'function') lmPlayGate(false);
                } catch (_lmGateError) { }
                try {
                    if (typeof application !== 'undefined' && application) application._lmTouchNow = 0;
                } catch (_lmTnE) { }
                if (_lmN) { try { _lmN.rafOut(_lmT0, false); } catch (_lmNoE) { } }
                drawRender._lmRendering = false;
                drawRender._lmScheduleFrame();
            }
        },
        /* the only requestAnimationFrame of the game loop: one pending frame at a time (a flag, not
         * the handle). drawRender, not this: the browser calls the callback unbound */
        _lmScheduleFrame() {
            if (drawRender._lmRafPending) return;
            drawRender._lmRafPending = true;
            window.requestAnimationFrame(drawRender._lmRafTick);
        },
        /* the frame callback: render() schedules the next frame on every path; the finally only
         * keeps the loop alive when something throws before render's own try */
        _lmRafTick(ts: number) {
            drawRender._lmRafPending = false;
            try { drawRender.render(ts); }
            finally { if (!drawRender._lmRafPending) { drawRender._lmRendering = false; drawRender._lmScheduleFrame(); } }
        },
        /* the FPS limit (D-01) on the requestAnimationFrame time (performance.now only for a missing
         * one): true when this refresh is due. The deadline steps by whole intervals (no catch-up
         * frames) and starts again from now when the cap changes, the time goes backwards, after a
         * gap of max(250 ms, 2 intervals), and after a hold or a hidden tab (they clear it). */
        _lmFrameDue(ts: number) {
            var cap = +defaultmapsettings.fpsLimit;
            if (!(cap > 0)) { drawRender._lmFpsCap = 0; drawRender._lmNextDrawAt = null; return true; }
            var t = +ts;
            if (!(t >= 0) || !isFinite(t)) t = performance.now();
            var iv = 1000 / cap, tol = Math.min(1, 0.2 * iv), due = drawRender._lmNextDrawAt;
            if (cap !== drawRender._lmFpsCap || due == null || !isFinite(due) || t < due - iv || t - due > Math.max(250, 2 * iv)) {
                drawRender._lmFpsCap = cap;
                due = t;
            }
            if (t + tol < due) return false;
            drawRender._lmNextDrawAt = due + (Math.floor((t + tol - due) / iv) + 1) * iv;
            return true;
        },
        /* the overlay painters the modules register on drawRender (modules/practice.js and
         * modules/replaystudio.js; null when off): Practice first, then Replay, each on its own, a
         * failure warned once until that painter works again (never a failed game frame) */
        _lmPaintFrameOverlays(): number {
            var bad = drawRender._lmOverlayFail || (drawRender._lmOverlayFail = [false, false]), ran = 0;
            for (var i = 0; i < 2; i++) {
                var fn = i ? drawRender._lmReplayOverlayFrame : drawRender._lmPracticeOverlayFrame;
                if (typeof fn !== 'function') continue;
                ran++;
                try { fn(); bad[i] = false; }
                catch (e) { if (!bad[i]) { bad[i] = true; console.warn(i ? '[LM Replay] overlay failed:' : '[LM Practice] overlay failed:', e); } }
            }
            /* how many painters ran (the role timing's overlay scope) */
            return ran;
        },
        /* the camera when the tab comes back (#146 LM-B43): where the frame will put it, the multibox frame
         * (the player you control, the middle of the players) when it owns the camera, else the main view; the
         * view centre the cursor reads goes with it by setView's own rule (_lmCamFrame, #253 ROOT-A09-06) */
        _lmResumeCam() {
            if (typeof drawRender._lmCamFrame === 'function') drawRender._lmCamFrame(LM.playerSize);
            if (Number.isFinite(LM.viewX) && Number.isFinite(LM.viewY)) {
                drawRender.camX = LM.viewX;
                drawRender.camY = LM.viewY;
            }
            /* the next setView snaps onto its own target: viewX is not that target in World Spectate (its mouse pan is
             * added) nor with the weighted centre, and the camera glided ~2 s back from viewX after a tab return (#233 DLM-09) */
            drawRender._lmCamSnap = true;
        },
        init() {
            if (this._lmRenderInitState === 'scheduled' || this._lmRenderInitState === 'starting') return;
            if (this._lmRenderInitState === 'failed') throw new Error('[LM RENDER] Startup already failed; reload required');
            this._lmRenderInitState = 'starting';
            try {
                this.setCanvas();
                if (!this.canvas || !this.ctx) throw new Error('[LM RENDER] Missing game canvas or 2D context');
                this.resizeCanvas();
                try { this.preDrawPellet(); }
                catch (e) { this.pellet = null; console.warn('[LM RENDER] Pellet preparation failed:', e); }
                try { this.preDrawIndicator(); }
                catch (e) { this.indicator = null; console.warn('[LM RENDER] Indicator preparation failed:', e); }
                drawRender._lmScheduleFrame();
                if (!window._tabShownAt) window._tabShownAt = Date.now();
                this._lmRenderInitState = 'scheduled';
            } catch (e) {
                this._lmRenderInitState = 'failed';
                throw e;
            }
            try {
            /* Background-tab recovery: when user returns to tab, snap state immediately.
             * requestAnimationFrame stops in hidden tabs, so cells/camera go stale.
             * This ensures the first frame after return starts from correct positions. */
            document.addEventListener('visibilitychange', function () {
                /* the RAF chain breaks here (the role timing's rafDiscontinuity) */
                if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.rafBreak(); } catch (eN) { } }
                if (document.hidden) {
                    /* Track when the tab was hidden */
                    window._tabHiddenAt = Date.now();
                    /* Immediately clear all pending animations to prevent CPU waste.
                     * requestAnimationFrame pauses in hidden tabs, but WebSocket data
                     * keeps arriving and queuing removedCells. When the user returns,
                     * processing a massive stale animation queue causes a frame spike.
                     * Delta does this exact cleanup in Stage.clearAnimations(). */
                    if (LM) {
                        /* Drop removed/fading cells. They used to be pushed into
                         * a cell pool that was never read (retired, PERF-05),
                         * so every tab switch leaked them for the whole session. */
                        LM.removedCells = lmIdxClear(LM.removedCells, '_removedIdx');
                        /* Clear wave animations */
                        if (LM.Waves) LM.Waves.length = 0;
                    }
                    return;
                }
                if (!LM) return;
                var now = Date.now();
                window._tabShownAt = now;
                var hiddenMs = window._tabHiddenAt ? (now - window._tabHiddenAt) : 0;
                /* Snap all cells to target positions, their glide start too (as the frame step's stall
                 * snap, frame-step.js): _lmRenderAt is set below, so that snap does not run, and the first
                 * moveCell glided back from the old start (updateTime kept) */
                for (var i = 0; i < LM.cells.length; i++) {
                    var c = LM.cells[i];
                    if (!c) continue;
                    c.startX = c.x = c.targetX;
                    c.startY = c.y = c.targetY;
                    c.startSize = c.size = c.targetSize;
                    c.time = now;
                }
                /* Snap all food to target positions */
                if (typeof _lmFoodBox !== 'undefined') {
                    _lmFoodBox.ok = false;
                    _lmFoodBox.rev++;
                }
                for (var j = 0; j < LM.food.length; j++) {
                    var f = LM.food[j];
                    if (!f) continue;
                    f.startX = f.x = f.targetX;
                    f.startY = f.y = f.targetY;
                    f.startSize = f.size = f.targetSize;
                    f.time = now;
                }
                /* Clear removed cells — they've had time to fade */
                LM.removedCells = lmIdxClear(LM.removedCells, '_removedIdx');
                /* Snap camera to current view position (the multibox frame's with units: _lmResumeCam) */
                if (typeof drawRender !== 'undefined') drawRender._lmResumeCam();

                /*
                 * Rebuild every viewport-dependent subsystem before the first
                 * resumed render frame. Browser backgrounding can leave the
                 * canvas dimensions, DPR, GL viewport, HUD layout, minimap
                 * sector canvas and zoom inputs based on stale dimensions.
                 */
                if (typeof drawRender !== 'undefined') {
                    drawRender.resizeCanvas();
                    drawRender.fpsLastRequest = null;
                    drawRender.renderedFrames = 0;
                    drawRender._lmNextDrawAt = null;
                }

                if (typeof ogarhusettings === 'function') {
                    ogarhusettings();
                }

                if (
                    typeof application !== 'undefined' &&
                    typeof application.resetMiniMapSectors === 'function'
                ) {
                    application.resetMiniMapSectors();
                }

                LM._lmRenderAt = now;
                LM.time = now;
                /* If tab was hidden > 2 seconds, request server resync to clear ghost cells.
                 * When backgrounded, the browser buffers WS messages but pauses JS processing.
                 * DEL records may be missed or applied to recycled cell IDs, leaving phantoms. */
                if (hiddenMs > 500 && typeof application !== 'undefined') {
                    application.sendResyncRequest();
                }

                /*
                 * Expanding Land map restoration.
                 *
                 * While the tab is backgrounded, several things can corrupt the
                 * map state:
                 *   1. Socket drops → onClose resets isLegendWorld → auto-reconnect
                 *      processes the first SetBorder as a generic private server
                 *      (mapOffset = mapSize/2 instead of 0).
                 *   2. Chrome buffers WS messages; when the tab resumes, a flood
                 *      of packets may re-process SetBorder with a stale
                 *      isLegendWorld flag.
                 *   3. Map events (shrink/expand transitions) that depend on
                 *      Date.now() compute wildly wrong interpolation when the
                 *      tab was hidden for seconds/minutes.
                 *
                 * Fix: if we're (still) on an Expanding Land server, re-derive
                 * the map geometry from this connection's last border packet
                 * (_lmServerBorder), and only when the map no longer matches it.
                 */
                if (LM.isLegendWorld) LM._lmReapplyServerBorder('resume', false);
            });
            } catch (e) { console.warn('[LM RENDER] Background recovery registration failed:', e); }
        }

    });
    window._lmCore_render_2d_overlays = true;
})();
