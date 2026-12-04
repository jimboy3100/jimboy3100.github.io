/* Independent test oracle for the archived local LegendWorld wire harnesses.
 * Do not substitute production cell parsing: the test must detect its own protocol disagreements. */
import assert = require('node:assert/strict');
export interface Cell { id:number; x:number; y:number; size:number; food?:boolean; color?:string; skin?:string; name?:string; ejected?:boolean; virus?:boolean }
export interface Eat { hunter:number; prey:number; food:boolean }
export interface WorldCounts { adds:number; eat:number; del:number; food:number }
export function unpack(b:Buffer):Buffer {
    assert(b.length>0,'empty packet');
    if(b[0]!==255)return b;
    assert(b.length>=5,'truncated compressed header');
    const n=b.readUInt32LE(1);
    assert(n>0&&n<=16*1024*1024,'invalid decompressed size');
    const out=Buffer.alloc(n);let i=5,j=0;
    function len(v:number):number {
        if(v===15){let x:number;do{assert(i<b.length,'truncated length');x=b[i++];v+=x;}while(x===255);}
        return v;
    }
    while(i<b.length){
        const t=b[i++],l=len(t>>4);
        assert(i+l<=b.length&&j+l<=n,'literal exceeds bounds');
        b.copy(out,j,i,i+l);i+=l;j+=l;
        if(i===b.length)break;
        assert(i+2<=b.length,'truncated offset');
        const off=b.readUInt16LE(i);i+=2;assert(off>0&&off<=j,'invalid offset');
        const m=len(t&15)+4;assert(j+m<=n,'match exceeds bounds');
        for(let k=0;k<m;k++){out[j]=out[j-off];j++;}
    }
    assert.equal(j,n,'decompressed size mismatch');return out;
}
export function world(b:Buffer,map:Map<number,Cell>,events:Eat[]|null):WorldCounts {
    let i=1;
    const need=(n:number):void=>{assert(i+n<=b.length,'truncated world record');};
    const u16=():number=>{need(2);const v=b.readUInt16LE(i);i+=2;return v;};
    const u32=():number=>{need(4);const v=b.readUInt32LE(i);i+=4;return v;};
    const text=():string=>{const e=b.indexOf(0,i);assert(e>=i,'unterminated world string');const s=b.toString('utf8',i,e);i=e+1;return s;};
    assert.equal(b[0],16,'not a world update');
    // Validate every byte before changing the oracle's state; preserve original apply order.
    const eat=u16(),eaten:Array<{hunter:number;prey:number}>=[];
    for(let k=0;k<eat;k++)eaten.push({hunter:u32(),prey:u32()});
    const records:Cell[]=[];
    while(true){
        const id=u32();if(!id)break;
        need(11);const x=b.readInt32LE(i),y=b.readInt32LE(i+4),size=b.readUInt16LE(i+8),f=b[i+10];i+=11;
        const o:Cell={id,x,y,size};
        if(events){o.ejected=!!(f&32);o.virus=!!(f&1);}
        if(f&128){need(1);o.food=!!(b[i++]&1);}
        if(f&2){need(3);o.color=b.subarray(i,i+3).toString('hex');i+=3;}
        if(f&4)o.skin=text();if(f&8)o.name=text();
        records.push(o);
    }
    const del=u16(),deleted:number[]=[];
    for(let k=0;k<del;k++)deleted.push(u32());
    assert.equal(i,b.length,'trailing world bytes');
    for(const e of eaten){if(events)events.push({...e,food:!!map.get(e.prey)?.food});map.delete(e.prey);}
    let adds=0,food=0;
    for(const o of records){const old=map.get(o.id);if(!old)adds++;const cell=old?Object.assign(old,o):o;map.set(o.id,cell);if(cell.food)food++;}
    for(const id of deleted)map.delete(id);
    return {adds,eat,del,food};
}
/* Narrow archived GameOver envelope check; not a general protobuf decoder. */
export function gameOver(b:Buffer):boolean {
    if(b[0]!==102)return false;
    let i=1,end=b.length;
    function vi():number {
        let v=0,m=1;
        for(let k=0;k<8&&i<end;k++){
            const x=b[i++];v+=(x&127)*m;
            assert(Number.isSafeInteger(v),'unsafe varint');
            if(!(x&128))return v;m*=128;
        }
        throw Error('truncated or oversized varint');
    }
    if(vi()!==8||vi()!==1||vi()!==18)return false;
    const length=vi();assert(length<=b.length-i,'truncated envelope');end=i+length;
    return vi()===8&&vi()===62;
}
