/* Metadata-only candidate preview. No gameplay, tracking or external resources. */
(function(){
'use strict';
const title=document.getElementById('title'),intro=document.getElementById('intro'),list=document.getElementById('trials');
fetch('description.json').then(r=>{if(!r.ok)throw Error('Missing description');return r.json();}).then(d=>{
    if(d.date!=='01-07'||d.revision!==1||d.apiVersion!==3||typeof d.title!=='string'||typeof d.introduction!=='string'||!Array.isArray(d.trials)||d.trials.length!==5||d.trials.some((t,i)=>t.slot!==i+1||t.trophies!==i+1||typeof t.title!=='string'||typeof t.instructions!=='string'))throw Error('Invalid candidate');
    title.textContent=d.title;intro.textContent=d.introduction;
    for(const t of d.trials){const li=document.createElement('li'),body=document.createElement('div'),h=document.createElement('h2'),p=document.createElement('p'),reward=document.createElement('span');h.textContent=t.title;p.textContent=t.instructions;reward.className='reward';reward.textContent=t.trophies+(t.trophies===1?' trophy':' trophies');body.append(h,p);li.append(body,reward);list.append(li);}
}).catch(()=>{intro.textContent='Candidate description unavailable. Serve this directory over HTTP to review.';});
})();