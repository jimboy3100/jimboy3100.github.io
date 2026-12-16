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
interface CareerStore { handle(req: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }): Answer; expire(): { batches: number }; archive(): { archived: number } }
interface CareerModule {
    createCareer(db: unknown, o: { gateKey: string; salt: string; now?: () => number; awardsKept?: number; premiumOf?: (account: string) => boolean }): CareerStore;
    titleFor(season: string, category: string, rank: number, value: number): string;
    seasonEnd(season: string): number;
    competitionRanks(values: readonly number[]): number[];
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
    check('LL-RANK only published profiles are ranked (none before opt-in; a private account is never listed); A and C tie at 15 with rank 1, B is 3 (competition ranks), B\'s own rank is answered beyond the first page with its opaque id and name (the tab marks or adds the own row); the values are labelled reported, never verified; an opaque id, never the account',
        J(privateOnly['rows']) === J([]) && noNick === 400 && xss['nick'] === 'img src=xCee' &&
        rows.length === 2 && rows.every(r => r.rank === 1 && r.value === 15) && J(page2.map(r => [r.rank, r.nick, r.value])) === J([[3, 'Bee', 5]]) &&
        J(r1['own']) === J({ public: true, ranked: true, value: 5, id: (r1['own'] as { id: string }).id, nick: 'Bee', rank: 3 }) && /^[A-Za-z0-9_-]{12}$/.test(String((r1['own'] as { id: string }).id)) &&
        r1['reported'] === true && r1['verified'] === false && r1['total'] === 3 &&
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

    /* LL-R03: the deletion fence: a stale batch, another device and a profile write are refused until an enrol */
    const delAt = clock - 61000;                       /* the delete above ran 61 s ago */
    clock += 1000;
    const stale = call('POST', '/career/v1/sync', B, batch({ scope: 'agario:u2', lives: [life(delAt - 5000, 700, 1000)], awards: [[2028, '03-01', 4, 1, delAt - 5000]] }));
    const staleProfile = call('POST', '/career/v1/profile', B, { public: true, nick: 'Bee' }).status;
    const afterStale = call('GET', '/career/v1/export', B).body;
    const enrolled = call('POST', '/career/v1/sync', B, batch({ enrol: true, scope: 'agario:u2', lives: [life(delAt - 5000, 700, 1000), life(clock - 10, 800, 1000)], awards: [[2028, '03-01', 4, 1, delAt - 5000], [2028, '03-01', 3, 1, clock - 10]] }));
    const next = call('POST', '/career/v1/sync', B, batch({ scope: 'agario:u2', lives: [life(clock - 5, 900, 1000)] })).status;
    const bAfter = (call('GET', '/career/v1/me?ns=agario', B).body['challenges'] as { all: Dc }).all;
    const badEnrol = call('POST', '/career/v1/sync', B, J(batch({})).replace('{', '{"enrol":1,')).status;
    check('LL-R03 a deleted career stays deleted: a stale batch or another device is refused (410, nothing stored) and so is a profile write, until a sync with enrol (the switch turned on again); after it, a life or award from before the delete is refused as old (no re-import), new records count; enrol must be true',
        stale.status === 410 && (stale.body as { deleted: boolean }).deleted === true && staleProfile === 410 && J(afterStale['lives']) === J([]) && afterStale['profile'] === null &&
        enrolled.status === 200 && J(enrolled.body['lives']) === J({ added: 1, duplicate: 0, old: 1 }) && J(enrolled.body['awards']) === J({ added: 1, duplicate: 0, old: 1 }) &&
        next === 200 && J(bAfter) === J({ trophies: 3, trials: 1, days: 0 }) && badEnrol === 400, [stale, staleProfile, enrolled.body, next, bAfter, badEnrol]);

    /* LL-R06: the recent lives are a strict count, also when lives tie at the cut */
    const tieStore = mod.createCareer(new DatabaseSync(':memory:'), { gateKey: 'gate-key', salt: 'salt-t', now: () => clock });
    const ts = (lives: unknown[]): Answer => tieStore.handle({ method: 'POST', path: '/career/v1/sync', query: new URLSearchParams(), headers: { 'x-lm-career-gate': 'gate-key', 'x-lm-career-account': 'google:tie' }, body: J(batch({ lives })), ip: '1' });
    const base = clock - 10 * 86400000, tieLives: unknown[][] = [];
    for (let s = 1; s <= 20; s++) tieLives.push(life(base, 100, 1000, 'ffa', s >= 2 ? 'multibox' : 'manual', s));
    for (let i = 1; i <= mod.LIVES_KEPT - 10; i++) tieLives.push(life(base + i * 1000, 100, 1000));
    for (let i = 0; i < tieLives.length; i += 50) ts(tieLives.slice(i, i + 50));
    const tieExp = tieStore.handle({ method: 'GET', path: '/career/v1/export', query: new URLSearchParams(), headers: { 'x-lm-career-gate': 'gate-key', 'x-lm-career-account': 'google:tie' }, body: '', ip: '1' }).body;
    const kept = (tieExp['lives'] as unknown[]).length, tieAgain = ts([tieLives[0] as unknown[], tieLives[19] as unknown[]]);
    check('LL-R06 the newest ' + mod.LIVES_KEPT + ' lives are kept exactly when 20 lives tie at the cut (10 of them pruned); a tied life sent again, pruned or kept, is refused as old, never counted twice',
        kept === mod.LIVES_KEPT && J(tieAgain.body['lives']) === J({ added: 0, duplicate: 0, old: 2 }), [kept, tieAgain.body]);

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

/* 1b. LL-04 passport and comparison, LL-05 championships, LL-06 mutual friends, LL-07 the Premium hook, on a store
 *     of their own (January 2028: six accounts with full Daily Challenges days) */
function passportChecks(): void {
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const mod = require(path.join(root, 'server', 'lm-server', 'career.js')) as CareerModule;

    /* a version 1 database (before the passport choices) is migrated in place; its published profile stays ranked */
    const old = new DatabaseSync(':memory:');
    old.exec("CREATE TABLE career_meta (name TEXT PRIMARY KEY, value INTEGER NOT NULL); INSERT INTO career_meta VALUES ('schema', 1);" +
        "CREATE TABLE career_profiles (acct TEXT PRIMARY KEY, public_id TEXT NOT NULL UNIQUE, public INTEGER NOT NULL DEFAULT 0, nick TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL);" +
        "INSERT INTO career_profiles VALUES ('x', 'abcdefghijkl', 1, 'Old', 1, 1);");
    mod.createCareer(old, { gateKey: 'g', salt: 's' });
    const cols = (old.prepare('PRAGMA table_info(career_profiles)').all() as Array<{ name: string }>).map(c => c.name);
    const oldRow = old.prepare('SELECT ranked, friends, hide FROM career_profiles').get() as { ranked: number; friends: number; hide: number };
    const schema = (old.prepare("SELECT value FROM career_meta WHERE name = 'schema'").get() as { value: number }).value;
    check('LL-MIGRATE a version 1 career.db gains the passport columns and the withdrawal mark in place (schema 4, with the deletion fence table); a profile published before stays ranked, friends off, nothing hidden, not withdrawn',
        ['ranked', 'friends', 'hide', 'withdrawn'].every(c => cols.indexOf(c) >= 0) && schema === 4 && J(oldRow) === J({ ranked: 1, friends: 0, hide: 0 }), [cols, oldRow, schema]);

    let clock = Date.UTC(2028, 0, 20, 12);
    const store = mod.createCareer(new DatabaseSync(':memory:'), {
        gateKey: 'g', salt: 's4', now: () => clock,
        premiumOf: (a) => { if (a === 'google:boom') throw new Error('entitlement lookup failed'); return a === 'google:p1'; }
    });
    let ip = 0, seq = 0;
    const call = (method: string, route: string, account: string | null, body: unknown = null): Answer => {
        const u = new URL(route, 'http://x');
        const headers: Record<string, string> = { 'x-lm-career-gate': 'g' };
        if (account) headers['x-lm-career-account'] = account;
        return store.handle({ method, path: u.pathname, query: u.searchParams, headers, body: body === null ? '' : J(body), ip: '203.0.113.' + (++ip % 200) });
    };
    const P = ['google:p1', 'google:p2', 'google:p3', 'google:p4', 'google:p5', 'google:p6'] as const;
    const [P1, P2, P3, P4, P5, P6] = P;
    /* n full January days (1..n), 12 days a batch */
    const days = (acct: string, n: number, from = 1): void => {
        const aw: unknown[][] = [];
        for (let d = from; d < from + n; d++) for (let s = 1; s <= 5; s++) aw.push([2028, '01-' + String(d).padStart(2, '0'), s, 1, clock - 1000]);
        for (let i = 0; i < aw.length; i += 60) call('POST', '/career/v1/sync', acct, { v: 1, ns: 'agario', batch: 'pass' + String(++seq).padStart(8, '0'), scope: 'agario:' + acct.slice(7), awards: aw.slice(i, i + 60) });
        clock += 1000;
    };
    days(P1, 14); days(P2, 14); days(P3, 8); days(P4, 4); days(P5, 20); days(P6, 15);
    call('POST', '/career/v1/sync', P1, { v: 1, ns: 'agario', batch: 'passlife0001', lives: [['L' + (clock - 5000) + '-1', clock - 5000, 600000, 9000, 'ffa', 'manual']] });
    call('POST', '/career/v1/profile', P1, { public: true, nick: 'Alpha', hide: ['records'] });
    call('POST', '/career/v1/profile', P2, { public: true, nick: 'Beta' });
    call('POST', '/career/v1/profile', P3, { public: true, nick: 'Gamma' });
    call('POST', '/career/v1/profile', P4, { public: true, nick: 'Del%ta' });
    call('POST', '/career/v1/profile', P5, { public: false, nick: 'Hidden', friends: true });
    const zeta = call('POST', '/career/v1/profile', P6, { public: true, nick: 'Zeta', ranked: false }).body;
    const idOf = (a: string): string => String(((call('GET', '/career/v1/me', a).body['profile']) as { id: string | null }).id);
    const [id1, , id3, id4, id5] = P.map(idOf) as [string, string, string, string, string, string];

    /* LL-04 passport */
    const q = '&period=month&key=2028-01&mode=ffa';
    const pass1 = call('GET', '/career/v1/passport?id=' + id1 + q, null);
    const p1 = pass1.body as { access: string; hidden: string[]; records: unknown; challenges: { period: Dc } | null; history: Array<{ month: string; trophies: number | null }>; rank: number | null; titles: unknown[] };
    const pass3 = call('GET', '/career/v1/passport?id=' + id3 + q, null).body as { records: { period: unknown; all: unknown } };
    const priv = call('GET', '/career/v1/passport?id=' + id5 + q, null).status, unknown = call('GET', '/career/v1/passport?id=AAAAAAAAAAAA' + q, null).status;
    const bad = call('GET', '/career/v1/passport?id=x' + q, null).status;
    const selfP1 = call('GET', '/career/v1/passport?id=' + id1 + q, P1).body as { access: string; records: { period: { peak: number } | null }; shared: Record<string, boolean> };
    check('LL-PASSPORT a published passport opens by its opaque id without a login: a hidden category is null and listed (records), the month\'s challenges, 12 months of history (a month without a record is null, not 0), the trophy rank; a player without lives shows records as unavailable (null); a private, unknown or malformed id is the same 404; no account, provider or scope id in it; the owner sees everything and which categories are shared',
        pass1.status === 200 && p1.access === 'public' && J(p1.hidden) === J(['records']) && p1.records === null && J(p1.challenges && p1.challenges.period) === J({ trophies: 210, trials: 70, days: 14 }) &&
        p1.history.length === 12 && (p1.history[11] as { month: string; trophies: number | null }).month === '2028-01' && (p1.history[11] as { trophies: number | null }).trophies === 210 && (p1.history[0] as { trophies: number | null }).trophies === null &&
        p1.rank === 1 && J(pass3.records) === J({ period: null, all: null }) && priv === 404 && unknown === 404 && bad === 404 &&
        !/google|agario:|acct|"ip"/.test(J(pass1.body)) && selfP1.access === 'self' && !!selfP1.records.period && selfP1.records.period.peak === 9000 && selfP1.shared['records'] === false && selfP1.shared['challenges'] === true,
        [pass1.status, p1.hidden, p1.challenges, p1.rank, pass3.records, priv, unknown, bad, selfP1]);

    const cmp = call('GET', '/career/v1/compare?id=' + id1 + q, P3);
    const cb = cmp.body as { me: { access: string; key: string; mode: string; shared: Record<string, boolean>; challenges: { period: Dc } }; them: { access: string; key: string; mode: string; records: unknown; challenges: { period: Dc } } };
    check('LL-COMPARE compare answers the asker\'s own values (marked self, with what is shared) next to the other\'s, for the same month and mode; the other\'s hidden records stay null; a login is needed; a private passport is 404',
        cmp.status === 200 && cb.me.access === 'self' && cb.them.access === 'public' && cb.me.key === '2028-01' && cb.them.key === '2028-01' && cb.me.mode === 'ffa' && cb.them.mode === 'ffa' &&
        cb.me.shared['records'] === true && cb.them.records === null && cb.me.challenges.period.trophies === 120 && cb.them.challenges.period.trophies === 210 &&
        call('GET', '/career/v1/compare?id=' + id1 + q, null).status === 401 && call('GET', '/career/v1/compare?id=' + id5 + q, P3).status === 404, [cmp.status, cb]);

    /* the details window's answer: everything of one player, by id (public) or self */
    type Det = { access: string; hidden: string[]; firstSeen: number | null; lastActive: number | null; rank: number | null; records: Array<{ ns: string; period: string; mode: string; kind: string; lives: number; peak: number }> | null;
        challenges: { month: Dc; all: Dc; streaks: { complete: { current: number; best: number } }; months: Array<{ month: string; len: number; masks: number[]; total: Dc }> } | null; titles: unknown[] | null; results: unknown[] | null };
    const start = Date.UTC(2028, 0, 20, 12);
    const det1 = call('GET', '/career/v1/details?id=' + id1, null), d1 = det1.body as unknown as Det;
    const self1 = call('GET', '/career/v1/details?self=1', P1).body as unknown as Det;
    const emptyAcct = 'google:p7';
    call('POST', '/career/v1/profile', emptyAcct, { public: true, nick: 'Empty' });
    const d7 = call('GET', '/career/v1/details?id=' + idOf(emptyAcct), null).body as unknown as Det;
    const m0 = d1.challenges ? d1.challenges.months[0] : null;
    check('LL-DETAILS details by the opaque id answer everything of a published player without a login: first seen (the first accepted batch) and last active, the month\'s rank, the Daily Challenges periods and streaks, the 31-slot collection of each month with awards with its totals; a hidden category (records) is null for others but the owner sees it (every namespace, period, mode and kind); a player with no record has null, never 0; a private or unknown id is 404; no account id in it',
        det1.status === 200 && d1.access === 'public' && d1.firstSeen === start && d1.lastActive === start + 6000 && d1.rank === 1 && d1.records === null && J(d1.hidden) === J(['records']) &&
        !!d1.challenges && J(d1.challenges.month) === J({ trophies: 210, trials: 70, days: 14 }) && d1.challenges.streaks.complete.best === 14 && d1.challenges.months.length === 1 &&
        !!m0 && m0.month === '2028-01' && m0.len === 31 && m0.masks.length === 31 && m0.masks.slice(0, 14).every(x => x === 31) && m0.masks.slice(14).every(x => x === 0) && m0.total.trophies === 210 &&
        self1.access === 'self' && !!self1.records && self1.records.some(r => r.ns === 'agario' && r.period === 'all' && r.mode === 'ffa' && r.kind === 'manual' && r.lives === 1 && r.peak === 9000) &&
        d7.firstSeen === null && d7.lastActive === null && d7.challenges === null && J(d7.records) === J([]) && d7.rank === null &&
        call('GET', '/career/v1/details?id=' + id5, null).status === 404 && call('GET', '/career/v1/details?id=AAAAAAAAAAAA', null).status === 404 && call('GET', '/career/v1/details?self=1', null).status === 404 &&
        !/google|agario:|acct/.test(J(d1)), [det1.status, d1, self1.records, d7]);

    const names = (r: Answer): string[] => ((r.body['rows'] || []) as Array<{ nick: string }>).map(x => x.nick);
    check('LL-SEARCH search finds published passports by the start of the nickname only (a login is needed; a private profile is never found; % and _ are literal)',
        call('GET', '/career/v1/search?q=al', null).status === 401 && J(names(call('GET', '/career/v1/search?q=al', P2))) === J(['Alpha']) &&
        J(names(call('GET', '/career/v1/search?q=Del%25', P2))) === J(['Del%ta']) && J(names(call('GET', '/career/v1/search?q=%25a', P2))) === J([]) &&
        J(names(call('GET', '/career/v1/search?q=Hi', P2))) === J([]) && call('GET', '/career/v1/search?q=a', P2).status === 400);

    const rank = call('GET', '/career/v1/rankings?metric=trophies&period=month&key=2028-01', P6).body;
    check('LL-RANKED a published passport that opted out of the rankings (Zeta, 225 trophies) is not ranked and has no own rank, while its passport stays public; ties keep competition ranks',
        J((rank['rows'] as Array<{ rank: number; nick: string }>).map(r => [r.rank, r.nick])) === J([[1, 'Alpha'], [1, 'Beta'], [3, 'Gamma'], [4, 'Del%ta']]) &&
        J(rank['own']) === J({ public: true, ranked: false, value: 225, id: null, nick: null, rank: null }) && zeta['ranked'] === false &&
        call('GET', '/career/v1/passport?id=' + String(zeta['id']) + q, null).status === 200, [rank['rows'], rank['own'], zeta]);

    /* LL-05 championships */
    clock = Date.UTC(2028, 1, 1, 12);                  /* February 1, 12:00: January ended, the grace day runs */
    const early = store.archive().archived;
    clock = Date.UTC(2028, 1, 2, 0, 0, 1);
    const first = store.archive().archived, again = store.archive().archived;
    const res = (cat: string, who: string | null = null): Answer => call('GET', '/career/v1/seasons?season=m2028-01&category=' + cat, who);
    const tro = res('trophies', P4).body, dys = res('days').body;
    const list = call('GET', '/career/v1/seasons', null).body['seasons'] as Array<{ season: string; category: string; entrants: number }>;
    days(P4, 1, 15);                                     /* a late January award after the archive */
    const late = res('trophies').body;
    const p4Titles = (call('GET', '/career/v1/me', P4).body['titles']) as Array<{ season: string; title: string; rank: number }>;
    const p1Titles = (call('GET', '/career/v1/passport?id=' + id1 + q, null).body['titles']) as Array<{ title: string }>;
    const rowsOf = (b: Record<string, unknown>): unknown[] => (b['rows'] as Array<{ rank: number; nick: string | null; value: number; title: string }>).map(r => [r.rank, r.nick, r.value, r.title]);
    check('LL-SEASON January is archived once, a grace day after its UTC end (not before): the ranked published profiles only (the private 300 and the unranked 225 are not entrants), competition ranks with ties sharing gold, the titles of TITLE_RULES (Golden Legend, Silver, Bronze); complete days archived without titles; a second run and a late award change nothing; the titles show in /me and the passport',
        early === 0 && first === 2 && again === 0 && list.length === 2 && list.every(s => s.season === 'm2028-01' && s.entrants === 4) &&
        J(rowsOf(tro)) === J([[1, 'Alpha', 210, 'golden'], [1, 'Beta', 210, 'golden'], [3, 'Gamma', 120, 'silver'], [4, 'Del%ta', 60, 'bronze']]) &&
        J(rowsOf(dys)) === J([[1, 'Alpha', 14, ''], [1, 'Beta', 14, ''], [3, 'Gamma', 8, ''], [4, 'Del%ta', 4, '']]) &&
        J(tro['own']) === J({ rank: 4, value: 60, title: 'bronze' }) && tro['verified'] === false && J(rowsOf(late)) === J(rowsOf(tro)) &&
        p4Titles.length === 1 && (p4Titles[0] as { season: string }).season === 'm2028-01' && (p4Titles[0] as { title: string }).title === 'bronze' && J(p1Titles.map(t => t.title)) === J(['golden']) &&
        call('GET', '/career/v1/seasons?season=m2028-02&category=trophies', null).status === 404 && call('GET', '/career/v1/seasons?season=x&category=trophies', null).status === 400,
        [early, first, again, list, rowsOf(tro), rowsOf(dys), tro['own'], p4Titles, p1Titles]);
    check('LL-TITLES the title rules are deterministic: a month\'s first place needs 150 trophies for Golden Legend (149 is Silver), a year\'s first 1500 for Hall of Fame, the first ten 1000 for Grandmaster; complete days earn no title; competition ranks share equal values; a season ends at its UTC boundary',
        mod.titleFor('m2028-01', 'trophies', 1, 149) === 'silver' && mod.titleFor('m2028-01', 'trophies', 1, 150) === 'golden' && mod.titleFor('m2028-01', 'trophies', 11, 400) === '' &&
        mod.titleFor('y2028', 'trophies', 1, 1500) === 'hall' && mod.titleFor('y2028', 'trophies', 1, 1499) === 'grandmaster' && mod.titleFor('y2028', 'trophies', 10, 1000) === 'grandmaster' &&
        mod.titleFor('y2028', 'trophies', 11, 3000) === '' && mod.titleFor('m2028-01', 'days', 1, 31) === '' &&
        J(mod.competitionRanks([5, 5, 3, 3, 1])) === J([1, 1, 3, 3, 5]) && mod.seasonEnd('m2028-12') === Date.UTC(2029, 0, 1) && mod.seasonEnd('y2028') === Date.UTC(2029, 0, 1) && isNaN(mod.seasonEnd('all')));

    /* hiding titles, and withdrawing after the archive */
    call('POST', '/career/v1/profile', P1, { public: true, nick: 'Alpha', hide: ['records', 'titles'] });
    call('POST', '/career/v1/profile', P3, { public: false, nick: 'Gamma' });
    const hidT = call('GET', '/career/v1/passport?id=' + id1 + q, null).body['titles'];
    const afterW = rowsOf(res('trophies').body);
    check('LL-SEASON-PRIVACY hidden titles are null in the passport; a player who withdrew after the archive keeps the place but its name and id are no longer shown',
        hidT === null && J(afterW) === J([[1, 'Alpha', 210, 'golden'], [1, 'Beta', 210, 'golden'], [3, null, 120, 'silver'], [4, 'Del%ta', 60, 'bronze']]), [hidT, afterW]);

    /* LL-06 mutual friends */
    const fr = (who: string, op: string, id: string): Answer => call('POST', '/career/v1/friends', who, { op, id });
    const off = fr(P3, 'add', id5).status;
    call('POST', '/career/v1/profile', P3, { public: false, nick: 'Gamma', friends: true });
    const pending = fr(P3, 'add', id5).body['state'];
    const inc = call('GET', '/career/v1/friends', P5).body as { incoming: Array<{ nick: string }>; friends: unknown[] };
    const beforeMutual = call('GET', '/career/v1/compare?id=' + id5 + q, P3).status;
    const mutualState = fr(P5, 'add', id3).body['state'];
    const asFriend = call('GET', '/career/v1/compare?id=' + id5 + q, P3).body as { them: { access: string; challenges: { period: Dc } | null } };
    const anonFriend = call('GET', '/career/v1/passport?id=' + id5 + q, null).status;
    call('POST', '/career/v1/profile', P5, { public: false, nick: 'Hidden', friends: true, hide: ['challenges'] });
    const hidden = (call('GET', '/career/v1/compare?id=' + id5 + q, P3).body as { them: { challenges: unknown } }).them.challenges;
    call('POST', '/career/v1/profile', P5, { public: false, nick: 'Hidden', friends: false });
    const optedOut = call('GET', '/career/v1/compare?id=' + id5 + q, P3).status;
    const listOut = (call('GET', '/career/v1/friends', P3).body['friends'] as Array<{ nick: string | null; active: boolean }>);
    call('POST', '/career/v1/profile', P5, { public: false, nick: 'Hidden', friends: true });
    const back = call('GET', '/career/v1/compare?id=' + id5 + q, P3).status;
    fr(P5, 'remove', id3);
    const removed = call('GET', '/career/v1/compare?id=' + id5 + q, P3).status;
    check('LL-FRIENDS a friendship needs both to add each other and both to allow it (off: 409): pending first, then a friend may compare a private passport (no one else may); a hidden category stays hidden from friends; opting out or removing ends the sharing at once (the opted-out friend\'s name is no longer shown)',
        off === 409 && pending === 'pending' && J(inc.incoming.map(x => x.nick)) === J(['Gamma']) && beforeMutual === 404 && mutualState === 'friends' &&
        asFriend.them.access === 'friend' && !!asFriend.them.challenges && asFriend.them.challenges.period.trophies === 300 && anonFriend === 404 &&
        hidden === null && optedOut === 404 && J(listOut) === J([{ id: id5, nick: null, active: false }]) && back === 200 && removed === 404,
        [off, pending, inc, beforeMutual, mutualState, asFriend.them, anonFriend, hidden, optedOut, listOut, back, removed]);

    call('POST', '/career/v1/profile', P1, { public: true, nick: 'Alpha', friends: true });
    call('POST', '/career/v1/profile', P4, { public: true, nick: 'Del%ta', friends: true });
    const blocked = fr(P1, 'block', id4).body['state'];
    const silent = fr(P4, 'add', id1).body['state'];
    const p1Inc = (call('GET', '/career/v1/friends', P1).body['incoming'] as unknown[]).length;
    check('LL-BLOCK a block drops their request and refuses the next ones without telling (pending); it never shows in the blocker\'s requests',
        blocked === 'blocked' && silent === 'pending' && p1Inc === 0, [blocked, silent, p1Inc]);

    /* deletion: friendships both ways and the archived places go; the other places stay as archived */
    fr(P3, 'add', id5); fr(P5, 'add', id3);
    call('POST', '/career/v1/delete', P5);
    call('POST', '/career/v1/delete', P4);
    const p3List = call('GET', '/career/v1/friends', P3).body as { friends: unknown[]; outgoing: unknown[] };
    const afterDel = rowsOf(res('trophies').body);
    check('LL-DELETE deleting an account removes its friendships both ways and its archived places; the others keep their archived ranks',
        p3List.friends.length === 0 && p3List.outgoing.length === 0 && J(afterDel) === J([[1, 'Alpha', 210, 'golden'], [1, 'Beta', 210, 'golden'], [3, null, 120, 'silver']]), [p3List, afterDel]);

    /* LL-07: the Premium hook only tells /me; nothing ranks or archives by it */
    const prem = (a: string): unknown => (call('GET', '/career/v1/me', a).body['premium'] as { verified: boolean }).verified;
    const rk = call('GET', '/career/v1/rankings?metric=trophies&period=month&key=2028-01', P1).body;
    check('LL-PREMIUM the verified entitlement hook marks only /me (premium.verified; a failing check is false); Alpha (Premium) and Beta (free) tie with the same rank and the same Golden Legend title; no ranking or season answer carries Premium',
        prem(P1) === true && prem(P2) === false && prem('google:boom') === false && !J(rk).includes('premium') && !J(res('trophies').body).includes('premium') &&
        call('GET', '/career/v1/passport?self=1&period=year&key=2028', P2).body['access'] === 'self' && call('GET', '/career/v1/passport?self=1', null).status === 404 &&
        J((rk['rows'] as Array<{ rank: number }>).slice(0, 2).map(r => r.rank)) === J([1, 1]), [prem(P1), prem(P2), rk['rows']]);
}

/* 1c. the closing audit of #259 (LL-R14, LL-R15, LL-R24, LL-R25) on a store of its own */
function auditServerChecks(): void {
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const crypto = require('crypto') as typeof import('crypto');
    const mod = require(path.join(root, 'server', 'lm-server', 'career.js')) as CareerModule;
    let clock = Date.UTC(2028, 1, 10, 12);
    const db = new DatabaseSync(':memory:');
    const store = mod.createCareer(db, { gateKey: 'gate-key', salt: 'salt-9', now: () => clock });
    const acctOf = (account: string): string => crypto.createHash('sha256').update('salt-9|' + account).digest('hex').slice(0, 40);
    let ip = 0, seq = 0;
    const call = (method: string, route: string, account: string | null, body: unknown = null): Answer => {
        const u = new URL(route, 'http://x');
        const headers: Record<string, string> = { 'x-lm-career-gate': 'gate-key' };
        if (account) headers['x-lm-career-account'] = account;
        return store.handle({ method, path: u.pathname, query: u.searchParams, headers, body: body === null ? '' : J(body), ip: '203.0.113.' + (++ip % 200) });
    };
    const batch = (o: Record<string, unknown>): Record<string, unknown> => ({ v: 1, ns: 'agario', batch: 'audit' + String(++seq).padStart(8, '0'), ...o });

    /* LL-R15: two lives that end in the same millisecond on the same slot (two tabs or devices) are two lives; the
     * id of the clients before stays valid; a malformed key is refused */
    const t = clock - 60000;
    const two = call('POST', '/career/v1/sync', 'google:r15', batch({ lives: [['L' + t + '-1-0a1b2c3d', t, 60000, 900, 'ffa', 'manual'], ['L' + t + '-1-99887766', t, 30000, 400, 'ffa', 'manual'], ['L' + (t + 1) + '-1', t + 1, 1000, 100, 'ffa', 'manual']] }));
    const bad = call('POST', '/career/v1/sync', 'google:r15', batch({ lives: [['L' + t + '-1-XYZ', t, 1000, 100, 'ffa', 'manual']] }));
    check('LL-R15 two lives ending in the same millisecond on one slot with their own keys are both counted; the old id form is still accepted; a malformed key is refused (400)',
        two.status === 200 && J(two.body['lives']) === J({ added: 3, duplicate: 0, old: 0 }) && bad.status === 400, [two.body, bad.body]);

    /* LL-R24: a ranked player's new batch drops the cached pages of its namespace: the list, the own place and the
     * details agree right after it (the cache no longer shows the old order for up to 60 s) */
    const A = 'google:r24a', B = 'google:r24b';
    const aw = (date: string, slots: number[]): unknown[] => slots.map(s => [2028, date, s, 1, clock - 1000]);
    call('POST', '/career/v1/sync', A, batch({ scope: 'agario:r24a', awards: aw('02-01', [1, 2]) }));
    call('POST', '/career/v1/sync', B, batch({ scope: 'agario:r24b', awards: aw('02-01', [1, 2, 3, 4]) }));
    call('POST', '/career/v1/profile', A, { public: true, nick: 'Alpha', ranked: true });
    call('POST', '/career/v1/profile', B, { public: true, nick: 'Beta', ranked: true });
    const before = call('GET', '/career/v1/rankings?metric=trophies&period=month&limit=50', A).body as { rows: Array<{ rank: number; nick: string; value: number }>; own: { rank: number; value: number } };
    clock += 5000;
    call('POST', '/career/v1/sync', A, batch({ scope: 'agario:r24a', awards: aw('02-02', [1, 2, 3, 4, 5]).concat(aw('02-03', [1, 2, 3, 4, 5])) }));
    const after = call('GET', '/career/v1/rankings?metric=trophies&period=month&limit=50', A).body as { rows: Array<{ rank: number; nick: string; value: number }>; own: { rank: number; value: number } };
    const ownRow = after.rows.find(r => r.nick === 'Alpha');
    const det = call('GET', '/career/v1/details?self=1', A).body as { rank: number };
    check('LL-R24 after a ranked player\'s batch the list read next agrees with the own place and the details (rank 1, 33 points), not the cached order of before',
        before.own.rank === 2 && !!ownRow && ownRow.rank === 1 && ownRow.value === 33 && after.own.rank === 1 && after.own.value === 33 && det.rank === 1,
        [before.rows, before.own, after.rows, after.own, det.rank]);

    /* LL-R25: a season with 105 ranked entrants keeps every place: the 105th sees its own place; the public pages
     * cover the first 100 */
    const ins = db.prepare('INSERT INTO career_profiles(acct, public_id, public, nick, created, updated, ranked) VALUES (?, ?, 1, ?, 0, 0, 1)');
    const dcIns = db.prepare('INSERT INTO career_dc(acct, period, trophies, trophies_at, trials, days, days_at) VALUES (?, ?, ?, ?, 1, 0, 0)');
    for (let i = 1; i <= 105; i++) { const a = acctOf('google:p' + i); ins.run(a, 'pid' + String(i).padStart(9, '0'), 'P' + i); dcIns.run(a, 'm2028-01', 200 - i, i); }
    clock = Date.UTC(2028, 1, 3, 12);
    store.archive();
    const last = call('GET', '/career/v1/details?self=1', 'google:p105').body as { results: Array<{ season: string; rank: number }> | null };
    const page = call('GET', '/career/v1/seasons?season=m2028-01&category=trophies&offset=99&limit=50', null).body as { total: number; entrants: number; rows: unknown[] };
    check('LL-R25 every entrant\'s championship place is kept: the 105th of 105 sees its place (#105) in its details; the public season pages cover the first 100 of the 105 entrants',
        !!last.results && last.results.some(r => r.season === 'm2028-01' && r.rank === 105) && page.total === 100 && page.entrants === 105 && page.rows.length === 1,
        [last.results, page.total, page.entrants, page.rows.length]);

    /* LL-R14: the whole career's counts: more months than the newest 60 shown, a complete month and a best streak
     * older than 4000 day rows, and more archived places than the newest 48 shown */
    const L = 'google:r14', la = acctOf(L);
    const dayIns = db.prepare('INSERT INTO career_days(acct, year, date, mask, first_at, complete_at) VALUES (?, ?, ?, ?, 0, NULL)');
    const months = new Set<string>();
    const put = (d: Date, mask: number): void => { const y = d.getUTCFullYear(), md = String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); dayIns.run(la, y, md, mask); months.add(y + '-' + md.slice(0, 2)); };
    for (let d = 1; d <= 29; d++) put(new Date(Date.UTC(2004, 1, d)), 31);              /* February 2004: a complete month, a 29-day streak */
    for (let i = 0; i < 4000; i++) put(new Date(Date.UTC(2006, 0, 1) + i * 2 * 86400000), 1);
    dcIns.run(la, 'all', 1, 1);
    const resIns = db.prepare("INSERT INTO career_results(season, category, acct, rank, value, reached, title) VALUES (?, 'trophies', ?, 1, 1, 0, '')");
    for (let i = 0; i < 50; i++) resIns.run('m' + (2020 + Math.floor(i / 12)) + '-' + String(1 + (i % 12)).padStart(2, '0'), la);
    clock = Date.UTC(2028, 1, 10, 12);
    const d14 = call('GET', '/career/v1/details?self=1', L).body as { challenges: { monthsAll?: number; fullMonths?: number; months: unknown[]; streaks: { complete: { best: number } } }; results: unknown[]; resultsAll?: number };
    check('LL-R14 the details count the whole career: ' + months.size + ' months with awards (60 collections shown), 1 complete month, the best complete-day streak (29) older than 4000 day rows, 50 archived places (48 shown)',
        d14.challenges.monthsAll === months.size && d14.challenges.months.length === 60 && d14.challenges.fullMonths === 1 && d14.challenges.streaks.complete.best === 29 &&
        d14.results.length === 48 && d14.resultsAll === 50, [d14.challenges.monthsAll, months.size, d14.challenges.fullMonths, d14.challenges.streaks.complete, d14.results.length, d14.resultsAll]);
}

/* 2. the client sync over a fake environment whose requests go to a real career store (the proxy is played by
 *    the fake: the login's user becomes the verified account) */
interface Login { user: string; auth: string; session?: string }
interface Award { id: string; year: number; date: string; slot: number; trophies: number; at: number; revision?: number }
interface Daily { scope(): string; history(before: string | null, limit: number): Promise<{ scope: string; awards: Award[]; next: string | null }>; epoch?(): number }
type Reply = { status: number; body: unknown } | null;
interface Env {
    service: string; now(): number; login(): Login | null; enabled(): boolean; disable(): void; nick(): string; save(v: unknown): boolean;
    read(k: string): unknown; write(k: string, v: unknown): boolean;
    request(method: string, path: string, body: string | null, login: Login | null): Promise<Reply>;
    daily(): Daily | null; timer(fn: () => void, ms: number): unknown; clear(h: unknown): void; synced?(): void;
}
interface Sync {
    lives(games: unknown[], who?: Login | null): void; sync(): Promise<string>; soon(ms: number): void; status(): { state: string; queued: number; consent: boolean; hide?: string };
    setEnabled(on: boolean): boolean; data(kind: string): Promise<string>; resume?(): void; ledger?(): void;
}
interface Core { make(env: Env): Sync; summaryOf(d: unknown): Record<string, number | string | null>; hash(s: string): string; SERVICE: string; SYNC_DELAY_MS: number; RETRY_MS: number; QUEUE_MAX: number; LIVES_PER_BATCH: number }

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
    function device(service: string, ledger: Daily | null = null, first: Login | null = A, shared: Map<string, string> | null = null) {
        const ls = shared || new Map<string, string>(), timers: number[] = [], fns: Array<() => void> = [], sent: Array<{ path: string; body: Record<string, unknown> | null; user: string }> = [];
        let who: Login | null = first, on = true, disabled = 0, saves = 0, synced = 0, failKey = '';
        let hold: Array<() => void> | null = null;
        let reply: ((m: string, p: string, b: string | null, w: Login | null) => Reply) | null = null;
        const env: Env = {
            service, now: () => clock, login: () => who, enabled: () => on, disable: () => { on = false; disabled++; }, nick: () => (who ? 'Nick' + who.user : ''), save: () => { saves++; return true; },
            read: (k) => ls.has(k) ? JSON.parse(ls.get(k) as string) : null,
            write: (k, v) => { if (k === failKey) return false; ls.set(k, JSON.stringify(v)); return true; }, synced: () => { synced++; },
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
        const syncs = (): Array<{ path: string; body: Record<string, unknown> | null; user: string }> => sent.filter(x => x.path === 'sync');
        return {
            s, ls, timers, sent, syncs, fire, get disabled() { return disabled; }, get saves() { return saves; }, get synced() { return synced; }, set failKey(k: string) { failKey = k; }, set on(v: boolean) { on = v; },
            set who(l: Login | null) { who = l; }, set reply(f: typeof reply) { reply = f; }, set hold(h: Array<() => void> | null) { hold = h; }
        };
    }
    const game = (t: number, o: Record<string, unknown> = {}): Record<string, unknown> => ({ src: 'lm', t, ms: 120000, peak: 4000, mk: 'ffa', ...o });
    const tick = async (): Promise<void> => { for (let i = 0; i < 5; i++) await new Promise<void>((r) => { setImmediate(r); }); };

    /* participation on by default; the switched-off service or setting sends nothing */
    const off = device('');
    off.s.lives([game(clock)]);
    const offSetting = device('https://career.test/');
    offSetting.on = false;
    offSetting.s.lives([game(clock + 1)]);
    const offRun = await offSetting.s.sync();
    const d1 = device('https://career.test/');
    d1.s.lives([game(clock - 120000)]);
    const queuedBefore = d1.s.status().queued;
    clock += 1000;
    d1.s.lives([game(clock - 5000), game(clock + 10, { mk: 'ffa', slot: 3 }), game(clock + 20, { mk: 'teams', ap: 1 }), game(clock + 30, { mk: 'el' }),
        game(clock + 40, { mk: 'private' }), game(clock + 50, { peak: 2000000 }), game(clock + 60, { mk: 'ffa' })]);
    const q1 = (JSON.parse(d1.ls.get('lmLegacyQueue') || '{}') as { items: Array<{ ns: string; l: unknown[] }> }).items;
    check('LL-C-DEFAULT a logged-in player is enrolled by default (the setting legendRanking, on): his lives from the enrolment on are queued, of Agar.io modes and Expanding Land, in range, with kind multibox (a unit), assisted (autoplay) or manual; nothing is queued or sent while the service (SERVICE empty) or the setting is off; the shipped file names the gated route https://api.legendmod.ml/career/v1/',
        core.SERVICE === 'https://api.legendmod.ml/career/v1/' && off.ls.size === 0 && off.sent.length === 0 && offSetting.sent.length === 0 && offSetting.ls.size === 0 && offRun === 'off' && queuedBefore === 0 &&
        J(q1.map(x => [x.ns, x.l[4], x.l[5]])) === J([['agario', 'ffa', 'multibox'], ['agario', 'teams', 'assisted'], ['el', 'el', 'manual'], ['agario', 'ffa', 'manual']]) &&
        q1.every(x => /^L\d{13}-\d{1,2}-[0-9a-f]{8}$/.test(String(x.l[0]))) && d1.timers.indexOf(core.SYNC_DELAY_MS) >= 0, q1);

    /* one batch per delay, one namespace per batch, then the rest; the profile is published under the game nick */
    const r1 = await d1.s.sync();
    const b1 = d1.syncs()[d1.syncs().length - 1];
    const r2 = await d1.s.sync();
    const b2 = d1.syncs()[d1.syncs().length - 1];
    const me1 = ask('GET', 'me?ns=agario', null, A);
    const allA = ((me1.body as { lives: { all: Array<{ kind: string; lives: number }> } }).lives.all);
    const prof = (me1.body as { profile: { public: boolean; nick: string; ranked: boolean } }).profile;
    const profPosts = d1.sent.filter(x => x.path === 'profile').length;
    check('LL-C-BATCH a sync sends one batch of one namespace (the Agar.io lives first, Expanding Land in the next) and empties what was accepted; the server counts each life once; after the first batch the profile is published and ranked under the game nick, once per page',
        r1 === 'done' && r2 === 'done' && !!b1 && !!b2 && (b1.body as { ns: string }).ns === 'agario' && ((b1.body as { lives: unknown[] }).lives.length === 3) &&
        (b2.body as { ns: string }).ns === 'el' && d1.s.status().queued === 0 && J(allA.map(r => r.kind + r.lives)) === J(['manual1', 'multibox1', 'assisted1']) &&
        prof.public === true && prof.nick === 'Nicka1' && prof.ranked === true && profPosts === 1,
        [b1 && b1.body, b2 && b2.body, allA, prof, profPosts]);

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
    const tries = d1.syncs().slice(-3).map(x => (x.body as { batch: string }).batch);
    const replay = ask('POST', 'sync', J(d1.syncs()[d1.syncs().length - 1]?.body), A);
    check('LL-C-RETRY a failed send is tried again after 30 s, then 60 s (no burst), with the same batch id; a lost answer sent again is answered as the first and adds nothing',
        f1 === 'retry' && f2 === 'retry' && J(d1.timers) === J([core.RETRY_MS, core.RETRY_MS * 2]) && ok3.state === 'idle' && ok3.queued === 0 && ok4 === 'idle' &&
        new Set(tries).size === 1 && (replay.body as { replayed: boolean }).replayed === true, [f1, f2, ok3, ok4, d1.timers, tries]);

    /* the account changes during a request: the batch stays A's, B sends none of it */
    d1.s.lives([game(clock + 300)]);
    const held: Array<() => void> = [];
    d1.hold = held;
    const pend = d1.s.sync();
    while (!held.length) await tick();
    d1.who = B;
    d1.hold = null;
    (held[0] as () => void)();
    const moved = await pend;
    const bRun = await d1.s.sync();
    const bSent = d1.syncs().filter(x => x.user === 'b2').length;
    d1.who = A;
    const back = await d1.s.sync();
    const aSyncs = d1.syncs();
    const sameBatch = (aSyncs[aSyncs.length - 1]?.body as { batch: string }).batch === (aSyncs[aSyncs.length - 2]?.body as { batch: string }).batch;
    check('LL-C-FENCE a login change during a request leaves the batch to its login (B, with nothing of his own, sends no batch); A sends it again with the same id when back',
        moved === 'moved' && bRun === 'idle' && bSent === 0 && back === 'done' && sameBatch && d1.s.status().queued === 0, [moved, bRun, bSent, back]);

    /* LL-R04: lives handed over with another login than the current one are dropped */
    d1.s.lives([game(clock + 350)], B);
    const r04 = d1.s.status().queued;
    d1.s.lives([game(clock + 360)], A);
    check('LL-R04 the lives analytics.js stored go only to the login that was current when they were stored: handed over after a login change, they are dropped (another account never takes them)',
        r04 === 0 && d1.s.status().queued === 1, [r04, d1.s.status().queued]);
    await d1.s.sync();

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
        const date = '01-' + String(day).padStart(2, '0');
        awards.push({ id: 'agario:u1|2028|' + date + '|' + slot, year: 2028, date, slot, trophies: slot, at: Date.UTC(2028, 0, day, 13), revision: 1 });
    }
    const ledger = (list: Award[], scope = 'agario:u1', gate: Array<() => void> | null = null): Daily => ({
        scope: () => scope,
        history: (before, limit) => {
            const sorted = list.slice().sort((a, b) => (a.id < b.id ? 1 : -1));
            const from = before === null ? 0 : sorted.findIndex(a => a.id < before);
            const page = from < 0 ? [] : sorted.slice(from, from + limit);
            const out = { scope, awards: page, next: from >= 0 && from + limit < sorted.length && page.length ? (page[page.length - 1] as Award).id : null };
            return gate ? new Promise((res) => { gate.push(() => res(out)); }) : Promise.resolve(out);
        }
    });
    const pc = device('https://career.test/', ledger(awards)), phone = device('https://career.test/', ledger(awards));
    const runs: string[] = [];
    for (let i = 0; i < 4; i++) { runs.push(await pc.s.sync()); runs.push(await phone.s.sync()); }
    const meAw = ask('GET', 'me?ns=agario&month=2028-01', null, A);
    const dc = (meAw.body as { challenges: { all: Dc; month: Dc } }).challenges;
    const pages = pc.syncs().map(x => ((x.body as { awards: unknown[] }).awards || []).length);
    awards.push({ id: 'agario:u1|2028|03-01|1', year: 2028, date: '03-01', slot: 1, trophies: 1, at: clock, revision: 1 });
    const inc = await pc.s.sync();
    const incSent = ((pc.syncs()[pc.syncs().length - 1]?.body as { awards: unknown[] }).awards || []).length;
    const dcAfter = (ask('GET', 'me?ns=agario', null, A).body as { challenges: { all: Dc } }).challenges.all;
    check('LL-C-AWARDS the committed awards go in pages of at most 50 (the newest pages once per page load, each page moved on only after its acknowledgement, then only awards not acknowledged yet); two devices sending the same 120 awards count once: 24 complete days, 360 trophies; a new award adds 1',
        J(pages) === J([50, 50, 20]) && J(dc.all) === J({ trophies: 360, trials: 120, days: 24 }) && inc === 'done' && incSent === 1 &&
        J(dcAfter) === J({ trophies: 361, trials: 121, days: 24 }) && runs.filter(r => r === 'done').length >= 6, [pages, dc, inc, incSent, dcAfter, runs]);

    /* LL-R02: an award committed later for a lower slot of the same day (an id below the ones sent) is still sent */
    const C: Login = { user: 'c3', auth: 'google:tokC', session: '1:0' };
    const cAwards: Award[] = [{ id: 'agario:u7|2028|03-01|5', year: 2028, date: '03-01', slot: 5, trophies: 5, at: clock, revision: 1 }];
    const cDev = device('https://career.test/', ledger(cAwards, 'agario:u7'), C);
    const c1 = await cDev.s.sync(), cIdle = await cDev.s.sync();
    cAwards.push({ id: 'agario:u7|2028|03-01|2', year: 2028, date: '03-01', slot: 2, trophies: 2, at: clock + 5, revision: 1 });
    cAwards.push({ id: 'agario:u7|2028|02-27|4', year: 2028, date: '02-27', slot: 4, trophies: 4, at: clock + 6, revision: 1 });
    const c2 = await cDev.s.sync();
    const cSent = cDev.syncs().map(x => ((x.body as { awards: number[][] }).awards || []).map(a => a[1] + '|' + a[2]));
    const cAll = (ask('GET', 'me?ns=agario', null, C).body as { challenges: { all: Dc } }).challenges.all;
    check('LL-R02 what was sent is remembered by award id, not by id order: after slot 5 of a day, a later slot 2 of the same day and an older day\'s award merged in are sent in the next batch; nothing is sent twice',
        c1 === 'done' && cIdle === 'idle' && c2 === 'done' && J(cSent) === J([['03-01|5'], ['03-01|2', '02-27|4']]) && J(cAll) === J({ trophies: 11, trials: 3, days: 0 }), [c1, cIdle, c2, cSent, cAll]);

    /* LL-R01: switching off while the ledger read is pending cancels the continuation: nothing is sent */
    const gate: Array<() => void> = [];
    const E: Login = { user: 'e5', auth: 'google:tokE', session: '1:0' };
    const eDev = device('https://career.test/', ledger([{ id: 'agario:u9|2028|03-01|1', year: 2028, date: '03-01', slot: 1, trophies: 1, at: clock, revision: 1 }], 'agario:u9', gate), E);
    const ePend = eDev.s.sync();
    while (!gate.length) await tick();
    eDev.on = false;
    const eOff = eDev.s.setEnabled(false);
    (gate.shift() as () => void)();
    const eEnd = await ePend;
    const eQueue = JSON.parse(eDev.ls.get('lmLegacyQueue') || '{}') as { pending: unknown };
    check('LL-R01 the switch going off while a ledger read is pending ends that sync at once: no batch is stored or sent, the state stays off (a continuation of before never uploads)',
        eOff === true && eEnd === 'cancelled' && eDev.syncs().length === 0 && !eQueue.pending && eDev.s.status().state === 'off', [eEnd, eDev.syncs().length, eQueue, eDev.s.status()]);

    /* LL-R03: delete from the privacy page link: the fence, the switch off, no resurrection by a reload or another device */
    const F: Login = { user: 'f6', auth: 'google:tokF', session: '1:0' };
    const fAwards: Award[] = [{ id: 'agario:u8|2028|03-01|3', year: 2028, date: '03-01', slot: 3, trophies: 3, at: clock - 100, revision: 1 }];
    const fDev = device('https://career.test/', ledger(fAwards, 'agario:u8'), F);
    const other = device('https://career.test/', ledger(fAwards, 'agario:u8'), F);
    other.s.lives([game(clock + 5)]);
    await fDev.s.sync();
    const before = (ask('GET', 'me?ns=agario', null, F).body as { challenges: { all: Dc } }).challenges.all;
    clock += 1000;
    const del = await fDev.s.data('delete');
    const reload = device('https://career.test/', ledger(fAwards, 'agario:u8'), F, fDev.ls);
    const reloadRun = await reload.s.sync(), reloadSyncs = reload.syncs().length;
    const otherRun = await other.s.sync();
    const afterDel = ask('GET', 'export', null, F).body as { days: unknown[]; lives: unknown[] };
    clock += 1000;
    reload.on = true;
    reload.s.setEnabled(true);
    const enrolRun = await reload.s.sync();
    const enrolBody = reload.syncs()[reload.syncs().length - 1];
    fAwards.push({ id: 'agario:u8|2028|03-01|4', year: 2028, date: '03-01', slot: 4, trophies: 4, at: clock + 10, revision: 1 });
    const newRun = await reload.s.sync();
    const fAll = (ask('GET', 'me?ns=agario', null, F).body as { challenges: { all: Dc } }).challenges.all;
    check('LL-R03 a delete sets this login\'s fence and the switch off: a reload sends nothing, another device that still has the switch on is refused (410) and fences itself (its waiting lives dropped, its switch off); turning the switch on again is a new enrolment (enrol: true) that sends only awards committed from then on',
        J(before) === J({ trophies: 3, trials: 1, days: 0 }) && del === 'deleted' && fDev.disabled === 1 && reloadRun === 'off' && reloadSyncs === 0 &&
        otherRun === 'deleted' && other.disabled === 1 && other.s.status().queued === 0 && J(afterDel.days) === J([]) && J(afterDel.lives) === J([]) &&
        enrolRun === 'idle' && !enrolBody && newRun === 'done' && (reload.syncs()[0]?.body as { enrol?: boolean }).enrol === true && J(fAll) === J({ trophies: 4, trials: 1, days: 0 }),
        [before, del, reloadRun, otherRun, other.disabled, afterDel, enrolRun, newRun, reload.syncs().map(x => x.body), fAll]);

    /* LL-R07: the switch goes off while the publication is on its way: the withdrawal is what the server keeps */
    const G: Login = { user: 'g7', auth: 'google:tokG', session: '1:0' };
    const gDev = device('https://career.test/', null, G);
    gDev.s.lives([game(clock + 7)]);
    const gHeld: Array<() => void> = [];
    gDev.hold = gHeld;
    const gRun = gDev.s.sync();
    while (!gHeld.length) await tick();
    (gHeld.shift() as () => void)();                 /* the batch is answered */
    while (!gHeld.length) await tick();              /* the publication (public: true) is on its way, unanswered */
    gDev.on = false;
    gDev.s.setEnabled(false);
    await tick();
    /* the withdrawal is answered first when it was already sent (the review's order), then the older publication */
    if (gHeld.length >= 2) { (gHeld.splice(1, 1)[0] as () => void)(); await tick(); }
    gDev.hold = null;
    (gHeld.shift() as () => void)();
    await gRun;
    for (let i = 0; i < 3 && gHeld.length; i++) { (gHeld.shift() as () => void)(); await tick(); }
    await tick();
    const gProfile = (ask('GET', 'me?ns=agario', null, G).body as { profile: { public: boolean } }).profile;
    const gPosts = gDev.sent.filter(x => x.path === 'profile').map(x => (x.body as { public: boolean }).public);
    const gHide = gDev.s.status().hide;
    check('LL-R07 the switch going off while the publication is on its way: the withdrawal is sent after the publication was answered, so the service keeps the profile hidden (public false) and the withdrawal is confirmed',
        gProfile.public === false && J(gPosts) === J([true, false]) && gHide === '', [gProfile, gPosts, gHide]);

    /* LL-R07: a failed withdrawal is kept, tried again (no burst), reported failed; a reload sends it; no tab publishes meanwhile */
    const H: Login = { user: 'h8', auth: 'google:tokH', session: '1:0' };
    const hDev = device('https://career.test/', null, H);
    hDev.s.lives([game(clock + 8)]);
    await hDev.s.sync();
    const hWasPublic = (ask('GET', 'me?ns=agario', null, H).body as { profile: { public: boolean } }).profile.public;
    hDev.reply = (m, p, b, w) => (p === 'profile' ? { status: 503, body: null } : ask(m, p, b, w));
    hDev.timers.length = 0;
    hDev.on = false;
    hDev.s.setEnabled(false);
    await tick();
    const hFirst = hDev.s.status().hide;
    for (let i = 0; i < 4; i++) await hDev.fire();
    const hFailed = hDev.s.status().hide, hTimers = hDev.timers.slice();
    const tab2 = device('https://career.test/', null, H, hDev.ls);
    tab2.s.lives([game(clock + 9)]);
    await tab2.s.sync();
    const tab2Public = tab2.sent.filter(x => x.path === 'profile').length;
    const reload2 = device('https://career.test/', null, H, hDev.ls);
    reload2.on = false;
    if (reload2.s.resume) reload2.s.resume();
    for (let i = 0; i < 3; i++) await tick();
    const hAfter = (ask('GET', 'me?ns=agario', null, H).body as { profile: { public: boolean } }).profile.public;
    check('LL-R07 a failed withdrawal is said so: waiting while it is tried again after 30 s, 60 s, 120 s, 240 s (no burst), then failed; while it waits, another tab of the login publishes nothing; a reload sends it again and the service confirms it (hidden)',
        hWasPublic === true && hFirst === 'pending' && J(hTimers) === J([core.RETRY_MS, core.RETRY_MS * 2, core.RETRY_MS * 4, core.RETRY_MS * 8]) && hFailed === 'failed' &&
        tab2Public === 0 && hAfter === false && reload2.s.status().hide === '', [hWasPublic, hFirst, hTimers, hFailed, tab2Public, hAfter, reload2.s.status()]);

    /* LL-R08: a fully acknowledged newest page does not end the pass: the older page's award goes in the same sync */
    const K: Login = { user: 'k9', auth: 'google:tokK', session: '1:0' };
    const kAwards: Award[] = [];
    for (let day = 1; day <= 12; day++) for (let slot = 1; slot <= 5; slot++) {
        const date = '01-' + String(day).padStart(2, '0');
        kAwards.push({ id: 'agario:u10|2028|' + date + '|' + slot, year: 2028, date, slot, trophies: slot, at: Date.UTC(2028, 0, day, 13), revision: 1 });
    }
    const kDev = device('https://career.test/', ledger(kAwards, 'agario:u10'), K);
    const newest = kAwards.slice().sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 50).map(a => a.id);
    kDev.ls.set('lmLegacyQueue', J({ v: 1, items: [], pending: null, acked: { [core.hash('k9') + '|agario:u10']: newest } }));
    const kRun = await kDev.s.sync();
    const kSent = kDev.syncs().map(x => ((x.body as { awards: unknown[] }).awards || []).length);
    check('LL-R08 the award pass reads on past a page with nothing to send (all 50 acknowledged): the older page\'s 10 awards go in the same sync, not after another trigger',
        kRun === 'done' && J(kSent) === J([10]), [kRun, kSent]);

    /* LL-R09: an export answered after a login change is not saved */
    const xDev = device('https://career.test/', null, A);
    const xHeld: Array<() => void> = [];
    xDev.hold = xHeld;
    const xPend = xDev.s.data('export');
    while (!xHeld.length) await tick();
    xDev.who = B;
    xDev.hold = null;
    (xHeld[0] as () => void)();
    const xEnd = await xPend;
    xDev.who = A;
    const xOk = await xDev.s.data('export');
    check('LL-R09 an export answered after the login changed is not saved (cancelled); the same login\'s export is saved',
        xEnd === 'cancelled' && xOk === 'exported' && xDev.saves === 1, [xEnd, xOk, xDev.saves]);

    /* LL-R22: the first life of a default-on player (stored 250 ms before its hand-over enrols him) is queued */
    const L1: Login = { user: 'l11', auth: 'google:tokL', session: '1:0' };
    const lDev = device('https://career.test/', null, L1);
    lDev.s.lives([game(clock - 250)]);
    const lFirst = lDev.s.status().queued;
    lDev.s.lives([game(clock - 90000)]);
    check('LL-R22 the first life of a default-on player, stored just before the hand-over that enrols him, is queued (not left out); a life older than the enrolment stays out',
        lFirst === 1 && lDev.s.status().queued === 1, [lFirst, lDev.s.status().queued]);

    /* LL-R26: off (withdrawn), signed out, on again, signed in: a new enrolment, awards only from then on */
    const M: Login = { user: 'm12', auth: 'google:tokM', session: '1:0' };
    const mAwards: Award[] = [{ id: 'agario:u12|2028|03-01|1', year: 2028, date: '03-01', slot: 1, trophies: 1, at: clock - 100, revision: 1 }];
    const mDev = device('https://career.test/', ledger(mAwards, 'agario:u12'), M);
    const m1 = await mDev.s.sync();
    mDev.on = false;
    mDev.s.setEnabled(false);
    await tick();
    const mHidden = (ask('GET', 'me?ns=agario', null, M).body as { profile: { public: boolean } }).profile.public === false;
    mDev.who = null;
    mAwards.push({ id: 'agario:u12|2028|03-01|2', year: 2028, date: '03-01', slot: 2, trophies: 2, at: clock + 10, revision: 1 });
    clock += 1000;
    mDev.on = true;
    const mOn = mDev.s.setEnabled(true);
    clock += 1000;
    mDev.who = { user: 'm12', auth: 'google:tokM', session: '2:0' };
    mAwards.push({ id: 'agario:u12|2028|03-01|3', year: 2028, date: '03-01', slot: 3, trophies: 3, at: clock + 10, revision: 1 });
    const m2 = await mDev.s.sync();
    const mSent = mDev.syncs().map(x => ((x.body as { awards: number[][] }).awards || []).map(a => a[2]));
    const mPublic = (ask('GET', 'me?ns=agario', null, M).body as { profile: { public: boolean } }).profile.public;
    check('LL-R26 the switch on again while signed out is a new enrolment of the login: signed in again, the award committed while it was off is not sent, the one committed after is (and the profile is published again)',
        m1 === 'done' && mHidden && mOn === true && m2 === 'done' && J(mSent) === J([[1], [3]]) && mPublic === true, [m1, mHidden, m2, mSent, mPublic]);

    /* LL-R27: the switch went off while signed out (or without this script): the login's profile is withdrawn once it is back */
    const N: Login = { user: 'n13', auth: 'google:tokN', session: '1:0' };
    const nDev = device('https://career.test/', null, N);
    nDev.s.lives([game(clock + 11)]);
    await nDev.s.sync();
    const nWasPublic = (ask('GET', 'me?ns=agario', null, N).body as { profile: { public: boolean } }).profile.public;
    nDev.who = null;
    nDev.on = false;
    nDev.s.setEnabled(false);
    nDev.who = N;
    nDev.s.lives([game(clock + 12)], N);
    await tick();
    const nPublic = (ask('GET', 'me?ns=agario', null, N).body as { profile: { public: boolean } }).profile.public;
    const P: Login = { user: 'p14', auth: 'google:tokP', session: '1:0' };
    const pDev = device('https://career.test/', null, P);
    pDev.s.lives([game(clock + 13)]);
    await pDev.s.sync();
    const pReload = device('https://career.test/', null, P, pDev.ls);
    pReload.on = false;                                   /* switched off on a page whose script never loaded */
    if (pReload.s.resume) pReload.s.resume();
    await tick();
    const pPublic = (ask('GET', 'me?ns=agario', null, P).body as { profile: { public: boolean } }).profile.public;
    if (pReload.s.resume) pReload.s.resume();
    await tick();
    const pPosts = pReload.sent.filter(x => x.path === 'profile').length;
    check('LL-R27 a profile is withdrawn also when the switch went off while signed out (at the next stored life of that login) or on a page without this script (at its next load); confirmed once, nothing more is sent',
        nWasPublic === true && nPublic === false && nDev.s.status().queued === 0 && pPublic === false && pPosts === 1, [nWasPublic, nPublic, pPublic, pPosts]);

    /* LL-R20: a failed queue write is tried again (no burst); another login starts its own count */
    const Q: Login = { user: 'q15', auth: 'google:tokQ', session: '1:0' }, Q2: Login = { user: 'q16', auth: 'google:tokQ2', session: '1:0' };
    const qDev = device('https://career.test/', null, Q);
    qDev.s.lives([game(clock + 14)]);
    qDev.timers.length = 0;
    qDev.failKey = 'lmLegacyQueue';
    await qDev.fire();                                    /* the stored life's timer: its queue write fails */
    const qRun = qDev.s.status().state, qTimers = qDev.timers.slice();
    qDev.failKey = '';
    qDev.reply = () => null;
    for (let i = 0; i < 4; i++) await qDev.fire();
    qDev.who = Q2;
    qDev.s.lives([game(clock + 15)]);
    qDev.timers.length = 0;
    await qDev.fire();
    const q2Run = qDev.s.status().state, q2Timers = qDev.timers.slice();
    qDev.reply = null;
    check('LL-R20 a batch whose queue write fails is tried again after 30 s (not left for another trigger); a login after another login\'s failures starts its own backoff',
        qRun === 'retry' && J(qTimers) === J([core.RETRY_MS]) && q2Run === 'retry' && J(q2Timers) === J([core.RETRY_MS]), [qRun, qTimers, q2Run, q2Timers]);

    /* LL-R30: an accepted batch tells the open tab (it reads its list again); an idle sync does not */
    const R: Login = { user: 'r17', auth: 'google:tokR', session: '1:0' };
    const rDev = device('https://career.test/', null, R);
    rDev.s.lives([game(clock + 16)]);
    const rDone = await rDev.s.sync(), rIdle = await rDev.s.sync();
    check('LL-R30 an accepted batch refreshes an open Legend tab once; a sync with nothing to send does not',
        rDone === 'done' && rIdle === 'idle' && rDev.synced === 1, [rDone, rIdle, rDev.synced]);

    /* LL-R34: a ledger longer than the award pass: every award is sent, a bounded part per sync, over page loads; an
     * older award merged later is sent at the next page load; nothing is sent twice */
    const DAY = 86400000;
    const ledgerOf = (scope: string, days: number, slots: number): Award[] => {
        const out: Award[] = [];
        for (let i = 0; i < days; i++) {
            const d = new Date(Date.UTC(2027, 0, 1) + i * DAY), date = String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
            for (let slot = 1; slot <= slots; slot++) out.push({ id: scope + '|' + d.getUTCFullYear() + '|' + date + '|' + slot, year: d.getUTCFullYear(), date, slot, trophies: slot, at: d.getTime() + 13 * 3600000, revision: 1 });
        }
        return out;
    };
    const counted = (d: Daily): { d: Daily; reads(): number } => { let n = 0; return { d: { scope: () => d.scope(), history: (b, l) => { n++; return d.history(b, l); } }, reads: () => n }; };
    const longRun = async (who: Login, scope: string, list: Award[], loads: number, syncsPerLoad: number, shared: Map<string, string> | null) => {
        const led = counted(ledger(list, scope)), reads: number[] = [], sizes: number[] = [];
        let ls = shared;
        for (let load = 0; load < loads; load++) {
            const dv = device('https://career.test/', led.d, who, ls);
            ls = dv.ls;
            for (let i = 0; i < syncsPerLoad; i++) { const r0 = led.reads(); await dv.s.sync(); reads.push(led.reads() - r0); clock += 25000; }
            for (const x of dv.syncs()) sizes.push(((x.body as { awards: unknown[] }).awards || []).length);
        }
        return { reads, sizes, ls: ls as Map<string, string> };
    };
    const S34: Login = { user: 's34', auth: 'google:tokS', session: '1:0' };
    const sList = ledgerOf('agario:u34', 50, 4);
    const s1 = await longRun(S34, 'agario:u34', sList, 2, 8, null);
    const sTrials = (ask('GET', 'me?ns=agario', null, S34).body as { challenges: { all: Dc } }).challenges.all.trials;
    sList.push({ id: 'agario:u34|2027|01-03|5', year: 2027, date: '01-03', slot: 5, trophies: 5, at: Date.UTC(2027, 0, 3, 14), revision: 1 });
    const s2 = await longRun(S34, 'agario:u34', sList, 1, 6, s1.ls);
    const sLate = (ask('GET', 'me?ns=agario', null, S34).body as { challenges: { all: Dc } }).challenges.all.trials;
    const sSent = s1.sizes.concat(s2.sizes).reduce((a, b) => a + b, 0);
    check('LL-R34 a ledger of 200 awards (more than the pass of 3 pages of 50) is sent whole over syncs and a reload (200 accepted, not 150); an older award merged in later goes at the next page load; nothing is sent twice; each sync reads at most 3 pages and sends at most 50 awards',
        sTrials === 200 && sLate === 201 && sSent === 201 && Math.max(...s1.reads, ...s2.reads) <= 3 && Math.max(...s1.sizes, ...s2.sizes) <= 50,
        [sTrials, sLate, sSent, s1.sizes, s2.sizes, Math.max(...s1.reads, ...s2.reads)]);
    const T34: Login = { user: 't34', auth: 'google:tokT', session: '1:0' };
    const t1 = await longRun(T34, 'agario:u35', ledgerOf('agario:u35', 400, 5), 8, 10, null);
    const tTrials = (ask('GET', 'me?ns=agario', null, T34).body as { challenges: { all: Dc } }).challenges.all.trials;
    const tSent = t1.sizes.reduce((a, b) => a + b, 0);
    check('LL-R34 a ledger of 2000 awards is sent whole over page loads (a restart continues where the last one stopped), 50 at most per batch, 3 page reads at most per sync, each award once',
        tTrials === 2000 && tSent === 2000 && Math.max(...t1.reads) <= 3 && Math.max(...t1.sizes) <= 50, [tTrials, tSent, t1.sizes.length, Math.max(...t1.reads)]);

    /* LL-R35: a withdrawal is the account's: another device (reloaded, nothing new to send) does not publish the profile
     * again; it follows the withdrawal (its switch goes off); only an explicit enrolment there brings it back */
    const V: Login = { user: 'v35', auth: 'google:tokV', session: '1:0' };
    const vA = device('https://career.test/', null, V), vB = device('https://career.test/', null, V);
    vA.s.lives([game(clock + 30)]); await vA.s.sync();
    vB.s.lives([game(clock + 31)]); await vB.s.sync();
    const vPub = (): boolean => (ask('GET', 'me?ns=agario', null, V).body as { profile: { public: boolean } }).profile.public;
    const vBoth = vPub();
    vA.on = false; vA.s.setEnabled(false);
    await tick();
    const vHidden = vPub();
    const vB2 = device('https://career.test/', null, V, vB.ls);
    await vB2.s.sync();
    await tick();
    const vAfter = vPub(), vOff = vB2.disabled;
    vB2.on = true; vB2.s.setEnabled(true);
    vB2.s.lives([game(clock + 40)]);
    const vOn = await vB2.s.sync();
    const vBack = vPub();
    check('LL-R35 a withdrawal on one device is kept: another device reloaded with nothing new to send does not publish again (the profile stays hidden, its switch goes off); turning the switch on there is an explicit enrolment that publishes again',
        vBoth === true && vHidden === false && vAfter === false && vOff === 1 && vOn === 'done' && vBack === true, [vBoth, vHidden, vAfter, vOff, vOn, vBack, vB2.sent.map(x => x.path + ':' + J(x.body))]);

    /* LL-R37 (review 7742498145): a pass whose 3-page slice holds only acknowledged awards (300 awards, the newest 150
     * acknowledged, no lives queued, no cursor: an upgraded client) goes on by itself after the delay until the ledger's
     * end, one bounded slice a timer; then an older award merged in on this page (the ledger's epoch moves) is sent
     * without a reload */
    const W37: Login = { user: 'w37', auth: 'google:tokW', session: '1:0' };
    const wList = ledgerOf('agario:u37', 60, 5), wLate = wList.splice(wList.findIndex(a => a.id === 'agario:u37|2027|01-02|3'), 1)[0] as Award;
    let wEpoch = 1;
    const wLed = counted(ledger(wList, 'agario:u37'));
    const wDev = device('https://career.test/', { scope: wLed.d.scope, history: wLed.d.history, epoch: () => wEpoch }, W37);
    wDev.ls.set('lmLegacyQueue', JSON.stringify({ v: 1, items: [], pending: null, acked: { [core.hash('w37') + '|agario:u37']: wList.map(a => a.id).sort().reverse().slice(0, 150) }, pass: {} }));
    const wFirst = await wDev.s.sync(), wReads1 = wLed.reads(), wTimers1 = wDev.timers.slice(), wSyncs1 = wDev.syncs().length;
    const drain = async (): Promise<{ fires: number; maxReads: number }> => {
        let fires = 0, maxReads = 0;
        for (; fires < 30; fires++) {
            const t0 = wDev.timers.length, r0 = wLed.reads();
            clock += 25000;
            await wDev.fire();
            maxReads = Math.max(maxReads, wLed.reads() - r0);
            if (wDev.timers.length === t0) break;
        }
        return { fires, maxReads };
    };
    const wD1 = await drain();
    const wTrials = (): number => (ask('GET', 'me?ns=agario', null, W37).body as { challenges: { all: Dc } }).challenges.all.trials;
    const wT1 = wTrials(), wSizes = wDev.syncs().map(x => ((x.body as { awards: unknown[] }).awards || []).length);
    /* an older award merged in on this long-lived page: the epoch moves, the next sync walks again */
    wList.push(wLate);
    wEpoch++;
    await wDev.s.sync();
    const wD2 = await drain();
    const wT2 = wTrials();
    check('LL-R37 an award pass with only acknowledged awards in its 3-page slice goes on by itself (a timer, 3 reads at most a sync) until the older 149 are sent; it stops at the ledger\'s end; an older award merged in later on the same page (ledger epoch) is sent without a reload; nothing twice',
        wFirst === 'more' && wReads1 === 3 && J(wTimers1) === J([core.SYNC_DELAY_MS]) && wSyncs1 === 0 && wD1.fires < 30 && wD1.maxReads <= 3 && wT1 === 149 &&
        Math.max(...wSizes) <= 50 && wD2.fires < 30 && wT2 === 150,
        [wFirst, wReads1, wTimers1, wSyncs1, wD1, wT1, wSizes, wD2, wT2]);

    /* LL-R39 (review 7747985311): an award inserted behind the running pass's cursor (an already-read, non-head page)
     * while the pass is still going is sent by the timers alone (the pass's end certifies only the epoch it started at);
     * the same while the pass's last batch waits for its answer; a ledger-only change on a long-lived idle page wakes the
     * sync by its delay (ledger(), no new life, no reload); every award is acknowledged once */
    const run39 = async (user: string, scope: string, held: string[]) => {
        const who: Login = { user, auth: 'google:tok' + user, session: '1:0' };
        const list = ledgerOf(scope, 60, 5);
        /* the held awards are not in the ledger yet (committed or merged in later), so never acknowledged */
        const late = held.map(id => list.splice(list.findIndex(a => a.id === id), 1)[0] as Award);
        let ep = 1;
        const led = counted(ledger(list, scope));
        const dv = device('https://career.test/', { scope: led.d.scope, history: led.d.history, epoch: () => ep }, who);
        dv.ls.set('lmLegacyQueue', JSON.stringify({ v: 1, items: [], pending: null, acked: { [core.hash(user) + '|' + scope]: list.map(a => a.id).sort().reverse().slice(0, 150) }, pass: {} }));
        const trials = (): number => (ask('GET', 'me?ns=agario', null, who).body as { challenges: { all: Dc } }).challenges.all.trials;
        const drain = async (): Promise<{ fires: number; maxReads: number }> => {
            let fires = 0, maxReads = 0;
            for (; fires < 40; fires++) {
                const t0 = dv.timers.length, r0 = led.reads();
                clock += 25000;
                await dv.fire();
                maxReads = Math.max(maxReads, led.reads() - r0);
                if (dv.timers.length === t0) break;
            }
            return { fires, maxReads };
        };
        const sizes = (): number[] => dv.syncs().map(x => ((x.body as { awards: unknown[] }).awards || []).length);
        /* the sent awards as scope|year|date|slot (an award tuple is [year, date, slot, revision, at]) */
        const ids = (): string[] => dv.syncs().flatMap(x => ((x.body as { awards: unknown[][] }).awards || []).map(a => scope + '|' + a[0] + '|' + a[1] + '|' + a[2]));
        const add = (a: Award): void => { list.push(a); ep++; };
        return { late, dv, trials, drain, sizes, ids, add };
    };
    /* 1) committed between slices: the first sync reads the newest 3 pages (all acknowledged); then an award of page 2,
     * behind the cursor, is committed; 3) then, on the idle page, an older award is merged in (ledger only) */
    const y39 = await run39('y39', 'agario:u39', ['agario:u39|2027|02-14|5', 'agario:u39|2027|01-10|2']);
    const [yLate, yMerged] = y39.late as [Award, Award];
    const yFirst = await y39.dv.s.sync();
    y39.add(yLate);
    const yD = await y39.drain();
    const yTrials = y39.trials(), yIds = y39.ids();
    const yIdle = y39.dv.timers.length;
    y39.add(yMerged);
    if (y39.dv.s.ledger) y39.dv.s.ledger();
    const yWoke = y39.dv.timers.length > yIdle;
    const yD2 = await y39.drain();
    const yAll = y39.ids();
    check('LL-R39 an award committed behind the running pass\'s cursor (an already-read page, not the newest) is sent by the delayed syncs alone (no explicit sync); an older award merged in on the idle page (ledger only: no life, no reload) wakes the sync by its delay and is sent; each award once; 3 reads and 50 awards at most a sync',
        yFirst === 'more' && yD.fires < 40 && yD.maxReads <= 3 && yTrials === 149 && yIds.indexOf(yLate.id) >= 0 &&
        yWoke && yD2.fires < 40 && yD2.maxReads <= 3 && yAll.indexOf(yMerged.id) >= 0 && y39.trials() === 150 && new Set(yAll).size === yAll.length && Math.max(...y39.sizes()) <= 50,
        [yFirst, yD, yTrials, yIds.indexOf(yLate.id), yWoke, yD2, y39.trials(), yAll.length, new Set(yAll).size]);
    /* 2) committed while the pass's last batch (the oldest page) waits for its answer: the end it reaches is not certified */
    const z39 = await run39('z39', 'agario:u40', ['agario:u40|2027|02-14|5']);
    const zLate = z39.late[0] as Award;
    let zArmed = true;
    z39.dv.reply = (m, p, b, w) => {
        const body = b ? JSON.parse(b) as { awards?: unknown[][] } : null;
        if (zArmed && p === 'sync' && body && (body.awards || []).some(a => a[1] === '01-01')) { zArmed = false; z39.add(zLate); }
        return ask(m, p, b, w);
    };
    await z39.dv.s.sync();
    const zD = await z39.drain();
    const zIds = z39.ids();
    check('LL-R39 an award committed behind the cursor while the pass\'s last batch waits for its answer is sent after that answer by the delayed syncs (the end reached then is not certified); each award once',
        !zArmed && zD.fires < 40 && zIds.indexOf(zLate.id) >= 0 && z39.trials() === 150 && new Set(zIds).size === zIds.length,
        [zArmed, zD, zIds.indexOf(zLate.id), z39.trials(), zIds.length]);

    /* LL-R40 (review 7751776800): a batch without awards (one queued life: agar.io with the pass's slice all
     * acknowledged, Expanding Land with no award scan, or a stored batch sent after a reload) never takes the award
     * pass's continuation: 300 awards, the newest 150 acknowledged, no cursor; the timers alone send the older 150 */
    const run40 = async (user: string, scope: string, mk: string, reload: boolean) => {
        const who: Login = { user, auth: 'google:tok' + user, session: '1:0' };
        const list = ledgerOf(scope, 60, 5), led = counted(ledger(list, scope));
        const daily = { scope: led.d.scope, history: led.d.history, epoch: () => 1 };
        let dv = device('https://career.test/', daily, who);
        dv.ls.set('lmLegacyQueue', JSON.stringify({ v: 1, items: [], pending: null, acked: { [core.hash(user) + '|' + scope]: list.map(a => a.id).sort().reverse().slice(0, 150) }, pass: {} }));
        dv.s.lives([game(clock + 30, { mk })]);
        if (reload) {
            /* the life's batch is stored and its answer fails; the reloaded page sends the stored batch */
            dv.reply = () => ({ status: 503, body: null });
            await dv.fire();
            dv = device('https://career.test/', daily, who, dv.ls);
            await dv.s.sync();
        }
        let fires = 0, maxReads = 0;
        for (; fires < 40; fires++) {
            const t0 = dv.timers.length, r0 = led.reads();
            clock += 25000;
            await dv.fire();
            maxReads = Math.max(maxReads, led.reads() - r0);
            if (dv.timers.length === t0) break;
        }
        const syncs = dv.syncs();
        const lives = syncs.reduce((n, x) => n + ((x.body as { lives: unknown[] }).lives || []).length, 0);
        const sizes = syncs.map(x => ((x.body as { awards: unknown[] }).awards || []).length);
        const trials = (ask('GET', 'me?ns=agario', null, who).body as { challenges: { all: Dc } }).challenges.all.trials;
        return { lives, fires, maxReads, trials, sent: sizes.reduce((a, b) => a + b, 0), max: Math.max(...sizes) };
    };
    const r40 = [await run40('r40a', 'agario:u41', 'ffa', false), await run40('r40b', 'agario:u42', 'el', false), await run40('r40c', 'agario:u43', 'ffa', true)];
    check('LL-R40 a batch with one life and no awards (agar.io with the pass\'s slice all acknowledged, Expanding Land, a stored batch sent after a reload) keeps the award pass going: the timers alone send the older 150 awards, each once, 3 reads and 50 awards at most a sync, and stop at the ledger\'s end',
        r40.every(x => x.lives === 1 && x.trials === 150 && x.sent === 150 && x.fires < 40 && x.maxReads <= 3 && x.max <= 50), r40);

    /* LL-R41 (review 7753577245): an accepted batch whose acknowledgement cannot be stored is not settled: the sync says
     * retry, the batch stays pending; the backoff's timer sends the same batch id
     * again, which then settles */
    const W41: Login = { user: 'w41', auth: 'google:tokW41', session: '1:0' };
    const w41 = device('https://career.test/', null, W41);
    w41.s.lives([game(clock + 60)]);
    w41.reply = (m, p, b, w) => { if (p === 'sync') w41.failKey = 'lmLegacyQueue'; return ask(m, p, b, w); };
    const first41 = await w41.s.sync();
    const kept41 = JSON.parse(w41.ls.get('lmLegacyQueue') as string) as { pending: { batch: string } | null; items: unknown[] };
    const st41 = w41.s.status();
    w41.failKey = '';
    w41.reply = null;
    await w41.fire();
    const after41 = JSON.parse(w41.ls.get('lmLegacyQueue') as string) as { pending: unknown; items: unknown[] };
    const batches41 = w41.syncs().map(x => String((x.body as { batch: string }).batch));
    const r41 = { first41, state: st41.state, kept: !!kept41.pending && kept41.items.length === 1, batches41, settled: after41.pending === null && after41.items.length === 0, end: w41.s.status().state };
    check('LL-R41 an accepted batch whose acknowledgement cannot be stored: retry (not idle), the batch stays pending; the backoff sends the same batch again and it settles',
        first41 === 'retry' && r41.state === 'retry' && r41.kept && batches41.length === 2 && batches41[0] === batches41[1] && r41.settled && r41.end === 'idle', r41);
    /* LL-R42: the profile publication after an accepted batch fails (503) with nothing else to send: retry, and the
     * backoff's timer publishes it */
    const W42: Login = { user: 'w42', auth: 'google:tokW42', session: '1:0' };
    const w42 = device('https://career.test/', null, W42);
    w42.s.lives([game(clock + 70)]);
    w42.reply = (m, p, b, w) => (p === 'profile' ? { status: 503, body: null } : ask(m, p, b, w));
    const first42 = await w42.s.sync();
    const st42 = w42.s.status().state;
    const prof0 = w42.sent.filter(x => x.path === 'profile').length;
    w42.reply = null;
    await w42.fire();
    const prof1 = w42.sent.filter(x => x.path === 'profile').length;
    const r42 = { first42, st42, prof0, prof1, end: w42.s.status().state };
    check('LL-R42 a profile publication that fails (503) after an accepted batch with nothing else to send is not reported as synced: retry, and the backoff publishes it',
        first42 === 'retry' && st42 === 'retry' && prof0 === 1 && prof1 === 2 && r42.end === 'idle', r42);
    /* LL-R43 (review 7754740903): no life queued, the newest page all acknowledged, 150 older awards unsent: a pass cursor
     * that cannot be stored is a retry (not idle), and the backoff alone (no life, no reload) sends the 150 */
    const W43: Login = { user: 'w43', auth: 'google:tokW43', session: '1:0' };
    const list43 = ledgerOf('agario:u44', 60, 5), led43 = counted(ledger(list43, 'agario:u44'));
    const w43 = device('https://career.test/', { scope: led43.d.scope, history: led43.d.history, epoch: () => 1 }, W43);
    w43.ls.set('lmLegacyQueue', JSON.stringify({ v: 1, items: [], pending: null, acked: { [core.hash('w43') + '|agario:u44']: list43.map(a => a.id).sort().reverse().slice(0, 150) }, pass: {} }));
    w43.failKey = 'lmLegacyQueue';
    const first43 = await w43.s.sync();
    const st43 = w43.s.status().state, timers43 = w43.timers.length;
    w43.failKey = '';
    let fires43 = 0;
    for (; fires43 < 40; fires43++) { const t0 = w43.timers.length; clock += 25000; await w43.fire(); if (w43.timers.length === t0) break; }
    const trials43 = (ask('GET', 'me?ns=agario', null, W43).body as { challenges: { all: Dc } }).challenges.all.trials;
    const r43 = { first43, st43, timers43, fires43, trials43 };
    check('LL-R43 a pass cursor that cannot be stored (no life queued, older awards unsent) is a retry, not idle; the backoff alone then sends the older 150 awards',
        first43 === 'retry' && st43 === 'retry' && timers43 > 0 && fires43 < 40 && trials43 === 150, r43);
    /* LL-R44: four failed publications, then one that succeeds, settle the retry series: a later failed batch is retried
     * again (30 s), not left without a timer */
    const W44: Login = { user: 'w44', auth: 'google:tokW44', session: '1:0' };
    const w44 = device('https://career.test/', null, W44);
    w44.s.lives([game(clock + 80)]);
    w44.reply = (m, p, b, w) => (p === 'profile' ? { status: 503, body: null } : ask(m, p, b, w));
    await w44.s.sync();
    for (let i = 0; i < 3; i++) await w44.fire();
    w44.reply = null;
    await w44.fire();
    const settled44 = w44.s.status().state;
    w44.reply = (m, p, b, w) => (p === 'sync' ? { status: 503, body: null } : ask(m, p, b, w));
    w44.s.lives([game(clock + 90)]);
    /* the life's own delayed sync runs (its timer fired) and its batch fails */
    const t44 = w44.timers.length;
    await w44.fire();
    const r44 = { settled44, state: w44.s.status().state, newTimer: w44.timers.length > t44 ? w44.timers[w44.timers.length - 1] : 0 };
    w44.reply = null;
    check('LL-R44 a publication that succeeds after 4 failed tries ends that retry series: a later failed batch is retried after 30 s, not left without a timer',
        settled44 === 'idle' && r44.state === 'retry' && r44.newTimer === 30000, r44);

    /* LL-R38: an enrolment the server refuses (another game account is bound to the career) leaves the withdrawal and the
     * deletion as they were (both ended before the scope check, and the refusal committed that) */
    const X38: Login = { user: 'x38', auth: 'google:tokX', session: '1:0' };
    const x38Dev = device('https://career.test/', ledger(ledgerOf('agario:x1', 2, 1), 'agario:x1'), X38);
    x38Dev.s.lives([game(clock + 50)]); await x38Dev.s.sync();
    const xSync = (batch: string, extra: Record<string, unknown>): number => ask('POST', 'sync', JSON.stringify({ v: 1, ns: 'agario', batch, lives: [], awards: [], ...extra }), X38).status;
    ask('POST', 'profile', JSON.stringify({ public: false }), X38);
    const xRefused = xSync('x38batch01', { scope: 'agario:x2', enrol: true });
    const xStill = xSync('x38batch02', {});
    const xPublic = ask('POST', 'profile', JSON.stringify({ public: true, nick: 'X' }), X38).status;
    const xEnrol = xSync('x38batch03', { scope: 'agario:x1', enrol: true });
    const xAfter = xSync('x38batch04', {});
    check('LL-R38 a refused enrolment (another game account bound to the career) keeps the withdrawal: a sync without enrolment and a publication are still refused; an explicit enrolment of the bound account ends it',
        xRefused === 409 && xStill === 409 && xPublic === 409 && xEnrol === 200 && xAfter === 200, [xRefused, xStill, xPublic, xEnrol, xAfter]);

    /* LL-R12: play time is the own player's: a Multibox unit's lives (beside it) are not added */
    const rec = (kind: string, lives: number, ms: number) => ({ ns: 'agario', period: 'all', mode: 'ffa', kind, lives, msTotal: ms, peak: 100, longest: ms });
    const r12 = core.summaryOf({ firstSeen: 1, lastActive: 1, rank: null, challenges: null, records: [rec('manual', 1, 3600000), rec('multibox', 5, 18000000)], titles: [], results: [] });
    check('LL-R12 play time counts the own player\'s lives only (1 h), not the five Multibox units beside them (not 6 h); games still count every life',
        r12['play'] === 3600000 && r12['games'] === 6, r12);

    /* the details window's values: a value never recorded or hidden is n/a (null), never 0 */
    const det = ask('GET', 'details?self=1', null, A).body;
    const sum = core.summaryOf(det), none = core.summaryOf(null);
    const hidden = core.summaryOf({ firstSeen: null, lastActive: null, rank: null, challenges: null, records: null, titles: null, results: null });
    check('LL-C-DETAILS the details window reads the store\'s answer: games, play time, highest mass, main game and mode from the records, the trophy points and streaks from the challenges, first seen; a missing or hidden category gives null (shown n/a), never 0',
        sum['games'] === 8 && sum['peak'] === 4000 && sum['game'] === 'agario' && sum['mode'] === 'ffa' && typeof sum['since'] === 'number' && sum['trAll'] === 360 + 1 &&
        Object.keys(none).every(k => none[k] === null) && hidden['games'] === null && hidden['trMonth'] === null && hidden['titles'] === null, [sum, hidden]);
}
/* 3. the Legend tab and the details window of the built client in a minimal DOM, its requests answered by a fake
 *    fetch (#265 MED-LEGACY-DETAIL-FAILURE, #259 LL-R14, LL-R15, LL-R21, LL-R29) */
interface FakeEl {
    tagName: string; id: string; className: string; type: string; title: string; tabIndex: number; style: Record<string, string>; parentNode: FakeEl | null; kids: FakeEl[];
    attrs: Record<string, string>; listeners: Record<string, Array<(e: unknown) => void>>; ownText: string;
    readonly isConnected: boolean; readonly firstChild: FakeEl | null; textContent: string; innerHTML: string;
    appendChild(c: FakeEl): FakeEl; remove(): void; setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
    addEventListener(n: string, f: (e: unknown) => void): void; focus(): void; querySelectorAll(sel: string): FakeEl[];
}
async function detailsWindowChecks(): Promise<void> {
    const vm = require('vm') as typeof import('vm');
    const fs = require('fs') as typeof import('fs');
    let root0: FakeEl | null = null;
    const all = (e: FakeEl): FakeEl[] => [e].concat(...e.kids.map(all));
    const mk = (tag: string): FakeEl => {
        const e: FakeEl = {
            tagName: tag.toUpperCase(), id: '', className: '', type: '', title: '', tabIndex: -1, style: {}, parentNode: null, kids: [], attrs: {}, listeners: {}, ownText: '',
            get isConnected() { let x: FakeEl | null = e; while (x) { if (x === root0) return true; x = x.parentNode; } return false; },
            get firstChild() { return e.kids[0] || null; },
            get textContent() { return e.ownText + e.kids.map(k => k.textContent).join(''); },
            set textContent(v: string) { for (const k of e.kids) k.parentNode = null; e.kids = []; e.ownText = String(v); },
            get innerHTML() { return ''; },
            /* the league rows' markup (leagues-core.js): the fake _leagueRowsHtml gives 'ROWS:<n>', made into n rows */
            set innerHTML(v: string) { e.textContent = ''; const m = /^ROWS:(\d+)$/.exec(v); if (m) for (let i = 0; i < Number(m[1]); i++) { const r = mk('div'); r.className = 'lm-lg-row'; e.appendChild(r); } },
            appendChild(c: FakeEl) { if (c.parentNode) c.parentNode.kids = c.parentNode.kids.filter(x => x !== c); c.parentNode = e; e.kids.push(c); return c; },
            remove() { if (e.parentNode) { e.parentNode.kids = e.parentNode.kids.filter(x => x !== e); e.parentNode = null; } },
            setAttribute(k: string, v: string) { e.attrs[k] = String(v); }, getAttribute(k: string) { return k in e.attrs ? e.attrs[k] as string : null; },
            addEventListener(n: string, f: (ev: unknown) => void) { (e.listeners[n] = e.listeners[n] || []).push(f); }, focus() { return undefined; },
            querySelectorAll(sel: string) { const c = sel.replace(/^\./, ''); return all(e).slice(1).filter(x => (' ' + x.className + ' ').indexOf(' ' + c + ' ') >= 0); }
        };
        return e;
    };
    const html = mk('html'), head = mk('head'), body = mk('body');
    root0 = html; html.appendChild(head); html.appendChild(body);
    const document = { body, head, documentElement: html, createElement: mk, getElementById: (id: string) => all(html).find(x => x.id === id) || null };
    let answers: Record<string, () => { status: number; body: unknown }> = {};
    const asked: string[] = [];
    const rejections: unknown[] = [];
    const onRejection = (r: unknown): void => { rejections.push(r); };
    process.on('unhandledRejection', onRejection);
    let who: { user: string; auth: string; session: string } | null = null;
    /* LL-R36: the timers the module sets (fired by the test), its storage (off until the LL-R36 case) and a gate on the list reads */
    const timers: Array<{ fn: () => void; ms: number }> = [], saved = new Map<string, string>(), defaultmapsettings = { legendRanking: false };
    let lsOn = false, listGate: Array<() => void> | null = null;
    const ctx: Record<string, unknown> = {
        Math, Number, String, JSON, Object, Date, Promise, Set, Map, Array, Uint8Array, RegExp, Error, isFinite, encodeURIComponent, crypto: (require('crypto') as typeof import('crypto')).webcrypto,
        document, setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => undefined, defaultmapsettings,
        lmUtil: { lsGetJson: (k: string) => (lsOn && saved.has(k) ? JSON.parse(saved.get(k) as string) : null), lsSetJson: (k: string, v: unknown) => { if (!lsOn) return false; saved.set(k, J(v)); return true; } },
        lmT: (k: string, v?: unknown) => (v === undefined ? k : k + ' ' + J(v)),
        LM: { settings: { cloudLogin: () => who } },
        _leagueRowsHtml: (o: { rows: unknown[] }) => 'ROWS:' + o.rows.length,
        fetch: (url: string) => {
            const p = url.replace('https://api.legendmod.ml/career/v1/', '');
            asked.push(p);
            const f = answers[p.split('?')[0] + (p.indexOf('self=1') >= 0 ? '?self' : '')] || (() => ({ status: 404, body: { error: 'not found' } }));
            const reply = () => { const a = f(); return { status: a.status, text: () => Promise.resolve(typeof a.body === 'string' ? a.body : J(a.body)) }; };
            if (listGate && p.indexOf('rankings') === 0) { const g = listGate; return new Promise((res) => { g.push(() => res(reply())); }); }
            return Promise.resolve(reply());
        }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/leagues/legend-legacy.js'), 'utf8'), ctx, { filename: 'legend-legacy.js' });
    const api = ctx['LMLegendLegacy'] as { open(a: unknown): void; close(): void; core: { lifeOf(g: unknown, since: number, now: number): { l: unknown[] } | null } };
    const settle = async (): Promise<void> => { for (let i = 0; i < 10; i++) await new Promise<void>((r) => { setImmediate(r); }); };
    const month = (key: string, masks: number[], len = 31): Record<string, unknown> => ({ month: key, len, masks, total: { trophies: 3, trials: 2, days: masks.filter(x => x === 31).length } });
    const dc = { trophies: 18, trials: 6, days: 1 };
    const good = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
        id: 'bobid0000000', nick: 'Bob', access: 'public', hidden: [], reported: true, verified: false, month: '2028-02', firstSeen: Date.UTC(2027, 10, 20, 12), lastActive: Date.UTC(2028, 1, 9, 12), namespaces: [],
        challenges: { month: dc, year: dc, all: dc, streaks: { complete: { current: 1, best: 1 }, active: { current: 2, best: 2 } }, monthsAll: 75, fullMonths: 4,
            months: [month('2028-02', [31, 3, 0].concat(new Array(28).fill(0)), 29)] },
        records: [{ ns: 'agario', period: 'all', mode: 'ffa', kind: 'manual', lives: 2, msTotal: 60000, peak: 900, longest: 40000 }],
        titles: new Array(30).fill(0).map((_x, i) => ({ season: 'm2027-' + String(1 + (i % 12)).padStart(2, '0'), category: 'trophies', title: 'golden', rank: 1, value: 200 })), titlesAll: 30,
        results: [{ season: 'm2028-01', category: 'trophies', rank: 3, value: 120, title: 'silver' }], resultsAll: 51, rank: 2, ...o
    });
    answers['rankings'] = () => ({ status: 200, body: { rows: [{ rank: 1, id: 'bobid0000000', nick: 'Bob', value: 18 }], own: null, total: 1 } });
    const area = mk('div');
    body.appendChild(area);
    const openBob = async (): Promise<FakeEl | null> => {
        api.open(area);
        await settle();
        const row = area.querySelectorAll('.lm-lg-row')[0];
        if (row) for (const f of row.listeners['click'] || []) f({});
        await settle();
        const dlg = document.getElementById('lm-legend-compare-modal');
        return dlg ? dlg.querySelectorAll('.lm-modal-body')[0] || null : null;
    };
    /* MED-LEGACY-DETAIL-FAILURE: an answer of another shape (a server version mismatch) and one with a broken date */
    answers['details'] = () => ({ status: 200, body: { challenges: { month: {} }, records: 'x', titles: 5, firstSeen: 'soon' } });
    const odd = await openBob();
    const oddText = odd ? odd.textContent : '';
    answers['details'] = () => ({ status: 200, body: good({ firstSeen: 1e300, lastActive: -5 }) });
    const badDate = await openBob();
    const badDateText = badDate ? badDate.textContent : '';
    answers['details'] = () => ({ status: 200, body: '<html>proxy error</html>' });
    const junk = await openBob();
    const junkText = junk ? junk.textContent : '';
    const retry = junk ? junk.querySelectorAll('lm-lg-btn')[0] : undefined;
    answers['details'] = () => ({ status: 200, body: good() });
    if (retry) for (const f of retry.listeners['click'] || []) f({});
    await settle();
    const retried = document.getElementById('lm-legend-compare-modal');
    const retriedText = retried ? (retried.querySelectorAll('.lm-modal-body')[0] || mk('div')).textContent : '';
    check('MED-LEGACY-DETAIL-FAILURE (#265) the details window checks the answer: one of another shape shows its parts as n/a (no blank window, no unhandled rejection), a date that is not a real date is n/a, an answer that is no JSON object says it failed with Retry, and Retry reads again',
        /legacy\.secProfile/.test(oddText) && /legacy\.na/.test(oddText) && !/pleaseWait/.test(oddText) && /legacy\.rowSince/.test(badDateText) && /legacy\.rowTrophiesAll/.test(badDateText) &&
        /legacy\.failed/.test(junkText) && !!retry && /legacy\.rowGames/.test(retriedText) && rejections.length === 0, [oddText.slice(0, 300), badDateText.slice(0, 200), junkText, !!retry, retriedText.slice(0, 120), rejections.map(String)]);
    /* LL-R21 and LL-R14: logged in, the own values do not come: one column and the line saying so; the 30 titles show
     * 24 and +6; 51 archived places of which 1 is shown and 75 months of which 1 is shown say so */
    who = { user: 'me1', auth: 'google:tokMe', session: '1:0' };
    answers['details?self'] = () => ({ status: 503, body: null });
    const mine = await openBob();
    const mineText = mine ? mine.textContent : '';
    const badges = mine ? mine.querySelectorAll('lm-legend-badge').map(b => b.textContent) : [];
    check('LL-R21 / LL-R14 the own values asked for and not received are said so in one line (one column); the titles over 24 are counted (+6), and the places and months that only show the newest say how many there are',
        /legacy\.ownUnavailable/.test(mineText) && !!mine && mine.querySelectorAll('lm-legend-one').length === 3 && badges.indexOf('+6') >= 0 &&
        mineText.indexOf('legacy.newestOf [1,51]') >= 0 && mineText.indexOf('legacy.newestOf [1,75]') >= 0 && /legacy\.rowMonths/.test(mineText), [mineText.slice(0, 400), badges.slice(-3)]);
    /* LL-R29: the month grid's label counts the partly done days too; the age is whole calendar months */
    const grid = mine ? mine.querySelectorAll('lm-legend-grid')[0] : undefined;
    const label = grid ? grid.getAttribute('aria-label') : null;
    check('LL-R29 the month grid\'s accessible label says the complete and the partly done days (1 of 29 complete, 1 partly done)',
        label === 'legacy.monthLabel ["2028-02",1,29,1]', label);
    api.close();
    /* LL-R36: two list reads of one open tab (the tab's own, then the one an accepted batch asks for) answered out of
     * order: the older answer never paints over the newer one; the list says its values are reported, not verified */
    who = { user: 'me36', auth: 'google:tok36', session: '1:0' };
    defaultmapsettings.legendRanking = true;
    lsOn = true;
    let listRows = 1;
    answers['rankings'] = () => ({ status: 200, body: { rows: Array.from({ length: listRows }, (_x, i) => ({ rank: i + 1, id: 'pid' + String(i).padStart(9, '0'), nick: 'P' + i, value: 10 - i })), own: null, total: listRows } });
    answers['sync'] = () => ({ status: 200, body: { ok: true } });
    const gate36: Array<() => void> = [];
    listGate = gate36;
    const area36 = mk('div');
    body.appendChild(area36);
    api.open(area36);
    await settle();
    (api as unknown as { lives(g: unknown[]): void }).lives([{ src: 'lm', t: Date.now(), ms: 60000, peak: 500, mk: 'ffa' }]);
    const syncTimer = timers.filter(t => t.ms === 5000).pop();
    if (syncTimer) syncTimer.fn();
    await settle();
    const heldReads = gate36.length;
    listGate = null;
    listRows = 2;
    const newer = gate36.pop();
    if (newer) newer();
    await settle();
    listRows = 1;
    const older = gate36.pop();
    if (older) older();
    await settle();
    const rowsShown = area36.querySelectorAll('.lm-lg-row').length;
    check('LL-R36 two list reads of the open tab answered out of order (the tab\'s first read last): the newer list (2 rows) stays, the older answer (1 row) is dropped; the list says its values are reported, not verified (one line)',
        heldReads === 2 && rowsShown === 2 && /legacy\.reported/.test(area36.textContent), [heldReads, rowsShown, area36.textContent.slice(0, 200)]);
    api.close();
    /* LL-R15: the id of a queued life carries its own key */
    const lf = api.core.lifeOf({ src: 'lm', t: 1830000000000, ms: 1000, peak: 100, mk: 'ffa' }, 0, 1830000000000);
    const lg = api.core.lifeOf({ src: 'lm', t: 1830000000000, ms: 2000, peak: 100, mk: 'ffa' }, 0, 1830000000000);
    check('LL-R15 a life id is L<t>-<slot>-<8 hex>: two lives ending in the same millisecond on one slot have two ids; the same life gives the same id',
        !!lf && !!lg && /^L1830000000000-1-[0-9a-f]{8}$/.test(String(lf.l[0])) && lf.l[0] !== lg.l[0] &&
        String((api.core.lifeOf({ src: 'lm', t: 1830000000000, ms: 1000, peak: 100, mk: 'ffa' }, 0, 1830000000000) as { l: unknown[] }).l[0]) === lf.l[0], [lf, lg]);
    process.removeListener('unhandledRejection', onRejection);
}
careerChecks();
passportChecks();
auditServerChecks();
clientChecks().catch((e: unknown) => { check('client checks ran', false, String(e && (e as Error).stack || e)); }).then(() => detailsWindowChecks()).catch((e: unknown) => { check('details window checks ran', false, String(e && (e as Error).stack || e)); }).then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exitCode = failed ? 1 : 0;
});
