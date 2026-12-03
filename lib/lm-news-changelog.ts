/* Fetch the canonical release archive only when News is opened.
   No duplicate release data, embedded browsing context, or game-side code. */
(function () {
    'use strict';
    var root = document.getElementById('Changelog');
    var panel = document.getElementById('lm-news-releases');
    var list = document.getElementById('lm-news-release-items');
    var status = document.getElementById('lm-news-release-status');
    var more = document.getElementById('lm-news-release-more');
    if (!root || !panel || !list || !status || !more) return;
    var state = 'idle', releases: Element[] = [], shown = 0;
    function message(key: string, fallback: string) {
        status!.dataset.i18n = key;
        status!.textContent = window.LMi18n && LMi18n.has(key) ? LMi18n.t(key) : fallback;
        status!.hidden = false;
    }
    function append(count: number) {
        var end = Math.min(shown + count, releases.length);
        var frag = document.createDocumentFragment();
        for (; shown < end; shown++) frag.appendChild(document.importNode(releases[shown], true));
        list!.appendChild(frag);
        if (window.LMi18n) LMi18n.apply(list);
        more!.hidden = shown >= releases.length;
    }
    function load() {
        if (state === 'loading' || state === 'loaded') return;
        state = 'loading';
        panel!.setAttribute('aria-busy','true');
        more!.hidden = true;
        message('site.index.newsReleaseLoading','Loading release history...');
        fetch('/changelog.html', { credentials:'same-origin', cache:'no-cache' })
            .then(function (response) {
                if (!response.ok) throw new Error('Release archive unavailable');
                return response.text();
            })
            .then(function (html) {
                var doc = new DOMParser().parseFromString(html, 'text/html');
                releases = Array.from(doc.querySelectorAll('.version[id]')).filter(function (entry) {
                    return /^v\d+$/.test(entry.id);
                });
                if (!releases.length) throw new Error('No releases found');
                state = 'loaded';
                status!.hidden = true;
                append(5);
            })
            .catch(function () {
                state = 'error';
                message('site.index.newsReleaseUnavailable','Release history unavailable. Use the complete release history link above.');
                more!.hidden = false;
                more!.dataset.i18n = 'site.index.newsReleaseRetry';
                more!.textContent = 'Retry';
                if (window.LMi18n) LMi18n.apply(more);
            })
            .finally(function () { panel!.setAttribute('aria-busy','false'); });
    }
    more.addEventListener('click',function () {
        if (state === 'error') {
            more!.dataset.i18n = 'site.index.newsLoadMore';
            more!.textContent = 'Load more releases';
            if (window.LMi18n) LMi18n.apply(more);
            load();
        } else if (state === 'loaded') append(10);
    });
    function visible() { if (root!.getClientRects().length && state === 'idle') load(); }
    new MutationObserver(visible).observe(root,{attributes:true,attributeFilter:['style','class','hidden']});
    visible();
})();
