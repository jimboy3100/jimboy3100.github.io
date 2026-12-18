// @ts-check
/* map-bounds.js: the map border owner: server borders (_lmBorderValid, _lmOnServerBorder, _lmServerBorderNow,
 * _lmReapplyServerBorder), the Full Map border (_lmApplyFullBorder, _lmFullBorderNow) and setMapOffset.
 * Moved unchanged from LMexpress/engine/core/world/world-session.js (#80 B1).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /* A map border: the one rule of every connection, lmCoords.borderValid (spect/coords.js, #266
         * FX-MB-19; play.html loads it before any socket opens). */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         */
        _lmBorderValid(minX: number, minY: number, maxX: number, maxY: number) {
            return lmCoords.borderValid(minX, minY, maxX, maxY);
        },
        /* Opcode 64 (map border), plain and compressed. The server's raw border is kept as a frozen
         * snapshot of this connection (_lmServerBorder, epoch = connect sequence); the beacon and the
         * tab-return restore re-apply only that, never a box derived from food, camera or viewport.
         * A NaN, infinite, reversed, empty or overflowing border is dropped before mapSize or the tier change. */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         * @param {string=} _src
         */
        _lmOnServerBorder(minX: number, minY: number, maxX: number, maxY: number, _src?: string) {
            if (!this._lmBorderValid(minX, minY, maxX, maxY)) {
                if (!((this._lmBorderWarnAt || 0) > Date.now() - 5000)) {
                    this._lmBorderWarnAt = Date.now();
                    console.warn('[Protocol] Ignoring an invalid map border:', minX, minY, maxX, maxY);
                }
                return false;
            }
            this.viewMinX = minX; this.viewMinY = minY; this.viewMaxX = maxX; this.viewMaxY = maxY;
            this._lmServerBorder = Object.freeze({ minX: minX, minY: minY, maxX: maxX, maxY: maxY, epoch: this._connectSeq || 0 });
            this.setMapOffset(minX, minY, maxX, maxY);
            /* Bot frame: the player's own connection only (a multibox unit or spectator has its own frame).
             * agar.io gives every connection its own map: the full border is 14073..14210 wide and high
             * (a scale per axis) with its own centre, and playing connections also get small view-rect
             * borders (about 4250 x 2560) that are not the map. The first border wider and taller than
             * 14000 on this connection is its map; the bots get the mouse and the ghost cells in canonical
             * units, (raw - centre) * 14142.135623730952 / width, and map them into their own map. */
            if (maxX - minX > 14000 && maxY - minY > 14000 && window.userBots && this === window.legendmod &&
                !(window.userBots.offsetFixed && window.userBots.offsetSeq === (this._connectSeq || 0))) {
                window.userBots.offsetX = (minX + maxX) / 2;
                window.userBots.offsetY = (minY + maxY) / 2;
                window.userBots.scaleX = 14142.135623730952 / (maxX - minX);
                window.userBots.scaleY = 14142.135623730952 / (maxY - minY);
                window.userBots.offsetSeq = this._connectSeq || 0;
                window.userBots.offsetFixed = true;
                /* this server is ready: bots stopped by the server change start again here (once) */
                if (window._lmBotsResume && typeof window._lmBotsTryResume === 'function') setTimeout(window._lmBotsTryResume, 0);
            }
            return true;
        },
        /* this connection's last valid border, or null (none yet, or from an earlier socket) */
        _lmServerBorderNow() {
            var b = this._lmServerBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /* Re-derive the map from the snapshot. always=false: only when the map no longer matches it
         * (offset, size or bounds), so a normal tab return leaves the camera and map alone. */
        /**
         * @param {string=} _why
         * @param {boolean=} always
         */
        _lmReapplyServerBorder(_why?: string, always?: boolean) {
            var b = this._lmServerBorderNow();
            if (!b) return false;
            if (!always && this.mapOffsetFixed && this.mapOffset === 0 && this.mapSize === ~~(b.maxX - b.minX) &&
                this.mapMinX === b.minX && this.mapMinY === b.minY && this.mapMaxX === b.maxX && this.mapMaxY === b.maxY) return false;
            if (!this.isLegendWorld) this.mapOffsetFixed = false;
            this.setMapOffset(b.minX, b.minY, b.maxX, b.maxY);
            return true;
        },
        /*
         * agar.io's full map border (the first opcode 64 over 14000 x 14000; it comes twice at the
         * handshake and never changes; the ~4250 x 2560 view rects sent while playing never count).
         * Every connection gets its own offset, mirror and scale per axis: borders 14073..14211
         * wide and 14072..14199 high, so the real edges are used, not mapOffset 7071 - right
         * (which put mapMinX 47.6 off the real edge on a 14189.6 wide border). Cells stay in the
         * raw frame; raw + mapOffsetX is the centred coordinate (map centre 0) the minimap,
         * sectors, death markers, waves and the team relay use; mapMidX/Y = the exact centre, so
         * Rotate Map (translateX/Y) mirrors about it; mapSize / mapOffset stay 14142 / 7071 (the
         * minimap and sector scale; an edge is at most 0.2% past it). C and k of spect.js's
         * transform: world = k * (raw - C), the full map 14142.1356 wide edge to edge.
         * Kept for the connection (_lmFullBorder): a ClearAll restores it (flushCellsData).
         */
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        _lmApplyFullBorder(left: number, top: number, right: number, bottom: number) {
            this.mapOffsetX = -(left + right) / 2;
            this.mapOffsetY = -(top + bottom) / 2;
            this.mapMinX = left;
            this.mapMinY = top;
            this.mapMaxX = right;
            this.mapMaxY = bottom;
            this.mapMidX = (left + right) / 2;
            this.mapMidY = (top + bottom) / 2;
            this._lmBorderCX = (left + right) / 2;
            this._lmBorderCY = (top + bottom) / 2;
            var brSmall = this.gameMode === ':battleroyale' && !(right - left > 14000 && bottom - top > 14000);
            this._lmBorderKX = brSmall ? 1 : 14142.135623730952 / (right - left);
            this._lmBorderKY = brSmall ? 1 : 14142.135623730952 / (bottom - top);
            this._lmFullBorder = Object.freeze({ minX: left, minY: top, maxX: right, maxY: bottom, epoch: this._connectSeq || 0 });
        },
        /* this connection's agar.io full border, or null (none yet, or from an earlier socket) */
        _lmFullBorderNow() {
            var b = this._lmFullBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /* #317: true when a Battle Royale physical border differs materially from the currently fixed one
         * (e.g. lobby border vs round arena border, or consecutive rounds of different sizes on one socket). */
        _lmBrBorderChanged(left: number, top: number, right: number, bottom: number) {
            if (this.gameMode !== ':battleroyale' || !this.mapOffsetFixed || LM.isLegendWorld) return false;
            var prev = this._lmFullBorderNow();
            if (!prev) return true;
            var pw = Math.abs(right - left), ph = Math.abs(bottom - top);
            var ow = prev.maxX - prev.minX, oh = prev.maxY - prev.minY;
            return Math.abs(pw - ow) > 200 || Math.abs(ph - oh) > 200 ||
                Math.abs((left + right) / 2 - (prev.minX + prev.maxX) / 2) > 200 ||
                Math.abs((top + bottom) / 2 - (prev.minY + prev.maxY) / 2) > 200;
        },
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        setMapOffset(left: number, top: number, right: number, bottom: number) {
            /* a NaN, infinite, reversed or empty border changes nothing (see _lmOnServerBorder) */
            if (!this._lmBorderValid(left, top, right, bottom)) return;
            /* LMEvents 'connectionReady': once per connection, at its first map border (it comes
             * right after the handshake on every server type), sent after this packet is read:
             * { server: host, mode: game mode, session: lmSessionType() } */
            if (this === window.legendmod && this._lmReadySeq !== this._connectSeq) {
                this._lmReadySeq = this._connectSeq;
                var _lmRdy = this, _lmRdySeq = this._connectSeq;
                setTimeout(function () {
                    if (_lmRdy._connectSeq !== _lmRdySeq || !window.LMEvents._has('connectionReady')) return;
                    window.LMEvents.emit('connectionReady', {
                        server: typeof _lmHostOnly === 'function' ? _lmHostOnly(_lmRdy.ws) : '',
                        mode: String(_lmRdy.gameMode || '').replace(/^:/, ''),
                        session: typeof window.lmSessionType === 'function' ? window.lmSessionType() : ''
                    });
                }, 0);
            }
            var temp, temp2;
            var _srvTok = typeof lmWorldDom === 'function' ? lmWorldDom('token') : '';
            if (typeof _srvTok === 'string' && _srvTok.includes('replay^')) {
                temp = _srvTok.replace('replay^', '').split('(')[0].split('.lm')[0];
                if (temp.length === 7) {
                    temp2 = true;
                }
            }

            var pWidth = Math.abs(right - left);
            var pHeight = Math.abs(bottom - top);
            var brSmallOfficial = !LM.isLegendWorld && this.connectionIntegrity && this.serverType !== 'deltio' && this.serverType !== 'raga' &&
                !temp2 && this.gameMode === ':battleroyale' && !(pWidth > 14000 && pHeight > 14000) && pWidth >= 5000 && pHeight >= 5000;

            if (LM.isLegendWorld) {
                /* Expanding Land: dynamic sizing from border values */
                var newMapSize = ~~pWidth;
                this.mapOffset = 0;
                LM.mapOffset = 0;
                this.mapSize = newMapSize;

                /* The server uses a circular map: border diameter = 2 * size / √π.
                 * Convert back to the internal map size before comparing
                 * against tier thresholds so the display matches the server. */
                var internalSize = newMapSize * Math.sqrt(Math.PI) / 2;
                var tierSizes = [7071, 10000, 14142, 20000, 28284, 40000, 56569, 80000, 113137, 160000, 226274, 320000, 452548];
                var derivedTier = 0;
                for (var ti = tierSizes.length - 1; ti >= 0; ti--) {
                    if (internalSize >= tierSizes[ti] - 2) { derivedTier = ti; break; }
                }
                LM.mapTier = derivedTier;
            } else if (((this.connectionIntegrity && this.serverType !== 'deltio' && this.serverType !== 'raga') || temp2) && !brSmallOfficial) {
                /* agar.io standard server: hardcoded 14142 (delt.io and Raga.pw have the agar.io keys
                 * but send their own border, read as the generic private servers' below) */
                this.mapSize = 14142;
                this.mapOffset = this.mapSize / 2;
            } else {
                /*
                 * MultiOgar / generic private servers:
                 *
                 * Opcode 64 is the authoritative border for THIS connection.
                 *
                 * NEVER inherit mapSize from the previous arena.
                 * In particular, switching from Expanding Land can leave mapSize at
                 * 80000 / 160000 / etc. The old "only grow" test then makes a normal
                 * MultiOgar map appear in the bottom-right corner.
                 */
                if (
                    Number.isFinite(pWidth) &&
                    pWidth > 0 &&
                    Number.isFinite(pHeight) &&
                    pHeight > 0
                ) {
                    this.mapSize = Math.max(pWidth, pHeight);
                }

                this.mapOffset = this.mapSize / 2;
            }

            /*
             * Every opcode-64 packet from a generic MultiOgar/private server is an
             * authoritative map-border packet.
             */
            var isGenericPrivate =
                !LM.isLegendWorld &&
                (!this.connectionIntegrity || this.serverType === 'deltio' || this.serverType === 'raga') &&
                !temp2;

            /*
             * Official agar.io (as in Delta): only a border larger than
             * 14000 x 14000 is the full map, and once it is fixed later opcode 64
             * packets on this connection are ignored (agar.io also sends smaller
             * ones during play, which shifted the offset).
             */
            var brChanged = this._lmBrBorderChanged(left, top, right, bottom);
            var isFullPacket = LM.isLegendWorld ||
                ((this.connectionIntegrity && this.serverType !== 'deltio' && this.serverType !== 'raga')
                    ? ((!this.mapOffsetFixed || brChanged) && ((pWidth > 14000 && pHeight > 14000) || brSmallOfficial))
                    : (isGenericPrivate ||
                        (pWidth > 6000 && pHeight > 6000) ||
                        (pWidth >= (this.mapSize - 500))));
            if (brChanged && isFullPacket && this === window.legendmod && typeof window !== 'undefined') {
                window.lmFullMapLastPlan = null;
            }

            if (!this.mapOffsetFixed || isFullPacket) {
                if (LM.isLegendWorld) {
                    /* Expanding Land: centred coordinates, every border packet taken as it is, so the
                     * map grows and shrinks with the server. Kept apart from the agar.io branch below,
                     * whose offset math with mapOffset 0 gives min = max (an EL replay with a
                     * 7-character token, or an EL socket counted as integrity). The minimap omits
                     * LM.mapOffset for EL. */
                    this.mapOffsetX = this.mapSize / 2;
                    this.mapOffsetY = this.mapSize / 2;
                    this.mapMinX = left;
                    this.mapMinY = top;
                    this.mapMaxX = right;
                    this.mapMaxY = bottom;
                    /* spect.js: Expanding Land units share this frame (no centre or scale needed) */
                    this._lmBorderCX = this._lmBorderCY = this._lmBorderKX = this._lmBorderKY = null;
                } else if ((this.connectionIntegrity && this.serverType !== 'deltio' && this.serverType !== 'raga') || temp2) {
                    var _lmFull = isFullPacket ? null : this._lmFullBorderNow();
                    if (isFullPacket) {
                        this._lmApplyFullBorder(left, top, right, bottom);
                    } else if (_lmFull) {
                        /* a view rect after a ClearAll (mapOffsetFixed off): the full border stays */
                        this._lmApplyFullBorder(_lmFull.minX, _lmFull.minY, _lmFull.maxX, _lmFull.maxY);
                        this.mapOffsetFixed = true;
                    } else {
                        /* no full border on this connection yet (a replay that starts later):
                         * provisional from this one, as before */
                        this.mapOffsetX = this.mapOffset - right;
                        this.mapOffsetY = this.mapOffset - bottom;
                        this.mapMinX = -this.mapOffset - this.mapOffsetX;
                        this.mapMinY = -this.mapOffset - this.mapOffsetY;
                        this.mapMaxX = this.mapOffset - this.mapOffsetX;
                        this.mapMaxY = this.mapOffset - this.mapOffsetY;
                    }
                } else {
                    var currentWidth =
                        (this.mapMaxX != null && this.mapMinX != null)
                            ? (this.mapMaxX - this.mapMinX)
                            : 0;

                    if (
                        isGenericPrivate ||
                        !this.mapOffsetFixed ||
                        pWidth >= currentWidth
                    ) {
                        /*
                         * Private servers derive their origin from the actual
                         * border packet. Their minimap adds LM.mapOffset, so
                         * hardcoding another half-map here double-shifts
                         * coordinates toward the lower-right.
                         * Centre each axis on its own midpoint. Same value as
                         * mapOffset - right/bottom for the axis equal to mapSize,
                         * but a shorter axis of a non-square border was
                         * bottom-aligned before.
                         */
                        this.mapOffsetX =
                            -(left + right) / 2;
                        this.mapOffsetY =
                            -(top + bottom) / 2;
                        this._lmBorderCX = (left + right) / 2;
                        this._lmBorderCY = (top + bottom) / 2;
                        this._lmBorderKX = this._lmBorderKY = 1;

                        this.mapMinX = left;
                        this.mapMinY = top;
                        this.mapMaxX = right;
                        this.mapMaxY = bottom;
                    }
                }
                this.mapMidX = (this.mapMaxX + this.mapMinX) / 2;
                this.mapMidY = (this.mapMaxY + this.mapMinY) / 2;
                if (!this.mapOffsetFixed) {
                    this.viewX = (right + left) / 2;
                    this.viewY = (bottom + top) / 2;
                }
                if (isFullPacket) {
                    this.mapOffsetFixed = true;
                }
            }

            /* this is legendmod (LM): its map state is written above once (#266 FX-WORLD-18: the LM copies were self-assignments) */
            if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = this.mapOffsetFixed;
            this.addSpect();
        }
    });
    window._lmCore_map_bounds = true;
})();
