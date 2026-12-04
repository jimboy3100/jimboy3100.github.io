/* Existing validated referral token and timestamp; do not extend tracking. */
(function (): void {
    try {
        var params = new URLSearchParams(window.location.search);
        var ref = params.get('ref');
        if (ref && /^[A-Za-z0-9_\-]{1,40}$/.test(ref)) {
            localStorage.setItem('lm_referrer', ref);
            localStorage.setItem('lm_ref_time', String(Date.now()));
        }
    } catch (_) {}
})();
