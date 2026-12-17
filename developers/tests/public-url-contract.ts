/* Lightweight public URL regression tests; no Chrome or network required. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
import crypto = require('node:crypto');
import childProcess = require('node:child_process');
import fakedom = require('./lib/fakedom');

function legendAiQuality(): void {
    const {performance}=require('node:perf_hooks') as typeof import('node:perf_hooks');
    const {gzipSync}=require('node:zlib') as typeof import('node:zlib');
/* Opt-in full-corpus assistant QA; no browser, network or production changes. */
const root = path.resolve(__dirname, '../..');
const read = (p: string): string => fs.readFileSync(path.join(root,p),'utf8');
type Doc = {title:string;body:string;link:string;context:string;source:string};
type Answer = {kind:string;intro?:string;docs:Doc[];evidence?:Doc[];actions?:{url:string}[]};
type Index = {docs:Doc[];facts:Map<string,Doc[]>};
type API = {semanticQuestion(q:string):string;nextTopic(q:string,p:string,a:Answer):string;bodyEvidence(i:Index,q:string,p:string):Doc[];editorialExcerpt(t:string,q:string):string;collect(data:unknown,p:string):Doc[];collectText(s:string):Doc[];createIndex(d:Doc[]):Index;planAnswer(i:Index,q:string,p:string):Answer;nativeRetrieve(i:Index,q:string,p:string,a:Answer):Doc[];codeCandidates(r:unknown,q:string,p:string):string[];catalogCandidates(r:unknown,q:string):Array<{path:string}>};
const api = require('../../lib/lm-knowledge-assistant.js') as API;

const tools=require('../../lib/lm-knowledge-assistant.js') as {
    interactiveAction(q:string):{id:string;preset?:string;palette?:string}|undefined;
    followupActions(q:string):Array<{id:string}>;
    presetPreview(s:unknown,id:string):Array<{key:string;value:unknown}>;
    applyPresetCopy(original:unknown,s:unknown,id:string):Record<string,unknown>|null;
    presetDelta(original:unknown,s:unknown,id:string):Array<{key:string;state:string;current?:unknown}>;
    presetFit(original:unknown,s:unknown):Array<{id:string;total:number;matched:number;changed:number;missing:number;invalid:number}>;
    applyPresetSelection(original:unknown,s:unknown,id:string,keys:string[]):Record<string,unknown>|null;
    quizChoices(items:unknown[],correct:string,random?:()=>number):string[];
    themePalette(q:string):Record<string,string>;
    pageHelp(p:string):{label:string}|undefined;
    registeredNavigation(p:string):boolean;
    bindingsForKey(rows:unknown[],key:string):Array<{title:string;fact?:{key:string}}>;
    paletteContrast(a:string,b:string):number;
    visualDefaults(s:unknown):Record<string,boolean>;
    visualPatch(s:unknown,v:Record<string,unknown>):Record<string,boolean>;
    reviewHotkeyMap(raw:unknown,s:unknown):{rows:Array<{id:string;keys:string[];state:string}>;bound:number;ignored:number;chatMismatch:boolean;stickyMouse:boolean}|null;
    releaseVersion(v:unknown):number|null;
    screenshotFileAllowed(type:string,size:number):boolean;
    discoverFeatures(s:unknown,g:string,q:string):Array<{id:string;name:string}>;
    dailyFeatureId(ids:string[],day:number):string|undefined;
    frameSummary(v:number[]):{count:number;duration:number;median:number;p95:number;slow:number;rate:number}|null;
    catalogueSkins(raw:string,category:string,query:string):Array<{name:string;path:string;url:string}>;
    applyPaletteCopy(original:unknown,palette:unknown):Record<string,unknown>|null;
    communityStart(v:string,now:number):number|null;
    communityCalendar(title:string,details:string,start:number,duration:number,stamp:number,uid:string):string|null
};
assert.equal(tools.interactiveAction('Open installation wizard')?.id,'install');
assert.equal(tools.interactiveAction('Open theme designer')?.id,'theme');
assert.equal(tools.interactiveAction("Open community updates")?.id,"community");
assert.equal(tools.interactiveAction("Open controller test")?.id,"controller");
assert.equal(tools.interactiveAction("Open personal setup")?.id,"setup");
assert.equal(tools.interactiveAction("Open learning progress")?.id,"progress");
assert.equal(tools.interactiveAction("Open translation tool")?.id,"translate");
assert.equal(tools.interactiveAction("Open sharing tools")?.id,"share");
assert.equal(tools.interactiveAction("Open visual settings lab")?.id,"visual");
assert.equal(tools.interactiveAction("Review my hotkey bindings")?.id,"hotkeyReview");
assert.equal(tools.interactiveAction("Open release notes")?.id,"releases");
assert.equal(tools.interactiveAction("Open screenshot help")?.id,"screenshot");
assert.equal(tools.interactiveAction("Open feature discovery")?.id,"discover");
assert.equal(tools.interactiveAction("Open browser frame test")?.id,"frameTest");
assert.equal(tools.interactiveAction("Open replay review coach")?.id,"replayCoach");
assert.equal(tools.interactiveAction("Open skin browser")?.id,"skins");
assert.equal(tools.interactiveAction("Open media hub")?.id,"media");
assert.equal(tools.interactiveAction("Open community planner")?.id,"planner");
assert.equal(tools.interactiveAction("Open practice coach")?.id,"practice");
assert.equal(tools.interactiveAction("Open guided troubleshooting")?.id,"support");
assert.equal(tools.interactiveAction('execute arbitrary JavaScript'),undefined);
for(const [query,preset] of [
    ['Configure my settings for maximum FPS','competitive'],
    ['Please optimize settings for battery life','battery'],
    ['Optimise Legend Mod for reduced motion please','reducedMotion'],
    ['Configure for clean HUD','cleanHud'],
    ['Configure my settings for Multibox','multibox']
])assert.equal(tools.interactiveAction(query!)?.preset,preset);
assert.equal(tools.interactiveAction('Design me an ocean theme')?.palette,'ocean');
assert.equal(tools.interactiveAction('Make a neon theme')?.palette,'neon');
assert.equal(tools.interactiveAction('Show me the keyboard layout')?.id,'keys');
assert.equal(tools.interactiveAction('Start a controls quiz')?.id,'learn');
assert.equal(tools.interactiveAction('Open the installation guide')?.id,'install');
assert.equal(tools.interactiveAction('Show me tutorials')?.id,'tutorial');
for(const query of ['Do not configure my settings for maximum FPS','How do I optimize settings for battery life?','Configure for maximum FPS and Multibox','Design an ocean theme and open the game','What is the keyboard layout?','Explain how to make a neon theme','Open the settings configurator implementation','Configure for battery life '.repeat(20)])assert.equal(tools.interactiveAction(query),undefined,query);
assert(tools.followupActions('How do I install Legend Mod?').some(a=>a.id==='install'));
assert.equal(tools.followupActions('capital of Antarctica').length,0);
const settingSchema=JSON.parse(read('knowledge/settings.json'));
const eventNow=Date.UTC(2026,0,1),eventStart=Date.UTC(2026,0,2,12);
assert.equal(tools.communityStart('2026-02-30T12:00',eventNow),null);
assert.equal(tools.communityStart('2025-01-01T12:00',eventNow),null);
assert.equal(tools.communityStart('2026-01-02T12:00',eventNow),new Date('2026-01-02T12:00').getTime());
const ics=tools.communityCalendar('Training, friends','Test; line\r\nATTENDEE:ignored\n'+ '?'.repeat(100),eventStart,60,eventNow,'test-uid-123')!;
assert(ics.includes('DTSTART:20260102T120000Z'));assert(ics.includes('DTEND:20260102T130000Z'));assert(ics.includes('SUMMARY:Training\\, friends'));assert(!ics.includes('\r\nATTENDEE:'));assert(ics.split('\r\n').every(l=>Buffer.byteLength(l,'utf8')<=75));assert.equal(tools.communityCalendar('Test','',eventStart,5,eventNow,'test-uid-123'),null);
const gallery=read('skins/index.html');
assert(tools.catalogueSkins(gallery,'vanillaskins','').length>200);assert(tools.catalogueSkins(gallery,'lowres','').length>300);
assert(tools.catalogueSkins(gallery,'lowres','mario').some(s=>s.name.toLowerCase().includes('mario')));
assert.deepEqual(tools.catalogueSkins(gallery,'imgur',''),[]);
const palette=tools.themePalette('ocean');const originalTheme={ogarioThemeSettings:{mainColor:'#ffffff',hudScale:1.2},ogarioSettings:{showMass:true},legendSettings:{note1:'local'}};
const changedTheme=tools.applyPaletteCopy(originalTheme,{...palette,unrelated:'ignored'});
assert.deepEqual(changedTheme,{...originalTheme,ogarioThemeSettings:{...originalTheme.ogarioThemeSettings,...palette}});
assert.equal(originalTheme.ogarioThemeSettings.mainColor,'#ffffff');assert.equal(tools.applyPaletteCopy(originalTheme,{...palette,mainColor:'url(example)'}),null);assert.equal(tools.applyPaletteCopy({},palette),null);
const featureSchema=JSON.parse(read('knowledge/features.json'));
assert(tools.discoverFeatures(featureSchema,'all','multibox').some(r=>r.id==='multibox'));
assert(tools.discoverFeatures(featureSchema,'appearance','').some(r=>r.id==='themeworkshop'));
assert.deepEqual(tools.discoverFeatures(featureSchema,'constructor',''),[]);
assert.equal(tools.dailyFeatureId(['b','a','a'],2),'a');assert.equal(tools.dailyFeatureId([],2),undefined);
assert.deepEqual(tools.frameSummary([10,10,20,20,60]),{count:5,duration:120,median:20,p95:60,slow:1,rate:41.7});
assert.equal(tools.frameSummary([10,10,10,10,NaN]),null);assert.equal(tools.frameSummary([1000,1000,1000,1000,1000]),null);
const controlsSchema=JSON.parse(read('knowledge/controls.json'));
const hotkeyExport={ogarioHotkeys:{SPACE:'hk-split',Q:'hk-doubleSplit','MOUSE LEFT':'hk-split',ENTER:'hk-chatMessage','spec-messageKey':'ENTER','spec-freeSpectate':'Q',private:'private-value'},ogarioSettings:{stickyCell:true},legendSettings:{note1:'private-note'}};
const reviewed=tools.reviewHotkeyMap(hotkeyExport,controlsSchema)!;
assert.equal(reviewed.bound,3);assert.equal(reviewed.ignored,1);assert.equal(reviewed.chatMismatch,false);assert.equal(reviewed.stickyMouse,true);
assert.deepEqual(reviewed.rows.find(r=>r.id==='hk-split')?.keys,['SPACE','MOUSE LEFT']);assert.equal(reviewed.rows.find(r=>r.id==='hk-doubleSplit')?.state,'same');
assert(!JSON.stringify(reviewed).includes('private-'));
assert.equal(tools.reviewHotkeyMap({ogarioHotkeys:{ENTER:'hk-split','spec-messageKey':'ENTER'}},controlsSchema)?.chatMismatch,true);
assert.equal(tools.reviewHotkeyMap({ogarioHotkeys:{W:'hk-split'}},controlsSchema)?.rows.find(r=>r.id==='hk-feed')?.state,'occupied');
assert.equal(tools.reviewHotkeyMap({ogarioHotkeys:[]},controlsSchema),null);
assert.equal(tools.releaseVersion('3.709'),3709);assert.equal(tools.releaseVersion('3.709x'),null);assert.equal(tools.releaseVersion(null),null);
assert(tools.screenshotFileAllowed('image/png',1024));assert(!tools.screenshotFileAllowed('image/svg+xml',1024));assert(!tools.screenshotFileAllowed('image/jpeg',2097153));
assert.equal(Object.keys(tools.visualDefaults(settingSchema)).length,9);
assert.deepEqual(tools.visualPatch(settingSchema,{showMass:false,showGrid:true,noNames:true,unrelated:true,rainbowFood:'bad'}),{noNames:true,showMass:false});
assert.deepEqual(tools.visualPatch({}, {showMass:false}),{});
assert.deepEqual(tools.visualPatch(settingSchema,tools.visualDefaults(settingSchema)),{});
for(const id of ['battery','competitive','reducedMotion','cleanHud','multibox']){
    const rows=tools.presetPreview(settingSchema,id);
    assert.equal(rows.length,settingSchema.presetFacts[id].values.length,id);
    for(const row of rows)assert(Object.hasOwn(settingSchema.schemaFacts,row.key));
}
assert.equal(tools.presetPreview(settingSchema,'competitive').find(r=>r.key==='virMassType')?.value,2);
assert.equal(tools.presetPreview(settingSchema,'unknown').length,0);
const invalidPreset=structuredClone(settingSchema);invalidPreset.presetFacts.battery.values[0].value=Infinity;
assert.equal(tools.presetPreview(invalidPreset,'battery').length,0);
const originalConfig={ogarioSettings:{fpsLimit:120,highDPI:true,untouched:true},other:{marker:'preserved'}};
const snapshot=JSON.stringify(originalConfig);
const copy=tools.applyPresetCopy(originalConfig,settingSchema,'battery');
assert(copy);assert.equal(JSON.stringify(originalConfig),snapshot,'original must not change');
assert.equal((copy['ogarioSettings'] as Record<string,unknown>)['fpsLimit'],60);
assert.equal((copy['ogarioSettings'] as Record<string,unknown>)['untouched'],true);
assert.deepEqual(copy['other'],originalConfig.other);
assert.equal(tools.applyPresetCopy({},settingSchema,'battery'),null);
assert.equal(tools.applyPresetCopy(originalConfig,invalidPreset,'battery'),null);
const coachInput={ogarioSettings:{fpsLimit:120,highDPI:false,cellPhysicsMode:'unapproved-private-text',virMassShots:true,untouched:true},other:{marker:'preserved'}};
const coachBefore=JSON.stringify(coachInput);
const coachRows=tools.presetDelta(coachInput,settingSchema,'battery');
assert.equal(coachRows.find(r=>r.key==='fpsLimit')?.state,'change');
assert.equal(coachRows.find(r=>r.key==='highDPI')?.state,'match');
assert.equal(coachRows.find(r=>r.key==='cellPhysicsMode')?.state,'invalid');
assert.equal(coachRows.find(r=>r.key==='cellPhysicsMode')?.current,undefined);
assert(!JSON.stringify(coachRows).includes('unapproved-private-text'));
assert.equal(coachRows.find(r=>r.key==='videoSkins')?.state,'missing');
assert.equal(tools.presetDelta(coachInput,settingSchema,'competitive').find(r=>r.key==='virMassType')?.state,'match');
assert.equal(tools.presetDelta({ogarioSettings:{virMassShots:true,virMassType:1}},settingSchema,'competitive').find(r=>r.key==='virMassType')?.state,'change');
const fits=tools.presetFit(coachInput,settingSchema);
assert.equal(fits.length,5);
for(const fit of fits)assert.equal(fit.matched+fit.changed+fit.missing+fit.invalid,fit.total);
const selectedCopy=tools.applyPresetSelection(coachInput,settingSchema,'battery',['fpsLimit']);
assert(selectedCopy);assert.equal(JSON.stringify(coachInput),coachBefore);
assert.deepEqual(selectedCopy['ogarioSettings'],{...coachInput.ogarioSettings,fpsLimit:60});
assert.deepEqual(selectedCopy['other'],coachInput.other);
for(const keys of [[],['fpsLimit','fpsLimit'],['unknown'],['constructor'],['__proto__']])assert.equal(tools.applyPresetSelection(coachInput,settingSchema,'battery',keys),null);
const aliasCopy=tools.applyPresetSelection({ogarioSettings:{virMassShots:false,virMassType:1}},settingSchema,'competitive',['virMassType']);
assert.deepEqual(aliasCopy?.['ogarioSettings'],{virMassShots:true,virMassType:2});
assert.equal(tools.presetFit({},settingSchema).length,0);
assert.notDeepEqual(tools.themePalette('ocean blue'),tools.themePalette('neon purple'));
assert(Object.values(tools.themePalette('url(evil)')).every(v=>/^#[0-9a-f]{6}$/i.test(v)));
assert.equal(tools.pageHelp('/Lc/Lc.html')?.label,'Legend Clan');
assert.equal(tools.pageHelp('/LMmobile/')?.label,'Legend Mobile');
assert.equal(tools.pageHelp('/unregistered.html'),undefined);
assert(tools.registeredNavigation('/#lm-faq-performance'));
assert(tools.registeredNavigation('/Lc/Lc.html'));
for(const url of ['//example.com','https://example.com','/unknown','/# arbitrary','javascript:alert(1)'])assert(!tools.registeredNavigation(url));
const controls=api.collect(JSON.parse(read('knowledge/controls.json')),'/knowledge/controls.json');
const eBindings=tools.bindingsForKey(controls,'E');
assert(eBindings.some(d=>d.fact?.key==='E'));
assert(eBindings.some(d=>d.fact?.key==='CTRL+E'));
assert(eBindings.every(d=>d.fact?.key.split('+').pop()==='E'));
assert.equal(tools.bindingsForKey(controls,'arbitrary').length,0);
for(const sample of [0,.5,.999]){
    const choices=tools.quizChoices(controls,'W',()=>sample);
    assert.equal(choices.length,4);assert.equal(new Set(choices).size,4);assert(choices.includes('W'));
    for(const choice of choices)assert(controls.some(d=>{const f=(d as typeof d & {fact?:{kind:string;key:string}}).fact;return f?.kind==='hotkey'&&f.key===choice;}));
}
assert.deepEqual(tools.quizChoices(controls,'not-a-key'),[]);
assert.deepEqual(tools.quizChoices([{fact:{kind:'hotkey',key:'W'}}],'W'),['W']);
assert.equal(tools.paletteContrast('#ffffff','#000000'),21);
assert.equal(tools.paletteContrast('#ffffff','#ffffff'),1);
assert(Number.isNaN(tools.paletteContrast('url(evil)','#ffffff')));
const translations=JSON.parse(read('developers/i18n/src/site-index.json'));
for(const key of ['Install','StepProgress','QuestionProgress','OpenHere','Contrast','RememberTopic','AlternativeExtension'])assert(typeof translations['site.index.assistantTool'+key]?.en==='string');
for(const page of ['Lc/Lc.html','LMmobile/index.html','skins/skinchecker.html','skinrotator.html','knowledge/index.html']){
    const html=read(page);
    assert.match(html,/src="\/lib\/lm-knowledge-assistant\.js" defer/);
    assert.match(html,/href="\/css\/website\/knowledge-assistant\.css"/);
    assert.match(html,/data-areas="[^"]*\bsite-index\b/);
}

const source = read('lib/lm-knowledge-assistant.js');
const boundary = source.indexOf('const guideGroups =');
assert(boundary>0,'production test seam changed');
const sandbox = {api:undefined as unknown as API};
vm.runInNewContext(source.slice(0,boundary)+'globalThis.api={collect,collectText,createIndex,planAnswer,nativeRetrieve,codeCandidates,catalogCandidates,nextTopic,bodyEvidence,editorialExcerpt};})();',sandbox);
const manifest = JSON.parse(read('knowledge/api.json')) as {resources:{url:string}[]};
const paths = manifest.resources.map(r=>new URL(r.url)).filter(u=>u.hostname==='www.legendmod.ml'&&/^\/knowledge\/[a-z-]+\.json(?:ld)?$/.test(u.pathname)).map(u=>u.pathname);
assert.equal(new Set(paths).size,paths.length,'manifest JSON paths unique');
const payloads = [...paths,'/llms-full.txt'].map(p=>({p,text:read(p.slice(1))}));
const bytes = payloads.reduce((n,p)=>n+Buffer.byteLength(p.text),Buffer.byteLength(read('knowledge/api.json')));
const gzipBytes = payloads.reduce((n,p)=>n+gzipSync(p.text).length,gzipSync(read('knowledge/api.json')).length);
function build():Index {
    const records=payloads.flatMap(({p,text})=>p.endsWith('.txt')?api.collectText(text):api.collect(JSON.parse(text),p));
    return api.createIndex(records);
}
const cold:number[]=[];
let idx:Index=build();
for(let i=0;i<5;i++){const t=performance.now();idx=build();cold.push(performance.now()-t);}
type Case={id:string;q:string;source?:string;link?:string;pattern?:RegExp;unknown?:boolean;intro?:string};
const clan='/Lc/Lc.html', history='/Lc/Afewthings.html';
const cases:Case[]=[
    {id:'LM-ID',q:'What is Legend Mod?',pattern:/browser|client|mod/i},
    {id:'LM-URL',q:'What is the official Legend Mod website?',link:'https://www.legendmod.ml/'},
    {id:'LM-PLAY',q:'How can I play without installation?',link:'https://www.legendmod.ml/play.html'},
    {id:'LC-ID',q:'What is Legend Clan?',link:clan,pattern:/clan/i},
    {id:'LC-ABBR',q:'What is LC?',link:clan,pattern:/clan/i},
    {id:'LC-URL',q:'What is the Legend Clan website?',link:clan},
    {id:'LC-DATE',q:'When was Legend Clan founded?',link:history,pattern:/12\/11\/2016/},
    {id:'LC-JOIN',q:'How can I join Legend Clan?',link:clan,pattern:/join|discord|recruit/i},
    {id:'LC-RULES',q:'What are the rules of Legend Clan?',link:'/Lc/rules.html',pattern:/rules|guidelines/i},
    {id:'LC-ROSTER',q:'Who are the published Legend Clan members?',link:'/Lc/members.html'},
    {id:'EL-ID',q:'What is Expanding Land?',pattern:/circular|arena|cell game/i},
    {id:'EL-URL',q:'What is the official Expanding Land website?',link:'https://expanding.land/'},
    {id:'EL-HELP',q:'Where is the Expanding Land help guide?',link:'help.expanding.land/'},
    {id:'EL-MAP',q:'What is the dynamic map in Expanding Land?',pattern:/0\.25|8x|expand|contract/i},
    {id:'EL-BOTS',q:'Are all opponents in Expanding Land human?',pattern:/bot/i},
    {id:'LM-MB',q:'How many players can I use in multibox?',pattern:/[26].{0,15}[26]|six|maximum.{0,12}6/i},
    {id:'LM-FM',q:'Can I use Full Map in Teams?',pattern:/not available|not supported|unavailable/i},
    {id:'LM-COMB',q:'Can I use Multibox and Full Map together?',pattern:/full map/i},
    {id:'LM-FPS',q:'What is the default FPS cap?',pattern:/fps|frame rate/i},
    {id:'LM-RELOAD',q:'Does anti-aliasing require a reload?',pattern:/reload/i},
    {id:'LM-KEY',q:'What is the hotkey for line split?',pattern:/line split/i},
    {id:'LM-TYPO',q:'What is multibxo?',pattern:/multibox/i},
    {id:'LC-TYPO',q:'When was Legnd Clan founded?',link:history,pattern:/12\/11\/2016/},
    {id:'EL-TYPO',q:'What is Expnding Land?',pattern:/circular|arena|cell game/i},
    {id:'EL-MERGE',q:'How does the merge timer work?',pattern:/merge|rejoin/i},
    {id:'LM-REPLAY',q:'What is Replay Studio?',pattern:/replay/i},
    {id:'LM-ARCH',q:'Which file is the main Legend Mod engine?',pattern:/ogario\.v4\.js/i},
    {id:'LM-API',q:'What is the LMEvents API?',pattern:/LMEvents/i},
    {id:'GR-RAW',q:'Πότε ιδρύθηκε το Legend Clan;',link:history,pattern:/12\/11\/2016/},
    {id:'ES-RAW',q:'¿Cuándo se fundó Legend Clan?',link:history,pattern:/12\/11\/2016/},
    {id:'FR-RAW',q:'Quel est le site officiel de Legend Clan ?',link:clan},
    {id:'UNKNOWN',q:'What is the capital of Antarctica?',unknown:true},
    {id:'SOCIAL',q:'Who are you?',intro:'Identity'},
    {id:'LC-HISTORY-LINK',q:'Where is the Legend Clan history page?',link:history},
    {id:'LC-RULES-LINK',q:'Where can I find the Legend Clan rules?',link:'/Lc/rules.html'},
    {id:'LM-GITHUB',q:'Where is the GitHub repository of Legend Mod?',link:'https://github.com/jimboy3100/jimboy3100.github.io'},
    {id:'LM-GITHUB-INLINE',q:'What is the Legend Mod GitHub repository?',link:'https://github.com/jimboy3100/jimboy3100.github.io'},
    {id:'EL-GITHUB',q:'Where is the GitHub repository of Expanding Land?',link:'https://github.com/nicknameisavailable/LegendWorld'},
    {id:'LM-CHANGELOG',q:'Where can I find the Legend Mod changelog?',link:'https://www.legendmod.ml/changelog.html'},
    {id:'EL-CHANGELOG',q:'Where can I find the Expanding Land changelog?',link:'https://help.expanding.land/changelog.html'},
    {id:'EL-STRATEGY',q:'Where is the Expanding Land strategy guide?',link:'https://help.expanding.land/guide.html'},
    {id:'SKIN-LINK',q:'Where is the Skin Checker website?',link:'https://www.legendmod.ml/skins/skinchecker.html'},
    {id:'MOBILE-LINK',q:'What is the Legend Mobile website?',link:'https://www.legendmod.ml/LMmobile/'},
    {id:'EXTENSION-LINK',q:'What is the Legend Express website?',link:'https://chromewebstore.google.com/detail/legend-express-agario-ext/nmkhchnpjlcnicfchpkhckidmmmondja'},
    {id:'SEM-HUD',q:'How can I move the interface boxes around?',pattern:/HUD Editor/i},
    {id:'SEM-HUD-2',q:'How can I rearrange my HUD?',pattern:/HUD Editor/i},
    {id:'SEM-THEME',q:'Where can I save my visual appearance?',pattern:/Theme Workshop/i},
    {id:'SEM-THEME-2',q:'What is the tool for comparing themes?',pattern:/Theme Workshop/i},
    {id:'SEM-REPLAY',q:'Can I watch my recorded match again?',pattern:/Replay Studio/i},
    {id:'SEM-REPLAY-2',q:'How do I rewatch a recorded game?',pattern:/Replay Studio/i},
    {id:'SEM-FEED',q:'What is the key for throwing mass?',pattern:/Default key: W/},
    {id:'SEM-MULTIBOX',q:'How can I control two characters at once?',pattern:/multibox/i},
    {id:'SEM-DIRECTOR',q:'What is the camera that follows interesting action?',pattern:/Spectator Director/i},
    {id:'SEM-HORROR',q:'What is the creepy zombie theme?',pattern:/Dying Light/i},
    {id:'SEM-DPI',q:'How do I make the picture sharper?',pattern:/High DPI/i},
    {id:'SEM-ARENA',q:'What is the circular arena that changes size?',pattern:/0\.25x|8x/i},
    {id:'SEM-SKIN',q:'Where can I test my skin image URL?',link:'https://www.legendmod.ml/skins/skinchecker.html'},
    {id:'SEM-KEYS',q:'How do I change my keyboard shortcuts?',pattern:/Configurable controls and hotkeys/i}
];
type Result={id:string;q:string;prior:string;status:string;kind:string;top:string;source:string;links:string[];nativeHit:boolean;ms:number};
function evaluate(c:Case,prior=''): {result:Result;next:string} {
    const t=performance.now(), a=api.planAnswer(idx,c.q,prior), ms=performance.now()-t;
    const native=sandbox.api.nativeRetrieve(idx,c.q,prior,a);
    const match=(d:Doc):boolean=>(!c.source||d.source===c.source)&&(!c.link||d.link===c.link||(!c.link.startsWith('https://')&&d.link.includes(c.link)))&&(!c.pattern||c.pattern.test(d.title+' '+d.body));
    const actionHit=!!c.link&&!c.pattern&&!!a.actions?.some(x=>x.url===c.link);
    const top=a.docs[0];
    const status=c.unknown?(a.docs.length?'MISS':'PASS'):c.intro?(a.intro===c.intro&&!a.docs.length?'PASS':'MISS'):actionHit||!!top&&match(top)?'PASS':a.docs.slice(1).some(match)||a.evidence?.some(match)?'ALT':'MISS';
    return {result:{id:c.id,q:c.q,prior,status,kind:a.kind,top:top?.title||a.intro||'',source:top?.source||'',links:[...a.docs.map(d=>d.link),...(a.actions||[]).map(x=>x.url)].filter(Boolean),nativeHit:!c.unknown&&!c.intro&&native.some(match),ms},next:api.nextTopic(c.q,prior,a)};
}
const results=cases.map(c=>evaluate(c).result);
for(const [id,q,required] of [
    ['GUIDE-HUD','How do I use the HUD Editor?',[/Discover features/i,/lock\/unlock/i,/grid/i]],
    ['GUIDE-THEME','How do I save and restore my theme?',[/last 5 versions/i,/15 seconds/i,/Export \/ Import/i]],
    ['GUIDE-REPLAY','How do I record and watch a replay?',[/Every game is recorded/i,/only the latest game/i,/\.lm files/i,/IndexedDB/i]],
    ['GUIDE-SETTINGS','How do I export and import settings?',[/Profiles/i,/JSON file/i,/Import/i]],
    ['GUIDE-CONTROLS','How do I change my controls?',[/rebindable keyboard, mouse and gamepad/i,/left unassigned/i]],
    ['GUIDE-PERMISSION','Do I need Developer Mode?',[/Allow User Scripts/i,/Firefox does not require/i]],
    ['GUIDE-MISSING','Why is the mod not appearing after installation?',[/Allow User Scripts/i]]
] as const){
    const answer=api.planAnswer(idx,q,'');
    assert.equal(answer.kind,'composition',q);
    const body=answer.docs.map(d=>d.body).join('\n');
    for(const pattern of required)assert.match(body,pattern,q);
    results.push(evaluate({id,q,pattern:required[0]},'').result);
}
const combined=api.planAnswer(idx,'How do I install Legend Mod? What is LC?','');
assert.equal(combined.kind,'parts');
assert.equal(combined.docs.filter(d=>/^[1-4]\. /.test(d.title)).length,4);
assert(combined.docs.some(d=>d.title==='Legend Clan'));
const dependent=api.planAnswer(idx,'What is LC? What is their website?','');
assert.equal(dependent.kind,'parts');
assert(dependent.docs.some(d=>d.link==='https://www.join.lc/'));
const independent=api.planAnswer(idx,'What is LC? How do I use the HUD Editor?','');
assert.equal(independent.kind,'parts');
assert(independent.docs.some(d=>/HUD Editor/.test(d.title)));

const installTitles=['1. Install Tampermonkey','2. Enable Developer Mode or Allow User Scripts','3. Install Legend Express','4. Open Agar.io'];
for(const [id,q] of [
    ['INSTALL-GENERAL','how to install legend mod?'],
    ['INSTALL-FAQ','How do I install Legend Mod?'],
    ['INSTALL-CHROME','How to install Legend Mod on Chrome?'],
    ['INSTALL-FIREFOX','How to install Legend Mod on Firefox?'],
    ['INSTALL-EDGE','How can I install Legend Mod on Edge?'],
    ['INSTALL-USERSCRIPT','How do I install Legend Express userscript?']
] as const){
    const answer=api.planAnswer(idx,q,'');
    assert.equal(answer.kind,'composition','installation must not be summarized by the local model');
    assert.deepEqual(answer.docs.map(d=>d.title),installTitles,q);
    assert.match(answer.docs[1]!.body,/Chrome 138 and newer/);
    assert.match(answer.docs[1]!.body,/Allow User Scripts/);
    assert.match(answer.docs[1]!.body,/Developer Mode/);
    assert.match(answer.docs[1]!.body,/Firefox does not require the Chromium Developer Mode setting/);
    assert(answer.actions?.some(a=>a.url==='/#lm-install-steps'));
    if(/Firefox|userscript/i.test(q))assert(!answer.actions?.some(a=>a.url.startsWith('https://chromewebstore.google.com/')));
    const topic=api.nextTopic(q,'',answer);
    assert.equal(topic,'Legend Mod installation');
    assert.deepEqual(api.planAnswer(idx,'What is step 2?',topic).docs.map(d=>d.title),[installTitles[1]]);
    results.push(evaluate({id,q,pattern:/Install Tampermonkey/i}).result);
}
const incomplete=sandbox.api.createIndex(idx.docs.filter(d=>d.title!=='Legend Mod: Enable Developer Mode or Allow User Scripts'));
const missing=sandbox.api.planAnswer(incomplete,'How do I install Legend Mod?','');
assert.equal(missing.kind,'composition');
assert.equal(missing.docs.length,0,'incomplete installation data must not produce an incomplete procedure');
assert(missing.actions?.some(a=>a.url==='/#lm-install-steps'));

for(const q of ['How can I control two characters at once in Expanding Land?', 'How do I make the picture sharper without High DPI?', 'How can I rearrange my HUD? What is LC?', 'How can I move interface boxes around in another application?', 'How do I change my keyboard shortcuts in Windows?']){
    assert.equal(api.semanticQuestion(q),q,'semantic normalization must retain restrictions and explicit context');
}
assert.equal(api.semanticQuestion('How do I rewatch a recorded game?'),'What is the Replay Studio?');
assert.equal(api.semanticQuestion('What is the creepy zombie theme?'),'What is Dying Light?');
for(const [prefix,first] of [['THREAD-LC','What is LC?'],['THREAD-CLAN','What is Legend Clan?']] as const){
    let prior='';
    for(const c of [
        {id:prefix+'-1',q:first,link:clan,pattern:/clan/i},
        {id:prefix+'-2',q:'What is their website?',link:clan},
        {id:prefix+'-3',q:'When was it founded?',link:history,pattern:/12\/11\/2016/},
        {id:prefix+'-4',q:'How can I join?',link:clan,pattern:/join|discord|recruit/i}
    ]){const r=evaluate(c,prior);results.push(r.result);prior=r.next;}
}
for(const [id,q,prior,link] of [
    ['FOLLOW-LC-RULES','And the rules?','Legend Clan', '/Lc/rules.html'],
    ['FOLLOW-EL-DOCS','Where can I find its documentation?','Expanding Land','https://help.expanding.land/'],
    ['FOLLOW-LM-REPO','And GitHub?','Legend Mod','https://github.com/jimboy3100/jimboy3100.github.io'],
    ['FOLLOW-SKIN','What is its website?','Skin Checker','https://www.legendmod.ml/skins/skinchecker.html']
] as const)results.push(evaluate({id,q,link},prior).result);
let topic='';
for(const c of [
    {id:'THREAD-EL-1',q:'What is EL?',link:'https://expanding.land/'},
    {id:'THREAD-EL-2',q:'Where can I find its documentation?',link:'https://help.expanding.land/'},
    {id:'THREAD-EL-3',q:'And GitHub?',link:'https://github.com/nicknameisavailable/LegendWorld'},
    {id:'THREAD-EL-4',q:'And the website?',link:'https://expanding.land/'}
]){
    const r=evaluate(c,topic);results.push(r.result);topic=r.next;
}
const comparison=api.planAnswer(idx,'What is the difference between LC and EL?','');
assert(comparison.docs.some(d=>d.title==='Legend Clan'));
assert(comparison.docs.some(d=>d.title==='Expanding Land'));
assert(!comparison.docs.some(d=>d.title.includes('Announcement')));
const comparisonTopic=api.nextTopic('What is the difference between LC and EL?','',comparison);
assert.equal(comparisonTopic,'Legend Clan / Expanding Land');
const multiple=api.planAnswer(idx,'What is their website?',comparisonTopic);
assert(multiple.actions?.some(a=>a.url==='https://www.join.lc/'));
assert(multiple.actions?.some(a=>a.url==='https://expanding.land/'));
assert.equal(api.nextTopic('What is their website?',comparisonTopic,multiple),comparisonTopic);
const feature=api.planAnswer(idx,'Does it require a reload?','High DPI rendering (sharper, slower)');
assert(feature.docs.some(d=>/high dpi/i.test(d.title)),'feature follow-up retains setting context');
const fakeDocs=[{title:'Layout editor',body:'The editor supports named layouts with grid snapping and precise alignment.',source:'/knowledge/features.json',link:'',context:'Legend Mod',updated:'',rank:0},{title:'Unrelated settings',body:'The settings contain an alignment option and independent named presets.',source:'/knowledge/features.json',link:'',context:'Legend Mod',updated:'',rank:0}];
const fakeIndex=sandbox.api.createIndex(fakeDocs);
const found=sandbox.api.bodyEvidence(fakeIndex,'Which feature supports grid snapping?','');
assert.equal(found[0]?.title,'Layout editor','body-only passage match');
assert(sandbox.api.nativeRetrieve(fakeIndex,'Which feature supports grid snapping?','',{kind:'retrieval',docs:[]}).some(d=>d.title==='Layout editor'));
assert.equal(sandbox.api.bodyEvidence(fakeIndex,'grid snapping Antarctica','').length,0,'unknown query terms block speculative body evidence');
assert(sandbox.api.editorialExcerpt('Preface '.repeat(2000)+' Distinctive calibration evidence is here.','distinctive calibration').includes('Distinctive calibration evidence'),'long single-line document retains late relevant passage');
const registry=JSON.parse(read('knowledge/source-index.json')) as {registeredFiles:number;indexedFiles:number;files:{source:string}[]};
const technical=[
    ['TECH-1','Which file defines lmPlayGate?','LMexpress/engine/core/multibox/mb-camera-hud.ts'],
    ['TECH-2','Where is drawGhostCells implemented?','LMexpress/engine/core/render/render-2d-overlays.ts'],
    ['TECH-3','Which file contains planAnswer?','lib/lm-knowledge-assistant.ts'],
    ['TECH-4','Where is hotkeysCommand.ts defined?','LMexpress/engine/hotkeysCommand.ts'],
    ['TECH-5','Which file defines the settings schema map-settings.ts?','LMexpress/engine/core/settings/map-settings.ts']
].map(([id,q,expected])=>{assert(id&&q&&expected);assert(fs.existsSync(path.join(root,expected)),expected+' exists');const t=performance.now();const catalog=JSON.parse(read('knowledge/repository-index.json')) as unknown;const candidates=[...new Set([...sandbox.api.catalogCandidates(catalog,q).map(h=>h.path),...sandbox.api.codeCandidates(registry,q,'')])];return {id,q,expected,candidates,status:candidates.includes(expected)?'PASS':'MISS',indexed:registry.files.some(f=>f.source===expected),ms:performance.now()-t};});
const warm:number[]=[];
for(let i=0;i<3;i++)for(const c of cases){const t=performance.now();api.planAnswer(idx,c.q,'');warm.push(performance.now()-t);}
function summary(xs:number[]){const s=[...xs].sort((a,b)=>a-b);return {samples:s.length,p50:s[Math.ceil(s.length*.5)-1],p95:s[Math.ceil(s.length*.95)-1],max:s[s.length-1]};}
const report={revision:childProcess.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),node:process.version,platform:process.platform,assets:payloads.length+1,bytes,gzipBytes,documents:idx.docs.length,facts:[...idx.facts.values()].reduce((n,f)=>n+f.length,0),codeIndex:{registered:registry.registeredFiles,indexed:registry.indexedFiles,bytes:Buffer.byteLength(read('knowledge/source-index.json'))},cold:summary(cold),warm:summary(warm),results,technical};
console.log(JSON.stringify(report,null,2));
if(process.argv.includes('--strict')&&(results.some(r=>r.status!=='PASS')||technical.some(r=>r.status!=='PASS')))process.exitCode=1;

}
if(process.argv.includes('--legend-ai-quality')){legendAiQuality();process.exit(process.exitCode||0);}

interface ClassifiedUrl {
    kind: string;
    ref: string;
    path: string;
}
interface ExtractResult {
    refs: Array<{ status: string; target: string }>;
    patterns: Array<{ prefix: string; suffix?: string }>;
}
interface ReferencesMod {
    classifyUrl(host: string, pathname: string, cfg: unknown): ClassifiedUrl | null;
    extract(file: string, content: string, opts: { cfg: unknown; inv: unknown; external: boolean }): ExtractResult;
}
interface HtmlExecutionMod {
    scanHtmlExecution(source: string): Array<{ kind: string; start: number; end: number; line: number; context: string }>;
}
const R = require('../audit/references') as ReferencesMod;
const cfg = { own: new Set(['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io']), mirror: new Set(['jimboy3000.github.io']), ownRepo: 'jimboy3100/jimboy3100.github.io' };
const targetPath = 'LMexpress/mobileApp/LegendMod-Android.apk';
const root = '/jimboy3100/jimboy3100.github.io/';
const inv = { exist: new Set([targetPath, 'LMexpress/assets/icons/a.png', 'LMexpress/assets/icons/index.html']), dirs: new Set(['LMexpress', 'LMexpress/mobileApp', 'LMexpress/assets', 'LMexpress/assets/icons']), lower: new Map<string, string>() };
let n = 0;
function check(name: string, fn: () => void): void { fn(); n++; console.log('ok ' + name); }
for (const [host, p] of [
    ['github.com', root + 'raw/refs/heads/master/' + targetPath],
    ['github.com', root + 'raw/master/' + targetPath],
    ['raw.githubusercontent.com', root + 'refs/heads/master/' + targetPath],
    ['raw.githubusercontent.com', root + 'master/' + targetPath],
    ['cdn.jsdelivr.net', '/gh' + root.slice(0, -1) + '@master/' + targetPath]
]) {
    check(host + p, () => {
        const c = R.classifyUrl(host, p, cfg);
        assert.equal(c?.kind, 'raw'); assert.equal(c?.ref, 'master'); assert.equal(c?.path, '/' + targetPath);
        const found = R.extract('outside.html', '<a href="https://' + host + p + '">APK</a>', { cfg, inv, external: true });
        assert(found.refs.some(r => r.status === 'ok' && r.target === targetPath));
    });
}
check('knowledge assistant core runs without a browser and keeps the seam the Discord bot extracts (#220)', () => {
    const repo = path.resolve(__dirname, '../..');
    const file = (p: string): string => fs.readFileSync(path.join(repo, p), 'utf8');
    type CoreAnswer = { kind: string; intro?: string; docs: Array<{ link: string }> };
    const core = require('../../lib/lm-knowledge-assistant.js') as {
        EXPECTED_JSON_PATHS: string[];
        knowledgePaths(manifest: unknown): { paths: string[]; defects: number };
        isValidJsonDoc(value: unknown, path?: string | boolean): boolean;
        immediateIntent(question: string): CoreAnswer | null;
        retrievalAnswer(index: unknown, question: string, prior: string): { answer: CoreAnswer; passages: unknown[] };
        collect(data: unknown, path: string): unknown[];
        collectText(text: string): unknown[];
        createIndex(records: unknown[]): unknown;
        safeSplitCut(body: string): number;
    };
    const source = file('lib/lm-knowledge-assistant.js');
    const exported = source.indexOf('module.exports =');
    const seam = source.indexOf('/* End of the browser-independent core.');
    assert(exported > 0 && seam > exported, 'the core end marker follows the Node export');
    assert(!/\b(?:document|localStorage|sessionStorage)\./.test(source.slice(0, exported).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), 'no DOM or storage access in the core');
    const manifest = JSON.parse(file('knowledge/api.json')) as unknown;
    assert(core.isValidJsonDoc(manifest, true));
    const selected = core.knowledgePaths(manifest);
    assert.equal(selected.defects, 0);
    for (const p of core.EXPECTED_JSON_PATHS) assert(selected.paths.includes(p), p);
    assert.equal(core.knowledgePaths({ resources: [{ url: 'https://example.com/knowledge/faq.json' }, { url: '' }, { url: 'https://www.legendmod.ml/knowledge/graph.ttl' }] }).defects, 2);
    for (const p of selected.paths) assert(core.isValidJsonDoc(JSON.parse(file(p.slice(1))), p), p);
    assert.equal(core.immediateIntent('Who are you?')?.intro, 'Identity');
    assert.equal(core.immediateIntent('Which file contains planAnswer?'), null);
    const index = core.createIndex([...selected.paths.flatMap(p => core.collect(JSON.parse(file(p.slice(1))), p)), ...core.collectText(file('llms-full.txt'))]);
    const install = core.retrievalAnswer(index, 'How do I install Legend Mod?', '').answer;
    assert.equal(install.kind, 'composition');
    assert(install.docs.length >= 3 && install.docs.every(d => d.link.startsWith('https://www.legendmod.ml/')));
    assert.equal(core.retrievalAnswer(index, 'What is the capital of Antarctica?', '').answer.docs.length, 0);
    assert.equal(core.safeSplitCut('short'), 5);
});
check('pinned tag named master is not a mutable branch', () => {
    const p = root + 'refs/tags/master/' + targetPath;
    assert.equal(R.classifyUrl('raw.githubusercontent.com', p, cfg)?.ref, 'refs/tags/master');
    const found = R.extract('outside.html', '<a href="https://raw.githubusercontent.com' + p + '">APK</a>', { cfg, inv, external: true });
    assert(found.refs.some(r => r.status === 'unchecked'));
});
check('similar repository name on CDN is not our repository', () => assert.equal(R.classifyUrl('cdn.jsdelivr.net', '/gh' + root.slice(0, -1) + '-other@master/a.js', cfg), null));
check('API and unrelated domains are not static aliases', () => {
    assert.equal(R.classifyUrl('api.legendmod.ml', '/stats', cfg), null);
    assert.equal(R.classifyUrl('www.join.lc', '/', cfg), null);
});
check('external dynamically constructed path is retained', () => {
    const found = R.extract('outside.js', "var x = 'https://www.legendmod.ml/LMexpress/assets/icons/' + name + '.png';", { cfg, inv, external: true });
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/' && p.suffix === '.png'));
});
check('external directory variable is retained even if it has index.html', () => {
    const found = R.extract('outside.js', "var base = 'https://www.legendmod.ml/LMexpress/assets/icons/';", { cfg, inv, external: true });
    assert(found.patterns.some(p => p.prefix === 'LMexpress/assets/icons/'));
});
check('bare origin in postMessage does not protect all files by itself', () => {
    const found = R.extract('outside.js', "var origin = 'https://www.legendmod.ml';", { cfg, inv, external: true });
    assert(!found.patterns.some(p => p.prefix === ''));
});

/* Live legacy files under quarantine/extras-old keep their addresses: every one a live page, script or
   style names is a public-urls.json compatibility entry whose why names a live referrer, and
   deletion-guard refuses to delete it (quarantine/README.md, live legacy content). */
interface PublicUrlEntry { path?: string; glob?: string; why?: string }
interface PublicUrlsCompat {
    compatibility?: PublicUrlEntry[];
    hosts?: { own?: string[]; mirror?: string[] };
    crossRepos?: Array<{ name: string; path: string; repository?: string }>;
}
interface DeletionGuardMod {
    validate(paths: readonly string[], before: PublicUrlsCompat, after: PublicUrlsCompat, oldRecords: readonly never[], records: readonly never[], sitemap?: readonly string[]): string[];
    protectedMatcher(configs: readonly PublicUrlsCompat[], extra?: readonly string[]): (p: string) => unknown;
    sitemapPages(xml: string, doc: PublicUrlsCompat): string[];
    expandManifest(doc: unknown): { records: Array<{ oldPath: string; reason: string }>; problems: string[] };
}
check('live quarantine/extras-old files are compatibility URLs with a live referrer, and deletion-guard refuses to delete them', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const guard = require('../audit/deletion-guard') as DeletionGuardMod;
    const pu = JSON.parse(fs.readFileSync(path.join(repoRoot, 'developers/audit/public-urls.json'), 'utf8')) as PublicUrlsCompat;
    const grep = childProcess.execFileSync('git', ['grep', '-I', '-o', '-E', 'quarantine(/|%2F)extras-old(/|%2F)[A-Za-z0-9_.%/-]+', '--',
        '*.html', '*.js', '*.ts', '*.css', ':(exclude)quarantine', ':(exclude)languages', ':(exclude,glob)developers/*/**'], { cwd: repoRoot, encoding: 'utf8' });
    const referrers = new Map<string, Set<string>>();
    for (const line of grep.split(/\r?\n/)) {
        const at = line.indexOf(':');
        if (at < 0) continue;
        const target = decodeURIComponent(line.slice(at + 1));
        const file = path.join(repoRoot, target);
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
        const from = referrers.get(target) || new Set<string>();
        from.add(line.slice(0, at));
        referrers.set(target, from);
    }
    const live = [...referrers.keys()].sort();
    assert.deepEqual(live, [
        'quarantine/extras-old/2020.html',
        'quarantine/extras-old/LcHistory/LcSlideshow.html',
        'quarantine/extras-old/LcHistory/LegendClanAdvertisementFinal.mp4',
        'quarantine/extras-old/banneranimated3.html',
        'quarantine/extras-old/banneranimated4.html',
        'quarantine/extras-old/banneranimated9.html',
        'quarantine/extras-old/banneranimatedLegendmod2020.html',
        'quarantine/extras-old/jim.lm'
    ], 'the live files name other quarantine/extras-old files: register them in public-urls.json compatibility and quarantine/README.md');
    for (const p of live) {
        const entry = (pu.compatibility || []).find(e => e.path === p);
        const from = [...(referrers.get(p) || [])];
        assert(entry, p + ' is not a public-urls.json compatibility entry');
        assert(from.some(r => (entry.why || '').includes(r)), p + ': its why names none of its live referrers ' + from.join(', '));
    }
    const problems = guard.validate(live, pu, pu, [], []);
    for (const p of live) assert(problems.includes(p + ': protected public path; retain original address'), 'deletion-guard does not refuse to delete ' + p);
});

/* Every sitemap.xml page keeps its address: deletion-guard protects each <loc> on our own or mirror hosts. */
const puRoot = path.resolve(__dirname, '../..');
const puGuard: DeletionGuardMod = require('../audit/deletion-guard');
const puDoc: PublicUrlsCompat = JSON.parse(fs.readFileSync(path.join(puRoot, 'developers/audit/public-urls.json'), 'utf8'));
const puSitemap = puGuard.sitemapPages(fs.readFileSync(path.join(puRoot, 'sitemap.xml'), 'utf8'), puDoc);
check('deletion-guard protects every sitemap.xml page', () => {
    assert.deepEqual(puGuard.sitemapPages('<loc>https://www.legendmod.ml/</loc><loc>https://www.legendmod.ml/skins/</loc><loc>https://example.com/a.html</loc><loc>https://jimboy3000.github.io/a%20b.html</loc>', puDoc),
        ['index.html', 'skins/index.html', 'a b.html']);
    assert(puSitemap.includes('compare.html') && puSitemap.length > 50, 'sitemap.xml pages not read');
    const kept = ['compare.html', 'lib/lm-theme-bridge.js', ...puSitemap];
    const problems = puGuard.validate(kept, puDoc, puDoc, [], [], puSitemap);
    for (const p of kept) assert(problems.includes(p + ': protected public path; retain original address'), 'deletion-guard does not refuse to delete ' + p);
});

/* Paths other repositories (expandingland, legendworld-help, joinlc) load by address are compatibility
   entries with a why; with the sibling checkouts present, every ok cross-repository target is protected. */
const crossRepoPaths = [
    'extras/legendffa.html', 'lib/lm-i18n.js', 'lib/lm-theme-bridge.js', 'lib/lm-public-site.js', 'css/website/public-site.css', 'css/website/public-fonts.css',
    'banners/icon192.png', 'banners/icon512.png', 'features.html', 'faq.html', 'developers/index.html',
    'LMexpress/assets/icons/iconLc32.png', 'LMexpress/assets/icons/expanding_ico.ico', 'LMexpress/assets/icons/expanding-land.png',
    'LMexpress/assets/icons/icon512.png', 'LMexpress/assets/icons/iconexpanding-land2.png', 'LMexpress/assets/icons/icon128croped.gif',
    'LMexpress/assets/icons/icon32croped.ico.gif'
];
check('cross-repository-used paths are compatibility URLs with a why, and deletion-guard refuses to delete them', () => {
    for (const p of crossRepoPaths) {
        const entry = (puDoc.compatibility || []).find(e => e.path === p);
        assert(entry && (entry.why || '').trim().length >= 12, p + ' is not a public-urls.json compatibility entry with a why');
        assert(!puSitemap.includes(p), p + ' is a sitemap page; drop it from this list');
    }
    const problems = puGuard.validate(crossRepoPaths, puDoc, puDoc, [], [], puSitemap);
    for (const p of crossRepoPaths) assert(problems.includes(p + ': protected public path; retain original address'), 'deletion-guard does not refuse to delete ' + p);
});
/* Grouped manifest records (deletion-guard.js --compact) are the per-file records they expand to: a
   listed file keeps its evidence, any other file inside the grouped folder has no record and fails,
   and a list that does not match its count or sha256 is refused. */
check('deletion-guard: a deletion inside a grouped folder with no record fails, a grouped one passes', () => {
    const man = JSON.parse(fs.readFileSync(path.join(puRoot, 'developers/audit/manifest.json'), 'utf8')) as
        { groups?: Array<{ prefix: string; count: number; sha256: string; names: string[] }> };
    const g = (man.groups || []).find(x => x.prefix === 'LMexpress/challenges/days/');
    assert(g && g.count === 1336 && g.names.includes('02-01/r1/banner/.gitkeep'), 'the 1336 Daily Challenges placeholders are not one group');
    const ex = puGuard.expandManifest(man);
    assert.deepEqual(ex.problems, []);
    const listed = g.prefix + '02-01/r1/banner/.gitkeep', unlisted = g.prefix + '02-01/r1/banner/unrecorded.png';
    const listedRecord = ex.records.find(r => r.oldPath === listed);
    assert(listedRecord && listedRecord.reason.includes('02-01/r1/banner/') && !/\{(?:path|name|dir)\}/.test(JSON.stringify(listedRecord)), 'the grouped record does not expand to its file');
    const problems = puGuard.validate([listed, unlisted], puDoc, puDoc, [], ex.records as never[], puSitemap);
    assert.deepEqual(problems, [unlisted + ': missing approved migration record']);
    /* the old evidence is not fresh evidence for a second deletion of the same path */
    assert(puGuard.validate([listed], puDoc, puDoc, ex.records as never[], ex.records as never[], puSitemap).includes(listed + ': old manifest record is not fresh evidence for this deletion'));
    const tampered = Object.assign({}, man, { groups: (man.groups || []).map(x => x === g ? Object.assign({}, x, { names: [...x.names, '12-31/zz-unrecorded.png'].sort() }) : x) });
    assert(puGuard.expandManifest(tampered).problems.some(p => /LMexpress\/challenges\/days\/\): count 1336 is not the 1337 listed names/.test(p)), 'a name added to a group without its count is not refused');
    const rehashed = Object.assign({}, man, { groups: (tampered.groups || []).map(x => x.prefix === g.prefix && x.names.length === 1337 ? Object.assign({}, x, { count: 1337 }) : x) });
    assert(puGuard.expandManifest(rehashed).problems.some(p => /sha256 does not match/.test(p)), 'a name added to a group without its sha256 is not refused');
});
interface CrossAuditMod {
    reposBase(repo: string): string;
    load(repo: string, opts: { cross: boolean }): {
        cross: Array<{ name: string; present: boolean; scan?: Map<string, { refs: Array<{ status: string; target: string; comment?: unknown }> }> }>;
    };
}
check('every ok cross-repository target is a protected public path (sibling checkouts)', () => {
    const audit: CrossAuditMod = require('../audit/audit');
    const base = audit.reposBase(puRoot);
    const present = (puDoc.crossRepos || []).filter(r => [r.path.replace(/^\.\.\//, ''), (r.repository || '').split('/').pop() || '']
        .some(d => d && path.resolve(base, d) !== puRoot && fs.existsSync(path.join(base, d, '.git'))));
    if (!present.length) { console.log('skip cross-repo contract: no sibling checkouts'); return; }
    const isProtected = puGuard.protectedMatcher([puDoc], puSitemap);
    const unregistered: string[] = [], scanned: string[] = [], absent: string[] = [];
    for (const c of audit.load(puRoot, { cross: true }).cross) {
        (c.present ? scanned : absent).push(c.name);
        for (const [file, res] of c.scan || []) {
            for (const r of res.refs) if (r.status === 'ok' && !r.comment && !isProtected(r.target)) unregistered.push(c.name + ':' + file + ' -> ' + r.target);
        }
    }
    assert.deepEqual([...new Set(unregistered)], [], 'cross-repository targets no protected glob of public-urls.json or sitemap.xml covers');
    console.log('0 unregistered cross-repo targets (scanned: ' + scanned.join(', ') + '; absent: ' + (absent.join(', ') || 'none') + ')');
});

const redirectRoot = path.resolve(__dirname, '../..');
type RedirectFixtureRoute = 'home' | 'skins' | 'clan' | 'features' | 'developers' | 'faq';
const redirectOld: Record<RedirectFixtureRoute, string> = {
    features: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&').filter(function(part){return part.indexOf('lm=')===0;});target.hash=['Features'].concat(parts).join('&');location.replace(target.href);",
    developers: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&').filter(function(part){return part.indexOf('lm=')===0;});target.hash=['Developers'].concat(parts).join('&');location.replace(target.href);",
    faq: "var target=new URL('/',location.origin);target.search=location.search;target.searchParams.delete('nav');var parts=location.hash.slice(1).split('&');var anchors={controls:'lm-faq-gameplay',macros:'lm-faq-gameplay',skins:'lm-faq-howDoIAdd',troubleshooting:'lm-faq-setup',servers:'lm-faq-doesLegendModWork'};var anchor=Object.prototype.hasOwnProperty.call(anchors,parts[0])?anchors[parts[0]]:'lm-faq-setup';target.hash=[anchor].concat(parts.filter(function(part){return part.indexOf('lm=')===0;})).join('&');location.replace(target.href);",
    home: "location.replace('https://www.legendmod.ml/'+(location.hash||''));",
    skins: "location.replace('https://www.legendmod.ml/skins/'+(location.hash||''));",
    clan: "window.location.replace('https://www.legendmod.ml/Lc/Lc.html');"
};
function executeRedirect(src: string, route: string | null, href: string, hasScript = true): string[] {
    const u = new URL(href);
    const calls: string[] = [];
    const location = { origin: u.origin, search: u.search, hash: u.hash, replace: (target: string): void => { calls.push(target); } };
    vm.runInNewContext(src, { URL, URLSearchParams, location, window: { location }, document: { currentScript: hasScript ? { getAttribute: () => route } : null } }, { timeout: 1000 });
    return calls;
}
check('native redirect compatibility with old URLs, theme payloads, and FAQ anchors', () => {
    const redirectJs = fs.readFileSync(path.join(redirectRoot, 'lib/lm-public-redirects.js'), 'utf8');
    const hashes = ['', '#controls', '#macros', '#skins', '#troubleshooting', '#servers', '#constructor', '#__proto__', '#lm=abc%26def', '#controls&lm=%7B%22x%22%3A1%7D&ignore=yes&lm=2', '#unknown&LM=abc&lm=', '#%63ontrols', '#a%20b'];
    const queries = ['', '?nav=foo&lang=el&x=%2B&nav=bar', '?x=1&x=2&lm=foo', '?q=a%20b&nav=&empty='];
    const legacyRoutes: RedirectFixtureRoute[] = ['features', 'developers', 'faq'];
    for (const route of legacyRoutes)
        for (const host of ['https://www.legendmod.ml', 'https://jimboy3100.github.io', 'https://legendmod.ml'])
            for (const q of queries) for (const h of hashes) {
                const href = host + '/old.html' + q + h;
                assert.deepEqual(executeRedirect(redirectJs, route, href), executeRedirect(redirectOld[route], route, href), route + ' ' + href);
            }
    /* WEB-004: home, skins and clan preserve validated supported query/hash state while filtering unsafe tokens */
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://jimboy3100.github.io/old.html?lm=el&token=secret#Features&lm=abc'),
        ['https://www.legendmod.ml/?lm=el#Features&lm=abc']);
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://www.legendmod.ml/old.html#constructor'),
        ['https://www.legendmod.ml/']);
    assert.deepEqual(executeRedirect(redirectJs, 'skins', 'https://jimboy3100.github.io/skins/skins.html?lm=en&bad=1#lowres&lm=theme1'),
        ['https://www.legendmod.ml/skins/?lm=en#lowres&lm=theme1']);
    assert.deepEqual(executeRedirect(redirectJs, 'clan', 'https://jimboy3100.github.io/Lc/index.html?lm=de&secret=x#Members&lm=dark'),
        ['https://www.legendmod.ml/Lc/Lc.html?lm=de#Members&lm=dark']);
    assert.deepEqual(executeRedirect(redirectJs, 'clan', 'https://www.legendmod.ml/Lc/index.html?nav=Gallery'),
        ['https://www.legendmod.ml/Lc/Lc.html?nav=Gallery']);
    /* a game theme token with a menu background is longer than 512 characters (lm-theme-bridge reads up to
     * 4096): home, skins, clan and the extension privacy page keep it, in the hash and in ?lm= */
    const longTheme = 'eyJwYyI6IiMwMDI0M2UiL' + 'A'.repeat(1400), tooLong = 'A'.repeat(4097);
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://jimboy3100.github.io/extras/website/index.html#lm=' + longTheme),
        ['https://www.legendmod.ml/#lm=' + longTheme]);
    assert.deepEqual(executeRedirect(redirectJs, 'skins', 'https://jimboy3100.github.io/skins/skins.html#lowres&lm=' + longTheme),
        ['https://www.legendmod.ml/skins/#lowres&lm=' + longTheme]);
    assert.deepEqual(executeRedirect(redirectJs, 'clan', 'https://jimboy3100.github.io/Lc/index.html#Members&lm=' + longTheme),
        ['https://www.legendmod.ml/Lc/Lc.html#Members&lm=' + longTheme]);
    assert.deepEqual(executeRedirect(redirectJs, 'extension-privacy', 'https://jimboy3100.github.io/LMexpress/privacy.html?lm=' + longTheme),
        ['https://www.legendmod.ml/privacy.html?lm=' + longTheme + '#extension']);
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://jimboy3100.github.io/old.html?lm=' + tooLong + '&v=2#lm=' + tooLong),
        ['https://www.legendmod.ml/?v=2']);
    for (const bad of ['unknown', 'https://evil.example', null])
        assert.deepEqual(executeRedirect(redirectJs, bad, 'https://www.legendmod.ml/old.html'), []);
    assert.deepEqual(executeRedirect(redirectJs, 'home', 'https://www.legendmod.ml/old.html', false), []);
    /* the old game page LMexpress/LMexpress.html (a redirect since 2026-12-08): play.html with the query and hash as they are */
    assert.deepEqual(executeRedirect(redirectJs, 'game', 'https://jimboy3100.github.io/LMexpress/LMexpress.html?sip=wss%3A%2F%2Fparty.delt.io&r=Private&m=10020#lm=abc&x'),
        ['https://www.legendmod.ml/play.html?sip=wss%3A%2F%2Fparty.delt.io&r=Private&m=10020#lm=abc&x']);
    assert.deepEqual(executeRedirect(redirectJs, 'game', 'https://www.legendmod.ml/LMexpress/LMexpress.html'), ['https://www.legendmod.ml/play.html']);
    assert.deepEqual(executeRedirect(redirectJs, 'game', 'https://www.legendmod.ml/LMexpress/LMexpress.html', false), []);
});
check('all eleven redirect pages embed only their assigned generated classic region', () => {
    const redirectJs = fs.readFileSync(path.join(redirectRoot, 'lib/lm-public-redirects.js'), 'utf8');
    const pages: readonly [string, RedirectFixtureRoute | 'game'][] = [
        ['features.html', 'features'], ['developers/index.html', 'developers'], ['faq.html', 'faq'],
        ['extras/website/index.html', 'home'], ['extras/website/index2.html', 'home'], ['extras/website/index3.html', 'home'],
        ['skins/skins.html', 'skins'], ['skins/skins3.html', 'skins'], ['skins/skinsworking.html', 'skins'], ['Lc/index.html', 'clan'],
        ['LMexpress/LMexpress.html', 'game']
    ];
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    for (const [file, route] of pages) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        /* WEB-004: meta refresh only inside <noscript> so JS redirects never race */
        assert(!/^<meta\s[^>]*http-equiv=["']refresh["']/im.test(html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '')), file + ' meta refresh wrapped in noscript');
        const a = '<!-- lm-redirect:start -->', b = '<!-- lm-redirect:end -->';
        const start = html.indexOf(startMarker(a)), end = html.indexOf(b);
        function startMarker(m: string): string { return m; }
        assert(start >= 0 && end > start, file);
        assert.equal(html.lastIndexOf(a), start, file);
        assert.equal(html.lastIndexOf(b), end, file);
        const block = norm(html.slice(start + a.length, end));
        const open = '<script data-lm-redirect="' + route + '">';
        assert(block.startsWith(open) && block.endsWith('</script>'), file);
        const embedded = norm(block.slice(open.length, -'</script>'.length));
        assert.equal(embedded, norm(redirectJs), file);
        const href = 'https://jimboy3100.github.io/' + file + '?nav=x&lang=el#controls&lm=abc';
        if (route === 'features' || route === 'developers' || route === 'faq') {
            assert.deepEqual(executeRedirect(embedded, route, href), executeRedirect(redirectOld[route], route, href), file);
        }
    }
    /* WEB-003: Lc/index.html has viewport, noscript refresh and accessible link */
    const clanRedir = fs.readFileSync(path.join(redirectRoot, 'Lc/index.html'), 'utf8');
    assert.match(clanRedir, /<meta\s+name="viewport"/);
    assert.match(clanRedir, /<noscript><meta\s+http-equiv="refresh"[^>]*Lc\/Lc\.html/);
    assert.match(clanRedir, /<a\s+href="https:\/\/www\.legendmod\.ml\/Lc\/Lc\.html">/);
    /* the old game page: canonical, noscript refresh and link to play.html, no script but its redirect region */
    const gameRedir = fs.readFileSync(path.join(redirectRoot, 'LMexpress/LMexpress.html'), 'utf8');
    assert.match(gameRedir, /<link rel="canonical" href="https:\/\/www\.legendmod\.ml\/play\.html">/);
    assert.match(gameRedir, /<noscript><meta http-equiv="refresh" content="0; url=https:\/\/www\.legendmod\.ml\/play\.html"><\/noscript>/);
    assert.match(gameRedir, /<a href="https:\/\/www\.legendmod\.ml\/play\.html">/);
    assert.equal((gameRedir.match(/<script\b/g) || []).length, 1, 'LMexpress/LMexpress.html: one script, the redirect');
});
check('nickname generator regions retain shared native source ownership and mode behavior', () => {
    const nickJs = fs.readFileSync(path.join(redirectRoot, 'nicks/nick-generator.js'), 'utf8');
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    assert(nickJs.replace(/\r\n/g, '\n').startsWith('// GENERATED by developers/tools/build-typescript.js from nicks/nick-generator.ts\n'));
    assert.doesNotThrow(() => new vm.Script(nickJs, { filename: 'nicks/nick-generator.js' }));
    for (const [file, mode] of [['nicks/index.html', 'modern'], ['nicks/nicknamechars.html', 'legacy']] as const) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        const a = '<!-- lm-nick-generator:start -->', b = '<!-- lm-nick-generator:end -->';
        const start = html.indexOf(a), end = html.indexOf(b);
        assert(start >= 0 && end > start, file);
        assert.equal(html.lastIndexOf(a), start, file);
        assert.equal(html.lastIndexOf(b), end, file);
        const block = norm(html.slice(start + a.length, end));
        const open = '<script type="text/javascript" charset="utf-8" data-lm-nick-mode="' + mode + '">';
        assert(block.startsWith(open) && block.endsWith('</script>'), file);
        assert.equal(norm(block.slice(open.length, -'</script>'.length)), norm(nickJs), file);
    }
    const runMode = (mode: 'modern' | 'legacy', value: string, buttons: unknown[] = [], onWin?: (w: Record<string, unknown>) => void): string[] => {
        class FakeInput {
            value = ''; storedValue?: string; selectionStart: number | null = 0; selectionEnd: number | null = 0;
            handlers: Record<string, (ev?: unknown) => void> = {};
            addEventListener(type: string, fn: (ev?: unknown) => void): void { this.handlers[type] = fn; }
            dispatchEvent(ev: { type: string }): void { if (this.handlers[ev.type]) this.handlers[ev.type](ev); }
        }
        class FakeEl {
            tagName: string; children: FakeEl[] = []; textContent = ''; innerHTML = '';
            className = ''; dir = ''; type = ''; dataset: Record<string, string> = {};
            constructor(tag: string) { this.tagName = tag; }
            append(...nodes: FakeEl[]): void { this.children.push(...nodes); }
            appendChild(node: FakeEl): FakeEl { this.children.push(node); return node; }
            replaceChildren(...nodes: FakeEl[]): void { this.children = [...nodes]; }
        }
        const input = new FakeInput();
        const result = new FakeEl('div');
        const win: Record<string, unknown> = {
            lmT: (k: string) => k === 'site.nicks.copy' ? 'Copy' : k,
            Math: Object.assign(Object.create(Math), { random: () => 0 })
        };
        const sandbox: Record<string, unknown> = {
            window: win, HTMLInputElement: FakeInput, Event: class { type: string; constructor(t: string) { this.type = t; } },
            lmT: win['lmT'], Math: win['Math'], AbortController,
            DOMException: class extends Error { constructor(m: string, name: string) { super(m); this.name = name; } },
            setTimeout, clearTimeout,
            document: {
                currentScript: { getAttribute: (k: string) => k === 'data-lm-nick-mode' ? mode : null },
                getElementById: (id: string) => id === 'nick_generator' ? input : id === 'nick_generator_result' ? result : null,
                createElement: (tag: string) => new FakeEl(tag),
                querySelectorAll: (s: string) => s === 'button' ? buttons : [],
                querySelector: () => null,
                referrer: ''
            }
        };
        vm.runInNewContext(nickJs, sandbox, { timeout: 1000 });
        if (onWin) onWin(win);
        (win['generateNick'] as (v: string) => boolean)(value);
        return result.children.map(p => p.children.length ? p.children[0].textContent : p.textContent);
    };
    const modAbc = runMode('modern', 'Abc');
    const legAbc = runMode('legacy', 'Abc');
    assert(modAbc.length > 0 && legAbc.length === modAbc.length && modAbc.every(r => r.length > 0) && legAbc.filter(r => r === '').length === 5);
    const modCyr = runMode('modern', 'Абв');
    const legCyr = runMode('legacy', 'Абв');
    assert(modCyr.some(r => r.includes('Абв')));
    assert(legCyr.filter(Boolean).length === 5 && legCyr.some(r => r === ''));
    /* the generator buttons (data-lm-nick-generate, the inline onclick handlers before): the region binds one click
     * listener to each, which calls the window function of the moment of the click, as the handler did */
    for (const mode of ['modern', 'legacy'] as const) {
        const clicks: Record<string, Array<() => void>> = {};
        const button = (kind: string | null): unknown => ({
            getAttribute: (k: string) => k === 'data-lm-nick-generate' ? kind : null,
            addEventListener: (t: string, fn: () => void) => { const key = t + ':' + kind; (clicks[key] = clicks[key] || []).push(fn); }
        });
        const calls: string[] = [];
        runMode(mode, '', [button('combo'), button('urban'), button(null)], (w) => {
            w['generateWordComboName'] = () => { calls.push('combo'); return Promise.resolve(); };
            w['generateNameWithUrbanWord'] = () => { calls.push('urban'); return Promise.resolve(); };
        });
        assert.deepEqual(Object.keys(clicks).sort(), ['click:combo', 'click:urban'], mode + ': one click listener per generator button');
        clicks['click:combo'][0](); clicks['click:urban'][0]();
        assert.deepEqual(calls, ['combo', 'urban'], mode + ': a click calls the window function');
    }
    for (const file of ['nicks/index.html', 'nicks/nicknamechars.html']) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        assert.deepEqual([...html.matchAll(/<button[^>]*\sdata-lm-nick-generate="(\w+)"/g)].map(m => m[1]), ['combo', 'urban'], file + ': generator buttons');
        assert(!/onclick="generate/.test(html), file + ': no inline generator handler');
    }
});

check('skin checker generated region retains source ownership and controls', () => {
    const page = 'skins/skinchecker.html';
    const html = fs.readFileSync(path.join(redirectRoot, page), 'utf8');
    const js = fs.readFileSync(path.join(redirectRoot, 'skins/skinchecker-page.js'), 'utf8');
    const begin = '<!-- lm-skinchecker:start -->';
    const end = '<!-- lm-skinchecker:end -->';
    const a = html.indexOf(begin), b = html.indexOf(end);
    assert(a >= 0 && b > a, page);
    assert.equal(html.lastIndexOf(begin), a, page);
    assert.equal(html.lastIndexOf(end), b, page);
    const body = html.slice(a + begin.length, b).trim();
    assert(body.startsWith('<script>') && body.endsWith('</script>'), page);
    const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
    assert.equal(normalize(body.slice('<script>'.length, -'</script>'.length)), normalize(js));
    assert(js.replace(/\r\n/g, '\n').startsWith('// GENERATED by developers/tools/build-typescript.js from skins/skinchecker-page.ts\n'));
    const controls = ['editor-canvas', 'preview-canvas', 'status', 'url-input', 'name-input',
        'color-select', 'zoom-range', 'rot-range', 'file-input', 'saved-list', 'download-btn',
        'keep-btn', 'copy-btn', 'lm-zoom-value', 'lm-rotation-value', 'load-btn', 'file-btn',
        'rot-left', 'rot-right', 'reset-btn'];
    const markup = html.slice(0, a) + html.slice(b + end.length);
    for (const id of controls) {
        const occurrences = [...markup.matchAll(new RegExp('\\bid=["\\x27]' + id + '["\\x27]', 'g'))];
        assert.equal(occurrences.length, 1, page + ' ' + id);
    }
    assert.doesNotThrow(() => new vm.Script(js, { filename: 'skinchecker-page.js' }));
});

check('skinrotator has two exact generated regions and one HTML owner', () => {
    const html = fs.readFileSync(path.join(redirectRoot, 'skinrotator.html'), 'utf8');
    const regions = [
        ['lm-skinrotator', 'skins/skinrotator-page.js'],
        ['lm-skinrotator-year', 'skins/skinrotator-year.js']
    ] as const;
    const intervals: [number, number][] = [];
    for (const [id, file] of regions) {
        const start = '<!-- ' + id + ':start -->', end = '<!-- ' + id + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a >= 0 && b > a, id);
        assert.equal(html.lastIndexOf(start), a, id);
        assert.equal(html.lastIndexOf(end), b, id);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), id);
        const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
        const js = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        assert.equal(normalize(block.slice('<script>'.length, -'</script>'.length)), normalize(js), id);
        assert.doesNotThrow(() => new vm.Script(js, { filename: file }));
        intervals.push([a, b + end.length]);
    }
    assert(intervals[0][1] < intervals[1][0], 'preserve main then year order');
    const fixture = JSON.parse(fs.readFileSync(path.join(redirectRoot, 'developers/tests/fixtures/generated.json'), 'utf8')) as unknown;
    assert(typeof fixture === 'object' && fixture !== null && 'generators' in fixture);
    const entries: unknown = fixture.generators;
    assert(Array.isArray(entries));
    const owners = entries.filter((entry: unknown) => {
        if (typeof entry !== 'object' || entry === null || !('outputs' in entry)) return false;
        const outputs: unknown = entry.outputs;
        return Array.isArray(outputs) && outputs.includes('skinrotator.html');
    });
    assert.equal(owners.length, 1, 'one final owner, two regions');
});

check('shared monitor helpers preserve pagination and duration boundaries', () => {
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/lm-monitor-common.js'), 'utf8');
    const win: {
        LMMonitorCommon?: {
            pages(n: number, c: number): number[];
            formatDuration(n: number): string;
            countryCode(v: unknown): string;
            format(template: string, vars: Record<string, string | number>): string;
            record(v: unknown): Record<string, unknown> | null;
            popoverTime(ts?: number): string;
            popoverDuration(secs?: number): string;
            popoverRow(label: string, valueHtml: string): string;
            popoverFlag(cc: string): string;
            parseServer(v: string): { id: string; region: string; mode: string };
        };
    } = {};
    vm.runInNewContext(js, { window: win, URL }, { timeout: 1000 });
    const api = win.LMMonitorCommon;
    assert(api);
    const normalize = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
    assert.deepEqual(normalize(api.pages(0, 0)), []);
    assert.deepEqual(normalize(api.pages(1, 0)), [0]);
    assert.deepEqual(normalize(api.pages(7, 3)), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(normalize(api.pages(20, 0)), [0, 1, 2, 3, 4, 5, -1, 19]);
    assert.deepEqual(normalize(api.pages(20, 10)), [0, -1, 8, 9, 10, 11, 12, -1, 19]);
    assert.deepEqual(normalize(api.pages(20, 19)), [0, -1, 14, 15, 16, 17, 18, 19]);
    assert.equal(api.formatDuration(0), '0s');
    assert.equal(api.formatDuration(59), '59s');
    assert.equal(api.formatDuration(60), '1m 0s');
    assert.equal(api.formatDuration(3599), '59m 59s');
    assert.equal(api.formatDuration(3600), '1h 0m');
    assert.equal(api.countryCode('GR'), 'gr');
    assert.equal(api.countryCode('<invalid>'), 'un');
    // the template and JSON object helpers the live and history pages share
    assert.equal(api.format('{a} / {b} · {a}', { a: 3, b: 'x' }), '3 / x · 3');
    assert.equal(api.format('{missing}', {}), '{missing}');
    const obj = { k: 1 };
    assert.equal(api.record(obj), obj);
    assert.equal(api.record([1]), null);
    assert.equal(api.record(null), null);
    assert.equal(api.record('x'), null);
    // the IP popover's formatters of both pages
    assert.equal(api.popoverTime(0), '—');
    assert.equal(api.popoverDuration(59), '0m');
    assert.equal(api.popoverDuration(3720), '1h 2m');
    assert.equal(api.popoverRow('<IP>', '<b>1</b>'), '<div class="ip-pop-row"><span class="k">&lt;IP&gt;</span><span class="v"><b>1</b></span></div>');
    assert.equal(api.popoverFlag('gr'), '<span class="flag-icon flag-icon-gr"></span>');
    assert.equal(api.popoverFlag('un'), '🌐');
    // the clan tag column of both pages: a plain tag learned from its hash, kept in this browser
    const saved = new Map<string, string>([['lmMonTagHashes', '{"h:0000000a":"OLD","bad":"x"}']]);
    const store = { getItem: (k: string): string | null => saved.get(k) ?? null, setItem: (k: string, v: string): void => { saved.set(k, v); } };
    const tagWin: { LMMonitorCommon?: { createTags(): { learn(rows: { tag: string; tagPlain: string }[]): void; cell(row: { tag: string; tagPlain: string }): string } } } = {};
    vm.runInNewContext(js, { window: tagWin, URL, localStorage: store }, { timeout: 1000 });
    const tags = tagWin.LMMonitorCommon!.createTags();
    assert.equal(tags.cell({ tag: 'h:0000000a', tagPlain: '' }).replace(/ title="[^"]*"/, ''), '<span class="tag-badge">OLD</span>');
    assert.match(tags.cell({ tag: 'h:0000000b', tagPlain: '' }), /^<span class="tag-badge" title="Hashed tag: [^"]*">h:0000000b<\/span>$/);
    tags.learn([{ tag: 'h:0000000b', tagPlain: '<B>' }, { tag: 'not-a-hash', tagPlain: 'C' }]);
    assert.equal(tags.cell({ tag: 'h:0000000b', tagPlain: '' }).replace(/ title="[^"]*"/, ''), '<span class="tag-badge">&lt;B&gt;</span>');
    assert.equal(tags.cell({ tag: 'h:0000000b', tagPlain: 'D' }), '<span class="tag-badge">D</span>');
    assert.equal(tags.cell({ tag: '', tagPlain: '' }), '');
    assert.equal(saved.get('lmMonTagHashes'), '{"h:0000000a":"OLD","h:0000000b":"<B>"}');
    // the IP popover's place: below its anchor, above it when it does not fit, inside the viewport
    const popWin: { LMMonitorCommon?: { placePopover(pop: unknown, a: { left: number; top: number; bottom: number }): void } } & Record<string, unknown> = { scrollX: 0, scrollY: 100, innerHeight: 600 };
    vm.runInNewContext(js, { window: popWin, URL, document: { documentElement: { clientWidth: 800 } } }, { timeout: 1000 });
    const pop = { offsetWidth: 300, offsetHeight: 200, style: { left: '', top: '' } };
    popWin.LMMonitorCommon!.placePopover(pop, { left: 700, top: 150, bottom: 170 });
    assert.deepEqual([pop.style.left, pop.style.top], ['492px', '176px']);
    popWin.LMMonitorCommon!.placePopover(pop, { left: 4, top: 600, bottom: 620 });
    assert.deepEqual([pop.style.left, pop.style.top], ['8px', '394px']);
    const server = api.parseServer('live-arena-demo.agar.io&r=EU&m=:ffa');
    assert.equal(server.id, 'demo');
    assert.equal(server.region, 'EU');
    assert.equal(server.mode, 'ffa');
    const pick = (v: string): unknown => { const s = api.parseServer(v); return [s.id, s.region, s.mode]; };
    // Legend Mod's own private-server rows keep their reading
    assert.deepEqual(pick('live-arena-ffa.agar.io&r=Private&m=5001'), ['ffa', 'Private', '5001']);
    // Legend Mod for Delta on a private server: the short host, "Private", the mode token without its colon
    assert.deepEqual(pick('wss://arctida.ws.imsolo.pro&?r=wss://arctida.ws.imsolo.pro&?m=:ffa'), ['arctida.ws.imsolo.pro', 'Private', 'ffa']);
    assert.deepEqual(pick('wss://Arctida.ws.imsolo.pro:443/x?y=1&?r=&?m='), ['arctida.ws.imsolo.pro', 'Private', '']);
    assert.deepEqual(pick('1.2.3.4:8080&?r=EU-London&?m=:teams'), ['1.2.3.4:8080', 'Private', 'teams']);
    // agar.io rooms are not private, also without a token
    assert.deepEqual(pick('live-arena-3qvqyb5.agar.io&?r=EU-London&?m=:ffa'), ['3qvqyb5', 'EU-London', 'ffa']);
    assert.deepEqual(pick('live-arena-.agar.io&r=EU-London&m=:ffa'), ['', 'EU-London', 'ffa']);
    for (const file of ['monitor/index.html', 'monitor/history.html']) {
        const html = fs.readFileSync(path.join(redirectRoot, file), 'utf8');
        const start = '<!-- lm-monitor-common:start -->', end = '<!-- lm-monitor-common:end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a >= 0 && b > a, file);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), file);
        assert.equal(block.slice('<script>'.length, -'</script>'.length).replace(/\r\n/g, '\n').trim(), js.replace(/\r\n/g, '\n').trim(), file);
    }
});

/* Asynchronous checks (fake transports resolve through promises) run after the synchronous ones. */
const asyncChecks: Array<readonly [string, () => Promise<void>]> = [];
function checkAsync(name: string, fn: () => Promise<void>): void { asyncChecks.push([name, fn]); }
const flush = (): Promise<void> => new Promise(resolve => setImmediate(resolve));
interface Deferred<T> { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void }
function deferred<T>(): Deferred<T> {
    let resolve!: (value: T) => void, reject!: (error: unknown) => void;
    const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
}
interface FakeResponse { ok: boolean; status: number; json(): Promise<unknown> }
const fakeResponse = (status: number, body: unknown = {}): FakeResponse =>
    ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
/* WebIDL DOMString? setter of textContent: null and undefined both clear the text */
class MonitorFakeEl {
    id: string; tagName: string; style: Record<string, string> = {}; hidden = false; value = '';
    dataset: Record<string, string> = {}; className = ''; disabled = false; children: MonitorFakeEl[] = [];
    listeners: Record<string, Array<(ev: unknown) => void>> = {}; html = ''; focused = 0;
    constructor(id: string, tag = 'div') { this.id = id; this.tagName = tag; }
    set textContent(v: unknown) { this.html = v === null || v === undefined ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); this.children = []; }
    get textContent(): string { return this.html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
    set innerHTML(v: string) { this.html = String(v); this.children = []; }
    get innerHTML(): string { return this.html; }
    addEventListener(type: string, fn: (ev: unknown) => void): void { (this.listeners[type] ||= []).push(fn); }
    fire(type: string, ev: unknown = {}): void { for (const fn of this.listeners[type] || []) fn.call(this, ev); }
    focus(): void { this.focused++; }
    parent: MonitorFakeEl | null = null; src = ''; alt = ''; referrerPolicy = ''; onerror: unknown = null;
    appendChild<T>(node: T): T { if (node instanceof MonitorFakeEl) { this.children.push(node); node.parent = this; } return node; }
    replaceChildren(...nodes: MonitorFakeEl[]): void { this.children = nodes.flatMap(n => n.tagName === '#fragment' ? n.children : [n]); this.html = ''; }
    remove(): void { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
    get classList(): { add(c: string): void; remove(c: string): void; contains(c: string): boolean } {
        const list = (): string[] => this.className.split(' ').filter(Boolean);
        return {
            add: (c: string): void => { if (!list().includes(c)) this.className = [...list(), c].join(' '); },
            remove: (c: string): void => { this.className = list().filter(x => x !== c).join(' '); },
            contains: (c: string): boolean => list().includes(c)
        };
    }
    setAttribute(k: string, v: string): void { this.dataset['attr:' + k] = v; }
    closest(sel: string): MonitorFakeEl | null { return sel.startsWith('.') && this.className.split(' ').includes(sel.slice(1)) ? this : null; }
    contains(node: unknown): boolean { return node === this || this.children.includes(node as MonitorFakeEl); }
    querySelectorAll(): MonitorFakeEl[] { return []; }
    getBoundingClientRect(): { left: number; top: number; bottom: number } { return { left: 10, top: 20, bottom: 30 }; }
    offsetWidth = 100; offsetHeight = 50;
}
class MonitorFakeInput extends MonitorFakeEl {}
class MonitorFakeSelect extends MonitorFakeEl {}
interface MonitorStorage {
    items: Map<string, string>; denied: boolean;
    getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void;
}
function monitorStorage(denied = false): MonitorStorage {
    const items = new Map<string, string>();
    const guard = (): void => { if (store.denied) throw Error('SecurityError'); };
    const store = {
        items, denied,
        getItem: (k: string): string | null => { guard(); return items.has(k) ? items.get(k) ?? null : null; },
        setItem: (k: string, v: string): void => { guard(); items.set(k, String(v)); },
        removeItem: (k: string): void => { guard(); items.delete(k); }
    };
    return store;
}
interface MonitorGateApi {
    monitorKey(): string; checkAuth(): boolean; showLogin(): void;
    apiFetch(url: string): Promise<FakeResponse>;
    readJson(response: FakeResponse): Promise<unknown>;
    apiJson(url: string): Promise<unknown>;
    doLogin(): void; bind(): void;
}
interface MonitorCommonApi {
    createGate(o: Record<string, unknown>): MonitorGateApi;
    escape(v: unknown): string; pages(n: number, c: number): number[];
    timeAgo(unix: number, kind: string): string; formatTime(v: number | null | undefined): string;
    toLocalISOString(d: Date): string;
    renderPagination(id: string, total: number, current: number, on: (p: number) => void, kind: string): void;
}
interface MonitorSandbox {
    els: Map<string, MonitorFakeEl>; storage: MonitorStorage; context: Record<string, unknown>;
    body: MonitorFakeEl; clickable: MonitorFakeEl[]; headers: MonitorFakeEl[]; appended: MonitorFakeEl[];
    timers: Array<{ id: number; kind: 'timeout' | 'interval'; fn: () => void; ms: number; cancelled?: boolean }>;
    sockets: Array<{ url: string; sent: string[]; closed?: boolean; onopen: (() => void) | null; onmessage: ((ev: { data: string }) => void) | null; onclose: (() => void) | null; onerror: (() => void) | null }>;
    fireDocument(type: string, ev: unknown): void;
    fireWindow(type: string, ev: unknown): void;
    el(id: string): MonitorFakeEl; run(file: string): void;
}
/* One fake page for the monitor scripts: elements are created on first lookup (inputs and selects by id) */
function monitorSandbox(options: { denied?: boolean; inputs?: readonly string[]; selects?: readonly string[]; now?: number; headers?: readonly string[]; sharedStorage?: MonitorStorage; hidden?: boolean } = {}): MonitorSandbox {
    const els = new Map<string, MonitorFakeEl>();
    const inputs = new Set(['login-user', 'login-pass', ...(options.inputs || [])]);
    const selects = new Set(options.selects || []);
    const el = (id: string): MonitorFakeEl => {
        let node = els.get(id);
        if (!node) {
            node = inputs.has(id) ? new MonitorFakeInput(id, 'input') : selects.has(id) ? new MonitorFakeSelect(id, 'select') : new MonitorFakeEl(id);
            els.set(id, node);
        }
        return node;
    };
    const storage = options.sharedStorage || monitorStorage(options.denied);
    const docListeners: Record<string, Array<(ev: unknown) => void>> = {};
    const winListeners: Record<string, Array<(ev: unknown) => void>> = {};
    const body = new MonitorFakeEl('body');
    /* rows rendered as markup: the clickable result rows a page binds after rendering */
    const clickable: MonitorFakeEl[] = [];
    const headers = (options.headers || []).map(col => {
        const th = new MonitorFakeEl('', 'th');
        th.dataset['col'] = col;
        th.textContent = col;
        return th;
    });
    const appended: MonitorFakeEl[] = [];
    const bodyAppend = body.appendChild.bind(body);
    body.appendChild = <T>(node: T): T => { if (node instanceof MonitorFakeEl) appended.push(node); return bodyAppend(node); };
    const timers: Array<{ id: number; kind: 'timeout' | 'interval'; fn: () => void; ms: number; cancelled?: boolean }> = [];
    let nextTimerId = 1;
    const addTimer = (kind: 'timeout' | 'interval', fn: () => void, ms: number): number => {
        const id = nextTimerId++;
        timers.push({ id, kind, fn, ms });
        return id;
    };
    const cancelTimer = (id: number): void => {
        const hit = timers.find(t => t.id === id);
        if (hit) hit.cancelled = true;
    };
    const sockets: MonitorFakeSocket[] = [];
    class MonitorFakeSocket {
        url: string; sent: string[] = []; closed = false;
        onopen: (() => void) | null = null; onmessage: ((ev: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null; onerror: (() => void) | null = null;
        constructor(url: string) { this.url = url; sockets.push(this); }
        send(text: string): void { this.sent.push(text); }
        close(): void { this.closed = true; }
    }
    const queryAll = (sel: string): MonitorFakeEl[] => {
        if (sel === 'th[data-col]') return [...headers];
        if (sel !== 'tr.clickable') return [];
        clickable.length = 0;
        for (const m of el('results-body').innerHTML.matchAll(/<tr class="clickable"[^>]*data-pid="([^"]*)"/g)) {
            const row = new MonitorFakeEl('', 'tr');
            row.dataset['pid'] = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
            clickable.push(row);
        }
        return [...clickable];
    };
    const fixedNow: number = options.now ?? 0;
    const FakeDate = options.now === undefined ? Date : class extends Date {
        constructor(value?: number) { super(value === undefined ? fixedNow : value); }
        static override now(): number { return fixedNow; }
    };
    class FakeAbortController {
        signal: { aborted: boolean; listeners: Array<() => void>; addEventListener(t: string, fn: () => void): void; removeEventListener(t: string, fn: () => void): void };
        constructor() {
            const listeners: Array<() => void> = [];
            this.signal = {
                aborted: false, listeners,
                addEventListener: (_t: string, fn: () => void) => { listeners.push(fn); },
                removeEventListener: (_t: string, fn: () => void) => { const idx = listeners.indexOf(fn); if (idx >= 0) listeners.splice(idx, 1); }
            };
        }
        abort(): void {
            if (this.signal.aborted) return;
            this.signal.aborted = true;
            for (const fn of [...this.signal.listeners]) fn();
        }
    }
    const docObj: Record<string, unknown> = {
        hidden: !!options.hidden,
        querySelector: (sel: string): MonitorFakeEl | null => body.children.find(c => sel.startsWith('.') && c.classList.contains(sel.slice(1))) || null,
        getElementById: (id: string): MonitorFakeEl => el(id),
        createElement: (tag: string): MonitorFakeEl => new MonitorFakeEl('', tag),
        createDocumentFragment: (): MonitorFakeEl => new MonitorFakeEl('', '#fragment'),
        querySelectorAll: queryAll,
        addEventListener: (type: string, fn: (ev: unknown) => void): void => { (docListeners[type] ||= []).push(fn); },
        documentElement: { lang: 'en', clientWidth: 1000 }, body
    };
    const context: Record<string, unknown> = {
        URL, URLSearchParams, Promise, Set, Map, JSON, Math, Number, String, Object, Array, Error, Intl, WeakMap,
        AbortController: FakeAbortController,
        Date: FakeDate, console: { error: (): void => undefined, log: (): void => undefined },
        localStorage: storage, HTMLElement: MonitorFakeEl, HTMLInputElement: MonitorFakeInput,
        HTMLSelectElement: MonitorFakeSelect, HTMLDivElement: MonitorFakeEl, Element: MonitorFakeEl,
        setTimeout: (fn: () => void, ms: number): number => addTimer('timeout', fn, ms),
        setInterval: (fn: () => void, ms: number): number => addTimer('interval', fn, ms),
        clearTimeout: cancelTimer, clearInterval: cancelTimer, WebSocket: MonitorFakeSocket, Node: MonitorFakeEl,
        HTMLImageElement: MonitorFakeEl,
        addEventListener: (type: string, fn: (ev: unknown) => void): void => { (winListeners[type] ||= []).push(fn); },
        document: docObj,
        scrollX: 0, scrollY: 0, innerHeight: 800
    };
    context['window'] = context;
    vm.createContext(context);
    return {
        els, storage, context, el, body, clickable, headers, appended, timers, sockets,
        fireDocument(type: string, ev: unknown): void { for (const fn of docListeners[type] || []) fn(ev); },
        fireWindow(type: string, ev: unknown): void { for (const fn of winListeners[type] || []) fn(ev); },
        run(file: string): void { vm.runInContext(fs.readFileSync(path.join(redirectRoot, file), 'utf8'), context, { filename: file, timeout: 2000 }); }
    };
}
function monitorCommon(box: MonitorSandbox): MonitorCommonApi {
    box.run('lib/lm-monitor-common.js');
    const api = box.context['LMMonitorCommon'] as MonitorCommonApi | undefined;
    assert(api);
    return api;
}

check('shared monitor escape, pagination, time and markup match the pinned page helpers', () => {
    const box = monitorSandbox();
    const api = monitorCommon(box);
    // Pinned page bodies (before the shared extraction) as the reference
    const oldPages = (totalPages: number, current: number): number[] => {
        const pages: number[] = [];
        if (totalPages <= 7) { for (let i = 0; i < totalPages; i++) pages.push(i); }
        else {
            pages.push(0);
            let start = Math.max(1, current - 2);
            let end = Math.min(totalPages - 2, current + 2);
            if (current <= 3) end = Math.min(5, totalPages - 2);
            if (current >= totalPages - 4) start = Math.max(1, totalPages - 6);
            if (start > 1) pages.push(-1);
            for (let i = start; i <= end; i++) pages.push(i);
            if (end < totalPages - 2) pages.push(-1);
            pages.push(totalPages - 1);
        }
        return pages;
    };
    const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
    for (let total = 0; total <= 30; total++)
        for (let current = 0; current < Math.max(1, total); current++)
            assert.deepEqual(plain(api.pages(total, current)), oldPages(total, current), total + '/' + current);
    for (const [value, expected] of [[null, ''], [undefined, ''], [0, '0'], ['<a href="x">\'&', '&lt;a href=&quot;x&quot;&gt;&#39;&amp;']] as const)
        assert.equal(api.escape(value), expected, String(value));
    const now = 1_700_000_000;
    const ago = (diff: number, kind: string): string => {
        const realNow = Date.now;
        Date.now = (): number => now * 1000;
        try { return api.timeAgo(now - diff, kind); } finally { Date.now = realNow; }
    };
    const oldLive = (diff: number): string => diff < 5 ? 'just now' : diff < 60 ? diff + 's ago' : diff < 3600 ? Math.floor(diff / 60) + 'm ago' : Math.floor(diff / 3600) + 'h ago';
    const oldHistory = (diff: number): string => diff < 60 ? diff + 's ago' : diff < 3600 ? Math.floor(diff / 60) + 'm ago' : diff < 86400 ? Math.floor(diff / 3600) + 'h ago' : Math.floor(diff / 86400) + 'd ago';
    for (const diff of [0, 4, 5, 59, 60, 3599, 3600, 86399, 86400, 172800]) {
        assert.equal(ago(diff, 'live'), oldLive(diff), 'live ' + diff);
        assert.equal(ago(diff, 'history'), oldHistory(diff), 'history ' + diff);
    }
    const oldFormat = (unix: number): string => {
        const d = new Date(unix * 1000);
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
            d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };
    assert.equal(api.formatTime(0), '—');
    assert.equal(api.formatTime(null), '—');
    for (const unix of [1, now, 1_735_689_599]) assert.equal(api.formatTime(unix), oldFormat(unix));
    const local = new Date(2026, 0, 2, 3, 4, 5);
    assert.equal(api.toLocalISOString(local), '2026-01-02T03:04');
    // Pagination markup: the pinned button and info sequence (151 rows, 50 per page)
    const clicked: number[] = [];
    api.renderPagination('pager', 151, 1, p => clicked.push(p), 'history');
    const pager = box.el('pager');
    assert.deepEqual(pager.children.map(c => c.tagName === 'button' ? (c.disabled ? '!' : '') + (c.className === 'active' ? '*' : '') + c.textContent : c.textContent),
        ['‹ Prev', '1', '*2', '3', '4', 'Next ›', '51–100 of 151']);
    pager.children[0].fire('click');
    pager.children[5].fire('click');
    assert.deepEqual(clicked, [0, 2]);
    api.renderPagination('pager', 50, 0, p => clicked.push(p), 'live');
    assert.equal(pager.innerHTML, '');
});

checkAsync('monitor gate fake transport: validation, superseded logins, stale 401, destinations and denied storage', async () => {
    const setup = (kind: 'live' | 'history', denied = false) => {
        const box = monitorSandbox({ denied });
        const api = monitorCommon(box);
        const calls: Array<{ url: string; key: string; redirect: string; d: Deferred<FakeResponse> }> = [];
        const fetcher = (url: string, init: { headers: Record<string, string>; redirect: string }): Promise<FakeResponse> => {
            const d = deferred<FakeResponse>();
            calls.push({ url, key: init.headers['x-monitor-key'], redirect: init.redirect, d });
            return d.promise;
        };
        const events: string[] = [];
        const gate = api.createGate({
            kind, validationUrl: kind === 'live' ? 'https://api.legendmod.ml/stats' : 'https://api.legendmod.ml/history/stats',
            expectedUsername: 'Jan', fetcher,
            onAuthorized: () => events.push('authorized'), onUnauthorized: () => events.push('unauthorized')
        });
        const login = (user: string, key: string): void => { box.el('login-user').value = user; box.el('login-pass').value = key; gate.doLogin(); };
        return { box, api, gate, calls, events, login };
    };
    // Validation destinations are fixed to the deployed API origin and path
    const box0 = monitorSandbox();
    const api0 = monitorCommon(box0);
    for (const bad of ['https://evil.example/stats', 'https://api.legendmod.ml/stats?x=1', 'https://api.legendmod.ml/history/stats', 'https://u:p@api.legendmod.ml/stats'])
        assert.throws(() => api0.createGate({ kind: 'live', validationUrl: bad, expectedUsername: 'Jan', onAuthorized: () => undefined, fetcher: () => Promise.reject(Error('none')) }), /unexpected validation destination/, bad);

    // Wrong user name: no request, error shown, password cleared
    let t = setup('live');
    t.gate.bind(); t.gate.bind();
    assert.equal(t.box.el('login-btn').listeners['click'].length, 1, 'bind is idempotent');
    assert.equal(t.box.el('login-pass').listeners['keydown'].length, 1);
    assert.equal(t.gate.checkAuth(), false);
    assert.equal(t.box.el('main-content').style['display'], 'none', 'no content before authorization');
    t.login('Other', 'k1');
    assert.equal(t.calls.length, 0);
    assert.equal(t.box.el('login-error').style['display'], 'block');
    assert.equal(t.box.el('login-pass').value, '');

    // Failed then successful validation (Enter key path)
    t.login('Jan', 'bad');
    assert.equal(t.calls[0].url, 'https://api.legendmod.ml/stats');
    assert.equal(t.calls[0].key, 'bad');
    assert.equal(t.calls[0].redirect, 'error');
    t.calls[0].d.resolve(fakeResponse(403));
    await flush();
    assert.deepEqual(t.events, []);
    assert.equal(t.box.el('login-error').style['display'], 'block');
    t.box.el('login-user').value = 'Jan'; t.box.el('login-pass').value = ' k1 ';
    t.box.el('login-pass').fire('keydown', { key: 'Enter' });
    t.calls[1].d.resolve(fakeResponse(200));
    await flush();
    assert.deepEqual(t.events, ['authorized']);
    assert.equal(t.gate.monitorKey(), 'k1');
    assert.equal(t.box.el('login-error').style['display'], 'none');
    assert.equal(t.box.el('main-content').style['display'], '');
    assert.equal(t.gate.checkAuth(), true);

    // Superseded login attempts: only the latest commits, older success and failure are ignored
    t = setup('history');
    t.login('Jan', 'old');
    t.login('Jan', 'new');
    t.calls[1].d.resolve(fakeResponse(200));
    await flush();
    t.calls[0].d.resolve(fakeResponse(200));
    await flush();
    assert.deepEqual(t.events, ['authorized']);
    assert.equal(t.gate.monitorKey(), 'new');
    t.login('Jan', 'newer');
    t.login('Jan', 'newest');
    t.calls[3].d.resolve(fakeResponse(200));
    await flush();
    t.calls[2].d.reject(Error('network'));
    await flush();
    assert.equal(t.box.el('login-error').style['display'], 'none', 'stale failure shows no error');
    assert.equal(t.gate.monitorKey(), 'newest');

    // 401 for the current session invalidates once; an older rejection after a new validated
    // login does not, even with the same credential (session generation, not key equality)
    const before = t.gate.apiFetch('https://api.legendmod.ml/history/stats');
    t.login('Jan', 'newest');
    t.calls[5].d.resolve(fakeResponse(200));
    await flush();
    t.calls[4].d.resolve(fakeResponse(401));
    await assert.rejects(before, /unauthorized/);
    assert.equal(t.gate.monitorKey(), 'newest', 'stale 401 keeps the newer session');
    assert.equal(t.events.filter(e => e === 'unauthorized').length, 0);
    const a = t.gate.apiFetch('https://api.legendmod.ml/history/search?q=x');
    const b = t.gate.apiFetch('https://api.legendmod.ml/history/profiles?q=x');
    assert.equal(t.calls[6].key, 'newest');
    t.calls[6].d.resolve(fakeResponse(401));
    t.calls[7].d.resolve(fakeResponse(401));
    await assert.rejects(a, /unauthorized/);
    await assert.rejects(b, /unauthorized/);
    assert.equal(t.events.filter(e => e === 'unauthorized').length, 1, 'one accepted 401');
    assert.equal(t.gate.monitorKey(), '');
    assert.equal(t.box.el('login-overlay').style['display'], 'flex');
    assert.equal(t.box.el('main-content').style['display'], 'none');
    const ok = t.gate.apiFetch('/history/stats');
    assert.equal(t.calls[8].url, 'https://api.legendmod.ml/history/stats');
    t.calls[8].d.resolve(fakeResponse(500));
    assert.equal((await ok).status, 500, 'non-401 answers pass through');

    // Credentials never leave the API origin
    const count = t.calls.length;
    for (const bad of ['https://evil.example/history/stats', '//evil.example/x', 'https://u:p@api.legendmod.ml/history/stats'])
        await assert.rejects(t.gate.apiFetch(bad), /refused credential destination/, bad);
    assert.equal(t.calls.length, count);

    // Denied storage: in-memory session key enables authenticated page use without persisting
    t = setup('live', true);
    assert.equal(t.gate.monitorKey(), '');
    assert.equal(t.gate.checkAuth(), false);
    assert.equal(t.box.el('login-overlay').style['display'], 'flex');
    t.login('Jan', 'k');
    t.calls[0].d.resolve(fakeResponse(200));
    await flush();
    assert.deepEqual(t.events, ['authorized']);
    assert.equal(t.gate.monitorKey(), 'k');
    assert.equal(t.gate.checkAuth(), true);
    assert.equal(t.box.storage.items.size, 0);
});

check('live monitor source belongs to one generated region', () => {
    const page = 'monitor/index.html';
    const html = fs.readFileSync(path.join(redirectRoot, page), 'utf8');
    const begin = '<!-- lm-monitor-live:start -->';
    const end = '<!-- lm-monitor-live:end -->';
    const a = html.indexOf(begin), b = html.indexOf(end);
    assert(a >= 0 && b > a, page);
    assert.equal(html.lastIndexOf(begin), a, page);
    assert.equal(html.lastIndexOf(end), b, page);
    const common = html.indexOf('<!-- lm-monitor-common:end -->');
    assert(common >= 0 && common < a, 'common before live controller');
    const script = html.slice(a + begin.length, b).trim();
    assert(script.startsWith('<script>') && script.endsWith('</script>'));
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/lm-monitor-live.js'), 'utf8');
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    assert.equal(norm(script.slice(8, -9)), norm(js));
    assert.doesNotThrow(() => new vm.Script(js, { filename: 'lm-monitor-live.js' }));
    const actual = [...html.matchAll(/<th[^>]+data-col="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(actual, [
        'nickname', 'skin', 'tag', 'name', 'aid', 'server_id', 'region', 'mode',
        'agario_level', 'country', 'build'
    ]);
    assert.equal(html.slice(b + end.length).replace(/\s+/g, ''), '</body></html>');
});

checkAsync('live monitor rows, sorting, pagination, socket and dialogs (synthetic data)', async () => {
    const COLS = ['nickname', 'skin', 'tag', 'name', 'aid', 'server_id', 'region', 'mode', 'agario_level', 'country', 'build', 'updated'] as const;
    const NOW = Date.UTC(2026, 5, 1, 12, 0, 0);
    const start = (stored: boolean, extra: { denied?: boolean; lmT?: (k: string) => string } = {}) => {
        const box = monitorSandbox({ headers: COLS, now: NOW, ...(extra.denied ? { denied: true } : {}) });
        if (stored) box.storage.items.set('lm_monitor_key', 'k1');
        const calls: Array<{ url: string; d: Deferred<FakeResponse> }> = [];
        const view: string[] = [];
        box.context['fetch'] = (url: string): Promise<FakeResponse> => { const d = deferred<FakeResponse>(); calls.push({ url, d }); return d.promise; };
        box.context['LMMonitorView'] = {
            durations: (): void => undefined,
            activity: (total: number, playing: number) => view.push('activity ' + total + '/' + playing),
            refreshError: (failed: boolean) => view.push('error ' + failed)
        };
        if (extra.lmT) box.context['lmT'] = extra.lmT;
        box.run('lib/lm-monitor-common.js');
        box.run('lib/lm-monitor-live.js');
        const nicks = (): string[] => [...box.el('players-body').innerHTML.matchAll(/<span class="nick (?:playing|idle)">([^<]*)<\/span>/g)].map(m => m[1]);
        const answer = async (rows: unknown[] | Record<string, unknown>, status = 200): Promise<void> => {
            const call = calls.shift();
            assert(call && call.url === 'https://api.legendmod.ml/stats', 'stats request');
            call.d.resolve(fakeResponse(status, Array.isArray(rows) ? { players: rows } : rows));
            await flush();
        };
        return { box, calls, view, nicks, answer };
    };
    const servers = ['live-arena-b1.agar.io&r=EU&m=:ffa', 'live-arena-a2.agar.io&r=US&m=:teams', '', 'live-arena-c3.agar.io&r=EU&m=:party'];
    const row = (i: number): Record<string, unknown> => ({
        nickname: i % 7 === 0 ? 'Same' : 'Nick' + String((i * 37) % 100).padStart(2, '0'),
        skin: i % 5 === 0 ? '' : 'https://skins.example/' + (i % 9) + '.png', skinURL: '',
        tag: i % 4 === 0 ? 'h:0000000' + (i % 3) : '', tagPlain: i % 8 === 0 ? 'T' + (i % 3) : '',
        name: i % 3 ? 'Name ' + (i % 11) : '', aid: 'aid' + (i % 13),
        agario_uid: i % 4 === 1 ? 'uid' + i : '', game_build: i % 3 === 0 ? '3.7091' : '', loader_version: i % 6 === 0 ? '1.92' : '',
        server: servers[i % servers.length], agario_level: i % 6 === 0 ? 'x' : i % 2 ? String(i % 30) : i % 30,
        country: i % 10 === 0 ? '' : i % 9 === 0 ? 'zz9' : ['GR', 'de', 'US'][i % 3],
        updated: NOW / 1000 - (i % 17) * 61, isPlaying: i % 3 === 0, hidecountry: i % 5 === 1,
        ip: '192.0.2.' + (i % 250), playerId: 'pid' + i, features: i % 64
    });
    // The pinned comparator: enriched server fields, displayed tag text, lower-case text, parseInt for level and time, stable ties
    const oracle = (rows: Array<Record<string, unknown>>, col: string, asc: boolean, parse: (s: string) => { id: string; region: string; mode: string }, tagText?: (p: Record<string, unknown>) => string): string[] => {
        const enriched = rows.map((p): Record<string, unknown> => {
            const s = parse(String(p['server']));
            const build = [p['game_build'], p['loader_version']].filter(Boolean).join(' / ');
            return { ...p, server_id: s.id, region: s.region, mode: s.mode, build };
        });
        const value = (p: Record<string, unknown>): string | number => {
            const rawVal = col === 'tag' && tagText ? tagText(p) : p[col];
            const text = String(rawVal || '').toLowerCase();
            return col === 'agario_level' || col === 'updated' ? parseInt(text) || 0 : text;
        };
        return enriched.sort((a, b) => {
            const va = value(a), vb = value(b);
            if (va < vb) return asc ? -1 : 1;
            if (va > vb) return asc ? 1 : -1;
            return 0;
        }).map(p => String(p['nickname'] || '—'));
    };

    let t = start(true);
    assert.equal(t.box.sockets.length, 1);
    assert.deepEqual(t.box.timers.filter(x => !x.cancelled && x.kind === 'interval').map(x => x.kind + x.ms), ['interval5000']);
    const intervalTimer = (): { fn: () => void } => t.box.timers.find(x => !x.cancelled && x.kind === 'interval')!;
    const parse = (t.box.context['LMMonitorCommon'] as { parseServer(v: string): { id: string; region: string; mode: string } }).parseServer;
    const tagApi = (t.box.context['LMMonitorCommon'] as { createTags(): { learn(rows: ReadonlyArray<Record<string, unknown>>): void; text(p: Record<string, unknown>): string } }).createTags();
    const tagTextOf = (p: Record<string, unknown>): string => tagApi.text(p);
    for (const count of [0, 1, 50, 51, 100]) {
        const rows = Array.from({ length: count }, (_, i) => row(i));
        if (!t.calls.length) intervalTimer().fn(); // the start request answers first
        await t.answer(rows);
        const shown = t.nicks();
        assert.equal(shown.length, Math.min(count, 50), 'rows ' + count);
        assert.deepEqual(shown, oracle(rows, 'nickname', true, parse).slice(0, 50), 'default order ' + count);
        assert.equal(t.box.el('online-count').textContent, String(count));
        assert.equal(t.box.el('server-count').textContent, String(new Set(rows.map(r => String(r['server'])).filter(s => s.length > 5)).size));
        assert.equal(t.box.el('country-count').textContent, String(new Set(rows.map(r => String(r['country']).toLowerCase()).filter(c => /^[a-z]{2}$/.test(c))).size));
        assert.equal(t.view[t.view.length - 2], 'activity ' + count + '/' + rows.filter(r => r['isPlaying']).length);
        if (!count) assert(t.box.el('players-body').innerHTML.includes('No players online'));
    }
    const rows = Array.from({ length: 100 }, (_, i) => row(i));
    tagApi.learn(rows);
    const body = t.box.el('players-body').innerHTML;
    assert(body.includes('<span class="skin-none">—</span>') && body.includes('class="skin-thumb"'), 'missing and present skins');
    assert(body.includes('🌐') && body.includes('flag-icon-gr'), 'unknown and known countries');
    assert(body.includes('<span style="color:#dfe6e9">—</span>'), 'row without a server');
    assert(/⭐ [1-9]\d*</.test(body) && !/⭐ (x|0)</.test(body), 'numeric string levels');
    assert(body.includes('class="lm-mon-feat lm-mon-feat-fm" title="Full Map"') &&
        body.includes('class="lm-mon-feat lm-mon-feat-bot" title="Bots"') &&
        body.includes('class="lm-mon-feat lm-mon-feat-mb" title="Multibox"') &&
        body.includes('class="lm-mon-feat lm-mon-feat-ap" title="Autoplay" aria-label="Autoplay">AP</span>') &&
        body.includes('class="lm-mon-feat lm-mon-feat-app" title="Legend Mod app" aria-label="Legend Mod app">APP</span>') &&
        body.includes('class="lm-mon-feat lm-mon-feat-delta" title="Legend Mod for Delta" aria-label="Legend Mod for Delta">DELTA</span>'), 'discrete feature badges rendered');
    assert(body.includes('href="history.html?player=pid') && body.includes('3.7091') && body.includes('aid1'), 'history links, builds, and aid rendered');
    assert(t.box.el('lm-live-feat-totals').innerHTML.includes('Full Map:') &&
        t.box.el('lm-live-feat-totals').innerHTML.includes('Bots:') &&
        t.box.el('lm-live-feat-totals').innerHTML.includes('Multibox:') &&
        t.box.el('lm-live-feat-totals').innerHTML.includes('Autoplay: <strong>' + rows.filter(r => (Number(r['features']) & 8) !== 0).length + '</strong>') &&
        t.box.el('lm-live-feat-totals').innerHTML.includes('App: <strong>' + rows.filter(r => (Number(r['features']) & 16) !== 0).length + '</strong>') &&
        t.box.el('lm-live-feat-totals').innerHTML.includes('Delta: <strong>' + rows.filter(r => (Number(r['features']) & 32) !== 0).length + '</strong>'), 'live feature totals rendered');
    const actFilter = t.box.el('lm-live-activity');
    for (const [val, bit] of [['fullmap', 1], ['bots', 2], ['multibox', 4], ['autoplay', 8], ['app', 16], ['delta', 32]] as const) {
        actFilter.value = val; actFilter.fire('change');
        assert.equal(t.nicks().length, Math.min(rows.filter(r => (Number(r['features']) & bit) !== 0).length, 50), 'filter ' + val);
    }
    actFilter.value = ''; actFilter.fire('change');
    // All twelve columns, ascending then descending, header marks and the single sort direction
    for (const col of COLS) {
        const th = t.box.headers[COLS.indexOf(col)];
        for (const asc of col === 'nickname' ? [false, true] : [true, false]) {
            th.fire('click');
            assert.equal(t.box.context['sortAsc'], asc, col);
            assert.deepEqual(t.nicks(), oracle(rows, col, asc, parse, tagTextOf).slice(0, 50), col + (asc ? ' asc' : ' desc'));
            assert(th.classList.contains('sorted') && th.textContent === col + (asc ? ' ▼' : ' ▲'), col + ' header');
            assert.equal(t.box.headers.filter(h => h.classList.contains('sorted')).length, 1);
        }
    }
    // Pagination: second page, then clamped when the list shrinks
    t.box.headers[0].fire('click');
    const next = t.box.el('pagination').children.find(c => c.textContent === '2');
    assert(next);
    next.fire('click');
    assert.deepEqual(t.nicks(), oracle(rows, 'nickname', true, parse, tagTextOf).slice(50, 100));
    intervalTimer().fn();
    await t.answer(rows.slice(0, 51));
    assert.equal(t.nicks().length, 1, 'still on page two');
    intervalTimer().fn();
    await t.answer(rows.slice(0, 50));
    assert.equal(t.nicks().length, 50, 'clamped to the last page');
    assert(t.box.el('pagination').innerHTML === '' && t.box.el('pagination').children.length === 0);
    // Malformed answers keep the last rows and flag the refresh error
    intervalTimer().fn();
    await t.answer({ players: 'no' });
    assert.equal(t.view[t.view.length - 1], 'error true');
    assert.equal(t.nicks().length, 50);

    // Removed panels must not be required, even when the API supplies legacy metadata.
    intervalTimer().fn();
    await t.answer({ players: rows.slice(0, 50), health: { schema: 1 }, versionAnalytics: { schema: 1 } });
    assert.equal(t.nicks().length, 50);
    assert.equal(t.view[t.view.length - 1], 'error false');
    assert(![...t.box.els.keys()].some(id => id.startsWith('lm-health-') || /^lm-live-(version|build|loader)-/.test(id)));

    // Socket: open asks for the list, a list message refreshes, ping answers, close reconnects in 5 s
    const socket = t.box.sockets[0];
    assert.equal(socket.url, 'wss://api.legendmod.ml/lm-ws');
    socket.onopen?.();
    assert.equal(t.box.el('ws-dot').className, 'live-dot on');
    assert.deepEqual(socket.sent, ['{"type":"search","data":""}']);
    socket.onmessage?.({ data: '{"type":"players_list"}' });
    assert.equal(t.calls.length, 1);
    await t.answer(rows.slice(0, 3));
    socket.onmessage?.({ data: '{"type":"ping"}' });
    socket.onmessage?.({ data: 'not json' });
    assert.deepEqual(socket.sent.slice(1), ['{"type":"pong"}', '{"type":"search","data":""}']);
    socket.onclose?.();
    assert.equal(t.box.el('ws-status').textContent, 'Reconnecting...');
    socket.onclose?.(); // obsolete close must not schedule another retry
    const reconnects = t.box.timers.filter(x => !x.cancelled && x.kind === 'timeout' && x.ms === 5000);
    assert.equal(reconnects.length, 1);
    reconnects[0].fn();
    assert.equal(t.box.sockets.length, 2);

    // IP popover: Escape closes it and drops its pending answer; skin lightbox opens and closes
    const flag = new MonitorFakeEl('', 'button');
    flag.className = 'country-cell flag-btn';
    flag.dataset['ip'] = '192.0.2.1'; flag.dataset['pid'] = 'pid1'; flag.dataset['uid'] = 'uid1'; flag.dataset['aid'] = 'aid1'; flag.dataset['build'] = '3.7091'; flag.dataset['loader'] = '1.92'; flag.dataset['cc'] = 'gr';
    const ev = (target: unknown): unknown => ({ target, preventDefault: (): void => undefined, stopPropagation: (): void => undefined });
    t.box.fireDocument('click', ev(flag));
    const info = t.calls.shift();
    assert(info && info.url === 'https://api.legendmod.ml/history/ip-info?ip=192.0.2.1&player=pid1');
    const pop = t.box.body.children.find(c => c.className === 'ip-pop');
    assert(pop && pop.innerHTML.includes('Loading...') && pop.innerHTML.includes('pid1') && pop.innerHTML.includes('uid1') && pop.innerHTML.includes('3.7091 / 1.92') && pop.innerHTML.includes('history.html?player=pid1'));
    t.box.fireDocument('keydown', { key: 'Escape' });
    info.d.resolve(fakeResponse(200, { geo: { country: 'GR', city: 'Synthetic' } }));
    await flush();
    assert(!pop.innerHTML.includes('Synthetic') && !t.box.body.children.includes(pop));
    const thumb = new MonitorFakeEl('', 'img');
    thumb.className = 'skin-thumb';
    thumb.dataset['skinUrl'] = 'https://skins.example/1.png'; thumb.dataset['skinNick'] = 'Nick01';
    (thumb as unknown as { isConnected: boolean }).isConnected = true;
    t.box.fireDocument('click', ev(thumb));
    const lightbox = t.box.body.children.find(c => c.className === 'skin-lightbox');
    assert(lightbox && lightbox.children[0].src === 'https://skins.example/1.png' && lightbox.children[1].textContent === 'Nick01');
    lightbox.fire('click', { target: lightbox.children[2] });
    assert(!t.box.body.children.includes(lightbox), 'close button closes the lightbox');
    t.box.fireDocument('click', ev(thumb));
    t.box.fireDocument('keydown', { key: 'Escape' });
    assert(!t.box.body.children.some(c => c.className === 'skin-lightbox'), 'Escape closes the lightbox');
    (t.box.context['document'] as { activeElement: unknown }).activeElement = thumb;
    const focusedBefore = thumb.focused;
    t.box.fireDocument('keydown', { key: 'Enter', target: thumb, preventDefault: (): void => undefined, stopPropagation: (): void => undefined });
    assert(t.box.body.children.some(c => c.className === 'skin-lightbox'), 'Enter opens skin lightbox from keyboard');
    t.box.fireDocument('keydown', { key: 'Escape' });
    assert(!t.box.body.children.some(c => c.className === 'skin-lightbox') && thumb.focused === focusedBefore + 1, 'Escape closes lightbox and restores trigger focus');

    // 401 stops interval & socket cleanly; logging in again runs exactly one active interval and one socket
    intervalTimer().fn();
    await t.answer({}, 401);
    assert.equal(t.box.el('login-overlay').style['display'], 'flex');
    assert.equal(t.box.storage.items.has('lm_monitor_key'), false);
    assert.equal(t.box.timers.filter(x => !x.cancelled && x.kind === 'interval').length, 0);
    assert.equal(t.box.sockets[1].closed, true);
    t.box.el('login-user').value = 'Jan'; t.box.el('login-pass').value = 'k2';
    t.box.el('login-btn').fire('click');
    await t.answer([]);
    await t.answer([row(1)]);
    assert.deepEqual(t.nicks(), ['Nick37']);
    assert.equal(t.box.timers.filter(x => !x.cancelled && x.kind === 'interval').length, 1);
    assert.equal(t.box.sockets.length, 3);

    // Denied storage: no request, no socket, the login stays; translation fallback for the empty list
    t = start(true, { denied: true });
    assert.equal(t.calls.length + t.box.sockets.length + t.box.timers.length, 0);
    assert.equal(t.box.el('main-content').style['display'], 'none');
    t = start(true, { lmT: (k: string) => k === 'site.monitor.noPlayersOnline' ? 'Niemand online' : k });
    await t.answer([]);
    assert(t.box.el('players-body').innerHTML.includes('Niemand online'));
});

check('history monitor generated source ownership and ordering', () => {
    const page = 'monitor/history.html';
    const html = fs.readFileSync(path.join(redirectRoot, page), 'utf8');
    const start = '<!-- lm-monitor-history:start -->';
    const end = '<!-- lm-monitor-history:end -->';
    const a = html.indexOf(start), b = html.indexOf(end);
    assert(a >= 0 && b > a, page);
    assert.equal(html.lastIndexOf(start), a, page);
    assert.equal(html.lastIndexOf(end), b, page);
    const common = html.indexOf('<!-- lm-monitor-common:end -->');
    assert(common >= 0 && common < a, 'common before history');
    const block = html.slice(a + start.length, b).trim();
    assert(block.startsWith('<script>') && block.endsWith('</script>'));
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/lm-monitor-history.js'), 'utf8');
    const norm = (x: string): string => x.replace(/\r\n/g, '\n').trim();
    assert.equal(norm(block.slice(8, -9)), norm(js));
    assert.doesNotThrow(() => new vm.Script(js, { filename: 'lm-monitor-history.js' }));
    // the page controller is the last script: no other handwritten inline script follows the shared helpers
    assert.equal(html.slice(b + end.length).replace(/\s+/g, ''), '</body></html>');
});

checkAsync('history monitor rejects stale search, detail and session commits (synthetic deferred responses)', async () => {
    const NOW = Date.UTC(2026, 5, 1, 12, 0, 0);
    interface Call { url: string; key: string; d: Deferred<FakeResponse> }
    const start = (authorized: boolean, lmT?: (k: string) => string) => {
        const box = monitorSandbox({ inputs: ['search-q', 'search-from', 'search-to', 'lm-vh-cut'], selects: ['search-region', 'lm-pop-window'], now: NOW });
        if (authorized) box.storage.items.set('lm_monitor_key', 'k1');
        const calls: Call[] = [];
        const durations: unknown[] = [];
        box.context['fetch'] = (url: string, init: { headers: Record<string, string> }): Promise<FakeResponse> => {
            const d = deferred<FakeResponse>();
            calls.push({ url, key: init.headers['x-monitor-key'], d });
            return d.promise;
        };
        box.context['LMMonitorView'] = { durations: (rows: unknown) => durations.push(rows), activity: (): void => undefined, refreshError: (): void => undefined };
        if (lmT) box.context['lmT'] = lmT;
        box.run('lib/lm-monitor-common.js');
        box.run('lib/lm-monitor-history.js');
        const take = (part: string): Call => {
            const hit = calls.find(c => c.url.includes(part));
            assert(hit, 'request ' + part);
            calls.splice(calls.indexOf(hit), 1);
            return hit;
        };
        const search = (q: string): void => { box.el('search-q').value = q; box.el('btn-search').fire('click'); };
        const body = (): string => box.el('results-body').innerHTML;
        return { box, calls, durations, take, search, body };
    };
    const player = (id: string | number | null, nick: string): Record<string, unknown> => ({ player_id: id, nickname: nick, country: 'GR', total_play_secs: 61, total_sessions: 2, last_seen: NOW / 1000 - 120 });
    const session = (i: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
        player_id: 'p' + i, session_id: 's' + i, nickname: 'N' + i, started_at: NOW / 1000 - 600, ended_at: NOW / 1000 - 60,
        duration_secs: 540, server: 'live-arena-x' + i + '.agar.io&r=EU&m=:ffa', region: 'EU', mode: 'ffa', country: 'gr', ...extra
    });

    // Initial stored session: stats plus the default local date window (24 h back, 1 h ahead)
    let t = start(true);
    const stats = t.take('/history/stats');
    assert.equal(stats.key, 'k1');
    const iso = (ms: number): string => {
        const d = new Date(ms), pad = (v: number): string => String(v).padStart(2, '0');
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    };
    assert.equal(t.box.el('search-from').value, iso(NOW - 86400000));
    assert.equal(t.box.el('search-to').value, iso(NOW + 3600000));
    stats.d.resolve(fakeResponse(200, { total_players: 3, total_sessions: 4, total_events: 5, total_play_secs: 400 }));
    await flush();
    assert.deepEqual(['stat-players', 'stat-sessions', 'stat-events', 'stat-avgsession', 'stat-playtime'].map(id => t.box.el(id).textContent), ['3', '4', '5', '1m 40s', '6m 40s']);

    // Population analytics uses aggregate data, with no background requests or per-player payload.
    t.box.el('lm-pop-window').value = '7';
    t.box.el('lm-pop-load').fire('click');
    const oldPopulation = t.take('/history/population?days=7');
    t.box.el('lm-pop-window').value = '1';
    t.box.el('lm-pop-window').fire('change');
    const currentPopulation = t.take('/history/population?days=1');
    const hour = NOW / 1000 - 3600;
    const aggregate = { schema: 1, from: hour, to: hour + 3600, coverageFrom: hour, unique: 2, sessions: 3,
        peak: 2, connectionSeconds: 5400, excludedOpen: 1, hours: [{ start: hour, seconds: 3600, peak: 2 }],
        days: [{ start: Math.floor(hour / 86400) * 86400, seconds: 3600, unique: 2 }],
        heat: Array.from({ length: 168 }, () => ({ seconds: 0, connectionSeconds: 0 })),
        retention: {schema:1,newIds:1,returningIds:1,excludedEphemeral:2,d1:{eligible:2,returned:1},d7:{eligible:0,returned:0},days:[],cohorts:[]} };
    currentPopulation.d.resolve(fakeResponse(200, aggregate));
    await flush();
    assert.equal(t.box.el('lm-pop-peak').textContent, '2');
    assert.equal(t.box.el('lm-pop-csv').disabled, false);
    assert.equal(t.box.el('lm-pop-json').disabled, false);
    assert.equal(t.box.el('lm-chart-metric').disabled, false);
    assert(t.box.el('lm-chart-value').textContent.includes('2 connections'));
    assert(t.box.el('lm-chart-plot').innerHTML.includes('lm-chart-svg'));
    t.box.el('lm-chart-metric').value = 'daily';
    t.box.el('lm-chart-metric').fire('change');
    assert(t.box.el('lm-chart-value').textContent.includes('2 IDs'));
    t.box.el('lm-chart-metric').value = 'build';
    t.box.el('lm-chart-metric').fire('change');
    assert.equal(t.box.el('lm-chart-index').disabled, true);
    assert.equal(t.box.el('lm-chart-value').textContent, '');
    assert.equal(t.calls.length, 0, 'chart selection does not fetch');
    assert.equal(t.box.el('lm-pop-hours').textContent, '1.5');
    assert.equal(t.box.el('lm-ret-new').textContent, '1');
    assert.equal(t.box.el('lm-ret-d1').textContent, '50.0%');
    assert.equal(t.box.el('lm-ret-d7').textContent, '–');
    assert(t.box.el('lm-vh-status').textContent.includes('unavailable on this API version'));
    assert(t.box.el('lm-oh-status').textContent.includes('unavailable on this API version'));
    assert.equal(t.box.el('lm-oh-latency').textContent, '–');
    assert(t.box.el('lm-pop-status').textContent.includes('1 unclosed'));
    oldPopulation.d.resolve(fakeResponse(200, { ...aggregate, unique: 999 }));
    await flush();
    assert.equal(t.box.el('lm-pop-unique').textContent, '2', 'old range response does not overwrite new range');
    t.box.el('lm-pop-load').fire('click');
    assert.equal(t.box.el('lm-pop-csv').disabled, true);
    assert.equal(t.box.el('lm-pop-json').disabled, true);
    assert.equal(t.box.el('lm-chart-metric').disabled, true);
    assert.equal(t.box.el('lm-chart-plot').innerHTML, '');
    assert.equal(t.box.el('lm-chart-value').textContent, '');
    t.take('/history/population?days=1').d.resolve(fakeResponse(200, { endpoints: [] }));
    await flush();
    assert(t.box.el('lm-pop-status').textContent.includes('unavailable on this API version'));
    assert.equal(t.box.el('lm-pop-peak').textContent, '–');
    assert.equal(t.box.el('lm-ret-new').textContent, '–');

    // Search A then B; B answers first, A's late answer is never published; stable first-occurrence merge
    t.search('alpha');
    const aNick = t.take('/history/search?q=alpha'), aProf = t.take('/history/profiles?q=alpha');
    t.search('beta');
    const bNick = t.take('/history/search?q=beta'), bProf = t.take('/history/profiles?q=beta');
    bNick.d.resolve(fakeResponse(200, [player('p1', 'First'), player('p2', 'Second')]));
    bProf.d.resolve(fakeResponse(200, [player('p1', 'Duplicate'), player(7, 'Numeric')]));
    await flush();
    assert.deepEqual([...t.body().matchAll(/<td class="nick">([^<]*)<\/td>/g)].map(m => m[1]), ['First', 'Second', 'Numeric']);
    aNick.d.resolve(fakeResponse(200, [player('old', 'Stale')]));
    aProf.d.resolve(fakeResponse(200, []));
    await flush();
    assert(!t.body().includes('Stale'), 'superseded search is not published');

    // Row click loads details; Back during the pending detail drops its answer
    assert.deepEqual(t.box.clickable.map(r => r.dataset['pid']), ['p1', 'p2', '7']);
    t.box.clickable[2].fire('click');
    const prof = t.take('/history/player?id=7'), sess = t.take('/history/play-sessions?player=7');
    assert.equal(t.box.el('player-detail').className, 'player-detail active');
    t.box.el('btn-back').fire('click');
    prof.d.resolve(fakeResponse(200, { profile: player(7, 'Numeric'), nicknames: ['Numeric'] }));
    sess.d.resolve(fakeResponse(200, [session(1)]));
    await flush();
    assert.equal(t.box.el('events-body').innerHTML, '', 'detail after Back is not published');
    assert.equal(t.box.el('player-detail').className, 'player-detail');

    // Keyboard Enter on a clickable player row activates detail view
    t.box.clickable[0].fire('keydown', { key: 'Enter', preventDefault: (): void => undefined });
    const kbProf = t.take('/history/player?id=p1'), kbSess = t.take('/history/play-sessions?player=p1');
    assert.equal(t.box.el('player-detail').className, 'player-detail active', 'Enter on result row opens player detail');
    t.box.el('btn-back').fire('click');
    kbProf.d.resolve(fakeResponse(200, { profile: player('p1', 'First'), nicknames: ['First'] }));
    kbSess.d.resolve(fakeResponse(200, [session(1)]));
    await flush();
    assert.equal(t.box.el('player-detail').className, 'player-detail');

    // Public Monitor pages carry data-lm-css="site" and responsive CSS guards (.lm-ret-table, mobile .stats-row)
    const monitorCss = fs.readFileSync(path.join(redirectRoot, 'css/website/public-monitor.css'), 'utf8');
    assert(monitorCss.includes('.lm-monitor table:not(.lm-ret-table)') && monitorCss.includes('.lm-monitor.lm-monitor-website .stats-row'), 'public-monitor CSS guards');
    for (const p of ['monitor/index.html', 'monitor/history.html', 'monitor/website.html', 'monitor/bugs.html']) {
        const html = fs.readFileSync(path.join(redirectRoot, p), 'utf8');
        assert(html.includes('lm-theme-bridge.js') && html.includes('data-lm-css="site"'), p + ' sets data-lm-css="site"');
    }

    // A detail answer publishes when it is still current; a new search during a detail drops it
    t.box.clickable[0].fire('click');
    let p1 = t.take('/history/player?id=p1'), s1 = t.take('/history/play-sessions?player=p1');
    p1.d.resolve(fakeResponse(200, { profile: { ...player('p1', 'First'), first_nickname: 'First', first_name: 'A', last_name: 'B' }, nicknames: ['First', '<b>x</b>', 3] }));
    s1.d.resolve(fakeResponse(200, [session(1, { ongoing: true, ended_at: null }), session(2, { incomplete: true, ended_at: null }), session(3)]));
    await flush();
    assert(t.box.el('detail-header').innerHTML.includes('First') && t.box.el('detail-header').innerHTML.includes('&lt;b&gt;x&lt;/b&gt;'));
    const events = t.box.el('events-body').innerHTML;
    assert(events.includes('Playing now') && events.includes('▶ 9m 0s') && events.includes('Unknown'), 'ongoing, incomplete and ended sessions');
    t.search('gamma');
    t.box.clickable.length = 0;
    const gNick = t.take('/history/search?q=gamma'), gProf = t.take('/history/profiles?q=gamma');
    gNick.d.resolve(fakeResponse(200, [player(null, 'NoId')]));
    gProf.d.resolve(fakeResponse(200, []));
    await flush();
    assert.deepEqual(t.box.clickable.map(r => r.dataset['pid']), ['']);
    t.box.clickable[0].fire('click');
    assert.equal(t.calls.length, 0, 'a row without an ID loads nothing');

    // Clear during a pending search: the idle view stays
    t.search('delta');
    const dNick = t.take('/history/search?q=delta'), dProf = t.take('/history/profiles?q=delta');
    t.box.el('btn-clear').fire('click');
    dNick.d.resolve(fakeResponse(200, [player('d', 'Late')]));
    dProf.d.resolve(fakeResponse(200, []));
    await flush();
    assert(!t.body().includes('Late') && t.body().includes('Search by nickname'), 'clear wins over a pending search');
    assert.deepEqual(['search-q', 'search-from', 'search-to', 'search-region'].map(id => t.box.el(id).value), ['', '', '', '']);

    // Non-OK, malformed and failed answers show the error row
    t.search('err');
    t.take('/history/search?q=err').d.resolve(fakeResponse(500, []));
    t.take('/history/profiles?q=err').d.resolve(fakeResponse(200, []));
    await flush();
    assert(t.body().includes('History request failed (500)'));
    t.search('bad');
    t.take('/history/search?q=bad').d.resolve(fakeResponse(200, { not: 'a list' }));
    t.take('/history/profiles?q=bad').d.resolve(fakeResponse(200, []));
    await flush();
    assert(t.body().includes('Invalid history response list'));
    t.search('net');
    t.take('/history/search?q=net').d.reject(Error('offline'));
    t.take('/history/profiles?q=net').d.resolve(fakeResponse(200, []));
    await flush();
    assert(t.body().includes('Error: offline'));

    // Session list sizes and pagination (50 rows per page), the filters kept in the request
    for (const [count, rows, pages] of [[0, 0, 0], [1, 1, 0], [50, 50, 0], [51, 50, 2], [100, 50, 2]] as const) {
        t.box.el('search-q').value = '';
        t.box.el('search-from').value = '2026-05-01T10:00';
        t.box.el('search-region').value = 'EU-London';
        t.box.el('btn-search').fire('click');
        const call = t.take('/history/play-sessions?');
        const params = new URL(call.url).searchParams;
        assert.equal(params.get('region'), 'EU-London');
        assert.equal(params.get('from'), String(Math.floor(new Date('2026-05-01T10:00').getTime() / 1000)));
        call.d.resolve(fakeResponse(200, Array.from({ length: count }, (_, i) => session(i))));
        await flush();
        assert.equal((t.body().match(/<tr class="clickable"/g) || []).length, rows, 'rows ' + count);
        if (!count) assert(t.body().includes('No play sessions found'));
        const pager = t.box.el('results-pagination').children.filter(c => c.tagName === 'button' && /^\d+$/.test(c.textContent));
        assert.equal(pager.length, pages, 'pages ' + count);
        const last = t.durations[t.durations.length - 1];
        assert(Array.isArray(last) && last.length === count, 'session durations ' + count);
    }

    // An accepted 401 clears rendered results, statistics and dialogs; filters stay; pending answers are dropped
    t.box.el('search-q').value = 'eps';
    t.box.el('btn-search').fire('click');
    const eNick = t.take('/history/search?q=eps'), eProf = t.take('/history/profiles?q=eps');
    // the IP popover opened before authorization loss
    const flag = new MonitorFakeEl('', 'button');
    flag.className = 'country-cell flag-btn';
    flag.dataset['pid'] = 'p1'; flag.dataset['cc'] = 'gr';
    t.box.fireDocument('click', { target: flag, preventDefault: (): void => undefined, stopPropagation: (): void => undefined });
    const info = t.take('/history/ip-info?player=p1');
    eNick.d.resolve(fakeResponse(401));
    await flush();
    assert.equal(t.box.el('login-overlay').style['display'], 'flex');
    assert(t.body().includes('Search by nickname') && t.box.el('stat-players').textContent === '—');
    assert.equal(t.box.el('search-q').value, 'eps', 'filters are kept');
    eProf.d.resolve(fakeResponse(200, [player('x', 'AfterLogout')]));
    info.d.resolve(fakeResponse(200, { geo: { country: 'GR', city: 'Synthetic' } }));
    await flush();
    assert(!t.body().includes('AfterLogout'));
    assert(t.box.appended.some(c => c.className === 'ip-pop') && !t.box.appended.some(c => c.innerHTML.includes('Synthetic')), 'closed popover is not rendered');
    assert(!t.box.body.children.some(c => c.className === 'ip-pop'), 'popover closed on authorization loss');

    // An older answer after a new validated login is not published
    t.search('zeta');
    const zNick = t.take('/history/search?q=zeta'), zProf = t.take('/history/profiles?q=zeta');
    t.box.el('login-user').value = 'Jan'; t.box.el('login-pass').value = 'k2';
    t.box.el('login-btn').fire('click');
    t.take('/history/stats').d.resolve(fakeResponse(200));
    await flush();
    const freshStats = t.take('/history/stats');
    assert.equal(freshStats.key, 'k2');
    zNick.d.resolve(fakeResponse(200, [player('z', 'OldSession')]));
    zProf.d.resolve(fakeResponse(200, []));
    await flush();
    assert(!t.body().includes('OldSession'), 'response of the previous session is not published');
    assert.equal(t.box.el('main-content').style['display'], '');

    // Translation fallback: page texts use lmT when it knows the key, English otherwise
    t = start(true, (k: string) => k === 'site.monitor.history.noPlayersFound' ? 'Keine Spieler' : k);
    t.take('/history/stats').d.resolve(fakeResponse(200, {}));
    t.search('none');
    t.take('/history/search?q=none').d.resolve(fakeResponse(200, []));
    t.take('/history/profiles?q=none').d.resolve(fakeResponse(200, []));
    await flush();
    assert(t.body().includes('Keine Spieler'));
    assert(t.box.el('results-header').innerHTML.includes('Play Time'));

    // No stored key: nothing is requested until a validated login
    t = start(false);
    assert.equal(t.calls.length, 0);
});

check('emoji inline product is the exact canonical output and keeps the pinned picker behaviour', () => {
    const page = 'nicks/emoji/index.html', id = 'lm-emoji-picker', output = 'nicks/emoji/picker-page.js';
    const html = fs.readFileSync(path.join(redirectRoot, page), 'utf8');
    const js = fs.readFileSync(path.join(redirectRoot, output), 'utf8');
    const start = '<!-- ' + id + ':start -->', end = '<!-- ' + id + ':end -->';
    const a = html.indexOf(start), b = html.indexOf(end);
    assert(a >= 0 && b > a, page);
    assert.equal(html.lastIndexOf(start), a, page);
    assert.equal(html.lastIndexOf(end), b, page);
    const block = html.slice(a + start.length, b).trim();
    assert(block.startsWith('<script>') && block.endsWith('</script>'), page);
    const norm = (x: string): string => x.replace(/\r\n/g, '\n').trim();
    assert.equal(norm(block.slice(8, -9)), norm(js), page);
    assert.doesNotThrow(() => new vm.Script(js, { filename: output }));
    // vendor order before the region: jQuery, twemoji (with its integrity), DisMojiPicker
    const vendors = [...html.slice(0, a).matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(vendors.slice(-3), ['https://code.jquery.com/jquery-3.8.0.js',
        'https://cdn.jsdelivr.net/npm/@twemoji/api@17.0.3/dist/twemoji.min.js', 'https://www.legendmod.ml/LMexpress/vendor/DisMojiPicker.js']);
    // The pinned inline body and the native script give the same input text and plugin call order
    const pinned = '$("#emojis").disMojiPicker()\n$("#emojis").picker(emoji => document.getElementById("jim").value += emoji);\ntwemoji.parse(document.body);';
    class FakeInput { value = 'x'; }
    const run = (src: string, values: ReadonlyArray<string | undefined>): { value: string; order: string[] } => {
        const order: string[] = [];
        const input = new FakeInput();
        const body = {};
        const hook: { callback?: (emoji: string | undefined) => void } = {};
        const ctx: Record<string, unknown> = {
            HTMLInputElement: FakeInput,
            document: { body, getElementById: (k: string) => k === 'jim' ? input : null },
            twemoji: { parse: (node: unknown) => order.push(node === body ? 'parse body' : 'parse other') },
            $: (selector: string) => ({
                disMojiPicker: () => order.push('init ' + selector),
                picker: (fn: (emoji: string | undefined) => void) => { order.push('picker ' + selector); hook.callback = fn; }
            })
        };
        ctx['window'] = ctx;
        vm.runInNewContext(src, ctx, { timeout: 1000 });
        const registered = hook.callback;
        assert(registered);
        for (const v of values) registered(v);
        return { value: input.value, order };
    };
    const values = ['😀', '', undefined, '\u{1F9D1}\u200D\u{1F680}', 'a'];
    // WEB-049: guard non-empty string emoji, never appending literal "undefined" while retaining ZWJ sequences
    assert.deepEqual(run(js, values), { value: 'x😀\u{1F9D1}\u200D\u{1F680}a', order: ['init #emojis', 'picker #emojis', 'parse body'] });
    assert.deepEqual(run(pinned, ['😀']), { value: 'x😀', order: ['init #emojis', 'picker #emojis', 'parse body'] });
});

/* A small element tree for page controllers: compound selectors (tag, #id, .class, [attr], [attr^="v"],
 * comma lists), closest, listeners with bubbling to the document, dialogs and data-* datasets. */
class MiniEl {
    tag: string; attrs = new Map<string, string>(); children: MiniEl[] = []; parent: MiniEl | null = null;
    listeners: Record<string, Array<(ev: MiniEvent) => void>> = {}; style: Record<string, string> = {};
    text = ''; inert = false; open = false; focused = 0; title = ''; naturalWidth = 1; rects = 1; innerHTML = ''; scrolledIntoView = 0;
    get textContent(): string { return this.text; }
    set textContent(v: string) { this.text = String(v); for (const c of this.children) c.parent = null; this.children = []; }
    set id(v: string) { this.attrs.set('id', v); }
    get className(): string { return this.attrs.get('class') || ''; }
    set className(v: string) { this.attrs.set('class', v); }
    set hidden(v: boolean) { if (v) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
    get tagName(): string { return this.tag.toUpperCase(); }
    get target(): string { return this.attrs.get('target') || ''; }
    get firstChild(): MiniEl | null { return this.children[0] || null; }
    get parentNode(): MiniEl | null { return this.parent; }
    appendChild(node: MiniEl): MiniEl { node.remove(); node.parent = this; this.children.push(node); return node; }
    remove(): void { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
    scrollIntoView(): void { this.scrolledIntoView++; }
    constructor(tag: string, attrs: Record<string, string> = {}, children: MiniEl[] = []) {
        this.tag = tag;
        for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
        for (const c of children) { c.parent = this; this.children.push(c); }
    }
    get name(): string { return this.attrs.get('name') || ''; }
    get href(): string { return this.attrs.get('href') || ''; }
    get hash(): string { const h = this.href; return h.startsWith('#') ? h : ''; }
    get hidden(): boolean { return this.attrs.has('hidden'); }
    get id(): string { return this.attrs.get('id') || ''; }
    get src(): string { return this.attrs.get('src') || ''; }
    set src(v: string) { this.attrs.set('src', v); }
    get isConnected(): boolean { return true; }
    get firstElementChild(): MiniEl | null { return this.children[0] || null; }
    get dataset(): Record<string, string> {
        const out: Record<string, string> = {};
        for (const [k, v] of this.attrs) if (k.startsWith('data-')) out[k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
        return out;
    }
    get classList(): { contains(c: string): boolean; add(c: string): void; remove(c: string): void; toggle(c: string, on?: boolean): boolean } {
        const list = (): string[] => (this.attrs.get('class') || '').split(' ').filter(Boolean);
        const set = (l: string[]): void => { this.attrs.set('class', l.join(' ')); };
        return {
            contains: (c: string): boolean => list().includes(c),
            add: (c: string): void => { if (!list().includes(c)) set([...list(), c]); },
            remove: (c: string): void => set(list().filter(x => x !== c)),
            toggle: (c: string, on?: boolean): boolean => { const want = on ?? !list().includes(c); set(want ? [...list().filter(x => x !== c), c] : list().filter(x => x !== c)); return want; }
        };
    }
    setAttribute(k: string, v: string): void { this.attrs.set(k, String(v)); }
    getAttribute(k: string): string | null { return this.attrs.get(k) ?? null; }
    hasAttribute(k: string): boolean { return this.attrs.has(k); }
    removeAttribute(k: string): void { this.attrs.delete(k); }
    matches(selector: string): boolean {
        return selector.split(',').some(part => {
            const m = /^([a-z]*)((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:\^?="[^"]*")?\])*)$/.exec(part.trim());
            if (!m) throw Error('unsupported selector ' + part);
            if (m[1] && m[1] !== this.tag) return false;
            for (const t of m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []) {
                if (t[0] === '#' && this.id !== t.slice(1)) return false;
                if (t[0] === '.' && !this.classList.contains(t.slice(1))) return false;
                if (t[0] === '[') {
                    const a = /^\[([\w-]+)(\^?=)?(?:"([^"]*)")?\]$/.exec(t);
                    if (!a) return false;
                    const v = this.attrs.get(a[1]);
                    if (v === undefined) return false;
                    if (a[2] === '^=' && !v.startsWith(a[3])) return false;
                    if (a[2] === '=' && v !== a[3]) return false;
                }
            }
            return true;
        });
    }
    querySelectorAll(selector: string): MiniEl[] {
        const out: MiniEl[] = [];
        const walk = (n: MiniEl): void => { for (const c of n.children) { if (c.matches(selector)) out.push(c); walk(c); } };
        walk(this);
        return out;
    }
    querySelector(selector: string): MiniEl | null { return this.querySelectorAll(selector)[0] || null; }
    getElementById(id: string): MiniEl | null { return this.querySelector('#' + id); }
    closest(selector: string): MiniEl | null { for (let n: MiniEl | null = this; n; n = n.parent) if (n.matches(selector)) return n; return null; }
    contains(n: unknown): boolean { for (let p = n instanceof MiniEl ? n : null; p; p = p.parent) if (p === this) return true; return false; }
    addEventListener(type: string, fn: (ev: MiniEvent) => void): void { (this.listeners[type] ||= []).push(fn); }
    dispatch(ev: MiniEvent): void { for (let n: MiniEl | null = this; n; n = n.parent) for (const fn of n.listeners[ev.type] || []) fn.call(n, ev); }
    getClientRects(): unknown[] { return new Array(this.rects); }
    focus(): void { this.focused++; }
    showModal(): void { this.open = true; }
    close(): void { if (!this.open) return; this.open = false; for (const fn of this.listeners['close'] || []) fn.call(this, new MiniEvent('close', this)); }
}
class MiniEvent {
    type: string; target: unknown; defaultPrevented = false; button = 0; ctrlKey = false; metaKey = false; shiftKey = false; altKey = false;
    key = ''; pointerType = ''; matches = false;
    constructor(type: string, target: unknown, init: Partial<Pick<MiniEvent, 'button' | 'ctrlKey' | 'key' | 'pointerType'>> = {}) { this.type = type; this.target = target; Object.assign(this, init); }
    preventDefault(): void { this.defaultPrevented = true; }
}
const mini = (tag: string, attrs: Record<string, string> = {}, ...children: MiniEl[]): MiniEl => new MiniEl(tag, attrs, children);

check('Clan page has two exact inline regions in original order', () => {
    const html = fs.readFileSync(path.join(redirectRoot, 'Lc/Lc.html'), 'utf8');
    const normalize = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    let previousEnd = -1;
    for (const name of ['theme', 'page']) {
        const start = '<!-- lm-clan-' + name + ':start -->';
        const end = '<!-- lm-clan-' + name + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a > previousEnd && b > a, name);
        assert.equal(html.lastIndexOf(start), a);
        assert.equal(html.lastIndexOf(end), b);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), name);
        const rel = 'lib/lm-clan-' + name + '.js';
        const js = fs.readFileSync(path.join(redirectRoot, rel), 'utf8');
        assert.equal(normalize(block.slice(8, -9)), normalize(js), name);
        assert.doesNotThrow(() => new vm.Script(js, { filename: rel }));
        previousEnd = b + end.length;
    }
    // theme subscription right after the theme-only site script; page controller after LMPublicMedia, before the quote
    const order = ['/lib/lm-public-site.js', '<!-- lm-clan-theme:start -->', '/lib/lm-public-media.js', '<!-- lm-clan-page:start -->', '/lib/lm-clan-quote.js'].map(s => html.indexOf(s));
    assert.deepEqual([...order].sort((x, y) => x - y), order);
    assert(!order.includes(-1));
});

check('Clan page controller: routing, frames, slideshow and dialogs (synthetic DOM)', () => {
    const theme = fs.readFileSync(path.join(redirectRoot, 'lib/lm-clan-theme.js'), 'utf8');
    const pageJs = fs.readFileSync(path.join(redirectRoot, 'lib/lm-clan-page.js'), 'utf8');
    const start = (href: string, opts: { storedUrl?: string; reduced?: boolean; denied?: boolean } = {}) => {
        const tab = (name: string, hidden = false): MiniEl => mini('li', hidden ? { hidden: '' } : {}, mini('a', { name, href: '#' + name }));
        const nav = mini('div', { id: 'nav' }, mini('ul', {}, tab('Clan'), tab('Members'), tab('Policies'), tab('Videos'), tab('Gallery'),
            mini('li', {}, mini('a', { name: 'Joinus', href: 'https://discord.example/x' })), tab('Friendship', true),
            mini('li', {}, mini('button', { id: 'theme-toggle', 'aria-pressed': 'false' }))));
        const rulesFrame = mini('iframe', { 'data-src': '/Lc/rules.html' });
        const pauseUse = mini('use', { href: '#lc-icon-pause' });
        const slideshow = mini('div', { id: 'animatedpromosIframe4b' },
            mini('div', { class: 'lc-slide is-current' }), mini('div', { class: 'lc-slide' }), mini('div', { class: 'lc-slide' }),
            mini('button', { 'data-lc-step': '-1' }), mini('button', { 'data-lc-step': '1' }),
            mini('button', { 'data-lc-slide': '0' }), mini('button', { 'data-lc-slide': '1' }), mini('button', { 'data-lc-slide': '2' }),
            mini('button', { 'data-lc-pause': '' }, mini('i', {}, mini('svg', {}, pauseUse))));
        const panel = (id: string, ...children: MiniEl[]): MiniEl => mini('div', { id, class: 'skins-wrapper' }, ...children);
        const videoLink = mini('a', { href: 'https://youtu.example/v', 'data-video-id': 'abcdefghij_' });
        const badVideo = mini('a', { href: 'https://youtu.example/bad', 'data-video-id': 'short' });
        const galleryLink = mini('a', { href: '/img/one.jpg', class: 'lc-gallery-link' });
        const videoFrame = mini('iframe', {});
        const galleryImg = mini('img', {});
        const hoverImg = mini('img', { src: '/img/still.jpg', 'data-hover-src': '/img/move.gif' });
        const body = mini('body', {}, nav, panel('Clan', slideshow, hoverImg), panel('Members', mini('img', { 'data-portrait': '/p/1.png' })),
            panel('Policies', rulesFrame), panel('Videos', videoLink, badVideo), panel('Gallery', galleryLink), panel('Friendship'),
            mini('dialog', { id: 'video-lightbox' }, mini('button', { class: 'close-btn' }), videoFrame),
            mini('dialog', { id: 'gallery-lightbox' }, mini('button', { class: 'close-btn' }), galleryImg));
        const root = mini('html', {}, body);
        const u = new URL(href);
        const calls: string[] = [];
        const intervals: Array<{ fn: () => void; ms: number }> = [];
        const winListeners: Record<string, Array<() => void>> = {};
        const themeListeners: Array<(dark: boolean) => void> = [];
        const langListeners: Array<(code: string) => void> = [];
        const childLang: unknown[][] = [];
        (rulesFrame as unknown as { contentWindow: unknown }).contentWindow = { LMi18n: { setLang: (...a: unknown[]) => childLang.push(a) } };
        const doc = {
            documentElement: root, body, hidden: false,
            getElementById: (id: string) => root.getElementById(id),
            querySelector: (s: string) => root.querySelector(s), querySelectorAll: (s: string) => root.querySelectorAll(s),
            addEventListener: (type: string, fn: (ev: MiniEvent) => void) => root.addEventListener(type, fn)
        };
        const media = {
            load: (frame: MiniEl, url?: string) => { calls.push('load ' + (frame === videoFrame ? 'video ' + url : frame.attrs.get('data-src'))); return true; },
            unload: (frame: MiniEl) => { calls.push('unload ' + (frame === videoFrame ? 'video' : '?')); return true; }
        };
        const ctx: Record<string, unknown> = {
            document: doc, Element: MiniEl, URL,
            location: { get hash() { return u.hash; }, get href() { return u.href; } },
            history: { pushState: (_s: unknown, _t: string, h: string) => { u.hash = h; calls.push('push ' + h); } },
            localStorage: { getItem: (k: string) => { if (opts.denied) throw Error('denied'); return k === 'url' ? opts.storedUrl ?? null : null; } },
            scrollTo: () => calls.push('scroll'), getComputedStyle: () => ({ getPropertyValue: () => '' }),
            matchMedia: () => ({ matches: !!opts.reduced, addEventListener: (): void => undefined }),
            setInterval: (fn: () => void, ms: number) => intervals.push({ fn, ms }),
            addEventListener: (type: string, fn: () => void) => { (winListeners[type] ||= []).push(fn); },
            LMPublicMedia: media,
            LMPublicTheme: { subscribe: (fn: (dark: boolean) => void) => { themeListeners.push(fn); fn(false); return (): void => undefined; }, toggle: () => calls.push('toggle') },
            LMi18n: { lang: () => 'el', onChange: (fn: (code: string) => void) => langListeners.push(fn) }
        };
        ctx['window'] = ctx;
        vm.runInNewContext(theme, ctx, { timeout: 1000 });
        vm.runInNewContext(pageJs, ctx, { timeout: 1000 });
        const shown = (): string[] => root.querySelectorAll('.skins-wrapper[id]').filter(p => p.style['display'] === 'block').map(p => p.id);
        const current = (): string[] => nav.querySelectorAll('a[href^="#"]').filter(a => a.attrs.get('aria-current') === 'page').map(a => a.name);
        const activeTabs = (): string[] => nav.querySelectorAll('a[href^="#"]').filter(a => a.classList.contains('active')).map(a => a.name);
        const click = (el: MiniEl, init: Partial<Pick<MiniEvent, 'button' | 'ctrlKey'>> = {}): MiniEvent => { const ev = new MiniEvent('click', el, init); el.dispatch(ev); return ev; };
        return { root, body, nav, u, calls, intervals, winListeners, themeListeners, langListeners, childLang, rulesFrame, slideshow, pauseUse, hoverImg,
            videoLink, badVideo, galleryLink, videoFrame, galleryImg, shown, current, activeTabs, click };
    };
    // Initial routing: hash, ?nav, the stored url and the default
    for (const [href, stored, expected, tabs, aria] of [
        ['https://lc.example/Lc/Lc.html#Members', undefined, 'Members', ['Members'], ['Members']],
        ['https://lc.example/Lc/Lc.html?nav=Videos#nope', undefined, 'Videos', ['Videos'], ['Videos']],
        ['https://lc.example/Lc/Lc.html', 'https://lc.example/Lc/Lc.html?nav=Gallery', 'Gallery', ['Gallery'], ['Gallery']],
        ['https://lc.example/Lc/Lc.html#%E0%A4%A', undefined, 'Clan', ['Clan'], ['Clan']],
        ['https://lc.example/Lc/Lc.html#Friendship', undefined, 'Friendship', ['Clan', 'Friendship'], ['Clan']]
    ] as const) {
        const t = start(href, stored ? { storedUrl: stored } : {});
        assert.deepEqual(t.shown(), [expected], href);
        assert.deepEqual(t.activeTabs(), tabs, href + ' tabs');
        assert.deepEqual(t.current(), aria, href + ' aria-current');
    }
    assert.deepEqual(start('https://lc.example/Lc/Lc.html?nav=Members', { denied: true }).shown(), ['Members'], 'denied storage');
    const t = start('https://lc.example/Lc/Lc.html');
    assert.equal(t.root.classList.contains('dark-theme'), false);
    assert.equal(t.root.getElementById('theme-toggle')?.attrs.get('aria-pressed'), 'false');
    t.themeListeners.forEach(fn => fn(true));
    assert(t.root.classList.contains('dark-theme'));
    assert.equal(t.root.getElementById('theme-toggle')?.attrs.get('aria-pressed'), 'true');
    // Click navigation: lazy portraits and frames, modifier clicks and unknown targets left alone
    const portrait = t.root.querySelector('img[data-portrait]');
    assert(portrait && !portrait.hasAttribute('src'));
    const members = t.nav.querySelector('a[name="Members"]');
    assert(members);
    assert.equal(t.click(members, { ctrlKey: true }).defaultPrevented, false);
    assert.equal(t.click(members).defaultPrevented, true);
    assert.deepEqual(t.shown(), ['Members']);
    assert.equal(portrait.src, '/p/1.png');
    assert.deepEqual(t.calls.slice(-2), ['push #Members', 'scroll']);
    const policies = t.nav.querySelector('a[name="Policies"]');
    assert(policies);
    t.click(policies);
    assert(t.calls.includes('load /Lc/rules.html'));
    const joinus = t.nav.querySelector('a[name="Joinus"]');
    assert(joinus && !t.click(joinus).defaultPrevented);
    t.u.hash = '#Gallery';
    t.winListeners['hashchange'].forEach(fn => fn());
    assert.deepEqual(t.shown(), ['Gallery']);
    // Same-origin Rules frame: language follows the page without saving it
    t.rulesFrame.dispatch(new MiniEvent('load', t.rulesFrame));
    t.langListeners.forEach(fn => fn('de'));
    assert.deepEqual(JSON.parse(JSON.stringify(t.childLang)), [['el', { save: false }], ['de', { save: false }]]);
    // Slideshow: 6.5 s rotation while visible, pause button, arrow keys and focus stop it
    const current = (): number => t.slideshow.querySelectorAll('.lc-slide').findIndex(s => s.classList.contains('is-current'));
    assert.deepEqual(t.intervals.map(i => i.ms), [6500]);
    t.intervals[0].fn();
    assert.equal(current(), 1);
    const slides = t.slideshow.querySelectorAll('.lc-slide');
    assert.deepEqual(slides.map(s => [s.inert, s.attrs.get('aria-hidden') ?? null]), [[true, 'true'], [false, null], [true, 'true']]);
    t.slideshow.rects = 0;
    t.intervals[0].fn();
    assert.equal(current(), 1, 'hidden slideshow does not rotate');
    t.slideshow.rects = 1;
    const pause = t.slideshow.querySelector('[data-lc-pause]');
    assert(pause);
    t.click(pause);
    assert.equal(pause.attrs.get('aria-label'), 'Play slideshow');
    assert.equal(t.pauseUse.attrs.get('href'), '#lc-icon-play');
    t.intervals[0].fn();
    assert.equal(current(), 1, 'paused');
    t.click(pause);
    assert.equal(t.pauseUse.attrs.get('href'), '#lc-icon-pause');
    t.slideshow.dispatch(new MiniEvent('keydown', t.slideshow, { key: 'ArrowLeft' }));
    assert.equal(current(), 0);
    assert.equal(pause.attrs.get('aria-label'), 'Play slideshow', 'keyboard stops the rotation');
    const step = t.slideshow.querySelector('[data-lc-step="-1"]');
    assert(step);
    t.click(step);
    assert.equal(current(), 2);
    const dot = t.slideshow.querySelector('[data-lc-slide="1"]');
    assert(dot);
    t.click(dot);
    assert.equal(current(), 1);
    assert.equal(dot.attrs.get('aria-pressed'), 'true');
    const still = start('https://lc.example/Lc/Lc.html', { reduced: true });
    const stillPause = still.slideshow.querySelector('[data-lc-pause]');
    assert(stillPause && stillPause.attrs.get('aria-label') === 'Play slideshow', 'reduced motion starts paused');
    // Video and gallery dialogs: validated id, media load and unload, focus and overflow restored
    t.body.style['overflow'] = 'auto';
    assert.equal(t.click(t.badVideo).defaultPrevented, false);
    assert.equal(t.click(t.videoLink).defaultPrevented, true);
    const videoDialog = t.root.getElementById('video-lightbox');
    assert(videoDialog && videoDialog.open);
    assert.equal(t.body.style['overflow'], 'hidden');
    assert(t.calls.includes('load video https://www.youtube-nocookie.com/embed/abcdefghij_?autoplay=1'));
    assert.equal(t.click(t.galleryLink).defaultPrevented, false, 'one dialog at a time');
    const close = videoDialog.querySelector('.close-btn');
    assert(close);
    t.click(close);
    assert(!videoDialog.open && t.videoLink.focused === 1);
    assert.equal(t.body.style['overflow'], 'auto', 'previous overflow restored');
    assert.equal(t.calls[t.calls.length - 1], 'unload video');
    t.click(t.galleryLink);
    assert.equal(t.galleryImg.src, '/img/one.jpg');
    const galleryDialog = t.root.getElementById('gallery-lightbox');
    assert(galleryDialog);
    t.click(galleryDialog);
    assert(!galleryDialog.open && !t.galleryImg.hasAttribute('src') && t.galleryLink.focused === 1);
    t.click(t.videoLink);
    t.winListeners['pagehide'].forEach(fn => fn());
    assert(!videoDialog.open);
    assert.deepEqual(t.calls.slice(-2), ['unload video', 'unload video']);
    /* WEB-109: pagehide also closes open galleryDialog and clears image src */
    t.click(t.galleryLink);
    assert(galleryDialog.open && t.galleryImg.src === '/img/one.jpg');
    t.winListeners['pagehide'].forEach(fn => fn());
    assert(!galleryDialog.open && !t.galleryImg.hasAttribute('src'), 'WEB-109: pagehide closes gallery modal symmetrically');
    /* WEB-050: pause/play sync updates translation key attributes */
    assert.equal(pause.attrs.get('data-i18n-aria-label'), 'site.lc.playSlideshow');
    t.click(pause);
    assert.equal(pause.attrs.get('data-i18n-aria-label'), 'site.lc.pauseSlideshow');
    /* WEB-051: Back/popstate restores ?nav query route cleanly without stale storage */
    const backTest = start('https://lc.example/Lc/Lc.html?nav=Members', { storedUrl: 'https://lc.example/Lc/Lc.html?nav=Gallery' });
    assert.deepEqual(backTest.shown(), ['Members']);
    const vidsTab = backTest.nav.querySelector('a[name="Videos"]');
    assert(vidsTab);
    backTest.click(vidsTab);
    assert.deepEqual(backTest.shown(), ['Videos']);
    backTest.u.hash = '';
    backTest.winListeners['popstate'].forEach(fn => fn());
    assert.deepEqual(backTest.shown(), ['Members'], 'WEB-051: popstate resolves ?nav instead of Clan or stale storage');
    // Hover previews stay static until a non-touch pointer enters and reset on leave or pagehide
    assert.equal(t.hoverImg.src, '/img/still.jpg');
    t.hoverImg.dispatch(new MiniEvent('pointerenter', t.hoverImg, { pointerType: 'touch' }));
    assert.equal(t.hoverImg.src, '/img/still.jpg');
    t.hoverImg.dispatch(new MiniEvent('pointerenter', t.hoverImg, { pointerType: 'mouse' }));
    assert.equal(t.hoverImg.src, '/img/move.gif');
    t.hoverImg.dispatch(new MiniEvent('pointerleave', t.hoverImg));
    assert.equal(t.hoverImg.src, '/img/still.jpg');
    t.hoverImg.dispatch(new MiniEvent('pointerenter', t.hoverImg, { pointerType: 'mouse' }));
    assert.equal(t.hoverImg.src, '/img/move.gif');
    t.winListeners['pagehide'].forEach(fn => fn());
    assert.equal(t.hoverImg.src, '/img/still.jpg');
});

check('shared public inline scripts preserve legacy entrypoint ownership', () => {
    const read = (rel: string): string => fs.readFileSync(path.join(redirectRoot, rel), 'utf8');
    const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();
    const groups = [
        ['Lc/members.html', 'lm-members-console', 'lib/lm-public-console-compat.js', '<script>'],
        ['Lc/members.html', 'lm-members-embed', 'lib/home/lm-home-embed.js', '<script>'],
        ['Lc/rules.html', 'lm-rules-console', 'lib/lm-public-console-compat.js', '<script>'],
        ['Lc/rules.html', 'lm-rules-embed', 'lib/home/lm-home-embed.js', '<script>'],
        ['Lc/LcPartyMode.html', 'lm-clan-party', 'lib/lm-clan-party-page.js', '<script>'],
        ['extras/legendffa.html', 'lm-ffa-console', 'lib/lm-public-console-compat.js', '<script data-lm-console-arity="0">'],
        ['extras/legendffa.html', 'lm-ffa-embed', 'lib/home/lm-home-embed.js', '<script>'],
        ['extras/legendffa.html', 'lm-ffa-status', 'lib/lm-public-ffa-status.js', '<script>'],
        ['developers/videoskins.html', 'lm-videoskins-media', 'lib/lm-videoskins-page.js', '<script>'],
        ['skins/index.html', 'lm-skins-analytics', 'lib/home/lm-home-analytics-compat.js', '<script>']
    ] as const;
    const ends = new Map<string, number>();
    for (const [page, id, source, opening] of groups) {
        const html = read(page), start = '<!-- ' + id + ':start -->', end = '<!-- ' + id + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a > (ends.get(page) ?? -1) && b > a, id);
        assert.equal(html.lastIndexOf(start), a);
        assert.equal(html.lastIndexOf(end), b);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith(opening) && block.endsWith('</script>'), id);
        assert.equal(norm(block.slice(opening.length, -9)), norm(read(source)), id);
        ends.set(page, b + end.length);
    }
    // the dependencies load first: LMServerStatus before the badge, LMPublicMedia before the media registration
    for (const [page, dep, id] of [['extras/legendffa.html', '/lib/lm-server-status.js', 'lm-ffa-status'], ['developers/videoskins.html', '/lib/lm-public-media.js', 'lm-videoskins-media']] as const) {
        const html = read(page), d = html.indexOf(dep);
        assert(d >= 0 && d < html.indexOf('<!-- ' + id + ':start -->'), dep + ' before ' + id);
    }
});

check('shared console fallback retains existing console and both arities', () => {
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/lm-public-console-compat.js'), 'utf8');
    for (const arity of [0, 1]) {
        const previous = { log(): void { /* existing console */ } };
        const document = { currentScript: { getAttribute: (name: string): string | null =>
            name === 'data-lm-console-arity' && arity === 0 ? '0' : null } };
        for (const initial of [undefined, null, false, 0, '', previous]) {
            const window: { console?: unknown } = { console: initial };
            vm.runInNewContext(js, { window, document });
            if (initial) assert.equal(window.console, initial);
            else {
                const fallback = window.console;
                assert(typeof fallback === 'function');
                assert.equal(fallback.length, arity);
                assert.equal(Reflect.apply(fallback, undefined, ['unused']), undefined);
            }
        }
    }
    // no current script (a copy run elsewhere): the one-argument form of the Clan pages
    const window: { console?: unknown } = {};
    vm.runInNewContext(js, { window, document: { currentScript: null } });
    assert(typeof window.console === 'function' && window.console.length === 1);
});

check('FFA status badge, Clan Party timer and video skins media keep the pinned page behaviour', () => {
    const read = (rel: string): string => fs.readFileSync(path.join(redirectRoot, rel), 'utf8');
    // extras/legendffa.html's pinned inline badge script
    const pinnedBadge = String.raw`(function(){
    const badge=document.getElementById('hs-status'),txt=document.getElementById('hs-text'),info=document.getElementById('hs-info');
    if(!badge||!txt||!info||!window.LMServerStatus)return;
    const labels={checking:['site.help.checking','Checking'],online:['site.help.live','LIVE'],offline:['site.help.offline','OFFLINE'],unavailable:['site.help.unavailable','Status unavailable']};
    function t(key,fallback,vars){
        const value=window.lmT?.(key,vars);
        return value&&value!==key?value:fallback.replace(/\{(\w+)\}/g,(_,k)=>String(vars?.[k]??''));
    }
    function render(s){
        badge.dataset.state=s.state;
        const [key,fallback]=labels[s.state];
        const text=t(key,fallback);
        if(txt.textContent!==text)txt.textContent=text;
        const description=s.state==='online'?t('site.help.playersSpectators','· {0} playing, {1} spectating',{0:s.alive,1:s.spectators}):'';
        if(info.textContent!==description)info.textContent=description;
    }
    const poller=LMServerStatus.createPoller({render});
    window.LMi18n?.ready(poller.repaint);
    window.LMi18n?.onChange(poller.repaint);
    poller.start();
})();`;
    type Translate = ((key: string, vars?: Record<string, unknown>) => string) | undefined;
    const runBadge = (src: string, lmT: Translate, withI18n: boolean, missing: string | null): string[] => {
        const trace: string[] = [];
        const el = (id: string): Record<string, unknown> | null => {
            if (id === missing) return null;
            let text = '';
            return {
                dataset: new Proxy({}, { set: (_t, k, v) => { trace.push(id + '.' + String(k) + '=' + String(v)); return true; } }),
                get textContent(): string { return text; },
                set textContent(v: string) { text = v; trace.push(id + '=' + v); }
            };
        };
        const els = new Map<string, Record<string, unknown> | null>(['hs-status', 'hs-text', 'hs-info'].map(id => [id, el(id)]));
        let render: ((s: Record<string, unknown>) => void) | undefined;
        const poller = { repaint: (): void => { trace.push('repaint'); }, start: (): void => { trace.push('start'); } };
        const LMServerStatus = { createPoller: (o: { render: (s: Record<string, unknown>) => void }) => { render = o.render; trace.push('createPoller'); return poller; } };
        const ctx: Record<string, unknown> = { document: { getElementById: (id: string) => els.get(id) ?? null }, LMServerStatus, lmT };
        if (withI18n) ctx['LMi18n'] = { ready: (fn: unknown) => trace.push('ready ' + (fn === poller.repaint)), onChange: (fn: unknown) => trace.push('onChange ' + (fn === poller.repaint)) };
        ctx['window'] = ctx;
        vm.runInNewContext(src, ctx, { timeout: 1000 });
        const states: Array<Record<string, unknown>> = [
            { state: 'checking' }, { state: 'online', alive: 3, spectators: 0 }, { state: 'online', alive: 3, spectators: 0 },
            { state: 'online', alive: 0, spectators: null }, { state: 'offline' }, { state: 'unavailable' }, { state: 'unavailable' }
        ];
        if (render) for (const s of states) render(s);
        return trace;
    };
    const newBadge = read('lib/lm-public-ffa-status.js');
    const translations: Translate[] = [undefined, (k: string) => k, () => '',
        (k: string, v?: Record<string, unknown>) => k === 'site.help.playersSpectators' ? '{0} / {1} ' + JSON.stringify(v) : 'T:' + k];
    for (const lmT of translations)
        for (const withI18n of [true, false])
            for (const missing of [null, 'hs-info'])
                assert.deepEqual(runBadge(newBadge, lmT, withI18n, missing), runBadge(pinnedBadge, lmT, withI18n, missing), String(lmT) + withI18n + missing);
    assert(runBadge(newBadge, undefined, true, null).includes('hs-info=· 3 playing, 0 spectating'));
    /* WEB-064: missing LMServerStatus renders translated unavailable status instead of leaving Checking */
    const unavailTrace: string[] = [];
    const uEl = (id: string) => ({ dataset: { set state(v: string) { unavailTrace.push(id + '.state=' + v); } }, set textContent(v: string) { unavailTrace.push(id + '=' + v); }, get textContent() { return ''; } });
    const uCtx: Record<string, unknown> = { document: { getElementById: (id: string) => ['hs-status', 'hs-text', 'hs-info'].includes(id) ? uEl(id) : null }, lmT: (k: string) => 'T:' + k };
    uCtx['window'] = uCtx;
    vm.runInNewContext(newBadge, uCtx, { timeout: 1000 });
    assert(unavailTrace.includes('hs-status.state=unavailable') && unavailTrace.includes('hs-text=T:site.help.unavailable'), 'WEB-064: FFA badge falls back to unavailable');
    // WEB-062: Clan Party keeps descriptive page title and sets image/png icon MIME
    const runParty = (src: string, existing: boolean): { title: string; type: string; href: string } => {
        const icon = { type: '', rel: 'icon', href: 'old' };
        const head = { appendChild: (): void => undefined };
        const doc = {
            title: 'Party Title',
            querySelector: (s: string) => s === "link[rel*='icon']" && existing ? icon : null,
            createElement: (tag: string) => Object.assign({ tag }, icon),
            getElementsByTagName: (tag: string) => tag === 'head' ? [head] : []
        };
        const out = { title: '', type: '', href: '' };
        vm.runInNewContext(src, { document: doc }, { timeout: 1000 });
        out.title = doc.title;
        out.type = icon.type;
        out.href = icon.href;
        return out;
    };
    const partyRes = runParty(read('lib/lm-clan-party-page.js'), true);
    assert.equal(partyRes.title, 'Party Title', 'WEB-062: Party page keeps its descriptive title');
    assert.equal(partyRes.type, 'image/png', 'WEB-062: Party icon uses image/png MIME');
    // Video skins: one synchronous registration with the page's own document and window
    const seen: unknown[][] = [];
    const ctx: Record<string, unknown> = { document: { id: 'doc' } };
    ctx['window'] = ctx;
    ctx['LMPublicMedia'] = { watch: (...args: unknown[]) => seen.push(args) };
    vm.createContext(ctx);
    vm.runInContext(read('lib/lm-videoskins-page.js'), ctx, { timeout: 1000 });
    assert(seen.length === 1 && seen[0][0] === ctx['document'] && seen[0][1] === vm.runInContext('globalThis', ctx));
});

class MiniDetails extends MiniEl {}
/* An element state snapshot for old/new comparisons: attributes, styles and plain fields, depth first */
function miniSnapshot(el: MiniEl): unknown {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(el)) {
        if (['parent', 'children', 'listeners', 'attrs', 'tag'].includes(k) || typeof v === 'function') continue;
        fields[k] = v;
    }
    return [el.tag, [...el.attrs].sort(), JSON.parse(JSON.stringify(fields)), el.children.map(miniSnapshot)];
}

check('homepage regions behave like the pinned index.html scripts (synthetic DOM, clock, storage, media and poller)', () => {
    // The oracle: the ten inline scripts of the pinned page object, in page order. They are kept in a
    // fixture, because a shallow clone (the Tests workflow checks out two commits) has no old Git objects;
    // where the pinned blob is present, the fixture must still equal its inline scripts.
    const names = ['manifest', 'embed', 'theme-body', 'presentation', 'motion', 'replay', 'analytics-compat', 'navigation', 'status', 'referral'];
    const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/home-inline-pinned.json'), 'utf8')) as { blob: string; scripts: Record<string, string> };
    const blocks = names.map(name => fixture.scripts[name]);
    assert.ok(blocks.every(b => typeof b === 'string' && b.length > 0), 'ten pinned inline scripts');
    assert.deepEqual(Object.keys(fixture.scripts), names, 'pinned inline scripts in page order');
    const object = childProcess.spawnSync('git', ['cat-file', 'blob', fixture.blob], { cwd: redirectRoot, encoding: 'utf8', maxBuffer: 1 << 24 });
    if (object.status === 0) {
        const pinned = object.stdout;
        const { scanHtmlExecution } = require('../audit/html-execution.js') as HtmlExecutionMod;
        assert.deepEqual(blocks, scanHtmlExecution(pinned).filter(r => r.kind === 'inline-script').map(r => pinned.slice(r.start, r.end)), 'fixture equals the pinned page object');
    }
    const oldOf = (name: string): string => blocks[names.indexOf(name)];
    const newOf = (name: string): string => fs.readFileSync(path.join(redirectRoot, 'lib/home/lm-home-' + name + '.js'), 'utf8');

    interface HomeOptions { href?: string; loading?: boolean; observer?: boolean; denied?: boolean; lmT?: (k: string, v?: unknown) => string }
    const env = (opts: HomeOptions) => {
        const u = new URL(opts.href || 'https://www.legendmod.ml/');
        const trace: string[] = [];
        const tab = (name: string): MiniEl => mini('a', { name, href: '#' + name });
        const nav = mini('div', { id: 'nav' }, ...['Scripts', 'About', 'Features', 'Changelog', 'FPS', 'Developers', 'LMmobile'].map(tab), mini('button', { id: 'theme-toggle' }));
        const panel = (id: string, ...children: MiniEl[]): MiniEl => mini('div', { id, class: 'skins-wrapper' }, ...children);
        const details = (attrs: Record<string, string>): MiniEl => { const d = new MiniDetails('details', attrs); return d; };
        const archiveOpen = details({ class: 'lm-deferred-frame' }); archiveOpen.open = true;
        const body = mini('body', {},
            nav,
            panel('Scripts', mini('div', { id: 'lm-install' }), mini('div', { id: 'el-status-badge' }), mini('span', { id: 'el-status-text' }),
                mini('span', { id: 'el-alive' }), mini('span', { id: 'el-spectators' }), mini('span', { id: 'el-uptime' }), mini('span', { id: 'el-map' })),
            panel('About', details({ id: 'lm-faq-setup' }), details({ id: 'lm-faq-performance' }), mini('div', { id: 'lm-faq-plain' })),
            panel('Features'), panel('FPS'), panel('Developers'), panel('LMmobile'),
            panel('Changelog', mini('button', { id: 'LMiframeBtn' }), mini('button', { id: 'LMCloseiframeBtn', hidden: '' }), mini('div', { id: 'lm-replay-host' }),
                archiveOpen, details({ class: 'lm-deferred-frame' })),
            mini('div', { class: 'lm-brand-motion' }), mini('div', { id: 'expanding-land-promo' }),
            mini('a', { id: 'same', href: '#lm-faq-setup' }), mini('a', { id: 'blank', href: '#lm-faq-setup', target: '_blank' }), mini('a', { id: 'other', href: 'https://other.example/#lm-faq-setup' }));
        const head = mini('head');
        const root = mini('html', {}, head, body);
        const winListeners: Record<string, Array<(ev?: unknown) => void>> = {};
        const docListeners: Record<string, Array<(ev?: unknown) => void>> = {};
        const timers: Array<[() => void, number]> = [];
        const store = new Map<string, string>();
        const hooks: { watch?: { roots: unknown[]; onSync(suspended: boolean, visible: (n: unknown) => boolean): void }; mutation?: () => void; intersect?: (entries: unknown[]) => void; render?: (s: unknown) => void } = {};
        const doc = {
            documentElement: root, body, head, hidden: false, readyState: opts.loading ? 'loading' : 'complete',
            getElementById: (id: string) => root.getElementById(id),
            querySelector: (s: string) => root.querySelector(s), querySelectorAll: (s: string) => root.querySelectorAll(s),
            createElement: (tag: string) => tag === 'details' ? new MiniDetails(tag) : mini(tag),
            addEventListener: (type: string, fn: (ev?: unknown) => void) => {
                if (type === 'click') root.addEventListener(type, fn); else (docListeners[type] ||= []).push(fn);
            },
            location: { get search() { return u.search; } }
        };
        const ctx: Record<string, unknown> = {
            document: doc, Element: MiniEl, HTMLDetailsElement: MiniDetails, URL, URLSearchParams, Date: { now: () => 1_750_000_000_000 },
            location: { get hash() { return u.hash; }, get search() { return u.search; }, get href() { return u.href; }, get origin() { return u.origin; }, get pathname() { return u.pathname; }, get hostname() { return u.hostname; } },
            history: { pushState: (_s: unknown, _t: string, nextUrl: string) => {
                const parsed = new URL(nextUrl, u.origin);
                u.pathname = parsed.pathname; u.search = parsed.search; u.hash = parsed.hash;
                trace.push('push ' + nextUrl);
            } },
            scrollTo: () => trace.push('scrollTo'), requestAnimationFrame: (fn: () => void) => { trace.push('raf'); fn(); },
            setTimeout: (fn: () => void, ms: number) => { timers.push([fn, ms]); return timers.length; },
            clearTimeout: () => undefined,
            addEventListener: (type: string, fn: (ev?: unknown) => void) => { (winListeners[type] ||= []).push(fn); },
            open: (url: string) => trace.push('open ' + url),
            // Storage keeps strings, as a browser's does (String(Date.now()) makes that conversion explicit)
            localStorage: { setItem: (k: string, v: unknown) => { if (opts.denied) throw Error('denied'); store.set(k, String(v)); } },
            MutationObserver: class { constructor(fn: () => void) { hooks.mutation = fn; } observe(_n: unknown, o: unknown): void { trace.push('mutation ' + JSON.stringify(o)); } },
            LMPublicMedia: { watch: (d: unknown, _w: unknown, o: { roots: unknown[]; onSync(s: boolean, v: (n: unknown) => boolean): void }) => { trace.push('watch ' + (d === doc) + ' ' + (o.roots[0] === root.getElementById('Changelog'))); hooks.watch = o; } },
            LMPublicTheme: { subscribe: (fn: (dark: boolean) => void) => { trace.push('subscribe'); fn(true); }, toggle: () => trace.push('toggle') },
            LMi18n: { apply: (n: MiniEl) => trace.push('apply ' + n.tag), ready: (fn: () => void) => { trace.push('ready'); fn(); }, onChange: () => trace.push('onChange') },
            LMServerStatus: {
                createPoller: (o: { render(s: unknown): void }) => { hooks.render = o.render; return { start: () => trace.push('start'), stop: () => trace.push('stop'), repaint: () => trace.push('repaint') }; },
                formatUptime: (v: unknown) => 'up:' + String(v), formatScale: (v: unknown) => 'scale:' + String(v)
            },
            lmT: opts.lmT || ((k: string, v?: unknown) => k + (v === undefined ? '' : JSON.stringify(v)))
        };
        if (opts.observer) ctx['IntersectionObserver'] = class { constructor(fn: (entries: unknown[]) => void) { hooks.intersect = fn; } observe(n: MiniEl): void { trace.push('observe ' + (n.id || n.className)); } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        const fire = (list: Array<(ev?: unknown) => void> | undefined, ev?: unknown): void => { for (const fn of list || []) fn(ev); };
        return {
            u, trace, root, body, timers, store, hooks, ctx,
            run: (src: string) => vm.runInContext(src, ctx, { timeout: 1000 }),
            click: (el: MiniEl, init: Partial<Pick<MiniEvent, 'button' | 'ctrlKey'>> = {}) => { const ev = new MiniEvent('click', el, init); el.dispatch(ev); trace.push('prevented ' + ev.defaultPrevented); },
            hash: (h: string) => { u.hash = h; fire(winListeners['hashchange']); },
            pop: () => fire(winListeners['popstate']),
            doc: (type: string) => fire(docListeners[type]),
            state: () => ({ trace: [...trace], dom: miniSnapshot(root), store: [...store], timers: timers.map(t => t[1]) })
        };
    };
    type Env = ReturnType<typeof env>;
    const compare = (name: string, opts: HomeOptions, act: (e: Env) => void): Env => {
        const run = (src: string): Env => { const e = env(opts); e.run(src); act(e); return e; };
        const fresh = run(newOf(name)), old = run(oldOf(name));
        assert.deepEqual(fresh.state(), old.state(), name + ' ' + JSON.stringify(opts));
        return fresh;
    };
    const el = (e: Env, id: string): MiniEl => { const n = e.root.getElementById(id); assert(n, id); return n; };
    const shown = (e: Env): string[] => e.root.querySelectorAll('.skins-wrapper[id]').filter(p => p.style['display'] === 'block').map(p => p.id);

    // Navigation: WEB-001 history sync + FAQ aliases, nested details, unknown hashes, ?nav fallback, popstate
    for (const href of ['', '#Features', '#lm-faq-whyIsLegendMod', '#lm-faq-howDoIFix', '#Changelog&lm=abc', '#bogus', '#lm-install',
        '#lm-faq-missing', '#lm-faq-plain', '?nav=About', '?nav=Bogus#bogus', '?nav=#Developers', '?nav=FPS#lm-faq-setup']) {
        const e = env({ href: 'https://www.legendmod.ml/' + href });
        e.run(newOf('navigation'));
        assert.equal(shown(e).length, 1, href);
    }
    const faq = env({ href: 'https://www.legendmod.ml/#lm-faq-whyIsLegendMod' });
    faq.run(newOf('navigation'));
    assert.deepEqual(shown(faq), ['About']);
    assert(el(faq, 'lm-faq-setup').open && el(faq, 'lm-faq-setup').scrolledIntoView === 1);
    const loading = env({ href: 'https://www.legendmod.ml/?nav=FPS', loading: true });
    loading.run(newOf('navigation'));
    assert.deepEqual(shown(loading), []);
    loading.doc('DOMContentLoaded');
    assert.deepEqual(shown(loading), ['FPS']);
    // Clicks: plain updates URL history, modifier/middle untouched, same-hash link, _blank, hashchange + popstate
    const clicks = env({ href: 'https://www.legendmod.ml/#lm-faq-setup' });
    clicks.run(newOf('navigation'));
    const tabOf = (n: string): MiniEl => { const a = clicks.root.querySelector('a[name="' + n + '"]'); assert(a); return a; };
    clicks.click(tabOf('Features'));
    assert.equal(clicks.u.hash, '#Features', 'WEB-001: clicking tab pushes URL hash');
    clicks.click(tabOf('FPS'), { ctrlKey: true });
    assert.equal(clicks.u.hash, '#Features');
    clicks.click(tabOf('FPS'), { button: 1 });
    assert.equal(clicks.u.hash, '#Features');
    clicks.click(tabOf('Features'));
    el(clicks, 'lm-faq-setup').open = false;
    clicks.click(el(clicks, 'same'));
    clicks.click(el(clicks, 'blank'));
    clicks.click(el(clicks, 'other'));
    clicks.hash('#Developers');
    assert.deepEqual(shown(clicks), ['Developers']);
    clicks.u.hash = '';
    clicks.pop();
    assert.deepEqual(shown(clicks), ['Scripts'], 'WEB-001: popstate back to empty hash restores default Scripts');
    assert.equal(clicks.root.querySelectorAll('a[aria-current="page"]').map(a => a.name).join(), 'Scripts');

    // Replay: WEB-108 keeps existing replay controls and falls back cleanly when LMPublicMedia is missing
    const replay = env({});
    replay.run(newOf('replay'));
    replay.click(el(replay, 'LMiframeBtn'));
    replay.click(el(replay, 'LMiframeBtn'));
    replay.click(el(replay, 'LMCloseiframeBtn'));
    replay.click(el(replay, 'LMiframeBtn'));
    replay.hooks.watch?.onSync(false, () => true);
    replay.hooks.watch?.onSync(false, () => false);
    replay.click(el(replay, 'LMiframeBtn'));
    replay.hooks.watch?.onSync(true, () => true);
    (replay.ctx['JoinLcPartyMode'] as () => void)();
    replay.click(el(replay, 'theme-toggle'));
    assert(replay.trace.includes('open https://www.legendmod.ml/LMexpress/LMexpress.user.js') && el(replay, 'LMiframeBtn').focused === 1);
    assert.equal(el(replay, 'lm-replay-host').children.length, 0);
    const replayNoMedia = env({});
    delete replayNoMedia.ctx['LMPublicMedia'];
    replayNoMedia.run(newOf('replay'));
    replayNoMedia.click(el(replayNoMedia, 'LMiframeBtn'));
    assert.equal(el(replayNoMedia, 'lm-replay-host').children.length, 1);
    el(replayNoMedia, 'Changelog').rects = 0;
    replayNoMedia.hooks.mutation?.();
    assert.equal(el(replayNoMedia, 'lm-replay-host').children.length, 0, 'WEB-108: fallback cleans up replay without LMPublicMedia');

    // Status: WEB-064 renders unavailable fallback when LMServerStatus is missing
    for (const lmT of [undefined, (k: string) => k, (k: string) => 'T:' + k]) {
        const status = compare('status', lmT ? { lmT } : {}, e => {
            for (const s of [{ state: 'checking' }, { state: 'online', alive: 4, spectators: 0, uptime: 61, mapScale: 2 }, { state: 'online', alive: 4, spectators: 0, uptime: 61, mapScale: 2 }, { state: 'offline', alive: null }, { state: 'unavailable' }])
                e.hooks.render?.(s);
            el(e, 'Scripts').rects = 0;
            e.hooks.mutation?.();
            el(e, 'Scripts').rects = 1;
            e.hooks.mutation?.();
        });
        assert(status.trace.includes('start') && status.trace.includes('stop'));
    }
    compare('status', { loading: true }, e => e.doc('DOMContentLoaded'));
    const homeStatusFallback = env({});
    delete homeStatusFallback.ctx['LMServerStatus'];
    homeStatusFallback.run(newOf('status'));
    assert.equal(el(homeStatusFallback, 'el-status-badge').dataset['state'], 'unavailable', 'WEB-064: home status sets unavailable when dependency absent');
    assert.equal(el(homeStatusFallback, 'el-status-text').textContent, 'Status unavailable');

    // Motion: document visibility, with and without IntersectionObserver
    for (const observer of [false, true]) {
        compare('motion', { observer }, e => {
            (e.ctx['document'] as { hidden: boolean }).hidden = true;
            e.doc('visibilitychange');
            e.hooks.intersect?.([{ target: e.root.querySelector('.lm-brand-motion'), isIntersecting: true }, { target: el(e, 'expanding-land-promo'), isIntersecting: false }]);
        });
        compare('motion', { observer, loading: true }, e => e.doc('DOMContentLoaded'));
    }

    // Referral: WEB-076 accessible status banner + close button + denied-storage welcome + reduced-motion
    for (const ref of ['?ref=abc_DEF-1', '?ref=bad<x>', '?ref=' + 'a'.repeat(41), '', '?ref=' + 'a'.repeat(40)])
        for (const denied of [false, true]) {
            const x = env({ href: 'https://www.legendmod.ml/' + ref, denied });
            x.run(newOf('referral'));
            const shownBeforeTimer = x.root.getElementById('lm-ref-banner');
            const validRef = ref === '?ref=abc_DEF-1' || ref === '?ref=' + 'a'.repeat(40);
            assert.equal(Boolean(shownBeforeTimer), validRef, ref + ' denied=' + denied);
            assert.deepEqual([...x.store.keys()], [], '#216: the invitation is not stored (lm_referrer, lm_ref_time were write-only)');
            if (shownBeforeTimer) {
                assert.equal(shownBeforeTimer.attrs.get('role'), 'status', 'WEB-076: status role');
                const btn = shownBeforeTimer.querySelector('.lm-ref-close');
                assert(btn && btn.tag === 'button', 'WEB-076: real close button');
            }
            x.timers[0]?.[0]();
            x.timers[1]?.[0]();
            assert.equal(x.root.getElementById('lm-ref-banner'), null);
        }
    const dismissEnv = env({ href: 'https://www.legendmod.ml/?ref=abc' });
    dismissEnv.run(newOf('referral'));
    const closeBtn = dismissEnv.root.getElementById('lm-ref-banner')?.querySelector('.lm-ref-close');
    assert(closeBtn);
    dismissEnv.click(closeBtn);
    assert.equal(dismissEnv.root.getElementById('lm-ref-banner'), null, 'WEB-076: close button dismisses banner');
    /* #216: a language switch while the banner shows translates it again; once it is gone, its listener is removed */
    {
        let lang = 'en';
        const langFns: Array<() => void> = [];
        const langEnv = env({ href: 'https://www.legendmod.ml/?ref=abc', lmT: (k: string) => lang + ':' + k });
        langEnv.ctx['LMi18n'] = { onChange: (fn: () => void) => { langFns.push(fn); return () => { langFns.splice(langFns.indexOf(fn), 1); }; } };
        langEnv.run(newOf('referral'));
        const shown = langEnv.root.getElementById('lm-ref-banner');
        const closeEl = shown?.querySelector('.lm-ref-close');
        lang = 'ar';
        langFns.slice().forEach(fn => fn());
        assert.ok(shown && closeEl && /ar:site\.index\.invitedBy/.test(shown.children[0].innerHTML) && closeEl.attrs.get('aria-label') === 'ar:site.index.clickToDismiss',
            '#216: the shown banner follows a language switch');
        langEnv.click(closeEl);
        assert.equal(langFns.length, 0, '#216: the dismissed banner leaves no language listener');
    }

    // The pinned manifest script leaked a global m; the native one keeps it local, and nothing reads it
    const leaks = (src: string): boolean => { const ctx: Record<string, unknown> = { location: { hostname: 'www.legendmod.ml' }, document: { createElement: () => ({}), head: { appendChild: (): void => undefined } } }; vm.runInNewContext(src, ctx); return 'm' in ctx; };
    assert.equal(leaks(oldOf('manifest')), true);
    assert.equal(leaks(newOf('manifest')), false);
});


/* MiniEl for pages whose scripts write markup as HTML strings: innerHTML and outerHTML parse a small HTML fragment
 * (text nodes are '#text' elements), style is reflected in the style attribute, dataset is live, value is a string
 * and click() runs an inline onclick attribute through MiniHtml.inline before the listeners. */
const MINI_VOID = new Set(['img', 'br', 'input', 'hr', 'meta', 'link']);
const miniDecode = (s: string): string => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" } as Record<string, string>)[e] ?? '');
const miniText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function miniSerialize(nodes: MiniEl[]): string {
    return nodes.map(n => n.tag === '#text' ? miniText(n.text) : '<' + n.tag + [...n.attrs].map(([k, v]) => ' ' + k + '="' + v.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"').join('') + '>' +
        (MINI_VOID.has(n.tag) ? '' : miniText(n.text) + miniSerialize(n.children) + '</' + n.tag + '>')).join('');
}
function miniParse(html: string): MiniHtml[] {
    const top = new MiniHtml('#fragment');
    const stack: MiniEl[] = [top];
    for (const m of html.matchAll(/<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|[^<]+|</g)) {
        const parent = stack[stack.length - 1];
        if (m[1]) {
            const at = stack.map(e => e.tag).lastIndexOf(m[1].toLowerCase());
            if (at > 0) stack.length = at;
        } else if (m[2]) {
            const attrs: Record<string, string> = {};
            for (const a of (m[3] || '').matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = miniDecode(a[2] ?? a[3] ?? a[4] ?? '');
            const el = new MiniHtml(m[2].toLowerCase(), attrs);
            parent.appendChild(el);
            if (!MINI_VOID.has(el.tag)) stack.push(el);
        } else {
            const text = new MiniHtml('#text');
            text.text = miniDecode(m[0]);
            parent.appendChild(text);
        }
    }
    const nodes = top.children.filter((n): n is MiniHtml => n instanceof MiniHtml);
    for (const n of nodes) n.parent = null;
    return nodes;
}
class MiniHtml extends MiniEl {
    static inline: ((code: string, el: MiniHtml) => void) | null = null;
    disabled = false; dir = ''; type = ''; tabIndex = -1; selectedIndex = -1; options: MiniHtml[] = []; clicked = 0; selected = 0;
    selectionStart: number | null = 0; selectionEnd: number | null = 0; complete = true; naturalHeight = 1;
    declare value: string;
    declare outerHTML: string;
    constructor(tag: string, attrs: Record<string, string> = {}, children: MiniEl[] = []) {
        super(tag, attrs, children);
        let value: string | null = null;
        const css = (p: string): string => p.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
        const styles = (): Map<string, string> => new Map((this.attrs.get('style') || '').split(';').map(d => d.split(':'))
            .filter(d => d.length > 1).map(([k, ...v]): [string, string] => [k.trim(), v.join(':').trim()]));
        this.style = new Proxy<Record<string, string>>({}, {
            get: (_t, p) => typeof p === 'string' && p !== 'toJSON' ? styles().get(css(p)) ?? '' : undefined,
            set: (_t, p, v: unknown) => {
                if (typeof p === 'string') { const s = styles(); s.set(css(p), String(v)); this.attrs.set('style', [...s].map(([k, x]) => k + ': ' + x).join('; ')); }
                return true;
            }
        });
        Object.defineProperties(this, {
            innerHTML: {
                configurable: true, enumerable: false,
                get: (): string => this.tag === 'textarea' ? this.text : miniText(this.text) + miniSerialize(this.children),
                set: (v: unknown): void => {
                    this.textContent = this.tag === 'textarea' ? String(v) : '';
                    if (this.tag !== 'textarea') for (const n of miniParse(String(v))) this.appendChild(n);
                }
            },
            outerHTML: {
                configurable: true, enumerable: false,
                get: (): string => miniSerialize([this]),
                set: (v: unknown): void => {
                    const parent = this.parent;
                    if (!parent) return;
                    const nodes = miniParse(String(v));
                    for (const n of nodes) n.parent = parent;
                    parent.children.splice(parent.children.indexOf(this), 1, ...nodes);
                    this.parent = null;
                }
            },
            value: {
                configurable: true, enumerable: true,
                get: (): string => value ?? (this.tag === 'textarea' ? this.text : this.attrs.get('value') ?? ''),
                set: (v: unknown): void => { value = v == null ? '' : String(v); }
            }
        });
    }
    override get dataset(): Record<string, string> {
        const key = (p: string): string => 'data-' + p.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
        return new Proxy<Record<string, string>>({}, {
            get: (_t, p) => typeof p === 'string' ? this.attrs.get(key(p)) : undefined,
            set: (_t, p, v: unknown) => { if (typeof p === 'string') this.attrs.set(key(p), String(v)); return true; }
        });
    }
    click(): void {
        this.clicked++;
        const code = this.attrs.get('onclick');
        if (code) MiniHtml.inline?.(code, this);
        this.dispatch(new MiniEvent('click', this));
    }
    select(): void { this.selected++; }
    append(...nodes: MiniEl[]): void { for (const n of nodes) this.appendChild(n); }
    replaceChildren(...nodes: MiniEl[]): void { this.textContent = ''; this.append(...nodes); }
    dispatchEvent(ev: { type: string; target?: unknown }): boolean { ev.target = this; this.dispatch(ev as MiniEvent); return true; }
}
/* An HTMLxxxElement for instanceof checks of native scripts: any MiniHtml element of that tag (any tag for '') */
const miniTagClass = (tag: string): unknown => class {
    static [Symbol.hasInstance](x: unknown): boolean { return x instanceof MiniHtml && x.tag !== '#text' && (!tag || x.tag === tag); }
};
/* querySelectorAll with the descendant combinator */
function miniQuery(root: MiniEl, selector: string): MiniEl[] {
    const parts = selector.trim().split(/\s+/);
    const last = parts.pop() ?? '';
    return root.querySelectorAll(last).filter(el => {
        let n = el.parent;
        for (let i = parts.length - 1; i >= 0; i--) {
            while (n && !n.matches(parts[i])) n = n.parent;
            if (!n) return false;
            n = n.parent;
        }
        return true;
    });
}
class MiniDomEvent {
    type: string; bubbles: boolean; target: unknown = null;
    constructor(type: string, init: { bubbles?: boolean } = {}) { this.type = type; this.bubbles = !!init.bubbles; }
}
/* A pinned page object, when this clone has it (a shallow clone has no old Git objects) */
function pinnedBlob(blob: string): string | null {
    const object = childProcess.spawnSync('git', ['cat-file', 'blob', blob], { cwd: redirectRoot, encoding: 'utf8', maxBuffer: 1 << 26 });
    return object.status === 0 ? object.stdout : null;
}
const pageScan = (html: string): Array<{ kind: string; start: number; end: number }> => (require('../audit/html-execution.js') as HtmlExecutionMod).scanHtmlExecution(html);
const inlineScripts = (html: string): string[] => pageScan(html).filter(r => r.kind === 'inline-script').map(r => html.slice(r.start, r.end));
const scriptOrder = (html: string): string[] => pageScan(html).filter(r => ['script-src', 'inline-script', 'handler'].includes(r.kind))
    .map(r => r.kind === 'inline-script' ? r.kind : r.kind + ' ' + html.slice(r.start, r.end));
/* Repository text with LF line ends (a checkout may convert them) */
const readRepo = (file: string): string => fs.readFileSync(path.join(redirectRoot, file), 'utf8').replace(/\r\n/g, '\n');

/* Nickname generator oracle: the two pinned page scripts (fixture, checked against the Git objects when present) */
type NickMode = 'modern' | 'legacy';
interface NickPinned { blobs: Record<NickMode, string>; scripts: Record<NickMode, string>; order: Record<NickMode, string[]> }
const nickPinned = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/nick-generator-pinned.json'), 'utf8')) as NickPinned;
const nickModes: readonly NickMode[] = ['modern', 'legacy'];

check('nickname generator keeps the pinned catalogue, page script order, one generator body and its i18n keys', () => {
    for (const mode of nickModes) {
        const blob = pinnedBlob(nickPinned.blobs[mode]);
        if (blob === null) continue;
        assert.equal(nickPinned.scripts[mode], inlineScripts(blob).reduce((a, b) => b.length > a.length ? b : a), mode + ': fixture equals the pinned page object');
        assert.deepEqual(nickPinned.order[mode], scriptOrder(blob), mode + ': pinned script order');
    }
    assert.deepEqual([nickPinned.scripts.modern.length, nickPinned.scripts.legacy.length], [31304, 30416], 'pinned UTF-16 sizes');
    // Raw catalogue: every glyph list, font slot and first name with its whitespace, in source order
    const literal = (src: string, start: string, end: string, keep: number): string => {
        const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
        assert(a >= 0 && b > a, start);
        return JSON.stringify(vm.runInNewContext('(' + src.slice(a + start.length, b + keep) + ')'));
    };
    const native = readRepo('nicks/nick-generator.js');
    const catalogue = (src: string, pinned: boolean): string[] => pinned
        ? [literal(src, 'var t = ', ',\n            n = [', 0), literal(src, '            n = ', ',\n            r = function', 0), literal(src, 'const firstNames = ', '\n]', 2)]
        : [literal(src, 'const randomGlyphs = ', ';\n    const fonts = ', 0), literal(src, 'const fonts = ', ';\n    const firstNames = ', 0), literal(src, 'const firstNames = ', '];', 1)];
    const modernData = catalogue(nickPinned.scripts.modern, true);
    assert.deepEqual(catalogue(nickPinned.scripts.legacy, true), modernData, 'both pinned pages had one catalogue');
    assert.deepEqual(catalogue(native, false), modernData, 'native catalogue equals the pinned one');
    const names = JSON.parse(modernData[2]) as string[];
    assert(names.length > 1000 && names.every(s => s.includes('\t')), 'first names keep their tabs');
    // Script order of both pages (plain URLs, no ?v=), one generator body in its region, Axios only on the legacy page
    const areas: Record<NickMode, string> = { modern: 'site-nicks', legacy: 'site-nicknamechars' };
    const keys: Record<NickMode, string[]> = { modern: ['site.nicks.copy', 'site.nicks.failedToGenerateName'], legacy: ['site.nicknamechars.failedToGenerate'] };
    for (const [file, mode] of [['nicks/index.html', 'modern'], ['nicks/nicknamechars.html', 'legacy']] as const) {
        const html = readRepo(file);
        /* the pinned (old) pages carried ?v= cache keys, the pages now load plain URLs; the legacy page pins the Axios release the unversioned URL served (SEC-03) */
        const version = (list: string[]): string[] => list.map(s => s.replace(/\?v=[0-9a-f]+/, '').replace(/\/npm\/axios@[0-9.]+\//, '/npm/axios/'));
        assert(!/\.js\?v=/.test(scriptOrder(html).join('\n')), file + ': no script URL carries ?v=');
        /* the two generator onclick handlers of the pinned pages are click listeners of the generator region now */
        const moved = ['handler onclick="generateWordComboName()"', 'handler onclick="generateNameWithUrbanWord()"'];
        assert.deepEqual(nickPinned.order[mode].filter(s => moved.indexOf(s) >= 0), moved, file + ': the pinned page had both handlers');
        /* #260: the one Cloudflare Web Analytics loader is added after the pinned scripts (async, changes no page behaviour) */
        const added = 'script-src src="/lib/lm-web-analytics.js"';
        assert.equal(scriptOrder(html).filter(s => s === added).length, 1, file + ': one web analytics loader');
        assert.deepEqual(version(scriptOrder(html).filter(s => s !== added)), version(nickPinned.order[mode].filter(s => moved.indexOf(s) < 0)), file + ' script order');
        const a = html.indexOf('<!-- lm-nick-generator:start -->'), b = html.indexOf('<!-- lm-nick-generator:end -->');
        const outside = html.slice(0, a) + html.slice(b);
        assert(a > 0 && b > a && !/Zyunko|getRandomInt|firstNames/.test(outside), file + ': generator body only in its region');
        assert.equal(html.split('Zyunko').length, 2, file);
        assert.equal(/<script src="[^"]*axios[^"]*"[^>]*>/.test(html), mode === 'legacy', file + ': Axios is loaded only by the legacy page');
        if (mode === 'legacy') assert(html.indexOf('axios.min.js') < a, file + ': Axios before the generator');
        else for (const deferred of ['symbols', 'nick-ui']) assert(new RegExp('<script src="/nicks/' + deferred + '\\.js" defer>').test(html), file + ' ' + deferred);
        assert(html.includes('data-areas="' + areas[mode] + '"'), file + ' i18n area');
        const area = JSON.parse(readRepo('developers/i18n/src/' + areas[mode] + '.json')) as Record<string, { en?: string }>;
        for (const key of keys[mode]) {
            assert(native.includes("'" + key + "'"), key + ' used by the generator');
            assert(area[key]?.en, key + ' has English text in ' + areas[mode]);
        }
    }
});

interface NickOptions { status?: boolean; axios?: boolean; referrer?: string; lmT?: ((k: string) => string) | null }
interface NickRequest { url: string; reply: Deferred<unknown>; answered: boolean }
const nickTick = async (): Promise<void> => { for (let i = 0; i < 8; i++) await flush(); };
function nickEnv(mode: NickMode, src: string, opts: NickOptions = {}) {
    const input = new MiniHtml('input', { id: 'nick_generator', type: 'text' });
    const buttons = [new MiniHtml('button'), new MiniHtml('button')];
    const result = new MiniHtml('div', { id: 'nick_generator_result' });
    const body = new MiniHtml('body', {}, [input, new MiniHtml('div', { class: 'lm-nick-actions' }, buttons), result, new MiniHtml('a', { id: 'link_install_script' })]);
    if (opts.status) body.appendChild(new MiniHtml('span', { id: 'gamerName' }));
    const root = new MiniHtml('html', {}, [body]);
    let seed = 20261204, draws = 0;
    const timers: Array<{ fn: () => void; ms: number; state: string }> = [];
    const requests: NickRequest[] = [];
    const outcomes: string[] = [];
    const marks: unknown[] = [];
    const request = (url: string, signal?: AbortSignal): Promise<unknown> => {
        const reply = deferred<unknown>();
        requests.push({ url, reply, answered: false });
        signal?.addEventListener('abort', () => reply.reject(signal.reason));
        return reply.promise;
    };
    const ctx: Record<string, unknown> = {
        document: {
            currentScript: { getAttribute: (k: string): string | null => k === 'data-lm-nick-mode' ? mode : null }, referrer: opts.referrer ?? '',
            getElementById: (id: string) => root.getElementById(id), querySelector: (s: string) => miniQuery(root, s)[0] ?? null,
            querySelectorAll: (s: string) => miniQuery(root, s), createElement: (tag: string) => new MiniHtml(tag)
        },
        HTMLInputElement: miniTagClass('input'), Event: MiniDomEvent, AbortController, DOMException: (globalThis as unknown as Record<string, unknown>)['DOMException'],
        // A seeded Math.random that counts its draws
        Math: Object.assign(Object.create(Math) as Math, { random: (): number => { draws++; seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; } }),
        setTimeout: (fn: () => void, ms: number): number => timers.push({ fn, ms, state: 'pending' }),
        clearTimeout: (id: number): void => { const t = timers[id - 1]; if (t && t.state === 'pending') t.state = 'cleared'; },
        fetch: (url: string, init?: { signal?: AbortSignal }): Promise<unknown> => request(url, init?.signal),
        console: { error: (): void => undefined, log: (): void => undefined }
    };
    if (opts.axios !== false) ctx['axios'] = { get: (url: string): Promise<unknown> => request(url) };
    if (opts.lmT !== null) ctx['lmT'] = opts.lmT ?? ((k: string): string => '[' + k + ']');
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { timeout: 2000 });
    const generator = (): Record<string, unknown> => ctx['nickGenerator'] as Record<string, unknown>;
    const state = (): unknown => ({
        dom: miniSnapshot(root), draws, outcomes: [...outcomes], timers: timers.map(t => t.ms + ' ' + t.state),
        requests: requests.map(r => r.url + (r.answered ? ' answered' : '')),
        generator: [generator()['selStart'], generator()['selEnd'], generator()['maxLength'], generator()['input'] === input]
    });
    const payload = (body: unknown): unknown => mode === 'modern' ? fakeResponse(200, body) : { data: body };
    return {
        ctx, input, buttons, result, root, marks,
        draws: (): number => draws,
        mark: (): void => { marks.push(state()); },
        call: (name: string, ...args: unknown[]): void => {
            const out = (ctx[name] as (...a: unknown[]) => unknown)(...args);
            if (typeof (out as { then?: unknown } | null)?.then === 'function')
                (out as Promise<unknown>).then(() => outcomes.push(name + ' resolved'), () => outcomes.push(name + ' rejected'));
        },
        // keydown with the caret at the end, then the new value and an input event, as typing does
        type: (value: string): void => {
            input.selectionStart = input.selectionEnd = input.value.length;
            input.dispatch(new MiniEvent('keydown', input));
            input.value = value;
            input.selectionStart = input.selectionEnd = value.length;
            input.dispatch(new MiniEvent('input', input));
        },
        payload,
        word: (word: unknown): unknown => payload({ list: [{ word }] }),
        fire: (ms: number): void => { for (const t of [...timers]) if (t.ms === ms && t.state === 'pending') { t.state = 'fired'; t.fn(); } },
        tick: nickTick,
        // Answers every open request (an Error rejects it) until no new request comes
        answer: async (reply: (i: number) => unknown): Promise<void> => {
            for (let round = 0; round < 12; round++) {
                await nickTick();
                const open = requests.filter(r => !r.answered);
                if (!open.length) break;
                for (const r of open) {
                    r.answered = true;
                    const value = reply(requests.indexOf(r));
                    if (value instanceof Error) r.reply.reject(value); else r.reply.resolve(value);
                }
            }
            await nickTick();
        }
    };
}
type NickEnv = ReturnType<typeof nickEnv>;
async function compareNick(mode: NickMode, label: string, opts: NickOptions, act: (e: NickEnv) => Promise<void> | void, ignore: readonly string[] = []): Promise<[NickEnv, NickEnv]> {
    const run = async (src: string): Promise<NickEnv> => { const e = nickEnv(mode, src, opts); e.mark(); await act(e); await nickTick(); e.mark(); return e; };
    const old = await run(nickPinned.scripts[mode]), fresh = await run(readRepo('nicks/nick-generator.js'));
    const strip = (m: unknown): unknown => { const c = { ...(m as Record<string, unknown>) }; for (const k of ignore) delete c[k]; return c; };
    assert.equal(fresh.marks.length, old.marks.length, mode + ' ' + label);
    fresh.marks.forEach((m, i) => assert.deepEqual(strip(m), strip(old.marks[i]), mode + ' ' + label + ' step ' + i));
    return [old, fresh];
}

checkAsync('nickname generator rows, draws, input limits and random names behave like the pinned page scripts (seeded Math.random, fake fetch and Axios)', async () => {
    const values = ['Abc', 'hello World', 'Привет', 'Abв-Ж!', '.,!?_-', '𝓐a😀', '', 'abcdefghijklmno', 'abcdefghijklmnop', '😀abc', 'ДЁё', 'Zz9 ', 'ab'];
    for (const mode of nickModes) {
        const ign = mode === 'modern' ? ['dom'] : [];
        await compareNick(mode, 'typing', {}, e => { for (const v of values) { e.type(v); e.mark(); } }, ign);
        await compareNick(mode, 'generateNick', {}, e => { for (const v of values) { e.call('generateNick', v); e.mark(); } }, ign);
        await compareNick(mode, '15 and 16 code points', {}, e => {
            for (const v of ['abcdefghijklmno', 'abcdefghijklmnoX', '😀'.repeat(16), 'ab']) { e.type(v); e.mark(); }
        }, ign);
        await compareNick(mode, '16 emoji without a stored value', {}, e => e.type('😀'.repeat(16)), ign);
    }
    // Legacy shows every row, blank ones too; modern shows only nonempty rows and preserves unmapped chars (WEB-113)
    const modernCyr = nickEnv('modern', readRepo('nicks/nick-generator.js'));
    modernCyr.call('generateNick', 'Привет');
    await nickTick();
    assert.equal(modernCyr.draws(), 30, 'one draw for each mapped character of each of the five random rows');
    assert(modernCyr.result.children.length > 5 && modernCyr.result.children.every(p => p.children.length === 2 && p.children[0].text !== '' &&
        p.children[1].getAttribute('data-copy') === '' && p.children[1].getAttribute('data-i18n') === 'site.nicks.copy' && p.children[1].text === '[site.nicks.copy]'));
    modernCyr.call('generateNick', 'Дё!');
    await nickTick();
    assert(modernCyr.result.children.slice(-5).every(p => p.children[0].text === 'Дё!'), 'WEB-113: modern random rows preserve unmapped chars');
    const [, legacy] = await compareNick('legacy', 'Cyrillic rows', {}, e => e.call('generateNick', 'Привет'));
    assert(legacy.result.children.length > 5 && legacy.result.children.filter(p => p.text === '').length === legacy.result.children.length - 5);
    assert(legacy.result.children.every(p => p.children.length === 0));
    const [limitOld, limitNew] = await compareNick('legacy', 'pinned global n', {}, e => e.type('Abc'));
    assert.deepEqual(['n' in limitOld.ctx, 'n' in limitNew.ctx], [true, false], 'the pinned legacy page leaked a global n; nothing reads it');

    // Modern random names: fetch, four attempts, code-point limit, abort on a new request or an edit, the 8 s timer
    const failure = '[site.nicks.failedToGenerateName]';
    const modernFlows: Array<[string, (e: NickEnv) => Promise<void>]> = [
        ['urban word', async e => {
            e.call('generateNameWithUrbanWord'); e.mark();
            assert(e.buttons.every(b => b.disabled), 'buttons disabled while a name is fetched');
            await e.answer(() => e.word('Big Cat'));
        }],
        ['combo', async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i ? 'cd' : 'ab')); }],
        ['combo too long, then first names', async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i < 2 ? 'abcdefghij' : 'Zed')); }],
        ['code points, not UTF-16', async e => { e.call('generateWordComboName'); await e.answer(() => e.word('𝓐𝓑𝓒𝓓')); }],
        ['four names too long', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.word('x'.repeat(16))); }],
        ['malformed JSON', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => ({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad')) })); }],
        ['HTTP error', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => fakeResponse(503)); }],
        ['network failure', async e => { e.call('generateWordComboName'); await e.answer(() => new TypeError('offline')); }],
        ['no list', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.payload({})); }],
        ['empty list', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.payload({ list: [] })); }],
        ['word not text', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.word(5)); }],
        ['null payload', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.payload(null)); }],
        ['superseded', async e => { e.call('generateNameWithUrbanWord'); e.mark(); e.call('generateWordComboName'); e.mark(); await e.tick(); e.mark(); await e.answer(() => e.word('Ab')); }],
        ['manual edit', async e => { e.call('generateNameWithUrbanWord'); e.mark(); e.type('Q'); await e.tick(); }],
        ['8 s timer', async e => { e.call('generateNameWithUrbanWord'); e.mark(); e.fire(8000); await e.tick(); }],
        ['timer after success', async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.word('Ab')); e.fire(8000); }],
        // A new request started after the timer aborted the last one, before that one resumed: no failure text, buttons stay with the new one
        ['8 s timer, then a new request', async e => { e.call('generateNameWithUrbanWord'); e.mark(); e.fire(8000); e.call('generateWordComboName'); await e.tick(); e.mark(); await e.answer(() => e.word('Ab')); }],
        // The seeded first draw is 57: 13 code points of words give a 15-code-point combo (the limit), 14 give 16
        ['combo of exactly 15 code points', async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i ? 'ab cdef' : '𝓐𝓑𝓒𝓓𝓔𝓕𝓖')); }],
        ['combo of 16 code points, then a first name', async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i === 0 ? '𝓐𝓑𝓒𝓓𝓔𝓕𝓖' : i === 1 ? 'abcdefg' : 'Zed')); }]
    ];
    const flows: Record<string, NickEnv> = {};
    for (const [label, act] of modernFlows) flows[label] = (await compareNick('modern', label, {}, act, ['dom']))[1];
    const enabled = (e: NickEnv): boolean => e.buttons.every(b => !b.disabled);
    assert(enabled(flows['urban word']) && flows['urban word'].input.value !== '' && flows['urban word'].result.children.length > 0);
    assert.deepEqual(JSON.parse(JSON.stringify(flows['urban word'].marks.at(-1))).timers, ['8000 cleared']);
    assert.equal(flows['code points, not UTF-16'].input.value.startsWith('𝓐𝓑𝓒𝓓𝓐𝓑𝓒𝓓'), true, 'a combo of 8 code points (16 UTF-16 units) is accepted');
    for (const label of ['four names too long', 'malformed JSON', 'HTTP error', 'network failure', 'no list', '8 s timer'])
        assert(flows[label].result.text === failure && enabled(flows[label]), label);
    for (const label of ['superseded', 'manual edit']) assert(flows[label].result.text !== failure && enabled(flows[label]), label);
    assert(flows['combo of exactly 15 code points'].input.value.startsWith('𝓐𝓑𝓒𝓓𝓔𝓕𝓖abcdef57'), 'a combo of 15 code points is accepted, its whitespace removed');
    assert.equal(JSON.parse(JSON.stringify(flows['combo of 16 code points, then a first name'].marks.at(-1))).requests.length, 3, 'a combo of 16 code points falls back to a first name');

    // Legacy random names: Axios, UTF-16 length below 16, the retry order, the failure text in #gamerName
    const status = (e: NickEnv): string => e.root.getElementById('gamerName')?.text ?? '';
    const legacyFlows: Array<[string, NickOptions, (e: NickEnv) => Promise<void>]> = [
        ['urban word', { status: true }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.word('Cat')); }],
        ['combo', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i ? 'cd' : 'ab')); }],
        ['combo too long, then urban', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i < 2 ? 'abcdefghij' : 'Cat')); }],
        ['urban retried while too long', { status: true }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(i => e.word(i === 0 ? 'abcdefghijklmnop' : 'Cat')); }],
        ['UTF-16 length', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i < 2 ? '𝓐𝓑𝓒𝓓' : 'Cat')); }],
        // The seeded first draw is 57: 13 UTF-16 units of words give a 15-unit combo (accepted), 14 give 16 (an urban name)
        ['combo of 15 UTF-16 units', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i ? 'hijk lm' : 'abcdefg')); }],
        ['combo of 16 UTF-16 units', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(i => e.word(i < 2 ? (i ? 'hijklmn' : 'abcdefg') : 'Cat')); }],
        ['request failure', { status: true }, async e => { e.call('generateWordComboName'); await e.answer(() => new Error('offline')); }],
        ['no list', { status: true }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.payload({})); }],
        ['empty list', { status: true }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.payload({ list: [] })); }],
        ['word not text', { status: true }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => e.word(7)); }],
        ['untranslated failure', { status: true, lmT: (k: string) => k }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => new Error('offline')); }],
        ['no translations', { status: true, lmT: null }, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => new Error('offline')); }],
        ['no Axios', { status: true, axios: false }, async e => { e.call('generateWordComboName'); await e.tick(); }],
        ['agar.io referrer', { referrer: 'http://agar.io/' }, async () => undefined]
    ];
    const legacyRuns: Record<string, NickEnv> = {};
    for (const [label, opts, act] of legacyFlows) legacyRuns[label] = (await compareNick('legacy', label, opts, act, ['timers']))[1];
    assert.equal(legacyRuns['UTF-16 length'].marks.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(legacyRuns['UTF-16 length'].marks[1])).requests.length, 3, 'a combo of 16 UTF-16 units falls back to an urban name');
    assert.equal(status(legacyRuns['request failure']), '[site.nicknamechars.failedToGenerate]');
    assert.deepEqual(['combo of 15 UTF-16 units', 'combo of 16 UTF-16 units'].map(label => JSON.parse(JSON.stringify(legacyRuns[label].marks[1])).requests.length), [2, 3], 'legacy combo limit is below 16 UTF-16 units, whitespace removed');
    for (const label of ['untranslated failure', 'no translations', 'no Axios'])
        assert(status(legacyRuns[label]) !== '' && status(legacyRuns[label]) !== 'site.nicknamechars.failedToGenerate', label);
    assert(legacyRuns['agar.io referrer'].root.getElementById('link_install_script')?.children.length === 1);
    // The pinned legacy page has no #gamerName: its failure threw (a rejected promise); the native one returns
    const [noStatusOld, noStatusNew] = await compareNick('legacy', 'failure without #gamerName', {}, async e => { e.call('generateNameWithUrbanWord'); await e.answer(() => new Error('offline')); }, ['outcomes', 'timers']);
    const outcomes = (e: NickEnv): unknown => JSON.parse(JSON.stringify(e.marks.at(-1))).outcomes;
    assert.deepEqual([outcomes(noStatusOld), outcomes(noStatusNew)], [['generateNameWithUrbanWord rejected'], ['generateNameWithUrbanWord resolved']]);
});

/* Skin Rotator oracle: the two pinned inline scripts of skinrotator.html (fixture, checked against the Git object when present) */
interface RotatorPinned { blob: string; scripts: { main: string; year: string } }
const rotatorPinned = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/skinrotator-pinned.json'), 'utf8')) as RotatorPinned;
interface RotatorOptions { storage?: Record<string, string>; cookie?: string }
interface RotatorXhr {
    url: string; readyState: number; status: number; response: string; responseText: string;
    onreadystatechange: (() => void) | null; onload: (() => void) | null; onerror: (() => void) | null;
}
function rotatorEnv(sources: readonly string[], opts: RotatorOptions = {}) {
    const el = (tag: string, attrs: Record<string, string> = {}, ...children: MiniEl[]): MiniHtml => new MiniHtml(tag, attrs, children);
    const body = el('body', { class: 'lm-public-utility lm-rotator' },
        el('img', { class: 'img', id: 'preview', src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }),
        el('input', { style: 'width:250px', value: '500', id: 'speed', type: 'range' }),
        el('select', { id: 'ss-select-agarVersionDestinations', onchange: 'changeFunction()' }),
        el('a', { class: 'tabActive', id: 'wc', href: 'javascript:void(0);' }), el('a', { class: 'tab', id: 'tm', href: 'javascript:void(0);' }),
        el('button', { type: 'button', id: 'copy' }), el('button', { type: 'button', id: 'clear' }), el('textarea', { id: 'textarea', onclick: "sA('textarea')" }),
        el('div', { class: 'page' }), el('div', { id: 'result' }, el('a', { href: 'https://www.legendmod.ml/' })), el('div', { class: 'page' }),
        el('div', { id: 'knownIssues2' }, el('br')), el('year'));
    const root = el('html', {}, el('head'), body);
    const xhrs: RotatorXhr[] = [], log: string[] = [], errors: string[] = [], cookies: string[] = [], observers: Array<() => void> = [], marks: unknown[] = [];
    const timers: Array<{ fn: () => void; ms: number; repeat: boolean; state: string }> = [];
    const store = new Map(Object.entries(opts.storage ?? {}));
    let language: Record<string, string> = {};
    const guard = (what: string, fn: () => void): void => { try { fn(); } catch (error) { errors.push(what + ': ' + String(error)); } };
    class Xhr implements RotatorXhr {
        static DONE = 4;
        url = ''; readyState = 0; status = 0; response = ''; responseText = '';
        onreadystatechange: (() => void) | null = null; onload: (() => void) | null = null; onerror: (() => void) | null = null;
        constructor() { xhrs.push(this); }
        open(method: string, url: string): void { this.url = url; this.readyState = 1; log.push(method + ' ' + url); }
        setRequestHeader(k: string, v: string): void { log.push('header ' + k + ': ' + v); }
        send(): void { log.push('send ' + this.url); }
    }
    const timer = (repeat: boolean) => (fn: () => void, ms: number): number => timers.push({ fn, ms: Number(ms), repeat, state: 'pending' });
    const clear = (id?: number): void => { const t = id === undefined ? undefined : timers[id - 1]; if (t && t.state === 'pending') t.state = 'cleared'; };
    const ctx: Record<string, unknown> = {
        document: {
            get cookie(): string { return opts.cookie ?? ''; },
            set cookie(v: string) { cookies.push(v); },
            body, readyState: 'complete', addEventListener: (): void => undefined,
            getElementById: (id: unknown) => root.getElementById(String(id)),
            getElementsByClassName: (name: string) => root.querySelectorAll('.' + name),
            getElementsByTagName: (tag: string) => root.querySelectorAll(tag),
            querySelector: (s: string) => miniQuery(root, s)[0] ?? null,
            createElement: (tag: string) => new MiniHtml(tag),
            execCommand: (command: string): boolean => { log.push('execCommand ' + command); return true; }
        },
        XMLHttpRequest: Xhr, Storage: class {}, Date: class extends Date { constructor() { super(1_750_000_000_000); } },
        HTMLElement: miniTagClass(''), HTMLImageElement: miniTagClass('img'), HTMLInputElement: miniTagClass('input'),
        HTMLTextAreaElement: miniTagClass('textarea'), HTMLSelectElement: miniTagClass('select'),
        Option: function (text: unknown): MiniHtml { const o = new MiniHtml('option'); o.text = String(text); return o; },
        localStorage: { getItem: (k: string): string | null => store.get(k) ?? null, setItem: (k: string, v: unknown): void => { store.set(k, String(v)); } },
        setTimeout: timer(false), setInterval: timer(true), clearTimeout: clear, clearInterval: clear,
        MutationObserver: class { constructor(fn: () => void) { observers.push(fn); } observe(): void { /* the steps call the observers */ } },
        lmT: (k: string): string => language[k] ?? k,
        console: { log: (...args: unknown[]): void => { log.push('console ' + args.join(' ')); } }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    // One step: inline handlers run in the page context; the mutation observers see the step's changes
    const step = (fn: () => void): void => {
        MiniHtml.inline = (code: string): void => guard('inline ' + code, () => vm.runInContext(code, ctx));
        guard('step', fn);
        for (const o of observers) o();
    };
    for (const src of sources) step(() => vm.runInContext(src, ctx, { timeout: 5000 }));
    const state = (): unknown => ({
        dom: miniSnapshot(root), store: [...store], cookies: [...cookies], log: [...log],
        timers: timers.map(t => t.ms + (t.repeat ? ' every ' : ' once ') + t.state),
        versions: JSON.stringify(ctx['agarversionDestinations']), started: ctx['started'], url: ctx['urlVersion']
    });
    return {
        root, errors, marks,
        global: (name: string): string => JSON.stringify(ctx[name]),
        el: (id: string | number): MiniHtml => { const n = root.getElementById(String(id)); assert(n instanceof MiniHtml, String(id)); return n; },
        mark: (): void => { marks.push(state()); },
        // An answer to the last request of that URL; status 0 is a network error
        reply: (url: string, status: number, text: string): void => {
            const x = [...xhrs].reverse().find(r => r.url === url);
            assert(x, 'request ' + url);
            step(() => {
                x.readyState = 4; x.status = status; x.response = x.responseText = text;
                guard('readystatechange ' + url, () => x.onreadystatechange?.call(x));
                guard((status ? 'load ' : 'error ') + url, () => (status ? x.onload : x.onerror)?.call(x));
            });
        },
        fire: (ms: number): void => step(() => {
            for (const t of [...timers]) if (t.ms === ms && t.state === 'pending') { if (!t.repeat) t.state = 'fired'; guard('timer ' + ms, t.fn); }
        }),
        click: (n: MiniEl): void => step(() => { assert(n instanceof MiniHtml); n.click(); }),
        inline: (code: string): void => step(() => vm.runInContext(code, ctx)),
        key: (n: MiniEl, key: string): void => step(() => n.dispatch(new MiniEvent('keydown', n, { key }))),
        input: (n: MiniHtml, value: string): void => step(() => { n.value = value; n.dispatch(new MiniEvent('input', n)); }),
        language: (table: Record<string, string>): void => { language = table; }
    };
}
type RotatorEnv = ReturnType<typeof rotatorEnv>;
function compareRotator(label: string, opts: RotatorOptions, steps: (e: RotatorEnv) => void): [RotatorEnv, RotatorEnv] {
    // lm-public-utilities.js (deferred on the page) adds keyboard activation of the catalogue tiles; the page
    // now loads snez-api.js and agar-versions.js (the version lists) before its controller
    const run = (shared: string[], main: string, year: string): RotatorEnv => {
        const e = rotatorEnv([...shared, main, year, readRepo('lib/lm-public-utilities.js')], opts);
        e.mark(); steps(e); e.mark();
        return e;
    };
    const old = run([], rotatorPinned.scripts.main, rotatorPinned.scripts.year);
    const fresh = run([readRepo('LMexpress/modules/server/snez-api.js'), readRepo('LMexpress/modules/server/agar-versions.js')],
        readRepo('skins/skinrotator-page.js'), readRepo('skins/skinrotator-year.js'));
    assert.equal(fresh.marks.length, old.marks.length, label);
    return [old, fresh];
}

check('version lists (agar-versions.js): a request that never answers ends at its deadline as unanswered, so the merge runs', () => {
    type FakeXhr = { url: string; timeout: number; status: number; ontimeout: (() => void) | null };
    const xhrs: FakeXhr[] = [];
    const ctx = vm.createContext({
        XMLHttpRequest: class { url = ''; timeout = 0; status = 0; ontimeout: (() => void) | null = null;
            constructor() { xhrs.push(this); } open(_m: string, u: string): void { this.url = u; } setRequestHeader(): void { /* none read */ } send(): void { /* never answers */ } }
    }) as vm.Context & { window: unknown; LM: { server: { requestVersionLists(u: string, s: (r: unknown, st: number) => void, p: (l: unknown) => void): void } } };
    ctx.window = ctx;
    vm.runInContext(readRepo('LMexpress/modules/server/snez-api.js'), ctx);
    vm.runInContext(readRepo('LMexpress/modules/server/agar-versions.js'), ctx);
    const got: string[] = [];
    ctx.LM.server.requestVersionLists('versions.json', (r, st) => { got.push('server ' + String(r) + ' ' + st); }, (l) => { got.push('repo ' + String(l)); });
    assert.deepEqual(xhrs.map(x => x.timeout > 0 && typeof x.ontimeout === 'function'), [true, true], 'both requests have a deadline');
    xhrs.forEach(x => x.ontimeout && x.ontimeout());
    assert.deepEqual(got, ['server null 0', 'repo null'], 'both lists answered as missing');
});
check('Skin Rotator page behaves like the pinned skinrotator.html scripts (fake XHR, timers, storage, clipboard, Date and keyboard)', () => {
    const blob = pinnedBlob(rotatorPinned.blob);
    if (blob !== null) assert.deepEqual([rotatorPinned.scripts.main, rotatorPinned.scripts.year], inlineScripts(blob), 'fixture equals the pinned page object');
    assert.deepEqual([rotatorPinned.scripts.main.length, rotatorPinned.scripts.year.length], [19736, 169], 'pinned UTF-16 sizes');
    const server = 'https://api.legendmod.ml/lm-settings', repo = 'agario/live/versions.json';
    const config = (v: string): string => 'https://configs-web.agario.miniclippt.com/live/' + v + '/GameConfiguration.json';
    // Equippable skins by name (one uses spine, one has characters the name filter drops) and the old bracket-index shape
    const skins = (count: number): string => JSON.stringify({ gameConfig: {
        'Gameplay - Equippable Skins': Array.from({ length: count }, (_, i) => ({ productId: i === 3 ? 'skin_A b<c>d' : 'skin_rot_' + i, image: 'rot/' + i + (i === 7 ? '_uses_spine' : '') + '.png' })),
        'Gameplay - Free Skins': [{ id: 'free_1', image: 'free1.png' }]
    } });
    const brackets = '[0]'.repeat(25) + JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(n => ({ productId: 'skin_' + n, image: n + '.png' }))) + '[{"id":"f","image":"f.png"}]';
    const errorsOf = (pair: [RotatorEnv, RotatorEnv]): string[][] => pair.map(e => e.errors);

    const main = compareRotator('versions, catalogue, selections, exports, pagination, keyboard and version change', { cookie: 'a=1; lm=2' }, e => {
        const tile = (i: number): MiniHtml => e.el('div' + i);
        const code = (): string => e.el('textarea').value;
        e.reply(server, 200, JSON.stringify({ a: 'v15/3032/', b: 'v16/100/', c: 'bad', d: 'v15/3032/', e: 5 })); e.mark();
        e.reply(repo, 200, JSON.stringify(['v14/1/', 'v16/100/', 'v16/99/', 7])); e.mark();
        assert.equal(e.global('agarversionDestinations'), JSON.stringify({ 0: 'v14/1/', 1: 'v15/3032/', 2: 'v16/99/', 3: 'v16/100/' }), 'merged, deduplicated and sorted versions');
        e.reply(config('v16/100'), 200, skins(130)); e.mark();
        e.click(tile(128)); e.mark();
        assert(code().startsWith('var version="v16/100";var skin="rot_') && !code().includes('var skins=['), 'one skin');
        e.click(tile(127)); e.click(tile(126)); e.mark();
        assert(code().includes('var skins=[') && e.el('speed').style['display'] === 'block', 'many skins');
        for (let i = 0; i < 4; i++) e.fire(500);
        e.mark();
        e.input(e.el('speed'), '200'); e.fire(200); e.fire(200); e.mark();
        e.click(e.el('tm')); e.mark();
        assert(code().startsWith('// ==UserScript=='), 'userscript export');
        e.language({ 'site.skinrotator.codeOutdated': 'Old "code"\\ \nupdate', 'site.skinrotator.destination': 'Ziel' });
        e.click(e.el('wc')); e.mark();
        assert(code().startsWith('var version=') && /var errorMsg="Old/.test(code()), 'console export in the chosen language');
        e.click(e.el('copy')); e.fire(500); e.mark();
        e.click(e.el('textarea')); e.mark();
        e.click(e.root.querySelectorAll('.page')[0].querySelectorAll('a.pagenum')[0]); e.mark();
        e.click(e.root.querySelectorAll('.page')[1].querySelectorAll('a.pagenum')[0]); e.mark();
        e.key(tile(120), 'Enter'); e.key(tile(119), ' '); e.key(tile(118), 'a'); e.mark();
        assert.deepEqual([120, 119, 118].map(i => tile(i).getAttribute('aria-pressed')), ['true', 'true', 'false'], 'keyboard activation');
        e.click(tile(128)); e.mark();
        const onErrAttr = e.el(125).getAttribute('onerror');
        if (onErrAttr) { e.inline(onErrAttr); e.fire(10); }
        else { (e.el(125) as unknown as { dispatchEvent: (ev: { type: string }) => void }).dispatchEvent({ type: 'error' }); }
        e.mark();
        e.click(e.el('clear')); e.mark();
        assert.equal(code(), '', 'no selected skin');
        e.el('ss-select-agarVersionDestinations').selectedIndex = 0;
        e.inline(e.el('ss-select-agarVersionDestinations').getAttribute('onchange') ?? ''); e.mark();
        e.reply(config('v14/1'), 200, brackets); e.mark();
        e.fire(5000); e.mark();
    });
    assert.deepEqual(errorsOf(main), [[], []]);

    const saved = compareRotator('saved selection, server failure and the repository list', { storage: { ss: '5,6', speed: '250', si: 'x', sa: 'y' } }, e => {
        e.reply(server, 0, ''); e.reply(repo, 200, JSON.stringify(['v16/100/'])); e.mark();
        e.reply(config('v16/100'), 200, skins(20)); e.mark();
        e.fire(250); e.fire(250); e.mark();
        e.click(e.el('tm')); e.mark();
    });
    assert.deepEqual(errorsOf(saved), [[], []]);
    assert.equal(saved[1].el('speed').value, '250', 'saved speed restored');
    assert.deepEqual(errorsOf(compareRotator('malformed version lists, then the 5 s fallback', {}, e => {
        e.reply(server, 200, 'not json'); e.reply(repo, 200, '{"v":"v16/1/"}'); e.mark();
        e.fire(5000); e.mark();
        e.reply(config('v15/3032'), 200, skins(12)); e.mark();
    })), [[], []]);
    assert.deepEqual(errorsOf(compareRotator('no answers before the 5 s fallback, late answers ignored', {}, e => {
        e.fire(5000); e.mark();
        e.reply(server, 200, '{"a":"v16/1/"}'); e.reply(repo, 200, '["v16/2/"]'); e.mark();
    })), [[], []]);
    assert.deepEqual(errorsOf(compareRotator('repository list only: the 5 s timer merges it', {}, e => {
        e.reply(repo, 200, '["v16/2/","v16/1/","v16/2/"]'); e.mark();
        e.fire(5000); e.mark();
        e.reply(server, 200, '{"a":"v17/1/"}'); e.mark();
    })), [[], []]);
    // Malformed configuration: the pinned page threw and kept the page; the native one returns before any change
    const malformed = compareRotator('malformed configuration payloads keep the page', {}, e => {
        e.reply(repo, 200, '["v16/1/"]'); e.reply(server, 404, ''); e.mark();
        e.reply(config('v16/1'), 200, 'not json'); e.mark();
        e.reply(config('v16/1'), 200, JSON.stringify({ gameConfig: { 'Gameplay - Equippable Skins': [{ x: 1 }], 'Gameplay - Free Skins': [] } })); e.mark();
        e.reply(config('v16/1'), 200, brackets); e.mark();
    });
    assert.equal(malformed[0].errors.filter(x => x.startsWith('readystatechange')).length, 2, 'the pinned page threw on both payloads');
    assert.deepEqual(malformed[1].errors, []);
});

check('home manifest and embed preserve existing startup contract', () => {
    const read = (name: string): string => fs.readFileSync(path.join(redirectRoot, 'lib/home/lm-home-' + name + '.js'), 'utf8');
    for (const hostname of ['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io', 'localhost']) {
        const appended: Array<{ rel: string; href: string }> = [];
        const doc = {
            createElement: () => ({ rel: '', href: '' }),
            head: { appendChild: (node: { rel: string; href: string }) => appended.push(node) }
        };
        vm.runInNewContext(read('manifest'), { location: { hostname }, document: doc });
        assert.equal(appended.length, hostname.includes('legendmod.ml') ? 1 : 0);
        if (appended.length) assert.deepEqual(appended[0], { rel: 'manifest', href: '/manifest.json' });
    }
    for (const search of ['', '?type=embed', '?TYPE=EMBED', '?x=type=embed', '?type=full']) {
        const sent: unknown[][] = [];
        vm.runInNewContext(read('embed'), {
            document: { location: { search } },
            window: { parent: { postMessage: (...args: unknown[]) => sent.push(args) } }
        });
        assert.deepEqual(sent, /type=embed/i.test(search) ? [['resize', '*']] : []);
    }
});

check('home analytics compatibility never overwrites existing owners', () => {
    const js = fs.readFileSync(path.join(redirectRoot, 'lib/home/lm-home-analytics-compat.js'), 'utf8');
    const original = (): number => 42;
    const win: { ga?: () => unknown; gtag?: () => unknown } = { ga: original };
    vm.runInNewContext(js, { window: win });
    assert.equal(win.ga, original);
    assert.equal(typeof win.gtag, 'function');
    assert.equal(win.gtag?.(), undefined);
    const stub = win.gtag;
    vm.runInNewContext(js, { window: win });
    assert.equal(win.gtag, stub);
});

check('homepage retains all ten generated regions in original order', () => {
    const html = fs.readFileSync(path.join(redirectRoot, 'index.html'), 'utf8');
    const names = ['manifest', 'embed', 'theme-body', 'presentation', 'motion', 'replay',
        'analytics-compat', 'navigation', 'status', 'referral'];
    const normalize = (text: string): string => text.replace(/\r\n/g, '\n').trim();
    let previousEnd = -1;
    for (const name of names) {
        const start = '<!-- lm-home-' + name + ':start -->';
        const end = '<!-- lm-home-' + name + ':end -->';
        const a = html.indexOf(start), b = html.indexOf(end);
        assert(a > previousEnd && b > a, name);
        assert.equal(html.lastIndexOf(start), a, name);
        assert.equal(html.lastIndexOf(end), b, name);
        const block = html.slice(a + start.length, b).trim();
        assert(block.startsWith('<script>') && block.endsWith('</script>'), name);
        const artifact = 'lib/home/lm-home-' + name + '.js';
        const js = fs.readFileSync(path.join(redirectRoot, artifact), 'utf8');
        assert.equal(normalize(block.slice(8, -9)), normalize(js), name);
        assert(js.startsWith('// GENERATED by developers/tools/build-typescript.js from ' +
            artifact.replace(/\.js$/, '.ts') + '\n'), name);
        assert.doesNotThrow(() => new vm.Script(js, { filename: artifact }));
        previousEnd = b + end.length;
    }
    function before(needle: string, region: string): void {
        const dep = html.indexOf(needle);
        const consumer = html.indexOf('<!-- lm-home-' + region + ':start -->');
        assert(dep >= 0 && dep < consumer, needle + ' before ' + region);
    }
    before('/lib/lm-public-site.js', 'theme-body');
    before('/lib/lm-public-media.js', 'replay');
    before('/lib/lm-server-status.js', 'status');
});

check('Legend Mod for Delta reports a player from the inputs of Delta\'s real menu (lm-ws presence)', () => {
    const src = readRepo('LMexpress/addons/LmAddonForDelta.user.js');
    const start = src.indexOf('// lm-delta-presence:start'), end = src.indexOf('// lm-delta-presence:end');
    assert(start >= 0 && end > start, 'the presence builder is marked');
    assert.match(src, /\/\/ @version\s+1\.10\.9\n/);
    assert.match(src, /\/\/ @updateURL\s+https:\/\/jimboy3100\.github\.io\/LMexpress\/addons\/LmAddonForDelta\.user\.js\n\/\/ @downloadURL\s+https:\/\/jimboy3100\.github\.io\/LMexpress\/addons\/LmAddonForDelta\.user\.js\n/);
    // the monitor's DELTA badge marks a Delta player: the nick goes without a " (DM)" suffix
    assert(!src.includes('" (DM)"'), 'no (DM) suffix on the nick');
    // the address bar keeps a private server's full address (no "live-arena-wss://….agar.io")
    assert.match(src, /const sip = t\.indexOf\("\."\) >= 0 \? t : "live-arena-" \+ t \+ "\.agar\.io";/, 'syncAdres keeps a full address');
    assert(!src.includes('"?sip=live-arena-" + t'), 'syncAdres does not wrap every address in live-arena-…agar.io');
    // the timer reports through the builder, guarded, with the Delta feature bit
    assert.match(src, /lmDeltaPresence\(document, win\.app, win\.LM_MASTER\.myCountryCode, win\.ServerSelectorModel\)/);
    // Delta 8.8 has no <select name="region">: boot (presence socket, search window, Backspace) waits only for
    // the server address field, and no code reads the region or mode selects directly any more
    assert.match(src, /if \(document\.querySelector\('input\[name="serverToken"\]'\)\) \{/, 'boot waits only for the server address field');
    assert(!/querySelector\('select\[name="(region|gamemode)"\]'\)/.test(src), 'the region and mode come from lmDeltaRegion and lmDeltaMode');
    assert.match(src, /features: 32/);
    // Delta has no input[name="nickA"] / input[name="clantag"] (and lists the latter as a mod selector)
    assert(!/querySelector(All)?\([^)]*name="(clantag|nickA)"/.test(src), 'no query by the old input names');
    interface FakeEl { tagName: string; name: string; value: string; getAttribute(n: string): string | null }
    const el = (tagName: string, name: string, value: string, placeholder: string | null = null): FakeEl =>
        ({ tagName, name, value, getAttribute: (n: string) => (n === 'placeholder' ? placeholder : null) });
    // ui/profileSelector.tsx names the tag and both nick inputs with its long notice text; Menu.tsx: serverToken
    const notice = 'STOP NOW!!! NOTICE — Delt.io client. Read this before continuing.';
    // selects: the region and mode selects of older Delta menus; Delta 8.8 has neither
    const menu = (token: string, nick = 'Jimbo', selects = true): unknown => {
        const all = [
            el('INPUT', notice, 'LM', 'Tag'), el('INPUT', notice, nick, 'Nіck'), el('INPUT', notice, 'TabB', 'Nіck'),
            el('INPUT', 'skinA', ''), ...(selects ? [el('SELECT', 'region', 'EU-London'), el('SELECT', 'gamemode', ':ffa')] : []),
            el('INPUT', 'serverToken', token, 'Server address'), el('INPUT', '', '', 'Player, Tag, or Token...')
        ];
        const banned = (): never => { throw new Error('read by name and tag only'); };
        return {
            getElementsByTagName: (t: string) => all.filter(e => e.tagName === t.toUpperCase()),
            getElementsByName: (n: string) => all.filter(e => e.name === n),
            querySelector: banned, querySelectorAll: banned
        };
    };
    const ctx = vm.createContext({});
    vm.runInContext(src.slice(start, end), ctx);
    const build = vm.runInContext('lmDeltaPresence', ctx) as (doc: unknown, app: unknown, country: unknown, selector?: unknown) => unknown;
    const report = (doc: unknown, app: unknown, country: unknown, selector?: unknown): unknown => JSON.parse(JSON.stringify(build(doc, app, country, selector)) ?? 'null');
    const ws = 'wss://live-arena-3qvqyb5.agar.io:443';
    const server = 'live-arena-3qvqyb5.agar.io&?r=EU-London&?m=:ffa';
    // in a game: the nick of the active tab, playing, the token of the game socket
    assert.deepEqual(report(menu('3qvqyb5'), { server: { connected: true, ws, gameMode: ':party' }, unitManager: { activeUnit: { nick: 'InGame', cells: [{}, {}] } } }, 'gr'),
        { nickname: 'InGame', server, tagPlain: 'LM', isPlaying: true, country: 'GR' });
    // in the menu (dead): the menu nick; the server from ws even when the input shows a party code
    assert.deepEqual(report(menu('ABC123'), { server: { connected: true, ws: ws + '?web-arenas-live-v25-0.agario.miniclippt.com/0/0' }, unitManager: { activeUnit: { cells: [] } } }, 'de'),
        { nickname: 'Jimbo', server, tagPlain: 'LM', isPlaying: false, country: 'DE' });
    // no app global: the token input; an unknown country does not throw
    assert.deepEqual(report(menu('3qvqyb5', ''), undefined, undefined),
        { nickname: 'Unnamed', server, tagPlain: 'LM', isPlaying: false, country: 'UN' });
    // no server: nothing is reported
    assert.equal(report(menu(''), { server: { connected: false, ws: '' } }, 'gr'), null);
    assert.equal(report(menu(''), undefined, 'gr'), null);
    assert.equal(report(menu('3qvqyb5'), { server: { connected: false, ws: '' } }, 'gr'), null);
    // Delta 8.8: no selects; the region from the global ServerSelectorModel, the mode from the numeric gameMode
    const selector = { roomRegion: 'EU-London' };
    assert.deepEqual(report(menu('3qvqyb5', 'Jimbo', false), { server: { connected: true, ws, gameMode: 1 } }, 'gr', selector),
        { nickname: 'Jimbo', server, tagPlain: 'LM', isPlaying: false, country: 'GR' });
    assert.equal((report(menu('3qvqyb5', 'Jimbo', false), { server: { connected: true, ws, gameMode: 6 } }, 'gr', selector) as { server: string }).server,
        'live-arena-3qvqyb5.agar.io&?r=EU-London&?m=:battleroyale');
    // nothing known about region or mode: still reported, with both empty
    assert.equal((report(menu('3qvqyb5', 'Jimbo', false), { server: { connected: true, ws } }, 'gr') as { server: string }).server,
        'live-arena-3qvqyb5.agar.io&?r=&?m=');
});

check('Legend Mod for Delta rebuilds its search window after a Preact re-render', () => {
    // Delta (Preact) re-renders the menu and drops our #lm-over-root; the window must be rebuilt live
    // and the Backspace handler must not throw on the missing nodes. Reads the built .js (types erased).
    const js = readRepo('LMexpress/addons/LmAddonForDelta.user.js');
    // injectHUD is idempotent: it early-returns when the window already exists.
    assert.match(js, /function injectHUD\(\)\s*\{\s*if \(document\.getElementById\('lm-over-root'\)\)\s*return;/,
        'injectHUD early-returns when #lm-over-root exists');
    // The HUD IIFE exposes the builder so the cloud buttons' body observer/poll (a different closure) can reuse it.
    assert.match(js, /win\.injectHUD = injectHUD;/, 'injectHUD is exposed on win for reuse');
    // Delta rewrites the whole document at start-up (document.write): injectHUD must not touch a missing body,
    // and the builder is exposed only after boot found Delta's menu (1.9 threw "reading 'insertAdjacentHTML'").
    assert.match(js, /if \(document\.getElementById\('lm-over-root'\)\)\s*return;\s*(\/\*[\s\S]*?\*\/\s*)?if \(!document\.body \|\| !document\.head\)\s*return;/,
        'injectHUD returns while Delta has no body or head');
    const bootAt = js.indexOf('clearInterval(boot);'), exposeAt = js.indexOf('win.injectHUD = injectHUD;');
    assert(bootAt > 0 && exposeAt > bootAt && js.indexOf('injectHUD();', bootAt) < exposeAt,
        'injectHUD is exposed only inside boot, after its first injection');
    assert.equal((js.match(/win\.injectHUD = injectHUD;/g) || []).length, 1, 'injectHUD is exposed once');
    // A rebuild reuses the stylesheets that survived instead of adding them again.
    assert.match(js, /getElementById\('lm-hud-flags-css'\)/, 'the flags stylesheet is added once');
    assert.match(js, /if \(!styleEl\.parentNode\)\s*document\.head\.appendChild\(styleEl\);/, 'the HUD style is added once');
    // One re-inject helper, guarded on the live DOM, wired into the EXISTING observer + poll (no new loop).
    assert.match(js, /function reinjectHudIfMissing\(\)\s*\{\s*if \(typeof win\.injectHUD === 'function' && !document\.getElementById\('lm-over-root'\)\)\s*win\.injectHUD\(\);/,
        'reinjectHudIfMissing rebuilds only when the window is gone');
    assert.equal((js.match(/reinjectHudIfMissing\(\)/g) || []).length, 3,
        'one definition plus exactly the two existing mechanisms (body observer + settings poll)');
    // #258: the same helper keeps the Companion entry (no loop of its own), only after boot exposed the window builder
    assert.match(js, /function reinjectHudIfMissing\(\)\s*\{[^}]*if \(typeof win\.injectHUD === 'function' && win\.LM_Companion\)\s*win\.LM_Companion\.ensure\(\);\s*\}/,
        'reinjectHudIfMissing also keeps the Companion entry');
    assert.match(js, /settingsObserver = new MutationObserver[\s\S]{0,200}?reinjectHudIfMissing\(\);\s*injectSettingsButtons\(\);/,
        'the cloud-button body observer re-injects the window');
    assert.match(js, /settingsPoll = setInterval\(\(\) => \{\s*reinjectHudIfMissing\(\);/,
        'the cloud-button poll re-injects the window');
    // The search hotkey (Backspace by default, #272) opens the window through openSearch (shared with the Companion's Team tab, #258), which
    // rebuilds the window when missing and null-guards every lookup (no crash on null).
    assert.match(js, /LDA_SEARCH_DEF = 'BACK_SPACE';[\s\S]{0,400}c === 8 \? 'BACK_SPACE'/, 'Backspace is the default search key');
    const back = js.slice(js.indexOf('if (ldaChoosing) {'));
    assert(back.length > 0, 'the search keydown handler exists');
    assert.match(back.slice(0, back.indexOf('});')), /e\.preventDefault\(\);\s*openSearch\(\);/, 'search key opens the search window');
    const opener = js.slice(js.indexOf('function openSearch()'));
    const handler = opener.slice(0, opener.indexOf('function hideUI()'));
    assert(handler.length > 0, 'openSearch exists');
    assert.match(handler, /if \(!document\.getElementById\('lm-shade'\) \|\| !document\.getElementById\('lm-main-win'\) \|\| !document\.getElementById\('lm-search-in'\)\)\s*injectHUD\(\);/,
        'Backspace rebuilds the window before opening when any node is missing');
    assert.match(handler, /const shade = document\.getElementById\('lm-shade'\);[\s\S]*?if \(shade\)\s*shade\.style\.display = 'block';/,
        'Backspace guards the shade node');
    assert.match(handler, /const input = document\.getElementById\('lm-search-in'\);[\s\S]*?if \(input\)\s*input\.focus\(\);/,
        'Backspace guards the input node');
    assert.equal((js.match(/win\.LM_OpenSearch = openSearch;/g) || []).length, 1, 'the search window opener is exposed once, in boot');
    // Search still talks to lm-server unchanged: the SEARCH path sends { type: "search" } over LM_MASTER's socket.
    assert.match(js, /win\.LM_MASTER\.socket\.send\(JSON\.stringify\(\{ type: "search", data: "" \}\)\)/,
        'the search request to lm-server is unchanged');
    // The webhook guide is an overlay the "?" button opens and "Got it!" closes: its element carries the
    // class of its hidden-by-default style (it had another class and so always showed under the results).
    const panelClass = /<div id="lm-h-panel" class="([\w-]+)">/.exec(js);
    assert(panelClass, 'the webhook guide element is found');
    const panelRule = js.split('\n').find(line => line.trim().startsWith('.' + panelClass[1] + ' {'));
    assert(panelRule && panelRule.includes('display: none;'), 'the webhook guide starts hidden');
});

checkAsync('Legend Mod for Delta: the Legend Companion on synthetic Delta APIs and a fake document (#258 LDA-01..06)', async () => {
    const js = readRepo('LMexpress/addons/LmAddonForDelta.user.js');
    const start = js.indexOf('// lm-delta-companion:start'), end = js.indexOf('// lm-delta-companion:end');
    assert(start > 0 && end > start, 'the Companion is marked');
    const region = js.slice(start, end);
    // one self-contained userscript: no @require, no new grant or connect; the Companion opens no socket, sends
    // nothing (Delta's chat socket gets nothing new), asks for no microphone and never writes Delta's settings
    const header = js.slice(0, js.indexOf('// ==/UserScript=='));
    assert(!/@require/.test(header), 'no @require');
    assert.deepEqual(header.match(/@(connect|grant)\s+\S+/g), ['@grant        GM_xmlhttpRequest', '@grant        unsafeWindow',
        '@connect      api.legendmod.ml', '@connect      discord.com', '@connect      discordapp.com', '@connect      ipapi.co']);
    assert(!/WebSocket|\.send\(|getUserMedia|mediaDevices|RTCPeerConnection/.test(region), 'no socket, no send, no media in the Companion');
    assert(!/getUserMedia|RTCPeerConnection/.test(js), 'no media capture anywhere in the add-on');
    assert(!/animatedSkins\s*=|\.value\s*=\s*true/.test(region), 'the animated skins preference is only read');
    const sampleFn = region.slice(region.indexOf('function sample()'), region.indexOf('function begin('));
    assert(sampleFn.length > 0 && !/doc\.|render\(|refresh\(/.test(sampleFn), 'the sampler writes no DOM');
    assert.match(js, /\(function \(\) \{\s*'use strict';\s*if \(win\.LM_Companion\)\s*return;/, 'a second copy of the add-on keeps the first Companion');

    type FE = ReturnType<typeof fakedom.makeEl>;
    type Fn = (...a: unknown[]) => void;
    const emitter = (): { on(ev: string, fn: Fn): void; removeListener(ev: string, fn: Fn): void; emit(ev: string, ...a: unknown[]): void; count(): number } => {
        const ls = new Map<string, Fn[]>();
        return {
            on(ev, fn) { ls.set(ev, (ls.get(ev) || []).concat(fn)); },
            removeListener(ev, fn) { ls.set(ev, (ls.get(ev) || []).filter(f => f !== fn)); },
            emit(ev, ...a) { for (const f of (ls.get(ev) || []).slice()) f(...a); },
            count() { let n = 0; ls.forEach(v => { n += v.length; }); return n; }
        };
    };
    const ctx = vm.createContext({ URL, btoa: (s: string) => Buffer.from(s, 'binary').toString('base64') });
    vm.runInContext(region, ctx);
    const L = vm.runInContext('({ ldaCreateCompanion, ldaHistoryLoad, ldaHistoryEntry, ldaHistoryExport, ldaVideoCheck, ldaApplySkin, ldaTrophyDescriptor, ldaNegotiate, ldaReadManifest, ldaReadDay, ldaServerKey, ldaStatsEmpty, ldaStatsRecord, ldaSessionEmpty, ldaSessionAdd, ldaSessionText, ldaDur })', ctx) as {
        ldaCreateCompanion(env: unknown): { ensure(): void; open(t?: string): void; close(): void; isOpen(): boolean; play(): void; stop(): void; observer: { connection(): string; available(): boolean } };
        ldaHistoryLoad(raw: string | null): Array<Record<string, unknown>>;
        ldaHistoryEntry(raw: unknown): Record<string, unknown> | null;
        ldaHistoryExport(s: unknown, now: number): string;
        ldaVideoCheck(u: string): string;
        ldaApplySkin(env: unknown, which: string, url: string): string;
        ldaTrophyDescriptor(): { adapterId: string; contractMajor: number; capabilities: unknown[]; unavailable: Array<{ id: string; reason: string }> };
        ldaNegotiate(required: string[], d: unknown, sdk: unknown, mode: string): Array<{ id: string; reason: string }>;
        ldaReadManifest(m: unknown, now: number): { date: string; revision: number; summary: string } | null;
        ldaReadDay(raw: unknown, date: string, rev: number, summary: string): { title: string; capabilities: string[]; trials: unknown[] };
        ldaServerKey(v: unknown): string;
        ldaStatsEmpty(): { lives: Array<Record<string, unknown>>; records: Record<string, { peak: number; ms: number; rank: number }>; weeks: Record<string, { lives: number; deaths: number; ms: number }> };
        ldaStatsRecord(st: unknown, l: unknown): Record<string, unknown>;
        ldaSessionEmpty(): unknown;
        ldaSessionAdd(a: unknown, l: unknown): void;
        ldaSessionText(a: unknown): string;
        ldaDur(ms: number): string;
    };
    const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

    /* ---- LDA-05 history: old entries load unchanged, bounded with favourites, no tag or nick exported ---- */
    const old = Array.from({ length: 12 }, (_, i) => ({ nick: 'N' + i, tag: 'SECRET', server: 'tok' + i, region: 'EU-London', mode: ':ffa', time: '12/1/2026, 10:0' + (i % 10) + ':00 PM' }));
    const favs = [{ nick: 'F', tag: 'SECRET', server: 'fav1', region: 'US-Atlanta', mode: ':teams', fav: true, note: 'clan night' }];
    const loaded = L.ldaHistoryLoad(JSON.stringify([old[0], 7, null, { server: '' }, ...favs, ...old.slice(1)]));
    assert.equal(loaded.length, 11, 'ten sessions plus the favourite; malformed rows dropped');
    assert.deepEqual(plain(loaded[0]), old[0], 'an old entry loads unchanged (history[0] is still the last played server)');
    assert.equal(loaded[1]!['note'], 'clan night');
    assert.equal(L.ldaHistoryLoad('{corrupt').length, 0);
    const reopened = L.ldaHistoryEntry({ server: 'x', confirmedAt: 10, lastConfirmedAt: 50, openAt: 20 })!;
    assert.equal(reopened['endedAt'], 50, 'a connection open at a reload ends at its last confirmation');
    assert.equal(reopened['openAt'], undefined, 'an open span is not restored');
    assert.equal(reopened['durationMs'], 30, 'its time up to the last confirmation counts (#258 LDA-R28)');
    const exported = L.ldaHistoryExport({ current: { nick: 'Me', tag: 'SECRET', server: 'cur', region: 'EU', mode: ':ffa' }, history: loaded }, 0);
    assert(!exported.includes('SECRET') && !exported.includes('"nick"') && exported.includes('clan night'), 'the export leaves out the tag and the nick');

    /* ---- the fake page: Delta's server buttons, its app, storage, timers ---- */
    const doc = fakedom.makeDoc();
    const col = doc.body.appendChild(doc.createElement('div'));
    const rejoin = col.appendChild(doc.createElement('button')); rejoin.id = 'lm-rejoin-btn'; rejoin.className = 'btn-delta';
    const priv = col.appendChild(doc.createElement('button')); priv.id = 'lm-private-btn'; priv.className = 'btn-delta';
    const server = Object.assign(emitter(), { ws: 'wss://live-arena-3qvqyb5.agar.io:443', connected: false });
    const unit = { mass: 0, cells: [] as unknown[] };
    const app = Object.assign(emitter(), { server, unitManager: { activeUnit: unit } });
    const stored = new Map<string, string>();
    let failStore = false, now = Date.UTC(2026, 11, 17, 12, 0, 0), rank = 0, saves = 0, confirmAnswer = true, fetchFail = false, animated: boolean | null = false;
    const timers = new Map<number, { fn: () => void; interval: boolean }>();
    let tid = 0;
    const opened: string[] = [], joins: string[][] = [], shares: string[][] = [], clouds: string[] = [], fetches: string[] = [], downloads: string[][] = [];
    let searches = 0;
    const session = { current: { nick: '', tag: '', server: '', region: '', mode: '' } as Record<string, unknown>, history: [] as Array<Record<string, unknown>> };
    /* Delta's skin field: marks a host it does not accept input-wrong (here: anything but i.imgur.com) */
    const skinInput = (): { value: string; cls: Set<string>; classList: { contains(c: string): boolean } } => {
        const cls = new Set<string>();
        return { value: 'https://i.imgur.com/oldskin1.png', cls, classList: { contains: (c: string) => cls.has(c) } };
    };
    const skins: Record<string, ReturnType<typeof skinInput> | null> = { skinA: skinInput(), skinB: null };
    let sdk: unknown = null;
    const env = {
        doc, now: () => now, app: () => app,
        store: () => ({ getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { if (failStore) throw new Error('QuotaExceededError'); stored.set(k, String(v)); }, removeItem: (k: string) => { stored.delete(k); } }),
        rank: () => rank, mode: () => '', modeOf: (v: unknown) => (v === 1 ? ':ffa' : v === 5 ? ':teams' : ''), token: () => '3qvqyb5',
        setTimeout: (fn: () => void) => { timers.set(++tid, { fn, interval: false }); return tid; },
        clearTimeout: (id: number) => { timers.delete(id); },
        setInterval: (fn: () => void) => { timers.set(++tid, { fn, interval: true }); return tid; },
        clearInterval: (id: number) => { timers.delete(id); },
        fetchJson: (url: string) => {
            fetches.push(url);
            if (fetchFail) return Promise.reject(new Error('offline'));
            return Promise.resolve(JSON.parse(readRepo(url.replace('https://www.legendmod.ml/', ''))) as unknown);
        },
        open: (u: string) => { opened.push(u); }, join: (r: string, m: string, s: string) => { joins.push([r, m, s]); },
        share: (s: string, r: string, m: string) => { shares.push([s, r, m]); }, search: () => { searches++; }, cloud: (k: string) => { clouds.push(k); },
        session: () => session, saveSession: () => { saves++; }, animatedSkins: () => animated,
        skinInput: (w: string) => skins[w] || null,
        setInput: (el: { value: string; cls: Set<string> }, v: string) => { el.value = v; if (!v || /^https:\/\/i\.imgur\.com\//.test(v)) el.cls.delete('input-wrong'); else el.cls.add('input-wrong'); },
        negotiate: () => sdk, download: (n: string, t: string) => { downloads.push([n, t]); }, confirm: () => confirmAnswer
    };
    const intervals = (): number => Array.from(timers.values()).filter(t => t.interval).length;
    const tick = (): void => { for (const t of Array.from(timers.values())) if (t.interval) t.fn(); };
    const flush = (): void => { for (const [id, t] of Array.from(timers)) if (!t.interval) { timers.delete(id); t.fn(); } };
    const walk = (n: FE, out: FE[] = []): FE[] => { out.push(n); for (const c of n.children) if ('tagName' in c) walk(c, out); return out; };
    const all = (): FE[] => walk(doc.documentElement);
    const text = (dd: typeof doc = doc): string => walk(dd.documentElement).map(e => e.textContent).join('\n');
    const click = (e: FE | undefined): void => { assert(e, 'element to click'); for (const f of (e._ls['click'] || []).slice()) f({ preventDefault() { }, stopPropagation() { }, target: e }); };
    const button = (t: string): FE | undefined => all().find(e => e.tagName === 'BUTTON' && e.textContent === t);
    const fire = (type: string, ev: Record<string, unknown>): void => { for (const f of (doc._ls[type] || []).slice()) f(Object.assign({ stopPropagation() { }, preventDefault() { } }, ev)); };
    const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await new Promise<void>(r => setImmediate(r)); };
    const lastLife = (): Record<string, unknown> => (JSON.parse(stored.get('LM_Delta_Stats') || '{"lives":[]}') as { lives: Array<Record<string, unknown>> }).lives[0] || {};

    /* ---- LDA-01: one entry, lazy panel, close / reopen / outside / Escape / rebuild without duplicates ---- */
    const c = L.ldaCreateCompanion(env);
    assert.equal(doc.getElementById('lm-cmp-btn'), null, 'nothing before ensure');
    c.ensure(); c.ensure();
    const entry = doc.getElementById('lm-cmp-btn')!;
    assert(entry && col.children.filter(x => (x as FE).id === 'lm-cmp-btn').length === 1 && col.children[2] === entry, 'one entry, after the history buttons');
    assert.equal(entry.className, 'btn-delta', 'styled as Delta\'s button next to it');
    assert.equal(app.count(), 2, 'spawn and death');
    assert.equal(server.count(), 3, 'connected, ws and gameMode');
    assert.equal(intervals(), 0, 'no timer while no life is observed');
    assert.equal(doc.getElementById('lm-cmp-win'), null, 'the panel is built on first use only');
    click(entry);
    assert(c.isOpen() && doc.getElementById('lm-cmp-win')!.style['display'] === 'block', 'the entry opens the panel');
    assert(text().includes('Open player search') && doc.listenerCount('keydown') === 1 && doc.listenerCount('pointerdown') === 1);
    fire('keydown', { key: 'Escape' });
    assert(!c.isOpen() && doc.listenerCount() === 0, 'Escape closes and removes the page listeners');
    for (let i = 0; i < 3; i++) { click(entry); click(entry); }
    assert(!c.isOpen() && doc.listenerCount() === 0, 'repeated open and close leaves no listener');
    c.open('team');
    fire('pointerdown', { target: doc.getElementById('lm-cmp-tab-history') });
    assert(c.isOpen(), 'a press inside the panel keeps it open');
    fire('pointerdown', { target: doc.body });
    assert(!c.isOpen() && doc.listenerCount() === 0, 'a press outside closes it');
    click(entry);
    click(button('Open player search'));
    assert(searches === 1 && !c.isOpen(), 'Team opens the existing player search');
    c.open();
    doc.body.removeChild(doc.getElementById('lm-cmp-root')!);
    c.ensure();
    assert(!c.isOpen() && doc.listenerCount() === 0, 'a panel removed by a re-render is reset');
    c.open('cloud');
    assert.equal(all().filter(e => e.id === 'lm-cmp-root').length, 1, 'rebuilt once');
    assert.equal(all().filter(e => e.id === 'lm-cmp-style').length, 1, 'one stylesheet');
    click(button('Upload')); click(button('Download'));
    assert.deepEqual(clouds, ['upload', 'download'], 'Cloud uses the existing cloud save');
    c.close();

    /* ---- the observation adapter: confirmed sessions, lives, deaths only when confirmed ---- */
    server.connected = true; server.emit('connected', true, false);
    assert.equal(c.observer.connection(), '3qvqyb5');
    assert.equal(session.current['confirmedAt'], undefined, 'no session without a Play click');
    session.current = { nick: 'Me', tag: 'SECRET', server: '3qvqyb5', region: 'EU-London', mode: ':ffa', at: now };
    c.play(); c.play();
    assert(session.current['confirmedAt'] === now && session.current['visits'] === 1 && session.current['openAt'] === now, 'the Play click is confirmed by the live connection, once');
    server.emit('gameMode', 1, 3);
    unit.cells = [{}]; unit.mass = 100; rank = 3;
    app.emit('spawn'); app.emit('spawn');
    assert.equal(intervals(), 1, 'one sampler for the life');
    now += 1000; unit.mass = 250; tick();
    now += 10000; tick();
    app.emit('death');
    assert.equal(intervals(), 0, 'the sampler stops at the death');
    flush();
    const l1 = lastLife();
    assert.deepEqual([l1['how'], l1['peak'], l1['avg'], l1['rank'], l1['lbMs'], l1['gaps'], l1['ms'], l1['mode']], ['death', 250, 200, 3, 1000, 1, 11000, ':ffa'],
        'a confirmed death; the background gap is not credited to the leaderboard time');
    assert.deepEqual(plain(session.current['stats']), { lives: 1, deaths: 1, peak: 250 });
    app.emit('spawn'); now += 5000; app.emit('death');
    server.connected = false; server.emit('connected', false, true);
    assert.equal(lastLife()['how'], 'connection', 'a death with a lost connection is not a death');
    assert(session.current['endedAt'] === now && Number(session.current['durationMs']) > 0, 'the connection time ends with the connection');
    server.connected = true; server.emit('connected', true, false);
    assert.equal(session.current['visits'], 2, 'a new connection to the same server is another visit');
    app.emit('spawn');
    server.ws = 'wss://live-arena-zzz9.agar.io:443'; server.emit('ws', server.ws);
    assert.equal(lastLife()['how'], 'server', 'a server change ends the life without a death');
    app.emit('spawn'); app.emit('death'); app.emit('spawn');
    assert.equal(lastLife()['how'], 'death', 'a respawn inside the settle window confirms the death first');
    const st = JSON.parse(stored.get('LM_Delta_Stats')!) as { lives: unknown[]; records: Record<string, { peak: number; ms: number; rank: number }>; weeks: Record<string, { deaths: number }> };
    assert.deepEqual(st.records[':ffa'], { peak: 250, ms: 11000, rank: 3 }, 'records by mode');
    assert.equal(Object.values(st.weeks)[0]!.deaths, 2, 'only confirmed deaths count');
    failStore = true; app.emit('death'); flush(); failStore = false;
    c.open('stats');
    assert(text().includes('Stats could not be saved on this device'), 'a storage failure is shown, not thrown');
    assert(text().includes('Records by mode') && text().includes(':ffa'));

    /* the Stats switch acts on the life in progress (one sampler at most); a life recorded only in part is not
       stored, and switching recording on waits for the next life (#258 LDA-04/05-R01) */
    const livesStored = (): number => (JSON.parse(stored.get('LM_Delta_Stats') || '{"lives":[]}') as { lives: unknown[] }).lives.length;
    const statsSwitch = (on: boolean): void => {
        const cb = all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        cb['checked'] = on;
        for (const f of cb._ls['change'] || []) f({});
    };
    const n0 = livesStored();
    unit.mass = 100; app.emit('spawn');
    assert.equal(intervals(), 1);
    statsSwitch(false);
    assert(intervals() === 0 && stored.get('LM_Delta_Stats_Off') === '1', 'recording off stops the sampler of the life in progress');
    statsSwitch(true);
    assert.equal(intervals(), 0, 'recording on waits for the next life');
    unit.mass = 999; tick(); app.emit('death'); flush();
    assert.equal(livesStored(), n0 + 1, 'on -> off -> on: the life is not stored; the life whose save failed above is, at this life\'s end (#258 LDA-R40)');
    statsSwitch(false); app.emit('spawn');
    assert.equal(intervals(), 0, 'no sampler for a life begun with recording off');
    statsSwitch(true); app.emit('death'); flush();
    assert.equal(livesStored(), n0 + 1, 'off -> on: the life is not stored');
    statsSwitch(false); app.emit('spawn'); server.connected = false; server.emit('connected', false, true);
    server.connected = true; server.emit('connected', true, false);
    statsSwitch(true);
    assert.equal(livesStored(), n0 + 1, 'a connection end while off stores nothing');
    app.emit('spawn');
    assert.equal(intervals(), 1, 'the next life is recorded');
    app.emit('death'); flush();
    assert.equal(livesStored(), n0 + 2, 'the next life is stored, and none of the three left out');
    app.emit('spawn'); click(button('Clear stats')); unit.mass = 5000; tick(); app.emit('death'); flush();
    assert.equal(livesStored(), 0, 'a life in progress at a clear does not bring the cleared stats back');
    failStore = true; statsSwitch(false); failStore = false;
    assert(text().includes('Stats could not be saved on this device'), 'a failed preference save is shown');
    statsSwitch(true);
    unit.mass = 250;
    c.close();

    /* a removed or replaced Delta app ends its observation: no sampler, pending death or listener is left, the
       ended life is "stopped" (never a death) and a late call of the old app does nothing (#258 LDA-04/05-R02) */
    const server3 = Object.assign(emitter(), { ws: 'wss://live-arena-abc1xyz.agar.io:443', connected: true });
    const app3 = Object.assign(emitter(), { server: server3, unitManager: { activeUnit: { mass: 100, cells: [{}] } } });
    app3.removeListener = (): void => { }; // its late calls still arrive
    const server4 = Object.assign(emitter(), { ws: server3.ws, connected: true });
    const app4 = Object.assign(emitter(), { server: server4, unitManager: { activeUnit: { mass: 300, cells: [{}] } } });
    let cur: unknown = app3;
    const timeouts = (): number => Array.from(timers.values()).filter(t => !t.interval).length;
    const c3 = L.ldaCreateCompanion(Object.assign({}, env, { app: () => cur, doc: fakedom.makeDoc() }));
    c3.ensure();
    assert(c3.observer.connection() === 'abc1xyz' && intervals() === 1, 'a life in progress at attach is observed');
    app3.emit('death');
    assert(intervals() === 0 && timeouts() === 1, 'a death waits for its settle window');
    cur = app4; c3.ensure();
    assert(lastLife()['how'] === 'stopped' && lastLife()['partial'] === true, 'the old app\'s life ends as stopped, not as a death');
    assert(timeouts() === 0 && intervals() === 1 && server3.count() === 0, 'its settle and sampler are gone; the new app\'s life has one sampler');
    assert.equal(c3.observer.connection(), 'abc1xyz', 'the same server through the new app stays one connection');
    app3.emit('death'); app3.emit('spawn');
    assert(intervals() === 1 && timeouts() === 0, 'a late call of the old app does nothing');
    c3.ensure();
    assert.equal(intervals(), 1, 'a repeated ensure keeps the one sampler');
    cur = undefined; c3.ensure();
    assert(!c3.observer.available() && c3.observer.connection() === '' && intervals() === 0 && timeouts() === 0 && app4.count() === 0 && server4.count() === 0,
        'a removed app: nothing is left');
    assert.equal(lastLife()['how'], 'stopped');
    c3.stop();

    /* #258 LDA-04-R04: "Longest life" counts only a life seen from its spawn to its confirmed death; an interrupted
       or joined life keeps its observed time in the history and the weekly time */
    const st5 = L.ldaStatsEmpty();
    const life5 = (o: Record<string, unknown>): Record<string, unknown> => Object.assign({ start: now, end: now + 60000, how: 'death', mode: ':ffa', key: 'k', peak: 100, sum: 100, n: 1, rank: 0, lbMs: 0, series: [], stride: 1, gaps: 0, last: 0, partial: false, keep: true }, o);
    L.ldaStatsRecord(st5, life5({ end: now + 10000 }));
    for (const how of ['stopped', 'connection', 'server']) L.ldaStatsRecord(st5, life5({ how }));
    L.ldaStatsRecord(st5, life5({ partial: true }));
    assert.equal(st5.records[':ffa']!.ms, 10000, 'R04: an interrupted or joined life is no longest full life');
    assert.equal(Object.values(st5.weeks)[0]!.ms, 10000 + 4 * 60000, 'R04: the observed time of every life stays in the weekly time');
    assert.deepEqual(plain(st5.lives.map(x => x['ms'])), [60000, 60000, 60000, 60000, 10000], 'R04: the history keeps each observed duration');
    const sum5 = L.ldaSessionEmpty();
    for (const x of st5.lives) L.ldaSessionAdd(sum5, x);
    assert(L.ldaSessionText(sum5).includes('Longest life ' + L.ldaDur(10000)), 'R04: the session summary uses full lives only');
    // the reviewer's case on the real observer: a life seen from its spawn, its app replaced while alive after 1 s
    const store5 = new Map<string, string>();
    const env5 = (appOf: () => unknown): Record<string, unknown> => Object.assign({}, env, { app: appOf, doc: fakedom.makeDoc(),
        store: () => ({ getItem: (k: string) => store5.get(k) ?? null, setItem: (k: string, v: string) => { store5.set(k, String(v)); }, removeItem: (k: string) => { store5.delete(k); } }) });
    const stats5 = (): { lives: Array<Record<string, unknown>>; records: Record<string, { ms: number }> } => JSON.parse(store5.get('LM_Delta_Stats') || '{"lives":[],"records":{}}') as { lives: Array<Record<string, unknown>>; records: Record<string, { ms: number }> };
    const server5 = Object.assign(emitter(), { ws: 'wss://live-arena-r04abc.agar.io:443', connected: true });
    const unit5 = { mass: 0, cells: [] as unknown[] };
    const app5 = Object.assign(emitter(), { server: server5, unitManager: { activeUnit: unit5 } });
    const app5b = Object.assign(emitter(), { server: server5, unitManager: { activeUnit: { mass: 0, cells: [] as unknown[] } } });
    let cur5: unknown = app5;
    const c5 = L.ldaCreateCompanion(env5(() => cur5));
    c5.ensure(); server5.emit('gameMode', 1, 0);
    unit5.cells = [{}]; unit5.mass = 100; app5.emit('spawn');
    now += 1000; tick();
    cur5 = app5b; c5.ensure();
    const l5 = stats5().lives[0]!;
    assert(l5['how'] === 'stopped' && l5['partial'] !== true && l5['ms'] === 1000, 'R04: the interrupted life keeps its observed 1 s, as stopped');
    assert.equal((stats5().records[':ffa'] || { ms: 0 }).ms, 0, 'R04: an interrupted life is no personal longest-life record');
    c5.stop();

    /* #258 LDA-04-R05: leaderboard time counts an interval only when the samples on both of its ends saw the own row
       (same tab, same mode, no gap); anything else breaks the run */
    store5.clear();
    const server6 = Object.assign(emitter(), { ws: 'wss://live-arena-r05abc.agar.io:443', connected: true });
    const unit6 = { mass: 100, cells: [{}] as unknown[] };
    const app6 = Object.assign(emitter(), { server: server6, unitManager: { activeUnit: unit6 as { mass: number; cells: unknown[] } } });
    const c6 = L.ldaCreateCompanion(env5(() => app6));
    c6.ensure(); server6.emit('gameMode', 1, 0);
    const lb6 = (): number => Number((c6.observer as unknown as { life(): { lbMs: number } }).life().lbMs);
    rank = 0; app6.emit('spawn');
    now += 1000; rank = 1; tick();
    assert.equal(lb6(), 0, 'R05: rank 0 -> 1 credits nothing before the first ranked sample');
    now += 1000; tick();
    assert.equal(lb6(), 1000, 'R05: rank 1 -> 1 credits the interval');
    now += 1000; rank = 0; tick();
    now += 1000; rank = 1; tick();
    assert.equal(lb6(), 1000, 'R05: rank 1 -> 0 -> 1 (a hidden or unlisted row) credits nothing');
    now += 1000; unit6.mass = 0; tick();
    now += 1000; unit6.mass = 100; tick();
    assert.equal(lb6(), 1000, 'R05: a sample without mass breaks the run');
    now += 1000; tick();
    assert.equal(lb6(), 2000);
    now += 8000; tick();
    assert.equal(lb6(), 2000, 'R05: a throttled background gap is not credited');
    now += 1000; tick();
    assert.equal(lb6(), 3000);
    app6.unitManager.activeUnit = { mass: 200, cells: [{}] };
    now += 1000; tick();
    assert.equal(lb6(), 3000, 'R05: a switch of the active tab breaks the run');
    now += 1000; tick();
    assert.equal(lb6(), 4000);
    server6.emit('gameMode', 5, 1);
    now += 1000; tick();
    assert.equal(lb6(), 4000, 'R05: a mode change breaks the run');
    now -= 500; tick();
    assert.equal(lb6(), 4000, 'R05: a clock that went back credits nothing');
    now += 1000; tick();
    assert.equal(lb6(), 5000);
    app6.emit('death'); flush();
    assert.equal(stats5().lives[0]!['lbMs'], 5000, 'R05: the stored life carries the conservative leaderboard time');
    c6.stop();

    /* the server export is part of the observed identity: a replaced one is re-attached, the old one's listeners are
       removed and its late calls do nothing */
    const server7 = Object.assign(emitter(), { ws: 'wss://live-arena-srv7aa.agar.io:443', connected: true });
    const server7b = Object.assign(emitter(), { ws: server7.ws, connected: true });
    const app7 = Object.assign(emitter(), { server: server7 as typeof server7, unitManager: { activeUnit: { mass: 100, cells: [{}] as unknown[] } } });
    const c7 = L.ldaCreateCompanion(env5(() => app7));
    c7.ensure();
    assert(server7.count() === 3 && c7.observer.connection() === 'srv7aa', 'listening on the server export');
    app7.server = server7b; c7.ensure();
    assert(server7.count() === 0 && server7b.count() === 3, 'a replaced server export is re-attached');
    assert.equal(c7.observer.connection(), 'srv7aa', 'the same server through the new export stays one connection');
    server7.connected = false; server7.emit('connected', false, true);
    assert.equal(c7.observer.connection(), 'srv7aa', 'a late call of the old export does nothing');
    server7b.connected = false; server7b.emit('connected', false, true);
    assert.equal(c7.observer.connection(), '', 'the current export ends the connection');
    c7.stop();
    /* ---- LDA-05 history panel: rejoin, share, favourite, note, filter ---- */
    session.history = [{ nick: 'A', tag: '', server: 'aaa', region: 'EU-London', mode: ':teams', at: now - 3 * 86400000 }, { nick: 'B', tag: '', server: 'bbb', region: 'US-Atlanta', mode: ':ffa' }];
    c.open('history');
    assert.equal(all().filter(e => e.className === 'lm-cmp-item').length, 3, 'current plus two');
    assert(text().includes('Tag saved (hidden)') && !text().includes('SECRET'), 'the tag is never shown');
    const savesBefore = saves;
    click(all().find(e => e.className === 'lm-cmp-star'));
    assert(session.current['fav'] === true && saves > savesBefore, 'favourite');
    click(button('Share to Discord'));
    assert.deepEqual(shares[0], ['3qvqyb5', 'EU-London', ':ffa'], 'the existing Discord share');
    const mode = all().find(e => e.tagName === 'SELECT')!;
    mode.value = ':teams';
    for (const f of mode._ls['change'] || []) f({});
    assert.equal(all().filter(e => e.className === 'lm-cmp-item').length, 1, 'filtered by mode');
    click(button('Rejoin'));
    assert(joins.length === 1 && joins[0]!.join('|') === 'EU-London|:teams|aaa' && !c.isOpen(), 'an explicit rejoin through the existing join');

    /* ---- LDA-02 challenges: today's published day, unavailable on Delta, local practice figures ---- */
    const manifest = JSON.parse(readRepo('LMexpress/challenges/manifest.json')) as { days: Array<{ date: string; revision: number }> };
    const today = L.ldaReadManifest(manifest, now)!;
    assert.equal(today.date, '01-17', 'monthly: day 17 is category 01-17 (UTC)');
    c.open('challenges');
    await settle();
    const day = L.ldaReadDay(JSON.parse(readRepo('LMexpress/challenges/days/01-17/r' + today.revision + '/description.json')), '01-17', today.revision, '');
    assert(text().includes(day.title) && text().includes('Not available on Delta') && text().includes('Needs: '), 'the day, marked unavailable');
    assert(text().includes('Local practice (not trophies)'));
    assert.equal(fetches.length, 2, 'manifest and description, once');
    c.open('stats'); c.open('challenges'); await settle();
    assert.equal(fetches.length, 2, 'cached for the day');
    c.close();
    fetchFail = true;
    const doc2 = fakedom.makeDoc();
    const c2 = L.ldaCreateCompanion(Object.assign({}, env, { app: () => undefined, doc: doc2 }));
    c2.open('challenges'); await settle();
    assert(text(doc2).includes('could not be loaded') && text(doc2).includes('Delta\'s spawn and death events are not available'), 'load failure and a Delta without events');
    c2.stop();
    fetchFail = false;
    // the descriptor in the SDK's shape; the SDK's own negotiate agrees for every published day: nothing awardable
    const caps = (JSON.parse(readRepo('LMexpress/challenges/sdk/spec/capabilities.json')) as { capabilities: Array<{ id: string }> }).capabilities.map(x => x.id);
    const d = L.ldaTrophyDescriptor();
    assert(d.contractMajor === 1 && d.capabilities.length === 0 && d.unavailable.every(u => caps.includes(u.id) && u.reason.length <= 400), 'the descriptor names registry capabilities');
    const sdkCtx = vm.createContext({});
    vm.runInContext(readRepo('LMexpress/challenges/sdk/src/core/trophy-core.js'), sdkCtx);
    const negotiate = (vm.runInContext('DailyTrophies', sdkCtx) as { negotiate: (...a: unknown[]) => { ok: boolean; missing: Array<{ id: string; reason: string }> } }).negotiate;
    for (const m of manifest.days) {
        const pkg = L.ldaReadDay(JSON.parse(readRepo('LMexpress/challenges/days/' + m.date + '/r' + m.revision + '/description.json')), m.date, m.revision, '');
        const local = L.ldaNegotiate(pkg.capabilities, d, null, ':ffa');
        const real = negotiate(pkg.capabilities.map(id => ({ id, minimumRevision: 1 })), d, ':ffa');
        assert(!real.ok && real.missing.length > 0, m.date + ': unavailable on Delta');
        assert.deepEqual(plain(local).map(g => g.id + ':' + g.reason), plain(real.missing).map(g => g.id + ':' + g.reason), m.date + ': the same gaps as the SDK');
    }
    sdk = negotiate;
    assert.deepEqual(plain(L.ldaNegotiate(['lifecycle'], d, negotiate, ':ffa')).map(g => g.reason), ['declared'], 'the SDK is used when the page has it');

    /* ---- LDA-06 video skins: checks, Delta's own field decides, previews only on request and released ---- */
    assert.deepEqual(['', 'http://i.imgur.com/abcdefg.mp4', 'https://i.imgur.com/abcdefg.gif', 'https://i.imgur.com/abcdefg.mp4?x=1', 'nope',
        'https://i.imgur.com/' + 'a'.repeat(60) + '.webm', 'https://i.imgur.com/abcdefg.webm'].map(u => L.ldaVideoCheck(u)),
    ['empty', 'https', 'format', 'format', 'invalid', 'length', '']);
    assert.equal(L.ldaApplySkin(env, 'skinA', 'https://www.legendmod.ml/v/a.mp4'), 'rejected');
    assert.equal(skins['skinA']!.value, 'https://i.imgur.com/oldskin1.png', 'a URL Delta does not accept: the previous skin is back');
    assert.equal(L.ldaApplySkin(env, 'skinA', 'https://i.imgur.com/abcdefg.mp4'), 'applied');
    assert.equal(L.ldaApplySkin(env, 'skinB', 'https://i.imgur.com/abcdefg.mp4'), 'missing');
    c.open('skins');
    assert(text().includes('Animated skins setting is off'), 'the animation preference is reported, not changed');
    assert.equal(all().filter(e => e.tagName === 'VIDEO').length, 0, 'no preview until asked');
    const urlIn = all().find(e => e.tagName === 'INPUT' && e.type === 'url')!;
    urlIn.value = 'https://i.imgur.com/abcdefg.gif'; click(button('Add'));
    assert(text().includes('must end in .mp4 or .webm') && !stored.has('LM_Delta_VideoSkins'));
    all().find(e => e.tagName === 'INPUT' && e.type === 'url')!.value = 'https://i.imgur.com/vidskin1.webm'; click(button('Add'));
    assert.deepEqual((JSON.parse(stored.get('LM_Delta_VideoSkins')!) as { recent: string[] }).recent, ['https://i.imgur.com/vidskin1.webm']);
    click(button('Preview'));
    const vids = all().filter(e => e.tagName === 'VIDEO');
    assert(vids.length === 1 && vids[0]!['muted'] === true && vids[0]!['preload'] === 'metadata', 'one muted preview');
    c.open('team');
    assert.equal(all().filter(e => e.tagName === 'VIDEO').length, 0, 'leaving the tab releases the preview');
    c.open('skins'); click(button('Preview'));
    const v = all().find(e => e.tagName === 'VIDEO')!;
    for (const f of v._ls['error'] || []) f({});
    assert(all().filter(e => e.tagName === 'VIDEO').length === 0 && text().includes('could not be loaded'), 'a failed video is not requested again by itself');
    // #258 LDA-06-R03: Preview again is the explicit retry; an old preview's error cannot retire the newer one
    click(button('Preview'));
    const vA = all().find(e => e.tagName === 'VIDEO')!;
    assert(vA && !text().includes('could not be loaded'), 'an explicit retry clears the mark');
    const lateA = (vA._ls['error'] || []).slice();
    click(button('Stop'));
    assert.equal((vA._ls['error'] || []).length, 0, 'a released preview keeps no error listener');
    for (const f of lateA) f({});
    assert(!text().includes('could not be loaded'), 'releasing a preview does not mark its URL failed');
    click(button('Preview'));
    const vB = all().find(e => e.tagName === 'VIDEO')!;
    for (const f of lateA) f({});
    assert(all().find(e => e.tagName === 'VIDEO') === vB && vB !== vA && !text().includes('could not be loaded'), 'an old error of the same URL keeps the newer preview');
    for (const f of vB._ls['error'] || []) f({});
    assert(all().filter(e => e.tagName === 'VIDEO').length === 0 && text().includes('could not be loaded'), 'the current preview\'s own error still counts');
    click(button('Use'));
    assert(text().includes('Video skin set.'));
    assert.equal(String(skins['skinA']!.value), 'https://i.imgur.com/vidskin1.webm', 'set through Delta\'s skin field');
    c.close();

    /* ---- LDA-03 voice: retired with the Legend Voice page (owner order 2026-12-16): no Voice tab, nothing opens it ---- */
    assert(!/\/voice\/|"voice"|renderVoice/.test(region), 'no Voice tab and no link to the deleted page');

    /* ---- teardown: no listener, timer or open life left ---- */
    app.emit('spawn');
    c.stop();
    assert(app.count() === 0 && server.count() === 0 && timers.size === 0 && doc.listenerCount() === 0, 'stop removes every listener and timer');
    assert.equal(lastLife()['how'], 'stopped');
    assert.equal(L.ldaServerKey('wss://ffa.legendmod.ml:8080/'), 'ffa.legendmod.ml:8080', 'a private server keys by host');
});

/* #258 LDA-R06..R31 (reviews 7721584386..7721817933): each reproduced finding on the Companion region, with
   synthetic Delta APIs, a fake document and a storage map that two tabs can share. Every case runs and the failed
   ones are listed together, so a run on an older add-on names each finding it fails. */
checkAsync('Legend Mod for Delta: Companion review cases LDA-R06..R40 (#258)', async () => {
    const js = readRepo('LMexpress/addons/LmAddonForDelta.user.js');
    const region = js.slice(js.indexOf('// lm-delta-companion:start'), js.indexOf('// lm-delta-companion:end'));
    const ctx = vm.createContext({ URL, btoa: (s: string) => Buffer.from(s, 'binary').toString('base64') });
    vm.runInContext(region, ctx);
    type AnyFn = (...a: unknown[]) => unknown;
    const fnOf = (name: string): AnyFn => {
        const f = vm.runInContext('typeof ' + name + ' === "function" ? ' + name + ' : null', ctx) as AnyFn | null;
        assert(f, name + ' exists');
        return f;
    };
    type FE = ReturnType<typeof fakedom.makeEl>;
    type Fn = (...a: unknown[]) => void;
    interface Em { on(ev: string, fn: Fn): void; removeListener(ev: string, fn: Fn): void; emit(ev: string, ...a: unknown[]): void }
    const emitter = (): Em => {
        const ls = new Map<string, Fn[]>();
        return {
            on(ev, fn) { ls.set(ev, (ls.get(ev) || []).concat(fn)); },
            removeListener(ev, fn) { ls.set(ev, (ls.get(ev) || []).filter(f => f !== fn)); },
            emit(ev, ...a) { for (const f of (ls.get(ev) || []).slice()) f(...a); }
        };
    };
    interface Comp { ensure(): void; open(t?: string): void; close(): void; stop(): void; observer: { life(): { lbMs: number } | null } }
    const clock = { now: Date.UTC(2026, 11, 17, 12, 0, 0) };
    const walk = (n: FE, out: FE[] = []): FE[] => { out.push(n); for (const ch of n.children) if ('tagName' in ch) walk(ch, out); return out; };
    const fire = (e: FE | undefined, type: string): void => { assert(e, 'element for ' + type); for (const f of (e._ls[type] || []).slice()) f({ preventDefault() { }, stopPropagation() { }, target: e }); };
    /* one tab: its own Delta app, document and timers; the storage map and the clock may be shared */
    const tab = (store: Map<string, string>, o: { failSet?: (k: string) => boolean; failGet?: (k: string) => boolean; fetchJson?:(u: string) => Promise<unknown>; saveSession?: () => boolean; token?: () => string; connected?: boolean; download?: (name: string, data: string) => void } = {}) => {
        const doc = fakedom.makeDoc();
        /* its window: the storage events another tab's writes fire here (#258 LDA-R37) */
        const viewLs: Array<(e: unknown) => void> = [];
        (doc as unknown as Record<string, unknown>)['defaultView'] = {
            addEventListener: (t: string, f: (e: unknown) => void) => { if (t === 'storage') viewLs.push(f); },
            removeEventListener: (t: string, f: (e: unknown) => void) => { const i = viewLs.indexOf(f); if (t === 'storage' && i >= 0) viewLs.splice(i, 1); }
        };
        const server = Object.assign(emitter(), { ws: 'wss://live-arena-tab1abc.agar.io:443', connected: o.connected !== false });
        const unit = { mass: 0, cells: [] as unknown[] };
        const app = Object.assign(emitter(), { server, unitManager: { activeUnit: unit } });
        const timers = new Map<number, { fn: () => void; interval: boolean }>();
        let tid = 0;
        const fetches: string[] = [], opened: string[] = [];
        const session = { current: { nick: '', tag: '', server: '', region: '', mode: '' } as Record<string, unknown>, history: [] as Array<Record<string, unknown>> };
        const env = {
            doc, now: () => clock.now, app: () => app,
            store: () => ({
                getItem: (k: string) => { if (o.failGet && o.failGet(k)) throw new Error('SecurityError'); return store.get(k) ?? null; },
                setItem: (k: string, v: string) => { if (o.failSet && o.failSet(k)) throw new Error('QuotaExceededError'); store.set(k, String(v)); },
                removeItem: (k: string) => { if (o.failSet && o.failSet(k)) throw new Error('SecurityError'); store.delete(k); }
            }),
            rank: () => 0, mode: () => ':ffa', modeOf: (v: unknown) => (v === 1 ? ':ffa' : ''), token: o.token || (() => ''),
            setTimeout: (fn: () => void) => { timers.set(++tid, { fn, interval: false }); return tid; },
            clearTimeout: (id: number) => { timers.delete(id); },
            setInterval: (fn: () => void) => { timers.set(++tid, { fn, interval: true }); return tid; },
            clearInterval: (id: number) => { timers.delete(id); },
            fetchJson: o.fetchJson || ((url: string) => { fetches.push(url); return Promise.resolve(JSON.parse(readRepo(url.replace('https://www.legendmod.ml/', ''))) as unknown); }),
            open: (u: string) => { opened.push(u); }, join: () => { }, share: () => { }, search: () => { }, cloud: () => { },
            session: () => session, saveSession: o.saveSession || (() => true), animatedSkins: () => true,
            skinInput: () => null, setInput: () => { }, negotiate: () => null, download: o.download || (() => { }), confirm: () => true
        };
        const c = (fnOf('ldaCreateCompanion')(env)) as Comp;
        const all = (): FE[] => walk(doc.documentElement);
        const tick = (): void => { for (const t of Array.from(timers.values())) if (t.interval) t.fn(); };
        const flush = (): void => { for (const [id, t] of Array.from(timers)) if (!t.interval) { timers.delete(id); t.fn(); } };
        return {
            c, app, server, unit, session, fetches, opened, timers, doc,
            all, tick, flush,
            storage: (key: string | null): void => { for (const f of viewLs.slice()) f({ key }); },
            storageListeners: (): number => viewLs.length,
            text: (): string => all().map(e => e.textContent).join('\n'),
            button: (t: string): FE | undefined => all().find(e => e.tagName === 'BUTTON' && e.textContent === t),
            rows: (): number => all().filter(e => e.className === 'lm-cmp-item').length,
            intervals: (): number => Array.from(timers.values()).filter(t => t.interval).length,
            /* one life: spawn, one sample at the given mass, a confirmed death */
            life: (mass: number): void => {
                unit.cells = [{}]; unit.mass = mass; app.emit('spawn');
                clock.now += 1000; tick(); app.emit('death'); flush();
            }
        };
    };
    const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await new Promise<void>(r => setImmediate(r)); };
    const peaks = (store: Map<string, string>): number[] => (JSON.parse(store.get('LM_Delta_Stats') || '{"lives":[]}') as { lives: Array<{ peak: number }> }).lives.map(l => l.peak);
    const plainOf = (v: unknown): unknown => JSON.parse(JSON.stringify(v)) as unknown;
    const failed: string[] = [];
    const sub = async (name: string, fn: () => void | Promise<void>): Promise<void> => {
        try { await fn(); } catch (e) { failed.push(name + ': ' + (e instanceof Error ? e.message : String(e))); }
    };

    await sub('R06 two tabs keep both lives', () => {
        const store = new Map<string, string>();
        const a = tab(store), b = tab(store);
        a.c.ensure(); b.c.ensure();
        a.life(100); b.life(200);
        assert.deepEqual(peaks(store), [200, 100], 'each tab adds its life to what is stored now');
        a.c.stop(); b.c.stop();
    });
    await sub('R07 a clear in one tab holds in the other', () => {
        const store = new Map<string, string>();
        const a = tab(store), b = tab(store);
        a.c.ensure(); b.c.ensure();
        b.life(200);
        b.unit.cells = [{}]; b.unit.mass = 300; b.app.emit('spawn');
        clock.now += 1000;
        a.c.open('stats'); fire(a.button('Clear stats'), 'click');
        b.tick(); b.app.emit('death'); b.flush();
        assert.deepEqual(peaks(store), [], 'the cleared stats do not come back, and a life begun before the clear is not stored');
        b.life(400);
        assert.deepEqual(peaks(store), [400], 'the next life is stored alone');
        const box = a.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        box['checked'] = false; fire(box, 'change');
        b.unit.mass = 500; b.app.emit('spawn');
        assert.equal(b.intervals(), 0, 'recording off in one tab: the other samples nothing');
        clock.now += 1000; b.app.emit('death'); b.flush();
        assert.deepEqual(peaks(store), [400], 'and stores nothing');
        a.c.stop(); b.c.stop();
    });
    await sub('R08 failed writes are shown', () => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: () => fail, saveSession: () => !fail });
        a.c.ensure(); a.life(400);
        a.c.open('stats');
        fail = true; fire(a.button('Clear stats'), 'click'); fail = false;
        assert(a.text().includes('Stats could not be saved on this device'), 'a clear that could not be stored is not shown as done');
        fail = true;
        const box = a.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        box['checked'] = false; fire(box, 'change'); fail = false;
        a.unit.mass = 100; a.app.emit('spawn');
        assert.equal(a.intervals(), 0, 'recording off holds in this tab when it could not be saved');
        clock.now += 1000; a.app.emit('death'); a.flush();
        a.session.current = { nick: '', tag: '', server: 'tab1abc', region: 'EU', mode: ':ffa', at: clock.now };
        a.c.open('history');
        fail = true; fire(a.all().find(e => e.className === 'lm-cmp-star'), 'click'); fail = false;
        assert(a.text().includes('Could not be saved on this device'), 'History shows a failed save');
        a.c.open('skins');
        a.all().find(e => e.tagName === 'INPUT' && e.type === 'url')!.value = 'https://i.imgur.com/vidfail1.webm';
        fail = true; fire(a.button('Add'), 'click'); fail = false;
        assert(a.text().includes('Could not be saved on this device'), 'Skins shows a failed save');
        a.c.stop();
    });
    /* review 7730825443 */
    const recordBox = (t: ReturnType<typeof tab>): FE => { t.c.open('stats'); return t.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!; };
    await sub('R32 recording off in another tab ends a running life, also when it is on again before the death', () => {
        const store = new Map<string, string>();
        const a = tab(store), b = tab(store);
        a.c.ensure(); b.c.ensure();
        b.unit.cells = [{}]; b.unit.mass = 100; b.app.emit('spawn');
        clock.now += 1000; b.tick();
        const box = recordBox(a);
        box['checked'] = false; fire(box, 'change');
        b.unit.mass = 999; clock.now += 1000; b.tick();
        assert.equal(b.intervals(), 0, 'the other tab stops sampling the running life');
        box['checked'] = true; fire(box, 'change');
        clock.now += 1000; b.app.emit('death'); b.flush();
        assert.deepEqual(peaks(store), [], 'the life that ran while recording was off is not stored');
        /* off and on again between two samples: the generation moved, the life is not stored */
        b.unit.cells = [{}]; b.unit.mass = 300; b.app.emit('spawn');
        box['checked'] = false; fire(box, 'change'); box['checked'] = true; fire(box, 'change');
        clock.now += 1000; b.tick(); b.app.emit('death'); b.flush();
        assert.deepEqual(peaks(store), [], 'off and on between samples: not stored either');
        b.life(400);
        assert.deepEqual(peaks(store), [400], 'the next life starts cleanly');
        a.c.stop(); b.c.stop();
    });
    await sub('R33 a clear in another tab is not shown or exported from a stale tab', () => {
        const store = new Map<string, string>();
        const files: string[] = [];
        const a = tab(store, { download: (_n, d) => { files.push(d); } }), b = tab(store);
        const exported = (): number[] => (JSON.parse(files[files.length - 1] || '{"lives":[]}') as { lives: Array<{ peak: number }> }).lives.map(l => l.peak);
        a.c.ensure(); b.c.ensure();
        a.life(100);
        a.c.open('stats');
        b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
        fire(a.button('Export'), 'click');
        assert.deepEqual(exported(), [], 'the export of the open stale view holds no cleared life');
        a.c.close(); a.c.open('stats');
        assert(!a.text().includes('Peak mass 100'), 'the reopened Stats shows the cleared stats');
        a.c.close();
        b.life(250);
        a.c.open('stats');
        assert(a.text().includes('Peak mass 250'), 'a life the other tab saved shows here without a life of this tab');
        fire(a.button('Export'), 'click');
        assert.deepEqual(exported(), [250], 'and is exported');
        a.c.stop(); b.c.stop();
    });
    await sub('R34 a failed save does not bring back what a later clear removed', () => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats' }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        fail = true; a.life(111); fail = false;
        assert.deepEqual(peaks(store), [], 'the failed save stored nothing');
        clock.now += 1000;
        b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
        clock.now += 1000;
        a.life(222);
        assert.deepEqual(peaks(store), [222], 'only the life after the clear is stored');
        /* a failed save, then a life of the other tab, then the recovery: both lives stay */
        fail = true; a.life(333); fail = false;
        b.life(444);
        a.life(555);
        assert.deepEqual(peaks(store).slice().sort((x, y) => x - y), [222, 333, 444, 555], 'the retry adds to what is stored now, once each');
        a.c.stop(); b.c.stop();
    });
    /* review 7742552059 */
    const recStored = (store: Map<string, string>): { g: number; off: boolean } => JSON.parse(store.get('LM_Delta_Stats_Gen') || '{"g":0,"off":false}') as { g: number; off: boolean };
    await sub('R35 a recording change is stored whole or not at all, shown when not, and written again later', () => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats_Gen' }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        b.unit.cells = [{}]; b.unit.mass = 100; b.app.emit('spawn');
        clock.now += 1000; b.tick();
        const box = recordBox(a);
        const before = store.get('LM_Delta_Stats_Gen') ?? null, offBefore = store.get('LM_Delta_Stats_Off') ?? null;
        fail = true;
        box['checked'] = false; fire(box, 'change');
        assert.equal(store.get('LM_Delta_Stats_Off') ?? null, offBefore, 'a switch whose generation could not be stored stores no part of it');
        assert(a.text().includes('Stats could not be saved on this device'), 'the failed change is shown');
        box['checked'] = true; fire(box, 'change');
        fail = false;
        assert.equal(store.get('LM_Delta_Stats_Gen') ?? null, before, 'the stored recording state is unchanged');
        /* A's own running life is not stored after the failed change */
        a.unit.cells = [{}]; a.unit.mass = 60; a.app.emit('spawn');
        box['checked'] = false; fail = true; fire(box, 'change'); box['checked'] = true; fire(box, 'change'); fail = false;
        clock.now += 1000; a.tick(); a.app.emit('death'); a.flush();
        assert.deepEqual(peaks(store), [], 'the life running across the unsaved change is not stored');
        /* another tab stores a choice meanwhile: made after A's unsaved change, it wins; A's retry never writes over it
           (review 7748000849, LDA-R38: the retry is no new press) */
        const bBox = recordBox(b);
        bBox['checked'] = false; fire(bBox, 'change'); bBox['checked'] = true; fire(bBox, 'change');
        const gB = recStored(store).g;
        b.unit.cells = [{}]; b.unit.mass = 999; b.app.emit('spawn');
        clock.now += 1000; b.tick();
        a.life(50);
        const after = recStored(store);
        assert(after.g === gB && after.off === false, 'the other tab\'s newer choice stays as stored');
        assert(!a.text().includes('Stats could not be saved on this device'), 'and A\'s warning goes (nothing of it is unsaved any more)');
        clock.now += 1000; b.app.emit('death'); b.flush();
        assert.deepEqual(peaks(store), [50], 'the other tab\'s life running across its own switch is not stored; A\'s life under the stored choice is');
        /* a reload reads the one stored state */
        const c = tab(store);
        c.c.ensure(); c.life(70);
        assert.deepEqual(peaks(store), [70, 50], 'a new tab records under the stored state');
        a.c.stop(); b.c.stop(); c.c.stop();
    });
    await sub('R36 a clear made with the clock set back (or at the same time) still drops an unsaved life begun before it', () => {
        for (const back of [10000, 0]) {
            const store = new Map<string, string>();
            let fail = false;
            const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats' }), b = tab(store);
            a.c.ensure(); b.c.ensure();
            const t0 = clock.now;
            fail = true; a.life(111); fail = false;
            clock.now = t0 - back;
            b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
            clock.now = t0 + 5000;
            a.life(222);
            assert.deepEqual(peaks(store), [222], 'the cleared unsaved life stays cleared (clock ' + back + ' ms back)');
            a.c.stop(); b.c.stop();
        }
        /* a recording switch keeps an unsaved finished life (it is no clear) */
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats' }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        fail = true; a.life(111); fail = false;
        const bBox = recordBox(b);
        bBox['checked'] = false; fire(bBox, 'change'); bBox['checked'] = true; fire(bBox, 'change');
        a.life(222);
        assert.deepEqual(peaks(store), [222, 111], 'a switch change does not drop a finished life');
        a.c.stop(); b.c.stop();
    });
    await sub('R37 an open Stats view follows another tab\'s clear, life and switch; its listener goes with the window', () => {
        const store = new Map<string, string>();
        const a = tab(store), b = tab(store);
        a.c.ensure(); b.c.ensure();
        a.life(100);
        a.c.open('stats');
        assert(a.text().includes('Peak mass 100'), 'shown');
        assert.equal(a.storageListeners(), 1, 'one storage listener while open');
        b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
        a.storage('LM_Delta_Stats');
        assert(!a.text().includes('Peak mass 100'), 'the cleared stats leave the open view');
        b.life(300);
        a.storage('LM_Delta_Stats');
        assert(a.text().includes('Peak mass 300'), 'another tab\'s life shows');
        const bBox = recordBox(b);
        bBox['checked'] = false; fire(bBox, 'change'); b.c.close();
        a.storage('LM_Delta_Stats_Gen');
        const aBox = a.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        assert.equal(aBox['checked'], false, 'recording off in another tab shows');
        a.storage('LM_Server_History');
        a.c.close();
        assert.equal(a.storageListeners(), 0, 'no listener after close');
        a.c.stop(); b.c.stop();
    });
    /* review 7748000849 */
    const genFail = (): { a: ReturnType<typeof tab>; b: ReturnType<typeof tab>; store: Map<string, string>; set(v: boolean): void } => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats_Gen' }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        return { a, b, store, set: (v: boolean) => { fail = v; } };
    };
    const warned = (t: ReturnType<typeof tab>): boolean => { t.c.open('stats'); return t.text().includes('Stats could not be saved on this device'); };
    await sub('R38 a stale unsaved switch never overwrites a newer stored choice of another tab; a new press still can', () => {
        const x = genFail();
        const aBox = recordBox(x.a);
        x.set(true); aBox['checked'] = false; fire(aBox, 'change'); aBox['checked'] = true; fire(aBox, 'change'); x.set(false);
        const bBox = recordBox(x.b);
        bBox['checked'] = false; fire(bBox, 'change');
        const bOff = recStored(x.store);
        assert(bOff.off === true, 'the other tab stored recording off');
        x.a.life(789);
        assert.deepEqual(recStored(x.store), bOff, 'A\'s old unsaved on is not written over the newer stored off');
        assert.deepEqual(peaks(x.store), [], 'and A\'s life is not stored');
        assert(!warned(x.a), 'no warning: nothing of A is unsaved');
        /* a new explicit press in A changes the choice */
        const aBox2 = recordBox(x.a);
        assert.equal(aBox2['checked'], false, 'A shows the stored off');
        aBox2['checked'] = true; fire(aBox2, 'change');
        x.a.life(790);
        assert(recStored(x.store).off === false && recStored(x.store).g > bOff.g, 'the new press is stored');
        assert.deepEqual(peaks(x.store), [790], 'and the next life is stored');
        x.a.c.stop(); x.b.c.stop();
        /* the reverse order: A's unsaved press made after the other tab's stored off is the newer choice: written again */
        const y = genFail();
        const yb = recordBox(y.b);
        yb['checked'] = false; fire(yb, 'change');
        const ya = recordBox(y.a);
        y.set(true); ya['checked'] = true; fire(ya, 'change'); y.set(false);
        y.a.life(791);
        assert(recStored(y.store).off === false, 'A\'s later press is stored by the retry');
        assert.deepEqual(peaks(y.store), [791], 'with the life it recorded');
        assert(!warned(y.a), 'and its warning goes');
        y.a.c.stop(); y.b.c.stop();
    });
    await sub('R39 a failed off is written again at the next life\'s end, also when that life is not recorded', () => {
        const x = genFail();
        const aBox = recordBox(x.a);
        x.set(true); aBox['checked'] = false; fire(aBox, 'change'); x.set(false);
        assert(warned(x.a), 'the failed off is shown');
        x.a.life(123);
        assert(recStored(x.store).off === true, 'the life\'s end stored the off');
        assert(!warned(x.a), 'and the warning goes');
        x.b.life(456);
        assert.deepEqual(peaks(x.store), [], 'the other tab follows the stored off');
        x.a.c.stop(); x.b.c.stop();
    });
    await sub('R40 a stored switch does not hide unsaved lives or an unsaved clear; each warning goes with its own write', () => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats' });
        a.c.ensure();
        fail = true; a.life(321); fail = false;
        assert(warned(a) && a.text().includes('Peak mass 321'), 'the unsaved life is shown with the warning');
        const box = recordBox(a);
        box['checked'] = false; fire(box, 'change');
        assert(recStored(store).off === true, 'the switch is stored');
        assert(warned(a), 'the unsaved life still warns');
        assert.deepEqual(peaks(store), [], 'it is not stored yet');
        a.life(5);
        assert.deepEqual(peaks(store), [321], 'the next life\'s end stores it (recording off: only the unsaved one)');
        assert(!warned(a), 'and its warning goes');
        /* an unsaved clear, then a stored switch */
        fail = true; a.c.open('stats'); fire(a.button('Clear stats'), 'click'); fail = false;
        const box2 = recordBox(a);
        box2['checked'] = true; fire(box2, 'change');
        assert(warned(a), 'the unsaved clear still warns after a stored switch');
        assert.deepEqual(peaks(store), [321], 'the clear is not stored yet');
        a.life(6);
        assert.deepEqual(peaks(store), [6], 'the next life\'s end stores the clear, with the life begun after it');
        assert(!warned(a), 'and its warning goes');
        a.c.stop();
    });
    /* review 7751741470 */
    await sub('R41 stats that cannot be read or are not valid are never written over from an old copy', () => {
        /* a stored clear, then a failed read: the clear stays; after the recovery a later life is stored alone */
        {
            const store = new Map<string, string>();
            let failGet = false;
            const a = tab(store, { failGet: k => failGet && k === 'LM_Delta_Stats' }), b = tab(store);
            a.c.ensure(); b.c.ensure();
            a.life(100);
            b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
            failGet = true; a.life(200);
            assert.deepEqual(peaks(store), [], 'the confirmed clear is not undone by an old copy');
            assert(warned(a), 'the held life is shown as not saved'); a.c.close();
            failGet = false; a.life(300);
            assert.deepEqual(peaks(store), [300], 'after the recovery: the life begun under the stored clear (the held one began before it)');
            a.c.stop(); b.c.stop();
        }
        /* another tab's lives, then a failed read: kept; the held life is added after the recovery */
        {
            const store = new Map<string, string>();
            let failGet = false;
            const a = tab(store, { failGet: k => failGet && k === 'LM_Delta_Stats' }), b = tab(store);
            a.c.ensure(); b.c.ensure();
            a.life(100); b.life(500);
            failGet = true; a.life(200);
            assert.deepEqual(peaks(store), [500, 100], 'nothing written while the stats cannot be read');
            failGet = false; a.life(300);
            assert.deepEqual(peaks(store).slice().sort((x, y) => x - y), [100, 200, 300, 500], 'after the recovery every life once');
            a.c.stop(); b.c.stop();
        }
        /* a clear made while the stats cannot be read takes its revision at the first read: it still removes what is stored then */
        {
            const store = new Map<string, string>();
            let failGet = false;
            const a = tab(store, { failGet: k => failGet && k === 'LM_Delta_Stats' }), b = tab(store);
            a.c.ensure(); b.c.ensure();
            b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
            b.life(400);
            failGet = true; a.c.open('stats'); fire(a.button('Clear stats'), 'click'); a.c.close();
            a.life(111);
            failGet = false; a.life(222);
            assert.deepEqual(peaks(store), [222, 111], 'the clear removes the stored life; the lives begun after it stay');
            a.c.stop(); b.c.stop();
        }
        /* stats that are not valid: not written over by a life; a clear replaces them */
        {
            const store = new Map<string, string>([['LM_Delta_Stats', '{"v":1,"lives":7}']]);
            const a = tab(store);
            a.c.ensure();
            a.life(100);
            assert.equal(store.get('LM_Delta_Stats'), '{"v":1,"lives":7}', 'the stored document is left as it is');
            a.c.open('stats');
            assert(a.text().includes('Saved stats are unreadable'), 'and said so');
            fire(a.button('Clear stats'), 'click');
            a.life(150);
            assert.deepEqual(peaks(store), [150], 'the clear replaces it; the next life is stored');
            a.c.open('stats');
            assert(!a.text().includes('Saved stats are unreadable'), 'the note goes');
            a.c.stop();
        }
    });
    await sub('R42 a recording state that cannot be read records nothing and writes nothing over the stored choice', () => {
        const store = new Map<string, string>();
        let failGet = false;
        const a = tab(store, { failGet: k => failGet && (k === 'LM_Delta_Stats_Gen' || k === 'LM_Delta_Stats_Off') }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        const bBox = recordBox(b);
        bBox['checked'] = false; fire(bBox, 'change'); b.c.close();
        const offState = store.get('LM_Delta_Stats_Gen');
        failGet = true;
        a.life(456);
        assert.deepEqual(peaks(store), [], 'recording off stays off while it cannot be read');
        assert(warned(a), 'the unknown state is shown');
        /* a press while it cannot be read: ON is not applied over the stored OFF once it can be read */
        const aBox = a.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        aBox['checked'] = true; fire(aBox, 'change');
        assert.equal(store.get('LM_Delta_Stats_Gen'), offState, 'nothing written while unknown');
        failGet = false;
        a.life(457);
        assert.equal(store.get('LM_Delta_Stats_Gen'), offState, 'the stored OFF stands');
        assert.deepEqual(peaks(store), [], 'and nothing is recorded');
        /* an OFF pressed while unknown is applied once the stored ON can be read */
        const bBox2 = recordBox(b);
        bBox2['checked'] = true; fire(bBox2, 'change'); b.c.close();
        failGet = true;
        const aBox2 = recordBox(a);
        aBox2['checked'] = false; fire(aBox2, 'change');
        failGet = false;
        a.life(458);
        assert(recStored(store).off === true, 'the OFF is stored after the recovery');
        assert.deepEqual(peaks(store), [], 'nothing recorded');
        /* the older version's mirror: no generation stored and its switch unreadable is unknown, not on */
        const s2 = new Map<string, string>([['LM_Delta_Stats_Off', '1']]);
        let f2 = true;
        const c = tab(s2, { failGet: k => f2 && k === 'LM_Delta_Stats_Off' });
        c.c.ensure(); c.life(900);
        assert.deepEqual(peaks(s2), [], 'a legacy OFF that cannot be read records nothing');
        f2 = false; c.life(901);
        assert.deepEqual(peaks(s2), [], 'read again: still OFF');
        /* a pending unsaved switch is not retried while the state cannot be read */
        const s3 = new Map<string, string>();
        let setFail = false, getFail = false;
        const d = tab(s3, { failSet: k => setFail && k === 'LM_Delta_Stats_Gen', failGet: k => getFail && k === 'LM_Delta_Stats_Gen' });
        d.c.ensure();
        const dBox = recordBox(d);
        setFail = true; dBox['checked'] = false; fire(dBox, 'change'); setFail = false;
        getFail = true; d.life(10);
        assert.equal(s3.get('LM_Delta_Stats_Gen'), undefined, 'no retry against an unread state');
        getFail = false; d.life(11);
        assert(recStored(s3).off === true, 'retried once it is read');
        assert.deepEqual(peaks(s3), [], 'nothing recorded');
        a.c.stop(); b.c.stop(); c.c.stop(); d.c.stop();
    });
    await sub('R43 a clear of this tab not stored yet and another tab\'s stored clear are not taken for one', () => {
        const store = new Map<string, string>();
        let fail = false;
        const a = tab(store, { failSet: k => fail && k === 'LM_Delta_Stats' }), b = tab(store);
        a.c.ensure(); b.c.ensure();
        a.life(10);
        fail = true;
        a.c.open('stats'); fire(a.button('Clear stats'), 'click'); a.c.close();
        a.life(111);
        b.c.open('stats'); fire(b.button('Clear stats'), 'click'); b.c.close();
        fail = false;
        a.life(222);
        assert.deepEqual(peaks(store), [222], 'the life between the two clears is dropped (its order to the stored clear is not known)');
        /* this tab's clear alone, stored later: the life begun after it stays */
        const s2 = new Map<string, string>();
        let f2 = false;
        const c = tab(s2, { failSet: k => f2 && k === 'LM_Delta_Stats' });
        c.c.ensure(); c.life(10);
        f2 = true; c.c.open('stats'); fire(c.button('Clear stats'), 'click'); c.c.close();
        c.life(111);
        f2 = false; c.life(222);
        assert.deepEqual(peaks(s2), [222, 111], 'a failed clear, retried: the lives after it stay');
        a.c.stop(); b.c.stop(); c.c.stop();
    });
    await sub('R10 a life ending after a Play click for another server stays with its server', () => {
        const s = { current: { nick: '', tag: '', server: 'aaa', region: '', mode: '' } as Record<string, unknown>, history: [] as unknown[] };
        fnOf('ldaHistoryConfirm')(s, 'aaa', 1000);
        fnOf('ldaHistoryRetire')(s, 2000);
        s.current = { nick: '', tag: '', server: 'bbb', region: '', mode: '' };
        assert.equal(fnOf('ldaHistoryLife')(s, 'aaa', 'death', 300, 1500, 3000), true, 'the life of aaa counts for aaa');
        assert.deepEqual(plainOf((s.history[0] as Record<string, unknown>)['stats']), { lives: 1, deaths: 1, peak: 300 });
        assert.equal(fnOf('ldaHistoryLife')(s, 'aaa', 'death', 300, 2500, 3000), false, 'a life begun after the session moved does not');
    });
    await sub('R12 a preview pushed out of the library stops', () => {
        const a = tab(new Map<string, string>());
        a.c.open('skins');
        const add = (u: string): void => { a.all().find(e => e.tagName === 'INPUT' && e.type === 'url')!.value = u; fire(a.button('Add'), 'click'); };
        add('https://i.imgur.com/vidold00.webm');
        fire(a.button('Preview'), 'click');
        const v = a.all().find(e => e.tagName === 'VIDEO')!;
        assert(v && (v._ls['error'] || []).length === 1, 'previewing');
        for (let i = 1; i <= 10; i++) add('https://i.imgur.com/vidnew' + (i < 10 ? '0' : '') + i + '.webm');
        assert(!a.text().includes('vidold00'), 'the oldest URL left the library');
        assert(!a.all().some(e => e.tagName === 'VIDEO') && (v._ls['error'] || []).length === 0, 'its preview is released');
        a.c.stop();
    });
    await sub('R13 the open Challenges view follows the life', async () => {
        const store = new Map<string, string>();
        const a = tab(store);
        a.c.ensure(); a.c.open('challenges'); await settle();
        assert(a.text().includes('Not playing.'));
        a.unit.cells = [{}]; a.unit.mass = 100; a.app.emit('spawn');
        assert(a.text().includes('Mass 100'), 'R13: a spawn shows the life');
        clock.now += 1000; a.unit.mass = 900; a.tick();
        assert(a.text().includes('Mass 900'), 'R13: a sample updates it');
        clock.now += 1000; a.app.emit('death'); a.flush();
        a.c.stop();
    });
    await sub('R17 a life not recorded claims no mass', async () => {
        const a = tab(new Map<string, string>());
        a.c.ensure();
        a.c.open('stats');
        const box = a.all().find(e => e.tagName === 'INPUT' && e.type === 'checkbox')!;
        box['checked'] = false; fire(box, 'change');
        a.c.open('challenges'); await settle();
        a.app.emit('spawn');
        assert(a.text().includes('Mass -') && !a.text().includes('Mass 0'), 'R17: with recording off no mass is claimed');
        a.c.stop();
    });
    await sub('R14 the open Challenges view turns to the next UTC day', async () => {
        const a = tab(new Map<string, string>());
        a.c.open('challenges'); await settle();
        assert.equal(a.fetches.length, 2);
        clock.now += 86400000;
        a.flush(); await settle();
        assert(Number(a.fetches.length) === 4 && a.fetches[2]!.endsWith('manifest.json'), 'the next day is read without reopening');
        a.c.stop();
        assert.equal(a.timers.size, 0, 'stop leaves no wake-up');
    });
    await sub('R18 This session counts every life of the connection', () => {
        const a = tab(new Map<string, string>());
        a.c.ensure();
        a.life(5000);
        for (let i = 0; i < 50; i++) a.life(100);
        a.c.open('stats');
        const ses = a.all().find(e => e.tagName === 'P' && e.textContent.startsWith('Lives '));
        assert(ses && ses.textContent.startsWith('Lives 51 ') && ses.textContent.includes('Peak mass 5k'), 'not only the last 50: ' + (ses ? ses.textContent : ''));
        a.c.stop();
    });
    await sub('R19 a stopped Companion reads no further challenge file', async () => {
        const fetches: string[] = [];
        const d = deferred<unknown>();
        const a = tab(new Map<string, string>(), { fetchJson: (u: string) => { fetches.push(u); return fetches.length === 1 ? d.promise : Promise.resolve({}); } });
        a.c.open('challenges');
        a.c.stop();
        d.resolve(JSON.parse(readRepo('LMexpress/challenges/manifest.json')) as unknown);
        await settle();
        assert.equal(fetches.length, 1, 'the manifest answer after stop starts nothing');
    });
    await sub('R20 an open session is exported with its time so far', () => {
        const s = { current: { nick: '', tag: '', server: 'x', region: '', mode: '', openAt: 1000, durationMs: 500, confirmedAt: 1000, lastConfirmedAt: 1000 }, history: [] };
        const ex = JSON.parse(String(fnOf('ldaHistoryExport')(s, 6000))) as { sessions: Array<Record<string, unknown>> };
        assert(ex.sessions[0]!['durationMs'] === 5500 && ex.sessions[0]!['active'] === true && s.current.durationMs === 500, 'R20: an open session is exported as it is now; nothing stored changes');
    });
    await sub('R21 the date filter goes by the last play', () => {
        const day = 86400000, now = 10 * day;
        const rows = fnOf('ldaHistoryFilter')([{ server: 'x', at: now - 3 * day, lastConfirmedAt: now - 3600000 }], { mode: '', region: '', days: 1, fav: false }, now) as unknown[];
        assert.equal(rows.length, 1, 'R21: a session played again today is in the last 24 hours');
    });
    await sub('R28 an interrupted session keeps its observed time', () => {
        const r = fnOf('ldaHistoryEntry')({ server: 'x', confirmedAt: 1000, lastConfirmedAt: 61000, openAt: 1000 }) as Record<string, unknown>;
        assert.equal(r['durationMs'], 60000, 'R28: an interrupted session keeps its time to the last confirmation');
        const s2 = { current: { nick: '', tag: '', server: 'aaa', region: '', mode: '' } as Record<string, unknown>, history: [] };
        fnOf('ldaHistoryConfirm')(s2, 'aaa', 1000);
        fnOf('ldaHistoryLife')(s2, 'aaa', 'death', 100, 1000, 61000);
        assert.equal(s2.current['lastConfirmedAt'], 61000, 'R28: a life of the open connection marks it seen');
    });
    await sub('R22 Rejoin goes to the last played server', () => {
        const src = js.slice(js.indexOf('win.rejoinLastServer = function'), js.indexOf('win.injectHistoryButton'));
        const run = (current: Record<string, unknown>, history: Array<Record<string, unknown>>, server: Record<string, unknown>): { joins: string[]; current: Record<string, unknown> } => {
            const joins: string[] = [];
            const win: Record<string, unknown> = {
                LM_Session: { current, history }, app: { server }, LOG_TAG: '',
                startSovereignJoin: (_r: string, _m: string, s: string) => { joins.push(s); }, toastr: { success() { }, warning() { } }
            };
            const rc = vm.createContext({ win, console: { log() { } }, Date, ldaServerKey: fnOf('ldaServerKey'), ldaHistoryRetire: fnOf('ldaHistoryRetire'), lmSaveSession: () => true });
            vm.runInContext(src, rc);
            (win['rejoinLastServer'] as () => void)();
            return { joins, current: (win['LM_Session'] as { current: Record<string, unknown> }).current };
        };
        const latest = { nick: '', tag: '', server: 'latest1', region: 'EU', mode: ':ffa' }, older = { nick: '', tag: '', server: 'older1', region: 'EU', mode: ':ffa' };
        const r1 = run(Object.assign({}, latest), [older], { ws: '', connected: false });
        assert(r1.joins.join() === 'latest1' && r1.current['server'] === 'latest1', 'disconnected after a reload: the current session');
        assert.equal(run(Object.assign({}, latest), [], { ws: '', connected: false }).joins.join(), 'latest1', 'the current session alone is enough');
        assert.equal(run(Object.assign({}, latest), [older], { ws: 'wss://live-arena-latest1.agar.io:443', connected: true }).joins.join(), 'older1', 'on it already: the one before, as before');
    });
    await sub('R27 the History filters', () => {
        const a = tab(new Map<string, string>());
        const cur = (): Record<string, unknown> => ({ nick: '', tag: '', server: 'curr1', region: 'EU', mode: ':ffa', at: clock.now });
        a.session.current = cur();
        a.session.history = [{ nick: '', tag: '', server: 'team1', region: 'EU', mode: ':teams', at: clock.now }];
        a.c.open('history');
        const modeSel = a.all().find(e => e.tagName === 'SELECT')!;
        modeSel.value = ':teams'; fire(modeSel, 'change');
        assert.equal(a.rows(), 1);
        fire(a.button('Remove'), 'click');
        assert.equal(a.rows(), 1, 'R27: the filter of a removed mode no longer hides the rest');
        a.c.stop();
    });
    await sub('R26 a redraw keeps the typed note', () => {
        const a = tab(new Map<string, string>());
        a.session.current = { nick: '', tag: '', server: 'curr1', region: 'EU', mode: ':ffa', at: clock.now };
        a.c.open('history');
        const note = a.all().find(e => typeof e.className === 'string' && e.className.includes('lm-cmp-note'))!;
        note.value = 'draft one'; fire(note, 'input');
        a.c.open('history');
        assert.equal(a.all().find(e => typeof e.className === 'string' && e.className.includes('lm-cmp-note'))!.value, 'draft one', 'R26: a redraw keeps the typed note');
        a.c.stop();
    });
    await sub('R25 the current session\'s star counts', () => {
        const a = tab(new Map<string, string>());
        a.session.current = { nick: '', tag: '', server: 'curr1', region: 'EU', mode: ':ffa', at: clock.now };
        a.session.history = Array.from({ length: 19 }, (_, i) => ({ nick: '', tag: '', server: 'fav' + i, region: 'EU', mode: ':ffa', fav: true }) as Record<string, unknown>)
            .concat([{ nick: '', tag: '', server: 'cand1', region: 'EU', mode: ':ffa' }]);
        a.c.open('history');
        fire(a.all().find(e => e.className === 'lm-cmp-star'), 'click');
        const stars = a.all().filter(e => e.className === 'lm-cmp-star');
        fire(stars[stars.length - 1], 'click');
        const favs = a.session.history.filter(e => e['fav']).length + (a.session.current['fav'] ? 1 : 0);
        assert(favs === 20 && a.session.current['fav'] === true && !a.session.history.some(e => e['server'] === 'cand1' && e['fav']), 'R25: the current session\'s star counts toward the 20 (' + favs + ')');
        a.c.stop();
    });
    await sub('R23 Clear all', () => {
        const a = tab(new Map<string, string>());
        a.session.current = { nick: '', tag: '', server: 'curr1', region: 'EU', mode: ':ffa', at: clock.now };
        a.session.history = [{ nick: '', tag: '', server: 'old1', region: 'EU', mode: ':ffa' }];
        a.c.open('history');
        fire(a.button('Clear all'), 'click');
        assert(a.session.current['server'] === '' && a.rows() === 0, 'R23: Clear all removes the current session too');
        a.c.stop();
    });
    await sub('R24 a failed second write leaves the stored pair as it was', () => {
        const src = js.slice(js.indexOf('function lmSaveSession()'), js.indexOf('win.LM_Session = {'));
        const ls = new Map<string, string>([['LM_Server_History', '[]'], ['LM_Server_Current', '{"server":"latest1"}']]);
        const win = { LM_Session: { current: { server: 'new1' }, history: [{ server: 'latest1' }] } };
        const rc = vm.createContext({
            win, JSON, ldaHistoryCap: fnOf('ldaHistoryCap'),
            localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { if (k === 'LM_Server_Current') throw new Error('QuotaExceededError'); ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } }
        });
        vm.runInContext(src, rc);
        const ok = vm.runInContext('lmSaveSession()', rc) as unknown;
        assert(ok === false && ls.get('LM_Server_History') === '[]', 'the history is not written without its current session');
    });
    assert.deepEqual(failed, [], 'every review case passes');
});

check('LMTiny\'s ad loader runs without googletag (an ad blocker) after its tries', () => {
    // its ad loader and the counters it shares, run alone: no googletag ever appears on the page
    const src = readRepo('LMexpress/addons/LMTiny.user.js');
    const start = src.indexOf('var adData = '), end = src.indexOf('function checkSwift()');
    assert(start > 0 && end > start, 'the ad loader is found');
    const timers: Array<() => void> = [];
    const el = (): Record<string, unknown> => ({ style: { display: '' }, innerHTML: '', appendChild() { } });
    const nodes: Record<string, Record<string, unknown>> = { as0: el(), as1: el(), as2: el() };
    const g = vm.createContext({
        document: { getElementById: (id: string) => nodes[id] || null, querySelectorAll: () => [nodes['as0'], nodes['as1'], nodes['as2']], createElement: el },
        setTimeout: (f: () => void) => timers.push(f), checkSwift() { }
    }) as Record<string, unknown>;
    g['window'] = g;
    g['disableAutoSpawn'] = (): void => { (g['adData'] as { adBlock?: boolean }).adBlock = true; };
    vm.runInContext(src.slice(start, end), g);
    for (let i = 0; i < 200 && timers.length; i++) timers.shift()!();
    const loadTrDiv = g['loadTrDiv'] as () => void;
    loadTrDiv(); loadTrDiv(); // the overlay observer and the AFK loop call it again: the adsense step and the later ones
    for (let i = 0; i < 20 && timers.length; i++) timers.shift()!();
    const adData = g['adData'] as { check: number; count: number; adBlock?: boolean };
    assert.equal(adData.adBlock, true, 'auto respawn is turned off for an ad blocker');
    assert(adData.count >= 3, 'each call after the tries went through');
});

check('LMtoAgartool shows AgarTool minimap chat escaped once and takes names that are not strings', () => {
    // Runs the published bridge on a stub page (jQuery calls chain, timers run in order) and feeds its
    // minimap_command what the AgarTool minimap server relays from other players.
    const src = readRepo('LMexpress/addons/compatibility/LMtoAgartool.js');
    const timers: Array<() => void> = [];
    const toasts: string[] = [];
    const chain: unknown = new Proxy(function (): void { }, {
        get: (_t, k) => (k === 'length' ? 0 : k === 'is' || k === 'hasClass' ? () => false : k === 'val' ? () => '' : () => chain),
        apply: () => chain
    });
    const $ = Object.assign(function (): unknown { return chain; }, {
        extend: (t: object, ...s: object[]) => Object.assign(t, ...s), Event: () => ({})
    });
    const canvas = { width: 200, height: 200, getContext: () => new Proxy({}, { get: () => () => { }, set: () => true }) };
    const toastr = { success: (h: string) => toasts.push(h), warning: (h: string) => toasts.push(h), error: (h: string) => toasts.push(h) };
    const win: Record<string, unknown> = { localStorage: {}, toastr };
    win['window'] = win;
    const ctx = vm.createContext({
        window: win, toastr, $, jQuery: $, console: { log() { }, group() { }, groupEnd() { }, warn() { } },
        document: { getElementById: (id: string) => (id === 'top5-hud' ? {} : id === 'ao2t-minimap' ? canvas : null), head: { appendChild() { } }, createElement: () => ({}) },
        setTimeout: (f: () => void) => timers.push(f), clearTimeout() { }, setInterval: () => 0, clearInterval() { },
        isLegendExpress: () => 'True'
    });
    vm.runInContext(src, ctx);
    for (let i = 0; i < 20 && timers.length; i++) timers.shift()!();
    const my = (win['ao2t'] as { my: { minimap_command(c: unknown): void; ogarMinimapUpdate(): void } } | undefined)?.my;
    assert(my, 'the bridge exposes window.ao2t');
    toasts.length = 0;
    my.minimap_command({ name: 'chat', socketID: 's1', playerName: 'Tom & Jerry', message: 'a < b' });
    assert.equal(toasts.length, 1, 'a chat line is shown as a toast while the chat box is hidden');
    assert(toasts[0]!.includes('Tom &amp; Jerry: a &lt; b'), 'the nick and message are escaped once: ' + toasts[0]);
    // what another client sent need not be a string: a number neither throws here nor in every minimap update
    my.minimap_command({ name: 'chat', socketID: 's1', playerName: 7, message: 5 });
    my.minimap_command({ name: 'command', socketID: 's1', playerName: 'x' });
    my.minimap_command(null);
    my.minimap_command({ name: 'add', socketID: 's2', playerName: 5, x: 0, y: 0 });
    my.ogarMinimapUpdate();
});

check('#132 batch 1: changelog, galleries, party/history HTML & locale integrity', () => {
    const changelogJs = readRepo('lib/lm-news-changelog.js');
    assert.match(changelogJs, /AbortController/, 'WEB-016: bounded fetch abort deadline');
    assert.match(changelogJs, /list\.appendChild\(frag\);\s*shown\s*=\s*nextShown;/, 'WEB-017: advance shown only after DOM append');

    const galleriesJs = readRepo('lib/lm-public-galleries.js');
    assert.match(galleriesJs, /stillCurrent\s*&&\s*!stillCurrent\(\)/, 'WEB-095: abort stale clipboard fallback before fallbackCopy');
    assert.match(galleriesJs, /retryFailed|lm-skin-retry/, 'WEB-020: bounded retry control for failed skin tiles');
    assert.match(galleriesJs, /themesubmission/, 'WEB-021: theme catalog preserves tab URL state');

    const partyHtml = readRepo('Lc/LcPartyMode.html');
    assert(!/id\s*=\s*["']TermsOfUseLicence["']/i.test(partyHtml), 'WEB-060: duplicate TermsOfUseLicence IDs removed from Party page');
    assert.match(partyHtml, /https:\/\/discord\.com\/invite\/JUfpR9k/, 'WEB-061: Party page links verified Discord invite');
    for (const file of fs.readdirSync(path.join(redirectRoot, 'languages')).filter(f => f.startsWith('lm-site-lc-articles-'))) {
        assert(!/TermsOfUseLicence/.test(fs.readFileSync(path.join(redirectRoot, 'languages', file), 'utf8')),
            'WEB-060: locale bundle ' + file + ' free of duplicate TermsOfUseLicence ID');
    }

    const histHtml = readRepo('Lc/Afewthings.html');
    assert.match(histHtml, /lc-history-frame lc-history-slideshow" title="Legend Clan Historical Slideshow" loading="lazy"/, 'WEB-063: responsive lazy slideshow');
    assert.match(histHtml, /youtube-nocookie\.com\/embed\/t1aCrp0vyZc/, 'WEB-063: privacy-friendly deferred YouTube embeds');
    assert(!/<a><br>/.test(histHtml), 'WEB-063: malformed closing anchors fixed');

    const indexHtml = readRepo('index.html');
    assert.match(indexHtml, /href="\/LMexpress\/mobileApp\/"[^>]*>.*Install iOS App/, 'WEB-019: easy iOS install page link');
    assert.match(indexHtml, /build-typescript\.js --write/, 'WEB-018: modern TS build step in Quick start');
});

check('#132 batch 2a: Themes download (WEB-042..045) & Skin Rotator hardening (WEB-005..015)', () => {
    const themeHtml = readRepo('themes/index.html');
    const themeJs = readRepo('lib/lm-themes-page.js');
    assert.match(themeHtml, /id="lm-theme-status"[^>]*role="status"/, 'WEB-042: themes status live region in HTML');
    type FakeButton = { attrs: Map<string, string>; setAttribute: (k: string, v: string) => void; removeAttribute: (k: string) => void; parentNode: FakeEl };
    type FakeEl = {
        id: string;
        value: string;
        textContent: string;
        hidden: boolean;
        style: Record<string, string>;
        children: FakeEl[];
        attrs: Map<string, string>;
        listeners: Map<string, Array<(ev?: unknown) => void>>;
        className: string;
        parentNode: FakeEl | null;
        nextSibling: FakeEl | null;
        setAttribute: (k: string, v: string) => void;
        removeAttribute: (k: string) => void;
        getAttribute: (k: string) => string | null;
        appendChild: (c: FakeEl) => FakeEl;
        insertBefore: (n: FakeEl, ref: FakeEl | null) => FakeEl;
        addEventListener: (t: string, fn: (ev?: unknown) => void) => void;
        dispatch: (t: string) => void;
        click: () => void;
    };
    const mkEl = (id = '', tag = 'div'): FakeEl => {
        const node: FakeEl = {
            id, value: '', textContent: '', hidden: false, style: {}, children: [], attrs: new Map(),
            listeners: new Map(), className: '', parentNode: null, nextSibling: null,
            setAttribute(k, v) { this.attrs.set(k, String(v)); },
            removeAttribute(k) { this.attrs.delete(k); },
            getAttribute(k) { return this.attrs.get(k) ?? null; },
            appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
            insertBefore(n) { n.parentNode = this; this.children.push(n); return n; },
            addEventListener(t, fn) { const list = this.listeners.get(t) ?? []; list.push(fn); this.listeners.set(t, list); },
            dispatch(t) { for (const fn of this.listeners.get(t) ?? []) fn({ target: this }); },
            click() { this.dispatch('click'); }
        };
        (node as unknown as { __tag: string }).__tag = tag;
        return node;
    };
    class FakeTextArea {
        id: string;
        value = '';
        listeners = new Map<string, Array<() => void>>();
        constructor(id: string) { this.id = id; }
        addEventListener(t: string, fn: () => void): void {
            const list = this.listeners.get(t) ?? [];
            list.push(fn);
            this.listeners.set(t, list);
        }
        setInput(v: string): void {
            this.value = v;
            for (const fn of this.listeners.get('input') ?? []) fn();
        }
    }
    const section = mkEl('themesubmission');
    const importEl = new FakeTextArea('import-settings');
    const exportEl = new FakeTextArea('export-settings');
    const btnEl = mkEl('lm-theme-download', 'button') as unknown as FakeEl & FakeButton;
    const statusEl = mkEl('lm-theme-status', 'div');
    section.appendChild(btnEl);
    section.appendChild(statusEl);
    const byId = new Map<string, unknown>([
        ['import-settings', importEl],
        ['export-settings', exportEl],
        ['lm-theme-download', btnEl],
        ['lm-theme-status', statusEl]
    ]);
    const snezCalls: Array<{ userid: string; timeoutMs: number | undefined; cb: (x: { status: number; responseText: string }) => void }> = [];
    const themeCtx: Record<string, unknown> = {
        HTMLTextAreaElement: FakeTextArea,
        document: {
            readyState: 'complete',
            getElementById: (id: string) => byId.get(id) ?? null,
            createElement: (tag: string) => mkEl('', tag),
            addEventListener: () => undefined
        },
        getSNEZ: (_srv: string, userid: string, _pw: string, cb: (x: { status: number; responseText: string }) => void, timeoutMs?: number) => {
            snezCalls.push({ userid, timeoutMs, cb });
        },
        lmT: (k: string, args?: unknown[]) => k + (args ? ':' + args.join(',') : ''),
        window: {} as Record<string, unknown>
    };
    themeCtx['window'] = themeCtx;
    vm.runInNewContext(themeJs, themeCtx);
    const runDl = themeCtx['SNEZOgarDownload'] as () => void;

    // WEB-044: raw JSON with '%' must NOT be URI-decoded
    const rawWithPct = JSON.stringify({ theme: 'neon', note: '50% off %22ok%22 %u0041' });
    importEl.setInput('userA');
    runDl();
    assert.equal(snezCalls[0].timeoutMs, 10000, 'WEB-042: 10s timeout passed to getSNEZ');
    assert.equal(btnEl.getAttribute('aria-busy'), 'true', 'WEB-042: busy indicator set');
    snezCalls[0].cb({ status: 200, responseText: rawWithPct });
    assert.equal(exportEl.value, rawWithPct, 'WEB-044: raw JSON with % signs preserved intact');
    assert.equal(btnEl.getAttribute('aria-busy'), null, 'WEB-042: busy cleared');

    // WEB-043 & WEB-045: out-of-order overlap (A then B; B resolves, then stale A fails/resolves) + input edit invalidation
    importEl.setInput('userB');
    assert.equal(exportEl.value, '', 'WEB-045: editing ID clears previous theme output');
    runDl(); // call 1 = userB
    importEl.setInput('userC');
    runDl(); // call 2 = userC
    snezCalls[2].cb({ status: 200, responseText: encodeURIComponent(JSON.stringify({ owner: 'C' })) });
    assert.equal(exportEl.value, JSON.stringify({ owner: 'C' }), 'WEB-044: legacy URI-encoded JSON decoded');
    snezCalls[1].cb({ status: 404, responseText: '' });
    assert.equal(exportEl.value, JSON.stringify({ owner: 'C' }), 'WEB-043: stale 404 for userB cannot clear userC');
    snezCalls[1].cb({ status: 200, responseText: JSON.stringify({ owner: 'STALE_B' }) });
    assert.equal(exportEl.value, JSON.stringify({ owner: 'C' }), 'WEB-043: stale 200 for userB ignored');

    // WEB-045 & WEB-042: network error clears previous value and offers Retry
    runDl(); // call 3 = userC
    snezCalls[3].cb({ status: 0, responseText: '' });
    assert.equal(exportEl.value, '', 'WEB-045: network error leaves no stale theme');
    assert.equal(statusEl.getAttribute('data-state'), 'error');
    const retryBtn = statusEl.children.find(c => c.className.includes('lm-theme-retry'));
    assert(retryBtn, 'WEB-042: retry button shown on network failure');
    retryBtn.click();
    assert.equal(snezCalls.length, 5, 'WEB-042: retry re-triggers download');
    // Blank ID clears previous output
    snezCalls[4].cb({ status: 200, responseText: JSON.stringify({ owner: 'C2' }) });
    importEl.value = '   ';
    runDl();
    assert.equal(exportEl.value, '', 'WEB-045: blank ID clears previous output');

    // Skin Rotator hardening checks (WEB-005..015) on compiled JS
    const rotatorJs = readRepo('skins/skinrotator-page.js');
    assert(!/innerHTML\s*\+=/.test(rotatorJs), 'WEB-015: no innerHTML += concatenation in rotator');
    assert(!/javascript:void\(0\)/.test(rotatorJs), 'WEB-015: no javascript:void(0) links');
    assert(!/on(?:click|error)=/.test(rotatorJs), 'WEB-015: no inline HTML event strings');
    assert.match(rotatorJs, /JSON\.stringify/, 'WEB-015: structured serialization in exports');

    // Run dedicated Skin Rotator environment tests for index 0, pagination 101->2, 0->0, storage failure, unresolved legacy ss, failed copy
    const skinsPayload = (n: number, customZero?: { productId: string; image: string }) => JSON.stringify({
        gameConfig: {
            'Gameplay - Equippable Skins': Array.from({ length: n }, (_, i) =>
                i === 0 && customZero ? customZero : { productId: 'skin_r' + i, image: 'r/' + i + '.png' }
            )
        }
    });
    const srvUrl = 'https://api.legendmod.ml/lm-settings';
    const repoUrl = 'agario/live/versions.json';
    // Helper runner via rotatorEnv
    const mkRot = (opts: Record<string, unknown> = {}) => rotatorEnv([
        readRepo('LMexpress/modules/server/snez-api.js'),
        readRepo('LMexpress/modules/server/agar-versions.js'),
        rotatorJs,
        readRepo('skins/skinrotator-year.js')
    ], opts);

    // 1. WEB-005 + WEB-013: index 0 included & toggleable; 101 items -> 2 non-empty pages; 0 items -> 0 pages
    const r101 = mkRot();
    r101.reply(srvUrl, 200, JSON.stringify({ a: 'v16/10/' }));
    r101.reply(repoUrl, 200, JSON.stringify(['v16/10/']));
    r101.reply('https://configs-web.agario.miniclippt.com/live/v16/10/GameConfiguration.json', 200, skinsPayload(101));
    assert.equal(r101.errors.length, 0);
    const pages101 = r101.root.querySelectorAll('.page')[0].querySelectorAll('a.pagenum,a.pagenumActive');
    assert.equal(pages101.length, 2, 'WEB-013: 101 skins yield 2 pages (including page 2)');
    r101.click(pages101[1]);
    assert.equal(r101.root.getElementById('result')?.querySelectorAll('.div').length, 1, 'WEB-013: page 2 holds index 0 item cleanly');
    const div0 = r101.el('div0');
    r101.click(div0);
    assert(r101.el('textarea').value.includes('"r0"'), 'WEB-005: index 0 is selectable and exports properly');

    // Empty catalogue -> 0 pages, no crash on #clear
    r101.reply('https://configs-web.agario.miniclippt.com/live/v16/10/GameConfiguration.json', 200, skinsPayload(0));
    assert.equal(r101.root.querySelectorAll('.page')[0].querySelectorAll('a.pagenum,a.pagenumActive').length, 0, 'WEB-013: 0 skins yield 0 pages');
    r101.click(r101.el('clear'));
    assert.equal(r101.errors.length, 0, 'WEB-010: clear on empty catalogue does not throw');

    // 2. WEB-011 + WEB-012: stable cross-page restore & unresolved numeric index disclosure
    const rBadLegacy = mkRot({ storage: { ss: '3,9', speed: '150', si: 'x', sa: 'y' } });
    rBadLegacy.reply(srvUrl, 404, '');
    rBadLegacy.reply(repoUrl, 200, JSON.stringify(['v16/20/']));
    rBadLegacy.reply('https://configs-web.agario.miniclippt.com/live/v16/20/GameConfiguration.json', 200, skinsPayload(120));
    const bannerText = rBadLegacy.root.getElementById('lm-rotator-status')?.text ?? rBadLegacy.root.getElementById('lm-rotator-status')?.children?.[0]?.text ?? '';
    assert(bannerText.includes('2') || rBadLegacy.el('textarea').value === '', 'WEB-012: numeric ss without matching version does not silently select wrong skins');

    // Stable ID cross-page persistence across reload even if page/order shifted
    const rPage2 = mkRot();
    rPage2.reply(srvUrl, 404, '');
    rPage2.reply(repoUrl, 200, JSON.stringify(['v16/20/']));
    rPage2.reply('https://configs-web.agario.miniclippt.com/live/v16/20/GameConfiguration.json', 200, skinsPayload(120));
    rPage2.click(rPage2.el('div110'));
    rPage2.click(rPage2.root.querySelectorAll('.page')[0].querySelectorAll('a.pagenum')[0]); // page 2
    rPage2.click(rPage2.el('div5'));
    assert(rPage2.el('textarea').value.includes('"r110"') && rPage2.el('textarea').value.includes('"r5"'), 'WEB-011: cross-page multi-skin selection exports all images');

    // 3. WEB-008 + WEB-009: throwing localStorage tolerated + failed version switch preserves prior catalogue
    const rFail = mkRot({ storage: null });
    rFail.reply(srvUrl, 404, '');
    rFail.reply(repoUrl, 200, JSON.stringify(['v16/10/', 'v16/20/']));
    rFail.reply('https://configs-web.agario.miniclippt.com/live/v16/20/GameConfiguration.json', 200, skinsPayload(10));
    rFail.click(rFail.el('div5'));
    const beforeVal = rFail.el('textarea').value;
    rFail.el('ss-select-agarVersionDestinations').selectedIndex = 0;
    rFail.inline("changeFunction()");
    rFail.reply('https://configs-web.agario.miniclippt.com/live/v16/10/GameConfiguration.json', 500, 'err');
    assert.equal(rFail.el('textarea').value, beforeVal, 'WEB-008/009: failed replacement preserves prior selection and output');
    assert.equal(rFail.errors.length, 0, 'WEB-009: throwing storage produces zero uncaught errors');

    // 4. WEB-015 + WEB-006 + WEB-007: quote/HTML metacharacters safely escaped via JSON.stringify, failed copy no green, tab click preserves selection
    rFail.language({ 'site.skinrotator.codeOutdated': 'Quote "x" `y` ${z} \\ line\nnext' });
    rFail.click(rFail.el('tm'));
    const tmOut = rFail.el('textarea').value;
    assert(tmOut.startsWith('// ==UserScript=='), 'WEB-007: tm tab activated cleanly');
    assert.doesNotThrow(() => new vm.Script(tmOut, { filename: 'exported-tm.user.js' }), 'WEB-015: exported TM script with quotes/backticks parses cleanly');
    rFail.click(rFail.el('copy'));
    assert.equal(rFail.el('copy').style['background'], '#00FF00', 'WEB-006: copy with mock execCommand sets success background');
    // Failed copy (empty textarea) must NOT show green success
    rFail.click(rFail.el('clear'));
    rFail.click(rFail.el('copy'));
    assert.notEqual(rFail.el('copy').style['background'], '#00FF00', 'WEB-006: failed empty copy does not show fake green');
});

checkAsync('#132 batch 2b: Skin Checker hardening (WEB-022..029, WEB-040..041, WEB-053..058, WEB-096..107)', async () => {
    const checkerHtml = readRepo('skins/skinchecker.html');
    const checkerJs = readRepo('skins/skinchecker-page.js');

    // Structural & contract assertions across fixed functions
    assert.match(checkerJs, /probeCanvas2D/, 'WEB-102: guarded canvas 2D probe');
    assert.match(checkerJs, /lastKeyFailed/, 'WEB-101: tracked colour-key failure flag');
    assert.match(checkerJs, /if \(!ks\.ok\)[\s\S]*if \(strictCutout\)\s*throw new Error\('colour-key failed'\)/, 'WEB-101: export rejects silent colour-key bypass');
    assert.match(checkerJs, /seekIn\.max = String\(finiteDur\);\s*seekIn\.disabled = finiteDur <= 0;/, 'WEB-056: durationchange updates seek max and live disabled state');
    assert.match(checkerJs, /addEventListener\('error'[\s\S]*videoSourceFailed/, 'WEB-057: active video error handler');
    assert.match(checkerJs, /setAttribute\('data-lm-disposed', '1'\)/, 'WEB-057: intentional release marked to suppress false errors');
    assert.match(checkerJs, /classifyMediaUrl/, 'WEB-024: shared URL media classifier for manual load and query preload');
    assert.match(checkerJs, /runMediaStep/, 'WEB-104: synchronous trigger wrapped inside media waiter');
    assert.match(checkerJs, /function runPlayStep[\s\S]*video\.play\(\)[\s\S]*await runPlayStep\(video, signal\);[\s\S]*activeRecorder\.start\(250\)/, 'WEB-103: playback confirmed before MediaRecorder start');
    assert.match(checkerJs, /var outName = fileName\([\s\S]*?encodePng\(canvas\)/, 'WEB-029/058: export names captured before encoding');
    assert.match(checkerJs, /draftSuspended = true/, 'WEB-098: draft restore/clear suspends autosave without erasing preference prematurely');
    assert.match(checkerJs, /addEventListener\('beforeunload'/, 'WEB-022: conditional unsaved navigation warning');
    assert.match(checkerJs, /isValidProjectShape[\s\S]*kind !== 'snapshot' \|\| mode === 'image'/, 'WEB-106: unified snapshot/mode invariant');
    assert.match(checkerJs, /makePortableBlob/, 'WEB-096: portable MIME inferred/normalized on project capture');
    assert.match(checkerJs, /skippedProjects[\s\S]*backupPartialNonPortable/, 'WEB-097: single nonportable record disclosed rather than blocking collection backup');
    assert.match(checkerJs, /zipCrc32\(b\.subarray\(off \+ 4, crcPos\)\)[\s\S]*idatBytes[\s\S]*seenIend[\s\S]*decodePngBlob/, 'WEB-053: full PNG CRC/IDAT/IEND/zlib/pixel chunk validation');
    assert.match(checkerJs, /if \(!url \|\| !srcSnap\)|if \(seq === loadSeq && currentSource ===/, 'WEB-028: clipboard completion validates current source');
    assert.match(checkerJs, /latestIdx = next\.findIndex[\s\S]*styleConflict/, 'WEB-100: re-reads style library after confirm()');

    // Runtime harness built directly from skinchecker.html control IDs
    const tagById = new Map<string, string>();
    for (const m of checkerHtml.matchAll(/<(canvas|select|input|button|output|progress|div|span|details|section|p|h[1-6]|a|img|video)\b[^>]*\bid="([^"]+)"/gi)) {
        if (!tagById.has(m[2])) tagById.set(m[2], m[1].toLowerCase());
    }
    function runCheckerEnv(opts: {
        noCanvas?: boolean;
        idbOpen?: (onReq: {
            req: Record<string, unknown>;
            attempt: number;
        }) => void;
        storage?: Record<string, string>;
    }) {
        const elems = new Map<string, MiniHtml>();
        const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
        const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const winListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const store = new Map(Object.entries(opts.storage ?? {}));
        const closedDbs: unknown[] = [];

        class CkEl extends MiniHtml {
            playbackRate = 1;
            files: unknown[] = [];
            valueAsNumber = 0;
            checked = false;
            override dispatch(ev: MiniEvent): void {
                for (let n: MiniEl | null = this; n; n = n.parent) {
                    for (const fn of n.listeners[ev.type] || []) fn.call(n, ev);
                }
            }
            getContext(kind: string): unknown {
                if (kind !== '2d') return null;
                if (opts.noCanvas) return null;
                return {
                    filter: 'none',
                    imageSmoothingEnabled: true,
                    imageSmoothingQuality: 'high',
                    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
                    beginPath() {}, arc() {}, rect() {}, clip() {}, clearRect() {},
                    fillRect() {}, stroke() {}, setTransform() {}, setLineDash() {},
                    drawImage() {}, fillText() {}, strokeText() {}, moveTo() {}, lineTo() {},
                    fill() {}, getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
                    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
                    putImageData() {},
                    createLinearGradient: () => ({ addColorStop() {} }),
                    createRadialGradient: () => ({ addColorStop() {} })
                };
            }
            toBlob(cb: (b: Blob | null) => void, mime = 'image/png'): void { cb(new Blob([new Uint8Array([1, 2, 3])], { type: mime })); }
            toDataURL(): string { return 'data:image/png;base64,AA=='; }
            getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 320 }; }
            blur() {}
            /* ChildNode.after: an element of the page gets a row as its parent on first use */
            after(n: MiniEl): void {
                if (!this.parent) new CkEl('div').appendChild(this);
                const p = this.parent!;
                n.remove(); n.parent = p; p.children.splice(p.children.indexOf(this) + 1, 0, n);
            }
        }

        for (const [id, tag] of tagById) {
            const el = new CkEl(tag, { id });
            if (tag === 'select') el.value = id === 'export-size' ? '512' : id === 'export-format' ? 'png' : 'auto';
            if (tag === 'input' && id === 'webp-quality') el.value = '90';
            if (tag === 'input' && id === 'webp-target') el.value = '0';
            elems.set(id, el);
        }

        let openAttempt = 0;
        const indexedDB = opts.idbOpen ? {
            open() {
                openAttempt++;
                const req: Record<string, unknown> = { result: null, error: new Error('idb') };
                const attempt = openAttempt;
                Promise.resolve().then(() => opts.idbOpen!({ req, attempt }));
                return req;
            }
        } : undefined;

        const ctx: Record<string, unknown> = {
            document: {
                readyState: 'complete',
                hidden: false,
                activeElement: null,
                body: new CkEl('body'),
                getElementById: (id: string) => elems.get(id) ?? null,
                createElement: (tag: string) => new CkEl(tag),
                querySelectorAll: () => [],
                addEventListener: (t: string, fn: () => void) => { (docListeners[t] ||= []).push(fn); }
            },
            location: { href: 'https://www.legendmod.ml/skins/skinchecker.html', search: '', hash: '' },
            HTMLElement: miniTagClass(''), HTMLCanvasElement: miniTagClass('canvas'),
            HTMLSelectElement: miniTagClass('select'), HTMLInputElement: miniTagClass('input'),
            HTMLButtonElement: miniTagClass('button'), HTMLOutputElement: miniTagClass('output'),
            HTMLProgressElement: miniTagClass('progress'), HTMLImageElement: miniTagClass('img'),
            HTMLVideoElement: miniTagClass('video'), HTMLAnchorElement: miniTagClass('a'),
            HTMLDetailsElement: miniTagClass('details'),
            HTMLMediaElement: { HAVE_CURRENT_DATA: 2 },
            localStorage: {
                getItem: (k: string) => store.get(k) ?? null,
                setItem: (k: string, v: string) => { store.set(k, String(v)); },
                removeItem: (k: string) => { store.delete(k); }
            },
            indexedDB,
            crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111', getRandomValues: (a: Uint8Array) => a, subtle: { digest: async () => new Uint8Array(32).buffer } },
            lmT: (k: string) => k,
            setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms: Number(ms), cleared: false }); return timers.length; },
            clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
            setInterval: () => 1, clearInterval: () => undefined,
            addEventListener: (t: string, fn: () => void) => { (winListeners[t] ||= []).push(fn); },
            performance: { now: () => 100 },
            Image: class { onload: unknown = null; onerror: unknown = null; set src(_: string) {} removeAttribute() {} },
            AbortController, URL, Blob, File, Uint8Array, Uint32Array, DataView, TextEncoder, TextDecoder, atob, btoa, navigator: {},
            Event: MiniDomEvent,
            window: {} as Record<string, unknown>
        };
        ctx['window'] = ctx;
        vm.runInNewContext(checkerJs, ctx, { filename: 'skinchecker-page.js' });
        return { elems, timers, store, closedDbs, fireTimeout: (ms: number) => {
            for (const t of timers) if (!t.cleared && t.ms === ms) { t.cleared = true; t.fn(); }
        } };
    }

    // 1. WEB-102: null canvas context initializes cleanly with disabled exports & canvasUnavailable notice
    const noCv = runCheckerEnv({ noCanvas: true });
    assert.equal(noCv.elems.get('status')?.getAttribute('data-i18n'), 'site.skins.skinchecker.canvasUnavailable', 'WEB-102: unavailable canvas status set cleanly');
    assert.equal(noCv.elems.get('download-btn')?.disabled, true, 'WEB-102: download disabled without canvas');
    assert.equal(noCv.elems.get('batch-run')?.disabled, true, 'WEB-102: batch disabled without canvas');

    // 2. WEB-040 + WEB-041 + WEB-107: IDB open timeout does NOT permanently cache null & late onsuccess never calls migrateLegacy; read failure shows unavailable UI + Retry
    let readShouldFail = true;
    const closedList: string[] = [];
    const reqByAttempt: Array<Record<string, unknown>> = [];
    const fakeDb = (id: string) => ({
        objectStoreNames: { contains: () => true },
        close() { closedList.push(id); },
        transaction(_store: string, _mode: string) {
            const tx: Record<string, unknown> = {
                abort() { (tx['onabort'] as (() => void) | undefined)?.(); },
                objectStore: () => ({
                    put: () => ({}),
                    getAll: () => {
                        const r: Record<string, unknown> = {};
                        Promise.resolve().then(() => {
                            if (readShouldFail && _mode === 'readonly') {
                                r['error'] = new Error('read failed');
                                (r['onerror'] as (() => void) | undefined)?.();
                            } else {
                                r['result'] = [];
                                (r['onsuccess'] as (() => void) | undefined)?.();
                                Promise.resolve().then(() => { (tx['oncomplete'] as (() => void) | undefined)?.(); });
                            }
                        });
                        return r;
                    },
                    get: () => {
                        const r: Record<string, unknown> = {};
                        Promise.resolve().then(() => {
                            r['result'] = undefined;
                            (r['onsuccess'] as (() => void) | undefined)?.();
                            Promise.resolve().then(() => { (tx['oncomplete'] as (() => void) | undefined)?.(); });
                        });
                        return r;
                    }
                })
            };
            return tx;
        }
    });
    const dbEnv = runCheckerEnv({
        storage: { lmSkinCheckerSaved: JSON.stringify([{ n: 'LegacyOne', d: 'data:image/png;base64,AA==', t: 1 }]) },
        idbOpen: ({ req, attempt }) => {
            reqByAttempt.push(req);
            if (attempt >= 2) {
                req['result'] = fakeDb('db-' + attempt);
                (req['onsuccess'] as (() => void) | undefined)?.();
            }
        }
    });
    await Promise.resolve();
    // Expire attempt #1 via 3000ms timer, then deliver late onsuccess for expired attempt #1
    dbEnv.fireTimeout(3000);
    await new Promise(r => setImmediate(r));
    reqByAttempt[0]['result'] = fakeDb('expired-db-1');
    (reqByAttempt[0]['onsuccess'] as (() => void) | undefined)?.();
    await new Promise(r => setImmediate(r));
    assert(closedList.includes('expired-db-1'), 'WEB-041: expired late DB connection closed immediately');
    assert(dbEnv.store.has('lmSkinCheckerSaved'), 'WEB-041: expired attempt must NEVER migrate/delete legacy list');

    // Retry attempt #2 succeeds in opening DB (WEB-040), but readCollection rejects -> unavailable UI + Retry (WEB-107)
    dbEnv.elems.get('saved-search')?.dispatch(new MiniEvent('input', dbEnv.elems.get('saved-search')!));
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));
    assert(closedList.includes('expired-db-1') && !closedList.includes('db-2'), 'WEB-040: retry opens new DB connection after earlier timeout');
    assert.equal(dbEnv.elems.get('collection-budget')?.textContent, 'site.skins.skinchecker.collectionUnavailable', 'WEB-107: readCollection failure updates budget & avoids masquerading as empty legacy list');
    const colRetryBtn = dbEnv.elems.get('saved-list')?.querySelector('.studio-collection-retry');
    assert(colRetryBtn instanceof MiniHtml, 'WEB-107: Retry button offered when collection read fails');

    // Recover on Retry click when readCollection succeeds
    readShouldFail = false;
    colRetryBtn.click();
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));
    assert.equal(dbEnv.elems.get('collection-budget')?.textContent, 'site.skins.skinchecker.budget', 'WEB-107: Retry recovers collection budget and view');

    // 3. WEB-053: 33-byte fake PNG with magic + 13-byte IHDR 512x512 + zero remainder rejected by restoreCollection
    const fakePng = new Uint8Array(33);
    const dv = new DataView(fakePng.buffer);
    dv.setUint32(0, 0x89504e47); dv.setUint32(4, 0x0d0a1a0a); dv.setUint32(8, 13); dv.setUint32(12, 0x49484452);
    dv.setUint32(16, 512); dv.setUint32(20, 512);
    const hdr = new TextEncoder().encode(JSON.stringify({ v: 1, items: [{ id: 'bad-png', n: 'Bad', t: 1, favorite: false, image: fakePng.length, thumb: fakePng.length, project: 0 }] }));
    const pref = new Uint8Array(12);
    pref.set(new TextEncoder().encode('LMCOLL1\n'));
    new DataView(pref.buffer).setUint32(8, hdr.length, true);
    const colFileInput = dbEnv.elems.get('collection-file') as unknown as { files: unknown[]; dispatch: (e: unknown) => void };
    colFileInput.files = [new Blob([pref, hdr, fakePng, fakePng], { type: 'application/octet-stream' })];
    colFileInput.dispatch(new MiniEvent('change', dbEnv.elems.get('collection-file')!));
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));
    assert.equal(dbEnv.elems.get('status')?.textContent, 'site.skins.skinchecker.backupInvalid', 'WEB-053: structurally invalid 33-byte PNG rejected by collection restore');

    // HEX colour fields of the skin border pickers (owner order 2026-12-14): off by default, a page switch, parse, validate, two-way sync
    {
        const hexOf = (env: ReturnType<typeof runCheckerEnv>, id: string): MiniHtml | null =>
            (env.elems.get(id)?.parent?.children.find(c => c.id === id + '-hex') as MiniHtml | undefined) ?? null;
        const ev = (el: MiniHtml, type: string, key = ''): void => el.dispatch(new MiniEvent(type, el, { key }));
        const typeHex = (field: MiniHtml, v: string): void => { field.value = v; ev(field, 'input'); };
        const hx = runCheckerEnv({});
        const toggle = hx.elems.get('hex-fields')! as MiniHtml & { checked: boolean }, border = hx.elems.get('skin-border-color')!, second = hx.elems.get('border-second')!;
        assert.equal(toggle.checked, false, 'HEX: the switch is off by default');
        assert.equal(hexOf(hx, 'skin-border-color'), null, 'HEX: no field exists while the switch is off');
        assert.equal(hexOf(hx, 'border-second'), null, 'HEX: no gradient border field while off');
        toggle.checked = true; ev(toggle, 'change');
        assert.equal(hx.store.get('lmSkinStudioHexFields'), '1', 'HEX: turning it on is saved');
        const f1 = hexOf(hx, 'skin-border-color'), f2 = hexOf(hx, 'border-second');
        assert(f1 && f2, 'HEX: on without a reload: a field next to each border colour picker');
        assert.equal(f1.value, border.value, 'HEX: the field starts with the picker colour');
        assert.equal(f1.getAttribute('aria-label'), 'site.skins.skinchecker.hexCode: skin-border-color', 'HEX: labelled for screen readers (the harness inputs carry no aria-label)');
        typeHex(f1, 'ABC');
        assert.equal(border.value, '#aabbcc', 'HEX: #RGB without # expands and sets the picker');
        assert.equal(f1.getAttribute('aria-invalid'), null, 'HEX: a valid value is not marked');
        typeHex(f1, '#12345');
        assert.equal(f1.getAttribute('aria-invalid'), 'true', 'HEX: five digits are marked invalid');
        assert.equal(border.value, '#aabbcc', 'HEX: an invalid value is not applied; the last valid colour stays');
        typeHex(f1, '#11223344');
        assert.equal(border.value, '#aabbcc', 'HEX: no alpha on a colour picker (#RRGGBBAA is invalid)');
        typeHex(f1, 'zz00ff');
        assert.equal(f1.getAttribute('aria-invalid'), 'true', 'HEX: non-hex digits are invalid');
        ev(f1, 'keydown', 'Escape');
        assert.equal(f1.value, '#aabbcc', 'HEX: Escape shows the last valid colour again');
        assert.equal(f1.getAttribute('aria-invalid'), null, 'HEX: Escape clears the invalid mark');
        typeHex(f1, ' #00FF7f ');
        assert.equal(border.value, '#00ff7f', 'HEX: #RRGGBB, trimmed, any case');
        ev(f1, 'change');
        assert.equal(f1.value, '#00ff7f', 'HEX: Enter / leaving shows the normalised value');
        typeHex(f2, '#0F0');
        assert.equal(second.value, '#00ff00', 'HEX: the gradient border colour has its own field');
        second.value = '#123456'; ev(second, 'input');
        assert.equal(f2.value, '#123456', 'HEX: the picker writes back into its field');
        toggle.checked = false; ev(toggle, 'change');
        assert.equal(hexOf(hx, 'skin-border-color'), null, 'HEX: turning it off removes the fields');
        assert.equal(hexOf(hx, 'border-second'), null, 'HEX: both fields removed');
        assert.equal(hx.store.has('lmSkinStudioHexFields'), false, 'HEX: off is the default again (key removed)');
        const hxOn = runCheckerEnv({ storage: { lmSkinStudioHexFields: '1' } });
        assert.equal((hxOn.elems.get('hex-fields')! as MiniHtml & { checked: boolean }).checked, true, 'HEX: a saved switch is restored');
        assert(hexOf(hxOn, 'skin-border-color'), 'HEX: fields made at load when the switch was on');
    }
});

/* #146: the translation runtime of the game (languages/lm-i18n.js) and the pages (lib/lm-i18n.js), the real
 * built files in a vm: a fake document whose script tags are loaded or fail by hand, an in-memory storage,
 * the embedding window's postMessage recorded */
check('#146 i18n runtime: LM-SOFT-LANG-01, LM-B87, LM-B88, LM-B89, LM-B90', () => {
    interface FakeScript { src: string; onload: (() => void) | null; onerror: (() => void) | null; parentNode: { removeChild(): void }; fired?: boolean }
    interface RtApi {
        add(c: string, d: Record<string, string>, b?: string): void;
        setLang(c: unknown, opts?: unknown, cb?: (code: string, ok?: boolean) => void): boolean;
        lang(): string;
        onChange(fn: (c: string, p: string, f: string) => void): () => void;
    }
    const make = (file: string) => {
        const scripts: FakeScript[] = [], posts: Array<[unknown, string]> = [], msg: Array<(e: unknown) => void> = [], store: Record<string, string> = {};
        const parentWin = { postMessage: (m: unknown, o: string) => { posts.push([m, o]); } };
        const ctx: Record<string, unknown> = {
            document: {
                readyState: 'complete', currentScript: null, referrer: 'https://expanding.land/', body: null,
                getElementById: () => null, querySelectorAll: () => [], addEventListener: () => undefined,
                head: { appendChild: (s: FakeScript) => { scripts.push(s); } },
                documentElement: { setAttribute: () => undefined, appendChild: () => undefined },
                createElement: () => ({ src: '', charset: '', onload: null, onerror: null, parentNode: { removeChild: () => undefined }, setAttribute: () => undefined, appendChild: () => undefined })
            },
            location: { href: 'https://www.legendmod.ml/play.html', origin: 'https://www.legendmod.ml', pathname: '/play.html', search: '', hash: '' },
            navigator: { languages: ['en'], language: 'en' },
            localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); } },
            URL, atob, btoa, console: { error: () => undefined },
            parent: parentWin, opener: null,
            setTimeout: () => 0, clearTimeout: () => undefined,
            addEventListener: (ev: string, fn: (e: unknown) => void) => { if (ev === 'message') msg.push(fn); }
        };
        ctx['window'] = ctx;
        vm.runInNewContext(readRepo(file), ctx);
        /* the script tags not loaded yet: loaded (their file ran) or failed */
        const settle = (how: 'onload' | 'onerror'): void => {
            for (let i = 0; i < scripts.length; i++) { const s = scripts[i]; if (s.fired) continue; s.fired = true; const f = s[how]; if (f) f(); }
        };
        return { ctx, api: ctx['LMi18n'] as RtApi, scripts, posts, msg, parentWin, settle };
    };
    /* the game's runtime */
    const g = make('languages/lm-i18n.js');
    g.api.add('en', { 'x.hello': 'Hello' }, 'mod');
    /* LM-B88: the first explicit choice of the language shown (English, the browser's) is told to the embedding window once */
    g.api.setLang('en');
    const firstPosts = g.posts.length;
    g.api.setLang('en');
    assert.deepEqual([firstPosts, g.posts.length, JSON.stringify(g.posts[0])], [1, 1, JSON.stringify([{ type: 'lm-lang', lang: 1 }, 'https://expanding.land'])],
        'LM-B88: a first explicit choice of the shown language is told once to the embedding window, a repeat is not');
    /* #301: opt-in v2 owner receives explicit choices, not boot or legacy echoes.
     * The raw key is still owned by the persistence adapter, never directly
     * overwritten by the runtime when the adapter is installed. */
    const versioned = make('languages/lm-i18n.js');
    versioned.api.add('en', { 'x.hello': 'Hello' }, 'mod');
    versioned.api.add('el', { 'x.hello': 'Geia' }, 'mod');
    versioned.api.add('de', { 'x.hello': 'Hallo' }, 'mod');
    const saves: string[] = [];
    let allow = true, legacyPush = 0;
    const langStorage = versioned.ctx['localStorage'] as { getItem(k: string): string | null; setItem(k: string,v: string): void };
    versioned.ctx['LM'] = { settings: { syncV2SaveLanguage(n: string) { saves.push(n); if (!allow) return false; langStorage.setItem('languagemod',n); return true; }, syncPushNow() { legacyPush++; } } };
    assert.equal(versioned.api.setLang('en'), true, '#301 explicit choice of shown default reaches owner');
    assert.deepEqual([saves.join(), langStorage.getItem('languagemod'), versioned.posts.length, legacyPush], ['1','1',0,0]);
    assert.equal(versioned.api.setLang('el'), true);
    for (const fn of versioned.msg) fn({ origin:'https://expanding.land', source:versioned.parentWin, data:{type:'lm-lang',lang:9} });
    assert.deepEqual([saves.join(), versioned.api.lang(), langStorage.getItem('languagemod'),versioned.posts.length], ['1,2','el','2',0],
        '#301 legacy cross-window message cannot overwrite a versioned language choice');
    allow = false;
    assert.equal(versioned.api.setLang('de'), false);
    assert.deepEqual([versioned.api.lang(), langStorage.getItem('languagemod')], ['el','2'], '#301 refused durable choice does not change live language');
    assert.equal(versioned.api.setLang('de', { _boot:true }), false);
    assert.equal(versioned.api.setLang('en', { save:false }), true);
    assert.deepEqual([saves.join(), versioned.api.lang(), langStorage.getItem('languagemod'), versioned.posts.length,legacyPush],
        ['1,2,9','en','2',0,0], '#301 boot and display-only language updates do not stamp or publish a choice');
    /* LM-B87: a listener that switches on to German while Greek is applied: the later listeners hear German once
     * (de after el), not a second change de after en; Greek's callback (superseded) does not run */
    g.api.add('el', { 'x.hello': 'Geia' }, 'mod');
    g.api.add('de', { 'x.hello': 'Hallo' }, 'mod');
    const heard: string[] = [];
    const offA = g.api.onChange((c) => { if (c === 'el') g.api.setLang('de'); });
    const offB = g.api.onChange((c, p) => { heard.push(c + '/' + p); });
    let outer = 0;
    g.api.setLang('el', null, () => { outer++; });
    offA(); offB();
    assert.deepEqual([heard.join(), outer, g.api.lang()], ['de/el', 0, 'de'], 'LM-B87: a nested change ends the outer delivery and its callback');
    /* LM-SOFT-LANG-01: both hosts fail: the callback says so (ok false); the file registered: ok true */
    let res = '';
    g.api.setLang('fr', null, (c, ok) => { res += c + ':' + ok + ','; });
    g.settle('onerror'); g.settle('onerror');
    g.api.setLang('es', null, (c, ok) => { res += c + ':' + ok; });
    g.api.add('es', { 'x.hello': 'Hola' }, 'mod');
    assert.equal(res, 'fr:false,es:true', 'LM-SOFT-LANG-01: a language whose file failed on both hosts is reported as not loaded');
    /* LM-B90: the old Italian pack address loads while the player chooses German in the menu: German stays */
    g.api.setLang('en');
    vm.runInNewContext(readRepo('languages/LanguagePackItalian.js'), g.ctx);
    g.api.setLang('de');
    g.api.add('it', { 'x.hello': 'Ciao' }, 'mod');
    for (let i = 0; i < 4; i++) g.settle('onload');
    assert.equal(g.api.lang(), 'de', 'LM-B90: an old language pack that finished loading after a newer menu choice does not undo it');
    /* LM-B89 (the pages): the Theme Bridge's language equal to the one shown cancels a choice still loading */
    const s = make('lib/lm-i18n.js');
    s.api.add('en', { 'x.hello': 'Hello' }, 'site');
    s.api.setLang('de');
    for (const fn of s.msg) fn({ origin: 'https://www.legendmod.ml', source: s.parentWin, data: { type: 'lm-theme', theme: { lang: 1 } } });
    s.api.add('de', { 'x.hello': 'Hallo' }, 'site');
    assert.equal(s.api.lang(), 'en', 'LM-B89: the newest theme language wins over an older choice still loading');

    /* #146 RA-20-04: explicit same-language force:true AND ordinary delayed-dictionary retries publish once */
    const b88Force = make('languages/lm-i18n.js');
    b88Force.api.add('en', { 'x.hello': 'Hello' }, 'mod');
    b88Force.api.setLang('en', { force: true });
    assert.equal(b88Force.posts.length, 1, 'RA-20-04: forced first explicit choice of shown language still publishes once');
    b88Force.api.setLang('en', { force: true });
    assert.equal(b88Force.posts.length, 1, 'RA-20-04: repeated forced choice of already-saved language does not republish');

    const b88Delay = make('languages/lm-i18n.js');
    b88Delay.api.add('en', { 'x.hello': 'Hello' }, 'mod');
    let delayCb = 0;
    b88Delay.api.setLang('el', () => { delayCb++; });
    b88Delay.api.setLang('el', () => { delayCb++; });
    assert.equal(b88Delay.posts.length, 0, 'RA-20-04: nothing posted while delayed dictionary is pending');
    b88Delay.api.add('el', { 'x.hello': 'Geia' }, 'mod');
    assert.deepEqual([b88Delay.api.lang(), delayCb, b88Delay.posts.length], ['el', 1, 1],
        'RA-20-04: ordinary delayed dictionary completion after duplicate choice publishes once and runs latest cb');

    /* #146 RA-20-08: same-language reentrancy inside fire() preserves remaining listener delivery */
    const b87Same = make('languages/lm-i18n.js');
    b87Same.api.add('en', { 'x.hello': 'Hello' }, 'mod');
    b87Same.api.add('el', { 'x.hello': 'Geia' }, 'mod');
    const sameHeard: string[] = [];
    let sameInner = 0, sameOuter = 0;
    const offSameA = b87Same.api.onChange((c) => { if (c === 'el' && !sameInner) { sameInner++; b87Same.api.setLang('el', () => { sameInner++; }); } });
    const offSameB = b87Same.api.onChange((c, p) => { sameHeard.push(c + '/' + p); });
    b87Same.api.setLang('el', null, () => { sameOuter++; });
    offSameA(); offSameB();
    assert.deepEqual([sameHeard.join(), sameOuter, sameInner], ['el/en', 1, 2],
        'RA-20-08: same-language no-op reentrant setLang does not drop subsequent listeners or outer callback');

    /* #146 RA-20-03: legacy shims loaded when LMi18n is absent coalesce bootstrap and honor newest intent / explicit menu choice */
    const bootHost = make('languages/lm-i18n.js');
    bootHost.ctx['LMi18n'] = undefined;
    bootHost.scripts.length = 0;
    vm.runInNewContext(readRepo('languages/LanguagePackGreek.js'), bootHost.ctx);
    vm.runInNewContext(readRepo('languages/LanguagePackItalian.js'), bootHost.ctx);
    assert.equal(bootHost.scripts.length, 1, 'RA-20-03: duplicate legacy shims before runtime loads coalesce to a single runtime script');
    vm.runInNewContext(readRepo('languages/lm-i18n.js'), bootHost.ctx);
    const bootRt = bootHost.ctx['LMi18n'] as RtApi;
    bootRt.add('en', { 'x.hello': 'Hello' }, 'mod');
    bootRt.add('el', { 'x.hello': 'Geia' }, 'mod');
    bootRt.add('it', { 'x.hello': 'Ciao' }, 'mod');
    bootHost.settle('onload');
    assert.equal(bootRt.lang(), 'it', 'RA-20-03: coalesced bootstrap applies newest shim language (it, not older el)');

    const bootMenuOverride = make('languages/lm-i18n.js');
    bootMenuOverride.ctx['LMi18n'] = undefined;
    bootMenuOverride.scripts.length = 0;
    vm.runInNewContext(readRepo('languages/LanguagePackGreek.js'), bootMenuOverride.ctx);
    vm.runInNewContext(readRepo('languages/lm-i18n.js'), bootMenuOverride.ctx);
    const overRt = bootMenuOverride.ctx['LMi18n'] as RtApi;
    overRt.add('en', { 'x.hello': 'Hello' }, 'mod');
    overRt.add('el', { 'x.hello': 'Geia' }, 'mod');
    overRt.add('de', { 'x.hello': 'Hallo' }, 'mod');
    overRt.setLang('de');
    bootMenuOverride.settle('onload');
    assert.equal(overRt.lang(), 'de', 'RA-20-03: delayed shim onload does not override an explicit menu choice');
});

checkAsync('#132 batch 3a: i18n, Theme Bridge, Knowledge Assistant & Nicknames (WEB-033..039, 046..049, 059, 075, 091..094, 110..116)', async () => {
    // 1. i18n runtime (WEB-036, 038, 039, 091..094)
    const i18nJs = readRepo('lib/lm-i18n.js');
    assert.match(i18nJs, /ATTEMPT_TIMEOUT_MS\s*=\s*8000/, 'WEB-036: per-host attempt timeout in i18n loader');
    assert.match(i18nJs, /\\\/play\(\?:\\\.html\)\?/, 'WEB-038: /play and /play.html excluded from link tokens');
    assert.match(i18nJs, /apk\|exe\|dmg\|msi/, 'WEB-039: aligned download extension exclusion');

    const i18nTimers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
    const scriptsAdded: Array<{ src: string; onload?: () => void; onerror?: () => void }> = [];
    const anchors: Record<string, MiniHtml> = {};
    const i18nCtx: Record<string, unknown> = {
        document: {
            readyState: 'complete',
            currentScript: null,
            getElementById: () => null,
            head: { appendChild: (s: { src: string; onload?: () => void; onerror?: () => void }) => scriptsAdded.push(s) },
            documentElement: { setAttribute: () => undefined, appendChild: () => undefined },
            body: null,
            createElement: (tag: string) => {
                if (tag === 'script') return { src: '', charset: '', onload: null, onerror: null, parentNode: { removeChild: () => undefined } };
                return new MiniHtml(tag);
            },
            querySelectorAll: () => [],
            addEventListener: () => undefined
        },
        location: { href: 'https://www.legendmod.ml/', origin: 'https://www.legendmod.ml', pathname: '/', search: '', hash: '' },
        navigator: { languages: ['en'], language: 'en' },
        localStorage: {
            getItem: () => { throw new Error('denied'); },
            setItem: () => { throw new Error('denied'); }
        },
        URL, atob, btoa,
        parent: null as unknown, opener: null,
        setTimeout: (fn: () => void, ms: number) => { i18nTimers.push({ fn, ms: Number(ms), cleared: false }); return i18nTimers.length; },
        clearTimeout: (id: number) => { if (i18nTimers[id - 1]) i18nTimers[id - 1].cleared = true; },
        addEventListener: (ev: string, fn: (e: unknown) => void) => { (anchors as unknown as Record<string, unknown>)[ev] = fn; },
        window: {} as Record<string, unknown>
    };
    i18nCtx['parent'] = i18nCtx;
    i18nCtx['window'] = i18nCtx;
    vm.runInNewContext(i18nJs, i18nCtx);
    const LMi18n = i18nCtx['LMi18n'] as {
        add(c: string, d: Record<string, string>, b?: string): void;
        setLang(c: unknown, opts?: unknown, cb?: (code: string) => void): boolean;
        lang(): string;
        chosen(): string | null;
        onChange(fn: (c: string, p: string, f: string) => void): void;
    };
    const msgHandler = (anchors as unknown as Record<string, (e: unknown) => void>)['message'];
    LMi18n.add('en', { hello: 'Hello' }, 'site');
    // WEB-094: explicit choice propagates via chosen() even when localStorage throws
    LMi18n.setLang('fr');
    assert.equal(LMi18n.chosen(), '5', 'WEB-094: chosen() tracks memoryChosen despite denied storage');
    // WEB-093: ABA setLang (el -> es -> el) runs current callback only once
    let cbCount = 0;
    LMi18n.setLang('el', null, () => { cbCount++; });
    LMi18n.setLang('es');
    LMi18n.setLang('el', null, () => { cbCount++; });
    LMi18n.add('el', { hello: 'Γεια' }, 'site');
    assert.equal(cbCount, 1, 'WEB-093: superseded first A callback in ABA suppressed');
    // WEB-091 & WEB-092: peer switching back to pending/browser language uses wanted || current and saves preference
    LMi18n.setLang('en');
    msgHandler({ origin: 'https://expanding.land', source: i18nCtx['parent'], data: { type: 'lm-lang', lang: 2 } }); // el pending
    msgHandler({ origin: 'https://expanding.land', source: i18nCtx['parent'], data: { type: 'lm-lang', lang: 1 } }); // back to en before el arrives
    LMi18n.add('el', { hello: 'Γεια2' }, 'site');
    assert.equal(LMi18n.lang(), 'en', 'WEB-091: last-choice-wins compares against wanted, not stale current');

    // 2. Theme Bridge (WEB-038, 039, 059, 075, R06)
    const bridgeJs = readRepo('lib/lm-theme-bridge.js');
    assert.match(bridgeJs, /undoBridgeAnchor/, 'WEB-059/R06: tracks owned bridge mutations per anchor and restores exact original href on reset');
    assert.match(bridgeJs, /\\\/play\(\?:\\\.html\)\?/, 'WEB-038: Theme Bridge excludes /play and /play.html');
    assert.match(bridgeJs, /apk\|exe\|dmg\|msi/, 'WEB-039: Theme Bridge excludes download binaries');
    for (const bp of ['index.html', 'monitor/index.html', 'monitor/history.html', 'themes/index.html']) {
        const page = readRepo(bp);
        assert(page.includes('lm-theme-bridge.js"'), 'WEB-075: ' + bp + ' loads lm-theme-bridge.js by its plain URL');
        assert(!/(?:legendmod\.ml|jimboy3100\.github\.io)\/[^"'\s]*\?v=|\b(?:src|href|srcset)="\/[^"]*\?v=/.test(page), 'owner rule 2026-12-16: ' + bp + ' has no first-party ?v=');
    }

    // 3. Knowledge Assistant & manifest/resources (WEB-033, 034, 035, 110, 111, 112, 115, 116)
    const resources = JSON.parse(readRepo('knowledge/resources.json')) as { resources: Array<{ name: string; url: string }> };
    const compat = JSON.parse(readRepo('knowledge/compatibility.json')) as { platforms?: Array<{ name: string; downloadUrl?: string }> };
    const apkRes = resources.resources.find(r => r.name === 'Android APK')?.url;
    const apkCompat = compat.platforms?.find(e => e.name === 'Android')?.downloadUrl;
    assert.equal(apkRes, apkCompat, 'WEB-115: resources.json APK URL aligned with verified compatibility.json APK URL');
    /* #207 review 7657314742: the adapter note claims no live interoperability nobody checked, and the audit matrix
     * records each named removal of 2026-12-12 with its commit and the residual risk of its window-reachable names */
    {
        const compatText = readRepo('knowledge/compatibility.json');
        assert(!/connect and play/.test(compatText) && compatText.includes('Client-side protocol adapters are implemented; current live interoperability is not independently verified for every provider.'),
            '#207: compatibility.json says live provider interoperability is not independently verified');
        const audit = (JSON.parse(readRepo('developers/audit/manifest.json')) as { featureAudits: Record<string, { rows: Array<{ ref: string; decision: string }>; verification: { residualRisk: string } }> }).featureAudits['issue-207'];
        const named: Array<[string, string]> = [['setKeys', 'a451ac589c'], ['deleteHotkey', 'a451ac589c'], ['emphasischat', 'a451ac589c'], ['claimFreeCoins', 'ce29e37aca'], ['_lmMapEventElapsed', 'd1cf55d00b'], ['safeAreaRing', 'd1cf55d00b']];
        for (const [id, commit] of named) {
            assert(!!audit && audit.rows.some((r) => r.ref.includes(id) && r.decision.includes(commit)), '#207: the audit matrix records the removal of ' + id + ' (' + commit + ')');
        }
        for (const g of ['window.emphasischat', 'LM.chat.emphasisChat', 'window.claimFreeCoins', 'LM.shop.claimFreeCoins', 'LM.safeAreaRing']) {
            assert(!!audit && audit.verification.residualRisk.includes(g), '#207: the residual risk names ' + g);
        }
    }
    const kaJs = readRepo('lib/lm-knowledge-assistant.js');
    assert.match(kaJs, /AbortController/, 'WEB-034: AbortController fallback present when AbortSignal.timeout missing');
    assert.match(kaJs, /isValidJsonDoc/, 'WEB-110: validates JSON resources before resourceCache.set');
    assert.match(kaJs, /activeOptionGroups/, 'WEB-111: multi-part diagnostic subquestions keep independent buttons');
    assert.match(kaJs, /safeSplitCut/, 'WEB-112: safe block boundary split + authored OL numbering');
    assert.match(kaJs, /Interrupted/, 'WEB-033: language interruption marks retryable question');
    assert.match(kaJs, /manifestDefect/, 'WEB-116: distinguishes intentional TTL/RDF exclusions from malformed/missing manifest entries');


    // Exercise the shipped native provider in isolation; Chrome is not required for these contract tests.
    {
        const begin = kaJs.indexOf('const nativeModel =');
        const end = kaJs.indexOf('const guideGroups =', begin);
        assert(begin >= 0 && end > begin, 'native assistant provider boundary');
        const sandbox: Record<string, unknown> = { AbortController, setTimeout, clearTimeout };
        vm.runInNewContext(kaJs.slice(0, end) + 'globalThis.nativeRun=nativeAnswer;})();', sandbox);
        const run = sandbox['nativeRun'] as
            (question: string, prior: string, answer: {docs: Array<{title: string; body: string; context: string; source: string}>}, controller: AbortController) => Promise<string | null>;
        const evidence = {docs:[{title:'Multibox',body:'Supports 2 to 6 players.',context:'Legend Mod',source:'/knowledge/features.json'}]};
        const ask = (controller = new AbortController()) => run('How many players?', '', evidence, controller);
        assert.equal(await ask(), null, 'unsupported browser falls back');
        let created = 0, destroyed = 0;
        sandbox['LanguageModel'] = {
            availability: async () => 'downloadable',
            create: async () => { created++; throw Error('unexpected download'); }
        };
        assert.equal(await ask(), null);
        assert.equal(created, 0, 'questions never start a model download');
        // Use the fake clock so a browser availability promise that never settles does not slow this suite.
        let expire: (() => void) | undefined;
        sandbox['setTimeout'] = (fn: () => void, ms: number) => {
            if(ms===2000)expire=fn;
            return 1;
        };
        sandbox['clearTimeout'] = () => undefined;
        sandbox['LanguageModel'] = {
            availability: () => new Promise(()=>undefined),
            create: async () => { created++; throw Error('unexpected download'); }
        };
        const unavailable = ask();
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(expire, 'availability has its own short deadline');
        expire();
        assert.equal(await unavailable, null, 'stalled capability probe falls back');
        assert.equal(created, 0);
        sandbox['setTimeout'] = setTimeout;
        sandbox['clearTimeout'] = clearTimeout;
        sandbox['LanguageModel'] = {
            availability: async () => 'available',
            create: async () => ({prompt: async (input: string) => {
                assert(input.includes(evidence.docs[0]!.body));
                return '2 to 6 players.';
            }, destroy: () => { destroyed++; }})
        };
        assert.equal(await ask(), '2 to 6 players.');
        assert.equal(destroyed, 1, 'release successful session');
        for (const response of ['UNKNOWN', '']) {
            sandbox['LanguageModel'] = {
                availability: async () => 'available',
                create: async () => ({prompt: async () => response, destroy: () => { destroyed++; }})
            };
            assert.equal(await ask(), null, 'unusable answer falls back');
        }
        sandbox['LanguageModel'] = {
            availability: async () => 'available',
            create: async () => ({prompt: async () => {throw Error('inference failed');}, destroy: () => { destroyed++; }})
        };
        assert.equal(await ask(), null);
        assert.equal(destroyed, 4);
        let release: ((session: {prompt: () => Promise<string>; destroy: () => void}) => void) | undefined;
        sandbox['LanguageModel'] = {availability: async () => 'available', create: () => new Promise(resolve => { release = resolve; })};
        const controller = new AbortController(), pending = ask(controller);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(release, 'session creation pending');
        controller.abort();
        assert.equal(await pending, null);
        release({prompt: async () => { throw Error('cancelled session must not prompt'); }, destroy: () => { destroyed++; }});
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.equal(destroyed, 5, 'destroy late session after cancellation');
    }


    // The local model must receive separate documented topics even when the strict planner rejects a comparison.
    {
        const end = kaJs.indexOf('const guideGroups =');
        assert(end > 0);
        const sandbox: Record<string, unknown> = {};
        type Doc = {title: string; body: string};
        type Answer = {kind: string; docs: Doc[]};
        const api = vm.runInNewContext(kaJs.slice(0,end) +
            'globalThis.nativeTest={collect,collectText,createIndex,planAnswer,nativeRetrieve};})();',sandbox) as unknown;
        void api;
        const test = sandbox['nativeTest'] as {
            collect(data: unknown, path: string): Doc[];
            collectText(text: string): Doc[];
            createIndex(records: Doc[]): unknown;
            planAnswer(idx: unknown, q: string, previous: string): Answer;
            nativeRetrieve(idx: unknown, q: string, previous: string, answer: Answer): Doc[];
        };
        const docs = [...test.collect(JSON.parse(readRepo('knowledge/features.json')), '/knowledge/features.json'),
            ...test.collectText(readRepo('llms-full.txt'))];
        const idx = test.createIndex(docs);
        const question = 'What is the difference between Multibox, Full Map and Spectator Director?';
        const strict = test.planAnswer(idx, question, '');
        const evidence = test.nativeRetrieve(idx, question, '', strict);
        for(const pattern of [/multibox/i,/full map/i,/spectator director/i]){
            assert(evidence.some(d=>pattern.test(d.title)), 'AI comparison has separate topic evidence: '+pattern);
        }
        assert.equal(test.nativeRetrieve(idx,'What is the capital of Antarctica?','',{kind:'retrieval',docs:[]}).length,0,
            'unrelated questions do not acquire arbitrary reference records');
    }



    // Project-wide public knowledge is available to the non-AI and native-AI planners.
    {
        const end=kaJs.indexOf('const guideGroups =');
        assert(end>0);
        const sandbox:Record<string,unknown>={};
        vm.runInNewContext(kaJs.slice(0,end)+'globalThis.projectTest={collect,createIndex,planAnswer,nativeRetrieve,validProjectPages};})();',sandbox);
        type Doc={title:string;body:string;link:string;context:string;source:string};
        type Answer={kind:string;docs:Doc[]};
        const api=sandbox['projectTest'] as {
            collect(data:unknown,path:string):Doc[];
            createIndex(records:Doc[]):unknown;
            planAnswer(idx:unknown,q:string,prior:string):Answer;
            nativeRetrieve(idx:unknown,q:string,prior:string,a:Answer):Doc[];
            validProjectPages(data:unknown):boolean;
        };
        const data=JSON.parse(readRepo('knowledge/project-pages.json')) as {version:number;records:Array<{title:string;body:string;scope:string;url:string;archival:boolean}>;localPages:string[];externalPages:string[];externalRevision:string};
        assert(api.validProjectPages(data));
        assert(data.localPages.includes('Lc/Lc.html')&&data.localPages.includes('Lc/rules.html')&&data.externalPages.includes('guide.html'));
        assert(data.records.every(r=>r.body.length<=850&&r.title.length<=230));
        assert(!api.validProjectPages({...data,records:[{...data.records[0],url:'https://example.invalid/private.html'}]}));
        assert(!api.validProjectPages({...data,records:[{...data.records[0],body:'x'.repeat(851)}]}));
        const docs=[...api.collect(data,'/knowledge/project-pages.json'),...api.collect(JSON.parse(readRepo('knowledge/resources.json')),'/knowledge/resources.json')];
        const idx=api.createIndex(docs);
        const queries:Array<[string,string,RegExp]>=[
            ['When was Legend Clan founded?','/Lc/Afewthings.html',/12\/11\/2016/],
            ['What are the rules of Legend Clan?','/Lc/rules.html',/rules|guidelines/i],
            ['Who are the published Legend Clan members?','/Lc/members.html',/member|roster/i],
            ['How do I use Legend Mobile?','/LMmobile/index.html',/touch|joystick/i],
            ['How do I make video skins?','/developers/videoskins.html',/github|video/i],
            ['What is the Skin Checker?','/skins/skinchecker.html',/skin/i],
            ['Where is the Expanding Land help guide?','help.expanding.land/',/game|guide|expanding land/i]
        ];
        /* #220: a FAQ entry's own question that names Legend Clan gets that entry, not a clan page (the clan lookup
         * answered "Which Legend Clan Discord room should I use?" with a clan history article) */
        {
            const withFaq=api.createIndex([...docs,...api.collect(JSON.parse(readRepo('knowledge/faq.json')),'/knowledge/faq.json')]);
            const lcRoom=api.planAnswer(withFaq,'Which Legend Clan Discord room should I use?','');
            assert.equal(lcRoom.docs[0]?.source,'/knowledge/faq.json','#220 Legend Clan Discord room FAQ: '+(lcRoom.docs[0]?.title||lcRoom.kind));
            assert(api.planAnswer(withFaq,'What are the rules of Legend Clan?','').docs.some(d=>d.link.includes('/Lc/rules.html')),'#220 clan questions keep the clan pages');
        }
        for(const [q,source,pattern] of queries){
            const answer=api.planAnswer(idx,q,'');
            assert(answer.docs.some(d=>d.link.includes(source)&&pattern.test(d.body)),q+' has a sourced answer');
            assert(api.nativeRetrieve(idx,q,'',answer).some(d=>d.link.includes(source)),q+' supplies native AI evidence');
        }
        // Assistant identity is independent of the current topic and never retrieves clan navigation.
        for(const q of ['who are you?','Who are YOU?!','What are you?','What is your name?','Tell me about yourself','What can you do?']){
            const identity=api.planAnswer(idx,q,'Legend Clan: Who We Are');
            assert.equal(identity.kind,'conversation',q);
            assert.equal(identity.docs.length,0,q);
            assert.equal(api.nativeRetrieve(idx,q,'Legend Clan: Who We Are',{kind:'retrieval',docs:[docs[0]!]}).length,0,'social intent blocks even preselected evidence');
        }
        assert(!data.records.some(r=>r.scope==='Legend Clan'&&/^Our Roots & Goals\s+Welcome Message$/i.test(r.body)),'clan navigation headings are not knowledge');
        assert(api.planAnswer(idx,'Who are the members of Legend Clan?','').docs.some(d=>d.link.endsWith('/Lc/members.html')),'explicit clan question remains a project query');
        const history=api.planAnswer(idx,queries[0]![0],'');
        assert(history.docs[0]?.link.endsWith('/Lc/Afewthings.html'));
        assert(history.docs[0]?.context.includes('historical account'));
        assert(docs.some(d=>d.link.endsWith('/developers/videoskins.html')&&/Make a github account/i.test(d.body)));
        assert.equal(api.planAnswer(idx,'What is the capital of Antarctica?','').docs.length,0);
        const relation=api.planAnswer(idx,'What is the relationship between Legend Clan and Legend Mod?','');
        assert(relation.docs.some(d=>d.link.endsWith('/Lc/Lc.html'))||relation.docs.some(d=>d.context.startsWith('Legend Clan')));
        assert(relation.docs.some(d=>d.title==='Legend Mod'));
        const generator=require('../website/build-public-versions.cjs') as {extractProjectPage(html:string,scope:string,url:string,archival:boolean):Array<{body:string}>};
        const extracted=generator.extractProjectPage('<title>Public sample</title><body><h1>Clan history</h1><p>Published public text &amp; a name.</p><script>doNotIncludeSecret()</script><form><p>PRIVATE FORM DATA</p></form><p>person@example.invalid</p></body>','Legend Clan','https://www.legendmod.ml/Lc/Lc.html',true);
        assert(extracted.some(d=>d.body.includes('Published public text & a name.')));
        assert(extracted.every(d=>!/doNotIncludeSecret|PRIVATE FORM DATA|example\.invalid/.test(d.body)));
    }


    // Homepage support providers use only public metadata and approved local settings.
    {
        const end=kaJs.indexOf('const guideGroups =');
        assert(end>0);
        const sandbox:Record<string,unknown>={AbortController,TextDecoder,setTimeout,clearTimeout};
        vm.runInNewContext(kaJs.slice(0,end)+'globalThis.supportTest={languageTag,questionLanguage,localTranslate,liveIntent,liveMetadata,fetchLiveMetadata,browserFacts,supportReport,reviewSettings,supportActions};})();',sandbox);
        type Doc={title:string;body:string;link:string};
        type Facts={online:boolean|null;logicalCores:number|null;localAI:boolean;translation:boolean;webgpu:boolean;secure:boolean};
        type Review={checked:number;invalid:number;different:number;rows:Array<{key:string;value:string;valid:boolean}>;presetDifferences:Array<{label:string;count:number;compared:number}>};
        const api=sandbox['supportTest'] as {
            languageTag(s:unknown):string;
            questionLanguage(q:string,p:string,s:AbortSignal):Promise<string>;
            localTranslate(t:string,a:string,b:string,s:AbortSignal):Promise<string|null>;
            liveIntent(q:string):string|null;
            liveMetadata(k:'release'|'issues',v:unknown,now:number):Doc[];
            fetchLiveMetadata(k:'release'|'issues',s:AbortSignal):Promise<Doc[]|null>;
            browserFacts(n:unknown,c:unknown):Facts;
            supportReport(f:Facts):string;
            reviewSettings(raw:unknown,schema:unknown):Review|null;
            supportActions(q:string):Array<{label:string;url:string}>;
        };
        const ctrl=new AbortController();
        assert.equal(api.languageTag('pt-BR'),'pt');
        assert.equal(api.languageTag('https://example.invalid'),'');
        assert.equal(await api.questionLanguage('Πώς λειτουργεί το Multibox;','en',ctrl.signal),'el');
        assert.equal(await api.localTranslate('hello','en','el',ctrl.signal),null);
        let created=0,destroyed=0;
        sandbox['LanguageDetector']={
            availability:async()=> 'available',
            create:async()=>({detect:async()=>[{detectedLanguage:'fr',confidence:0.99}],destroy:()=>{destroyed++;}})
        };
        assert.equal(await api.questionLanguage('Comment jouer?','en',ctrl.signal),'fr');
        sandbox['Translator']={availability:async()=> 'downloadable',create:async()=>{created++;throw Error('must not download');}};
        assert.equal(await api.localTranslate('hello','en','el',ctrl.signal),null);
        assert.equal(created,0);
        sandbox['Translator']={availability:async()=> 'available',create:async()=>{created++;return {translate:async()=> 'translated',destroy:()=>{destroyed++;}};}};
        assert.equal(await api.localTranslate('hello','en','el',ctrl.signal),'translated');
        assert.equal(created,1);assert.equal(destroyed,2);
        // Pending translation must settle on cancellation even if the native provider never returns.
        const abort=new AbortController();
        sandbox['Translator']={availability:async()=> 'available',create:async()=>({translate:()=>new Promise(()=>undefined),destroy:()=>{destroyed++;}})};
        const pending=api.localTranslate('hello','en','el',abort.signal);
        await new Promise<void>(resolve=>setImmediate(resolve));
        abort.abort();assert.equal(await pending,null);assert.equal(destroyed,3);
        assert.equal(api.liveIntent('What is the latest GitHub release?'),'release');
        assert.equal(api.liveIntent('What are the current GitHub issues?'),'issues');
        assert.equal(api.liveIntent('What is the latest version?'),null,'published release is distinct from installed version');
        assert.equal(api.liveIntent('How do I use Multibox?'),null);
        const release={tag_name:'v1.2.3',name:'Public release',draft:false,prerelease:false,published_at:'2026-01-01T00:00:00Z',html_url:'https://example.invalid',body:'DO NOT COPY RELEASE BODY'};
        const releaseDocs=api.liveMetadata('release',release,Date.now());
        assert.equal(releaseDocs.length,1);assert(releaseDocs[0]!.link.endsWith('/releases/tag/v1.2.3'));
        assert(!JSON.stringify(releaseDocs).includes('DO NOT COPY RELEASE BODY'));
        assert.throws(()=>api.liveMetadata('release',{...release,draft:true},Date.now()));
        const items=[{number:42,title:'Theme preview display',state:'open',updated_at:'2026-01-01',body:'SECRET BODY'},
            {number:43,title:'Security exploit details',state:'open'},{number:44,title:'PR',state:'open',pull_request:{}},
            {number:45,title:'Old issue',state:'closed'},{number:46,title:'Other',state:'open',labels:[{name:'security'}]}];
        const issues=api.liveMetadata('issues',items,Date.now());
        assert.equal(issues.length,1);assert(issues[0]!.link.endsWith('/issues/42'));
        assert(!JSON.stringify(issues).includes('SECRET BODY'));
        const requested:string[]=[];
        sandbox['fetch']=async (url:string,options:{credentials:string;redirect:string})=>{
            requested.push(url);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
            return new Response(JSON.stringify(release));
        };
        assert((await api.fetchLiveMetadata('release',ctrl.signal))?.length===1);
        assert((await api.fetchLiveMetadata('release',ctrl.signal))?.length===1);
        assert.equal(requested.length,1,'fresh public metadata uses the five minute cache');
        assert.equal(requested[0],'https://api.github.com/repos/jimboy3100/jimboy3100.github.io/releases/latest');
        sandbox['fetch']=async()=>{requested.push('failure');return new Response('',{status:403});};
        assert.equal(await api.fetchLiveMetadata('issues',ctrl.signal),null);
        assert.equal(await api.fetchLiveMetadata('issues',ctrl.signal),null);
        assert.equal(requested.length,2,'failed public API calls are throttled');
        const schema=JSON.parse(readRepo('knowledge/settings.json')) as Record<string,unknown>;
        /* multiboxAmount 55: one above the schema's range (2-54 since #240), so it stays the invalid value */
        const audit=api.reviewSettings({ogarioSettings:{renderBackend:'webgl',multiboxAmount:55,highDPI:false,cellPhysicsMode:'unapproved-secret-text',unapprovedField:'private'},legendSettings:{note1:'private-note'}},schema);
        assert(audit&&audit.checked===4&&audit.invalid===2&&audit.different===2);
        assert(!JSON.stringify(audit).includes('private')&&!JSON.stringify(audit).includes('unapproved-secret-text'));
        assert.equal(api.reviewSettings({legendSettings:{note1:'private'}},schema),null);
        const facts=api.browserFacts({onLine:true,hardwareConcurrency:8},{localAI:true,translation:true,webgpu:false,secure:true});
        assert.equal(facts.logicalCores,8);
        assert(api.supportReport(facts).includes('homepage cannot measure active gameplay'));
        assert.equal(api.browserFacts({onLine:'unknown',hardwareConcurrency:-1},{localAI:false,translation:false,webgpu:false,secure:false}).logicalCores,null);
        assert(api.supportActions('How do I make video skins?').some(a=>a.url==='/developers/videoskins.html'));
        assert(api.supportActions('Tell me about Legend Clan').some(a=>a.url==='/Lc/Lc.html'));
        assert.equal(api.supportActions('What is the capital of Antarctica?').length,0);
    }

    // Public source retrieval remains on demand, bounded, and separate from ordinary help.
    {
        const end=kaJs.indexOf('const guideGroups =');
        assert(end>0);
        const requests: string[]=[];
        const registry=JSON.parse(readRepo('knowledge/source-index.json')) as {version:number; registeredFiles:number;indexedFiles:number;files:Array<{source:string;sha256:string;lines:number;symbols:Array<[string,number,number,string]>}>};
        const compilerRegistry=JSON.parse(readRepo('developers/typescript.sources.json')) as {sources:Array<{source:string}>};
        let stale=false;
        const safePath='LMexpress/modules/director.ts';
        const editorial='ARCHITECTURE.md';
        const catalog={version:1,repository:'jimboy3100/jimboy3100.github.io',files:[
            {paths:[safePath],kind:'source',sha256:registry.files.find(f=>f.source===safePath)!.sha256,bytes:Buffer.byteLength(readRepo(safePath)),lines:registry.files.find(f=>f.source===safePath)!.lines,symbols:registry.files.find(f=>f.source===safePath)!.symbols},
            {paths:[editorial],kind:'documentation',sha256:crypto.createHash('sha256').update(readRepo(editorial).replace(/\r\n/g,'\n')).digest('hex'),bytes:Buffer.byteLength(readRepo(editorial)),lines:readRepo(editorial).split('\n').length,headings:[['Legend Mod architecture',1]]},
            {paths:['../private.ts'],kind:'source',sha256:'a'.repeat(64),bytes:10,lines:1}
        ]};
        const sandbox: Record<string, unknown>={AbortController,TextDecoder,TextEncoder,crypto:crypto.webcrypto,setTimeout,clearTimeout,
            fetch:async(path: string,options: {credentials:string;redirect:string})=>{
                requests.push(path);
                assert.equal(options.credentials,'omit');
                assert.equal(options.redirect,'error');
                if(path==='/knowledge/source-index.json')return new Response(JSON.stringify(registry));
                if(path==='/knowledge/repository-index.json')return new Response(JSON.stringify(catalog));
                if(path==='/'+editorial)return new Response(readRepo(editorial));
                if(path==='/'+safePath)return new Response(readRepo(safePath)+(stale?'\n// stale':''));
                return new Response('',{status:404});
            }};
        vm.runInNewContext(kaJs.slice(0,end)+'globalThis.codeTest={publicCodePath,validCodeIndex,technicalQuestion,codeCandidates,codeExcerpt,readPublicCodeText,nativeCodeEvidence,repositoryEvidence,catalogRecords,editorialExcerpt};})();',sandbox);
        type SourceDoc={title:string;body:string;source:string;link:string;context:string};
        const api=sandbox['codeTest'] as {
            publicCodePath(v:unknown):boolean;
            validCodeIndex(v:unknown):boolean;
            technicalQuestion(q:string):boolean;
            codeCandidates(r:unknown,q:string,p:string):string[];
            codeExcerpt(p:string,s:string,q:string):SourceDoc|null;
            readPublicCodeText(p:string,s:AbortSignal):Promise<string>;
            nativeCodeEvidence(q:string,p:string,s:AbortSignal):Promise<SourceDoc[]>;
            repositoryEvidence(q:string,p:string,s:AbortSignal):Promise<SourceDoc[]>;
            catalogRecords(v:unknown):unknown[];
            editorialExcerpt(text:string,q:string):string;
        };
        assert(api.publicCodePath(safePath));
        assert(api.validCodeIndex(registry));
        assert.equal(registry.registeredFiles,compilerRegistry.sources.length);
        assert.equal(registry.indexedFiles,compilerRegistry.sources.filter(r=>api.publicCodePath(r.source)).length);
        for(const row of registry.files){
            assert.equal(row.sha256,crypto.createHash('sha256').update(readRepo(row.source).replace(/\r\n/g,'\n')).digest('hex'));
        }
        assert(!api.validCodeIndex({...registry,files:[...registry.files,{source:'../private.ts'}]}));
        for(const p of ['../private.ts','https://other.invalid/source.ts','LMexpress/modules/auth/auth.ts','LMexpress/modules/admin/admin.ts','LMexpress/modules/boot/inline/captcha-callback.ts','LMexpress/modules/shop/shop-payment.ts','LMexpress/modules/ui/../../private.ts']){
            assert(!api.publicCodePath(p),'unapproved path rejected: '+p);
        }
        const ctrl=new AbortController();
        assert.equal((await api.nativeCodeEvidence('How do I use Spectator Director?','',ctrl.signal)).length,0);
        assert.equal(requests.length,0,'ordinary help never downloads code');
        const q='Explain the implementation of director.ts';
        assert.equal(api.codeCandidates(registry,q,'')[0],safePath);
        assert(api.codeCandidates(registry,q,'').length<=3);
        const evidence=await api.nativeCodeEvidence(q,'',ctrl.signal);
        assert(evidence.length>=1);
        assert(requests.length<=4,'catalogue and at most three sources');
        const doc=evidence.find(d=>d.source==='/'+safePath);
        assert(doc);
        assert(doc.body.length<=900&&doc.link.includes('/blob/master/'+safePath+'#L'));
        const named='Where is followStep function declared?';
        assert.equal(api.codeCandidates(registry,named,'')[0],safePath,'symbol lookup independent of filename');
        const symbol=registry.files.find(f=>f.source===safePath)!.symbols.find(s=>s[0]==='followStep');
        assert(symbol);
        const namedDocs=await api.nativeCodeEvidence(named,'',ctrl.signal);
        const namedDoc=namedDocs.find(d=>d.source==='/'+safePath);
        assert(namedDoc&&namedDoc.body.includes('function followStep')&&namedDoc.title.includes('L'+symbol[1]+'-'));
        stale=true;
        const staleDocs=await api.nativeCodeEvidence(q,'',ctrl.signal);
        assert(!staleDocs.some(d=>d.source==='/'+safePath),'mismatched index and published source must not enter AI context');
        stale=false;
        assert.equal(api.codeExcerpt(safePath,'<!doctype html>not source',q),null);
        assert.equal(api.codeExcerpt(safePath,'x'.repeat(262145),q),null);
        await assert.rejects(api.readPublicCodeText('/LMexpress/modules/auth/auth.ts',ctrl.signal));
        assert.equal(api.catalogRecords(catalog).length,2,'catalog rejects traversal paths');
        const discovery=await api.repositoryEvidence(q,'',ctrl.signal);
        assert(discovery.some(d=>d.source==='/'+safePath),'repository catalog resolves hash-verified code');
        const catalogReads=requests.filter(p=>p==='/knowledge/repository-index.json').length;
        const editorialDocs=await api.repositoryEvidence('Where is ARCHITECTURE.md?','',ctrl.signal);
        assert(editorialDocs.some(d=>d.source==='/'+editorial),'editorial source is read as verified text');
        assert.equal(requests.filter(p=>p==='/knowledge/repository-index.json').length,catalogReads,'catalog reused across questions');
        stale=true;
        const staleCatalog=await api.repositoryEvidence(q,'',ctrl.signal);
        assert(!staleCatalog.some(d=>d.source==='/'+safePath),'stale source excluded from verified evidence');
        assert(staleCatalog.some(d=>d.context.includes('discovery only')),'stale source may be identified, never asserted as verified');
        stale=false;
        await api.repositoryEvidence(q,'',ctrl.signal);
        assert.equal(requests.filter(p=>p==='/knowledge/repository-index.json').length,catalogReads+1,'hash mismatch invalidates the cached catalog');
        assert(api.editorialExcerpt(Array(100).fill('Generic preface content with no query.').join('\n')+'\nThe distinctive calibration evidence is here.','distinctive calibration').includes('distinctive calibration evidence'));
        const count=requests.length;
        ctrl.abort();
        assert.equal((await api.repositoryEvidence(q,'',ctrl.signal)).length,0);
        assert.equal((await api.nativeCodeEvidence(q,'',ctrl.signal)).length,0);
        assert.equal(requests.length,count,'cancelled requests do not start reads');
    }

    // 4. Nicknames & Emoji hardening (WEB-046..049, 113, 114)
    const charsHtml = readRepo('nicks/nicknamechars.html');
    assert.match(charsHtml, /id="gamerName"[^>]*role="status"/, 'WEB-047: nicknamechars.html provides live #gamerName failure region');
    const nickUiJs = readRepo('nicks/nick-ui.js');
    assert.match(nickUiJs, /copyOpGen[\s\S]*button\.isConnected/, 'WEB-114: nick-ui validates copy generation and button connectivity before fallback/status');
    // WEB-046 & WEB-048: Legacy 4-attempt bound & manual edit cancels late async result
    const legBound = nickEnv('legacy', readRepo('nicks/nick-generator.js'), { status: true });
    legBound.call('generateNameWithUrbanWord');
    for (let i = 0; i < 6; i++) await legBound.answer(() => legBound.word('x'.repeat(20)));
    assert.equal(legBound.root.getElementById('gamerName')?.text, '[site.nicknamechars.failedToGenerate]', 'WEB-046/047: unbounded legacy retries capped and fail to #gamerName');
    const legRace = nickEnv('legacy', readRepo('nicks/nick-generator.js'), { status: true });
    legRace.call('generateNameWithUrbanWord');
    legRace.type('MyCustom');
    await legRace.answer(() => legRace.word('Cat'));
    assert.equal(legRace.input.value, 'MyCustom', 'WEB-048: manual typing during legacy async request is never overwritten');
});

checkAsync('#132 Batch 3b contracts: monitor transport/lifecycle (WEB-065..072) & Discord relay (WEB-073..074)', async () => {
    const readRepo = (rel: string): string => fs.readFileSync(path.join(redirectRoot, rel), 'utf8');

    // WEB-065: Monitor request + body timeout, AbortController signal cancellation
    {
        const box = monitorSandbox({ now: Date.UTC(2026, 5, 1, 12, 0, 0) });
        const api = monitorCommon(box);
        const fetcher = (_url: string, init: RequestInit): Promise<FakeResponse> => new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(Error('aborted')), { once: true });
        });
        const gate = api.createGate({ kind: 'history', validationUrl: 'https://api.legendmod.ml/history/stats', expectedUsername: 'Jan', fetcher, onAuthorized: () => undefined, requestTimeoutMs: 500 });
        const pending = gate.apiJson('https://api.legendmod.ml/history/stats');
        const deadline = box.timers.find(t => !t.cancelled && t.ms === 500);
        assert(deadline, 'WEB-065: deadline timer armed');
        deadline.fn();
        await assert.rejects(pending, /timed out/i, 'WEB-065: stalled headers fail at deadline');

        // Stalled JSON body also times out under overall deadline
        const fetcherStalledBody = (): Promise<FakeResponse> => Promise.resolve({
            ok: true, status: 200,
            json: () => new Promise(() => undefined)
        });
        const gateBody = api.createGate({ kind: 'history', validationUrl: 'https://api.legendmod.ml/history/stats', expectedUsername: 'Jan', fetcher: fetcherStalledBody, onAuthorized: () => undefined, requestTimeoutMs: 400 });
        const bodyReq = gateBody.apiJson('https://api.legendmod.ml/history/stats');
        await flush();
        const bodyDeadline = box.timers.find(t => !t.cancelled && t.ms === 400);
        assert(bodyDeadline, 'WEB-065: single deadline guards JSON body too');
        bodyDeadline.fn();
        await assert.rejects(bodyReq, /timed out/i, 'WEB-065: stalled body fails at deadline');
    }

    // WEB-069: Stale 401 from Tab A with old key must not remove Tab B's replacement key in shared storage
    {
        const shared = monitorStorage(false);
        shared.items.set('lm_monitor_key', 'k1');
        const boxA = monitorSandbox({ sharedStorage: shared });
        const boxB = monitorSandbox({ sharedStorage: shared });
        const callsA: Array<{ d: Deferred<FakeResponse> }> = [];
        const callsB: Array<{ d: Deferred<FakeResponse> }> = [];
        const gateA = monitorCommon(boxA).createGate({
            kind: 'history', validationUrl: 'https://api.legendmod.ml/history/stats', expectedUsername: 'Jan',
            fetcher: () => { const d = deferred<FakeResponse>(); callsA.push({ d }); return d.promise; },
            onAuthorized: () => undefined
        });
        const gateB = monitorCommon(boxB).createGate({
            kind: 'history', validationUrl: 'https://api.legendmod.ml/history/stats', expectedUsername: 'Jan',
            fetcher: () => { const d = deferred<FakeResponse>(); callsB.push({ d }); return d.promise; },
            onAuthorized: () => undefined
        });
        const reqA = gateA.apiFetch('https://api.legendmod.ml/history/stats');
        boxB.el('login-user').value = 'Jan'; boxB.el('login-pass').value = 'k2';
        gateB.doLogin();
        callsB[0].d.resolve(fakeResponse(200));
        await flush();
        assert.equal(shared.items.get('lm_monitor_key'), 'k2');
        callsA[0].d.resolve(fakeResponse(401));
        await assert.rejects(reqA, /unauthorized/);
        assert.equal(shared.items.get('lm_monitor_key'), 'k2', 'WEB-069: stale Tab A 401 preserves Tab B replacement key');
        assert.equal(boxA.el('login-overlay').style['display'], 'flex', 'WEB-069: stale Tab A requires revalidation');
    }

    // WEB-066 & WEB-067 & WEB-070: Coalesced live refresh, visibility suspend/resume, map reference failure never wedges busy
    {
        const cols = ['nickname', 'skin', 'tag', 'name', 'aid', 'server_id', 'region', 'mode', 'agario_level', 'country', 'build', 'updated'] as const;
        const box = monitorSandbox({ headers: cols, now: Date.UTC(2026, 5, 1, 12, 0, 0) });
        box.storage.items.set('lm_monitor_key', 'k1');
        const statsCalls: Array<Deferred<FakeResponse>> = [];
        const geoCalls: Array<Deferred<FakeResponse>> = [];
        box.context['fetch'] = (url: string): Promise<FakeResponse> => {
            const d = deferred<FakeResponse>();
            if (url.includes('geo-cities.json')) geoCalls.push(d);
            else statsCalls.push(d);
            return d.promise;
        };
        box.context['LMMonitorView'] = { durations: () => undefined, activity: () => undefined, refreshError: () => undefined };
        box.run('lib/lm-monitor-common.js');
        box.run('lib/lm-monitor-live.js');
        assert.equal(statsCalls.length, 1);
        for (let i = 0; i < 10; i++) box.sockets[0].onmessage?.({ data: '{"type":"players_list"}' });
        assert.equal(statsCalls.length, 1, 'WEB-066: concurrent stats triggers coalesced to 1 in-flight');
        statsCalls[0].resolve(fakeResponse(200, { players: [{ nickname: 'A', ip: '192.0.2.5', country: 'GR' }] }));
        await flush();
        assert.equal(statsCalls.length, 2, 'WEB-066: coalesced pending refresh runs once after active settles');
        statsCalls[1].resolve(fakeResponse(200, { players: [{ nickname: 'A', ip: '192.0.2.5', country: 'GR' }] }));
        await flush();

        // WEB-070: Open map while geo-cities fails, close mid-flight and reopen cleanly
        box.el('lm-world-map-toggle').fire('click');
        assert.equal(geoCalls.length, 1);
        box.el('lm-world-map-toggle').fire('click'); // close mid-flight
        geoCalls[0].reject(Error('404'));
        await flush();
        box.el('lm-world-map-toggle').fire('click'); // reopen must not stay wedged busy
        assert.equal(geoCalls.length, 2, 'WEB-070: worldMapRefreshNames retries cleanly after error/close');

        // WEB-067: hidden stops socket/poll; visible restores once
        (box.context['document'] as { hidden: boolean }).hidden = true;
        box.fireDocument('visibilitychange', {});
        assert.equal(box.timers.filter(t => !t.cancelled && t.kind === 'interval').length, 0);
        assert.equal(box.sockets[0].closed, true);
        (box.context['document'] as { hidden: boolean }).hidden = false;
        box.fireDocument('visibilitychange', {});
        assert.equal(box.timers.filter(t => !t.cancelled && t.kind === 'interval').length, 1);
        assert.equal(box.sockets.length, 2);
    }

    // WEB-071 & WEB-072: History search disables date/region in player search mode & rejects inverted/invalid dates before fetch
    {
        const box = monitorSandbox({ inputs: ['search-q', 'search-from', 'search-to', 'lm-vh-cut'], selects: ['search-region', 'lm-pop-window'], now: Date.UTC(2026, 5, 1, 12, 0, 0) });
        box.storage.items.set('lm_monitor_key', 'k1');
        const urls: string[] = [];
        box.context['fetch'] = (url: string): Promise<FakeResponse> => {
            urls.push(url);
            return Promise.resolve(fakeResponse(200, url.includes('stats') ? { total_players: 0, total_sessions: 0, total_events: 0, total_play_secs: 0 } : []));
        };
        box.context['LMMonitorView'] = { durations: () => undefined, activity: () => undefined, refreshError: () => undefined };
        box.run('lib/lm-monitor-common.js');
        box.run('lib/lm-monitor-history.js');
        await flush();
        const before = urls.length;
        box.el('search-q').value = 'PlayerOne';
        box.el('search-q').fire('input');
        assert.equal((box.el('search-from') as MonitorFakeEl & { disabled?: boolean }).disabled, true, 'WEB-071: text search disables From filter');
        assert.equal((box.el('search-to') as MonitorFakeEl & { disabled?: boolean }).disabled, true, 'WEB-071: text search disables To filter');
        assert.equal((box.el('search-region') as MonitorFakeEl & { disabled?: boolean }).disabled, true, 'WEB-071: text search disables Region filter');
        assert(box.el('search-mode-note').textContent.includes('empty'), 'WEB-071: explains date/region apply to session mode');

        box.el('btn-clear').fire('click');
        assert.equal((box.el('search-from') as MonitorFakeEl & { disabled?: boolean }).disabled, false, 'WEB-071: clear re-enables session filters');
        box.el('search-from').value = '2026-06-05T12:00';
        box.el('search-to').value = '2026-06-01T12:00';
        box.el('btn-search').fire('click');
        assert.equal(urls.length, before, 'WEB-072: inverted date range sends no request');
        assert(box.el('search-mode-note').className.includes('error'), 'WEB-072: displays inline range validation error');
        box.el('search-from').value = 'not-a-date';
        box.el('btn-search').fire('click');
        assert.equal(urls.length, before, 'WEB-072: invalid date sends no request');
    }

    // WEB-073 & WEB-074: Discord relay markup & strict state/ack contract
    {
        const relayHtml = readRepo('Lc/auth/discord/relay.html');
        assert(!relayHtml.includes('Discord Linked!'), 'WEB-073: relay default HTML does not claim Discord Linked before handoff/auth');
        assert(relayHtml.includes('Completing login...'), 'WEB-073: relay uses neutral initial status');
        const relayJs = readRepo('lib/lm-discord-relay.js');

        const runRelay = (search: string, opts: { throwBc?: boolean; throwStorage?: boolean; hasOpener?: boolean; lmT?: (k: string) => string } = {}) => {
            const byId: Record<string, { style: Record<string, string>; textContent: string }> = {
                success: { style: {}, textContent: '' },
                'error-msg': { style: { display: 'none' }, textContent: '' },
                'error-text': { style: {}, textContent: '' },
                'relay-title': { style: {}, textContent: '' },
                'relay-status': { style: {}, textContent: '' },
                debug: { style: {}, textContent: '' }
            };
            const posted: Array<{ msg: unknown; origin: string }> = [];
            const bcPosted: unknown[] = [];
            let closed = false;
            const winListeners: Record<string, Array<(ev: unknown) => void>> = {};
            const timeouts: Array<{ id: number; fn: () => void; ms: number; cleared?: boolean }> = [];
            let nextTid = 1;
            let activeBc: { onmessage: ((ev: unknown) => void) | null } | null = null;
            class FakeBc {
                onmessage: ((ev: unknown) => void) | null = null;
                constructor() {
                    if (opts.throwBc) throw Error('bc blocked');
                    activeBc = this;
                }
                postMessage(m: unknown): void { bcPosted.push(m); }
                close(): void { /* ok */ }
            }
            const openerObj = opts.hasOpener ? {
                frames: [] as unknown[],
                postMessage(m: unknown, origin: string): void { posted.push({ msg: m, origin }); }
            } : null;
            const ctx: Record<string, unknown> = {
                URL, URLSearchParams, Element: class {},
                BroadcastChannel: FakeBc,
                console: { log: (): void => undefined },
                setTimeout: (fn: () => void, ms: number): number => { const id = nextTid++; timeouts.push({ id, fn, ms }); return id; },
                clearTimeout: (id: number): void => { const h = timeouts.find(t => t.id === id); if (h) h.cleared = true; },
                localStorage: opts.throwStorage ? { setItem: () => { throw Error('denied'); } } : { setItem: (): void => undefined },
                ...(opts.lmT ? { lmT: opts.lmT } : {}),
                document: {
                    addEventListener: (): void => undefined,
                    getElementById: (id: string) => byId[id] || null
                },
                opener: openerObj,
                location: { origin: 'https://www.legendmod.ml', search },
                close: (): void => { closed = true; },
                addEventListener: (t: string, fn: (ev: unknown) => void): void => { (winListeners[t] ||= []).push(fn); },
                removeEventListener: (t: string, fn: (ev: unknown) => void): void => { if (winListeners[t]) winListeners[t] = winListeners[t].filter(f => f !== fn); }
            };
            ctx['window'] = ctx;
            vm.runInNewContext(relayJs, ctx, { filename: 'lib/lm-discord-relay.js' });
            return {
                byId, posted, bcPosted, timeouts,
                isClosed: () => closed,
                fireAckBc(data: unknown): void { activeBc?.onmessage?.({ data }); },
                fireAckMsg(ev: unknown): void { for (const fn of winListeners['message'] || []) fn(ev); },
                fireStorage(ev: unknown): void { for (const fn of winListeners['storage'] || []) fn(ev); }
            };
        };

        // WEB-074: OAuth error handled without echoing params; malformed/untrusted states show non-empty error-text & send nothing
        const errCase = runRelay('?error=access_denied&error_description=User+denied+secret_param');
        assert.equal(errCase.byId['error-msg'].style['display'], 'block');
        assert(!errCase.byId['error-text'].textContent.includes('secret_param'), 'WEB-074: OAuth error never echoes raw params');
        assert.equal(errCase.bcPosted.length + errCase.posted.length, 0);

        for (const badState of ['', 'notsplitnonce', 'https://evil.example|abc12345', 'https://www.legendmod.ml|']) {
            const bad = runRelay('?code=secretcode999&state=' + encodeURIComponent(badState));
            assert.equal(bad.byId['error-msg'].style['display'], 'block', 'WEB-074: error panel for state ' + badState);
            assert(bad.byId['error-text'].textContent.trim().length > 0, 'WEB-074: error-text non-empty for state ' + badState);
            assert(!bad.byId['error-text'].textContent.includes('secretcode999'), 'WEB-074: error text does not leak code');
            assert.equal(bad.bcPosted.length + bad.posted.length, 0, 'WEB-074: no delivery attempted on bad state');
        }

        // WEB-073: blocked channels -> shows deliveryFailed, does not auto-close
        const failed = runRelay('?code=mycode123&state=' + encodeURIComponent('https://www.legendmod.ml|nonce12345'), { throwBc: true, throwStorage: true });
        assert.equal(failed.byId['error-msg'].style['display'], 'block');
        assert(failed.byId['error-text'].textContent.includes('Could not reach'));
        assert.equal(failed.timeouts.length, 0);

        // WEB-073: unacknowledged send stays open with unconfirmed guidance; matching ack closes
        const sentOnly = runRelay('?code=mycode123&state=' + encodeURIComponent('https://www.legendmod.ml|nonce12345'), { hasOpener: true });
        assert.equal(sentOnly.posted.length > 0, true);
        const ackWait = sentOnly.timeouts.find(t => !t.cleared && t.ms === 4000);
        assert(ackWait);
        ackWait.fn();
        assert.equal(sentOnly.isClosed(), false, 'WEB-073: no blind auto-close when unacknowledged');
        assert(sentOnly.byId['relay-status'].textContent.includes('not confirm'), 'WEB-073: updates guidance on unconfirmed ack');

        const acked = runRelay('?code=mycode123&state=' + encodeURIComponent('https://www.legendmod.ml|nonce12345'), { hasOpener: true });
        acked.fireAckBc({ type: 'legendmod_discord_ack', nonce: 'wrong', accepted: true });
        assert.equal(acked.timeouts.some(t => t.ms === 800), false, 'WEB-073: wrong nonce ignored');
        acked.fireAckBc({ type: 'legendmod_discord_ack', nonce: 'nonce12345', accepted: true });
        const closer = acked.timeouts.find(t => t.ms === 800);
        assert(closer, 'WEB-073: matching nonce triggers auto-close timer');
        closer.fn();
        assert.equal(acked.isClosed(), true);

        // Missing-key fallback (unloaded i18n bundle returning key string still falls back to English)
        const keyEcho = runRelay('?code=x&state=notsplit', { lmT: (k: string) => k });
        assert(!keyEcho.byId['error-text'].textContent.startsWith('site.lc.auth.'), 'WEB-074: missing translation key falls back to English');

        // Storage-only fallback acknowledges via storage removal
        const storageAck = runRelay('?code=mycode123&state=' + encodeURIComponent('https://www.legendmod.ml|nonce12345'), { throwBc: true, hasOpener: false });
        storageAck.fireStorage({ key: 'legendmod_discord', newValue: null });
        const sCloser = storageAck.timeouts.find(t => t.ms === 800);
        assert(sCloser, 'WEB-073: storage removal triggers auto-close timer');
        sCloser.fn();
        assert.equal(storageAck.isClosed(), true);
    }
});

check('conservative HTML execution source inventory', () => {
    const { scanHtmlExecution } = require('../audit/html-execution.js') as HtmlExecutionMod;
    const cases: ReadonlyArray<readonly [string, readonly string[]]> = [
        ['<!-- <script>x()</script> --><script type="application/ld+json">{"x":1}</script><script>start()</script>', ['inline-script']],
        ['<script src="/lib/a.js"></script><button onclick="go(\'x>y\')">a</button>', ['script-src', 'handler']],
        ['<textarea><script>x()</script></textarea><style>.x{content:"<button onclick=x()>"}</style>', []],
        ['<a href="java&#x73;cript&#58;go()">x</a><iframe srcdoc="&lt;script&gt;x()&lt;/script&gt;"></iframe>', ['script-url', 'srcdoc']],
        ['<script type="application/custom">x()</script>', ['review', 'inline-script']],
        ['<template><button onclick=go()>x</button></template>', ['handler']],
        ['<script src="a.js">ignored()</script>', ['script-src', 'inline-script']],
        ['<script>var x="<script>";</script>', ['inline-script', 'review']],
        ['<script>x()', ['inline-script', 'review']],
        ['<!-- x', ['review']],
        ['<button onclick="x()" onclick="y()">', ['handler', 'review', 'handler']],
        ['<a href="java&Tab;script:go()">x</a>', ['script-url']],
        ['<iframe src="data:text/html,test"></iframe>', ['review']],
        ['<script type=module>export {};</script>', ['inline-script']],
        ['<script type="importmap">{}</script>', []],
        ['<script type="text/javascript1.5">x()</script>', ['inline-script']],
        ['<noscript><button onclick=x()>X</button></noscript>', ['handler']],
        ['<button onclick="unfinished', ['review']],
        ['<script>  </script>', []],
        ['<a href="/normal">a</a>', []]
    ];
    for (const [html, expected] of cases)
        assert.deepEqual(scanHtmlExecution(html).map(r => r.kind), expected, html);
    assert.equal(scanHtmlExecution('\n\n<button onclick=x()>')[0].line, 3);
    assert.equal(scanHtmlExecution('<template><button onclick=x()>')[0].context, 'template-or-noscript');
    const page = '<p>a</p><script>\nrun();\n</script>';
    const body = scanHtmlExecution(page)[0];
    assert.equal(page.slice(body.start, body.end), '\nrun();\n');
});

checkAsync('#132 WEB-R01 post-audit regressions: R06, WEB-034, WEB-040, WEB-053, WEB-110/111/114/116', async () => {
    const readRepo = (rel: string): string => fs.readFileSync(path.join(redirectRoot, rel), 'utf8');

    // WEB-053: 58-byte PNG with valid CRCs & 1-byte bogus IDAT rejected by Skin Studio restoreCollection
    {
        const checkerJs = readRepo('skins/skinchecker-page.js');
        const colBuf = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c48900000001494441540028387de80000000049454e44ae426082', 'hex');
        const hdr = new TextEncoder().encode(JSON.stringify({ v: 1, items: [{ id: 'bogus-idat', n: 'BadIdat', t: 1, favorite: false, image: colBuf.length, thumb: colBuf.length, project: 0 }] }));
        const pref = new Uint8Array(12);
        pref.set(new TextEncoder().encode('LMCOLL1\n'));
        new DataView(pref.buffer).setUint32(8, hdr.length, true);
        const checkerHtml2 = readRepo('skins/skinchecker.html');
        const elems = new Map<string, MiniHtml>();
        const fakeCtx2d = {
            filter: 'none', imageSmoothingEnabled: true, imageSmoothingQuality: 'high',
            clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, beginPath() {}, arc() {}, clip() {}, closePath() {},
            drawImage() {}, fillRect() {}, strokeRect() {}, stroke() {}, fill() {}, fillText() {}, strokeText() {}, moveTo() {}, lineTo() {},
            measureText: () => ({ width: 10 }), getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
            createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
            putImageData() {}, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} })
        };
        class CkEl2 extends MiniHtml {
            files: unknown[] = [];
            valueAsNumber = 0;
            checked = false;
            override dispatch(ev: MiniEvent): void {
                for (let n: MiniEl | null = this; n; n = n.parent) {
                    for (const fn of n.listeners[ev.type] || []) fn.call(n, ev);
                }
            }
            getContext(kind: string): unknown { return kind === '2d' ? fakeCtx2d : null; }
            toBlob(cb: (b: Blob | null) => void, mime = 'image/png'): void { cb(new Blob([new Uint8Array([1, 2, 3])], { type: mime })); }
            toDataURL(): string { return 'data:image/png;base64,AA=='; }
            getBoundingClientRect() { return { left: 0, top: 0, width: 320, height: 320 }; }
            blur() {}
        }
        const tagById2 = new Map<string, string>();
        for (const m of checkerHtml2.matchAll(/<(canvas|select|input|button|output|progress|div|span|details|section|p|h[1-6]|a|img|video)\b[^>]*\bid="([^"]+)"/gi)) {
            if (!tagById2.has(m[2])) tagById2.set(m[2], m[1].toLowerCase());
        }
        for (const [id, tag] of tagById2) {
            const e = new CkEl2(tag, { id });
            if (tag === 'select') e.value = id === 'export-size' ? '512' : id === 'export-format' ? 'png' : 'auto';
            if (tag === 'input' && id === 'webp-quality') e.value = '90';
            if (tag === 'input' && id === 'webp-target') e.value = '0';
            elems.set(id, e);
        }
        let opens = 0, idbEnabled = false;
        const fakeDbObj = {
            objectStoreNames: { contains: () => true },
            close() {},
            transaction: () => {
                const tx: Record<string, unknown> = {};
                return {
                    objectStore: () => ({
                        getAll: () => {
                            const r: Record<string, unknown> = {};
                            Promise.resolve().then(() => { r['result'] = []; (r['onsuccess'] as (() => void) | undefined)?.(); });
                            return r;
                        },
                        get: () => {
                            const r: Record<string, unknown> = {};
                            Promise.resolve().then(() => { r['result'] = undefined; (r['onsuccess'] as (() => void) | undefined)?.(); });
                            return r;
                        }
                    }),
                    set oncomplete(fn: () => void) { tx['oncomplete'] = fn; Promise.resolve().then(() => fn()); },
                    get oncomplete() { return tx['oncomplete'] as () => void; }
                };
            }
        };
        const ckCtx: Record<string, unknown> = {
            document: {
                readyState: 'complete', hidden: false, activeElement: null,
                body: new MiniHtml('body'),
                getElementById: (id: string) => elems.get(id) ?? null,
                createElement: (tag: string) => new CkEl2(tag),
                querySelectorAll: () => [],
                addEventListener: () => undefined
            },
            location: { href: 'https://www.legendmod.ml/skins/skinchecker.html', search: '', hash: '' },
            HTMLElement: miniTagClass(''), HTMLCanvasElement: miniTagClass('canvas'),
            HTMLSelectElement: miniTagClass('select'), HTMLInputElement: miniTagClass('input'),
            HTMLButtonElement: miniTagClass('button'), HTMLOutputElement: miniTagClass('output'),
            HTMLProgressElement: miniTagClass('progress'), HTMLImageElement: miniTagClass('img'),
            HTMLVideoElement: miniTagClass('video'), HTMLAnchorElement: miniTagClass('a'),
            HTMLDetailsElement: miniTagClass('details'), HTMLMediaElement: { HAVE_CURRENT_DATA: 2 },
            localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
            crypto: { randomUUID: () => '22222222-2222-4222-8222-222222222222', getRandomValues: (a: Uint8Array) => a, subtle: { digest: async () => new Uint8Array(32).buffer } },
            lmT: (k: string) => k, setTimeout: () => 1, clearTimeout: () => undefined, setInterval: () => 1, clearInterval: () => undefined,
            addEventListener: () => undefined, performance: { now: () => 100 },
            Image: class { onload: unknown = null; onerror: unknown = null; set src(_: string) {} removeAttribute() {} },
            AbortController, URL, Blob, File, Uint8Array, Uint32Array, DataView, TextEncoder, TextDecoder, atob, btoa, navigator: {},
            window: {} as Record<string, unknown>
        };
        ckCtx['window'] = ckCtx;
        vm.runInNewContext(checkerJs, ckCtx);
        await new Promise(r => setImmediate(r));
        // WEB-040: initial missing indexedDB resolves null without caching settled null promise; later indexedDB opens cleanly
        idbEnabled = true;
        ckCtx['indexedDB'] = {
            open() {
                opens++;
                const req: Record<string, unknown> = { result: fakeDbObj };
                Promise.resolve().then(() => (req['onsuccess'] as (() => void) | undefined)?.());
                return req;
            }
        };
        const cfInput = elems.get('collection-file') as unknown as { files: unknown[]; dispatch: (e: MiniEvent) => void };
        cfInput.files = [new Blob([pref, hdr, colBuf, colBuf], { type: 'application/octet-stream' })];
        cfInput.dispatch(new MiniEvent('change', elems.get('collection-file')!));
        await new Promise(r => setImmediate(r));
        await new Promise(r => setImmediate(r));
        assert(opens > 0, 'WEB-040: initial absent indexedDB did not latch dbOpening permanently');
        assert.equal(elems.get('status')?.textContent, 'site.skins.skinchecker.backupInvalid', 'WEB-053: 58-byte invalid-IDAT PNG rejected by collection restore');
        void idbEnabled;
    }

    // R06: Theme Bridge reset preserves untouched authored a[href*="lm="] links while restoring mutated links
    {
        const mkAnchor = (href: string) => {
            const a = new MiniHtml('a', { href });
            (a as unknown as { closest: (s: string) => unknown }).closest = (s: string) => s === 'a[href]' ? a : null;
            Object.defineProperty(a, 'href', {
                get() { return a.getAttribute('href') || ''; },
                set(v: string) { a.setAttribute('href', v); },
                configurable: true
            });
            return a;
        };
        const authored = mkAnchor('https://www.legendmod.ml/nicks/#lm=eyJ0IjoiMSIsImxhbmciOiJlbiJ9');
        const plain = mkAnchor('https://www.legendmod.ml/skins/');
        const docListeners: Record<string, Array<(e: unknown) => void>> = {};
        const resetBtnHolder = { el: null as MiniHtml | null };
        const tbCtx: Record<string, unknown> = {
            document: {
                documentElement: Object.assign(new MiniHtml('html'), { style: { setProperty() {}, removeProperty() {} } }),
                head: { appendChild() {} },
                body: Object.assign(new MiniHtml('body'), { appendChild(n: MiniHtml) { resetBtnHolder.el = n; } }),
                getElementById: (id: string) => id === 'lm-bridge-reset' ? resetBtnHolder.el : null,
                createElement: (t: string) => new MiniHtml(t),
                querySelector: () => null,
                querySelectorAll: () => [authored, plain],
                addEventListener: (t: string, fn: (e: unknown) => void) => { (docListeners[t] ||= []).push(fn); }
            },
            location: { href: 'https://www.legendmod.ml/#lm=' + encodeURIComponent(Buffer.from('{"mc":"#01d9cc"}').toString('base64url')), hash: '#lm=' + encodeURIComponent(Buffer.from('{"mc":"#01d9cc"}').toString('base64url')), pathname: '/', origin: 'https://www.legendmod.ml' },
            history: { replaceState() {} },
            sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
            localStorage: { getItem: () => null },
            addEventListener() {}, removeEventListener() {},
            setTimeout: () => 1, clearTimeout() {},
            URL, WeakMap, JSON, atob, btoa, Uint8Array, TextDecoder, TextEncoder,
            window: {} as Record<string, unknown>
        };
        tbCtx['top'] = tbCtx; tbCtx['self'] = tbCtx; tbCtx['window'] = tbCtx;
        vm.runInNewContext(readRepo('lib/lm-theme-bridge.js'), tbCtx);
        // Simulate click on plain link (bridge mutates plain), never touching authored link
        (docListeners['click'] || []).forEach(fn => fn({ target: plain }));
        assert(plain.href.includes('#lm='), 'R06: bridge decorates navigated link');
        const lmThemeBridge = tbCtx['lmThemeBridge'] as { reset(): void };
        lmThemeBridge.reset();
        assert.equal(authored.href, 'https://www.legendmod.ml/nicks/#lm=eyJ0IjoiMSIsImxhbmciOiJlbiJ9', 'R06: authored link preserved untouched');
        assert.equal(plain.href, 'https://www.legendmod.ml/skins/', 'R06: bridge-mutated link restored to exact original href');
    }

    // WEB-114: nick-ui delayed clipboard rejection must not run execCommand fallback over newer copy
    {
        let clipboardVal = '';
        let execCalls = 0;
        const clickListeners: Array<(e: unknown) => void> = [];
        const mkNickItem = (txt: string) => {
            const wrap = new MiniHtml('div');
            const val = new MiniHtml('span', { class: 'lm-nick-value' });
            val.textContent = txt;
            const btn = new MiniHtml('button', { 'data-copy': '1' });
            Object.defineProperty(btn, 'parentElement', { value: wrap });
            Object.defineProperty(btn, 'isConnected', { value: true });
            Object.assign(btn, { focus() {} });
            wrap.appendChild(val); wrap.appendChild(btn);
            wrap.querySelector = (s: string) => s === '.lm-nick-value' ? val : null;
            return { wrap, btn };
        };
        const aItem = mkNickItem('NickA'), bItem = mkNickItem('NickB');
        const resultEl = new MiniHtml('div');
        resultEl.appendChild(aItem.wrap); resultEl.appendChild(bItem.wrap);
        resultEl.contains = () => true;
        resultEl.addEventListener = (t: string, fn: (ev: MiniEvent) => void) => { if (t === 'click') clickListeners.push(fn as unknown as (e: unknown) => void); };
        const navEl = new MiniHtml('div');
        (navEl as unknown as { querySelectorAll: () => unknown[] }).querySelectorAll = () => [];
        const gridEl = new MiniHtml('div');
        Object.assign(gridEl, { replaceChildren() {}, scrollTop: 0 });
        const pickerEl = new MiniHtml('div');
        pickerEl.querySelector = (s: string) => s === '.lm-nick-categories' ? navEl : s === '.lm-nick-symbol-grid' ? gridEl : null;
        const nickIn = new MiniHtml('input'); nickIn.value = '';
        const statusEl2 = new MiniHtml('div');
        const byId: Record<string, unknown> = {
            'nick_generator': nickIn, 'nick_generator_result': resultEl, 'emojis': pickerEl,
            'lm-nick-status': statusEl2, 'lm-nick-count': new MiniHtml('span')
        };
        let rejectA!: () => void;
        let callIdx = 0;
        const nCtx: Record<string, unknown> = {
            document: {
                getElementById: (id: string) => byId[id] ?? null,
                querySelector: () => null,
                createDocumentFragment: () => new MiniHtml('frag'),
                createElement: (t: string) => Object.assign(new MiniHtml(t), { select() {}, remove() {} }),
                createRange: () => ({ selectNodeContents() {} }),
                execCommand: () => { execCalls++; clipboardVal = 'NickA'; return true; },
                body: new MiniHtml('body'),
                addEventListener() {}
            },
            navigator: {
                clipboard: {
                    writeText: (v: string) => {
                        callIdx++;
                        if (callIdx === 1) return new Promise<void>((_res, rej) => { rejectA = rej; });
                        clipboardVal = v;
                        return Promise.resolve();
                    }
                }
            },
            getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
            nickGenerator: { maxLength: 15, styles: [] },
            LMNicknameSymbols: [{ label: 'S', symbols: ['★'] }],
            lmT: (k: string) => k, LMi18n: null, LMPublicTheme: null,
            Array, Promise, setTimeout: () => 1, clearTimeout() {}, window: {} as Record<string, unknown>
        };
        nCtx['window'] = nCtx;
        vm.runInNewContext(readRepo('nicks/nick-ui.js'), nCtx);
        clickListeners.forEach(fn => fn({ target: Object.assign(aItem.btn, { closest: () => aItem.btn }) }));
        clickListeners.forEach(fn => fn({ target: Object.assign(bItem.btn, { closest: () => bItem.btn }) }));
        await flush();
        rejectA();
        await flush();
        assert.equal(execCalls, 0, 'WEB-114: stale rejection does not run execCommand fallback');
        assert.equal(clipboardVal, 'NickB', 'WEB-114: newer clipboard write preserved');
    }

    // WEB-034: Knowledge Assistant body timeout enforced even when AbortSignal.timeout is absent
    {
        const kaTimers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
        const kaCreated: FakeKaEl[] = [];
        class FakeKaEl {
            tagName: string;
            id = '';
            className = '';
            type = '';
            hidden = false;
            disabled = false;
            readOnly = false;
            value = '';
            placeholder = '';
            maxLength = 0;
            autocomplete = '';
            title = '';
            href = '';
            target = '';
            rel = '';
            textContent = '';
            scrollTop = 0;
            scrollHeight = 0;
            rows = 0;
            accept = '';
            alt = '';
            loading = '';
            decoding = '';
            referrerPolicy = '';
            src = '';
            files: unknown[] = [];
            style: Record<string, string> = {};
            parentElement: FakeKaEl | null = null;
            attrs = new Map<string, string>();
            children: FakeKaEl[] = [];
            listeners: Record<string, Array<(e?: unknown) => void>> = {};
            classList = { toggle() {}, add() {}, remove() {} };
            constructor(t: string) { this.tagName = t.toUpperCase(); }
            get isConnected(): boolean { let cur: FakeKaEl | null = this; while (cur) { if (cur.tagName === 'BODY') return true; cur = cur.parentElement; } return false; }
            get firstElementChild(): FakeKaEl | null { return this.children[0] ?? null; }
            setAttribute(k: string, v: string): void { this.attrs.set(k, String(v)); }
            getAttribute(k: string): string | null { return this.attrs.get(k) ?? null; }
            removeAttribute(k: string): void { this.attrs.delete(k); }
            append(...nodes: FakeKaEl[]): void { for (const n of nodes) if (n && typeof n === 'object') { n.parentElement = this; this.children.push(n); } }
            prepend(...nodes: FakeKaEl[]): void { for (const n of nodes.reverse()) if (n && typeof n === 'object') { n.parentElement = this; this.children.unshift(n); } }
            replaceChildren(...nodes: FakeKaEl[]): void { this.children = nodes.filter(n => n && typeof n === 'object'); for (const n of this.children) n.parentElement = this; }
            closest(sel: string): FakeKaEl | null {
                if (sel === 'fieldset[disabled]') {
                    let cur: FakeKaEl | null = this;
                    while (cur) { if (cur.tagName === 'FIELDSET' && cur.disabled) return cur; cur = cur.parentElement; }
                }
                return null;
            }
            remove(): void {
                if (this.parentElement) {
                    const idx = this.parentElement.children.indexOf(this);
                    if (idx >= 0) this.parentElement.children.splice(idx, 1);
                    this.parentElement = null;
                }
            }
            focus(): void {}
            select(): void {}
            addEventListener(t: string, fn: (e?: unknown) => void): void { (this.listeners[t] ||= []).push(fn); }
            getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 20 }; }
        }
        const kaBody = new FakeKaEl('body');
        const kaById: Record<string, FakeKaEl> = {};
        let kaFetches=0;
        const kaCtx: Record<string, unknown> = {
            navigator:{},
            document: {
                getElementById: (id: string) => kaById[id] ?? null,
                querySelectorAll: () => [],
                createElement: (t: string) => { const e = new FakeKaEl(t); kaCreated.push(e); return e; },
                createTextNode: (t: string) => ({ textContent: t }),
                body: kaBody,
                addEventListener() {}
            },
            location: { origin: 'https://www.legendmod.ml', href: 'https://www.legendmod.ml/' },
            fetch: () => {kaFetches++;return Promise.resolve({ ok: true, status: 200, json: () => new Promise(() => undefined), text: () => new Promise(() => undefined) });},
            AbortController,
            AbortSignal: Object.assign(function () {}, { prototype: AbortSignal.prototype }), // explicitly missing AbortSignal.timeout (WEB-034)
            URL, RegExp, Map, Set, Promise, Error, JSON, Array, Object, String, Number,
            setTimeout: (fn: () => void, ms: number) => { kaTimers.push({ fn, ms, cleared: false }); return kaTimers.length; },
            clearTimeout: (id: number) => { if (kaTimers[id - 1]) kaTimers[id - 1].cleared = true; },
            lmT: (k: string) => k, LMi18n: null, LMPublicTheme: null,
            window: {} as Record<string, unknown>
        };
        kaCtx['window'] = kaCtx;
        const assistantSource=readRepo('lib/lm-knowledge-assistant.js');
        const assistantTestSource=assistantSource.replace(/\}\)\(\);\s*$/,'globalThis.answerTest={ask,seed(records){index=records?createIndex(records):null;nativeReady=!!records;panel.hidden=!records;previous="Legend Clan: Who We Are";},renderNativeSources,renderSkinBrowser,getSkinCache(){return skinCatalogueCache;}};})();');
        assert.notEqual(assistantTestSource,assistantSource);
        vm.runInNewContext(assistantTestSource,kaCtx);
        type RenderDoc={title:string;body:string;context:string;source:string;link:string;updated:string;rank:number};
        const assistant=kaCtx['answerTest'] as {ask(q:string):Promise<void>;seed(rows:RenderDoc[]|null):void;renderNativeSources(parent:FakeKaEl,rows:RenderDoc[]):void;renderSkinBrowser(m:FakeKaEl,raw:string):void;getSkinCache():unknown};
        const flatten=(node:FakeKaEl):string=>[node.textContent,...(node.children||[]).map(flatten)].join(' ');
        const tree=(node:FakeKaEl):FakeKaEl[]=>[node,...(node.children||[]).flatMap(tree)];
        const log=kaCreated.find(e=>e.className==='lm-help-log')!;
        // One transient launcher owns the old question browser and the new tools.
        const launcher=kaCreated.find(e=>e.id==='lm-help-launcher')!;
        const choiceList=kaCreated.find(e=>e.id==='lm-help-choices')!;
        const tabs=kaCreated.find(e=>e.className==='lm-help-launcher-tabs')!;
        const headerTool=kaCreated.find(e=>e.className==='lm-help-tool-launch')!;
        const open=kaCreated.find(e=>e.className==='lm-help-launch')!;
        const resetChat=kaCreated.find(e=>e.className==='lm-help-reset')!;
        const press=(node:FakeKaEl)=>{for(const fn of node.listeners['click']||[])fn();};
        const toolsInTray=()=>tree(choiceList).filter(n=>n.className==='lm-help-tool-button');
        press(open);
        assert.equal(log.children.length,1,'welcome must not contain a second tool menu');
        assert.equal(toolsInTray().length,6);
        assert(!flatten(choiceList).includes('assistantGettingStarted'));
        assert.equal(tabs.children[0]!.getAttribute('aria-pressed'),'true');
        press(tabs.children[1]!);
        assert.equal(toolsInTray().length,0,'topics and tools must not be shown together');
        assert(flatten(choiceList).includes('assistantGettingStarted'));
        const hasNavIcon=(node:FakeKaEl)=>node.children.some(n=>n.className==='lm-help-nav-icon'&&n.getAttribute('aria-hidden')==='true');
        assert(hasNavIcon(choiceList.children[0]!),'topic entry has a decorative directional icon');
        press(choiceList.children[0]!);
        assert(flatten(choiceList).includes('assistantInstallQuestion'));
        assert.equal(choiceList.children[0]!.className,'lm-help-guide-back');
        assert(hasNavIcon(choiceList.children[0]!),'back icon must not replace the accessible label');
        assert(choiceList.children[0]!.textContent.length>0);
        press(choiceList.children[0]!);
        assert(flatten(choiceList).includes('assistantGettingStarted'),'back still returns to the topics list');
        press(tabs.children[0]!);
        assert.equal(toolsInTray().length,6);
        press(choiceList.children[choiceList.children.length-1]!);
        assert.equal(toolsInTray().length,30);
        press(choiceList.children[choiceList.children.length-1]!);
        assert.equal(toolsInTray().length,6);
        for(let i=0;i<4;i++){press(headerTool);assert(launcher.hidden);press(headerTool);assert(!launcher.hidden);}
        assert.equal(log.children.length,1,'opening the launcher cannot append conversation messages');
        assert.equal(kaFetches,0,'browsing launcher must not load knowledge');
        press(resetChat);
        assert.equal(toolsInTray().length,6);
        assert(!launcher.hidden);
        assert.equal(log.children.length,1);
        const doc={title:'Legend Clan: The birth of the clan',body:'The clan was founded on 12/11/2016. DOCUMENT BODY MUST NOT REPEAT.',context:'Legend Clan | Published historical account; not proof of current status',source:'/knowledge/project-pages.json',link:'https://www.legendmod.ml/Lc/Afewthings.html',updated:'',rank:0};
        assistant.seed([doc]);
        let prompts=0;
        kaCtx['LanguageModel']={availability:async()=> 'available',create:async()=>({prompt:async (p:string)=>{prompts++;assert(p.includes('You are Legend AI'));return 'The published clan history dates its founding to 12 November 2016.';},destroy(){}})};
        await assistant.ask('who are you?');
        assert(flatten(log.children[log.children.length-1]!).includes('assistantIdentity'));
        assert(launcher.hidden,'submitting a question closes the launcher');
        assert.equal(headerTool.getAttribute('aria-expanded'),'false');
        const transcriptLength=log.children.length;
        press(headerTool);assert(!launcher.hidden);press(headerTool);assert(launcher.hidden);
        assert.equal(log.children.length,transcriptLength,'opening tools during chat preserves transcript');
        assert.equal(prompts,0);assert.equal(kaFetches,0,'identity requires no model or network');
        await assistant.ask('When was Legend Clan founded?');
        const reply=log.children[log.children.length-1]!;
        assert(flatten(reply).includes('12 November 2016'));
        assert(!flatten(reply).includes('DOCUMENT BODY MUST NOT REPEAT'),'native answer replaces retrieved document bodies');
        assert(!flatten(reply).includes('assistantNativeVerify'),'no repeated AI disclaimer');
        assert(!flatten(reply).includes('assistantNativeAnswer'),'no visible technical heading');
        assert.equal(tree(reply).filter(n=>n.tagName==='DETAILS').length,1,'one optional source drawer');
        assert.equal(tree(reply).filter(n=>n.tagName==='A').length,2,'clan action and one original source link');
        assert(tree(reply).some(n=>n.tagName==='A'&&n.href===doc.link));
        const sourceList=new FakeKaEl('div');
        assistant.renderNativeSources(sourceList,[doc,{...doc,title:'Another excerpt'}]);
        assert.equal(tree(sourceList).filter(n=>n.tagName==='A').length,1,'same original page is not duplicated');
        await assistant.ask('who are you?');
        assert(flatten(log.children[log.children.length-1]!).includes('assistantIdentity'));
        assert.equal(prompts,1,'identity still bypasses inference after clan discussion');
        kaCtx['LanguageModel']={availability:async()=> 'available',create:async()=>({prompt:async()=> 'UNKNOWN',destroy(){}})};
        await assistant.ask('When was Legend Clan founded?');
        assert(flatten(log.children[log.children.length-1]!).includes('DOCUMENT BODY MUST NOT REPEAT'),'documentation remains the fallback if AI cannot answer');
        delete kaCtx['LanguageModel'];

        // PR #188 lifecycle, theme backup reopen, clipboard manual fallback, and skin cache tests
        await assistant.ask('Open theme designer');
        const fsList1 = tree(log).filter(n => n.tagName === 'FIELDSET');
        assert.equal(fsList1.length, 1, 'PR #188: opening theme designer renders active fieldset');
        const fs1 = fsList1[0]!;
        const copyBtn = tree(fs1).find(n => n.tagName === 'BUTTON' && n.textContent.includes('Copy palette values'))!;
        press(copyBtn);
        await flush();
        assert(tree(fs1).some(n => n.tagName === 'TEXTAREA' && n.className === 'lm-help-manual-copy' && n.value.includes('mainColor')), 'PR #188: copyWithFallback renders manual textarea when clipboard API is absent');

        const picker1 = tree(fs1).find(n => n.tagName === 'INPUT' && n.type === 'file')!;
        let resolveBackup1!: (s: string) => void;
        picker1.files = [{ size: 128, text: () => new Promise<string>(r => { resolveBackup1 = r; }) }];
        (picker1.listeners['change'] || []).forEach(fn => fn());
        assert.equal(picker1.disabled, true, 'PR #188: picker disabled while reading backup');
        await assistant.ask('who are you?');
        assert.equal(fs1.disabled, true, 'PR #188: asking another question disables retired theme fieldset');
        assert.equal(fs1.getAttribute('data-retired'), 'true', 'PR #188: retired session marked data-retired');
        resolveBackup1(JSON.stringify({ ogarioThemeSettings: { mainColor: '#112233' } }));
        await flush();
        assert.equal(picker1.disabled, true, 'PR #188: late backup resolution cannot re-enable retired picker');

        const reopenBtn = tree(fs1.parentElement!).find(n => n.tagName === 'BUTTON' && n.textContent.includes('Open again'))!;
        press(reopenBtn);
        await flush();
        const fsList2 = tree(log).filter(n => n.tagName === 'FIELDSET');
        assert.equal(fsList2.length, 2, 'PR #188: Open again creates a fresh theme designer session');
        const fs2 = fsList2[1]!;
        assert.equal(fs2.disabled, false);
        const picker2 = tree(fs2).find(n => n.tagName === 'INPUT' && n.type === 'file')!;
        picker2.files = [{ size: 128, text: async () => JSON.stringify({ ogarioThemeSettings: { mainColor: '#445566' } }) }];
        (picker2.listeners['change'] || []).forEach(fn => fn());
        await flush();
        assert(flatten(fs2).includes('#445566'), 'PR #188: reopened theme designer processes second backup file cleanly');

        const skinHtml = readRepo('skins/index.html');
        const skinHost1 = new FakeKaEl('div'), skinHost2 = new FakeKaEl('div');
        assistant.renderSkinBrowser(skinHost1, skinHtml);
        const cache1 = assistant.getSkinCache();
        assistant.renderSkinBrowser(skinHost2, skinHtml);
        const cache2 = assistant.getSkinCache();
        assert(cache1 !== null && cache1 === cache2, 'PR #188: renderSkinBrowser caches parsed catalogue across repeated opens');

        assistant.seed(null);
        const kaForm = kaCreated.find(e => e.tagName === 'FORM')!;
        const kaInput = kaCreated.find(e => e.tagName === 'INPUT')!;
        kaInput.value = 'how do presets work';
        (kaForm.listeners['submit'] || []).forEach(fn => fn({ preventDefault() {} }));
        await flush();
        const deadline12s = kaTimers.filter(t => !t.cleared && t.ms === 12000);
        assert(deadline12s.length > 0, 'WEB-034: 12000ms deadline timer remains armed while response.json() body pends without AbortSignal.timeout');
        deadline12s.forEach(t => t.fn());
        await flush();
    }

    // WEB-R02 R09: decodePngBlob closes late-resolved ImageBitmap on timeout and fails explicitly if no decoder exists
    const checkerJs = readRepo('skins/skinchecker-page.js');
    {
        const decSrc = checkerJs.slice(checkerJs.indexOf('async function decodePngBlob'), checkerJs.indexOf('async function validatePng'));
        let closeCalls = 0;
        let resolveLate!: (b: { width: number; height: number; close(): void }) => void;
        let decTimer: (() => void) | null = null;
        const decFn = new Function('createImageBitmap', 'window', 'Image', 'URL', 'return (' + decSrc + ');') as (
            cib: unknown, win: unknown, im: unknown, url: unknown
        ) => (b: Blob, w: number, h: number) => Promise<void>;
        const dec1 = decFn(
            () => new Promise(res => { resolveLate = res; }),
            { setTimeout: (f: () => void) => { decTimer = f; return 1; } },
            undefined, undefined
        );
        const pTimeout = dec1(new Blob(['x']), 64, 64).catch(e => (e as Error).message);
        decTimer!();
        assert.equal(await pTimeout, 'PNG timeout', 'R09: decodePngBlob rejects with PNG timeout');
        resolveLate({ width: 64, height: 64, close() { closeCalls++; } });
        await flush();
        assert.equal(closeCalls, 1, 'R09: late-settled ImageBitmap is closed once after timeout');

        const decMissing = decFn(undefined, { setTimeout }, undefined, undefined);
        const pMiss = await decMissing(new Blob(['x']), 64, 64).then(() => 'ok', e => (e as Error).message);
        assert.equal(pMiss, 'PNG decoder unavailable', 'R09: missing decoder fails explicitly');
    }

    // WEB-R02 R08 (the real restoreDraft): the stored draft becomes the autosave baseline only when its restore
    // commits; after a failed or cancelled restore the image on screen still sees that draft as a conflict
    {
        const restoreSrc = checkerJs.slice(checkerJs.indexOf('async function restoreDraft'), checkerJs.indexOf('async function clearDraft'));
        type RestoreHarness = { restoreDraft(): Promise<void>; base(): string | null };
        const mkRestore = new Function('env', 'var draftBusy = false, loading = false, draftExists = true, img = {}, draftAutoEpoch = 0, draftSuspended = false,' +
            ' activeRestoreToken = 0, persistedDraftFingerprint = "", draftTimer = 0, loadSeq = 1, draftSerial = 0, baseDraftRev = null;' +
            ' var window = env.window, studioText = env.studioText, draftAuto = env.draftAuto, urlIn = { value: "" }, modeIn = { value: "" },' +
            ' draftFingerprint = function () { return "fp"; }, draftMessage = function () { }, canExport = function () { return true; },' +
            ' scheduleDraft = function () { }, syncControls = function () { }, readDraft = env.readDraft, URL = env.URL, loadSrc = env.loadSrc;\n' +
            restoreSrc + '\nreturn { restoreDraft: restoreDraft, base: function () { return baseDraftRev; } };') as (env: unknown) => RestoreHarness;
        const runRestore = async (outcome: 3 | 7 | 8): Promise<string | null> => {
            const h = mkRestore({
                window: { confirm: () => true }, studioText: () => '', draftAuto: { checked: true },
                readDraft: async () => ({ project: { nick: 'A', source: new Blob(['a']), mode: 'auto' }, updatedAt: 1, tabId: 't', rev: 'rev-A' }),
                URL: { createObjectURL: () => 'blob:a' },
                loadSrc: (...args: unknown[]) => { (args[outcome] as () => void)(); }
            });
            await h.restoreDraft();
            return h.base();
        };
        assert.equal(await runRestore(7), null, 'R08: a failed restore leaves the autosave baseline unset (the stored draft stays a conflict)');
        assert.equal(await runRestore(8), null, 'R08: a cancelled restore leaves the autosave baseline unset');
        assert.equal(await runRestore(3), 'rev-A', 'R08: a committed restore takes the restored draft as the baseline');
    }

    // WEB-R02 R08 & R10 & WEB-099 contracts in generated skins/skinchecker-page.js
    assert(!/baseDraftRev\s*=\s*res\.project\s*\?\s*res\.rev\s*:\s*''/.test(
        checkerJs.slice(checkerJs.indexOf('async function refreshDraft'), checkerJs.indexOf('function scheduleDraft'))
    ), 'R08: refreshDraft must not advance baseDraftRev passively without user restore/save');
    assert.match(checkerJs, /!force\s*&&\s*\(\(baseDraftRev === null && existingProj\)\s*\|\|\s*\(baseDraftRev !== null && existingRev !== baseDraftRev\)\)/,
        'R08: writeDraft detects unseen pre-existing drafts, foreign updates, and external deletions');
    assert.match(checkerJs, /finally\s*\{\s*draftSuspended = false;\s+draftBusy = false;\s+syncControls\(\);\s+if \(deleteFailed && draftAuto\.checked\)\s+scheduleDraft\(\);/,
        'R10: clearDraft lifts draftSuspended before calling scheduleDraft() on failure');
    assert.match(checkerJs, /preSnapCanvas[\s\S]*await openCollection\(\)/,
        'WEB-099: snapshot canvas captured before awaiting IndexedDB when editable source has no portable original');

    // WEB-R02 monitor session lifecycle: cross-tab storage invalidation revokes isAuthorized() and memoryOnly 401 keeps localStorage
    {
        const monSrc = readRepo('lib/lm-monitor-common.js');
        const storeMap = new Map<string, string>([['lm_monitor_key', 'persisted-key']]);
        const winHandlers: Record<string, Array<(e?: unknown) => void>> = {};
        class FakeHtmlInput { value = ''; addEventListener() {} }
        const overlay = Object.assign(new MiniHtml('div'), { style: { display: '' } });
        const content = Object.assign(new MiniHtml('div'), { style: { display: '' } });
        const errorEl = Object.assign(new MiniHtml('div'), { style: { display: 'none' } });
        const userEl = Object.assign(new FakeHtmlInput(), { value: 'admin' });
        const passEl = Object.assign(new FakeHtmlInput(), { value: '' });
        const submitEl = Object.assign(new MiniHtml('button'), { addEventListener() {} });
        const domMap: Record<string, unknown> = { 'login-overlay': overlay, 'main-content': content, 'login-error': errorEl, 'login-user': userEl, 'login-pass': passEl, 'login-btn': submitEl };
        const fakeLs = {
            getItem: (k: string) => storeMap.has(k) ? storeMap.get(k)! : null,
            setItem: (k: string, v: string) => { storeMap.set(k, String(v)); },
            removeItem: (k: string) => { storeMap.delete(k); },
        };
        const mCtx: Record<string, unknown> = {
            document: { getElementById: (id: string) => domMap[id] ?? null, createElement: (t: string) => new MiniHtml(t) },
            HTMLInputElement: FakeHtmlInput,
            localStorage: fakeLs,
            location: { origin: 'https://www.legendmod.ml' },
            URL, Error, Promise, Object, Number, String, JSON,
            setTimeout: () => 1, clearTimeout() {},
            addEventListener: (t: string, fn: (e?: unknown) => void) => { (winHandlers[t] ||= []).push(fn); },
            window: {} as Record<string, unknown>,
        };
        mCtx['window'] = mCtx;
        vm.runInNewContext(monSrc, mCtx);
        const common = mCtx['LMMonitorCommon'] as { createGate(o: Record<string, unknown>): {
            checkAuth(): boolean; isAuthorized(): boolean; monitorKey(): string; doLogin(): void; bind(): void; apiFetch(u: string): Promise<unknown>;
        } };
        let fetchResp = { ok: true, status: 200, json: async () => ({}) };
        const gate = common.createGate({
            kind: 'live',
            validationUrl: 'https://api.legendmod.ml/stats',
            expectedUsername: 'admin',
            onAuthorized() {},
            onUnauthorized() {},
            fetcher: () => Promise.resolve(fetchResp),
        });
        gate.bind();
        assert.equal(gate.checkAuth(), true, 'monitor initial persisted auth passes');
        assert.equal(gate.isAuthorized(), true, 'monitor isAuthorized true after checkAuth');
        storeMap.set('lm_monitor_key', 'other-tab-key');
        (winHandlers['storage'] || []).forEach(fn => fn({ key: 'lm_monitor_key', storageArea: fakeLs }));
        assert.equal(gate.isAuthorized(), false, 'monitor cross-tab storage event revokes local session even if replacement key stored');
        /* Re-test memory-only 401 does not remove persisted key in localStorage */
        let throwSet = true;
        fakeLs.setItem = (k: string, v: string) => { if (throwSet) throw new Error('quota'); storeMap.set(k, String(v)); };
        passEl.value = 'mem-secret';
        gate.doLogin();
        await flush();
        throwSet = false;
        assert.equal(gate.isAuthorized(), true, 'monitor memory-only fallback authorized');
        fetchResp = { ok: false, status: 401, json: async () => ({}) };
        await gate.apiFetch('https://api.legendmod.ml/stats').catch(() => {});
        assert.equal(storeMap.get('lm_monitor_key'), 'other-tab-key', 'monitor memoryOnly 401 never deletes unrelated localStorage key');
    }
});

void (async (): Promise<void> => {
    for (const [name, fn] of asyncChecks) { await fn(); n++; console.log('ok ' + name); }
    console.log(n + ' URL checks passed');
})().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
