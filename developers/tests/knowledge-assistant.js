/* Focused deterministic checks for the public knowledge assistant. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const {collect,collectText,createIndex,search,planAnswer}=require('../../lib/lm-knowledge-assistant.js');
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

assert.deepEqual(search(ix,'Can I bake pizza in Legend Mod?'),[]);
assert.deepEqual(search(ix,'How do I reset my password?'),[]);
assert.deepEqual(search(ix,'What is the version?'),[]);
assert.deepEqual(search(ix,'Does it work on mobile?','How do I multibox?'),[]);
assert.match(search(ix,'multibx')[0].title,/multibox/i);
assert.match(search(ix,'sknis')[0].title,/skin/i);
assert.match(search(ix,'How many players?','How do I multibox?')[0].title,/multibox/i);
assert.match(search(ix,'How many?','How do I multibox?')[0].title,/multibox/i);
assert.match(search(ix,'Can I play with six players?')[0].title,/multibox/i);
assert.match(search(ix,'How many players in Expanding Land?')[0].title,/maximum player count/i);
assert.match(search(ix,'How to change skin?')[0].title,/custom skins/i);
assert.match(search(ix,'Why is my game lagging?')[0].title,/battery saver|rendering|performance/i);
assert.match(search(ix,'How do I improve FPS?')[0].title,/battery saver|rendering|performance/i);
const fullMap=search(ix,'How to enable Full Map?')[0];
assert.match(fullMap.title,/^Full Map/i);
assert.match(fullMap.body,/eye button.*targeting panel/i);
const e=search(ix,'What does E do?')[0];
assert.equal(e.title,'Macro feed (hold)');
assert.match(e.body,/eject mass/i);
assert.equal(search(ix,'Ctrl+E key')[0].title,'Permanent macro feed');
assert.equal(search(ix,'Tab key')[0].title,'Multibox switch');
assert.equal(e.updated,'2026-12-02');
assert.equal(new Set(search(ix,'Full Map').map(d=>d.title)).size,search(ix,'Full Map').length);
assert(ix.docs.length>850,'Named documentation sections missing');
const hotkeys=read('LMexpress/engine/hotkeysCommand.js');
assert(/'hk-macroFeed'\s*:\s*\{[\s\S]{0,180}defaultKey:\s*'E'[\s\S]{0,180}application\.macroFeed\(!0\)/.test(hotkeys),'Default E behavior changed; update controls knowledge');

const combined=planAnswer(ix,'Can I play Multibox with four players, keep Full Map enabled and use my gamepad to switch players?');
assert.equal(combined.intro,'CombinedThree');
assert.equal(combined.docs.length,3);
assert(combined.docs.some(d=>/LB=multibox/i.test(d.body)));
assert(combined.docs.some(d=>/Multibox works with Full Map on or off/i.test(d.body)));
assert.equal(planAnswer(ix,'Can I use Multibox with Full Map in Teams?').intro,'ModeRestriction');
assert.equal(planAnswer(ix,'Can I use Multibox with Full Map in Battle Royale?').intro,'ModeRestriction');
assert.equal(planAnswer(ix,'Can I use Multibox with 8 players and Full Map?').intro,'PlayerLimit');
assert.equal(planAnswer(ix,'Can I use Multibox with 0 players and Full Map?').intro,'PlayerLimit');
assert.equal(planAnswer(ix,'Can I use Multibox and gamepad on Agar.io?').intro,'SeparateFacts');
assert.equal(planAnswer(ix,'Can I use Full Map with controller?').intro,'SeparateFacts');
assert.notEqual(planAnswer(ix,'Can I use Full Map and Multibox to cook pizza?').kind,'composition');
assert.notEqual(planAnswer(ix,'Can I use Full Map and Multibox to repair my refrigerator?').kind,'composition');
assert.notEqual(planAnswer(createIndex(ix.docs.filter(d=>d.title!=='Full Map (Premium)')),'Can I use Multibox and Full Map together?').kind,'composition');
const lag=planAnswer(ix,'Why is my game lagging?');
assert.equal(lag.kind,'diagnostic');
assert.deepEqual(lag.choices.map(c=>c.label),['LowFps','HighPing','BothLag']);
assert.equal(planAnswer(ix,'High ping troubleshooting').intro,'PingGuide');
assert.equal(planAnswer(ix,'FPS and ping troubleshooting').intro,'BothGuide');
const parts=planAnswer(ix,'How do I install Legend Mod? What does E do?');
assert.equal(parts.kind,'parts');
assert.equal(parts.groups.length,2);
assert.equal(parts.groups[1].docs[0].title,'Macro feed (hold)');
assert.equal(planAnswer(ix,'What is Multibox? How do I bake pizza?').groups[1].docs.length,0);
assert.equal(planAnswer(ix,'What is Multibox and how do I install Legend Mod?').groups.length,2);
assert.equal(planAnswer(ix,'What is Full Map? What is Multibox?').kind,'parts');
assert(read('lib/lm-knowledge-assistant.js').includes("'fa fa-robot'"));
assert(read('css/website/public-icons.css').includes('.lm-public-home .fa-robot{'));

const html=read('index.html');
assert.equal((html.match(/src="\/lib\/lm-knowledge-assistant\.js(?:\?v=[^"]+)?" /g)||[]).length,1);
assert(html.includes('/css/website/knowledge-assistant.css'));
console.log('Knowledge assistant: '+paths.length+' JSON resources, '+ix.docs.length+' records, '+scenarios.length+' basic retrieval cases plus 22 targeted checks plus 25 composition, diagnostics and launcher assertions, settings coverage and unknown-query checks passed.');
