/* Public website knowledge assistant. Static, local retrieval; no model or external requests. */
(function () {
    'use strict';
    const stop = new Set('a an the is are was were do does did i me my you your can could would should what which how where why when to for of in on at with about please tell use using get it this that and or make find want need work works working help improve best good better way explain know'.split(' '));
    const aliases = {fps:'performance framerate lag frame rate',lag:'performance fps stutter',install:'installation setup userscript extension tampermonkey',multibox:'multiboxing multibox multiple players',skins:'skin custom animated',hotkeys:'hotkey keyboard controls bindings',spectate:'spectator spectating',fullmap:'full map',zoom:'camera zoom',freeze:'pause freeze',mobile:'phone touch tablet',login:'sign in authentication account',crash:'troubleshooting error freeze',bots:'bot players population',teams:'team teams teaming',agar:'agario agar.io'};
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
            out.push({title:String(title),body:String(body),context:[scope,category,context].filter(Boolean).join(' · '),source:path,link:typeof link==='string'?link:'',rank:(rank||0)+(path.endsWith('.jsonld')?-3:0)});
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
            }
            for(const [group,controls] of groups) add(group==='core'?'Default controls and hotkeys':label(group)+' controls',controls.join('\n'),'Control overview','',group==='core'?6:2);
        }
        if(Array.isArray(data.categories)) add('Settings categories',data.categories.map(c=>c.name+': '+c.description).join('\n'),'Settings overview','',5);
        return out;
    }
    function collectText(text) {
        const out=[]; let title='Legend Mod documentation', lines=[];
        function flush() {
            const body=lines.join('\n').trim();
            if(body) out.push({title,body,context:'Consolidated documentation (supplementary)',source:'/llms-full.txt',link:'',rank:-3});
            lines=[];
        }
        for(const line of text.split(/\r?\n/)) {
            if(/^#{1,6}\s/.test(line)) { flush(); title=line.replace(/^#+\s*/,''); }
            else if(lines.join('\n').length>1800 && !line.startsWith('|')) { flush(); lines.push(line); }
            else lines.push(line);
        }
        flush(); return out;
    }
    function createIndex(records) {
        const df=new Map();
        const docs=records.map(record=>{
            const title=words(record.title), body=words(record.body), context=words(record.context);
            const counts=new Map();
            for(const w of [...title,...body,...context]) counts.set(w,(counts.get(w)||0)+1);
            for(const w of counts.keys()) df.set(w,(df.get(w)||0)+1);
            return {...record,titleWords:new Set(title),bodyWords:new Set(body),contextWords:new Set(context),counts,length:Math.max(1,body.length+title.length+context.length)};
        });
        const avg=docs.reduce((sum,d)=>sum+d.length,0)/Math.max(1,docs.length);
        return {docs,df,avg};
    }
    function search(index, question, previous='') {
        const tokens=[...new Set(words(question))].slice(0,20);
        if(!tokens.length) return [];
        const follow=/^(and |also |what about |how about |why |where |how many |how much |which |can i |does it |is it )/i.test(question)&&tokens.length<=4;
        const extra=follow?words(previous).filter(w=>!tokens.includes(w)).slice(0,5):[];
        const phrase=norm(question), instructional=/^(how|why|what|can|does|where|which|is|are)\b/i.test(question);
        return index.docs.map(d=>{
            let score=0, matched=0, titleHits=0;
            for(const q of tokens) {
                let best=0;
                for(const w of [q,...(aliases[q]||'').split(' ').filter(Boolean)]) {
                    const exact=w===q;
                    const variants=[w, w.endsWith('s')?w.slice(0,-1):w+'s'];
                    for(const term of variants) {
                        const tf=d.counts.get(term)||0;
                        if(!tf) continue;
                        const idf=Math.log(1+(index.docs.length-(index.df.get(term)||0)+0.5)/((index.df.get(term)||0)+0.5));
                        const bm=idf*tf*2.2/(tf+1.2*(0.25+0.75*d.length/index.avg));
                        const strength=(d.titleWords.has(term)?4:d.contextWords.has(term)?1.5:1);
                        best=Math.max(best,bm*strength*(exact?1:0.45));
                    }
                }
                if(best>0){matched++;score+=best;if(d.titleWords.has(q))titleHits++;}
            }
            if(!matched || (tokens.length>=3&&matched<2) || (tokens.length>=4&&matched/tokens.length<0.5)) return null;
            score*=matched/tokens.length;
            score+=titleHits*1.5;
            if(norm(d.title)===phrase) score+=18;
            else if(phrase.length>=8&&norm(d.title).includes(phrase)) score+=8;
            for(const q of extra) if(d.titleWords.has(q)||d.contextWords.has(q)) score+=1.2;
            if(/\bexpanding land\b/.test(phrase)&&d.context.startsWith('Expanding Land')) score+=3;
            if(/\blegend mod\b/.test(phrase)&&d.context.startsWith('Legend Mod')) score+=3;
            if(instructional && /\?$/.test(d.title) && titleHits) score+=8;
            if(instructional && /\/(features|mechanics|techniques|faq)\.json$/.test(d.source) && titleHits) score+=3;
            if(d.source.includes('settings.json')&&d.rank<0&&norm(d.title)!==phrase) score-=6;
            if(tokens.every(w=>d.titleWords.has(w))) score+=6;
            if(tokens.length===d.titleWords.size&&tokens.every(w=>d.titleWords.has(w))) score+=16;
            score+=d.rank;
            return {doc:d,score};
        }).filter(x=>x&&x.score>=1.8).sort((a,b)=>b.score-a.score).filter((x,i,a)=>a.findIndex(y=>norm(y.doc.title)===norm(x.doc.title)&&norm(y.doc.body)===norm(x.doc.body))===i).slice(0,4).map(x=>x.doc);
    }
    if(typeof module==='object'&&module.exports){module.exports={collect,collectText,createIndex,search};return;}
    if(window.top!==window.self || !document.body || document.getElementById('lm-help-assistant')) return;
    const t = key => window.lmT('site.index.assistant'+key);
    const el = (tag, cls, content) => {const node=document.createElement(tag);if(cls)node.className=cls;if(content)node.textContent=content;return node;};
    const root=el('aside','lm-help-assistant');root.id='lm-help-assistant';
    const launch=el('button','lm-help-launch'); launch.type='button'; launch.setAttribute('aria-expanded','false');
    launch.setAttribute('aria-controls','lm-help-panel');
    const panel=el('section','lm-help-panel');panel.id='lm-help-panel';panel.hidden=true;panel.setAttribute('role','region');
    const head=el('header','lm-help-head'), heading=el('h2',''), close=el('button','lm-help-close','×');close.type='button';
    const sub=el('p','lm-help-sub'), browse=el('a','lm-help-browse'), log=el('div','lm-help-log'); log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-relevant','additions');
    const suggestions=el('div','lm-help-suggestions'), status=el('p','lm-help-status');status.setAttribute('role','status');
    const form=el('form','lm-help-form'), input=el('input','');input.type='search';input.maxLength=300;input.autocomplete='off';
    const send=el('button','lm-help-send');send.type='submit';form.append(input,send);
    browse.href='/knowledge/';browse.target='_blank';browse.rel='noopener noreferrer';head.append(heading,close);panel.append(head,sub,browse,log,suggestions,status,form);root.append(panel,launch);document.body.append(root);
    let index=null, pending=null, previous='', failures=0, busy=false;
    const suggested=['Install','Fps','Multibox','Skins','FullMap','Controls'];
    function language() {
        launch.textContent=t('Title');heading.textContent=t('Title');panel.setAttribute('aria-label',t('Title'));
        close.setAttribute('aria-label',t('Close'));sub.textContent=t('Subtitle');browse.textContent=t('Knowledge');
        input.placeholder=t('Placeholder');input.setAttribute('aria-label',t('Placeholder'));send.textContent=t('Send');
        suggestions.replaceChildren();
        suggested.forEach(key=>{const b=el('button','',t(key));b.type='button';b.addEventListener('click',()=>ask(t(key)));suggestions.append(b);});
    }
    if(window.LMi18n){window.LMi18n.ready(language);window.LMi18n.onChange(language);}else language();
    if(window.LMPublicTheme)window.LMPublicTheme.subscribe(dark=>root.classList.toggle('lm-help-dark',dark));
    function scroll(){log.scrollTop=log.scrollHeight;}
    function message(text, user=false){const m=el('div',user?'lm-help-message lm-help-user':'lm-help-message',text);log.append(m);while(log.children.length>24)log.firstElementChild.remove();scroll();return m;}
    function link(parent, url, title) {
        try {
            const u=new URL(url,location.origin);
            if(u.protocol!=='https:'&&u.origin!==location.origin)return;
            if(u.username||u.password)return;
            const a=el('a','',title);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
        } catch(_) { /* Invalid resource link. */ }
    }
    async function get(path, json=true) {
        const response=await fetch(path,{credentials:'omit',cache:'default',signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(12000):undefined});
        if(!response.ok)throw Error('HTTP '+response.status);
        return json?response.json():response.text();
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
            const manifest=await get('/knowledge/api.json');
            const paths=[...new Set(manifest.resources.map(r=>{
                try {const u=new URL(r.url);return u.hostname==='www.legendmod.ml'&&/^\/knowledge\/[a-z-]+\.json(?:ld)?$/.test(u.pathname)?u.pathname:null;}catch(_){return null;}
            }).filter(Boolean))];
            const results=await Promise.allSettled([...paths.map(async p=>collect(await get(p),p)),get('/llms-full.txt',false).then(collectText)]);
            const docs=homepage();failures=0;
            results.forEach(r=>{if(r.status==='fulfilled')docs.push(...r.value);else failures++;});
            if(!docs.length)throw Error('No knowledge available');
            const built=createIndex(docs);if(!failures)index=built;return built;
        })();
        try{return await pending;}finally{pending=null;}
    }
    async function ask(question) {
        question=String(question).trim().slice(0,300);if(!question)return;
        if(busy)return;busy=true;send.disabled=true;input.disabled=true;for(const b of suggestions.children)b.disabled=true;
        message(question,true);input.value='';status.textContent=t('Loading');
        try {
            const idx=await load();
            const results=search(idx,question,previous);previous=question;
            status.textContent=failures?t('Partial'):'';
            if(!results.length){const m=message(t('Unknown'));link(m,'/knowledge/',t('Knowledge'));link(m,'https://github.com/jimboy3100/jimboy3100.github.io/issues',t('Support'));return;}
            const m=message('');
            for(const [i,d] of results.entries()){
                const section=i?el('details','lm-help-related'):el('article','lm-help-result');
                section.append(el(i?'summary':'h3','',d.title),el('small','',d.context),el('p','lm-help-answer',d.body));
                link(section,d.source,t('Source'));if(d.link&&d.link!==d.source)link(section,d.link,t('ReadMore'));
                m.append(section);
            }
            scroll();
        } catch(_) {status.textContent='';const m=message(t('Unavailable'));link(m,'/knowledge/',t('Knowledge'));}
        finally {busy=false;send.disabled=false;input.disabled=false;for(const b of suggestions.children)b.disabled=false;if(!panel.hidden)input.focus();}
    }
    function toggle(open) {
        panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));
        if(open){if(!log.children.length)message(t('Welcome'));input.focus();}else launch.focus();
    }
    launch.addEventListener('click',()=>toggle(panel.hidden));close.addEventListener('click',()=>toggle(false));
    root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopPropagation();toggle(false);}});
    form.addEventListener('submit',e=>{e.preventDefault();ask(input.value);});
})();
