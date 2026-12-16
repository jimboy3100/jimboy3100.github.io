/* Live daily trophies (#143): the runtime (LMexpress/challenges/core/live.js), its ledger and the game
 * collector (live-game.js), run in vm contexts with a FAKE test-only day package
 * (fixtures/live-day-fixture.js, never published) and synthetic evidence. Seconds, no browser.
 * W1-W6 certify the collector, adapter and SDK on a real recording (fixtures/jim.lm) through the
 * game's own world update.
 *   node developers/tests/live-trophies.js
 * External package harness (LMexpress/challenges/LIVE.md): runs a compiled day package against a
 * JSON array of synthetic evidence (each without seq and session) and prints the five slots:
 *   node developers/tests/live-trophies.js --package <live.js> --date MM-DD --revision N --evidence <file.json> */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import sourceAst = require('./lib/source-ast');
import testHelpers = require('./lib/test-helpers');
const root = path.join(__dirname, '..', '..');
const BASE = 'https://www.legendmod.ml/';
const FIXTURE = 'developers/tests/fixtures/live-day-fixture.js', FIXTURE3 = 'developers/tests/fixtures/trophy-day-fixture.js';
/* the published days (manifest.json): January 1 and 2 (owner approval 2026-12-08), the whole January
 * calendar since #223 (owner approval 2026-12-12, after the automated certification); one revision per
 * category: revision 2 for January 11 and 12 (January 12 revision 1 is never published) and for the categories
 * revised by the #223 per-slot reachability review (REVISED), 1 otherwise */
const PUBLISHED: readonly string[] = Array.from({ length: 31 }, (_, i) => '01-' + String(i + 1).padStart(2, '0'));
const REVISED: readonly string[] = ['01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07', '01-08', '01-09', '01-10', '01-11', '01-12', '01-13', '01-14', '01-15', '01-16', '01-17', '01-19', '01-20', '01-21', '01-22', '01-23', '01-24', '01-25', '01-28', '01-30', '01-31'];
/* revised twice: revision 3 (the #223 settled-stall review: a stall the accounting settled complete ends no attempt) */
const THIRD: readonly string[] = ['01-07', '01-08', '01-10', '01-11', '01-12', '01-14', '01-15', '01-17', '01-24', '01-25', '01-28', '01-30', '01-31'];
/* revised three times: revision 4 (the #223 dt-burst review R-BURST: the update after a settled stall and the equal-time
 * updates of a burst of queued updates end no attempt) */
const FOURTH: readonly string[] = ['01-07', '01-08', '01-10', '01-11', '01-14'];
/* revised once more by #238 (DC-C05: the running attempts shown after the durable rows; January 13 also DC-C04):
 * every category but 3, 4 and 29 */
const ATTEMPT: readonly string[] = PUBLISHED.filter(d => ['01-03', '01-04', '01-29'].indexOf(d) < 0);
/* revised once more by the #238 acceptance review: January 4 (DC-R01), 13 (DC-R04), 15 (F7), 22 (F10) and 23 (F11) */
const REVIEWED: readonly string[] = ['01-04', '01-13', '01-15', '01-22', '01-23'];
/* revised once more by the #238 follow-up review: January 23 (DC-R06) */
const REVIEWED2: readonly string[] = ['01-23'];
const REVISION = (category: string): number => (FOURTH.indexOf(category) >= 0 ? 4 : THIRD.indexOf(category) >= 0 ? 3 : REVISED.indexOf(category) >= 0 ? 2 : 1) +
    (ATTEMPT.indexOf(category) >= 0 ? 1 : 0) + (REVIEWED.indexOf(category) >= 0 ? 1 : 0) + (REVIEWED2.indexOf(category) >= 0 ? 1 : 0);
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + JSON.stringify(info) + ']')); if (!c) fail++; };

interface Award { readonly id: string; readonly scope: string; readonly year: number; readonly date: string; readonly slot: number; readonly trophies: number; readonly revision: number; readonly at: number }
interface StoredSlot { readonly slot: number; readonly revision: number; readonly schema: number; readonly checkpoint: unknown; readonly stages: readonly string[] }
interface DayRecord { readonly id: string; readonly scope: string; readonly year: number; readonly date: string; readonly seq: number; readonly slots: readonly StoredSlot[]; readonly updatedAt: number }
interface Write { readonly key: string; readonly expectSeq: number; readonly record: DayRecord; readonly awards: readonly Award[] }
interface Store {
    read(key: string): Promise<{ readonly record: DayRecord | null; readonly awarded: readonly number[] }>;
    write(w: Write): Promise<'ok' | 'conflict'>;
    awards(scope: string): Promise<readonly Award[]>;
}
interface View { readonly status: string; readonly reason: string; readonly slots: readonly { readonly slot: number; readonly completed: boolean; readonly disabled: string; readonly progress: readonly LmLiveProgressV2[] }[] }
interface Tracker { readonly ready: Promise<void>; push(e: object): void; view(): View; stop(): Promise<void>; save(): Promise<void> }
interface TrackerOptions {
    day: LmLiveDayV2; scope: string; year: number; session: string; store: Store;
    schedule(fn: () => void, ms: number): () => void; mono(): number; wall(): number;
    onAward(a: Award): void; onChange(): void; budgetMs?: number; queueMax?: number; saveEveryMs?: number;
}
interface Runtime {
    readonly apiVersion: number;
    readonly knownCapabilities: readonly string[];
    isDate(d: string): boolean;
    utcDay(w: number): { year: number; date: string; start: number; end: number; annual: boolean };
    key(scope: string, year: number, date: string): string;
    load(date: string, revision: number, loadScript: () => Promise<unknown>): Promise<LmLiveDayV2>;
    register(day: unknown): void;
    evaluator(e: object): object;
    tracker(o: TrackerOptions): Tracker;
    totals(a: readonly Award[]): { trophies: number; slots: number; days: number };
}
type Ctx = vm.Context & Record<string, unknown>;
/* the pending short timers (100 ms or less) of the code under test and of the fake IndexedDB. Every
 * asynchronous step of a day's activation (loader, fetch, lease, ledger open, read and write, the SDK's
 * pump) is a microtask or such a timer, so none pending after a macrotask turn means the page is
 * quiescent; the SDK's write retries (1 s and more) and the 10 s / 15 s guards are not counted */
const shortTimers = new Set<ReturnType<typeof setTimeout>>();
function timer(fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]): ReturnType<typeof setTimeout> {
    const short = !((ms || 0) > 100);
    const id = setTimeout(function () { shortTimers.delete(id); fn(...args); }, ms);
    if (short) shortTimers.add(id);
    return id;
}
function untimer(id: ReturnType<typeof setTimeout> | undefined): void { if (id !== undefined) { shortTimers.delete(id); clearTimeout(id); } }
function newContext(extra?: Record<string, unknown>): Ctx {
    const ctx = vm.createContext(Object.assign({ console, setTimeout: timer, clearTimeout: untimer, TextDecoder, AbortController, structuredClone }, extra || {})) as Ctx;
    ctx['window'] = ctx;
    return ctx;
}
function run(ctx: Ctx, rel: string): void { vm.runInContext(fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(root, rel), 'utf8'), ctx, { filename: rel }); }
function runtimeOf(ctx: Ctx): Runtime { return vm.runInContext('LMLiveTrophies', ctx) as Runtime; }
const settle = (): Promise<void> => new Promise(r => setImmediate(r));
/* a condition the page reaches on its own (the deadline is only a guard against a hang: under CPU load
 * a few milliseconds of work can take seconds of wall time) */
async function until(f: () => boolean, ms = 20000): Promise<boolean> {
    const end = Date.now() + ms;
    while (!f()) { if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 2)); }
    return true;
}
/* #238 DC-R10: a wait whose condition is the prerequisite of what follows: a timeout fails the run (never ignored) */
async function ready(what: string, f: () => boolean, ms = 20000): Promise<void> {
    if (!await until(f, ms)) throw new Error(what + ': not ready within ' + ms + ' ms');
}
/* waits until the page is quiescent (no short timer pending in two turns in a row) instead of a fixed
 * sleep, so an activation, a ledger write or a delivery has finished however loaded the machine is */
async function quiet(ms = 20000): Promise<boolean> {
    const end = Date.now() + ms;
    for (let idle = 0; idle < 2;) {
        await settle();
        idle = shortTimers.size ? 0 : idle + 1;
        if (idle >= 2) break;
        if (Date.now() > end) { console.log('     (quiet: ' + shortTimers.size + ' short timers still pending)'); return false; }
        await new Promise(r => setTimeout(r, 1));
    }
    return true;
}
const clone = <T>(v: T): T => structuredClone(v);
interface MemoryStore extends Store { mode: 'ok' | 'throw'; writes: number; readonly days: Map<string, DayRecord>; readonly awardMap: Map<string, Award> }
function memoryStore(): MemoryStore {
    const days = new Map<string, DayRecord>(), awardMap = new Map<string, Award>();
    const s: MemoryStore = {
        mode: 'ok', writes: 0, days, awardMap,
        async read(key) {
            const r = days.get(key);
            return { record: r ? clone(r) : null, awarded: [...awardMap.values()].filter(a => a.id.indexOf(key + '|') === 0).map(a => a.slot) };
        },
        async write(w) {
            if (s.mode === 'throw') throw new Error('QuotaExceededError');
            const cur = days.get(w.key);
            if ((cur ? cur.seq : 0) !== w.expectSeq) return 'conflict';
            days.set(w.key, clone(w.record));
            for (const a of w.awards) if (!awardMap.has(a.id)) awardMap.set(a.id, clone(a));
            s.writes++;
            return 'ok';
        },
        async awards(scope) { return [...awardMap.values()].filter(a => a.scope === scope); }
    };
    return s;
}
interface Sched { schedule(fn: () => void, ms: number): () => void; flush(max?: number): Promise<number>; readonly tasks: { fn: () => void; at: number }[] }
function scheduler(): Sched {
    const tasks: { fn: () => void; at: number }[] = [];
    return {
        tasks,
        schedule(fn, ms) {
            const t = { fn, at: ms };
            tasks.push(t);
            return function () { const i = tasks.indexOf(t); if (i >= 0) tasks.splice(i, 1); };
        },
        async flush(max = 10000) {
            let n = 0;
            await settle();
            while (tasks.length && n < max) {
                tasks.sort((a, b) => a.at - b.at);
                const t = tasks.shift();
                if (t) { t.fn(); n++; }
                await settle(); await settle();
            }
            return n;
        }
    };
}
let clockT = 0;
function ev(o: Record<string, unknown>): Record<string, unknown> { return Object.assign({ t: (clockT += 40), conn: 1, life: 1, epoch: 1, packet: 0 }, o); }
function trackerFor(L: Runtime, day: LmLiveDayV2, store: Store, sched: Sched, awards: Award[], extra?: Partial<TrackerOptions>): Tracker {
    let mono = 0;
    return L.tracker(Object.assign({
        day, scope: 'agario:test', year: 2027, session: 's1', store,
        schedule: sched.schedule, mono() { return mono += 0.01; }, wall() { return Date.UTC(2027, 5, 15, 12); },
        onAward(a: Award) { awards.push(a); }, onChange() { }
    }, extra || {}));
}
const SDK_CORE = 'LMexpress/challenges/sdk/src/core/trophy-core.js', SDK_ADAPTER = 'LMexpress/challenges/sdk/adapters/legend-mod/legend-mod-adapter.js';
function fixtureContext(sink?: object[]): Ctx {
    const ctx = newContext(sink ? { lmLiveFixtureSink: sink } : {});
    run(ctx, SDK_CORE);
    run(ctx, 'LMexpress/challenges/core/live.js');
    return ctx;
}
async function loadFixture(ctx: Ctx, date = '06-15', revision = 1): Promise<LmLiveDayV2> {
    ctx['lmLiveFixtureDate'] = date;
    ctx['lmLiveFixtureRevision'] = revision;
    return runtimeOf(ctx).load(date, revision, async () => { run(ctx, FIXTURE); });
}

async function runtimeTests(): Promise<void> {
    const ctx = fixtureContext(), L = runtimeOf(ctx);
    /* dates and UTC days */
    let n = 0;
    for (let i = 0; i < 366; i++) if (L.isDate(new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(5, 10))) n++;
    check('R1 365 annual dates in a leap year, 02-29 is not one', n === 365 && !L.isDate('02-29'), n);
    const late = L.utcDay(Date.UTC(2027, 1, 28, 23, 59, 59, 999)), next = L.utcDay(Date.UTC(2027, 2, 1));
    check('R2 the UTC day ends at midnight exactly', late.date === '02-28' && late.end === Date.UTC(2027, 2, 1) && next.date === '03-01' && next.start === late.end && L.utcDay(Date.UTC(2028, 1, 29, 5)).annual === false);
    /* registration */
    let threw = '';
    try { L.register({ apiVersion: 2, date: '06-15', revision: 1, checkpointSchema: 1, requiredCapabilities: [], create() { return null; } }); } catch (e) { threw = String(e); }
    check('R3 a registration nobody is loading throws', /Unexpected/.test(threw), threw);
    threw = '';
    try { await L.load('06-16', 1, async () => undefined); } catch (e) { threw = String(e); }
    check('R4 a loaded script without its registration fails', /registration missing/.test(threw), threw);
    for (const [name, caps, rev] of [['unsorted', ['source.agario.ffa', 'evidence.eat'], 1], ['unknown', ['evidence.split'], 1], ['revision', ['evidence.eat'], 2]] as const) {
        threw = '';
        try {
            await L.load('06-17', 1, async () => { L.register({ apiVersion: 2, date: '06-17', revision: rev, checkpointSchema: 1, requiredCapabilities: caps, create() { return null; } }); });
        } catch (e) { threw = String(e); }
        check('R5 an invalid day is refused (' + name + ')', threw !== '', threw);
    }
    threw = '';
    try { await L.load('02-29', 1, async () => undefined); } catch (e) { threw = String(e); }
    check('R6 02-29 has no package', /Invalid live date/.test(threw), threw);
    const day = await loadFixture(ctx);
    check('R7 the fixture day registers once and is frozen', day.apiVersion === 2 && day.date === '06-15' && Object.isFrozen(day) && (await L.load('06-15', 1, async () => { throw new Error('not again'); })) === day);
    const lg = fs.readFileSync(path.join(root, 'LMexpress/challenges/core/live-game.ts'), 'utf8');
    run(ctx, SDK_ADAPTER);
    const A = vm.runInContext('LMTrophyAdapter', ctx) as { mode: string; v2Descriptor: { capabilities: readonly { id: string; revision: number; modes: readonly string[] }[] } };
    check('R8 the runtime holds no source table; the game adapter offers the API 2 ids for official Agar.io FFA only', !('capabilities' in L) && L.knownCapabilities.indexOf('evidence.rank') >= 0 &&
        A.mode === 'agario.ffa' && A.v2Descriptor.capabilities.map(c => c.id).join() === 'evidence.cells,evidence.eat,evidence.life,evidence.loss,evidence.merge,evidence.rank,evidence.world,source.agario.ffa' &&
        A.v2Descriptor.capabilities.every(c => c.revision === 1 && c.modes.join() === 'agario.ffa') && lg.indexOf('LMTrophyAdapter.v2Descriptor, LMTrophyAdapter.mode') > 0);

    /* progress, awards after the write, durable counters across reloads */
    const store = memoryStore(), sched = scheduler(), awards: Award[] = [];
    let t = trackerFor(L, day, store, sched, awards);
    await t.ready;
    t.push(ev({ kind: 'life.start', joined: false }));
    for (let i = 0; i < 6; i++) t.push(ev({ kind: 'eat', target: 'food', id: 100 + i, mass: 1, eater: 1 }));
    t.push(ev({ kind: 'life.end', cause: 'disconnect', mass: 30 }));
    await sched.flush();
    const p1 = t.view().slots[0];
    check('T1 six food counted', !!p1 && !!p1.progress[0] && p1.progress[0].current === 6 && !p1.completed, p1);
    await t.stop();
    const rec = store.days.get(L.key('agario:test', 2027, '06-15'));
    check('T2 the checkpoint is stored at the life end and stop', !!rec && JSON.stringify(rec.slots[0] && rec.slots[0].checkpoint) === '{"food":6}' && rec.slots.length === 5, rec && rec.slots[0]);
    t = trackerFor(L, day, store, sched, awards);
    await t.ready;
    const v0 = t.view().slots[0];
    check('T3 a reload restores the durable counter', !!v0 && !!v0.progress[0] && v0.progress[0].current === 6, v0);
    t.push(ev({ kind: 'life.start', joined: false }));
    for (let i = 0; i < 5; i++) t.push(ev({ kind: 'eat', target: 'food', id: 200 + i, mass: 1, eater: 1 }));
    await sched.flush();
    check('T4 slot 1 awarded once, after its write committed', awards.length === 1 && awards[0]!.slot === 1 && awards[0]!.trophies === 1 && store.awardMap.size === 1, awards);
    const rec2 = store.days.get(L.key('agario:test', 2027, '06-15'));
    check('T5 the completed stage is stored', !!rec2 && !!rec2.slots[0] && rec2.slots[0].stages.indexOf('food') >= 0, rec2 && rec2.slots[0]);
    /* a life-specific sequence does not survive a continuity break */
    t.push(ev({ kind: 'eat', target: 'cell', id: 300, mass: 50, eater: 1 }));
    t.push(ev({ kind: 'gap', reason: 'stall' }));
    t.push(ev({ kind: 'eat', target: 'cell', id: 301, mass: 50, eater: 1 }));
    await sched.flush();
    check('T6 a gap resets the unfinished per-life sequence', t.view().slots[1]!.completed === false);
    t.push(ev({ kind: 'eat', target: 'cell', id: 302, mass: 50, eater: 1 }));
    await sched.flush();
    check('T7 two cells in one unbroken life complete slot 2', t.view().slots[1]!.completed && awards.length === 2 && awards[1]!.slot === 2);
    /* failure isolation */
    t.push(ev({ kind: 'merge', id: 5, mass: 20, eater: 1 }));
    t.push(ev({ kind: 'rank.time', ms: 1500, worst: 2 }));
    t.push(ev({ kind: 'rank.time', ms: 5000, worst: 5 }));
    t.push(ev({ kind: 'rank.time', ms: 1500, worst: 3 }));
    await sched.flush();
    const vs = t.view().slots;
    check('T8 a throwing slot is disabled alone', vs[3]!.disabled === 'error' && vs[2]!.completed && awards.length === 3 && awards[2]!.slot === 3, vs);
    /* a repeated candidate and a duplicate write never count twice */
    await t.save(); await t.save();
    check('T9 repeated saves keep one award per slot', store.awardMap.size === 3 && L.totals([...store.awardMap.values(), ...awards]).trophies === 6);
    await t.stop();

    /* bounded queue and bounded slices */
    const sink: Record<string, unknown>[] = [];
    const ctx2 = fixtureContext(sink), L2 = runtimeOf(ctx2), day2 = await loadFixture(ctx2);
    const sched2 = scheduler(), st2 = memoryStore();
    const t2 = trackerFor(L2, day2, st2, sched2, [], { queueMax: 8 });
    for (let i = 0; i < 20; i++) t2.push(ev({ kind: 'world', mass: 10, cells: 1, dt: 40, fed: false }));
    await t2.ready;
    await sched2.flush();
    const first = sink[0];
    check('T10 an overflow drops the queued evidence for one gap', !!first && first['kind'] === 'gap' && first['reason'] === 'overflow' && sink.length < 20, sink.length);
    const seqs = sink.map(e => Number(e['seq']));
    check('T11 evidence is frozen, ordered and of one session', sink.every(e => Object.isFrozen(e) && e['session'] === 's1') && seqs.every((s, i) => !i || s > seqs[i - 1]!));
    let slow = 0;
    const sched3 = scheduler(), t3 = L2.tracker({
        day: day2, scope: 'agario:slow', year: 2027, session: 's3', store: memoryStore(), schedule: sched3.schedule,
        mono() { return slow += 1; }, wall() { return 0; }, onAward() { }, onChange() { }, budgetMs: 4
    });
    await t3.ready;
    for (let i = 0; i < 50; i++) t3.push(ev({ kind: 'world', mass: 1, cells: 1, dt: 40, fed: false }));
    const before = sink.length;
    sched3.tasks.sort((a, b) => a.at - b.at);
    const one = sched3.tasks.shift();
    if (one) one.fn();
    check('T12 one slice stops at its time budget and continues later', sink.length - before > 0 && sink.length - before < 50 && sched3.tasks.length > 0, sink.length - before);
    await t3.stop();

    /* save failure: no award shown until the retry commits */
    const ctx4 = fixtureContext(), L4 = runtimeOf(ctx4), day4 = await loadFixture(ctx4), st4 = memoryStore(), sched4 = scheduler(), aw4: Award[] = [];
    const t4 = trackerFor(L4, day4, st4, sched4, aw4);
    await t4.ready;
    st4.mode = 'throw';
    for (let i = 0; i < 10; i++) t4.push(ev({ kind: 'eat', target: 'food', id: i, mass: 1, eater: 1 }));
    await sched4.flush(3);
    check('T13 a failed write shows saveFailed and no award', t4.view().status === 'saveFailed' && aw4.length === 0 && st4.awardMap.size === 0);
    st4.mode = 'ok';
    await sched4.flush();
    check('T14 the retry commits the award once', aw4.length === 1 && st4.awardMap.size === 1 && t4.view().status === 'tracking', [aw4.length, t4.view().status]);
    await t4.stop();
    /* DCE-25-A6-05: an unsuccessful final write is not a clean stop.
     * Its retired owner must never write under a released lease. */
    {
        const c = fixtureContext(), rt = runtimeOf(c), day = await loadFixture(c);
        const st = memoryStore(), sched = scheduler(), shown: Award[] = [];
        const reports: string[] = [];
        c['lmDiagCode'] = (code: string, why: string) => reports.push(code + ':' + why);
        let attempts = 0;
        const write = st.write.bind(st);
        st.write = async w => { attempts++; return write(w); };
        const tracker = trackerFor(rt, day, st, sched, shown);
        await tracker.ready;
        st.mode = 'throw';
        for (let i = 0; i < 10; i++) tracker.push(ev({ kind: 'eat', target: 'food', id: i, mass: 1, eater: 1 }));
        await tracker.stop();
        const final = tracker.view(), at = attempts;
        st.mode = 'ok';
        await tracker.save();
        await sched.flush();
        check('DCE-25-A6-05: final write failure stays explicit and retired tracker cannot write or award after lease release',
            final.status === 'saveFailed' && final.reason === 'storage' && at > 0 && attempts === at &&
            st.awardMap.size === 0 && shown.length === 0 && sched.tasks.length === 0 &&
            reports.join() === 'challenges.ledger-failed:final-write',
            { final: final.status, reason: final.reason, attempts, at, reports });
    }
    /* DCE-25-A6-10: IndexedDB transaction acquisition may throw before it
     * returns a promise. The write owner must still release its in-flight slot. */
    {
        const c = fixtureContext(), rt = runtimeOf(c), day = await loadFixture(c);
        const st = memoryStore(), sched = scheduler(), shown: Award[] = [];
        const write = st.write.bind(st);
        let attempts = 0, rejectSync = true;
        st.write = w => {
            attempts++;
            if (rejectSync) throw new Error('InvalidStateError');
            return write(w);
        };
        const tracker = trackerFor(rt, day, st, sched, shown);
        await tracker.ready;
        for (let i = 0; i < 10; i++) tracker.push(ev({ kind: 'eat', target: 'food', id: i, mass: 1, eater: 1 }));
        await sched.flush(1);
        const failed = tracker.view().status === 'saveFailed' && shown.length === 0 && st.awardMap.size === 0;
        rejectSync = false;
        await sched.flush();
        const recovered = tracker.view().status === 'tracking' && shown.length === 1 && st.awardMap.size === 1 && attempts >= 2;
        await tracker.stop();
        check('DCE-25-A6-10: synchronous transaction failure releases write ownership; retry commits pending award exactly once',
            failed && recovered && shown.length === 1 && st.awardMap.size === 1 && sched.tasks.length === 0,
            { failed, recovered, attempts, shown: shown.length, status: tracker.view().status });
    }
    /* two writers (two tabs): the stale one stops, no lost update */
    const tA = trackerFor(L4, day4, st4, sched4, []), tB = trackerFor(L4, day4, st4, sched4, []);
    await tA.ready; await tB.ready;
    tA.push(ev({ kind: 'eat', target: 'cell', id: 1, mass: 9, eater: 1 }));
    tA.push(ev({ kind: 'life.end', cause: 'death', mass: 0 }));
    await sched4.flush();
    tB.push(ev({ kind: 'life.end', cause: 'death', mass: 0 }));
    await sched4.flush();
    const kept = st4.days.get(L4.key('agario:test', 2027, '06-15'));
    check('T15 the second writer gets a conflict and stops', tB.view().status === 'conflict' && tA.view().status === 'tracking' && !!kept, [tA.view().status, tB.view().status]);
    await tA.stop(); await tB.stop();
    /* corrupt record: tracking fails closed, the record is kept */
    const st5 = memoryStore(), bad = { id: L4.key('agario:test', 2027, '06-15'), seq: 'x' } as unknown as DayRecord;
    st5.days.set(bad.id, bad);
    const t5 = trackerFor(L4, day4, st5, sched4, []);
    await t5.ready;
    t5.push(ev({ kind: 'eat', target: 'food', id: 1, mass: 1, eater: 1 }));
    await t5.stop();
    check('T16 a corrupt record fails closed and is not overwritten', t5.view().status === 'failed' && t5.view().reason === 'corrupt' && st5.days.get(bad.id) === bad && st5.writes === 0);
    /* a new revision of the same day: the award stays unique, checkpoints migrate */
    const ctx6 = fixtureContext(), L6 = runtimeOf(ctx6), r2 = await loadFixture(ctx6, '06-15', 2), aw6: Award[] = [];
    const t6 = trackerFor(L6, r2, store, sched, aw6);
    await t6.ready;
    for (let i = 0; i < 10; i++) t6.push(ev({ kind: 'eat', target: 'food', id: 900 + i, mass: 1, eater: 1 }));
    await sched.flush();
    check('T17 a completed slot is not awarded again under r2', t6.view().slots[0]!.completed && aw6.length === 0 && store.awardMap.size === 3);
    await t6.stop();
    const rec6 = store.days.get(L6.key('agario:test', 2027, '06-15'));
    check('T18 r2 writes open slots with its revision, completed ones and awards keep r1', !!rec6 && rec6.slots[3]!.revision === 2 && rec6.slots[2]!.revision === 1 &&
        store.awardMap.get(L6.key('agario:test', 2027, '06-15') + '|1')!.revision === 1, rec6 && rec6.slots.map(s => s.revision));

    /* totals derived from unique awards */
    const five: Award[] = [1, 2, 3, 4, 5].map(s => ({ id: 'x|2027|06-15|' + s, scope: 'x', year: 2027, date: '06-15', slot: s, trophies: s, revision: 1, at: 0 }));
    const t15 = L.totals([...five, ...five]);
    check('T19 all five slots of a day give 15 trophies once', t15.trophies === 15 && t15.slots === 5 && t15.days === 1, t15);
    const ledger = memoryStore();
    for (let i = 0; i < 365; i++) {
        const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(5, 10), key = L.key('x', 2027, date);
        const aw = [1, 2, 3, 4, 5].map(s => ({ id: key + '|' + s, scope: 'x', year: 2027, date, slot: s, trophies: s, revision: 1, at: 0 }));
        const record: DayRecord = { id: key, scope: 'x', year: 2027, date, seq: 1, slots: [], updatedAt: 0 };
        await ledger.write({ key, expectSeq: 0, record, awards: aw });
        await ledger.write({ key, expectSeq: 1, record: Object.assign({}, record, { seq: 2 }), awards: aw });
    }
    const year = L.totals(await ledger.awards('x'));
    check('T20 a whole year: 1825 slots, 5475 trophies, retries never add', year.trophies === 5475 && year.slots === 1825 && year.days === 365, year);
    /* the grouped (API 3) checkpoint of the same record survives every API 2 write (sdk/spec/persistence.md) */
    const shared = memoryStore(), gk = L.key('agario:test', 2027, '06-15');
    const group = { api: 3, revision: 1, schema: 1, checkpoint: { version: 1, date: '06-15', revision: 1, schema: 1, data: { food: 7 } } };
    shared.days.set(gk, Object.assign({ id: gk, scope: 'agario:test', year: 2027, date: '06-15', seq: 4, updatedAt: 0, group },
        { slots: [1, 2, 3, 4, 5].map(n => ({ slot: n, revision: 1, schema: 1, checkpoint: null, stages: [] })) }));
    const gt = trackerFor(L, day, shared, scheduler(), []);
    await gt.ready;
    gt.push(ev({ kind: 'life.start', joined: false }));
    gt.push(ev({ kind: 'eat', target: 'food', id: 900, mass: 1, eater: 1 }));
    await gt.stop();
    const after = shared.days.get(gk) as (DayRecord & { group?: unknown }) | undefined;
    check('T21 an API 2 write keeps the API 3 group of the record', !!after && after.seq === 5 && JSON.stringify(after.group) === JSON.stringify(group) &&
        JSON.stringify(after.slots[0] && after.slots[0].checkpoint) === '{"food":1}', after);
    /* the award adds the finished stage ids under the same 64 cap as the save: a slot whose stages reached 64
     * before its completion stored 72 at the award, and the next load refused the record ("Corrupt live record") */
    const manyDay = await L.load('06-18', 1, async () => {
        const many = L.evaluator({
            initial: () => 0,
            restore: (cp: { data: unknown }) => (typeof cp.data === 'number' ? cp.data : 0),
            reduce: (n: number, e: { kind: string }) => (e.kind === 'eat' ? { state: n + 1, completed: n + 1 >= 9 } : { state: n, completed: false }),
            progress: (n: number) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ id: 's' + (n * 8 + i), label: 'Stage', current: 1, target: 1, done: true })),
            checkpoint: (n: number) => n
        });
        L.register({ apiVersion: 2, date: '06-18', revision: 1, checkpointSchema: 1, requiredCapabilities: ['evidence.eat'], create: (slot: number) => (slot === 1 ? many : null) });
    });
    const capStore = memoryStore(), capSched = scheduler(), capAwards: Award[] = [];
    const tc = trackerFor(L, manyDay, capStore, capSched, capAwards);
    await tc.ready;
    for (let r = 0; r < 9; r++) {
        tc.push(ev({ kind: 'eat', target: 'food', id: 1000 + r, mass: 1, eater: 1 }));
        tc.push(ev({ kind: 'life.end', cause: 'disconnect', mass: 30 }));
        await capSched.flush();
    }
    await tc.stop();
    const capRec = capStore.days.get(L.key('agario:test', 2027, '06-18'));
    const capStages = capRec && capRec.slots[0] ? capRec.slots[0].stages.length : -1;
    const tc2 = trackerFor(L, manyDay, capStore, scheduler(), []);
    await tc2.ready;
    const reload = tc2.view();
    check('T22 an award keeps at most 64 stage ids (as the save), so the record loads again',
        capAwards.length === 1 && capStages === 64 && reload.status === 'tracking' && reload.slots[0]!.completed, { awards: capAwards.length, capStages, status: reload.status, reason: reload.reason });
    await tc2.stop();
}

/* ---- the game collector in a fake page ---- */
interface FakeCell { id: number; targetSize: number; size: number; isFood?: boolean; isVirus?: boolean; isEjected?: boolean; isPlayerCell?: boolean; unit?: boolean; removed?: boolean; spectator?: number; _lmRawX?: number; _lmRawY?: number }
interface FakeConn {
    serverType: string; gameMode: string; isLegendWorld: boolean; play: boolean; playerCells: FakeCell[]; _playerCellIDSet: Set<number>;
    _connectSeq: number; _lmLife: number; indexedCells: Record<number, FakeCell>; leaderboard: object[]; playerPosition: number;
    /* the observation families' inputs (contract 1.3.0): the last aim sent, the versions */
    _lmLastCursorX?: number; _lmLastCursorY?: number; _lmLastCursorAt?: number; protocolVersion?: number; clientVersion?: number;
    /* an official Expanding Land host name (ws-client.ts; contract 1.10.0) */
    _lmElTokenHost?: boolean;
    /* map-bounds.ts: the raw full map border snapshot (contract 1.11.0, observe.source revision 2) */
    _lmFullBorderNow?: () => object | null;
}
interface Hooks {
    begin(c: FakeConn): void; eat(c: FakeConn, er: number, e: FakeCell | undefined, vr: number, v: FakeCell | undefined): void; commit(c: FakeConn): void; fault(c: FakeConn): void; board(c: FakeConn): void;
    deltas(): boolean; rec(c: FakeConn, id: number, cell: FakeCell, isNew: boolean): void; gone(c: FakeConn, id: number, cell: FakeCell): void;
}
interface Game { spawn(c: FakeConn): void; reason(): string; stop(): Promise<void>; profile(el: object): Promise<void>; stage(date: string | null, revision?: number): boolean }
class FakeReq { result: unknown = undefined; error: unknown = null; onsuccess: (() => void) | null = null; onerror: (() => void) | null = null; onupgradeneeded: (() => void) | null = null; onblocked: (() => void) | null = null }
interface FakeRange { lower: string; upper: string; lowerOpen?: boolean; upperOpen?: boolean }
const inRange = (k: string, r: FakeRange): boolean => (r.lowerOpen ? k > r.lower : k >= r.lower) && (r.upperOpen ? k < r.upper : k <= r.upper);
/* hold: a transaction's completion waits for the promise it returns (null: completes as usual) */
function fakeIndexedDB(state: { fail: boolean; hold?: ((mode: string, names: readonly string[]) => Promise<void> | null) | undefined }) {
    const data = new Map<string, Map<string, Record<string, unknown>>>();
    /* values handed out: by cursors (a page) and by whole-list reads */
    const reads = { cursor: 0, lists: 0 };
    const db = {
        objectStoreNames: { contains: (n: string) => data.has(n) },
        createObjectStore(n: string) { data.set(n, new Map()); return { createIndex() { return undefined; } }; },
        onversionchange: null as unknown,
        close() { return undefined; },
        transaction(names: string[], mode: string) {
            const writes: (() => void)[] = [];
            const tx = {
                oncomplete: null as (() => void) | null, onabort: null as (() => void) | null, onerror: null as (() => void) | null, error: null as unknown,
                objectStore(n: string) {
                    if (names.indexOf(n) < 0) throw new Error('store not in transaction');
                    const m = data.get(n) || new Map<string, Record<string, unknown>>();
                    const req = (fn: () => unknown) => { const r = new FakeReq(); void Promise.resolve().then(() => { r.result = fn(); if (r.onsuccess) r.onsuccess(); }); return r; };
                    const pending = new Map<string, Record<string, unknown>>();
                    const all = (keep: (v: Record<string, unknown>) => boolean) => [...m.values()].filter(keep).map(v => clone(v));
                    return {
                        get: (k: string) => req(() => { const v = pending.get(k) || m.get(k); return v ? clone(v) : undefined; }),
                        put: (v: Record<string, unknown>) => req(() => { const c = clone(v); pending.set(String(v['id']), c); writes.push(() => m.set(String(c['id']), c)); return v['id']; }),
                        getAll: (range: FakeRange) => req(() => all(v => inRange(String(v['id']), range))),
                        index: () => ({ getAll: (scope: string) => req(() => { reads.lists++; return all(v => v['scope'] === scope); }) }),
                        /* a cursor over the ids in range ('prev': highest first), one value per continue */
                        openCursor: (range: FakeRange, dir?: string) => {
                            const r = new FakeReq(), keys = [...m.keys()].filter(k => inRange(k, range)).sort();
                            if (dir === 'prev') keys.reverse();
                            let i = 0;
                            const step = (): void => {
                                void Promise.resolve().then(() => {
                                    const k = keys[i];
                                    if (k !== undefined) reads.cursor++;
                                    r.result = k === undefined ? null : { value: clone(m.get(k) as Record<string, unknown>), continue() { i++; step(); } };
                                    if (r.onsuccess) r.onsuccess();
                                });
                            };
                            step();
                            return r;
                        }
                    };
                }
            };
            const held = state.hold ? state.hold(mode, names) : null;
            const complete = (): void => {
                if (state.fail && mode === 'readwrite') { tx.error = new Error('QuotaExceededError'); if (tx.onabort) tx.onabort(); return; }
                writes.forEach(w => w());
                if (tx.oncomplete) tx.oncomplete();
            };
            if (held) void held.then(() => { timer(complete, 1); });
            else timer(complete, 1);
            return tx;
        }
    };
    /* the database names opened, in order (the staging ledger is a database of its own) */
    const names: string[] = [];
    return {
        data, names, reads, state,
        open(name: string) {
            names.push(name);
            const r = new FakeReq();
            timer(() => { r.result = db; if (!data.size) { data.set('days', new Map()); data.set('awards', new Map()); } if (r.onsuccess) r.onsuccess(); }, 0);
            return r;
        }
    };
}
interface Page {
    ctx: Ctx; conn: FakeConn; loads: string[]; toasts: string[]; fetches: string[]; sink: Record<string, unknown>[];
    idb: ReturnType<typeof fakeIndexedDB>; emit(name: string, d: unknown): void; tick(ms: number): void; setWall(ms: number): void;
    hooks(): Hooks | undefined; game(): Game; packet(f?: (h: Hooks) => void, fault?: boolean): void; intervals: (() => void)[];
    created: Record<string, unknown>[];
    /* the other tab holding the lease closed or crashed: the browser released it */
    freeLock(): void;
}
/* grouped: an API 3 day with these capabilities (its day.js is trophy-day-fixture.js). real: the
 * repository's own manifest, descriptions and day packages instead (manifestDays and grouped are
 * ignored), at the wall time given (a fake clock). spy: sees every detail record the collector hands
 * to the adapter (the adapter's global is made replaceable for it) */
function page(manifestDays: object[], locks: 'free' | 'held' | 'none', grouped?: readonly string[], real?: { wall: number; partyCandidate?: boolean }, spy?: (x: { kind: string }) => void): Page {
    const files: Record<string, unknown> = {
        'LMexpress/challenges/manifest.json': { schemaVersion: 1, days: manifestDays },
        'LMexpress/challenges/days/06-15/r1/description.json': {
            date: '06-15', revision: 1, apiVersion: grouped ? 3 : 2, title: 'Fixture', introduction: 'Test only.',
            capabilities: grouped || ['source.agario.ffa', 'evidence.eat', 'evidence.life', 'evidence.merge', 'evidence.rank', 'evidence.world'],
            trials: [1, 2, 3, 4, 5].map(s => ({ slot: s, title: 'T' + s, instructions: 'I' + s, trophies: s }))
        }
    };
    /* the next day (the UTC rollover checks): the same package under 06-16 */
    files['LMexpress/challenges/days/06-16/r1/description.json'] = Object.assign({}, files['LMexpress/challenges/days/06-15/r1/description.json'], { date: '06-16' });
    const loads: string[] = [], toasts: string[] = [], fetches: string[] = [], sink: Record<string, unknown>[] = [], intervals: (() => void)[] = [];
    const listeners: Record<string, ((d: unknown) => void)[]> = {};
    let mono = 1000, wall = real ? real.wall : Date.UTC(2027, 5, 15, 12);
    const idb = fakeIndexedDB({ fail: false });
    const conn: FakeConn = { serverType: 'agario', gameMode: ':ffa', isLegendWorld: false, play: false, playerCells: [], _playerCellIDSet: new Set(), _connectSeq: 1, _lmLife: 0, indexedCells: {}, leaderboard: [], playerPosition: 0 };
    const loaded = new Set<string>(), created: Record<string, unknown>[] = [], lock = { held: locks === 'held' };
    const el ={ id: '', className: '', style: {} as Record<string, string>, textContent: '', isConnected: true, setAttribute() { return undefined; }, appendChild() { return undefined; } };
    const ctx: Ctx = newContext({
        performance: { now: () => mono },
        crypto: { getRandomValues: (b: Uint8Array) => b },
        lmLiveFixtureSink: sink, lmTrophyFixtureSink: sink, lmTrophyFixtureCaps: grouped,
        fetch: async (url: string) => {
            fetches.push(url);
            const rel = url.replace(BASE, '');
            if (real?.partyCandidate) {
                if (rel === 'LMexpress/challenges/manifest.json') return new Response(JSON.stringify({ schemaVersion: 1, days: [{ date: '01-08', revision: 2 }] }));
                if (rel.endsWith('/01-08/r2/description.json')) return new Response(fs.readFileSync(path.join(root, 'LMexpress/challenges/sdk/candidates/01-08-r2/description.json'), 'utf8'));
            }
            if (real) return fs.existsSync(path.join(root, rel)) ? new Response(fs.readFileSync(path.join(root, rel), 'utf8')) : new Response('', { status: 404 });
            const body = files[rel];
            return body ? new Response(JSON.stringify(body)) : new Response('', { status: 404 });
        },
        indexedDB: idb, IDBKeyRange: { bound: (lower: string, upper: string, lowerOpen?: boolean, upperOpen?: boolean) => ({ lower, upper, lowerOpen: !!lowerOpen, upperOpen: !!upperOpen }) },
        navigator: locks === 'none' ? {} : { locks: { request: (_n: string, _o: object, cb: (l: object | null) => unknown) => Promise.resolve(cb(lock.held ? null : {})) } },
        document: { visibilityState: 'visible', hidden: false, getElementById: () => null, body: el, createElement: () => { const c: Record<string, unknown> = Object.assign({}, el, { style: {} }); created.push(c); return c; }, addEventListener() { return undefined; }, removeEventListener() { return undefined; } },
        toastr: { info: (m: string) => toasts.push('info:' + m), success: (m: string, _t?: string, o?: { lmCategory?: string }) => toasts.push('success:' + m + (o && o.lmCategory ? ' [' + o.lmCategory + ']' : '')) },
        lmT: (k: string) => k,
        setInterval: (fn: () => void) => { intervals.push(fn); return intervals.length; }, clearInterval() { return undefined; },
        lmMbOwnUnitCell: (c: FakeCell | undefined) => !!(c && c.unit), lmUnitCellId: (id: number, n: number) => id + n * 1e9, lmIsReplayConn: () => false,
        spects: [], OgVer: 1,
        _lmHooks: {
            on(n: string, f: (d: unknown) => void) { (listeners[n] = listeners[n] || []).push(f); },
            off(n: string, f: (d: unknown) => void) { listeners[n] = (listeners[n] || []).filter(x => x !== f); },
            emit(n: string, d: unknown) { (listeners[n] || []).slice().forEach(f => f(d)); }, has: () => true
        },
        _lmLoader: {
            load(id: string, url: string) {
                loads.push(id);
                if (loaded.has(id)) return Promise.resolve();
                loaded.add(id);
                let rel = url.replace(BASE, '').replace(/\?v=.*$/, '');
                if (real?.partyCandidate && rel.endsWith('/01-08/r2/day.js')) rel = 'LMexpress/challenges/sdk/candidates/01-08-r2/day.js';
                if (!real && /^LMexpress\/challenges\/days\//.test(rel)) rel = /\/day\.js$/.test(rel) ? FIXTURE3 : FIXTURE;
                if (!fs.existsSync(path.join(root, rel))) return Promise.reject(new Error('404 ' + rel));
                if (spy && id === 'trophyAdapter') { adapterSpy(ctx, rel, spy); return Promise.resolve(); }
                run(ctx, rel);
                return Promise.resolve();
            }
        }
    });
    vm.runInContext('Date.now = function () { return globalThis.__wall; };', ctx);
    ctx['__wall'] = wall;
    ctx['legendmod'] = conn;
    run(ctx, 'LMexpress/challenges/core/live-game.js');
    const hooks = () => ctx['_lmLive'] as Hooks | undefined;
    return {
        ctx, conn, loads, toasts, fetches, sink, idb, intervals, hooks, created,
        freeLock() { lock.held = false; },
        emit(n, d) { (listeners[n] || []).slice().forEach(f => f(d)); },
        tick(ms) { mono += ms; },
        setWall(ms) { wall = ms; ctx['__wall'] = ms; },
        game: () => ctx['LMLiveGame'] as Game,
        packet(f, fault) {
            mono += 40;
            const h = hooks();
            if (!h) return;
            h.begin(conn);
            if (f) f(h);
            if (fault) h.fault(conn);
            else h.commit(conn);
        }
    };
}
/* the adapter with every detail record seen first (test only: its const global made a var) */
interface SpyHandle { detail(x: { kind: string }): void }
interface SpyAdapter { createLegendModAdapter(o: object): SpyHandle }
function adapterSpy(ctx: Ctx, rel: string, spy: (x: { kind: string }) => void): void {
    vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8').replace('const LMTrophyAdapter = ', 'var LMTrophyAdapter = '), ctx, { filename: rel });
    const A = ctx['LMTrophyAdapter'] as SpyAdapter;
    ctx['LMTrophyAdapter'] = Object.freeze(Object.assign({}, A, {
        createLegendModAdapter(o: object): SpyHandle { const h = A.createLegendModAdapter(o); return Object.freeze(Object.assign({}, h, { detail(x: { kind: string }) { spy(x); h.detail(x); } })); }
    }));
}
function own(p: Page, id: number, r: number): FakeCell {
    const c: FakeCell = { id, targetSize: r, size: r, isPlayerCell: true };
    p.conn.playerCells.push(c);
    p.conn._playerCellIDSet.add(id);
    p.conn.indexedCells[id] = c;
    return c;
}
function kinds(sink: Record<string, unknown>[], from: number): string {
    return sink.slice(from).map(e => String(e['kind']) + (e['target'] ? ':' + String(e['target']) : e['by'] ? ':' + String(e['by']) : e['cause'] ? ':' + String(e['cause']) : e['reason'] ? ':' + String(e['reason']) : '')).join(' ');
}
async function collectorTests(): Promise<void> {
    /* an unpublished day: one metadata read, nothing else */
    const empty = page([], 'free');
    empty.conn.play = true; empty.conn._lmLife = 1;
    empty.game().spawn(empty.conn);
    await until(() => empty.game().reason() === 'unpublished' && empty.loads.length > 0);
    empty.game().spawn(empty.conn);
    await settle();
    check('C1 empty manifest: no runtime, no package, no collector, one read per day', empty.loads.join() === 'challengeSdk' && empty.fetches.length === 1 && !empty.hooks() && empty.game().reason() === 'unpublished', [empty.loads, empty.fetches]);
    /* another tab holds the lease */
    const held = page([{ date: '06-15', revision: 1 }], 'held');
    held.conn.play = true; held.conn._lmLife = 1;
    held.game().spawn(held.conn);
    await until(() => held.game().reason() === 'otherTab');
    check('C2 a second tab does not track the same scope', !held.hooks() && held.toasts.some(t => /not\.otherTab/.test(t)), held.toasts);

    const p = page([{ date: '06-15', revision: 1 }], 'none');
    const a = own(p, 11, 50);
    p.conn.play = true; p.conn._lmLife = 1;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks());
    check('C3 a published day loads the SDK core, browser services and adapter, its runtime and package once and installs the collector', p.loads.join() === 'challengeSdk,trophyCore,trophyBrowser,trophyAdapter,liveTrophies,liveDay:06-15/r1' && p.game().reason() === '', p.loads);
    const sink = p.sink, at = () => sink.length;
    await until(() => sink.length >= 1);
    check('C4 the life running at activation starts as joined', sink[0] && sink[0]['kind'] === 'life.start' && sink[0]['joined'] === true, sink[0]);
    /* pre-mutation mass, merge and enemy eat in one packet */
    let s0 = at();
    const food: FakeCell = { id: 500, targetSize: 10, size: 4, isFood: true };
    const enemy: FakeCell = { id: 600, targetSize: 100, size: 60 };
    const b = own(p, 12, 30);
    p.packet(h => {
        h.eat(p.conn, 11, a, 500, food);
        h.eat(p.conn, 11, a, 600, enemy);
        enemy.targetSize = enemy.size; /* what _lmWuEat does after the hook */
        h.eat(p.conn, 11, a, 12, b);
        p.conn.playerCells = p.conn.playerCells.filter(c => c !== b); p.conn._playerCellIDSet.delete(12);
    });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'world'));
    const eatCell = sink.slice(s0).find(e => e['kind'] === 'eat' && e['target'] === 'cell');
    check('C5 food, a cell (mass before the eat: 100, not the drawn 36) and a merge, then the world', kinds(sink, s0) === 'eat:food eat:cell merge world' && !!eatCell && eatCell['mass'] === 100, kinds(sink, s0));
    /* a failed update after its eats publishes nothing of them */
    s0 = at();
    p.packet(h => { h.eat(p.conn, 11, a, 501, { id: 501, targetSize: 10, size: 10, isFood: true }); }, true);
    p.packet();
    await until(() => sink.slice(s0).some(e => e['kind'] === 'world'));
    check('C6 a faulted update drops its staged eats and breaks continuity', kinds(sink, s0) === 'gap:fault world' && sink[sink.length - 1]!['dt'] === 0, kinds(sink, s0));
    /* the monotonic clock: a stall is no credit */
    s0 = at();
    p.packet();
    p.tick(5000);
    p.packet();
    await until(() => sink.slice(s0).filter(e => e['kind'] === 'world').length >= 2);
    const worlds = sink.slice(s0).filter(e => e['kind'] === 'world');
    check('C7 world dt 40 ms, then a 5 s stall: a gap and no credit', worlds[0]!['dt'] === 40 && worlds[1]!['dt'] === 0 && kinds(sink, s0) === 'world gap:stall world', kinds(sink, s0));
    /* #223 R-BURST (INVENTORY.md): the updates queued during a stall are handled back to back. A world record carries
     * the time its handling began, the stall's gap the time the stalled update was committed (0.5 ms of handling here),
     * so the next update's dt exceeds the time after the gap; an update handled within the clock's resolution of the
     * one before carries the same time and dt 0 */
    s0 = at();
    p.packet();
    p.tick(5000);
    p.packet(() => { p.tick(0.5); });
    p.tick(-40);
    p.packet();
    p.tick(-40);
    p.packet();
    await until(() => sink.slice(s0).filter(e => e['kind'] === 'world').length >= 4);
    const burst = sink.slice(s0).filter(e => e['kind'] === 'world' || e['kind'] === 'gap'), bt = (i: number): number => Number(burst[i]!['t']);
    check('C7b a burst of queued updates after a stall: the gap at the stalled update\'s commit (0.5 ms after its world), the next update at the same time with dt 0.5, the one after it with the same time and dt 0',
        burst.map(e => e['kind']).join() === 'world,gap,world,world,world' && bt(1) - bt(2) === 0.5 && bt(3) === bt(1) && burst[3]!['dt'] === 0.5 && bt(4) === bt(3) && burst[4]!['dt'] === 0,
        burst.map(e => [e['kind'], e['t'], e['dt']]));
    /* rank: the own marker of committed boards, time only between fresh listed observations */
    s0 = at();
    p.conn.leaderboard = new Array(10).fill({}); p.conn.playerPosition = 2;
    p.hooks()!.board(p.conn);
    for (let i = 0; i < 12; i++) p.packet();
    p.tick(20);
    p.conn.playerPosition = 3;
    p.hooks()!.board(p.conn);
    p.conn.playerPosition = 0;
    for (let i = 0; i < 10; i++) p.packet();
    p.hooks()!.board(p.conn);
    await until(() => sink.slice(s0).filter(e => e['kind'] === 'rank').length >= 3);
    const rt = sink.slice(s0).find(e => e['kind'] === 'rank.time'), ranks = sink.slice(s0).filter(e => e['kind'] === 'rank');
    check('C8 rank 2 then 3: 500 ms at worst rank 3; then outside the listed 10, no time', !!rt && rt['ms'] === 500 && rt['worst'] === 3 && ranks[2]!['rank'] === 0 && ranks[2]!['listed'] === 10 && sink.slice(s0).filter(e => e['kind'] === 'rank.time').length === 1, kinds(sink, s0));
    /* #238 DC-R08: a committed board with no rows (or the own row past them) proves no rank: one rank record of listed 0
     * ends the last board (the adapter's board.unknown), once per change; the next listed board credits no time across it */
    s0 = at();
    p.conn.playerPosition = 2;
    p.hooks()!.board(p.conn);
    p.packet();
    p.conn.leaderboard = [];
    p.hooks()!.board(p.conn);
    p.packet();
    p.hooks()!.board(p.conn);
    p.conn.leaderboard = new Array(3).fill({}); p.conn.playerPosition = 5;
    p.hooks()!.board(p.conn);
    p.conn.leaderboard = new Array(10).fill({}); p.conn.playerPosition = 2;
    p.packet();
    p.hooks()!.board(p.conn);
    await until(() => sink.slice(s0).filter(e => e['kind'] === 'rank').length >= 3);
    await quiet();
    const r08 = sink.slice(s0).filter(e => e['kind'] === 'rank' || e['kind'] === 'rank.time').map(e => e['kind'] === 'rank' ? e['rank'] + '/' + e['listed'] : 'time');
    check('C8b (#238 DC-R08) an empty board after a listed one: one rank 0/0 record (the last board ends), none for the next empty or cut board, and the next listed board credits no time across them',
        r08.join() === '2/10,0/0,2/10', r08);
    /* a multibox self-feed is marked, never a kill */
    s0 = at();
    p.packet(h => { h.eat(p.conn, 11, a, 700, { id: 700, targetSize: 40, size: 40, unit: true }); });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'world'));
    check('C9 eating an own multibox unit is ownUnit and marks the life fed', kinds(sink, s0) === 'eat:ownUnit world' && sink[sink.length - 1]!['fed'] === true, kinds(sink, s0));
    /* a spectator source's copy and another connection are ignored */
    s0 = at();
    const other = Object.assign({}, p.conn);
    p.hooks()!.begin(other as FakeConn); p.hooks()!.commit(other as FakeConn);
    p.packet(h => { h.eat(p.conn, 11, a, 701, { id: 701, targetSize: 40, size: 40, spectator: 2 }); });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'world'));
    check('C10 Full Map tiles and other connections are not evidence', kinds(sink, s0) === 'world', kinds(sink, s0));
    /* the final death packet: its loss once, then the end */
    s0 = at();
    const killer: FakeCell = { id: 900, targetSize: 200, size: 200 };
    p.packet(h => {
        h.eat(p.conn, 900, killer, 11, a);
        p.conn.playerCells = []; p.conn._playerCellIDSet.clear(); p.conn.play = false;
        p.emit('lifeEnded', { conn: p.conn }); /* onPlayerDeath inside the update */
    });
    p.emit('lifeEnded', { conn: p.conn });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'life.end'));
    await settle();
    check('C11 the last packet\'s loss counts once before the death', kinds(sink, s0) === 'loss:cell life.end:death' && sink[sink.length - 1]!['mass'] === 0, kinds(sink, s0));
    /* a new life; a stale connection ends it without evidence */
    s0 = at();
    own(p, 21, 40); p.conn.play = true; p.conn._lmLife = 2;
    p.game().spawn(p.conn);
    p.conn._connectSeq = 2;
    p.packet(h => { h.eat(p.conn, 21, p.conn.indexedCells[21], 502, { id: 502, targetSize: 10, size: 10, isFood: true }); });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'life.end'));
    check('C12 a stale connection generation ends the life, its eats are not counted', kinds(sink, s0) === 'life.start life.end:reset' && sink[s0]!['joined'] === false, kinds(sink, s0));
    /* assistance ends the life's eligibility at once */
    s0 = at();
    p.conn._lmLife = 3;
    p.game().spawn(p.conn);
    p.ctx['autoPlay'] = true;
    p.packet(h => { h.eat(p.conn, 21, p.conn.indexedCells[21], 503, { id: 503, targetSize: 10, size: 10, isFood: true }); });
    await until(() => sink.slice(s0).some(e => e['kind'] === 'life.end'));
    check('C13 autoplay: the life ends as ineligible, the player is told', kinds(sink, s0) === 'life.start life.end:ineligible' && p.toasts.some(t => /not\.assisted/.test(t)) && sink[s0]!['conn'] === 2, [kinds(sink, s0), p.toasts]);
    p.ctx['autoPlay'] = false;
    /* Practice and replays are not counted */
    s0 = at();
    p.conn._lmLife = 4;
    p.ctx['LMPractice'] = { on: true };
    p.game().spawn(p.conn);
    p.packet();
    p.ctx['LMPractice'] = { on: false };
    p.ctx['_lmEvReplayOn'] = true;
    p.conn._lmLife = 5;
    p.game().spawn(p.conn);
    p.packet();
    p.ctx['_lmEvReplayOn'] = false;
    await quiet();
    check('C14 Practice and replay spawns start no life', kinds(sink, s0) === '', kinds(sink, s0));
    /* the HUD paints what the evaluators report, coalesced */
    p.conn._lmLife = 6;
    p.game().spawn(p.conn);
    await until(() => sink.length > s0);
    p.intervals.forEach(f => f());
    /* #223 (owner 2026-12-12): no trophy progress on the game screen; the counters are the profile's (daily.today) */
    const cToday = await daily(p).today(), cs1 = cToday.live ? cToday.live.find(x => x.slot === 1) : undefined, cs4 = cToday.live ? cToday.live.find(x => x.slot === 4) : undefined;
    check('C15 no game-screen HUD (one 500 ms tick, no element made): the profile\'s Today reads the evaluators\' counters (slot 1 food 1 / 10, slot 4 off)', p.intervals.length === 1 && !p.created.some(e => e['id'] === 'lm-live-trophies') &&
        !!cs1 && cs1.progress[0]?.label === 'Food eaten' && cs1.progress[0]?.current === 1 && cs1.progress[0]?.target === 10 && !!cs4 && cs4.disabled !== '', [cToday, p.created.map(e => e['id'])]);
    /* UTC midnight: the life ends, tracking stops, nothing after it counts */
    s0 = at();
    p.setWall(Date.UTC(2027, 5, 16, 0, 0, 0, 5));
    p.packet(h => { h.eat(p.conn, 21, p.conn.indexedCells[21], 504, { id: 504, targetSize: 10, size: 10, isFood: true }); });
    await until(() => p.game().reason() === 'rollover');
    await quiet();
    check('C16 midnight ends the life (rollover) and the collector', kinds(sink, s0) === 'life.end:rollover' && !p.hooks(), kinds(sink, s0));
    const stored = p.idb.data.get('days');
    check('C17 the ledger is written through the IndexedDB adapter', !!stored && stored.size === 1 && [...stored.keys()][0] === 'local|2027|06-15', stored && [...stored.keys()]);
    /* account identity: the same account logging in again keeps tracking, another one ends it */
    const q = page([{ date: '06-15', revision: 1 }], 'none');
    q.ctx['loggedIn'] = true; q.ctx['agarioUID'] = 'u1';
    own(q, 31, 40); q.conn.play = true; q.conn._lmLife = 1;
    q.game().spawn(q.conn);
    await until(() => !!q.hooks());
    q.emit('accountChanged', { uid: 'u1' });
    const keptOn = !!q.hooks();
    q.ctx['agarioUID'] = 'u2';
    q.emit('accountChanged', { uid: 'u2' });
    await until(() => q.game().reason() === 'account');
    await quiet();
    const keys = [...(q.idb.data.get('days') || new Map()).keys()];
    check('C18 a reconnect of the same account keeps tracking; another account ends it, scopes never merge', keptOn && !q.hooks() &&
        q.sink.some(e => e['kind'] === 'life.end' && e['cause'] === 'ineligible') && keys.join() === 'agario:u1|2027|06-15', keys);

    /* API 3 (grouped days, sdk/spec/): a day needing what the adapter does not offer (January 3's
     * requirements: party, donor lineage, jump motion, time bounds) is unsupported before its package loads */
    const jan = page([{ date: '06-15', revision: 1 }], 'none', ['combat.eats', 'event.time-bounds', 'interference', 'jump.motion', 'lifecycle', 'ownership', 'party.ownership', 'source.agario.live',
        'source.agario.party', 'split.confirmed', 'split.lineage']);
    jan.conn.play = true; jan.conn._lmLife = 1;
    jan.game().spawn(jan.conn);
    await until(() => jan.game().reason() === 'unsupported');
    check('G1 an API 3 day needing capabilities Legend Mod does not offer is unsupported: its package never loads, no collector', jan.loads.join() === 'challengeSdk,trophyCore,trophyBrowser,trophyAdapter' &&
        !jan.hooks() && jan.toasts.some(t => /not\.unsupported/.test(t)), [jan.loads, jan.toasts]);
    /* a day needing only the adapter's offers: attached through the SDK; the same collector records,
     * translated by the adapter, reach the day; awards after the atomic write */
    const g = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    const ga = own(g, 41, 50);
    g.conn.play = true; g.conn._lmLife = 1;
    g.game().spawn(g.conn);
    await until(() => !!g.hooks() && g.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    for (let i = 0; i < 3; i++) g.packet(h => { h.eat(g.conn, 41, ga, 700 + i, { id: 700 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => g.toasts.some(t => /success:.*modules\.daily\.unlocked/.test(t)));
    const frames = g.sink.filter(m => m['kind'] === 'frame');
    const gAwards = [...(g.idb.data.get('awards') || new Map()).keys()];
    const gRecord = (g.idb.data.get('days') || new Map()).get('local|2027|06-15') as { group?: { api: number; checkpoint: { data: { food: number } } } } | undefined;
    check('G2 an API 3 day of offered capabilities: SDK, adapter and package load (no API 2 runtime); 3 food frames, slot 1 awarded once with its group checkpoint',
        g.loads.join() === 'challengeSdk,trophyCore,trophyBrowser,trophyAdapter,trophyDay:06-15/r1' && frames.length === 3 &&
        frames.every(f => Array.isArray(f['consumption']) && (f['world'] as { intervalMs?: number } | undefined)?.intervalMs !== undefined && f['eligible'] === true) &&
        gAwards.join() === 'local|2027|06-15|1' && !!gRecord && !!gRecord.group && gRecord.group.api === 3 && gRecord.group.checkpoint.data.food === 3, [g.loads, frames.length, gAwards, gRecord]);
    g.intervals.forEach(f => f());
    const gToday = await daily(g).today(), g1 = gToday.live ? gToday.live.find(x => x.slot === 1) : undefined, g2 = gToday.live ? gToday.live.find(x => x.slot === 2) : undefined;
    check('G3 the grouped day in the profile\'s Today (no game-screen HUD): slot 1 done, slot 2\'s objective in its unit (ms), tracking, no reason', !g.created.some(e => e['id'] === 'lm-live-trophies') &&
        gToday.state === 'tracking' && gToday.reason === '' && !!g1 && g1.completed && g1.disabled === '' && !!g2 && g2.progress[0]?.label === 'Time in the top 3' && g2.progress[0]?.unit === 'ms' && g2.progress[0]?.target === 1000, gToday);
    await g.game().stop();
    check('G4 stopping detaches: no collector, nothing more is written', !g.hooks() && g.game().reason() === 'stop', g.game().reason());
    /* #223 B1: UTC midnight in a live game starts the next day's category in the same game (no respawn); the next day
     * begins with a joined life, so the food eaten before midnight never counts for it, and today keeps its own */
    const ro = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    ro.setWall(Date.UTC(2027, 5, 15, 23, 59, 58));
    const roa = own(ro, 91, 50);
    ro.conn.play = true; ro.conn._lmLife = 1;
    ro.game().spawn(ro.conn);
    await until(() => !!ro.hooks() && ro.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const roFood = (base: number, n: number) => { for (let i = 0; i < n; i++) ro.packet(h => { h.eat(ro.conn, 91, roa, base + i, { id: base + i, targetSize: 10, size: 10, isFood: true }); }); };
    roFood(1100, 2); await settle();
    ro.ctx['lmTrophyFixtureDate'] = '06-16';
    ro.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    ro.packet();
    await until(() => !!ro.hooks() && ro.loads.indexOf('trophyDay:06-16/r1') >= 0);
    await quiet();
    roFood(1200, 2); await quiet();
    const roAfter2 = [...(ro.idb.data.get('awards') || new Map()).keys()].join();
    roFood(1300, 1);
    await until(() => (ro.idb.data.get('awards') || new Map()).size > 0);
    check('G4r UTC midnight in a live game: the next day starts in the same game without a respawn; the food before midnight does not count for it (2 after midnight: nothing; the 3rd awards 06-16), and 06-15 keeps no award from it',
        roAfter2 === '' && [...(ro.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-16|1', [roAfter2, ro.loads, ro.game().reason()]);
    await ro.game().stop();
    /* #221, #223: the controlled staging path. An unpublished package (manifest without 06-15) is tracked after
     * LMLiveGame.stage('06-15') with the same collector, adapter and SDK, into the staging database only: no
     * manifest.json fetch for it, no award toast, no production ledger; a malformed stage is refused; stage(null) ends it */
    const sg = page([], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    const sa = own(sg, 81, 50);
    sg.conn.play = true; sg.conn._lmLife = 1;
    sg.game().spawn(sg.conn);
    await until(() => sg.game().reason() === 'unpublished');
    const sgBefore = sg.fetches.length, bad = [sg.game().stage('13-01'), sg.game().stage('06-15', 0)];
    const okStage = sg.game().stage('06-15', 1);
    sg.conn._lmLife = 2; sg.game().spawn(sg.conn);
    await until(() => !!sg.hooks() && sg.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    for (let i = 0; i < 3; i++) sg.packet(h => { h.eat(sg.conn, 81, sa, 900 + i, { id: 900 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => (sg.idb.data.get('awards') || new Map()).size > 0);
    const sgFetch = sg.fetches.slice(sgBefore).map(u => u.replace(/^.*LMexpress\/challenges\//, ''));
    const sgNames = sg.idb.names.slice();
    sg.game().stage(null);
    await settle();
    check('G4s staging: a malformed stage is refused; the staged unpublished package runs through the real collector, adapter and SDK with no manifest.json fetch, awards only into the staging ledger database, with no award toast; stage(null) stops tracking',
        bad.join() === 'false,false' && okStage && !sgFetch.some(u => /manifest\.json/.test(u)) && sgFetch.some(u => /06-15\/r1\/description\.json/.test(u)) &&
        sgNames.length > 0 && sgNames.every(n => n === 'lmLiveTrophiesStaging') && !sg.toasts.some(t => /success:/.test(t)) && !sg.hooks(), [bad, okStage, sgFetch, sgNames, sg.toasts]);
    /* contract 1.9.0 (#223 L7): a day requiring source.agario.experimental is tracked in official Experimental only */
    const x = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.experimental', 'source.agario.live', 'world.interval', 'world.mass']);
    const xa = own(x, 61, 50);
    x.conn.play = true; x.conn._lmLife = 1;
    x.game().spawn(x.conn);
    await until(() => !!x.hooks());
    await quiet();
    for (let i = 0; i < 3; i++) x.packet(h => { h.eat(x.conn, 61, xa, 750 + i, { id: 750 + i, targetSize: 10, size: 10, isFood: true }); });
    await quiet();
    const xFfa = x.sink.filter(m => m['kind'] === 'frame').length, xFfaAwards = (x.idb.data.get('awards') || new Map()).size;
    x.conn.gameMode = ':experimental'; x.conn._lmLife = 2; x.game().spawn(x.conn);
    await quiet();
    for (let i = 0; i < 3; i++) x.packet(h => { h.eat(x.conn, 61, xa, 760 + i, { id: 760 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => (x.idb.data.get('awards') || new Map()).size > 0);
    check('G4x an Experimental day (source.agario.experimental): no frame and no award in FFA; in Experimental the same collector, adapter and SDK award slot 1',
        xFfa === 0 && xFfaAwards === 0 && [...(x.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-15|1', [xFfa, xFfaAwards, x.loads, x.game().reason()]);
    await x.game().stop();
    /* contract 1.10.0 (#223, Day 10): a day requiring source.expandingland.live is tracked on the official Expanding Land FFA
     * server only: not on Agar.io FFA, not on a LegendWorld server of another host; its leaderboard comes from opcode 49 */
    const el = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.expandingland.live', 'world.interval', 'world.mass']);
    const ea = own(el, 71, 50);
    el.conn.play = true; el.conn._lmLife = 1;
    el.game().spawn(el.conn);
    await until(() => !!el.hooks());
    const elFood = (base: number) => { for (let i = 0; i < 3; i++) el.packet(h => { h.eat(el.conn, 71, ea, base + i, { id: base + i, targetSize: 10, size: 10, isFood: true }); }); };
    await quiet(); elFood(800); await quiet();
    const elAgar = (el.idb.data.get('awards') || new Map()).size + el.sink.filter(m => m['kind'] === 'frame').length;
    el.conn.serverType = 'expandingland'; el.conn.isLegendWorld = true; el.conn.gameMode = ':expandingland'; el.conn._lmElTokenHost = false; el.conn._lmLife = 2; el.game().spawn(el.conn);
    await quiet(); elFood(810); await quiet();
    const elPrivate = (el.idb.data.get('awards') || new Map()).size + el.sink.filter(m => m['kind'] === 'frame').length;
    el.conn._lmElTokenHost = true; el.conn._lmLife = 3; el.game().spawn(el.conn);
    await quiet(); elFood(820);
    await until(() => (el.idb.data.get('awards') || new Map()).size > 0);
    check('G4l an Expanding Land day (source.expandingland.live): nothing on Agar.io FFA or on a LegendWorld server of another host; on the official Expanding Land FFA server (mode expandingland.ffa) the same collector, adapter and SDK award slot 1',
        elAgar === 0 && elPrivate === 0 && [...(el.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-15|1', [elAgar, elPrivate, el.game().reason()]);
    await el.game().stop();
    /* #223 stall-modes (adapter 11, 7-party-local): combat.accounting with combat.eats in Experimental, Expanding Land and
     * Party-local, from the same world update path as FFA. A stall after complete updates settles complete (the day's next
     * frame is seq + 2, nothing lost); a spiked eater of an own cell (a virus or an Expanding Land mothercell) settles the
     * next stall incomplete. Before adapter 11 these days were refused as unsupported and saw no frame */
    const stallModes: string[] = [];
    for (const m of ['experimental', 'expandingland', 'party'] as const) {
        const src = m === 'experimental' ? ['source.agario.experimental', 'source.agario.live'] : m === 'expandingland' ? ['source.expandingland.live'] : ['source.agario.live', 'source.agario.party-local'];
        const sm = page([{ date: '06-15', revision: 1 }], 'none', ['combat.accounting', 'combat.eats', 'lifecycle', 'ownership', ...src, 'world.interval', 'world.mass'].sort());
        if (m === 'party') sm.ctx['application'] = { partyToken: 'stall-room', playerID: 1, teamPlayers: [] };
        if (m === 'expandingland') { sm.conn.serverType = 'expandingland'; sm.conn.isLegendWorld = true; sm.conn._lmElTokenHost = true; }
        sm.conn.gameMode = ':' + m;
        const sa = own(sm, 41, 50), sb = own(sm, 42, 40);
        sm.conn.play = true; sm.conn._lmLife = 1;
        sm.game().spawn(sm.conn);
        await until(() => !!sm.hooks() || sm.game().reason() === 'unsupported', 5000);
        await quiet();
        const s0 = sm.sink.length;
        sm.packet(h => { h.eat(sm.conn, 41, sa, 960, { id: 960, targetSize: 10, size: 10, isFood: true }); });
        sm.packet();
        sm.tick(1500);
        sm.packet();
        const spike: FakeCell = { id: 970, targetSize: 100, size: 100, isVirus: true };
        sm.packet(h => { h.eat(sm.conn, 970, spike, 42, sb); sm.conn.playerCells = sm.conn.playerCells.filter(c => c !== sb); sm.conn._playerCellIDSet.delete(42); });
        sm.tick(1500);
        sm.packet();
        await quiet();
        const out = sm.sink.slice(s0).filter(e => e['kind'] === 'frame' || (e['kind'] === 'boundary' && e['reason'] === 'combat-settled'));
        const first = out.findIndex(e => e['kind'] === 'boundary');
        const before = out[first - 1], after = out[first + 1];
        stallModes.push(m + ':' + out.filter(e => e['kind'] === 'boundary').map(e => String(e['complete'])).join('/') +
            ':' + (!!before && !!after && after['kind'] === 'frame' && after['seq'] === Number(before['seq']) + 2));
        await sm.game().stop();
    }
    check('G4m combat.accounting in Experimental, Expanding Land and Party-local: a stall after complete updates settles complete and the next frame is seq + 2 (nothing lost); a spiked eater of an own cell settles the next stall incomplete',
        stallModes.join() === 'experimental:true/false:true,expandingland:true/false:true,party:true/false:true', stallModes);
    /* no adapter (#143): its script fails to load, or loads without defining window.LMTrophyAdapter.
     * Nothing is tracked and nothing waits for it: no collector, no HUD interval, no toast, no write,
     * no evidence, no exception; the next spawn loads nothing again (the existing 5 minute retry) */
    for (const how of ['missing', 'empty'] as const) {
        const n = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'world.mass']);
        const base = n.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
        n.ctx['_lmLoader'] = { load(id: string, url: string) { if (id !== 'trophyAdapter') return base.load(id, url); n.loads.push(id); return how === 'missing' ? Promise.reject(new Error('404')) : Promise.resolve(); } };
        own(n, 51, 50);
        n.conn.play = true; n.conn._lmLife = 1;
        n.game().spawn(n.conn);
        await until(() => n.game().reason() === 'loadFailed');
        const loads = n.loads.join();
        n.game().spawn(n.conn);
        n.packet(h => { h.eat(n.conn, 51, n.conn.playerCells[0] as FakeCell, 900, { id: 900, targetSize: 10, size: 10, isFood: true }); });
        await settle();
        check('G13 without the adapter (' + how + '): nothing is tracked, no collector, timer, toast, write or evidence; the next spawn does not load again',
            n.game().reason() === 'loadFailed' && !n.hooks() && !n.intervals.length && !n.toasts.length && !(n.idb.data.get('days') || new Map()).size && !n.sink.length && n.loads.join() === loads &&
            loads === 'challengeSdk,trophyCore,trophyBrowser,trophyAdapter', [n.game().reason(), n.loads, n.toasts, n.intervals.length, n.sink.length]);
    }
    /* without Web Locks, another tab wrote today's record first (food 1): the ledger's seq stops this
     * writer (persistence.md); the player is told as for a lease, the collector is uninstalled (no
     * per-packet work while another tab tracks) and the other record is kept. The next spawn takes
     * over from that newer record, never from this page's stale progress */
    const cf = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    const cfa = own(cf, 71, 50);
    cf.conn.play = true; cf.conn._lmLife = 1;
    cf.game().spawn(cf.conn);
    await until(() => !!cf.hooks() && cf.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const cfDays = cf.idb.data.get('days'), cfKey = 'local|2027|06-15';
    const otherRecord = {
        id: cfKey, scope: 'local', year: 2027, date: '06-15', seq: 1, updatedAt: 0, other: true, slots: [1, 2, 3, 4, 5].map(n => ({ slot: n, revision: 1, schema: 1, checkpoint: null, stages: [] })),
        group: { api: 3, revision: 1, schema: 1, checkpoint: { version: 1, date: '06-15', revision: 1, schema: 1, data: { food: 1, top3: 0 } } }
    };
    if (cfDays) cfDays.set(cfKey, otherRecord);
    for (let i = 0; i < 3; i++) cf.packet(h => { h.eat(cf.conn, 71, cfa, 710 + i, { id: 710 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => cf.toasts.some(t => /not\.otherTab/.test(t)) && !cf.hooks());
    const cfRec = cfDays ? cfDays.get(cfKey) : undefined;
    const cfShown = cf.created.some(e => e['id'] === 'lm-live-trophies') ? 'block' : '';
    check('G9 a second writer without Web Locks: the seq conflict stops it, the player is told (as another tab), the collector is uninstalled, no game-screen HUD, nothing is overwritten or awarded',
        cf.toasts.some(t => /info:modules\.live\.not\.otherTab/.test(t)) && !cf.toasts.some(t => /success:/.test(t)) && !cf.hooks() && cf.game().reason() === 'otherTab' && cfShown !== 'block' &&
        !!cfRec && cfRec['other'] === true && cfRec['seq'] === 1 && (cf.idb.data.get('awards') || new Map()).size === 0, [cf.toasts, cf.game().reason(), cfShown, cfRec]);
    /* the next life activates again: tracking continues from the other writer's record (food 1 + 2) */
    cf.conn._lmLife = 2;
    cf.game().spawn(cf.conn);
    await until(() => !!cf.hooks());
    await quiet();
    for (let i = 0; i < 2; i++) cf.packet(h => { h.eat(cf.conn, 71, cfa, 720 + i, { id: 720 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => cf.toasts.some(t => /success:.*modules\.daily\.unlocked/.test(t)));
    const cfAfter = cfDays ? cfDays.get(cfKey) as { seq?: number; group?: { checkpoint: { data: { food: number } } } } | undefined : undefined;
    check('G10 after a conflict the next spawn takes over from the newer record (never this page\'s stale progress): food 1 + 2 awards slot 1 once',
        !!cf.hooks() && !!cfAfter && (cfAfter.seq || 0) >= 2 && !!cfAfter.group && cfAfter.group.checkpoint.data.food === 3 &&
        [...(cf.idb.data.get('awards') || new Map()).keys()].join() === cfKey + '|1', [cfAfter, [...(cf.idb.data.get('awards') || new Map()).keys()]]);
    await cf.game().stop();
    /* Web Locks: another tab holds the scope's lease, so this API 3 page is otherTab: the collector is
     * uninstalled at once (the world update and leaderboard pay one property check, as for API 2, C2);
     * the other tab crashes (the browser frees its lease) and the next spawn takes over */
    const ot = page([{ date: '06-15', revision: 1 }], 'held', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    const ota = own(ot, 81, 50);
    ot.conn.play = true; ot.conn._lmLife = 1;
    ot.game().spawn(ot.conn);
    await until(() => ot.toasts.some(t => /not\.otherTab/.test(t)) && !ot.hooks());
    const idleOk = !ot.hooks() && ot.game().reason() === 'otherTab';
    const ot0 = ot.sink.length;
    for (let i = 0; i < 3; i++) ot.packet(h => { h.eat(ot.conn, 81, ota, 730 + i, { id: 730 + i, targetSize: 10, size: 10, isFood: true }); });
    await settle();
    check('G11 API 3 with another tab holding the lease: otherTab, the player is told, the collector is uninstalled (no per-packet work), nothing reaches a day',
        idleOk && ot.sink.length === ot0 && (ot.idb.data.get('days') || new Map()).size === 0, [ot.game().reason(), !!ot.hooks(), ot.toasts]);
    ot.freeLock();
    ot.conn._lmLife = 2;
    ot.game().spawn(ot.conn);
    await until(() => !!ot.hooks() && ot.game().reason() === '');
    await quiet();
    for (let i = 0; i < 3; i++) ot.packet(h => { h.eat(ot.conn, 81, ota, 740 + i, { id: 740 + i, targetSize: 10, size: 10, isFood: true }); });
    await until(() => ot.toasts.some(t => /success:.*modules\.daily\.unlocked/.test(t)));
    check('G12 after the other tab crashed (lease freed) the next spawn takes over: the collector is back, 3 food award slot 1 once',
        !!ot.hooks() && [...(ot.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-15|1' && ot.sink.filter(m => m['kind'] === 'frame').length === 3,
        [ot.game().reason(), [...(ot.idb.data.get('awards') || new Map()).keys()], ot.sink.length]);
    await ot.game().stop();

    /* the collector's detail for January 1 and 2's capabilities, through the adapter and the SDK:
     * one incarnation per cell object (a reused wire id is a new one), owners, own cells, a split
     * request matched with the new own cell, a remote virus eat, the death's settled accounting, a
     * multibox unit */
    const d = page([{ date: '06-15', revision: 1 }], 'none', ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh',
        'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.mass']);
    const da = own(d, 51, 50);
    d.conn.play = true; d.conn._lmLife = 1;
    d.game().spawn(d.conn);
    await until(() => !!d.hooks() && d.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const db = own(d, 52, 40);
    const e1: FakeCell = { id: 600, targetSize: 40, size: 30 }, e2: FakeCell = { id: 600, targetSize: 45, size: 30 };
    const remote: FakeCell = { id: 700, targetSize: 100, size: 100 }, virus: FakeCell = { id: 800, targetSize: 100, size: 100, isVirus: true };
    const dropOwn = (c: FakeCell): void => { d.conn.playerCells = d.conn.playerCells.filter(x => x !== c); d.conn._playerCellIDSet.delete(c.id); };
    const d0 = d.sink.length;
    d.packet(h => { h.eat(d.conn, 51, da, 600, e1); h.eat(d.conn, 51, da, 52, db); dropOwn(db); h.eat(d.conn, 700, remote, 800, virus); });
    d.packet(h => { h.eat(d.conn, 51, da, 600, e2); });
    d.emit('splitSent', { conn: d.conn });
    const dc = own(d, 53, 30);
    d.packet();
    const dk: FakeCell = { id: 900, targetSize: 200, size: 200 };
    d.packet(h => { h.eat(d.conn, 900, dk, 53, dc); h.eat(d.conn, 900, dk, 51, da); dropOwn(dc); dropOwn(da); d.conn.play = false; });
    /* the death's settled accounting (G7) follows the last of these updates; nothing ends the life here */
    await until(() => d.sink.slice(d0).some(m => m['kind'] === 'boundary' && m['reason'] === 'combat-settled'));
    await quiet();
    const msgs = d.sink.slice(d0) as unknown as TrophyDayMessage[];
    const fr = msgs.filter((m): m is TrophyDayFrame => m.kind === 'frame');
    const f1 = fr[0], f2 = fr[1], f3 = fr[2], f4 = fr[3];
    const tokA = f1 && f1.world && f1.world.cells && f1.world.cells[0] ? f1.world.cells[0].id : '?';
    const c1 = (f1 && f1.combat) || [], c2 = (f2 && f2.combat) || [];
    check('G5 the detail: own cells are incarnation tokens (a joined life has no births), an enemy eat names the victim\'s own remote owner, an own merge both own cells; owners complete',
        fr.length >= 4 && !!f1 && !!f1.world && f1.world.births === 0 && f1.world.cells !== undefined && f1.world.cells.length === 1 && f1.ownedLives.length === 1 &&
        c1.length === 2 && c1[0] !== undefined && c1[0].kind === 'enemy' && c1[0].eater === tokA && c1[0].victimOwner === c1[0].victim.replace('.i', '.p') && c1[0].mass === 16 &&
        c1[1] !== undefined && c1[1].kind === 'merge' && c1[1].eater === tokA && c1[1].victimOwner === c1[1].eaterOwner && fr.slice(0, 3).every(f => f.continuity),
        [f1, c1]);
    const v1 = (f1 && f1.splitInteractions) || [], s3 = (f3 && f3.splitInteractions) || [];
    check('G6 the same wire id in a new cell object is a new incarnation; a remote player\'s virus eat is a virus record; one split request and one new own cell are its split',
        c2.length === 1 && c2[0] !== undefined && c1[0] !== undefined && c2[0].victim !== c1[0].victim && c2[0].eater === tokA &&
        v1.some(e => e.kind === 'virus' && e.beforeMass === 100 && e.ordinaryNearby) && !!f3 && !!f3.world && f3.world.births === 1 &&
        s3.length === 1 && s3[0] !== undefined && s3[0].kind === 'split' && s3[0].children.length === 1 && s3[0].beforeCount === 1 && s3[0].beforeMass === 25, [c2, v1, s3]);
    const after = msgs.slice(msgs.indexOf(f4 as TrophyDayMessage) + 1).filter(m => m.kind === 'boundary').map(m => m.kind === 'boundary' ? m.reason + (m.complete === undefined ? '' : ':' + m.complete) : '');
    check('G7 the death packet, still eligible and in the life\'s stream: both losses with the killer\'s owner, mass 0, then the settled accounting (complete)',
        !!f4 && !!f4.world && f4.world.count === 0 && f4.eligible && !!f3 && f4.stream === f3.stream && JSON.stringify((f4.combat || []).map(e => e.kind)) === '["loss","loss"]' &&
        (f4.combat || []).every(e => e.eaterOwner === e.eater.replace('.i', '.p')) && after[0] === 'combat-settled:true', [f4, after]);
    /* a multibox unit alive: its life is an owner, a record with another player's cell is incomplete */
    const dn = own(d, 61, 50);
    d.conn.playerCells = [dn]; d.conn._playerCellIDSet = new Set([61]);
    d.conn._lmLife = 2; d.conn.play = true;
    d.ctx['spects'] = [{ player: true, active: true, number: 2, connectionGeneration: 5, _lmLife: 3 }];
    d.game().spawn(d.conn);
    const d1 = d.sink.length;
    d.packet();
    d.packet(h => { h.eat(d.conn, 61, dn, 650, { id: 650, targetSize: 30, size: 30 }); });
    await until(() => d.sink.slice(d1).filter(m => m['kind'] === 'frame').length >= 2);
    /* the unit closed: its cells can stay in the world, so an enemy eat stays incomplete for a while */
    d.ctx['spects'] = [];
    d.packet(h => { h.eat(d.conn, 61, dn, 660, { id: 660, targetSize: 30, size: 30 }); });
    await until(() => d.sink.slice(d1).filter(m => m['kind'] === 'frame').length >= 3);
    const mf = d.sink.slice(d1).filter(m => m['kind'] === 'frame') as unknown as TrophyDayFrame[];
    check('G8 with a multibox unit its living life is a listed owner; the packet with an enemy eat is incomplete (independence not proven), also just after the unit closed',
        mf.length >= 3 && mf.slice(0, 2).every(f => f.ownedLives.length === 2 && /\.u2\.g5\.l3$/.test(f.ownedLives[1] as string)) && !!mf[0] && mf[0].continuity && !!mf[1] && !mf[1].continuity &&
        !!mf[2] && mf[2].ownedLives.length === 1 && !mf[2].continuity, mf);
    await d.game().stop();
}

/* ---- the published days (manifest.json): the repository's own manifest, descriptions and packages
 * on a fake clock. Each published day loads and negotiates on its UTC date only (the HUD shows its
 * running group); on a date with no day nothing but the metadata reader loads ---- */
async function partyLocalCandidateTests(): Promise<void> {
    const wall = Date.UTC(2027, 0, 8, 12);
    const p = page([], 'free', undefined, { wall, partyCandidate: true });
    const a = own(p, 91, 600);
    const app = { partyToken: 'test-room', playerID: 1, teamPlayers: [{ id: 2, alive: true, mass: 1000, updateTime: wall }] };
    p.ctx['application'] = app; p.conn.play = true; p.conn._lmLife = 1;
    p.conn.gameMode = ':ffa'; p.game().spawn(p.conn);
    await until(() => !!p.hooks());
    await settle();
    const capture = () => p.packet(h => {
        for (let i=0;i<20;i++) h.eat(p.conn,91,a,900+i,{id:900+i,targetSize:160,size:160});
    });
    capture(); await settle();
    check('P8-1 Party-local candidate rejects FFA before awards', !(p.idb.data.get('awards') || new Map()).size);
    p.conn.gameMode=':party'; p.conn._lmLife=2; p.game().spawn(p.conn);
    /* (the candidate fixture's revision 2 on purpose: partyCandidate) */
    await ready('January 8 r2 candidate', () => p.loads.includes('trophyDay:01-08/r2'));
    await quiet();
    app.teamPlayers[0]!.updateTime=wall-5000; p.packet(); capture(); await settle();
    check('P8-2 expired relay claims cannot earn a trophy', !(p.idb.data.get('awards') || new Map()).size);
    app.teamPlayers[0]!.updateTime=wall; app.teamPlayers[0]!.id=1;
    p.packet(); capture(); await settle();
    check('P8-3 own relay entry cannot count as a teammate', !(p.idb.data.get('awards') || new Map()).size);
    app.teamPlayers[0]!.id=2; app.partyToken='other-room';
    p.packet(); capture(); await settle();
    check('P8-4 changed token invalidates life before an award', !(p.idb.data.get('awards') || new Map()).size);
    p.conn._lmLife=3; p.game().spawn(p.conn); await settle();
    p.packet(); capture();
    await until(() => (p.idb.data.get('awards') || new Map()).has('local|2027|01-08|3'));
    check('P8-5 actual collector, adapter, SDK and ledger award local Party capture slot after new spawn', (p.idb.data.get('awards') || new Map()).size===1);
    await p.game().stop();
}
/* the collector's audited helper list with its unassisted values (read from live-game.js: one list, never a copy) */
function helpersNeutral(): Record<string, unknown> {
    const m = /const HELPERS = Object\.freeze\((\{[^}]*\})\);/.exec(fs.readFileSync(path.join(root, 'LMexpress/challenges/core/live-game.js'), 'utf8'));
    if (!m) throw new Error('live-game.js: the helper list was not found');
    return vm.runInNewContext('(' + m[1] + ')') as Record<string, unknown>;
}
/* #238 DC-C01: January 15 (Pure Skill, the revision the manifest publishes: REVISION, DC-R10) through the real collector, adapter, SDK and ledger.
 * A life spawned while tracked; 100 updates of 40 ms, one 1.5 s stall, 100 more, then 10,000 mass. A settled stall
 * keeps the unassisted life (slot 4, best mass, awarded; slot 1 survives the stall without crediting it: 8 s, never 9);
 * a fault, a hidden page, a helper turned on, runtime assistance (Full Map) during the stall, an incomplete stretch
 * before it and a joined life each end it */
async function pureSkillTests(): Promise<void> {
    const wall = Date.UTC(2027, 0, 15, 12);
    const one = async (variant: 'stall' | 'fault' | 'hidden' | 'helper' | 'runtime' | 'incomplete' | 'joined' | 'edge' | 'over'): Promise<string> => {
        const p = page([], 'free', undefined, { wall });
        p.ctx['defaultmapsettings'] = helpersNeutral();
        let onVis: (() => void) | null = null;
        const doc = p.ctx['document'] as { visibilityState: string; hidden: boolean; addEventListener(n: string, f: () => void): void };
        doc.addEventListener = (n: string, f: () => void) => { if (n === 'visibilitychange') onVis = f; };
        const a = own(p, 91, 700), b = own(p, 92, 100);
        p.conn.play = true; p.conn._lmLife = 1;
        p.conn.leaderboard = new Array(10).fill({}); p.conn.playerPosition = 2;
        p.game().spawn(p.conn);
        await ready('January 15 r' + REVISION('01-15'), () => !!p.hooks() && p.loads.indexOf('trophyDay:01-15/r' + REVISION('01-15')) >= 0);
        await quiet();
        if (variant !== 'joined') { p.conn._lmLife = 2; p.game().spawn(p.conn); }
        const run = (n: number): void => { for (let i = 0; i < n; i++) { p.packet(); if (i % 10 === 0) p.hooks()!.board(p.conn); } };
        run(100);
        if (variant === 'incomplete') {
            /* a virus eats an own cell: the update and its stretch's settlement are incomplete */
            const spike: FakeCell = { id: 970, targetSize: 100, size: 100, isVirus: true };
            p.packet(h => { h.eat(p.conn, 970, spike, 92, b); p.conn.playerCells = p.conn.playerCells.filter(c => c !== b); p.conn._playerCellIDSet.delete(92); });
        }
        if (variant === 'hidden') { doc.visibilityState = 'hidden'; doc.hidden = true; if (onVis) (onVis as () => void)(); doc.visibilityState = 'visible'; doc.hidden = false; if (onVis) (onVis as () => void)(); }
        if (variant === 'helper') {
            const s = p.ctx['defaultmapsettings'] as Record<string, unknown>;
            s['splitRange'] = true; p.emit('settingApplied', { key: 'splitRange', same: false });
            s['splitRange'] = false; p.emit('settingApplied', { key: 'splitRange', same: false });
        }
        if (variant === 'runtime') { p.ctx['fullSpectator'] = true; p.intervals.forEach(f => f()); p.ctx['fullSpectator'] = false; }
        if (variant === 'fault') p.packet(undefined, true);
        else { p.tick(1500); p.packet(); }
        run(100);
        a.targetSize = 1000;
        /* #251 DC-251-R04: the update that reaches the mass also eats pellets: 256 staged records (the ceiling, edge) or 257 (over) */
        const pellets = variant === 'edge' ? 256 : variant === 'over' ? 257 : 0;
        p.packet(pellets ? h => { for (let i = 0; i < pellets; i++) h.eat(p.conn, 91, a, 20000 + i, { id: 20000 + i, targetSize: 5, size: 5, isFood: true }); } : undefined);
        await quiet();
        await settle();
        await quiet();
        p.intervals.forEach(f => f());
        const t = await daily(p).today(), s1 = t.live ? t.live.find(x => x.slot === 1) : undefined, s5 = t.live ? t.live.find(x => x.slot === 5) : undefined;
        const awards = [...(p.idb.data.get('awards') || new Map()).keys()].map(k => k.slice(-1)).join('');
        await p.game().stop();
        return variant + ':' + awards + ':' + (s1 && s1.progress[0] ? s1.progress[0].current : '-') + ':' + (s5 && s5.progress[0] ? s5.progress[0].current : '-');
    };
    const out: string[] = [];
    for (const v of ['stall', 'fault', 'hidden', 'helper', 'runtime', 'incomplete', 'joined'] as const) out.push(await one(v));
    const edge = await one('edge'), over = await one('over');
    check('DC-C01 (#238) January 15 r' + REVISION('01-15') + ' through the collector, adapter, SDK and ledger: a settled stall keeps the unassisted life (best mass awarded; survival 8 s and the Top 3 hold go on, the stalled 1.5 s never credited); a fault, a hidden page, a helper turned on, Full Map during the stall, an incomplete stretch before it and a joined life end it',
        out.join() === 'stall:4:8:7,fault::3:3,hidden::3:3,helper::3:3,runtime::3:3,incomplete::3:3,joined::0:0', out);
    check('DC-251-R04 (#251) the published January 15 evaluator and the ledger at the staging ceiling: the update that reaches the best mass with 256 staged records (its pellet eats) is complete and awards slot 4 as without them; with 257 it fails closed (overflow): nothing of it counts and the life ends, no award',
        edge === 'edge:4:8:7' && /^over::/.test(over), [edge, over]);
}
/* #238 DC-R03 (MATRIX F4): January 9 r3 (Conquer & Survive, the published package) in Teams through the real collector,
 * adapter, SDK and ledger. A confirmed spawn at 1,024 mass and a 19% team share (the low point of slot 3), then 3,136
 * mass at a 55% share: slot 1's life reaching 2,000 and slot 3's comeback both count. A Multibox unit in play between
 * them (the unit's stretch sends no Teams frame, the collector notes the unit) ends the life's single-life evidence:
 * the frames after it name a new, joined life, so neither counts. A stall of the same length keeps the life (R9-1). */
async function teamsMultiboxTests(): Promise<void> {
    const one = async (variant: 'control' | 'unit' | 'stall' | 'unit-before'): Promise<string> => {
        const p = page([], 'free', undefined, { wall: Date.UTC(2027, 0, 9, 12) });
        const H = (): Hooks & { competitionPie(c: FakeConn, s: number[], k: string[]): void } => p.hooks() as Hooks & { competitionPie(c: FakeConn, s: number[], k: string[]): void };
        p.conn.gameMode = ':teams';
        const a = own(p, 61, 320) as FakeCell & { _lmServerColor?: string };
        a._lmServerColor = '#ff0000';
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await ready('January 9 r' + REVISION('01-09'), () => !!p.hooks() && p.loads.indexOf('trophyDay:01-09/r' + REVISION('01-09')) >= 0);
        await quiet();
        if (variant === 'unit-before') { p.ctx['spects'] = [{ player: true }]; p.packet(); p.ctx['spects'] = []; p.tick(60001); }
        p.conn._lmLife = 2; p.game().spawn(p.conn);
        const frame = (share: number): void => { H().competitionPie(p.conn, [share, (1 - share) / 2, (1 - share) / 2], ['#ff0000', '#00ff00', '#0000ff']); p.packet(); };
        for (let i = 0; i < 5; i++) frame(.19);
        if (variant === 'unit') {
            /* a unit plays: no Teams frame while it does and for a minute after (competitionReady); P1 grows meanwhile */
            p.ctx['spects'] = [{ player: true }];
            for (let i = 0; i < 5; i++) frame(.30);
            a.targetSize = a.size = 560;
            p.ctx['spects'] = [];
            p.tick(60001);
        } else if (variant === 'stall') { a.targetSize = a.size = 560; p.tick(1500); }
        else a.targetSize = a.size = 560;
        for (let i = 0; i < 5; i++) frame(.55);
        await quiet();
        await settle();
        await quiet();
        p.intervals.forEach(f => f());
        const t = await daily(p).today(), s1 = t.live ? t.live.find(x => x.slot === 1) : undefined, s3 = t.live ? t.live.find(x => x.slot === 3) : undefined;
        const lv = daily(p).live(), lives = lv ? (lv.joined ? 'joined' : 'whole') : '-';
        await p.game().stop();
        return variant + ':' + (s1 && s1.progress[1] ? s1.progress[1].current : '-') + ':' + (s3 && s3.progress[0] ? s3.progress[0].current : '-') + ':' + lives;
    };
    const out: string[] = [];
    for (const v of ['control', 'unit', 'stall', 'unit-before'] as const) out.push(await one(v));
    check('DC-R03 (#238, MATRIX F4) January 9 r3 in Teams through the collector, adapter, SDK and ledger: a confirmed life from 1,024 mass at 19% to 3,136 at 55% counts its 2,000 and its comeback; a Multibox unit in play in between ends the life\'s single-life evidence (the frames after it name a new joined life: neither counts, and the collector reports the life as joined); a stall keeps the life; a unit closed a minute before the spawn changes nothing',
        out.join() === 'control:1:1:whole,unit:0:0:joined,stall:1:1:whole,unit-before:1:1:whole', out);
}
/* #238 DC-C02: a day whose five trials are all awarded requests nothing (no transaction): UTC midnight still ends it
 * in a live game, and the next day's category starts without a respawn (its first life a joined one) and earns its
 * own trial; FFA (the begin of an idle update) and Battle Royale (competition readiness checks the date first) */
async function rolloverDoneTests(): Promise<void> {
    const caps = ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass'];
    const ro = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'none', caps);
    ro.setWall(Date.UTC(2027, 5, 15, 23, 59, 50));
    ro.ctx['lmTrophyFixtureAll'] = true;
    const a = own(ro, 91, 50);
    ro.conn.play = true; ro.conn._lmLife = 1;
    ro.game().spawn(ro.conn);
    await until(() => !!ro.hooks() && ro.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const food = (base: number, n: number) => { for (let i = 0; i < n; i++) ro.packet(h => { h.eat(ro.conn, 91, a, base + i, { id: base + i, targetSize: 10, size: 10, isFood: true }); }); };
    food(1100, 1);
    await until(() => (ro.idb.data.get('awards') || new Map()).size === 5);
    await quiet();
    food(1150, 2); await quiet();
    const framesDone = ro.sink.filter(m => m['kind'] === 'frame').length;
    food(1160, 2); await quiet();
    const idleBefore = ro.sink.filter(m => m['kind'] === 'frame').length === framesDone;
    ro.ctx['lmTrophyFixtureAll'] = false;
    ro.ctx['lmTrophyFixtureDate'] = '06-16';
    ro.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    ro.packet();
    await until(() => !!ro.hooks() && ro.loads.indexOf('trophyDay:06-16/r1') >= 0);
    await quiet();
    food(1200, 2); await quiet();
    const after2 = [...(ro.idb.data.get('awards') || new Map()).keys()].filter(k => /06-16/.test(k)).length;
    food(1300, 1);
    await until(() => [...(ro.idb.data.get('awards') || new Map()).keys()].some(k => /06-16/.test(k)));
    const keys = [...(ro.idb.data.get('awards') || new Map()).keys()];
    check('DC-C02 (#238) a fully awarded day (no transaction while it requests nothing) still ends at UTC midnight in a live game: the next day starts without a respawn, the food before midnight does not count for it (2 after: nothing; the 3rd awards 06-16 slot 1), 06-15 keeps its five',
        idleBefore && after2 === 0 && keys.filter(k => /06-15/.test(k)).length === 5 && keys.filter(k => /06-16/.test(k)).join() === 'local|2027|06-16|1', [idleBefore, after2, keys, ro.loads, ro.game().reason()]);
    await ro.game().stop();
    /* Battle Royale (observe.mode-competition): one round awards all five, the plan releases the competition */
    const br = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'none', ['lifecycle', 'observe.mode-competition', 'ownership', 'source.agario.live']);
    br.setWall(Date.UTC(2027, 5, 15, 23, 59, 50));
    br.ctx['lmTrophyFixtureAll'] = true;
    own(br, 81, 50);
    br.conn.gameMode = ':battleroyale'; (br.conn as unknown as { battleRoyale: { started: boolean } }).battleRoyale = { started: true };
    br.conn.play = true; br.conn._lmLife = 1;
    br.game().spawn(br.conn);
    await until(() => !!br.hooks() && br.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const H = (): Hooks & { competitionBR(c: FakeConn, phase: string, v: number): void } => br.hooks() as Hooks & { competitionBR(c: FakeConn, phase: string, v: number): void };
    H().competitionBR(br.conn, 'start', 5);
    H().competitionBR(br.conn, 'state', 50);
    await until(() => (br.idb.data.get('awards') || new Map()).size === 5);
    await quiet();
    br.ctx['lmTrophyFixtureAll'] = false;
    br.ctx['lmTrophyFixtureDate'] = '06-16';
    br.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    br.packet();
    await until(() => br.loads.indexOf('trophyDay:06-16/r1') >= 0);
    await quiet();
    const brKeys = [...(br.idb.data.get('awards') || new Map()).keys()];
    check('DC-C02 (#238) Battle Royale: with all five awarded (no competition requested) midnight still rolls the day over in the game (06-16 loads), 06-15 keeps its five',
        br.loads.indexOf('trophyDay:06-16/r1') >= 0 && brKeys.length === 5 && brKeys.every(k => /06-15/.test(k)), [br.loads, brKeys, br.game().reason()]);
    await br.game().stop();
    /* the next day's package fails to load: the finished day still stops at midnight, nothing is tracked, the activation retries after 5 min */
    const lf = page([{ date: '06-15', revision: 1 }], 'none', caps);
    lf.setWall(Date.UTC(2027, 5, 15, 23, 59, 50));
    lf.ctx['lmTrophyFixtureAll'] = true;
    const la = own(lf, 71, 50);
    lf.conn.play = true; lf.conn._lmLife = 1;
    lf.game().spawn(lf.conn);
    await until(() => !!lf.hooks() && lf.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    lf.packet(h => { h.eat(lf.conn, 71, la, 1400, { id: 1400, targetSize: 10, size: 10, isFood: true }); });
    await until(() => (lf.idb.data.get('awards') || new Map()).size === 5);
    await quiet();
    lf.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    lf.packet();
    await until(() => !lf.hooks() && lf.game().reason() !== 'rollover' && lf.game().reason() !== '');
    await quiet();
    check('DC-C02 (#238) the next day unpublished (06-16 not in the manifest): the finished day still ends at midnight, the collector is off, nothing more is tracked',
        !lf.hooks() && lf.game().reason() === 'unpublished' && [...(lf.idb.data.get('awards') || new Map()).keys()].every(k => /06-15/.test(k)), [lf.game().reason(), lf.loads]);
}
/* #251 MED-DC-DAY-SNAPSHOT (review intake 7721603973): a Today read that starts a moment before UTC midnight and ends
 * after it, with the next day's tracker running by then, never labels the next day's counters with the day before: it
 * is read again for the current day. The snapshot's epoch is the one at its start (MED-DC-LEDGER-EPOCH). */
async function todaySnapshotTests(): Promise<void> {
    const caps = ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass'];
    const p = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'none', caps);
    p.ctx['lmTrophyFixtureDate'] = '06-16';
    p.setWall(Date.UTC(2027, 5, 16, 0, 0, 10));
    own(p, 41, 50);
    p.conn.play = true; p.conn._lmLife = 1;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks() && p.loads.indexOf('trophyDay:06-16/r1') >= 0);
    await quiet();
    p.packet();
    await quiet();
    const tracked = daily(p).live();
    /* the read starts at 23:59:59 of 06-15; the clock is past midnight when its awaits end */
    p.setWall(Date.UTC(2027, 5, 15, 23, 59, 59));
    const e0 = daily(p).epoch();
    const pending = daily(p).today();
    p.setWall(Date.UTC(2027, 5, 16, 0, 0, 20));
    const t = await pending as DailyToday & { year: number; resetAt: number; epoch?: number };
    check('MED-DC-DAY-SNAPSHOT (#251) a Today read across UTC midnight is read again for the current day: 06-16 with its own counters and reset (not 06-15 labels on 06-16 counters); its epoch is the one at its start',
        !!tracked && tracked.date === '06-16' && t.date === '06-16' && !!t.live && t.resetAt === Date.UTC(2027, 5, 17) && t.epoch === e0,
        [tracked && tracked.date, t.date, !!t.live, t.resetAt, t.epoch, e0]);
    await p.game().stop();
}
/* #238 DC-V01: readiness. A transient load failure: the spawns within 5 minutes load nothing and nothing waits for it;
 * the first spawn after them activates again through the same loader, and the life running then is a joined one (its
 * spawn came before the collector was installed: never a confirmed spawn); the next spawn is a confirmed one */
async function readinessTests(): Promise<void> {
    const n = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'world.mass']);
    const base = n.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
    let down = true;
    n.ctx['_lmLoader'] = { load(id: string, url: string) { if (id === 'trophyAdapter' && down) { n.loads.push(id); return Promise.reject(new Error('503')); } return base.load(id, url); } };
    own(n, 51, 50);
    n.conn.play = true; n.conn._lmLife = 1;
    n.game().spawn(n.conn);
    await until(() => n.game().reason() === 'loadFailed');
    down = false;
    const wall = n.ctx['__wall'] as number;
    n.setWall(wall + 299000); n.conn._lmLife = 2; n.game().spawn(n.conn);
    await quiet();
    const early = !n.hooks() && n.loads.filter(x => x === 'trophyAdapter').length === 1;
    n.setWall(wall + 301000); n.conn._lmLife = 3; n.game().spawn(n.conn);
    await until(() => !!n.hooks());
    await quiet();
    const s0 = n.sink.length;
    n.packet(); n.packet();
    await quiet();
    const joinedThen = daily(n).live()?.joined;
    n.conn._lmLife = 4; n.game().spawn(n.conn);
    n.packet(); n.packet();
    await quiet();
    const joinedNext = daily(n).live()?.joined;
    const spawns = n.sink.slice(s0).filter(e => e['kind'] === 'frame').map(e => String(e['spawnConfirmed'])).join();
    check('DC-V01 (#238) a transient load failure: no reload within 5 minutes (nothing waits for it), the first spawn after them activates through the same loader; the life running then is joined (no confirmed spawn; the live view says joined), the next spawn a confirmed one (on its first frame only; no longer joined)',
        early && !!n.hooks() && n.game().reason() === '' && n.loads.filter(x => x === 'trophyAdapter').length === 2 && spawns === 'false,false,true,false' && joinedThen === true && joinedNext === false,
        [early, n.loads, n.game().reason(), spawns, joinedThen, joinedNext]);
    await n.game().stop();
    /* #251 DC-251-R11 (review 7742500440): the Daily Challenges window (history-badges.js, built) open on the published
     * Today, no day running yet (next offered). The activation's load fails before any attachment (the outer catch): the
     * open Today shows every unfinished trial held and the failure without being reopened (its own 15 s clock never runs
     * here); no reload within the 5 min backoff; the first spawn after it tracks (next again) and the food awards all five
     * exactly once. Closed, the window reads nothing on a later failure (no new paint) */
    {
        const r = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'world.mass']);
        r.ctx['lmTrophyFixtureAll'] = true;
        const rbase = r.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
        let rdown = false;
        r.ctx['_lmLoader'] = { load(id: string, url: string) { if (id === 'trophyAdapter' && rdown) { r.loads.push(id); return Promise.reject(new Error('503')); } return rbase.load(id, url); } };
        const rdom = fakeDom(), rdoc = r.ctx['document'] as Record<string, unknown>;
        rdoc['getElementById'] = rdom.el;
        r.ctx['location'] = { hostname: 'x' };
        r.ctx['addEventListener'] = () => undefined;
        r.ctx['localStorage'] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/stats/history-badges.js'), 'utf8'), r.ctx, { filename: 'history-badges.js' });
        rdom.add('lm-daily-modal');
        const rb = rdom.add('lm-daily-body');
        const heldN = (): number => (rb.innerHTML.match(/modules\.daily\.held/g) || []).length;
        const nextShown = (): boolean => /lm-dc-chip lm-dc-next/.test(rb.innerHTML);
        const failShown = (): boolean => /modules\.daily\.faulted/.test(rb.innerHTML);
        const adapterLoads = (): number => r.loads.filter(x => x === 'trophyAdapter').length;
        const awards = (): string[] => [...(r.idb.data.get('awards') || new Map()).keys()];
        vm.runInContext("_lmDailyOpen('today')", r.ctx);
        await until(() => nextShown(), 5000);
        const before = nextShown() && heldN() === 0 && !failShown();
        rdown = true;
        const a = own(r, 63, 50);
        r.conn.play = true; r.conn._lmLife = 1;
        r.game().spawn(r.conn);
        await until(() => r.game().reason() === 'loadFailed', 5000);
        await until(() => heldN() === 5, 3000);
        const held = heldN() === 5 && !nextShown() && failShown() && !r.hooks();
        const loads0 = adapterLoads(), wall = r.ctx['__wall'] as number;
        r.setWall(wall + 299000); r.conn._lmLife = 2; r.game().spawn(r.conn);
        await quiet();
        const noEarly = adapterLoads() === loads0 && heldN() === 5 && r.game().reason() === 'loadFailed';
        rdown = false;
        r.setWall(wall + 301000); r.conn._lmLife = 3; r.game().spawn(r.conn);
        await until(() => !!r.hooks() && !!daily(r).live(), 5000);
        await until(() => nextShown() && heldN() === 0, 3000);
        const back = nextShown() && heldN() === 0 && !failShown() && r.game().reason() === '';
        await quiet();
        r.packet(); r.packet();
        r.packet(h => { h.eat(r.conn, 63, a, 1800, { id: 1800, targetSize: 10, size: 10, isFood: true }); });
        await until(() => awards().length === 5, 5000);
        await quiet();
        r.packet(h => { h.eat(r.conn, 63, a, 1900, { id: 1900, targetSize: 10, size: 10, isFood: true }); });
        await quiet();
        const once = awards().length === 5;
        /* closed: a later failure paints nothing (no Today or totals read for a closed window) */
        await r.game().stop();
        vm.runInContext('_lmDcClose()', r.ctx);
        const gen0 = vm.runInContext('_lmDcGen', r.ctx) as number;
        rdown = true;
        r.setWall(wall + 700000); r.conn._lmLife = 4; r.game().spawn(r.conn);
        await until(() => r.game().reason() === 'loadFailed', 5000);
        await quiet();
        const closedQuiet = vm.runInContext('_lmDcGen', r.ctx) === gen0 && r.game().reason() === 'loadFailed';
        check('DC-251-R11 (#251) an open published Today and a load failure before any attachment: the open view shows all five held and the failure without reopening; no retry within the 5 min backoff; the first spawn after it tracks (next again) and the food awards all five exactly once; a closed window reads nothing on a later failure',
            before && held && noEarly && back && once && closedQuiet,
            { before, held, noEarly, back, once, closedQuiet, awards: awards(), reason: r.game().reason(), body: rb.innerHTML.slice(0, 300) });
        await r.game().stop();
    }
}
/* #251 DC-P01, DC-P02, DC-P03: a transient failure inside the SDK's activation (the day package's download, the ledger's
 * open) leaves no day running: Today names it; the first spawn after the loader's 5 min backoff attaches again through
 * the same loader (one attachment at a time) and a legitimate award follows exactly once. A persistent failure stays
 * bounded: one try per backoff, at a spawn only */
async function activationRetryTests(): Promise<void> {
    const caps = ['consumption.own', 'lifecycle', 'world.mass'];
    const awards = (p: Page): string[] => [...(p.idb.data.get('awards') || new Map()).keys()];
    /* (#251 DC-251-R04: read, the ledger opens but its initial read of the day is rejected once: the transaction errors) */
    for (const kind of ['package', 'store', 'read'] as const) {
        const n = page([{ date: '06-15', revision: 1 }], 'none', caps);
        n.ctx['lmTrophyFixtureAll'] = true;
        const base = n.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
        let down = 1, opens = 0;
        if (kind === 'package') n.ctx['_lmLoader'] = { load(id: string, url: string) { if (id === 'trophyDay:06-15/r1' && down > 0) { down--; n.loads.push(id); return Promise.reject(new Error('503')); } return base.load(id, url); } };
        else if (kind === 'read') {
            type FakeTx = { error: unknown; oncomplete: (() => void) | null; onabort: (() => void) | null; onerror: (() => void) | null; objectStore(s: string): unknown };
            type FakeDb = { transaction(names: string[], mode: string): FakeTx };
            const open = n.idb.open;
            n.idb.open = (name: string) => {
                opens++;
                const inner = open(name) as unknown as Record<string, unknown>;
                let db: FakeDb | null = null;
                const wrapped = {
                    transaction(names: string[], mode: string): FakeTx {
                        const tx = (db as FakeDb).transaction(names, mode);
                        if (down <= 0 || mode !== 'readonly' || names.indexOf('days') < 0) return tx;
                        down--;
                        const bad: FakeTx = { error: new Error('UnknownError'), oncomplete: null, onabort: null, onerror: null, objectStore: (s: string) => tx.objectStore(s) };
                        timer(() => { if (bad.onerror) bad.onerror(); if (bad.onabort) bad.onabort(); }, 0);
                        return bad;
                    }
                };
                Object.defineProperty(inner, 'result', { configurable: true, get: () => db ? Object.assign(Object.create(db) as object, wrapped) : undefined, set: (v: FakeDb) => { db = v; } });
                return inner as unknown as FakeReq;
            };
        } else {
            const open = n.idb.open;
            n.idb.open = (name: string) => {
                opens++;
                if (down <= 0) return open(name);
                down--;
                const r = new FakeReq();
                timer(() => { r.error = new Error('blocked'); if (r.onerror) r.onerror(); }, 0);
                return r;
            };
        }
        const a = own(n, 61, 50);
        n.conn.play = true; n.conn._lmLife = 1;
        n.game().spawn(n.conn);
        await until(() => !!n.hooks());
        await quiet();
        const dayLoads = (): number => n.loads.filter(x => x === 'trophyDay:06-15/r1').length;
        const firstLoads = dayLoads(), held = (await daily(n).today()).reason;
        n.packet(h => { h.eat(n.conn, 61, a, 1500, { id: 1500, targetSize: 10, size: 10, isFood: true }); });
        await quiet();
        const noneWhileHeld = awards(n).length === 0;
        const wall = n.ctx['__wall'] as number;
        n.setWall(wall + 299000); n.conn._lmLife = 2; n.game().spawn(n.conn);
        await quiet();
        const early = dayLoads() === firstLoads && (await daily(n).today()).reason === held;
        n.setWall(wall + 301000); n.conn._lmLife = 3; n.game().spawn(n.conn);
        await until(() => (kind === 'package' ? dayLoads() > firstLoads : kind === 'read' ? !!daily(n).live() : opens > 1) && !!n.hooks());
        await quiet();
        n.packet(); n.packet();
        n.packet(h => { h.eat(n.conn, 61, a, 1600, { id: 1600, targetSize: 10, size: 10, isFood: true }); });
        await until(() => awards(n).length === 5);
        await quiet();
        n.packet(h => { h.eat(n.conn, 61, a, 1700, { id: 1700, targetSize: 10, size: 10, isFood: true }); });
        await quiet();
        const after = await daily(n).today();
        check((kind === 'read' ? 'DC-251-R04 read' : 'DC-P0' + (kind === 'package' ? '1' : '2')) + ' (#251) the ' + (kind === 'package' ? 'day package\'s download' : kind === 'read' ? 'ledger\'s initial read (rejected)' : 'ledger\'s open') + ' fails once inside the SDK: Today names it (' + held + '), nothing counts, no retry within 5 min; the first spawn after them attaches again through the same loader and the next food awards all five exactly once; Today\'s reason clears',
            held === (kind === 'package' ? 'faulted' : 'storage') && noneWhileHeld && early && awards(n).length === 5 && after.reason === '' && n.game().reason() === '' && (kind === 'package' ? dayLoads() === firstLoads + 1 : true),
            [held, noneWhileHeld, early, awards(n), after.reason, n.game().reason(), n.loads]);
        await n.game().stop();
    }
    /* a persistent package failure: one try per 5 min, at a spawn only */
    const q = page([{ date: '06-15', revision: 1 }], 'none', caps);
    const qbase = q.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
    q.ctx['_lmLoader'] = { load(id: string, url: string) { if (id === 'trophyDay:06-15/r1') { q.loads.push(id); return Promise.reject(new Error('503')); } return qbase.load(id, url); } };
    own(q, 62, 50);
    q.conn.play = true; q.conn._lmLife = 1;
    q.game().spawn(q.conn);
    await until(() => !!q.hooks());
    await quiet();
    const qWall = q.ctx['__wall'] as number, qLoads = (): number => q.loads.filter(x => x === 'trophyDay:06-15/r1').length;
    for (let i = 0; i < 6; i++) { q.setWall(qWall + 60000 * (i + 1)); q.conn._lmLife = 2 + i; q.game().spawn(q.conn); await quiet(); }
    for (let i = 0; i < 20; i++) q.packet();
    await quiet();
    check('DC-P01 (#251) a persistent package failure is tried again once per 5 min backoff at a spawn only (2 tries in 6 min of spawns, none on packets); Today keeps naming it',
        qLoads() === 2 && (await daily(q).today()).reason === 'faulted', [q.loads, (await daily(q).today()).reason]);
    await q.game().stop();
    /* #251 DC-251-R02 to R04: a page whose first day package download fails (fail) or whose first lease request throws
     * (throwLease); its ledger leases exclusive when lock (Web Locks ifAvailable: a second holder gets none; the most
     * held at once counted); advance: the wall moved past the 5 min backoff, the next spawn retries */
    const dayLoadsOf = (p: Page, d: string): number => p.loads.filter(x => x === 'trophyDay:' + d + '/r1').length;
    type LockReq = (n: string, opt: object, cb: (l: object | null) => unknown) => Promise<unknown>;
    const failing = async (o: { lock?: boolean; fail?: boolean; throwLease?: number; preset?: Award[]; advance?: boolean } = {}): Promise<{ p: Page; a: FakeCell; most(): number; first: number }> => {
        const p = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], o.lock ? 'free' : 'none', caps);
        p.ctx['lmTrophyFixtureAll'] = true;
        if (o.preset) storeAwards(p, o.preset);
        let holders = 0, most = 0, throwLeft = o.throwLease || 0;
        if (o.lock) {
            const locks = (p.ctx['navigator'] as { locks: { request: LockReq } }).locks, req = locks.request;
            locks.request = (n, opt, cb) => {
                if (throwLeft > 0) { throwLeft--; throw new Error('SecurityError'); }
                return req(n, opt, l => {
                    if (!l || holders > 0) return cb(null);
                    holders++; most = Math.max(most, holders);
                    return Promise.resolve(cb(l)).then(v => { holders--; return v; });
                });
            };
        }
        const base = p.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
        let down = o.fail === false ? 0 : 1;
        p.ctx['_lmLoader'] = { load(id: string, url: string) { if (id === 'trophyDay:06-15/r1' && down > 0) { down--; p.loads.push(id); return Promise.reject(new Error('503')); } return base.load(id, url); } };
        const a = own(p, 64, 50);
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await until(() => !!p.hooks());
        await quiet();
        if (o.advance !== false) { p.setWall((p.ctx['__wall'] as number) + 301000); p.conn._lmLife = 2; }
        return { p, a, most: () => most, first: dayLoadsOf(p, '06-15') };
    };
    const feed = async (p: Page, a: FakeCell, id: number): Promise<void> => {
        p.packet(); p.packet();
        p.packet(h => { h.eat(p.conn, 64, a, id, { id, targetSize: 10, size: 10, isFood: true }); });
        await until(() => awards(p).length === 5, 5000);
        await quiet();
    };
    /* R02a: stop() while the retry's old attachment still detaches: the retry's continuation does nothing (stopped
     * tracking is never resurrected) */
    const st = await failing();
    st.p.game().spawn(st.p.conn);
    const stopping = st.p.game().stop();
    await stopping;
    await quiet();
    st.p.packet(h => { h.eat(st.p.conn, 64, st.a, 1800, { id: 1800, targetSize: 10, size: 10, isFood: true }); });
    await quiet();
    check('DC-251-R02a (#251) stop() during the retry\'s teardown: the retry\'s continuation is generation-checked, nothing activates again (no collector, no package load, nothing awarded)',
        !st.p.hooks() && dayLoadsOf(st.p, '06-15') === st.first && awards(st.p).length === 0, [!!st.p.hooks(), st.p.loads, awards(st.p), st.p.game().reason()]);
    /* R02b: a second spawn while the old attachment detaches, with two committed awards kept from before: one new
     * attachment, never two leases at once; the three missing trials are awarded once, the kept two are untouched */
    const kept = [award('local', 2027, '06-15', 1, 11), award('local', 2027, '06-15', 2, 12)];
    const sp = await failing({ lock: true, preset: kept });
    const keptBefore = JSON.stringify(kept.map(k => (sp.p.idb.data.get('awards') as Map<string, unknown>).get(k.id)));
    sp.p.game().spawn(sp.p.conn);
    sp.p.conn._lmLife = 3;
    sp.p.game().spawn(sp.p.conn);
    await until(() => dayLoadsOf(sp.p, '06-15') > sp.first && !!sp.p.hooks());
    await quiet();
    await feed(sp.p, sp.a, 1810);
    const awardsB = sp.p.idb.data.get('awards') as Map<string, unknown>;
    check('DC-251-R02b (#251) a second spawn during the retry\'s teardown: one new attachment (one more package load), never two leases at once; slots 3-5 awarded once after it, the committed slots 1 and 2 kept unchanged; Today clear',
        dayLoadsOf(sp.p, '06-15') === sp.first + 1 && sp.most() === 1 && awards(sp.p).length === 5 && JSON.stringify(kept.map(k => awardsB.get(k.id))) === keptBefore &&
        (await daily(sp.p).today()).reason === '', [sp.p.loads, sp.most(), awards(sp.p), (await daily(sp.p).today()).reason]);
    await sp.p.game().stop();
    /* R02c: UTC midnight during the retry's teardown: the continuation activates the new date only */
    const md = await failing();
    md.p.ctx['lmTrophyFixtureAll'] = false;
    md.p.ctx['lmTrophyFixtureDate'] = '06-16';
    md.p.game().spawn(md.p.conn);
    md.p.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    await until(() => dayLoadsOf(md.p, '06-16') > 0 && !!md.p.hooks());
    await quiet();
    const mdLive = daily(md.p).live();
    check('DC-251-R02c (#251) UTC midnight during the retry\'s teardown: the next date activates once (06-16 loads once), the old date is not loaded again',
        dayLoadsOf(md.p, '06-16') === 1 && dayLoadsOf(md.p, '06-15') === md.first && !!mdLive && mdLive.date === '06-16', [md.p.loads, mdLive && mdLive.date, md.p.game().reason()]);
    await md.p.game().stop();
    /* R02d: a tracked day's UTC rollover (its final save and lease release take a while) and a spawn right after it:
     * the new date's attachment waits for the old one's release; never two leases at once, never another tab */
    const ov = await failing({ lock: true, fail: false, advance: false });
    ov.p.ctx['lmTrophyFixtureAll'] = false;
    ov.p.ctx['lmTrophyFixtureDate'] = '06-16';
    ov.p.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    ov.p.packet();
    ov.p.conn._lmLife = 2;
    ov.p.game().spawn(ov.p.conn);
    await until(() => dayLoadsOf(ov.p, '06-16') > 0 && !!ov.p.hooks());
    await quiet();
    const ovLive = daily(ov.p).live(), ovWhy = (await daily(ov.p).today()).reason;
    check('DC-251-R02d (#251) a spawn during a rollover\'s teardown: the next date\'s attachment waits for the old lease release (never two leases at once, no other-tab notice) and tracks 06-16 once',
        ov.most() === 1 && dayLoadsOf(ov.p, '06-16') === 1 && !!ovLive && ovLive.date === '06-16' && ovLive.state === 'tracking' && ovWhy === '' && !ov.p.toasts.some(t => /otherTab/.test(t)),
        [ov.most(), ov.p.loads, ovLive && ovLive.state, ovWhy, ov.p.toasts]);
    await ov.p.game().stop();
    /* R03: a retryable package failure, then a gameplay notice (mode) on a spawn within the backoff: Today names the SDK
     * state that blocks tracking, not the notice; another scope or the next date never carries it */
    const hr = await failing({ advance: false });
    hr.p.conn.gameMode = ':teams'; hr.p.conn._lmLife = 2;
    hr.p.game().spawn(hr.p.conn);
    await quiet();
    const told = hr.p.game().reason(), r1 = (await daily(hr.p).today()).reason;
    hr.p.ctx['loggedIn'] = true; hr.p.ctx['agarioUID'] = 'u7';
    hr.p.emit('accountChanged', { uid: 'u7' });
    await quiet();
    const r2 = (await daily(hr.p).today()).reason;
    const hd = await failing({ advance: false });
    hd.p.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    const r3 = (await daily(hd.p).today()).reason;
    check('DC-251-R03 (#251) a package failure and then a mode notice: Today names faulted (the state that blocks tracking), not the notice (' + told + '); another scope and the next date do not carry it',
        told === 'mode' && r1 === 'faulted' && r2 !== 'faulted' && r3 !== 'faulted', [told, r1, r2, r3]);
    await hr.p.game().stop(); await hd.p.game().stop();
    /* R04a: a lease request that throws once (storage, lease): bounded retry at the next spawn after the backoff, then the
     * five are awarded once */
    const lt = await failing({ lock: true, fail: false, throwLease: 1 });
    const ltHeld = (await daily(lt.p).today()).reason;
    lt.p.game().spawn(lt.p.conn);
    await until(() => !!lt.p.hooks() && !!daily(lt.p).live());
    await quiet();
    await feed(lt.p, lt.a, 1820);
    check('DC-251-R04a (#251) a lease request that throws once: Today names storage, the first spawn after the backoff attaches again, the five are awarded exactly once, Today clears; one lease at a time',
        ltHeld === 'storage' && awards(lt.p).length === 5 && (await daily(lt.p).today()).reason === '' && lt.most() === 1, [ltHeld, awards(lt.p), lt.most()]);
    await lt.p.game().stop();
    /* R04b: a persistent IndexedDB denial: the game runs on, the SDK opens the ledger once per backoff at a spawn only;
     * Today and the summary fail (the window then says the profile is unavailable) and never invent ledger data */
    const pd = page([{ date: '06-15', revision: 1 }], 'none', caps);
    pd.ctx['lmTrophyFixtureAll'] = true;
    let pdOpens = 0;
    pd.idb.open = (_name: string) => { pdOpens++; const r = new FakeReq(); timer(() => { r.error = new Error('denied'); if (r.onerror) r.onerror(); }, 0); return r; };
    const pa = own(pd, 65, 50);
    pd.conn.play = true; pd.conn._lmLife = 1;
    pd.game().spawn(pd.conn);
    await until(() => !!pd.hooks());
    await quiet();
    const pdWall = pd.ctx['__wall'] as number;
    for (let i = 0; i < 6; i++) { pd.setWall(pdWall + 60000 * (i + 1)); pd.conn._lmLife = 2 + i; pd.game().spawn(pd.conn); await quiet(); }
    for (let i = 0; i < 10; i++) pd.packet(h => { h.eat(pd.conn, 65, pa, 1900 + i, { id: 1900 + i, targetSize: 10, size: 10, isFood: true }); });
    await quiet();
    const sdkOpens = pdOpens;
    let todayFails = false, summaryFails = false;
    try { await daily(pd).today(); } catch (e) { todayFails = true; }
    try { await daily(pd).summary(); } catch (e) { summaryFails = true; }
    check('DC-251-R04b (#251) a persistent IndexedDB denial: the collector stays on, the ledger is opened once per 5 min backoff at a spawn only (2 in 6 min of spawns, none on packets); Today and the summary fail instead of showing invented data',
        !!pd.hooks() && sdkOpens === 2 && todayFails && summaryFails && !pd.idb.data.size, [!!pd.hooks(), sdkOpens, todayFails, summaryFails]);
    await pd.game().stop();
    /* R04c: the day package completes late, after the account changed: the old scope's day never activates, nothing is
     * written for it; the next spawn tracks the new scope, whose food awards the five there only */
    const lp = page([{ date: '06-15', revision: 1 }], 'none', caps);
    lp.ctx['lmTrophyFixtureAll'] = true;
    const lpBase = lp.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
    let late: () => void = () => undefined, lpHold = true;
    lp.ctx['_lmLoader'] = { load(id: string, url: string) {
        if (id === 'trophyDay:06-15/r1' && lpHold) { lpHold = false; lp.loads.push(id); return new Promise<void>(r => { late = () => { void lpBase.load(id, url).then(r); }; }); }
        return lpBase.load(id, url);
    } };
    const la = own(lp, 64, 50);
    lp.conn.play = true; lp.conn._lmLife = 1;
    lp.game().spawn(lp.conn);
    await until(() => dayLoadsOf(lp, '06-15') === 1);
    await quiet();
    lp.ctx['loggedIn'] = true; lp.ctx['agarioUID'] = 'u8';
    lp.emit('accountChanged', { uid: 'u8' });
    await quiet();
    late();
    await quiet();
    const oldDays = [...((lp.idb.data.get('days') || new Map()) as Map<string, unknown>).keys()].filter(k => k.indexOf('local|') === 0).length;
    lp.conn._lmLife = 2;
    lp.game().spawn(lp.conn);
    await until(() => !!lp.hooks() && !!daily(lp).live());
    await quiet();
    await feed(lp, la, 1830);
    check('DC-251-R04c (#251) a day package that completes after the account changed: the old scope never activates (no record of it), the next spawn tracks the new scope and its food awards the five there only',
        oldDays === 0 && awards(lp).length === 5 && awards(lp).every(k => k.indexOf('agario:u8|') === 0), [oldDays, awards(lp), lp.loads]);
    await lp.game().stop();
    /* #251 DC-251-R05: the first attachment's initial lease request (lease), ledger open (open) or read (read) is still
     * pending when its tracking stops (the collector is already installed). The exclusive Web Locks model counts the
     * requests, refusals and holders; slot 2 is committed from before. open(deny) completes the pending step */
    const gated = async (step: 'lease' | 'open' | 'read') => {
        const p = page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'free', caps);
        p.ctx['lmTrophyFixtureAll'] = true;
        storeAwards(p, [award('local', 2027, '06-15', 2, 12)]);
        const kept = JSON.stringify((p.idb.data.get('awards') as Map<string, unknown>).get('local|2027|06-15|2'));
        const m = { requests: 0, refused: 0, holders: 0, most: 0 };
        let armed = true, waiting = false, open: (deny?: boolean) => void = () => undefined;
        const locks = (p.ctx['navigator'] as { locks: { request: LockReq } }).locks, req = locks.request;
        locks.request = (n, opt, cb) => {
            m.requests++;
            const grant = (deny: boolean): Promise<unknown> => req(n, opt, l => {
                if (deny || !l || m.holders > 0) { m.refused++; return cb(null); }
                m.holders++; m.most = Math.max(m.most, m.holders);
                return Promise.resolve(cb(l)).then(v => { m.holders--; return v; });
            });
            if (step === 'lease' && armed) { armed = false; waiting = true; return new Promise(r => { open = deny => { waiting = false; r(grant(!!deny)); }; }); }
            return grant(false);
        };
        if (step === 'open') {
            const o0 = p.idb.open;
            p.idb.open = (name: string) => {
                if (!armed) return o0(name);
                armed = false; waiting = true;
                const r = new FakeReq();
                open = () => { waiting = false; const inner = o0(name); inner.onsuccess = () => { r.result = inner.result; if (r.onsuccess) r.onsuccess(); }; };
                return r;
            };
        }
        if (step === 'read') p.idb.state.hold = (mode, names) => {
            if (!armed || mode !== 'readonly' || names.indexOf('days') < 0) return null;
            armed = false; waiting = true;
            return new Promise<void>(r => { open = () => { waiting = false; r(); }; });
        };
        const a = own(p, 64, 50);
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await until(() => !!p.hooks() && waiting);
        await quiet();
        const pending = waiting && !!p.hooks() && !daily(p).live() && m.holders === (step === 'lease' ? 0 : 1);
        const otherTab = (): boolean => p.toasts.some(t => /otherTab/.test(t)) || p.game().reason() === 'otherTab';
        const keptOk = (): boolean => JSON.stringify((p.idb.data.get('awards') as Map<string, unknown>).get('local|2027|06-15|2')) === kept;
        return { p, a, m, pending, open: (deny?: boolean) => open(deny), otherTab, keptOk };
    };
    /* R05a-c: stop() (twice) and a replacement spawn of the same scope and date while the step is pending: the replacement
     * waits for the old activation's lease release (one request until then), never says otherTab; then it tracks and the
     * next food awards the four missing trials exactly once, slot 2 unchanged */
    for (const step of ['lease', 'open', 'read'] as const) {
        const g5 = await gated(step);
        const stop1 = g5.p.game().stop(), stop2 = g5.p.game().stop();
        g5.p.conn._lmLife = 2;
        g5.p.game().spawn(g5.p.conn);
        await quiet();
        const waitedOne = g5.m.requests === 1 && !g5.otherTab();
        g5.open();
        await stop1; await stop2;
        await until(() => !!g5.p.hooks() && !!daily(g5.p).live());
        await quiet();
        await feed(g5.p, g5.a, 1840);
        const lv = daily(g5.p).live();
        check('DC-251-R05' + ({ lease: 'a', open: 'b', read: 'c' })[step] + ' (#251) the first attachment\'s initial ' + step + ' still pending at stop() and a replacement spawn: the replacement asks for the lease only after the old activation released it (one request, one holder at a time), no otherTab notice; it tracks and the five are awarded exactly once (slot 2 kept)',
            g5.pending && waitedOne && g5.m.most === 1 && g5.m.refused === 0 && !g5.otherTab() && !!lv && lv.state === 'tracking' && awards(g5.p).length === 5 && g5.keptOk(),
            { pending: g5.pending, waitedOne, lease: g5.m, live: lv && lv.state, awards: awards(g5.p), toasts: g5.p.toasts, reason: g5.p.game().reason() });
        await g5.p.game().stop();
    }
    /* R05d: UTC midnight (rollover) while the initial lease request is pending: the next date's attachment asks only after
     * the old one settled (one request until then) and tracks 06-16; no otherTab */
    const rl = await gated('lease');
    rl.p.ctx['lmTrophyFixtureAll'] = false;
    rl.p.ctx['lmTrophyFixtureDate'] = '06-16';
    rl.p.setWall(Date.UTC(2027, 5, 16, 0, 0, 1));
    rl.p.packet();
    await quiet();
    const rlOne = rl.m.requests === 1;
    rl.open();
    await until(() => dayLoadsOf(rl.p, '06-16') > 0 && !!rl.p.hooks() && !!daily(rl.p).live());
    await quiet();
    const rlLive = daily(rl.p).live();
    check('DC-251-R05d (#251) UTC midnight while the initial lease request is pending: the next date asks for the lease only after the old activation settled, then tracks 06-16 (one holder at a time, no refusal, no otherTab)',
        rl.pending && rlOne && rl.m.most === 1 && rl.m.refused === 0 && !rl.otherTab() && !!rlLive && rlLive.date === '06-16' && rlLive.state === 'tracking',
        { rlOne, lease: rl.m, live: rlLive, toasts: rl.p.toasts });
    await rl.p.game().stop();
    /* R05e: a lease request denied late (another tab took the scope meanwhile) after stop(): no notice for the stopped
     * attachment; the replacement then gets the free lease and tracks */
    const dn = await gated('lease');
    const dnStop = dn.p.game().stop();
    dn.p.conn._lmLife = 2;
    dn.p.game().spawn(dn.p.conn);
    await quiet();
    dn.open(true);
    await dnStop;
    await until(() => !!dn.p.hooks() && !!daily(dn.p).live());
    await quiet();
    check('DC-251-R05e (#251) a lease denied late, after stop(): the stopped attachment raises no otherTab notice; the replacement asks after it and tracks',
        dn.m.requests === 2 && dn.m.refused === 1 && !dn.otherTab() && !!daily(dn.p).live(), { lease: dn.m, toasts: dn.p.toasts, live: daily(dn.p).live() });
    await dn.p.game().stop();
    /* R05f: the initial read never completes within the retirement limit (10 s, shortened here): the replacement fails
     * closed as storage (this page's own lease is no other tab, the game goes on, nothing counts), and once the read
     * completes late and the old activation released the lease, it activates again (generation-checked) and the food of
     * the life after it awards the four missing trials exactly once */
    const sl = await gated('read');
    const st0 = sl.p.ctx['setTimeout'] as typeof timer;
    sl.p.ctx['setTimeout'] = (fn: (...x: unknown[]) => void, ms?: number, ...x: unknown[]) => st0(fn, ms === 10000 ? 30 : ms, ...x);
    const slStop = sl.p.game().stop();
    sl.p.conn._lmLife = 2;
    sl.p.game().spawn(sl.p.conn);
    await until(() => sl.p.game().reason() === 'storage', 5000);
    await quiet();
    sl.p.ctx['setTimeout'] = st0;
    const slHeld = sl.p.game().reason(), slOne = sl.m.requests === 1, slNone = !sl.p.hooks() && awards(sl.p).length === 1;
    sl.open();
    await slStop;
    await until(() => !!sl.p.hooks() && !!daily(sl.p).live());
    await quiet();
    await feed(sl.p, sl.a, 1850);
    check('DC-251-R05f (#251) the initial read stalls past the retirement limit: the replacement fails closed as storage (no otherTab, no collector, nothing counts), and after the late read the old lease is released and tracking starts again by itself; the five are awarded exactly once, slot 2 kept',
        sl.pending && slHeld === 'storage' && slOne && slNone && sl.p.toasts.some(t => /modules\.live\.not\.storage/.test(t)) && !sl.otherTab() &&
        sl.m.most === 1 && sl.m.refused === 0 && awards(sl.p).length === 5 && sl.keptOk() && sl.p.game().reason() === '',
        { slHeld, slOne, slNone, lease: sl.m, awards: awards(sl.p), toasts: sl.p.toasts, reason: sl.p.game().reason() });
    await sl.p.game().stop();
    /* DC-251-R06: the Daily Challenges window (history-badges.js, built) open on Today before the retirement limit runs out:
     * no group runs (the initial read pending), Today offers the normal next trial. The limit runs out (stop(), a spawn):
     * the open Today is read again by itself (every unfinished trial held, the storage note, slot 2 kept), a second spawn
     * meanwhile runs out again with no second notice; once the old activation released, Today offers next again and the
     * page tracks (no polling: the window's own slow clock never runs here) */
    const shorten = (p: Page): (() => void) => {
        const st = p.ctx['setTimeout'] as typeof timer;
        p.ctx['setTimeout'] = (fn: (...x: unknown[]) => void, ms?: number, ...x: unknown[]) => st(fn, ms === 10000 ? 30 : ms, ...x);
        return () => { p.ctx['setTimeout'] = st; };
    };
    const tv = await gated('read');
    const tdom = fakeDom(), tdoc = tv.p.ctx['document'] as Record<string, unknown>;
    tdoc['getElementById'] = tdom.el;
    tv.p.ctx['location'] = { hostname: 'x' };
    tv.p.ctx['addEventListener'] = () => undefined;
    tv.p.ctx['localStorage'] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/stats/history-badges.js'), 'utf8'), tv.p.ctx, { filename: 'history-badges.js' });
    tdom.add('lm-daily-modal');
    const tb = tdom.add('lm-daily-body');
    vm.runInContext("_lmDailyOpen('today')", tv.p.ctx);
    const heldN = (): number => (tb.innerHTML.match(/modules\.daily\.held/g) || []).length;
    const nextShown = (): boolean => /lm-dc-chip lm-dc-next/.test(tb.innerHTML);
    await until(() => nextShown(), 5000);
    const tvBefore = nextShown() && heldN() === 0 && /modules\.daily\.completed/.test(tb.innerHTML);
    const tvRestore = shorten(tv.p);
    const tvStop = tv.p.game().stop();
    tv.p.conn._lmLife = 2;
    tv.p.game().spawn(tv.p.conn);
    await until(() => tv.p.game().reason() === 'storage', 5000);
    await until(() => heldN() === 4, 3000);
    const tvHeld = heldN() === 4 && !nextShown() && /modules\.live\.not\.storage/.test(tb.innerHTML) && (tb.innerHTML.match(/modules\.daily\.completed/g) || []).length === 1;
    tv.p.conn._lmLife = 3;
    tv.p.game().spawn(tv.p.conn);
    await quiet();
    tvRestore();
    const storageToasts = tv.p.toasts.filter(t => /modules\.live\.not\.storage/.test(t)).length;
    const tvStill = heldN() === 4 && tv.p.game().reason() === 'storage' && !tv.p.hooks();
    tv.open();
    await tvStop;
    await until(() => !!tv.p.hooks() && !!daily(tv.p).live());
    await until(() => nextShown() && heldN() === 0, 3000);
    await quiet();
    const tvBack = nextShown() && heldN() === 0 && !/modules\.live\.not\.storage/.test(tb.innerHTML);
    check('DC-251-R06 (#251) the open Today before the retirement limit runs out offers next; when it runs out (no group, no collector) Today is read again by itself: the four unfinished held, the storage note, slot 2 done; a second run-out raises no second notice; after the release Today offers next again and the page tracks',
        tv.pending && tvBefore && tvHeld && storageToasts === 1 && tvStill && tvBack && !!daily(tv.p).live() && tv.keptOk() && !tv.otherTab(),
        { tvBefore, tvHeld, storageToasts, tvStill, tvBack, reason: tv.p.game().reason(), body: tb.innerHTML.slice(0, 300) });
    await tv.p.game().stop();
    /* #253 A2-V03: the Daily Challenges window (history-badges.js) closed and opened on Today 3 times, each close made
     * while its Today read is still out: the close stops its 15 s clock, the window leaves the page, and the late read,
     * a tick or a progress notice of the closed window paint nothing */
    {
        const ctx = tv.p.ctx, live = new Map<number, () => void>();
        let iid = 0;
        ctx['setInterval'] = (fn: () => void): number => { live.set(++iid, fn); return iid; };
        ctx['clearInterval'] = (id: number): void => { live.delete(id); };
        tdoc['createElement'] = tdom.document['createElement'];
        tdoc['body'] = tdom.body;
        const run = (code: string): unknown => vm.runInContext(code, ctx);
        const life: string[] = [];
        run('_lmDcClose()');
        for (let i = 0; i < 3; i++) {
            run("_lmDailyOpen('today')");
            const opened = live.size === 1 && !!tdom.el('lm-daily-modal');
            run('_lmDcClose()');
            const html = tb.innerHTML;
            await quiet();
            run('_lmDcTicked(); _lmDailyProgress();');
            const closed = live.size === 0 && run('_lmDcTimer') === 0 && tdom.el('lm-daily-modal') === null && tb.innerHTML === html;
            if (!opened || !closed) life.push(i + ': ' + JSON.stringify({ opened, closed, live: live.size, timer: run('_lmDcTimer'), modal: !!tdom.el('lm-daily-modal'), body: tb.innerHTML.slice(0, 80) }));
        }
        check('#253 A2-V03 Daily Challenges window lifecycle (history-badges.js _lmDailyOpen / _lmDcClose): 3 cycles closed with the Today read out: the 15 s clock stopped, the window off the page, nothing painted after the close',
            life.length === 0, life);
    }
    /* DC-251-R07: an awaited stop() settles only when the retirement did (the old activation released its lease), however
     * many stops joined: two stops while the initial open is pending, and a third after the retirement limit ran out (a
     * spawn); none settles before the release, each does after it; no activation follows a stop (generation-checked) */
    const sv = await gated('open');
    const svSettled = [false, false, false];
    const svStops: Promise<void>[] = [sv.p.game().stop(), sv.p.game().stop()];
    svStops.forEach((s, i) => { void s.then(() => { svSettled[i] = true; }); });
    await quiet();
    const svTwoPending = !svSettled[0] && !svSettled[1];
    const svRestore = shorten(sv.p);
    sv.p.conn._lmLife = 2;
    sv.p.game().spawn(sv.p.conn);
    await until(() => sv.p.game().reason() === 'storage', 5000);
    svRestore();
    const svStop3 = sv.p.game().stop();
    void svStop3.then(() => { svSettled[2] = true; });
    await quiet();
    const svAllPending = svSettled.every(x => !x);
    sv.open();
    await Promise.all([...svStops, svStop3]);
    await quiet();
    check('DC-251-R07 (#251) stop() promises the retirement: two stops while the initial open is pending and a third after the limit ran out stay pending until the old activation released, then all settle; no activation follows the stops (no collector, no live view, one lease holder at most)',
        sv.pending && svTwoPending && svAllPending && svSettled.every(x => x) && !sv.p.hooks() && !daily(sv.p).live() && sv.m.most <= 1 && !sv.otherTab() && sv.keptOk(),
        { svTwoPending, svAllPending, svSettled, hooks: !!sv.p.hooks(), lease: sv.m, reason: sv.p.game().reason() });
    /* DC-P04: the update's staging ceiling (256 records with their detail) counts what an eat stages: another player's
     * pellet eat at the full ceiling stages nothing and fails nothing; a capture that needs two records past it fails the
     * update closed (overflow); the next update is valid again */
    const s = page([{ date: '06-15', revision: 1 }], 'none', ['combat.eats', 'lifecycle', 'ownership', 'source.agario.live', 'world.mass']);
    const sa = own(s, 71, 500);
    s.conn.play = true; s.conn._lmLife = 1;
    s.game().spawn(s.conn);
    await until(() => !!s.hooks() && s.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    s.packet(); s.packet();
    await quiet();
    const sx = s.sink.length;
    let vid = 3000;
    const capture = (h: Hooks): void => { const id = vid++; h.eat(s.conn, 71, sa, id, { id, targetSize: 10, size: 10 }); };
    const pellet = (h: Hooks, id: number): void => { h.eat(s.conn, 71, sa, id, { id, targetSize: 5, size: 5, isFood: true }); };
    s.packet(h => { for (let i = 0; i < 128; i++) capture(h); h.eat(s.conn, 9000, { id: 9000, targetSize: 50, size: 50 }, 9500, { id: 9500, targetSize: 5, size: 5, isFood: true }); });
    s.packet(h => { for (let i = 0; i < 126; i++) capture(h); pellet(h, 9600); pellet(h, 9601); capture(h); });
    s.packet(h => { for (let i = 0; i < 127; i++) capture(h); pellet(h, 9602); capture(h); });
    s.packet(h => { capture(h); });
    await quiet();
    const seq = (s.sink.slice(sx) as unknown as TrophyDayMessage[]).map(m => m.kind === 'frame' ? 'frame:' + ((m.combat || []).length) : m.reason);
    const frames = seq.filter(x => x.indexOf('frame:') === 0);
    check('DC-P04 (#251) 128 captures (256 staged records) and another player\'s pellet eat: one complete update (128 enemy eats); 126 captures, 2 pellets and a capture (254 + 2): exactly the ceiling, complete (127); 127 captures, a pellet and a capture (255 + 2): that update fails closed (no frame of it); the next update is valid again',
        frames.join() === 'frame:128,frame:127,frame:1' && seq.some(x => /gap|overflow/.test(x)), seq);
    await s.game().stop();
    /* #251 DC-251-R04: a required remote record at the ceiling: another player's cell eating a virus stages its detail
     * (virus.remote). 127 captures and an own pellet (255) leave room for it: complete, its detail handed over; 128
     * captures (256) leave none: that update fails closed (overflow); the next is valid again */
    const vx: { kind: string; victimRole?: string }[] = [];
    const v = page([{ date: '06-15', revision: 1 }], 'none', ['combat.eats', 'lifecycle', 'ownership', 'source.agario.live', 'virus.remote', 'world.mass'], undefined, x => { vx.push(x); });
    const va = own(v, 72, 500);
    v.conn.play = true; v.conn._lmLife = 1;
    v.game().spawn(v.conn);
    await ready('the virus.remote fixture day', () => !!v.hooks() && v.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    v.packet(); v.packet();
    await quiet();
    const v0 = v.sink.length;
    let vid2 = 30000;
    const vCapture = (h: Hooks): void => { const id = vid2++; h.eat(v.conn, 72, va, id, { id, targetSize: 10, size: 10 }); };
    const remoteVirus = (h: Hooks): void => { const id = vid2++; h.eat(v.conn, 9100, { id: 9100, targetSize: 80, size: 80 }, id, { id, targetSize: 50, size: 50, isVirus: true }); };
    const viruses = (): number => vx.filter(x => x.kind === 'x.eat' && x.victimRole === 'virus').length;
    v.packet(h => { for (let i = 0; i < 127; i++) vCapture(h); h.eat(v.conn, 72, va, 39000, { id: 39000, targetSize: 5, size: 5, isFood: true }); remoteVirus(h); });
    await quiet();
    const vIn = viruses();
    v.packet(h => { for (let i = 0; i < 128; i++) vCapture(h); remoteVirus(h); });
    v.packet(h => { vCapture(h); });
    await quiet();
    const vSeq = (v.sink.slice(v0) as unknown as TrophyDayMessage[]).map(m => m.kind === 'frame' ? 'frame:' + ((m.combat || []).length) : m.reason);
    check('DC-251-R04 (#251) a required remote virus detail at the ceiling: 255 staged + its detail fits (complete, the detail handed over); 256 + it fails that update closed (overflow); the next update is valid again',
        vIn === 1 && viruses() === 1 && vSeq.filter(x => x.indexOf('frame:') === 0).join() === 'frame:127,frame:1' && vSeq.some(x => /gap|overflow/.test(x)), [vIn, viruses(), vSeq]);
    await v.game().stop();
}
/* #238 DC-C03: observe.party's relay claims are the roster's current, fresh, living peers only */
async function relayClaimTests(): Promise<void> {
    const recs: Record<string, unknown>[] = [];
    const p = page([{ date: '06-15', revision: 1 }], 'none', ['lifecycle', 'observe.party', 'observe.source', 'ownership', 'world.mass'], undefined, x => { recs.push(x as unknown as Record<string, unknown>); });
    own(p, 51, 50);
    const wall = p.ctx['__wall'] as number;
    const app: { partyToken: string; playerID: number | null; teamPlayers: unknown } = { partyToken: '', playerID: 1, teamPlayers: [] };
    p.ctx['application'] = app;
    p.conn.play = true; p.conn._lmLife = 1;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks() && p.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const seen: string[] = [];
    const step = (name: string, roster: unknown, o?: { token?: string; id?: number | null }): void => {
        app.teamPlayers = roster; app.partyToken = o && o.token !== undefined ? o.token : ''; app.playerID = o && o.id !== undefined ? o.id : 1;
        const r0 = recs.length;
        p.packet();
        const party = recs.slice(r0).filter(x => x['kind'] === 'x.party' || (x['kind'] === 'x.incomplete' && x['family'] === 'party'));
        seen.push(name + '=' + (party.length ? party.map(x => x['kind'] === 'x.party' ? String(x['relayClaims']) + (x['token'] ? 't' : '') : '?').join('/') : 'same'));
    };
    const mate = (id: number, age: number, alive = true, mass = 500): Record<string, unknown> => ({ id, alive, mass, updateTime: wall - age });
    step('none', []);
    step('fresh', [mate(2, 100)]);
    step('dead', [mate(2, 100, false, 0)]);
    step('zero', [mate(2, 100, true, 0)]);
    step('stale', [mate(2, 5000)]);
    step('chat', [{ id: 3, nick: 'n', alive: false, mass: 0, updateTime: wall - 100 }]);
    step('self', [mate(1, 100)]);
    step('removed', []);
    step('two', [mate(2, 100), mate(3, 2000), mate(4, 9000)]);
    step('noid', [mate(2, 100)], { id: null });
    step('bad', [null]);
    step('token', [], { token: 'abc' });
    step('back', []);
    /* AgarTool's players (agartool.ts: string ids 'at:', a member also on the relay is shown from its relay entry only)
     * are no Legend Mod relay claim: a fresh living AgarTool entry counts 0, next to a fresh relay peer 1 */
    step('agartool', [{ id: 'at:7', nick: 'a', alive: true, mass: 500, updateTime: wall - 100 }]);
    step('mixed', [{ id: 'at:7', nick: 'a', alive: true, mass: 500, updateTime: wall - 100 }, mate(2, 100)]);
    check('DC-C03 (#238) observe.party counts only current, fresh, living relay peers of the roster: none 0; a fresh peer 1; dead, zero mass, stale (5 s), chat-only, the own relay entry and a removed entry 0; two of three fresh 2; a fresh peer while the own relay id is unknown and a malformed entry: incomplete (never solo); a party token is reported; an AgarTool entry (an at: id) is no relay claim (0; with a fresh relay peer 1)',
        seen.join() === 'none=0,fresh=1,dead=0,zero=same,stale=same,chat=same,self=same,removed=same,two=2,noid=?,bad=?,token=0t,back=0,agartool=same,mixed=1', seen);
    /* the 5 s grace (owner 2026-12-14): one roster array mutated in place, as the relay does; a peer last seen fresh and
     * living keeps its claim for 5 s after it dies or stops sending, then loses it at the first update after that; a
     * removed entry, a new roster (relay connect, room change), another own relay id or party token end it at once */
    seen.length = 0;
    const roster: Record<string, unknown>[] = [];
    let now = wall + 60000;
    /* world updates arrive every 500 ms at most (as in a game): a longer step is walked in 500 ms updates, each of which must change nothing */
    const at = (name: string, dt: number, o?: { token?: string; id?: number; list?: unknown }): void => {
        const list = o && o.list !== undefined ? o.list : roster;
        for (; dt > 500; dt -= 500) { now += 500; p.setWall(now); step('~', list, o); }
        now += dt; p.setWall(now);
        step(name, list, o);
    };
    const live = (id: number, age = 0): Record<string, unknown> => ({ id, alive: true, mass: 500, updateTime: now - age });
    const die = (e: Record<string, unknown>): void => { e['alive'] = false; e['mass'] = 0; e['updateTime'] = now; };
    at('start', 0, { list: roster });
    roster.push(live(2)); at('fresh', 0);
    die(roster[0] as Record<string, unknown>); at('died', 1000);
    at('4.9s', 3900);
    at('5s', 100);
    roster[0] = live(2); at('respawn', 0);
    at('2.9s', 2900);
    at('stale', 600);
    at('stale+4.9s', 4300);
    at('stale+5s', 100);
    roster[0] = live(2); at('fresh2', 0);
    roster.length = 0; at('removed', 500);
    roster.push(live(2)); at('fresh3', 0);
    die(roster[0] as Record<string, unknown>);
    at('flushed', 500, { list: [roster[0]] });
    roster[0] = live(2); at('fresh4', 0);
    die(roster[0] as Record<string, unknown>); at('token', 500, { token: 'abc' });
    roster[0] = live(2); at('fresh5', 0);
    die(roster[0] as Record<string, unknown>); at('ownid', 500, { id: 7 });
    roster[0] = live(2); at('fresh6', 0);
    roster.push(live(3)); die(roster[0] as Record<string, unknown>); at('one+grace', 500);
    roster[1] = { id: 3, alive: false, mass: 0, updateTime: now }; at('both dead', 4000);
    at('first gone', 500);
    at('second gone', 500);
    await p.game().stop();
    check('DC-C03 grace (#238, owner 2026-12-14: 5 seconds) a teammate last seen fresh and living still counts for 5 s after it dies or stops sending (dead 1 s and 4.9 s: still 1; 5 s: 0; stale: kept until 5 s after its last fresh sighting); a removed entry, a new roster array, a party token change and another own relay id end it at once (a stale grace never counts); two peers each keep their own 5 s',
        seen.filter(s => s !== '~=same').join() === 'start=0,fresh=1,died=same,4.9s=same,5s=0,respawn=1,2.9s=same,stale=same,stale+4.9s=same,stale+5s=0,fresh2=1,removed=0,fresh3=1,flushed=0,fresh4=1,token=0t,fresh5=1,ownid=0,fresh6=1,one+grace=2,both dead=same,first gone=1,second gone=0', seen);
}
async function publishedTests(): Promise<void> {
    const at = (date: string): number => Date.UTC(2027, Number(date.slice(0, 2)) - 1, Number(date.slice(3)), 12);
    /* FFA days (their own revision, the monthly reuse of a category in another month); the mode-bound
     * days (7 Experimental, 8 Party, 9 Teams/BR, 10 Expanding Land) are covered by their package tests
     * and the collector's mode checks */
    for (const date of ['01-01', '01-02', '01-31', '02-01', '06-02', '12-01', '12-12']) {
        const category = '01-' + date.slice(3), rev = 'r' + REVISION(category);
        const p = page([], 'free', undefined, { wall: at(date) });
        const a = own(p, 91, 60);
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await until(() => !!p.hooks() && p.loads.indexOf('trophyDay:' + category + '/' + rev) >= 0);
        await quiet();
        for (let i = 0; i < 3; i++) p.packet(h => { h.eat(p.conn, 91, a, 750 + i, { id: 750 + i, targetSize: 10, size: 10, isFood: true }); });
        await quiet();
        p.intervals.forEach(f => f());
        const loads0 = p.loads.join(), jt = await daily(p).today();
        const desc = JSON.parse(fs.readFileSync(path.join(root, 'LMexpress/challenges/days/' + category + '/' + rev + '/description.json'), 'utf8')) as { apiVersion: number };
        check('J' + date + ' on ' + date + ' (UTC) the published day loads (SDK, adapter, its day.js; no API 2 runtime), negotiates with Legend Mod and tracks: the collector is on, the profile\'s Today has its five slots (no game-screen HUD)',
            desc.apiVersion === 3 && loads0 === 'challengeSdk,trophyCore,trophyBrowser,trophyAdapter,trophyDay:' + category + '/' + rev && p.game().reason() === '' &&
            !p.toasts.some(t => /not\./.test(t)) && jt.date === date && jt.state === 'tracking' && !!jt.live && jt.live.length === 5 && !p.created.some(e => e['id'] === 'lm-live-trophies'),
            [p.loads, p.game().reason(), p.toasts, jt]);
        await p.game().stop();
    }
    /* every UTC date has a published category now (the empty manifest is C1); a manifest that does not
     * list the date's category: one manifest read, no runtime, no package, no collector */
    for (const date of ['01-03', '06-15', '12-31']) {
        const p = page([{ date: '01-01', revision: 1 }], 'free');
        p.setWall(at(date));
        own(p, 92, 60);
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await until(() => p.game().reason() === 'unpublished');
        p.game().spawn(p.conn);
        await settle();
        check('J' + date + ' on ' + date + ' (its category not listed) only the metadata reader loads: one manifest read, the runtime stays unloaded, no collector',
            p.loads.join() === 'challengeSdk' && p.fetches.length === 1 && /manifest\.json$/.test(p.fetches[0] || '') && !p.hooks() && p.game().reason() === 'unpublished', [p.loads, p.fetches]);
    }
}

/* ---- certification on a real recording (#143, sdk/spec/adapter.md "Certification") ----
 * fixtures/jim.lm is a real Legend Mod recording (a private MultiOgar server, protocol 6 records;
 * malformed.js reads it too): two lives of the main player in 979 world updates, own food eats, one
 * split (radius 154 into two of 109 at one place) and two deaths (one cell eaten, then both). Its
 * packets go through the game's own world update (handleMessage, updateCells, the own-cell opcodes
 * and the death check, cut out of the rebuilt engine by symbol as malformed.js does) and then the
 * real collector (live-game.js), adapter and SDK to the fake day. The connection is named an Agar.io
 * FFA one without connection integrity: the engine then reads protocol 6 records exactly as for the
 * private server (W1 checks the same world after every packet) and the collector observes it. Not an
 * official Agar.io capture: certifying the official server needs one. A recording holds no outgoing
 * input, so a second run adds the one split request the recorded split implies. */
interface WireCell extends FakeCell { targetX: number; targetY: number; removeCell(): void }
interface WireConn extends FakeConn {
    playerCells: WireCell[]; indexedCells: Record<number, WireCell>; playerCellIDs: number[];
    connectionIntegrity: boolean; integrity: boolean; handleMessage(d: DataView): void;
}
const JIM_SRC = (): string => sourcePaths.readSource(sourcePaths.resolvePath('ogario/ogario.v4.js')).replace(/\r\n/g, '\n');
function jimPackets(): number[][] {
    const quiet = (): undefined => undefined;
    const ctx = newContext({ console: { log: quiet, info: quiet, warn: quiet }, URL, Uint8Array, Uint32Array, DataView, ArrayBuffer });
    for (const f of ['ogario/modules/utils/_namespace.js', 'ogario/modules/replaystudio.js']) vm.runInContext(sourcePaths.readSource(sourcePaths.resolvePath(f)), ctx);
    const lib = (ctx['LMReplayStudio'] as { lib: { parseLmText(s: string): { packets: DataView[] } } }).lib;
    return lib.parseLmText(sourcePaths.readSource(sourcePaths.resolvePath('extras/jim.lm'))).packets.map(d => Array.from(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)));
}
/* the world update of the game with no-op stand-ins around it (malformed.js "client") */
function wireClient(src: string, serverType: string, integrity: boolean): { conn: WireConn; g: Ctx; errors: string[] } {
    const code = sourceAst.symbols(src, 'ogario.v4.js');
    const block = (head: string): string => { const b = testHelpers.codeBlock(src, head); if (!b) throw new Error('not in the engine: ' + head); return b; };
    const noop = (): undefined => undefined, errors: string[] = [];
    const env: Record<string, unknown> = {
        console: { log: noop, info: noop, warn: noop, error: (...a: unknown[]) => { errors.push(a.join(' ')); } },
        Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
        DataView, ArrayBuffer, TextDecoder, RangeError, TypeError, Error, Infinity, NaN, undefined, performance, setTimeout: () => 0, clearTimeout: noop,
        atob: (s: string) => Buffer.from(s, 'base64').toString('latin1'),
        LMEvents: { _has: () => false, emit: noop, on: noop, off: noop }, defaultmapsettings: {}, userBots: { startedBots: false }, profiles: [], spects: [],
        $: (): unknown => new Proxy({}, { get: (_t, k) => k === 'val' ? () => '' : () => (env['$'] as () => unknown)() }),
        application: new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0 }, { get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : noop }),
        drawRender: new Proxy({}, { get: () => noop }), core: new Proxy({}, { get: () => noop }), __h: null,
        ogarbasicassembly: function (this: WireCell, id: number, x: number, y: number, size: number, color: unknown, isFood: boolean, isVirus: boolean) {
            Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, targetSize: size, isPlayerCell: false, targetNick: '', skin: null });
            this.removeCell = function (this: WireCell) {
                this.removed = true;
                const c = env['LM'] as WireConn & Record<'cells' | 'food' | 'viruses', WireCell[]>;
                for (const k of ['cells', 'food', 'viruses', 'playerCells'] as const) { const i = c[k].indexOf(this); if (i !== -1) c[k].splice(i, 1); }
                delete c.indexedCells[this.id];
            };
        }
    };
    env['window'] = env; env['self'] = env; env['global'] = env;
    const g = vm.createContext(env) as Ctx;
    vm.runInContext(sourcePaths.readByteReader(), g);
    vm.runInContext(code.members('quickSwapDelete', 'ogarbasicassembly') + '\n' + code.functions('quickSwapDelete', 'ogarbasicassembly').map(f => 'this.' + f + ' = ' + f + ';').join(' ') +
        '\n' + block('function _isExpandingLandClient(') + '\nthis._isExpandingLandClient = _isExpandingLandClient;', g);
    g['__env'] = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: () => noop });
    vm.runInContext(block('function lmWalkWorldLayout(view, offset, onRec, lay) {'), g);
    vm.runInContext(block('var lmOpcodeReaders = {') + ';', g);
    const methods = [code.members('decompressMessage', 'handleMapEvent'), code.members('LM/handleMessage', 'countPps'), code.members('handleSubmessage', 'handleLeaderboard'),
        code.members('_lmCellIdentityScan', 'sortCells'), code.members('flushCellsData', '_lmSpecSetMode'), block('        _lmSpawnEndsSpectate() {'), block('        _lmWuIncomplete(server) {'),
        code.members('_lmGarixOwnAdopt', '_lmWuIncomplete'), block('        _handleSigmallyLeaderboard(data) {'), code.members('_handleSigmallyCellUpdate', '_handleSigmallyLeaderboard'),
        block('        _lmReadElDecay(data, s, di) {')];
    vm.runInContext('with (__env) { __h = ({' + methods.join(',\n') + '}); }', g);
    const conn = g['__h'] as WireConn;
    Object.assign(conn, {
        countPps: noop, megaFFAscore: noop, vanillaskins: noop, setMapOffset: noop, flushSpecsData: noop, _lmOnServerBorder: noop, handleLeaderboard: noop,
        translateX: (v: number) => v, translateY: (v: number) => v, rgb2Hex: (r: number, gg: number, b: number) => '#' + [r, gg, b].map(v => (v | 0).toString(16).padStart(2, '0')).join(''),
        _lmKeepMainSuppressed: () => true, isInView: () => true, calculatebgpi: () => 4,
        serverType, isLegendWorld: false, connectionIntegrity: integrity, integrity, gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [], friends: 0, playerPosition: 0,
        cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: {}, playerCellsMulti: [],
        vector: [[0, 0]], vnr: 0, play: false, time: 0, mapEvent: {}, decayInfo: {}, ghostCells: [], pps: 0, _spawnTransitGate: false, _connectSeq: 1, _lmLife: 0
    });
    g['legendmod'] = g['LM'] = conn;
    g['mainPlayerDeadMbActive'] = false;
    return { conn, g, errors };
}
const wireView = (bytes: number[]): DataView => new DataView(new Uint8Array(bytes).buffer);
/* the world after a packet: every cell, the own ids, play */
function wireState(c: WireConn): string {
    return JSON.stringify([Object.keys(c.indexedCells).map(Number).sort((a, b) => a - b).map(id => {
        const x = c.indexedCells[id] as WireCell;
        return [id, x.targetX, x.targetY, x.targetSize, !!x.isFood, !!x.isVirus, !!x.isEjected, !!x.isPlayerCell, !!x.removed];
    }), c.playerCellIDs, c.play]);
}
interface Snap { readonly ids: readonly number[]; readonly masses: readonly number[] }
/* one replay of the recording through the engine, collector, adapter and SDK; splitAt: the packet
 * before which the one split request is sent (-1: none, as recorded) */
const JIM_CAPS: readonly string[] = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh',
    'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.mass'];
async function replayJim(src: string, packets: readonly number[][], splitAt: number, caps: readonly string[] = JIM_CAPS): Promise<{ msgs: TrophyDayMessage[]; snaps: Map<number, Snap>; errors: string[] }> {
    const d = page([{ date: '06-15', revision: 1 }], 'none', caps);
    const w = wireClient(src, 'agario', false), conn = w.conn;
    const hooks = d.ctx['_lmHooks'] as { on(n: string, f: (x: { conn: FakeConn }) => void): void };
    d.ctx['legendmod'] = conn;
    Object.defineProperty(w.g, '_lmLive', { get: () => d.ctx['_lmLive'], configurable: true });
    w.g['_lmHooks'] = hooks;
    /* feature-loaders.js: every spawn of the main connection is told to live-game.js */
    hooks.on('spawnAcked', x => { d.game().spawn(x.conn); });
    const now = (): number => (d.ctx['performance'] as { now(): number }).now();
    const snaps = new Map<number, Snap>();
    let activated = false;
    for (let i = 0; i < packets.length; i++) {
        const p = packets[i] as number[];
        if (p[0] === 16) d.tick(40);
        if (i === splitAt) d.emit('splitSent', { conn });
        conn.handleMessage(wireView(p));
        if (p[0] === 16) snaps.set(now(), { ids: conn.playerCells.map(c => c.id), masses: conn.playerCells.map(c => Math.floor(c.targetSize * c.targetSize / 100)).sort((a, b) => a - b) });
        if (!activated && conn.play) {
            activated = true;
            /* the collector, the day and the ledger open (the SDK subscribes right after its read) */
            await until(() => !!d.hooks() && d.loads.indexOf('trophyDay:06-15/r1') >= 0 && d.idb.data.size > 0);
            await quiet();
        }
        await settle();
    }
    /* both deaths delivered (the day sees one boundary for the settled accounting and the life end) */
    await until(() => d.sink.filter(m => m['kind'] === 'boundary' && m['reason'] === 'combat-settled').length >= 2);
    await quiet();
    await d.game().stop();
    return { msgs: d.sink as unknown as TrophyDayMessage[], snaps, errors: w.errors };
}
async function certificationTests(): Promise<void> {
    const src = JIM_SRC(), packets = jimPackets();
    const worlds = packets.filter(p => p[0] === 16).length;
    const own32 = new Set(packets.filter(p => p[0] === 32).map(p => ((p[1] as number) | (p[2] as number) << 8 | (p[3] as number) << 16 | (p[4] as number) << 24) >>> 0));
    /* W1 the world the certification observes is the private server's own parse */
    const a = wireClient(src, 'agario', false), b = wireClient(src, 'private', false);
    let same = 0, ownOk = true;
    for (const p of packets) {
        a.conn.handleMessage(wireView(p)); b.conn.handleMessage(wireView(p));
        if (wireState(a.conn) === wireState(b.conn)) same++;
        if (a.conn.playerCellIDs.some(id => !own32.has(id))) ownOk = false;
    }
    check('W1 jim.lm (' + packets.length + ' real packets, ' + worlds + ' world updates): an Agar.io connection without integrity builds the private server\'s world after every packet; own ids only from opcode 32',
        worlds === 979 && same === packets.length && ownOk && own32.size === 3 && !a.errors.length && !b.errors.length, [same, [...own32], a.errors, b.errors]);
    /* the recorded lives: the world updates from the first one with the own cell to the death, inclusive */
    const at32 = packets.map((p, i) => p[0] === 32 ? i : -1).filter(i => i >= 0);
    const r = await replayJim(src, packets, -1);
    const fr = r.msgs.filter((m): m is TrophyDayFrame => m.kind === 'frame'), bd = r.msgs.filter((m): m is TrophyDayBoundary => m.kind === 'boundary');
    const lives = [...new Set(fr.map(f => f.life))];
    const ofLife = (l: string | undefined): TrophyDayFrame[] => fr.filter(f => f.life === l);
    const tokens = (f: TrophyDayFrame): string[] => ((f.world && f.world.cells) || []).map(c => c.id);
    const expected = [packets.slice(at32[0]! + 1, 525).filter(p => p[0] === 16).length, packets.slice(at32[1]! + 1, 831).filter(p => p[0] === 16).length];
    /* W2 ownership: every frame claims exactly the engine's own cells of its packet (count and
     * masses), owned by the life alone; one own token per own wire id of the life */
    let claims = 0;
    for (const f of fr) {
        const s = r.snaps.get(f.at), cells = (f.world && f.world.cells) || [];
        if (s && f.world && f.world.count === s.masses.length && JSON.stringify(cells.map(c => c.mass).sort((x, y) => x - y)) === JSON.stringify(s.masses) &&
            cells.every(c => c.owner === f.life) && f.ownedLives.length === 1 && f.ownedLives[0] === f.life && f.eligible) claims++;
    }
    const distinct = lives.map(l => new Set(ofLife(l).flatMap(tokens)).size);
    check('W2 ownership: ' + fr.length + ' frames in two lives, one per recorded world update; each claims exactly the engine\'s own cells (count and masses) for its life alone; one token per own cell',
        lives.length === 2 && ofLife(lives[0]).length === expected[0] && ofLife(lives[1]).length === expected[1] && claims === fr.length && distinct.join() === '1,2' && !r.errors.length,
        [lives.length, lives.map(l => ofLife(l).length), expected, claims, fr.length, distinct, r.errors]);
    /* W3 combat: the only combat records are the deaths' losses, each of a cell the life owned in
     * the frame before, to a remote owner whose cell was never claimed; no cell lost twice or merged */
    const allOwn = new Set(fr.flatMap(tokens));
    const combat = fr.flatMap(f => (f.combat || []).map(e => ({ f, e })));
    const lost = combat.filter(x => x.e.kind === 'loss' || x.e.kind === 'unknown-loss').map(x => x.e.victim), merged = combat.filter(x => x.e.kind === 'merge').map(x => x.e.victim);
    const deathOk = lives.map(l => {
        const fs2 = ofLife(l), last = fs2[fs2.length - 1], before = fs2[fs2.length - 2];
        const c = (last && last.combat) || [];
        return !!last && !!before && !!last.world && last.world.count === 0 && c.length === tokens(before).length && c.every(e => e.kind === 'loss' && tokens(before).indexOf(e.victim) >= 0 &&
            e.victimOwner === l && e.eaterOwner !== l && !!e.eaterOwner && !allOwn.has(e.eater) && e.eaterOwner === e.eater.replace('.i', '.p'));
    });
    check('W3 combat: the deaths only (1 then 2 losses of the cells owned the frame before, to remote owners never claimed); no own cell lost twice, none both lost and merged',
        combat.length === 3 && deathOk.join() === 'true,true' && new Set(lost).size === lost.length && !merged.some(v => lost.indexOf(v) >= 0) &&
        combat.every(x => x.f === ofLife(x.f.life)[ofLife(x.f.life).length - 1]), [combat.map(x => x.e), deathOk]);
    const food = lives.map(l => ofLife(l).flatMap(f => f.consumption || []).filter(c => c.kind === 'eat' && c.target === 'food').length);
    const losses = lives.map(l => ofLife(l).flatMap(f => f.consumption || []).filter(c => c.kind === 'loss').length);
    check('W4 consumption: the recorded own food eats (5, then 7) and the deaths\' losses (1, then 2), each once', food.join() === '5,7' && losses.join() === '1,2', [food, losses]);
    /* W5 the split without its request (as recorded): never credited, its packet incomplete; the
     * life's accounting settles incomplete; settled only right before a death's life end */
    const l2 = ofLife(lives[1]), splitF = l2.find(f => tokens(f).length === 2);
    /* each settled accounting: complete, and whether it directly follows its life's death frame (no own cell, its last) */
    const settledOf = (msgs: readonly TrophyDayMessage[]): string[] => msgs.map((m, i) => {
        if (m.kind !== 'boundary' || m.reason !== 'combat-settled') return '';
        const p = msgs[i - 1];
        const death = !!p && p.kind === 'frame' && !!p.world && p.world.count === 0 && p.life === m.life && !msgs.slice(i + 1).some(n => n.kind === 'frame' && n.life === m.life);
        return String(m.complete) + '@' + (death ? 'death' : 'other');
    }).filter(Boolean);
    const settled = settledOf(r.msgs);
    check('W5 the recorded split without a request: no split credited (the split interactions are the deaths\' 3 losses), its packet (one birth) incomplete, every other frame complete; accounting settles at the deaths only (complete, then incomplete); no gap',
        fr.flatMap(f => f.splitInteractions || []).map(s => s.kind).join() === 'loss,loss,loss' && !!splitF && !!splitF.world && splitF.world.births === 1 && !splitF.continuity &&
        fr.filter(f => !f.continuity).length === 1 && settled.join() === 'true@death,false@death' &&!bd.some(m => m.reason === 'gap'), [settled, bd.map(m => m.reason), fr.filter(f => !f.continuity || (f.splitInteractions || []).length)]);
    /* W6 the same recording with the split's request sent before its own-cell opcode */
    const r2 = await replayJim(src, packets, at32[2]!);
    const fr2 = r2.msgs.filter((m): m is TrophyDayFrame => m.kind === 'frame'), bd2 = r2.msgs.filter((m): m is TrophyDayBoundary => m.kind === 'boundary');
    const credits = fr2.flatMap(f => (f.splitInteractions || []).filter(s => s.kind === 'split').map(s => ({ f, s })));
    const c0 = credits[0], settled2 = settledOf(r2.msgs);
    const born = c0 ? tokens(c0.f).filter(t => fr2.filter(f => f.life === c0.f.life && f.at < c0.f.at).every(f => tokens(f).indexOf(t) < 0)) : [];
    check('W6 with its one request the recorded split is credited once: the new cell is its child, one cell of 237 before; every frame complete, both deaths settle complete',
        credits.length === 1 && !!c0 && c0.s.kind === 'split' && JSON.stringify(c0.s.children) === JSON.stringify(born) && born.length === 1 && c0.s.beforeCount === 1 && c0.s.beforeMass === 237 &&
        c0.f.continuity && fr2.every(f => f.continuity) && settled2.join() === 'true@death,true@death' && !bd2.some(m => m.reason === 'gap') &&fr2.length === fr.length, [credits.map(x => x.s), settled2, born]);
    /* W7 the same recording with every observation family requested (#143: a sample of a captured
     * observation stream, private MultiOgar server, not official Agar.io): the derived evidence is the
     * one of W2-W5 (tokens compared by first appearance: the incarnation numbers differ once every new
     * cell is numbered), and the families of the real world update hold together */
    const r3 = await replayJim(src, packets, -1, JIM_CAPS.concat(['observe.cell-deltas', 'observe.consumption', 'observe.input', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units']).sort());
    const fr3 = r3.msgs.filter((m): m is TrophyDayFrame => m.kind === 'frame');
    /* the frame without its observed view, every token renamed by first appearance */
    const derived = (list: readonly TrophyDayFrame[]): string => {
        const names = new Map<string, string>();
        const walk = (v: unknown): unknown => {
            if (typeof v === 'string') { if (v.indexOf('.') < 0) return v; if (!names.has(v)) names.set(v, 't' + names.size); return names.get(v); }
            if (Array.isArray(v)) return v.map(walk);
            if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const k of Object.keys(v)) if (k !== 'observed') o[k] = walk((v as Record<string, unknown>)[k]); return o; }
            return v;
        };
        return JSON.stringify(list.map(walk));
    };
    const seen = new Set<string>(), gone = new Set<string>(), bad: string[] = [];
    let adds = 0, updates = 0, removed = 0, eaten = 0, eats = 0;
    const sources = new Set<number>();
    for (const f of fr3) {
        const o = f.observed, cells = (f.world && f.world.cells) || [];
        if (!o) { bad.push('no view ' + f.at); continue; }
        if (o.incomplete.length) bad.push('incomplete ' + f.at + ' ' + JSON.stringify(o.incomplete));
        if (o.source) sources.add(o.source.revision); else bad.push('no source ' + f.at);
        const own = o.ownCells || [], units = o.units || [], dead = !!f.world && f.world.count === 0;
        /* the own cells are the frame's own cells (same tokens, raw positions), the earning life its only unit */
        if (own.map(c => c.id).join() !== cells.map(c => c.id).join() || own.some(c => !isFinite(c.x) || !isFinite(c.y) || !(c.r > 0))) bad.push('own ' + f.at);
        if (units.length !== 1 || !units[0] || !units[0].earning || units[0].state !== (dead ? 'dead' : 'alive') || units[0].cells !== (dead ? 0 : cells.length)) bad.push('units ' + f.at);
        /* an incarnation is added once, never seen again after its removal or eat */
        const eatenHere = new Set<string>();
        for (const c of o.cells || []) {
            if (gone.has(c.id)) bad.push('reused ' + c.id);
            if (c.change === 'add') { adds++; if (seen.has(c.id)) bad.push('added twice ' + c.id); }
            else if (c.change === 'update') updates++;
            else { if (c.change === 'removed') removed++; else { eaten++; if (c.type !== 'food') eatenHere.add(c.id); } gone.add(c.id); }
            seen.add(c.id);
        }
        /* each eat of a non-pellet is an eaten cell of the same update, and the reverse */
        const eatVictims = new Set((o.eats || []).map(e => e.victim));
        eats += eatVictims.size;
        if (eatVictims.size !== eatenHere.size || [...eatVictims].some(v => !eatenHere.has(v))) bad.push('eats ' + f.at);
    }
    check('W7 every family requested on the recording: the same derived evidence as W2-W5; per frame a complete view, the own cells (raw positions) and the earning life as its only unit; ' +
        adds + ' added, ' + updates + ' updated, ' + removed + ' removed and ' + eaten + ' eaten cells, each incarnation added once and never seen after it left; the ' + eats + ' non-pellet eats are the eaten cells',
        fr3.length === fr.length && derived(fr3) === derived(fr) && !bad.length && sources.size === 1 && adds > 0 && updates > 0 && eaten > 0 && !r3.errors.length,
        [fr3.length, fr.length, derived(fr3) === derived(fr), bad.slice(0, 8), [...sources], r3.errors]);
}

/* ---- Daily Challenges (#223 B6): LMLiveGame.profile / daily and the profile entry (history-badges.js) ---- */
interface Line { id: string; textContent: string; style: Record<string, string>; setAttribute(): void; appendChild(c: Line): void; kids: Line[] }
function line(): Line { const l: Line = { id: '', textContent: '', style: {}, kids: [], setAttribute() { return undefined; }, appendChild(c) { l.kids.push(c); } }; return l; }
function award(scope: string, year: number, date: string, slot: number, at = 0): Award { return { id: scope + '|' + year + '|' + date + '|' + slot, scope, year, date, slot, trophies: slot, revision: 1, at }; }
const vars = (k: string, v?: unknown): string => v === undefined ? k : k + ' ' + JSON.stringify(v);
/* as written into HTML: the window's (&quot;) and the toast's (&#34;) escaping of the quotes */
const inHtml = (k: string, v?: unknown): string => vars(k, v).replace(/"/g, '&quot;');
const inToast = (k: string, v?: unknown): string => vars(k, v).replace(/"/g, '&#34;');
const entryText = (done: number, trophies: number, month: number, yearTotal: number, all: number | string): string =>
    vars('modules.daily.entryToday', { done, trophies, max: 15 }) + '\n' + vars('modules.daily.entryTotals', { month, year: 2027, yearTotal, all });
interface DailyPage { scope: string; awards: { id: string }[]; next: string | null }
interface DailySummaryT { scope: string; all: { trophies: number; awards: number }; capped: boolean; badges: Record<string, { n: number; dates: string[] }>; todaySlots: number[] }
interface DailyToday { date: string; state: string; reason: string; live: { slot: number; completed: boolean; disabled: string; progress: { label: string; current: number; target: number; unit?: string }[] }[] | null }
interface DailyT { scope(): string; today(): Promise<DailyToday>; summary(): Promise<DailySummaryT>; history(before: string | null, limit: number): Promise<DailyPage>; badge(d: number, s: number, e: boolean): string; epoch(): number; live(): { joined: boolean; date: string; state: string } | null }
function profilePage(): Page {
    const p = page([], 'free');
    p.ctx['lmT'] = vars;
    return p;
}
function daily(p: Page): DailyT { return (p.ctx['LMLiveGame'] as { daily: DailyT }).daily; }
function storeAwards(p: Page, list: Award[]): void {
    const stored = new Map<string, Record<string, unknown>>();
    for (const a of list) stored.set(a.id, { ...a });
    p.idb.data.set('days', new Map()); p.idb.data.set('awards', stored);
}
/* a minimal DOM for the entry and the window: elements by id while attached under body */
interface El {
    id: string; type: string; className: string; textContent: string; innerHTML: string; style: Record<string, string>; parentNode: El | null; kids: El[];
    setAttribute(k: string, v: string): void; getAttribute(k: string): string | null; appendChild(c: El): void; removeChild(c: El): void;
    insertBefore(c: El): void; addEventListener(n: string, f: (e: unknown) => void): void; focus(): void; querySelector(): null; listeners: Record<string, (e: unknown) => void>;
}
function fakeDom(): { document: Record<string, unknown>; body: El; host: El; el(id: string): El | null; add(id: string): El } {
    const all: El[] = [];
    const mk = (): El => {
        const attrs: Record<string, string> = {};
        const e: El = {
            id: '', type: '', className: '', textContent: '', innerHTML: '', style: {}, parentNode: null, kids: [], listeners: {},
            setAttribute(k, v) { attrs[k] = v; }, getAttribute(k) { return k in attrs ? attrs[k] as string : null; },
            appendChild(c) { c.parentNode = e; e.kids.push(c); }, insertBefore(c) { e.appendChild(c); },
            removeChild(c) { e.kids = e.kids.filter(x => x !== c); c.parentNode = null; },
            addEventListener(n, f) { e.listeners[n] = f; }, focus() { return undefined; }, querySelector() { return null; }
        };
        all.push(e);
        return e;
    };
    const body = mk(), host = mk();
    body.id = 'body'; host.id = 'user-stats'; body.appendChild(host);
    const attached = (e: El): boolean => { let x: El | null = e; while (x) { if (x === body) return true; x = x.parentNode; } return false; };
    const el = (id: string): El | null => all.find(e => e.id === id && attached(e)) || null;
    return { body, host, el, add(id) { const e = mk(); e.id = id; body.appendChild(e); return e; }, document: { body, getElementById: el, createElement: () => mk(), visibilityState: 'visible', hidden: false, addEventListener() { return undefined; } } };
}
async function profileTests(): Promise<void> {
    /* a fake ledger: two scopes, today 06-15 2027, another day of 2027 and one of 2026 */
    const p = profilePage();
    p.ctx['loggedIn'] = true; p.ctx['agarioUID'] = 'u1';
    const ledger = [award('agario:u1', 2027, '06-15', 1), award('agario:u1', 2027, '06-15', 3), award('agario:u1', 2027, '03-02', 5), award('agario:u1', 2026, '12-31', 2), award('local', 2027, '06-15', 4)];
    storeAwards(p, ledger);
    const before = JSON.stringify([...(p.idb.data.get('awards') as Map<string, unknown>).entries()]);
    const el = line();
    await p.game().profile(el);
    check('P1 the Daily Challenges entry: today (trials of 5, trophies of 15), this month, this year and all time of the current scope only', el.textContent === entryText(2, 4, 4, 9, 11), el.textContent);
    check('P2 reading it loads the SDK core and browser services only: no manifest read, no collector, no write, no toast; the history is read by cursor pages, never as one list',
        p.loads.join() === 'trophyCore,trophyBrowser' && !p.fetches.length && !p.hooks() && (p.idb.data.get('days') || new Map()).size === 0 &&
        JSON.stringify([...(p.idb.data.get('awards') as Map<string, unknown>).entries()]) === before && !p.toasts.length && p.idb.reads.lists === 0 && p.idb.reads.cursor > 0,
        [p.loads, p.fetches, p.toasts, p.idb.reads]);
    const older = line(), newer = line();
    await Promise.all([p.game().profile(older), p.game().profile(newer)]);
    check('P3 only the latest request writes the entry', older.textContent === '' && newer.textContent === entryText(2, 4, 4, 9, 11), [older.textContent, newer.textContent]);
    /* the summary is cached per scope (no second read within a minute) */
    const c0 = p.idb.reads.cursor;
    await p.game().profile(line());
    check('P3b the totals are cached per scope: a second open within a minute reads nothing', p.idb.reads.cursor === c0, [c0, p.idb.reads.cursor]);
    /* an empty ledger */
    const e = profilePage(), empty = line();
    await e.game().profile(empty);
    check('P4 an empty ledger shows zeros', empty.textContent === entryText(0, 0, 0, 0, 0), empty.textContent);
    /* the ledger fails: no IndexedDB, then the runtime does not load; a later open tries again */
    const f = profilePage(), bad = line();
    f.ctx['indexedDB'] = undefined;
    await f.game().profile(bad);
    const noDb = bad.textContent;
    const loader = f.ctx['_lmLoader'];
    f.ctx['indexedDB'] = f.idb;
    f.ctx['_lmLoader'] = { load: () => Promise.reject(new Error('offline')) };
    await f.game().profile(bad);
    const noRuntime = bad.textContent;
    f.ctx['_lmLoader'] = loader;
    await f.game().profile(bad);
    check('P5 a ledger or runtime failure says not available (fails closed), the next open reads again', noDb === 'modules.live.profileOff' &&
        noRuntime === noDb && bad.textContent === entryText(0, 0, 0, 0, 0) && !f.hooks(), [noDb, noRuntime, bad.textContent]);
    /* review 7650976105: the account changes while the ledger is read (no other request): the entry never shows
     * the previous account's numbers, it is read again for the current one */
    const st = profilePage();
    st.ctx['loggedIn'] = true; st.ctx['agarioUID'] = 'u1';
    storeAwards(st, [...ledger, award('agario:u2', 2027, '06-15', 5)]);
    const sl = line(), shown: string[] = [];
    Object.defineProperty(sl, 'textContent', { get() { return shown.length ? shown[shown.length - 1] : ''; }, set(v: string) { shown.push(v); } });
    const pending = st.game().profile(sl);
    st.ctx['agarioUID'] = 'u2';
    await pending;
    await until(() => shown[shown.length - 1] === entryText(1, 5, 5, 5, 5));
    check('P15 stale scope: an account change during the read shows only the new account\'s entry (never the previous account\'s numbers)',
        shown.every(t => t === '' || t === entryText(1, 5, 5, 5, 5)) && shown[shown.length - 1] === entryText(1, 5, 5, 5, 5), shown);
    /* the paged history: newest first, one scope, limits clamped, a stale or foreign cursor reads nothing */
    const d = daily(p);
    const p1 = await d.history(null, 2), p2 = await d.history(p1.next, 2), big = await d.history(null, 1000), foreign = await d.history('local|2027|06-15|4', 5);
    check('P9 history pages: newest first, 2 per page, the next page after the last id, only the current scope; a limit above 50 is cut to 50; a cursor of another scope reads nothing',
        p1.scope === 'agario:u1' && p1.awards.map(a => a.id).join() === 'agario:u1|2027|06-15|3,agario:u1|2027|06-15|1' && p1.next === 'agario:u1|2027|06-15|1' &&
        p2.awards.map(a => a.id).join() === 'agario:u1|2027|03-02|5,agario:u1|2026|12-31|2' && p2.next === null && big.awards.length === 4 && foreign.awards.length === 0 && foreign.next === null,
        [p1, p2, big.awards.length, foreign]);
    /* bounded summaries: 10,005 awards read in pages of 250, at most 40 pages (the total is then a lower bound, '+') */
    const b = profilePage();
    b.ctx['loggedIn'] = true; b.ctx['agarioUID'] = 'big';
    const many: Award[] = [];
    for (let y = 0; y < 2001; y++) for (let s = 1; s <= 5; s++) many.push(award('agario:big', 10000 + y, '06-' + String(1 + (y % 28)).padStart(2, '0'), s));
    storeAwards(b, many);
    const bs = await daily(b).summary();
    const kept = Object.keys(bs.badges).map(k => (bs.badges[k] as { dates: string[] }).dates.length);
    check('P10 a long history is summarised in bounded pages: 40 pages of 250 read (10,000 awards, the total marked as a lower bound), at most 12 dates kept per badge',
        bs.capped && bs.all.awards === 10000 && b.idb.reads.cursor <= 10040 && b.idb.reads.lists === 0 && Math.max(...kept) <= 12 && Object.keys(bs.badges).length === 140,
        [bs.capped, bs.all, b.idb.reads, Math.max(...kept), Object.keys(bs.badges).length]);
    /* the badge mark: numbers only, its category's emblem and its tier; the 31 emblems are one sprite put
     * into the page once (no image request) */
    const sheets: { html: string }[] = [];
    let lastBox = '';
    const pageDoc = p.ctx['document'];
    p.ctx['document'] = {
        getElementById: () => null, body: { appendChild(c: { html: string }) { sheets.push(c); } },
        createElement: () => ({ set innerHTML(v: string) { lastBox = v; }, get firstElementChild() { return { isConnected: true, html: lastBox }; } })
    };
    const mark = d.badge(12, 3, true), locked = d.badge(40, 9, false), low = d.badge(0, 0, true);
    for (let i = 1; i <= 31; i++) d.badge(i, 1 + (i % 5), i % 2 === 0);
    p.ctx['document'] = pageDoc;
    const sheet = sheets.length === 1 ? (sheets[0] as { html: string }).html : '';
    const symbols = sheet.match(/<symbol id="lm-dc-e(\d+)"[^>]*>(.*?)<\/symbol>/g) || [];
    const bodies = symbols.map(s => s.replace(/^<symbol[^>]*>|<\/symbol>$/g, ''));
    check('P11 a badge mark shows its category emblem (day of the month, clamped) and tier, markup of numbers only; the 31 emblems are one sprite of 31 distinct drawings put into the page once, no image',
        /aria-hidden="true"/.test(mark) && /<use href="#lm-dc-e12"\/>/.test(mark) && /3★/.test(mark) && /#ffd700/.test(mark) && /width:28px/.test(mark) &&
        /<use href="#lm-dc-e31"\/>/.test(locked) && /5★/.test(locked) && /dashed/.test(locked) && /<use href="#lm-dc-e1"\/>/.test(low) && /1★/.test(low) &&
        !/[a-z]+=["'](?:https?:|data:|url\()/i.test(mark + sheet) && !/<(?:img|image|script|foreignObject)\b/i.test(sheet) &&
        sheets.length === 1 && symbols.length === 31 && symbols.every((s, i) => s.indexOf('id="lm-dc-e' + (i + 1) + '"') > 0) && new Set(bodies).size === 31 && bodies.every(b => b.length > 20) &&
        sheet.length < 10000, [mark, locked, sheets.length, symbols.length, new Set(bodies).size, sheet.length]);

    /* the profile owner: history-badges.js (built), its entry and window in a minimal DOM */
    const hbSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/stats/history-badges.js'), 'utf8');
    const o = profilePage(), dom = fakeDom(), urls: string[] = [];
    o.ctx['document'] = dom.document;
    o.ctx['location'] = { hostname: 'x' };
    o.ctx['addEventListener'] = () => undefined;
    const store = new Map<string, string>(), writes: string[] = [];
    o.ctx['localStorage'] = { getItem: (k: string) => store.has(k) ? store.get(k) : null, setItem: (k: string, v: string) => { writes.push(k); store.set(k, String(v)); }, removeItem: (k: string) => { writes.push(k); store.delete(k); } };
    const base = o.ctx['_lmLoader'] as { load(id: string, url: string): Promise<void> };
    o.ctx['_lmLoader'] = { load(id: string, url: string) { urls.push(id + ' ' + url); return base.load(id, url); } };
    o.ctx['LMLiveGame'] = undefined;
    vm.runInContext(hbSrc, o.ctx, { filename: 'history-badges.js' });
    const ver = String(o.ctx['OgVer']);
    const open = (): void => { vm.runInContext('_lmLiveTrophiesProfile()', o.ctx); };
    const text = (): string => { const t = dom.el('lm-daily-challenges-text'); return t ? t.textContent : ''; };
    open();
    await until(() => text() !== '');
    const first = dom.el('lm-daily-challenges');
    open();
    await quiet();
    check('P6 the profile stats get one Daily Challenges entry (a button replacing the Badges button and the trophy line), filled through live-game.js (its spawn loader\'s id and address)',
        dom.host.kids.length === 1 && !!first && dom.host.kids[0] === first && first.type === 'button' && /modules\.daily\.title/.test(first.kids[0] ? first.kids[0].innerHTML : '') &&
        text() === entryText(0, 0, 0, 0, 0) && urls[0] === 'liveGame https://www.legendmod.ml/LMexpress/challenges/core/live-game.js' && !o.fetches.length && !o.hooks() && !writes.length,
        [dom.host.kids.length, !!first && first.type, first && first.kids[0] ? first.kids[0].innerHTML : '', urls[0], ver, o.fetches, !!o.hooks(), text(), writes]);
    /* the window: its History tab for the current scope only; a read of a scope that is no longer current is dropped */
    o.ctx['loggedIn'] = true; o.ctx['agarioUID'] = 'u1';
    storeAwards(o, ledger);
    dom.add('lm-daily-modal');
    const wb = dom.add('lm-daily-body');
    vm.runInContext("_lmDailyOpen('history')", o.ctx);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    o.ctx['agarioUID'] = 'u9';
    await quiet();
    const staleBody = wb.innerHTML;
    vm.runInContext("_lmDailyOpen('history')", o.ctx);
    await until(() => /historyEmpty/.test(wb.innerHTML));
    const u9Body = wb.innerHTML;
    o.ctx['agarioUID'] = 'u1';
    vm.runInContext("_lmDailyOpen('history')", o.ctx);
    await until(() => /2027-06-15/.test(wb.innerHTML));
    check('P12 the window shows a read only while its scope is current: a history read for the previous account is dropped, the next open reads the current one (newest first)',
        !/2027-/.test(staleBody) && /modules\.daily\.loading/.test(staleBody) && /historyEmpty/.test(u9Body) && !/2027-/.test(u9Body) &&
        wb.innerHTML.indexOf('2027-06-15') < wb.innerHTML.indexOf('2027-03-02') && !/local/.test(wb.innerHTML) && !writes.length, [staleBody, u9Body, wb.innerHTML.slice(0, 200)]);
    /* the window is put into the page body, never into the menu (#overlays > #helloContainer), which a game
     * hides: its unlock notice opens it during a game */
    const pre = dom.el('lm-daily-modal');
    if (pre && pre.parentNode) pre.parentNode.removeChild(pre);
    const menu = dom.add('overlays'), hello = (dom.document['createElement'] as () => El)();
    hello.id = 'helloContainer'; menu.appendChild(hello);
    vm.runInContext("_lmDailyOpen('today')", o.ctx);
    const win = dom.el('lm-daily-modal');
    check('P16 the window opens in the page body, outside the menu a game hides, above the phone controls', !!win && win.parentNode === dom.body && menu.kids.length === 1 && hello.kids.length === 0 && Number(win.style['zIndex']) > 100004, [!!win, win && win.parentNode && win.parentNode.id, win && win.style['zIndex']]);
    await settle();
    /* the Today and Collection views (their HTML builders) */
    const G = o.ctx['LMLiveGame'];
    const today = {
        scope: 'agario:u1', year: 2027, date: '06-15', resetAt: Date.UTC(2027, 5, 16), awarded: [1, 3], live: null, state: '', reason: 'mode',
        day: { category: '01-15', title: 'Fix <b>ture</b>', banner: 'https://www.legendmod.ml/b.webp', trials: [1, 2, 3, 4, 5].map(s => ({ slot: s, title: 'T' + s, instructions: 'I' + s, trophies: s })) }
    };
    const sum = await (G as { daily: DailyT }).daily.summary();
    const th = vm.runInContext('_lmDcToday', o.ctx)(G, today, sum) as string;
    check('P13 Today: banner (lazy), escaped title, date and reset, 2 / 5 trials and 4 / 15 trophies, five trials with their reward, completed and next, why it does not count here',
        /<img src="https:\/\/www\.legendmod\.ml\/b\.webp"[^>]*loading="lazy"/.test(th) && th.indexOf('Fix &lt;b&gt;ture&lt;/b&gt;') >= 0 && th.indexOf('<b>ture') < 0 &&
        th.indexOf(inHtml('modules.daily.entryToday', { done: 2, trophies: 4, max: 15 })) >= 0 && /modules\.live\.not\.mode/.test(th) &&
        [1, 2, 3, 4, 5].every(s => th.indexOf('<b>T' + s + '</b>') >= 0) && (th.match(/modules\.daily\.completed/g) || []).length === 2 &&
        (th.match(/lm-dc-chip lm-dc-next">modules\.daily\.next/g) || []).length === 1 && th.indexOf('<b>T2</b>') < th.indexOf('lm-dc-next">modules.daily.next') &&
        /data-lm-detail="15\|2"/.test(th) && /id="lm-dc-reset"/.test(th), th.slice(0, 400));
    /* #234: the category's summary right below the title (after the banner card), before the progress row and the
     * trials, as escaped text; a day without one (or an empty one) shows no paragraph and keeps everything else */
    const withSum = vm.runInContext('_lmDcToday', o.ctx)(G, Object.assign({}, today, { day: Object.assign({}, today.day, { summary: 'Grow <b>all</b> & "win"' }) }), sum) as string;
    const emptySum = vm.runInContext('_lmDcToday', o.ctx)(G, Object.assign({}, today, { day: Object.assign({}, today.day, { summary: '' }) }), sum) as string;
    const noReset = (h: string): string => h.replace(/id="lm-dc-reset">[^<]*</, 'id="lm-dc-reset"><');
    const sumAt = withSum.indexOf('<p class="lm-dc-sum">Grow &lt;b&gt;all&lt;/b&gt; &amp; &quot;win&quot;</p>');
    check('P13c #234 Today: the summary sits between the title card and the progress row, escaped; none without a summary; the five trials and their Details stay',
        sumAt > withSum.indexOf('lm-dc-h">') && sumAt < withSum.indexOf('lm-dc-meta') && withSum.indexOf('<b>all') < 0 && (withSum.match(/class="lm-dc-sum"/g) || []).length === 1 &&
        !/lm-dc-sum/.test(th) && !/lm-dc-sum/.test(emptySum) && [withSum, th].every(h => (h.match(/data-lm-detail="15\|/g) || []).length === 6 && (h.match(/data-lm-slot="/g) || []).length === 5) &&
        noReset(withSum.replace(/<p class="lm-dc-sum">[^<]*<\/p>/, '')) === noReset(th), withSum.slice(0, 700));
    /* #224 review P2: the states of a tracked day. A fault (or another writer, storage, an incompatible
     * runtime) holds the day: no trial is 'next' and the reason shows; a completion the ledger has not
     * committed yet is 'saving', never 'completed'; a failed save says so; a day that counts says live */
    const liveDay = (state: string, done: number[]): object => Object.assign({}, today, { awarded: [1], reason: '', state, live: [1, 2, 3, 4, 5].map(sl => ({ slot: sl, completed: done.indexOf(sl) >= 0, disabled: '', progress: [{ label: 'L' + sl, current: 1, target: 9, done: false }] })) });
    const hb = (d: object): string => vm.runInContext('_lmDcToday', o.ctx)(G, d, sum) as string;
    const faulted = hb(liveDay('faulted', [1])), saving = hb(liveDay('tracking', [1, 2])), unsaved = hb(liveDay('saveFailed', [1])), counting = hb(liveDay('tracking', [1]));
    check('P17 Today\'s states: faulted holds every unfinished trial (no next, the fault named); a completion not committed is saving, not completed; a failed save is named; a counted day says live',
        !/lm-dc-next/.test(faulted) && (faulted.match(/modules\.daily\.held/g) || []).length === 4 && /modules\.daily\.faulted/.test(faulted) &&
        (saving.match(/modules\.daily\.completed/g) || []).length === 1 && (saving.match(/modules\.daily\.saving/g) || []).length === 1 && saving.indexOf('lm-dc-next">modules.daily.next') > saving.indexOf('<b>T3</b>') &&
        /modules\.live\.saveFailed/.test(unsaved) && /lm-dc-next/.test(unsaved) && /modules\.daily\.liveNow/.test(counting) && !/modules\.daily\.liveNow/.test(faulted),
        [faulted.slice(0, 300), saving.slice(0, 300)]);
    /* #251 DC-251-R01: no day runs (no live view) while a state holds today (its package or ledger failed, another tab or
     * writer, a corrupt record, an unsupported or incompatible day): the model and the HTML offer no next trial, every
     * unfinished one is held, the committed award stays done and the reason is named. A gameplay notice (mode) or no
     * reason keeps the normal pre-play next; a recovered day (tracking) offers next again */
    const model = (d: object): string => (vm.runInContext('_lmDcTodayModel', o.ctx)(d) as { kind: string }[]).map(m => m.kind).join();
    const noGroup = (why: string): object => Object.assign({}, today, { awarded: [1], live: null, state: '', reason: why });
    const heldWhy = ['loadFailed', 'faulted', 'storage', 'corrupt', 'otherTab', 'conflict', 'unavailable', 'incompatible', 'unsupported'];
    const heldBad = heldWhy.filter(w => {
        const h = hb(noGroup(w));
        return model(noGroup(w)) !== 'done,held,held,held,held' || /lm-dc-next/.test(h) || (h.match(/modules\.daily\.held/g) || []).length !== 4 ||
            (h.match(/modules\.daily\.completed/g) || []).length !== 1 || !/lm-dc-note lm-dc-warn/.test(h) || /modules\.daily\.playToSee/.test(h);
    });
    const plain = hb(noGroup('')), moded = hb(noGroup('mode')), recovered = hb(liveDay('tracking', []));
    check('DC-251-R01 (#251) no day runs while a state holds today (' + heldWhy.join(', ') + '): the model and Today offer no next trial, the four unfinished are held, the committed award stays done, the reason is named; no reason or a gameplay notice (mode) keeps next; a recovered day offers next again',
        !heldBad.length && model(noGroup('')) === 'done,next,pending,pending,pending' && /lm-dc-next/.test(plain) && /modules\.daily\.playToSee/.test(plain) &&
        model(noGroup('mode')) === 'done,next,pending,pending,pending' && /modules\.live\.not\.mode/.test(moded) && /lm-dc-next/.test(moded) &&
        model(liveDay('tracking', [])) === 'done,next,pending,pending,pending' && /lm-dc-next/.test(recovered) && /modules\.daily\.liveNow/.test(recovered),
        { heldBad, plain: model(noGroup('')), moded: model(noGroup('mode')), recovered: model(liveDay('tracking', [])) });
    /* Today's counters while this page tracks the day: the rows as the HUD shows them, a time row
     * (Day 6's unit ms) as a time, never the raw milliseconds (#223 HUD time) */
    if (vm.runInContext('typeof DailyTrophiesBrowser', o.ctx) === 'undefined') run(o.ctx, 'LMexpress/challenges/sdk/src/platform/browser/trophy-browser.js');
    const tracked = Object.assign({}, today, { awarded: [], reason: '', state: 'tracking', live: [
        { slot: 1, completed: false, disabled: '', progress: [{ label: 'Qualified clan play', current: 125400, target: 1800000, done: false, unit: 'ms' }] },
        { slot: 2, completed: false, disabled: '', progress: [{ label: 'Three-minute growth hold', current: 0, target: 1, done: false, unit: 'count' }] }] });
    const tt = vm.runInContext('_lmDcToday', o.ctx)(G, tracked, sum) as string;
    check('P13b Today\'s counters show a time objective as a time (2:05 / 30:00), a count as a number, never the raw milliseconds',
        tt.indexOf('Qualified clan play: 2:05 / 30:00') >= 0 && tt.indexOf('Three-minute growth hold: 0 / 1') >= 0 && !/1800000|125400/.test(tt), tt.slice(0, 600));
    const colOf = (s: object): string => vm.runInContext('_lmDcCollection', o.ctx)(G, s) as string;
    const view = vm.runInContext('_lmDcView', o.ctx) as { day: number; show: string; tier: number; period: string; page: number };
    const col = colOf(sum);
    const tiles = (h: string): number => (h.match(/class="lm-dc-tile[ "]/g) || []).length;
    check('P14 Collection: earned of 155, the trials completed, the day, state, tier and period filters, the 155 badges 20 a page (page 1 of 8), each a link to its challenge page',
        col.indexOf(inHtml('modules.daily.earnedOf', { n: 4, max: 155 })) >= 0 && ['day', 'show', 'tier', 'period'].every(f => col.indexOf('data-lm-filter="' + f + '"') >= 0) &&
        tiles(col) === 20 && (col.match(/lm-dc-badge/g) || []).length === 20 && col.indexOf(inHtml('modules.daily.page', { n: 1, max: 8 })) >= 0 && /data-lm-page="prev" disabled/.test(col) &&
        /data-lm-detail="1\|1"/.test(col) && (col.match(/data-lm-title="/g) || []).length === 20, col.slice(0, 300));
    view.page = 7;
    const last = colOf(sum);
    view.page = 0; view.tier = 3;
    const third = colOf(sum);
    view.tier = 0; view.show = 'earned'; view.period = 'year';
    const year = colOf(sum);
    view.show = 'all'; view.period = 'all';
    check('P14b Collection pages and filters: the last page holds 15 badges (no next), tier 3 keeps the 31 third-tier badges (2 pages), earned this year keeps only this year\'s badges',
        tiles(last) === 15 && /data-lm-page="next" disabled/.test(last) && last.indexOf(inHtml('modules.daily.showing', { from: 141, to: 155, n: 155 })) >= 0 &&
        tiles(third) === 20 && third.indexOf(inHtml('modules.daily.page', { n: 1, max: 2 })) >= 0 && !/data-lm-detail="\d+\|[1245]"/.test(third) &&
        tiles(year) === 3 && year.indexOf(inHtml('modules.daily.earnedOf', { n: 3, max: 155 })) >= 0, [tiles(last), tiles(third), tiles(year)]);
    /* #224 review P3: a history longer than the pages read is never shown as exact */
    const capSum = Object.assign({}, sum, { capped: true, readMax: 10000, oldest: '2016-06-01' });
    const capCol = colOf(capSum), capStats = vm.runInContext('_lmDcStats', o.ctx)(capSum) as string;
    check('P18 a capped history: the collection names the cover (newest 10,000 awards, back to its oldest date) and its counts are lower bounds (+); the totals too',
        capCol.indexOf(inHtml('modules.daily.cappedNote', { n: 10000, date: '2016-06-01' })) >= 0 && capCol.indexOf(inHtml('modules.daily.earnedOf', { n: '4+', max: 155 })) >= 0 &&
        /modules\.daily\.earnedTimes \{&quot;n&quot;:&quot;1\+&quot;\}/.test(capCol) && capStats.indexOf(inHtml('modules.daily.statSubAll', { n: '4+', max: 155 })) >= 0, [capCol.slice(0, 400), capStats.slice(0, 300)]);
    /* a challenge's page: banner, its own package page, the five trials and rules, when and how often each was earned */
    const descr = { category: '01-15', title: 'Fixture', banner: 'https://www.legendmod.ml/b.webp', page: 'https://www.legendmod.ml/LMexpress/challenges/days/01-15/r2/banner/index.html', introduction: 'Intro <i>', revision: 2,
        trials: [1, 2, 3, 4, 5].map(s => ({ slot: s, title: 'T' + s, instructions: 'I' + s, trophies: s })) };
    const detSum = Object.assign({}, sum, { badges: { '15|1': { n: 3, year: 2, month: 1, dates: ['2027-06-15', '2027-05-15', '2026-12-15'], first: '2026-12-15', revisions: [1, 2] } } });
    const det = vm.runInContext('_lmDcDetailHtml', o.ctx)(G, 15, 1, detSum, descr) as string, noDesc = vm.runInContext('_lmDcDetailHtml', o.ctx)(G, 15, 0, detSum, null) as string;
    check('P19 a challenge\'s page: back, banner, the package\'s challenge page as a link, the escaped introduction, the five trials with rules and trophies, the selected trial, first and last date and counts, an older revision named; without a description it says so',
        /data-lm-back="1"/.test(det) && /<img src="https:\/\/www\.legendmod\.ml\/b\.webp"/.test(det) && /<a class="lm-dc-link" href="https:\/\/www\.legendmod\.ml\/LMexpress\/challenges\/days\/01-15\/r2\/banner\/index\.html" target="_blank" rel="noopener noreferrer">/.test(det) &&
        det.indexOf('Intro &lt;i&gt;') >= 0 && [1, 2, 3, 4, 5].every(k => det.indexOf('<b>T' + k + '</b>') >= 0 && det.indexOf('>I' + k + '<') >= 0) && (det.match(/id="lm-dc-sel"/g) || []).length === 1 &&
        det.indexOf(inHtml('modules.daily.firstLast', { first: '2026-12-15', last: '2027-06-15' })) >= 0 && det.indexOf(inHtml('modules.daily.periodCounts', { y: 2, m: 1 })) >= 0 && /modules\.daily\.revNote/.test(det) &&
        det.indexOf(inHtml('modules.daily.trialsDone', { n: 1 })) >= 0 && /modules\.daily\.notPublished/.test(noDesc) && !/lm-dc-sel/.test(noDesc) && !/<a /.test(noDesc), det.slice(0, 500));
    const detSumHtml = vm.runInContext('_lmDcDetailHtml', o.ctx)(G, 15, 1, detSum, Object.assign({}, descr, { summary: 'Theme <i>' })) as string;
    check('P19b #234 a challenge\'s page: the summary below the title, escaped, and the full technical introduction kept below it; none without a summary',
        detSumHtml.indexOf('<p class="lm-dc-sum">Theme &lt;i&gt;</p>') > detSumHtml.indexOf('lm-dc-h">') && detSumHtml.indexOf('lm-dc-sum') < detSumHtml.indexOf('Intro &lt;i&gt;') &&
        !/lm-dc-sum/.test(det) && !/lm-dc-sum/.test(noDesc), detSumHtml.slice(0, 600));
    /* #238 DC-R05: the page of today's tracked category shows each unfinished trial's live counters (as Today writes them)
     * and keeps them current from the same change notice; another day's page, or another scope, stays historical */
    const lvObj = { scope: 'agario:u1', year: 2027, date: '06-15', state: 'tracking', joined: false,
        slots: [1, 2, 3, 4, 5].map(sl => ({ slot: sl, completed: sl === 1, disabled: '', progress: [{ label: 'L' + sl, current: sl, target: 9, done: false, unit: 'count' }] })) };
    let lvScope = 'agario:u1';
    const Gs = { daily: Object.assign({}, (G as { daily: object }).daily, { live: () => lvObj, scope: () => lvScope, epoch: () => 7 }) };
    const liveOf = vm.runInContext('_lmDcDetailLive', o.ctx) as (g: unknown, d: number) => unknown;
    const detLive = vm.runInContext('_lmDcDetailHtml', o.ctx)(Gs, 15, 2, detSum, descr, liveOf(Gs, 15)) as string;
    const ctrOf = (h: string, sl: number): string => { const m = new RegExp('data-lm-live="' + sl + '">(.*?)</div>').exec(h); return m ? m[1] as string : '-'; };
    const lookups = [liveOf(Gs, 15) === lvObj, liveOf(Gs, 14) === null];
    lvScope = 'agario:u2'; lookups.push(liveOf(Gs, 15) === null); lvScope = 'agario:u1';
    /* the in-place update (the 500 ms notice / 15 s clock of the open page): the counters of the shown page change, nothing else */
    const slots: Record<string, { innerHTML: string }> = {};
    for (let sl = 1; sl <= 5; sl++) slots['[data-lm-live="' + sl + '"]'] = { innerHTML: ctrOf(detLive, sl) };
    const wbq = wb as unknown as { querySelector(s: string): unknown };
    const oldQ = wbq.querySelector;
    wbq.querySelector = (s: string) => slots[s] || null;
    if (!dom.el('lm-daily-modal')) dom.add('lm-daily-modal');
    o.ctx['LMLiveGame'] = Gs;
    vm.runInContext("_lmDcView.detail = { day: 15, slot: 2, from: 'today' }; _lmDcView.painting = 0; _lmDcView.detailLive = { scope: 'agario:u1', day: 15, on: true, sig: '', epoch: 7, resetAt: Date.UTC(2027, 5, 16) };", o.ctx);
    (lvObj.slots[1] as { progress: { current: number }[] }).progress[0]!.current = 4;
    vm.runInContext('_lmDcDetailTicked(_lmDcView, LMLiveGame)', o.ctx);
    const patched = [1, 2, 3].map(sl => (slots['[data-lm-live="' + sl + '"]'] as { innerHTML: string }).innerHTML);
    /* a changed counter is written in place (no new paint); an award committed here (epoch), another account, the next
     * UTC day or a start or stop of tracking reads the page again (a new paint generation) */
    const genOf = (): number => vm.runInContext('_lmDcGen', o.ctx) as number;
    const repaints = (js: string): boolean => {
        vm.runInContext("_lmDcView.detailLive = { scope: 'agario:u1', day: 15, on: true, sig: 'x', epoch: 7, resetAt: Date.now() + 60000 }; _lmDcView.painting = 0;" + js, o.ctx);
        const g = genOf();
        vm.runInContext('_lmDcDetailTicked(_lmDcView, LMLiveGame)', o.ctx);
        return genOf() !== g;
    };
    const repaint = [repaints(''), repaints('_lmDcView.detailLive.epoch = 6;'), repaints("_lmDcView.detailLive.scope = 'agario:u2';"), repaints('_lmDcView.detailLive.resetAt = 0;'), repaints('_lmDcView.detailLive.on = false;')];
    vm.runInContext('_lmDcView.detail = null; _lmDcView.detailLive = null;', o.ctx);
    wbq.querySelector = oldQ;
    o.ctx['LMLiveGame'] = G;
    check('DC-R05 (#238) the page of today\'s tracked category shows the live counters of each unfinished trial (none for a completed one) and changes them in place; an award, another account, the next UTC day or a start or stop of tracking reads the page again; another day, another scope and a historical page show none',
        lookups.every(Boolean) && ctrOf(detLive, 1) === '' && ctrOf(detLive, 2) === '<span>L2: 2 / 9</span>' && ctrOf(detLive, 5) === '<span>L5: 5 / 9</span>' &&
        !/data-lm-live/.test(det) && patched.join('|') === '|<span>L2: 4 / 9</span>|<span>L3: 3 / 9</span>' && repaint.join() === 'false,true,true,true,true', [lookups, detLive.slice(0, 300), patched, repaint]);
    /* #238 DC-V01: a tracked day whose running life is a joined one says that whole-life trials count from the next spawn */
    const joinedHtml = hb(Object.assign({}, liveDay('tracking', [1]), { joined: true })), joinedFault = hb(Object.assign({}, liveDay('faulted', [1]), { joined: true }));
    check('DC-V01 (#238) Today: a joined running life says whole-life trials count from the next spawn; a confirmed life, or a held day, says nothing of it',
        /modules\.daily\.joinedLife/.test(joinedHtml) && !/modules\.daily\.joinedLife/.test(counting) && !/modules\.daily\.joinedLife/.test(joinedFault), [joinedHtml.slice(0, 400)]);
    /* the month calendar: the days of this UTC month (June: 30), Monday first, today marked, this month's trials per day */
    const calSum = Object.assign({}, sum, { monthDays: { '02': [1, 2, 3, 4, 5], '15': [1, 3] } });
    const cal = vm.runInContext('_lmDcMonth', o.ctx)(G, calSum) as string;
    const dayBtn = (d: number): string => { const m = new RegExp('<button type="button" class="lm-dc-day[^"]*" data-lm-detail="' + d + '\\|0"[^>]*>.*?</button>').exec(cal); return m ? m[0] : ''; };
    check('P20 the month calendar: 30 days of June 2027 after 1 leading blank (the 1st is a Tuesday), today (15) marked, later days quiet, the completed trials as dots, every day a link to its challenge',
        (cal.match(/class="lm-dc-day[ "]/g) || []).length === 30 && !dayBtn(31) && /aria-current="date"/.test(dayBtn(15)) && /lm-dc-is-today/.test(dayBtn(15)) && /lm-dc-is-future/.test(dayBtn(16)) && !/lm-dc-is-future/.test(dayBtn(14)) &&
        (dayBtn(2).match(/lm-dc-pip on/g) || []).length === 5 && (dayBtn(15).match(/lm-dc-pip on/g) || []).length === 2 && (dayBtn(3).match(/lm-dc-pip on/g) || []).length === 0 &&
        /lm-dc-on/.test(dayBtn(2)) && !/lm-dc-on/.test(dayBtn(3)) && (cal.match(/<span aria-hidden="true"><\/span>/g) || []).length === 1 && cal.indexOf(inHtml('modules.daily.calSummary', { days: 2, full: 1 })) >= 0, cal.slice(0, 600));
    /* #251 MED-DC-DAY-SNAPSHOT / MED-DC-LEDGER-EPOCH (review intake 7721603973): Today's two reads are one snapshot. An
     * award of another tab between the reads (the day's trials [1] but the totals' [1, 3]) or a read of another UTC day
     * is read once more, the totals fresh from the ledger; a difference that stays is shown after that one re-read (no
     * loop); the view keeps the older of the reads' start epochs */
    {
        const calls = { today: 0, fresh: 0, cached: 0 };
        let todays: object[] = [], sums: object[] = [];
        const nextOf = (list: object[]): object => (list.length > 1 ? list.shift() as object : list[0] as object);
        const Gv = { reason: () => 'mode', daily: Object.assign({}, (G as { daily: object }).daily, {
            scope: () => 'agario:u1', epoch: () => 5, live: () => null,
            today: () => { calls.today++; return Promise.resolve(nextOf(todays)); },
            summary: (fresh?: boolean) => { if (fresh) calls.fresh++; else calls.cached++; return Promise.resolve(nextOf(sums)); }
        }) };
        const tday = (o: object): object => Object.assign({}, today, { reason: '', epoch: 5 }, o);
        const sday = (o: object): object => Object.assign({}, sum, { todaySlots: [1, 3], epoch: 5 }, o);
        if (!dom.el('lm-daily-modal')) dom.add('lm-daily-modal');
        o.ctx['LMLiveGame'] = Gv;
        const paint = async (t: object[], s: object[]): Promise<{ calls: string; shown: unknown; epoch: unknown }> => {
            calls.today = calls.fresh = calls.cached = 0; todays = t; sums = s;
            vm.runInContext("_lmDcView.tab = 'today'; _lmDcView.detail = null; _lmDcView.today = null; _lmDcView.painting = 0; _lmDcPaint(++_lmDcGen)", o.ctx);
            for (let i = 0; i < 8; i++) await settle();
            const v = vm.runInContext('_lmDcView', o.ctx) as { today: { awarded: number[]; date: string } | null; shownEpoch: number };
            return { calls: calls.today + '/' + calls.cached + '/' + calls.fresh, shown: v.today ? v.today.date + ':' + v.today.awarded.join('') : null, epoch: v.shownEpoch };
        };
        const join = await paint([tday({ awarded: [1] }), tday({ awarded: [1, 3] })], [sday({})]);
        const dayChange = await paint([tday({ date: '06-16', awarded: [] }), tday({ awarded: [1, 3] })], [sday({})]);
        const stays = await paint([tday({ awarded: [1] })], [sday({})]);
        const epochs = await paint([tday({ awarded: [1, 3], epoch: 4 })], [sday({ epoch: 5 })]);
        /* #251 DC-251-R10 (review 7730802975): the first pair differs on the same day (an award of another tab), and the
         * second read crosses UTC midnight (the day 06-16, the totals still 06-15) or a UTC year (2028 against 2027):
         * after its bounded re-read such a pair is never painted as one view (neutral loading, no totals), and the view is
         * not current, so the existing 15 s clock reads it again; that later coherent read paints */
        const bodyOf = (): string => String((vm.runInContext("document.getElementById('lm-daily-body')", o.ctx) as { innerHTML: string }).innerHTML);
        const shownEpoch = (): unknown => vm.runInContext('_lmDcView.shownEpoch', o.ctx);
        const mixed = await paint([tday({ awarded: [1] }), tday({ date: '06-16', awarded: [], resetAt: Date.UTC(2027, 5, 17) })], [sday({})]);
        const mixedBody = bodyOf(), mixedEpoch = shownEpoch();
        const ticks: boolean[] = [];
        const tickRepaints = (): boolean => {
            const g = vm.runInContext('_lmDcGen', o.ctx) as number;
            vm.runInContext('_lmDcView.painting = 0; _lmDcTicked()', o.ctx);
            return vm.runInContext('_lmDcGen', o.ctx) !== g;
        };
        ticks.push(tickRepaints());
        todays = [tday({ date: '06-16', awarded: [], resetAt: Date.UTC(2027, 5, 17) })]; sums = [sday({ date: '06-16', todaySlots: [] })];
        calls.today = calls.fresh = calls.cached = 0;
        for (let i = 0; i < 8; i++) await settle();
        const after = vm.runInContext('_lmDcView', o.ctx) as { today: { date: string } | null; shownEpoch: number };
        const healed = after.today ? after.today.date : null, healedBody = bodyOf(), healedEpoch = after.shownEpoch;
        const yearMix = await paint([tday({ awarded: [1] }), tday({ year: 2028, date: '01-01', awarded: [] })], [sday({})]);
        const yearBody = bodyOf();
        o.ctx['LMLiveGame'] = G;
        check('DC-251-R10 (#251) Today: a same-day difference and then a read across UTC midnight (06-16 against totals of 06-15) or a UTC year is never painted as one view after its bounded re-read (2 reads each), the window says loading and the view is not current; the existing 15 s clock reads it again and that coherent 06-16 read paints',
            mixed.calls === '2/1/1' && !/lm-dc-stat/.test(mixedBody) && /role="status"/.test(mixedBody) && mixedEpoch === -1 && ticks[0] === true &&
            healed === '06-16' && healedEpoch === 5 && !/role="status"/.test(healedBody) && yearMix.calls === '2/1/1' && !/lm-dc-stat/.test(yearBody) && /role="status"/.test(yearBody),
            [mixed, mixedBody.slice(0, 200), mixedEpoch, ticks, healed, healedEpoch, healedBody.slice(0, 120), yearMix, yearBody.slice(0, 120)]);
        check('MED-DC-DAY-SNAPSHOT / MED-DC-LEDGER-EPOCH (#251) Today\'s reads are one snapshot: trials [1] against totals [1, 3] (an award of another tab between the reads) and a read of another UTC day are read once more with fresh totals and shown consistent; a difference that stays is shown after that one re-read (no loop); the view keeps the older start epoch (4, not 5)',
            join.calls === '2/1/1' && join.shown === '06-15:13' && dayChange.calls === '2/1/1' && dayChange.shown === '06-15:13' && stays.calls === '2/1/1' && stays.shown === '06-15:1' &&
            epochs.calls === '1/1/0' && epochs.epoch === 4, [join, dayChange, stays, epochs]);
    }
    o.ctx['LMLiveGame'] = undefined; o.ctx['_lmLoader'] = undefined;
    vm.runInContext('_lmBadgesReset()', o.ctx);
    open();
    await settle();
    check('P7 without the loader the entry says not available; a logout (_lmBadgesReset) removed the previous entry and window first',
        text() === 'modules.live.profileOff' && dom.host.kids.length === 1 && dom.host.kids[0] !== first && !dom.el('lm-daily-modal'), [text(), dom.host.kids.length]);
}

/* ---- the unlock notice (#223 B6): only after the commit, coalesced, never twice, never for another scope ---- */
async function noticeTests(): Promise<void> {
    const success = (p: Page): string[] => p.toasts.filter(t => /^success:/.test(t));
    const day = async (p: Page): Promise<FakeCell> => {
        p.ctx['lmT'] = vars;
        const a = own(p, 11, 50);
        p.conn.play = true; p.conn._lmLife = 1;
        p.game().spawn(p.conn);
        await until(() => !!p.hooks());
        await quiet();
        return a;
    };
    const foods = (p: Page, a: FakeCell, n: number, from: number): void => { p.packet(h => { for (let i = 0; i < n; i++) h.eat(p.conn, 11, a, from + i, { id: from + i, targetSize: 10, size: 10, isFood: true }); }); };
    /* an API 3 day: slot 1 (3 food) and slot 2 (1 s in the top 3) complete while the ledger refuses writes; the
     * retry commits both awards in one write: one toast lists them (and none came before the commit) */
    const g = page([{ date: '06-15', revision: 1 }], 'none', ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']);
    const ga = await day(g);
    /* the notice's toastr options (its container and pass-through) */
    const noticeOpts: Record<string, unknown>[] = [], tsr = g.ctx['toastr'] as { success(m: string, t?: string, o?: Record<string, unknown>): unknown };
    const success0 = tsr.success;
    tsr.success = (m, t2, o2) => { noticeOpts.push(o2 || {}); return success0(m, t2, o2); };
    const liveSrc = fs.readFileSync(path.join(root, 'LMexpress/challenges/core/live-game.ts'), 'utf8');
    await until(() => g.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    g.idb.state.fail = true;
    foods(g, ga, 3, 800);
    const board = (): void => { g.conn.leaderboard = new Array(10).fill({}); g.conn.playerPosition = 2; const h = g.hooks(); if (h) h.board(g.conn); };
    let top = 0;
    for (let i = 0; i < 80 && top < 1000; i++) {
        board();
        g.packet();
        await settle();
        const v = await daily(g).today();
        const s2 = v.live ? v.live.find(x => x.slot === 2) : undefined;
        top = s2 && s2.progress[0] ? s2.progress[0].current : 0;
    }
    await quiet();
    const beforeBoth = success(g).length + (g.idb.data.get('awards') || new Map()).size;
    g.idb.state.fail = false;
    await until(() => success(g).length > 0);
    await quiet();
    const t = success(g);
    const awards = [...(g.idb.data.get('awards') || new Map()).keys()];
    check('N1 two trials finished while the ledger refused writes: nothing announced before the commit; the retry commits both and one toast (Notification centre achievements) lists both badges with their names and emblems (no tier mark text, which the Notification centre would keep), the day and +3 trophies',
        beforeBoth === 0 && (t[0]!.match(/<use href="#lm-dc-e15"\/>/g) || []).length === 2 && t[0]!.indexOf('\u2605') < 0 && top >= 1000 && t.length === 1 && / \[achievements\]$/.test(t[0]!) && t[0]!.indexOf(inToast('modules.daily.unlockedMany', { count: 2 })) >= 0 && t[0]!.indexOf(inToast('modules.daily.plus', { n: 3 })) >= 0 &&
        /T1/.test(t[0]!) && /T2/.test(t[0]!) && /Fixture/.test(t[0]!) && t[0]!.indexOf(inToast('modules.daily.day', { d: 15 })) >= 0 && awards.join() === 'local|2027|06-15|1,local|2027|06-15|2', [top, beforeBoth, t, awards]);
    /* on a phone the notice comes during a game where the left thumb steers: LMmobile.js lets taps through it while
     * playing (as its chat popups) and keeps the tap that opens the window in the menu */
    const mobileCss = fs.readFileSync(path.join(root, 'LMmobile/LMmobile.ts'), 'utf8');
    check('N1b the notice has its own container at the top centre (never the bottom-left column where a phone\'s left thumb steers); while a game is played the pointer passes through it; no phone rule of the old place is left',
        (t[0]!.match(/class="lm-live-unlock /g) || []).length === 2 && mobileCss.indexOf('lm-live-unlock') < 0 && noticeOpts.length === 1 && noticeOpts[0]!['containerId'] === 'lm-dc-toasts' &&
        / lm-dc-passive$/.test(String(noticeOpts[0]!['positionClass'])) && noticeOpts[0]!['tapToDismiss'] === false && noticeOpts[0]!['closeButton'] === false &&
        liveSrc.indexOf("'#lm-dc-toasts.lm-dc-passive,#lm-dc-toasts.lm-dc-passive *{pointer-events:none!important}'") >= 0 && /#lm-dc-toasts\{position:fixed;[^}]*top:54px;left:50%/.test(liveSrc), [t[0]!.slice(0, 200), noticeOpts]);
    await g.game().stop();
    /* API 2: slot 1 announced once; more evidence, stopping, reactivating (reopen) and a reload on the same
     * ledger never announce it again */
    const p = page([{ date: '06-15', revision: 1 }], 'none');
    const a = await day(p);
    foods(p, a, 10, 900);
    await until(() => success(p).length > 0);
    foods(p, a, 3, 970);
    await quiet();
    await p.game().stop();
    p.conn._lmLife = 2;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks());
    foods(p, a, 2, 990);
    await quiet();
    const q = page([{ date: '06-15', revision: 1 }], 'none');
    q.ctx['indexedDB'] = p.idb;
    const qa = await day(q);
    foods(q, qa, 12, 1000);
    await quiet();
    await q.game().stop();
    check('N2 no second announcement: further evidence, stopping, reactivating (reopen) and a reload on the same ledger announce nothing; the ledger keeps the one award',
        success(p).length === 1 && success(q).length === 0 && [...(p.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-15|1', [success(p).length, success(q)]);
    await p.game().stop();
    /* a failed write: no toast; the retry that commits announces once */
    const w = page([{ date: '06-15', revision: 1 }], 'none');
    const wa = await day(w);
    let wRefresh = 0, wLegacy = 0;
    w.ctx['_lmDailyRefresh'] = () => { wRefresh++; };
    /* #259 LL-R39: the Legend Legacy sync hears of the commit (its ledger(): a timer there) */
    w.ctx['LMLegendLegacy'] = { ledger: () => { wLegacy++; } };
    const wEpoch = daily(w).epoch();
    w.idb.state.fail = true;
    foods(w, wa, 10, 1100);
    await quiet();
    const whileFailing = success(w).length, storedWhileFailing = (w.idb.data.get('awards') || new Map()).size, refreshWhileFailing = wRefresh, legacyWhileFailing = wLegacy;
    /* the commit comes while the main player is dead and a multibox unit plays on (lmMbLiving 1): still a game */
    const wOpts: Record<string, unknown>[] = [], wTsr = w.ctx['toastr'] as { success(m: string, t?: string, o?: Record<string, unknown>): unknown };
    const wSuccess0 = wTsr.success;
    wTsr.success = (m, t2, o2) => { wOpts.push(o2 || {}); return wSuccess0(m, t2, o2); };
    w.conn.play = false;
    w.ctx['lmMbLiving'] = () => 1;
    /* the notices' container (its pass-through class) */
    const wBox = new Set<string>(), wDoc = w.ctx['document'] as { getElementById(id: string): unknown };
    const wGet = wDoc.getElementById;
    wDoc.getElementById = (id: string) => id === 'lm-dc-toasts' ? { classList: { toggle: (c: string, on: boolean) => { if (on) wBox.add(c); else wBox.delete(c); } } } : wGet(id);
    w.idb.state.fail = false;
    await until(() => success(w).length > 0);
    await quiet();
    check('N1c the main player dead and a multibox unit playing on (lmMbLiving): the notice lets the pointer through and is not tapped away, as while the main player plays',
        wOpts.length === 1 && / lm-dc-passive$/.test(String(wOpts[0]!['positionClass'])) && wOpts[0]!['tapToDismiss'] === false && wBox.has('lm-dc-passive'), [wOpts, [...wBox]]);
    w.ctx['lmMbLiving'] = undefined;
    /* the game ends while the notice is up (the menu comes): clickable; Play hides the menu again: taps go to the game */
    w.emit('menuVisibility', { visible: true });
    const wMenu = wBox.has('lm-dc-passive');
    w.emit('menuVisibility', { visible: false });
    check('N1d a notice still up when the menu comes back is clickable there, and lets the pointer through again once Play hides the menu (a notice shown in the menu at a death stayed over the next game)',
        !wMenu && wBox.has('lm-dc-passive'), [wMenu, [...wBox]]);
    wDoc.getElementById = wGet;
    check('N3 a failed write announces nothing (no award stored); the retry that commits announces the badge once',
        whileFailing === 0 && storedWhileFailing === 0 && success(w).length === 1 && success(w)[0]!.indexOf(inToast('modules.daily.unlocked', { name: 'T1' })) >= 0 &&
        success(w)[0]!.indexOf('modules.daily.plusOne') >= 0 && (w.idb.data.get('awards') || new Map()).size === 1, [whileFailing, storedWhileFailing, success(w)]);
    check('N3b #224 review P2: the commit (not the failed write) moves the ledger epoch and refreshes the profile views once; #259 LL-R39: it tells the Legend Legacy sync once (ledger())',
        refreshWhileFailing === 0 && wRefresh === 1 && legacyWhileFailing === 0 && wLegacy === 1 && daily(w).epoch() === wEpoch + 1, [refreshWhileFailing, wRefresh, legacyWhileFailing, wLegacy, wEpoch, daily(w).epoch()]);
    await w.game().stop();
    /* the account changes while the award is being written: it is kept in the ledger of its scope, not announced */
    const s = page([{ date: '06-15', revision: 1 }], 'none');
    const sa = await day(s);
    let sRefresh = 0;
    s.ctx['_lmDailyRefresh'] = () => { sRefresh++; };
    s.ctx['toastr'] = undefined;
    foods(s, sa, 10, 1200);
    s.ctx['loggedIn'] = true; s.ctx['agarioUID'] = 'other';
    await quiet();
    await s.game().stop();
    check('N4 an award committed after the account changed is kept in its own scope\'s ledger and not announced to the next account',
        success(s).length === 0 && [...(s.idb.data.get('awards') || new Map()).keys()].join() === 'local|2027|06-15|1', [success(s), [...(s.idb.data.get('awards') || new Map()).keys()]]);
    check('N4b #224 review P2: with no notice at all (no toastr, another scope) the committed award still refreshes the profile views (once)', sRefresh === 1, sRefresh);
}

function sourceTests(): void {
    const wu = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/agar-world-updates.ts'), 'utf8');
    const run0 = wu.indexOf('_lmUpdateCellsRun(view: LmWuBuffer');
    const order = ['_lmLv.begin(this)', 'this._lmWuOwnIds();', 'this._lmWuEats(view', 'this._lmOwnDeathCheck();', '_lmLv.commit(this)'].map(s => wu.indexOf(s, run0));
    check('S1 the transaction: begin before the own ids, commit after the death check', order.every((v, i) => v > 0 && (!i || v > order[i - 1]!)), order);
    const eats = wu.indexOf('_lmWuEats(view: LmWuBuffer'), eatHook = wu.indexOf('_lmLv.eat(this, eaterRawID, eaterID, victimRawID, victimID)', eats), eatCall = wu.indexOf('this._lmWuEat(eaterRawID', eats);
    check('S2 each eat is staged before _lmWuEat changes its victim', eats > 0 && eatHook > eats && eatHook < eatCall);
    const fault = wu.indexOf('window._lmLive.fault(this)'), wuFault = wu.indexOf('this._lmWuFault(view, offset, rem);');
    check('S3 a failed update drops the staged evidence before _lmWuFault', fault > 0 && fault < wuFault);
    const pd = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/packet-dispatcher.ts'), 'latin1');
    const lb = pd.indexOf('window._lmLive.board(this)');
    check('S4 the board is read after the whole 53/54 board replaced the old one', lb > pd.indexOf('lmGhostRowsBoard(this);') && lb < pd.indexOf('//leaderboard for specific private servers'));
    const fl = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.ts'), 'utf8');
    const ui = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-ui-bindings.ts'), 'utf8');
    const show = ui.indexOf("$('#user-stats').show();"), call = ui.indexOf('window._lmLiveTrophiesProfile();', show);
    check('S7 the Profile line loads live-game.js as the spawn loader does and is read only when the profile stats open',
        fl.indexOf("L.load('liveGame', 'https://www.legendmod.ml/LMexpress/challenges/core/live-game.js')") > 0 && fl.indexOf('live-game.js?v=') < 0 &&
        show > 0 && call > show && call - show < 300);
    const ui2 = fs.readFileSync(path.join(root, 'LMexpress/engine/core/account/user-info.ts'), 'utf8');
    const mc = ui2.indexOf('stMostCells'), back = ui2.indexOf("!document.getElementById('lm-daily-challenges') && typeof window._lmLiveTrophiesProfile === 'function') window._lmLiveTrophiesProfile();", mc);
    check('S7b owner 12-13: the stats written again after the quiet logout and login of a server join make a missing Daily Challenges entry again while the stats are open',
        mc > 0 && back > mc && back - mc < 900 && ui2.lastIndexOf('(us.offsetWidth > 0 || us.offsetHeight > 0)', back) > mc);
    /* owner 2026-12-13 / 2026-12-15: logged out on official agar.io or Expanding Land the Profiles tab shows no account data,
     * only the Daily Challenges entry (made as the Profile tab opens); every other server shows everything */
    const mp = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-panels.ts'), 'utf8');
    const tab = mp.indexOf("if ('menu-panel' === e && i.hasClass('profile-tab')) {"), made = mp.indexOf('window._lmLiveTrophiesProfile();', tab);
    const css = fs.readFileSync(path.join(root, 'LMexpress/css/ogario.v3.css'), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const hideRules = css.match(/[^{}]*\[data-logged-in[^{}]*\{[^}]*display:\s*none[^}]*\}/g) || [];
    const wsc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-client.ts'), 'utf8');
    const dom = (d: string): string => '#helloContainer:not([data-logged-in="1"])[data-account-domain="' + d + '"] #profile ';
    check('S7c logged out on agar.io / Expanding Land: one hiding rule keyed on the menu login state and the account domain ws-client marks on each connect; Daily Challenges is made as the tab opens',
        tab > 0 && made > tab && made - tab < 600 && hideRules.length === 1 &&
        ['official', 'expandingland'].every(d => hideRules[0]!.indexOf(dom(d) + '#user-stats > :not(#lm-daily-challenges)') >= 0) &&
        /this\.serverType = r\.type;[\s\S]{0,900}setAttribute\('data-account-domain', r\.domain \|\| ''\)/.test(wsc), hideRules);
    /* owner 2026-12-15 ("as not logged in I see logged in things on the Profiles tab"): the states one after another, each
     * selector of the rule applied to the menu's attributes. Logged out: ONLY the top account block hides (owner 12-13,
     * reconfirmed 12-15: the Premium line, level bar, quests, Leagues / Claim All, rewards and potions stay), Daily Challenges
     * stays; a login shows everything again (never stuck hidden); another server hides nothing */
    const HIDE = ['#profile .agario-profile-panel:not(#exp-bar) > .clearfix:first-child > :not(#user-stats)', '#profile #user-stats > :not(#lm-daily-challenges)'];
    const hiddenIn = (li: string | null, d: string): string[] => {
        const out: string[] = [];
        for (const sel of (hideRules[0] || '').slice(0, (hideRules[0] || '').indexOf('{')).split(',')) {
            const m = /^\s*#helloContainer:not\(\[data-logged-in="1"\]\)\[data-account-domain="([a-z]+)"\]\s+(.+?)\s*$/.exec(sel);
            if (!m) out.push('unparsed: ' + sel.trim());
            else if (li !== '1' && d === m[1]) out.push(m[2]!);
        }
        return out;
    };
    const steps: [string, string | null, string, boolean][] = [['logged out on agar.io', '0', 'official', true], ['logged in', '1', 'official', false],
        ['logged out again (attribute removed)', null, 'official', true], ['logged in on Expanding Land', '1', 'expandingland', false],
        ['logged out on Expanding Land', '0', 'expandingland', true], ['another server', '0', '', false]];
    const stepRes = steps.map(([name, li, d, hide]) => { const h = hiddenIn(li, d); return { name, ok: hide ? h.length === HIDE.length && HIDE.every(x => h.indexOf(x) >= 0) : !h.length, h }; });
    check('S7e owner 12-13/12-15: logged out on agar.io / Expanding Land only the top account block hides (Daily Challenges stays; the Premium line, level bar, quests, Leagues / Claim All, rewards and potions stay); logged in, or on another server, nothing hides',
        stepRes.every(s => s.ok), stepRes.filter(s => !s.ok));
    /* owner 12-15: the logout of a join to a server without accounts kept the old account's user object (name, coins, level,
     * quests), shown again as logged in; it clears the account data as a plain logout and a domain crossing do, and only
     * after that logs out; a same-domain reconnect keeps the account */
    const wsJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-client.js'), 'utf8');
    const swAt = wsJs.indexOf('_lmConnAccountSwitch(t, r) {');
    let swEnd = wsJs.indexOf('{', swAt), depth = 0;
    for (; swEnd < wsJs.length; swEnd++) { const c = wsJs[swEnd]; if (c === '{') depth++; else if (c === '}' && --depth === 0) break; }
    const swBody = swAt > 0 ? wsJs.slice(wsJs.indexOf('{', swAt) + 1, swEnd) : '';
    const runSwitch = (r: { type: string; domain: string | null; host: string }): string[] => {
        const calls: string[] = [];
        const win = { agarioUID: '1234567890', master: null, _lmHooks: null, legendmod: null,
            _clearAccountDomainRuntime: (d: unknown): void => { calls.push('reset:' + String(d)); },
            logout: (): void => { calls.push('logout'); }, lmIdentitySet: (): void => { } };
        const conn = { serverType: 'agario', _lmLastAccountDomain: 'official', _connectSeq: 1, _lmConnReq: 1, _lmConnIntent: (): object => ({}) };
        const fn = vm.runInNewContext('(function (window, console, setTimeout, clearTimeout) { return function (t, r) {' + swBody + '}; })', {}) as
            (w: object, c: object, st: () => number, ct: () => void) => (t: string, r: object) => unknown;
        try { fn(win, { log: (): void => { } }, (): number => 1, (): void => { }).call(conn, 'wss://' + r.host, r); } catch (e) { calls.push('threw: ' + String(e)); }
        return calls;
    };
    const swRes = [runSwitch({ type: 'private', domain: null, host: 'example.test' }), runSwitch({ type: 'expandingland', domain: 'expandingland', host: 'expanding.land' }),
        runSwitch({ type: 'agario', domain: 'official', host: 'live-arena-1.agar.io' })];
    check('S7f owner 12-15: leaving agar.io for a server without accounts clears the account data before its logout (as an account-domain switch does); a same-domain reconnect keeps it',
        swBody.length > 0 && swRes[0]!.join() === 'reset:official,logout' && swRes[1]!.join() === 'reset:official,logout' && swRes[2]!.join() === '', swRes);
    /* owner 12-13: logged in after a server join, the Profile tab showed only Daily Challenges: the quiet logout set
     * data-logged-in="0" and the saved-token re-login never set it back; the server-confirmed login (type 11) sets it */
    const pa = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/proto-account.ts'), 'utf8');
    const conf = pa.indexOf('LM.loginConfirmed = true;'), mark = pa.indexOf("_lmHello.setAttribute('data-logged-in', '1');", conf);
    check('S7d a server-confirmed login marks the menu logged in, so the whole Profile tab shows again after a server join',
        conf > 0 && mark > conf && mark - conf < 700);
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'LMexpress/challenges/manifest.json'), 'utf8')) as { cadence?: string; days: { date: string; revision: number; summary?: unknown }[] };
    check('S5 the publication manifest lists exactly the owner-approved days: the 31 January categories in date order, revision 2 for January 11 and 12 and the revised categories, 1 otherwise (monthly cadence)',
        manifest.cadence === 'monthly' && JSON.stringify(manifest.days.map(d => ({ date: d.date, revision: d.revision }))) === JSON.stringify(PUBLISHED.map(date => ({ date, revision: REVISION(date) }))), manifest.days);
    /* #234: each category's player-facing introduction is the manifest entry's optional summary (presentation only,
     * category-wide, every month), never written into a published revision: no description.json carries one */
    const sums = manifest.days.map(d => d.summary);
    const descSummary = manifest.days.filter(d => 'summary' in (JSON.parse(fs.readFileSync(path.join(root, 'LMexpress/challenges/days', d.date, 'r' + d.revision, 'description.json'), 'utf8')) as object));
    check('S5b #234 the 31 categories each have one summary (plain text, 120-600 characters, distinct, not tied to a month); no published description.json was changed to carry one',
        sums.length === 31 && sums.every(s => typeof s === 'string' && s.length >= 120 && s.length <= 600 && !/[<>\u0000-\u001f]/.test(s) && !/january/i.test(s)) && new Set(sums).size === 31 && !descSummary.length,
        [sums.filter(s => typeof s !== 'string' || s.length > 600), descSummary.map(d => d.date)]);
    const daysDir = path.join(root, 'LMexpress/challenges/days');
    let dirs = 0;
    const other: string[] = [], stray: string[] = [], published: Record<string, string[]> = {};
    for (const d of fs.readdirSync(daysDir)) {
        if (d === 'README.md') continue;
        /* the monthly layout: only the 31 category folders 01-DD (the reserved folders of the other 334 dates were removed) */
        if (/^01-(0[1-9]|[12][0-9]|3[01])$/.test(d)) dirs++;
        else stray.push(d);
        const files: string[] = [];
        const walk = (p: string): void => { for (const f of fs.readdirSync(p)) { const q = path.join(p, f); if (fs.statSync(q).isDirectory()) walk(q); else if (f !== '.gitkeep') files.push(path.relative(path.join(daysDir, d), q).replace(/\\/g, '/')); } };
        walk(path.join(daysDir, d));
        if (PUBLISHED.indexOf(d) >= 0) published[d] = files;
        else other.push(...files.map(f => d + '/' + f));
    }
    /* days/README.md: a revision folder rN holds the day, its description and its banner page, and may add
     * its README and its package tests; it is the manifest's revision (January 11 and 12 revision 1 are only
     * the reserved empty folders, .gitkeep: revision 1 of both stayed a candidate in sdk/candidates/) */
    const complete = (files: readonly string[], r: string): boolean =>
        ['day.ts', 'day.js', 'description.json', 'banner/index.html', 'banner/style.css', 'banner/banner.webp'].every(f => files.indexOf(r + '/' + f) >= 0) &&
        files.filter(f => f.split('/')[0] === r).every(f => /^r[1-9]\/(day\.(ts|js)|description\.json|banner\/|README\.md$|tests\.(ts|js)$)/.test(f));
    /* a revised category keeps its superseded revision (released URLs stay served, LIVE.md "Publication"): a
     * complete package below the manifest revision, never one above it */
    check('S6 31 active monthly categories, each holding a complete package of its manifest revision (day, description, banner; a README and the package tests, tests.ts and its tests.js, allowed) and only complete superseded revisions below it; no folder under days/ but the 31 01-DD categories and no other file (.gitkeep aside)',
        dirs === 31 && stray.length === 0 && other.length === 0 && PUBLISHED.every(d => {
            const files = published[d] || [], rev = REVISION(d);
            const revs = [...new Set(files.map(f => f.split('/')[0] as string))];
            return complete(files, 'r' + rev) && revs.every(r => /^r[1-9][0-9]*$/.test(r) && Number(r.slice(1)) <= rev && complete(files, r));
        }), [stray.slice(0, 5), other.slice(0, 5), published]);
}

/* ---- the collector's observation families (contract 1.3.0, sdk/adapters/legend-mod/README.md
 * "Families"): built only while the day's plan requests them, from the existing hooks ---- */
const OBSERVE_ALL = ['lifecycle', 'observe.cell-deltas', 'observe.consumption', 'observe.input', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'world.mass'];
/* counts the reads of what only the families read (the aim sent, the versions, the units, the
 * party, the input focus) */
function familySpy(p: Page): Record<string, number> {
    const reads: Record<string, number> = {};
    const watchProp = (o: Record<string, unknown>, k: string): void => {
        let v = o[k];
        Object.defineProperty(o, k, { get() { reads[k] = (reads[k] || 0) + 1; return v; }, set(x: unknown) { v = x; }, configurable: true, enumerable: true });
    };
    for (const k of ['_lmLastCursorAt', '_lmLastCursorX', 'protocolVersion', 'clientVersion']) watchProp(p.conn as unknown as Record<string, unknown>, k);
    for (const k of ['spects', 'application', 'multiboxPlayerEnabled']) watchProp(p.ctx, k);
    return reads;
}
/* contract 1.11.0 (#223, Days 20, 23, 27): the collector's input device and raw map border */
async function deviceTests(): Promise<void> {
    const recs: Record<string, unknown>[] = [], evl: Record<string, (e: object) => void> = {};
    const p = page([{ date: '06-15', revision: 1 }], 'none', ['lifecycle', 'observe.input', 'observe.source', 'ownership'], undefined, x => { recs.push(x as unknown as Record<string, unknown>); });
    p.ctx['addEventListener'] = (n: string, fn: (e: object) => void) => { evl[n] = fn; };
    p.ctx['removeEventListener'] = (n: string) => { delete evl[n]; };
    const border = Object.freeze({ minX: -7071, minY: -7000, maxX: 7071, maxY: 7142, epoch: 1 });
    p.conn._lmFullBorderNow = () => border;
    own(p, 51, 50);
    p.conn.play = true; p.conn._lmLife = 1; p.conn.protocolVersion = 22; p.conn.clientVersion = 31;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks() && p.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    const listening = Object.keys(evl).sort().join();
    let wall = p.ctx['__wall'] as number;
    const fire = (type: string, o: Record<string, unknown> = {}) => { const f = evl[type]; if (f) f(Object.assign({ type, isTrusted: true }, o)); };
    fire('keydown'); p.emit('splitSent', { conn: p.conn });
    wall += 1000; p.setWall(wall);
    fire('pointerdown', { isTrusted: false, pointerType: 'touch' }); p.emit('ejectSent', { conn: p.conn });
    fire('touchstart'); p.emit('splitSent', { conn: p.conn });
    fire('pointerdown', { pointerType: 'pen' }); p.emit('ejectSent', { conn: p.conn });
    fire('pointermove', { pointerType: 'mouse' }); p.conn._lmLastCursorX = 1; p.conn._lmLastCursorY = 2; p.conn._lmLastCursorAt = wall;
    p.packet();
    await settle();
    const devices = recs.filter(x => x['kind'] === 'x.input').map(x => x['action'] + ':' + x['device']).join();
    const src = recs.find(x => x['kind'] === 'x.source'), srcBorder = src ? JSON.stringify(src['border']) : 'none';
    /* #238 DC-R06: an aim carries the send time of the update's last cursor message (two sent during a 20 s stall, 16 s and
     * 15 s before the update: one aim, 15 s before it), never the update's time, and a cursor time ahead of the clock is
     * never later than the update (January 23 r5 reads only pointer inputs sent at or before the update) */
    const perf = p.ctx['performance'] as { now(): number }, n0 = recs.length, aimTimes: number[] = [];
    p.setWall(wall - 16000); fire('pointermove', { pointerType: 'mouse' }); p.conn._lmLastCursorAt = wall - 16000;
    p.setWall(wall - 15000); fire('pointermove', { pointerType: 'mouse' }); p.conn._lmLastCursorAt = wall - 15000;
    p.setWall(wall); p.tick(20000); p.packet(); aimTimes.push(perf.now() - 15000);
    p.conn._lmLastCursorAt = wall + 500; p.packet(); aimTimes.push(perf.now());
    await settle();
    const aims = recs.slice(n0).filter(x => x['kind'] === 'x.input' && x['action'] === 'aim').map(x => x['t'] + ':' + x['device']).join();
    await p.game().stop();
    check('D3 (#238 DC-R06) the collector stamps an aim with its cursor send time: the last of two cursor messages of a 20 s stall, 15 s before the update; a cursor time ahead of the clock is stamped at the update, never later',
        aims === aimTimes[0] + ':mouse,' + aimTimes[1] + ':unknown', [aims, aimTimes]);
    check('D1 (1.11.0) the input device of each intent from the last trusted event: a key press splits by keyboard, a synthetic touch is ignored (eject: unknown, the key press is over 250 ms old), a touch split, a pen eject, a mouse aim; passive listeners only while the day is tracked',
        listening === 'keydown,pointerdown,pointermove,touchmove,touchstart' && devices === 'split:keyboard,eject:unknown,split:touch,eject:pen,aim:mouse' && !Object.keys(evl).length, [listening, devices, Object.keys(evl)]);
    check('D2 (1.11.0) observe.source reports the raw full map border (the frame of _lmRawX / _lmRawY)', srcBorder === '[-7071,-7000,7071,7142]', srcBorder);
}
/* #238 DC-V04: the update that ends the life delivers its observed facts. The SDK's builder publishes a death's final
 * transaction when that update holds an own-cell record; the collector stages a loss for every own cell eaten in view,
 * whatever the day requests (an own cell eaten out of view fails the update closed). So even a day requesting no
 * consumption or combat family (January 13 r4's capabilities, the only published one besides 01-12, whose
 * consumption.own does not cover a loss) receives the death update's input before the life-end boundary */
async function finalObservedTests(): Promise<void> {
    const kinds: Record<string, number> = {};
    const { p, a } = await familyPage(['lifecycle', 'observe.input', 'observe.party', 'observe.units', 'ownership', 'source.agario.live', 'world.interval', 'world.mass'], kinds);
    p.packet(); p.packet();
    await quiet();
    const s0 = p.sink.length;
    p.emit('splitSent', { conn: p.conn });
    const killer: FakeCell = { id: 900, targetSize: 200, size: 200 };
    p.packet(h => {
        h.eat(p.conn, 900, killer, 51, a);
        p.conn.playerCells = []; p.conn._playerCellIDSet.clear(); p.conn.play = false;
        p.emit('lifeEnded', { conn: p.conn });
    });
    p.emit('lifeEnded', { conn: p.conn });
    await until(() => p.sink.slice(s0).some(m => m['kind'] === 'boundary' && m['reason'] === 'life-end'));
    await quiet();
    const after = p.sink.slice(s0);
    const fi = after.findIndex(m => m['kind'] === 'frame'), bi = after.findIndex(m => m['kind'] === 'boundary' && m['reason'] === 'life-end');
    const fr = fi >= 0 ? after[fi] as unknown as TrophyDayFrame : undefined, o = fr && fr.observed;
    const inputs = o && o.inputs ? o.inputs.map(i => i.action).join() : '';
    await p.game().stop();
    check('DC-V04 (#238) a death update of a day requesting no consumption or combat family (January 13 r4\'s capabilities): its frame, with the split sent in it, reaches the day before the life-end boundary (the observed facts of the final update are not lost)',
        fi >= 0 && bi > fi && inputs.indexOf('split') >= 0, { kinds: after.map(m => m['kind'] + (m['reason'] ? ':' + m['reason'] : '')), inputs, incomplete: o && o.incomplete });
}
async function familyPage(caps: readonly string[], kinds: Record<string, number>): Promise<{ p: Page; a: FakeCell }> {
    const p = page([{ date: '06-15', revision: 1 }], 'none', caps, undefined, x => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
    const a = own(p, 51, 50);
    a._lmRawX = 100; a._lmRawY = 200;
    p.conn.play = true; p.conn._lmLife = 1; p.conn.protocolVersion = 22; p.conn.clientVersion = 31;
    p.game().spawn(p.conn);
    await until(() => !!p.hooks() && p.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    return { p, a };
}
/* the time of one world update of the main connection through the collector, the adapter and the
 * builder (the day's evaluation runs later, off the update): a food eat and 20 cell records */
function packetTimes(p: Page, a: FakeCell, n: number): number[] {
    const cells: FakeCell[] = [];
    for (let j = 0; j < 20; j++) cells.push({ id: 6000 + j, targetSize: 30, size: 30, _lmRawX: j, _lmRawY: j });
    const ms: number[] = [];
    for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        p.packet(h => {
            h.eat(p.conn, 51, a, 50000 + i, { id: 50000 + i, targetSize: 10, size: 10, isFood: true, _lmRawX: 1, _lmRawY: 1 });
            if (h.deltas()) for (const c of cells) h.rec(p.conn, c.id, c, false);
        });
        ms.push(performance.now() - t0);
    }
    return ms.slice(Math.floor(n / 5));
}
function quantiles(ms: number[]): string {
    const s = ms.slice().sort((x, y) => x - y), q = (v: number): number => s[Math.min(s.length - 1, Math.floor(v * s.length))] as number;
    const f = (v: number): string => (Math.round(v * 10000) / 10000).toFixed(4);
    return 'p50 ' + f(q(0.5)) + ' p95 ' + f(q(0.95)) + ' p99 ' + f(q(0.99)) + ' max ' + f(s[s.length - 1] as number) + ' ms';
}
async function familyTests(): Promise<void> {
    /* no family requested: none of their inputs is read, no per-record call, no observed view */
    const offKinds: Record<string, number> = {};
    const { p: n, a: na } = await familyPage(['consumption.own', 'lifecycle', 'world.mass'], offKinds);
    const reads = familySpy(n);
    n.conn._lmLastCursorAt = 5;
    const remote: FakeCell = { id: 700, targetSize: 100, size: 100, _lmRawX: 1000, _lmRawY: 1000 };
    let nd = 0;
    const n0 = n.sink.length;
    for (let i = 0; i < 5; i++) n.packet(h => {
        if (h.deltas()) nd++;
        h.eat(n.conn, 51, na, 950 + i, { id: 950 + i, targetSize: 10, size: 10, isFood: true });
        h.eat(n.conn, 700, remote, 960 + i, { id: 960 + i, targetSize: 30, size: 30 });
    });
    n.emit('splitSent', { conn: n.conn });
    n.emit('ejectSent', { conn: n.conn });
    await until(() => n.sink.slice(n0).filter(m => m['kind'] === 'frame').length >= 5);
    const nf = n.sink.slice(n0).filter(m => m['kind'] === 'frame');
    check('F1 no family requested (January 1 and 2\'s shape): the collector reads none of the families\' inputs (aim, versions, units, party, focus), asks for no per-record call and hands over no family record; no frame has an observed view',
        nd === 0 && !Object.keys(reads).length && !Object.keys(offKinds).length && nf.length === 5 && nf.every(f => !('observed' in f)), [nd, reads, offKinds, nf.length]);
    const offTimes = packetTimes(n, na, 500);
    await n.game().stop();

    /* every family: one update with a remote eat, an own food eat, a new, an updated and a removed cell */
    const kinds: Record<string, number> = {};
    const { p: f, a: fa } = await familyPage(OBSERVE_ALL, kinds);
    const wall = f.ctx['__wall'] as number;
    /* two current, fresh, living relay peers (#238 DC-C03) */
    f.ctx['application'] = { partyToken: 'abc', playerID: 1, teamPlayers: [{ id: 2, alive: true, mass: 500, updateTime: wall - 100 }, { id: 3, alive: true, mass: 900, updateTime: wall - 100 }] };
    f.conn._lmLastCursorX = 300; f.conn._lmLastCursorY = 400; f.conn._lmLastCursorAt = wall - 10;
    f.emit('splitSent', { conn: f.conn });
    f.emit('ejectSent', { conn: f.conn });
    const prey: FakeCell = { id: 701, targetSize: 30, size: 30, _lmRawX: 1010, _lmRawY: 1000 }, food: FakeCell = { id: 902, targetSize: 10, size: 10, isFood: true, _lmRawX: 105, _lmRawY: 200 };
    const born: FakeCell = { id: 1000, targetSize: 20, size: 20, isEjected: true, _lmRawX: 0, _lmRawY: 0 }, left: FakeCell = { id: 1001, targetSize: 40, size: 40, _lmRawX: 5, _lmRawY: 5 };
    const f0 = f.sink.length;
    let fd = false;
    f.packet(h => {
        h.eat(f.conn, 700, remote, 701, prey);
        h.eat(f.conn, 51, fa, 902, food);
        fd = h.deltas();
        if (fd) { h.rec(f.conn, 1000, born, true); h.rec(f.conn, 51, fa, false); h.gone(f.conn, 1001, left); }
    });
    await until(() => f.sink.slice(f0).some(m => m['kind'] === 'frame'));
    const fr1 = f.sink.slice(f0).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined;
    const o1 = fr1 && fr1.observed, L = fr1 ? fr1.localLife : '?';
    const cellsOf = (o: TrophyObservedView | undefined): string => ((o && o.cells) || []).map(c => c.change + ':' + c.type + ':' + (c.owner === L ? 'own' : String(c.owner)) + ':' + c.x + ',' + c.y + ':' + c.r + ':' + c.mass).join(' ');
    const e1 = o1 && o1.eats ? o1.eats[0] : undefined, own1 = o1 && o1.ownCells ? o1.ownCells[0] : undefined;
    check('F2 every family requested: the source and party, the split, eject and aim sent (one life, the aim\'s target), the remote eat (no owner either side, both positions, pre-eat masses), the changed cells (eaten, new, updated, removed: their committed values), the earning life and its own cells',
        fd && !!o1 && !o1.incomplete.length && !!o1.source && o1.source.protocol === 'p22.c31' && o1.source.mode === ':ffa' && o1.source.features.join() === 'split,eject,virus,merge' && o1.source.border === null &&
        !!o1.party && o1.party.token && o1.party.relayClaims === 2 && o1.party.membership === 'claimed' &&
        (o1.inputs || []).map(i => i.action + ':' + (i.life === L) + ':' + (i.x === undefined ? '-' : i.x + ',' + i.y)).join() === 'split:true:300,400,eject:true:300,400,aim:true:300,400' &&
        (o1.eats || []).length === 1 && !!e1 && e1.victimType === 'player' && e1.eaterType === 'player' && e1.victimOwner === null && e1.eaterOwner === null && e1.mass === 9 && e1.eaterMass === 100 &&
        e1.vx === 1010 && e1.ex === 1000 &&
        cellsOf(o1) === 'eaten:player:null:1010,1000:30:9 eaten:food:null:105,200:10:1 add:ejected:null:0,0:20:4 update:player:own:100,200:50:25 removed:player:null:5,5:40:16' &&
        JSON.stringify(o1.units) === JSON.stringify([{ life: L, earning: true, state: 'alive', input: true, cells: 1, mass: 25 }]) &&
        !!own1 && own1.x === 100 && own1.y === 200 && own1.r === 50 && own1.mass === 25 && !!o1.cells && !!o1.cells[3] && own1.id === o1.cells[3].id, [o1, L]);
    /* a multibox unit with the input focus: listed with its own state, cells and mass; its split, eject and aim inputs observed under its own life */
    let unitWorldAt: number | undefined | null = null;
    const u2Obj: Record<string, unknown> = {
        player: true, active: true, number: 2, connectionGeneration: 5, _lmLife: 3, _lmUnitState: 6, _lmOwnIdList: [7, 8], playerMass: 77.9,
        get _lmWorldAt() { return unitWorldAt === null ? Number(vm.runInContext('performance.now()', f.ctx)) : unitWorldAt; },
        get _lmWorldApplyAt() { return Number(vm.runInContext('performance.now()', f.ctx)); },
        _lmPosX: 450, _lmPosY: 550, _lmPosAt: wall - 5, transformReady: () => true, rawToMainX: (x: number) => x + 10, rawToMainY: (y: number) => y - 20
    };
    /* its own cells as its own connection committed them (#223 B1 units rule): adopted by it, on its socket, under its ids;
     * radius 63 each: 2 x floor(63 * 63 / 100) = 78 committed mass (the HUD's playerMass 77.9 is not read) */
    const u2Cells: Record<string, unknown>[] = [7, 8].map(id => ({ id, targetSize: 63, size: 63, removed: false, _lmOwner: u2Obj, _lmGen: 5, spectator: 2 }));
    u2Obj['_lmOwnIds'] = new Set([7, 8]);
    u2Obj['getOwnPlayerCells'] = () => u2Cells;
    f.ctx['spects'] = [u2Obj];
    f.ctx['multiboxPlayerEnabled'] = 2;
    f.emit('unitSplitSent', { unit: u2Obj });
    f.emit('unitEjectSent', { unit: u2Obj });
    const f1 = f.sink.length;
    f.packet();
    await until(() => f.sink.slice(f1).some(m => m['kind'] === 'frame'));
    const fr2 = f.sink.slice(f1).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined, o2 = fr2 && fr2.observed;
    const u2 = o2 && o2.units ? o2.units.map(u => [u.earning, u.state, u.input, u.cells, u.mass, /\.u2\.g5\.l3$/.test(u.life)].join(':')).join(' ') : '';
    const u2Life = (o2 && o2.units && o2.units[1] && o2.units[1].life) || '';
    const u2In = (o2 && o2.inputs) ? o2.inputs.map(i => i.action + ':' + (i.life === u2Life) + ':' + (i.x === undefined ? '-' : i.x + ',' + i.y)).join() : '';
    /* uncalibrated unit (transformReady false): input action still attributed to the unit without coordinates */
    u2Obj['transformReady'] = () => false;
    u2Obj['_lmPosAt'] = wall - 2;
    f.emit('unitSplitSent', { unit: u2Obj });
    const f1b = f.sink.length;
    f.packet();
    await until(() => f.sink.slice(f1b).some(m => m['kind'] === 'frame'));
    const fr2b = f.sink.slice(f1b).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined, o2b = fr2b && fr2b.observed;
    const u2InB = (o2b && o2b.inputs) ? o2b.inputs.map(i => i.action + ':' + (i.life === u2Life) + ':' + (i.x === undefined ? '-' : i.x + ',' + i.y)).join() : '';
    check('F3 a multibox unit: the earning life and the unit, each with its state, input focus, cells and mass; secondary unit split, eject and transformed aim inputs attributed to its own life (coords omitted before calibration), input family complete',
        u2 === 'true:alive:false:1:25:false false:alive:true:2:78:true' && !!o2 && !o2.incomplete.length &&
        u2In === 'split:true:460,530,eject:true:460,530,aim:true:460,530' && !!o2b && !o2b.incomplete.length && u2InB === 'split:true:-,aim:true:-',
        [u2, o2 && o2.incomplete, u2In, u2InB]);
    /* #223 B1 units rule: a fresh world with an incomplete or foreign own-cell list is no alive evidence either */
    const unitCase = async (edit: () => void, undo: () => void): Promise<string> => {
        edit();
        const from = f.sink.length;
        f.packet();
        await until(() => f.sink.slice(from).some(m => m['kind'] === 'frame'));
        undo();
        const fr = f.sink.slice(from).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined, ob = fr?.observed, unit = ob?.units?.[1];
        return [!!ob && ob.incomplete.some(g => g.family === 'observe.units'), unit ? unit.state + ':' + unit.cells + ':' + unit.mass : '-'].join(':');
    };
    const shortList = await unitCase(() => { u2Obj['getOwnPlayerCells'] = () => u2Cells.slice(0, 1); }, () => { u2Obj['getOwnPlayerCells'] = () => u2Cells; });
    const foreign = await unitCase(() => { u2Cells[1]!['_lmOwner'] = {}; }, () => { u2Cells[1]!['_lmOwner'] = u2Obj; });
    const oldSocket = await unitCase(() => { u2Cells[0]!['_lmGen'] = 4; }, () => { u2Cells[0]!['_lmGen'] = 5; });
    const removed = await unitCase(() => { u2Cells[0]!['removed'] = true; }, () => { u2Cells[0]!['removed'] = false; });
    const whole = await unitCase(() => undefined, () => undefined);
    check('F3 units rule: a playing unit counts only with a complete own-cell list of its socket (fewer cells than ids, a foreign, old-socket or removed cell: unknown, no mass, incomplete); then its committed mass again',
        [shortList, foreign, oldSocket, removed].every(x => x === 'true:unknown:0:0') && whole === 'false:alive:2:78', [shortList, foreign, oldSocket, removed, whole]);
    for (const [label, stamp] of [['stale', 1], ['missing', undefined], ['future', Number(vm.runInContext('performance.now()', f.ctx)) + 10000]] as const) {
        unitWorldAt = stamp;
        const from = f.sink.length;
        f.packet();
        await until(() => f.sink.slice(from).some(m => m['kind'] === 'frame'));
        const fr = f.sink.slice(from).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined;
        const ob = fr?.observed, unit = ob?.units?.[1];
        check('F3 ' + label + ' secondary world is not alive mass evidence', !!ob && ob.incomplete.some(g => g.family === 'observe.units') &&
            !!unit && unit.state === 'unknown' && unit.mass === 0 && unit.cells === 0, ob);
    }
    unitWorldAt = null;
    const recover = f.sink.length;
    f.packet();
    await until(() => f.sink.slice(recover).some(m => m['kind'] === 'frame'));
    const recovered = (f.sink.slice(recover).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined)?.observed;
    check('F3 secondary world recovery restores fresh evidence', !!recovered && !recovered.incomplete.length && recovered.units?.[1]?.state === 'alive' && recovered.units[1].mass === 78, recovered);
    f.ctx['spects'] = [];
    f.ctx['multiboxPlayerEnabled'] = 0;
    /* a failed update hands over nothing of its families; the next one only its own */
    const before = JSON.stringify(kinds), f2 = f.sink.length;
    f.packet(h => { h.eat(f.conn, 700, remote, 703, { id: 703, targetSize: 30, size: 30 }); if (h.deltas()) h.rec(f.conn, 1002, { id: 1002, targetSize: 30, size: 30 }, true); }, true);
    const faultKinds = JSON.stringify(kinds);
    f.packet();
    await until(() => f.sink.slice(f2).some(m => m['kind'] === 'frame'));
    const fr3 = f.sink.slice(f2).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined, o3 = fr3 && fr3.observed;
    check('F4 a failed update (fault) hands over no family record; the next update\'s view holds only its own (no eat, no changed cell of the failed one)',
        faultKinds === before && !!o3 && !(o3.eats || []).length && !(o3.cells || []).length, [before, faultKinds, o3]);
    /* the death: the eat of the own cell (own victim, its eater remote), the earning life dead with
     * no cells, no own cells (not missing: the life ended) */
    const killer: FakeCell = { id: 990, targetSize: 200, size: 200, _lmRawX: 90, _lmRawY: 190 }, f3 = f.sink.length;
    f.packet(h => { h.eat(f.conn, 990, killer, 51, fa); f.conn.playerCells = []; f.conn._playerCellIDSet.delete(51); f.conn.play = false; });
    await until(() => f.sink.slice(f3).some(m => m['kind'] === 'boundary' && m['reason'] === 'life-end'));
    const fr4 = f.sink.slice(f3).find(m => m['kind'] === 'frame') as unknown as TrophyDayFrame | undefined, o4 = fr4 && fr4.observed;
    const e4 = o4 && o4.eats ? o4.eats[0] : undefined;
    check('F5 the update that ends the life: the own cell\'s eat (victim owned by the life, a remote eater), the earning life dead with no cells, no own cells and nothing incomplete',
        !!o4 && !!e4 && e4.victimOwner === (fr4 as TrophyDayFrame).localLife && e4.eaterOwner === null && e4.mass === 25 && !o4.incomplete.length && !(o4.ownCells || []).length &&
        JSON.stringify((o4.units || []).map(u => u.state + ':' + u.cells)) === '["dead:0"]', o4);
    await f.game().stop();

    /* one family only (own cells, as a motion day would ask): nothing of the others is read or built;
     * a spectator source's copy is never observed; an ineligible mode stops the families with the life */
    const oneKinds: Record<string, number> = {};
    const { p: m, a: ma } = await familyPage(['lifecycle', 'observe.own-cells', 'ownership', 'world.cells', 'world.mass'], oneKinds);
    const mReads = familySpy(m);
    let md = 0;
    const m0 = m.sink.length;
    for (let i = 0; i < 3; i++) m.packet(h => {
        if (h.deltas()) md++;
        h.eat(m.conn, 700, remote, 980 + i, { id: 980 + i, targetSize: 30, size: 30 });
        h.eat(m.conn, 51, ma, 985 + i, { id: 985 + i, targetSize: 30, size: 30, spectator: 1 });
    });
    await until(() => m.sink.slice(m0).filter(x => x['kind'] === 'frame').length >= 3);
    const mf = m.sink.slice(m0).filter(x => x['kind'] === 'frame') as unknown as TrophyDayFrame[];
    /* (spects: the detail's own unit list, x.world, read as for January 1) */
    const oneOk = md === 0 && !Object.keys(mReads).some(k => k !== 'spects') && Object.keys(oneKinds).sort().join() === 'x.own.cells,x.world' &&
        mf.every(x => !!x.observed && JSON.stringify(Object.keys(x.observed)) === '["incomplete","ownCells"]' && (x.observed.ownCells || []).length === 1);
    m.conn.gameMode = ':teams';
    const mBefore = JSON.stringify(oneKinds);
    for (let i = 0; i < 2; i++) m.packet();
    check('F8 one family requested (own cells): no per-record call, none of the other families\' inputs read, only own cells and the world detail built, a spectator copy\'s eat ignored; a mode change (ineligible) stops it with the life',
        oneOk && JSON.stringify(oneKinds) === mBefore, [md, mReads, oneKinds, mf.map(x => x.observed)]);
    await m.game().stop();

    /* incarnations and bounds (#143): a pellet object taken from the pool again is a new incarnation;
     * more than 512 changed cells is an overflow of that family only (the update is still published,
     * the next one complete); an update of the old socket after a reconnect hands over nothing, and the
     * next life's cell under the same wire id is a new incarnation */
    const qKinds: Record<string, number> = {};
    const { p: q, a: qa } = await familyPage(OBSERVE_ALL, qKinds);
    const qFrame = async (f?: (h: Hooks) => void): Promise<TrophyDayFrame | undefined> => {
        const q0 = q.sink.length;
        q.packet(f);
        await until(() => q.sink.slice(q0).some(x => x['kind'] === 'frame'));
        return q.sink.slice(q0).find(x => x['kind'] === 'frame') as unknown as TrophyDayFrame | undefined;
    };
    const pellet: FakeCell = { id: 3000, targetSize: 10, size: 10, isFood: true, _lmRawX: 1, _lmRawY: 1 };
    const deltaOf = (fr: TrophyDayFrame | undefined, change: string): string => { const c = ((fr && fr.observed && fr.observed.cells) || []).find(x => x.change === change); return c ? c.id : ''; };
    const qa1 = deltaOf(await qFrame(h => { if (h.deltas()) h.rec(q.conn, 3000, pellet, true); }), 'add');
    const qr1 = deltaOf(await qFrame(h => { if (h.deltas()) h.gone(q.conn, 3000, pellet); }), 'removed');
    const qa2 = deltaOf(await qFrame(h => { if (h.deltas()) h.rec(q.conn, 3001, pellet, true); }), 'add');
    const crowd: FakeCell[] = [];
    for (let i = 0; i < 520; i++) crowd.push({ id: 4000 + i, targetSize: 30, size: 30, _lmRawX: i, _lmRawY: i });
    const qo = await qFrame(h => { if (h.deltas()) for (const c of crowd) h.rec(q.conn, c.id, c, true); });
    const qn = await qFrame(h => { if (h.deltas()) h.rec(q.conn, 4000, crowd[0] as FakeCell, false); });
    const firstOwn = qn && qn.observed && qn.observed.ownCells && qn.observed.ownCells[0] ? qn.observed.ownCells[0].id : '';
    /* the socket reconnects (a new connection sequence); an update of the old one is late */
    q.conn._connectSeq = 2;
    const lateKinds = JSON.stringify(qKinds), q1 = q.sink.length;
    q.packet(h => { h.eat(q.conn, 51, qa, 3002, { id: 3002, targetSize: 30, size: 30, _lmRawX: 0, _lmRawY: 0 }); if (h.deltas()) h.rec(q.conn, 51, qa, false); });
    await until(() => q.sink.slice(q1).some(x => x['kind'] === 'boundary' && x['reason'] === 'life-end'));
    const lateFrames = q.sink.slice(q1).filter(x => x['kind'] === 'frame').length, afterLate = JSON.stringify(qKinds);
    /* the next life: a new cell object under the same wire id */
    q.conn.playerCells = []; q.conn._playerCellIDSet.clear(); q.conn._lmLife = 2;
    const qb = own(q, 51, 50);
    qb._lmRawX = 7; qb._lmRawY = 7;
    q.game().spawn(q.conn);
    const qs = await qFrame();
    const nextOwn = qs && qs.observed && qs.observed.ownCells && qs.observed.ownCells[0] ? qs.observed.ownCells[0].id : '';
    check('F9 a pellet from the pool again is a new incarnation; 520 changed cells: 512 and that family overflowed (the update still published, the next one complete); after a reconnect the old socket\'s update hands over nothing and the same wire id in the next life is a new incarnation',
        !!qa1 && qa1 === qr1 && !!qa2 && qa2 !== qa1 && !!qo && !!qo.observed && (qo.observed.cells || []).length === 512 &&
        JSON.stringify(qo.observed.incomplete) === JSON.stringify([{ family: 'observe.cell-deltas', reason: 'overflow' }]) && !!qn && !!qn.observed && !qn.observed.incomplete.length &&
        lateFrames === 0 && afterLate === lateKinds && !!firstOwn && !!nextOwn && nextOwn !== firstOwn && !!qs && qs.life !== (qn as TrophyDayFrame).life,
        [qa1, qr1, qa2, qo && qo.observed && [(qo.observed.cells || []).length, qo.observed.incomplete], qn && qn.observed && qn.observed.incomplete, lateFrames, lateKinds, afterLate, firstOwn, nextOwn]);
    await q.game().stop();
    /* #251 DC-251-R04: each demanded family's own cap, exactly: 256 eats and 512 changed cells (256 eaten, 256 new) are
     * complete; 257 eats (with 512 changed cells) overflow the eats family only (256 kept, the cells complete, the update
     * still published); the next update is complete */
    const { p: c } = await familyPage(OBSERVE_ALL, {});
    const cFrame = async (f?: (h: Hooks) => void): Promise<TrophyDayFrame | undefined> => {
        const c0 = c.sink.length;
        c.packet(f);
        await until(() => c.sink.slice(c0).some(x => x['kind'] === 'frame'));
        return c.sink.slice(c0).find(x => x['kind'] === 'frame') as unknown as TrophyDayFrame | undefined;
    };
    const cRemote: FakeCell = { id: 700, targetSize: 100, size: 100, _lmRawX: 1000, _lmRawY: 1000 };
    const cEats = (h: Hooks, n: number, from: number): void => { for (let i = 0; i < n; i++) h.eat(c.conn, 700, cRemote, from + i, { id: from + i, targetSize: 30, size: 30, _lmRawX: i, _lmRawY: i }); };
    const cNew = (h: Hooks, n: number, from: number): void => { if (h.deltas()) for (let i = 0; i < n; i++) h.rec(c.conn, from + i, { id: from + i, targetSize: 30, size: 30, _lmRawX: i, _lmRawY: i }, true); };
    const shape = (fr: TrophyDayFrame | undefined): string => !fr || !fr.observed ? '-' : (fr.observed.eats || []).length + ':' + (fr.observed.cells || []).length + ':' + JSON.stringify(fr.observed.incomplete);
    const cExact = shape(await cFrame(h => { cEats(h, 256, 60000); cNew(h, 256, 61000); }));
    const cOver = shape(await cFrame(h => { cEats(h, 257, 62000); cNew(h, 255, 63000); }));
    const cNext = shape(await cFrame(h => { cEats(h, 1, 64000); }));
    check('DC-251-R04 (#251) family caps exactly: 256 eats and 512 changed cells complete; 257 eats (512 cells) overflow the eats family only (256 kept, the cells complete, the update still published); the next update complete',
        cExact === '256:512:[]' && /^256:512:\[\{"family":"observe\.[a-z-]+","reason":"overflow"\}\]$/.test(cOver) && !/cell-deltas/.test(cOver) && cNext === '1:1:[]', [cExact, cOver, cNext]);
    await c.game().stop();

    /* every slot of the day already awarded: the plan requests nothing, so the collector stays idle:
     * a world update reads nothing of the connection and nothing reaches the day */
    const done = page([{ date: '06-15', revision: 1 }], 'none', OBSERVE_ALL);
    done.idb.data.set('days', new Map());
    done.idb.data.set('awards', new Map([1, 2, 3, 4, 5].map(s => ['local|2027|06-15|' + s, { id: 'local|2027|06-15|' + s, scope: 'local', year: 2027, date: '06-15', slot: s, trophies: s, revision: 1, at: 0 }])));
    const da = own(done, 51, 50);
    done.conn.play = true; done.conn._lmLife = 1;
    done.game().spawn(done.conn);
    await until(() => !!done.hooks() && done.loads.indexOf('trophyDay:06-15/r1') >= 0);
    await quiet();
    let touched = 0;
    for (const k of ['playerCells', '_playerCellIDSet', 'play']) {
        const o = done.conn as unknown as Record<string, unknown>;
        let v = o[k];
        Object.defineProperty(o, k, { get() { touched++; return v; }, set(x: unknown) { v = x; }, configurable: true, enumerable: true });
    }
    const d0 = done.sink.length;
    let dd = 0;
    for (let i = 0; i < 5; i++) done.packet(h => { if (h.deltas()) dd++; h.eat(done.conn, 51, da, 970 + i, { id: 970 + i, targetSize: 10, size: 10, isFood: true }); });
    await settle();
    check('F7 every slot of the day already awarded: the plan requests nothing and the collector is idle (a world update reads no own cell, play state or id, no per-record call, nothing reaches the day)',
        touched === 0 && dd === 0 && done.sink.length === d0 && !!done.hooks(), [touched, dd, done.sink.length - d0]);
    await done.game().stop();

    /* the cost of an update (collector, adapter, builder; the day evaluates later): families off as for
     * January 1 and 2, then all seven; counts exact, times reported only */
    const onKinds: Record<string, number> = {};
    const { p: g, a: ga } = await familyPage(OBSERVE_ALL, onKinds);
    const onTimes = packetTimes(g, ga, 500);
    await g.game().stop();
    const perUpdate = (k: Record<string, number>): string => Object.keys(k).sort().map(x => x + ' ' + ((k[x] as number) / 500).toFixed(2)).join(', ');
    console.log('     F6 collector+adapter+builder per update, families off: ' + quantiles(offTimes) + '; family records an update: ' + (perUpdate(offKinds) || 'none'));
    console.log('     F6 collector+adapter+builder per update, all 7 families on: ' + quantiles(onTimes) + '; records an update: ' + perUpdate(onKinds));
    check('F6 an update with every family on hands over 5 records (eats, 21 cell deltas, units, own cells, the world detail) and the source and party once; off, none',
        onKinds['x.eats'] === 500 && onKinds['x.cell.deltas'] === 500 && onKinds['x.units'] === 500 && onKinds['x.own.cells'] === 500 && onKinds['x.world'] === 500 &&
        onKinds['x.source'] === 1 && onKinds['x.party'] === 1 && !onKinds['x.input'] && !Object.keys(offKinds).length, [onKinds, offKinds]);
}

async function harness(args: string[]): Promise<void> {
    const arg = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] || '' : ''; };
    const pkg = path.resolve(arg('--package')), date = arg('--date'), revision = Number(arg('--revision') || 1), evidence = path.resolve(arg('--evidence'));
    const ctx = newContext();
    run(ctx, SDK_CORE);
    run(ctx, 'LMexpress/challenges/core/live.js');
    const L = runtimeOf(ctx), day = await L.load(date, revision, async () => { run(ctx, pkg); });
    const store = memoryStore(), sched = scheduler(), awards: Award[] = [];
    const t = trackerFor(L, day, store, sched, awards);
    await t.ready;
    const list = JSON.parse(fs.readFileSync(evidence, 'utf8')) as object[];
    for (const e of list) t.push(e);
    await sched.flush();
    await t.stop();
    console.log(JSON.stringify({ view: t.view(), awards: awards.map(a => ({ slot: a.slot, trophies: a.trophies })), record: [...store.days.values()][0] || null }, null, 2));
}

/* #146 LM-MED-TROPHY-DB: the real trophy-browser.js platform(): a ledger connection closed by another
 * tab's upgrade (versionchange) or by the browser (close) is not handed out again; the next openStore
 * opens a live connection, a still-open store stays cached */
/* ---- the HUD's objective rows in their unit (#223, found by the #221 run of the staged Day 6) ---- */
function hudUnitTests(): void {
    const ctx = newContext({});
    run(ctx, 'LMexpress/challenges/sdk/src/platform/browser/trophy-browser.js');
    const B = vm.runInContext('DailyTrophiesBrowser', ctx) as TrophyBrowserServices;
    const labels = { title: 'T', saveFailed: 'S', otherWriter: 'O', storage: 'D', slotOff: 'X' };
    const row = (label: string, current: number, target: number, unit?: string) =>
        unit === undefined ? { label, current, target, done: current >= target } : { label, current, target, done: current >= target, unit };
    /* Day 6 (unit ms), Day 1 slot 5 (an hour and a half), Day 10 / 11 / 17 (unit seconds), a count, a mass and an API 2 row (no unit) */
    const lines = B.hudLines({ date: '01-06', status: 'tracking', slots: [
        { slot: 1, completed: false, disabled: '', progress: [row('Qualified clan play', 0, 1800000, 'ms')] },
        { slot: 4, completed: false, disabled: '', progress: [row('Four members in top ten', 59999, 600000, 'ms'), row('Clan member in first place', 600000, 600000, 'ms')] },
        { slot: 5, completed: false, disabled: '', progress: [row('Time in the Top 10', 3725000, 5400000, 'ms'), row('Best continuous Top 5 time', 61, 300, 'seconds'),
            row('Enemy cells', 7, 100, 'count'), row('Enemy mass', 1234.6, 50000, 'mass'), row('Food eaten', 3.7, 10)] }] }, labels).join('\n');
    const want = ['1★ Qualified clan play: 0:00 / 30:00', '4★ Four members in top ten: 0:59 / 10:00', '4★ Clan member in first place: 10:00 / 10:00 ✓',
        '5★ Time in the Top 10: 1:02:05 / 1:30:00', '5★ Best continuous Top 5 time: 1:01 / 5:00', '5★ Enemy cells: 7 / 100', '5★ Enemy mass: 1234 / 50000', '5★ Food eaten: 3 / 10'];
    check('HU1 the HUD shows a time objective (unit ms or seconds) as m:ss or h:mm:ss, every other unit and an API 2 row as the whole number; never the raw milliseconds',
        want.every(w => lines.indexOf(w) >= 0) && !/1800000|600000|5400000/.test(lines), lines);
    check('HU2 the profile\'s Today view and the HUD share one row text (objectiveText)',
        B.objectiveText(row('Qualified clan play', 0, 1800000, 'ms')) === 'Qualified clan play: 0:00 / 30:00', B.objectiveText(row('Qualified clan play', 0, 1800000, 'ms')));
}

/* ---- #223 the award copy on the player's devices (live-game.js cloudSync, owner 2026-12-13) ----
 * A fake lm-settings server (one record per login and record name), the real live-game.js and
 * trophy-browser.js over the fake IndexedDB. The long timers (1 s and more: the sync's start, the award
 * debounce, the request backstop) are held and fired by the test. */
interface CloudCall { method: string; headers: Record<string, string>; body: string | null; timeout: number | undefined }
/* post: how a write is answered while mode is ok; merge: the deployed record write (#223 DC-R01: under
 * the record's lock, the union by award id, the stored copy of an id kept, the newest 2000, the merged
 * record answered; another scope 409) instead of a plain replace; holdGets: each read is answered
 * (from the record as it was when read) only when the test calls its entry of gated */
interface CloudServer {
    records: Map<string, string>; calls: CloudCall[]; mode: 'ok' | 'fail' | '401' | 'hang'; hung: ((x: unknown) => void)[];
    post: 'ok' | '503' | 'hang'; merge: boolean; holdGets: boolean; holdPosts: boolean; gated: (() => void)[];
}
interface CloudPage { p: Page; login: { user: string; auth: string } | null; fire(ms: number): number; held(): number[] }
type CloudTuple = [number, string, number, number, number, number];
function serverMerge(old: string | undefined, body: string): { status: number; responseText: string } {
    const inc = JSON.parse(body) as { v: number; scope: string; awards: CloudTuple[] };
    if (inc.v !== 1 || typeof inc.scope !== 'string' || !Array.isArray(inc.awards)) return { status: 400, responseText: 'Bad record' };
    const all = new Map<string, CloudTuple>();
    if (old !== undefined && old.trim() !== '') {
        const o = JSON.parse(old) as { v: number; scope: string; awards: CloudTuple[] };
        if (o.v !== 1 || o.scope !== inc.scope) return { status: 409, responseText: 'Record of another scope or format' };
        for (const t of o.awards) if (!all.has(t[0] + '|' + t[1] + '|' + t[2])) all.set(t[0] + '|' + t[1] + '|' + t[2], t);
    }
    for (const t of inc.awards) if (!all.has(t[0] + '|' + t[1] + '|' + t[2])) all.set(t[0] + '|' + t[1] + '|' + t[2], t);
    const list = [...all.values()].sort((a, b) => a[0] !== b[0] ? b[0] - a[0] : a[1] !== b[1] ? (a[1] < b[1] ? 1 : -1) : b[2] - a[2]).slice(0, 2000);
    return { status: 200, responseText: JSON.stringify({ v: 1, scope: inc.scope, awards: list }) };
}
function cloudPage(server: CloudServer, uid: string | null, user: string, base?: Page): CloudPage {
    const p = base || profilePage();
    if (uid !== null) { p.ctx['loggedIn'] = true; p.ctx['agarioUID'] = uid; }
    const later: { id: number; ms: number; fn: () => void }[] = [];
    let ids = 1e6;
    const real = p.ctx['setTimeout'] as typeof timer, realClear = p.ctx['clearTimeout'] as typeof untimer;
    p.ctx['setTimeout'] = (fn: () => void, ms?: number, ...a: unknown[]) => (ms || 0) >= 1000 ? (later.push({ id: ++ids, ms: ms || 0, fn }), ids) : real(fn, ms, ...a);
    p.ctx['clearTimeout'] = (id: number) => { const i = later.findIndex(l => l.id === id); if (i >= 0) later.splice(i, 1); else realClear(id as unknown as ReturnType<typeof setTimeout>); };
    const cp: CloudPage = {
        p, login: { user, auth: 'google:' + user },
        fire(ms) { const due = later.filter(l => l.ms === ms); for (const l of due) { later.splice(later.indexOf(l), 1); l.fn(); } return due.length; },
        held() { return later.map(l => l.ms); }
    };
    p.ctx['LM'] = { settings: {
        cloudLogin: () => cp.login,
        cloudRequest(method: string, headers: Record<string, string>, body: string | null, cb: (x: unknown) => void, timeout?: number) {
            server.calls.push({ method, headers: { ...headers }, body, timeout });
            const key = headers['username'] + '|' + (headers['lm-record'] || '');
            if (server.mode === 'hang' || (method === 'POST' && server.mode === 'ok' && server.post === 'hang')) { server.hung.push(cb); return; }
            if (method === 'GET' && server.mode === 'ok' && server.holdGets) {
                const r = server.records.get(key);
                server.gated.push(() => cb(r === undefined ? { status: 404, responseText: 'Not Found' } : { status: 200, responseText: r }));
                return;
            }
            /* a held write is applied (merged or replaced) when it is released, in the order the test picks */
            if (method === 'POST' && server.mode === 'ok' && server.post === 'ok' && server.holdPosts) {
                server.gated.push(() => {
                    if (!server.merge) { server.records.set(key, String(body)); cb({ status: 200, responseText: 'OK' }); return; }
                    const m = serverMerge(server.records.get(key), String(body));
                    if (m.status === 200) server.records.set(key, m.responseText);
                    cb(m);
                });
                return;
            }
            void Promise.resolve().then(() => {
                if (server.mode === 'fail') { cb(null); return; }
                if (server.mode === '401') { cb({ status: 401, responseText: 'Login not verified' }); return; }
                if (method === 'POST' && server.post === '503') { cb({ status: 503, responseText: 'Service Unavailable' }); return; }
                if (method === 'POST' && server.merge) {
                    const m = serverMerge(server.records.get(key), String(body));
                    if (m.status === 200) server.records.set(key, m.responseText);
                    cb(m);
                    return;
                }
                if (method === 'POST') { server.records.set(key, String(body)); cb({ status: 200, responseText: 'OK' }); return; }
                const r = server.records.get(key);
                cb(r === undefined ? { status: 404, responseText: 'Not Found' } : { status: 200, responseText: r });
            });
        }
    } };
    return cp;
}
function newServer(): CloudServer { return { records: new Map(), calls: [], mode: 'ok', hung: [], post: 'ok', merge: false, holdGets: false, holdPosts: false, gated: [] }; }
const awardIds = (p: Page): string[] => [...((p.idb.data.get('awards') || new Map()) as Map<string, unknown>).keys()].sort();
/* one sync: the open's timer fired, then everything it started has settled */
async function cloudSyncNow(c: CloudPage, open = true): Promise<number> {
    if (open) await c.p.game().profile(line());
    const n = c.fire(3000);
    await quiet();
    await settle();
    await quiet();
    return n;
}
async function cloudTests(): Promise<void> {
    const srv = newServer();
    /* device A: two awards; device B: one other award; the same account (login g1, agario:u1) */
    const A = cloudPage(srv, 'u1', 'g1'), B = cloudPage(srv, 'u1', 'g1');
    storeAwards(A.p, [award('agario:u1', 2027, '06-15', 1, 100), award('agario:u1', 2027, '03-02', 5, 50)]);
    storeAwards(B.p, [award('agario:u1', 2027, '06-14', 2, 70)]);
    const firedA = await cloudSyncNow(A);
    const recKey = 'g1|daily-challenges', rec1 = srv.records.get(recKey) || '';
    const callsA = srv.calls.map(c => c.method).join();
    await cloudSyncNow(B);
    const callsB = srv.calls.slice(2).map(c => c.method).join(), rec2 = JSON.parse(srv.records.get(recKey) || '{}') as { v: number; scope: string; awards: unknown[] };
    const bIds = awardIds(B.p), bDays = (B.p.idb.data.get('days') || new Map()).size;
    const bHist = await daily(B.p).history(null, 50);
    /* A again, after the freshness window: adds B's award and writes nothing (the record already has all of A's) */
    A.p.setWall(Date.UTC(2027, 5, 15, 12) + 11 * 60000);
    const n0 = srv.calls.length;
    await cloudSyncNow(A);
    const callsA2 = srv.calls.slice(n0).map(c => c.method).join(), aIds = awardIds(A.p);
    /* idempotent: B again adds nothing and writes nothing */
    B.p.setWall(Date.UTC(2027, 5, 15, 12) + 11 * 60000);
    const n1 = srv.calls.length, bBefore = JSON.stringify([...(B.p.idb.data.get('awards') as Map<string, unknown>).entries()]);
    await cloudSyncNow(B);
    const callsB2 = srv.calls.slice(n1).map(c => c.method).join(), bAfter = JSON.stringify([...(B.p.idb.data.get('awards') as Map<string, unknown>).entries()]);
    const first = srv.calls[0];
    check('CS1 merge: a profile open syncs the account\'s named record (login headers, lm-record daily-challenges, a 15 s deadline): A writes its 2 awards, B adds them (the union by id, no day record, no toast) and writes the 3, A adds B\'s and writes nothing',
        firedA === 1 && callsA === 'GET,POST' && !!first && first.headers['lm-record'] === 'daily-challenges' && first.headers['lm-auth'] === 'google:g1' && first.headers['username'] === 'g1' && first.timeout === 15000 &&
        JSON.parse(rec1).awards.length === 2 && callsB === 'GET,POST' && rec2.v === 1 && rec2.scope === 'agario:u1' && rec2.awards.length === 3 &&
        bIds.join() === 'agario:u1|2027|03-02|5,agario:u1|2027|06-14|2,agario:u1|2027|06-15|1' && bDays === 0 && bHist.awards.length === 3 &&
        callsA2 === 'GET' && aIds.join() === bIds.join() && !A.p.toasts.length && !B.p.toasts.length,
        [firedA, callsA, first, rec1, callsB, rec2, bIds, bDays, bHist.awards.length, callsA2, aIds, A.p.toasts, B.p.toasts]);
    check('CS2 idempotent: a second sync with nothing new reads once, adds nothing and writes nothing', callsB2 === 'GET' && bAfter === bBefore, [callsB2]);
    /* a stored award is never replaced by the record's copy (other at), and an award is written back a little after it is earned */
    const C = cloudPage(srv, 'u1', 'g1');
    storeAwards(C.p, [award('agario:u1', 2027, '06-15', 1, 999)]);
    await cloudSyncNow(C);
    const cKept = ((C.p.idb.data.get('awards') as Map<string, Record<string, unknown>>).get('agario:u1|2027|06-15|1') || {})['at'];
    check('CS3 a stored award stays as it is (the record\'s copy of the same id does not replace it) and the record\'s other awards are added',
        cKept === 999 && awardIds(C.p).length === 3, [cKept, awardIds(C.p)]);

    /* account isolation */
    const iso = newServer();
    iso.records.set('g1|daily-challenges', JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '06-15', 1, 1, 1, 5]] }));
    const D = cloudPage(iso, 'u2', 'g2');                       /* another account: its own record (none) */
    await cloudSyncNow(D);
    const E = cloudPage(iso, 'u3', 'g1');                       /* a record of another scope under this login */
    await cloudSyncNow(E);
    const eCalls = iso.calls.filter(c => c.headers['username'] === 'g1').map(c => c.method).join();
    const F = cloudPage(iso, null, 'g1');                       /* not logged in to Agar.io: the local scope is never synced */
    await cloudSyncNow(F);
    const G = cloudPage(iso, 'u1', 'g1');                       /* the account changes while the record is read */
    iso.mode = 'hang';
    await G.p.game().profile(line());
    G.fire(3000);
    await quiet();
    G.p.ctx['agarioUID'] = 'u9';
    iso.mode = 'ok';
    const hung = iso.hung.splice(0);
    for (const cb of hung) cb({ status: 200, responseText: iso.records.get('g1|daily-challenges') });
    await quiet(); await settle(); await quiet();
    check('CS4 account isolation: each login reads its own record; a record of another scope is neither merged nor overwritten; the local scope sends nothing; an account change during a sync ends it (nothing merged or written)',
        awardIds(D.p).length === 0 && iso.calls.some(c => c.headers['username'] === 'g2') && !iso.records.has('g2|daily-challenges') &&
        awardIds(E.p).length === 0 && eCalls === 'GET' && JSON.parse(iso.records.get('g1|daily-challenges') || '{}').scope === 'agario:u1' &&
        !iso.calls.some(c => c.headers['username'] === 'g1' && c.method === 'POST') && F.held().length === 0 &&
        hung.length === 1 && awardIds(G.p).length === 0, [awardIds(D.p), eCalls, F.held(), hung.length, awardIds(G.p), iso.calls.map(c => c.headers['username'] + ' ' + c.method)]);

    /* a failing, refusing, slow or corrupt server changes nothing and never holds the profile or a spawn */
    const bad = newServer(), H = cloudPage(bad, 'u1', 'g1');
    storeAwards(H.p, [award('agario:u1', 2027, '06-15', 1, 1)]);
    const hBefore = JSON.stringify([...(H.p.idb.data.get('awards') as Map<string, unknown>).entries()]);
    const outcomes: string[] = [];
    for (const mode of ['fail', '401'] as const) {
        bad.mode = mode;
        H.p.setWall(Date.UTC(2027, 5, 15, 12) + outcomes.length * 11 * 60000);
        const k = bad.calls.length;
        await cloudSyncNow(H);
        outcomes.push(mode + ':' + bad.calls.slice(k).map(c => c.method).join());
    }
    bad.mode = 'ok';
    for (const body of ['{garbage', JSON.stringify({ v: 2, scope: 'agario:u1', awards: [] }), 'x'.repeat(300000)]) {
        bad.records.set('g1|daily-challenges', body);
        H.p.setWall(Date.UTC(2027, 5, 15, 12) + (outcomes.length + 1) * 11 * 60000);
        const k = bad.calls.length;
        await cloudSyncNow(H);
        outcomes.push(body.slice(0, 6) + ':' + bad.calls.slice(k).map(c => c.method).join() + ':' + (bad.records.get('g1|daily-challenges') === body));
    }
    const hMid = JSON.stringify([...(H.p.idb.data.get('awards') as Map<string, unknown>).entries()]);
    /* slow: the record never answers; the profile entry is shown meanwhile, the backstop ends the sync, the next trigger syncs again */
    bad.records.delete('g1|daily-challenges');
    bad.mode = 'hang';
    H.p.setWall(Date.UTC(2027, 5, 15, 12) + 80 * 60000);
    await H.p.game().profile(line());
    H.fire(3000);
    await quiet();
    const el = line();
    await H.p.game().profile(el);
    const shown = el.textContent, pending = bad.hung.length, backstop = H.fire(16000);
    await quiet(); await settle(); await quiet();
    bad.hung.splice(0).forEach(cb => cb({ status: 200, responseText: JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '01-01', 1, 1, 1, 1]] }) }));
    await quiet();
    bad.mode = 'ok';
    H.p.setWall(Date.UTC(2027, 5, 15, 12) + 95 * 60000);
    const k2 = bad.calls.length;
    await cloudSyncNow(H);
    const again = bad.calls.slice(k2).map(c => c.method).join();
    const hAfterIds = awardIds(H.p);
    check('CS5 a failed, refused (401), unreadable, unknown or oversized record changes nothing (no merge, nothing overwritten); a hanging request never holds the profile, its backstop ends the sync (a late answer is ignored) and the next one runs',
        outcomes.join(' ') === 'fail:GET 401:GET {garba:GET:true {"v":2:GET:true xxxxxx:GET:true' && hMid === hBefore &&
        shown === entryText(1, 1, 1, 1, 1) && pending === 1 && backstop === 1 &&
        again === 'GET,POST' && hAfterIds.join() === 'agario:u1|2027|06-15|1' && !H.p.toasts.length,
        [outcomes, hMid === hBefore, shown, pending, backstop, again, hAfterIds]);

    /* bounds: the newest 2000 awards of a long ledger are written (newest first, under 128 KiB), read by pages; a record of more than 2000 adds at most 2000 */
    const big = newServer(), K = cloudPage(big, 'u1', 'g1');
    const many: Award[] = [];
    for (let y = 2024; y <= 2027; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) for (let s = 1; s <= 5; s++) many.push(award('agario:u1', y, (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d, s, 1));
    storeAwards(K.p, many);
    const lists0 = K.p.idb.reads.lists;
    await cloudSyncNow(K);
    const kRec = big.records.get('g1|daily-challenges') || '', kj = JSON.parse(kRec || '{}') as { awards?: [number, string, number][] }, kAw = kj.awards || [];
    const L = cloudPage(big, 'u1', 'g1');
    const tooMany = { v: 1, scope: 'agario:u1', awards: many.slice(0, 2500).map(a => [a.year, a.date, a.slot, a.trophies, 1, 1]) };
    big.records.set('g1|daily-challenges', JSON.stringify(tooMany));
    await cloudSyncNow(L);
    check('CS6 bounds: of ' + many.length + ' awards the newest 2000 are written (newest first, at most 131072 characters), read by pages (never one whole list); a record of 2500 adds at most 2000',
        kAw.length === 2000 && JSON.stringify(kAw[0]) === '[2027,"12-28",5,5,1,1]' && kRec.length <= 131072 && K.p.idb.reads.lists === lists0 &&
        awardIds(L.p).length === 2000, [kAw.length, kAw[0], kRec.length, K.p.idb.reads.lists - lists0, awardIds(L.p).length]);
    const lg = fs.readFileSync(path.join(root, 'LMexpress/challenges/core/live-game.ts'), 'utf8');
    const awardedFn = lg.slice(lg.indexOf('function awarded('), lg.indexOf('function refreshViews('));
    const spawnFn = lg.slice(lg.indexOf('function spawn('), lg.indexOf('/* ---- display ---- */'));
    check('CS7 an award is written back a little after it is earned (debounced, a timer only) and a spawn only starts the timer (no request, no wait on the game path)',
        /cloudSoon\(CLOUD_AWARD_MS\)/.test(awardedFn) && /CLOUD_AWARD_MS = 10000/.test(lg) && /cloudOpen\(\);/.test(spawnFn) && !/await|cloudSync\(|cloudRequest\(/.test(spawnFn),
        [awardedFn.length, spawnFn.length]);
    await cloudReviewTests();
}
/* #223 review 7674885147: DC-R01 two devices at once, DC-R02 a failed write, DC-R03 an account change
 * during a sync, DC-R04 the tracked day's awards from another device after its tracker detached */
const recIds = (srv: CloudServer, key = 'g1|daily-challenges'): string[] => {
    const r = srv.records.get(key);
    return r === undefined ? [] : (JSON.parse(r) as { awards: CloudTuple[] }).awards.map(t => t.slice(0, 3).join('|') + '@' + t[5]).sort();
};
const ledgerOf = (p: Page): string => JSON.stringify([...((p.idb.data.get('awards') || new Map()) as Map<string, unknown>).entries()]);
/* both devices read the record as it is before either writes; then their writes reach the server in
 * the given order (X's first, or Y's first) */
async function crossing(srv: CloudServer, X: CloudPage, Y: CloudPage, yFirst: boolean): Promise<void> {
    srv.holdGets = true; srv.holdPosts = true;
    await X.p.game().profile(line()); await Y.p.game().profile(line());
    X.fire(3000); Y.fire(3000);
    await quiet();
    const gets = srv.gated.splice(0);
    srv.holdGets = false;
    /* X's read answered, its write held; then Y's */
    for (const g of gets) { g(); await quiet(); await settle(); await quiet(); }
    const posts = srv.gated.splice(0);
    srv.holdPosts = false;
    for (const w of yFirst ? posts.slice().reverse() : posts) { w(); await quiet(); await settle(); await quiet(); }
}
async function cloudReviewTests(): Promise<void> {
    /* DC-R01: from the same (empty) record, X and Y write their own award at once */
    const runPair = async (merge: boolean, yFirst: boolean, initial: string | null, x: Award[], y: Award[]) => {
        const srv = newServer();
        srv.merge = merge;
        if (initial !== null) srv.records.set('g1|daily-challenges', initial);
        const X = cloudPage(srv, 'u1', 'g1'), Y = cloudPage(srv, 'u1', 'g1');
        storeAwards(X.p, x); storeAwards(Y.p, y);
        await crossing(srv, X, Y, yFirst);
        return { srv, X, Y, posts: srv.calls.filter(c => c.method === 'POST').length };
    };
    const legacy = await runPair(false, false, null, [award('agario:u1', 2027, '06-15', 1, 11)], [award('agario:u1', 2027, '06-14', 2, 22)]);
    const pair = await runPair(true, false, null, [award('agario:u1', 2027, '06-15', 1, 11)], [award('agario:u1', 2027, '06-14', 2, 22)]);
    const pairIds = recIds(pair.srv), xIds = awardIds(pair.X.p), yIds = awardIds(pair.Y.p);
    check('CS8 DC-R01 two devices write at once from the same empty record: with the deployed merge both awards stay in the shared record (a plain replace kept one); the device that wrote second gets the other\'s award from the answer, no toast',
        recIds(legacy.srv).length === 1 && legacy.posts === 2 && pair.posts === 2 &&
        pairIds.join() === '2027|06-14|2@22,2027|06-15|1@11' && xIds.indexOf('agario:u1|2027|06-15|1') >= 0 && yIds.indexOf('agario:u1|2027|06-14|2') >= 0 &&
        xIds.length === 1 && yIds.length === 2 && !pair.X.p.toasts.length && !pair.Y.p.toasts.length,
        [recIds(legacy.srv), pairIds, xIds, yIds]);
    /* existing awards, overlapping ids, the other order */
    const initial = JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '01-01', 1, 1, 1, 7]] });
    const xs = [award('agario:u1', 2027, '01-01', 1, 99), award('agario:u1', 2027, '06-10', 2, 10)];
    const ys = [award('agario:u1', 2027, '06-10', 2, 20), award('agario:u1', 2027, '06-11', 3, 30)];
    const over = await runPair(true, true, initial, xs, ys);
    const oIds = recIds(over.srv), xLed = (over.X.p.idb.data.get('awards') as Map<string, Record<string, unknown>>);
    check('CS9 DC-R01 with stored awards and overlapping ids, the second device first: one copy per id, the stored copy of an id kept (01-01 at 7), the first write\'s copy of 06-10 (Y, at 20), Y\'s 06-11 added; X\'s own copies stay as they are',
        oIds.join() === '2027|01-01|1@7,2027|06-10|2@20,2027|06-11|3@30' &&
        (xLed.get('agario:u1|2027|01-01|1') || {})['at'] === 99 && (xLed.get('agario:u1|2027|06-10|2') || {})['at'] === 10,
        [oIds, [...xLed.keys()]]);
    /* failed writes: nothing stored, both ledgers unchanged, both keep their write due */
    const fsrv = newServer();
    fsrv.merge = true; fsrv.post = '503';
    const FX = cloudPage(fsrv, 'u1', 'g1'), FY = cloudPage(fsrv, 'u1', 'g1');
    storeAwards(FX.p, [award('agario:u1', 2027, '06-15', 1, 1)]); storeAwards(FY.p, [award('agario:u1', 2027, '06-14', 2, 2)]);
    const fxB = ledgerOf(FX.p), fyB = ledgerOf(FY.p);
    await crossing(fsrv, FX, FY, false);
    check('CS10 DC-R01 failed writes (503) at once: the record stays absent, both local ledgers are unchanged and both keep their write due (a retry timer)',
        !fsrv.records.has('g1|daily-challenges') && ledgerOf(FX.p) === fxB && ledgerOf(FY.p) === fyB && FX.held().indexOf(30000) >= 0 && FY.held().indexOf(30000) >= 0,
        [fsrv.calls.map(c => c.method), FX.held(), FY.held()]);

    /* DC-R02: the read works, the write fails (503, then a timeout): not synced, retried by the timer, then accepted */
    const r2 = newServer(), H = cloudPage(r2, 'u1', 'g1');
    r2.merge = true; r2.post = '503';
    storeAwards(H.p, [award('agario:u1', 2027, '06-15', 1, 1)]);
    await cloudSyncNow(H);
    const c503 = r2.calls.map(c => c.method).join(), held503 = H.held().join();
    await H.p.game().profile(line());                                        /* reopened: the retry timer stays the one sync due */
    const heldReopen = H.held().join();
    r2.post = 'hang';
    H.fire(30000);
    await quiet();
    const hungPost = r2.hung.length, backstop = H.fire(16000);
    await quiet(); await settle(); await quiet();
    const heldTimeout = H.held().join();
    r2.post = 'ok';
    const k = r2.calls.length;
    H.fire(60000);
    await quiet(); await settle(); await quiet();
    const accepted = r2.calls.slice(k).map(c => c.method).join(), recH = recIds(r2);
    await H.p.game().profile(line());                                        /* now synced: no sync is started */
    const heldFresh = H.held().join();
    /* a server that keeps failing: the timer tries at most 4 times (30, 60, 120, 240 s), then waits for a trigger */
    const r2b = newServer(), J = cloudPage(r2b, 'u1', 'g1');
    r2b.mode = 'fail';
    storeAwards(J.p, [award('agario:u1', 2027, '06-15', 1, 1)]);
    await cloudSyncNow(J);
    const tries: string[] = [];
    for (const ms of [30000, 60000, 120000, 240000]) { tries.push(String(J.fire(ms))); await quiet(); await settle(); await quiet(); }
    check('CS11 DC-R02 a read that works and a write refused (503) or timed out leave the scope unsynced: the same timer retries (30 s, then 60 s), a reopen adds no sync, the accepted write stores the award and only then is the scope synced; a failing server is retried at most 4 times',
        c503 === 'GET,POST' && held503 === '30000' && heldReopen === '30000' && hungPost === 1 && backstop === 1 && heldTimeout === '60000' &&
        accepted === 'GET,POST' && recH.join() === '2027|06-15|1@1' && heldFresh === '' &&
        tries.join() === '1,1,1,1' && J.held().length === 0 && r2b.calls.length === 5,
        [c503, held503, heldReopen, hungPost, backstop, heldTimeout, accepted, recH, heldFresh, tries, J.held(), r2b.calls.length]);

    /* DC-R03: A's sync runs, the account changes to B and the profile opens: B syncs once after it, with B's login only */
    const r3 = newServer();
    r3.records.set('g1|daily-challenges', JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '06-15', 1, 1, 1, 5]] }));
    r3.records.set('g2|daily-challenges', JSON.stringify({ v: 1, scope: 'agario:u2', awards: [[2027, '06-14', 2, 2, 1, 6]] }));
    const M = cloudPage(r3, 'u1', 'g1');
    const toB = () => { M.p.ctx['agarioUID'] = 'u2'; M.login = { user: 'g2', auth: 'google:g2' }; };
    r3.mode = 'hang';
    await M.p.game().profile(line());
    M.fire(3000);
    await quiet();
    toB();
    await M.p.game().profile(line());
    await M.p.game().profile(line());                                        /* repeated opens: still one follow-up */
    const heldBusy = M.held().filter(ms => ms !== 16000).join();       /* (16000: the hanging read's backstop) */
    r3.mode = 'ok';
    r3.hung.splice(0).forEach(cb => cb({ status: 200, responseText: r3.records.get('g1|daily-challenges') }));
    await quiet(); await settle(); await quiet();
    const heldAfterA = M.held().join(), fired = M.fire(3000);
    await quiet(); await settle(); await quiet();
    const bCalls = r3.calls.map(c => c.headers['username'] + ' ' + c.method).join(), mIds = awardIds(M.p);
    /* A -> B -> A: A's sync completes for A, nothing for B, no second sync */
    const N = cloudPage(r3, 'u1', 'g1');
    const nToB = () => { N.p.ctx['agarioUID'] = 'u2'; N.login = { user: 'g2', auth: 'google:g2' }; };
    const nToA = () => { N.p.ctx['agarioUID'] = 'u1'; N.login = { user: 'g1', auth: 'google:g1' }; };
    const n0 = r3.calls.length;
    r3.mode = 'hang';
    await N.p.game().profile(line());
    N.fire(3000);
    await quiet();
    nToB(); await N.p.game().profile(line()); nToA(); await N.p.game().profile(line());
    r3.mode = 'ok';
    r3.hung.splice(0).forEach(cb => cb({ status: 200, responseText: r3.records.get('g1|daily-challenges') }));
    await quiet(); await settle(); await quiet();
    const abaHeld = N.held().join(), abaCalls = r3.calls.slice(n0).map(c => c.headers['username'] + ' ' + c.method).join(), nIds = awardIds(N.p);
    /* logout during the sync: it ends, no follow-up */
    const O = cloudPage(r3, 'u1', 'g1');
    const o0 = r3.calls.length;
    r3.mode = 'hang';
    await O.p.game().profile(line());
    O.fire(3000);
    await quiet();
    O.p.ctx['loggedIn'] = false; O.p.ctx['agarioUID'] = null; O.login = null;
    await O.p.game().profile(line());
    r3.mode = 'ok';
    r3.hung.splice(0).forEach(cb => cb({ status: 200, responseText: r3.records.get('g1|daily-challenges') }));
    await quiet(); await settle(); await quiet();
    const outHeld = O.held().join(), outCalls = r3.calls.slice(o0).length, oIds2 = awardIds(O.p);
    check('CS12 DC-R03 an account change and profile opens during a sync: A\'s sync ends unmerged, B syncs once afterwards with B\'s own login and record (no click or spawn); A->B->A completes A only with no second sync; a logout ends it with no follow-up; no account\'s awards reach another',
        heldBusy === '' && heldAfterA === '3000' && fired === 1 && bCalls === 'g1 GET,g2 GET' && mIds.join() === 'agario:u2|2027|06-14|2' &&
        abaHeld === '' && abaCalls === 'g1 GET' && nIds.join() === 'agario:u1|2027|06-15|1' &&
        outHeld === '' && outCalls === 1 && oIds2.length === 0 &&
        JSON.parse(r3.records.get('g1|daily-challenges') || '{}').scope === 'agario:u1' && JSON.parse(r3.records.get('g2|daily-challenges') || '{}').scope === 'agario:u2',
        [heldBusy, heldAfterA, fired, bCalls, mIds, abaHeld, abaCalls, nIds, outHeld, outCalls, oIds2]);

    /* DC-R04: device A earned today's slot 3; B tracks today (06-15): the award waits for B's tracker, then appears once after it detaches */
    const r4 = newServer();
    r4.records.set('g1|daily-challenges', JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '06-15', 3, 3, 1, 5], [2027, '06-01', 1, 1, 1, 4]] }));
    const tracked = (): CloudPage => {
        const c = cloudPage(r4, 'u1', 'g1', page([{ date: '06-15', revision: 1 }], 'none'));
        c.p.ctx['lmT'] = vars;
        return c;
    };
    const T = tracked();
    T.p.conn.play = true; T.p.conn._lmLife = 1;
    T.p.game().spawn(T.p.conn);
    await until(() => !!T.p.hooks());
    await quiet();
    const t0 = r4.calls.length;
    T.fire(3000);                                                            /* the spawn's sync */
    await quiet(); await settle(); await quiet();
    const whileTracked = awardIds(T.p), heldTracked = T.held().indexOf(3000) >= 0;
    await T.p.game().stop();
    await quiet();
    const followed = T.fire(3000);
    await quiet(); await settle(); await quiet();
    const afterIds = awardIds(T.p), tCalls = r4.calls.slice(t0).map(c => c.method).join(), again4 = T.fire(3000);
    const tDays = (T.p.idb.data.get('days') || new Map()) as Map<string, unknown>;
    /* the account changes before the tracker detaches: nothing is added for the old account */
    const U = tracked();
    U.p.conn.play = true; U.p.conn._lmLife = 1;
    U.p.game().spawn(U.p.conn);
    await until(() => !!U.p.hooks());
    await quiet();
    U.fire(3000);
    await quiet(); await settle(); await quiet();
    U.p.ctx['agarioUID'] = 'u9';
    const u0 = r4.calls.length;
    await U.p.game().stop();
    await quiet();
    const uFired = U.fire(3000);
    await quiet(); await settle(); await quiet();
    check('CS13 DC-R04 another device\'s award of the tracked day waits for the tracker (never inserted under it), then one sync after the tracker detaches adds it once (no toast, no day record changed, no further sync); an account change before the detach drops the follow-up',
        whileTracked.join() === 'agario:u1|2027|06-01|1' && !heldTracked && followed === 1 && afterIds.join() === 'agario:u1|2027|06-01|1,agario:u1|2027|06-15|3' &&
        tCalls === 'GET,GET' && again4 === 0 && !T.p.toasts.some(t => /^success:/.test(t)) && ![...tDays.keys()].some(d => /\|06-15\|3$/.test(d)) &&
        uFired === 0 && r4.calls.length === u0 && awardIds(U.p).join() === 'agario:u1|2027|06-01|1',
        [whileTracked, heldTracked, followed, afterIds, tCalls, again4, T.p.toasts, [...tDays.keys()], uFired, r4.calls.length - u0, awardIds(U.p)]);

    /* #251 DC-251-R08 (with #238 DC-R04): the tracker stops while a sync's read is out; its final write is still pending
     * when the answer comes. The tracked day's award from another device waits for that write and the stop (never inserted
     * under the retiring tracker), another day's award is added at once (no global freeze); a second stop() meanwhile
     * neither settles nor releases the held award; once the write committed, one sync adds it, exactly once, no toast */
    r4.records.set('g1|daily-challenges', JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '06-15', 3, 3, 1, 5], [2027, '06-01', 1, 1, 1, 4]] }));
    const V = tracked();
    V.p.conn.play = true; V.p.conn._lmLife = 1;
    V.p.game().spawn(V.p.conn);
    await until(() => !!V.p.hooks());
    await quiet();
    r4.holdGets = true;
    const v0 = r4.calls.length;
    V.fire(3000);                                                            /* the spawn's sync: its read is held */
    await quiet();
    let finish: () => void = () => undefined;
    V.p.idb.state.hold = (mode, names) => mode === 'readwrite' && names.indexOf('days') >= 0 ? new Promise<void>(r => { finish = () => { V.p.idb.state.hold = undefined; r(); }; }) : null;
    let vDone1 = false, vDone2 = false;
    void V.p.game().stop().then(() => { vDone1 = true; });
    await quiet();
    r4.holdGets = false;
    r4.gated.splice(0).forEach(g => g());                                    /* the read answers while the final write is pending */
    await quiet(); await settle(); await quiet();
    const duringIds = awardIds(V.p);
    void V.p.game().stop().then(() => { vDone2 = true; });
    await quiet();
    const duringHeld = V.held().indexOf(3000) >= 0, pendingBoth = !vDone1 && !vDone2;
    finish();
    await until(() => vDone1 && vDone2, 5000);
    await quiet();
    const vFollowed = V.fire(3000);
    await quiet(); await settle(); await quiet();
    const vAfter = awardIds(V.p), vAgain = V.fire(3000);
    check('CS14 DC-251-R08 (#251, #238 DC-R04) a sync answering while the stopping tracker\'s final write is pending: the tracked day\'s award from another device waits (another day\'s is added at once); a second stop() neither settles nor releases it; after the write and the stop, one sync adds it exactly once (no toast, no further sync)',
        duringIds.join() === 'agario:u1|2027|06-01|1' && !duringHeld && pendingBoth && vFollowed === 1 &&
        vAfter.join() === 'agario:u1|2027|06-01|1,agario:u1|2027|06-15|3' && vAgain === 0 && !V.p.toasts.some(t => /^success:/.test(t)) && r4.calls.length - v0 === 2,
        [duringIds, duringHeld, pendingBoth, vDone1, vDone2, vFollowed, vAfter, vAgain, V.p.toasts, r4.calls.slice(v0).map(c => c.method)]);
    await V.p.game().stop();

    /* #251 DC-251-R09: UTC midnight with a successor. June 15 is tracked; a sync's read is out; a spawn after midnight starts
     * June 16's activation while June 15's final write is still pending, and the read answers then. June 1 is added at
     * once, June 15 (still stopping) and June 16 (activating) wait. When June 15's write is done, one sync adds June 15
     * exactly once while June 16 goes on tracking (no profile open, no new life); June 16's own award stays held, and with
     * only it left no further read is scheduled. An account change before June 15's write drops the follow-up */
    const r5 = newServer();
    const rec5 = (): string => JSON.stringify({ v: 1, scope: 'agario:u1', awards: [[2027, '06-16', 2, 2, 1, 6], [2027, '06-15', 3, 3, 1, 5], [2027, '06-01', 1, 1, 1, 4]] });
    const caps5 = ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass'];
    const night = async (): Promise<{ R: CloudPage; ids: string[]; finish: () => void; r0: number }> => {
        r5.records.set('g1|daily-challenges', rec5());
        const R = cloudPage(r5, 'u1', 'g1', page([{ date: '06-15', revision: 1 }, { date: '06-16', revision: 1 }], 'none', caps5));
        R.p.ctx['lmT'] = vars;
        R.p.setWall(Date.UTC(2027, 5, 15, 23, 59, 50));
        const ra = own(R.p, 95, 50);
        R.p.conn.play = true; R.p.conn._lmLife = 1;
        R.p.game().spawn(R.p.conn);
        await until(() => !!R.p.hooks() && R.p.loads.indexOf('trophyDay:06-15/r1') >= 0);
        await quiet();
        R.p.packet(h => { h.eat(R.p.conn, 95, ra, 1500, { id: 1500, targetSize: 10, size: 10, isFood: true }); });
        await settle();
        r5.holdGets = true;
        const r0 = r5.calls.length;
        R.fire(3000);                                                        /* the spawn's sync: its read is held */
        await quiet();
        let fin: () => void = () => undefined;
        R.p.idb.state.hold = (mode, names) => mode === 'readwrite' && names.indexOf('days') >= 0 ? new Promise<void>(r => { fin = () => { R.p.idb.state.hold = undefined; r(); }; }) : null;
        R.p.ctx['lmTrophyFixtureDate'] = '06-16';
        R.p.setWall(Date.UTC(2027, 5, 16, 0, 0, 5));
        R.p.conn._lmLife = 2;
        R.p.game().spawn(R.p.conn);                                          /* a new life after midnight: June 16 activates */
        await quiet();
        r5.holdGets = false;
        r5.gated.splice(0).forEach(g => g());                                /* the read answers while June 15's final write is pending */
        await quiet(); await settle(); await quiet();
        return { R, ids: awardIds(R.p), finish: () => fin(), r0 };
    };
    const n1 = await night();
    const nDuring = n1.ids;
    n1.finish();
    await until(() => { const l = daily(n1.R.p).live(); return !!l && l.date === '06-16' && l.state === 'tracking'; }, 5000);
    await quiet();
    const nFollowed = n1.R.fire(3000);
    await quiet(); await settle(); await quiet();
    const nAfter = awardIds(n1.R.p), nLive = daily(n1.R.p).live(), nAgain = n1.R.fire(3000);
    await n1.R.p.game().profile(line());                                     /* a profile open right after: still fresh, nothing more */
    const nOpen = n1.R.fire(3000), nGets = r5.calls.slice(n1.r0).map(c => c.method).join();
    check('CS15 DC-251-R09 (#251, #238 DC-R04) a spawn after UTC midnight activates June 16 while June 15\'s final write is pending: June 1 is added at once, June 15 and June 16 wait; once June 15\'s write is done one sync adds June 15 exactly once while June 16 keeps tracking (no profile open, no new life), June 16\'s own award stays held, no further read, no toast',
        nDuring.join() === 'agario:u1|2027|06-01|1' && nFollowed === 1 && nAfter.join() === 'agario:u1|2027|06-01|1,agario:u1|2027|06-15|3' &&
        !!nLive && nLive.date === '06-16' && nLive.state === 'tracking' && nAgain === 0 && nOpen === 0 && nGets === 'GET,GET' && !n1.R.p.toasts.some(t => /^success:/.test(t)),
        [nDuring, nFollowed, nAfter, nLive, nAgain, nOpen, nGets, n1.R.p.toasts]);
    await n1.R.p.game().stop();
    /* the account changes while June 15's write is pending: nothing is added for the old account, no follow-up */
    const n2 = await night();
    n2.R.p.ctx['agarioUID'] = 'u9';
    n2.finish();
    await until(() => !daily(n2.R.p).live() || daily(n2.R.p).live()!.date === '06-16', 5000);
    await quiet(); await settle(); await quiet();
    const n2Fired = n2.R.fire(3000);
    await quiet(); await settle(); await quiet();
    check('CS15b DC-251-R09 an account change before June 15\'s write completes drops its held award: no follow-up sync, nothing added for the old account',
        n2.ids.join() === 'agario:u1|2027|06-01|1' && n2Fired === 0 && awardIds(n2.R.p).join() === 'agario:u1|2027|06-01|1' && r5.calls.slice(n2.r0).length === 1,
        [n2.ids, n2Fired, awardIds(n2.R.p), r5.calls.slice(n2.r0).map(c => c.method)]);
    await n2.R.p.game().stop();
}

async function trophyDbCloseTests(): Promise<void> {
    const idb = fakeIndexedDB({ fail: false });
    let opens = 0;
    /* the fake hands out one database object: each open sets its handlers again */
    type Db = { onversionchange?: (() => void) | null; onclose?: (() => void) | null };
    let last: { result: unknown } | null = null;
    const counting = { open(name: string) { opens++; const r = idb.open(name); last = r; return r; } };
    const ctx = newContext({ indexedDB: counting, IDBKeyRange: { bound: (lower: string, upper: string, lowerOpen?: boolean, upperOpen?: boolean) => ({ lower, upper, lowerOpen: !!lowerOpen, upperOpen: !!upperOpen }) } });
    run(ctx, 'LMexpress/challenges/sdk/src/platform/browser/trophy-browser.js');
    const B = vm.runInContext('DailyTrophiesBrowser', ctx) as { platform(o: object): { openStore(): Promise<object> } };
    const P = B.platform({ session: 's', resolveDay() { return null; }, onAward() { }, onChange() { } });
    const fire = (k: 'onversionchange' | 'onclose') => { const db = last && last.result as Db | undefined; const h = db && db[k]; if (h) h(); };
    const s1 = await P.openStore(), s1b = await P.openStore();
    fire('onversionchange');                                        /* another tab upgrades the database */
    const s2 = await P.openStore();
    fire('onclose');                                                /* the browser closes the connection */
    const s3 = await P.openStore();
    check('TDB a closed trophy ledger connection is dropped: the next openStore opens again; an open store stays cached',
        s1 === s1b && s2 !== s1 && s3 !== s2 && opens === 3, { opens, same: s1 === s1b, s2new: s2 !== s1, s3new: s3 !== s2 });
}

(async function main() {
    const args = process.argv.slice(2);
    if (args.indexOf('--package') >= 0) { await harness(args); return; }
    await runtimeTests();
    await collectorTests();
    await publishedTests();
    await partyLocalCandidateTests();
    await pureSkillTests();
    await teamsMultiboxTests();
    await rolloverDoneTests();
    await todaySnapshotTests();
    await readinessTests();
    await activationRetryTests();
    await relayClaimTests();
    await certificationTests();
    await profileTests();
    await cloudTests();
    await noticeTests();
    await trophyDbCloseTests();
    hudUnitTests();
    await familyTests();
    await deviceTests();
    await finalObservedTests();
    sourceTests();
    console.log(fail ? fail + ' FAILED' : 'all live trophy checks passed');
    process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
