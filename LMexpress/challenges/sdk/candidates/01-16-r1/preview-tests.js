'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const desc=JSON.parse(read('description.json'));
class Element{constructor(){this.children=[];this.textContent='';}append(...children){this.children.push(...children);}}
async function render(metadata){
 const nodes={title:new Element(),intro:new Element(),trials:new Element()};
 vm.runInNewContext(read('preview.js'),{document:{getElementById:id=>nodes[id],createElement:()=>new Element()},fetch:async(url)=>{assert.equal(url,'description.json');return {ok:true,json:async()=>metadata};}});
 for(let i=0;i<20;i++)await Promise.resolve();
 return nodes;
}
(async()=>{
 let nodes=await render(desc);
 assert.equal(nodes.title.textContent,desc.title);assert.equal(nodes.intro.textContent,desc.introduction);
 assert.equal(nodes.trials.children.length,5);
 for(let i=0;i<5;i++){const li=nodes.trials.children[i];assert.equal(li.children[0].children[0].textContent,desc.trials[i].title);assert.equal(li.children[0].children[1].textContent,desc.trials[i].instructions);assert.equal(li.children[1].textContent,(i+1)+(i===0?' trophy':' trophies'));}
 nodes=await render({...desc,date:'01-17'});assert.equal(nodes.trials.children.length,0);assert.match(nodes.intro.textContent,/unavailable/);
 const art=fs.readFileSync(path.join(__dirname,'banner-art.webp'));assert.equal(art.toString('ascii',0,4),'RIFF');assert.equal(art.toString('ascii',8,12),'WEBP');assert.ok(art.length<250000);
 assert.ok(read('preview.html').includes('banner-art.webp'));assert.ok(read('preview.html').includes('preview.js'));
 console.log('Day 16 preview: canonical metadata, five titles/instructions/rewards, rejected wrong date, WebP and local assets passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
