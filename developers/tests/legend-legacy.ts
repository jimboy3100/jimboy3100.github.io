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

careerChecks();
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
