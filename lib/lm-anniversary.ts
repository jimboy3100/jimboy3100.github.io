/* Independent editorial countdown. No game state, storage or network access. */
(function () {
    const target = Date.parse('2027-02-19T00:00:00+02:00');
    const day = 86400000;
    const countdowns = document.querySelectorAll<HTMLElement>('[data-lm-ann-countdown]');
    const titles = document.querySelectorAll<HTMLElement>('[data-lm-ann-title]');
    let timer: number | undefined;
    function refresh(): void {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
        if (document.hidden) return;
        const remaining = target - Date.now();
        if (remaining <= 0) {
            countdowns.forEach(node => { node.textContent = 'Happy 10th GitHub anniversary!'; });
            titles.forEach(node => { node.textContent = 'Legend Mod turns 10!'; });
            return;
        }
        const days = Math.ceil(remaining / day);
        const text = days + (days === 1 ? ' day' : ' days') + ' until the 10th anniversary';
        countdowns.forEach(node => { if (node.textContent !== text) node.textContent = text; });
        timer = window.setTimeout(refresh, Math.min(60000, remaining));
    }
    if (!countdowns.length) return;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
})();
