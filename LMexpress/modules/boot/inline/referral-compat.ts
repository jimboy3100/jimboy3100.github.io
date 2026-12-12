/* The ?ref= invitation token and its time (lm_referrer, lm_ref_time) were stored here and on the
 * homepage, and nothing ever read them (#216): neither page writes them any more, and what an older
 * visit stored is removed from this browser. The homepage invitation banner stays. */
(function (): void {
    try {
        localStorage.removeItem('lm_referrer');
        localStorage.removeItem('lm_ref_time');
    } catch (_) {}
})();
