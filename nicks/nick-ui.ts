/* Nickname UI. The Unicode catalogue is extracted from the existing DisMojiPicker. */
(function () {
    'use strict';
    const input = document.getElementById('nick_generator') as HTMLInputElement;
    const result = document.getElementById('nick_generator_result')!;
    const picker = document.getElementById('emojis')!;
    const status = document.getElementById('lm-nick-status')!;
    const groups = window.LMNicknameSymbols!;
    const t = (key: string,fallback: string): string => {
        const value = window.lmT && lmT(key);
        return value && value !== key ? value : fallback;
    };
    function announce(key: string,fallback: string) {
        status.dataset['i18n']=key;
        status.textContent=t(key,fallback);
    }
    function insert(symbol: string) {
        const start=input.selectionStart!, end=input.selectionEnd!;
        const next=input.value.slice(0,start)+symbol+input.value.slice(end);
        if(Array.from(next).length>nickGenerator.maxLength) {
            announce('site.nicks.limit','Maximum 15 characters');
            return;
        }
        input.setRangeText(symbol,start,end,'end');
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.focus();
    }
    const nav=picker.querySelector('.lm-nick-categories')!;
    const grid=picker.querySelector('.lm-nick-symbol-grid')!;
    function show(index: number) {
        nav.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
        const fragment=document.createDocumentFragment();
        groups[index].symbols.forEach(symbol=>{
            const b=document.createElement('button');
            b.type='button';b.textContent=symbol;b.dataset['symbol']=symbol;
            fragment.appendChild(b);
        });
        grid.replaceChildren(fragment);
        grid.scrollTop=0;
    }
    groups.forEach((g,i)=>{
        const b=document.createElement('button');
        b.type='button';b.textContent=g.symbols[0];b.title=g.label;
        b.setAttribute('aria-label',g.label);
        b.addEventListener('click',()=>show(i));
        nav.appendChild(b);
    });
    grid.addEventListener('click',e=>{
        const b=e.target&&typeof (e.target as Element).closest==='function'?(e.target as Element).closest<HTMLElement>('button[data-symbol]'):null;
        if(b)insert(b.dataset['symbol']!);
    });
    // Preserve the text selection when using a pointer to choose a symbol.
    picker.addEventListener('mousedown',e=>{if(e.target&&typeof (e.target as Element).closest==='function'&&(e.target as Element).closest('button[data-symbol]'))e.preventDefault();});
    show(0);
    function count() {
        document.getElementById('lm-nick-count')!.textContent=Array.from(input.value).length+' / '+nickGenerator.maxLength;
        status.textContent='';
        delete status.dataset['i18n'];
    }
    input.addEventListener('input',count);
    count();
    async function copy(value: string, stillCurrent?: () => boolean) {
        if(navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(value);
                return stillCurrent ? stillCurrent() : true;
            } catch (_) {
                if (stillCurrent && !stillCurrent()) return false;
            }
        }
        if (stillCurrent && !stillCurrent()) return false;
        const field=document.createElement('textarea');
        field.value=value;field.style.cssText='position:fixed;left:-9999px;top:0';
        document.body.appendChild(field);field.select();
        let ok=false;
        try {ok=document.execCommand('copy');} catch (_) {}
        field.remove();
        return ok;
    }
    let copyOpGen = 0;
    result.addEventListener('click',async e=>{
        const button=e.target&&typeof (e.target as Element).closest==='function'?(e.target as Element).closest<HTMLButtonElement>('button[data-copy]'):null;
        if(!button)return;
        const myOp=++copyOpGen;
        const valueNode=button.parentElement?.querySelector('.lm-nick-value');
        const value=valueNode?.textContent ?? '';
        if(!value)return;
        const stillCurrent = () => myOp===copyOpGen && button.isConnected && result.contains(button) && !!valueNode && valueNode.textContent===value;
        const ok=await copy(value, stillCurrent);
        /* Drop stale completion if another copy began or result node was replaced while pending (WEB-114). */
        if(!stillCurrent()) return;
        button.focus({preventScroll:true});
        if(ok)announce('site.nicks.copied','Copied');
        else if(valueNode) {
            const range=document.createRange();
            range.selectNodeContents(valueNode);
            const selection=window.getSelection();
            if(selection){selection.removeAllRanges();selection.addRange(range);}
            announce('site.nicks.copyManually','Copy the selected name manually');
        }
    });
    const theme=document.querySelector('.lm-utility-theme');
    if(theme && window.LMPublicTheme) {
        const update=()=>{
            const dark=LMPublicTheme.isDark();
            theme.textContent=dark?'\u2600':'\u263e';
            theme.setAttribute('aria-pressed',String(dark));
            theme.setAttribute('aria-label',t('site.toggleTheme','Toggle theme'));
        };
        LMPublicTheme.subscribe(update);
        theme.addEventListener('click',LMPublicTheme.toggle);
        if(window.LMi18n){LMi18n.ready(update);LMi18n.onChange(update);}
    }
})();
