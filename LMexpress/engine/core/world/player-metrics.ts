// @ts-check
/* player-metrics.js — Colour conversion, cell order, player mass and position, cell comparison and opponent colours.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after own-cell-lifecycle.js. The cumulative FFA mass counter belongs here.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /** @param {number} number 0-255 @returns {string} */
        color2Hex(number: number): string {
            var color = number.toString(16);
            return 1 === color.length ? '0' + color : color;
        },
        /** @param {number} r @param {number} g @param {number} b @returns {string} */
        /* colour bytes of LM itself go through the one memo, Spect._lmHex (PERF-06b, a direct-mapped table
         * of 16384): every world update record with a colour asks for two strings (115 H04). On a miss the
         * memo calls LM.rgb2Hex again, which then (busy) makes the string; any other input or this, the
         * string as always. */
        rgb2Hex: (function () {
            var busy = false;
            return function (this: typeof LM, r: number, g: number, b: number): string {
                if (!busy && this === LM && r === (r & 255) && g === (g & 255) && b === (b & 255) &&
                    typeof Spect === 'function' && typeof Spect._lmHex === 'function') {
                    busy = true;
                    try { return Spect._lmHex(r, g, b); } finally { busy = false; }
                }
                return '#' + this.color2Hex(r) + this.color2Hex(g) + this.color2Hex(b);
            };
        })(),
        sortCells() {
            /* Insertion sort: O(N) on nearly-sorted data (cells barely move between frames).
             * Avoids Array.sort callback overhead (~2000 function-pointer calls).
             * It is O(N^2) when many cells arrive out of order at once (bulk spawn, reconnect,
             * world spectate: 2500 reversed cells are 3 million shifts in one frame), so the
             * shifts are budgeted and past the budget the native stable sort finishes with the
             * same order (size, then id). Insertion sort never moves a cell past an equal one,
             * so the result is exactly what the full insertion sort gives. */
            var a = this.cells;
            var len = a.length;
            var budget = len * 8 + 1024;
            for (var i = 1; i < len; i++) {
                var tmp = a[i];
                if (!tmp) continue;
                var tSize = tmp.size, tId = tmp.id;
                var j = i - 1;
                while (j >= 0 && a[j] && (a[j].size > tSize || (a[j].size === tSize && a[j].id > tId))) {
                    a[j + 1] = a[j]; a[j + 1]._cellsIdx = j + 1; j--;
                }
                /* only cells that moved get a new slot (no full index pass per frame) */
                if (j + 1 !== i) { a[j + 1] = tmp; tmp._cellsIdx = j + 1; }
                budget -= i - 1 - j;
                if (budget < 0) {
                    /* Preserve the legacy ordering on either side of empty slots, but
                     * never remove the shift budget. Stable-sort each contiguous run
                     * when holes exist; the render compaction will remove the holes. */
                    var holes = false;
                    for (var k = 0; k < len; k++) if (!a[k]) { holes = true; break; }
                    if (!holes) { a.sort(this._lmCellOrder); this._lmRebuildCellsIdx(a); return; }
                    var start = 0;
                    while (start < len) {
                        while (start < len && !a[start]) start++;
                        var end = start;
                        while (end < len && a[end]) end++;
                        if (end - start > 1) {
                            var run = a.slice(start, end).sort(this._lmCellOrder);
                            for (var ri = 0; ri < run.length; ri++) a[start + ri] = run[ri];
                        }
                        start = end + 1;
                    }
                    this._lmRebuildCellsIdx(a);
                    return;
                }
            }
        },
        /* draw order of sortCells: smaller first, equal sizes by id */
        /** @param {LmCell} p @param {LmCell} q @returns {number} */
        _lmCellOrder(p: LmCell, q: LmCell): number {
            if (p.size > q.size || (p.size === q.size && p.id > q.id)) return 1;
            if (q.size > p.size || (q.size === p.size && q.id > p.id)) return -1;
            return 0;
        },
        /* Rebuild _cellsIdx for every element after the native sort or a dedup reorders LM.cells */
        /** @param {LmCell[]} a LM.cells (an empty slot is skipped) */
        _lmRebuildCellsIdx(a: LmCell[]) {
            for (var i = 0, len = a.length; i < len; i++) {
                if (a[i]) a[i]._cellsIdx = i;
            }
        },
        /** Shared split, merge and mass-milestone audio evaluator for P1 (player-metrics) and Multibox units (unit-own). */
        _lmStepGameplayCues(
            p: LmConnection | LmMbUnit,
            alive: boolean,
            cellCount: number,
            mass: number,
            mergedN: number,
            wx: number | undefined,
            wy: number | undefined,
            hasPos: boolean,
            slotTag: string,
            lifeKey?: number
        ): void {
            var d = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var app = typeof window !== 'undefined' ? window.application : null;
            if (!d || (!d.splitMergeSound && !d.massMilestoneSound) || !app || typeof app._lmPlayAudioCue !== 'function' || (typeof window !== 'undefined' && window._lmReplayQuiet)) {
                return;
            }
            var _lmNowSnd = Date.now();
            if (!alive) {
                p._lmSndPrevCount = 0;
                p._lmSndSpawnAt = 0;
                p._lmMassMilestoneTop = 0;
                p._lmEvMergeN = 0;
                return;
            }
            if (lifeKey !== undefined && p._lmSndLife !== lifeKey) {
                p._lmSndLife = lifeKey;
                p._lmSndPrevCount = 0;
                p._lmSndSpawnAt = 0;
                p._lmMassMilestoneTop = 0;
            }
            if (!p._lmSndSpawnAt) p._lmSndSpawnAt = _lmNowSnd;
            var _lmPrevC = p._lmSndPrevCount || 0;
            var _lmWasVirPop = !!(p._lmSndVirusPopAt && _lmNowSnd - p._lmSndVirusPopAt < 350);
            var stEpoch = typeof app._lmAudioState === 'function' ? app._lmAudioState().epoch : undefined;
            var cx = hasPos ? wx : undefined;
            var cy = hasPos ? wy : undefined;
            if (d.splitMergeSound) {
                if (mergedN > 0) {
                    app._lmPlayAudioCue('merge', cx, cy, { channel: 'gameplay', family: 'splitMerge', priority: 55, cooldownMs: 90, dedupKey: slotTag + ':merge', obsAt: _lmNowSnd, epoch: stEpoch });
                } else if (_lmPrevC > 0 && cellCount > _lmPrevC && !_lmWasVirPop && _lmNowSnd - p._lmSndSpawnAt > 250) {
                    app._lmPlayAudioCue('split', cx, cy, { channel: 'gameplay', family: 'splitMerge', priority: 55, cooldownMs: 90, dedupKey: slotTag + ':split', obsAt: _lmNowSnd, epoch: stEpoch });
                }
            }
            p._lmSndPrevCount = cellCount;
            if (d.massMilestoneSound && hasPos) {
                var _lmTopM = p._lmMassMilestoneTop || 0;
                var nextMilestone = function (t: number): number {
                    return t < 1000 ? 1000 : t < 2500 ? 2500 : t < 5000 ? 5000 : t < 10000 ? 10000 : t < 20000 ? 20000 : t < 50000 ? 50000 : t + 50000;
                };
                var _lmNextM = nextMilestone(_lmTopM);
                if (mass >= _lmNextM) {
                    while (mass >= _lmNextM) {
                        _lmTopM = _lmNextM;
                        _lmNextM = nextMilestone(_lmTopM);
                    }
                    p._lmMassMilestoneTop = _lmTopM;
                    app._lmPlayAudioCue('milestone', wx, wy, { channel: 'gameplay', family: 'milestone', priority: 70, cooldownMs: 1200, dedupKey: slotTag + ':milestone', obsAt: _lmNowSnd, epoch: stEpoch });
                }
            }
        },
        //https://github.com/NuclearC/agar.io-protocol
        megaFFAscore() {
            if (this.connectionIntegrity) {
                this.totalPlayerMass += this.playerMass
            }
        },
        calculatePlayerMassAndPosition() {
            var size = 0;
            var targetSize = 0;
            var x = 0;
            var y = 0;
            var minSize = Infinity, maxSize = 0;
            var playersLength = this.playerCells.length;
            /* optional 16-pieces sounds of the main player (its own cells; the units: spect.js) */
            lmPieceSound(this, playersLength, this.play);
            /* LMEvents 'merge': own merges counted in updateCells(), reported here once per frame */
            var _lmMergedN = 0;
            if (this._lmEvMergeN) {
                var _lmEvMn = _lmMergedN = this._lmEvMergeN;
                this._lmEvMergeN = 0;
                if (window.LMEvents._has('merge')) window.LMEvents.emit('merge', { merged: _lmEvMn, cells: playersLength });
            }
            var _lmWS = 0, _lmWX = 0, _lmWY = 0, validCount = 0;
            for (let length = 0; length < playersLength; length++) {
                var n = this.playerCells[length];
                if (!n || n.removed || !Number.isFinite(n.x) || !Number.isFinite(n.y) ||
                    !Number.isFinite(n.size) || !Number.isFinite(n.targetSize) || n.size <= 0 || n.targetSize <= 0) {
                    continue;
                }
                size += n.size;
                targetSize += n.targetSize * n.targetSize;
                x += n.x;
                y += n.y;
                validCount++;
                var _lmW = n.size * n.size;
                _lmWS += _lmW; _lmWX += n.x * _lmW; _lmWY += n.y * _lmW;
                /* Track min/max inline to avoid redundant sort in recalculatePlayerMass */
                if (n.size < minSize) minSize = n.size;
                if (n.size > maxSize) maxSize = n.size;
            }
            if (validCount > 0) {
                x /= validCount;
                y /= validCount;
                this.viewX = x;
                this.viewY = y;
                this.viewXTrue = x;
                this.viewYTrue = y;
                /* mass-weighted centre, used only for the camera with "centerWeightCamera" */
                this._lmWeightX = _lmWS > 0 ? _lmWX / _lmWS : x;
                this._lmWeightY = _lmWS > 0 ? _lmWY / _lmWS : y;
            }

            this.playerSize = size;
            this.playerMass = ~~(targetSize / 100);
            this._playerMinSize = validCount > 0 ? minSize : 0;
            this._playerMaxSize = maxSize;
            /* the own cells counted above (removed or broken ones left out): the stats line's cell count */
            this._playerValidCells = validCount;
            this.recalculatePlayerMass();
            if ((defaultmapsettings.splitMergeSound || defaultmapsettings.massMilestoneSound) && window.application && typeof application._lmPlayAudioCue === 'function' && !window._lmReplayQuiet) {
                var _lmSndCtrlMb = window.multiboxPlayerEnabled ? +window.multiboxPlayerEnabled : 0;
                /* a focus change starts the piece count again; noted on every frame, also while a unit
                 * is controlled (back on the main player, pieces gained meanwhile, a virus pop, were
                 * no split) */
                if (this._lmSndLastSlot !== _lmSndCtrlMb) {
                    this._lmSndLastSlot = _lmSndCtrlMb;
                    this._lmSndPrevCount = 0;
                    this._lmSndSpawnAt = 0;
                }
                /* P1 cues here (while P1 holds focus); P2-P6 units invoke legendmod._lmStepGameplayCues in unit-own.ts */
                if (!_lmSndCtrlMb && this === window.legendmod) {
                    this._lmStepGameplayCues(this, !!(this.play && playersLength > 0), playersLength, this.playerMass, _lmMergedN, x, y, validCount > 0, 'p1');
                }
            }
            if (this.play && window.LMEvents._has('massUpdate')) {
                var _lmEvNow = Date.now();
                if (_lmEvNow - (this._lmEvMassAt || 0) >= 250) {
                    this._lmEvMassAt = _lmEvNow;
                    window.LMEvents.emit('massUpdate', { mass: Math.round(+this.playerMass || 0), cells: this.playerCells ? this.playerCells.length : 0 });
                }
            }
            /* Replay Studio samples (4/s): mass, cells and leaderboard place */
            if (this.play && window._lmRecLive && this === window.legendmod) window._lmRecSample(this);

            this.updateMultiboxUnitPositions();
        },
        /*
         * Each multibox unit's centre (spect.playerX/Y, what the camera follows)
         * from where its cells are drawn. setView() calls this every frame; it
         * used to run only while the main player was alive, so with the main
         * player dead the camera on the unit only moved per packet (plus a 10 ms
         * timer chain in spect.js).
         */
        updateMultiboxUnitPositions() {
            if (this.multiBoxPlayerExists && typeof spects !== "undefined" && spects) {
                for (var s = 0; s < spects.length; s++) {
                    if (spects[s] && spects[s].playerCellIDs && spects[s].playerCellIDs.length) {
                        spects[s].calculatePlayerMassAndPosition();
                    }
                }
            }
        },
        recalculatePlayerMass() {
            this.playerScore = Math.max(this.playerScore, this.playerMass);
            /* Always, whatever is switched on: the smallest and biggest cell and the cell count feed
             * every stats line value (BSTE, BMTE, MTE, STE, TTE, PTE, Cell count) and the helpers
             * (opponent colours and rings, split ranges, virus colours). Under a list of only some
             * of those switches, BSTE / BMTE / MTE / TTE / PTE and the cell count stayed 0 or stale
             * with each of them on alone (#210 SET-R01). Two products from the min / max tracked in
             * calculatePlayerMassAndPosition: no sort, no allocation. */
            var minS = this._playerMinSize || 0;
            var maxS = this._playerMaxSize || 0;
            this.playerMinMass = ~~(minS * minS / 100);
            this.playerMaxMass = ~~(maxS * maxS / 100);
            this.playerSplitCells = this._playerValidCells || 0;
            var mass
            if (window.multiboxPlayerEnabled && getActiveSpect(window.multiboxPlayerEnabled)) {
                mass = this.selectBiggestCell ? /** @type {LmMbUnit} checked above */ ((getActiveSpect(window.multiboxPlayerEnabled)) as LmMbUnit).playerMaxMass : /** @type {LmMbUnit} */ ((getActiveSpect(window.multiboxPlayerEnabled)) as LmMbUnit).playerMinMass;
            } else {
                mass = this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass;
            }
            // this.STE = i > 35 ? ~~(i * (i < 1000 ? 0.35 : 0.38)) : null; //Sonia2
            //this.STE = Math.floor(mass * Math.pow(1.15, 2)/4); //Sonia2	
            /*			
                        this.STE = Math.floor(mass * defaultmapsettings.dominationRate / 4); //Sonia2 //Maximal mass that we can eat by Split
                        this.MTE = Math.floor(mass * defaultmapsettings.dominationRate / 2); //Sonia2 //Maximal mass that we can eat by moving
                        this.BMTE = Math.ceil(mass * defaultmapsettings.dominationRate); //Sonia2 //minimal mass of enemy to Move To Eat
                        this.BSTE = Math.ceil(mass * defaultmapsettings.dominationRate * 2); //Sonia2 //minimal mass of enemy who can Split To Eat 
                        this.TTE = Math.ceil(mass / 6); //Sonia2 //minimal mass of your teammate to tricksplit, 
                        this.PTE = Math.floor(mass * 0.66); //Sonia2 //maximal enemys mass for presplit	
                    	
                    	
                                var i = this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass;
                                // this.STE = i > 35 ? ~~(i * (i < 1000 ? 0.35 : 0.38)) : null; //Sonia2
                                this.STE = Math.floor(i * 0.375); //Sonia2
                                this.MTE = Math.floor(i * 0.75); //Sonia2
                                this.BMTE = Math.ceil(i * 1.33); //Sonia2
                                this.BSTE = Math.ceil(i * 2.66); //Sonia2
                                this.TTE = Math.ceil(i / 6); //Sonia2
                                this.PTE = Math.floor(i * 0.66); //Sonia2					
            */
            lmApplyMassThresholds(this, mass, defaultmapsettings);


        },
        compareCells() {
            /* the own cells of the player you control: a selected unit only while it may hold the focus (lmMbUnitValid)
             * and lives (lmMbAlive; a dead, closed or reconnected unit's stale cells made every opponent "bigger");
             * never in a replay (playback sets play; _isReplay: renderFrame, before the world step) */
            var _mbSel = window.multiboxPlayerEnabled;
            var _selSp = _mbSel ? getActiveSpect(_mbSel) : null;
            var _lmSelUnit = !!(_selSp && lmMbUnitValid(_selSp));
            var _isPlaying = !this._isReplay && (_lmSelUnit ?
                lmMbAlive(_selSp) && lmUnitCellsInto(/** @type {number} set (_lmSelUnit) */ ((_mbSel) as number), this._lmActCells || (this._lmActCells = [])).length > 0 :
                !!(this.play && this.playerCells && this.playerCells.length > 0));
            /* RINGS-STATE: drawHelpers draws this frame's opponent rings and split ranges only then */
            this.ringsLive = _isPlaying;
            /* the selected unit has own cells this frame: its opponent colours (judged here) and the
             * virus colours are drawn also while the main player is dead (they asked LM.play only) */
            this._lmUnitPlaying = _lmSelUnit && _isPlaying;
            /* Dying Light's threat look asked for the threat level (lmDlSync): judged in this pass,
             * about 4 times a second (its look reads it as often), at once for another player to control */
            var _dlThr = _lmDlThr;
            if (_dlThr && !_isPlaying) { _lmDlThreat.valid = false; _lmDlThreat.level = 0; }
            if (_dlThr && _isPlaying && _lmDlThreat.valid && window.performance.now() - _lmDlThreat.t < LM_DL_THR_MS &&
                _lmDlThreat.unit === (_lmSelUnit ? +(_mbSel || 0) : 0)) _dlThr = false;
            if (_isPlaying && (defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.splitRange || defaultmapsettings.tripleSplitRange || _dlThr)) {
                var _splitOrRings = defaultmapsettings.splitRange || defaultmapsettings.oppRings;
                /* Triple split range: separate pooled cache of enemies >= 8x (can triple-split onto you) */
                var _triple = !!defaultmapsettings.tripleSplitRange, _wTSTE = 0;
                var _tsteArr = this.biggerTSTECellsCache || (this.biggerTSTECellsCache = []);
                /* Reset cache write cursors instead of .length=0 + push(new obj).
                 * Reuses pooled objects to avoid GC pressure (~200 allocs/frame → 0). */
                var _wBSTED = 0, _wBSTE = 0, _wB = 0, _wSS = 0, _wS = 0, _wSTE = 0, _wSTED = 0;
                if (_splitOrRings) {
                    if (!this._cachePool) {
                        /* One-time init: pre-allocate 256-slot object pools per category */
                        this._cachePool = true;
                        var _initPool = /** @param {LmThreatRec[] & { _pool?: (LmThreatRec & { targetX: number, targetY: number })[] }} arr */ function (arr: LmThreatRec[] & { _pool?: (LmThreatRec & { targetX: number, targetY: number })[] }) {
                            if (!arr._pool) { arr._pool = []; for (var pi = 0; pi < 256; pi++) arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 }); }
                        };
                        (this.biggerSTECellsCache || (this.biggerSTECellsCache = []));
                        (this.biggerCellsCache || (this.biggerCellsCache = []));
                        (this.smallerCellsCache || (this.smallerCellsCache = []));
                        (this.STECellsCache || (this.STECellsCache = []));
                        (this.biggerSTEDCellsCache || (this.biggerSTEDCellsCache = []));
                        (this.STEDCellsCache || (this.STEDCellsCache = []));
                        (this.SSCellsCache || (this.SSCellsCache = []));
                        _initPool(this.biggerSTECellsCache); _initPool(this.biggerCellsCache);
                        _initPool(this.smallerCellsCache); _initPool(this.STECellsCache);
                        _initPool(this.biggerSTEDCellsCache); _initPool(this.STEDCellsCache);
                        _initPool(this.SSCellsCache);
                    }
                }
                /* Hoist invariant lookups outside the cell loop */
                var _oppColors = defaultmapsettings.oppColors;
                var _integrity = LM.integrity;
                var _sizeThreshold = _integrity ? 13 : 14;
                var _activeSpect2 = _lmSelUnit ? _selSp : null;   /* the unit judged above, else the main player */
                var _mass = _activeSpect2 ? (this.selectBiggestCell ? _activeSpect2.playerMaxMass : _activeSpect2.playerMinMass) : (this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass);
                var _invMass = _mass > 0 ? 1.0 / _mass : 0;
                /* Pre-compute all 6 dominationRate thresholds (avoid repeated multiply in hot loop) */
                var _domRate = defaultmapsettings.dominationRate;
                var _domRate2 = defaultmapsettings.dominatedRate;
                var _thr4 = _domRate * 4, _thr2 = _domRate * 2, _thr1 = _domRate;
                var _thrD = _domRate2, _thrDh = _domRate2 * 0.5, _thrDq = _domRate2 * 0.25;
                /* Pre-compute oppColor thresholds for inline setCellOppColor */
                var _thr8 = _domRate * 8;
                var _playerOppColor = (typeof ogarcopythelb !== 'undefined' && ogarcopythelb) ? ogarcopythelb.color : null;
                var _cBSTED = defaultSettings.enemyBSTEDColor, _cBSTE = defaultSettings.enemyBSTEColor;
                /* #236: x8 and more (it can triple-split you) and equal size, theme colours of their own */
                var _cBTSTE = defaultSettings.enemyBTSTEColor || _cBSTED, _cEq = defaultSettings.enemyEqualColor || '#FFDC00';
                var _cB = defaultSettings.enemyBColor, _cS = defaultSettings.enemySColor;
                var _cSSTE = defaultSettings.enemySSTEColor, _cSSTED = defaultSettings.enemySSTEDColor;
                /* Viewport culling: skip cells outside visible area + ring offset margin */
                /* the screen, with Full Map too (it took the whole map's cells) */
                var _cullMinX = LM.camMinX - 800, _cullMinY = LM.camMinY - 800;
                var _cullMaxX = LM.camMaxX + 800, _cullMaxY = LM.camMaxY + 800;
                /* the frame grows its view by the server's view later (calMinMax): keep that
                 * area too, as the box of the last frame gave it here before (only a view that
                 * overlaps the camera, as there) */
                if (Number.isFinite(LM.srvViewMinX) && Number.isFinite(LM.srvViewMaxY) &&
                    LM.srvViewMinX < LM.camMaxX && LM.srvViewMaxX > LM.camMinX && LM.srvViewMinY < LM.camMaxY && LM.srvViewMaxY > LM.camMinY) {
                    _cullMinX = Math.min(_cullMinX, LM.srvViewMinX - 800); _cullMinY = Math.min(_cullMinY, LM.srvViewMinY - 800);
                    _cullMaxX = Math.max(_cullMaxX, LM.srvViewMaxX + 800); _cullMaxY = Math.max(_cullMaxY, LM.srvViewMaxY + 800);
                }
                var _cells = this.cells, _len = _cells.length;
                /* the threat: the own cells of the player you control, the smallest one's mass; also
                 * for the opponent rings (oppRings: an approaching player's ring is stronger, the
                 * records' threatLevel / motionConfidence), with the observed speeds followed
                 * LM_THR_HORIZON ms ahead (lmDlThreatLevel; time: the packets' clock, updateTime) */
                var _dlOwn = null, _dlMin = Infinity, _dlLvl = 0;
                /* (a cached older copy of the helpers' files: no motion, no ring threat) */
                var _thrRings = !!defaultmapsettings.oppRings && typeof lmDlThreatLevel === 'function', _thrH = 0, _thrNow = 0, _thrLeft = 0;
                /* the cheap reach test before a judgement (no sort, no other pass): the box of the own
                 * pieces' drawn and packet places, their biggest radius and fastest speed (L1) */
                var _rbX0 = Infinity, _rbY0 = Infinity, _rbX1 = -Infinity, _rbY1 = -Infinity, _rbR = 0, _rbV = 0, _rbT = 0;
                if (_dlThr || _thrRings) {
                    _thrH = typeof LM_THR_HORIZON === 'number' ? LM_THR_HORIZON : 0;
                    /* bounded: at most 192 players a frame judged for the rings, counted only for the
                     * ones the reach test lets through (a crowd past it keeps its rings as before) */
                    _thrLeft = 192;
                    _thrNow = this.time || Date.now();
                    /* how far a speed may move a place: the horizon and the oldest sample followed */
                    _rbT = _thrH > 0 ? _thrH + (typeof LM_THR_AGE_MS === 'number' ? LM_THR_AGE_MS : 250) : 0;
                    _dlOwn = _activeSpect2 ? this._lmActCells || [] : this.playerCells; /* (_lmActCells: made above) */
                    for (var _di = 0; _di < _dlOwn.length; _di++) {
                        var _dc = _dlOwn[_di];
                        if (_dc && _dc.size > 0) {
                            _dlMin = Math.min(_dlMin, ~~(_dc.size * _dc.size * 0.01));
                            if (_dc.removed) continue;
                            if (_dc.size > _rbR) _rbR = _dc.size;
                            if (_dc.x < _rbX0) _rbX0 = _dc.x;
                            if (_dc.x > _rbX1) _rbX1 = _dc.x;
                            if (_dc.y < _rbY0) _rbY0 = _dc.y;
                            if (_dc.y > _rbY1) _rbY1 = _dc.y;
                            if (_dc.targetX < _rbX0) _rbX0 = _dc.targetX;
                            if (_dc.targetX > _rbX1) _rbX1 = _dc.targetX;
                            if (_dc.targetY < _rbY0) _rbY0 = _dc.targetY;
                            if (_dc.targetY > _rbY1) _rbY1 = _dc.targetY;
                            var _dv = Math.abs(Number(_dc._lmVX)) + Math.abs(Number(_dc._lmVY));
                            if (_dv > _rbV && _dv < Infinity) _rbV = _dv;
                        }
                    }
                }

                for (var t = 0; t < _len; t++) {
                    var cell = _cells[t];
                    if (!cell || cell.isVirus || cell.invisible) continue;
                    /* Skip cells outside viewport + ring margin */
                    var _cx = cell.x, _cy = cell.y, _cs = cell.size;
                    if (_cx + _cs < _cullMinX || _cx - _cs > _cullMaxX ||
                        _cy + _cs < _cullMinY || _cy - _cs > _cullMaxY) continue;

                    var size = ~~(_cs * _cs * 0.01); /* same as /100 but avoids division */

                    if (size > _sizeThreshold) {
                        var fixMass = size * _invMass, _tl = 0, _tc = 0;
                        /* the threat: another real player's cell (no own cell of any unit, no hidden
                         * copy, food or ejected mass) bigger than the smallest own cell; for the rings
                         * only the ones that get a "bigger" ring and have a speed (lmObsVelocity; the
                         * rest keep 0: their rings as before) */
                        var _thrRing = _thrRings && _thrH > 0 && _thrLeft > 0 && fixMass >= _thr1 && typeof cell._lmVX === 'number';
                        if (size >= _dlMin * _domRate && !cell.isPlayerCell && !cell.isPlayerCellMulti &&
                            !cell._lmOwnProxy && !cell._lmMbPosDup && !cell.isFood && !cell.isEjected && !cell.removed &&
                            ((_dlThr && _dlLvl < 2) || _thrRing)) {
                            /* reach test: farther from every own piece's drawn and packet places than
                             * its widest reach (2 radii + the biggest own one + 1520, never less than
                             * the split reach) plus what both speeds can add (lmDlThreatLevel: 0) */
                            var _rq = _cs + _cs + _rbR + lmPhysicsRules.TWO_SPLIT_DISTANCE, _cv = Math.abs(Number(cell._lmVX)) + Math.abs(Number(cell._lmVY));
                            if (_rbT > 0 && _cv < Infinity) _rq += (_cv + _rbV) * _rbT;
                            if ((_cx >= _rbX0 - _rq && _cx <= _rbX1 + _rq && _cy >= _rbY0 - _rq && _cy <= _rbY1 + _rq) ||
                                (cell.targetX >= _rbX0 - _rq && cell.targetX <= _rbX1 + _rq && cell.targetY >= _rbY0 - _rq && cell.targetY <= _rbY1 + _rq)) {
                                if (_thrRing) _thrLeft--;
                                _tl = lmDlThreatLevel(cell, size, _dlOwn || [], _domRate, _thrH, _thrNow); /* (_dlOwn: set above) */
                                _tc = _lmThrConf;
                                if (_tl > _dlLvl) _dlLvl = _tl;
                            }
                        }
                        /* Inline setCellOppColor — eliminates function call per cell */
                        if (_oppColors) {
                            if (cell.isPlayerCell) {
                                cell.oppColor = _playerOppColor;
                            } else {
                                cell.oppColor = fixMass >= _thr8 ? _cBTSTE :
                                    fixMass >= _thr4 ? _cBSTED :
                                        fixMass >= _thr2 ? _cBSTE :
                                            fixMass >= _thr1 ? _cB :
                                                fixMass >= _thrD ? _cEq :
                                                    fixMass >= _thrDh ? _cS :
                                                        fixMass >= _thrDq ? _cSSTE : _cSSTED;
                            }
                        }
                        /* Inline cacheCells — reuse pooled objects, zero allocation */
                        /* (a main copy drawn for a unit's own cell, _lmOwnProxy, is ours: no ring) */
                        if (!cell.isPlayerCell && !cell._lmOwnProxy && _splitOrRings) {
                            var _arr, _wi;
                            if (fixMass >= _thr4) { _arr = this.biggerSTEDCellsCache; _wi = _wBSTED++; }
                            else if (fixMass >= _thr2) { _arr = this.biggerSTECellsCache; _wi = _wBSTE++; }
                            else if (fixMass >= _thr1) { _arr = this.biggerCellsCache; _wi = _wB++; }
                            else if (fixMass < _thr1 && fixMass > _thrD) { _arr = this.SSCellsCache; _wi = _wSS++; }
                            else if (fixMass > _thrDh) { _arr = this.smallerCellsCache; _wi = _wS++; }
                            else if (fixMass > _thrDq) { _arr = this.STECellsCache; _wi = _wSTE++; }
                            else { _arr = this.STEDCellsCache; _wi = _wSTED++; }
                            /* Grow pool on demand (rare: only if >256 cells in one category) */
                            if (_wi >= _arr.length) {
                                if (!_arr._pool) _arr._pool = [];
                                while (_arr._pool.length <= _wi) _arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                                _arr.push(_arr._pool[_wi]);
                            } else if (!_arr[_wi]) {
                                if (!_arr._pool) _arr._pool = [];
                                if (!_arr._pool[_wi]) _arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                                _arr[_wi] = _arr._pool[_wi];
                            }
                            var _obj = _arr[_wi];
                            _obj.x = _cx; _obj.y = _cy;
                            _obj.targetX = cell.targetX; _obj.targetY = cell.targetY;
                            _obj.size = _cs;
                            _obj.threatLevel = _tl; _obj.motionConfidence = _tc;
                        }
                        if (_triple && !cell.isPlayerCell && !cell._lmOwnProxy && fixMass >= _thr8) {
                            if (!_tsteArr._pool) _tsteArr._pool = [];
                            var _tObj = _tsteArr._pool[_wTSTE] || (_tsteArr._pool[_wTSTE] = { x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                            _tsteArr[_wTSTE++] = _tObj;
                            _tObj.x = _cx; _tObj.y = _cy;
                            _tObj.targetX = cell.targetX; _tObj.targetY = cell.targetY;
                            _tObj.size = _cs;
                            _tObj.threatLevel = _tl; _tObj.motionConfidence = _tc;
                        }
                    }
                }
                _tsteArr.length = _wTSTE;
                if (_dlThr) {
                    _lmDlThreat.t = window.performance.now();
                    _lmDlThreat.unit = _activeSpect2 ? +/** @type {number} set (_activeSpect2) */ ((window.multiboxPlayerEnabled) as number) || 0 : 0;
                    _lmDlThreat.level = _dlLvl;
                    /* from the own cells themselves: playerMinMass / playerMaxMass are only kept
                     * up while an opponent indicator is on */
                    _lmDlThreat.valid = _dlMin > 0 && _dlMin < Infinity;
                }
                /* Truncate arrays to actual count (no splice, just length assignment) */
                if (_splitOrRings) {
                    this.biggerSTEDCellsCache.length = _wBSTED;
                    this.biggerSTECellsCache.length = _wBSTE;
                    this.biggerCellsCache.length = _wB;
                    this.SSCellsCache.length = _wSS;
                    this.smallerCellsCache.length = _wS;
                    this.STECellsCache.length = _wSTE;
                    this.STEDCellsCache.length = _wSTED;
                }
            } else {
                if (this.biggerTSTECellsCache) this.biggerTSTECellsCache.length = 0;
                if (this.biggerSTEDCellsCache) {
                    this.biggerSTEDCellsCache.length = 0;
                    this.biggerSTECellsCache.length = 0;
                    this.biggerCellsCache.length = 0;
                    this.SSCellsCache.length = 0;
                    this.smallerCellsCache.length = 0;
                    this.STECellsCache.length = 0;
                    this.STEDCellsCache.length = 0;
                }
            }
        },
        /** @param {boolean} isPlayer @param {number} mass @returns {string} */
        setCellOppColor(isPlayer: boolean, mass: number): string {
            if (isPlayer) {
                return ogarcopythelb.color
            } else {
                if (mass >= defaultmapsettings.dominationRate * 8) return defaultSettings.enemyBTSTEColor || defaultSettings.enemyBSTEDColor
                else if (mass >= defaultmapsettings.dominationRate * 4) return defaultSettings.enemyBSTEDColor
                else if (mass >= defaultmapsettings.dominationRate * 2) return defaultSettings.enemyBSTEColor
                else if (mass >= defaultmapsettings.dominationRate) return defaultSettings.enemyBColor
                else if (mass >= defaultmapsettings.dominatedRate) return defaultSettings.enemyEqualColor || '#FFDC00'
                else if (mass >= defaultmapsettings.dominatedRate / 2) return defaultSettings.enemySColor
                else if (mass >= defaultmapsettings.dominatedRate / 4) return defaultSettings.enemySSTEColor
                else return defaultSettings.enemySSTEDColor
            }
        },
    });
    window._lmCore_world_player_metrics = true;
})();
