/* PixiJS label renderer: shared text atlas, standalone textures, ordered runs and frame-owned resources. The text pass (_lmTextPassCells) supplies glyph instances; missing labels retain the Canvas2D fallback. */
(function () {
    var drawRender = window.drawRender;
    var _lmInTextBegin = false;

    window._lmMergeDescriptors(drawRender, {
        /* the label layer, made once with the renderer (_lmPixiBuild), and the text state the pass
         * needs (caches, raster canvas, instance array). The text caches are already those of this
         * context: _lmPixiAdopt reset them (_lmPixiCachesReset) right before _lmPixiBuild, and nothing
         * makes a text resource in between (#253 RES-09: they were reset a second time here) */
        _lmPixiTextBuild(P) {
            var X = window.PIXI as LmPixiApi;
            var banks = this.glTextAtlasBanks = this.glTextAtlasBanks || 8;
            if (!this.glTextAtlasData) {
                this.glTextAtlasMax = 1024;
                this.glTextAtlasData = new Float32Array(this.glTextAtlasMax * 11);
            }
            if (!this._textCanvas) {
                this._textCanvas = document.createElement('canvas');
                this._textCtx = this._textCanvas.getContext('2d')!;
            }
            var G = this._lmGlslTextAtlas(banks), self = this;
            P.textProg = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-text' });
            var OG = this._lmGlslTextOwn(G.vs);
            P.textOwnProg = new X.GlProgram({ vertex: OG.vs, fragment: OG.fs, name: 'lm-text-own' });
            P.textQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            /* samplers of banks not made yet (an incomplete array texture would draw nothing) */
            P.textNone = new X.TextureSource({ width: 1, height: 1, arrayLayerCount: 1, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            P.textSegs = [];
            P.textN = 0;
            P.textOwnSegs = [];
            P.textOwnN = 0;
            /* the depth test of the text pass: LEQUAL (a label on its own body's depth);
             * PixiJS keeps the GL default LESS and never sets the function itself */
            var layer = P.layers.text;
            layer.addChild(new X.RenderContainer({ render: function (r) { self._lmRawGlDepth(r.gl, true); } }));
            P.textPool = new X.Container();
            layer.addChild(P.textPool);
            layer.addChild(new X.RenderContainer({ render: function (r) { self._lmRawGlDepth(r.gl, false); } }));
            P.text = true;
        },
        /* the text caches of a new context */
        _lmPixiTextReset() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (this._lmTextIdleTimer) clearTimeout(this._lmTextIdleTimer);
            this._lmTextIdleTimer = 0;
            this._lmTextIdleDraining = false;
            var freeMap = function (map: ReadonlyMap<unknown, LmTextEntry> | null, self: DrawRender) {
                if (!map) return;
                map.forEach(function (e) {
                    if (e && (e.pxSrc || e.tex)) self._lmTextOwnFree(e);
                });
            };
            freeMap(this.glTextCache, this);
            freeMap(this._lmMassTex, this);
            if (P) {
                P.textOwnPreparing = false;
                this._lmPixiOwnRetire!(P);
                P.textEpochF = -1;
                P.textEpochError = null;
                P.textBadFrame = -1;
            }
            this._lmTextStageBad = null;
            /* the PixiJS sources of the atlas banks are destroyed (else they stay in PixiJS's texture
             * list); raw GL textures of a lost or dropped context go with it */
            var a = this._lmTextAtlas, bk = a && a.banks;
            if (bk) for (var i = 0; i < bk.length; i++) { try { if (bk[i] && bk[i].src) bk[i].src!.destroy(); } catch (e) { } }
            this.glTextCache = new Map();
            if (this._lmNickLatest) this._lmNickLatest.clear();
            this.glTextCacheMaxSize = 500;
            this._lmTextBytes = 0;
            this._lmMassTex = null;
            this._lmMassBytes = 0;
            this._lmTextAtlas = null;
        },
        _lmTextOwnFree(e) {
            if (!e) return;
            if (e.pxSrc) {
                var P = this._lmPixi as LmPixiTextState | null | undefined, src = e.pxSrc;
                e.pxSrc = null;
                if (P && e.pxGen === (this._lmGlGen || 0) && P.textOwnPreparing && e.pxPinned === P.frameN) {
                    (P.textOwnRetire || (P.textOwnRetire = [])).push(src);
                } else {
                    try { src.destroy(); } catch (err) { }
                }
                e.pxPinned = -1;
            }
            /* tex is the GL texture of pxSrc (_lmPixiTextOwnPut sets both): PixiJS deletes it */
            e.tex = null;
        },
        _lmPixiOwnRetire(P) {
            if (!P || !P.textOwnRetire || !P.textOwnRetire.length) return;
            while (P.textOwnRetire.length) {
                var src = P.textOwnRetire.pop();
                try { if (src && !src.destroyed) src.destroy(); } catch (err) { }
            }
        },
        _lmPixiTextOwnPut(e, w, h, at, stage) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, X = window.PIXI as LmPixiApi, gl = this._lmTextGl();
            if (!P || !gl || P.lost || !(w > 0 && h > 0)) return false;
            var gen = this._lmGlGen || 0, R = P.renderer;
            var reuse = !!(e.pxSrc && e.tex && e.pxGen === gen && e.pxW === w && e.pxH === h && e.pxPinned !== P.frameN);
            var src = reuse ? e.pxSrc : null;
            /* the text into the texture (a new one: a PixiJS texture source of its own), the GL state
             * put back (render-pixi-gl.js); null: not written, or a restore failed (#74 B4) */
            var defer = !!(stage && at && at.length > 3 && this._lmTextBatchOn);
            var _fzUp = window.clientProfiler && window.clientProfiler.freeze, _fzUpTok = 0, _fzUpFail = false;
            try { if (_fzUp && (_fzUp.diagnosticOnly || _fzUp.on) && _fzUp.enterScope) _fzUpTok = _fzUp.enterScope(35, 0); } catch (eSc) { }
            try {
            var tex = this._lmRawGlOwnPut(gl, reuse ? e.tex! : null, function () {
                src = new X.TextureSource({
                    width: w, height: h, format: 'rgba8unorm',
                    viewDimension: '2d', dimensions: '2d', autoGarbageCollect: false
                });
                return R.texture.getGlSource(src).texture;
            }, stage, at, w, h, defer);
            P.rawGl = true;
            if (tex) {
                /* published only now: the entry's previous texture goes once the new one is complete */
                if (!reuse) {
                    this._lmTextOwnFree(e);
                    e.pxSrc = src!; e.tex = tex; e.pxGen = gen;
                    e.pxW = w; e.pxH = h; e.pxPinned = -1;
                }
                if (defer) stage!.list.push({ slot: null, ownTex: tex, ownEntry: e, x: at![2], y: at![3], w: w, h: h });
                return true;
            }
            /* failed: a fresh texture is destroyed and the entry keeps the one it had; a reused one
             * may hold half its pixels, so the entry loses it */
            if (!reuse) { if (src) { try { src.destroy(); } catch (e2) { } } } else this._lmTextOwnFree(e);
            return false;
            } catch (errUp) {
                _fzUpFail = true;
                throw errUp;
            } finally {
                try { if (_fzUp && _fzUp.leaveScope) _fzUp.leaveScope(_fzUpTok, _fzUpFail); } catch (eScEnd) { }
            }
        },
        _lmPixiTextOwnQuad(e, x, y, hw, hh, oy, z, alpha) {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!P || !P.textOwnProg || !e.pxSrc || !e.tex || e.pxGen !== (this._lmGlGen || 0) ||
                !(e.w > 0 && e.h > 0 && hw > 0 && hh > 0)) return false;
            var T = P.textTo, owner = P.textOwner;
            var _fzOq = window.clientProfiler && window.clientProfiler.freeze, _fzOqTok = 0;
            try { if (_fzOq && (_fzOq.diagnosticOnly || _fzOq.on) && _fzOq.enterScope) _fzOqTok = _fzOq.enterScope(50, 0); } catch (eSc) { }
            try {
            var a = alpha >= 0 ? alpha :
                owner ? owner.tAlpha :
                    defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1;
            if (this._lmTextBatchN) this._lmTextFlush(owner ? owner.tAlpha : undefined);
            if (!T) this._lmPixiOrdBefore();
            var pool, at;
            if (T) {
                pool = T.ownSegs || (T.ownSegs = []);
                at = T.ownN || 0;
                T.ownN = at + 1;
            } else {
                pool = P.textOwnSegs || (P.textOwnSegs = []);
                at = P.textOwnN || 0;
                P.textOwnN = at + 1;
            }
            var S = pool[at] || (pool[at] = this._lmPixiTextMesh(P, !T, e.pxSrc));
            var D = P.textOwnData || (P.textOwnData = new Float32Array(11));
            D[0] = x; D[1] = y; D[2] = hw; D[3] = hh; D[4] = oy; D[5] = z;
            D[6] = 0; D[7] = 0; D[8] = e.w; D[9] = e.h;
            D[10] = e.premul ? -1 : 0;
            S.base = this._lmPxArenaPut(S.A, D, 0, 1);
            S.n = 1;
            var u = S.u.uniforms, s = this.scale || 1;
            u.u_viewCenter[0] = this.camX; u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = (!T && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            u.u_res[0] = P.canvas.width; u.u_res[1] = P.canvas.height;
            u.u_atlasInv[0] = 1 / e.w; u.u_atlasInv[1] = 1 / e.h;
            u.u_alpha = a;
            S.u.update();
            if (S.shader.resources['u_own'] !== e.pxSrc) S.shader.resources['u_own'] = e.pxSrc;
            e.pxPinned = P.frameN!;
            this._lmPxAdd(T ? T.into : P.textPool, S.rc);
            if (!T && this._lmPxOrdOn && this._lmPxO) {
                var O = this._lmPxO, pad = 2 / (O.px || 1);
                O.tb = this._lmPxBoxPut(O.tb, O.tn, O.tu, x - hw - pad, y + oy - hh - pad, x + hw + pad, y + oy + hh + pad);
                O.tn++;
            }
            return true;
            } finally { try { if (_fzOqTok && _fzOq && _fzOq.leaveScope) _fzOq.leaveScope(_fzOqTok); } catch (eScEnd) { } }
        },
        _lmPixiTextReady() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            return !!(P && P.text && !P.lost && P.state === 'ready');
        },
        /* a w x h texture array of n layers made by PixiJS, and its GL texture for the label
         * atlas's GPU copies (_lmTextAtlasBank); mips: the mip levels PixiJS allocates for every
         * layer (the skin arrays, #141 item 5; none or 1: the base level only). Their pixels are
         * the owner's to write: PixiJS does not generate them (autoGenerateMipmaps off) */
        _lmPixiTexArray(w, h, n, mips) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, X = window.PIXI as LmPixiApi;
            var src = new X.TextureSource({ width: w, height: h, arrayLayerCount: n, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false,
                mipLevelCount: mips && mips > 1 ? mips : 1, autoGenerateMipmaps: false });
            try {
                var glt = P!.renderer.texture.getGlSource(src);
                if (!glt || !glt.texture) throw new Error('Pixi texture array allocation failed');
                return { src: src, tex: glt.texture };
            } catch (e) {
                try { src.destroy(); } catch (cleanup) { }
                throw e;
            } finally { P!.rawGl = true; }
        },
        /* one label draw (instances: the 11 floats of glTextAtlasData, in the frame's label arena:
         * _lmPxArena); depth: tested LEQUAL without writes (the cell pass), else not tested (the
         * layers of render-pixi-fx.js) */
        _lmPixiTextMesh(P, depth, ownSrc) {
            var X = window.PIXI as LmPixiApi;
            var A = this._lmPxArena(P, 'text', 11, { a_quad: [0, 'float32x4'], a_offZ: [16, 'float32x2'], a_rect: [24, 'float32x4'], a_layer: [40, 'float32'] }, ['a_pos', P.textQuad]);
            var u = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_res: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_atlasInv: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_alpha: { value: 1, type: 'f32' }
            });
            var res: Record<string, LmPixiSource | LmPixiWorldUniformGroup<LmPixiTextUniforms>> = ownSrc ? { lmText: u, u_own: ownSrc } : { lmText: u };
            if (!ownSrc) for (var b = 0; b < (this.glTextAtlasBanks || 8); b++) res['u_atlas' + b] = P.textNone;
            /* the frame blend (normal-npm), depth tested, no depth writes */
            var st = X.State.for2d();
            st.depthTest = depth !== false;
            st.depthMask = false;
            var D = this._lmPxRun(A, new X.Shader({ glProgram: ownSrc ? P.textOwnProg : P.textProg, resources: res }), st);
            (D as LmPixiTextRun).u = u;
            return D as LmPixiTextRun;
        },
        /* _lmTextFlush with PixiJS: the n queued instances (alpha: that alpha, else the label
         * alpha) as the next label mesh of this frame, in the order of the batches: in the cell
         * pass, or in the layer of a stand-in context (P.textTo, render-pixi-fx.js) */
        _lmPixiTextSeg(n, alpha) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, a = this._lmTextAtlas;
            if (!(n > 0)) return;
            var _fzSg = window.clientProfiler && window.clientProfiler.freeze, _fzSgTok = 0;
            try { if (_fzSg && (_fzSg.diagnosticOnly || _fzSg.on) && _fzSg.enterScope) _fzSgTok = _fzSg.enterScope(50, 0); } catch (eSc) { }
            try {
            /* a positive batch needs the current atlas of PixiJS's live context with a source for
             * every bank its labels can name; else it fails closed (a miss, and a throw for the
             * scene's abort or the frame recovery) before any mesh, arena write or counter */
            var bks = a && a.banks, bad = bks ? bks.length : 0;
            while (bad > 0 && bks![bad - 1] && bks![bad - 1].src) bad--;
            if (!P || !P.text || P.lost || !a || !a.layers || a.gl !== P.gl || !a.banks.length || bad) {
                this._lmPixiTextMiss = true;
                throw new Error('native text atlas unavailable');
            }
            var T = P.textTo, S;
            if (T) {
                S = T.segs[T.n] || (T.segs[T.n] = this._lmPixiTextMesh(P, false));
                T.n++;
                this._lmPxAdd(T.into, S.rc);
            } else {
                var k = P.textN++;
                S = P.textSegs[k] || (P.textSegs[k] = this._lmPixiTextMesh(P, true));
                /* ordered mode (P7): the bodies of the run before these labels */
                this._lmPixiOrdBefore();
                this._lmPxAdd(P.textPool, S.rc);
            }
            S.base = this._lmPxArenaPut(S.A, this.glTextAtlasData, 0, n);
            S.n = n;
            var u = S.u.uniforms, s = this.scale || 1;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            /* (the replay filter of the ordered mode: into a texture, y up) */
            u.u_viewScale[1] = (!T && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            u.u_res[0] = P.canvas.width;
            u.u_res[1] = P.canvas.height;
            u.u_atlasInv[0] = 1 / a.w;
            u.u_atlasInv[1] = 1 / a.h;
            /* none: undefined >= 0 is false */
            u.u_alpha = alpha! >= 0 ? alpha! : defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0;
            S.u.update();
            var res = S.shader.resources;
            this._lmPixiBindBanks(res, a, P);
            } finally { try { if (_fzSgTok && _fzSg && _fzSg.leaveScope) _fzSg.leaveScope(_fzSgTok); } catch (eScEnd) { } }
        },
        /* point each u_atlasN of a text shader at its bank (the none texture for a bank not made) */
        _lmPixiBindBanks(res, a, P) {
            for (var b = 0, nb = this.glTextAtlasBanks || 8; b < nb; b++) {
                var bk = a.banks[b] || a.banks[0];
                var want = (bk && bk.src) || P.textNone;
                if (res['u_atlas' + b] !== want) res['u_atlas' + b] = want;
            }
        },
        /* Run shared atlas maintenance at most once per frame epoch before the first FX or cell atlas producer. */
        _lmPixiTextBeginOnce() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!P || !this._lmPixiTextReady()) return false;
            var f = P.frameN || 0;
            if (P.textEpochF !== f) {
                P.textEpochF = f;
                P.textEpochError = null;
                var _fzBeg1 = !_lmInTextBegin ? (window.clientProfiler && window.clientProfiler.freeze) : null;
                var _fzBeg1Tok = 0, _fzBeg1Fail = false;
                try { if (_fzBeg1 && (_fzBeg1.diagnosticOnly || _fzBeg1.on) && _fzBeg1.enterScope) _fzBeg1Tok = _fzBeg1.enterScope(32, 0); } catch (eScBeg1) { }
                try {
                    if (typeof this._lmTextRecoverStage === 'function') this._lmTextRecoverStage();
                    this._lmTextFrameBegin();
                } catch (err) {
                    _fzBeg1Fail = true;
                    P.textEpochError = err || new Error('text maintenance failed');
                    this._lmPixiTextMiss = true;
                    throw P.textEpochError;
                } finally {
                    try { if (_fzBeg1Tok && _fzBeg1 && _fzBeg1.leaveScope) _fzBeg1.leaveScope(_fzBeg1Tok, _fzBeg1Fail); } catch (eScBeg1End) { }
                }
            }
            if (P.textEpochError) throw P.textEpochError;
            return true;
        },
        /* #222 Legend 3D (owner direction 2026-12-12: names roll with the balls): a nick queued to be
         * printed on its cell's ball (drawPixiCellText, in a frame the 3D bodies draw: _lm3dText). Its
         * atlas slot and texels as the flat label, its size fitted onto the front of the ball (at
         * most 86% of the radius each side, its height 60%); a nick that would print under half its
         * size (a long name on a small ball) and one not in the atlas stay upright as before (false;
         * L3D-R07: one printed last time goes upright under 0.5, an upright one is printed again from
         * 0.56, so a wobbling membrane does not flip it every frame).
         * L3D-R07: the ball is the drawn body: a jelly body's the disc inside this frame's outline
         * (_lm3dJellyPut: st.jr, a dent or squeeze makes it smaller, so the print never leaves the
         * membrane), a classic body's the cell's radius times its eat pulse (_lmEatPulseK, as the body
         * mesh draws it). 15 floats: the flat label's 11 and the ball's orientation and radius (a_orient). */
        _lm3dNick(e: LmTextEntry, cell: LmCell, offY: number, worldH: number, z: number, mass?: boolean): boolean {
            var st = cell._lm3d;
            if (!st || !(e.w > 0 && e.h > 0) || !(worldH > 0)) return false;
            if (this._lm3dCode(e) === undefined && !this._lmPxOrdOn) return false;
            var hh = worldH * 0.5, k = this._lm3dFit(cell, hh * e.w / e.h, hh, offY, mass ? 1 : 0);
            if (k === 0) return false;
            if (k < 0) return true;
            var pt = this.getLegendWorldAttachedRenderPoint(cell.x, cell.y, this._elMapPointA);
            return this._lm3dPush(e, cell, pt.x, pt.y, 0, hh * e.w / e.h, hh, offY, z, k);
        },
        /* the bank code of a label entry's atlas slot, undefined when it is not drawable from the atlas */
        _lm3dCode(e: LmTextEntry): number | undefined {
            var sl = e.slot, a = sl ? e.atlas : null;
            return sl && a && a === this._lmTextAtlas && !sl.freed ? a.code[sl.page] : undefined;
        },
        /* #252 section 5: the fit of one printed group (the nick, or the mass under it: half width hw, half
         * height hh, its centre offY below the ball's) on its ball. A number: its scale k on the ball (the
         * group is printed), 0 (it is not printed: upright as before) or -1 (it lies wholly on the far
         * side, handled and left out of the draw). k hysteresis per group (kind 0 the nick st.np, 1 the mass st.mp, 2 a mark st.bp):
         * one printed last time goes upright under 0.5, an upright one is printed again from 0.56. The ball
         * radius it is printed on is left in _lm3dR for _lm3dPush. A virus (no orientation) and the ordered pass
         * (it must composite the label with its own body, before later translucent bodies) stay upright. */
        _lm3dFit(cell: LmCell, hw: number, hh: number, offY: number, kind: number): number {
            var st = cell._lm3d, r = cell.size;
            if (!st || cell.isVirus || st.f !== (this._jellyFrameId || 0) || !(hw > 0 && hh > 0) || !(r > 0)) return 0;
            r = st.jf === st.f ? st.jr : cell._eatPulseTime ? r * this._lmEatPulseK(cell, Date.now()) : r;
            if (!(r > 0)) return 0;
            /* a stretched body (section 6): the print stays inside its narrower side */
            r *= this._lm3dSqK(cell);
            if (this._lmPxOrdOn) { this._lm3dOn(st, kind, false); return 0; }
            var extentY = hh + Math.abs(offY), extent = Math.sqrt(hw * hw + extentY * extentY);
            var k = Math.min(1, 0.86 * r / hw, 0.6 * r / hh, 0.94 * r / extent);
            if (!(k >= ((kind === 1 ? st.mp : kind === 2 ? st.bp : st.np) ? 0.5 : 0.56))) {
                this._lm3dOn(st, kind, false);
                return 0;
            }
            /* the print is part of the surface and rolls with it at every angle (no upright snap): the shader
             * maps it in body space from the ball's orientation, foreshortened towards the rim and faded
             * softly there. Here only a group wholly on the far side is left out of the draw (the packed
             * quaternion convention w >= 0, as the shader reconstructs it). */
            var qx = st.s ? 0 : st.px, qy = st.s ? 0 : st.py, qz = st.s ? 0 : st.pz;
            var qw = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz));
            var zz = 1 - 2 * (qx * qx + qy * qy);
            var ax = 2 * (qx * qz - qw * qy), ay = 2 * (qy * qz + qw * qx);
            var u = hw * k / r, v = extentY * k / r;
            var depthZ = Math.sqrt(Math.max(0, 1 - u * u - v * v));
            this._lm3dOn(st, kind, true);
            if (zz * (zz > 0 ? 1 : depthZ) + Math.abs(ax) * u + Math.abs(ay) * v <= 0) return -1;
            this._lm3dR = r;
            return k;
        },
        _lm3dOn(st: LmRoll3d, kind: number, on: boolean): void {
            if (kind === 1) st.mp = on; else if (kind === 2) st.bp = on; else st.np = on;
        },
        /* queues one label entry of a printed group (16 floats: the flat label's 11, the ball's orientation and
         * radius (a_orient) and the label's offset across the ball's centre dx), scaled by the group's k.
         * px, py: the ball's render point. false: the entry is not in the atlas (nothing queued). */
        _lm3dPush(e: LmTextEntry, cell: LmCell, px: number, py: number, dx: number, hw: number, hh: number, offY: number, z: number, k: number): boolean {
            var st = cell._lm3d!, sl = e.slot, code = this._lm3dCode(e);
            if (!st || !sl || typeof code !== 'number') return false;
            var n = this._lm3dNickN || 0, d = this._lm3dNickData;
            if (!d || (n + 1) * 16 > d.length) {
                var g = new Float32Array(Math.max(64, n * 2) * 16);
                if (d) g.set(d.subarray(0, n * 16));
                d = this._lm3dNickData = g;
            }
            var o = n * 16;
            d[o] = px; d[o + 1] = py; d[o + 2] = hw * k; d[o + 3] = hh * k; d[o + 4] = offY * k; d[o + 5] = z;
            d[o + 6] = sl.x; d[o + 7] = sl.y; d[o + 8] = e.w; d[o + 9] = e.h; d[o + 10] = e.premul ? -1 - code : code;
            d[o + 11] = st.s ? 0 : st.px; d[o + 12] = st.s ? 0 : st.py; d[o + 13] = st.s ? 0 : st.pz; d[o + 14] = this._lm3dR || 0;
            d[o + 15] = dx * k;
            this._lm3dNickN = n + 1;
            return true;
        },
        /* the queued nicks as one draw of the 3D label program (its own arena, 'text3d'), in the
         * pass's label layer after the flat labels; depth tested LEQUAL, no depth writes */
        _lm3dNickFlush(P: LmPixiCellState): void {
            var n = this._lm3dNickN || 0, S = P.lm3d, a = this._lmTextAtlas, X = window.PIXI as LmPixiApi;
            this._lm3dNickN = 0;
            if (!n) return;
            if (!S || !S.text || !S.textU || !a || !a.layers || !a.banks.length || this._lm3dText !== (this._glSkinFrame || 0)) {
                /* (queued for a frame that cannot print them: a miss, the frame goes to Canvas2D) */
                this._lmPixiTextMiss = true;
                return;
            }
            var A = this._lmPxArena(P, 'text3d', 16, { a_quad: [0, 'float32x4'], a_offZ: [16, 'float32x2'], a_rect: [24, 'float32x4'], a_layer: [40, 'float32'], a_orient: [44, 'float32x4'], a_offX: [60, 'float32'] }, ['a_pos', P.textQuad]);
            var D = S.textRun;
            if (!D || D.A !== A) {
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = false;
                D = S.textRun = this._lmPxRun(A, S.text, st);
            }
            D.base = this._lmPxArenaPut(A, this._lm3dNickData!, 0, n);
            D.n = n;
            this._lmPxAdd(P.textPool, D.rc);
            var u = S.textU.uniforms, s = this.scale || 1;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = (this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            u.u_res[0] = P.canvas.width;
            u.u_res[1] = P.canvas.height;
            u.u_atlasInv[0] = 1 / a.w;
            u.u_atlasInv[1] = 1 / a.h;
            u.u_alpha = defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0;
            S.textU.update();
            var res = S.text.resources;
            this._lmPixiBindBanks(res, a, P);
        },
        /* the text pass with PixiJS (drawPixiCellScene, after the bodies): false when a label of
         * it could not be drawn (the frame goes to Canvas2D) */
        drawPixiTextPass(cellsArray, ord) {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!this._lmPixiTextReady()) return false;
            P!.textN = 0;
            P!.textOwnN = 0;
            P!.ringOneN = 0;
            P!.textTo = null;
            P!.textOwner = null;
            /* the label meshes (and multibox rings, _lmPixiRingOne) of this pass in their order (the
             * last frame's that are not added again leave before the stage is drawn: _lmPxSettle) */
            this._lmPxRestart(P!, P!.textPool);
            this._lmPixiTextMiss = false;
            this._lm3dNickN = 0;
            var _fzBeg = window.clientProfiler && window.clientProfiler.freeze, _fzBegTok = 0, _fzBegFail = false;
            try { if (_fzBeg && (_fzBeg.diagnosticOnly || _fzBeg.on) && _fzBeg.enterScope) _fzBegTok = _fzBeg.enterScope(32, 0); } catch (eSc) { }
            _lmInTextBegin = true;
            try {
                if (typeof this._lmPixiTextBeginOnce === 'function') {
                    if (!this._lmPixiTextBeginOnce()) return false;
                } else this._lmTextFrameBegin();
            } catch (eBeg) {
                _fzBegFail = true;
                throw eBeg;
            } finally {
                _lmInTextBegin = false;
                try { if (_fzBeg && _fzBeg.leaveScope) _fzBeg.leaveScope(_fzBegTok, _fzBegFail); } catch (eScEnd) { }
            }
            this._lmTextBatchN = 0;
            this._lmTextBatchOn = true;
            try {
                /* ordered mode (P7): with the bodies, in the cell order (render-pixi-cells.js) */
                this._lmPxOrdOn = !!ord;
                if (ord) this._lmPixiOrdPass(cellsArray);
                else {
                    this._lmTextPassCells(cellsArray);
                    this._lmTextFlush();
                }
                /* #252: only opaque/batched frames admit printed nicks. Ordered names stay upright
                 * in the existing per-cell text runs so later translucent bodies composite over them. */
                if (this._lm3dNickN) {
                    var _fz3d = window.clientProfiler && window.clientProfiler.freeze, _fz3dTok = 0;
                    try { if (_fz3d && (_fz3d.diagnosticOnly || _fz3d.on) && _fz3d.enterScope) _fz3dTok = _fz3d.enterScope(50, 0); } catch (eSc) { }
                    try { this._lm3dNickFlush(P as LmPixiCellState); }
                    finally { try { if (_fz3dTok && _fz3d && _fz3d.leaveScope) _fz3d.leaveScope(_fz3dTok); } catch (eScEnd) { } }
                }
            } finally {
                this._lmPxOrdOn = false;
                /* (after a throw: what was staged still goes into its slots; batch flags always clear even if flush throws) */
                try {
                    this._lmTextStageFlush();
                } finally {
                    this._lmTextBatchOn = false;
                    this._lmTextBatchN = 0;
                }
                /* the atlas uploads were raw GL calls on PixiJS's context */
                var _fzRr = window.clientProfiler && window.clientProfiler.freeze, _fzRrTok = 0;
                try { if (_fzRr && (_fzRr.diagnosticOnly || _fzRr.on) && _fzRr.enterScope) _fzRrTok = _fzRr.enterScope(52, 0); } catch (eSc) { }
                try { this._lmPixiRawReset(P); }
                finally { try { if (_fzRrTok && _fzRr && _fzRr.leaveScope) _fzRr.leaveScope(_fzRrTok); } catch (eScEnd) { } }
            }
            if (this._lmPixiTextMiss || P!.textBadFrame === P!.frameN) {
                this._lmPxRestart(P!, P!.textPool);
                return false;
            }
            return true;
        }
    });
    window._lmCore_render_pixi_text = true;
})();
