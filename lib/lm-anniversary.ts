/* Independent editorial countdown. No game state, storage or network access. */
(function () {
    const target = Date.parse('2027-02-19T00:00:00+02:00');
    const day = 86400000;
    const start = target - 15 * day;
    const end = target + day;
    const banners = document.querySelectorAll<HTMLElement>('.lm-anniversary-banner');
    const countdowns = document.querySelectorAll<HTMLElement>('[data-lm-ann-countdown]');
    const titles = document.querySelectorAll<HTMLElement>('[data-lm-ann-title]');
    let timer: number | undefined;
    function refresh(): void {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
        if (document.hidden) return;
        const now = Date.now();
        const remaining = target - now;
        // Update the copy before revealing the homepage announcement.
        const celebrating = remaining <= 0;
        const days = Math.ceil(remaining / day);
        const title = celebrating ? 'Legend Mod turns 10!' : 'Legend Mod: approaching 10 years';
        const text = celebrating ? 'Happy 10th GitHub anniversary!' : days + (days === 1 ? ' day' : ' days') + ' until the 10th anniversary';
        titles.forEach(node => { if (node.textContent !== title) node.textContent = title; });
        countdowns.forEach(node => { if (node.textContent !== text) node.textContent = text; });
        banners.forEach(node => { node.hidden = now < start || now >= end; });
        if (now >= end) return;
        const nextBoundary = now < start ? start : now < target ? target : end;
        timer = window.setTimeout(refresh, Math.min(60000, nextBoundary - now));
    }
    if (!countdowns.length && !banners.length) return;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
})();
