/* Existing SDK loader; do not alter login flow, SDK or permissions. */
(function (): void {
    const mode = document.currentScript?.getAttribute('data-lm-startup');
    if (mode !== 'current') return;
    const d = document, id = 'facebook-jssdk';
    var fjs = d.getElementsByTagName('script')[0];
    if (d.getElementById(id)) return;
    var js = d.createElement('script');
    js.id = id;
    js.src = 'https://connect.facebook.net/en_US/sdk.js';
    if (!fjs || !fjs.parentNode) throw Error('Facebook SDK: missing script parent');
    fjs.parentNode.insertBefore(js, fjs);
})();
