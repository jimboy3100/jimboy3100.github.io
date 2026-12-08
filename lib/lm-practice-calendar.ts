/* Public editorial preview; no game engine, reward claims or profile mutations. */
(function () {
    'use strict';
    const root = document.getElementById('practice-calendar');
    if (!root) return;
    function need<T extends HTMLElement>(id: string, ctor: { new(): T }): T {
        const node = document.getElementById(id);
        if (!(node instanceof ctor)) throw new Error('Missing calendar element: ' + id);
        return node;
    }
    const month = need('pc-month', HTMLSelectElement);
    const day = need('pc-day', HTMLSelectElement);
    const cards = need('pc-cards', HTMLElement);
    const heading = need('pc-heading', HTMLElement);
    const status = need('pc-status', HTMLElement);
    const total = need('pc-total', HTMLElement);
    const prev = need('pc-prev', HTMLButtonElement);
    const next = need('pc-next', HTMLButtonElement);
    const today = need('pc-today', HTMLButtonElement);
    const tiers = ['Challenger', 'Advanced', 'Expert', 'Master', 'Legendary'];
    const dates = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2001, 0, i + 1)).toISOString().slice(5, 10));
    type Trial = { title: string; objective: string; capability: string };
    type Day = { date: string; theme: string; trials: Trial[] };
    const catalog = new Map<string, Day>();
    let loaded = false;
    let selected = '01-01';
    function isDay(value: unknown): value is Day {
        if (!value || typeof value !== 'object') return false;
        const d = value as Record<string, unknown>;
        return typeof d.date === 'string' && dates.includes(d.date) && typeof d.theme === 'string' && d.theme.length <= 100 && Array.isArray(d.trials) && d.trials.length === 5 && d.trials.every((value: unknown) => {
            if (!value || typeof value !== 'object') return false;
            const t = value as Record<string, unknown>;
            return typeof t.title === 'string' && t.title.length > 0 && t.title.length <= 100 && typeof t.objective === 'string' && t.objective.length > 0 && t.objective.length <= 500 && typeof t.capability === 'string' && t.capability.length <= 160;
        });
    }
    function option(value: string, text: string): HTMLOptionElement {
        const o = document.createElement('option'); o.value = value; o.textContent = text; return o;
    }
    function node(tag: string, text: string, cls = ''): HTMLElement {
        const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n;
    }
    function utcToday(): string {
        const key = new Date().toISOString().slice(5, 10);
        return key === '02-29' ? '02-28' : key;
    }
    function show(key: string): void {
        if (!dates.includes(key)) key = utcToday();
        selected = key;
        month.value = key.slice(0, 2);
        day.replaceChildren(...dates.filter(d => d.startsWith(month.value + '-')).map(d => option(d.slice(3), String(Number(d.slice(3))))));
        day.value = key.slice(3);
        const dateLabel = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date('2001-' + key + 'T00:00:00Z'));
        const d = catalog.get(key);
        heading.textContent = dateLabel + (d ? ' / ' + d.theme : '');
        const url = new URL(location.href); url.searchParams.set('day', key); history.replaceState(null, '', url.href);
        cards.replaceChildren();
        if (!loaded) return;
        for (let i = 0; i < 5; i++) {
            const t = d?.trials[i];
            const article = node('article', '', 'pc-card pc-tier-' + (i + 1));
            article.append(node('p', tiers[i] + ' · ' + (i + 1) + ' trophies', 'pc-tier'), node('h3', t?.title || 'Challenge awaiting design'), node('p', t?.objective || 'This calendar slot is reserved for a future handcrafted challenge.'), node('p', t ? 'Implementation: ' + t.capability : 'Not yet specified', 'pc-note'), node('small', 'ID: annual-v1/' + key + '/' + (i + 1), 'pc-note'));
            cards.append(article);
        }
        status.textContent = d ? 'Five proposed trials. Objectives and rewards are subject to playtesting.' : 'This day has five reserved slots. Challenges have not yet been authored.';
    }
    month.replaceChildren(...Array.from({ length: 12 }, (_, i) => option(String(i + 1).padStart(2, '0'), new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2001, i, 1))))));
    month.addEventListener('change', () => show(month.value + '-01'));
    day.addEventListener('change', () => show(month.value + '-' + day.value));
    prev.addEventListener('click', () => show(dates[(dates.indexOf(selected) + 364) % 365] ?? '01-01'));
    next.addEventListener('click', () => show(dates[(dates.indexOf(selected) + 1) % 365] ?? '01-01'));
    today.addEventListener('click', () => show(utcToday()));
    show(new URL(location.href).searchParams.get('day') || utcToday());
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    void fetch('/LMexpress/modules/practice-annual-v1.json', { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const raw = await response.text();
        if (raw.length > 500000) throw new Error('Catalogue too large');
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== 'object') throw new Error('Invalid catalogue');
        const data = value as Record<string, unknown>;
        if (data.schemaVersion !== 1 || data.catalogId !== 'annual-v1' || !Array.isArray(data.days) || data.days.length > 365) throw new Error('Invalid catalogue version');
        const validated = new Map<string, Day>();
        for (const entry of data.days as unknown[]) {
            if (!isDay(entry) || validated.has(entry.date)) throw new Error('Invalid or duplicate date');
            validated.set(entry.date, entry);
        }
        validated.forEach((value, key) => catalog.set(key, value));
        loaded = true;
        total.textContent = String(catalog.size * 5) + ' / 1,825 challenges drafted';
        show(selected);
    }).catch(() => { status.textContent = 'The challenge catalogue could not be loaded. Please reload this page to retry.'; }).finally(() => window.clearTimeout(timeout));
})();
