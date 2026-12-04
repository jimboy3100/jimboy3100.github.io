/* Existing SDK loader; do not alter login flow, SDK or permissions. */
(function (): void {
    const mode = document.currentScript?.getAttribute('data-lm-startup');
    if (mode !== 'current' && mode !== 'legacy') return;
    const d = document, id = 'facebook-jssdk';
    var fjs = d.getElementsByTagName('script')[0];
    if (d.getElementById(id)) return;
    var js = d.createElement('script');
    js.id = id;
    js.src = mode === 'legacy'
        ? '//connect.facebook.net/en_US/sdk.js'
        : 'https://connect.facebook.net/en_US/sdk.js';
    if (!fjs || !fjs.parentNode) throw Error('Facebook SDK: missing script parent');
    fjs.parentNode.insertBefore(js, fjs);
})();
