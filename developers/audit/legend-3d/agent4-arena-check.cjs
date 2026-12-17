'use strict';
/* #252: focused audit of the actual generated arena methods after applying
 * agent4-arena.patch and running the repository generator. No sockets/browser.
 * Run from anywhere: node developers/audit/legend-3d/agent4-arena-check.cjs
 * This audit is not a new production test framework. */
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const settings = {graphics3d:true};
const render = {};
const scope = vm.createContext({window:{drawRender:render,legendmod:{},ogario:{},
    _lmMergeDescriptors:(dest,src)=>Object.defineProperties(dest,Object.getOwnPropertyDescriptors(src))},
    defaultmapsettings:settings});
// Run the real colour parser for the same theme values used by the renderer.
const globals=fs.readFileSync(path.join(root,'LMexpress/engine/core/boot/runtime-globals.js'),'utf8');
const start=globals.indexOf('var _lmColorRgbaCache = new Map');
const end=globals.indexOf('function lmColorInt(',start);
assert(start>=0&&end>start);
vm.runInContext(globals.slice(start,end),scope);
for (const name of ['render-frame.js','render-2d-borders-food.js','render-2d-areas.js']) {
    vm.runInContext(fs.readFileSync(path.join(root,'LMexpress/engine/core/render',name),'utf8'),scope,{filename:name});
}
assert.equal(typeof render._lmArena3dBorder,'function','Apply the candidate patch and regenerate first');
const h={...render,scale:1,_lmPixi:{gl:{},state:'ready',lost:false,lm3d:{gen:5,fail:false,links:null}},
    _lmGlGen:5,_lmPixiActive:()=>true,_lmRawGlLost:()=>false};
function recorder(){
    const calls=[],stack=[];let points=[];
    return {calls,globalAlpha:.8,shadowBlur:6,lineWidth:2,fillStyle:'#abc',strokeStyle:'#def',
        save(){stack.push([this.globalAlpha,this.shadowBlur,this.lineWidth,this.fillStyle,this.strokeStyle])},
        restore(){[this.globalAlpha,this.shadowBlur,this.lineWidth,this.fillStyle,this.strokeStyle]=stack.pop()},
        createLinearGradient(...axis){return {axis,stops:[],addColorStop(t,c){this.stops.push([t,c])}}},
        beginPath(){points=[]},moveTo(x,y){points.push([x,y])},lineTo(x,y){points.push([x,y])},closePath(){},
        fill(){calls.push({type:'quad',path:points,alpha:this.globalAlpha,color:this.fillStyle})},
        arc(x,y,r){points.push([x,y,r])},stroke(){calls.push({type:'arc',path:points,width:this.lineWidth,alpha:this.globalAlpha,color:this.strokeStyle})}};
}
function border(round=false,c=recorder()){h._lmArena3dBorder(c,-500,-500,500,500,'#58a5ff',20,round);return c}
function danger(c=recorder(),x=0,radius=300){h._lmArena3dDanger(c,x,0,radius,-500,-500,500,500,'#db4060');return c}
let n=0;function test(label,fn){fn();n++;console.log('PASS',label)}
test('classic mode unchanged',()=>{settings.graphics3d=false;assert.equal(border().calls.length,0);assert.equal(danger().calls.length,0);settings.graphics3d=true});
test('context loss, pending links, stale generation and failed shader decline',()=>{const p=h._lmPixi;
    for(const [field,value] of [['lost',true],['state','lost'],['lm3dBad',5]]){const old=p[field];p[field]=value;assert.equal(border().calls.length,0);p[field]=old}
    for(const [field,value] of [['links',[]],['fail',true],['gen',4]]){const old=p.lm3d[field];p.lm3d[field]=value;assert.equal(border().calls.length,0);p.lm3d[field]=old}});
test('twelve exterior quads with matching miters; context restored',()=>{const c=border();assert.equal(c.calls.length,12);
    for(let i=0;i<12;i++){const q=c.calls[i].path,side=i%4;assert.equal(q.length,4);for(const [x,y] of q){assert(Number.isFinite(x)&&Number.isFinite(y));assert(side===0?y<=-500:side===1?x>=500:side===2?y>=500:x<=-500)}
        assert.deepEqual(q[1],c.calls[i-side+(side+1)%4].path[0]);assert.deepEqual(q[2],c.calls[i-side+(side+1)%4].path[3]);}
    assert.equal(c.globalAlpha,.8);assert.equal(c.shadowBlur,6);assert.equal(c.lineWidth,2);assert.equal(c.fillStyle,'#abc');assert.equal(c.strokeStyle,'#def')});
test('rectangular face areas equal annulus',()=>{const c=border();const shoelace=p=>Math.abs(p.reduce((a,[x,y],i)=>{const [u,v]=p[(i+1)%p.length];return a+x*v-y*u},0))/2;
    const area=c.calls.reduce((a,q)=>a+shoelace(q.path),0),lip=20,dep=h._lmArena3dDepth(30,1000);assert(Math.abs(area-((1000+2*(lip+dep))**2-(1000+2*lip)**2))<1e-6)});
test('circular map bands are concentric and exterior',()=>{const c=border(true);assert.equal(c.calls.length,3);
    for(const q of c.calls){const [x,y,r]=q.path[0];assert.equal(x,0);assert.equal(y,0);assert(r-q.width/2>=520-1e-8)}
    for(let i=0;i<2;i++)assert(Math.abs(c.calls[i].path[0][2]+c.calls[i].width/2-(c.calls[i+1].path[0][2]-c.calls[i+1].width/2))<1e-8)});
test('solid rectangle uses material colour rather than face opacity',()=>{
    const c=border();
    assert(c.calls.every(q=>q.alpha===.8));
    assert.notEqual(c.calls[0].color,c.calls[2].color);
    assert.notEqual(c.calls[4].color,c.calls[8].color);
    const t=recorder();h._lmArena3dBorder(t,-500,-500,500,500,'#58a5ff80',20,false);
    assert(t.calls.every(q=>Math.abs(q.alpha-.8*128/255)<1e-9));
    const invisible=recorder();h._lmArena3dBorder(invisible,-500,-500,500,500,'transparent',20,false);assert.equal(invisible.calls.length,0);
});
test('round wall gradients face opposite directions; one native annulus preserves theme alpha',()=>{
    const c=border(true);assert(c.calls.every(q=>q.alpha===.8));
    assert.notEqual(c.calls[0].color.stops[0][1],c.calls[0].color.stops[1][1]);
    assert.notEqual(c.calls[2].color.stops[0][1],c.calls[2].color.stops[1][1]);
    const n=recorder();let calls=0;
    n._lmWaveStroke=function(x,y,r,w,g0,g1,c0,c1){
        calls++;assert.equal(x,0);assert.equal(y,0);assert.equal(g0,-1);assert.equal(g1,-1);
        assert.equal(r-w/2,520);assert.equal(c0[3],128/255);assert.deepEqual(c0,c1);assert.equal(this.globalAlpha,.8);
    };
    h._lmArena3dBorder(n,-500,-500,500,500,'#58a5ff80',20,true);
    assert.equal(calls,1);assert.equal(n.calls.length,0);assert.equal(n.globalAlpha,.8);
});
test('invalid inputs and distant LOD safely decline',()=>{for(const [l,t,r,b,w,round] of [[NaN,0,500,500,20,false],[0,0,0,500,20,false],[0,0,500,400,20,true],[0,0,500,500,1e12,false],[0,0,500,500,0,false]]){const c=recorder();h._lmArena3dBorder(c,l,t,r,b,'#123',w,round);assert.equal(c.calls.length,0)}
    for(const scale of [0,NaN,Infinity,.001]){h.scale=scale;assert.equal(border().calls.length,0)}h.scale=1});
test('18 CSS px screen-depth cap',()=>{for(const s of [.05,.1,.25,.5,1,2,4,10]){h.scale=s;assert(h._lmArena3dDepth(30,1000)*s<=18+1e-9)}h.scale=1});
test('BR relief outside safe radius, inside map; clipped decline',()=>{const c=danger();assert.equal(c.calls.length,2);
    for(const q of c.calls){assert(q.path[0][2]-q.width/2>=300-1e-8);assert(q.path[0][2]+q.width/2<=500)}
    assert.equal(c.globalAlpha,.8);assert.equal(c.shadowBlur,6);assert.equal(danger(recorder(),250,300).calls.length,0);assert.equal(danger(recorder(),0,NaN).calls.length,0)});
test('bridge recursion consumes feature once',()=>{let calls=0;h._lmPixiFeature=(ctx,paint)=>{calls++;if(calls===1){paint(ctx);return true}return false};assert.equal(border().calls.length,12);assert.equal(calls,2);delete h._lmPixiFeature});
test('shared projection roundtrips canonical coordinates at declared height',()=>{
    const r={...h,camX:12345.25,camY:-23456.5,canvasWidth:1600,canvasHeight:900};
    for(const scale of [.025,.4,1,4]) for(const pitch of [0,15,30,55]){
        r.scale=scale;const p=r._lmWorldProjection(pitch*Math.PI/180);assert(p&&Object.isFrozen(p));
        for(const x of [-20000,0,12345.25,40000])for(const y of [-30000,-23456.5,0,20000])for(const z of [0,35,500]){
            const a=p.project(x,y,z,{x:0,y:0,depth:0}),q=p.unproject(a.x,a.y,z,{x:0,y:0});
            assert(Math.hypot(q.x-x,q.y-y)<1e-7);
            assert(Math.abs(a.y-p.height/2-(p.projectY(y,z)-p.cy)*scale)<1e-8);
        }
        const g=p.project(r.camX,r.camY,0,{}),s=p.project(r.camX,r.camY,500,{});
        assert(Math.abs(g.y-s.y-p.sp*500*scale)<1e-8);
    }
    for(const pitch of [-1,NaN,Math.PI/2])assert.equal(r._lmWorldProjection(pitch),null);
});
test('explicit raised rectangle projects two vertical faces and four top caps',()=>{
    const r={...h,camX:0,camY:0,canvasWidth:1000,canvasHeight:700},p=r._lmWorldProjection(Math.PI/6);
    const c=recorder();r._lmArena3dBorder(c,-500,-500,500,500,'#58a5ff80',20,false,p);
    assert.equal(c.calls.length,6);
    for(const face of c.calls)assert(Math.abs(face.alpha-.8*128/255)<1e-9);
    const height=27, d=height*p.sp, first=c.calls[0].path, second=c.calls[1].path;
    assert(Math.abs(first[0][1]-p.projectY(-520,0))<1e-9);
    assert(Math.abs(first[0][1]-first[3][1]-d)<1e-9);
    assert(Math.abs(second[0][1]-p.projectY(538,0))<1e-9);
    assert(Math.abs(second[0][1]-second[3][1]-d)<1e-9);
    assert.notEqual(c.calls[0].color,c.calls[2].color);
    assert.equal(c.globalAlpha,.8);assert.equal(c.shadowBlur,6);
    const zero=recorder();r._lmArena3dBorder(zero,-500,-500,500,500,'#58a5ff',20,false,r._lmWorldProjection(0));
    assert.deepEqual(zero.calls,border().calls);
});
test('explicit raised circle emits bounded visible quads with nonzero projected height',()=>{
    const r={...h,camX:0,camY:0,canvasWidth:1000,canvasHeight:700},p=r._lmWorldProjection(Math.PI/6);
    const c=recorder();r._lmArena3dBorder(c,-500,-500,500,500,'#58a5ff',20,true,p);
    const cap=c.calls.at(-1),sides=c.calls.slice(0,-1);
    const faceCount=sides.reduce((n,q)=>n+q.path.length/4,0);
    assert(faceCount>=30&&faceCount<=128&&sides.length<faceCount);
    assert(cap.path.length>=128&&cap.path.length<=512&&cap.path.length%4===0);
    assert(sides.every(q=>q.path.length%4===0)&&c.calls.every(q=>q.path.flat().every(Number.isFinite)&&q.alpha===.8));
    assert(c.calls.some(q=>Math.abs(q.path[0][0]-q.path[3][0])<1e-9&&Math.abs(q.path[0][1]-q.path[3][1]-27*p.sp)<1e-9));
    assert.equal(c.globalAlpha,.8);
});
test('shared projection separates raised sphere centres, ground discs and culling bounds',()=>{
    const r={...h,camX:12345.25,camY:-23456.5,canvasWidth:1600,canvasHeight:900};
    for(const scale of [.025,.4,1,4])for(const pitch of [0,15,30,55]){
        r.scale=scale;const p=r._lmWorldProjection(pitch*Math.PI/180);
        for(const radius of [5,35,500]) {
            const x=r.camX+345,y=r.camY-678,s=p.sphere(x,y,radius,{}),d=p.groundDisc(x,y,radius,{});
            const q=p.project(x,y,radius,{});
            assert.equal(s.x,x);assert.equal(s.radius,radius);assert.equal(d.rx,radius);
            assert(Math.abs(d.ry-radius*p.cp)<1e-10);
            assert(Math.abs(s.y-d.y+p.sp*radius)<1e-10);
            assert(Math.abs(s.depth-q.depth)<1e-10);assert.equal(s.groundY,d.y);
            assert(Math.abs((s.y-r.camY)*scale+r.canvasHeight/2-q.y)<1e-8);
            const aim=p.unproject(q.x,q.y,radius,{}),ground=p.unproject(q.x,q.y,0,{});
            assert(Math.hypot(aim.x-x,aim.y-y)<1e-7);
            assert(Math.abs(y-ground.y-radius*p.sp/p.cp)<1e-7);
        }
        const b=p.groundBounds(0,500,{});
        for(const z of [0,250,500])for(const sx of [0,p.width])for(const sy of [0,p.height]){
            const a=p.unproject(sx,sy,z,{});
            assert(a.x>=b.minX-1e-7&&a.x<=b.maxX+1e-7&&a.y>=b.minY-1e-7&&a.y<=b.maxY+1e-7);
        }
        assert.deepEqual(p.groundBounds(500,0,{}),b);
    }
});
test('physical depth ray distinguishes sphere surface from centre rank and wall prism',()=>{
    const r={...h,camX:100,camY:-200,canvasWidth:1600,canvasHeight:900,scale:1};
    for(const angle of [0,15,30,50,55]){
        const p=r._lmWorldProjection(angle*Math.PI/180),s=p.sphere(110,-210,40,{});
        assert(Math.abs(p.sphereDepth(s.x,s.y,s)-(s.depth+40))<1e-10);
        assert(Math.abs(p.sphereDepth(s.x+40,s.y,s)-s.depth)<1e-10);
        assert.equal(p.sphereDepth(s.x+41,s.y,s),-Infinity);
        for(const x of [70,100,130]) for(const y of [-240,-220,-200]) for(const z of [0,15,30]){
            const py=p.projectY(y,z),d=p.boxDepth(x,py,70,-240,130,-200,0,30);
            const expected=p.sp*(y-p.cy)+p.cp*z;
            assert(d>=expected-1e-8);
            const actualY=p.cy+p.cp*(py-p.cy)+p.sp*d,actualZ=-p.sp*(py-p.cy)+p.cp*d;
            assert(actualY>=-240-1e-8&&actualY<=-200+1e-8&&actualZ>=-1e-8&&actualZ<=30+1e-8);
            assert(Math.abs(actualY+200)<1e-8||Math.abs(actualZ-30)<1e-8);
        }
        assert.equal(p.boxDepth(131,-220,70,-240,130,-200,0,30),-Infinity);
    }
    const p=r._lmWorldProjection(Math.PI/6),a=p.sphere(100,-200,40,{}),b=p.sphere(125,-197,30,{});
    assert(p.sphereDepth(a.x,a.y,a)>p.sphereDepth(a.x,a.y,b));
    // At B's outer right the rear sphere no longer covers the ray.
    assert.equal(p.sphereDepth(b.x+b.radius-1,b.y,a),-Infinity);
    assert(Number.isFinite(p.sphereDepth(b.x+b.radius-1,b.y,b)));
});
test('physical wall triangle vertices roundtrip to actual prism corners and share bounded depth normalization',()=>{
    const r={...h,camX:100,camY:-200,canvasWidth:1600,canvasHeight:900,scale:1};
    for(const angle of [0,15,30,50,55]){
        const p=r._lmWorldProjection(angle*Math.PI/180),a=p.boxTriangles(70,-240,130,-200,0,30);
        assert.equal(a.length,144);
        const vertices=new Set();let lo=Infinity,hi=-Infinity;
        for(let i=0;i<a.length;i+=4){
            const x=a[i]+p.cx,y=p.cy+p.cp*a[i+1]+p.sp*a[i+2],z=-p.sp*a[i+1]+p.cp*a[i+2];
            const near=(v,lo,hi)=>Math.min(Math.abs(v-lo),Math.abs(v-hi))<1e-5;
            assert(near(x,70,130)&&near(y,-240,-200)&&near(z,0,30));
            assert(a[i+3]>0&&a[i+3]<=1);
            vertices.add([Math.round(x),Math.round(y),Math.round(z)].join('/'));
            lo=Math.min(lo,a[i+2]);hi=Math.max(hi,a[i+2]);
        }
        assert.equal(vertices.size,8);
        const s=p.sphere(110,-210,40,{});lo=Math.min(lo,s.depth-s.radius);hi=Math.max(hi,s.depth+s.radius);
        const inv=p.depthInvSpan(lo,hi);assert(inv>0&&.5-hi*inv>0&&.5-lo*inv<1);
        assert.equal(p.depthInvSpan(NaN,hi),0);assert.equal(p.depthInvSpan(hi,lo),0);
        assert.equal(p.boxTriangles(130,-240,70,-200,0,30).length,0);
    }
});
test('closed physical arena perimeter remains exterior and has bounded tessellation',()=>{
    const r={...h,camX:100,camY:-200,canvasWidth:1600,canvasHeight:900,scale:1};
    for(const angle of [0,15,30,50,55])for(const round of [false,true]){
        const p=r._lmWorldProjection(angle*Math.PI/180),a=p.arenaTriangles(-140,-140,140,140,10,18,27,round);
        const n=round?Math.ceil(Math.PI*Math.sqrt(168)):4;assert.equal(a.length,n*96);
        // Every edge occurs twice in the closed triangle mesh, including cap diagonals.
        const edges=new Map();
        const key=i=>Array.from(a.slice(i,i+3)).join('/');
        for(let i=0;i<a.length;i+=12)for(const [u,v] of [[0,4],[4,8],[8,0]]){
            const k=[key(i+u),key(i+v)].sort().join('|');edges.set(k,(edges.get(k)||0)+1);
        }
        assert([...edges.values()].every(v=>v===2));
        for(let i=0;i<a.length;i+=4){
            const x=a[i]+p.cx,y=p.cy+p.cp*a[i+1]+p.sp*a[i+2],z=-p.sp*a[i+1]+p.cp*a[i+2];
            const rad=round?Math.hypot(x,y):Math.max(Math.abs(x),Math.abs(y));
            assert(Math.min(Math.abs(rad-150),Math.abs(rad-168))<1e-4);
            assert(Math.min(Math.abs(z),Math.abs(z-27))<1e-4);
            assert(a[i+3]>0&&a[i+3]<=1);
        }
        assert.equal(p.arenaTriangles(-140,-140,140,140,0,18,27,true).length,0);
        assert.equal(p.arenaTriangles(-140,-130,140,140,10,18,27,true).length,0);
        assert.equal(p.arenaTriangles(-140,-140,140,140,10,0,27,round).length,0);
    }
});
console.log('Total',n,'arena checks passed');
