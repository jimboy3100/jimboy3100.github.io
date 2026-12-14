const fs=require('node:fs'),ts=require('typescript');
let s=fs.readFileSync('developers/tests/glbatch.ts','utf8').replace(/\r\n/g,'\n');
const R=(a,b)=>{if(!s.includes(a))throw Error('Missing '+a.slice(0,100));s=s.replace(a,b);};
R("'_EAT_PULSE_MAGNITUDE', '_lmRenderBackend'];","'_EAT_PULSE_MAGNITUDE', '_lmRenderBackend', 'LM3D_SPIN', 'LM3D_GAP'];");
const marker='                /* slot: the largest cell (nothing after it) and a cell whose centre a later cell covers */';
R(marker,`                // Isolated #252 visual probe using this fixture's actual PixiJS renderer and cell packers.
                if (cfg.kind === 'agent7') {
                    // Same native texture-array skin fixture as pixiCompare (no network or decoder).
                    if (cfg.skins) {
                        var sg = R._lmSkinGl(), sk = skinCanvas(0), key = 'https://skins.test/agent7.png';
                        sg.bindTexture(sg.TEXTURE_2D_ARRAY, R.glSkinArray);
                        sg.texSubImage3D(sg.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 512, 512, 1, sg.RGBA, sg.UNSIGNED_BYTE, sk);
                        sg.bindTexture(sg.TEXTURE_2D_ARRAY, null);
                        R.glSkinMap[key] = 0;
                        env.application.customSkinsCache[key] = sk;
                        env.application.customSkinsMap['Membrane'] = key;
                        if (R._lmRawGlArrayNoMips) { R._lmRawGlArrayNoMips(sg, R.glSkinArray); R.glSkinMipLevels = 1; }
                        P.renderer.resetState();
                    }
                    var ordered = !!cfg.map.transparentCells;
                    var once = function () {
                        R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                        R._jellyFrameId = (R._jellyFrameId || 0) + 1;
                        R._lmPixiFrameStart();
                        // Deterministic material orientation, including a back-facing nick.
                        env.LM.cells.forEach(function (c, ci) {
                            var qy = ci === 0 ? 1 : ci === 1 ? 0.18 : 0;
                            c._lm3d = { id:c.id, f:R._jellyFrameId, b:1, t:Date.now(), x:c.x, y:c.y, r:c.size,
                                rev:0, vnr:0, ep:0, qx:0, qy:qy, qz:0, qw:Math.sqrt(1-qy*qy), s:false, jr:0, jf:-1, np:false };
                        });
                        R._lmPxOrd = ordered;
                        var ok = R.drawPixiCellScene(env.LM.cells);
                        R._lmPxOrd = false;
                        var shown = presentFrame(R, P);
                        return ok && shown;
                    };
                    var good = false, s3 = null;
                    for (var warm=0; warm<50; warm++) {
                        good = once();
                        s3 = R.lm3dState();
                        if (good && s3.on) break;
                        await new Promise(function (r) { setTimeout(r, 25); });
                    }
                    if (!good || !s3 || !s3.on) return {why:'3D not active', state:s3, good:good, glError:gl2.getError()};
                    var samples = [];
                    for (var it=0; it<24; it++) {
                        var t0 = performance.now();
                        good = once() && good;
                        gl2.finish();
                        samples.push(performance.now()-t0);
                    }
                    var px = new Uint8Array(W*H*4);
                    gl2.readPixels(0,0,W,H,gl2.RGBA,gl2.UNSIGNED_BYTE,px);
                    var ink=0;
                    for(var ii=3;ii<px.length;ii+=4) if(px[ii]) ink++;
                    var state=R.lm3dState(), glError=gl2.getError();
                    var bodyCount=env.LM.cells.filter(function(c){return c._webglRendered;}).length;
                    var answer={good:good,state:state,glError:glError,ink:ink,bodyCount:bodyCount,samples:samples,pngPixi:png(px)};
                    try {P.renderer.destroy();} catch(e) {}
                    return answer;
                }
`+marker);
const needle='        if (PIXI) {\n            if (args.includes(\'--jelly-mask-gate\')) {';
R(needle,`        if (PIXI && args.includes('--agent7-visual')) {
            const out = opt('--dump', null);
            if (!out) throw Error('agent7 visual output required');
            fs.mkdirSync(out,{recursive:true});
            const shape=(id,x,y,r,nick,color,phase,dent)=>{const pts=[];let max=0;for(let i=0;i<48;i++){const a=i*Math.PI*2/48, rr=r*(1+0.14*Math.sin(3*a+phase)+0.06*Math.cos(5*a-phase)-dent*Math.pow(Math.max(0,Math.cos(a-phase)),10));pts.push(x+rr*Math.cos(a),y+rr*Math.sin(a));max=Math.max(max,rr);}return{id,x,y,size:r,maxPointRad:max,pts,nick,color,isVirus:false};};
            const sc=[shape(10,-155,-30,155,'Back label','#d36a51',0.4,0.12),shape(11,70,0,205,'Membrane','#2da0d3',1.8,0.33),shape(12,245,65,125,'Front','#7cd165',3.3,0.12)].sort((a,b)=>a.size-b.size);
            // Stable display order. First listed cell is the back-facing orientation fixture.
            for(const transparent of [false,true]) {
                const cfg={kind:'agent7',scale:1.55,jelly:true,labels:true,skins:true,map:{graphics3d:true,transparentCells:transparent,showCellShadows:false,showMass:true,noNames:false,autoHideNames:false,autoHideMass:false,customSkins:true,vanillaSkins:false,cellPhysicsMode:'jelly',cellContours:false,mbRingsP1:false,mbRingsP2:false},settings:{cellsAlpha:0.6},dump:true};
                for(const variant of ['old','new']) {
                    const res=await evaluate('__glb.pixiOrdCompare(__glb'+(variant==='old'?'Old':'New')+', __glbDefaults, '+JSON.stringify(cfg)+', '+JSON.stringify(sc)+')');
                    const name='agent7-'+(transparent?'ordered':'opaque')+'-'+variant;
                    if(res.pngPixi){fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(res.pngPixi.split(',')[1],'base64'));delete res.pngPixi;}
                    console.log(name+' '+JSON.stringify(res));
                    if(res.why||!res.good||!res.state?.on||res.glError||!res.ink) throw Error(name+' failed');
                }
            }
            return done(0);
        }
`+needle);
const out=ts.transpileModule(s,{fileName:'agent7-visual.ts',compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,strict:true}}).outputText;
fs.writeFileSync('developers/tests/.agent7-visual.js',out);console.log('Prepared isolated browser probe');
