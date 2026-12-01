'use strict';
// Fast, offline checks: no generated files are written and publication is simulated only.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {changelogEntries}=require('../tools/changelog-releases');
const {editorialOutputs,publishedArticles}=require('../tools/site/editorial-news');
const root=path.join(__dirname,'..','..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
const entries=changelogEntries(read('changelog.html'));
const articles=JSON.parse(read('developers/news/articles.json'));
const home=read('index.html'),sitemap=read('sitemap.xml');
assert(articles.length,'Expected an editorial source fixture');
const draft={...articles[0],status:'draft',author:null,publishedAt:null};
const now=Date.parse('2026-12-01T22:00:00+02:00');
const out=editorialOutputs([draft],entries,home,sitemap,now);
assert.deepEqual(out.pages,{});
// Existing editorial markers, if any, are removed only from this in-memory fixture.
assert(!out.homepage.includes('/news/'+draft.slug+'.html'));
assert(!out.sitemap.includes('/news/'+draft.slug+'.html'));
const pub={...draft,status:'published',author:'Legend Clan',publishedAt:'2026-12-01T20:00:00+02:00'};
const result=editorialOutputs([pub],entries,out.homepage,out.sitemap,now);
const file='news/'+pub.slug+'.html',url='https://www.legendmod.ml/'+file,p=result.pages[file];
assert(p.includes('<link rel="canonical" href="'+url+'">'));
assert(p.includes('<time datetime="'+pub.publishedAt+'">'));
assert(p.includes('not independent coverage'));
const json=JSON.parse(p.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
assert.equal(json.datePublished,pub.publishedAt);assert.equal(json.author.name,pub.author);
assert.equal(json['@type'],'Article');assert.equal(json.url,url);
for(const id of pub.releaseIds)assert(p.includes('/releases/'+id+'.html'));
assert(result.homepage.includes('href="/'+file+'"'));
assert(result.sitemap.includes('<loc>'+url+'</loc>'));
assert.deepEqual(editorialOutputs([pub],entries,result.homepage,result.sitemap,now),result);
for(const invalid of [{...pub,publishedAt:null},{...pub,publishedAt:'2026-12-02T00:00:00+02:00'},
    {...pub,publishedAt:'2026-11-31T12:00:00+02:00'},{...pub,author:null},
    {...pub,releaseIds:['v9999']},{...pub,slug:'../x'},{...draft,publishedAt:pub.publishedAt}])
    assert.throws(()=>publishedArticles([invalid],entries,now));
assert.throws(()=>publishedArticles([pub,pub],entries,now));
const injection={...pub,title:'<script>&"',sections:[{heading:'<h2>',paragraphs:['</script><img src=x>']}]};
const escaped=editorialOutputs([injection],entries,out.homepage,out.sitemap,now).pages[file];
assert(!escaped.includes('</script><img src=x>'));
assert(escaped.includes('&lt;script&gt;&amp;&quot;'));
console.log('Editorial checks passed: draft exclusion, publication metadata, links, sitemap, stable generation, invalid inputs and escaping');
// The published release archive can be checked even from a shallow checkout.
const archive=require('../tools/changelog-releases');
const rss=read('rss.xml');
const releaseItems=rss.match(/<item>[\s\S]*?<\/item>/g)||[];
assert.equal(releaseItems.length,entries.length);
assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
assert(entries.every((e,i)=>!i||Number(entries[i-1].v)>Number(e.v)));
const locs=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
assert.equal(new Set(locs).size,locs.length);
assert.deepEqual(locs.filter(u=>u.includes('/releases/')),entries.filter(archive.indexableRelease).map(e=>'https://www.legendmod.ml/releases/'+e.id+'.html'));
for (let i=0;i<entries.length;i++) {
    const e=entries[i],p=read('releases/'+e.id+'.html');
    const url='https://www.legendmod.ml/releases/'+e.id+'.html';
    assert(p.includes('<link rel="canonical" href="'+url+'">'));
    assert(p.includes('href="/changelog.html#'+e.id+'"'));
    assert(p.includes('<meta name="robots" content="'+(archive.indexableRelease(e)?'index, follow':'noindex, follow')+'">'));
    assert(releaseItems[i].includes('<guid isPermaLink="true">https://www.legendmod.ml/changelog.html#'+e.id+'</guid>'));
    const meta=JSON.parse(p.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(meta.url,url); assert.equal(meta.about.softwareVersion,e.v);
}
console.log('Release archive checks passed: '+entries.length+' entries, '+locs.length+' sitemap URLs, canonical links and index directives');
