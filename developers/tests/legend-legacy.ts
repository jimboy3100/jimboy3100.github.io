/* #259 Legend Legacy offline fixtures (synthetic data only, no network):
 *  1. the career store server/lm-server/career.js on an in-memory SQLite: the account gate, idempotent
 *     batches, devices and accounts, namespaces, rollover and leap days, permanent collections over pruned
 *     awards, opt-in rankings with ties, delete and export;
 *  2. the client (LMexpress/modules/leagues/legend-legacy.js): the life and award records it sends, the
 *     consent, the bounded queue, account fences and backoff (checks added with the client).
 * Run: node developers/tests/legend-legacy.js (about a second) */
'use strict';
import path = require('path');

const root = path.resolve(__dirname, '../..');
let failed = 0, passed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    if (ok) { passed++; console.log('PASS ' + name); }
    else { failed++; console.log('FAIL ' + name + (detail === undefined ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); }
}
const J = (v: unknown): string => JSON.stringify(v);

interface Answer { status: number; body: Record<string, unknown> }
interface CareerStore { handle(req: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }): Answer; expire(): { batches: number } }
interface CareerModule {
    createCareer(db: unknown, o: { gateKey: string; salt: string; now?: () => number; awardsKept?: number }): CareerStore;
    monthLength(y: number, m: number): number;
    realDate(y: number, d: string): boolean;
    streaks(days: readonly number[], today: number): { current: number; best: number };
    dayNumber(y: number, d: string): number;
    LIVES_KEPT: number;
    AWARDS_KEPT: number;
}
interface Slot { day: number; inMonth: boolean; mask: number; trophies: number; complete: boolean }
interface Dc { trophies: number; trials: number; days: number }

function careerChecks(): void {
    process.removeAllListeners('warning');      /* node:sqlite says it is experimental on every load */
    // require() is untyped (any) at this boundary: both modules are cast to the shapes used here at once.
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const mod = require(path.join(root, 'server', 'lm-server', 'career.js')) as CareerModule;
    let clock = Date.UTC(2028, 1, 29, 12);             /* 2028-02-29, a leap day */
    const db = new DatabaseSync(':memory:');
    const store = mod.createCareer(db, { gateKey: 'gate-key', salt: 'salt-1', now: () => clock });
    let ip = 0;
    const call = (method: string, route: string, account: string | null, body: unknown = null, gate = 'gate-key'): Answer => {
        const u = new URL(route, 'http://x');
        const headers: Record<string, string> = {};
        if (gate) headers['x-lm-career-gate'] = gate;
        if (account) headers['x-lm-career-account'] = account;
        return store.handle({ method, path: u.pathname, query: u.searchParams, headers, body: body === null ? '' : typeof body === 'string' ? body : J(body), ip: '198.51.100.' + (++ip % 200) });
    };
    let seq = 0;
    const batch = (o: Record<string, unknown>): Record<string, unknown> => ({ v: 1, ns: 'agario', batch: 'batch' + String(++seq).padStart(8, '0'), ...o });
    const A = 'google:111', B = 'google:222';
    const life = (t: number, peak: number, ms: number, mode = 'ffa', kind = 'manual', slot = 1): unknown[] => ['L' + t + '-' + slot, t, ms, peak, mode, kind];

    /* the gate */
    const unconfigured = mod.createCareer(new DatabaseSync(':memory:'), { gateKey: '', salt: '' }).handle({ method: 'GET', path: '/career/v1/me', query: new URLSearchParams(), headers: {}, body: '', ip: '1' }).status;
    check('LL-GATE a request without the proxy\'s gate key is refused (403), one without a verified account 401, an unconfigured service 503; the health check needs nothing',
        unconfigured === 503 && call('GET', '/career/v1/me', A, null, 'wrong').status === 403 && call('GET', '/career/v1/me', A, null, '').status === 403 &&
        call('GET', '/career/v1/me', null).status === 401 && call('GET', '/career/v1/me', 'nick only').status === 401 &&
        call('GET', '/career/v1/health', null, null, '').status === 200);

    /* idempotency: the same batch replayed, and the same records in new batches (another device) */
    const t1 = clock - 3600000;
    const b1 = batch({ scope: 'agario:u1', lives: [life(t1, 5000, 600000), life(t1 + 1000, 9000, 300000, 'ffa', 'multibox', 3)], awards: [[2028, '02-29', 1, 1, t1], [2028, '02-29', 2, 1, t1]] });
    const first = call('POST', '/career/v1/sync', A, b1), again = call('POST', '/career/v1/sync', A, b1);
    const device2 = call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', lives: [life(t1, 5000, 600000)], awards: [[2028, '02-29', 2, 3, t1 + 5], [2028, '02-29', 3, 1, t1]] }));
    const me1 = call('GET', '/career/v1/me?ns=agario', A).body;
    const ch = me1['challenges'] as { month: Dc; year: Dc; all: Dc; collection: Slot[] };
    const fl = (me1['lives'] as { all: Array<{ mode: string; kind: string; lives: number; peak: number }> }).all;
    check('LL-IDEM a replayed batch answers its first answer and adds nothing; the same life and award from another device count once; trophies are the slot weights (1+2+3), never a submitted total',
        first.status === 200 && J((first.body)['lives']) === J({ added: 2, duplicate: 0, old: 0 }) && again.body['replayed'] === true &&
        J(device2.body['lives']) === J({ added: 0, duplicate: 1, old: 0 }) && J(device2.body['awards']) === J({ added: 1, duplicate: 1 }) &&
        J(ch.all) === J({ trophies: 6, trials: 3, days: 0 }) && fl.length === 2 && fl.every(r => r.lives === 1), [first.body, device2.body, ch.all, fl]);

    /* leap day: 02-29 is a real date in 2028 and the 29th slot of the February collection; not in 2027 */
    const feb = ch.collection;
    const bad2027 = call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', awards: [[2027, '02-29', 1, 1, t1]] }));
    const future = call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', awards: [[2028, '03-01', 1, 1, t1]] }));
    check('LL-LEAP February 2028 has 29 slots in its 31-slot collection (slot 29 holds the leap day\'s trials), 30 and 31 are outside the month; 02-29 of 2027 and a day after today are refused',
        feb.length === 31 && feb.filter(s => s.inMonth).length === 29 && (feb[28] as Slot).mask === 7 && (feb[28] as Slot).trophies === 6 && !(feb[29] as Slot).inMonth &&
        bad2027.status === 400 && future.status === 400 && mod.monthLength(2027, 2) === 28 && mod.monthLength(2100, 2) === 28 && mod.monthLength(2000, 2) === 29 &&
        mod.realDate(2028, '02-29') && !mod.realDate(2027, '02-29') && !mod.realDate(2028, '04-31'), [feb[28], bad2027.status, future.status]);

    /* complete days, streaks and rollover: Feb 27, 28, 29 complete, then Mar 1 (next month) */
    const full = (y: number, d: string): unknown[][] => [1, 2, 3, 4, 5].map(s => [y, d, s, 1, t1]);
    call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', awards: [...full(2028, '02-27'), ...full(2028, '02-28'), ...full(2028, '02-29')] }));
    clock = Date.UTC(2028, 2, 1, 0, 30);              /* 2028-03-01 00:30 UTC: the month and the day rolled over */
    call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', awards: full(2028, '03-01'), lives: [life(clock - 60000, 12000, 1200000)] }));
    const mar = call('GET', '/career/v1/me?ns=agario', A).body, febView = call('GET', '/career/v1/me?ns=agario&month=2028-02', A).body;
    const mc = mar['challenges'] as { month: Dc; year: Dc; all: Dc; streaks: { complete: { current: number; best: number } } };
    const fc = febView['challenges'] as { month: Dc; collection: Slot[] };
    check('LL-ROLL the UTC month rollover starts March\'s totals (15 trophies, 1 complete day) while February keeps its 3 complete days (45 trophies); the year and all-time add both; the complete-day streak runs across the leap day into March (4)',
        J(mc.month) === J({ trophies: 15, trials: 5, days: 1 }) && J(fc.month) === J({ trophies: 45, trials: 15, days: 3 }) &&
        J(mc.year) === J({ trophies: 60, trials: 20, days: 4 }) && mc.streaks.complete.current === 4 && mc.streaks.complete.best === 4 &&
        fc.collection.filter(s => s.complete).map(s => s.day).join() === '27,28,29', [mc, fc.month]);
    const st = mod.streaks([mod.dayNumber(2027, '12-31'), mod.dayNumber(2028, '01-01'), mod.dayNumber(2028, '01-03')], mod.dayNumber(2028, '01-05'));
    check('LL-STREAK a streak counts calendar days across the year boundary; the current streak is 0 when its last day is older than yesterday', st.best === 2 && st.current === 0, st);

    /* account A/B and namespaces */
    const bScope = call('POST', '/career/v1/sync', B, batch({ scope: 'agario:u2', awards: [[2028, '03-01', 5, 1, clock]] }));
    const aOther = call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u9', awards: [[2028, '03-01', 5, 1, clock]] }));
    const elLife = call('POST', '/career/v1/sync', A, batch({ ns: 'el', lives: [life(clock - 1000, 30000, 100000, 'el')] }));
    const elAward = call('POST', '/career/v1/sync', A, batch({ ns: 'el', scope: 'agario:u1', awards: [[2028, '03-01', 5, 1, clock]] }));
    const elMode = call('POST', '/career/v1/sync', A, batch({ ns: 'el', lives: [life(clock - 2000, 1, 1, 'ffa')] }));
    const aMe = call('GET', '/career/v1/me?ns=agario', A).body, bMe = call('GET', '/career/v1/me?ns=agario', B).body, elMe = call('GET', '/career/v1/me?ns=el', A).body;
    const aAll = (aMe['lives'] as { all: Array<{ mode: string; peak: number }> }).all;
    check('LL-ACCT account B\'s records stay its own; a second game account for A\'s career is 409; Expanding Land lives are a separate namespace (no awards there, no Agar.io modes), Agar.io totals never include them',
        bScope.status === 200 && J((bMe['challenges'] as { all: Dc }).all) === J({ trophies: 5, trials: 1, days: 0 }) && aOther.status === 409 &&
        elLife.status === 200 && elAward.status === 400 && elMode.status === 400 && aAll.every(r => r.mode === 'ffa' && r.peak <= 12000) &&
        (elMe['lives'] as { all: Array<{ mode: string; peak: number }> }).all.map(r => r.mode + r.peak).join() === 'el30000' && !('challenges' in elMe),
        [bScope.status, aOther.status, elLife.status, elAward.status, elMode.status, aAll]);

    /* archive boundary: detailed lives and awards are pruned, totals stay; a pruned life sent again is not counted */
    const many: unknown[][] = [];
    for (let i = 0; i < mod.LIVES_KEPT + 10; i++) many.push(life(clock - 20 * 86400000 + i * 1000, 100 + i, 1000));
    for (let i = 0; i < many.length; i += 50) call('POST', '/career/v1/sync', A, batch({ lives: many.slice(i, i + 50) }));
    const exp1 = call('GET', '/career/v1/export', A).body;
    const keptLives = (exp1['lives'] as Array<{ ns: string }>).filter(l => l.ns === 'agario').length;
    const replayOld = call('POST', '/career/v1/sync', A, batch({ lives: [many[0] as unknown[]] }));
    const totalLives = ((call('GET', '/career/v1/me?ns=agario', A).body['lives'] as { all: Array<{ kind: string; lives: number }> }).all.filter(r => r.kind === 'manual')[0] as { lives: number }).lives;
    const tooOld = call('POST', '/career/v1/sync', A, batch({ lives: [life(clock - 31 * 86400000, 5, 5)] }));
    check('LL-ARCHIVE the newest ' + mod.LIVES_KEPT + ' lives are kept, the totals keep every accepted life; a pruned life sent again and a life older than 30 days are refused as old (never counted twice, no silent backfill)',
        keptLives === mod.LIVES_KEPT && J(replayOld.body['lives']) === J({ added: 0, duplicate: 0, old: 1 }) && totalLives === mod.LIVES_KEPT + 10 + 2 &&
        J(tooOld.body['lives']) === J({ added: 0, duplicate: 0, old: 1 }), [keptLives, replayOld.body, totalLives, tooOld.body]);

    /* rankings: opt-in, ties, own rank beyond the page */
    const C = 'facebook:333', D = 'google:444';
    call('POST', '/career/v1/sync', C, batch({ scope: 'agario:u3', awards: [[2028, '03-01', 5, 1, clock], [2028, '03-01', 4, 1, clock], [2028, '03-01', 3, 1, clock], [2028, '03-01', 2, 1, clock], [2028, '03-01', 1, 1, clock]] }));
    call('POST', '/career/v1/sync', D, batch({ scope: 'agario:u4', awards: [[2028, '03-01', 5, 1, clock]] }));
    const privateOnly = call('GET', '/career/v1/rankings?metric=trophies&period=month', null).body;
    const noNick = call('POST', '/career/v1/profile', A, { public: true }).status;
    const xss = call('POST', '/career/v1/profile', C, { public: true, nick: '<img src=x>Cee' }).body;
    call('POST', '/career/v1/profile', A, { public: true, nick: 'Ace' });
    call('POST', '/career/v1/profile', B, { public: true, nick: 'Bee' });
    clock += 61000;                                    /* past the cache */
    const r1 = call('GET', '/career/v1/rankings?metric=trophies&period=month&limit=2', B).body;
    const rows = r1['rows'] as Array<{ rank: number; nick: string; value: number; id: string }>;
    const page2 = call('GET', '/career/v1/rankings?metric=trophies&period=month&limit=2&offset=2', null).body['rows'] as Array<{ rank: number; nick: string; value: number }>;
    check('LL-RANK only published profiles are ranked (none before opt-in; a private account is never listed); A and C tie at 15 with rank 1, B is 3 (competition ranks), B\'s own rank is answered beyond the first page; the values are labelled reported, never verified; an opaque id, never the account',
        J(privateOnly['rows']) === J([]) && noNick === 400 && xss['nick'] === 'img src=xCee' &&
        rows.length === 2 && rows.every(r => r.rank === 1 && r.value === 15) && J(page2.map(r => [r.rank, r.nick, r.value])) === J([[3, 'Bee', 5]]) &&
        J(r1['own']) === J({ public: true, value: 5, rank: 3 }) && r1['reported'] === true && r1['verified'] === false && r1['total'] === 3 &&
        rows.every(r => /^[A-Za-z0-9_-]{12}$/.test(r.id)) && !J(r1).includes('google') && !J(r1).includes('agario:u'), [privateOnly, rows, page2, r1['own']]);
    const peakRank = call('GET', '/career/v1/rankings?metric=peak&period=month&mode=ffa', null).body['rows'] as Array<{ nick: string; value: number }>;
    const elWrong = call('GET', '/career/v1/rankings?ns=el&metric=trophies', null).status;
    check('LL-RANK-MODE highest mass ranks manual lives of one mode only (a multibox life\'s 9000 or an Expanding Land 30000 never enter FFA); Daily Challenges metrics are Agar.io only',
        J(peakRank.map(r => [r.nick, r.value])) === J([['Ace', 12000]]) && elWrong === 400, peakRank);

    /* withdrawal and deletion */
    call('POST', '/career/v1/profile', A, { public: false, nick: 'Ace' });
    clock += 61000;
    const afterWithdraw = (call('GET', '/career/v1/rankings?metric=trophies&period=month', null).body['rows'] as Array<{ nick: string }>).map(r => r.nick);
    const del = call('POST', '/career/v1/delete', B).body;
    clock += 61000;
    const afterDelete = (call('GET', '/career/v1/rankings?metric=trophies&period=month', null).body['rows'] as Array<{ nick: string }>).map(r => r.nick);
    const bExport = call('GET', '/career/v1/export', B).body;
    check('LL-PRIVACY withdrawing removes the account from the rankings; delete removes every record of the account (export is empty after it); the export holds no account id',
        J(afterWithdraw) === J(['img src=xCee', 'Bee']) && del['deleted'] === true && J(afterDelete) === J(['img src=xCee']) &&
        bExport['profile'] === null && J(bExport['days']) === J([]) && !J(exp1).includes('google:111'), [afterWithdraw, afterDelete]);

    /* bounds */
    const big = call('POST', '/career/v1/sync', A, batch({ lives: Array.from({ length: 51 }, (_, i) => life(clock - i * 1000, 1, 1)) }));
    const extra = call('POST', '/career/v1/sync', A, J(batch({ lives: [] })).replace('{', '{"total":999,'));
    const trophyField = call('POST', '/career/v1/sync', A, batch({ scope: 'agario:u1', awards: [[2028, '03-01', 1, 1, clock, 100]] }));
    let limited = 0;
    for (let i = 0; i < 40; i++) if (call('POST', '/career/v1/sync', D, batch({})).status === 429) limited++;
    check('LL-BOUNDS a batch over 50 lives, an unknown field (a submitted total) or a submitted trophy count is refused whole; an account\'s writes are rate limited (429 after 30 in 10 minutes: 11 of 41)',
        big.status === 400 && extra.status === 400 && trophyField.status === 400 && limited === 11, [big.body, extra.body, trophyField.body, limited]);
    clock += 8 * 86400000;
    check('LL-RETAIN batch ids expire after 7 days', store.expire().batches > 0);

    /* LL-02: the collections are permanent when the detailed awards are pruned (a store keeping 5) */
    const small = mod.createCareer(new DatabaseSync(':memory:'), { gateKey: 'gate-key', salt: 'salt-2', now: () => clock, awardsKept: 5 });
    const sc = (body: unknown): Answer => small.handle({ method: body === null ? 'GET' : 'POST', path: body === null ? '/career/v1/me' : '/career/v1/sync', query: new URLSearchParams(body === null ? 'month=2028-03' : ''), headers: { 'x-lm-career-gate': 'gate-key', 'x-lm-career-account': A }, body: body === null ? '' : J(body), ip: '1' });
    sc(batch({ scope: 'agario:u1', awards: [...full(2028, '03-02'), ...full(2028, '03-03'), ...full(2028, '03-04')] }));
    const exp2 = small.handle({ method: 'GET', path: '/career/v1/export', query: new URLSearchParams(), headers: { 'x-lm-career-gate': 'gate-key', 'x-lm-career-account': A }, body: '', ip: '1' }).body;
    const again2 = sc(batch({ scope: 'agario:u1', awards: full(2028, '03-02') }));
    const smallMe = sc(null).body['challenges'] as { month: Dc; collection: Slot[] };
    check('LL-COLLECT pruning the detailed awards (5 kept) keeps the permanent day rows: March still has 3 complete days and 45 trophies, and the pruned awards sent again add nothing (the day mask knows them)',
        (exp2['awards'] as unknown[]).length === 5 && (exp2['days'] as unknown[]).length === 3 && J(again2.body['awards']) === J({ added: 0, duplicate: 5 }) &&
        J(smallMe.month) === J({ trophies: 45, trials: 15, days: 3 }) && smallMe.collection.filter(s => s.complete).map(s => s.day).join() === '2,3,4',
        [(exp2['awards'] as unknown[]).length, again2.body, smallMe.month]);
}

/* 2. the client sync over a fake environment whose requests go to a real career store (the proxy is played by
 *    the fake: the login's user becomes the verified account) */
interface Login { user: string; auth: string; session?: string }
interface Award { id: string; year: number; date: string; slot: number; trophies: number; at: number; revision?: number }
interface Daily { scope(): string; history(before: string | null, limit: number): Promise<{ scope: string; awards: Award[]; next: string | null }> }
type Reply = { status: number; body: unknown } | null;
interface Env {
    service: string; now(): number; login(): Login | null; read(k: string): unknown; write(k: string, v: unknown): boolean;
    request(method: string, path: string, body: string | null, login: Login | null): Promise<Reply>;
    daily(): Daily | null; timer(fn: () => void, ms: number): unknown; clear(h: unknown): void;
}
interface Sync { lives(games: unknown[]): void; sync(): Promise<string>; soon(ms: number): void; status(): { state: string; queued: number; consent: boolean }; setConsent(on: boolean): boolean }
interface Core { make(env: Env): Sync; SERVICE: string; SYNC_DELAY_MS: number; RETRY_MS: number; QUEUE_MAX: number; LIVES_PER_BATCH: number }

async function clientChecks(): Promise<void> {
    const vm = require('vm') as typeof import('vm');
    const fs = require('fs') as typeof import('fs');
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const mod = require(path.join(root, 'server', 'lm-server', 'career.js')) as CareerModule;
    const ctx: Record<string, unknown> = { Math, Number, String, JSON, Object, Date, Promise, Set, Map, Array, Uint8Array, crypto: (require('crypto') as typeof import('crypto')).webcrypto };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/leagues/legend-legacy.js'), 'utf8'), ctx, { filename: 'legend-legacy.js' });
    const core = (ctx['LMLegendLegacy'] as { core: Core }).core;
    let clock = Date.UTC(2028, 2, 1, 12);
    const store = mod.createCareer(new DatabaseSync(':memory:'), { gateKey: 'gate-key', salt: 'salt-3', now: () => clock });
    const ask = (method: string, p: string, body: string | null, who: Login | null): { status: number; body: unknown } => {
        const [route, qs] = p.split('?') as [string, string | undefined];
        const headers: Record<string, string> = { 'x-lm-career-gate': 'gate-key' };
        if (who) headers['x-lm-career-account'] = 'google:' + who.user;
        const r = store.handle({ method, path: '/career/v1/' + route, query: new URLSearchParams(qs || ''), headers, body: body || '', ip: '1' });
        return { status: r.status, body: r.body };
    };
    const A: Login = { user: 'a1', auth: 'google:tokA', session: '1:0' }, B: Login = { user: 'b2', auth: 'google:tokB', session: '1:0' };
    function device(service: string, ledger: Daily | null = null) {
        const ls = new Map<string, string>(), timers: number[] = [], fns: Array<() => void> = [], sent: Array<{ path: string; body: Record<string, unknown> | null; user: string }> = [];
        let who: Login | null = A;
        let hold: Array<() => void> | null = null;
        let reply: ((m: string, p: string, b: string | null, w: Login | null) => Reply) | null = null;
        const env: Env = {
            service, now: () => clock, login: () => who,
            read: (k) => ls.has(k) ? JSON.parse(ls.get(k) as string) : null,
            write: (k, v) => { ls.set(k, JSON.stringify(v)); return true; },
            request: (m, p, b, w) => {
                sent.push({ path: p, body: b ? JSON.parse(b) as Record<string, unknown> : null, user: w ? w.user : '' });
                const answer = (): Reply => (reply ? reply(m, p, b, w) : ask(m, p, b, w));
                if (hold) { const h = hold; return new Promise<Reply>((res) => { h.push(() => res(answer())); }); }
                return Promise.resolve(answer());
            },
            daily: () => ledger, timer: (fn, ms) => { timers.push(ms); fns.length = 0; fns.push(fn); return timers.length; }, clear: () => { fns.length = 0; }
        };
        const s = core.make(env);
        /* the one live timer fires (its sync runs to its end: the fake answers at once) */
        const fire = async (): Promise<void> => { const fn = fns.pop(); fns.length = 0; if (fn) fn(); for (let i = 0; i < 5; i++) await new Promise<void>((r) => { setImmediate(r); }); };
        return { s, ls, timers, sent, fire, set who(l: Login | null) { who = l; }, set reply(f: typeof reply) { reply = f; }, set hold(h: Array<() => void> | null) { hold = h; } };
    }
    const game = (t: number, o: Record<string, unknown> = {}): Record<string, unknown> => ({ src: 'lm', t, ms: 120000, peak: 4000, mk: 'ffa', ...o });

    /* consent and the switched-off service */
    const off = device('');
    off.s.lives([game(clock)]);
    const offConsent = off.s.setConsent(true);
    const d1 = device('https://career.test/');
    d1.s.lives([game(clock - 1000)]);
    const queuedBefore = d1.s.status().queued;
    d1.s.setConsent(true);
    clock += 1000;
    d1.s.lives([game(clock - 5000), game(clock + 10, { mk: 'ffa', slot: 3 }), game(clock + 20, { mk: 'teams', ap: 1 }), game(clock + 30, { mk: 'el' }),
        game(clock + 40, { mk: 'private' }), game(clock + 50, { peak: 2000000 }), game(clock + 60, { mk: 'ffa' })]);
    const q1 = (JSON.parse(d1.ls.get('lmLegacyQueue') || '{}') as { items: Array<{ ns: string; l: unknown[] }> }).items;
    check('LL-C-CONSENT nothing is queued or sent without this login\'s consent or while the service is not deployed (SERVICE is empty in the shipped file); only lives after the consent, of Agar.io modes and Expanding Land, in range, with kind multibox (a unit), assisted (autoplay) or manual',
        core.SERVICE === '' && !offConsent && off.ls.size === 0 && off.sent.length === 0 && queuedBefore === 0 &&
        J(q1.map(x => [x.ns, x.l[4], x.l[5]])) === J([['agario', 'ffa', 'multibox'], ['agario', 'teams', 'assisted'], ['el', 'el', 'manual'], ['agario', 'ffa', 'manual']]) &&
        q1.every(x => /^L\d{13}-\d{1,2}$/.test(String(x.l[0]))) && d1.timers.indexOf(core.SYNC_DELAY_MS) >= 0, q1);

    /* one batch per delay, one namespace per batch, then the rest */
    const r1 = await d1.s.sync();
    const b1 = d1.sent[d1.sent.length - 1];
    const r2 = await d1.s.sync();
    const b2 = d1.sent[d1.sent.length - 1];
    const me1 = ask('GET', 'me?ns=agario', null, A);
    const allA = ((me1.body as { lives: { all: Array<{ kind: string; lives: number }> } }).lives.all);
    check('LL-C-BATCH a sync sends one batch of one namespace (the Agar.io lives first, Expanding Land in the next) and empties what was accepted; the server counts each life once',
        r1 === 'done' && r2 === 'done' && !!b1 && !!b2 && (b1.body as { ns: string }).ns === 'agario' && ((b1.body as { lives: unknown[] }).lives.length === 3) &&
        (b2.body as { ns: string }).ns === 'el' && d1.s.status().queued === 0 && J(allA.map(r => r.kind + r.lives)) === J(['manual1', 'multibox1', 'assisted1']),
        [b1 && b1.body, b2 && b2.body, allA]);

    /* backoff with the same batch id, then exactly once */
    d1.s.lives([game(clock + 100), game(clock + 200)]);
    d1.timers.length = 0;
    d1.reply = () => null;
    await d1.fire();
    const f1 = d1.s.status().state;
    await d1.fire();
    const f2 = d1.s.status().state;
    d1.reply = null;
    await d1.fire();
    const ok3 = d1.s.status(), ok4 = await d1.s.sync();
    const tries = d1.sent.slice(-3).map(x => (x.body as { batch: string }).batch);
    const replay = ask('POST', 'sync', J(d1.sent[d1.sent.length - 1]?.body), A);
    check('LL-C-RETRY a failed send is tried again after 30 s, then 60 s (no burst), with the same batch id; a lost answer sent again is answered as the first and adds nothing',
        f1 === 'retry' && f2 === 'retry' && J(d1.timers) === J([core.RETRY_MS, core.RETRY_MS * 2]) && ok3.state === 'idle' && ok3.queued === 0 && ok4 === 'idle' &&
        new Set(tries).size === 1 && (replay.body as { replayed: boolean }).replayed === true, [f1, f2, ok3, ok4, d1.timers, tries]);

    /* the account changes during a request: the batch stays A's, B sends none of it */
    d1.s.lives([game(clock + 300)]);
    const held: Array<() => void> = [];
    d1.hold = held;
    const pend = d1.s.sync();
    while (!held.length) await new Promise<void>((r) => { setImmediate(r); });
    d1.who = B;
    d1.hold = null;
    (held[0] as () => void)();
    const moved = await pend;
    const bRun = await d1.s.sync();
    const bSent = d1.sent.filter(x => x.user === 'b2' && x.path === 'sync').length;
    d1.who = A;
    const back = await d1.s.sync();
    const sameBatch = (d1.sent[d1.sent.length - 1]?.body as { batch: string }).batch === (d1.sent[d1.sent.length - 2]?.body as { batch: string }).batch;
    check('LL-C-FENCE a login change during a request leaves the batch to its login (B, without consent, sends nothing); A sends it again with the same id when back',
        moved === 'moved' && bRun === 'off' && bSent === 0 && back === 'done' && sameBatch && d1.s.status().queued === 0, [moved, bRun, bSent, back]);

    /* a refusal drops that batch only */
    d1.s.lives([game(clock + 400)]);
    d1.reply = () => ({ status: 400, body: { error: 'invalid batch' } });
    const refused = await d1.s.sync();
    d1.reply = null;
    check('LL-C-REFUSED a batch the server refuses (400) is dropped, never resent', refused === 'refused' && d1.s.status().queued === 0, refused);

    /* the queue bound */
    const many: Array<Record<string, unknown>> = [];
    for (let i = 0; i < core.QUEUE_MAX + 50; i++) many.push(game(clock + 1000 + i));
    d1.s.lives(many);
    const qMax = (JSON.parse(d1.ls.get('lmLegacyQueue') || '{}') as { items: Array<{ l: unknown[] }> }).items;
    check('LL-C-QUEUE the queue keeps at most ' + core.QUEUE_MAX + ' lives (the newest)', qMax.length === core.QUEUE_MAX && qMax[0]?.l[1] === clock + 1050, qMax.length);
    d1.ls.delete('lmLegacyQueue');

    /* awards: two devices of one account read the same ledger; the server counts each award once */
    const awards: Award[] = [];
    for (let day = 1; day <= 24; day++) for (let slot = 1; slot <= 5; slot++) {
        const date = (day <= 31 ? '01-' : '02-') + String(day).padStart(2, '0');
        awards.push({ id: 'agario:u1|2028|' + date + '|' + slot, year: 2028, date, slot, trophies: slot, at: Date.UTC(2028, 0, day, 13), revision: 1 });
    }
    const ledger = (list: Award[]): Daily => ({
        scope: () => 'agario:u1',
        history: (before, limit) => {
            const sorted = list.slice().sort((a, b) => (a.id < b.id ? 1 : -1));
            const from = before === null ? 0 : sorted.findIndex(a => a.id < before);
            const page = from < 0 ? [] : sorted.slice(from, from + limit);
            return Promise.resolve({ scope: 'agario:u1', awards: page, next: from >= 0 && from + limit < sorted.length && page.length ? (page[page.length - 1] as Award).id : null });
        }
    });
    const pc = device('https://career.test/', ledger(awards)), phone = device('https://career.test/', ledger(awards));
    pc.s.setConsent(true); phone.s.setConsent(true);
    const runs: string[] = [];
    for (let i = 0; i < 4; i++) { runs.push(await pc.s.sync()); runs.push(await phone.s.sync()); }
    const meAw = ask('GET', 'me?ns=agario&month=2028-01', null, A);
    const dc = (meAw.body as { challenges: { all: Dc; month: Dc } }).challenges;
    const pages = pc.sent.filter(x => x.path === 'sync').map(x => ((x.body as { awards: unknown[] }).awards || []).length);
    awards.push({ id: 'agario:u1|2028|03-01|1', year: 2028, date: '03-01', slot: 1, trophies: 1, at: clock, revision: 1 });
    const inc = await pc.s.sync();
    const incSent = ((pc.sent[pc.sent.length - 1]?.body as { awards: unknown[] }).awards || []).length;
    const dcAfter = (ask('GET', 'me?ns=agario', null, A).body as { challenges: { all: Dc } }).challenges.all;
    check('LL-C-AWARDS the committed awards go in pages of at most 50 (the newest pages once per page load, then only newer ones); two devices sending the same 120 awards count once: 24 complete days, 360 trophies; a new award adds 1',
        J(pages) === J([50, 50, 20]) && J(dc.all) === J({ trophies: 360, trials: 120, days: 24 }) && inc === 'done' && incSent === 1 &&
        J(dcAfter) === J({ trophies: 361, trials: 121, days: 24 }) && runs.filter(r => r === 'done').length >= 6, [pages, dc, inc, incSent, dcAfter, runs]);
}

careerChecks();
clientChecks().catch((e: unknown) => { check('client checks ran', false, String(e && (e as Error).stack || e)); }).then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exitCode = failed ? 1 : 0;
});