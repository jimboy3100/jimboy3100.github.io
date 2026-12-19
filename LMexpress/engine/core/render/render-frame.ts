// @ts-check
/* render-frame.js — Camera viewport update and main renderFrame loop.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (setView..renderFrame).
 */
(function () {
    var LM = window.legendmod as LmConnection;
    var application = window.application;
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(drawRender, {
        /* A Canvas2D fallback of a layer under the cells (the grid, the Expanding Land debris, a map
         * border whose glow the map layer cannot draw) while PixiJS draws the frame: painted with
         * #canvas's transform on a canvas of #canvas's size and shown as one picture in the stand-in
         * layer k where Canvas2D draws it (0 bg: the grid; 1 map: the border; 3 under: the debris),
         * not on the bridge of #canvas, which lies over the map, help, food and under layers. Only
         * while #canvas holds no ink yet this frame (its instrumented context, _lmPixiInk): what is
         * drawn there lies over that layer, and what Canvas2D draws after it must too. false: nothing
         * drawn (no PixiJS frame, ink on #canvas, no 2D context or texture): the caller paints on
         * this.ctx as before. Also a feature of a stand-in layer that has to be drawn whole by
         * Canvas2D (O1, _lmPixiFeatureOut: sc that layer's context, used as it is; in the layer over
         * the cells, 4, whatever #canvas holds, as that layer lies over the bridge). Up to 3
         * pictures of a layer in a frame, each a canvas of its own. */
        _lmPxRasterIn(k, paint, sc) {
            var R = this, P = R._lmPixi, main = R.ctx, cv0 = R.canvas;
            if (!P || !main || !cv0 || typeof main.getTransform !== 'function') return false;
            var ink = P['inkCtx'] as { _lmPxInk?: boolean; _lmPxInkOwner?: unknown } | null | undefined;
            if (!ink || ink !== main || !ink._lmPxInk || ink._lmPxInkOwner !== P || (k < 4 && P.ink !== 0)) return false;
            var W = cv0.width, H = cv0.height, cw = R.canvasWidth, ch = R.canvasHeight, s = R.scale, cx = R.camX, cy = R.camY;
            if (!(W > 0 && H > 0 && cw > 0 && ch > 0 && s > 0 && Number.isFinite(cx) && Number.isFinite(cy))) return false;
            var c = sc || R._lmPixiCtxFor(k) as unknown as LmFxAdapterContext | null;
            if (!c || !c.L) return false;
            var f = P.frameN || 0, used = (P['layerRasterN'] || (P['layerRasterN'] = [])) as number[];
            if (P['layerRasterF'] !== f) {
                P['layerRasterF'] = f;
                used.length = 0;
            }
            var n = used[k] || 0;
            if (n >= 3) return false;
            used[k] = n + 1;
            var store = (P['layerRaster'] || (P['layerRaster'] = [])) as { cv: LmMarkSource; x: CanvasRenderingContext2D }[][];
            var list = store[k] || (store[k] = []);
            var e = list[n];
            if (!e) {
                var cv = document.createElement('canvas') as LmMarkSource & HTMLCanvasElement, x0 = cv.getContext('2d');
                if (!x0) return false;
                e = list[n] = { cv: cv, x: x0 };
            }
            var pic = e.cv as LmMarkSource & HTMLCanvasElement, x = e.x;
            if (pic.width !== W || pic.height !== H) {
                pic.width = W;
                pic.height = H;
            }
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, W, H);
            x.save();
            try {
                x.setTransform(main.getTransform());
                paint(x);
            } finally {
                x.restore();
            }
            /* a new picture: its texture is uploaded again (_lmPixiFxSprite) */
            pic._lmDrawn = (pic._lmDrawn || 0) + 1;
            /* the batches of the layer so far go first, as their ink came first */
            c._close();
            var sp = R._lmPixiFxSprite(c.L, pic, false);
            if (!sp) return false;
            /* the whole screen, as the bridge shows #canvas */
            c._placeSprite(sp, cx - cw / (2 * s), cy - ch / (2 * s), cw / s, ch / s, 1);
            return true;
        },
        /* #252 experimental orthographic projection, one camera snapshot for geometry
         * and its inverse. Ground positions remain authoritative. No live activation
         * until all world passes and presented-frame input agree on this snapshot. */
        _lmWorldProjection(this: DrawRender2D, pitch: number): LmWorldProjection | null {
            const cx = this.camX, cy = this.camY, scale = this.scale, w = this.canvasWidth, h = this.canvasHeight;
            if (![cx, cy, scale, w, h, pitch].every(Number.isFinite) || scale <= 0.000001 ||
                w <= 0 || h <= 0 || pitch < 0 || pitch > 55 * Math.PI / 180) return null;
            const cp = Math.cos(pitch), sp = Math.sin(pitch);
            const projectY = (y: number, z: number): number => cy + cp * (y - cy) - sp * z;
            return Object.freeze({
                cx, cy, scale, width: w, height: h, cp, sp, projectY,
                // Render-plane coordinates for the existing orthographic batches. A ball's
                // centre is elevated, its silhouette radius is unchanged; ground discs flatten.
                sphere(x: number, y: number, radius: number, out: LmWorldProjectedSphere): LmWorldProjectedSphere {
                    out.x=x; out.y=projectY(y,radius); out.radius=radius;
                    out.groundY=projectY(y,0); out.depth=sp*(y-cy)+cp*radius;
                    return out;
                },
                // Nearest surface along the orthographic view ray. Larger depth is
                // nearer the viewer; no hit is -Infinity. These are world units,
                // not the legacy cell-index Z or the GPU's normalized depth.
                sphereDepth(x: number, y: number, s: LmWorldProjectedSphere): number {
                    if (!(s.radius>0)) return -Infinity;
                    const dx=x-s.x,dy=y-s.y,rr=s.radius*s.radius-dx*dx-dy*dy;
                    return rr>=0 ? s.depth+Math.sqrt(rr) : -Infinity;
                },
                boxDepth(x: number, y: number, l: number, t: number, r: number, b: number, minZ: number, maxZ: number): number {
                    if (!(l<=x && x<=r && t<=b && minZ<=maxZ)) return -Infinity;
                    // Inverse rotation: worldY=cy+cp*v+sp*d; height=-sp*v+cp*d.
                    const v=y-cy, baseY=cy+cp*v, baseZ=-sp*v;
                    const z0=(minZ-baseZ)/cp,z1=(maxZ-baseZ)/cp;
                    if (sp===0) return baseY>=t&&baseY<=b ? z1 : -Infinity;
                    const near=Math.min(z1,(b-baseY)/sp),far=Math.max(z0,(t-baseY)/sp);
                    const eps=32*Number.EPSILON*Math.max(1,Math.abs(near),Math.abs(far),Math.abs(cy),Math.abs(y));
                    return near+eps>=far ? near : -Infinity;
                },
                // Experimental opaque prism mesh: camera-relative render-plane x/y,
                // physical depth and face illumination. Six faces, two triangles each.
                // All faces are emitted; depth testing, not painter order, resolves visibility.
                boxTriangles(l:number,t:number,r:number,b:number,minZ:number,maxZ:number): Float32Array {
                    if (![l,t,r,b,minZ,maxZ].every(Number.isFinite) || !(l<r&&t<b&&minZ<maxZ)) return new Float32Array(0);
                    const corners = [[l,t,minZ],[r,t,minZ],[r,b,minZ],[l,b,minZ],
                        [l,t,maxZ],[r,t,maxZ],[r,b,maxZ],[l,b,maxZ]];
                    const faces = [[0,3,2,1,0.28],[4,5,6,7,0.95],[0,1,5,4,0.62],
                        [1,2,6,5,0.36],[2,3,7,6,0.30],[3,0,4,7,0.52]];
                    const out=new Float32Array(6*6*4);
                    let i=0;
                    for(const f of faces) for(const j of [0,1,2,0,2,3]){
                        const q=corners[f[j]!]!,x=q[0]!,y=q[1]!,z=q[2]!;
                        out[i++]=x-cx;out[i++]=cp*(y-cy)-sp*z;
                        out[i++]=sp*(y-cy)+cp*z;out[i++]=f[4]!;
                    }
                    return out;
                },
                // Closed opaque perimeter: top/bottom annulus and inner/outer vertical
                // faces, no overlapping solid corner boxes. Input bounds are the
                // authoritative ground boundary; the mesh is entirely exterior.
                arenaTriangles(l:number,t:number,r:number,b:number,lip:number,thickness:number,height:number,round:boolean): Float32Array {
                    if (![l,t,r,b,lip,thickness,height].every(Number.isFinite) ||
                        !(r>l&&b>t&&lip>=0&&thickness>0&&height>0)) return new Float32Array(0);
                    const mx=(l+r)/2,my=(t+b)/2,rad=(r-l)/2,ri=rad+lip,ro=ri+thickness;
                    if(round&&Math.abs((r-l)-(b-t))>1e-6*Math.max(r-l,b-t))return new Float32Array(0);
                    const n=round?Math.min(128,Math.max(32,Math.ceil(Math.PI*Math.sqrt(Math.max(1,ro*scale))))):4;
                    // Do not let a tessellated inner chord enter the canonical arena.
                    if(round&&ri*Math.cos(Math.PI/n)<rad)return new Float32Array(0);
                    const inner:number[][]=[],outer:number[][]=[];
                    for(let i=0;i<n;i++){
                        if(round){const a=i*Math.PI*2/n;inner.push([mx+ri*Math.cos(a),my+ri*Math.sin(a)]);outer.push([mx+ro*Math.cos(a),my+ro*Math.sin(a)]);}
                        else{const sx=i===0||i===3?-1:1,sy=i<2?-1:1,x=sx<0?l:r,y=sy<0?t:b;
                            inner.push([x+sx*lip,y+sy*lip]);outer.push([x+sx*(lip+thickness),y+sy*(lip+thickness)]);}
                    }
                    const out=new Float32Array(n*4*6*4);let k=0;
                    const emit=(a:number[],z:number,light:number):void=>{const x=a[0]!,y=a[1]!-cy;out[k++]=x-cx;out[k++]=cp*y-sp*z;out[k++]=sp*y+cp*z;out[k++]=light;};
                    const quad=(a:number[],az:number,b:number[],bz:number,c:number[],cz:number,d:number[],dz:number,light:number):void=>{
                        emit(a,az,light);emit(b,bz,light);emit(c,cz,light);emit(a,az,light);emit(c,cz,light);emit(d,dz,light);
                    };
                    for(let i=0;i<n;i++){
                        const j=(i+1)%n,a=inner[i]!,b0=inner[j]!,c=outer[j]!,d=outer[i]!;
                        const dx=c[0]!-d[0]!,dy=c[1]!-d[1]!,len=Math.hypot(dx,dy);
                        const nx=dy/len,ny=-dx/len,light=-0.3815*nx-0.5220*ny;
                        quad(a,height,d,height,c,height,b0,height,0.95);
                        quad(a,0,b0,0,c,0,d,0,0.28);
                        quad(d,0,c,0,c,height,d,height,0.28+0.55*Math.max(0,light));
                        quad(b0,0,a,0,a,height,b0,height,0.28+0.55*Math.max(0,-light));
                    }
                    return out;
                },
                // One symmetric normalization for all opaque participants. Reserve a
                // margin so the farthest surface never lands on the depth clear value.
                depthInvSpan(minDepth:number,maxDepth:number):number {
                    if(!Number.isFinite(minDepth)||!Number.isFinite(maxDepth)||minDepth>maxDepth)return 0;
                    const extent=Math.max(Math.abs(minDepth),Math.abs(maxDepth));
                    return 0.5/(extent+Math.max(1,extent*0.01));
                },
                groundDisc(x: number, y: number, radius: number, out: LmWorldProjectedDisc): LmWorldProjectedDisc {
                    out.x=x; out.y=projectY(y,0); out.rx=radius; out.ry=cp*radius;
                    return out;
                },
                groundBounds(minZ: number, maxZ: number, out: LmWorldProjectionBounds): LmWorldProjectionBounds {
                    const halfH=h/(2*scale), halfW=w/(2*scale);
                    out.minX=cx-halfW; out.maxX=cx+halfW;
                    out.minY=cy+(-halfH+sp*Math.min(minZ,maxZ))/cp;
                    out.maxY=cy+(halfH+sp*Math.max(minZ,maxZ))/cp;
                    return out;
                },
                project(x: number, y: number, z: number, out: LmWorldProjectedPoint): LmWorldProjectedPoint {
                    out.x = w / 2 + scale * (x - cx);
                    out.y = h / 2 + scale * (projectY(y,z) - cy);
                    out.depth = sp * (y - cy) + cp * z;
                    return out;
                },
                unproject(x: number, y: number, z: number, out: { x: number; y: number }): { x: number; y: number } {
                    out.x = cx + (x - w / 2) / scale;
                    out.y = cy + ((y - h / 2) / scale + sp * z) / cp;
                    return out;
                }
            });
        },
        setView(frameAt?: number, snap?: boolean) {
            /* Frame-time factor (1.0 at 60 fps): camera, zoom and World Spectate pan move alike at every refresh rate, capped
             * at 100 ms (a hidden tab does not jump). frameAt: the frame's preparation time (renderFrame's start, performance.now
             * clock); none: read the clock. Time never goes back: the same or an earlier time is f = 0 (nothing moves) and keeps
             * _lmViewT, the newest time (undefined, not 0: the first frame). setScale runs once below, with the multibox frame.
             * snap (the first frame after a stall of over 1 s, frame-step.js, which also snaps the cells): the camera goes
             * straight to this frame's target, whatever that is (the server's view, the multibox frame, the weighted centre,
             * World Spectate's pan), and does not glide there from where it stood before the stall. The zoom glides as always. */
            /* a tab return (_lmResumeCam) asks the next frame to snap the same way */
            if (this._lmCamSnap) { snap = true; this._lmCamSnap = false; }
            var _lmViewNow = frameAt !== undefined && Number.isFinite(frameAt) && frameAt >= 0 ? frameAt : performance.now();
            var _lmViewPrev = this._lmViewT;
            var _lmViewDt = _lmViewPrev === undefined ? 16.667 : Math.min(100, Math.max(0, _lmViewNow - _lmViewPrev));
            if (_lmViewPrev === undefined || _lmViewNow > _lmViewPrev) this._lmViewT = _lmViewNow;
            var _lmF = this._lmFrameF = _lmViewDt / 16.667; /* finite and >= 0: the one factor of the reads below */
            if (LM.playerCells && LM.playerCells.length) {
                LM.calculatePlayerMassAndPosition(); /* includes the units */
            } else {
                /* no cells: the next spawn must not count as a split (non16Sound) */
                LM._lmPrevCells = 0;
                LM.updateMultiboxUnitPositions();
            }
            var targetCamX = Number.isFinite(LM.viewX) ? LM.viewX : (Number.isFinite(this.camX) ? this.camX : 0);
            var targetCamY = Number.isFinite(LM.viewY) ? LM.viewY : (Number.isFinite(this.camY) ? this.camY : 0);
            /* optional: follow the mass-weighted centre (viewX itself is unchanged: the minimap,
             * sectors and multibox read it); a multibox frame below still takes over. The sent
             * cursor needs nothing: getCursorPosition aims from the drawn camera (camX/Y). */
            if (defaultmapsettings.centerWeightCamera && LM.play && LM.playerCells && LM.playerCells.length &&
                Number.isFinite(LM._lmWeightX) && Number.isFinite(LM._lmWeightY)) {
                targetCamX = Number(LM._lmWeightX);
                targetCamY = Number(LM._lmWeightY);
            }
            /* ═══ World Spectate: mouse-driven panning with center dead zone ═══
             * When in World Spectate on an Expanding Land server, the mouse
             * position drives camera panning.  The center 20 % of the screen
             * is a dead zone where the camera holds its current position.
             * Outside that zone the camera pans at a speed matching free
             * spectate, proportional to how far the mouse is from center. */
            var _mbAlive = typeof lmMbLiving === 'function' && lmMbLiving() > 0;
            if (LM._isWorldSpectating && LM.isLegendWorld && !LM.play && !_mbAlive) {
                var _wsCW = this.canvasWidth  || window.innerWidth  || 1;
                var _wsCH = this.canvasHeight || window.innerHeight || 1;
                var _wsMX = Number.isFinite(LM.clientX) ? LM.clientX : _wsCW * 0.5;
                var _wsMY = Number.isFinite(LM.clientY) ? LM.clientY : _wsCH * 0.5;
                // Normalized mouse offset from center: [-1, 1]
                var _wsNX = (_wsMX - _wsCW * 0.5) / (_wsCW * 0.5);
                var _wsNY = (_wsMY - _wsCH * 0.5) / (_wsCH * 0.5);
                // Dead zone: center 20 % → ±0.2 normalized
                var _wsDZ = 0.2;
                var _wsPanDX = 0, _wsPanDY = 0;
                if (Math.abs(_wsNX) > _wsDZ) {
                    _wsPanDX = (_wsNX > 0 ? _wsNX - _wsDZ : _wsNX + _wsDZ) / (1 - _wsDZ);
                }
                if (Math.abs(_wsNY) > _wsDZ) {
                    _wsPanDY = (_wsNY > 0 ? _wsNY - _wsDZ : _wsNY + _wsDZ) / (1 - _wsDZ);
                }
                /* minimap click: no mouse pan while the pointer is on the minimap; none either while
                 * it is off the page or the window has no focus (world-init: _lmPointerOut) */
                if (LM._lmMmHover || LM._lmPointerOut) { _wsPanDX = 0; _wsPanDY = 0; }
                // Pan speed: ~50 game units per 60 fps frame at full displacement (frame-rate independent)
                var _wsPanSpeed = 50 * _lmF;
                /* Kept on the (circular) map: the pan grew without limit, so holding
                 * the mouse at an edge drifted into the void and took as long to come
                 * back. The minimap click's clamp too (lmCoords.panBy, the pan's one
                 * writer with panTo / panFlip: #253 ROOT-A09-04, A1-07). */
                lmCoords.panBy(LM, _wsPanDX * _wsPanSpeed, _wsPanDY * _wsPanSpeed, targetCamX, targetCamY);
                targetCamX += LM._worldSpecPanX;
                targetCamY += LM._worldSpecPanY;
            }
            /* Spectator director (LMexpress/modules/director.js) in World Spectate: its camera replaces the
             * mouse pan; the pan follows it, so handing the camera back does not jump */
            var _lmDirWS = null;
            if (LM._isWorldSpectating && LM.isLegendWorld && !LM.play && !_mbAlive && window.LMDirector && window.LMDirector.enabled &&
                Number.isFinite(LM.viewX) && Number.isFinite(LM.viewY)) {
                _lmDirWS = typeof LM._lmDirCam === 'function' ? LM._lmDirCam() : null;
                if (_lmDirWS) {
                    lmCoords.panTo(LM, _lmDirWS.x, _lmDirWS.y, LM.viewX, LM.viewY, false);
                    targetCamX = _lmDirWS.x;
                    targetCamY = _lmDirWS.y;
                }
            }
            /*
             * Multibox camera: one rule whichever player you control (see
             * getMultiboxFrame). It used to centre on the focused unit while the
             * mouse aim was worked out from the middle of both players, and the
             * "close" test flipped on and off: the unit steered off course and
             * the other player could sit just off screen.
             */
            var _mbZoomSize = LM.playerSize;
            var _mbPlaying = false;
            var _mbFrame = this._lmCamFrame(LM.playerSize);
            if (_mbFrame) {
                targetCamX = _mbFrame.x;
                targetCamY = _mbFrame.y;
                _mbZoomSize = _mbFrame.size;
                _mbPlaying = true;
            }
            /* read by the main socket's opcode 17: the server's view centre moves the camera
             * whenever the multibox frame does not */
            LM._lmMbFramed = !!_mbFrame;
            this.setScale(_mbZoomSize, _mbFrame ? _mbFrame.zoom : 1, _mbPlaying);
            var _activeSpect = window.multiboxPlayerEnabled && spects ? getActiveSpect(window.multiboxPlayerEnabled) : null;
            var activeHasCells = LM.playerCells.length || (_activeSpect && _activeSpect.playerCellIDs && _activeSpect.playerCellIDs.length) || !!_mbFrame;
            /* "Smooth multibox camera lerp" off: the camera jumps to the newly focused
             * multibox unit instead of gliding there (the setting had no reader) */
            var _lmCamUnit = window.multiboxPlayerEnabled || 0;
            var _lmCamSwitched = this._lmCamUnit !== undefined && this._lmCamUnit !== _lmCamUnit;
            this._lmCamUnit = _lmCamUnit;
            if (!Number.isFinite(targetCamX)) targetCamX = Number.isFinite(this.camX) ? this.camX : 0;
            if (!Number.isFinite(targetCamY)) targetCamY = Number.isFinite(this.camY) ? this.camY : 0;
            var camInvalid = !Number.isFinite(this.camX) || !Number.isFinite(this.camY);
            /* "Camera smoothness" (#233): the playing camera's glide takes this many times as long (its time constant
             * times the setting, so alike at every refresh rate). 1, the default, is exactly the old glide (f / 1 is f);
             * 0 goes straight to the target. Anything but a number of the schema's range is the default. The snaps above stay. */
            var _lmCamSet: unknown = defaultmapsettings.cameraSmoothness;
            var _lmCamS = typeof _lmCamSet === 'number' && _lmCamSet >= 0 && _lmCamSet <= 10 ? _lmCamSet : 1;
            /* "Original-feel camera" (#311, optional, off by default: the line below is then the unchanged glide): the official
             * client's cameraPositionSnapRate 9 (/s), read from its public GameConfiguration ("Default Settings - Controls",
             * agario/live/GameConfiguration.json, 2026-11-18; the camera itself runs in the client's wasm, so the exponential
             * approach 1 - e^(-rate * seconds) is a best-effort reading of "snap rate", frame-rate independent like the glide). */
            var _lmKFollow = defaultmapsettings.cameraOriginalFeel === true ? 1 - Math.exp(-9 * _lmF / 60) : _lmCamS > 0 ? 1 - Math.pow(1 / 3, _lmF / _lmCamS) : 1;
            if (activeHasCells) {
                if (snap || camInvalid || (this.camX == null && this.camY == null) || Math.hypot(targetCamX - this.camX, targetCamY - this.camY) > 1500 || (_lmCamSwitched && (!defaultmapsettings.cameraSmoothLerp || (defaultmapsettings.mbSkipCameraScroll && !defaultmapsettings.middleMultiView)))) {
                    this.camX = targetCamX;
                    this.camY = targetCamY;
                } else {
                    /* was (camX + 2*target)/3 per frame: same at 60 fps (Camera smoothness 1) */
                    var _lmKCam = _lmKFollow;
                    this.camX += (targetCamX - this.camX) * _lmKCam;
                    this.camY += (targetCamY - this.camY) * _lmKCam;
                }
            } else if (_lmDirWS) {
                /* the director eases its own moves (transition time / easing in its panel) */
                this.camX = targetCamX;
                this.camY = targetCamY;
            } else if (camInvalid || snap) {
                this.camX = targetCamX;
                this.camY = targetCamY;
            } else {
                /* was (29*camX + target)/30 per frame: same at 60 fps */
                var _lmKSpec = 1 - Math.pow(29 / 30, _lmF);
                this.camX += (targetCamX - this.camX) * _lmKSpec;
                this.camY += (targetCamY - this.camY) * _lmKSpec;
            }
            if (typeof window !== 'undefined' && window._lmEvReplayOn) {
                var rcx = Number.isFinite(this._lmRecCamX) ? (this._lmRecCamX as number) : this.camX;
                var rcy = Number.isFinite(this._lmRecCamY) ? (this._lmRecCamY as number) : this.camY;
                if (activeHasCells) {
                    var kRec = snap || Math.hypot(targetCamX - rcx, targetCamY - rcy) > 1500 ? 1 : _lmKFollow;
                    rcx += (targetCamX - rcx) * kRec;
                    rcy += (targetCamY - rcy) * kRec;
                } else {
                    var kSpecR = (snap || _lmDirWS || !Number.isFinite(rcx)) ? 1 : (1 - Math.pow(29 / 30, _lmF));
                    rcx += (targetCamX - rcx) * kSpecR;
                    rcy += (targetCamY - rcy) * kSpecR;
                }
                this._lmRecCamX = rcx;
                this._lmRecCamY = rcy;
            } else {
                this._lmRecCamX = undefined;
                this._lmRecCamY = undefined;
            }
            var _lmRc = typeof window !== 'undefined' ? window._lmReplayCineCam : null;
            /* LM.play on the replay connection is the recorded life, not live play (#144/#145) */
            if (_lmRc && (!LM.play || (typeof lmIsReplayConn === 'function' && lmIsReplayConn(LM))) && !window.multiboxPlayerEnabled && window._lmEvReplayOn && !(window.LMPractice && window.LMPractice.on) &&
                Number.isFinite(_lmRc.x) && Number.isFinite(_lmRc.y)) {
                this.camX = _lmRc.x;
                this.camY = _lmRc.y;
            }
            /* #305: keep the BR spectator camera over the confirmed physical rectangle. A viewport
             * larger than the map is centred on that axis (do not change the player's zoom). Never
             * clamp a live player's aim, a Multibox life, a replay or an unconfirmed viewport. */
            if (LM.gameMode === ':battleroyale' && (LM.isFreeSpectate || window.lmSpecMode === 'full') &&
                !LM.play && !activeHasCells && !_mbAlive && !window._lmEvReplayOn &&
                !(window.LMPractice && window.LMPractice.on) &&
                !(typeof lmIsReplayConn === 'function' && lmIsReplayConn(LM)) && LM.mapOffsetFixed) {
                var brBorder = lmCoords.confirmedPhysicalBorder(LM);
                if (brBorder &&
                    Number.isFinite(this.scale) && this.scale > 0) {
                    var halfW = this.canvasWidth / this.scale / 2, halfH = this.canvasHeight / this.scale / 2;
                    if (Number.isFinite(halfW) && halfW > 0 && Number.isFinite(halfH) && halfH > 0) {
                        this.camX = halfW >= (brBorder.maxX - brBorder.minX) / 2 ?
                            (brBorder.minX + brBorder.maxX) / 2 : Math.max(brBorder.minX + halfW, Math.min(brBorder.maxX - halfW, this.camX));
                        this.camY = halfH >= (brBorder.maxY - brBorder.minY) / 2 ?
                            (brBorder.minY + brBorder.maxY) / 2 : Math.max(brBorder.minY + halfH, Math.min(brBorder.maxY - halfH, this.camY));
                    }
                }
            }
            LM.playerX = this.camX;
            LM.playerY = this.camY;
        },
        /*
         * The zoom the camera eases towards. size = the followed player's size;
         * unitPlaying: that player is a living multibox unit (Auto zoom used the
         * spectate zoom whenever the main player was dead).
         */
        getTargetScale(size, unitPlaying) {
            if (!LM.autoZoom) {
                return this.getZoom();
            }
            /* delt.io sends the camera and zoom in every opcode 17 (Delta's setViewport uses it
             * while playing too); the own-size formula zoomed far in there (huge cells). */
            if ((LM.play || unitPlaying) && LM.serverType !== 'deltio') {
                /* #116 B3: an own size that is no positive finite number (no own cell this frame, a
                 * unit before its first size) is no zoom (NaN: setScale keeps the scale); it went to
                 * the closest zoom (64 / 0) or made the scale NaN for good */
                if (!(size > 0 && size < Infinity)) return NaN;
                return Math.pow(Math.min(64 / size, 1), 0.4) * this.getZoom();
            }
            if (!(LM.scale > 0 && LM.scale <= 25)) return NaN;
            return LM.scale * this.getZoom();
        },
        /* fit (0..1): zoom out to keep both multibox players on screen (getMultiboxFrame).
         * Frame-rate-independent: was (9*old + new)/10 per frame → converges as 0.9^n,
         * which made 144 Hz zoom 2.4× faster than 60 Hz.  Now uses the same pow()
         * approach as the camera lerp so the zoom speed is the same at every refresh rate. */
        setScale(size, fit, unitPlaying) {
            if (!(fit > 0 && fit < 1)) fit = 1;
            var maxScale = this._lmScaleCap();
            var target = this.getTargetScale(size, unitPlaying) * fit;
            /* #116 B3: only finite positive numbers move the zoom (valid inputs glide exactly as
             * before): an invalid target keeps the scale, an invalid scale restarts from the last
             * valid one (LM.viewScale, else 1). The first frame of such an episode is noted once in
             * the Full Map fault ring (lmFmFault), the next valid target ends the episode. */
            var prev = this.scale;
            if (!(prev > 0 && prev <= maxScale)) prev = LM.viewScale > 0 && LM.viewScale <= maxScale ? LM.viewScale : 1;
            /* Replay Studio's Cinematic camera zoom (below), when it applies */
            var _lmRcS = typeof window !== 'undefined' ? window._lmReplayCineCam : null;
            var _lmCineZ = _lmRcS && (!LM.play || (typeof lmIsReplayConn === 'function' && lmIsReplayConn(LM))) && !window.multiboxPlayerEnabled && window._lmEvReplayOn && !(window.LMPractice && window.LMPractice.on) &&
                _lmRcS.zoom > 0 && _lmRcS.zoom <= maxScale ? _lmRcS.zoom : 0;
            if (!(target > 0 && target <= maxScale) || prev !== this.scale) {
                if (!this._lmCamFault && typeof lmFmFault === 'function') lmFmFault(size > 0 && size < Infinity ? 'camera-scale-invalid' : 'camera-size-invalid', +(window.multiboxPlayerEnabled || 0), 0, 0, +size, +this.scale, target, fit);
                this._lmCamFault = true;
                if (!(target > 0 && target <= maxScale)) {
                    /* #270 CAM-01: the Cinematic zoom does not need the ordinary target: it applies here too, as its
                     * position does (setView) */
                    this.scale = _lmCineZ || prev;
                    LM.viewScale = this.scale;
                    this._lmZoomMoving = false;
                    return;
                }
            } else this._lmCamFault = false;
            /* the original glide: (9*scale + target)/10 per frame at 60 fps. Zooming out to a
             * multibox frame that fits more than one player (fit < 1) goes as fast as the camera
             * centre (2/3 a frame, setView): at 10 % a frame a far unit taking the focus with "View
             * on middle of both (when close)" stayed off screen while the centre was already there. f: setView's
             * factor (0: no zoom; none yet, a direct call before any setView, or NaN: one 60 fps step) */
            var f = this._lmFrameF, k;
            if (defaultmapsettings.cameraOriginalFeel === true && !(fit < 1 && target < prev)) {
                /* "Original-feel camera" (#311, setView): the official cameraScaleSnapRate 2 (/s), same source and reading */
                k = 1 - Math.exp(-2 * (Number.isFinite(f) && f >= 0 ? f : 1) / 60);
            } else k = 1 - Math.pow(fit < 1 && target < prev ? 1 / 3 : 0.9, Number.isFinite(f) && f >= 0 ? f : 1);
            var next = prev + (target - prev) * k;
            this.scale = next > 0 && next <= maxScale ? next : prev;
            LM.viewScale = this.scale;
            /* the zoom still glides (over 1 % left to its target): the nick rasters may keep a
             * neighbouring size until it settles (_lmNickTexture, #256) */
            this._lmZoomMoving = Math.abs(target - this.scale) > this.scale * 0.01;
            if (typeof window !== 'undefined' && window._lmEvReplayOn) {
                var rsPrev = this._lmRecScale !== undefined && this._lmRecScale > 0 && this._lmRecScale <= maxScale ? this._lmRecScale : prev;
                var rsNext = rsPrev + (target - rsPrev) * k;
                this._lmRecScale = rsNext > 0 && rsNext <= maxScale ? rsNext : rsPrev;
            } else {
                this._lmRecScale = undefined;
            }
            if (_lmCineZ) {
                this.scale = _lmCineZ;
                LM.viewScale = _lmCineZ;
                return;
            }
            /* #116 B4: in the developer mode a sudden valid change is noted (_lmCamJumpNote) */
            if (typeof lmFmDevOn === 'function' && lmFmDevOn()) this._lmCamJumpNote(size, target, fit, prev);
            else if (this._lmCamJ) this._lmCamJ = null;
        },
        /* #116 B4 (developer mode only, from setScale; a diagnostic, no limit): a valid zoom target
         * (fit included) or scale that changes by more than 1.5 times either way from one frame to
         * the next is noted once per episode (until a calmer frame) in the Full Map fault ring:
         * 'camera-jump' (a, b: the followed size before and now; c, d: the target before and now)
         * with its camera (cam: LmFmCamSnap). A spawn, a merge, the wheel (zoom0 / zoom1), a resize
         * (w / h) or the multibox fit jump too: read with those. The frame before: one reused record
         * (_lmCamJ), dropped when the developer mode is off. */
        _lmCamJumpNote(size: number, target: number, fit: number, prev: number): void {
            var j = this._lmCamJ, zoom = LM.zoomValue, w = this.canvasWidth, h = this.canvasHeight;
            if (!j) {
                this._lmCamJ = { size: size, target: target, zoom: zoom, w: w, h: h, on: false };
                return;
            }
            var rt = target / j.target, rs = this.scale / prev;
            var jump = rt > 1.5 || rt * 1.5 < 1 || rs > 1.5 || rs * 1.5 < 1;
            if (jump && !j.on && typeof lmFmFault === 'function') {
                var src = +(window.multiboxPlayerEnabled || 0), fp = src ? getActiveSpect(src) : null, P = this._lmPixi;
                lmFmFault('camera-jump', src, 0, 0, j.size, size, j.target, target, {
                    size0: j.size, size1: size, mass: +(fp ? fp.playerMass : LM.playerMass) || 0,
                    target0: j.target, target1: target, scale0: prev, scale1: this.scale,
                    zoom0: j.zoom, zoom1: zoom, w0: j.w, h0: j.h, w1: w, h1: h, fit: fit, camX: this.camX, camY: this.camY,
                    backend: P ? this._lmPixiBackendOf(P as LmPixiInitState) : 'canvas2d', dpr: window.devicePixelRatio || 1
                });
            }
            j.on = jump;
            j.size = size;
            j.target = target;
            j.zoom = zoom;
            j.w = w;
            j.h = h;
        },
        /*
         * ═══════════════════════════════════════════════════════════════════
         * MULTIBOX CAMERA
         * ═══════════════════════════════════════════════════════════════════
         *
         * null while no multibox unit is alive and placed on the map: the
         * normal camera. Otherwise { x, y, zoom, both, size } (one reused
         * object: read it before the next call). Every player of ours placed
         * on the map takes part (P1 and P2..P6 in slot order, lmMbEachPlayer;
         * never a Full Map or in-game spectator):
         *
         *  - the camera starts on the player you control (the main player
         *    while the focused unit has no place on the map; the first placed
         *    unit that is not stalled when the main player is dead and the
         *    focused one is not placed);
         *  - "View on middle of the players (when close)": each other player
         *    has its weight with the player you control alone, smoothstep of
         *    the fit of the box around both between FAR and NEAR. The camera
         *    moves from the controlled player by the largest weight to the
         *    middle of the box around the controlled player and every other
         *    one, each pulled in from the controlled player's box by its weight
         *    against the largest, and zooms out by that weight to fit that box
         *    (as far as 80 % of the normal zoom). It never jumps when players
         *    drift apart or together, gives the same frame whichever slots
         *    the same places are in, and with two players it is the two-player
         *    rule as it was, bit for bit;
         *  - "View on middle of all players (always, also when far apart)":
         *    every placed player at weight 1: the middle of the box around all
         *    of them, zoomed out at most to 80 % (players further apart stay
         *    off screen: it centres, it does not fit; legacy middleMultiView
         *    centred without any zoom);
         *  - neither: only the player you control.
         *
         * A stalled unit (lmMbCameraCollect: no world update for
         * LM_MB_STALL_MS) is never one of the others: its last seen place does
         * not pull the camera. both = the largest weight used (0 = only the
         * controlled player). size: the controlled player's size, for Auto zoom.
         */
        /* #253 ROOT-A09-06: the multibox frame when it owns the camera (getMultiboxFrame; null: it does not), with the
         * view centre moved onto it, so the cursor (getCursorPosition) and anything else reading LM.viewX / Y see the
         * same point as the camera. The one place of that rule: each frame (setView) and the tab return (_lmResumeCam,
         * render-2d-overlays.js), which then snaps the next setView onto its target. */
        _lmCamFrame(mainSize) {
            var f = this.getMultiboxFrame(mainSize);
            if (f && Number.isFinite(f.x) && Number.isFinite(f.y)) {
                LM.viewX = f.x;
                LM.viewY = f.y;
            }
            return f;
        },
        getMultiboxFrame(mainSize) {
            if (!LM.multiBoxPlayerExists || typeof spects === 'undefined' || !spects || !spects.length) return null;
            var f = this._lmMbCam || (this._lmMbCam = { boxes: [], who: [], n: 0, units: 0, mainSize: 0, now: 0, out: { x: 0, y: 0, zoom: 1, both: 0, size: 0 } });
            f.n = f.units = 0;
            f.mainSize = mainSize;
            f.now = Date.now();
            lmMbEachPlayer(lmMbCameraCollect, f);
            for (var i = f.n; i < f.who.length; i++) f.who[i] = null;
            if (!f.units) return null;
            var focus = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null, a = -1;
            for (i = 0; focus && i < f.n; i++) if (f.who[i] === focus) a = i;
            for (i = 0; a < 0 && i < f.n; i++) if (!f.boxes[i].stall) a = i;
            if (a < 0) a = 0;
            var act = f.boxes[a], out = f.out;
            var x = act.x, y = act.y, zoom = 1, both = 0;
            /* one choice in two switches: "middle of both" always (middleMultiView, also its hotkey)
             * wins over "middle of both when close" (middleMultiViewWhenClose), so the hotkey turns the
             * always-view on and off over the when-close one */
            var mode = defaultmapsettings.middleMultiView ? 2 : defaultmapsettings.middleMultiViewWhenClose ? 1 : 0;
            /* #116 B3: no fit without a valid zoom for the controlled player's size (it fitted with
             * a scale of 1): the camera stays on that player and setScale keeps the scale */
            var baseScale = mode && f.n > 1 ? this.getTargetScale(act.size, true) : NaN;
            if (baseScale > 0 && baseScale <= this._lmScaleCap()) {
                var cw = (this.canvasWidth || 1) * 0.9, ch = (this.canvasHeight || 1) * 0.9, bs = baseScale > 0 ? baseScale : 1;
                var b, x0, x1, y0, y1, fit, w;
                /* each other player's weight with the controlled one alone: no slot order */
                for (i = 0; i < f.n; i++) {
                    b = f.boxes[i];
                    b.w = 0;
                    if (i === a || b.stall) continue;
                    x0 = Math.min(act.minX, b.minX); x1 = Math.max(act.maxX, b.maxX);
                    y0 = Math.min(act.minY, b.minY); y1 = Math.max(act.maxY, b.maxY);
                    /* zoom factor that fits the box (with a 5 % margin each side); >= 1: it already fits */
                    fit = Math.min(cw / Math.max(1, x1 - x0), ch / Math.max(1, y1 - y0)) / bs;
                    w = mode === 2 ? 1 : lmSmoothstep(LM_MB_CAMERA_FAR, LM_MB_CAMERA_NEAR, fit);
                    if (!(w > 0)) continue;
                    b.w = w;
                    if (w > both) both = w;
                }
                if (both > 0) {
                    /* the box: the controlled player's, widened towards each other player by its
                     * weight against the largest (all of it at the largest) */
                    var minX = act.minX, maxX = act.maxX, minY = act.minY, maxY = act.maxY, r;
                    for (i = 0; i < f.n; i++) {
                        b = f.boxes[i];
                        if (!(b.w > 0)) continue;
                        x0 = Math.min(act.minX, b.minX); x1 = Math.max(act.maxX, b.maxX);
                        y0 = Math.min(act.minY, b.minY); y1 = Math.max(act.maxY, b.maxY);
                        r = b.w / both;
                        if (r < 1) {
                            x0 = act.minX + (x0 - act.minX) * r; x1 = act.maxX + (x1 - act.maxX) * r;
                            y0 = act.minY + (y0 - act.minY) * r; y1 = act.maxY + (y1 - act.maxY) * r;
                        }
                        if (x0 < minX) minX = x0;
                        if (x1 > maxX) maxX = x1;
                        if (y0 < minY) minY = y0;
                        if (y1 > maxY) maxY = y1;
                    }
                    fit = Math.min(cw / Math.max(1, maxX - minX), ch / Math.max(1, maxY - minY)) / bs;
                    x += ((minX + maxX) / 2 - x) * both;
                    y += ((minY + maxY) / 2 - y) * both;
                    zoom += (Math.min(1, Math.max(LM_MB_CAMERA_NEAR, fit)) - zoom) * both;
                }
            }
            out.x = x;
            out.y = y;
            out.zoom = zoom;
            out.both = both;
            out.size = act.size;
            return out;
        },
        /* #253 ROOT-A09-06: the largest valid camera scale, 200 at a 1080 x 1920 or smaller viewport and as much more as
         * the viewport is larger: setScale's limit of a glide and getMultiboxFrame's of a fit (each had its own copy) */
        _lmScaleCap(): number {
            return 200 * Math.max(1, (this.canvasWidth || 0) / 1080, (this.canvasHeight || 0) / 1920);
        },
        getZoom() {
            /* the player's zoom times the camera's transient multiplier (the held precision zoom, #266 FX-UI-32) */
            var zv = Number(LM.zoomValue), mul = Number(LM._lmZoomMul);
            if (Number.isFinite(zv) && mul > 0 && Number.isFinite(mul)) zv *= mul;
            var z = Number.isFinite(zv) ? Math.min(40, Math.max(0.01, zv)) : 1;
            return Math.max(this.canvasWidth / 1080, this.canvasHeight / 1920) * z;
        },
        /* The screen cull of a cell: the Canvas2D cell pass of renderFrame and the WebGL jelly
         * packer (_lmJellyPack) leave out a cell of which nothing reaches the screen.
         * This is the part of the frame (_lmCellOffScreen reads it): the screen is the camera
         * box of this frame before calMinMax grew it by the server views (LM.camMin/Max). The
         * cells the server sends off screen keep their jelly simulation, opponent colours and
         * rings by that grown box, but with the view of the server larger than the screen
         * (zoomed in, phones) every one of them was painted, body, skin and labels, each frame:
         * 790 cells in the bench scene of 1000 cells without jelly at zoom 1, render p50
         * 12.6 -> 3.4 ms. 1000 more units with the Expanding Land map deformation
         * (_lmDeformCullPad). on: false when the camera is not known (nothing is culled). */
        _lmCellCullFrame() {
            var st = this._lmCcSt || (this._lmCcSt = {
                on: false, names: false, auto: false, ns: 1, scale: 1, noNick: 0, pad: 0,
                minX: 0, maxX: 0, minY: 0, maxY: 0,
                fid: -1, cx: NaN, cy: NaN, cs: NaN, cw: NaN, ch: NaN, gen: 0
            });
            /* the nick the text pass draws is targetNick (cell.nick is only set where a nick is
             * laid out: a cell never drawn yet has none), unless names are hidden for it */
            st.names = !defaultmapsettings.noNames;
            st.auto = !!defaultmapsettings.autoHideNames;
            st.ns = defaultSettings.namesScale;
            /* Asked about 3 times a frame (the Canvas2D cell pass, the jelly and body packers, the
             * removed fades): the box and its pad are made once per frame (renderFrame's
             * _jellyFrameId). The camera (setView), the zoom and the canvas size are set before
             * renderFrame draws and not changed while it runs; they are compared too, so a call
             * outside a frame or after a change in between makes them again. The rules above are
             * read at each call. */
            var fid = this._jellyFrameId || 0;
            if (st.fid === fid && st.cx === this.camX && st.cy === this.camY && st.cs === this.scale &&
                st.cw === this.canvasWidth && st.ch === this.canvasHeight) return st;
            st.fid = fid; st.cx = this.camX; st.cy = this.camY; st.cs = this.scale;
            st.cw = this.canvasWidth; st.ch = this.canvasHeight;
            /* a new box: no cell's kept "off screen" answer holds for it (_lmCellCulled) */
            st.gen++;
            var scale = st.scale = this.scale || 1;
            st.noNick = 600 / scale;
            var pad = st.pad = this._lmDeformCullPad();
            var hw = this.canvasWidth * 0.5 / scale, hh = this.canvasHeight * 0.5 / scale;
            st.minX = this.camX - hw - pad; st.maxX = this.camX + hw + pad;
            st.minY = this.camY - hh - pad; st.maxY = this.camY + hh + pad;
            st.on = Number.isFinite(st.minX) && Number.isFinite(st.maxX) && Number.isFinite(st.minY) && Number.isFinite(st.maxY);
            /* (owner report 2026-12-14) a top-5 teammate with a video skin is culled like every
             * cell: his cells were kept drawn off screen in the box grown by the server views, so
             * his video played with sound ("Sound from other players' video skins when visible")
             * while nothing of it was on screen, until his cells left the server view. */
            return st;
        },
        /* Whether nothing of the cell reaches the screen of st (_lmCellCullFrame, st.on): body,
         * skin, rings, hats, teammate indicator and labels. Its margin: 4 radii (hats, rings),
         * its radius + 160 (the teammate indicator above it), its special effect (12 radii for
         * a White Arrow while its intro can still run, the waves of a Panic At Disco dancer),
         * half its nick width as last laid out (grown with the cell, the zoom out and the names
         * scale since), for a nick not laid out yet the reach of its labels (_lmCullNickReach).
         * A blanket 600 screen pixels for every cell kept ~120 off-screen cells of the map in
         * the Canvas2D pass each frame. A cell with a chat bubble is never left out (the bubble
         * can be wide). rs: the radius to take instead of cell.size; mv: how far the centre can still move this
         * frame (both for a fading removed cell, _lmRemovedOffScreen). */
        _lmCellOffScreen(cell, st, rs?: number, mv?: number) {
            var s = rs === undefined ? cell.size : rs, r = s + 160, nw = cell._lmNickW, nk = cell.targetNick, m = mv || 0;
            if (4 * s > r) r = 4 * s;
            /* special effects (cell.drawSpecialSkin, with the eat pulse): the images lie within
             * 2.5 radii, inside the 4; the White Arrow grows to 11.5 radii in the first 5 s after
             * its first draw (_lmSpFxReach: 12 until window.testAnimatCells); a Panic At Disco
             * dancer moves and restarts the waves (drawWaves, out to its split reach) where it is
             * drawn, so it stays drawn while they can reach the screen */
            if (nk && typeof SpecialEffectPlayers !== 'undefined' && SpecialEffectPlayers) {
                var fx = SpecialEffectPlayers[nk];
                if (typeof fx === 'string' && fx) {
                    var fr = this._lmSpFxReach(fx) * s * (1 + _EAT_PULSE_MAGNITUDE);
                    if (fx.indexOf('PanicAtDisco') !== -1 && lmPhysicsRules.quickDoubleSplitReach(s) > fr) fr = lmPhysicsRules.quickDoubleSplitReach(s);
                    if (fr > r) r = fr;
                }
            }
            if (nk && st.names && !(st.auto && !cell.isPlayerCell && application.setAutoHideCellInfo(s))) {
                if (nw !== undefined && nw > 0 && cell._lmNickT === nk) {
                    var nr = cell._lmNickR, ns = cell._lmNickS, nq = cell._lmNickQ;
                    nw *= 0.5;
                    if (nr !== undefined && s > nr) nw *= s / nr;
                    if (ns !== undefined && st.scale < ns) nw *= ns / st.scale;
                    /* names scale raised since */
                    if (nq !== undefined && st.ns > nq) nw *= st.ns / nq;
                    if (nw > r) r = nw;
                } else if (cell.x + r + m < st.minX || cell.x - r - m > st.maxX || cell.y + r + m < st.minY || cell.y - r - m > st.maxY) {
                    /* (measured only for a cell whose body and rings are off screen) */
                    nw = this._lmCullNickReach(cell);
                    if (nw < 0) r += st.noNick;
                    else if (nw > r) r = nw;
                }
            }
            r += m;
            if (!(cell.x + r < st.minX || cell.x - r > st.maxX || cell.y + r < st.minY || cell.y - r > st.maxY)) return false;
            return !cell.lmChatLine();
        },
        /* #256 RP-05 (#253 ROOT-A07): _lmCellOffScreen(cell, st) asked by the PixiJS packers and then
         * again by the Canvas2D cell pass of the same frame for every cell the packers left out. A cell
         * found off screen keeps that answer for the box it was found with (st.gen: a new frame, camera,
         * zoom or canvas size makes a new box). Nothing between the packers and its own paint changes
         * what the test reads (position, size, nick layout, effect, chat line), so the second ask
         * gives the same answer without the work. Only "off screen" is kept; "on screen" is asked again. */
        _lmCellCulled(cell, st) {
            if (cell._lmOffAt === st.gen) return true;
            if (!this._lmCellOffScreen(cell, st)) return false;
            cell._lmOffAt = st.gen;
            return true;
        },
        /* #244: whether the cell's body, the circle of its radius (no margins), meets the viewport of
         * this frame: the screen as the camera shows it (_lmCellCullFrame's box less its deformation
         * pad), for the sound of a video skin (checkVideosShown: only a video skin drawn on screen lets
         * another player's video be heard). The cull keeps its pad and margins: it decides what is
         * drawn, this what is seen. A circle near a corner of the screen is tested as a circle (not
         * its square). False: a cell drawn for its margins only (rings, labels, effects), a removed
         * one, a position that is no finite number, a radius that is not a finite number above 0, or a
         * camera not known yet (no geometry, no sound). A jelly or liquid body is taken as its circle;
         * the Expanding Land map deformation is not counted (its pad grants 1000 units around the
         * screen): a cell it moves in from outside is drawn but not heard. Rotate Map flips the
         * world frame the cells and the camera share, so the box stays the screen. */
        _lmCellOnScreen(cell) {
            if (!cell || cell.removed) return false;
            var st = this._lmCellCullFrame();
            if (!st.on) return false;
            var x = cell.x, y = cell.y, s = cell.size, p = st.pad || 0;
            if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(s) && s > 0)) return false;
            var minX = st.minX + p, maxX = st.maxX - p, minY = st.minY + p, maxY = st.maxY - p;
            var dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
            var dy = y < minY ? minY - y : y > maxY ? y - maxY : 0;
            return dx * dx + dy * dy < s * s;
        },
        /* #244: a cell the PixiJS batch got its video layer for (_lmPixiVideoLayer returns layer; a refused
         * or not yet uploaded one, -1, is none) and whose body is on screen (_lmCellOnScreen): a candidate of
         * this frame (_jellyFrameId); nothing is heard from it yet. One candidate per contributor (URL and
         * nick: the other cells of a split player add nothing), none for our own players (slot 1.., MB-R05:
         * they need no show), none for a stream-owned element (R244-10: a live camera skin is muted, its
         * confirmation would serve no sound; its picture is drawn as before), 64 shared; when full, a
         * contributor who could be heard now (_lmVideoSkins.eligible: top 5, music switch on) takes the place
         * of one who could not (R244-05: 64 split cells of one player left a top-5 player's video
         * unconfirmed), and with all 64 eligible it is added while the list holds fewer than 64 plus the
         * number of eligible nicks (R244-09, eligibleCount: one more for each player who could be heard, #255
         * a teammate's row by each of its players; a nick drawn with several URLs is the documented
         * same-name limit). The bound follows the registry's top 5 rows, no world scan. _lmVidShownFlush, after the
         * frame's cells, lets the video be heard only for a candidate the batch kept (cell._webglRendered:
         * drawn by PixiJS with that layer, since a video cell without its layer is left to Canvas2D or
         * aborts the batch, which resets the flag). A Canvas2D draw (Cell paint) confirms its own
         * drawImage. Returns layer. */
        _lmVidShownMark(cell, url, layer) {
            if (!(layer >= 0) || !cell || !url || !cell.targetNick || !this._lmCellOnScreen(cell)) return layer;
            var slot = typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(cell) : undefined;
            if (((slot as number)) >= 1) return layer;
            var reg = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.eligible === 'function' ? _lmVideoSkins : null;
            if (reg && typeof reg.streamed === 'function' && reg.streamed(url)) return layer;
            var nick = cell.targetNick, fid = this._jellyFrameId || 0;
            var c = this._lmVidCand || (this._lmVidCand = { fid: fid, cells: [], urls: [] });
            if (c.fid !== fid) { c.fid = fid; c.cells.length = 0; c.urls.length = 0; }
            var n = c.cells.length, i = 0;
            for (; i < n; i++) if (c.urls[i] === url && (c.cells[i] as LmCell).targetNick === nick) return layer;
            if (n >= 64) {
                if (!reg || !reg.eligible(nick)) return layer;
                for (i = 0; i < n && reg.eligible((c.cells[i] as LmCell).targetNick); i++) { }
                if (i < n) {
                    c.cells[i] = cell;
                    c.urls[i] = url;
                    return layer;
                }
                if (n >= 64 + (typeof reg.eligibleCount === 'function' ? reg.eligibleCount() : 0)) return layer;
            }
            c.cells.push(cell);
            c.urls.push(url);
            return layer;
        },
        /* R244-11: an aborted pack attempt (_lmAbortCellBatch, after it reset the flags of its cells) keeps no
         * candidate of its own: only those a pack still holds (cell._webglRendered) stay, so the retry of the
         * same frame (the ordered pack, the ordered-hint re-pack) marks its cells again, and a cell of that
         * URL and nick the retry draws is not hidden behind one it no longer draws. The list keeps its order;
         * at most 64 plus the eligible nicks, on the abort path only */
        _lmVidCandDrop() {
            var c = this._lmVidCand;
            if (!c || !c.cells.length) return;
            var n = c.cells.length, k = 0;
            for (var i = 0; i < n; i++) {
                if ((c.cells[i] as LmCell)._webglRendered !== true) continue;
                c.cells[k] = c.cells[i] as LmCell;
                c.urls[k] = c.urls[i] as string;
                k++;
            }
            c.cells.length = k;
            c.urls.length = k;
        },
        /* ok: PixiJS drew the cells of this frame (unifiedWebGLWorldOK). Candidates of another frame, of a
         * failed scene or not kept by the batch are dropped; the list is emptied either way. The kept ones
         * are shows of the PixiJS route (gpu), counted only if the stage is submitted (_lmVidFrameDone).
         * done false: the scene failed, no show of this frame counts (R244-06) */
        _lmVidShownFlush(ok, done) {
            var c = this._lmVidCand;
            if (c && c.cells.length) {
                var same = c.fid === (this._jellyFrameId || 0);
                for (var i = 0; ok && same && done !== false && i < c.cells.length; i++) {
                    var cell = c.cells[i] as LmCell;
                    if (cell._webglRendered !== true || cell.removed || typeof checkVideosShown !== 'function') continue;
                    checkVideosShown(c.urls[i] as string, cell.targetNick, typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(cell) : undefined, true);
                }
                c.cells.length = 0;
                c.urls.length = 0;
            }
            if (done === false) this._lmVidFrameBad = true;
        },
        /* #244 R244-06: once per drawn frame, after its outcome (the outer render loop, render-2d-overlays.js:
         * _lmFrameOutcome, the one owner of whether the frame was submitted; renderFrame itself when called
         * alone). The video skin registry lets the frame's shows count: submitted by PixiJS, all of them;
         * shown by Canvas2D alone (PixiJS off or lost), only the drawImage ones; failed, or a scene that
         * threw (_lmVidShownFlush done false), none, and no frame is completed (only a show of the last
         * completed frame starts or raises a sound). Candidates left over are dropped */
        _lmVidFrameDone(outcome) {
            var bad = !!this._lmVidFrameBad, c = this._lmVidCand;
            this._lmVidFrameBad = false;
            if (c) { c.cells.length = 0; c.urls.length = 0; }
            var route = bad ? 0 : outcome === 'submitted' ? 2 : outcome === 'canvas' ? 1 : 0;
            if (typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.frame === 'function') _lmVideoSkins.frame(route);
        },
        /* Whether nothing of a fading removed cell reaches the screen of st this frame: the one
         * test of its draw (_lmFrameRemoved) and of the PixiJS removed planner (_lmPixiRemovedCtx),
         * so a cell is never planned and left undrawn, or drawn unplanned. Both ask it before the
         * cell's moveCell() of this frame, by the bound the planner admits it with: the radius the
         * largest of size, startSize and targetSize (moveCell takes it between them), the centre
         * anywhere it can move to (between x, startX and targetX: moveCell's interpolation), then
         * the margins of the screen cull (_lmCellOffScreen: rings, hats, indicator, effects, labels,
         * the deformation pad, chat bubble). A cell with a value that is no finite
         * number, or without the cell methods (a test's plain object), is never left out. */
        _lmRemovedOffScreen(cell: LmCell, st: LmCellCull): boolean {
            if (!st.on || typeof cell.lmChatLine !== 'function') return false;
            var s = cell.size, a = cell.startSize, b = cell.targetSize, x = cell.x, y = cell.y, m = 0, d = 0;
            if (a != null && a > s) s = a;
            if (b != null && b > s) s = b;
            if (cell.startX != null) {
                d = Math.abs(cell.startX - x); if (d > m) m = d;
                d = Math.abs((cell.startY == null ? y : cell.startY) - y); if (d > m) m = d;
            }
            if (cell.targetX != null) {
                d = Math.abs(cell.targetX - x); if (d > m) m = d;
                d = Math.abs((cell.targetY == null ? y : cell.targetY) - y); if (d > m) m = d;
            }
            if (!(s >= 0 && Number.isFinite(s) && Number.isFinite(m) && Number.isFinite(x) && Number.isFinite(y))) return false;
            return this._lmCellOffScreen(cell, st, s, m);
        },
        /* The reach (world units from the cell centre) of the labels of a cell whose nick was
         * never laid out: the GPU cells (and the jelly bodies) lay it out only for a chat
         * bubble or merge timer, so most of them never have one. The larger of the extents
         * the GPU label (_lmLabelExt) and the Canvas2D raster (_lmLabelExt2D) can take, both
         * from the nick measured once with the label font (_lmNickEm) and room for the raster
         * rounding and stroke. -1 without the label text canvas (nothing
         * measured: the cull keeps its 600 screen pixels). */
        _lmCullNickReach(cell) {
            if (!this._textCtx || typeof this._lmLabelExt !== 'function') return -1;
            this._lmLabelExt(cell);
            var w = this._lmExtW > this._lmExtH ? this._lmExtW : this._lmExtH;
            this._lmLabelExt2D(cell);
            if (this._lmExtW > w) w = this._lmExtW;
            if (this._lmExtH > w) w = this._lmExtH;
            return w;
        },
        /* Finalize frame CPU duration once per rendered frame (after outer RAF overlay + Pixi present when wrapped). */
        _lmFinishRenderTiming(startedAt?: number) {
            var t0 = startedAt !== undefined ? startedAt : this.renderStarted;
            if (!(t0 >= 0)) return;
            this.renderingDelay += (this.lastRenderingDelay = performance.now() - t0); /* one clock read for the frame's time */
            try { if (window.clientProfiler) window.clientProfiler.recordFrame(this.lastRenderingDelay); } catch (e) { }
            drawRender.renderTime += this.lastRenderingDelay;
            drawRender.counterTime++;
            if ((drawRender.fps > 0 && drawRender.counterTime >= drawRender.fps) || drawRender.counterTime >= 500) {
                if (drawRender.counterTime > 8) {
                    this.averageRenderTime = (drawRender.renderTime / drawRender.counterTime).toFixed(2);
                }
                /* Start a new window, otherwise the average froze after 500 frames. */
                drawRender.renderTime = 0;
                drawRender.counterTime = 0;
            }
        },
        /* The frame's motion time: the cells (moveCell) and the camera (setView) move to the
         * requestAnimationFrame timestamp rafTs, which follows the display refresh, not to the time the
         * callback starts, which drifts with the main thread work before it (evenly spaced refreshes
         * gave uneven steps). Returns the camera's time (performance.now clock) and sets _lmMoveAt, the
         * cells' time on the epoch clock of the packets' updateTime: rafTs plus the offset of the two
         * clocks, kept while it holds within 2 ms (Date.now()'s 1 ms steps add no jitter) and taken
         * again after a clock step; never earlier than the last frame's and never past wallNow (a
         * packet stamped after the refresh began starts at its first place: moveCell's delay < 0
         * clamp). No timestamp (a direct render() call), one already used (renderFrame called again
         * without a new refresh, as a dense capture does), one from another clock (later than perfNow)
         * or one more than 250 ms old: the callback's start, wallNow and perfNow, as before. The
         * frame's own cost, the budgets and the profiler keep performance.now(). */
        _lmFrameClock(rafTs: number, wallNow: number, perfNow: number): number {
            if (!(rafTs > 0 && rafTs !== this._lmClockTs && rafTs <= perfNow + 1 && perfNow - rafTs <= 250)) {
                this._lmMoveAt = wallNow;
                return perfNow;
            }
            this._lmClockTs = rafTs;
            var off = wallNow - perfNow, o = this._lmClockOff;
            if (o === undefined || !(Math.abs(off - o) <= 2)) this._lmClockOff = o = off;
            var t = rafTs + o, prev = this._lmMoveAt;
            if (prev !== undefined && t < prev) t = prev;
            if (t > wallNow) t = wallNow;
            this._lmMoveAt = t;
            return rafTs;
        },
        renderFrame(): false | void {
            /* Frame id: lets cell.draw() tell whether jelly points were updated this frame. */
            this._jellyFrameId = (this._jellyFrameId || 0) + 1;
            //await this.sleep(4); //Sonia5
            //this.ctx.start2D();
            /* renderStarted: the frame's own cost (profiler, render time) starts here; _now: the wall
             * clock of the frame (packet ages, chat, skins, the stall snap) */
            this.renderStarted = performance.now()
            var _now = Date.now();
            /* the time the cells and the camera are moved to: the requestAnimationFrame timestamp
             * (_lmFrameClock), not the callback's start, which drifts with the work before it */
            var _lmViewAt = this._lmFrameClock(this._lmRafTs, _now, this.renderStarted);
            /* the GL canvas (base + 3): cleared to transparent with the frame blend, or hidden while
             * WebGL acceleration is off (_lmGlFrameStart); its recovery and retry deadlines run on
             * the monotonic clock, so a wall-clock change cannot stall them (#276 A2-GFX-04) */
            this._lmGlFrameStart(this.renderStarted);
            /* skin LRU stamps use the frame time (cleared again after the frame in render()) */
            if (typeof application !== 'undefined' && application) application._lmTouchNow = _now;
            /* Per-frame caches — avoids per-cell string scans and Date allocations */
            LM._isReplay = LM._lmConnState === 'replay'; /* RP-HOST: the replay connection's state, not "replay" anywhere in an address */
            this._frameSeconds = ~~(_now / 1000) % 60; /* Date.getSeconds() equivalent */
            this._lmFrameHours(_now); /* only once per frame, not per cell */
            /* The world frame step (core/world/frame-step.js): the background-tab recovery, the cell moves, the game mode
             * event, the camera (setView, timed by _lmFrameClock: no clock read of its own) and this frame's view box, the
             * cursor, the cell sort, the multibox hide step, Dying Light, the opponent colours (compareCells) and the chat
             * lookup. The nick field's value is read here, each frame (one id lookup, no jQuery): the step does not touch the page. */
            var _nickEl =  ((document.getElementById('nick')) as HTMLInputElement | null);
            /* Read only the active chat input, and only during the short activity window.
             * The world step receives a timestamp, not the draft. */
            var typingAt = application && application._lmChatTypingAt || 0;
            if (typingAt && (_now < typingAt || _now - typingAt >= 3000 ||
                !_lmChatDraftFocused(document))) {
                typingAt = 0;
                application._lmChatTypingAt = 0;
            }
            var _lmFz = window.clientProfiler && window.clientProfiler.freeze;
            var _lmFzPrep = 0;
            try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzPrep = _lmFz.enterScope(4, 0); } catch (e) { }
            try {
            var _lmFzStep = 0;
            try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzStep = _lmFz.enterScope(22, 0); } catch (e) { }
            try { lmWorldFrameStep(_now, LM.cells, this, (_nickEl && _nickEl.value) || null, _lmViewAt, this._lmMoveAt, typingAt); }
            finally { try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzStep); } catch (e) { } }
            /* Precompute per-frame constants for cell draw (#2, #3) */
            this._lmSkinSheetClock(_now); /* 2-frame sheets: each frame 60 s, a 400 ms fade at each switch */
            /* Reuse the same object instead of allocating a new one every frame */
            var _ds = this._drawSettings || (this._drawSettings = {});
            _ds['optimizedNames'] = defaultmapsettings.optimizedNames;
            _ds['shortMass'] = defaultmapsettings.shortMass;
            _ds['virMassShots'] = defaultmapsettings.virMassShots;
            _ds['namesStroke'] = defaultmapsettings.namesStroke;
            _ds['massStroke'] = defaultmapsettings.massStroke;
            /* no 2D context (setCanvas found no canvas): nothing below can be drawn; it threw here
             * before (render() caught and logged it) */
            if (!this.ctx) { try { if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.prob(1); } catch (e) { } return false; }
            /* #canvas cleared, unless it provably holds no pixel since its last clear (_lmPixiInkClear, 115 G04) */
            var _lmClrW = this.canvasWidth * (this.dpr || 1), _lmClrH = this.canvasHeight * (this.dpr || 1);
            if (typeof this._lmPixiInkClear === 'function') this._lmPixiInkClear(_lmClrW, _lmClrH);
            else this.ctx.clearRect(0, 0, _lmClrW, _lmClrH);
            /* Retain the context that owns the saves, including when preparation replaces it.
             * Enter cleanup before the first save: a pre-grid throw must unwind the stack even
             * on browsers without CanvasRenderingContext2D.reset(). */
            var _lmSavedCtx = this.ctx, _lmSaveDepth = 0;
            try {
            _lmSavedCtx.save(); _lmSaveDepth++;
            _lmSavedCtx.scale(this.dpr || 1, this.dpr || 1);
            _lmSavedCtx.save(); _lmSaveDepth++;
            this.ctx.translate((this.canvasWidth / 2) -
                    (this.camX * this.scale), (this.canvasHeight / 2) -
                    (this.camY * this.scale)
            );
            this.ctx.scale(
                this.scale,
                this.scale
            );
            /* the world layers: the screen shake and the join entrance as CSS transforms (render-frame-layers.js) */
            var _shakeCssTransform = this._lmFrameShake();
            var _elEntranceRunning = this._lmFrameEntrance();
            /* With no shake and no entrance the layers keep the reset styles written once when the
             * last effect ended: no strings, closure or style reads every frame for nothing. */
            var _elLayersIdle = !_shakeCssTransform && !_elEntranceRunning && this._elEntranceAlpha === 1;
            if (!_elLayersIdle || !this._elLayersReset) this._lmFrameLayerCss(_shakeCssTransform, _elEntranceRunning);
            this._elLayersReset = _elLayersIdle;
            /*
             * ── Expanding Land: per-frame map deformation physics ──
             * Measures actual border velocity and drives the damped strain spring.
             * Does NOT apply any Canvas transform — deformWorldPoint() is used
             * individually by border, grid, food, and debris drawing code.
             */
            if (
                this.isLegendWorldMapDeformationServer &&
                this.isLegendWorldMapDeformationServer()
            ) {
                this.updateLegendWorldMapDeformation(
                    performance.now()
                );
            }
                var _tGrid = performance.now();
                /* part timers of the dense-world bench (developers/tests/lib/bench-scene.js; null in play) */
                var _lmScGrid = window._lmScope ? window._lmScope.b('grid') : -1;
                var _lmFzGrid = 0;
                try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzGrid = _lmFz.enterScope(23, 0); } catch (e) { }
                try {
                    var _elMapMaterialHandled = this._lmFrameGrid();
                    var _lmFzBg = 0;
                    try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzBg = _lmFz.enterScope(26, 0); } catch (e) { }
                    try { this._lmFrameBackground(); } finally { try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzBg); } catch (e) { } }
                    /* PixiJS: what is drawn on #canvas under the cells goes to the PixiJS
                     * layer under the cells (a stand-in 2D context, render-pixi-fx.js); null: #canvas */
                    var _pxU = this._lmPixi ? this._lmPixiCtxFor(1) : null;
                    var _lmFzMap = 0;
                    try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzMap = _lmFz.enterScope(27, 0); } catch (e) { }
                    try { this._lmFrameMapLines(_elMapMaterialHandled, _pxU); } finally { try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzMap); } catch (e) { } }
                    try { if (window.clientProfiler) window.clientProfiler.recordGrid(performance.now() - _tGrid); } catch (e) { }
                } finally {
                    if (_lmScGrid >= 0 && window._lmScope) window._lmScope.e(_lmScGrid);
                    try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzGrid); } catch (e) { }
                }
                var _lmFzUnder = 0;
                try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzUnder = _lmFz.enterScope(56, 0); } catch (e) { }
                try { this._lmFrameUnderCells(_pxU); } finally { try { if (_lmFzUnder && _lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzUnder); } catch (e) { } }
                var _lmFzRem = 0;
                try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzRem = _lmFz.enterScope(57, 0); } catch (e) { }
                try {
                    var _lmFzRemCell = 0;
                    try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzRemCell = _lmFz.enterScope(61, 0); } catch (e) { }
                    try { this._lmFrameRemoved(); } finally { try { if (_lmFzRemCell && _lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzRemCell); } catch (e) { } }
                    this._lmFrameCompact();
                } finally { try { if (_lmFzRem && _lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzRem); } catch (e) { } }
                this._lmFrameJelly();
                try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzPrep); } catch (e) { }
                _lmFzPrep = 0;
                var _lmFzCell = 0;
                try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzCell = _lmFz.enterScope(5, 0); } catch (e) { }
                try {
                    var unifiedWebGLWorldOK = this._lmFrameCellScene();
                    /* PixiJS: what goes over the cells is drawn in the PixiJS layer over them
                     * (a stand-in 2D context, render-pixi-fx.js): the overlay only for the rest (the
                     * marks Cell.draw puts there, the spawn burst) */
                    var _pxO = unifiedWebGLWorldOK && this._lmPixi ? this._lmPixiCtxFor(4) : null;
                    var _lmFgOn = this._lmFrameFgPrep(unifiedWebGLWorldOK, _pxO);
                    var _lmFxCtx = _lmFgOn && this.overlayCtx ? this.overlayCtx : this.ctx;
                    var _lmFzCell2d = 0;
                    try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzCell2d = _lmFz.enterScope(30, 0); } catch (e) { }
                    try { this._lmFrameCells(unifiedWebGLWorldOK, _lmFgOn, _lmFxCtx); } finally { try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzCell2d); } catch (e) { } }
                    /* #244: the video skins the PixiJS batch drew on screen in this frame may be heard */
                    this._lmVidShownFlush(unifiedWebGLWorldOK);
                    var _lmFzOver = 0;
                    try { if (_lmFz && (_lmFz.diagnosticOnly || _lmFz.on) && _lmFz.enterScope) _lmFzOver = _lmFz.enterScope(31, 0); } catch (e) { }
                    try {
                        this._lmFrameOverCells(_lmFxCtx, _pxO);
                        this._lmFrameDebug(unifiedWebGLWorldOK);
                    } finally { try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzOver); } catch (e) { } }
                } finally {
                    try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzCell); } catch (e) { }
                }
            } catch (eRenderScene) {
                /* #244: the video skins shown in a failed frame count for no frame */
                try { this._lmVidShownFlush(false, false); } catch (eVidFlush) { }
                /* The scene is incomplete. Keep the existing problem counter, but let the RAF owner
                 * reject this frame and record the original exception. Its finally still schedules
                 * the next frame, and the 2D restores below run before the owner resets state. */
                try { if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.prob(0); } catch (e) { }
                throw eRenderScene;
            } finally {
                while (_lmSaveDepth > 0) { _lmSaveDepth--; _lmSavedCtx.restore(); }
            }
            } finally {
                try { if (_lmFzPrep && _lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFzPrep); } catch (e) { }
            }
            this._lmFrameTopOverlay(this._lmFramePie());
            this._lmFrameOverlayOut();
            if (!this._lmOuterTiming) {
                this._lmFinishRenderTiming(this.renderStarted);
                /* called alone (no present follows): Canvas2D shows only without PixiJS (R244-06) */
                try { this._lmVidFrameDone(this._lmPixi ? 'failed' : 'canvas'); } catch (eVidDone) { }
            }
        },
        /* renderFrame's grid phase: the grid (the PixiJS grid layer, its Canvas2D fallback) and the
         * Expanding Land map material. Returns whether the material drew the sectors and the border. */
        _lmFrameGrid(this: DrawRender2D) {
            /*
             * ============================================================
             * EXPANDING LAND — ACTUAL WEBGL MAP MATERIAL
             * ============================================================
             *
             * Normal servers:
             *
             *      existing procedural WebGL grid
             *      existing Canvas sectors
             *      existing Canvas map border
             *
             *
             * Expanding Land while the material field is active:
             *
             *      deformed grid       -> the PixiJS grid layer
             *      deformed sectors    -> the PixiJS grid layer
             *      deformed border     -> the PixiJS grid layer
             *
             *
             * that layer is BELOW the cells, so these objects cannot
             * cover player cells.
             */
            var _elMapMaterialActive =
                !!(
                    this.isLegendWorldMapDeformationVisible &&
                    this.isLegendWorldMapDeformationVisible()
                );
            var _elMapMaterialHandled =
                false;
            if (
                _elMapMaterialActive
            ) {
                /*
                 * One clean lower-layer frame.
                 *
                 * drawPixiLegendWorldMapMaterial() then repopulates it
                 * with the deformed grid / sectors / border.
                 */
                this.clearWebGLGrid();
                try {
                    _elMapMaterialHandled =
                        this
                            .drawPixiLegendWorldMapMaterial();
                }
                catch (
                    elMapMaterialError
                ) {
                    console.error(
                        '[Expanding Land WebGL Map Material] Draw failed; using Canvas fallback:',
                        elMapMaterialError
                    );
                    _elMapMaterialHandled =
                        false;
                }
                /*
                 * Functionality-preserving emergency fallback.
                 *
                 * This is NOT the normal active path.
                 */
                if (
                    !_elMapMaterialHandled &&
                    defaultmapsettings.showGrid &&
                    /* PixiJS: in the bg layer, where Canvas2D draws it (_lmPxRasterIn) */
                    !(this._lmPixi && this._lmPxRasterIn(0, (gc) => this.drawGrid(gc)))
                ) {
                    this.drawGrid(
                        this.ctx
                    );
                }
            }
            else {
                /*
                 * Every non-Expanding-Land server keeps the existing
                 * renderer unchanged.
                 */
                if (
                    defaultmapsettings.showGrid
                ) {
                    /* no WebGL2 grid layer (unsupported or context lost): Canvas grid. PixiJS:
                     * in the bg layer, where Canvas2D draws it (_lmPxRasterIn), and the food
                     * layer is this frame's (clearWebGLGrid) */
                    if (!this.drawPixiGridShader()) {
                        if (this._lmPixi && this._lmPxRasterIn(0, (gc) => this.drawGrid(gc))) this.clearWebGLGrid();
                        else this.drawGrid(
                            this.ctx
                        );
                    }
                }
                else {
                    this.clearWebGLGrid();
                }
            }
            return _elMapMaterialHandled;
        },
        /* renderFrame's sector and border phase (after the background): the sectors, the Battle Royale
         * area and the map border; handled: the Expanding Land material drew them (_lmFrameGrid),
         * _pxU: the PixiJS layer under the cells (null: #canvas). */
        _lmFrameMapLines(this: DrawRender2D, _elMapMaterialHandled, _pxU) {
            var _lmFzM = window.clientProfiler && window.clientProfiler.freeze;
            var _lmFzSec = 0;
            try { if (_lmFzM && (_lmFzM.diagnosticOnly || _lmFzM.on) && _lmFzM.enterScope) _lmFzSec = _lmFzM.enterScope(41, 0); } catch (e) { }
            try {
            /*
             * ============================================================
             * SECTORS
             * ============================================================
             *
             * Expanding Land GPU material:
             *
             *      lines  -> already rendered by the PixiJS land meshes
             *      labels -> draw only the text at deformed positions
             *
             * All other cases retain existing drawSectors().
             */
            if (
                _elMapMaterialHandled
            ) {
                if (
                    defaultmapsettings.showBgSectors
                ) {
                    this.drawLegendWorldSectorLabelsOnly(
                        _pxU || this.ctx
                    );
                }
            }
            else if (
                defaultmapsettings.showBgSectors
            ) {
                this.drawSectors(
                    _pxU || this.ctx,
                    LM.mapOffsetFixed,
                    defaultSettings.sectorsX,
                    defaultSettings.sectorsY,
                    LM.mapMinX,
                    LM.mapMinY,
                    LM.mapMaxX,
                    LM.mapMaxY,
                    defaultSettings.gridColor,
                    defaultSettings.sectorsColor,
                    defaultSettings.sectorsWidth,
                    true
                );
            }
            } finally { try { if (_lmFzM && _lmFzM.leaveScope) _lmFzM.leaveScope(_lmFzSec); } catch (e) { } }
            var _lmFzBrd = 0;
            try { if (_lmFzM && (_lmFzM.diagnosticOnly || _lmFzM.on) && _lmFzM.enterScope) _lmFzBrd = _lmFzM.enterScope(42, 0); } catch (e) { }
            try {
            /*
             * Battle Royale remains completely unrelated.
             */
            if (
                LM.gameMode ===
                ':battleroyale'
            ) {
                var _pxBr = typeof this._lmPixiBattleCtx === 'function' ? this._lmPixiBattleCtx() : null;
                this.drawBattleArea(
                    _pxBr || this.ctx
                );
            }
            /*
             * ============================================================
             * MAP BORDER
             * ============================================================
             *
             * When the Expanding Land material renderer succeeded,
             * the border has ALREADY been rendered as deformable
             * geometry by the PixiJS land meshes.
             *
             * Do not paint a second rigid Canvas rectangle over it.
             */
            if (
                !_elMapMaterialHandled &&
                defaultmapsettings.showMapBorders
            ) {
                var tempborderwidthradius =
                    (
                        defaultSettings.bordersWidth ||
                        20
                    ) /
                    2;
                var _bMinX =
                    LM.mapMinX -
                    tempborderwidthradius;
                var _bMinY =
                    LM.mapMinY -
                    tempborderwidthradius;
                var _bMaxX =
                    LM.mapMaxX +
                    tempborderwidthradius;
                var _bMaxY =
                    LM.mapMaxY +
                    tempborderwidthradius;
                var _bBorderColor = _lmBorderColorNow();
                /* #252: exterior slab, on the same under-cell map pass, before the
                 * authoritative border. Deformed EL geometry belongs to its material pass. */
                if (this._lmArena3dReady() && LM.mapOffsetFixed &&
                    !(LM.isLegendWorld && this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible())) {
                    var _bDepthDraw = (bc: CanvasRenderingContext2D) => this._lmArena3dBorder(
                        bc, LM.mapMinX, LM.mapMinY, LM.mapMaxX, LM.mapMaxY,
                        _bBorderColor, defaultSettings.bordersWidth || 20, !!LM.isLegendWorld);
                    if (_pxU) _bDepthDraw(_pxU);
                    else if (!(this._lmPixi && this._lmPxRasterIn(1, _bDepthDraw))) _bDepthDraw(this.ctx);
                }
                var _bBorderCtx = defaultmapsettings.borderGlow
                    ? (typeof this._lmPixiBorderCtx === 'function' ? this._lmPixiBorderCtx(_bMinX, _bMinY, _bMaxX, _bMaxY, _bBorderColor, defaultSettings.bordersWidth) : null)
                    : (this._lmPixi && this._lmPixiCtxFor(1));
                var _bDraw = (bc: CanvasRenderingContext2D) => this.drawMapBorders(
                    bc,
                    LM.mapOffsetFixed,
                    _bMinX,
                    _bMinY,
                    _bMaxX,
                    _bMaxY,
                    _bBorderColor,
                    defaultSettings.bordersWidth
                );
                /* PixiJS: a glow its map layer cannot draw (imported blur above 40, a deformed
                 * border) in that layer all the same (_lmPxRasterIn), not over the virus
                 * ranges, helpers and ghosts drawn after it */
                if (_bBorderCtx) _bDraw(_bBorderCtx);
                else if (!(this._lmPixi && this._lmPxRasterIn(1, _bDraw))) _bDraw(this.ctx);
            }
            } finally { try { if (_lmFzM && _lmFzM.leaveScope) _lmFzM.leaveScope(_lmFzBrd); } catch (e) { } }
        },
        /* renderFrame's phase under the cells: virus ranges, waves, calMinMax, helpers, food, the
         * Expanding Land debris and the ghost cells (_pxU as in _lmFrameMapLines). */
        _lmFrameUnderCells(this: DrawRender2D, _pxU) {
            if (defaultmapsettings.virusesRange) {
                /* LM.viruses is only filled when a virus is created while
                 * the option is on: when it is switched on, add the
                 * viruses already known so they get a range too. */
                if (!this._virusesRangeWasOn && LM.cells && LM.viruses) {
                    for (var _vri = 0; _vri < LM.cells.length; _vri++) {
                        var _vrc = LM.cells[_vri];
                        if (_vrc && _vrc.isVirus && lmIdxOf(LM.viruses, _vrc, '_virusIdx') === -1) {
                            indexedPush(LM.viruses, _vrc, '_virusIdx');
                        }
                    }
                }
                this._virusesRangeWasOn = true;
                this.drawVirusesRange(_pxU || this.ctx, LM.viruses);
            } else {
                this._virusesRangeWasOn = false;
            }
            if (LM.Waves && LM.Waves.length > 0) {
                this.drawWaves();
            }
            this.calMinMax();
            /* (its Canvas2D parts: the opponent bubbles and the fallbacks) */
            if (!(_pxU && this._lmPixiWith(2, 'drawHelpers'))) this.drawHelpers();
            var _lmFzFd = window.clientProfiler && window.clientProfiler.freeze, _lmFzFdTok = 0;
            try { if (_lmFzFd && (_lmFzFd.diagnosticOnly || _lmFzFd.on) && _lmFzFd.enterScope) _lmFzFdTok = _lmFzFd.enterScope(60, 0); } catch (e) { }
            try { this.drawFood(); } finally { try { if (_lmFzFdTok && _lmFzFd && _lmFzFd.leaveScope) _lmFzFd.leaveScope(_lmFzFdTok); } catch (e) { } }
            /*
             * ============================================================
             * EXPANDING LAND — GPU WORLD-MATERIAL DEBRIS
             * ============================================================
             *
             * Drawn after food but before cells.
             *
             * Because both food and debris live on PixiJS layers under
             * the cells, player cells always occlude them.
             *
             * Expansion:
             *
             *      velocity points outward
             *      -> streak points outward
             *
             * Contraction:
             *
             *      velocity points inward
             *      -> streak points inward
             */
            if (
                this.isLegendWorldMapDeformationVisible &&
                this.isLegendWorldMapDeformationVisible() &&
                this._elMapDebris &&
                this._elMapDebris.length >
                    0
            ) {
                var _elDebrisWebGLHandled =
                    false;
                try {
                    _elDebrisWebGLHandled =
                        !!this
                            .drawPixiLegendWorldMapDebris();
                }
                catch (
                    elDebrisWebGLError
                ) {
                    console.error(
                        '[Expanding Land WebGL Debris] Falling back to Canvas:',
                        elDebrisWebGLError
                    );
                    _elDebrisWebGLHandled =
                        false;
                }
                /*
                 * Only a WebGL failure uses the old Canvas implementation.
                 */
                if (
                    !_elDebrisWebGLHandled &&
                    /* PixiJS: in the under layer, after the food, where Canvas2D draws it (_lmPxRasterIn) */
                    !(this._lmPixi && this._lmPxRasterIn(3, (dc) => this.drawLegendWorldMapDebris(dc)))
                ) {
                    this.drawLegendWorldMapDebris(
                        this.ctx
                    );
                }
            }
            if (!(_pxU && this._lmPixiGhosts())) this.drawGhostCells();
        },
        /* renderFrame's removed cells: their fade, drawn before the live cells. */
        _lmFrameRemoved(this: DrawRender2D) {
            /* the screen of the frame: a fade nothing of which reaches it is moved and ended as
             * the others but not drawn (_lmRemovedOffScreen; the PixiJS planner leaves out the same
             * cells: no request, sprite or budget for them) */
            var _rmSt = this._lmCellCullFrame();
            var _removedCtx = (typeof this._lmPixiRemovedCtx === 'function' && this._lmPixiRemovedCtx(LM.removedCells)) || this.ctx;
            for (var i = LM.removedCells.length - 1; i >= 0; i--) {
                var rCell = LM.removedCells[i];
                if (!rCell) continue;
                var priorNoText = rCell._lmDrawNoText;
                /* asked before its moveCell(), as the planner asked it */
                var _rmOff = false;
                try { _rmOff = this._lmRemovedOffScreen(rCell, _rmSt); } catch (eROff) { _rmOff = false; }
                try {
                    /* (its GL ownership ended when it was removed: cell-motion, #266 FX-RENDER-21) */
                    /* Move before the deform wrapper (as live cells do):
                     * moving inside it mixed the raw start with the
                     * deformed target and the result was then discarded.
                     * Every removed cell, also one cell.draw() skips (hidden): moveCell() is the
                     * one end of every fade, it drops the cell from this list (#266 FX-RENDER-21). */
                    try { rCell.moveCell(); } catch (eMove) {
                        /* a fade that threw cannot end in moveCell(): it leaves the list now (no
                         * entry stays for good) */
                        if (rCell._removedIdx === i && LM.removedCells[i] === rCell) rCell._lmDropRemoved();
                        continue;
                    }
                    /* EXPANDING LAND — deform removed-cell render (jelly ON = no-op).
                     * cellMoved used to be true here, which also hid the nick/mass of
                     * eaten cells; the move now happens above, so hide the text with
                     * its own flag, only for this draw. */
                    if (!_rmOff) {
                        rCell._lmDrawNoText = true;
                        this.drawLegendWorldDeformedCanvasCell(rCell, _removedCtx, false);
                    }
                } catch (eRCell) {
                } finally {
                    rCell._lmDrawNoText = priorNoText;
                }
            }
            if (_removedCtx !== this.ctx) {
                var _pxRemovedDone = (_removedCtx as LmPixiCtx2D)._lmRemovedDone;
                if (_pxRemovedDone) _pxRemovedDone.call(_removedCtx);
            }
        },
        /* renderFrame's active cell compaction: LM.cells without the removed cells, the GL ownership reset. */
        _lmFrameCompact() {
            /*
             * ═══════════════════════════════════════════════════════════
             * ACTIVE CELL COMPACTION
             * ═══════════════════════════════════════════════════════════
             *
             * First build the authoritative active render list.
             *
             * IMPORTANT:
             *
             * DO NOT run movePoints() while compacting.
             *
             * Jelly physics needs EVERY cell's point array prepared before
             * the current-frame collision quadtree can be constructed.
             */
            var _cW = 0;
            /* The multibox / Full Map hide step (which copy of a cell seen by several connections
             * is drawn, lmMbFrameHide) ran at the start of the frame, before compareCells. */
            for (
                var i = 0;
                i < LM.cells.length;
                i++
            ) {
                var cell =
                    LM.cells[i];
                if (
                    !cell ||
                    cell.removed
                ) {
                    /* dropped from LM.cells here */
                    if (cell) cell._cellsIdx = -1;
                    continue;
                }
                /* another connection's pellet is drawn by the food pass (lmFoodDrawList) */
                if (cell._lmFoodEnt && (cell.spectator || 0) > 0) {
                    cell._cellsIdx = -1;
                    continue;
                }
                /* every frame begins undecided (RESET PREVIOUS FRAME OWNERSHIP below): the
                 * last frame's GL ownership is reset in this pass over the kept cells, not in
                 * a second pass over the whole list (nothing before the GL scene reads it) */
                /* (#256 RP-06: written only where a frame set it; every reader takes it as a truth value) */
                if (cell._webglRendered) cell._webglRendered = false;
                if (cell._webglCellIdx !== undefined) cell._webglCellIdx = undefined;
                if (cell._webglZ !== undefined) cell._webglZ = undefined;
                if (
                    _cW !== i
                ) {
                    LM.cells[
                        _cW
                    ] =
                        cell;
                    /* moved cells get their new slot here, no second pass */
                    cell._cellsIdx = _cW;
                }
                _cW++;
            }
            if (
                _cW <
                LM.cells.length
            ) {
                LM.cells.length =
                    _cW;
            }
        },
        /* renderFrame's jelly physics: the perimeters, the collision index and one step of each. */
        _lmFrameJelly() {
            /*
             * ═══════════════════════════════════════════════════════════
             * JELLY PHYSICS
             * CURRENT-FRAME PREPARATION
             * ═══════════════════════════════════════════════════════════
             *
             * Correct Delta-style order:
             *
             *      1. updateNumPoints() for ALL visible active cells
             *
             *      2. build quadtree from those CURRENT point arrays
             *
             *      3. movePoints() for ALL jelly cells
             *
             *      4. draw()
             *
             *
             * NEVER:
             *
             *      update -> move -> draw one cell
             *      update -> move -> draw next cell
             *
             * because the earlier cells then see a different physical
             * world than later cells.
             *
             *
             * This is GLOBAL jelly physics.
             *
             * There is intentionally NO:
             *
             *      expandingLand
             *      serverType
             *      gameMode
             *
             * condition here.
             */
            var _jellyCells =
                this._jellyCellsScratch ||
                (
                    this._jellyCellsScratch =
                        []
                );
            _jellyCells.length =
                0;
            /*
             * Cell physics (#126): Classic, Jelly or Liquid (lmCellPhysicsLive). Liquid and Jelly share the packed
             * perimeter but never run together: entering or leaving Liquid gives every cell its
             * own round start (LM.clearLiquid), so neither sees the other's shape.
             */
            var _lmPhys =
                lmCellPhysicsLive(defaultmapsettings);
            if (this._lmPhysWas !== _lmPhys) {
                if (this._lmPhysWas === 'liquid' || _lmPhys === 'liquid') LM.clearLiquid(LM.cells);
                this._lmPhysWas = _lmPhys;
            }
            if (
                _lmPhys === 'liquid'
            ) {
                /* timed as one part (bench part "liquid physics" and the client profiler's
                 * physics time); Liquid queries no collision index */
                var _tLiq =
                    performance.now();
                var _lmScLiq = window._lmScope ? window._lmScope.b('liquid physics') : -1;
                var _lmFzPhysL = window.clientProfiler && window.clientProfiler.freeze, _lmFzL = 0;
                try { if (_lmFzPhysL && (_lmFzPhysL.diagnosticOnly || _lmFzPhysL.on) && _lmFzPhysL.enterScope) _lmFzL = _lmFzPhysL.enterScope(24, 0); } catch (e) { }
                LM.clearJellyIndex();
                try {
                    LM.prepareLiquidCells(
                        LM.cells,
                        _jellyCells,
                        this._lmRafTs > 0
                            ? this._lmRafTs
                            : performance.now(),
                        this._lmDeformCullPad()
                    );
                }
                catch (
                    liquidError
                ) {
                    /* a cell left without this frame's perimeter sends the frame to Canvas2D */
                    console.error(
                        "[LIQUID PHYSICS] frame failed:",
                        liquidError
                    );
                }
                finally {
                    try { if (_lmFzPhysL && _lmFzPhysL.leaveScope) _lmFzPhysL.leaveScope(_lmFzL); } catch (e) { }
                }
                try { if (window.clientProfiler) window.clientProfiler.recordPhysics(performance.now() - _tLiq); } catch (e) { }
                if (_lmScLiq >= 0 && window._lmScope) window._lmScope.e(_lmScLiq);
            }
            else if (
                _lmPhys === 'jelly'
            ) {
                /*
                 * Timed as one part (bench part "jelly physics" and the
                 * client profiler): preparing the points and building the
                 * collision index are part of the jelly cost too.
                 */
                var _tPhys =
                    performance.now();
                var _lmScPhys = window._lmScope ? window._lmScope.b('jelly physics') : -1;
                var _lmFzPhysJ = window.clientProfiler && window.clientProfiler.freeze, _lmFzJ = 0;
                try { if (_lmFzPhysJ && (_lmFzPhysJ.diagnosticOnly || _lmFzPhysJ.on) && _lmFzPhysJ.enterScope) _lmFzJ = _lmFzPhysJ.enterScope(24, 0); } catch (e) { }
                try {
                /*
                 * ───────────────────────────────────────────────────
                 * PASS 1
                 * Build/resize every drawn jelly perimeter.
                 * ───────────────────────────────────────────────────
                 *
                 * 60 jelly steps a second (LM.jellyStepDue); a frame
                 * between two steps only lays the last step's
                 * perimeters out around the current cell centres.
                 */
                var _jellyStep =
                    LM.jellyStepDue(
                        this._lmRafTs > 0
                            ? this._lmRafTs
                            : performance.now()
                    );
                LM.prepareJellyCells(
                    LM.cells,
                    _jellyCells,
                    !_jellyStep,
                    this._lmDeformCullPad()
                );
                if (!_jellyStep) {
                    LM.holdJellyCells(_jellyCells);
                }
                else {
                    /*
                     * ───────────────────────────────────────────────────
                     * PASS 2
                     * Build CURRENT-FRAME collision geometry.
                     * ───────────────────────────────────────────────────
                     *
                     * This MUST happen after updateNumPoints() and before
                     * the first movePoints().
                     */
                    try {
                        if (
                            _jellyCells.length >
                            0
                        ) {
                            LM.updateQuadtree(
                                _jellyCells
                            );
                        }
                        else {
                            LM.clearJellyIndex();
                        }
                    }
                    catch (
                        jellyQuadtreeError
                    ) {
                        LM.clearJellyIndex();
                        console.error(
                            "[JELLY PHYSICS] quadtree rebuild failed:",
                            jellyQuadtreeError
                        );
                    }
                    /*
                     * ───────────────────────────────────────────────────
                     * PASS 3
                     * Simulate each perimeter exactly once.
                     * ───────────────────────────────────────────────────
                     */
                    /* timed on its own (bench part "jelly move"; prepare and index are their methods) */
                    var _lmScMove = window._lmScope ? window._lmScope.b('jelly move') : -1;
                    for (
                        var jellyMoveIndex = 0;
                        jellyMoveIndex <
                            _jellyCells.length;
                        jellyMoveIndex++
                    ) {
                        var jellyMoveCell =
                            _jellyCells[
                                jellyMoveIndex
                            ];
                        if (
                            !jellyMoveCell ||
                            jellyMoveCell.removed ||
                            typeof jellyMoveCell
                                .movePoints !==
                                "function"
                        ) {
                            continue;
                        }
                        try {
                            jellyMoveCell
                                .movePoints();
                        }
                        catch (
                            jellyMoveError
                        ) {
                            console.error(
                                "[JELLY PHYSICS] movePoints failed:",
                                jellyMoveCell.id,
                                jellyMoveError
                            );
                        }
                    }
                    if (_lmScMove >= 0 && window._lmScope) window._lmScope.e(_lmScMove);
                }
                try { if (window.clientProfiler) window.clientProfiler.recordPhysics(performance.now() - _tPhys); } catch (e) { }
                if (_lmScPhys >= 0 && window._lmScope) window._lmScope.e(_lmScPhys);
                } finally {
                    try { if (_lmFzPhysJ && _lmFzPhysJ.leaveScope) _lmFzPhysJ.leaveScope(_lmFzJ); } catch (e) { }
                }
            }
            else {
                /*
                 * Jelly was switched off.
                 *
                 * Never retain a collision field belonging to a previous
                 * jelly frame.
                 */
                LM.clearJellyIndex();
            }
        },
        /* renderFrame's cell scene: the PixiJS cell scene when it can draw the frame, the renderer
         * counters. Returns whether PixiJS drew the cells (unifiedWebGLWorldOK). */
        _lmFrameCellScene() {
            /*
             * ============================================================
             * ONE AUTHORITATIVE GPU WORLD CELL PASS
             * ============================================================
             *
             * The PixiJS cell scene (drawPixiCellScene) is the only world-cell GPU call.
             * Server and domain do not choose the implementation: there is no expandingLand,
             * isLegendWorld, serverType, server URL or connectionIntegrity condition here.
             * Agar.io, Expanding Land, Agar2, ImSolo, Sigmally and the others all use it.
             * Jelly physics is a geometry branch inside it (_lmJellyPack), not a second batch.
             */
            var unifiedWebGLWorldOK =
                false;
            /*
             * ============================================================
             * RESET PREVIOUS FRAME OWNERSHIP
             * ============================================================
             *
             * Every frame begins undecided:
             *
             *      GPU success  -> _webglRendered = true
             *      GPU failure  -> _webglRendered = false
             *
             * Never let previous-frame ownership leak into this frame.
             * Done in the ACTIVE CELL COMPACTION pass above (_webglRendered,
             * _webglCellIdx and _webglZ of every cell kept in LM.cells).
             */
            /*
             * ============================================================
             * COMPLETE-WORLD ELIGIBILITY
             * ============================================================
             *
             * canUseWebGLScene() is only a capability/safety gate.
             *
             * It does NOT choose another renderer.
             */
            /* the reason when canUseWebGLScene is not reached (it sets its own) */
            this._lmGlWhy = this._lmPixiCanvasActive() ? this.GLW.OFF :
                this._lmGlLost ? this.GLW.LOST :
                    /* no GPU renderer while PixiJS loads (booted for it, #74 B3) */
                    this._lmPixiWait && !this._lmPixi ? this.GLW.PIXI_LOADING : this.GLW.NO_GL;
            /* PixiJS draws the cells (drawPixiCellScene, render-pixi-cells.js; its gate
             * _lmPixiCanScene asks canUseWebGLScene and _lmPixiCan) */
            var _pixiScene = !!this._lmPixi;
            var unifiedWebGLAllowed = false;
            if (_pixiScene && typeof this.canUseWebGLScene === 'function') {
                var _lmFzCg = 0;
                var _lmFzSc = window.clientProfiler && window.clientProfiler.freeze;
                try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCg = _lmFzSc.enterScope(46, 0); } catch (e) { }
                try { unifiedWebGLAllowed = !!this._lmPixiCanScene(LM.cells); }
                finally { try { if (_lmFzCg && _lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCg); } catch (e) { } }
            }
            if (
                unifiedWebGLAllowed
            ) {
                /* cacheSkin() uploads new skins eagerly only while this is recent (also into the
                 * PixiJS skin arrays) */
                this._lmGlSceneAt = Date.now();
                /*
                 * ========================================================
                 * THE ONE AND ONLY WORLD CELL RENDERER CALL
                 * ========================================================
                 */
                try {
                    unifiedWebGLWorldOK = this.drawPixiCellScene(LM.cells);
                }
                catch (
                    unifiedWebGLWorldError
                ) {
                    console.error(
                        '[WEBGL WORLD] PixiJS cell scene failed; complete Canvas fallback:',
                        unifiedWebGLWorldError
                    );
                    unifiedWebGLWorldOK =
                        false;
                }
                /*
                 * ========================================================
                 * ATOMIC FAILURE
                 * ========================================================
                 *
                 * NEVER leave:
                 *
                 *      cell A -> WebGL
                 *      cell B -> Canvas
                 *
                 * because these live on different DOM layers.
                 *
                 * If ONE required body cannot be rendered correctly, clear
                 * the GPU body frame and let existing Cell.draw() own the
                 * complete world.
                 */
                if (
                    !unifiedWebGLWorldOK
                ) {
                    if (typeof this._lmPixiAbortCellScene === 'function' && this._lmPixi) {
                        this._lmPixiAbortCellScene(this._lmPixi);
                    }
                    for (
                        var unifiedWebGLResetIndex = 0;
                        unifiedWebGLResetIndex <
                            LM.cells.length;
                        unifiedWebGLResetIndex++
                    ) {
                        var unifiedWebGLResetCell =
                            LM.cells[
                                unifiedWebGLResetIndex
                            ];
                        if (
                            !unifiedWebGLResetCell
                        ) {
                            continue;
                        }
                        unifiedWebGLResetCell
                            ._webglRendered =
                            false;
                        if (
                            unifiedWebGLResetCell
                                ._webglCellIdx !==
                            undefined
                        ) {
                            unifiedWebGLResetCell
                                ._webglCellIdx = undefined;
                        }
                        if (
                            unifiedWebGLResetCell
                                ._webglZ !==
                            undefined
                        ) {
                            unifiedWebGLResetCell
                                ._webglZ = undefined;
                        }
                    }
                }
                /* (GPU success: the PixiJS cell scene drew the multibox rings and the labels
                 * itself, drawPixiCellScene) */
            }
            /*
             * ============================================================
             * WEBGL NOT ELIGIBLE
             * ============================================================
             *
             * renderFrame() clears the raw GPU buffer at frame start.
             *
             * All _webglRendered flags are already false above, therefore
             * the normal Cell.draw() loop directly below becomes the
             * COMPLETE atomic Canvas fallback.
             */
            else {
                unifiedWebGLWorldOK =
                    false;
            }
            /* frames by renderer and Canvas2D reason (developers/tests/overlayfx.js) */
            /* (PixiJS: PIXI, and PIXI_TODO when its scene met a cell it cannot draw yet) */
            this._lmGlCount(unifiedWebGLWorldOK ? this.GLW.PIXI :
                unifiedWebGLAllowed ? (this._lmGlWhy === this.GLW.PIXI_TODO ? this.GLW.PIXI_TODO : this.GLW.BATCH) : this._lmGlWhy);
            /* whether this frame was drawn by WebGL (the pie overlay below, the benches) */
            this._lmFrameGL = unifiedWebGLWorldOK;
            this._gpuSceneActive = unifiedWebGLWorldOK;
            return unifiedWebGLWorldOK;
        },
        /* renderFrame's Canvas2D cell pass (what the PixiJS scene did not draw, the marks over it);
         * _lmFgOn and _lmFxCtx: the context over the cells of _lmFrameFgPrep. */
        _lmFrameCells(this: DrawRender2D, unifiedWebGLWorldOK, _lmFgOn, _lmFxCtx) {
            /*
             * ═══════════════════════════════════════════════════════════
             * CELL DRAW PASS
             * ═══════════════════════════════════════════════════════════
             *
             * JELLY WEBGL SUCCESS:
             *
             *      _webglRendered == true
             *
             *      Cell.draw()
             *          -> skips Canvas body
             *          -> skips Canvas skin
             *          -> skips Canvas nickname
             *          -> skips Canvas mass
             *          -> keeps attached Canvas effects
             *
             *
             * JELLY WEBGL FAILURE:
             *
             *      _webglRendered == false
             *
             *      Cell.draw()
             *          -> existing complete Canvas jelly path
             *
             *
             * Therefore Canvas is now FALLBACK ONLY.
             */
            /* A cell of which nothing reaches the screen (body, nick, mass, effects and rings) is
             * not drawn (_lmCellOffScreen): with Full Map the world holds the cells of the whole
             * map, and with the view of the server larger than the screen (zoomed in, phones)
             * every cell it sends off screen was drawn in Canvas2D every frame, hundreds of arcs,
             * skins and texts nobody sees. The GL batch culls by the screen too (the jelly bodies
             * by this same test). */
            /* PixiJS ordered mode: the cells with a canvas of their own (_lmPixiSlotOf) */
            var _pxSlots = !!(unifiedWebGLWorldOK && this._lmPixi && this._lmPxSlots), _pxFg0 = this._foregroundCtx;
            var _dcSt = this._lmCellCullFrame(), _dcCull = _dcSt.on;
            /* PixiJS: a cell the cull above keeps with its centre off the screen (_dcSt's
             * box) is drawn because its margins (rings, hats, nick, teammate indicator) may reach the
             * screen. Each drawImage of it that covers no pixel of #canvas is not counted as ink
             * (P.inkClip, _lmPixiInkOut: transform, shadow, composite; P.inkOff instead), so a frame
             * whose only #canvas draws land outside it does not upload the bridge (_lmPixiPresent). Only
             * these cells are tested: the test reads the 2D transform, ~1 us a call. */
            var _pxInk = _dcCull && this._lmPixi && this._lmPixi['bridge'] ? this._lmPixi : null;
            /* the slot context and inkClip are put back however the loop ends: a cell paint
             * that throws leaves neither set for what follows (PX-FRAME-STATE-BOUNDARY) */
            try {
                for (
                    var cellDrawIndex = 0;
                    cellDrawIndex <
                        LM.cells.length;
                    cellDrawIndex++
                ) {
                    var drawCell =
                        LM.cells[
                            cellDrawIndex
                        ];
                    if (
                        !drawCell ||
                        drawCell.removed
                    ) {
                        continue;
                    }
                    if (_dcCull && !drawCell._webglRendered && this._lmCellCulled(drawCell, _dcSt)) {
                        /* counted as drawn when draw() would have counted it (its removal still fades) */
                        if (drawCell.invisible !== true && !(LM.hideSmallBots && drawCell.size <= 36)) drawCell.redrawed++;
                        continue;
                    }
                    /* EXPANDING LAND — deform Canvas2D cell position (jelly ON = no-op) */
                    /* PixiJS ordered mode: what this cell draws over the cells goes on
                     * the canvas of its place in the PixiJS cell order (_lmPixiSlotOf; null: none) */
                    var _pxSl = _pxSlots ? this._lmPixiSlotOf(drawCell) : null;
                    if (_pxSlots) this._foregroundCtx = _pxSl;
                    if (_pxInk) _pxInk.inkClip = !drawCell._webglRendered &&
                        (drawCell.x < _dcSt.minX || drawCell.x > _dcSt.maxX || drawCell.y < _dcSt.minY || drawCell.y > _dcSt.maxY);
                    this.drawLegendWorldDeformedCanvasCell(
                        drawCell,
                        _pxSl && !drawCell._webglRendered ? _pxSl :
                        /* A cell whose body the GL batch left out (outside the view) but whose FB
                         * badge, effect, teammate indicator or chat bubble canUseWebGLScene
                         * checked: what reaches the screen of it (marks, labels) lies above the GL
                         * cells drawn before it, as in Canvas2D, so it goes on the overlay (on
                         * this.ctx it was under them). */
                        _lmFgOn && !drawCell._webglRendered && this._lmLabelsOnFg(drawCell) ? _lmFxCtx : this.ctx
                    );
                    if (_pxInk) _pxInk.inkClip = false;
                    if (
                        drawRender.LMB &&
                        this.pointInCircle(
                            LM.cursorX,
                            LM.cursorY,
                            drawCell.x,
                            drawCell.y,
                            drawCell.size
                        )
                    ) {
                        LM.selected =
                            drawCell.id;
                    }
                }
            } finally {
                if (_pxInk) _pxInk.inkClip = false;
                if (_pxSlots) this._foregroundCtx = _pxFg0;
            }
        },
        /* renderFrame's phase over the cells: cursor and merge overlays, HUD helpers, spawn burst, death
         * particles, rings and pings, on _lmFxCtx (_pxO: the PixiJS layer over the cells, null: none). */
        _lmFrameOverCells(_lmFxCtx, _pxO) {
            /* PixiJS: from here on what goes over the cells is drawn in the PixiJS
             * layer over them (_pxO), the spawn burst too (its flash: a radial gradient of the soft disc) */
            var _lmFxReal = _lmFxCtx;
            if (_pxO) _lmFxCtx = _pxO;
            /*
             * Cursor and merge overlays remain above cells.
             *
             * Opponent rings and opponent bubbles were already rendered
             * underneath cells and viruses by drawHelpers().
             */
            /* The main canvas is below the WebGL canvas: in WebGL frames the above-cell
             * effects go on the overlay prepared before the cell pass (_lmFxCtx). */
            this.drawPostCellOverlays(_lmFxCtx);
            /* HUD helpers (LMexpress/modules/hudhelpers.js): the movement arrow on the same
             * context, the merge sound and the edge arrows; returns at once while all are off */
            if (window.LMHudHelpers) window.LMHudHelpers.frame(this, _lmFxCtx, LM);
            /* Expanding Land / Legend Mod: spawn burst effect(s) (drawn above cells) */
            if ((this._spawnEffects && this._spawnEffects.hasActive()) || (this._spawnEffect && this._spawnEffect.active)) {
                this.drawSpawnEffect(_pxO || _lmFxReal);
            }
            /* ── Death particle burst rendering ──
             * Dead ones are pruned first, in one stable pass, so a draw that throws neither
             * duplicates particles nor leaves the list at its old length (PX-64); then the
             * live ones are drawn, each in its own save/restore. */
            if (_deathParticles.length > 0) {
                var _dpNow = Date.now();
                var _dpAlive = 0;
                var _dpCtx = _lmFxCtx;
                var _pi = 0;
                for (_pi = 0; _pi < _deathParticles.length; _pi++) {
                    var _p = _deathParticles[_pi];
                    /* born: set on every particle of _deathParticles (_spawnDeathBurst); one born
                     * after now (the wall clock set back since) ends too: it stayed on screen until
                     * the clock caught up */
                    var _pAge = _dpNow - ((_p.born) as number);
                    if (!(_pAge >= 0)) continue;
                    /* a virus-pop droplet that has landed becomes its splash ring (#252), in the same entry */
                    if (_pAge >= _p.duration && !(_p.drop && _virusPopSplash(_p, _dpNow))) continue;
                    _deathParticles[_dpAlive++] = _p;
                }
                _deathParticles.length = _dpAlive;
                for (_pi = 0; _pi < _dpAlive; _pi++) {
                    var _dp = _deathParticles[_pi];
                    var _dpAge = _dpNow - ((_dp.born) as number);
                    /* Normalised progress 0→1 */
                    var _dpT = _dpAge / _dp.duration;
                    /* Quadratic ease-out position: fast start, slow end */
                    var _dpPosT = 1 - (1 - _dpT) * (1 - _dpT);
                    /* World position = start + velocity * posT * (duration/1000) */
                    var _dpX = _dp.x + _dp.vx * _dpPosT * (_dp.duration / 1000);
                    var _dpY = _dp.y + _dp.vy * _dpPosT * (_dp.duration / 1000);
                    /* Fade out: full alpha for first 30%, then linear fade */
                    var _dpAlpha = _dpT < 0.3 ? 1.0 : 1.0 - (_dpT - 0.3) / 0.7;
                    /* Shrink near end */
                    var _dpScale = 1.0 - _dpT * 0.4;
                    var _dpR = _dp.r * _dpScale;
                    /* floor dust (#252): faint, a pale puff that widens as it fades */
                    if (_dp.dust) { _dpAlpha *= 0.28; _dpR = _dp.r * (0.7 + 0.9 * _dpT); }
                    _dpCtx.save();
                    try {
                        _dpCtx.globalAlpha *= _dpAlpha;
                        var _dpNative = _dpCtx as LmPixiCtx2D;
                        if (_dp.ring) _drawVirusPopRing(_dpCtx, _dpX, _dpY, _dp, _dpT);
                        else if (!(!_dp.dust && _pxO && typeof _dpNative._lmDeathParticle3d === 'function' &&
                            _dpNative._lmDeathParticle3d(_dpX, _dpY, _dpR, _dp.color))) {
                            var _blob = _getParticleBlob(_dp.color);
                            _dpCtx.drawImage(_blob, _dpX - _dpR, _dpY - _dpR, _dpR * 2, _dpR * 2);
                        }
                    } finally {
                        _dpCtx.restore();
                    }
                }
            }
            var _tMini =
                performance.now();
            var _lmScRings = window._lmScope ? window._lmScope.b('rings/HUD pass') : -1;
            /* (PixiJS: its FB arrow and bubble fallbacks in the layer over the cells) */
            if (_pxO) {
                var _pxFg = this._foregroundCtx;
                this._foregroundCtx = _pxO;
                try { this.drawMiscRings(); } finally { this._foregroundCtx = _pxFg; }
            }
            else this.drawMiscRings();
            /*
             * IMPORTANT:
             *
             * DO NOT rebuild LM.quadtree here.
             *
             * Jelly physics is already completely resolved BEFORE the
             * cell draw pass:
             *
             *      updateNumPoints()
             *          ↓
             *      LM.updateQuadtree()
             *          ↓
             *      movePoints()
             *          ↓
             *      cell.draw()
             *
             *
             * The old rebuild at this position generated geometry that
             * could only be consumed on the NEXT animation frame.
             *
             * That made jelly collision one frame stale and meant the
             * individual cells were not reacting to the same perimeter
             * state.
             */
            /* over every cell: on the overlay in a GPU frame (or in the PixiJS layer) */
            this.drawRings(_lmFxCtx);
            this.drawRMB();
            if (LM._lmPings && LM._lmPings.length) this.drawLmPings(_lmFxCtx);
            if (_lmScRings >= 0 && window._lmScope) window._lmScope.e(_lmScRings);
            try { if (window.clientProfiler) window.clientProfiler.recordMinimap(performance.now() - _tMini); } catch (e) { }
        },
        /* renderFrame's debug phase: the viewports over the cells (the debug button). */
        _lmFrameDebug(this: DrawRender2D, unifiedWebGLWorldOK) {
            /* debug: no setting of the schema, the top bar debug button (app-chat-upload.js) sets it.
             * Over the cells, last, as Canvas2D draws them on #canvas: PixiJS's layer over the
             * cells (4), after what the frame put there */
            if (((defaultmapsettings) as LmSettingsValues & { debug?: boolean }).debug) {
                if (!(this._lmPixi && unifiedWebGLWorldOK && this._lmPixiWith(4, 'drawViewPorts', null))) this.drawViewPorts(this.ctx);
            }
        }
    });
    window._lmCore_render_frame = true;
})();
