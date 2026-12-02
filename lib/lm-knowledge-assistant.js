/* Public website knowledge assistant. Static, local retrieval; no model or external requests. */
(function () {
    'use strict';
    const stop = new Set('a an the is are was were do does did i me my you your can could would should what which how where why when to for of in on at with about please tell use using get it this that and or make find want need work works working help improve best good better way explain know much many more less also about does not working change enable disable turn key keys button buttons'.split(' '));
    const aliases = {fps:'performance framerate lag frame rate',lag:'performance fps stutter',lagging:'lag performance fps stutter',slow:'performance fps lag',stuttering:'lag performance fps',password:'password credentials',maximum:'limit maximum',version:'version release',install:'installation setup userscript extension tampermonkey',multibox:'multiboxing multibox multiple players',skins:'skin custom animated',hotkeys:'hotkey keyboard controls bindings',spectate:'spectator spectating',fullmap:'full map',zoom:'camera zoom',freeze:'pause freeze',mobile:'phone touch tablet',login:'sign in authentication account',crash:'troubleshooting error freeze',bots:'bot players population',teams:'team teams teaming',agar:'agario agar.io'};
    const norm = s => String(s).normalize('NFKD').replace(/\p{M}/gu,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const words = s => norm(s).split(/\s+/).filter(w => w && !stop.has(w));
    const label = s => String(s).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ');
    const meta = new Set(['entity','updated','$schema','@context','@id','@type','id','url']);
    const scalar = v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
    function describe(value, depth = 0) {
        if (scalar(value)) return String(value);
        if (!value || depth > 7) return '';
        if (Array.isArray(value)) return value.map(v => describe(v,depth+1)).filter(Boolean).join('\n');
        return Object.entries(value).filter(([k]) => !meta.has(k)).map(([k,v]) => {
            const text = describe(v,depth+1);
            return text ? label(k)+': '+text : '';
        }).filter(Boolean).join('\n');
    }
    function collect(data, path) {
        const out = [], category = label(path.split('/').pop().replace(/\.json(?:ld)?$/,''));
        const scope = data.entity && data.entity.includes('expanding.land') ? 'Expanding Land' : data.entity && data.entity.includes('legendmod.ml') ? 'Legend Mod' : '';
        function add(title, body, context, link, rank) {
            if (!body || !title) return;
            out.push({title:String(title),body:String(body),context:[scope,category,context].filter(Boolean).join(' · '),source:path,link:typeof link==='string'?link:'',updated:typeof data.updated==='string'?data.updated:'',rank:(rank||0)+(path.endsWith('.jsonld')?-3:0)});
        }
        function visit(value, name, parent, depth) {
            if (value == null || depth > 8) return;
            if (scalar(value)) { add(name,String(value),parent); return; }
            if (Array.isArray(value)) {
                if (value.every(scalar)) { add(name,describe(value),parent); return; }
                value.forEach(v=>visit(v,name,parent,depth+1)); return;
            }
            const title = value.question || value.name || value.term || value.action || value.version || value.title || value.file || value.id || name;
            const body = value.answer || value.definition || (value.input && value.action ? value.input+' — '+value.action+(value.notes?'\n'+value.notes:'') : describe(value));
            const hasRecords = Object.values(value).some(v=>Array.isArray(v)&&v.some(x=>x && typeof x==='object'));
            if (!hasRecords || value.question || value.name || value.term || value.action) add(title,body,parent,value.url||value.installUrl, value.question?2:0);
            for (const [k,v] of Object.entries(value)) {
                if(meta.has(k)||v==null) continue;
                if (Array.isArray(v) && v.every(scalar)) {
                    if (k==='settings') v.forEach(setting=>add(setting,setting+'\n'+(value.name? 'Settings category: '+value.name:'')+(value.description?'\n'+value.description:''),String(title),value.url,-8));
                    else if(hasRecords && !value.name) add(label(k),describe(v),String(title));
                } else if (typeof v==='object') visit(v,label(k),String(title),depth+1);
                else if (hasRecords && !value.name && !value.question && !value.term && !value.action) add(label(k),String(v),String(title));
            }
        }
        visit(data,category,'',0);
        if(data.description && scope) add(scope,data.description,'Project overview',data.officialWebsite,7);
        if(Array.isArray(data.controls)) {
            const groups=new Map();
            for(const control of data.controls) {
                const group=control.category||'other';
                if(!groups.has(group))groups.set(group,[]);
                groups.get(group).push(control.input+' — '+control.action);
                if(typeof control.input==='string'&&typeof control.action==='string'){
                    const record=out.find(d=>d.title===control.action&&d.body.startsWith(control.input+' — '));
                    if(record)record.input=control.input;
                }
            }
            for(const [group,controls] of groups) add(group==='core'?'Default controls and hotkeys':label(group)+' controls',controls.join('\n'),'Control overview','',group==='core'?6:2);
        }
        if(Array.isArray(data.categories)) add('Settings categories',data.categories.map(c=>c.name+': '+c.description).join('\n'),'Settings overview','',5);
        return out;
    }
    function collectText(text) {
        const out=[]; let title='Legend Mod documentation', lines=[], item='', itemLines=[];
        const updated=(text.match(/^Updated:\s*(\d{4}-\d{2}-\d{2})/m)||[])[1]||'';
        function flush() {
            const body=lines.join('\n').trim();
            if(body) out.push({title,body,context:'Consolidated documentation (supplementary)',source:'/llms-full.txt',link:'',updated,rank:-5});
            lines=[];
        }
        function flushItem() {
            const body=itemLines.join('\n').trim();
            if(item&&body)out.push({title:item.replace(/\*\*/g,''),body,context:'Consolidated documentation · '+title,source:'/llms-full.txt',link:'',updated,rank:0});
            item='';itemLines=[];
        }
        for(const line of text.split(/\r?\n/)) {
            const heading=/^#{1,6}\s+(.+)/.exec(line), bullet=/^\s*[-*]\s+\*\*(.{2,100}?)\*\*\s*:\s*(.*)$/.exec(line);
            if(heading){flushItem();flush();title=heading[1];continue;}
            if(bullet){flushItem();item=bullet[1];itemLines=[bullet[2]];}
            else if(item&&/^\s{2,}\S/.test(line))itemLines.push(line.trim());
            else flushItem();
            if(lines.join('\n').length>1800&&!line.startsWith('|'))flush();
            lines.push(line);
        }
        flushItem();flush();return out;
    }
    function createIndex(records) {
        const df=new Map(), vocabulary=new Set();
        const docs=records.map(record=>{
            const title=words(record.title), body=words(record.body), context=words(record.context);
            const counts=new Map();
            for(const w of [...title,...body,...context]) counts.set(w,(counts.get(w)||0)+1);
            for(const w of counts.keys()) df.set(w,(df.get(w)||0)+1);
            for(const w of title) if(w.length>=4)vocabulary.add(w);
            return {...record,titleWords:new Set(title),bodyWords:new Set(body),contextWords:new Set(context),counts,length:Math.max(1,body.length+title.length+context.length)};
        });
        const avg=docs.reduce((sum,d)=>sum+d.length,0)/Math.max(1,docs.length);
        return {docs,df,avg,vocabulary};
    }
    function oneEdit(a,b) {
        if(Math.abs(a.length-b.length)>1 || a===b)return false;
        if(a.length===b.length){
            const diff=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i])diff.push(i);
            return diff.length===1||(diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]]);
        }
        if(a.length>b.length)[a,b]=[b,a];
        let i=0;while(i<a.length&&a[i]===b[i])i++;
        return a.slice(i)===b.slice(i+1);
    }
    function terms(index, question) {
        return [...new Set(words(question))].slice(0,20).map(q=>{
            if(index.df.has(q)||index.df.has(q+'s')||index.df.has(q.slice(0,-1))||Object.hasOwn(aliases,q)||q.length<4)return q;
            const candidates=[...index.vocabulary].filter(w=>oneEdit(q,w));
            return candidates.length===1?candidates[0]:q;
        });
    }
    function search(index, question, previous='') {
        const phrase=norm(question);
        const keyMatch=/^(?:(?:what does|what is|what is the|press|key)\s+)?([a-z0-9]|(?:ctrl|alt|shift)\s*\+\s*[a-z0-9]|space|tab|escape|enter)(?:\s+(?:key|do|does|button))*[?.! ]*$/i.exec(question.trim());
        if(keyMatch){const key=norm(keyMatch[1]);const exact=index.docs.filter(d=>d.input&&norm(d.input)===key);if(exact.length)return exact.slice(0,4);}
        const instructional=/^(how|why|what|can|does|where|which|is|are)\b/i.test(question);
        const scope=/\bexpanding land\b/.test(phrase)?'Expanding Land':/\blegend mod\b/.test(phrase)?'Legend Mod':/\bagar\s*io\b/.test(phrase)?'Agar.io':'';
        const scopeWords=new Set(scope==='Expanding Land'?['expanding','land']:scope==='Legend Mod'?['legend','mod']:scope==='Agar.io'?['agar','io','agario']:[]);
        const raw=terms(index,question), topical=raw.filter(w=>!scopeWords.has(w));
        let tokens=topical.length?topical:raw;
        const countQuestion=/\b(how many|maximum|limit|[2-6]|two|three|four|five|six)\b/i.test(question)&&tokens.includes('players');
        if(countQuestion&&scope!=='Expanding Land'&&!tokens.includes('multibox')&&/\b(two|three|four|five|six|[2-6])\b/i.test(question))tokens=[...new Set(['multibox','players',...tokens.filter(w=>!['play','two','three','four','five','six','2','3','4','5','6'].includes(w))])];
        if(tokens.length>1&&tokens.some(w=>['lagging','lag','fps','stuttering'].includes(w)))tokens=tokens.filter(w=>w!=='game');
        const follow=previous&&(/^(and\b|also\b|what about\b|how about\b|how many\b|how much\b|does it\b|is it\b|can it\b|can i do that\b)/i.test(question)||/\b(it|that|them|those)\b/i.test(question))&&tokens.length<=4;
        const prior=follow?terms(index,previous).filter(w=>!['legend','mod','expanding','land','agar','io','players','player','game','version'].includes(w)).slice(0,4):[];
        const generic=new Set(['game','player','players','version','maximum','limit','number','mobile','phone','browser','free','cost','price','support','available']);
        const contextual=prior.length>0&&(tokens.length===0||tokens.every(w=>generic.has(w)));
        const explicitVersion=tokens.length===1&&tokens[0]==='version';
        if(explicitVersion&&!contextual)return [];
        if(contextual)tokens=[...new Set([...prior,...tokens])];
        if(!tokens.length || tokens.every(w=>!index.df.has(w)&&!Object.hasOwn(aliases,w)))return [];
        const matchTerms=tokens.map(q=>{
            const candidates=new Map();
            for(const w of [q,...(Object.hasOwn(aliases,q)?aliases[q].split(' '):[])]) {
                for(const term of [w,w.endsWith('s')?w.slice(0,-1):w+'s'])if(term&&index.df.has(term))candidates.set(term,Math.max(candidates.get(term)||0,w===q?1:0.45));
            }
            return {q,candidates};
        });
        // Unmatched words are evidence that we may not understand the question.
        if(matchTerms.some(({q,candidates})=>!candidates.size&&!generic.has(q)))return [];
        const active=matchTerms.filter(x=>x.candidates.size);
        if(!active.length)return [];
        const result=index.docs.map(d=>{
            let score=0, matched=0, titleHits=0, strongHits=0, priorHit=false;
            for(const {q,candidates} of active) {
                let best=0, topicalHit=false, inTitle=false;
                for(const [term,weight] of candidates) {
                    const tf=d.counts.get(term)||0;if(!tf)continue;
                    const title=d.titleWords.has(term), body=d.bodyWords.has(term);
                    if(title||body)topicalHit=true;
                    if(title)inTitle=true;
                    const idf=Math.log(1+(index.docs.length-(index.df.get(term)||0)+0.5)/((index.df.get(term)||0)+0.5));
                    const bm=idf*tf*2.2/(tf+1.2*(0.25+0.75*d.length/index.avg));
                    best=Math.max(best,bm*(title?4:body?1:0.35)*weight);
                }
                if(topicalHit){matched++;score+=best;if(inTitle)titleHits++;if(!generic.has(q))strongHits++;if(prior.includes(q))priorHit=true;}
            }
            if(!matched||(!strongHits&&active.some(x=>!generic.has(x.q)))||(contextual&&!priorHit))return null;
            if(contextual&&tokens.some(w=>['mobile','phone','browser','free','cost','price','support','available'].includes(w))&&!prior.some(q=>d.titleWords.has(q)))return null;
            if(matched<Math.ceil(active.length*0.75))return null;
            if(active.length>1&&matched===1)return null;
            score*=matched/active.length;
            score+=titleHits*1.5;
            if(norm(d.title)===phrase)score+=18;
            else if(phrase.length>=8&&norm(d.title).includes(phrase))score+=8;
            for(const q of prior)if(d.titleWords.has(q))score+=2.5;
            if(scope&&d.context.startsWith(scope))score+=4;
            if(scope&&d.bodyWords.has(scopeWords.values().next().value))score+=1;
            if(active.some(x=>['lagging','lag','fps','stuttering'].includes(x.q))){
                if(/performance|fps|battery saver|rendering/i.test(d.title))score+=7;
                if(/\/(features|presets)\.json$/.test(d.source)&&/performance|rendering|battery saver/i.test(d.title))score+=12;
                if(d.source.includes('compatibility.json'))score-=12;
                if(instructional&&/\b(improve|lagging|lag|stutter|slow)\b/i.test(question)){
                    if(/battery saver|rendering|performance guide/i.test(d.title))score+=15;
                    if(/unlocked fps|^fps cap$/i.test(d.title))score-=12;
                }
                if(d.source.includes('settings.json')&&d.rank<0&&instructional)score-=18;
            }
            if(countQuestion&&scope==='Expanding Land'&&/maximum player count|max players per arena/i.test(d.title))score+=24;
            if(countQuestion&&tokens.includes('multibox')&&/multibox/i.test(d.title))score+=8;
            if(instructional&&/\bskin\b|\bskins\b/.test(phrase)&&/custom skins/i.test(d.title))score+=8;
            if(instructional&&/\?$/.test(d.title)&&titleHits)score+=6;
            if(instructional&&/\/(features|mechanics|techniques|faq)\.json$/.test(d.source)&&titleHits)score+=3;
            if(d.source.includes('settings.json')&&d.rank<0&&norm(d.title)!==phrase)score-=6;
            if(active.every(({q})=>d.titleWords.has(q)))score+=6;
            if(active.length===d.titleWords.size&&active.every(({q})=>d.titleWords.has(q)))score+=16;
            if(contextual&&priorHit&&prior.some(q=>d.titleWords.has(q)))score+=7;
            score+=d.rank;
            if(d.updated&&/^\d{4}-\d{2}-\d{2}$/.test(d.updated))score+=0.5;
            return {doc:d,score};
        }).filter(x=>x&&x.score>=2.5).sort((a,b)=>b.score-a.score);
        const unique=new Set(), titles=new Set(), out=[];
        for(const x of result){
            const key=norm(x.doc.body), title=norm(x.doc.title);
            if(unique.has(key)||titles.has(title))continue;
            if(out.length&&x.score<result[0].score*0.35)continue;
            unique.add(key);titles.add(title);out.push(x.doc);
            if(out.length===4)break;
        }
        return out;
    }
    if(typeof module==='object'&&module.exports){module.exports={collect,collectText,createIndex,search};return;}
    if(window.top!==window.self || !document.body || document.getElementById('lm-help-assistant')) return;
    const t = key => window.lmT('site.index.assistant'+key);
    const el = (tag, cls, content) => {const node=document.createElement(tag);if(cls)node.className=cls;if(content)node.textContent=content;return node;};
    const root=el('aside','lm-help-assistant');root.id='lm-help-assistant';
    const launch=el('button','lm-help-launch'); launch.type='button'; launch.setAttribute('aria-expanded','false');
    launch.setAttribute('aria-controls','lm-help-panel');
    const panel=el('section','lm-help-panel');panel.id='lm-help-panel';panel.hidden=true;panel.setAttribute('role','region');
    const head=el('header','lm-help-head'), heading=el('h2',''), actions=el('div','lm-help-actions'), reset=el('button','lm-help-reset'), close=el('button','lm-help-close','×');close.type=reset.type='button';
    const sub=el('p','lm-help-sub'), browse=el('a','lm-help-browse'), log=el('div','lm-help-log'); log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-relevant','additions');
    const suggestions=el('div','lm-help-suggestions'), status=el('p','lm-help-status');status.setAttribute('role','status');
    const form=el('form','lm-help-form'), input=el('input','');input.type='search';input.maxLength=300;input.autocomplete='off';
    const send=el('button','lm-help-send');send.type='submit';form.append(input,send);
    browse.href='/knowledge/';browse.target='_blank';browse.rel='noopener noreferrer';actions.append(reset,close);head.append(heading,actions);panel.append(head,sub,browse,log,suggestions,status,form);root.append(panel,launch);document.body.append(root);
    let index=null, pending=null, previous='', failures=0, busy=false, revision=0;
    const resourceCache=new Map();
    const suggested=['Install','Fps','Multibox','Skins','FullMap','Controls'];
    function language() {
        revision++;index=null;previous='';
        launch.textContent=t('Title');heading.textContent=t('Title');panel.setAttribute('aria-label',t('Title'));
        close.setAttribute('aria-label',t('Close'));reset.textContent=t('NewChat');reset.setAttribute('aria-label',t('NewChat'));sub.textContent=t('Subtitle');browse.textContent=t('Knowledge');
        input.placeholder=t('Placeholder');input.setAttribute('aria-label',t('Placeholder'));send.textContent=t('Send');
        suggestions.replaceChildren();
        suggested.forEach(key=>{const b=el('button','',t(key));b.type='button';b.disabled=busy;b.addEventListener('click',()=>ask(t(key)));suggestions.append(b);});
    }
    if(window.LMi18n){window.LMi18n.ready(language);window.LMi18n.onChange(language);}else language();
    if(window.LMPublicTheme)window.LMPublicTheme.subscribe(dark=>root.classList.toggle('lm-help-dark',dark));
    function scroll(){log.scrollTop=log.scrollHeight;}
    function message(text, user=false){const m=el('div',user?'lm-help-message lm-help-user':'lm-help-message',text);log.append(m);while(log.children.length>24)log.firstElementChild.remove();scroll();return m;}
    function link(parent, url, title) {
        try {
            const u=new URL(url,location.origin);
            if(!['https:','http:'].includes(u.protocol)||(u.protocol!=='https:'&&u.origin!==location.origin))return;
            if(u.username||u.password)return;
            const a=el('a','',title);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
        } catch(_) { /* Invalid resource link. */ }
    }
    async function get(path, json=true) {
        const response=await fetch(path,{credentials:'omit',cache:'default',signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(12000):undefined});
        if(!response.ok)throw Error('HTTP '+response.status);
        return json?response.json():response.text();
    }
    async function cached(path,json=true) {
        if(resourceCache.has(path))return resourceCache.get(path);
        const value=await get(path,json);resourceCache.set(path,value);return value;
    }
    function homepage() {
        const docs=Array.from(document.querySelectorAll('details.lm-faq-item')).map(node=>{
            const answer=node.querySelector('.lm-faq-answer'), question=node.querySelector('summary');
            return {title:question?.textContent.trim()||'',body:answer?.textContent.trim()||'',context:'Legend Mod · Homepage FAQ',source:'/#'+node.id,link:'',rank:5};
        }).filter(d=>d.title&&d.body);
        const guide=document.getElementById('lm-faq-performance');
        if(guide) docs.push({title:t('Fps'),body:guide.textContent.trim(),context:'Legend Mod · Homepage performance guide',source:'/#lm-faq-performance',link:'',rank:9});
        for(const card of document.querySelectorAll('article.lm-full-feature')) {
            const heading=card.querySelector('h3');if(!heading)continue;
            docs.push({title:heading.textContent.trim(),body:card.textContent.trim(),context:'Legend Mod · Homepage feature guide',source:'/#Features',link:'',rank:4});
        }
        return docs;
    }
    async function load() {
        if(index)return index;if(pending)return pending;
        pending=(async()=>{
            const startRevision=revision;
            let manifest=null;
            try{manifest=await cached('/knowledge/api.json');}catch(_){/* Local page help remains usable. */}
            const paths=[...new Set((Array.isArray(manifest?.resources)?manifest.resources:[]).map(r=>{
                try {const u=new URL(r.url);return u.hostname==='www.legendmod.ml'&&/^\/knowledge\/[a-z-]+\.json(?:ld)?$/.test(u.pathname)?u.pathname:null;}catch(_){return null;}
            }).filter(Boolean))];
            const results=await Promise.allSettled([...paths.map(async p=>collect(await cached(p),p)),cached('/llms-full.txt',false).then(collectText)]);
            const docs=homepage();failures=manifest&&paths.length?0:1;
            results.forEach(r=>{if(r.status==='fulfilled')docs.push(...r.value);else failures++;});
            if(!docs.length)throw Error('No knowledge available');
            const built=createIndex(docs);if(!failures&&startRevision===revision)index=built;return built;
        })();
        try{return await pending;}finally{pending=null;}
    }
    async function ask(question) {
        question=String(question).trim().slice(0,300);if(!question)return;
        if(busy)return;
        if(/^(hi|hello|hey|good morning|good evening)[!.? ]*$/i.test(question)){message(question,true);message(t('Welcome'));input.value='';return;}
        if(/^(thanks|thank you|thank you very much)[!.? ]*$/i.test(question)){message(question,true);message(t('Thanks'));input.value='';return;}
        if(/^(what is (the )?(current |latest )?version|version)[?.! ]*$/i.test(question)&&!previous){message(question,true);message(t('VersionClarify'));input.value='';return;}
        busy=true;reset.disabled=true;send.disabled=true;input.disabled=true;for(const b of suggestions.children)b.disabled=true;
        message(question,true);input.value='';status.textContent=t('Loading');
        try {
            const idx=await load();
            const results=search(idx,question,previous);
            if(results.length)previous=results[0].title;
            status.textContent=failures?t('Partial'):'';
            if(!results.length){const m=message(t('Unknown'));link(m,'/knowledge/',t('Knowledge'));link(m,'https://github.com/jimboy3100/jimboy3100.github.io/issues',t('Support'));return;}
            const m=message('');
            for(const [i,d] of results.entries()){
                const section=i?el('details','lm-help-related'):el('article','lm-help-result');
                section.append(el(i?'summary':'h3','',d.title),el('small','',d.context+(d.updated?' · '+t('Updated')+' '+d.updated:'')),el('p','lm-help-answer',d.body));
                link(section,d.source,t('Source'));if(d.link&&d.link!==d.source)link(section,d.link,t('ReadMore'));
                m.append(section);
            }
            scroll();
        } catch(_) {status.textContent='';const m=message(t('Unavailable'));link(m,'/knowledge/',t('Knowledge'));}
        finally {busy=false;reset.disabled=false;send.disabled=false;input.disabled=false;for(const b of suggestions.children)b.disabled=false;if(!panel.hidden)input.focus();}
    }
    function toggle(open) {
        panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));
        if(open){if(!log.children.length)message(t('Welcome'));input.focus();}else launch.focus();
    }
    reset.addEventListener('click',()=>{if(busy)return;previous='';log.replaceChildren();input.value='';status.textContent='';message(t('Welcome'));input.focus();});
    launch.addEventListener('click',()=>toggle(panel.hidden));close.addEventListener('click',()=>toggle(false));
    root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopPropagation();toggle(false);}});
    form.addEventListener('submit',e=>{e.preventDefault();ask(input.value);});
})();
