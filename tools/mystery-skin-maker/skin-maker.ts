/* Mystery Skin Maker (tools/mystery-skin-maker/index.html, by New Jack): builds animated skins from the
   player's own images in the browser (GIF, APNG, PNG, template ZIP) and makes no network request.
   English / Français: the English text is the key of FR; missing keys fall back to English. */
(function () {
'use strict';
/* the Spine data of the page's application/json block skin-db (base64 WebP sheets, sampled draw rows) */
type DrawRow = [slot: string, region: string, blend: number, alpha: number, color: number, a: number, b: number, c: number, d: number, x: number, y: number];
type Region = [x: number, y: number, w: number, h: number, rotated: number];
interface AtlasPage { name: string; size: [number, number]; regions: Record<string, Region> }
interface Atlas { name: string; atlas: string; pages: AtlasPage[]; img?: string; imgs?: string[]; skel?: string; json?: unknown; converted?: unknown }
interface Rig extends Atlas { draw: DrawRow[]; clips: Record<string, number[][]> }
type MotionId = 'fire' | 'evo' | 'promo' | 'shark' | 'dragon' | 'gold' | 'myst' | 'bone';
type RigId = MotionId | 'giant';
type TemplateId = 'bone' | 'fire' | 'evo' | 'promo' | 'shark' | 'dragon' | 'giant';
type SkinDB = Record<MotionId, Rig> & { giant: Atlas; nordic: string; types: Record<string, string>; typeCatalog: unknown[] };
/* an artwork image: an uploaded picture, or a canvas cut from a sheet (no natural size) */
type Pic = HTMLImageElement | (HTMLCanvasElement & { readonly naturalWidth?: number; readonly naturalHeight?: number });
interface Art { im: Pic; name: string; x: number; y: number; zoom: number; ex?: string; no?: number }
interface Seg { dt: number; i?: number; key?: string; timed?: boolean }
interface GifFrame { palette: Uint8Array; index: Uint8Array; pixels: Int32Array; delay: number; transparent: boolean }
interface ColorBin { k: number; n: number; r: number; g: number; b: number }
interface ColorBox { arr: ColorBin[]; axis: number; total: number; score: number }
type ZipEntry = [name: string, content: Blob | string];
type ExportKind = 'gif' | 'apng' | 'pack' | 'stage' | 'atlas' | 'still';
type Msg = string | (() => string);
interface LayerInfo { label: string; enabled: boolean; strength: number; parts?: Record<string, boolean> | boolean[] }
/* the page's own elements (index.html): each id is there, with this tag */
interface PageEls {
 artFile: HTMLInputElement; cancel: HTMLButtonElement; circle: HTMLInputElement; clear: HTMLButtonElement; counter: HTMLSpanElement;
 crop: HTMLFieldSetElement; defaults: HTMLButtonElement; demo: HTMLDialogElement; drop: HTMLButtonElement; editLabel: HTMLHeadingElement;
 empty: HTMLDivElement; examples: HTMLDivElement; export: HTMLButtonElement; fill: HTMLButtonElement; fine: HTMLDivElement;
 focus: HTMLButtonElement; fps: HTMLSelectElement; grid: HTMLButtonElement; help: HTMLDialogElement; hint: HTMLParagraphElement;
 hold: HTMLInputElement; holdLabel: HTMLLabelElement; info: HTMLButtonElement; introControl: HTMLButtonElement; introText: HTMLDivElement;
 jump: HTMLDivElement; layers: HTMLDivElement; message: HTMLSpanElement; motion: HTMLSelectElement; name: HTMLInputElement;
 new: HTMLButtonElement; opt: HTMLInputElement; out: HTMLDialogElement; outInfo: HTMLParagraphElement; planet: HTMLCanvasElement;
 play: HTMLButtonElement; power: HTMLInputElement; powerVal: HTMLOutputElement; progress: HTMLProgressElement; replaceArt: HTMLInputElement;
 reset: HTMLButtonElement; samples: HTMLButtonElement; seek: HTMLInputElement; size: HTMLSelectElement; speed: HTMLSelectElement;
 split: HTMLButtonElement; stage: HTMLButtonElement; stageStatus: HTMLSpanElement; stages: HTMLDivElement; status: HTMLSpanElement;
 template: HTMLSelectElement; transparent: HTMLInputElement; type: HTMLSelectElement; uploadLabel: HTMLElement; view: HTMLCanvasElement;
 viewport: HTMLDivElement; x: HTMLInputElement; y: HTMLInputElement; zoom: HTMLInputElement; xVal: HTMLOutputElement; yVal: HTMLOutputElement;
 zoomVal: HTMLOutputElement; gif: HTMLButtonElement; apng: HTMLButtonElement; pack: HTMLButtonElement; atlas: HTMLButtonElement; still: HTMLButtonElement;
 /* built by initLayers: a layer switch, its strength, a part switch, a Power flash brightness pass */
 [id: `fx-${string}`]: HTMLInputElement; [id: `mix-${string}`]: HTMLInputElement; [id: `part-${string}`]: HTMLInputElement; [id: `flash${string}`]: HTMLInputElement;
}
const DB = JSON.parse((document.getElementById('skin-db') as HTMLScriptElement).text) as SkinDB;   // JSON.parse's any: the page's own data block, shape SkinDB
function paintPlanet(){const c=$('planet'),z=c.getContext('2d')!,n=c.width,r=n/2;z.save();z.beginPath();z.arc(r,r,r-1,0,7);z.clip();const g=z.createRadialGradient(r,r,0,r,r,r);g.addColorStop(0,'#fff8b7');g.addColorStop(.09,'#ffb045');g.addColorStop(.19,'#bb2580');g.addColorStop(.37,'#44239a');g.addColorStop(.7,'#16295f');g.addColorStop(1,'#07102a');z.fillStyle=g;z.fillRect(0,0,n,n);z.globalCompositeOperation='lighter';for(let k=0;k<4;k++){z.beginPath();for(let j=0;j<150;j++){const u=j/149,a=k*Math.PI/2+u*4.3,rad=4+u*(r-5),x=r+Math.cos(a)*rad,y=r+Math.sin(a)*rad;if(!j)z.moveTo(x,y);else z.lineTo(x,y)}z.lineWidth=11;z.strokeStyle=k%2?'#5b31ab70':'#2465ae80';z.shadowBlur=12;z.shadowColor='#6e7cff';z.stroke();z.lineWidth=2;z.strokeStyle='#f1aaff70';z.stroke()}let seed=331;for(let i=0;i<64;i++){seed=(seed*16807)%2147483647;const x=seed%144;seed=(seed*16807)%2147483647;const y=seed%144;z.globalAlpha=.35+(seed%65)/100;z.fillStyle='#fff';z.fillRect(x,y,i%8===0?2:1,i%8===0?2:1)}z.restore();const f=document.createElement('link');f.rel='icon';f.href=c.toDataURL('image/png');document.head.append(f)}
// Adaptive, losslessly optimized GIF encoding. GIF color quantization happens once per frame.
class GIFWriter{
 w:number;h:number;optimize:boolean;parts:Uint8Array[];bytes:number[];pending:GifFrame|null;previous:GifFrame|null;framesWritten:number;
 constructor(w:number,h:number,optimize=true){this.w=w;this.h=h;this.optimize=optimize;this.parts=[];this.bytes=[];this.pending=null;this.previous=null;this.framesWritten=0;this.ascii('GIF89a');this.word(w);this.word(h);this.byte(0x80|0x70);this.byte(0);this.byte(0);for(let i=0;i<6;i++)this.byte(0);this.byte(0x21);this.byte(0xff);this.byte(11);this.ascii('NETSCAPE2.0');this.byte(3);this.byte(1);this.word(0);this.byte(0)}
 byte(n:number){this.bytes.push(n&255);if(this.bytes.length>32768)this.flush()}
 word(n:number){this.byte(n);this.byte(n>>8)}
 ascii(s:string){for(let i=0;i<s.length;i++)this.byte(s.charCodeAt(i))}
 flush(){if(this.bytes.length){this.parts.push(Uint8Array.from(this.bytes));this.bytes=[]}}
 addFrame(rgba:Uint8ClampedArray,delay:number,transparent:boolean){
  const q=quantizeRGBA(rgba,transparent),pixels=new Int32Array(q.index.length);
  for(let i=0;i<pixels.length;i++){const id=q.index[i],p=id*3;pixels[i]=transparent&&id===0?-1:(q.palette[p]<<16)|(q.palette[p+1]<<8)|q.palette[p+2]}
  const frame:GifFrame={...q,pixels,delay:Math.max(1,Math.round(delay/10)),transparent};
  if(this.optimize&&this.pending&&this.pending.transparent===transparent&&samePixels(this.pending.pixels,frame.pixels)&&this.pending.delay+frame.delay<=65535){this.pending.delay+=frame.delay;return}
  if(this.pending)this.writeFrame(this.pending);this.pending=frame;
 }
 writeFrame(f:GifFrame){
  let x=0,y=0,w=this.w,h=this.h,index=f.index;
  if(this.optimize){
   let loX=this.w,loY=this.h,hiX=-1,hiY=-1;const canDelta=!f.transparent&&this.previous!==null&&!this.previous.transparent;
   if(f.transparent||canDelta){for(let i=0;i<f.pixels.length;i++){if(f.transparent?f.pixels[i]===-1:f.pixels[i]===this.previous!.pixels[i])continue;const px=i%this.w,py=(i/this.w)|0;loX=Math.min(loX,px);loY=Math.min(loY,py);hiX=Math.max(hiX,px);hiY=Math.max(hiY,py)}
    if(hiX<0){loX=loY=hiX=hiY=0}x=loX;y=loY;w=hiX-loX+1;h=hiY-loY+1;index=new Uint8Array(w*h);for(let row=0;row<h;row++)index.set(f.index.subarray((y+row)*this.w+x,(y+row)*this.w+x+w),row*w)
   }
  }
  let sizeBits=8,palette=f.palette;
  if(this.optimize){
   // Compact the palette to the colors actually used by the written rectangle.
   const used=new Uint8Array(256),remap=new Uint8Array(256);if(f.transparent)used[0]=1;for(const id of index)used[id]=1;
   const cols:number[]=[];for(let i=0;i<256;i++)if(used[i]){remap[i]=cols.length/3;cols.push(f.palette[i*3],f.palette[i*3+1],f.palette[i*3+2])}
   sizeBits=Math.max(1,Math.ceil(Math.log2(Math.max(2,cols.length/3))));
   palette=new Uint8Array((1<<sizeBits)*3);palette.set(cols);
   const remapped=new Uint8Array(index.length);for(let i=0;i<index.length;i++)remapped[i]=remap[index[i]];index=remapped;
  }
  // Transparent frames clear their previous rectangle; opaque deltas retain unchanged pixels.
  const dispose=f.transparent||!this.optimize?2:1;
  this.byte(0x21);this.byte(0xf9);this.byte(4);this.byte((dispose<<2)|(f.transparent?1:0));this.word(f.delay);this.byte(0);this.byte(0);
  this.byte(0x2c);this.word(x);this.word(y);this.word(w);this.word(h);this.byte(0x80|(sizeBits-1));for(const b of palette)this.byte(b);
  const minBits=Math.max(2,sizeBits);this.byte(minBits);const lzw=lzwGIF(index,minBits);
  for(let i=0;i<lzw.length;i+=255){const n=Math.min(255,lzw.length-i);this.byte(n);for(let j=0;j<n;j++)this.byte(lzw[i+j])}this.byte(0);this.framesWritten++;this.previous=f;
 }
 finish(){if(this.pending){this.writeFrame(this.pending);this.pending=null}this.byte(0x3b);this.flush();return new Blob(this.parts,{type:'image/gif'})}
}
function samePixels(a:Int32Array,b:Int32Array){if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true}
function quantizeRGBA(data:Uint8ClampedArray,transparent:boolean):{palette:Uint8Array,index:Uint8Array}{
 const exact=new Map<number,number>(),limit=transparent?255:256,offsetExact=transparent?1:0,exactIndex=new Uint8Array(data.length/4);let tooMany=false;
 for(let i=0,j=0;i<data.length;i+=4,j++){if(transparent&&data[i+3]<96)continue;const key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];let id=exact.get(key);if(id===undefined){if(exact.size===limit){tooMany=true;break}id=exact.size+offsetExact;exact.set(key,id)}exactIndex[j]=id}
 if(!tooMany){const palette=new Uint8Array(768);for(const [key,id] of exact){palette[id*3]=key>>16;palette[id*3+1]=(key>>8)&255;palette[id*3+2]=key&255}return {palette,index:exactIndex}}
 const counts=new Uint32Array(32768),rs=new Uint32Array(32768),gs=new Uint32Array(32768),bs=new Uint32Array(32768),bin=new Int32Array(data.length/4);bin.fill(-1);
 for(let i=0,j=0;i<data.length;i+=4,j++){if(transparent&&data[i+3]<96)continue;const r=data[i],g=data[i+1],b=data[i+2],k=((r>>3)<<10)|((g>>3)<<5)|(b>>3);bin[j]=k;counts[k]++;rs[k]+=r;gs[k]+=g;bs[k]+=b}
 const entries:ColorBin[]=[];for(let k=0;k<32768;k++)if(counts[k])entries.push({k,n:counts[k],r:rs[k]/counts[k],g:gs[k]/counts[k],b:bs[k]/counts[k]});
 function describe(arr:ColorBin[]):ColorBox{let lo=[255,255,255],hi=[0,0,0],total=0;for(const q of arr){const values=[q.r,q.g,q.b];for(let c=0;c<3;c++){lo[c]=Math.min(lo[c],values[c]);hi[c]=Math.max(hi[c],values[c])}total+=q.n}const range=hi.map((x,c)=>x-lo[c]),axis=range.indexOf(Math.max(...range));return {arr,axis,total,score:arr.length>1?range[axis]*Math.sqrt(total):-1}}
 let boxes=entries.length?[describe(entries)]:[];
 while(boxes.length<(transparent?255:256)){let idx=-1,best=-1;for(let i=0;i<boxes.length;i++)if(boxes[i].score>best){idx=i;best=boxes[i].score}if(idx<0)break;const box=boxes[idx]!,ch=(['r','g','b'] as const)[box.axis]!;box.arr.sort((a,b)=>a[ch]-b[ch]);let sum=0,j=0;while(j<box.arr.length-1&&sum<box.total/2)sum+=box.arr[j++].n;j=clamp(j,1,box.arr.length-1);boxes.splice(idx,1,describe(box.arr.slice(0,j)),describe(box.arr.slice(j)))}
 const palette=new Uint8Array(768),lookup=new Uint8Array(32768),offset=transparent?1:0;
 boxes.forEach((box,i)=>{let r=0,g=0,b=0,n=0;for(const q of box.arr){n+=q.n;r+=q.r*q.n;g+=q.g*q.n;b+=q.b*q.n;lookup[q.k]=i+offset}const a=(i+offset)*3;palette[a]=Math.round(r/n);palette[a+1]=Math.round(g/n);palette[a+2]=Math.round(b/n)});
 const index=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)if(bin[i]>=0)index[i]=lookup[bin[i]];return {palette,index}
}
function lzwGIF(indices:Uint8Array,minBits=8){
 const clear=1<<minBits,end=clear+1,dict=new Map<number,number>(),out:number[]=[];let bits=minBits+1,next=end+1,buffer=0,used=0;
 function write(code:number){buffer|=code<<used;used+=bits;while(used>=8){out.push(buffer&255);buffer>>>=8;used-=8}}
 function reset(){dict.clear();bits=minBits+1;next=end+1}
 write(clear);if(!indices.length){write(end);if(used)out.push(buffer&255);return Uint8Array.from(out)}
 let prefix=indices[0]!;
 for(let i=1;i<indices.length;i++){const k=indices[i]!,key=(prefix<<8)|k,found=dict.get(key);if(found!==undefined){prefix=found;continue}write(prefix);if(next<4096){dict.set(key,next++);if(next>(1<<bits)&&bits<12)bits++}else{write(clear);reset()}prefix=k}
 write(prefix);if(next===(1<<bits)&&bits<12)bits++;write(end);if(used)out.push(buffer&255);return Uint8Array.from(out)
}
// Lossless RGBA APNG. Encode changed rectangles using PNG filters and zlib/DEFLATE.
function concatBytes(...chunks:Uint8Array[]){const b=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let offset=0;for(const c of chunks){b.set(c,offset);offset+=c.length}return b}
function be32(...numbers:number[]){const a=new Uint8Array(numbers.length*4),v=new DataView(a.buffer);numbers.forEach((n,i)=>v.setUint32(i*4,n));return a}
function pngChunk(type:string,data:Uint8Array){const tag=new TextEncoder().encode(type),body=concatBytes(tag,data);return concatBytes(be32(data.length),body,be32(crc32(body)))}
function paeth(a:number,b:number,c:number){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
function filteredRGBA(rgba:Uint8Array|Uint8ClampedArray,width:number,x:number,y:number,w:number,h:number){
 const stride=w*4,out=new Uint8Array(h*(stride+1)),scratch=new Uint8Array(stride),best=new Uint8Array(stride);
 for(let row=0;row<h;row++){
  let scoreBest=Infinity,typeBest=0;
  const start=((y+row)*width+x)*4,upStart=start-width*4;
  for(const type of [0,1,2,3,4]){
   let score=0;
   for(let i=0;i<stride;i++){const v=rgba[start+i]!,a=i>=4?rgba[start+i-4]!:0,b=row?rgba[upStart+i]!:0,c=row&&i>=4?rgba[upStart+i-4]!:0,p=type===0?0:type===1?a:type===2?b:type===3?((a+b)>>1):paeth(a,b,c),f=(v-p)&255;scratch[i]=f;score+=Math.min(f,256-f)}
   if(score<scoreBest){scoreBest=score;typeBest=type;best.set(scratch)}
  }
  const pos=row*(stride+1);out[pos]=typeBest;out.set(best,pos+1)
 }
 return out
}
async function deflateBytes(data:Uint8Array){if(typeof CompressionStream==='undefined')throw Error('Lossless APNG requires a recent Chrome, Edge or Firefox browser.');const compressed=new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));return new Uint8Array(await new Response(compressed).arrayBuffer())}
class APNGWriter{
 w:number;h:number;count:number;seq:number;frame:number;previous:Uint8Array|null;parts:Uint8Array[];
 constructor(w:number,h:number,count:number){this.w=w;this.h=h;this.count=count;this.seq=0;this.frame=0;this.previous=null;
  this.parts=[Uint8Array.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',concatBytes(be32(w,h),Uint8Array.from([8,6,0,0,0]))),pngChunk('acTL',be32(count,0))]
 }
 async addFrame(rgba:Uint8ClampedArray,delay:number){
  let x=0,y=0,w=this.w,h=this.h;
  const previous=this.previous;
  if(previous){
   let loX=w,loY=h,hiX=-1,hiY=-1;
   // Source replacement includes transparent pixels, so clearing and changed alpha remain exact.
   for(let i=0,p=0;i<rgba.length;i+=4,p++){
    if(rgba[i]===previous[i]&&rgba[i+1]===previous[i+1]&&rgba[i+2]===previous[i+2]&&rgba[i+3]===previous[i+3])continue;
    const px=p%this.w,py=(p/this.w)|0;loX=Math.min(loX,px);loY=Math.min(loY,py);hiX=Math.max(hiX,px);hiY=Math.max(hiY,py)
   }
   if(hiX<0){loX=loY=hiX=hiY=0}x=loX;y=loY;w=hiX-loX+1;h=hiY-loY+1
  }
  const ctrl=new Uint8Array(26),v=new DataView(ctrl.buffer);v.setUint32(0,this.seq++);v.setUint32(4,w);v.setUint32(8,h);v.setUint32(12,x);v.setUint32(16,y);v.setUint16(20,Math.max(1,Math.round(delay)));v.setUint16(22,1000);ctrl[24]=0;ctrl[25]=0;
  this.parts.push(pngChunk('fcTL',ctrl));
  const compressed=await deflateBytes(filteredRGBA(rgba,this.w,x,y,w,h));
  if(this.frame===0)this.parts.push(pngChunk('IDAT',compressed));
  else this.parts.push(pngChunk('fdAT',concatBytes(be32(this.seq++),compressed)));
  this.previous=new Uint8Array(rgba);this.frame++;
 }
 finish(){if(this.frame!==this.count)throw Error('APNG frame count mismatch.');this.parts.push(pngChunk('IEND',new Uint8Array()));return new Blob(this.parts,{type:'image/png'})}
}
function download(blob:Blob,name:string){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
const png=(c:HTMLCanvasElement)=>new Promise<Blob>((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('PNG encoding failed')),'image/png'));
// ZIP store writer, keeping the original skeleton and atlas metadata intact.
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc32(b:Uint8Array){let c=0xffffffff;for(const n of b)c=crcTable[(c^n)&255]!^(c>>>8);return(c^0xffffffff)>>>0}
async function zipStore(entries:ZipEntry[]){const enc=new TextEncoder(),parts:Uint8Array[]=[],dir:Uint8Array[]=[];let offset=0,dirSize=0;for(const [name,content] of entries){const nb=enc.encode(name),body=content instanceof Blob?new Uint8Array(await content.arrayBuffer()):enc.encode(content),crc=crc32(body),lh=new Uint8Array(30+nb.length),l=new DataView(lh.buffer),ch=new Uint8Array(46+nb.length),c=new DataView(ch.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,body.length,true);l.setUint32(22,body.length,true);l.setUint16(26,nb.length,true);lh.set(nb,30);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,body.length,true);c.setUint32(24,body.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,offset,true);ch.set(nb,46);parts.push(lh,body);dir.push(ch);offset+=lh.length+body.length;dirSize+=ch.length}const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,dirSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...dir,end],{type:'application/zip'})}

const $=<K extends keyof PageEls>(id:K)=>document.getElementById(id as string) as PageEls[K], $$=<E extends Element=HTMLElement>(s:string)=>[...document.querySelectorAll<E>(s)],clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
const canvas=(width:number,height=width)=>Object.assign(document.createElement('canvas'),{width,height}), make=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',txt='')=>Object.assign(document.createElement(tag),{className:cls,textContent:txt});
function freeze<T>(x:T):T{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze)}return x}freeze(DB);
type IconKey=keyof typeof paths;
const paths={
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',upload:'M12 16V3M7 8l5-5 5 5M3 15v5h18v-5',stack:'m3 7 9-4 9 4-9 4zm0 5 9 4 9-4M3 17l9 4 9-4',
 grid:'M4 4h16v16H4zM4 12h16M12 4v16M4 4h8v8H4zm8 8h8v8h-8z',focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 spark:'m10 4 2.6 7.4L20 14l-7.4 2.6L10 24l-2.6-7.4L0 14l7.4-2.6zM19 1v7m-3.5-3.5h7',
 pause:'M8 5v14m8-14v14',play:'m7 4 12 8-12 8Z',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
 reset:'M4 10a8.5 8.5 0 1 1 1.5 7M4 4v6h6',swap:'M4 8h16l-5-5m5 13H4l5 5'};
function icon(k:IconKey){const ns='http://www.w3.org/2000/svg';let s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',paths[k]);p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width',String(k==='pause'?4:1.8));p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');p.setAttribute('fill',k==='play'?'currentColor':'none');s.append(p);return s}
$$('[data-i]').forEach(el=>el.prepend(icon(el.dataset['i'] as IconKey)));
function button(title:string,k:IconKey,action:()=>void){const b=make('button','icon');b.title=title;b.setAttribute('aria-label',title);b.append(icon(k));b.onclick=action;return b}
const T:Record<string,string>={bone:'Bone King',fire:'Fire Dragon',evo:'10th Anniversary',dragon:'Orange Dragon',shark:'SnackShark',giant:'Fire Giant · adapted',nordic:'Nordic',promo:'Fire Dragon · Promo motion'};
const fx:Record<string,[label:string,rig:MotionId,name:string]>={gold:['Gold sweep','gold','SkinEffects/A_Shine1'],myst:['Mystery shine','myst','FA_Shine_Glass_08'],bolt:['Lightning','fire','FX_SingleLightning_6'],ring:['Glow ring','fire','Glow_Circle'],rays:['Light rays','fire','Glow_Shine'],dust:['Particles','fire','Particles'],flash:['Power flash','myst','ShineGlow']};
const fine:Record<string,string[]>={gold:['Gold arc 1','Gold arc 2','Gold arc 3'],myst:['Glass','Strobe','Orbit','Star','Bubble 1','Bubble 2']};
const defaults:Record<string,string[]>={regular:['gold'],evolution:['bolt','ring','rays','dust','flash'],legendary:['flash'],special:['myst','rays'],battle:['bolt','flash','rays'],season:['ring','dust','myst'],bonus:['gold','ring','dust']};
const typeLabels:Record<string,string>={regular:'Regular · Mystery',evolution:'Evolution',legendary:'Legendary · Bone King',special:'Special',battle:'Battle',season:'Season',bonus:'Bonus'};
const bank:Record<string,HTMLCanvasElement|HTMLImageElement>={},sprites:Record<string,Record<string,HTMLCanvasElement>>={},tints=new Map<string,HTMLCanvasElement>(),artCache=new Map<string,HTMLCanvasElement>(),exampleSets:Record<string,Art[]>={};
let n=3,slots:(Art|null)[]=[null,null,null],selected=0,example=true,replacing=0,loading=true,playing=false,clock=0,last=0,busy=false,cancel=false,ready=false,wasPlaying=false;
const templ=()=>$('template').value as TemplateId,mode=()=>$('motion').value,complete=()=>slots.slice(0,n).every(Boolean),speed=()=>+$('speed').value||1,pow=()=>+$('power').value/100;
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
// English / Français. Keys are the English text; missing keys fall back to English.
const FR:Record<string,string>={"New":"Nouveau","Export":"Exporter","Artwork":"Images","Examples":"Exemples","2 parts":"2 parties","3 parts":"3 parties","Add images":"Ajouter des images","Add artwork":"Ajouter des images","Drag and drop or browse":"Glisse-dépose ou parcours tes fichiers","Split strip":"Découper la bande","Split strip into {0} stages":"Découper la bande en {0} étapes","Fill empty stages with this image":"Remplir les étapes vides avec cette image","Stage 1 crop":"Recadrage de l’étape 1","Stage {0} crop":"Recadrage de l’étape {0}","Reset":"Réinitialiser","Circle crop":"Recadrage rond","Stage {0}":"Étape {0}","Choose image":"Choisir une image","Move stage {0} up":"Monter l’étape {0}","Move stage {0} down":"Descendre l’étape {0}","Replace stage {0}":"Remplacer l’étape {0}","Remove stage {0}":"Retirer l’étape {0}","Preview":"Aperçu","Toggle transparency grid":"Afficher ou masquer la grille de transparence","Expand preview":"Agrandir l’aperçu","Exit expanded view":"Quitter la vue agrandie","Skin animation preview":"Aperçu de l’animation du skin","Choose artwork to preview":"Choisis des images pour voir l’aperçu","Pause":"Pause","Play":"Lecture","Preview position":"Position dans l’aperçu","Playback and export speed":"Vitesse de lecture et d’exportation","0.5×":"0,5×","0.75×":"0,75×","1.5×":"1,5×","Hold (sec)":"Maintien (s)","Stage {0} / {1}":"Étape {0} / {1}","Add {0} more":"Encore {0} à ajouter","Level 3 · Legendary cycle":"Niveau 3 · cycle légendaire","Promo cycle":"Cycle Promo","Full cycle · 2 parts":"Cycle complet · 2 parties","Full evolution cycle":"Cycle d’évolution complet","Level 3 · fast cycle":"Niveau 3 · cycle rapide","Level up & down · 1 → 2 → 3 → 2":"Monter et descendre · 1 → 2 → 3 → 2","Timed crossfade":"Fondu enchaîné minuté","Selected stage + effects":"Étape choisie + effets","Level 3 uses two brightness passes on stage 3.":"Le niveau 3 utilise deux passes de luminosité sur l’étape 3.","Fire Giant artwork layout with SnackShark motion.":"Disposition des images de Fire Giant avec le mouvement de SnackShark.","Promo timing with regular Fire Dragon overlays. Promo sheets not included.":"Minutage Promo avec les superpositions du Fire Dragon régulier. Feuilles Promo non incluses.","Anniversary effects use the scaled reference sheet.":"Les effets du 10e anniversaire utilisent la feuille de référence agrandie.","Lightning appears as stage 3 takes over.":"L’éclair apparaît quand l’étape 3 prend le relais.","Extra transition effects use the Fire Dragon overlays.":"Les effets de transition supplémentaires utilisent les superpositions du Fire Dragon.","Effects":"Effets","Maxed":"Au max","Skin preset":"Préréglage du skin","Motion template":"Modèle d’animation","Layers":"Calques","Clear all":"Tout désactiver","Effect intensity":"Intensité des effets","Fine-tune layers":"Ajuster les calques","Regular · Mystery":"Régulier · Mystère","Evolution":"Évolution","Legendary · Bone King":"Légendaire · Bone King","Special":"Spécial","Battle":"Combat","Season":"Saison","10th Anniversary":"10e anniversaire","Fire Giant · adapted":"Fire Giant · adapté","Fire Dragon · Promo motion":"Fire Dragon · mouvement Promo","Gold sweep":"Balayage doré","Mystery shine":"Éclat mystère","Lightning":"Éclairs","Glow ring":"Anneau lumineux","Light rays":"Rayons de lumière","Particles":"Particules","Power flash":"Flash de puissance","Gold arc 1":"Arc doré 1","Gold arc 2":"Arc doré 2","Gold arc 3":"Arc doré 3","Glass":"Verre","Strobe":"Stroboscope","Orbit":"Orbite","Star":"Étoile","Bubble 1":"Bulle 1","Bubble 2":"Bulle 2","Brightness pass 1":"Passe de luminosité 1","Brightness pass 2":"Passe de luminosité 2","Offline editor":"Éditeur hors ligne","Loading built-in effects…":"Chargement des effets intégrés…","Template notes":"Notes sur les modèles","Choose an image under 48 megapixels.":"Choisis une image de moins de 48 mégapixels.","Split {0} stages.":"Bande découpée en {0} étapes.","The fourth area is reserved for effects.":"La quatrième zone est réservée aux effets.","Stage 3 is kept until you replace the set or start over.":"L’étape 3 est gardée jusqu’à ce que tu remplaces l’ensemble ou que tu recommences.","Add or replace any stage.":"Ajoute ou remplace n’importe quelle étape.","Example: {0} · Add your own images or replace a stage.":"Exemple : {0} · Ajoute tes propres images ou remplace une étape.","{0} parts":"{0} parties","Replace your current artwork with this example?":"Remplacer tes images actuelles par cet exemple?","Choose two or three images at a time.":"Choisis deux ou trois images à la fois.","Reading your artwork…":"Lecture de tes images…","Replace a stage to add more artwork.":"Remplace une étape pour ajouter d’autres images.","All {0} stages loaded. Select a stage to adjust its crop.":"Les {0} étapes sont chargées. Choisis une étape pour ajuster son recadrage.","Add the remaining stages or reuse one image.":"Ajoute les étapes qui restent ou réutilise une image.","Could not load artwork. Use a PNG, WebP or JPEG.":"Impossible de charger l’image. Utilise un PNG, WebP ou JPEG.","Preset applied. Your current artwork stays in place.":"Préréglage appliqué. Tes images actuelles restent en place.","Clear this artwork to start a new skin?":"Effacer ces images pour commencer un nouveau skin?","Choose artwork to begin.":"Choisis des images pour commencer.","Image reused. Crop each stage independently to create a zoom effect.":"Image réutilisée. Recadre chaque étape séparément pour créer un effet de zoom.","Could not start the editor:":"Impossible de démarrer l’éditeur :","Try an example":"Essaie un exemple","Close":"Fermer","Loading an example replaces the current artwork and effect settings.":"Charger un exemple remplace les images et les réglages d’effets actuels.","Use two or three images, or add one and fill the remaining stages. Add a horizontal 2:1, 3:1 or 4:1 strip on its own to split it. Select the Anniversary template first for its padded layout. Choose a stage to crop it. Return to the full cycle to export all stages.":"Utilise deux ou trois images, ou ajoutes-en une et remplis les étapes qui restent. Ajoute une bande horizontale 2:1, 3:1 ou 4:1 toute seule pour la découper. Choisis d’abord le modèle 10e anniversaire pour sa disposition avec marges. Choisis une étape pour la recadrer. Reviens au cycle complet pour exporter toutes les étapes.","Motion and opacity are sampled at 60 fps from the supplied Spine files. The editor draws them locally. Each preset is an editable combination, not a game unlock. Legendary uses Bone King’s Level 3 sequence, including two brightness passes. Layer intensity is adjustable.":"Le mouvement et l’opacité sont échantillonnés à 60 i/s à partir des fichiers Spine fournis. L’éditeur les dessine localement. Chaque préréglage est une combinaison modifiable, pas un déblocage dans le jeu. Légendaire utilise la séquence niveau 3 de Bone King, avec deux passes de luminosité. L’intensité des calques est réglable.","SnackShark and Orange Dragon use two pictures. Fire Giant uses the supplied two-slot layout with SnackShark motion. Fire Dragon and Anniversary include three-stage transitions, lightning, particles and glow. The Anniversary sheet is scaled up from 574 × 143.":"SnackShark et Orange Dragon utilisent deux images. Fire Giant utilise la disposition à deux emplacements fournie, avec le mouvement de SnackShark. Fire Dragon et 10e anniversaire incluent des transitions en trois étapes, des éclairs, des particules et de la lueur. La feuille du 10e anniversaire est agrandie à partir de 574 × 143.","Promo motion uses the Fire Dragon Promo skeleton with regular Fire Dragon overlays in place of the two missing Promo texture sheets.":"Le mouvement Promo utilise le squelette Fire Dragon Promo avec les superpositions du Fire Dragon régulier à la place des deux feuilles de textures Promo manquantes.","GIF reduces colors. APNG preserves full color and alpha. The ZIP includes artwork and Spine ingredients; custom layer mixes are rendered into the animated downloads, not merged into a new skeleton.":"Le GIF réduit les couleurs. L’APNG garde toutes les couleurs et la transparence. Le ZIP contient les images et les fichiers Spine; les mélanges de calques personnalisés sont intégrés aux téléchargements animés, pas fusionnés dans un nouveau squelette.","Export skin":"Exporter le skin","File name":"Nom du fichier","Resolution":"Résolution","Frame rate":"Fréquence d’images","Transparent background":"Fond transparent","Optimize GIF":"Optimiser le GIF","Lossless APNG":"APNG sans perte","Current frame PNG":"PNG de l’image actuelle","Stage PNG":"PNG de l’étape","Stage {0} PNG":"PNG de l’étape {0}","Art strip PNG":"PNG de la bande d’images","Template ZIP":"ZIP des modèles","Animations use the preview mode and speed. Stage PNGs and strips contain the cropped artwork without effects.":"Les animations utilisent le mode et la vitesse de l’aperçu. Les PNG d’étapes et les bandes contiennent les images recadrées, sans effets.","Cancel":"Annuler","{0} frames":"{0} images","Stage {0} only":"Étape {0} seulement","Preparing download…":"Préparation du téléchargement…","More than 600 frames. Choose a lower frame rate or shorter hold.":"Plus de 600 images. Choisis une fréquence d’images plus basse ou un maintien plus court.","Export canceled.":"Exportation annulée.","Rendering {0} · {1} / {2}":"Rendu {0} · {1} / {2}","Ready":"Prêt","MB":"Mo","artwork.png: clean horizontal strip. The last 512px are intentionally empty for three-stage sets.":"artwork.png : bande horizontale propre. Les derniers 512 px sont vides exprès pour les ensembles à trois étapes.","stages/: 512 px crops without overlays. preview.json: exact editor settings and layer selections.":"stages/ : recadrages de 512 px sans superpositions. preview.json : réglages exacts de l’éditeur et calques choisis.","templates/: Spine inputs with custom artwork. Use the atlas inside the same folder as the skeleton.":"templates/ : fichiers Spine avec tes images. Utilise l’atlas qui se trouve dans le même dossier que le squelette.","Animations are composited in the editor. The ZIP does not compile a new Spine rig or change any game account.":"Les animations sont composées dans l’éditeur. Le ZIP ne compile pas de nouveau rig Spine et ne modifie aucun compte de jeu.","To save the final layered animation, export GIF or APNG in the editor.":"Pour garder l’animation finale avec tous ses calques, exporte un GIF ou un APNG dans l’éditeur.","Fire Giant slots use a name-adapted SnackShark motion JSON. No original Fire Giant skeleton was provided.":"Les emplacements Fire Giant utilisent le JSON de mouvement de SnackShark avec les noms adaptés. Aucun squelette Fire Giant original n’a été fourni.","ADAPTED Promo: both original source sheets were missing. This ZIP repacks the regular Fire Dragon effects at Promo coordinates with a glow outline. It is not the native Promo artwork. Use GIF/APNG for the exact editor appearance.":"Promo ADAPTÉ : les deux feuilles sources originales manquaient. Ce ZIP réemballe les effets du Fire Dragon régulier aux coordonnées Promo avec un contour lumineux. Ce n’est pas l’image Promo d’origine. Utilise le GIF ou l’APNG pour l’apparence exacte de l’éditeur.","Additional effects on other rigs can reference a Fire Dragon effects sheet. The extra art slot is filled with stage 2 on two-part sets.":"Les effets ajoutés sur d’autres rigs peuvent utiliser une feuille d’effets Fire Dragon. L’emplacement d’image en trop est rempli avec l’étape 2 pour les ensembles à deux parties.","No in-game acceptance or rewards are implied.":"Aucune acceptation ni récompense dans le jeu n’est sous-entendue."};
let lang='en',statusNow:[Msg,boolean]|null=null,messageNow:[Msg,boolean]|null=null;
const tr=(k:string,...a:(string|number)[])=>{const s=lang==='fr'&&Object.prototype.hasOwnProperty.call(FR,k)?FR[k]:k;return a.length?s.replace(/\{(\d)\}/g,(_m:string,i:string)=>String(a[+i])):s};
const num=(v:number,d:number)=>{const s=(+v).toFixed(d);return lang==='fr'?s.replace('.',','):s};
const pct=(v:number|string)=>v+(lang==='fr'?' %':'%');
const mk=<K extends keyof HTMLElementTagNameMap>(tag:K,cls:string,key:string)=>{const e=make(tag,cls,tr(key));e.dataset['k']=key;return e};
const artName=(s:Art)=>s.ex?tr(T[s.ex])+' '+s.no:s.name;
const staticText:[node:Text,lead:string,key:string,trail:string][]=[],staticAttr:[el:Element,attr:string,key:string][]=[];
function captureStatic(){
 for(const root of $$('header,main,footer,dialog')){
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  for(let t=w.nextNode() as Text|null;t;t=w.nextNode() as Text|null){const k=t.data.trim();if(k&&Object.prototype.hasOwnProperty.call(FR,k))staticText.push([t,t.data.match(/^\s*/)![0],k,t.data.match(/\s*$/)![0]])}
  for(const el of [root,...root.querySelectorAll('[title],[aria-label]')])for(const a of ['title','aria-label']){const v=el.getAttribute(a);if(v&&Object.prototype.hasOwnProperty.call(FR,v))staticAttr.push([el,a,v])}
 }
}
function initialLang(){try{const s=localStorage.getItem('mystery-skin-maker-lang');if(s==='en'||s==='fr')return s}catch{}return /^fr\b/i.test(navigator.language||'')?'fr':'en'}
function paintStatus(){if(!statusNow)return;const [t,e]=statusNow;$('status').textContent=typeof t==='function'?t():t;$('status').classList.toggle('err',e)}
function status(t:Msg,e=false){statusNow=[t,e];paintStatus()}
function outputs(){for(const k of Object.keys(fx)){const r=$(`mix-${k}`);(r.previousElementSibling as HTMLOutputElement).value=pct(r.value)}$('powerVal').value=pct($('power').value)}
function setLang(l:string,save=true){
 lang=l==='fr'?'fr':'en';document.documentElement.lang=lang==='fr'?'fr-CA':'en';
 if(save)try{localStorage.setItem('mystery-skin-maker-lang',lang)}catch{}
 for(const b of $$('#lang button')){const on=b.dataset['lang']===lang;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))}
 for(const [t,lead,k,trail] of staticText)t.data=lead+tr(k)+trail;
 for(const [el,a,k] of staticAttr)el.setAttribute(a,tr(k));
 paintStatus();
 if(!ready)return;
 for(const el of $$('[data-k]')){const f=el.firstChild,v=tr(el.dataset['k']??'');if(f instanceof Text)f.data=v;else el.prepend(v)}
 for(const o of $('type').options)o.text=tr(typeLabels[o.value]);
 for(const o of $('template').options)o.text=tr(T[o.value]);
 const m=mode();setMotions();$('motion').value=m;$('holdLabel').hidden=!['timed','rise'].includes(mode());
 $('examples').replaceChildren();initExamples();
 outputs();redraw();play(playing);
 $('focus').title=tr(document.querySelector('.center')!.classList.contains('big')?'Exit expanded view':'Expand preview');
 paintMessage();
}
async function img(src:string){const im=new Image;im.src=src;await im.decode();return im}
async function imageOf(file:File){let url=URL.createObjectURL(file);try{const im=await img(url);if(im.naturalWidth*im.naturalHeight>48000000)throw Error('Choose an image under 48 megapixels.');return im}finally{URL.revokeObjectURL(url)}}
async function loadAssets(){
 const web=(s:string)=>img('data:image/webp;base64,'+s);
 await Promise.all((['bone','fire','evo','dragon','shark','gold','myst','nordic'] as const).map(async id=>{
  if(id==='nordic'){bank[id]=await web(DB.nordic);return}
  const d=DB[id],page=d.pages[0],sheet=canvas(...page.size),ctx=sheet.getContext('2d')!;bank[id]=sheet;ctx.imageSmoothingQuality='high';
  if(d.img)ctx.drawImage(await web(d.img),0,0,sheet.width,sheet.height);
  else for(const [i,url] of d.imgs!.entries())ctx.drawImage(await web(url),512*i,0,512,512);
  sprites[id]={};for(const [name,[x,y,w,h,r]] of Object.entries(page.regions)){
   const c=canvas(w,h),z=c.getContext('2d')!;z.save();
   if(r){z.translate(w,0);z.rotate(Math.PI/2);z.drawImage(sheet,x,y,h,w,0,0,h,w)}else z.drawImage(sheet,x,y,w,h,0,0,w,h);z.restore();
   sprites[id]![name]=c;
  }
 }));
 for(const id of ['bone','fire','evo','shark','dragon','nordic'] as const){
  const items=id==='nordic'?[0,1,2].map(i=>{const c=canvas(256);c.getContext('2d')!.drawImage(bank['nordic']!,256*i,0,256,256,0,0,256,256);return c}):Object.values(sprites[id]).slice(0,['shark','dragon'].includes(id)?2:3);
  exampleSets[id]=items.map((im,i)=>Object.assign(newArt(im,T[id]+' '+(i+1)),{ex:id,no:i+1}));
 }
}
function newArt(im:Pic,name:string):Art{return {im,name,x:0,y:0,zoom:1}}
function crop(s:Art|null,size=512,round=false){
 const c=canvas(size),z=c.getContext('2d')!;if(!s)return c;
 const w=s.im.naturalWidth||s.im.width,h=s.im.naturalHeight||s.im.height,f=Math.max(size/w,size/h)*s.zoom;
 if(round){z.beginPath();z.arc(size/2,size/2,size/2,0,Math.PI*2);z.clip()}
 z.imageSmoothingQuality='high';z.drawImage(s.im,(size-w*f)*(1-s.x/100)/2,(size-h*f)*(1-s.y/100)/2,w*f,h*f);return c
}
function art(i:number,round=false){const key=i+'-'+round;if(!artCache.has(key))artCache.set(key,crop(slots[i]??null,512,round));return artCache.get(key)!}
function tinted(id:string,name:string,color:number){
 const src=sprites[id]![name];if(!src||color===16777215)return src;
 const key=id+':'+name+':'+color;if(tints.has(key))return tints.get(key)!;
 const c=canvas(src.width,src.height),z=c.getContext('2d')!;z.drawImage(src,0,0);
 const a=z.getImageData(0,0,c.width,c.height),buf=a.data,r=(color>>16)/255,g=(color>>8&255)/255,b=(color&255)/255;
 for(let j=0;j<buf.length;j+=4){buf[j]*=r;buf[j+1]*=g;buf[j+2]*=b}z.putImageData(a,0,0);
 if(tints.size>=200)tints.delete(tints.keys().next().value as string);tints.set(key,c);return c;
}
// Motion tables store the actual Spine slot, region, blend, alpha, tint and
// affine transform, sampled at 60 fps. No runtime, remote requests or GPU required.
const checked=(k:string)=>$(`fx-${k}`).checked,level=(k:string)=>checked(k)?pow()*(+$(`mix-${k}`).value/100):0;
const hold=()=>clamp(parseFloat($('hold').value)||1,.25,5);
const fxMap:Record<string,number>={'Effect':0,'Strobic effect':1,'CircularLight':2,'ShineGlow':3,'Particle_1':4,'Particle_2':5};
function frame(id:MotionId,name:string,time:number){
 const d=DB[id],ff=d.clips[name]!;return ff[clamp(Math.round(time*60),0,ff.length-1)]!.map(j=>d.draw[j]!)
}
function lengthOf(id:MotionId,name:string){return (DB[id].clips[name]!.length-1)/60}
const realId=(id:TemplateId):MotionId=>id==='giant'?'shark':id;
const equip=(id:string)=>id==='bone'?'Level_3':id==='promo'?'Promo_Idle':n===2?'FullAnimation_2sec':'Skin_Equipped';
function sequence():Seg[]{
 const id=realId(templ()),m=mode();
 if(m==='stage')return [{dt:checked('myst')?10/3:checked('gold')?2:3,i:selected}];
 if(m==='timed')return Array.from({length:n},(_,i)=>({dt:hold()+.22,i,timed:true}));
 if(m==='rise'){
  const a:Seg[]=[];for(const [i,j] of [[1,2],[2,3],[3,2],[2,1]] as const){
   const key='Skin_Transition_'+i+'_'+j;a.push({i:i-1,dt:hold()},{key,dt:lengthOf(id,key)})
  }return a;
 }
 const key=m==='full'?equip(id):m;return [{key,dt:lengthOf(id,key)}]
}
function duration(){return sequence().reduce((a,b)=>a+b.dt,0)}
function stamp(z:CanvasRenderingContext2D,source:CanvasImageSource|undefined,data:DrawRow,weight=1,scale=1){
 const [,,blend,alpha,,a,b,c,d,x,y]=data;if(!source||alpha*weight<=.0001||(a===0&&b===0))return;
 z.save();z.globalAlpha=clamp(weight*alpha,0,1);z.globalCompositeOperation=blend?'lighter':'source-over';
 z.transform(a*scale,b*scale,c*scale,d*scale,256+(x-256)*scale,256+(y-256)*scale);
 z.drawImage(source,-.5,-.5,1,1);z.restore();
}
function artIndex(name:string){
 if(/^[ABC](_Round)?$/.test(name))return name.charCodeAt(0)-65;
 if(name.startsWith('Skins/'))return +name.slice(-1)-1;
 return -1
}
function evolutionFx(z:CanvasRenderingContext2D,id:MotionId,rows:DrawRow[],index:number){
 for(const r of rows){
  const [name,key]=r;
  if(name.includes('_Bright_')){
   if($(`flash${name.slice(-1)}`).checked)stamp(z,art(index),r,level('flash'));continue;
  }
  if(artIndex(key)>=0)continue;
  const k=key.startsWith('FX_SingleLightning')?'bolt':key==='Glow_Circle'?'ring':key==='Glow_Shine'?'rays':key==='Particles'?'dust':null;
  if(k&&level(k)>0)stamp(z,tinted(id,key,r[4]),r,level(k))
 }
}
function overlay(z:CanvasRenderingContext2D,id:'gold'|'myst',clip:string,t:number,scale:number){
 const amount=level(id);if(!amount)return;
 for(const r of frame(id,clip,t)){
  const i=id==='gold'?+r[0].slice(-1)-1:fxMap[r[0]]!;
  if($(`part-${id}${i}`).checked)stamp(z,tinted(id,r[1],r[4]),r,amount,scale)
 }
}
function drawAt(time:number,target=$('view'),transparent=$('transparent').checked){
 const z=target.getContext('2d',{willReadFrequently:true})!,square=target.width,round=$('circle').checked;
 z.clearRect(0,0,square,square);z.save();z.scale(square/512,square/512);z.imageSmoothingQuality='high';
 if(!transparent){z.fillStyle='#10131d';z.fillRect(0,0,512,512)}
 if(round){z.beginPath();z.arc(256,256,256,0,2*Math.PI);z.clip()}
 if(!complete()){if(slots[selected])z.drawImage(art(selected),0,0);z.restore();return selected}
 const id=realId(templ()),seq=sequence(),d=duration(),t=clamp(time,0,d),progress=t/d;
 let local=t,seg=seq[0];for(const item of seq){seg=item;if(local<item.dt||item===seq.at(-1))break;local-=item.dt}
 let index=seg.i??0,rows:DrawRow[]=[];
 if(seg.key){
  rows=frame(id,seg.key,local);
  for(const r of rows){const i=artIndex(r[1]);if(i<0||r[0].includes('Bright'))continue;
   stamp(z,art(i,id==='promo'),r);if(r[3]>=.5)index=i;
  }
 }else{
  z.drawImage(art(index),0,0);
  if(seg.timed&&local>hold()){const next=(index+1)%n;z.globalAlpha=clamp((local-hold())/.22,0,1);z.drawImage(art(next),0,0);if(z.globalAlpha>=.5)index=next;z.globalAlpha=1}
 }
 const native=id==='evo'||id==='fire',base=native?id:'fire';
 if(native&&(mode()==='full'||mode()==='rise'))evolutionFx(z,base,rows,2);
 else{
  const stock=frame(base,'Skin_Equipped',progress*lengthOf(base,'Skin_Equipped'));
  if(id==='bone'&&mode()==='full'){
   evolutionFx(z,base,stock.filter(x=>!x[0].includes('Bright')),index);
   evolutionFx(z,base,rows,2)
  }else evolutionFx(z,base,stock,index);
 }
 overlay(z,'gold','A',(progress*Math.max(1,Math.round(d/2))%1)*2,1);
 overlay(z,'myst','animation',(progress*Math.max(1,Math.round(d/(10/3)))%1)*10/3,.83);
 z.restore();return index;
}
function update(){
 if(!ready||busy)return;
 const ok=complete(),d=duration();clock=clamp(clock,0,d);const current=drawAt(clock);$('seek').value=String(10000*clock/d);
 $('counter').textContent=num(clock/speed(),2)+' / '+num(d/speed(),2)+' s';
 $('stageStatus').textContent=ok?tr('Stage {0} / {1}',current+1,n):tr('Add {0} more',slots.slice(0,n).filter(x=>!x).length);
 $('empty').hidden=!!slots[selected]||ok;
 [...$('jump').children].forEach((b,i)=>b.classList.toggle('current',i===current))
}
function play(v:boolean){playing=v&&complete();last=performance.now();$('play').replaceChildren(icon(playing?'pause':'play'));$('play').title=tr(playing?'Pause':'Play');$('play').setAttribute('aria-label',$('play').title)}
function restart(auto=true){clock=0;play(auto);update()}
function tick(now:number){if(playing&&!busy&&!loading&&!document.hidden&&now-last>=1000/60-1){clock=(clock+Math.min((now-last)*.001,.12)*speed())%duration();last=now;update()}requestAnimationFrame(tick)}
function toggle(label:string,id:string,parent:HTMLElement,thumb?:HTMLCanvasElement){
 const lab=make('label','toggle'+(thumb?' layer':'')),cb=make('input');cb.type='checkbox';cb.id=id;cb.checked=true;
 if(thumb)lab.append(thumb);lab.append(mk('span','',label),cb);parent.append(lab);cb.onchange=update;return cb
}
function initLayers(){
 for(const [v,label] of Object.entries(typeLabels))$('type').add(new Option(tr(label),v));
 for(const [k,[label,id,name]] of Object.entries(fx)){
  const c=canvas(82),z=c.getContext('2d')!;z.fillStyle='#10121a';z.fillRect(0,0,82,82);
  z.globalCompositeOperation='lighter';z.drawImage(sprites[id]![name]!,5,5,72,72);
  toggle(label,'fx-'+k,$('layers'),c);
  const lab=mk('label','',label),r=make('input'),out=make('output');r.type='range';r.min='0';r.max='100';r.value='100';r.id='mix-'+k;
  r.oninput=()=>{out.value=pct(r.value);update()};out.value=pct(100);lab.append(out,r);$('fine').append(lab);
 }
 for(const [k,parts] of Object.entries(fine)){
  $('fine').append(mk('h3','subhead',fx[k]![0]));
  parts.forEach((label,i)=>toggle(label,'part-'+k+i,$('fine')))
 }
 $('fine').append(mk('h3','subhead','Power flash'));for(let i=1;i<=2;i++)toggle('Brightness pass '+i,'flash'+i,$('fine'));
}
function resetFx(){
 for(const k of Object.keys(fx)){$(`fx-${k}`).checked=defaults[$('type').value]!.includes(k);const r=$(`mix-${k}`);r.value=String(({rays:36,ring:80,flash:$('type').value==='legendary'?100:30,dust:85} as Record<string,number>)[k]||100);(r.previousElementSibling as HTMLOutputElement).value=pct(r.value)}
 $$<HTMLInputElement>('#fine input[type=checkbox]').forEach(i=>i.checked=true);
 $('power').value=$('type').value==='legendary'?'45':'65';$('powerVal').value=pct($('power').value);update()
}
function setMotions(){
 const m=$('motion'),id=templ();m.replaceChildren(new Option(tr(id==='bone'?'Level 3 · Legendary cycle':id==='promo'?'Promo cycle':n===2?'Full cycle · 2 parts':'Full evolution cycle'),'full'));
 if(n===2)m.add(new Option(tr('Level 3 · fast cycle'),'Level_3'));
 if(id==='fire'||id==='evo')m.add(new Option(tr('Level up & down · 1 → 2 → 3 → 2'),'rise'));
 m.add(new Option(tr('Timed crossfade'),'timed'));m.add(new Option(tr('Selected stage + effects'),'stage'));
 $('holdLabel').hidden=true;
 $('hint').textContent=tr(({bone:'Level 3 uses two brightness passes on stage 3.',giant:'Fire Giant artwork layout with SnackShark motion.',promo:'Promo timing with regular Fire Dragon overlays. Promo sheets not included.',evo:'Anniversary effects use the scaled reference sheet.',fire:'Lightning appears as stage 3 takes over.'} as Partial<Record<string,string>>)[id]||'Extra transition effects use the Fire Dragon overlays.');
}
function setup(count:number,id:string){
 n=count;selected=clamp(selected,0,n-1);
 $$('#parts button').forEach(b=>{b.classList.toggle('active',+(b.dataset['n']??'')===n);b.setAttribute('aria-pressed',String(+(b.dataset['n']??'')===n))});
 $('template').replaceChildren();for(const k of n===2?['shark','dragon','giant']:['bone','fire','evo','promo'])$('template').add(new Option(tr(T[k]),k));
 $('template').value=id;setMotions();$('uploadLabel').dataset['k']='Add artwork';$('uploadLabel').textContent=tr('Add artwork');
}
function preset(id:string){
 $('type').value=id;
 if(id==='regular')setup(2,'shark');
 if(id==='evolution')setup(3,'fire');
 if(id==='legendary')setup(3,'bone');
 resetFx();redraw();restart()
}
function syncCrop(){
 const s=slots[selected];$('crop').disabled=!s;$('reset').disabled=!s;$('editLabel').textContent=tr('Stage {0} crop',selected+1);
 for(const k of ['zoom','x','y'] as const){let v=s?s[k]:(k==='zoom'?1:0);$(k).value=String(v);$(`${k}Val`).value=pct(Math.round(v*(k==='zoom'?100:1)))}
 if(s){const dim=[s.im.naturalWidth||s.im.width,s.im.naturalHeight||s.im.height];$('x').disabled=s.zoom===1&&dim[0]<=dim[1];$('y').disabled=s.zoom===1&&dim[1]<=dim[0]}
}
function selectStage(i:number){
 if(!slots[i])return replace(i);
 selected=i;$('motion').value='stage';$('holdLabel').hidden=true;redraw();restart(false)
}
function replace(i:number){if(loading||busy)return;replacing=i;$('replaceArt').click()}
function swapped(i:number,j:number){[slots[i],slots[j]]=[slots[j],slots[i]];selected=j;redraw();restart()}
function stripParts(s:Art|null|undefined){
 if(!s)return 0;
 const ratio=(s.im.naturalWidth||s.im.width)/(s.im.naturalHeight||s.im.height);
 return Math.abs(ratio-2)<.05?2:(Math.abs(ratio-3)<.05||Math.abs(ratio-4)<.05?3:0)
}
function splitStrip(){
 const s=slots[selected],count=stripParts(s);
 if(!count||!s)return;
 const im=s.im,w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;
 const padded=w/h>3.5;
 const cut=padded&&templ()==='evo'?[10,532,1054].map(x=>x*w/2048):Array.from({length:count},(_,i)=>i*w/(padded?4:count));
 const images=cut.map((x,i)=>{
  const side=Math.max(1,Math.round(h)),c=canvas(side);
  c.getContext('2d')!.drawImage(im,x,0,w/(padded?4:count),h,0,0,side,side);
  return newArt(c,artName(s)+' · '+(i+1))
 });
 if(count!==n){$('type').value=count===2?'regular':'evolution';setup(count,count===2?'shark':'fire');resetFx()}
 slots=[null,null,null];images.forEach((item,i)=>slots[i]=item);selected=0;example=false;setMotions();redraw();restart();status(()=>tr('Split {0} stages.',count)+(padded?' '+tr('The fourth area is reserved for effects.'):''))
}
function redraw(){
 artCache.clear();$('stages').replaceChildren();$('jump').replaceChildren();
 for(let i=0;i<n;i++){
  const s=slots[i],row=make('div','slot'+(i===selected?' selected':'')),open=make('button','open'),text=make('span','grow',tr('Stage {0}',i+1)),filename=make('span','filename',s?artName(s):tr('Choose image'));
  filename.title=filename.textContent;text.append(filename);const ph=make('span','placeholder');ph.append(icon('plus'));
  open.append(s?crop(s,120,true):ph,text);open.onclick=()=>selectStage(i);row.append(open);
  if(s){
   const arrows=make('div','arrows');
   if(i>0)arrows.append(button(tr('Move stage {0} up',i+1),'up',()=>swapped(i,i-1)));
   if(i<n-1)arrows.append(button(tr('Move stage {0} down',i+1),'down',()=>swapped(i,i+1)));
   row.append(arrows,button(tr('Replace stage {0}',i+1),'swap',()=>replace(i)),button(tr('Remove stage {0}',i+1),'close',()=>{slots[i]=null;selected=first();example=false;redraw();restart(false)}));
  }
  $('stages').append(row);
  const b=make('button');if(s)b.append(crop(s,96,true));b.append(tr('Stage {0}',i+1));b.onclick=()=>selectStage(i);$('jump').append(b)
 }
 syncCrop();
 const ok=complete(),parts=stripParts(slots[selected]);$('split').hidden=!parts||slots.slice(0,n).filter(Boolean).length!==1;
 $('split').textContent=tr('Split strip into {0} stages',parts);
 $('fill').hidden=ok||!slots.slice(0,n).some(Boolean);
 for(const id of ['export','play','seek','motion','speed'] as const)$(id).disabled=!ok;
 if(!ok)play(false);update()
}
const first=()=>Math.max(0,slots.slice(0,n).findIndex(Boolean));
function changeParts(count:number){
 if(n===count)return;
 if(example){loadDemo(count===2?'shark':'fire');return}
 preset(count===2?'regular':'evolution');status(()=>tr(count===2?'Stage 3 is kept until you replace the set or start over.':'Add or replace any stage.'))
}
function loadDemo(id:string){
 const group=exampleSets[id]!;slots=[null,null,null];group.forEach((s,i)=>slots[i]={...s});selected=0;example=true;
 $('type').value=id==='bone'?'legendary':group.length===2?'regular':'evolution';
 setup(group.length,id==='nordic'?'fire':id);resetFx();redraw();restart();status(()=>tr('Example: {0} · Add your own images or replace a stage.',tr(T[id])));
}
function initExamples(){
 for(const [id,group] of Object.entries(exampleSets)){
  const b=make('button'),title=make('span','',tr(T[id]));title.append(make('small','',tr('{0} parts',group.length)));b.append(title,...group.map(s=>crop(s,96,true)));
  b.onclick=()=>{if(!example&&slots.some(Boolean)&&!confirm(tr('Replace your current artwork with this example?')))return;loadDemo(id);$('demo').close()};$('examples').append(b)
 }
}
async function addFiles(files:File[],index:number|null=null){
 if(busy||loading||!files.length)return;
 if(files.length>3)return status(()=>tr('Choose two or three images at a time.'),true);
 loading=true;play(false);status(()=>tr('Reading your artwork…'));$('export').disabled=true;document.querySelector('main')!.inert=true;
 try{
  const items=await Promise.all(files.map(async file=>newArt(await imageOf(file),file.name)));
  if(index!=null){slots[index]=items[0]!;selected=index}
  else if(items.length>=2&&!(items.length===2&&n===3&&!example&&slots.slice(0,n).filter(Boolean).length===1)){
   if(items.length!==n){$('type').value=items.length===3?'evolution':'regular';setup(items.length,items.length===3?'fire':'shark');resetFx()}
   slots=[null,null,null];items.forEach((s,i)=>slots[i]=s);selected=0
  }else{
   if(example||complete())slots=[null,null,null];
   for(const s of items){const empty=slots.slice(0,n).findIndex(x=>!x);if(empty<0)throw Error('Replace a stage to add more artwork.');slots[empty]=s;selected=empty}
  }
  example=false;$('motion').value='full';$('holdLabel').hidden=true;
  {const all=complete(),count=n;status(()=>all?tr('All {0} stages loaded. Select a stage to adjust its crop.',count):tr('Add the remaining stages or reuse one image.'))}
 }catch(e){status(()=>tr('Could not load artwork. Use a PNG, WebP or JPEG.')+' '+tr((e as Error).message),true)}
 finally{loading=false;document.querySelector('main')!.inert=false;redraw();restart()}
}
function bind(){
 const introBtn=$('introControl');
 function showIntro(open:boolean){
  introBtn.setAttribute('aria-expanded',String(open));
  $('introText').hidden=!open;
  introBtn.title=open?'Collapse intro / Réduire l’introduction':'Show intro / Afficher l’introduction';
  introBtn.setAttribute('aria-label',introBtn.title);
 }
 showIntro(true);
 introBtn.onclick=()=>showIntro($('introText').hidden);
 $('split').onclick=splitStrip;
 $('type').onchange=()=>{const id=$('type').value;if(example&&['regular','legendary','evolution'].includes(id)){loadDemo(({regular:'shark',legendary:'bone',evolution:'fire'} as Record<string,string>)[id]!);return}preset(id);status(()=>tr('Preset applied. Your current artwork stays in place.'))};
 $('template').onchange=()=>{const id=templ();$('type').value=n===2?'regular':id==='bone'?'legendary':'evolution';setMotions();resetFx();restart()};
 $$('#parts button').forEach(b=>b.onclick=()=>changeParts(+(b.dataset['n']??'')));
 $('new').onclick=()=>{if(busy||loading||(!example&&slots.some(Boolean)&&!confirm(tr('Clear this artwork to start a new skin?'))))return;
 slots=[null,null,null];example=false;selected=0;$('name').value='Mystery-Skin';setMotions();redraw();status(()=>tr('Choose artwork to begin.'))};
 $('samples').onclick=()=>$('demo').showModal();$('info').onclick=()=>$('help').showModal();
 $$('.close').forEach(b=>b.onclick=()=>{if(!busy)b.closest('dialog')!.close()});
 $('fill').onclick=()=>{const s=slots[selected]||slots[first()];if(!s)return;for(let i=0;i<n;i++)if(!slots[i])slots[i]={...s};example=false;redraw();$('motion').value='full';$('holdLabel').hidden=true;restart();status(()=>tr('Image reused. Crop each stage independently to create a zoom effect.'))};
 $('artFile').onchange=e=>{const t=e.target as HTMLInputElement;addFiles([...t.files!]);t.value=''};
 $('drop').onclick=()=>$('artFile').click();$('replaceArt').onchange=e=>{const t=e.target as HTMLInputElement;addFiles([...t.files!],replacing);t.value=''};
 document.ondragover=e=>{e.preventDefault();if(!$('out').open)$('drop').classList.add('drag')};
 document.ondragleave=()=>$('drop').classList.remove('drag');
 document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');if(!document.querySelector('dialog[open]'))addFiles([...e.dataTransfer!.files])};
 for(const k of ['zoom','x','y'] as const)$(k).oninput=()=>{const s=slots[selected];if(!s)return;s[k]=+$(k).value;selectStage(selected)};
 $('reset').onclick=()=>{const s=slots[selected];if(s)Object.assign(s,{zoom:1,x:0,y:0});selectStage(selected)};
 $('circle').onchange=update;$('transparent').onchange=update;
 $('motion').onchange=()=>{$('holdLabel').hidden=!['timed','rise'].includes(mode());restart()};
 $('hold').onchange=()=>{$('hold').value=String(hold());restart()};$('speed').onchange=update;
 $('play').onclick=()=>play(!playing);$('seek').oninput=()=>{play(false);clock=duration()*+$('seek').value/10000;update()};
 $('power').oninput=()=>{$('powerVal').value=$('power').value+'%';update()};
 $('defaults').onclick=resetFx;$('clear').onclick=()=>{for(const k in fx)$(`fx-${k}`).checked=false;update()};
 $('grid').onclick=()=>$('grid').classList.toggle('on',$('viewport').classList.toggle('grid'));
 $('focus').onclick=()=>{const on=document.querySelector('.center')!.classList.toggle('big');$('focus').classList.toggle('on',on);$('focus').title=tr(on?'Exit expanded view':'Expand preview')};
 document.onkeydown=e=>{if(e.key==='Escape'&&document.querySelector('.center.big')&&!document.querySelector('dialog[open]'))$('focus').click()};
}
async function start(){
 captureStatic();setLang(initialLang(),false);for(const b of $$('#lang button'))b.onclick=()=>setLang(b.dataset['lang']??'en');
 try{
  document.querySelector('main')!.inert=true;paintPlanet();await loadAssets();initLayers();bind();initExamples();ready=true;loading=false;loadDemo('bone');requestAnimationFrame(tick);
 }catch(e){console.error(e);status(()=>tr('Could not start the editor:')+' '+tr((e as Error).message),true)}
 finally{document.querySelector('main')!.inert=false}
}

// Two promo source pages weren't supplied. Repack regular Fire Dragon FX
// against the sampled promo geometry. Never treat these as original textures.
async function promoPages(entries:ZipEntry[],dir:string){
 const d=DB.promo,reference=new Map<string,[number,DrawRow]>();
 d.clips['Promo_Idle']!.forEach((f,i)=>{
  for(const j of f){
   const row=d.draw[j]!;if(row[1].startsWith('FX_Level_')&&!reference.has(row[1]))reference.set(row[1],[i/60,row])
  }
 });
 for(const page of d.pages){
  const c=canvas(...page.size),z=c.getContext('2d')!;
  for(const [name,[x,y,w,h,r]] of Object.entries(page.regions)){
   z.save();z.translate(x,y);if(r){z.translate(0,w);z.rotate(-Math.PI/2)}
   z.beginPath();z.rect(0,0,w,h);z.clip();
   const artNo=artIndex(name);
   if(artNo>=0)z.drawImage(art(artNo,true),0,0,w,h);
   else if(name==='Promo_Outline'){
    if(checked('ring')){z.globalAlpha=level('ring')*.38;z.drawImage(sprites['fire']!['Glow_Circle']!,0,0,w,h)}
   }else if(reference.has(name)&&!['FX_Level_A_B_25','FX_Level_B_C_43','FX_Level_Downgrade_30'].includes(name)){
    const [t,row]=reference.get(name)!;
    const inverse=new DOMMatrix([row[5],row[6],row[7],row[8],row[9],row[10]]).inverse();
    z.scale(w,h);z.translate(.5,.5);z.transform(inverse.a,inverse.b,inverse.c,inverse.d,inverse.e,inverse.f);
    evolutionFx(z,'fire',frame('fire','Skin_Equipped',t).filter(q=>!q[0].includes('Bright')),2)
   }
   z.restore()
  }
  entries.push([dir+page.name,await png(c)]);
 }
}
function fileBase(){return $('name').value.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,60)||'Mystery-Skin'}
function artworkAtlas(){
 const c=canvas(n===2?1024:2048,512),z=c.getContext('2d')!;
 for(let i=0;i<n;i++)z.drawImage(art(i,$('circle').checked),i*512,0);
 return c
}
function skinSheet(id:RigId){
 const t=DB[id],p=t.pages[0]!,c=canvas(...p.size),z=c.getContext('2d')!;
 if(['fire','evo'].includes(id)){
  for(const [key,[x,y,w,h,r]] of Object.entries(p.regions)){
   if(artIndex(key)!==-1)continue;
   const a=r?h:w,b=r?w:h;z.drawImage(bank[id]!,x,y,a,b,x,y,a,b);
  }
 }
 Object.values(p.regions).slice(0,n).forEach(([x,y,w,h],i)=>z.drawImage(art(i,$('circle').checked),x,y,w,h));
 return c
}
function settings(){
 const layers:Record<string,LayerInfo>={};for(const [id,[label]] of Object.entries(fx))layers[id]={label,enabled:checked(id),strength:+$(`mix-${id}`).value};
 for(const k of Object.keys(fine))layers[k]!.parts=Object.fromEntries(fine[k]!.map((s,i)=>[s,$(`part-${k}${i}`).checked]));
 layers['flash']!.parts=[$('flash1').checked,$('flash2').checked];
 return {editor:'Mystery Skin Maker',parts:n,artwork:slots.slice(0,n).map((s,i)=>({stage:i+1,name:s!.name,zoom:s!.zoom,x:s!.x,y:s!.y})),preset:$('type').value,maxedPreview:true,template:DB[templ()].name,motion:mode(),sequence:sequence(),selectedStage:selected+1,hold:hold(),speed:speed(),duration:duration()/speed(),sampleRate:60,effectIntensity:+$('power').value,layers,circleCrop:$('circle').checked,transparent:$('transparent').checked,animationSize:+$('size').value,fps:+$('fps').value,gameAccountModified:false};
}
async function pack(){
 const entries:ZipEntry[]=[['artwork.png',await png(artworkAtlas())],['preview.json',JSON.stringify(settings(),null,2)]];
 for(let i=0;i<n;i++)entries.push(['stages/'+(i+1)+'.png',await png(art(i,$('circle').checked))]);
 const atlasText=['artwork.png','size: '+(n===2?1024:2048)+',512','format: RGBA8888','filter: Linear,Linear','repeat: none',...Array.from({length:n},(_,i)=>['Stage_'+(i+1),'  rotate: false','  xy: '+512*i+', 0','  size: 512, 512','  orig: 512, 512','  offset: 0, 0','  index: -1']).flat()].join('\n');
 entries.push(['artwork.atlas',atlasText]);
 const done=new Set();
 async function addTemplate(id:RigId){
  if(done.has(id))return;done.add(id);
  const t:Atlas=DB[id],dir='templates/'+t.name+'/',p=dir+t.name;
  entries.push([p+'.atlas',t.atlas]);
  if(t.skel)entries.push([p+'.skel',new Blob([bytes(t.skel)])]);
  if(t.json)entries.push([p+'.json',JSON.stringify(t.json)]);
  if(t.converted)entries.push([p+'-3.7.json',JSON.stringify(t.converted)]);
  if(id==='giant'){
   const j=JSON.stringify(DB.shark.json).replaceAll('Potion_SnackShark','Potion_Fire_Giant');entries.push([p+'.json',j])
  }
  if(id==='promo')await promoPages(entries,dir);else entries.push([dir+t.pages[0]!.name,await png((['myst','gold'].includes(id)?bank[id]:skinSheet(id)) as HTMLCanvasElement)]);
 }
 await addTemplate(templ());
 if(checked('gold'))await addTemplate('gold');
 if(checked('myst'))await addTemplate('myst');
 if(!['fire','evo'].includes(templ())&&(['bolt','ring','rays','dust'].some(checked)||templ()==='promo'||(checked('flash')&&!(templ()==='bone'&&mode()==='full')))){
  const d=DB.fire,z=canvas(2048,512),ctx=z.getContext('2d')!;
  ctx.drawImage(bank['fire']!,1536,0,512,512,1536,0,512,512);
  if(n===3){for(let i=0;i<3;i++)ctx.drawImage(art(i,$('circle').checked),i*512,0)}
  else{for(let i=0;i<3;i++)ctx.drawImage(art(i===0?0:1,$('circle').checked),i*512,0)}
  entries.push(['overlays/'+d.name+'.atlas',d.atlas],['overlays/'+d.name+'.skel',new Blob([bytes(d.skel!)])],['overlays/'+d.name+'.png',await png(z)]);
 }
 entries.push(['README.txt',[
  'Mystery Skin Maker | '+tr(typeLabels[$('type').value])+' | '+tr(T[templ()]),
  tr('artwork.png: clean horizontal strip. The last 512px are intentionally empty for three-stage sets.'),
  tr('stages/: 512 px crops without overlays. preview.json: exact editor settings and layer selections.'),
  tr('templates/: Spine inputs with custom artwork. Use the atlas inside the same folder as the skeleton.'),
  tr('Animations are composited in the editor. The ZIP does not compile a new Spine rig or change any game account.'),
  tr('To save the final layered animation, export GIF or APNG in the editor.'),
  templ()==='giant'?tr('Fire Giant slots use a name-adapted SnackShark motion JSON. No original Fire Giant skeleton was provided.'):'',
  templ()==='promo'?tr('ADAPTED Promo: both original source sheets were missing. This ZIP repacks the regular Fire Dragon effects at Promo coordinates with a glow outline. It is not the native Promo artwork. Use GIF/APNG for the exact editor appearance.'):'',
  tr('Additional effects on other rigs can reference a Fire Dragon effects sheet. The extra art slot is filled with stage 2 on two-part sets.'),
  tr('No in-game acceptance or rewards are implied.')].filter(Boolean).join('\r\n')]);
 return zipStore(entries)
}
function exportInfo(){
 $('outInfo').textContent=$('motion').selectedOptions[0].text+' · '+num(duration()/speed(),2)+' s · '+tr('{0} frames',Math.ceil(duration()/speed()*+$('fps').value-1e-5))+(mode()==='stage'?' · '+tr('Stage {0} only',selected+1):'');
 $('stage').textContent=tr('Stage {0} PNG',selected+1)
}
$('export').onclick=()=>{
 if(busy||loading||!complete())return;wasPlaying=playing;play(false);message('');$('progress').hidden=true;exportInfo();$('out').showModal()
};
$('out').oncancel=e=>{if(busy)e.preventDefault()};
$('out').onclose=()=>play(wasPlaying);
$('fps').onchange=exportInfo;
$('cancel').onclick=()=>cancel=true;
function paintMessage(){if(!messageNow)return;const [t,b]=messageNow;$('message').textContent=typeof t==='function'?t():t;$('message').classList.toggle('err',b)}
function message(text:Msg,bad=false){messageNow=[text,bad];paintMessage()}
async function exportAs(kind:ExportKind){
 if(busy||!complete())return;
 const details=kind==='gif'||kind==='apng',base=fileBase(),d=duration()/speed(),size=+$('size').value,fps=+$('fps').value;
 cancel=false;busy=true;
 for(const el of $$<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('#out button,#out input,#out select'))el.disabled=el.id!=='cancel';
 $('progress').value=0;$('progress').hidden=$('cancel').hidden=!details;message(()=>tr('Preparing download…'));
 let blob:Blob,filename:string,count:number|undefined;
 try{
  if(details){
   count=Math.ceil(d*fps-1e-5);if(!Number.isFinite(count)||count<1||count>600)throw Error('More than 600 frames. Choose a lower frame rate or shorter hold.');
   const isGIF=kind==='gif',alpha=$('transparent').checked,c=canvas(size),z=c.getContext('2d',{willReadFrequently:true})!,writer=isGIF?new GIFWriter(size,size,$('opt').checked):new APNGWriter(size,size,count);
   for(let i=0;i<count;i++){
    if(cancel)throw Error('Export canceled.');
    drawAt(i*duration()/count,c,alpha);
    const pixels=z.getImageData(0,0,size,size).data,unit=isGIF?100:1000,delay=(Math.round((i+1)*d*unit/count)-Math.round(i*d*unit/count))*(1000/unit);
    if(writer instanceof GIFWriter)writer.addFrame(pixels,delay,alpha);else await writer.addFrame(pixels,delay);
    if(i%2===0||i===count-1){$('progress').value=(i+1)/count;message(tr('Rendering {0} · {1} / {2}',kind.toUpperCase(),i+1,count));await new Promise(r=>setTimeout(r,0))}
   }
   if(cancel)throw Error('Export canceled.');
   blob=writer.finish();count=writer instanceof GIFWriter?writer.framesWritten:count;filename=base+(isGIF?'.gif':'-animated.png');
  }else if(kind==='pack'){blob=await pack();filename=base+'-templates.zip'}
  else if(kind==='still'){blob=await png($('view'));filename=base+'-frame.png'}
  else if(kind==='stage'){blob=await png(art(selected,$('circle').checked));filename=base+'-stage-'+(selected+1)+'.png'}
  else{blob=await png(artworkAtlas());filename=base+'-atlas.png'}
  download(blob,filename);const frames=count,mb=blob.size/1048576;message(()=>tr('Ready')+' · '+(frames?tr('{0} frames',frames)+' · ':'')+num(mb,2)+' '+tr('MB'));
 }catch(e){message(()=>tr((e as Error).message),!cancel);$('progress').hidden=true}
 finally{busy=false;$('cancel').hidden=true;for(const item of $$<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('#out button,#out input,#out select'))item.disabled=false}
}
for(const id of ['gif','apng','pack','stage','atlas','still'] as const)$(id).onclick=()=>exportAs(id);
start();

})();
