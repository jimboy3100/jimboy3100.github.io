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
// Optional projected scene, native packers, fixture-owned copies only.
if(process.argv.includes('--projection')) {
 R('                    var ordered = !!cfg.map.transparentCells;',`                    var ordered = !!cfg.map.transparentCells;
                    var p=R._lmWorldProjection(cfg.pitch*Math.PI/180), canonical=JSON.stringify(scene);
                    if(!p) return {why:'missing projection'};
                    var byId=new Map(scene.map(s=>[s.id,s])), foodOk=false, so={},dd={};
                    var food0=[{x:-415,y:185,size:10,color:'#f02bce'},{x:390,y:-230,size:8,color:'#ffca24'},{x:-360,y:-230,size:8,color:'#50e8ff'}];
                    var projectScene=function(){
                        var c=R._lmPixiCtxFor(1),y0=p.projectY(-345,0),y1=p.projectY(345,0);
                        if(!c)throw Error('map context unavailable');
                        c.save();try{
                        c.fillStyle='#172330';c.fillRect(-600,y0,1200,y1-y0);
                        c.strokeStyle='#263c4b';c.lineWidth=1;c.beginPath();
                        for(var x=-600;x<=600;x+=75){c.moveTo(x,y0);c.lineTo(x,y1)}
                        for(var y=-300;y<=300;y+=75){var yy=p.projectY(y,0);c.moveTo(-600,yy);c.lineTo(600,yy)}c.stroke();
                        R._lmArena3dReady=()=>true;R._lmArena3dBorder(c,-600,-345,600,345,'#5279ab',20,false,p);
                        var path=function(d,k){c.beginPath();for(var j=0;j<48;j++){var a=j*Math.PI/24,x=d.x+d.rx*k*Math.cos(a),y=d.y+d.ry*k*Math.sin(a);if(j)c.lineTo(x,y);else c.moveTo(x,y)}c.closePath()};
                        env.LM.cells.forEach(v=>{var s=byId.get(v.id),d=p.groundDisc(s.x+s.size*.21,s.y+s.size*.29,s.size*.87,dd);
                            for(var i=0;i<4;i++){c.fillStyle='rgba(0,0,0,0.12)';path(d,1.15-i*.14);c.fill()}
                            var q=p.sphere(s.x,s.y,s.size,so);v.x=q.x;v.y=q.y;v.points=[];
                            for(var i=0;i<s.pts.length;i+=2)v.points.push({x:s.pts[i],y:s.pts[i+1]+q.y-s.y});
                        });c.strokeStyle='#e49bd8';path(p.groundDisc(-415,185,24,dd),1);c.stroke();
                        }finally{c.restore()}
                        foodOk=R.drawPixiFood(food0.map((f,i)=>{var q=p.sphere(f.x,f.y,f.size,so);return {...f,id:1000+i,isFood:true,invisible:false,x:q.x,y:q.y}}));
                    };
                    var sample=function(px,x,y,z){var q=p.project(x,y,z,{}),i=((H-1-Math.floor(q.y))*W+Math.floor(q.x))*4;return Array.from(px.subarray(i,i+4))};
 `);
 R('                        // Deterministic material orientation, including a back-facing nick.','                        projectScene();\n                        // Deterministic material orientation, including a back-facing nick.');
 R('                    var answer={good:good,state:state,glError:glError,ink:ink,bodyCount:bodyCount,samples:samples,pngPixi:png(px)};',`                    var pink=sample(px,-280,-55,90),blue=sample(px,30,-40,125),green=sample(px,0,230,48),food=sample(px,-415,185,10);
                    var geo=canonical===JSON.stringify(scene)&&pink[0]>pink[1]+15&&blue[2]>blue[0]+15&&green[1]>green[0]+10&&food[0]>food[1]+15&&food[2]>food[1]+15;
                    var answer={good:good&&foodOk&&geo&&bodyCount===5&&state.food===true,state:state,glError:glError,ink:ink,bodyCount:bodyCount,foodOk,geo,probes:{pink,blue,green,food},pitch:cfg.pitch,samples:samples,pngPixi:png(px)};`);
 R("shape(10,-155,-30,155,'Back label','#d36a51',0.4,0.12),shape(11,70,0,205,'Membrane','#2da0d3',1.8,0.33),shape(12,245,65,125,'Front','#7cd165',3.3,0.12)","shape(10,-280,-55,90,'','#d96a86',.4,.02),shape(11,30,-40,125,'','#2da0e3',1.8,.02),shape(12,270,80,85,'Membrane','#7cd165',3.3,.02),Object.assign(shape(13,0,230,48,'','#29b85b',0,0),{isVirus:true}),Object.assign(shape(14,-150,180,24,'','#e4a33a',0,0),{ejected:true})");
 R('for(const transparent of [false,true]) {','for(const pitch of [0,30,50]) for(const jelly of [false,true]) {const transparent=false;');
 R('scale:1.55,jelly:true,labels:true,skins:true','scale:1.25,pitch,jelly,labels:false,skins:true');
 R('showMass:true,noNames:false','showMass:false,noNames:true');
 R("cellPhysicsMode:'jelly',cellContours:false","cellPhysicsMode:jelly?'jelly':'classic',virusSpikes:true,virusGlow:false,rainbowFood:true,cellContours:false");
 R('settings:{cellsAlpha:0.6}',"settings:{cellsAlpha:0.6,foodSize:0,virusSpikesSize:12,virusSpikesRatio:.3,virusColor:'#29b85b',mVirusColor:'#29b85b',virusStrokeColor:'#326a25',mVirusStrokeColor:'#326a25',virusStrokeSize:2}");
 R("for(const variant of ['old','new']) {","for(const variant of ['new']) {");
 R("const name='agent7-'+(transparent?'ordered':'opaque')+'-'+variant;","const name='projection-'+pitch+'-'+(jelly?'jelly':'circle');");
 R('warm<50','warm<200');
}
// Native physical depth experiment: only opaque circular ordinary cells, no live activation.
if(process.argv.includes('--native-depth') || process.argv.includes('--native-wall-depth') || process.argv.includes('--native-perimeter-depth') || process.argv.includes('--native-virus-depth') || process.argv.includes('--native-jelly-depth') || process.argv.includes('--native-food-depth') || process.argv.includes('--native-removed-depth')) {
 const removedMode=process.argv.includes('--native-removed-depth'), foodMode=process.argv.includes('--native-food-depth'), jellyMode=process.argv.includes('--native-jelly-depth'), liquidMode=jellyMode&&process.argv.includes('--liquid'), virusMode=process.argv.includes('--native-virus-depth')||(jellyMode&&process.argv.includes('--jelly-virus')), virusLod=process.argv.includes('--virus-mid')?'mid':process.argv.includes('--virus-low')?'low':process.argv.includes('--virus-off')?'off':process.argv.includes('--virus-rim')?'rim':'full', perimeter=process.argv.includes('--native-perimeter-depth'), wallMode=removedMode||foodMode||jellyMode||virusMode||perimeter||process.argv.includes('--native-wall-depth');
 const coneSource=fs.readFileSync('developers/audit/legend-3d/agent2-virus-cones.ts','utf8');
 const oracle=virusMode?ts.transpileModule(coneSource.slice(coneSource.indexOf('type Cone ='),coneSource.indexOf('export function verifyVirusCones')),{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText:'';
 R('                    var ordered = !!cfg.map.transparentCells;',`                    var ordered = !!cfg.map.transparentCells;
                    var projection=R._lmWorldProjection(cfg.pitch*Math.PI/180), physicalShader=null;
                    if(!projection)return {why:'missing projection'};
                    ${oracle}
                    var canonical=JSON.stringify(scene), spheres=scene.map(s=>({id:s.id,red:s.color==='#e52c35',ejected:!!s.ejected,virus:!!s.isVirus,q:projection.sphere(s.x,s.y,s.size,{})}));
                    var physicalBuf=null, bodyMesh=null, packedOK=false;
                    // Current painter geometry, not stale pre-eat radius/position. Three shrink/fade samples.
                    var fadePhase=[.15,.5,.85],fadeStage=0,fadeView=1,fadeShader=null,fadeRestore=[],fadePacked=false;
                    var fadeBodies=cfg.removed?fadePhase.map(t=>[[-140,-40,72,-72,-58],[25,24,52,58,40],[165,100,45,145,82]].map((v,i)=>{var r=v[2]*(1-.7*t),x=v[0]+(v[3]-v[0])*t,y=v[1]+(v[4]-v[1])*t;return {id:2000+i,q:projection.sphere(x,y,r,{}),alpha:1-t,color:['#e9b92f','#e15fe8','#48d8d2'][i]};})):[];
                    var foodMesh=null,foodShader=null,foodParent=null,foodIndex=0,foodState=null,foodBase=null,foodPacked=false;
                    var pellets=cfg.food?[[-50,-60,11],[150,65,11],[150,100,10],[-140,76,10],[100,55,9],[107,57,9],[0,0,10],[177,55,11]].map((v,i)=>({id:1000+i,food:true,q:projection.sphere(v[0],v[1],v[2],{})})):[];
                    spheres.push(...pellets);
                    if(cfg.jelly) spheres.forEach(a=>{var s=scene.find(v=>v.id===a.id),q=a.q;a.cx=q.x+(cfg.liquid&&!a.virus?.12*q.radius*.4:0);a.cy=q.y+(cfg.liquid&&!a.virus?-.1*q.radius*.4:0);a.rim=[];for(var i=0;i<s.pts.length;i+=2)a.rim.push([s.pts[i],s.pts[i+1]+q.y-s.y]);});
                    var fan=(x,y,a)=>{
                        if(Math.hypot(x-a.q.x,y-a.q.y)>a.q.radius*1.4)return {depth:-Infinity,edge:Infinity};
                        var edge=Infinity,rho=-1,ux=x-a.cx,uy=y-a.cy;
                        for(var i=0;i<a.rim.length;i++){var p=a.rim[i],q=a.rim[(i+1)%a.rim.length],ax=p[0]-a.cx,ay=p[1]-a.cy,bx=q[0]-a.cx,by=q[1]-a.cy,det=ax*by-ay*bx;
                            if(Math.abs(det)>1e-8){var u=(ux*by-uy*bx)/det,v=(ax*uy-ay*ux)/det;if(u>=-1e-9&&v>=-1e-9&&u+v<=1+1e-9)rho=Math.max(rho,a.rhos?u*a.rhos[i]+v*a.rhos[(i+1)%a.rim.length]:u+v);}
                            var dx=q[0]-p[0],dy=q[1]-p[1],t=Math.max(0,Math.min(1,((x-p[0])*dx+(y-p[1])*dy)/(dx*dx+dy*dy)));edge=Math.min(edge,Math.hypot(x-p[0]-t*dx,y-p[1]-t*dy));
                        }
                        var cap=Math.sqrt(Math.max(0,1-rho*rho)),front=cap,hit=false;
                        if(rho>=0&&a.model){var len=Math.hypot(ux,uy),t=nearestDepth(a.model,len>1e-9?ux*rho/len:0,len>1e-9?uy*rho/len:0,false);if(t<9){hit=true;front=cap*(1-a.detail)+(2-t)*a.detail;}}
                        return {depth:rho<0?-Infinity:a.q.depth+a.q.radius*front,capDepth:rho<0?-Infinity:a.q.depth+a.q.radius*cap,hit,edge};
                    };
                    var smooth=(a,b,x)=>{var t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
                    if(cfg.virus) spheres.forEach(a=>{if(a.virus){
                        a.detail=cfg.virusLod==='off'?0:smooth(16,32,a.q.radius*cfg.scale)*smooth(.65,1.8,18*cfg.scale);
                        if(a.detail>.001)a.model=makeModel(18/a.q.radius,Math.floor((a.q.radius-2)*.22),a.q.radius*cfg.scale);
                    }});
                    var exactDepth=(x,y,a)=>{
                        var d=projection.sphereDepth(x,y,a.q);
                        if(!a.model)return d;
                        var t=nearestDepth(a.model,(x-a.q.x)/a.q.radius,(y-a.q.y)/a.q.radius,false);
                        if(t>=9&&a.detail>=.999)return -Infinity;
                        if(!Number.isFinite(d))return -Infinity;
                        return d*(1-a.detail)+(a.q.depth+(t<9?2-t:0)*a.q.radius)*a.detail;
                    };
                    var rimStable=(x,y,a)=>{
                        var dx=x-a.q.x,dy=y-a.q.y,rr=Math.hypot(dx,dy),delta=1.5/cfg.scale;
                        if(!a.model||rr<a.model.base*a.q.radius-delta||rr>a.q.radius+delta)return true;
                        var hit=Number.isFinite(exactDepth(x,y,a)),ux=rr?dx/rr:1,uy=rr?dy/rr:0;
                        for(var i=0;i<8;i++){var ang=i*Math.PI/4,cs=Math.cos(ang),sn=Math.sin(ang);
                            if(Number.isFinite(exactDepth(x+delta*(ux*cs-uy*sn),y+delta*(uy*cs+ux*sn),a))!==hit)return false;
                        }
                        return true;
                    };
                    var walls=cfg.walls&&!cfg.perimeter?[[-155,70,155,100,0,cfg.removed?12:115],[-155,-120,155,-90,0,65]]:[], wallMesh=null, wallBuf=null, wallGeom=null, wallShader=null;
                    // Independent ray oracle: slice the regular polygon annulus at x,
                    // then intersect each remaining vertical slab, not GPU triangles.
                    var slices=new Map(), n=cfg.round?Math.ceil(Math.PI*Math.sqrt(168*cfg.scale)):4;
                    n=Math.min(128,Math.max(cfg.round?32:4,n));
                    var polygon=rad=>Array.from({length:n},(_,i)=>cfg.round?[rad*Math.cos(i*2*Math.PI/n),rad*Math.sin(i*2*Math.PI/n)]:[i===0||i===3?-rad:rad,i<2?-rad:rad]);
                    var outer=polygon(168),inner=polygon(150);
                    var slice=(poly,x)=>{var lo=Infinity,hi=-Infinity;for(var i=0;i<poly.length;i++){
                        var a=poly[i],b=poly[(i+1)%poly.length];
                        if(x<Math.min(a[0],b[0])||x>Math.max(a[0],b[0]))continue;
                        if(a[0]===b[0]){lo=Math.min(lo,a[1],b[1]);hi=Math.max(hi,a[1],b[1]);}
                        else{var y=a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);lo=Math.min(lo,y);hi=Math.max(hi,y);}
                    }return lo<=hi?[lo,hi]:null;};
                    var wallRay=(x,y)=>{
                        if(!cfg.perimeter)return Math.max(-Infinity,...walls.map(b=>projection.boxDepth(x,y,...b)));
                        var a=slices.get(x);
                        if(!a){var o=slice(outer,x),i=slice(inner,x);a=!o?[]:!i?[o]:[[o[0],i[0]],[i[1],o[1]]];slices.set(x,a);}
                        return Math.max(-Infinity,...a.map(b=>projection.boxDepth(x,y,x,b[0],x,b[1],0,27)));
                    };
                    var verts=[], lo=Infinity,hi=-Infinity;
                    spheres.concat(...fadeBodies).forEach(a=>{lo=Math.min(lo,a.q.depth-a.q.radius);hi=Math.max(hi,a.q.depth+a.q.radius)});
                    var addWall=a=>{for(var i=0;i<a.length;i+=4){lo=Math.min(lo,a[i+2]);hi=Math.max(hi,a[i+2]);}verts.push(...a)};
                    walls.forEach(b=>addWall(projection.boxTriangles(...b)));
                    if(cfg.perimeter)addWall(projection.arenaTriangles(-140,-140,140,140,10,18,27,cfg.round));
                    if(cfg.walls&&!verts.length)return {why:'missing perimeter geometry'};
                    var invSpan=projection.depthInvSpan(lo,hi);
                    if(!(invSpan>0))return {why:'invalid shared depth span'};
                    env.LM.cells.forEach(c=>{var a=spheres.find(s=>s.id===c.id);c.x=a.q.x;c.y=a.q.y;if(cfg.jelly){c.points=a.rim.map(p=>({x:p[0],y:p[1]}));if(cfg.liquid)c._lmLq={cell:c,mx:.12,my:-.1,mp:.3};}});
                    if(cfg.reverse)env.LM.cells.reverse();
                    var useDepth=function(){
                       bodyMesh=cfg.jelly?P.jellyFill.mesh:P.cells;
                       if(!R.lm3dState().on || !bodyMesh.visible)return;
                       if(cfg.jelly){
                           var X=window.PIXI, batch=P.jellyFill, count=R._glJellyVertexCount, data=new Float32Array(count*2), jv=R.glJellyVertexData, stride=R.glJellyStride;
                           packedOK=env.LM.cells.every(c=>{var a=spheres.find(s=>s.id===c.id),i=c._lmJellyI,start=R.glJellyDrawStarts[i],n=R.glJellyDrawCounts[i];if(n!==a.rim.length||Math.abs(jv[start*stride]-a.cx)>.001||Math.abs(jv[start*stride+1]-a.cy)>.001)return false;if(a.virus){var ori=batch.ori.data;a.rhos=[];for(var k=0;k<n;k++){var vi=start+1+k,rho=-ori[vi*4+3]-1,xx=jv[vi*stride],yy=jv[vi*stride+1];var original=scene.find(s=>s.id===a.id);if(!Number.isFinite(rho)||rho<0||rho>1.00001||Math.abs(xx-(a.cx+(original.pts[k*2]-original.x)*rho))>.001||Math.abs(yy-(a.cy+(original.pts[k*2+1]-original.y)*rho))>.001)return false;a.rhos.push(rho);a.rim[k]=[xx,yy];}}for(var v=start;v<=start+n;v++){data[v*2]=a.q.depth;data[v*2+1]=a.q.radius;}return true;});
                           if(!physicalShader){var G=R._lmGlslJelly(true,true),base=bodyMesh.shader;physicalBuf=new X.Buffer({data,usage:X.BufferUsage.VERTEX|X.BufferUsage.COPY_DST});batch.geom.addAttribute('a_physicalBody',{buffer:physicalBuf,format:'float32x2',stride:8,offset:0});var group=new X.UniformGroup({u_physicalJellyInvSpan:{value:invSpan,type:'f32'}});physicalShader=new X.Shader({glProgram:new X.GlProgram({vertex:G.fillVs,fragment:G.fillFs,name:'lm-jelly-physical-witness'}),resources:{lmJelly:P.jellyU,u_skinArray:base.resources['u_skinArray'],u_skinArray2:base.resources['u_skinArray2'],lmPhysical:group}});}else physicalBuf.data=data;
                       }else if(!physicalShader){
                           var X=window.PIXI,G=R._lmGlslCell(true,true),base=P.cells.shader;
                           var group=new X.UniformGroup({u_physicalDepth:{value:new Float32Array([projection.sp/projection.cp,1/projection.cp,invSpan]),type:'vec3<f32>'}});
                           physicalShader=new X.Shader({glProgram:new X.GlProgram({vertex:G.vs,fragment:G.fs,name:'lm-cell-physical-witness'}),resources:{lmCell:P.cellU,lmPass:base.resources['lmPass'],u_skinArray:base.resources['u_skinArray'],u_skinArray2:base.resources['u_skinArray2'],lmPhysical:group}});
                       }
                       bodyMesh.shader=physicalShader;
                       if(verts.length && !wallMesh){
                           var X=window.PIXI,G=R._lmGlslPhysicalWall();
                           wallBuf=new X.Buffer({data:new Float32Array(verts),usage:X.BufferUsage.VERTEX});
                           wallGeom=new X.Geometry({attributes:{a_physicalPos:{buffer:wallBuf,format:'float32x4',stride:16,offset:0}},topology:'triangle-list'});
                           var group=new X.UniformGroup({u_physicalWallView:{value:new Float32Array([2*cfg.scale/W,2*cfg.scale/H,invSpan]),type:'vec3<f32>'},u_physicalWallColor:{value:new Float32Array([.15,.28,.90]),type:'vec3<f32>'}});
                           wallShader=new X.Shader({glProgram:new X.GlProgram({vertex:G.vs,fragment:G.fs,name:'lm-physical-wall-witness'}),resources:{lmWall:group}});
                           wallMesh=new X.Mesh({geometry:wallGeom,shader:wallShader});wallMesh.blendMode='normal-npm';
                           var st=X.State.for2d();st.depthTest=true;st.depthMask=true;wallMesh.state=st;
                           var parent=bodyMesh.parent;
                           parent.addChildAt(wallMesh,cfg.reverse?parent.getChildIndex(bodyMesh):parent.getChildIndex(bodyMesh)+1);
                       }
                       if(cfg.food){
                           var fs=pellets.map(a=>({id:a.id,x:a.q.x,y:a.q.y,size:a.q.radius,color:'#f02bce',isFood:true,invisible:false}));
                           if(cfg.reverse)fs.reverse();
                           if(!R.drawPixiFood(fs))return;
                           var F=P.food[P.foodK],X=window.PIXI;
                           foodPacked=F.S.n===pellets.length&&F.geom.instanceCount===pellets.length&&fs.every((a,i)=>Math.abs(F.S.data[i*7]-a.x)<.001&&Math.abs(F.S.data[i*7+1]-a.y)<.001&&Math.abs(F.S.data[i*7+2]-a.size)<.001);
                           if(!foodShader){var G=R._lmGlslFood(true,true);foodMesh=F.mesh;foodParent=foodMesh.parent;foodIndex=foodParent.getChildIndex(foodMesh);foodState=foodMesh.state;foodBase=foodMesh.shader;
                               var group=new X.UniformGroup({u_physicalDepth:{value:new Float32Array([projection.sp/projection.cp,1/projection.cp,invSpan]),type:'vec3<f32>'}});
                               foodShader=new X.Shader({glProgram:new X.GlProgram({vertex:G.vs,fragment:G.fs,name:'lm-food-physical-witness'}),resources:{lmFood:P.foodU,lmPhysical:group}});
                               var st=X.State.for2d();st.depthTest=true;st.depthMask=true;foodMesh.state=st;var parent=bodyMesh.parent;
                               parent.addChildAt(foodMesh,cfg.reverse?parent.getChildIndex(wallMesh||bodyMesh):parent.getChildIndex(wallMesh||bodyMesh)+1);
                           }
                           foodMesh.shader=foodShader;
                       }
                       if(cfg.removed&&fadeView){
                           var fs=fadeBodies[fadeStage], X=window.PIXI;
                           var cells=fs.map(a=>({id:a.id,x:a.q.x,y:a.q.y,size:a.q.radius,startSize:a.q.radius,targetSize:0,removed:true,nick:'',targetNick:'',color:a.color,mass:0,isVirus:false,isFood:false,isEjected:false,isPlayerCell:false,isPlayerCellMulti:false,lmPaintNormalSkinKey:()=>null,lmTeamNickHidden:()=>false,isInView:()=>true}));
                           env.LM.showCustomSkins=false;var ctx=R._lmPixiRemovedCtx(cells);if(!ctx)throw Error('removed preflight rejected '+JSON.stringify({fxOk:P.fxOk,ink:P.ink,identity:!!R._lmPixiIdentityCtx(3),active:R._lmPixiActive(),state:R.lm3dState(),settings:env.defaultmapsettings.customSkins}));
                           for(var i=0;i<cells.length;i++){var c=cells[i];ctx.save();ctx.globalAlpha=fs[i].alpha;if(!ctx._lmRemovedBody(c.x,c.y,c.size,c.color,false,c))throw Error('removed body veto');ctx.restore();}
                           ctx._lmRemovedDone();ctx._close();
                           var L=P.fx[3], bs=(L.pools.sdisc||[]).slice(0,L.used.sdisc||0), seen=[];
                           if(!fadeShader){var G=R._lmGlslSoftDisc(true),group=new X.UniformGroup({u_physicalDepth:{value:new Float32Array([projection.sp/projection.cp,1/projection.cp,invSpan]),type:'vec3<f32>'}});fadeShader=new X.Shader({glProgram:new X.GlProgram({vertex:G.vs,fragment:G.fs,name:'lm-removed-physical-witness'}),resources:{lmDisc:P.fxDisc,lmPhysical:group}});}
                           for(var b of bs){if(!b.n||!b.mesh.visible)continue;for(var j=0;j<b.n;j++){var o=j*13,d=b.data;seen.push([d[o],d[o+1],d[o+2],d[o+6],d[o+7],d[o+10],d[o+12]]);}
                               var m=b.mesh;fadeRestore.push({mesh:m,parent:m.parent,index:m.parent.getChildIndex(m),shader:m.shader,state:m.state});var st=X.State.for2d();st.depthTest=true;st.depthMask=false;m.state=st;m.shader=fadeShader;bodyMesh.parent.addChild(m);
                           }
                           fadePacked=seen.length===fs.length&&seen.every((v,i)=>Math.abs(v[0]-fs[i].q.x)<.001&&Math.abs(v[1]-fs[i].q.y)<.001&&Math.abs(v[2]-fs[i].q.radius)<.001&&Math.abs(v[3]-fs[i].alpha)<.00001&&v[4]===0&&v[5]===-5&&v[6]===-1);
                           if(!fadePacked)throw Error('removed body batch mismatch '+JSON.stringify(seen));
                           if(fadeView===2){bodyMesh.visible=false;if(wallMesh)wallMesh.visible=false;}
                       }
                    };
                    var restoreFade=function(){for(var a of fadeRestore){a.mesh.shader=a.shader;a.mesh.state=a.state;a.parent.addChildAt(a.mesh,Math.min(a.index,a.parent.children.length));}fadeRestore.length=0;if(cfg.removed&&fadeView===2){bodyMesh.visible=true;if(wallMesh)wallMesh.visible=true;}};
 `);
 R('                        var shown = presentFrame(R, P);','                        useDepth();\n                        var shown;try{shown=presentFrame(R,P);}finally{restoreFade();}');
 R('                    var answer={good:good,state:state,glError:glError,ink:ink,bodyCount:bodyCount,samples:samples,pngPixi:png(px)};',`                    if(cfg.removed){
                        var capture=function(mode){fadeView=mode;if(!once())throw Error('removed frame not presented');gl2.finish();var b=new Uint8Array(W*H*4);gl2.readPixels(0,0,W,H,gl2.RGBA,gl2.UNSIGNED_BYTE,b);return b;};
                        var base=capture(0),phaseResults=[],hash=2166136261,last=null,fail=0,visible=0,hidden=0,stable=0,composited=0,exterior=0,alphaBad=0;
                        for(fadeStage=0;fadeStage<fadePhase.length;fadeStage++){
                            var isolated=capture(2),combined=capture(1);last=combined;
                            var phase={phase:fadePhase[fadeStage],visible:0,hidden:0,composited:0,stable:0,fail:0,alphaBad:0,exterior:0,maxError:0};
                            for(var y=0;y<H;y++)for(var x=0;x<W;x++){
                                var wx=(x+.5-W/2)/cfg.scale,wy=(H/2-y-.5)/cfg.scale,k=(y*W+x)*4,edge=3/cfg.scale;
                                var fs=fadeBodies[fadeStage],all=spheres.concat(fs);
                                if(all.some(a=>Math.abs(Math.hypot(wx-a.q.x,wy-a.q.y)-a.q.radius)<edge))continue;
                                var wd=wallRay(wx,wy),near=false;
                                if(cfg.walls){for(var dx of [-edge,0,edge])for(var dy of [-edge,0,edge])if(Number.isFinite(wallRay(wx+dx,wy+dy))!==Number.isFinite(wd))near=true;}
                                if(near)continue;
                                var os=Math.max(wd,...spheres.map(a=>exactDepth(wx,wy,a)));
                                var hits=fs.map(a=>({a,d:projection.sphereDepth(wx,wy,a.q)})).filter(a=>Number.isFinite(a.d));
                                // Intersecting translucent surfaces need a separate composition policy.
                                if(hits.length>1)continue;
                                var f=hits[0];if(f&&Number.isFinite(os)&&Math.abs(f.d-os)<1.5)continue;
                                var srcAlpha=isolated[k+3]/255;
                                if(f&&Math.abs(isolated[k+3]-255*f.a.alpha)>2)phase.alphaBad++;
                                if(!f&&isolated[k+3]>2)phase.exterior++;
                                var show=!!f&&f.d>os;
                                if(f){if(show){phase.visible++;if(Number.isFinite(os))phase.composited++;}else phase.hidden++;}
                                var maxErr=0;
                                for(var ch=0;ch<4;ch++){
                                    // WebGL framebuffer is premultiplied; source-over each channel including alpha.
                                    var expected=show?isolated[k+ch]+base[k+ch]*(1-srcAlpha):base[k+ch];
                                    maxErr=Math.max(maxErr,Math.abs(combined[k+ch]-expected));
                                    hash=Math.imul(hash^combined[k+ch],16777619)>>>0;
                                }
                                phase.stable++;phase.maxError=Math.max(phase.maxError,maxErr);if(maxErr>3)phase.fail++;
                            }
                            phaseResults.push(phase);stable+=phase.stable;visible+=phase.visible;hidden+=phase.hidden;composited+=phase.composited;fail+=phase.fail;alphaBad+=phase.alphaBad;exterior+=phase.exterior;
                        }
                        var err=gl2.getError(),result={good:good&&fadePacked&&fail===0&&alphaBad===0&&exterior===0&&phaseResults.every(p=>p.visible>0&&p.hidden>0&&p.composited>0)&&canonical===JSON.stringify(scene),state,glError:err,ink,bodyCount,fadePacked,stable,visible,hidden,composited,fail,alphaBad,exterior,phaseResults,hash,pitch:cfg.pitch,reverse:cfg.reverse,pngPixi:png(last)};
                        if(fadeShader)fadeShader.destroy(true);
                        if(wallMesh){wallMesh.parent.removeChild(wallMesh);wallMesh.destroy();wallShader.destroy(true);wallGeom.destroy();wallBuf.destroy();}
                        if(physicalShader){bodyMesh.shader=P.lm3d.cell;physicalShader.destroy(true);}
                        try{P.renderer.destroy();}catch(e){}
                        return result;
                    }
                    var foodOverlap=0,foodVisible=0,foodBehind=0,ejectOverlap=0,ejectVisible=0;
                    var count=0,bad=0,overlap=0,redWins=0,greenWins=0,wallWins=0,wallOverlap=0,cellOverWall=0,outside=0,hash=2166136261,spikeRays=0,changedWinner=0,rimSolid=0,rimGap=0,rimVisible=0,detailLevel=spheres.find(a=>a.virus)?.detail??0;
                    for(var y=0;y<H;y++)for(var x=0;x<W;x++){
                        var wx=(x+.5-W/2)/cfg.scale,wy=(H/2-y-.5)/cfg.scale;
                        if(!cfg.jelly&&cfg.virusLod==='rim'){
                            if(spheres.some(a=>!rimStable(wx,wy,a)))continue;
                        }else if(!cfg.jelly&&spheres.some(a=>a.model&&Math.hypot(wx-a.q.x,wy-a.q.y)>a.model.base*a.q.radius-3/cfg.scale&&Math.hypot(wx-a.q.x,wy-a.q.y)<a.q.radius+3/cfg.scale))continue;
                        var ds=spheres.map(a=>{if(cfg.jelly){var f=fan(wx,wy,a);return {a,d:f.depth,edge:f.edge,capDepth:f.capDepth,hit:f.hit};}return {a,d:exactDepth(wx,wy,a),edge:Math.abs(Math.hypot(wx-a.q.x,wy-a.q.y)-a.q.radius)};});
                        if(cfg.jelly&&cfg.virus){var v=ds.find(x=>x.a.virus);if(v&&v.hit)spikeRays++;}else if(cfg.virus){var v=ds.find(x=>x.a.virus);if(v&&v.a.model&&Number.isFinite(v.d)){var r=v.a.q.radius,base=v.a.model.base*r,dist=Math.hypot(wx-v.a.q.x,wy-v.a.q.y);if(v.d>v.a.q.depth+Math.sqrt(Math.max(0,base*base-dist*dist))+.1)spikeRays++;}}
                        if(ds.some(a=>a.edge<3/cfg.scale&&!(cfg.virusLod==='rim'&&a.a.model)))continue;
                        var edge=3/cfg.scale, nearEdge=false;
                        if(cfg.walls){
                            var d=wallRay(wx,wy),hit=Number.isFinite(d);
                            for(var dx of [-edge,0,edge])for(var dy of [-edge,0,edge]){
                                if(Number.isFinite(wallRay(wx+dx,wy+dy))!==hit)nearEdge=true;
                            }
                            if(hit)ds.push({a:{wall:true},d});
                        }
                        if(nearEdge)continue;
                        var vr=ds.find(a=>a.a.model),inRim=cfg.virusLod==='rim'&&vr&&Math.hypot(wx-vr.a.q.x,wy-vr.a.q.y)>vr.a.model.base*vr.a.q.radius+1/cfg.scale&&Math.hypot(wx-vr.a.q.x,wy-vr.a.q.y)<vr.a.q.radius;
                        if(inRim){if(Number.isFinite(vr.d))rimSolid++;else rimGap++;}
                        ds=ds.filter(a=>Number.isFinite(a.d)).sort((a,b)=>b.d-a.d);
                        var k=(y*W+x)*4;
                        if(!ds.length){if(px[k+3]>2)outside++;continue;}
                        if(ds.length>1&&ds[0].d-ds[1].d<1.5)continue;
                        if(cfg.virus&&ds.length>1){var alternate=ds.map(v=>({a:v.a,d:v.a.virus?(cfg.jelly?v.capDepth:projection.sphereDepth(wx,wy,v.a.q)):v.d})).sort((a,b)=>b.d-a.d);if(alternate[0].a!==ds[0].a&&alternate[0].d-alternate[1].d>1.5)changedWinner++;}
                        for(var ch=0;ch<4;ch++)hash=Math.imul(hash^px[k+ch],16777619)>>>0;
                        var red=px[k]>Math.max(px[k+1],px[k+2])+12,green=px[k+1]>Math.max(px[k],px[k+2])+12;
                        var blue=px[k+2]>Math.max(px[k],px[k+1])+12,magenta=px[k]>px[k+1]+12&&px[k+2]>px[k+1]+12;
                        if(ds[0].a.food)foodVisible++;if(ds[0].a.ejected)ejectVisible++;
                        if(ds.some(v=>v.a.food)&&ds.some(v=>!v.a.food)){foodOverlap++;if(!ds[0].a.food)foodBehind++;}
                        if(ds.some(v=>v.a.ejected)&&ds.some(v=>!v.a.ejected))ejectOverlap++;
                        if(inRim&&ds[0].a.virus)rimVisible++;
                        count++;if(ds.length>1){overlap++;if(ds[0].a.wall)wallWins++;else if(ds[0].a.red)redWins++;else greenWins++;}
                        if(ds.some(v=>v.a.wall)&&ds.some(v=>!v.a.wall)){wallOverlap++;if(!ds[0].a.wall)cellOverWall++;}
                        if(px[k+3]<250||!(ds[0].a.wall?blue:ds[0].a.food?magenta:ds[0].a.red?red:green))bad++;
                    }
                    var answer={good:good&&!!physicalShader&&(!cfg.jelly||packedOK)&&bodyCount===2&&(!cfg.food||foodPacked&&state.food===true&&foodOverlap>0&&foodVisible>0&&foodBehind>0&&ejectOverlap>0&&ejectVisible>0&&env.LM.cells.some(c=>c.isEjected&&c._webglRendered))&&bad===0&&outside===0&&overlap>0&&(!cfg.walls||!!wallMesh&&wallOverlap>cellOverWall&&cellOverWall>0)&&(!cfg.virus||detailLevel<=.001||spikeRays>0&&(cfg.virusLod==='mid'||changedWinner>0))&&(cfg.virusLod!=='rim'||rimSolid>0&&rimGap>0&&rimVisible>0)&&canonical===JSON.stringify(scene),state,glError,ink,bodyCount,packedOK,foodPacked,foodOverlap,foodVisible,foodBehind,ejectOverlap,ejectVisible,count,bad,outside,hash,overlap,redWins,greenWins,spikeRays,changedWinner,rimSolid,rimGap,rimVisible,detailLevel,wallWins,wallOverlap,cellOverWall,invSpan,pitch:cfg.pitch,reverse:cfg.reverse,pngPixi:png(px)};
                    if(foodMesh){foodMesh.shader=foodBase;foodMesh.state=foodState;foodParent.addChildAt(foodMesh,Math.min(foodIndex,foodParent.children.length));foodShader.destroy(true);}
                    if(wallMesh){wallMesh.parent.removeChild(wallMesh);wallMesh.destroy();wallShader.destroy(true);wallGeom.destroy();wallBuf.destroy();}
                    if(physicalShader){bodyMesh.shader=cfg.jelly?P.lm3d.jelly:P.lm3d.cell;physicalShader.destroy(true);}`);
 R("shape(10,-155,-30,155,'Back label','#d36a51',0.4,0.12),shape(11,70,0,205,'Membrane','#2da0d3',1.8,0.33),shape(12,245,65,125,'Front','#7cd165',3.3,0.12)",virusMode?(jellyMode?"Object.assign(shape(10,45,40,75,'','#29b842',.4,.22),{isVirus:true}),shape(11,-50,-60,110,'','#e52c35',1.8,.33)":"Object.assign(shape(10,45,40,75,'','#29b842',0,0),{isVirus:true}),shape(11,-50,-60,110,'','#e52c35',0,0)"):jellyMode?"shape(10,45,40,75,'','#29b842',.4,.22),shape(11,-50,-60,110,'','#e52c35',1.8,.33)":foodMode?"Object.assign(shape(10,150,65,35,'','#29b842',0,0),{ejected:true}),shape(11,-50,-60,110,'','#e52c35',0,0)":perimeter?"shape(10,30,156,12,'','#29b842',0,0),shape(11,-50,-95,110,'','#e52c35',0,0)":"shape(10,45,40,75,'','#29b842',0,0),shape(11,-50,-60,110,'','#e52c35',0,0)");
 R('for(const transparent of [false,true]) {','const depthHashes=new Map(); for(const round of '+JSON.stringify(perimeter?[false,true]:[false]) +') for(const pitch of '+JSON.stringify(virusMode&&virusLod!=='full'?(virusLod==='rim'?[0,30,50]:[30]):[0,30,50]) +') for(const reverse of [false,true]) {const transparent=false;');
 R('scale:1.55,jelly:true,labels:true,skins:true','scale:'+(virusLod==='mid'?.32:virusLod==='low'?.16:1.25)+',pitch,reverse,round,removed:'+removedMode+',food:'+foodMode+',virusLod:'+JSON.stringify(virusLod)+',virus:'+virusMode+',perimeter:'+perimeter+',walls:'+wallMode+',jelly:'+jellyMode+',liquid:'+liquidMode+',labels:false,skins:false');
 R('showMass:true,noNames:false','showMass:false,noNames:true');
 R("cellPhysicsMode:'jelly',cellContours:false","cellPhysicsMode:'"+(liquidMode?'liquid':jellyMode?'jelly':'classic')+"',cellContours:false,virusSpikes:true,virusGlow:false,virColors:false");
 if(removedMode)R('customSkins:true,vanillaSkins:false','customSkins:false,vanillaSkins:false');
 if(foodMode){R('cellContours:false,virusSpikes:true','cellContours:false,rainbowFood:true,virusSpikes:true');R('settings:{cellsAlpha:0.6}','settings:{cellsAlpha:0.6,foodSize:0}');}
 if(virusMode&&virusLod==='off')R('virusSpikes:true,virusGlow:false,virColors:false','virusSpikes:false,virusGlow:false,virColors:false');
 if(virusMode)R('settings:{cellsAlpha:0.6}',"settings:{cellsAlpha:0.6,virusAlpha:1,virusSpikesSize:18,virusSpikesRatio:.22,virusStrokeSize:0,virusColor:'#29b842',mVirusColor:'#29b842'}");
 R("for(const variant of ['old','new']) {","for(const variant of ['new']) {");
 R("const name='agent7-'+(transparent?'ordered':'opaque')+'-'+variant;","const name='native-"+(jellyMode?((liquidMode?'liquid-':'jelly-')+(virusMode?'virus-':'')):virusMode?'virus-'+(virusLod==='full'?'':virusLod+'-'):removedMode?'removed-':foodMode?'food-':perimeter?'perimeter-':wallMode?'wall-':'')+"depth-'+(round?'round-':'')+pitch+'-'+(reverse?'reverse':'forward');");
 R('warm<50','warm<200');
 R('var qy = ci === 0 ? 1 : ci === 1 ? 0.18 : 0;','var qy = c.id === 10 ? 1 : 0.18;');
 R("                    console.log(name+' '+JSON.stringify(res));","                    console.log(name+' '+JSON.stringify(res)); if(reverse){if(!depthHashes.has(round+'-'+pitch)||depthHashes.get(round+'-'+pitch)!==res.hash)throw Error('native depth order hash mismatch at '+pitch);}else depthHashes.set(round+'-'+pitch,res.hash);");
}
const out=ts.transpileModule(s,{fileName:'agent7-visual.ts',compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,strict:true}}).outputText;
fs.writeFileSync('developers/tests/.agent7-visual.js',out);console.log('Prepared isolated browser probe');
