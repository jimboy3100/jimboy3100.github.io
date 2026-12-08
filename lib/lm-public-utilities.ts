/* Shared presentation for skin utilities. No ownership of skin generation or export. */
(function () {
    'use strict';
    function init() {
        const button = document.querySelector('.lm-utility-theme');
        if (button && window.LMPublicTheme) {
            function update() {
                const dark = LMPublicTheme.isDark();
                button!.textContent = dark ? '\u2600' : '\u263e';
                button!.setAttribute('aria-pressed',String(dark));
                const label = window.lmT && lmT('site.toggleTheme');
                button!.setAttribute('aria-label', label && label !== 'site.toggleTheme' ? label : 'Toggle theme');
            }
            LMPublicTheme.subscribe(update);
            button.addEventListener('click',LMPublicTheme.toggle);
            if(window.LMi18n) { LMi18n.ready(update); LMi18n.onChange(update); }
        }
        const catalogue = document.querySelector('.lm-rotator #result');
        if (!catalogue) return;
        function syncTiles() {
            catalogue!.querySelectorAll<HTMLElement>('.div').forEach(tile => {
                tile.setAttribute('role','button');
                tile.tabIndex=0;
                tile.setAttribute('aria-pressed',String(tile.style.background === 'rgb(0, 255, 0)'));
            });
        }
        syncTiles();
        const observer = new MutationObserver(syncTiles);
        observer.observe(catalogue,{childList:true,subtree:true,attributes:true,attributeFilter:['style']});
        catalogue.addEventListener('keydown',e => {
            const target = e.target as HTMLElement;
            if (e.defaultPrevented || target.hasAttribute('data-skin-id')) return;
            if (target.matches('.div') && ((e as KeyboardEvent).key==='Enter'||(e as KeyboardEvent).key===' ')) { e.preventDefault();target.click(); }
        });
    }
    if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
    else init();
})();
