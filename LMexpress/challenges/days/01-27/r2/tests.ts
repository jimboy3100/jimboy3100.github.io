'use strict';
const __cov = (require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule).coverage(); // #223: every slot completed by an executed scenario
/* The Art of Defense (category 01-27 r2, #238 DC-C05: the running attempts are shown after the durable rows,
 * never stored; the checks marked C05, the migration of a revision 1 checkpoint and its refusal of a revision 2
 * one). Revision 1's checks (rules unchanged): positive and negative fixtures for all five trials.
 * Run from the repository root: node LMexpress/challenges/days/01-27/r2/tests.js */
import fs = require('node:fs'); import path = require('node:path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, p), 'utf8');
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = Readonly<Record<'instinct' | 'formation' | 'fortress' | 'counter' | 'legend', number>>;
/* an own cell: [id, mass, x] */
type Own = [string, number, number];
interface SendOptions {
    cells?: Own[]; deltas?: readonly TrophyCellDelta[]; combat?: readonly TrophyCombatEat[]; consumption?: readonly TrophyConsumption[]; births?: number; dt?: number;
    gap?: boolean; missing?: boolean; units?: number; party?: boolean; mode?: string; eligible?: boolean; continuity?: boolean; revision?: number; skip?: boolean;
    border?: TrophySourceProfile['border'];
}
async function run() {
    const sdk = (new Function(read('../../../sdk/src/core/trophy-core.js') + '\nreturn DailyTrophies;') as () => TrophySdkGlobal)();
    const adapter = (new Function('DailyTrophies', read('../../../sdk/adapters/legend-mod/legend-mod-adapter.js') + '\nreturn LMTrophyAdapter;') as (C: TrophySdkGlobal) => LmTrophyAdapterApi)(sdk);
    const day = await sdk.loadDay('01-27', 2, async () => (new Function('DailyTrophies', read('day.js')) as (C: TrophySdkGlobal) => void)(__cov.proxy(sdk)));
    const desc = JSON.parse(read('description.json')) as TrophyKitDescription;
    let passed = 0;
    function eq(label: string, actual: unknown, expected: unknown) { if (actual !== expected) throw Error(label + ': ' + actual + ' != ' + expected); passed++; }
    eq('Legend Mod negotiation (agario.ffa)', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, adapter.mode).ok, true);
    eq('no Party negotiation', sdk.negotiate(day.requiredCapabilities, adapter.descriptor, 'agario.party').ok, false);
    eq('observe.source revision 2 (the map border, contract 1.11.0) required', JSON.stringify(day.requiredCapabilities.filter(x => x.minimumRevision > 1)), JSON.stringify([{ id: 'observe.source', minimumRevision: 2 }]));
    eq('refused by an adapter below minor 11', sdk.negotiate(day.requiredCapabilities, { ...adapter.descriptor, supportedMinor: 10 }, adapter.mode).ok, false);
    eq('description capability parity', JSON.stringify(day.requiredCapabilities.map(x => x.id)), JSON.stringify(desc.capabilities));
    eq('description api 3, five trials', desc.apiVersion === 3 && desc.date === '01-27' && desc.revision === 2 && desc.trials.length === 5 &&
        desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title && t.instructions), true);

    /* Own cells: [id, mass, x]; r = 10 * sqrt(mass). A hostile: delta(id, mass, x). Frames 1 s apart by default.
     * The map border (observe.source revision 2) is Agar.io's canonical one unless a test names another. */
    const MAP = { minX: -7071, minY: -7071, maxX: 7071, maxY: 7071 };
    const radius = (m: number) => Math.sqrt(m * 100);
    const delta = (id: string, mass: number, x: number, change: TrophyCellDelta['change'] = 'update', owner: string | null = null): TrophyCellDelta => ({ id, change, type: 'player', owner, x, y: 0, r: radius(mass), mass });
    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const m = day.create(cp);
        let seq = 0, at = 0, stream = 1, last: TrophyDayFrame | null = null, own: Own[] = [['a', 100, 0]];
        function send({ cells = own, deltas = [], combat = [], consumption = [], births = 0, dt = 1000, gap = false, missing = false, units = 1, party = false,
            mode = ':ffa', eligible = true, continuity = true, revision = 1, skip = false, border = MAP }: SendOptions = {}) {
            own = cells;
            if (gap) stream++;
            seq += skip ? 2 : 1; at += dt;
            const life = 'life', mass = own.reduce((s, c) => s + c[1], 0), first = seq === 1 || gap;
            last = { kind: 'frame', version: 1, stream: 's' + stream, life, localLife: life, ownedLives: units === 1 ? [life] : [life, 'unit'], seq, at, eligible, continuity,
                spawnConfirmed: seq === 1,
                world: { mass, count: own.length, births, intervalMs: first || dt > 1000 ? 0 : dt, cells: own.map(c => ({ id: c[0], owner: life, mass: c[1] })) },
                consumption, combat,
                observed: { incomplete: missing ? [{ family: 'observe.cell-deltas', reason: 'missing' }] : [],
                    source: { revision, game: 'agario', protocol: 'p', mode, cellsMax: 16, features: ['virus', 'split', 'merge'], border },
                    units: [{ life, earning: true, state: 'alive', input: true, cells: own.length, mass }],
                    ownCells: own.map(c => ({ id: c[0], x: c[2], y: 0, r: radius(c[1]), mass: c[1] })), cells: deltas,
                    party: { mode, token: party, relayClaims: 0, membership: 'unknown' } } };
            return m.acceptMask(last);
        }
        const idle = (n: number, opts: SendOptions = {}) => { for (let i = 0; i < n; i++) send(opts); };
        return { m, send, idle, repeat: () => m.acceptMask(last!), p: () => m.checkpoint().data as Progress };
    }
    const capture = (victim: string, mass = 300): TrophyCombatEat => ({ kind: 'enemy', victim, eater: 'a', victimOwner: 'remote-' + victim, eaterOwner: 'life', mass });
    const merge = (victim: string, eater: string): TrophyCombatEat => ({ kind: 'merge', victim, eater, victimOwner: 'life', eaterOwner: 'life', mass: 100 });
    const loss: TrophyCombatEat = { kind: 'loss', victim: 'z', eater: 'q', victimOwner: 'life', eaterOwner: 'remote-q', mass: 100 };
    let d: ReturnType<typeof driver>;

    // Slot 1: own cell of 100 (r 100); a hostile of 400 (r 200) within 600 threatens it.
    d = driver(); d.send(); d.send({ deltas: [delta('h1', 400, 600)] }); d.idle(9); eq('9 s kept is not yet a survival', d.p().instinct, 0);
    d.send(); eq('10 s kept', d.p().instinct, 1);
    d = driver(); d.send(); for (let i = 1; i <= 5; i++) { d.send({ deltas: [delta('h' + i, 400, 500)] }); d.idle(10); } eq('defensive instinct', d.p().instinct, 5);
    eq('slot 1 complete', d.m.progress(1)[0].done, true);
    const bads: [string, SendOptions][] = [['mass below twice', { deltas: [delta('h', 199, 400)] }], ['outside two combined radii', { deltas: [delta('h', 400, 601)] }],
        ['own unit cell is no hostile', { deltas: [delta('h', 400, 500, 'update', 'life')] }], ['removed hostile', { deltas: [delta('h', 400, 500, 'removed')] }],
        ['incomplete family', { deltas: [delta('h', 400, 500)], missing: true }], ['party', { deltas: [delta('h', 400, 500)], party: true }],
        ['multibox', { deltas: [delta('h', 400, 500)], units: 2 }], ['not FFA', { deltas: [delta('h', 400, 500)], mode: ':teams' }]];
    bads.push(['no map border yet', { deltas: [delta('h', 400, 500)], border: null }],
        ['own cell outside the border (another frame)', { deltas: [delta('h', 400, 500)], border: { ...MAP, minX: 100 } }]);
    for (const [label, bad] of bads) { d = driver(); d.send(); d.send(bad); d.idle(11); eq('no threat: ' + label, d.p().instinct, 0); }
    d = driver(); d.send(); d.send({ deltas: [delta('h', 200, 400)] }); d.idle(10); eq('exactly twice the mass', d.p().instinct, 1);
    d = driver(); d.send({ cells: [['a', 100, 6600]] }); d.send({ cells: [['a', 100, 6600]], deltas: [delta('h', 400, 7100)] }); d.idle(11, { cells: [['a', 100, 6600]] });
    eq('a hostile centre outside the border is no hostile', d.p().instinct, 0);
    d = driver(); d.send({ cells: [['a', 100, 6600]] }); d.send({ cells: [['a', 100, 6600]], deltas: [delta('h', 400, 7071)] }); d.idle(10, { cells: [['a', 100, 6600]] });
    eq('a hostile centre on the border threatens', d.p().instinct, 1);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ border: null }); d.idle(7); eq('a frame without border ends it', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ cells: [['b', 100, 0]] }); d.idle(7); eq('another fragment is not the threatened one', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ dt: 1001 }); d.idle(7); eq('a frame over 1 s ends it', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ gap: true }); d.idle(7); eq('a new stream ends it', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ skip: true }); d.idle(7); eq('a sequence gap ends it', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d.send({ revision: 2 }); d.idle(7); eq('a new source revision ends it', d.p().instinct, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(4); d = driver(d.m.checkpoint()); d.idle(8); eq('restore cannot stitch a survival', d.p().instinct, 0);
    d = driver(); d.send(); for (let i = 0; i < 3; i++) { d.send({ deltas: [delta('h', 400, 500)] }); d.idle(10); d.send({ deltas: [delta('h', 400, 5000)] }); d.idle(10); }
    eq('the same threatening cell counts once', d.p().instinct, 1);
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); eq('a repeated message changes nothing', d.repeat(), 0);

    // Slot 2: exactly four cells kept 20 s from a dangerous encounter, three times.
    const four: Own[] = [['a', 100, 0], ['b', 100, 0], ['c', 100, 0], ['e', 100, 0]];
    function formation(d: ReturnType<typeof driver>, hostile: string, opts: SendOptions = {}) { d.send({ cells: four, deltas: [delta(hostile, 400, 500)] }); d.idle(19, { cells: four }); return d.send({ cells: four, ...opts }); }
    d = driver(); d.send({ cells: four }); formation(d, 'h1'); eq('one formation', d.p().formation, 1);
    formation(d, 'h2'); eq('slot 2 bit', formation(d, 'h3') & 2, 2); eq('protective formation', d.p().formation, 3);
    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(18, { cells: four }); d.send({ cells: four }); eq('19 s', d.p().formation, 0);
    d = driver(); d.send({ cells: four }); formation(d, 'h', { combat: [loss] }); eq('a loss breaks the formation', d.p().formation, 0);
    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(5, { cells: four }); d.send({ cells: [['a', 100, 0], ['b', 100, 0], ['c', 100, 0], ['f', 100, 0]], births: 1 }); d.idle(15, { cells: four });
    eq('another set of four cells breaks it', d.p().formation, 0);
    d = driver(); d.send({ cells: [...four, ['f', 100, 0]] }); d.send({ cells: [...four, ['f', 100, 0]], deltas: [delta('h', 400, 500)] }); d.idle(21, { cells: [...four, ['f', 100, 0]] }); eq('five cells are not four', d.p().formation, 0);
    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(25, { cells: four, deltas: [delta('h', 400, 500)] }); d.idle(10, { cells: four, deltas: [delta('h', 400, 500)] });
    eq('one encounter that stays is one formation', d.p().formation, 1);
    d.send({ cells: four, deltas: [delta('h', 400, 2000)] }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(20, { cells: four });
    eq('the same cell after clearing and its cooldown is a new encounter', d.p().formation, 2);
    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(2, { cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 2000)] }); d.idle(20, { cells: four }); eq('clear before 20 s still counts (the threat began it)', d.p().formation, 1);
    d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(20, { cells: four }); eq('cooldown over, cell clear: next encounter', d.p().formation, 2);

    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.send({ cells: [['a', 100, 0], ['b', 100, 0], ['c', 100, 0], ['f', 100, 0]], births: 1 });
    d.send({ cells: four, deltas: [delta('h', 400, 2000)] }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(25, { cells: four, deltas: [delta('h', 400, 500)] });
    eq('the same cell back within 10 s of its encounter is no new encounter', d.p().formation, 0);
    // Slot 3: at least eight of the same cells for 60 s with three different hostiles.
    const eight: Own[] = Array.from({ length: 8 }, (_, i) => ['c' + i, 100, 0]);
    function fortress(d: ReturnType<typeof driver>, threats: number, seconds: number, opts: SendOptions = {}) {
        d.send({ cells: eight });
        for (let s = 1; s <= seconds; s++) d.send({ cells: eight, deltas: s <= threats ? [delta('h' + s, 400, 500)] : [], ...(s === 30 ? opts : {}) });
    }
    d = driver(); fortress(d, 3, 59); eq('59 s', d.p().fortress, 0); d.send({ cells: eight }); eq('fortress', d.p().fortress, 1);
    d = driver(); fortress(d, 2, 70); eq('two threats', d.p().fortress, 0);
    d = driver(); fortress(d, 3, 70, { cells: eight.slice(0, 7), combat: [loss] }); eq('seven cells left', d.p().fortress, 0);
    d = driver(); d.send({ cells: [...eight, ['n', 100, 0]] }); for (let s = 1; s <= 60; s++) d.send({ cells: eight.concat(s < 30 ? [['n', 100, 0]] : []), combat: s === 30 ? [merge('n', 'c0')] : [], deltas: s <= 3 ? [delta('h' + s, 400, 500)] : [] });
    eq('a merge of a ninth cell keeps eight original cells', d.p().fortress, 1);
    d = driver(); fortress(d, 3, 70, { dt: 1500 }); eq('a frame gap ends the run', d.p().fortress, 0);

    // Slot 4: a survived threat, then that same cell eaten within 60 s.
    function counter(d: ReturnType<typeof driver>, id: string, wait: number, opts: SendOptions = {}) { d.send({ deltas: [delta(id, 400, 500)] }); d.idle(10); d.idle(wait); return d.send({ combat: [capture(id)], ...opts }); }
    d = driver(); d.send(); for (let i = 1; i <= 5; i++) counter(d, 'k' + i, 59); eq('counterdefense', d.p().counter, 5); eq('slot 4 done', d.m.progress(4)[0].done, true);
    d = driver(); d.send(); counter(d, 'k', 60); eq('61 s after the survival', d.p().counter, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('k', 400, 500)] }); d.idle(5); d.send({ combat: [capture('k')] }); d.idle(10); eq('a capture before the survival', d.p().counter, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('k', 400, 500)] }); d.idle(10); d.send({ combat: [capture('other')] }); eq('another cell', d.p().counter, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('k', 400, 500)] }); d.idle(10); d.send({ combat: [{ ...capture('k'), victimOwner: 'unit' }], units: 2 }); eq('own unit victim', d.p().counter, 0);
    d = driver(); d.send(); d.send({ deltas: [delta('k', 400, 500)] }); d.idle(10); d.send({ gap: true }); d.send({ combat: [capture('k')] }); eq('a gap drops the window', d.p().counter, 0);

    // Slot 5: from 8 cells and 10,000 mass: five survived threats (different cells), 5,000 enemy mass, no loss, then one cell.
    const big: Own[] = Array.from({ length: 8 }, (_, i) => ['g' + i, 1250, 0]);
    function legend(d: ReturnType<typeof driver>, { threats = 5, enemy = 5000, at = -1, bad = {}, end = true, start = big, silent = false }: { threats?: number; enemy?: number; at?: number; bad?: SendOptions; end?: boolean; start?: Own[]; silent?: boolean } = {}) {
        const m = start[0][1], ratio = 2 * m, x = 2 * (Math.sqrt(m * 100) + Math.sqrt(ratio * 100)) - 1;
        d.send({ cells: start });
        for (let i = 1; i <= threats; i++) { d.send({ cells: start, deltas: [delta('t' + i, ratio, x)], ...(i === at ? bad : {}) }); d.idle(10, { cells: start }); }
        d.send({ cells: start, combat: [capture('prey', enemy)] });
        const cells = start.slice();
        while (end && cells.length > 1) { const v = cells.pop()!, quiet = silent && cells.length === start.length - 1; d.send({ cells: cells.slice(), combat: quiet ? [] : [merge(v[0], start[0][0])] }); }
        return d.p().legend;
    }
    d = driver(); eq('guardian legend', legend(d), 1); eq('slot 5 done', d.m.progress(5)[0].done, true);
    d = driver(); eq('four threats', legend(d, { threats: 4 }), 0);
    d = driver(); eq('4,999 enemy mass', legend(d, { enemy: 4999 }), 0);
    d = driver(); eq('a loss', legend(d, { at: 3, bad: { combat: [loss] } }), 0);
    d = driver(); eq('an unknown loss', legend(d, { at: 3, bad: { combat: [{ ...loss, kind: 'unknown-loss', eaterOwner: null }] } }), 0);
    d = driver(); eq('a lost own cell (own.removed)', legend(d, { at: 2, bad: { consumption: [{ kind: 'own.removed', mass: 1250 }] } }), 0);
    d = driver(); eq('no recombination', legend(d, { end: false }), 0);
    d = driver(); eq('9,992 mass at the start', legend(d, { start: big.map(c => [c[0], 1249, 0]) }), 0);
    d = driver(); eq('seven cells at the start', legend(d, { start: big.slice(0, 7).map(c => [c[0], 1500, 0]) }), 0);
    d = driver(); eq('nine cells of 1,112 (10,008 mass)', legend(d, { start: Array.from({ length: 9 }, (_, i) => ['n' + i, 1112, 0]) }), 1);
    d = driver(); { const low: Own[] = big.map(c => [c[0], 1249, 0]); d.send({ cells: low }); for (let i = 1; i <= 5; i++) d.send({ cells: low, deltas: [delta('t' + i, 2500, 1700)] });
        d.idle(11, { cells: big }); d.send({ cells: big, combat: [capture('prey', 5000)] }); const cells = big.slice(); while (cells.length > 1) { const v = cells.pop()!; d.send({ cells: cells.slice(), combat: [merge(v[0], 'g0')] }); } }
    eq('threats that began before the run do not count', d.p().legend, 0);
    d = driver(); eq('a cell that vanished without a merge record', legend(d, { silent: true }), 0);
    eq('an unexplained vanished cell ends the run quietly', d.p().legend, 0);

    // Reload and faults.
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(10); const cp = d.m.checkpoint();
    d = driver(cp); eq('restored', d.p().instinct, 1);
    let rejected = 0;
    for (const bad of [{ ...(cp.data as Progress), instinct: 6 }, { ...(cp.data as Progress), extra: 1 }, { ...(cp.data as Progress), legend: 0.5 }, 7]) { try { day.create({ ...cp, data: bad }); } catch (e) { rejected++; } }
    eq('bad checkpoints rejected', rejected, 4);
    d = driver(); d.send(); let faulted = false;
    try { d.m.acceptMask({ kind: 'frame', version: 1, stream: 's1', life: 'life', localLife: 'life', ownedLives: ['life'], seq: 2, at: 2000, eligible: true, continuity: true, spawnConfirmed: false, world: { mass: 100, count: 1, births: 0, intervalMs: 1000, cells: [{ id: 'a', owner: 'life', mass: 100 }] }, consumption: [], combat: [] }); } catch (e) { faulted = true; }
    eq('missing observations fault', faulted, true);
    d = driver(); d.send(); faulted = false;
    try { d.send({ border: { ...MAP, maxX: MAP.minX } }); } catch (e) { faulted = true; }
    eq('an empty border faults', faulted, true);

    // C05: the running attempts after the durable rows (display only, never stored or a stage).
    const rows = (x: ReturnType<typeof driver>, s: TrophySlot) => JSON.stringify(x.m.progress(s).map(r => r.id + '=' + r.current + '/' + r.target + (r.done ? '!' : '') + ':' + r.unit));
    const R = (...a: string[]) => JSON.stringify(a);
    d = driver(); d.send(); d.send({ deltas: [delta('h1', 400, 600)] }); d.idle(4);
    eq('C05 slot 1 during a survival: the seconds kept', rows(d, 1), R('instinct=0/5:count', 'instinct-now=4/10:seconds'));
    eq('C05 the attempt rows are never stored (checkpoint keys unchanged)', Object.keys(d.p()).sort().join(), 'counter,formation,fortress,instinct,legend');
    d.send({ dt: 1001 }); eq('C05 slot 1: a frame over 1 s shows the survival dropped', rows(d, 1), R('instinct=0/5:count', 'instinct-now=0/10:seconds'));
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(10); d.send({ deltas: [delta('h', 400, 5000)] }); d.idle(10); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(3);
    eq('C05 slot 1: a new encounter of a hostile already credited shows no running survival', rows(d, 1), R('instinct=1/5:count', 'instinct-now=0/10:seconds'));
    d = driver(); d.send(); for (let i = 1; i <= 5; i++) { d.send({ deltas: [delta('h' + i, 400, 500)] }); d.idle(10); }
    eq('C05 a completed slot shows only its durable row', rows(d, 1), R('instinct=5/5!:count'));
    d = driver(); d.send({ cells: four }); d.send({ cells: four, deltas: [delta('h', 400, 500)] }); d.idle(12, { cells: four });
    eq('C05 slot 2: the formation hold', rows(d, 2), R('formation=0/3:count', 'formation-hold=12/20:seconds'));
    d.send({ cells: four, combat: [loss] }); eq('C05 slot 2: a loss shows the formation ended', rows(d, 2), R('formation=0/3:count', 'formation-hold=0/20:seconds'));
    d = driver(); fortress(d, 2, 30);
    eq('C05 slot 3: the fortress hold and its threats', rows(d, 3), R('fortress=0/1:count', 'fortress-hold=30/60:seconds', 'fortress-threats=2/3:count'));
    d.send({ cells: eight, dt: 1500 }); eq('C05 slot 3: a frame gap shows the fortress restarted', rows(d, 3), R('fortress=0/1:count', 'fortress-hold=0/60:seconds', 'fortress-threats=0/3:count'));
    d = driver(); d.send(); d.send({ deltas: [delta('k', 400, 500)] }); d.idle(3);
    eq('C05 slot 4: the threat survival before its window', rows(d, 4), R('counter=0/5:count', 'counter-survive=3/10:seconds', 'counter-left=0/60:seconds'));
    d.idle(7); d.idle(15); eq('C05 slot 4: the counter window left', rows(d, 4), R('counter=0/5:count', 'counter-survive=0/10:seconds', 'counter-left=45/60:seconds'));
    d.send({ gap: true }); eq('C05 slot 4: a new stream shows the window dropped', rows(d, 4), R('counter=0/5:count', 'counter-survive=0/10:seconds', 'counter-left=0/60:seconds'));
    d = driver(); d.send(); counter(d, 'k1', 5); d.idle(10); d.send({ deltas: [delta('k1', 400, 500)] }); d.idle(3);
    eq('C05 slot 4: a new threat of a countered hostile shows no running survival', rows(d, 4), R('counter=1/5:count', 'counter-survive=0/10:seconds', 'counter-left=0/60:seconds'));
    d.idle(7); d.idle(5); eq('C05 slot 4: ... and no counter window', rows(d, 4), R('counter=1/5:count', 'counter-survive=0/10:seconds', 'counter-left=0/60:seconds'));
    d.send({ deltas: [delta('k2', 400, 500)] }); d.idle(4); eq('C05 slot 4: another hostile shows its survival', rows(d, 4), R('counter=1/5:count', 'counter-survive=4/10:seconds', 'counter-left=0/60:seconds'));
    {
        const m = big[0][1], ratio = 2 * m, x = 2 * (Math.sqrt(m * 100) + Math.sqrt(ratio * 100)) - 1;
        d = driver(); d.send({ cells: big }); for (let i = 1; i <= 3; i++) { d.send({ cells: big, deltas: [delta('t' + i, ratio, x)] }); d.idle(10, { cells: big }); }
        d.send({ cells: big, combat: [capture('prey', 2000)] });
        eq('C05 slot 5: the guardian run threats and enemy mass', rows(d, 5), R('legend=0/1:count', 'legend-threats=3/5:count', 'legend-enemy=2000/5000:mass'));
        d.send({ cells: big, combat: [loss] }); eq('C05 slot 5: a loss shows the run ended', rows(d, 5), R('legend=0/1:count', 'legend-threats=0/5:count', 'legend-enemy=0/5000:mass'));
    }
    d = driver(); legend(d); eq('C05 slot 5 completed: only the durable row', rows(d, 5), R('legend=1/1!:count'));
    // Revision 1 progress carries over as it is; revision 1 refuses a revision 2 checkpoint.
    d = driver(); d.send(); d.send({ deltas: [delta('h', 400, 500)] }); d.idle(10); const cp2 = d.m.checkpoint();
    eq('C05 a revision 1 checkpoint is migrated as it is', JSON.stringify(day.create({ ...cp2, revision: 1 }).checkpoint().data), JSON.stringify(cp2.data));
    const r1day = await sdk.loadDay('01-27', 1, async () => (new Function('DailyTrophies', read('../r1/day.js')) as (C: TrophySdkGlobal) => void)(sdk));
    let refused = false; try { r1day.create(day.create(null).checkpoint()); } catch (e) { refused = true; }
    eq('C05 revision 1 refuses a revision 2 checkpoint', refused, true);
    console.log('The Art of Defense (01-27 r2): ' + passed + ' checks passed');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
