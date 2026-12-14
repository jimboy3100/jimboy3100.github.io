/* Legend Legacy, the client (#259 LL-01, LL-02, LL-03): the career sync and the Legend tab of the Leagues window.
 *
 * Loaded on demand only (window._lmLoader.load 'legendLegacy'): by the Leagues window when its Legend tab opens
 * (leagues-modal.js) and by analytics.js after a stored life when this device has consented to the sync. It
 * never runs in the frame loop and nothing of the game waits for it (LM-R01).
 *
 * The one career owner is the career service (server/lm-server/career.ts). SERVICE is empty until the owner
 * approves its deployment (#259): while it is empty nothing is sent, no consent can be given and the tab shows
 * this device's own Daily Challenges month (LMLiveGame.daily, the award ledger's owner) with a note that the
 * rankings are not available yet.
 *
 * Sync (opt-in per login on this device, consent kept in localStorage lmLegacyConsent with its time):
 * - lives: the records analytics.js committed (never a second recorder), after the consent only, as compact
 *   tuples [id 'L<t>-<slot>', t, ms, peak, mode, kind]; kind multibox for a unit's life, assisted when autoplay
 *   ran during it (analytics.js ap), else manual. Practice and Replay lives are never recorded there. Only the
 *   Agar.io modes (ffa, teams, exp, party, br: namespace agario) and Expanding Land (el) are sent.
 * - awards: the committed awards of the logged-in account's ledger (LMLiveGame.daily.history, read page by
 *   page, never a second award engine): those newer than the last sent one, plus once per page load the newest
 *   AWARD_PASS_PAGES pages (awards another device added meanwhile; the server counts each award once).
 * - one sync at a time, SYNC_DELAY_MS after a stored life or a tab open, never a burst: at most one batch per
 *   delay. A batch keeps its id until it is answered, so a retry or another tab never counts twice (the
 *   server answers a known batch id again). Queue at most QUEUE_MAX lives (the oldest go first); each request
 *   ends after TIMEOUT_MS; a failure is tried again after RETRY_MS, doubling, at most RETRIES times, then at
 *   the next trigger; a refusal (400) drops that batch, 401/403/409 stop until the next trigger.
 * - fences: queue items and the pending batch belong to the login that made them; a login change during a
 *   request leaves them to that login, and the answer changes nothing for the next one.
 * Tab: own collection (31 slots of the month, complete days, streaks), opt-in rankings with metric, period and
 * mode, the own rank, paging; every value is labelled reported. A failure shows here only; closing the window
 * or switching tabs ends its requests (a generation: a late answer is dropped). */
(function () {
    'use strict';
    if (window.LMLegendLegacy) return;
    const W = window;
    /* the career service, behind the account gate (server/lm-server/career.ts); empty: not deployed (#259) */
    const SERVICE = '';
    const KEY_CONSENT = 'lmLegacyConsent', KEY_QUEUE = 'lmLegacyQueue';
    const QUEUE_MAX = 200, LIVES_PER_BATCH = 50, SYNC_DELAY_MS = 5000, TIMEOUT_MS = 15000, RETRY_MS = 30000, RETRIES = 4;
    const AWARD_PAGE = 50, AWARD_PASS_PAGES = 3, MAX_PEAK = 1000000, MAX_LIFE_MS = 6 * 3600000;
    const AGARIO_MODES = ['ffa', 'teams', 'exp', 'party', 'br'];

    type LifeTuple = [string, number, number, number, string, string];
    type AwardTuple = [number, string, number, number, number];
    interface QItem { u: string; ns: string; l: LifeTuple }
    interface Pending { u: string; ns: string; batch: string; lives: LifeTuple[]; awards: AwardTuple[]; scope: string; top: string }
    interface Queue { v: 1; items: QItem[]; pending: Pending | null; marks: Record<string, string> }
    type Answer = { readonly status: number; readonly body: unknown } | null;

    /* ---------------------------------------------------------------- pure parts (core: the tests use them) */
    function hash(s: string): string {
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return 'u' + h.toString(16);
    }
    /* the namespace of a stored life's mode kind: agario, el, or '' (private servers and clones are not sent) */
    function nsOf(mk: unknown): string {
        return mk === 'el' ? 'el' : typeof mk === 'string' && AGARIO_MODES.indexOf(mk) >= 0 ? 'agario' : '';
    }
    /* one committed analytics record as a career life; null when it is not one (range, mode, before consent) */
    function lifeOf(g: LmLegacyGame, since: number, now: number): { ns: string; l: LifeTuple } | null {
        if (!g || g.src !== 'lm') return null;
        const ns = nsOf(g.mk), t = Math.floor(+g.t), ms = Math.round(+g.ms), peak = Math.round(+g.peak), slot = Math.floor(+(g.slot || 0));
        if (!ns || !(t >= since) || t > now + 60000 || !(ms >= 0 && ms <= MAX_LIFE_MS) || !(peak >= 0 && peak <= MAX_PEAK)) return null;
        const kind = slot >= 2 && slot <= 54 ? 'multibox' : g.ap === 1 ? 'assisted' : 'manual';
        return { ns, l: ['L' + t + '-' + (slot >= 2 && slot <= 54 ? slot : 1), t, ms, peak, String(g.mk), kind] };
    }
    function awardOf(a: LmDailyAward): AwardTuple | null {
        if (!a || typeof a.id !== 'string' || !(a.slot >= 1 && a.slot <= 5) || !/^\d\d-\d\d$/.test(String(a.date))) return null;
        return [a.year, a.date, a.slot, Math.max(1, Number(a.revision) || 1), Math.max(0, Math.floor(+a.at) || 0)];
    }
    function batchId(now: number): string {
        let r = '';
        try { const b = new Uint8Array(9); crypto.getRandomValues(b); for (let i = 0; i < b.length; i++) r += ((b[i] || 0) % 36).toString(36); } catch (e) { r = Math.floor(Math.random() * 1e12).toString(36); }
        return ('b' + now.toString(36) + r).slice(0, 40);
    }
    function readQueue(raw: unknown): Queue {
        const q: Queue = { v: 1, items: [], pending: null, marks: {} };
        if (!raw || typeof raw !== 'object') return q;
        const r = raw as { v?: unknown; items?: unknown; pending?: unknown; marks?: unknown };
        if (r.v !== 1) return q;
        if (Array.isArray(r.items)) for (const it of r.items as unknown[]) {
            const x = it as QItem;
            if (x && typeof x.u === 'string' && (x.ns === 'agario' || x.ns === 'el') && Array.isArray(x.l) && x.l.length === 6 && typeof x.l[0] === 'string') q.items.push({ u: x.u, ns: x.ns, l: x.l });
        }
        q.items = q.items.slice(-QUEUE_MAX);
        const p = r.pending as Pending | null;
        if (p && typeof p.u === 'string' && typeof p.batch === 'string' && Array.isArray(p.lives) && Array.isArray(p.awards)) q.pending = { u: p.u, ns: p.ns === 'el' ? 'el' : 'agario', batch: p.batch, lives: p.lives, awards: p.awards, scope: typeof p.scope === 'string' ? p.scope : '', top: typeof p.top === 'string' ? p.top : '' };
        if (r.marks && typeof r.marks === 'object') for (const k of Object.keys(r.marks as object).slice(0, 16)) { const v = (r.marks as Record<string, unknown>)[k]; if (typeof v === 'string') q.marks[k] = v; }
        return q;
    }
    function retryable(r: Answer): boolean { return !r || r.status === 0 || r.status === 408 || r.status === 429 || r.status >= 500; }

    /* ---------------------------------------------------------------- the sync, made over an environment (the tests give a fake one) */
    function make(env: LmLegacyEnv) {
        let busy = false, again = false, failures = 0, timer: ReturnType<typeof setTimeout> | null = null, due = 0;
        let state = 'off', lastOk = 0;
        /* per login on this page: the award pass of the newest pages (once per page load) */
        const pass = new Map<string, { before: string | null; pages: number }>();
        function consentOf(): Record<string, number> {
            const c = env.read(KEY_CONSENT) as { v?: unknown; users?: unknown } | null;
            const out: Record<string, number> = {};
            if (c && c.v === 1 && c.users && typeof c.users === 'object') for (const k of Object.keys(c.users as object).slice(0, 16)) { const v = (c.users as Record<string, unknown>)[k]; if (typeof v === 'number' && v > 0) out[k] = v; }
            return out;
        }
        function since(login: LmLegacyLogin | null): number { return login ? consentOf()[hash(login.user)] || 0 : 0; }
        function setConsent(on: boolean): boolean {
            const login = env.login();
            if (!login || !env.service) return false;
            const users = consentOf(), u = hash(login.user);
            if (on) { if (!users[u]) users[u] = env.now(); } else delete users[u];
            const ok = env.write(KEY_CONSENT, { v: 1, users });
            if (!on) {
                /* the lives this login queued are dropped with the consent; nothing more is sent */
                const q = readQueue(env.read(KEY_QUEUE));
                q.items = q.items.filter(x => x.u !== u);
                if (q.pending && q.pending.u === u) q.pending = null;
                env.write(KEY_QUEUE, q);
                state = 'off';
            } else soon(SYNC_DELAY_MS);
            return ok;
        }
        function soon(ms: number): void {
            if (!env.service) return;
            const now = env.now();
            if (timer !== null && due >= now && due <= now + ms) return;
            if (timer !== null) env.clear(timer);
            due = now + ms;
            timer = env.timer(function () { timer = null; void sync(); }, ms);
        }
        /* analytics.js: the lives it just stored */
        function lives(games: readonly LmLegacyGame[]): void {
            const login = env.login(), from = since(login);
            if (!env.service || !login || !from || !games || !games.length) return;
            const u = hash(login.user), q = readQueue(env.read(KEY_QUEUE)), now = env.now();
            let n = 0;
            for (const g of games) { const x = lifeOf(g, from, now); if (x) { q.items.push({ u, ns: x.ns, l: x.l }); n++; } }
            if (!n) return;
            q.items = q.items.slice(-QUEUE_MAX);
            env.write(KEY_QUEUE, q);
            soon(SYNC_DELAY_MS);
        }
        /* the awards to send: the account's newest pages once per page load, then those newer than the last sent */
        async function awardsFor(u: string, q: Queue): Promise<{ scope: string; awards: AwardTuple[]; top: string }> {
            const D = env.daily();
            const none = { scope: '', awards: [] as AwardTuple[], top: '' };
            if (!D) return none;
            const scope = D.scope();
            if (!/^agario:[A-Za-z0-9_-]{1,64}$/.test(scope)) return none;
            const mk = u + '|' + scope, mark = q.marks[mk] || '';
            let p = pass.get(mk);
            if (!p) { p = { before: null, pages: 0 }; pass.set(mk, p); }
            let list: readonly LmDailyAward[] = [];
            if (p.pages < AWARD_PASS_PAGES) {
                const pg = await D.history(p.before, AWARD_PAGE);
                if (pg.scope !== scope) return none;
                list = pg.awards;
                p.before = pg.next; p.pages = pg.next ? p.pages + 1 : AWARD_PASS_PAGES;
            } else {
                const pg = await D.history(null, AWARD_PAGE);
                if (pg.scope !== scope) return none;
                list = pg.awards.filter(a => a.id > mark);
            }
            let top = mark;
            const awards: AwardTuple[] = [];
            for (const a of list) { const t = awardOf(a); if (t) { awards.push(t); if (a.id > top) top = a.id; } }
            return { scope, awards, top };
        }
        async function build(login: LmLegacyLogin, q: Queue): Promise<Pending | null> {
            const u = hash(login.user), mine = q.items.filter(x => x.u === u);
            const ns = mine.length ? (mine[0] as QItem).ns : 'agario';
            const lv = mine.filter(x => x.ns === ns).slice(0, LIVES_PER_BATCH).map(x => x.l);
            const aw = ns === 'agario' ? await awardsFor(u, q) : { scope: '', awards: [] as AwardTuple[], top: '' };
            if (!lv.length && !aw.awards.length) return null;
            return { u, ns, batch: batchId(env.now()), lives: lv, awards: aw.awards, scope: aw.awards.length ? aw.scope : '', top: aw.top };
        }
        function current(login: LmLegacyLogin): boolean {
            const now = env.login();
            return !!now && now.user === login.user && now.auth === login.auth && (now.session || '') === (login.session || '');
        }
        async function sync(): Promise<string> {
            if (busy) { again = true; return 'busy'; }
            const login = env.login();
            if (!env.service || !login || !since(login)) { state = 'off'; return 'off'; }
            busy = true;
            let end = 'idle';
            try {
                const u = hash(login.user);
                let q = readQueue(env.read(KEY_QUEUE));
                let p = q.pending && q.pending.u === u ? q.pending : null;
                if (!p) {
                    p = await build(login, q);
                    if (!current(login)) return (end = 'moved');
                    if (!p) { state = 'idle'; return (end = 'idle'); }
                    q = readQueue(env.read(KEY_QUEUE));
                    /* another tab stored its own batch meanwhile: that one goes first */
                    if (q.pending && q.pending.u === u) p = q.pending; else { q.pending = p; env.write(KEY_QUEUE, q); }
                }
                state = 'syncing';
                const body: Record<string, unknown> = { v: 1, ns: p.ns, batch: p.batch, lives: p.lives, awards: p.awards };
                if (p.scope) body['scope'] = p.scope;
                const r = await env.request('POST', 'sync', JSON.stringify(body), login);
                /* a login change meanwhile: the batch stays that login's (same id next time); nothing changes here */
                if (!current(login)) return (end = 'moved');
                q = readQueue(env.read(KEY_QUEUE));
                const sent = p;
                const drop = function (): void {
                    const ids = new Set(sent.lives.map(l => l[0]));
                    q.items = q.items.filter(x => !(x.u === u && ids.has(x.l[0])));
                    if (sent.top && sent.awards.length) q.marks[u + '|' + sent.scope] = sent.top > (q.marks[u + '|' + sent.scope] || '') ? sent.top : (q.marks[u + '|' + sent.scope] || '');
                    if (q.pending && q.pending.batch === sent.batch) q.pending = null;
                    env.write(KEY_QUEUE, q);
                };
                if (r && r.status === 200) {
                    drop();
                    failures = 0; lastOk = env.now(); state = 'idle';
                    /* more waiting: the next batch after the delay (never a burst) */
                    const pp = pass.get(u + '|' + sent.scope);
                    if (q.items.some(x => x.u === u) || (pp && pp.pages < AWARD_PASS_PAGES)) soon(SYNC_DELAY_MS);
                    return (end = 'done');
                }
                if (retryable(r)) {
                    failures++;
                    state = 'retry';
                    if (failures <= RETRIES) soon(RETRY_MS * Math.pow(2, failures - 1));
                    return (end = 'retry');
                }
                if (r && r.status === 400) { drop(); state = 'refused'; return (end = 'refused'); }
                state = 'refused';
                return (end = 'stop');
            } catch (e) {
                state = 'retry';
                return (end = 'retry');
            } finally {
                busy = false;
                if (again) { again = false; if (end !== 'stop' && end !== 'refused') soon(SYNC_DELAY_MS); }
            }
        }
        function status(): { state: string; queued: number; at: number; consent: boolean; service: boolean } {
            const login = env.login(), u = login ? hash(login.user) : '';
            const q = readQueue(env.read(KEY_QUEUE));
            return { state, queued: u ? q.items.filter(x => x.u === u).length : 0, at: lastOk, consent: !!since(login), service: !!env.service };
        }
        return { lives, sync, soon, status, setConsent, consented: function () { return !!since(env.login()); } };
    }

    /* ---------------------------------------------------------------- the browser environment */
    const U = W.lmUtil;
    function login(): LmLegacyLogin | null {
        const S = W.LM && W.LM.settings;
        try {
            const l = S && typeof S.cloudLogin === 'function' ? S.cloudLogin() as { user: string; auth: string; session?: string } | null : null;
            return l ? { user: l.user, auth: l.auth, session: String(l.session || '') } : null;
        } catch (e) { return null; }
    }
    function request(method: string, path: string, body: string | null, who: LmLegacyLogin | null): Promise<Answer> {
        return new Promise(function (resolve) {
            if (!SERVICE || typeof fetch !== 'function') { resolve(null); return; }
            let done = false;
            const c = typeof AbortController === 'function' ? new AbortController() : null;
            const t = setTimeout(function () { if (c) c.abort(); fin(null); }, TIMEOUT_MS);
            function fin(r: Answer): void { if (!done) { done = true; clearTimeout(t); resolve(r); } }
            const headers: Record<string, string> = { 'content-type': 'application/json' };
            if (who) { headers['username'] = who.user; headers['lm-auth'] = who.auth; }
            const init: RequestInit = { method, headers, body, credentials: 'omit', cache: 'no-store' };
            if (c) init.signal = c.signal;
            fetch(SERVICE + path, init).then(function (res) {
                return res.text().then(function (text) { let j: unknown = null; try { j = JSON.parse(text); } catch (e) { j = null; } fin({ status: res.status, body: j }); });
            }).catch(function () { fin(null); });
        });
    }
    const env: LmLegacyEnv = {
        service: SERVICE, now: Date.now, login,
        read: function (k) { return U && U.lsGetJson ? U.lsGetJson(k) : null; },
        write: function (k, v) { return !!(U && U.lsSetJson && U.lsSetJson(k, v)); },
        request,
        daily: function () { const G = W.LMLiveGame; return G && G.daily ? G.daily : null; },
        timer: function (fn, ms) { return setTimeout(fn, ms); },
        clear: function (h) { clearTimeout(h); }
    };
    const sync = make(env);

    /* ---------------------------------------------------------------- the Legend tab */
    const T = function (k: string, v?: unknown): string { return typeof lmT === 'function' ? lmT(k, v) : k; };
    let viewGen = 0, viewArea: HTMLElement | null = null;
    let month = '', metric = 'trophies', period = 'month', mode = 'ffa', offset = 0;
    const PAGE = 25;
    function theme(): LmModalTheme | null { const L = W.LM; return L && L.theme && L.theme.getModalTheme ? L.theme.getModalTheme() : null; }
    function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function css(): void {
        if (document.getElementById('lm-legend-styles')) return;
        const s = document.createElement('style');
        s.id = 'lm-legend-styles';
        s.textContent = // i18n-ok: stylesheet CSS only, no UI text
            '.lm-legend-sec{margin:0 0 14px;}' +
            '.lm-legend-h{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;margin:0 0 8px;color:var(--lm-mc,#01d9cc);}' +
            '.lm-legend-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px;}' +
            '.lm-legend-bar select,.lm-legend-bar input[type=text]{min-width:0;max-width:100%;padding:4px 6px;border-radius:var(--lm-radius-s,4px);font-size:12px;}' +
            '.lm-legend-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:4px;}' +
            '.lm-legend-day{border-radius:var(--lm-radius-s,4px);padding:3px 2px;text-align:center;font-size:11px;font-weight:700;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);}' +
            '.lm-legend-day b{display:block;font-size:12px;}' +
            '.lm-legend-day.lm-legend-full{border:2px solid #ffd700;background:rgba(255,215,0,0.15);}' +
            '.lm-legend-day.lm-legend-out{opacity:.35;}' +
            '.lm-legend-pips{display:flex;justify-content:center;gap:1px;margin-top:2px;}' +
            '.lm-legend-pips i{width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,0.2);}' +
            '.lm-legend-pips i.on{background:#ffd700;}' +
            '.lm-legend-note{font-size:11px;font-weight:600;margin:4px 0;}' +
            '@media (prefers-reduced-motion:reduce){.lm-legend-day{transition:none;}}';
        (document.head || document.documentElement).appendChild(s);
    }
    function live(g: number): boolean { return g === viewGen && !!viewArea && viewArea.isConnected; }
    function fmtNum(n: number): string { return U && U.fmtInt ? U.fmtInt(n) : String(n); }
    function fmtValue(m: string, v: number): string { return m === 'life' ? (U && U.fmtDuration ? U.fmtDuration(v) : Math.round(v / 1000) + 's') : fmtNum(v); }
    function curMonth(): string { const d = new Date(); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
    function shiftMonth(m: string, by: number): string {
        const y = Number(m.slice(0, 4)), mo = Number(m.slice(5)) - 1 + by, d = new Date(Date.UTC(y, mo, 1));
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    }
    function monthLen(m: string): number { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5)); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }

    /* the 31 slots of a month (one per day; a slot past the month's length is outside it) */
    function grid(m: string, masks: Record<string, number>): HTMLElement {
        const box = el('div', 'lm-legend-grid'), len = monthLen(m);
        box.setAttribute('role', 'list');
        for (let d = 1; d <= 31; d++) {
            const mask = d <= len ? masks[String(d).padStart(2, '0')] || 0 : 0;
            let trials = 0, troph = 0;
            for (let s = 1; s <= 5; s++) if (mask & (1 << (s - 1))) { trials++; troph += s; }
            const c = el('div', 'lm-legend-day' + (d > len ? ' lm-legend-out' : mask === 31 ? ' lm-legend-full' : ''));
            c.setAttribute('role', 'listitem');
            c.setAttribute('aria-label', d > len ? T('legacy.dayOutside', [d]) : T('legacy.dayLabel', [d, trials, troph]));
            c.appendChild(el('b', '', String(d)));
            const pips = el('span', 'lm-legend-pips');
            pips.setAttribute('aria-hidden', 'true');
            for (let s = 1; s <= 5; s++) pips.appendChild(el('i', mask & (1 << (s - 1)) ? 'on' : ''));
            c.appendChild(pips);
            box.appendChild(c);
        }
        return box;
    }
    function button(text: string, onClick: () => void): HTMLButtonElement {
        const t = theme(), b = el('button', 'btn lm-lg-btn', text);
        b.type = 'button';
        if (t) { b.style.background = t.b1; b.style.color = t.btc; }
        b.addEventListener('click', onClick);
        return b;
    }
    function note(text: string): HTMLElement { const t = theme(), n = el('div', 'lm-legend-note', text); if (t) n.style.color = t.tc2; return n; }

    /* the collection: the service's (opted in) or this device's ledger (the current month only) */
    function renderCollection(g: number, host: HTMLElement): void {
        host.textContent = '';
        host.appendChild(el('div', 'lm-legend-h', T('legacy.collection')));
        const st = sync.status();
        if (st.service && st.consent) {
            const bar = el('div', 'lm-legend-bar');
            bar.appendChild(button('‹', function () { month = shiftMonth(month, -1); renderCollection(viewGen, host); }));
            const lbl = el('span', '', month);
            lbl.setAttribute('aria-live', 'polite');
            bar.appendChild(lbl);
            bar.appendChild(button('›', function () { month = shiftMonth(month, 1); renderCollection(viewGen, host); }));
            (bar.firstChild as HTMLElement).setAttribute('aria-label', T('legacy.prevMonth'));
            (bar.lastChild as HTMLElement).setAttribute('aria-label', T('legacy.nextMonth'));
            host.appendChild(bar);
            const wait = note(T('legacy.loading'));
            host.appendChild(wait);
            void env.request('GET', 'me?ns=agario&month=' + encodeURIComponent(month), null, login()).then(function (r) {
                if (!live(g)) return;
                wait.remove();
                const b = r && r.status === 200 && r.body && typeof r.body === 'object' ? r.body as LmLegacyMe : null;
                const ch = b && b.challenges;
                if (!ch) { host.appendChild(note(T('legacy.failed'))); return; }
                const masks: Record<string, number> = {};
                for (const s of ch.collection) if (s && s.inMonth) masks[String(s.day).padStart(2, '0')] = s.mask;
                host.appendChild(grid(month, masks));
                host.appendChild(note(T('legacy.totals', [fmtNum(ch.month.trophies), ch.month.days, ch.month.trials])));
                host.appendChild(note(T('legacy.streaks', [ch.streaks.complete.current, ch.streaks.complete.best])));
                host.appendChild(note(T('legacy.allTime', [fmtNum(ch.all.trophies), ch.all.days])));
            });
            return;
        }
        const G = W.LMLiveGame, D = G && G.daily;
        if (!D) { host.appendChild(note(T('legacy.noLedger'))); return; }
        const wait = note(T('legacy.loading'));
        host.appendChild(wait);
        D.summary().then(function (s) {
            if (!live(g)) return;
            wait.remove();
            const masks: Record<string, number> = {};
            let complete = 0;
            for (const k of Object.keys(s.monthDays)) {
                let m = 0;
                for (const slot of s.monthDays[k] || []) if (slot >= 1 && slot <= 5) m |= 1 << (slot - 1);
                masks[k] = m;
                if (m === 31) complete++;
            }
            const m = s.year + '-' + s.date.slice(0, 2);
            host.appendChild(el('div', 'lm-legend-bar', m));
            host.appendChild(grid(m, masks));
            host.appendChild(note(T('legacy.totals', [fmtNum(s.month.trophies), complete, s.month.awards])));
            host.appendChild(note(T('legacy.localOnly')));
        }, function () { if (live(g)) { wait.remove(); host.appendChild(note(T('legacy.noLedger'))); } });
    }

    function select(label: string, value: string, options: Array<[string, string]>, onChange: (v: string) => void): HTMLElement {
        const wrap = el('label', 'lm-legend-bar');
        wrap.appendChild(el('span', '', label));
        const s = el('select', '');
        for (const [v, text] of options) { const o = el('option', '', text); o.value = v; if (v === value) o.selected = true; s.appendChild(o); }
        s.addEventListener('change', function () { onChange(s.value); });
        wrap.appendChild(s);
        return wrap;
    }
    function renderRankings(g: number, host: HTMLElement): void {
        host.textContent = '';
        host.appendChild(el('div', 'lm-legend-h', T('legacy.rankings')));
        if (!sync.status().service) { host.appendChild(note(T('legacy.unavailable'))); return; }
        const bar = el('div', 'lm-legend-bar');
        const again = function (): void { offset = 0; renderRankings(viewGen, host); };
        bar.appendChild(select(T('legacy.metric'), metric, [['trophies', T('legacy.mTrophies')], ['days', T('legacy.mDays')], ['peak', T('legacy.mPeak')], ['life', T('legacy.mLife')]], function (v) { metric = v; again(); }));
        bar.appendChild(select(T('legacy.period'), period, [['month', T('legacy.pMonth')], ['year', T('legacy.pYear')], ['all', T('legacy.pAll')]], function (v) { period = v; again(); }));
        if (metric === 'peak' || metric === 'life') bar.appendChild(select(T('legacy.mode'), mode, [['ffa', T('legacy.modeFfa')], ['teams', T('legacy.modeTeams')], ['exp', T('legacy.modeExp')], ['party', T('legacy.modeParty')], ['br', T('legacy.modeBr')], ['el', T('legacy.modeEl')]], function (v) { mode = v; again(); }));
        host.appendChild(bar);
        const list = el('div', '');
        list.setAttribute('role', 'list');
        list.appendChild(note(T('legacy.loading')));
        host.appendChild(list);
        const ns = (metric === 'peak' || metric === 'life') && mode === 'el' ? 'el' : 'agario';
        const q = 'rankings?ns=' + ns + '&metric=' + metric + '&period=' + period + '&mode=' + mode + '&offset=' + offset + '&limit=' + PAGE;
        void env.request('GET', q, null, login()).then(function (r) {
            if (!live(g)) return;
            list.textContent = '';
            const b = r && r.status === 200 && r.body && typeof r.body === 'object' ? r.body as LmLegacyRanking : null;
            if (!b || !Array.isArray(b.rows)) { list.appendChild(note(T('legacy.failed'))); list.appendChild(button(T('retry'), again)); return; }
            const t = theme();
            if (!b.rows.length) list.appendChild(note(T('legacy.none')));
            for (const row of b.rows) {
                const line = el('div', 'lm-lg-row');
                line.setAttribute('role', 'listitem');
                line.appendChild(el('div', 'lm-lg-rank', '#' + row.rank));
                const name = el('bdi', 'lm-lg-name', String(row.nick || ''));
                name.setAttribute('dir', 'auto');
                if (t) name.style.color = t.tc;
                line.appendChild(name);
                line.appendChild(el('div', 'lm-lg-score', fmtValue(metric, Number(row.value) || 0)));
                list.appendChild(line);
            }
            const own = b.own;
            if (own && own.rank !== null && own.rank !== undefined) {
                const line = el('div', 'lm-lg-row lm-lg-self');
                line.setAttribute('role', 'listitem');
                line.appendChild(el('div', 'lm-lg-rank', '#' + own.rank));
                line.appendChild(el('bdi', 'lm-lg-name', T('legacy.you')));
                line.appendChild(el('div', 'lm-lg-score', fmtValue(metric, Number(own.value) || 0)));
                list.appendChild(line);
            } else if (own) list.appendChild(note(T('legacy.youPrivate')));
            const pager = el('div', 'lm-legend-bar');
            if (offset > 0) pager.appendChild(button(T('legacy.prev'), function () { offset = Math.max(0, offset - PAGE); renderRankings(viewGen, host); }));
            if (offset + PAGE < Math.min(Number(b.total) || 0, 1000)) pager.appendChild(button(T('legacy.next'), function () { offset += PAGE; renderRankings(viewGen, host); }));
            list.appendChild(pager);
            list.appendChild(note(T('legacy.reported') + ' ' + T('legacy.updated', [new Date(Number(b.updated) || 0).toUTCString()])));
        });
    }

    function renderSettings(g: number, host: HTMLElement): void {
        host.textContent = '';
        host.appendChild(el('div', 'lm-legend-h', T('legacy.settings')));
        const st = sync.status();
        if (!st.service) { host.appendChild(note(T('legacy.unavailableSync'))); return; }
        if (!login()) { host.appendChild(note(T('legacy.loginNeeded'))); return; }
        const row = el('label', 'lm-legend-bar'), box = el('input', '');
        box.type = 'checkbox';
        box.checked = st.consent;
        box.addEventListener('change', function () { sync.setConsent(box.checked); renderAll(); });
        row.appendChild(box);
        row.appendChild(el('span', '', T('legacy.syncOpt')));
        host.appendChild(row);
        if (st.consent) host.appendChild(note(T('legacy.syncState.' + (st.state === 'syncing' || st.state === 'retry' || st.state === 'refused' ? st.state : 'idle'), [st.queued])));
        const pub = el('div', 'lm-legend-bar'), pbox = el('input', ''), nick = el('input', '');
        pbox.type = 'checkbox';
        nick.type = 'text';
        nick.maxLength = 24;
        nick.setAttribute('aria-label', T('legacy.nick'));
        nick.placeholder = T('legacy.nick');
        const plabel = el('label', '');
        plabel.appendChild(pbox);
        plabel.appendChild(el('span', '', ' ' + T('legacy.publicOpt')));
        pub.appendChild(plabel);
        pub.appendChild(nick);
        const msg = note('');
        msg.setAttribute('role', 'status');
        pub.appendChild(button(T('legacy.save'), function () {
            void env.request('POST', 'profile', JSON.stringify({ public: pbox.checked, nick: nick.value }), login()).then(function (r) {
                if (live(g)) msg.textContent = r && r.status === 200 ? T('legacy.saved') : T('legacy.failed');
            });
        }));
        host.appendChild(pub);
        host.appendChild(msg);
        void env.request('GET', 'me?ns=agario', null, login()).then(function (r) {
            const b = r && r.status === 200 ? r.body as LmLegacyMe | null : null;
            if (!live(g) || !b || !b.profile) return;
            pbox.checked = !!b.profile.public;
            nick.value = String(b.profile.nick || '');
        });
        const tools = el('div', 'lm-legend-bar');
        tools.appendChild(button(T('legacy.export'), function () {
            void env.request('GET', 'export', null, login()).then(function (r) {
                if (!live(g) || !r || r.status !== 200) { if (live(g)) msg.textContent = T('legacy.failed'); return; }
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(r.body, null, 1)], { type: 'application/json' }));
                a.download = 'legend-legacy-export.json';
                a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
            });
        }));
        tools.appendChild(button(T('legacy.delete'), function () {
            if (!W.confirm(T('legacy.deleteConfirm'))) return;
            void env.request('POST', 'delete', '{}', login()).then(function (r) { if (live(g)) msg.textContent = r && r.status === 200 ? T('legacy.deleted') : T('legacy.failed'); });
        }));
        host.appendChild(tools);
    }

    let parts: { col: HTMLElement; rank: HTMLElement; set: HTMLElement } | null = null;
    function renderAll(): void {
        if (!viewArea || !parts) return;
        const g = ++viewGen;
        renderCollection(g, parts.col);
        renderRankings(g, parts.rank);
        renderSettings(g, parts.set);
    }
    /* the Legend tab into the Leagues window's own area (leagues-modal.js); any failure stays in it */
    function open(area: HTMLElement): void {
        css();
        viewArea = area;
        if (!month) month = curMonth();
        area.textContent = '';
        const t = theme();
        const banner = el('div', 'lm-lg-banner');
        banner.style.background = 'linear-gradient(135deg, #b8860b 0%, #6d4c41 100%)';
        const main = el('div', 'lm-lg-banner-main'), icon = el('div', 'lm-lg-banner-icon', '🏛️'), txt = el('div', '');
        icon.setAttribute('aria-hidden', 'true');
        txt.style.minWidth = '0';
        txt.appendChild(el('div', 'lm-lg-banner-title', T('legacy.title')));
        const sub = el('div', '', T('legacy.subtitle'));
        sub.style.cssText = 'font-size:12px;opacity:.9;margin-top:2px;';
        txt.appendChild(sub);
        main.appendChild(icon);
        main.appendChild(txt);
        banner.appendChild(main);
        area.appendChild(banner);
        parts = { col: el('div', 'lm-legend-sec'), rank: el('div', 'lm-legend-sec'), set: el('div', 'lm-legend-sec') };
        area.appendChild(parts.col);
        area.appendChild(parts.rank);
        area.appendChild(parts.set);
        if (t) area.style.color = t.tc;
        renderAll();
        /* an open tab brings this account's career up to date (a timer: nothing waits for it) */
        if (sync.status().consent) sync.soon(SYNC_DELAY_MS);
    }
    /* the window closed or another tab opened: late answers are dropped */
    function close(): void { viewGen++; viewArea = null; parts = null; }

    W.LMLegendLegacy = Object.freeze({
        lives: sync.lives, open, close, status: sync.status,
        core: Object.freeze({ make, hash, nsOf, lifeOf, awardOf, readQueue, SERVICE, QUEUE_MAX, LIVES_PER_BATCH, SYNC_DELAY_MS, RETRY_MS, RETRIES })
    });
})();
