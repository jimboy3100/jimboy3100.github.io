/* Focused deterministic checks for the public knowledge assistant. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const {collect,collectText,createIndex,search}=require('../../lib/lm-knowledge-assistant.js');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const paths=JSON.parse(read('knowledge/api.json')).resources.map(r=>new URL(r.url).pathname).filter(p=>/\.json(?:ld)?$/.test(p));
const documents=paths.flatMap(p=>collect(JSON.parse(read(p.slice(1))),p));
for(const p of paths)assert(documents.some(d=>d.source===p),p+' missing');
const settings=JSON.parse(read('knowledge/settings.json')).categories;
for(const c of settings)for(const setting of c.settings||[])assert(documents.some(d=>d.source==='/knowledge/settings.json'&&d.title===setting),'missing setting: '+setting);
const ix=createIndex(documents.concat(collectText(read('llms-full.txt'))));
const scenarios=[
    ['How do I install Legend Mod?',/install/i],
    ['How do I use multibox?',/multibox/i],
    ['How many players can I use in multibox?',/multibox/i],
    ['Full Map',/full map/i],
    ['auto zoom',/auto\s*zoom/i],
    ['gamepad',/gamepad/i],
    ['How do I use custom skins?',/skin/i],
    ['What are the default controls?',/default controls/i],
    ['What is Expanding Land?',/^Expanding Land$/i],
    ['What is Legend Mod?',/Legend Mod/i],
    ['What is the Danger Zone?',/danger zone/i],
    ['What is the Theme Workshop?',/theme workshop/i],
    ['Replay Studio',/replay/i],
    ['Dying Light',/dying light/i],
    ['How does mass decay work in Expanding Land?',/mass decay|decay/i],
    ['coordinate scrambling',/coordinate scrambling/i],
    ['How do I export or import settings?',/export|import/i],
    ['Battery Saver',/battery saver/i]
];
for(const [q,expected] of scenarios) {
    const results=search(ix,q);
    assert(results.length>0,q+' no answer');
    assert(expected.test(results[0].title),q+' wrong top result: '+results[0].title);
    assert(results.every(d=>d.source&&d.body),q+' missing provenance');
}
assert.deepEqual(search(ix,'zzzz gibberish xxx'),[]);
assert.deepEqual(search(ix,'how can I make pizza'),[]);
const html=read('index.html');
assert.equal((html.match(/src="\/lib\/lm-knowledge-assistant\.js(?:\?v=[^"]+)?" /g)||[]).length,1);
assert(html.includes('/css/website/knowledge-assistant.css'));
console.log('Knowledge assistant: '+paths.length+' JSON resources, '+ix.docs.length+' records, '+scenarios.length+' retrieval cases, settings coverage and unknown-query checks passed.');
