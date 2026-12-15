/* Content-derived versions for direct public-site CSS and JS references.
 * Keep generated icon CSS and picture markup under their existing generators.
 * Translation versions include every language bundle used by that page.
 */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');
import childProcess = require('node:child_process');
import i18nLib = require('../i18n/lib');
import publication = require('../tools/publish-snapshot');
const { createHash } = crypto;

interface FontAssetItem {
    file: string;
    sha256: string;
    bytes?: number;
}
interface FontManifest {
    fonts: FontAssetItem[];
    licenses: FontAssetItem[];
}

const root = path.resolve(__dirname, '../..');
const read = (file: string): string => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
type Reader = (file: string) => string;
const contentVersion = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);
// Validate the local font snapshot before generating links to it.
function verifyFonts(): void {
    const fontDir = 'css/website/fonts/';
    const manifest = JSON.parse(read(fontDir + 'manifest.json')) as FontManifest;
    const fontCSS = ['public-fonts.css', 'clan-book-fonts.css', 'public-help-fonts.css', 'public-legacy-fonts.css', 'monitor-fonts.css'].map(name => read('css/website/' + name)).join('\n');
    const fontNames = new Set<string>();
    for (const item of manifest.fonts) {
        if (!/^(inter|roboto-mono|crimson-text|playfair-display|rock-salt|neuton|oswald|amatic-sc|open-sans)-[a-f0-9]{16}\.woff2$/.test(item.file) || fontNames.has(item.file)) throw Error('Invalid font manifest entry');
        const data = fs.readFileSync(path.join(root, fontDir + item.file));
        const hash = createHash('sha256').update(data).digest('hex');
        if (hash !== item.sha256 || !item.file.includes(hash.slice(0, 16)) || data.length !== item.bytes || data.subarray(0, 4).toString() !== 'wOF2') throw Error('Invalid font asset: ' + item.file);
        fontNames.add(item.file);
    }
    const cssFonts = new Set([...fontCSS.matchAll(/url\(\/css\/website\/fonts\/([^)]*)\)/g)].map(m => m[1]!));
    if (cssFonts.size !== fontNames.size || [...cssFonts].some(name => !fontNames.has(name)) || /url\(https?:/i.test(fontCSS)) throw Error('Font CSS and manifest differ');
    for (const item of manifest.licenses) {
        if (!/^(inter|roboto-mono|crimson-text|playfair-display|rock-salt|neuton|oswald|amatic-sc|open-sans)-(OFL|LICENSE)\.txt$/.test(item.file) || createHash('sha256').update(read(fontDir + item.file)).digest('hex') !== item.sha256) throw Error('Invalid font license: ' + item.file);
    }
}

const shared = [
    'css/website/normalize.css',
    'css/website/public-fonts.css',
    'css/website/public-site.css',
    'lib/lm-public-site.js',
    'lib/lm-public-media.js'
];
const pages: Record<string, string[]> = {
    'nicks/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'css/website/public-nicks.css', 'lib/lm-public-site.js', 'nicks/symbols.js', 'nicks/nick-ui.js'],
    'skins/skinchecker.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'skinrotator.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js',
        'LMexpress/modules/server/snez-api.js', 'LMexpress/modules/server/agar-versions.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'index.html': [...shared, 'css/website/home-refresh.css', 'lib/lm-news-changelog.js',
        'lib/lm-server-status.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'Lc/Lc.html': [...shared, 'lib/lm-clan-quote.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'compare.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'extras/nobots.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'privacy.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'terms.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'knowledge/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    '404.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'LMmobile/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'LMexpress/mobileApp/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'developers/videoskins.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-public-media.js'],
    'Lc/rules.html': ['css/website/clan-book-fonts.css'],
    'Lc/members.html': ['css/website/help-normalize.css', 'css/website/public-legacy-fonts.css'],
    'LMexpress/olddeals.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js'],
    'monitor/index.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'monitor/history.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'monitor/bugs.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'monitor/website.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'extras/legendffa.html': ['css/website/help-normalize.css', 'css/website/public-help-fonts.css', 'css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-server-status.js'],
    'changelog.html': ['css/website/public-site.css', 'lib/lm-public-site.js'],
    'skins/index.html': ['css/website/public-site.css', 'css/website/public-fonts.css', 'css/website/public-galleries.css', 'lib/lm-public-site.js', 'lib/lm-public-galleries.js'],
    'themes/index.html': ['css/website/public-site.css', 'css/website/public-fonts.css', 'css/website/public-galleries.css', 'lib/lm-public-site.js', 'lib/lm-public-galleries.js',
        'LMexpress/modules/server/snez-api.js'],
    'voice/index.html': ['LMexpress/engine/core/protocols/ppv7.js', 'LMexpress/modules/voice/voice-core.js', 'lib/lm-voice-page.js']
};
const bridgePages = [
    'LMexpress/olddeals.html',
    'changelog.html',
    'compare.html',
    'developers/videoskins.html',
    'extras/legendffa.html',
    'extras/nobots.html',
    'index.html',
    'knowledge/index.html',
    'monitor/bugs.html',
    'monitor/history.html',
    'monitor/index.html',
    'monitor/website.html',
    'nicks/index.html',
    'privacy.html',
    'skinrotator.html',
    'skins/index.html',
    'skins/skinchecker.html',
    'terms.html',
    'themes/index.html',
];
function bridgeStamper(readFile: Reader = read): (page: string, original: string) => string {
    const version = contentVersion(readFile('lib/lm-theme-bridge.js'));
    const re = /(<script\b[^>]*\bsrc=")(https:\/\/www\.legendmod\.ml\/lib\/lm-theme-bridge\.js|\/lib\/lm-theme-bridge\.js)(?:\?v=[a-zA-Z0-9-]+)?("[^>]*>)/g;
    return (page: string, original: string): string => {
        const matches = [...original.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one lm-theme-bridge.js reference');
        return original.replace(re, '$1$2?v=' + version + '$3');
    };
}
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* the page with each listed asset reference carrying the content hash of that asset: the text and the
 * number of references */
function assetVersions(page: string, html: string, readFile: Reader = read): { text: string; count: number } {
    if (!Object.hasOwn(pages, page)) throw Error(page + ': not a versioned public page');
    const files = pages[page]!;
    let next = html;
    for (const file of files) {
        const version = contentVersion(readFile(file));
        const attr = file.endsWith('.css') ? 'href' : 'src';
        const re = new RegExp('\\b' + attr + '="/' + escaped(file) + '(?:\\?v=[a-zA-Z0-9-]+)?"', 'g');
        const matches = [...next.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one reference to ' + file);
        next = next.replace(re, attr + '="/' + file + '?v=' + version + '"');
    }
    return { text: next, count: files.length };
}
// Shared runtime revision and independent area revisions avoid page-specific cache keys.
const { CODES } = i18nLib;
// Public document and utility pages only; authentication and gameplay are excluded.
const translationPages = [
    '404.html',
    'LMexpress/addons/expanding-land-description.html',
    'LMexpress/mobileApp/index.html',
    'LMexpress/olddeals.html',
    'LMexpress/utils/LcHistory/LcHistory.html',
    'LMmobile/index.html',
    'Lc/Afewthings.html',
    'Lc/Lc.html',
    'Lc/LcPartyMode.html',
    'Lc/articles/aboutrandomsquote.html',
    'Lc/articles/announcement-1-2-2018.html',
    'Lc/articles/announcement-18-10-2017.html',
    'Lc/articles/announcement-24-2-2018.html',
    'Lc/articles/announcement-26-10-2017.html',
    'Lc/articles/announcement-27-12-2025.html',
    'Lc/articles/announcement-29-12-2025.html',
    'Lc/articles/announcement-29a-12-2025.html',
    'Lc/articles/announcement-4-12-2017.html',
    'Lc/articles/announcement-5-10-2017.html',
    'Lc/articles/announcement4-11-2017.html',
    'Lc/articles/article69closed.html',
    'Lc/articles/article69legend.html',
    'Lc/articles/articleeuenemies.html',
    'Lc/articles/articlemod.html',
    'Lc/articles/assistants.html',
    'Lc/articles/eatensions.html',
    'Lc/articles/elite-players.html',
    'Lc/articles/enemyallies.html',
    'Lc/articles/lc-abandons-discord.html',
    'Lc/articles/lc-senpai.html',
    'Lc/articles/modders.html',
    'Lc/articles/websites-updated.html',
    'Lc/articles/whylc.html',
    'Lc/members.html',
    'Lc/rules.html',
    'changelog.html',
    'compare.html',
    'developers/videoskins.html',
    'extras/legendffa.html',
    'extras/nobots.html',
    'index.html',
    'knowledge/index.html',
    'monitor/bugs.html',
    'monitor/history.html',
    'monitor/index.html',
    'monitor/website.html',
    'nicks/index.html',
    'nicks/nicknamechars.html',
    'privacy.html',
    'skinrotator.html',
    'skins/index.html',
    'skins/skinchecker.html',
    'terms.html',
    'themes/index.html',
    'voice/index.html',
];
/* the i18n loader tag stamper: the runtime's content hash and the bundle version of every area the page loads */
function translationStamper(readFile: Reader = read): (page: string, original: string) => string {
    const translationRuntimeVersion = contentVersion(readFile('lib/lm-i18n.js'));
    const areaVersions = new Map<string, string>();
    function areaVersion(bundle: string): string {
        const cached = areaVersions.get(bundle);
        if (cached !== undefined) return cached;
        const hash = createHash('sha256');
        for (const code of CODES) {
            const file = 'languages/lm-' + (bundle === 'mod' ? '' : bundle + '-') + code + '.js';
            hash.update(file + '\0' + readFile(file) + '\0');
        }
        const val = hash.digest('hex').slice(0, 12);
        areaVersions.set(bundle, val);
        return val;
    }
    return (page: string, original: string): string => {
        const re = /<script\b[^>]*\bsrc="(?:https:\/\/www\.legendmod\.ml)?\/lib\/lm-i18n\.js(?:\?v=[a-zA-Z0-9-]+)?"[^>]*>/g;
        const matches = [...original.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one i18n loader');
        const tag = matches[0]![0];
        const areas = /\bdata-areas="([^"]+)"/.exec(tag);
        if (!areas) throw Error(page + ': missing translation areas');
        const bundles = [...new Set(['site', ...areas[1]!.split(/\s+/).filter(Boolean)])].sort();
        for (const bundle of bundles) {
            if (!/^(mod|site(?:-[a-z0-9-]+)?)$/.test(bundle)) throw Error('Invalid area: ' + bundle);
        }
        const revisions = bundles.map(bundle => bundle + ':' + areaVersion(bundle)).join(' ');
        const versionedTag = tag.replace(/(\/lib\/lm-i18n\.js)(?:\?v=[a-zA-Z0-9-]+)?"/, '$1?v=' + translationRuntimeVersion + '"')
            .replace(/\sdata-bundle-versions="[^"]*"/g, '')
            .replace(/>$/, ' data-bundle-versions="' + revisions + '">');
        return original.replace(tag, versionedTag);
    };
}

/* Public project page knowledge. Deliberately only editorial HTML, not private,
 * live game, account, form, executable or arbitrary external content. */
const projectKnowledgeFile='knowledge/project-pages.json';
const externalKnowledgeFile='developers/website/project-external-pages.json';
interface ProjectPageRecord { title:string; body:string; scope:string; url:string; archival:boolean }
interface ProjectSnapshot { revision:string; pages:string[]; records:ProjectPageRecord[] }
const projectPages = [
    'index.html','Lc/Lc.html','Lc/Afewthings.html','Lc/LcPartyMode.html','Lc/members.html','Lc/rules.html',
    'LMmobile/index.html','LMexpress/addons/expanding-land-description.html','extras/legendffa.html','extras/nobots.html',
    'developers/videoskins.html','nicks/index.html','nicks/nicknamechars.html','nicks/emoji/index.html',
    'skins/index.html','skins/skinchecker.html','skinrotator.html','themes/index.html','compare.html',
    'privacy.html','terms.html','knowledge/index.html'
];
const helpKnowledgePages=['index.html','guide.html','glossary.html','dynamic-map.html','alternative.html',
    'best-io-games.html','no-bots.html','embed.html','unblocked.html','privacy.html','changelog.html'];
function projectPlain(html:string):string {
    const named:Record<string,string>={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",ndash:'–',mdash:'—',hellip:'…',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',bull:'•',copy:'©',reg:'®'};
    return html.replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,(all,key:string)=>{
        if(key.startsWith('#')){
            const n=key[1]?.toLowerCase()==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10);
            return Number.isInteger(n)&&n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
        }
        return named[key.toLowerCase()]??all;
    }).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
}
function projectChunks(text:string):string[]{
    const out:string[]=[];
    while(text.length>850){
        let at=text.lastIndexOf(' ',850);
        if(at<400)at=850;
        out.push(text.slice(0,at).trim());text=text.slice(at).trim();
    }
    if(text)out.push(text);
    return out;
}
function extractProjectPage(html:string,scope:string,url:string,archival:boolean):ProjectPageRecord[]{
    const title=projectPlain(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1]||'').slice(0,170);
    if(!title)return [];
    const output:ProjectPageRecord[]=[];
    const seen=new Set<string>();
    const add=(heading:string,body:string)=>{
        const chunks=projectChunks(body);
        for(const [i,part] of chunks.entries()){
            if(part.length<12||seen.has(part))continue;
            // This clan menu lists section names, not an editorial answer.
            if(scope==='Legend Clan'&&/^our roots & goals\s+welcome message$/i.test(part.trim()))continue;
            seen.add(part);
            output.push({title:(scope+': '+heading+(chunks.length>1?' (part '+(i+1)+')':'')).slice(0,230),
                body:part,scope,url,archival});
        }
    };
    const meta=/<meta\s+name=["']description["']\s+content=(?:"([^"]*)"|'([^']*)')/i.exec(html);
    if(meta)add(title+' (overview)',projectPlain(meta[1]||meta[2]||''));
    // Text only from controlled, allowlisted public documents. Strip raw-text
    // elements, comments, forms, private links/attributes, and embedded media.
    let content=html.replace(/<!--[\s\S]*?-->/g,'')
        .replace(/<(script|style|head|svg|noscript|template|textarea|pre|select|canvas|iframe|video|audio|form|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
    const body=/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(content);
    if(body)content=body[1]!;
    let heading=title, parts:string[]=[];
    const flush=()=>{if(parts.length)add(heading,parts.join('\n'));parts=[];};
    const blocks=/<(h[1-6]|p|li|dt|dd|figcaption|summary|td|th|blockquote)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
    for(const m of content.matchAll(blocks)){
        const tag=m[1]!.toLowerCase(), text=projectPlain(m[2]!);
        if(!text)continue;
        if(/^h[1-6]$/.test(tag)){flush();heading=text.slice(0,175);continue;}
        // Do not turn bare links, account identifiers or contact details into records.
        if(/^(?:https?:\/\/|mailto:)/i.test(text)||/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i.test(text))continue;
        parts.push(text);
    }
    flush();
    // Some public tutorials use a dedicated div/span step layout rather than lists.
    if(url.endsWith('/developers/videoskins.html')){
        const steps=Array.from(content.matchAll(/<div\s+class="lm-tutorial-step"[^>]*>([\s\S]*?)<\/div\s*>/gi),m=>projectPlain(m[1]!)).filter(Boolean);
        if(steps.length)add('Video skin tutorial steps',steps.join('\n'));
    }
    return output;
}
function projectScope(page:string):string{
    if(page.startsWith('Lc/'))return 'Legend Clan';
    if(page.startsWith('LMmobile/'))return 'Legend Mobile';
    if(page.includes('expanding-land-description')||page==='extras/legendffa.html')return 'Expanding Land';
    if(page.startsWith('nicks/'))return 'Legend Mod nickname tools';
    if(page.startsWith('skins/')||page==='skinrotator.html')return 'Legend Mod skin tools';
    if(page.startsWith('themes/'))return 'Legend Mod themes';
    if(page==='developers/videoskins.html')return 'Legend Mod video skin tutorial';
    return 'Legend Mod';
}
interface ProjectSource {path:string;sha256:string;recordCount:number;recordsSha256:string}
interface ProjectCache {version:number;generatorHash:string;localSources:ProjectSource[];records:ProjectPageRecord[]}
const projectHash=(text:string|Buffer):string=>createHash('sha256').update(text).digest('hex');
function projectRecordFields(r:ProjectPageRecord):ProjectPageRecord{
    return {title:r.title,body:r.body,scope:r.scope,url:r.url,archival:r.archival};
}
function projectRecordsHash(records:readonly ProjectPageRecord[]):string{
    return projectHash(JSON.stringify(records.map(projectRecordFields)));
}
function validProjectRecord(r:ProjectPageRecord,scope:string,url:string,archival:boolean):boolean{
    return !!r&&typeof r.title==='string'&&r.title.length<=230&&!!r.title.trim()&&
        typeof r.body==='string'&&r.body.length<=850&&!!r.body.trim()&&
        r.scope===scope&&r.url===url&&r.archival===archival;
}
function reusableProjectRecords(source:ProjectSource|undefined, records:ProjectPageRecord[], page:string, sha256:string):boolean{
    const url='https://www.legendmod.ml/'+(page==='index.html'?'':page);
    const archival=page.startsWith('Lc/')&&page!=='Lc/LcPartyMode.html';
    return !!source&&source.path===page&&source.sha256===sha256&&
        source.recordCount===records.length&&records.length<=1800&&
        records.every(r=>validProjectRecord(r,projectScope(page),url,archival))&&
        source.recordsSha256===projectRecordsHash(records);
}
function localProjectPages():string[]{
    const articleDir=path.join(root,'Lc/articles');
    const articles=fs.readdirSync(articleDir,{withFileTypes:true}).filter(e=>e.isFile()&&/^[a-z0-9-]+\.html$/i.test(e.name)).map(e=>'Lc/articles/'+e.name).sort();
    return [...projectPages,...articles];
}
function localProjectRecords(cache:ProjectCache|undefined,readPage:Reader):{pages:string[];sources:ProjectSource[];records:ProjectPageRecord[];reused:number}{
    const listed=localProjectPages(), sources:ProjectSource[]=[], records:ProjectPageRecord[]=[];
    const prior=new Map<string,ProjectSource>(), byUrl=new Map<string,ProjectPageRecord[]>();
    if(cache){
        for(const s of cache.localSources)if(s&&typeof s.path==='string')prior.set(s.path,s);
        for(const r of cache.records){
            if(!r||typeof r.url!=='string')continue;
            const group=byUrl.get(r.url)||[];
            group.push(r);
            byUrl.set(r.url,group);
        }
    }
    let reused=0;
    for(const page of listed){
        const html=readPage(page),sha256=projectHash(html);
        const url='https://www.legendmod.ml/'+(page==='index.html'?'':page),old=byUrl.get(url)||[];
        let extracted:ProjectPageRecord[];
        if(reusableProjectRecords(prior.get(page),old,page,sha256)){
            extracted=old.map(projectRecordFields);
            reused++;
        }else extracted=extractProjectPage(html,projectScope(page),url,page.startsWith('Lc/')&&page!=='Lc/LcPartyMode.html');
        sources.push({path:page,sha256,recordCount:extracted.length,recordsSha256:projectRecordsHash(extracted)});
        records.push(...extracted);
    }
    return {pages:listed,sources,records,reused};
}
function refreshProjectHelp(checkout:string):ProjectSnapshot{
    const git=(...args:string[])=>childProcess.execFileSync('git',['-C',checkout,...args],{encoding:'utf8',maxBuffer:8*1024*1024}).trimEnd();
    const remote=git('remote','get-url','origin');
    if(!/^(?:git@github\.com:|https:\/\/github\.com\/)kyriakidisdimitrios\/legendworld-help(?:\.git)?$/i.test(remote))throw Error('Unexpected public help repository');
    const revision=git('rev-parse','HEAD');
    if(!/^[a-f0-9]{40}$/.test(revision)||git('show',revision+':CNAME').trim()!=='help.expanding.land')throw Error('Invalid public help revision');
    const records=helpKnowledgePages.flatMap(page=>extractProjectPage(git('show',revision+':'+page),'Expanding Land help','https://help.expanding.land/'+(page==='index.html'?'':page),page==='changelog.html'));
    return {revision,pages:helpKnowledgePages,records};
}
function projectKnowledge(check:boolean,argv:readonly string[]):void {
    const opt=argv.indexOf('--knowledge-help-root');
    if(opt>=0){
        if(check||!argv[opt+1]||argv[opt+1]!.startsWith('--'))throw Error('--knowledge-help-root requires a public help checkout and write mode');
        const snapshot=refreshProjectHelp(path.resolve(argv[opt+1]!));
        fs.writeFileSync(path.join(root,externalKnowledgeFile),JSON.stringify(snapshot,null,2)+'\n');
    }
    const before=new Map<string,string|null>();
    const readSnapshot=(p:string):string=>{
        const file=path.join(root,p), bytes=fs.readFileSync(file);
        before.set(file,projectHash(bytes));
        return bytes.toString('utf8').replace(/\r\n/g,'\n');
    };
    const externalText=readSnapshot(externalKnowledgeFile);
    const snapshot=JSON.parse(externalText) as ProjectSnapshot;
    if(!/^[a-f0-9]{40}$/.test(snapshot.revision)||JSON.stringify(snapshot.pages)!==JSON.stringify(helpKnowledgePages)||!Array.isArray(snapshot.records)||
        snapshot.records.length>1800||snapshot.records.some(r=>!helpKnowledgePages.some(p=>validProjectRecord(r,'Expanding Land help','https://help.expanding.land/'+(p==='index.html'?'':p),p==='changelog.html'))))
        throw Error('Invalid public help snapshot');
    const generatorBytes=fs.readFileSync(__filename);
    before.set(__filename,projectHash(generatorBytes));
    const generatorHash=projectHash(generatorBytes.toString('utf8').replace(/\r\n/g,'\n'));
    const target=path.join(root,projectKnowledgeFile);
    const previous=fs.existsSync(target)?readSnapshot(projectKnowledgeFile):null;
    if(previous===null)before.set(target,null);
    let cache:ProjectCache|undefined;
    if(!check&&!argv.includes('--all')){
        try{
            const candidate=JSON.parse(previous||'null') as ProjectCache|null;
            if(candidate&&candidate.version===1&&candidate.generatorHash===generatorHash&&Array.isArray(candidate.localSources)&&candidate.localSources.length<=1800&&Array.isArray(candidate.records)&&candidate.records.length<=1800)cache=candidate;
        }catch{/* Missing or obsolete cache: re-extract all local pages. */}
    }
    const local=localProjectRecords(cache,readSnapshot);
    const records=[...local.records,...snapshot.records].map(r=>{
        const url=new URL(r.url);
        return {...projectRecordFields(r),sourcePath:url.pathname.slice(1)||'index.html',
            contentSha256:createHash('sha256').update(r.body,'utf8').digest('hex')};
    });
    if(records.length>1800||local.records.length<50||!snapshot.records.length)throw Error('Unexpected public project knowledge coverage');
    const output=JSON.stringify({version:1,generatorHash,localPages:local.pages,localSources:local.sources,externalRevision:snapshot.revision,externalSnapshotSha256:projectHash(externalText),externalPages:snapshot.pages,records})+'\n';
    if(Buffer.byteLength(output)>750*1024)throw Error('Project knowledge byte budget exceeded');
    if(check){if(previous!==output)throw Error('Stale project page knowledge; run build-public-versions.cjs');}
    else{
        if(JSON.stringify(local.pages)!==JSON.stringify(localProjectPages()))throw Error('Project page inventory changed during generation');
        publication.publishSnapshot(root,[{output:projectKnowledgeFile,bytes:output}],before);
    }
    console.log('Project page knowledge: '+local.pages.length+' local, '+snapshot.pages.length+' external pages, '+records.length+' records, '+local.reused+' pages reused'+(check?' verified':' generated'));
}

function main(argv: readonly string[]): void {
    const check = argv.includes('--check');
    if(argv.includes('--check-project-knowledge')){projectKnowledge(true,argv);return;}
    verifyFonts();
    let count = 0;
    const update = (file: string, label: string, original: string, next: string, reason: string): void => {
        if (next === original) return;
        if (check) throw Error(label + ': ' + reason);
        fs.writeFileSync(file, next);
    };
    for (const page of Object.keys(pages)) {
        const original = read(page), stamped = assetVersions(page, original);
        count += stamped.count;
        update(path.join(root, page), page, original, stamped.text, 'stale public asset versions');
    }
    const updateTranslations = translationStamper();
    for (const page of translationPages) {
        const original = read(page);
        count++;
        update(path.join(root, page), page, original, updateTranslations(page, original), 'stale translation bundle version');
    }
    const updateBridge = bridgeStamper();
    for (const page of bridgePages) {
        const original = read(page);
        count++;
        update(path.join(root, page), page, original, updateBridge(page, original), 'stale lm-theme-bridge version');
    }
    // Optional companion repository. Never write into another checkout implicitly.
    const helpArg = argv.indexOf('--help-root');
    if (helpArg >= 0) {
        const arg = argv[helpArg + 1];
        if (!arg || arg.startsWith('--')) throw Error('--help-root requires a checkout path');
        const helpRoot = path.resolve(arg);
        const helpPages = ['index.html', '404.html', 'alternative.html', 'best-io-games.html', 'changelog.html',
            'dynamic-map.html', 'embed.html', 'glossary.html', 'guide.html', 'knowledge/index.html', 'no-bots.html', 'privacy.html', 'unblocked.html'];
        for (const page of helpPages) {
            const file = path.join(helpRoot, page);
            const original = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
            let next = original;
            for (const rel of ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js']) {
                const prefix = 'https://www.legendmod.ml/';
                const version = contentVersion(read(rel));
                const re = new RegExp(escaped(prefix + rel) + '(?:\\?v=[a-zA-Z0-9-]+)?(?=")', 'g');
                if ([...next.matchAll(re)].length !== 1) throw Error(page + ': missing or duplicate shared resource ' + rel);
                next = next.replace(re, prefix + rel + '?v=' + version);
                count++;
            }
            next = updateTranslations('Help/' + page, next);
            count++;
            if (next !== original) {
                if (check) throw Error('Help/' + page + ': stale shared resource versions');
                fs.writeFileSync(file, next);
            }
        }
    }
    projectKnowledge(check,argv);
    console.log('Public asset versions: ' + count + ' references' + (check ? ' verified' : ' updated'));
}

const api = { pages, translationPages, bridgePages, contentVersion, assetVersions, translationStamper, bridgeStamper, extractProjectPage, projectKnowledge, projectRecordsHash, reusableProjectRecords };
export = api;
if (require.main === module) main(process.argv.slice(2));
