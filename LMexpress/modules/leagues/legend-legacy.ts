/* Legend Legacy, the client (#259; owner decisions 2026-12-15): the career sync and the Legend tab of the Leagues window.
 *
 * Loaded on demand only (window._lmLoader.load 'legendLegacy'): by the Leagues window when its Legend tab opens
 * (leagues-modal.js), by analytics.js after a stored life, and by leagues-modal.js for the privacy page's data
 * links (play.html#legend-export, #legend-delete). It never runs in the frame loop and nothing of the game waits
 * for it (LM-R01).
 *
 * The one career owner is the career service (server/lm-server/career.ts) behind https://api.legendmod.ml/career/v1/
 * (the host's account gate, career-gate.php, passes only the verified account on). With SERVICE empty (the switch to
 * turn the cloud career off again) nothing is sent and the tab says the ranking is not available.
 *
 * Participation (owner 2026-12-15, Decided, reversible: set legendRanking's default to false in map-settings.ts):
 * on by default. A player logged in to Legend Mod (Google or Facebook) has the records sync and is ranked under the
 * game nick; the one control is the setting "Show me in the Legend ranking" (legendRanking, Settings). Off: nothing
 * more is sent from this device, pending work is dropped at once and the profile is unpublished; on again: a new
 * enrolment (only awards committed from then on). Export and delete are reached from the privacy page.
 *
 * Sync (per login on this device; lmLegacyConsent keeps when each login was enrolled, its re-enrolment time and its
 * deletion fence):
 * - lives: the records analytics.js committed (never a second recorder), handed over with the login that was
 *   current when they were stored (a later login never takes them, LL-R04), as compact tuples
 *   [id 'L<t>-<slot>', t, ms, peak, mode, kind]; kind multibox for a unit's life, assisted when autoplay ran during
 *   it, else manual. Practice and Replay lives are never recorded. Agar.io modes (namespace agario) and Expanding
 *   Land (el) only.
 * - awards: the committed awards of the account's ledger (LMLiveGame.daily.history, page by page, never a second
 *   award engine). LL-R02: what was sent is remembered by its award id (the acknowledged ids, ACKED_MAX a scope),
 *   never by an id order: an award committed later for a lower slot or an older day is still sent. LL-R34: a pass
 *   walks the whole ledger, at most AWARD_PASS_PAGES page reads a sync (the newest page first), its cursor kept in
 *   the queue record so a reload goes on where it stopped; it moves past a page only after the server acknowledged
 *   that page's batch; every page load walks it again (another device's or a cloud merge's older awards). The server
 *   counts each award once (its day mask).
 * - LL-R35: a withdrawal is the account's: the service refuses a publication or a batch after it (withdrawn) until an
 *   explicit enrolment (enrol: true, sent when the switch is turned on); a device told so turns its switch off.
 * - LL-R36: the open tab's list shows the newest read only (an older answer is dropped).
 * - one sync at a time, SYNC_DELAY_MS after a stored life or a tab open, never a burst. A batch keeps its id until it
 *   is answered (a retry or another tab never counts twice). Queue at most QUEUE_MAX lives; each request ends after
 *   TIMEOUT_MS; a failure is tried again after RETRY_MS, doubling, at most RETRIES times; 400 drops that batch,
 *   401/403/409 stop until the next trigger, 410 (the career was deleted) sets the fence.
 * - LL-R01: an epoch; switching off or deleting moves it, and every step after an await checks it (and the login)
 *   before it writes the queue or sends: a continuation of before never uploads after the switch went off.
 * - LL-R03: deleting sets this login's fence and the setting off before the request; the server keeps a tombstone
 *   and refuses every batch without enrol (410) until the player turns the switch on again, which is the only
 *   thing that sends enrol.
 * - LL-R07: the profile's visibility requests go one at a time in the order asked, so a withdrawal is sent only
 *   after a publication already on its way was answered, and the server keeps the withdrawal. A publication whose
 *   turn comes after the switch went off (or while a withdrawal of this login waits, also another tab's) is never
 *   sent. An unconfirmed withdrawal is kept (over a reload too), tried again as a failed sync is (RETRY_MS doubling,
 *   RETRIES times) and shown in the tab as waiting or failed, with Retry; 200 or 410 (no career) confirm it.
 *   Limit: a publication whose request timed out here may still reach the server later; another device's switch
 *   is that device's own choice.
 * - LL-R08: the award pass reads on (at most AWARD_PASS_PAGES pages a sync) past a page with nothing to send, in
 *   the same sync, so an older page's unacknowledged award is not left waiting for another trigger.
 * - LL-R09: the export and the list keep the login they were asked with: a late answer for another login (or
 *   session) is not saved or shown.
 * - LL-R22: the enrolment a hand-over makes covers the lives it hands over (at most ENROL_BACK_MS old).
 * - LL-R26/R27: a confirmed withdrawal ends the login's enrolment here; with the switch off, a login still enrolled
 *   is withdrawn at the module load, the tab or a stored life (also when the switch went off signed out, without
 *   this script or by a settings import); on while signed out is a new enrolment of every login known here.
 * - LL-R20: a failed queue write or an error is tried again like a failed send; each login has its own count.
 * - LL-R30: an accepted batch reads an open tab's list again.
 * - LL-R15: a life id carries a key of the life and of this page ('L<t>-<slot>-<8 hex>'), so two lives ending in the
 *   same millisecond on one slot (two tabs or devices of an account) are two lives; a retry sends the queued id.
 * Details window: the answer is checked part by part (#265 MED-LEGACY-DETAIL-FAILURE: a part that is not right is n/a,
 * a failure shows the failure line with Retry); a list that shows only the newest says how many there are (LL-R14);
 * own values asked for and missing are said so in one line (LL-R21); the month grid's label counts the partly done
 * days too and the dates are the player's own calendar dates (LL-R29).
 * Tab: one ranked list, as the other tabs' rows (rank, avatar, nick, trophy points of this month); the own row is
 * marked, or added below the page. A row opens the details window: everything the store keeps of that player
 * (GET details), next to the own values when logged in. A failure shows in the tab or the window only; closing
 * the window or switching tabs ends its requests (generations: a late answer is dropped). */
(function () {
    'use strict';
    if (window.LMLegendLegacy) return;
    const W = window;
    /* the career service, behind the account gate; '' turns the cloud career off (nothing is sent) */
    const SERVICE = 'https://api.legendmod.ml/career/v1/';
    const KEY_CONSENT = 'lmLegacyConsent', KEY_QUEUE = 'lmLegacyQueue';
    const QUEUE_MAX = 200, LIVES_PER_BATCH = 50, SYNC_DELAY_MS = 5000, TIMEOUT_MS = 15000, RETRY_MS = 30000, RETRIES = 4;
    /* ACKED_MAX: the server's kept detailed awards (career.ts AWARDS_KEPT), so a new pass never sends one twice (LL-R34) */
    const AWARD_PAGE = 50, AWARD_PASS_PAGES = 3, ACKED_MAX = 2000, MAX_PEAK = 1000000, MAX_LIFE_MS = 6 * 3600000;
    const AGARIO_MODES = ['ffa', 'teams', 'exp', 'party', 'br'];
    const DAY_MS = 86400000, ENROL_BACK_MS = 60000;

    type LifeTuple = [string, number, number, number, string, string];
    type AwardTuple = [number, string, number, number, number];
    interface QItem { u: string; ns: string; l: LifeTuple }
    interface Pending { u: string; ns: string; batch: string; lives: LifeTuple[]; awards: AwardTuple[]; ids: string[]; scope: string; enrol: boolean }
    /* pass: the award pass's cursor per login and scope (LL-R34: kept over a reload; absent: the pass starts at the newest page) */
    interface Queue { v: 1; items: QItem[]; pending: Pending | null; acked: Record<string, string[]>; pass: Record<string, string> }
    /* hide: a withdrawal (public: false) of this login not confirmed yet (LL-R07; kept over a reload, cleared by 200 or 410) */
    interface Enrol { v: 1; users: Record<string, number>; fresh: Record<string, number>; deleted: Record<string, number>; enrol: Record<string, number>; hide: Record<string, number> }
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
    /* LL-R15: this page's own key (random per page load): a life id is 'L<t>-<slot>-<8 hex>' of its values and this
     * key, so two lives that end in the same millisecond on the same slot (two tabs, two devices of one account) are
     * two lives; the id is made once, when the life is queued, and a retry sends the queued tuple, so it never changes */
    const PAGE_KEY = (function (): string {
        let r = '';
        try { const b = new Uint8Array(8); crypto.getRandomValues(b); for (let i = 0; i < b.length; i++) r += ((b[i] || 0) + 256).toString(16).slice(1); } catch (e) { r = Math.random().toString(16).slice(2); }
        return r;
    })();
    /* one committed analytics record as a career life; null when it is not one (range, mode, before the enrolment) */
    function lifeOf(g: LmLegacyGame, since: number, now: number): { ns: string; l: LifeTuple } | null {
        if (!g || g.src !== 'lm') return null;
        const ns = nsOf(g.mk), t = Math.floor(+g.t), ms = Math.round(+g.ms), peak = Math.round(+g.peak), slot = Math.floor(+(g.slot || 0));
        if (!ns || !(t >= since) || t > now + 60000 || !(ms >= 0 && ms <= MAX_LIFE_MS) || !(peak >= 0 && peak <= MAX_PEAK)) return null;
        const kind = slot >= 2 && slot <= 54 ? 'multibox' : g.ap === 1 ? 'assisted' : 'manual', s = slot >= 2 && slot <= 54 ? slot : 1;
        const key = ('0000000' + hash([PAGE_KEY, t, s, ms, peak, String(g.mk), kind].join('|')).slice(1)).slice(-8);
        return { ns, l: ['L' + t + '-' + s + '-' + key, t, ms, peak, String(g.mk), kind] };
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
    const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
    function numMap(v: unknown): Record<string, number> {
        const out: Record<string, number> = {};
        if (isRec(v)) for (const k of Object.keys(v).slice(0, 16)) { const x = v[k]; if (typeof x === 'number' && x > 0) out[k] = x; }
        return out;
    }
    function readQueue(raw: unknown): Queue {
        const q: Queue = { v: 1, items: [], pending: null, acked: {}, pass: {} };
        if (!isRec(raw) || raw['v'] !== 1) return q;
        if (Array.isArray(raw['items'])) for (const it of raw['items'] as unknown[]) {
            const x = it as QItem;
            if (x && typeof x.u === 'string' && (x.ns === 'agario' || x.ns === 'el') && Array.isArray(x.l) && x.l.length === 6 && typeof x.l[0] === 'string') q.items.push({ u: x.u, ns: x.ns, l: x.l });
        }
        q.items = q.items.slice(-QUEUE_MAX);
        const p = raw['pending'] as Pending | null;
        if (p && typeof p.u === 'string' && typeof p.batch === 'string' && Array.isArray(p.lives) && Array.isArray(p.awards))
            q.pending = { u: p.u, ns: p.ns === 'el' ? 'el' : 'agario', batch: p.batch, lives: p.lives, awards: p.awards, ids: Array.isArray(p.ids) ? p.ids.filter(i => typeof i === 'string').slice(0, 60) : [], scope: typeof p.scope === 'string' ? p.scope : '', enrol: p.enrol === true };
        const acked = raw['acked'];
        if (isRec(acked)) for (const k of Object.keys(acked).slice(0, 16)) { const v = acked[k]; if (Array.isArray(v)) q.acked[k] = v.filter(i => typeof i === 'string').slice(-ACKED_MAX) as string[]; }
        const pass = raw['pass'];
        if (isRec(pass)) for (const k of Object.keys(pass).slice(0, 16)) { const v = pass[k]; if (typeof v === 'string' && v) q.pass[k] = v; }
        return q;
    }
    function readEnrol(raw: unknown): Enrol {
        const r = isRec(raw) && raw['v'] === 1 ? raw : {};
        return { v: 1, users: numMap(r['users']), fresh: numMap(r['fresh']), deleted: numMap(r['deleted']), enrol: numMap(r['enrol']), hide: numMap(r['hide']) };
    }
    function retryable(r: Answer): boolean { return !r || r.status === 0 || r.status === 408 || r.status === 429 || r.status >= 500; }

    /* the details window's values of one player (GET details); a value never recorded or hidden is null (n/a) */
    type Summary = Record<string, number | string | null>;
    function summaryOf(d: LmLegacyDetails | null): Summary {
        const s: Summary = {
            since: null, last: null, game: null, mode: null, rank: null, trMonth: null, trYear: null, trAll: null, dMonth: null, dYear: null, dAll: null,
            trials: null, streak: null, streakBest: null, active: null, activeBest: null, months: null, fullMonths: null,
            games: null, gamesMonth: null, play: null, peak: null, peakMonth: null, longest: null, titles: null
        };
        if (!d) return s;
        s['since'] = typeof d.firstSeen === 'number' ? d.firstSeen : null;
        s['last'] = typeof d.lastActive === 'number' ? d.lastActive : null;
        s['rank'] = typeof d.rank === 'number' ? d.rank : null;
        const c = d.challenges;
        if (c) {
            s['trMonth'] = c.month.trophies; s['trYear'] = c.year.trophies; s['trAll'] = c.all.trophies;
            s['dMonth'] = c.month.days; s['dYear'] = c.year.days; s['dAll'] = c.all.days; s['trials'] = c.all.trials;
            s['streak'] = c.streaks.complete.current; s['streakBest'] = c.streaks.complete.best;
            s['active'] = c.streaks.active.current; s['activeBest'] = c.streaks.active.best;
            /* LL-R14: the whole career's counts (the server's; months holds the newest only), else what is there */
            s['months'] = typeof c.monthsAll === 'number' ? c.monthsAll : c.months.length;
            s['fullMonths'] = typeof c.fullMonths === 'number' ? c.fullMonths : c.months.filter(m => m.masks.slice(0, m.len).every(x => x === 31)).length;
        }
        const recs = d.records;
        if (recs && recs.length) {
            const all = recs.filter(r => r.period === 'all'), month = recs.filter(r => r.period === 'month');
            const sum = (rows: readonly LmLegacyRecordRow[], f: (r: LmLegacyRecordRow) => number): number => rows.reduce((n, r) => n + f(r), 0);
            const max = (rows: readonly LmLegacyRecordRow[], f: (r: LmLegacyRecordRow) => number): number | null => rows.length ? rows.reduce((n, r) => Math.max(n, f(r)), 0) : null;
            s['games'] = sum(all, r => r.lives); s['gamesMonth'] = month.length ? sum(month, r => r.lives) : null;
            /* LL-R12: play time is the own player's time (his lives follow one another); a Multibox unit's lives run
             * beside it, so they are not added to it */
            s['play'] = sum(all.filter(r => r.kind !== 'multibox'), r => r.msTotal); s['peak'] = max(all, r => r.peak); s['peakMonth'] = max(month, r => r.peak); s['longest'] = max(all, r => r.longest);
            /* the most played game and mode (all time, every kind) */
            const by = new Map<string, number>(), byNs = new Map<string, number>();
            for (const r of all) { by.set(r.mode, (by.get(r.mode) || 0) + r.lives); byNs.set(r.ns, (byNs.get(r.ns) || 0) + r.lives); }
            const top = (m: Map<string, number>): string | null => { let k: string | null = null, n = 0; m.forEach((v, key) => { if (v > n) { n = v; k = key; } }); return k; };
            s['mode'] = top(by); s['game'] = top(byNs);
        }
        if (d.titles) s['titles'] = typeof d.titlesAll === 'number' ? d.titlesAll : d.titles.length;
        return s;
    }
    /* #265 MED-LEGACY-DETAIL-FAILURE: the details answer as the window uses it, checked part by part at the boundary
     * (another server version, a broken answer): a section that is not what it should be is null (shown n/a, never
     * 0), a bad row of a list is left out, a time that is not a real date is null; null when it is no answer at all */
    const num = (v: unknown, min = 0): number | null => typeof v === 'number' && isFinite(v) && v >= min ? v : null;
    const when = (v: unknown): number | null => { const t = num(v, 1); return t !== null && t <= 8.64e15 ? t : null; };
    const str = (v: unknown, re?: RegExp): string | null => typeof v === 'string' && (!re || re.test(v)) ? v : null;
    function cleanDc(v: unknown): LmLegacyDc | null {
        if (!isRec(v)) return null;
        const trophies = num(v['trophies']), trials = num(v['trials']), days = num(v['days']);
        return trophies === null || trials === null || days === null ? null : { trophies, trials, days };
    }
    function cleanStreak(v: unknown): LmLegacyStreak | null {
        if (!isRec(v)) return null;
        const current = num(v['current']), best = num(v['best']);
        return current === null || best === null ? null : { current, best };
    }
    function cleanList<T>(v: unknown, f: (x: Record<string, unknown>) => T | null): T[] | null {
        if (!Array.isArray(v)) return null;
        const out: T[] = [];
        for (const x of v as unknown[]) { const c = isRec(x) ? f(x) : null; if (c) out.push(c); }
        return out;
    }
    function cleanPlace(x: Record<string, unknown>): LmLegacyTitle | null {
        const season = str(x['season'], /^[my]\d{4}(-\d\d)?$/), category = str(x['category']), rank = num(x['rank'], 1), value = num(x['value']), title = typeof x['title'] === 'string' ? x['title'] : '';
        return season === null || category === null || rank === null || value === null ? null : { season, category, title, rank, value };
    }
    function cleanDetails(v: unknown): LmLegacyDetails | null {
        if (!isRec(v)) return null;
        let challenges: LmLegacyDetails['challenges'] = null;
        const c = v['challenges'], st = isRec(c) ? c['streaks'] : null;
        if (isRec(c) && isRec(st)) {
            const month = cleanDc(c['month']), year = cleanDc(c['year']), all = cleanDc(c['all']);
            const complete = cleanStreak(st['complete']), active = cleanStreak(st['active']);
            const months = cleanList(c['months'], (m): LmLegacyMonth | null => {
                const key = str(m['month'], /^\d{4}-(0[1-9]|1[0-2])$/), len = num(m['len'], 28), total = cleanDc(m['total']);
                if (key === null || len === null || len > 31 || !total || !Array.isArray(m['masks'])) return null;
                return { month: key, len, total, masks: (m['masks'] as unknown[]).slice(0, 31).map(x => (num(x) || 0) & 31) };
            });
            if (month && year && all && complete && active && months) {
                const monthsAll = num(c['monthsAll']), fullMonths = num(c['fullMonths']);
                challenges = { month, year, all, streaks: { complete, active }, months, ...(monthsAll !== null ? { monthsAll } : {}), ...(fullMonths !== null ? { fullMonths } : {}) };
            }
        }
        const records = cleanList(v['records'], (r): LmLegacyRecordRow | null => {
            const ns = str(r['ns']), period = str(r['period'], /^(month|year|all)$/), mode = str(r['mode']), kind = str(r['kind']);
            const lives = num(r['lives']), msTotal = num(r['msTotal']), peak = num(r['peak']), longest = num(r['longest']);
            return ns === null || period === null || mode === null || kind === null || lives === null || msTotal === null || peak === null || longest === null ? null : { ns, period, mode, kind, lives, msTotal, peak, longest };
        });
        const namespaces = cleanList(v['namespaces'], (n) => {
            const ns = str(n['ns']), since = num(n['since']), lives = num(n['lives']), awards = num(n['awards']);
            return ns === null || since === null || lives === null || awards === null ? null : { ns, since, lives, awards };
        }) || [];
        return {
            id: str(v['id']), nick: str(v['nick']), access: str(v['access']) || '', hidden: Array.isArray(v['hidden']) ? (v['hidden'] as unknown[]).filter((x): x is string => typeof x === 'string') : [],
            firstSeen: when(v['firstSeen']), lastActive: when(v['lastActive']), month: str(v['month']) || '', namespaces,
            challenges, records, titles: cleanList(v['titles'], cleanPlace), results: cleanList(v['results'], cleanPlace), rank: num(v['rank'], 1),
            resultsAll: num(v['resultsAll']), titlesAll: num(v['titlesAll'])
        };
    }

    /* ---------------------------------------------------------------- the sync, made over an environment (the tests give a fake one) */
    function make(env: LmLegacyEnv) {
        let busy = false, again = false, failures = 0, timer: ReturnType<typeof setTimeout> | null = null, due = 0;
        let state = 'off', lastOk = 0, epoch = 0, failUser = '';
        /* LL-R34: the logins and scopes whose award pass reached the ledger's end on this page, and per batch the pass
         * cursor its acknowledgement moves to (null: the pass then reaches the end). LL-R37: with the ledger's epoch then
         * (LmDailyApi.epoch: it moves with every award committed or merged in on this page); a later epoch walks the
         * ledger again, so an older award merged in after the pass is sent without a reload */
        const passed = new Map<string, number>();
        const passAfter = new Map<string, string | null>();
        /* LL-R39: the ledger's epoch when the running pass started on this page (-1: resumed from an earlier page's
         * cursor, its start unknown). The pass's end certifies only that epoch: an award committed or merged in behind
         * the cursor during the pass (also while its last batch waits for the answer) leaves it uncovered, and one
         * more bounded pass walks the ledger again */
        const passStart = new Map<string, number>();
        /* the nick published per login on this page */
        const published = new Map<string, string>();
        const enrolment = (): Enrol => readEnrol(env.read(KEY_CONSENT));
        /* when this login was enrolled (0: not sending); create enrols it (on by default), at `at` (LL-R22: the first
         * lives handed over) or now. A login that withdrew before (its fresh mark, LL-R26) starts its awards there too:
         * on again is a new enrolment */
        function since(login: LmLegacyLogin | null, create: boolean, at?: number): number {
            if (!env.service || !login || !env.enabled()) return 0;
            const e = enrolment(), u = hash(login.user);
            if (e.deleted[u]) return 0;
            if (!e.users[u] && create) {
                const t = at !== undefined && at > 0 ? at : env.now();
                e.users[u] = t;
                if (e.fresh[u]) e.fresh[u] = t;
                if (!env.write(KEY_CONSENT, e)) return 0;
            }
            return e.users[u] || 0;
        }
        function stopTimer(): void { if (timer !== null) env.clear(timer); timer = null; }
        /* everything waiting of one login (or every login) is dropped */
        function dropQueued(u: string | null): void {
            const q = readQueue(env.read(KEY_QUEUE));
            q.items = u ? q.items.filter(x => x.u !== u) : [];
            if (q.pending && (!u || q.pending.u === u)) q.pending = null;
            env.write(KEY_QUEUE, q);
        }
        /* LL-R07: the visibility requests, one at a time in the order asked */
        let vis: Promise<unknown> = Promise.resolve(), hideState = '', hideTries = 0, hideTimer: ReturnType<typeof setTimeout> | null = null;
        function visibly<R>(fn: () => Promise<R>): Promise<R> {
            const p = vis.then(fn, fn);
            vis = p.then(function () { return null; }, function () { return null; });
            return p;
        }
        function stopHide(): void { if (hideTimer !== null) env.clear(hideTimer); hideTimer = null; }
        /* the withdrawal of this login's profile (public: false), kept until the server confirmed it */
        function withdraw(login: LmLegacyLogin, retry: boolean): void {
            const u = hash(login.user), ep = epoch, e = enrolment();
            if (!e.hide[u]) { e.hide[u] = env.now(); env.write(KEY_CONSENT, e); }
            if (!retry) hideTries = 0;
            stopHide();
            hideState = 'pending';
            void visibly(async function () {
                /* turned on again, deleted or another login meanwhile: this withdrawal is not this page's to send now */
                if (ep !== epoch || env.enabled() || !same(login, env.login())) return;
                const r = await env.request('POST', 'profile', JSON.stringify({ public: false }), login);
                if (ep !== epoch) return;
                if (r && (r.status === 200 || r.status === 410)) {
                    /* hidden: this login is no longer enrolled here (LL-R27: nothing more to withdraw); on again is a
                     * new enrolment whose awards start then (the fresh mark, LL-R26) */
                    const x = enrolment();
                    delete x.hide[u];
                    delete x.users[u];
                    x.fresh[u] = env.now();
                    env.write(KEY_CONSENT, x);
                    hideState = ''; hideTries = 0;
                    return;
                }
                hideTries++;
                if (retryable(r) && hideTries <= RETRIES) hideTimer = env.timer(function () { hideTimer = null; withdraw(login, true); }, RETRY_MS * Math.pow(2, hideTries - 1));
                else hideState = 'failed';
            });
        }
        /* with the switch off, the current login's profile is withdrawn when it was left unconfirmed (a reload, a
         * failure: the tab, Retry) or never sent (LL-R27: the switch went off while signed out, on a page whose
         * script did not load, or by a settings import): the module load, the tab and a stored life send it */
        function resume(): void {
            const login = env.login();
            if (!login || !env.service || env.enabled() || hideState === 'pending') return;
            const e = enrolment(), u = hash(login.user);
            if (e.hide[u] || (e.users[u] && !e.deleted[u])) withdraw(login, false);
        }
        /* the setting changed (Settings > "Show me in the Legend ranking"); false when the record could not be written */
        function setEnabled(on: boolean): boolean {
            epoch++;
            stopTimer();
            stopHide();
            const login = env.login();
            if (!on) {
                dropQueued(null);
                state = 'off';
                published.clear();
                if (login && env.service) withdraw(login, false);
                return true;
            }
            hideState = '';
            if (!env.service) return true;
            if (!login) {
                /* LL-R26: on while signed out is a new enrolment of every login known here (not a deleted one: its
                 * fence stays until it turns the switch on itself): enrolled again, with its awards from then on, at
                 * its next sync; a withdrawal of before is not sent any more */
                const x = enrolment(), now = env.now();
                let changed = false;
                for (const k of Object.keys(x.users).concat(Object.keys(x.hide), Object.keys(x.fresh))) {
                    if (x.deleted[k]) continue;
                    /* LL-R35: an explicit enrolment, which ends the account's withdrawal at the service (enrol: true) */
                    delete x.users[k]; delete x.hide[k]; x.fresh[k] = now; x.enrol[k] = now; changed = true;
                }
                return changed ? env.write(KEY_CONSENT, x) : true;
            }
            const e = enrolment(), u = hash(login.user), t = env.now();
            delete e.deleted[u];
            delete e.hide[u];
            e.fresh[u] = t;
            e.enrol[u] = t;
            if (!e.users[u]) e.users[u] = t;
            const ok = env.write(KEY_CONSENT, e);
            if (ok) soon(SYNC_DELAY_MS);
            return ok;
        }
        /* the career of this login was deleted (here or, 410, elsewhere): the fence, nothing waits, the switch goes off */
        function fence(login: LmLegacyLogin): boolean {
            epoch++;
            stopTimer();
            const e = enrolment(), u = hash(login.user);
            e.deleted[u] = env.now();
            delete e.enrol[u];
            const ok = env.write(KEY_CONSENT, e);
            dropQueued(u);
            published.delete(u);
            state = 'off';
            env.disable();
            return ok;
        }
        /* LL-R35: the account withdrew from the ranking (here before, or on another device): the service keeps it and
         * answers a publication or a batch with withdrawn. This device follows: its enrolment ends here, nothing of it
         * waits and the switch goes off (as for a delete, fence); only turning it on again is an enrolment (enrol: true) */
        function withdrawnAnswer(r: Answer): boolean { return !!r && r.status === 409 && isRec(r.body) && r.body['withdrawn'] === true; }
        function withdrawnElsewhere(login: LmLegacyLogin): void {
            epoch++;
            stopTimer();
            const e = enrolment(), u = hash(login.user);
            delete e.users[u]; delete e.enrol[u]; delete e.hide[u];
            e.fresh[u] = env.now();
            env.write(KEY_CONSENT, e);
            dropQueued(u);
            published.delete(u);
            state = 'off';
            env.disable();
        }
        function soon(ms: number): void {
            if (!env.service) return;
            const now = env.now();
            if (timer !== null && due >= now && due <= now + ms) return;
            stopTimer();
            due = now + ms;
            timer = env.timer(function () { timer = null; void sync(); }, ms);
        }
        function same(a: LmLegacyLogin | null, b: LmLegacyLogin | null): boolean {
            return !!a && !!b && a.user === b.user && a.auth === b.auth && (a.session || '') === (b.session || '');
        }
        /* analytics.js: the lives it just stored, with the login that was current then (LL-R04) */
        function lives(games: readonly LmLegacyGame[], who?: LmLegacyLogin | null): void {
            const login = env.login();
            if (who !== undefined && !same(who, login)) return;
            /* the switch off: nothing is queued; the profile of a login still enrolled here is withdrawn (LL-R27) */
            if (!env.enabled()) { resume(); return; }
            /* LL-R22: an enrolment made by this hand-over covers the lives it hands over (stored just now, at most
             * ENROL_BACK_MS before), so the first life of a default-on player is not left out; older ones stay out */
            const now = env.now();
            let at = now;
            if (games) for (const g of games) { const t = Math.floor(+(g && g.t)); if (t >= now - ENROL_BACK_MS && t < at) at = t; }
            const from = since(login, true, at);
            if (!login || !from || !games || !games.length) return;
            const u = hash(login.user), q = readQueue(env.read(KEY_QUEUE));
            let n = 0;
            for (const g of games) { const x = lifeOf(g, from, now); if (x) { q.items.push({ u, ns: x.ns, l: x.l }); n++; } }
            if (!n) return;
            q.items = q.items.slice(-QUEUE_MAX);
            if (env.write(KEY_QUEUE, q)) soon(SYNC_DELAY_MS);
        }
        /* LL-R34: the pass's cursor moves to next (kept in the queue record); null: the pass reached the ledger's end on
         * this page (the next page load walks it again) */
        /* LL-R41: false when the cursor could not be stored; the pass is then not counted as moved on this page either */
        function passTo(mk: string, next: string | null): boolean {
            const x = readQueue(env.read(KEY_QUEUE));
            cursorIn(x, mk, next);
            if (!env.write(KEY_QUEUE, x)) return false;
            cursorStored(mk, next);
            return true;
        }
        /* the cursor in a queue record (written by the caller), and what this page knows once it is stored */
        function cursorIn(x: Queue, mk: string, next: string | null): void { if (next === null) delete x.pass[mk]; else x.pass[mk] = next; }
        function cursorStored(mk: string, next: string | null): void {
            if (next === null) { passed.set(mk, passStart.has(mk) ? passStart.get(mk) as number : -1); passStart.delete(mk); }
        }
        function ledgerEpoch(): number {
            const D = env.daily();
            return D && typeof D.epoch === 'function' ? D.epoch() : 0;
        }
        /* LL-R39: the pass reached the ledger's end with no change since it started */
        function covered(mk: string): boolean { return passed.has(mk) && passed.get(mk) === ledgerEpoch(); }
        /* LL-R40: the award pass of this login's agar.io scope is not done on this page; asked after every accepted batch,
         * whatever it carried (lives only, Expanding Land lives, another tab's or a stored batch carry no award scope) */
        function passOpen(u: string): boolean {
            const D = env.daily(), scope = D ? D.scope() : '';
            return /^agario:[A-Za-z0-9_-]{1,64}$/.test(scope) && !covered(u + '|' + scope);
        }
        /* LL-R39: an award committed or merged in on this page (live-game.js, once per batch of changes): an enrolled
         * login's next sync comes after the usual delay, so a completed pass walks again without a new life or a reload.
         * A timer already set (a delay or a retry's backoff) is kept: its sync sees the change */
        function ledger(): void { if (timer === null && since(env.login(), false)) soon(SYNC_DELAY_MS); }
        /* the awards to send: not acknowledged yet, committed after a re-enrolment. LL-R34: at most AWARD_PASS_PAGES page
         * reads a sync: the newest page first (a new award goes at once), then the pass on from its cursor, kept over a
         * reload, so every page load goes on where the last one stopped (no lifetime ceiling); LL-R08: a page with nothing
         * to send moves the cursor on at once, a page with awards only once their batch is acknowledged (next). At the
         * ledger's end the pass is done for this page load; the next page load walks the ledger again for an older award
         * merged in meanwhile and sends only what was never acknowledged. LL-R37: more: the read budget ran out on pages
         * with nothing to send before the ledger's end (the caller goes on after a delay); valid: the same login and
         * epoch still, checked after every read (nothing more is read or stored for a login that changed) */
        async function awardsFor(u: string, q: Queue, valid: () => boolean): Promise<{ scope: string; awards: AwardTuple[]; ids: string[]; next: string | null | undefined; more?: boolean; failed?: boolean }> {
            const D = env.daily();
            const none = { scope: '', awards: [] as AwardTuple[], ids: [] as string[], next: undefined };
            if (!D) return none;
            const scope = D.scope();
            if (!/^agario:[A-Za-z0-9_-]{1,64}$/.test(scope)) return none;
            const mk = u + '|' + scope, acked = new Set(q.acked[mk] || []), fresh = enrolment().fresh[u] || 0;
            /* LL-R37: an award committed or merged in since the pass ended: walk again (only what was never acknowledged goes) */
            if (passed.has(mk) && !covered(mk)) passed.delete(mk);
            /* LL-R39: the epoch before the newest page is read: a new pass covers the ledger as it was then */
            const e0 = ledgerEpoch();
            const unsent = function (pg: { awards: readonly LmDailyAward[] }): { awards: AwardTuple[]; ids: string[] } {
                const awards: AwardTuple[] = [], ids: string[] = [];
                for (const a of pg.awards) {
                    if (acked.has(a.id) || (fresh && !(Number(a.at) >= fresh))) continue;
                    const t = awardOf(a);
                    if (t) { awards.push(t); ids.push(a.id); }
                }
                return { awards, ids };
            };
            const head = await D.history(null, AWARD_PAGE);
            if (head.scope !== scope || !valid()) return none;
            const h = unsent(head), cursor = passed.has(mk) ? undefined : q.pass[mk] || null;
            /* no pass on this page any more (done), or new awards above the pass: the newest page's, the cursor stays */
            if (cursor === undefined || (cursor !== null && h.awards.length)) return { scope, ...h, next: undefined };
            if (cursor === null) passStart.set(mk, e0);
            else if (!passStart.has(mk)) passStart.set(mk, -1);
            if (cursor === null && h.awards.length) return { scope, ...h, next: head.next };
            let before: string | null = cursor;
            /* LL-R41: a cursor that cannot be stored ends the slice (the same pages are not read again and again); LL-R43:
             * failed, so the caller retries it by the bounded backoff (never idle with the pass unfinished) */
            const unstored = { scope: '', awards: [] as AwardTuple[], ids: [] as string[], next: undefined, failed: true };
            if (cursor === null) { if (!passTo(mk, head.next)) return unstored; before = head.next; }
            for (let reads = 1; reads < AWARD_PASS_PAGES && before !== null; reads++) {
                const pg = await D.history(before, AWARD_PAGE);
                if (pg.scope !== scope || !valid()) return none;
                const x = unsent(pg);
                if (x.awards.length) return { scope, ...x, next: pg.next };
                if (!passTo(mk, pg.next)) return unstored;
                before = pg.next;
            }
            /* LL-R37: the budget ran out before the ledger's end: not done, only nothing to send in this slice.
             * LL-R39: or the end was reached but the ledger changed during the pass: one more pass walks it again */
            return { scope, awards: [], ids: [], next: undefined, more: before !== null || !covered(mk) };
        }
        /* out.more (LL-R37): nothing to send now, but the award pass has pages left; out.failed (LL-R43): its cursor
         * could not be stored */
        async function build(login: LmLegacyLogin, q: Queue, valid: () => boolean, out: { more: boolean; failed: boolean }): Promise<Pending | null> {
            const u = hash(login.user), mine = q.items.filter(x => x.u === u);
            const ns = mine.length ? (mine[0] as QItem).ns : 'agario';
            const lv = mine.filter(x => x.ns === ns).slice(0, LIVES_PER_BATCH).map(x => x.l);
            const aw = ns === 'agario' ? await awardsFor(u, q, valid) : null;
            out.more = !!(aw && aw.more);
            out.failed = !!(aw && aw.failed);
            if (!lv.length && !(aw && aw.awards.length)) return null;
            const enrol = !!enrolment().enrol[u], batch = batchId(env.now());
            /* the pass's next page, taken only when this batch is acknowledged (bounded: one entry per batch) */
            if (aw && aw.next !== undefined && aw.awards.length) { if (passAfter.size > 16) passAfter.clear(); passAfter.set(batch, aw.next); }
            return { u, ns, batch, lives: lv, awards: aw ? aw.awards : [], ids: aw ? aw.ids : [], scope: aw && aw.awards.length ? aw.scope : '', enrol };
        }
        /* the profile is published under the game nick once per page and nick (records first: no empty career) */
        /* LL-R42: false when the publication was sent, is still wanted and failed for a reason worth a retry (no
         * answer, 408, 429, 5xx): the caller retries it by the bounded backoff */
        async function publish(login: LmLegacyLogin, ep: number): Promise<boolean> {
            const u = hash(login.user), nick = env.nick().trim().slice(0, 24);
            if (!nick || published.get(u) === nick) return true;
            /* LL-R07: sent only in its turn, and only while still wanted (no withdrawal of this login waits, also
             * one of another tab: the shared record) */
            let asked = false;
            const r = await visibly(function (): Promise<Answer> {
                if (ep !== epoch || !same(login, env.login()) || !since(login, false) || enrolment().hide[u]) return Promise.resolve(null);
                asked = true;
                return env.request('POST', 'profile', JSON.stringify({ public: true, nick, ranked: true }), login);
            });
            if (ep !== epoch || !same(login, env.login())) return true;
            if (r && r.status === 200) published.set(u, nick);
            else if (r && r.status === 410) fence(login);
            else if (withdrawnAnswer(r)) withdrawnElsewhere(login);
            else if (asked && retryable(r)) return false;
            return true;
        }
        async function sync(): Promise<string> {
            if (busy) { again = true; return 'busy'; }
            const login = env.login();
            if (!login || !since(login, true)) { state = 'off'; return 'off'; }
            busy = true;
            const ep = epoch;
            /* LL-R01: after every await, nothing more unless the same login is still enrolled in the same epoch */
            const valid = (): boolean => ep === epoch && same(login, env.login()) && !!since(login, false);
            let end = 'idle';
            /* LL-R20: every failure is tried again by the same bounded backoff (a failed queue write and an error
             * too); another login starts its own count */
            const later = function (): string {
                failures++;
                state = 'retry';
                if (failures <= RETRIES) soon(RETRY_MS * Math.pow(2, failures - 1));
                return 'retry';
            };
            try {
                const u = hash(login.user);
                if (u !== failUser) { failUser = u; failures = 0; }
                let q = readQueue(env.read(KEY_QUEUE));
                let p = q.pending && q.pending.u === u ? q.pending : null;
                if (!p) {
                    const out = { more: false, failed: false };
                    p = await build(login, q, valid, out);
                    if (!valid()) return (end = ep === epoch ? 'moved' : 'cancelled');
                    /* nothing to send: the profile is published (not before a re-enrolment's first batch: the
                     * server still keeps the deleted career's fence until that batch). LL-R37: an award pass with pages
                     * left goes on after the delay (one bounded slice a delay, stopped by a login change, the switch
                     * or the ledger's end) */
                    if (!p) {
                        state = 'idle';
                        /* LL-R42: a publication that failed (still wanted) is tried again by the bounded backoff; LL-R43:
                         * so is a pass whose cursor could not be stored */
                        const shown = !!enrolment().enrol[u] || await publish(login, ep);
                        if ((!shown || out.failed) && valid()) return (end = later());
                        /* LL-R44: settled (published or nothing to publish, cursor stored): a later failure has its own retries */
                        if (valid()) failures = 0;
                        if (out.more && valid()) { soon(SYNC_DELAY_MS); return (end = 'more'); }
                        return (end = 'idle');
                    }
                    q = readQueue(env.read(KEY_QUEUE));
                    /* another tab stored its own batch meanwhile: that one goes first */
                    if (q.pending && q.pending.u === u) p = q.pending; else { q.pending = p; if (!env.write(KEY_QUEUE, q)) return (end = later()); }
                }
                state = 'syncing';
                const body: Record<string, unknown> = { v: 1, ns: p.ns, batch: p.batch, lives: p.lives, awards: p.awards };
                if (p.scope) body['scope'] = p.scope;
                if (p.enrol) body['enrol'] = true;
                const sent = p;
                const passNext = passAfter.has(sent.batch) ? passAfter.get(sent.batch) as string | null : undefined;
                const r = await env.request('POST', 'sync', JSON.stringify(body), login);
                /* a login change or the switch going off meanwhile: the batch stays that login's (same id next time) or
                 * was dropped with the switch; the answer changes nothing here */
                if (!valid()) return (end = ep === epoch ? 'moved' : 'cancelled');
                q = readQueue(env.read(KEY_QUEUE));
                /* LL-R41: true once the acknowledgement is stored; with cursor, the pass's next page goes in the same write
                 * (review 7754740903: the batch and its cursor are settled together, or neither is) */
                const drop = function (cursor: boolean): boolean {
                    const lifeIds = new Set(sent.lives.map(l => l[0]));
                    q.items = q.items.filter(x => !(x.u === u && lifeIds.has(x.l[0])));
                    if (sent.ids.length) { const mk = u + '|' + sent.scope; q.acked[mk] = (q.acked[mk] || []).concat(sent.ids).slice(-ACKED_MAX); }
                    if (q.pending && q.pending.batch === sent.batch) q.pending = null;
                    if (cursor && passNext !== undefined) cursorIn(q, u + '|' + sent.scope, passNext);
                    return env.write(KEY_QUEUE, q);
                };
                if (r && r.status === 200) {
                    /* LL-R41: an acknowledgement that cannot be stored is not settled: the batch stays pending (the same
                     * batch id goes again, the server takes it once), the pass does not move, and the bounded backoff
                     * retries it, not the cadence of a successful sync */
                    if (!drop(true)) return (end = later());
                    /* the pass moves on only now, after the acknowledgement */
                    if (passNext !== undefined) { cursorStored(u + '|' + sent.scope, passNext); passAfter.delete(sent.batch); }
                    if (sent.enrol) { const e = enrolment(); delete e.enrol[u]; env.write(KEY_CONSENT, e); }
                    failures = 0; lastOk = env.now(); state = 'idle';
                    const shown = await publish(login, ep);
                    if (!valid()) return (end = 'done');
                    /* lives still queued, or an award pass still going (LL-R34: one batch a delay, never a burst; LL-R40:
                     * also after a batch without awards, so a life never takes the pass's continuation) */
                    const more = readQueue(env.read(KEY_QUEUE)).items.some(x => x.u === u) || passOpen(u);
                    if (more) soon(SYNC_DELAY_MS);
                    /* LL-R30: an open Legend tab shows the accepted batch (one read, no polling) */
                    if (env.synced) env.synced();
                    /* LL-R42: a failed publication with nothing else to send is retried by the bounded backoff (the next
                     * batch's sync publishes it otherwise) */
                    if (!shown && !more) return (end = later());
                    return (end = 'done');
                }
                if (r && r.status === 410) { fence(login); return (end = 'deleted'); }
                if (withdrawnAnswer(r)) { withdrawnElsewhere(login); return (end = 'withdrawn'); }
                if (retryable(r)) return (end = later());
                if (r && r.status === 400) { drop(false); state = 'refused'; return (end = 'refused'); }
                state = 'refused';
                return (end = 'stop');
            } catch (e) {
                return (end = later());
            } finally {
                busy = false;
                if (again) { again = false; if (end !== 'stop' && end !== 'refused' && end !== 'deleted' && end !== 'withdrawn' && end !== 'cancelled') soon(SYNC_DELAY_MS); }
            }
        }
        function status(): { state: string; queued: number; at: number; consent: boolean; service: boolean; hide: string } {
            const login = env.login(), u = login ? hash(login.user) : '';
            const q = readQueue(env.read(KEY_QUEUE));
            /* hide: '' (nothing unconfirmed), 'pending' or 'failed' (LL-R07: the withdrawal as it truly stands) */
            const hide = !u || !enrolment().hide[u] ? '' : hideState === 'failed' ? 'failed' : 'pending';
            return { state, queued: u ? q.items.filter(x => x.u === u).length : 0, at: lastOk, consent: !!since(login, false), service: !!env.service, hide };
        }
        /* the privacy page's links: the own data as a file, or the delete (with its fence first, LL-R03) */
        async function data(kind: string): Promise<string> {
            const login = env.login();
            if (!env.service) return 'unavailable';
            if (!login) return 'login';
            if (kind === 'export') {
                const r = await env.request('GET', 'export', null, login);
                /* LL-R09: a late answer after a login or session change is not saved (it is that login's data) */
                if (!same(login, env.login())) return 'cancelled';
                return r && r.status === 200 ? (env.save(r.body) ? 'exported' : 'failed') : 'failed';
            }
            if (kind !== 'delete') return 'failed';
            fence(login);
            const r = await env.request('POST', 'delete', '{}', login);
            return r && r.status === 200 ? 'deleted' : 'failed';
        }
        return { lives, sync, soon, ledger, status, setEnabled, resume, data, enrolled: function () { return !!since(env.login(), false); } };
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
    /* the setting (map-settings.ts legendRanking, on by default) */
    function enabled(): boolean { return typeof defaultmapsettings !== 'object' || !defaultmapsettings || defaultmapsettings.legendRanking !== false; }
    function gameNick(): string { const n = document.getElementById('nick') as HTMLInputElement | null; return n ? String(n.value || '') : ''; }
    const env: LmLegacyEnv = {
        service: SERVICE, now: Date.now, login, enabled, nick: gameNick,
        /* the switch goes off as the player's change would (its effects, its row, the save) */
        disable: function () { const A = W.application; if (enabled() && A && typeof A.setSettings === 'function') A.setSettings('legendRanking', false); },
        save: function (v) {
            try {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(v, null, 1)], { type: 'application/json' }));
                a.download = 'legend-legacy-export.json';
                a.click();
                setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
                return true;
            } catch (e) { return false; }
        },
        read: function (k) { return U && U.lsGetJson ? U.lsGetJson(k) : null; },
        write: function (k, v) { return !!(U && U.lsSetJson && U.lsSetJson(k, v)); },
        request,
        daily: function () { const G = W.LMLiveGame; return G && G.daily ? G.daily : null; },
        timer: function (fn, ms) { return setTimeout(fn, ms); },
        clear: function (h) { clearTimeout(h); },
        /* LL-R30: an open Legend tab reads its list again after an accepted batch */
        synced: function () { if (viewParts && live(viewGen)) renderList(viewGen, viewParts.status, viewParts.list); }
    };
    const sync = make(env);
    /* a withdrawal a previous page left unconfirmed is sent again (LL-R07) */
    sync.resume();

    /* ---------------------------------------------------------------- the Legend tab: one ranked list */
    const T = function (k: string, v?: unknown): string { return typeof lmT === 'function' ? lmT(k, v) : k; };
    const GUEST_AVATAR = 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';
    const PAGE = 50;
    let viewGen = 0, viewArea: HTMLElement | null = null, viewParts: { status: HTMLElement; list: HTMLElement } | null = null;
    /* LL-R36: the newest list read of the open tab (its own, a Retry, the one after an accepted batch): an older answer is dropped */
    let listGen = 0;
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
            '.lm-legend-list .lm-lg-row{cursor:pointer;}' +
            '.lm-legend-list .lm-lg-row:focus-visible{outline:2px solid #ffd700;outline-offset:2px;}' +
            '.lm-legend-gap{text-align:center;opacity:.6;margin:0 0 6px;}' +
            '.lm-legend-h{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;margin:12px 0 6px;color:var(--lm-mc,#01d9cc);}' +
            '.lm-legend-cmp{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr);gap:3px 10px;font-size:12px;align-items:baseline;}' +
            '.lm-legend-cmp.lm-legend-one{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);}' +
            '.lm-legend-cmp > *{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
            '.lm-legend-cmp .lm-legend-ch{font-weight:800;}' +
            '.lm-legend-badge{display:inline-block;padding:1px 6px;border-radius:8px;border:1px solid #ffd700;font-size:11px;font-weight:700;margin:2px 4px 2px 0;}' +
            '.lm-legend-note{font-size:11px;font-weight:600;margin:4px 0;}' +
            '.lm-legend-mon{font-size:11px;font-weight:700;margin:8px 0 3px;}' +
            '.lm-legend-grid{display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:2px;}' +
            '.lm-legend-day{height:14px;border-radius:2px;font-size:8px;line-height:14px;text-align:center;background:rgba(255,255,255,0.06);}' +
            '.lm-legend-day.lm-legend-full{background:rgba(255,215,0,0.75);color:#000;}' +
            '.lm-legend-day.lm-legend-part{background:rgba(255,215,0,0.3);}' +
            '.lm-legend-day.lm-legend-out{visibility:hidden;}' +
            '.lm-legend-scroll{max-height:62vh;overflow:auto;}';
        (document.head || document.documentElement).appendChild(s);
    }
    function live(g: number): boolean { return g === viewGen && !!viewArea && viewArea.isConnected; }
    function fmtNum(n: number): string { return U && U.fmtInt ? U.fmtInt(n) : String(n); }
    function fmtLife(ms: number): string { return U && U.fmtDuration ? U.fmtDuration(ms) : Math.round(ms / 1000) + 's'; }
    function note(text: string): HTMLElement { const t = theme(), n = el('div', 'lm-legend-note', text); if (t) n.style.color = t.tc2; return n; }
    function button(text: string, onClick: () => void): HTMLButtonElement {
        const t = theme(), b = el('button', 'btn lm-lg-btn', text);
        b.type = 'button';
        if (t) { b.style.background = t.b1; b.style.color = t.btc; }
        b.addEventListener('click', onClick);
        return b;
    }
    /* the rows in the other tabs' markup (leagues-core.js _leagueRowsHtml: rank badge, avatar, name, trophies) */
    function rowsHtml(rows: LmLeagueBoardRow[]): string {
        if (typeof W._leagueRowsHtml === 'function') return W._leagueRowsHtml({ state: 'rows', rows, selfIndex: rows.findIndex(r => r.self), partial: false });
        return '';
    }
    function boardRow(rank: number, id: string, nick: string, value: number, self: boolean): LmLeagueBoardRow {
        return { userId: id, name: nick, rank, level: null, trophies: value, country: '', avatar: GUEST_AVATAR, leagueName: '', self, conflict: false };
    }
    /* each row opens the details window (click, Enter or Space) */
    function wire(host: HTMLElement, rows: LmLeagueBoardRow[], ownId: string | null): void {
        const els = host.querySelectorAll('.lm-lg-row');
        rows.forEach(function (r, i) {
            const e = els[i] as HTMLElement | undefined;
            if (!e) return;
            e.tabIndex = 0;
            e.setAttribute('aria-label', T('legacy.detailsOpen', [r.name]));
            const go = function (): void { openDetails(r.self || (!!ownId && r.userId === ownId) ? null : r.userId, r.name); };
            e.addEventListener('click', go);
            e.addEventListener('keydown', function (ev: KeyboardEvent) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
        });
    }
    function renderList(g: number, status: HTMLElement, list: HTMLElement): void {
        const t = theme();
        list.textContent = '';
        status.textContent = '';
        if (!SERVICE) { list.appendChild(note(T('legacy.unavailable'))); return; }
        const wait = el('div', 'lm-lg-note', T('lmx.ui.pleaseWait'));
        if (t) wait.style.color = t.tc2;
        list.appendChild(wait);
        const who = login(), lg = ++listGen;
        void env.request('GET', 'rankings?ns=agario&metric=trophies&period=month&offset=0&limit=' + PAGE, null, who).then(function (r) {
            if (!live(g) || lg !== listGen) return;
            /* LL-R09: asked for another login (its own row, its line): asked again for the current one */
            if (!same(who, login())) { renderList(g, status, list); return; }
            list.textContent = '';
            const b = r && r.status === 200 && r.body && typeof r.body === 'object' ? r.body as LmLegacyRanking : null;
            if (!b || !Array.isArray(b.rows)) {
                status.textContent = T('legacy.failed');
                status.appendChild(document.createTextNode(' '));
                status.appendChild(button(T('retry'), function () { renderList(viewGen, status, list); }));
                return;
            }
            const own = b.own && b.own.rank !== null && b.own.rank !== undefined ? b.own : null;
            const ownId = own && own.id ? own.id : null;
            const rows = b.rows.map(x => boardRow(x.rank, x.id, x.nick, Number(x.value) || 0, !!ownId && x.id === ownId));
            if (!rows.length) {
                const empty = el('div', 'lm-lg-note', T('lmx.ui.noPlayersYet'));
                if (t) empty.style.color = t.tc2;
                list.appendChild(empty);
            } else {
                const box = el('div', '');
                box.innerHTML = rowsHtml(rows);
                wire(box, rows, ownId);
                while (box.firstChild) list.appendChild(box.firstChild);
            }
            /* the own place below the page, as the other tabs keep the player in view */
            if (own && !rows.some(x => x.self)) {
                const gap = el('div', 'lm-legend-gap', '⋯');
                gap.setAttribute('aria-hidden', 'true');
                list.appendChild(gap);
                const mine = [boardRow(own.rank as number, ownId || '', own.nick || T('legacy.you'), Number(own.value) || 0, true)];
                const box = el('div', '');
                box.innerHTML = rowsHtml(mine);
                wire(box, mine, ownId);
                while (box.firstChild) list.appendChild(box.firstChild);
            }
            /* the values are what the players' clients reported (the details window says the same) */
            if (rows.length || own) list.appendChild(note(T('legacy.reported')));
            /* one short line when the player is not in it */
            if (!who) status.textContent = T('legacy.loginToJoin');
            else if (!enabled()) {
                /* LL-R07: hidden only once the service confirmed it; waiting or failed is said so (failed: Retry) */
                const h = sync.status().hide;
                status.textContent = T(h === 'failed' ? 'legacy.hideFailed' : h === 'pending' ? 'legacy.hidePending' : 'legacy.hiddenBySetting');
                if (h === 'failed') {
                    status.appendChild(document.createTextNode(' '));
                    status.appendChild(button(T('retry'), function () { sync.resume(); renderList(viewGen, status, list); }));
                }
            }
            if (t) status.style.color = t.tc2;
        });
    }
    /* the Legend tab into the Leagues window's own area (leagues-modal.js); any failure stays in it */
    function open(area: HTMLElement): void {
        css();
        if (typeof W._ensureLeagueCSS === 'function') W._ensureLeagueCSS();
        viewArea = area;
        area.textContent = '';
        const t = theme(), g = ++viewGen;
        const status = el('div', 'lm-lg-status');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        const cols = el('div', 'lm-lg-cols');
        cols.setAttribute('aria-hidden', 'true');
        cols.appendChild(el('div', '', T('lmx.ui.colRank')));
        cols.appendChild(el('div', '', T('lmx.ui.colName')));
        const score = el('div', '', T('lmx.ui.trophies'));
        score.style.textAlign = 'end';
        cols.appendChild(score);
        if (t) { cols.style.color = t.tc2; area.style.color = t.tc; }
        const list = el('div', 'lm-legend-list');
        list.setAttribute('role', 'list');
        area.appendChild(status);
        area.appendChild(cols);
        area.appendChild(list);
        viewParts = { status, list };
        /* the switch off: a withdrawal still owed is sent first (LL-R27), so the line below says how it stands */
        sync.resume();
        renderList(g, status, list);
        /* an open tab brings this account's career up to date (a timer: nothing waits for it) */
        if (sync.enrolled() || (login() && enabled())) sync.soon(SYNC_DELAY_MS);
    }
    /* the window closed or another tab opened: late answers are dropped, the details window closes */
    function close(): void { viewGen++; viewArea = null; viewParts = null; closeDialog(); }

    /* ---------------------------------------------------------------- the details window (one player, all the store has) */
    const DIALOG_ID = 'lm-legend-compare-modal';
    let dialogGen = 0;
    function closeDialog(): void {
        dialogGen++;
        const d = document.getElementById(DIALOG_ID), L = W.LM;
        if (!d) return;
        if (L && L.ui && typeof L.ui.closeModalOverlay === 'function') L.ui.closeModalOverlay(d, 'owner', true); else d.remove();
    }
    /* the league windows' shell (leagues-views.js openWindow): header, body, Close; opened by _openLeagueDialog */
    function dialog(title: string, subtitle: string): HTMLElement {
        closeDialog();
        css();
        const L = W.LM, t = theme();
        if (L && L.ui && typeof L.ui.ensureModalCSS === 'function') L.ui.ensureModalCSS();
        if (typeof W._ensureLeagueCSS === 'function') W._ensureLeagueCSS();
        /* made by the windows' owner (modal-chrome.js, #266 FX-UI-18) where it is on the page */
        const modal = L && L.ui && typeof L.ui.createModalOverlay === 'function' ? L.ui.createModalOverlay(DIALOG_ID, 1000001) : el('div', 'lm-modal-overlay');
        modal.id = DIALOG_ID;
        modal.style.zIndex = '1000001';
        const box = el('div', 'lm-modal-container lm-lg-box');
        box.style.width = '520px';
        const head = el('div', 'lm-modal-header');
        head.style.background = 'linear-gradient(135deg, #b8860b 0%, #6d4c41 100%)';
        const row = el('div', 'lm-lg-head-row'), tw = el('div', '');
        tw.style.minWidth = '0';
        const h = el('h2', 'lm-lg-title', title);
        h.id = DIALOG_ID + '-title';
        h.tabIndex = -1;
        h.style.color = '#fff';
        h.setAttribute('dir', 'auto');
        tw.appendChild(h);
        if (subtitle) { const s = el('div', 'lm-lg-sub', subtitle); s.style.color = 'rgba(255,255,255,0.85)'; tw.appendChild(s); }
        const x = el('button', 'lm-modal-close', '×');
        x.type = 'button';
        x.setAttribute('data-lm-close', '1');
        x.setAttribute('aria-label', T('close'));
        x.title = T('close');
        x.style.color = '#fff';
        row.appendChild(tw);
        row.appendChild(x);
        head.appendChild(row);
        const body = el('div', 'lm-modal-body lm-legend-scroll');
        body.style.padding = '14px 16px';
        if (t) body.style.color = t.tc;
        const foot = el('div', 'lm-modal-footer');
        foot.style.cssText = 'padding:12px 20px;text-align:center;';
        const c = el('button', 'btn lm-lg-btn', T('close'));
        c.type = 'button';
        c.setAttribute('data-lm-close', '1');
        if (t) { c.style.background = t.b1; c.style.color = t.btc; }
        foot.appendChild(c);
        box.appendChild(head);
        box.appendChild(body);
        box.appendChild(foot);
        modal.appendChild(box);
        document.body.appendChild(modal);
        if (typeof W._openLeagueDialog === 'function') W._openLeagueDialog(modal, function () { dialogGen++; });
        else { x.addEventListener('click', closeDialog); c.addEventListener('click', closeDialog); }
        try { h.focus({ preventScroll: true }); } catch (e) { /* not focusable yet */ }
        return body;
    }
    /* LL-R29: the player's own calendar date (no time zone to name), and the age in whole calendar months */
    function dateOf(t: number): string {
        const d = new Date(t), p = (n: number): string => (n < 10 ? '0' : '') + n;
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }
    function monthsSince(t: number, now: number): number {
        const a = new Date(t), b = new Date(now);
        const m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
        return Math.max(0, m);
    }
    function ageOf(t: number): string {
        const now = Date.now(), days = Math.max(0, Math.floor((now - t) / DAY_MS));
        return days < 60 ? T('legacy.ageDays', [days]) : T('legacy.ageMonths', [monthsSince(t, now)]);
    }
    function modeLabel(m: string): string { return T('legacy.mode' + (m === 'el' ? 'El' : m.charAt(0).toUpperCase() + m.slice(1))); }
    function titleName(t: LmLegacyTitle): string { return T('legacy.titleEarned', [T('legacy.title.' + t.title), t.season.slice(1)]); }
    /* section, label key and the kind of each summary value */
    const ROWS: ReadonlyArray<[string, string, string, string]> = [
        ['profile', 'since', 'legacy.rowSince', 'age'], ['profile', 'last', 'legacy.rowLast', 'date'], ['profile', 'game', 'legacy.rowGame', 'game'],
        ['profile', 'mode', 'legacy.rowMode', 'mode'], ['profile', 'rank', 'legacy.rowRank', 'rank'],
        ['dc', 'trMonth', 'legacy.rowTrMonth', 'num'], ['dc', 'trYear', 'legacy.rowTrYear', 'num'], ['dc', 'trAll', 'legacy.rowTrophiesAll', 'num'],
        ['dc', 'dMonth', 'legacy.rowDMonth', 'num'], ['dc', 'dYear', 'legacy.rowDYear', 'num'], ['dc', 'dAll', 'legacy.rowDAll', 'num'],
        ['dc', 'trials', 'legacy.rowTrials', 'num'], ['dc', 'streak', 'legacy.rowStreak', 'num'], ['dc', 'streakBest', 'legacy.rowStreakBest', 'num'],
        ['dc', 'active', 'legacy.rowActive', 'num'], ['dc', 'activeBest', 'legacy.rowActiveBest', 'num'], ['dc', 'months', 'legacy.rowMonths', 'num'], ['dc', 'fullMonths', 'legacy.rowFullMonths', 'num'],
        ['rec', 'games', 'legacy.rowGames', 'num'], ['rec', 'gamesMonth', 'legacy.rowGamesMonth', 'num'], ['rec', 'play', 'legacy.rowPlay', 'life'],
        ['rec', 'peak', 'legacy.rowPeakAll', 'num'], ['rec', 'peakMonth', 'legacy.rowPeakMonth', 'num'], ['rec', 'longest', 'legacy.rowLongest', 'life'], ['rec', 'titles', 'legacy.rowTitles', 'num']
    ];
    const SECTIONS: ReadonlyArray<[string, string]> = [['profile', 'legacy.secProfile'], ['dc', 'legacy.secChallenges'], ['rec', 'legacy.secRecords']];
    function cell(kind: string, v: number | string | null): HTMLElement {
        if (v === null) { const n = el('span', '', T('legacy.na')); n.title = T('legacy.naHint'); return n; }
        const text = kind === 'age' ? T('legacy.sinceAge', [dateOf(Number(v)), ageOf(Number(v))]) : kind === 'date' ? dateOf(Number(v)) : kind === 'rank' ? '#' + v
            : kind === 'life' ? fmtLife(Number(v)) : kind === 'mode' ? modeLabel(String(v)) : kind === 'game' ? T(v === 'el' ? 'legacy.modeEl' : 'legacy.nsAgario') : fmtNum(Number(v));
        return el('span', '', text);
    }
    function grid(m: LmLegacyMonth): HTMLElement {
        const box = el('div', 'lm-legend-grid');
        box.setAttribute('role', 'img');
        /* LL-R29: the label says the partly done days too, as the grid shows them */
        const days = m.masks.slice(0, m.len), complete = days.filter(x => x === 31).length, part = days.filter(x => x > 0 && x !== 31).length;
        box.setAttribute('aria-label', T('legacy.monthLabel', [m.month, complete, m.len, part]));
        for (let d = 1; d <= 31; d++) {
            const mask = Number(m.masks[d - 1]) || 0;
            const c = el('div', 'lm-legend-day' + (d > m.len ? ' lm-legend-out' : mask === 31 ? ' lm-legend-full' : mask ? ' lm-legend-part' : ''), String(d));
            c.setAttribute('aria-hidden', 'true');
            box.appendChild(c);
        }
        return box;
    }
    /* LL-R14 / LL-R21: one short line when a list shows only the newest of more */
    function newestOf(body: HTMLElement, shown: number, all: number | null | undefined): void {
        if (typeof all === 'number' && all > shown) body.appendChild(note(T('legacy.newestOf', [shown, all])));
    }
    function renderDetails(body: HTMLElement, them: LmLegacyDetails, me: LmLegacyDetails | null, name: string, ownMissing: boolean): void {
        body.textContent = '';
        const a = summaryOf(them), b = me ? summaryOf(me) : null;
        /* LL-R21: the own values were asked for and did not come: one column, and the line says why */
        if (ownMissing) body.appendChild(note(T('legacy.ownUnavailable')));
        for (const [sec, key] of SECTIONS) {
            body.appendChild(el('div', 'lm-legend-h', T(key)));
            const g = el('div', 'lm-legend-cmp' + (b ? '' : ' lm-legend-one'));
            g.setAttribute('role', 'table');
            if (b) {
                g.appendChild(el('div', '', ''));
                const n = el('div', 'lm-legend-ch', name); n.setAttribute('dir', 'auto'); g.appendChild(n);
                g.appendChild(el('div', 'lm-legend-ch', T('legacy.you')));
            }
            for (const [s, k, label, kind] of ROWS) {
                if (s !== sec) continue;
                const l = el('div', '', T(label));
                l.setAttribute('role', 'rowheader');
                g.appendChild(l);
                g.appendChild(cell(kind, a[k] === undefined ? null : a[k] as number | string | null));
                if (b) g.appendChild(cell(kind, b[k] === undefined ? null : b[k] as number | string | null));
            }
            body.appendChild(g);
        }
        /* titles and the archived places (rank history) */
        body.appendChild(el('div', 'lm-legend-h', T('legacy.secTitles')));
        if (!them.titles || !them.results) body.appendChild(note(T('legacy.na')));
        else {
            const box = el('div', '');
            const shown = them.titles.slice(0, 24), titlesAll = typeof them.titlesAll === 'number' ? them.titlesAll : them.titles.length;
            for (const t of shown) box.appendChild(el('span', 'lm-legend-badge', titleName(t)));
            /* LL-R21: the titles not shown are counted, never dropped silently */
            if (titlesAll > shown.length) box.appendChild(el('span', 'lm-legend-badge', '+' + fmtNum(titlesAll - shown.length)));
            if (box.firstChild) body.appendChild(box);
            if (!them.results.length) body.appendChild(note(T('legacy.noPlaces')));
            for (const r of them.results) body.appendChild(note(T('legacy.place', [r.season.slice(1), T(r.category === 'days' ? 'legacy.rowDAll' : 'legacy.rowTrophiesAll'), r.rank, fmtNum(r.value)]) + (r.title ? ' · ' + T('legacy.title.' + r.title) : '')));
            newestOf(body, them.results.length, them.resultsAll);
        }
        /* every month with awards: its 31-slot collection, the complete-month badge, the month's totals */
        body.appendChild(el('div', 'lm-legend-h', T('legacy.secCollections')));
        const c = them.challenges;
        if (!c || !c.months.length) body.appendChild(note(T('legacy.na')));
        else {
            body.appendChild(note(T('legacy.allTimeLine', [fmtNum(c.all.trophies), c.all.days, c.all.trials])));
            for (const m of c.months) {
                const complete = m.masks.slice(0, m.len).filter(x => x === 31).length;
                const head = el('div', 'lm-legend-mon', T('legacy.monthLine', [m.month, fmtNum(m.total.trophies), complete, m.len]));
                if (complete === m.len) head.appendChild(el('span', 'lm-legend-badge', T('legacy.fullMonth')));
                body.appendChild(head);
                body.appendChild(grid(m));
            }
            newestOf(body, c.months.length, c.monthsAll);
        }
        body.appendChild(note(T('legacy.reported')));
    }
    function detailsOf(r: Answer): LmLegacyDetails | null {
        return r && r.status === 200 ? cleanDetails(r.body) : null;
    }
    /* one player's window: id null is the own career; logged in, the own values stand next to the other's */
    function openDetails(id: string | null, name: string): void {
        const body = dialog(name || T('legacy.you'), T('legacy.detailsSub'));
        const g = ++dialogGen, who = login();
        body.appendChild(note(T('lmx.ui.pleaseWait')));
        if (!id && !who) { body.textContent = ''; body.appendChild(note(T('legacy.loginToJoin'))); return; }
        const them = env.request('GET', id ? 'details?id=' + encodeURIComponent(id) : 'details?self=1', null, who);
        const own = !!id && !!who, me: Promise<Answer> = own ? env.request('GET', 'details?self=1', null, who) : Promise.resolve(null);
        /* MED-LEGACY-DETAIL-FAILURE: an answer that cannot be shown, or a failure while it is drawn, leaves the window
         * with the failure line and Retry (never blank, never an unhandled rejection) */
        const failed = function (): void {
            if (g !== dialogGen || !body.isConnected) return;
            body.textContent = '';
            body.appendChild(note(T('legacy.failed')));
            body.appendChild(button(T('retry'), function () { openDetails(id, name); }));
        };
        void Promise.all([them, me]).then(function (res) {
            if (g !== dialogGen || !body.isConnected || !same(who, login())) return;
            const d = detailsOf(res[0]);
            if (!d) { failed(); return; }
            const mine = detailsOf(res[1]);
            renderDetails(body, d, mine, name || T('legacy.you'), own && !mine);
        }).catch(failed);
    }
    function same(a: LmLegacyLogin | null, b: LmLegacyLogin | null): boolean {
        return a === b || (!!a && !!b && a.user === b.user && a.auth === b.auth && (a.session || '') === (b.session || ''));
    }
    /* the privacy page's links (play.html#legend-export, #legend-delete): waits for the login (bounded), asks before a
     * delete, and says the result in the league dialog */
    function dataLink(kind: string): void {
        let tries = 0;
        const step = function (): void {
            if (!login() && ++tries < 60) { setTimeout(step, 2000); return; }
            if (kind === 'delete' && login() && !W.confirm(T('legacy.deleteConfirm'))) return;
            const body = dialog(T('legacy.dataTitle'), '');
            const g = ++dialogGen;
            body.appendChild(note(T('lmx.ui.pleaseWait')));
            void sync.data(kind).then(function (r) {
                if (g !== dialogGen || !body.isConnected) return;
                body.textContent = '';
                body.appendChild(note(T(r === 'deleted' ? 'legacy.deleted' : r === 'exported' ? 'legacy.exported' : r === 'login' ? 'legacy.loginForData' : r === 'unavailable' ? 'legacy.unavailable' : r === 'cancelled' ? 'legacy.dataCancelled' : 'legacy.failed')));
            });
        };
        step();
    }

    W.LMLegendLegacy = Object.freeze({
        lives: sync.lives, ledger: sync.ledger, open, close, status: sync.status, setEnabled: sync.setEnabled, dataLink,
        core: Object.freeze({ make, hash, nsOf, lifeOf, awardOf, readQueue, readEnrol, summaryOf, cleanDetails, SERVICE, QUEUE_MAX, LIVES_PER_BATCH, SYNC_DELAY_MS, RETRY_MS, RETRIES, ACKED_MAX })
    });
})();
