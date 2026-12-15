/* January 4 r3 package tests (#238 DC-R01, MATRIX.md F1: a pellet or ejected mass eaten by an own cell or the
 * attacker no longer voids a reversal; the checks marked F1, each run against revision 2 too, which fails them):
 * node LMexpress/challenges/days/01-04/r3/tests.js
 * Revision 2's checks follow unchanged (#223 B2, reachability R4-1). Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): every slot below, at and above its threshold, the
 * negative cases of the observed reverse-tricksplit rule, duplicate, older, out-of-order and unknown
 * evidence, gaps, resets, deaths, reloads and the ledger. Not a capture certification (INVENTORY.md D15).
 * The episode generator follows developers/tests/trophy-jan04.ts (the candidate's test). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly total: number; readonly fast: number; readonly giant: number; readonly clean: number; readonly triple: number; readonly huge: number };
interface Shape { readonly base: number; readonly frag: number; readonly n: number; readonly frags: number; readonly attacker: number; readonly capture: number }
/* F1 (r3): what a cell eats beside the reversal */
interface Resource {
    readonly at: 'pre' | 'batch' | 'mid' | 'capture'; readonly type: TrophyCellDelta['type']; readonly mass: number;
    readonly by: 'child' | 'parent' | 'attacker' | 'fragment' | 'root'; readonly times?: number;
}
interface EpisodeOptions {
    readonly shape?: Shape; readonly life?: string; readonly stream?: string; readonly multi?: boolean; readonly ambiguous?: boolean;
    readonly stale?: boolean; readonly rootVirus?: boolean; readonly noSplit?: boolean; readonly noAttacker?: boolean; readonly weakAttacker?: boolean;
    readonly lowIntercept?: boolean; readonly duplicate?: boolean; readonly removed?: boolean; readonly missing?: boolean; readonly dirty?: boolean;
    readonly lostChild?: boolean; readonly slow?: boolean; readonly late?: boolean; readonly unrelated?: boolean; readonly growth?: boolean;
    readonly noCapture?: boolean; readonly reverse?: boolean; readonly splitAfter?: number; readonly splitBefore?: boolean;
    readonly unknownLoss?: boolean; readonly res?: Resource;
}
/* a fixture of this test: a canonical frame's fields, its time rewritten by the out-of-order case */
type Fixture = TrophyKitFixture & { at: number };

(async () => {
    const k = await kit.load(__dirname, 'January 4 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in Legend Mod FFA', descriptor: A.descriptor, mode: A.mode, ok: true },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false },
        { label: 'with the Party-local descriptor', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: false }
    ]);

    /* one episode: a large remote donor fragments next to the player, the player splits, a larger
     * attacker eats one fragment, the split child intercepts n fragments, then captures the attacker */
    let clock = 0, uid = 0;
    const PLAIN = { base: 4000, frag: 1000, n: 3, frags: 15, attacker: 4100, capture: 4400 };     // total 7,400 (r2 huge is 7,500)
    const SMALL = { base: 4000, frag: 1000, n: 2, frags: 15, attacker: 2500, capture: 3000 };     // r2: an attacker under the whole mass, over the child
    const BIG = { base: 4000, frag: 1000, n: 7, frags: 15, attacker: 4500, capture: 5500 };       // 12,500: giant, triple, huge
    const TRIPLE = { base: 2000, frag: 1000, n: 3, frags: 15, attacker: 2500, capture: 3100 };    // 6,100: giant, triple (r2: under 7,500)
    const HUGE = { base: 4000, frag: 1000, n: 6, frags: 15, attacker: 4100, capture: 4500 };      // 10,500: giant, huge
    function episode(o: EpisodeOptions = {}) {
        const sh = { ...PLAIN, ...o.shape }, id = ++uid, life = o.life || 'life' + id, stream = o.stream || 's' + id;
        const attacker = 'atk' + id, donor = 'donor' + id, own = (cid: string, mass: number, x = 0, y = 0): TrophyCellState => ({ id: cid, mass, x, y, r: Math.sqrt(mass * 100) });
        const delta = (cid: string, mass: number, change: TrophyCellDelta['change'], x = 600, y = 0): TrophyCellDelta => ({ ...own(cid, mass, x, y), type: 'player', owner: null, change });
        const rawEat = (victim: string, eater: string, mass: number, eaterMass: number, ours: boolean): TrophyObservedEat => ({ victim, eater, mass, eaterMass, victimType: 'player', eaterType: 'player', victimOwner: null, eaterOwner: ours ? life : null });
        const combatEat = (x: TrophyObservedEat): TrophyCombatEat => ({ kind: 'enemy', victim: x.victim, eater: x.eater!, victimOwner: 'enemy.' + x.victim, eaterOwner: life, mass: x.mass });
        const out: Fixture[] = [];
        const push = (cells: readonly TrophyCellState[], ds: readonly TrophyCellDelta[] = [], es: readonly TrophyObservedEat[] = [], cs: readonly TrophyCombatEat[] = [], ss: readonly TrophySplitInteraction[] = [], extra: Partial<TrophyKitFixture> = {}) => {
            clock += 40;
            out.push({ life, stream, at: clock, ownedLives: o.multi && ss.length ? [life, 'other.unit'] : [life],
                world: { count: cells.length, mass: cells.reduce((s, c) => s + c.mass, 0) }, combat: cs, splitInteractions: ss,
                observed: { incomplete: [], ownCells: cells, cells: ds, eats: es }, ...extra });
        };
        const a = own(life + '.a', sh.base), donorMass = sh.frag * (sh.frags + 1);
        const half = [own(life + '.a', sh.base / 2), own(life + '.b', sh.base / 2)];
        const roots = [delta(donor, donorMass, 'add'), delta(attacker, sh.attacker, 'add', 900)];
        if (o.ambiguous) roots.push(delta(donor + 'x', donorMass, 'add', 620));
        /* F1 (r3): o.res = { at: 'pre' | 'batch' | 'mid' | 'capture', type: 'food' | 'ejected' | 'virus' | 'player',
         * mass, by: 'child' | 'parent' | 'attacker' | 'fragment' | 'root', times }: what a cell eats beside the reversal */
        const res = o.res, byId = { child: life + '.b', parent: life + '.a', attacker, fragment: id + 'frag14', root: donor };
        let resK = 0;
        const resFrame = (eaterMass: number) => {
            const es: TrophyObservedEat[] = [], ds: TrophyCellDelta[] = [], rc: TrophyCombatEat[] = [];
            for (let i = 0; i < (res!.times || 1); i++) {
                const victim = 'res' + id + '.' + (++resK), eater = byId[res!.by], ours = eater.startsWith(life);
                es.push({ victim, eater, mass: res!.mass, eaterMass: eaterMass + i * res!.mass, victimType: res!.type, eaterType: 'player', victimOwner: null, eaterOwner: ours ? life : null });
                ds.push({ id: victim, mass: res!.mass, x: 600, y: 0, r: Math.sqrt(res!.mass * 100), type: res!.type, owner: null, change: 'eaten' });
                if (res!.type === 'player' && ours) rc.push({ kind: 'enemy', victim, eater, victimOwner: 'enemy.' + victim, eaterOwner: life, mass: res!.mass });
            }
            return { es, ds, rc };
        };
        const gain = res && (res.by === 'child' || res.by === 'parent') && res.type !== 'virus' ? res.mass * (res.times || 1) : 0;
        const attackerGain = res && res.by === 'attacker' && res.at === 'mid' ? res.mass * (res.times || 1) : 0;
        push([a], roots);
        if (o.stale) clock += 300;
        if (o.rootVirus) push([a], [], [{ ...rawEat('virus' + id, donor, 100, donorMass, false), victimType: 'virus' }]);
        const births = [delta(donor, sh.frag, 'update'), ...Array.from({ length: sh.frags }, (_, i) => delta(id + 'frag' + i, sh.frag, 'add', 600 + i * 10))];
        if (o.ambiguous) births.push(delta(donor + 'x', sh.frag, 'update', 620));
        const split: TrophySplitInteraction = { kind: 'split', owner: life, action: 'split' + id, children: [life + '.b'], beforeCount: 1, beforeMass: sh.base };
        if (o.splitAfter) {
            push([a], births);
            for (let t = 40; t < o.splitAfter; t += 40) push([a]);
            push(half, [], [], [], [split]);
        } else if (o.splitBefore) {
            /* F1: the confirmed split first, the fragmentation batch two updates later (a pre-fragment split) */
            push(half, [], [], [], [split]);
            if (res && res.at === 'pre') { const r = resFrame(sh.base / 2); push(half.map(c => c.id === byId[res.by] ? own(c.id, c.mass + gain) : c), r.ds, r.es, r.rc); }
            else push(half);
            push(half, births);
        } else if (res && res.at === 'batch') {
            const r = resFrame(sh.base / 2);
            push(half, [...births, ...r.ds], r.es, r.rc, o.noSplit ? [] : [split]);
        } else push(half, births, [], [], o.noSplit ? [] : [split]);
        const raw: TrophyObservedEat[] = [], cs: TrophyCombatEat[] = [];
        if (!o.noAttacker) raw.push(rawEat(id + 'frag0', attacker, sh.frag, o.weakAttacker ? sh.base / 2 : sh.attacker, false));
        const n = o.lowIntercept ? 1 : sh.n;
        for (let i = 1; i <= n; i++) {
            const x = rawEat(id + 'frag' + (o.duplicate ? 1 : i), life + '.b', sh.frag, sh.base / 2 + sh.frag * i, true);
            raw.push(x); cs.push(combatEat(x));
        }
        const eaten = raw.map(x => delta(x.victim, x.mass, 'eaten'));
        let cells = [own(life + '.a', sh.base / 2), own(life + '.b', sh.base / 2 + n * sh.frag)];
        if (o.removed) eaten.push(delta(id + 'frag14', sh.frag, 'removed'));
        push(cells, eaten, raw, cs, [], o.missing ? { observed: { incomplete: [{ family: 'observe.consumption', reason: 'overflow' }], ownCells: cells, cells: eaten, eats: raw } } : {});
        if (res && res.at === 'mid') {
            /* F1: one update between the interception and the capture: the eat beside the reversal, its own-mass gain */
            const eater = byId[res.by], r = resFrame(eater === life + '.b' ? sh.base / 2 + n * sh.frag : eater === life + '.a' ? sh.base / 2 : eater === attacker ? sh.attacker + sh.frag : sh.frag);
            cells = cells.map(c => c.id === eater ? own(c.id, c.mass + gain) : c);
            push(cells, r.ds, r.es, r.rc);
        }
        if (o.unknownLoss) push(cells, [], [], [{ kind: 'unknown-loss', victim: life + '.a', eater: 'unseen', victimOwner: life, eaterOwner: null, mass: 10 }]);
        if (o.dirty || o.lostChild) {
            const victim = o.lostChild ? life + '.b' : life + '.a', m = o.lostChild ? sh.base / 2 + n * sh.frag : sh.base / 2;
            cells = cells.filter(c => c.id !== victim);
            push(cells, [], [{ ...rawEat(victim, 'other.enemy', m, 20000, false), victimOwner: life }],
                [{ kind: 'loss', victim, eater: 'other.enemy', victimOwner: life, eaterOwner: 'enemy.other', mass: m }]);
        }
        if (o.slow) for (let i = 0; i < 30; i++) push(cells);
        if (o.late) for (let i = 0; i < 50; i++) push(cells);
        const child = cells.find(c => c.id === life + '.b');
        const capture = rawEat(o.unrelated ? 'other.enemy' : attacker, life + '.b', sh.capture + attackerGain, o.growth ? 40000 : child ? child.mass : sh.base / 2 + n * sh.frag, true);
        let result = cells.map(c => c.id === life + '.b' ? own(c.id, c.mass + capture.mass) : c);
        if (!o.noCapture) {
            if (res && res.at === 'capture') {
                /* F1: the same update, after the capture (the complete phase): the child eats a pellet or ejected mass */
                const r = resFrame(capture.eaterMass! + capture.mass);
                result = result.map(c => c.id === byId[res.by] ? own(c.id, c.mass + gain) : c);
                push(result, [delta(capture.victim, capture.mass, 'eaten'), ...r.ds], [capture, ...r.es], [combatEat(capture), ...r.rc]);
            } else push(result, [delta(capture.victim, capture.mass, 'eaten')], [capture], [combatEat(capture)]);
        }
        if (o.reverse) { const last = out.pop()!, at = out[2].at; out.splice(2, 0, last); out.forEach((f, i) => { f.at = out[0].at + i * 40; }); clock = out[out.length - 1].at; void at; }
        return out;
    }
    let seq = 0;
    const machine = (cp: TrophyGroupCheckpoint | null = null) => day.create(cp);
    const feed = (m: TrophyDayMachine, list: readonly Fixture[]) => { let mask = 0; for (const f of kit.frames(list, seq + 1)) { seq = f.seq; mask = m.acceptMask(f); } return mask; };
    const cur = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).map(x => x.current);
    const won = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).every(x => x.done);
    const data = (m: TrophyDayMachine) => m.checkpoint().data as Progress;

    let m = machine();
    feed(m, episode({ shape: BIG }));
    k.eq('a complete observed reversal counts in every applicable counter', data(m), { total: 1, fast: 1, giant: 1, clean: 1, triple: 1, huge: 1 });
    /* slot 1 */
    m = machine();
    feed(m, episode({ lowIntercept: true }));
    k.eq('slot 1 below: one intercepted fragment is no reversal', [cur(m, 1), won(m, 1)], [[0], false]);
    k.eq('slot 1 at: the first qualifying reversal', feed(m, episode({ slow: true, dirty: true })) & 1, 1);
    feed(m, episode({ slow: true, dirty: true }));
    k.eq('slot 1 above: the slot stays complete, slot 5 keeps counting', [won(m, 1), data(m).total], [true, 2]);
    /* slot 2 */
    m = machine();
    feed(m, episode({ dirty: true })); feed(m, episode({ slow: true, dirty: true }));
    k.eq('slot 2 below: one fast and one slow reversal (capture 1,240 ms after the batch)', [cur(m, 2), won(m, 2), data(m).total], [[1], false, 2]);
    k.eq('slot 2 at: the second fast reversal', feed(m, episode({ dirty: true })) & 2, 2);
    feed(m, episode({ dirty: true }));
    k.eq('slot 2 above: saturated', data(m).fast, 2);
    /* slot 3 */
    m = machine();
    feed(m, episode({ shape: HUGE, slow: true, dirty: true })); feed(m, episode({ slow: true, dirty: true }));
    k.eq('slot 3 below: one giant reversal and one of 7,500 (below twice 4,000 plus... 8,000)', [cur(m, 3), won(m, 3)], [[1], false]);
    k.eq('slot 3 at: the second giant reversal', feed(m, episode({ shape: TRIPLE, slow: true, dirty: true })) & 4, 4);
    feed(m, episode({ shape: BIG, slow: true, dirty: true }));
    k.eq('slot 3 above: saturated', data(m).giant, 2);
    /* slot 4 */
    m = machine();
    feed(m, episode({ slow: true })); feed(m, episode({ slow: true })); feed(m, episode({ slow: true, dirty: true }));
    k.eq('slot 4 below: two clean reversals and one with an own-cell loss', [cur(m, 4), won(m, 4), data(m).total], [[2], false, 3]);
    k.eq('slot 4 at: the third clean reversal', feed(m, episode({ slow: true })) & 8, 8);
    feed(m, episode({ slow: true }));
    k.eq('slot 4 above: saturated', data(m).clean, 3);
    /* slot 5 */
    m = machine();
    for (const s of [TRIPLE, TRIPLE, PLAIN, PLAIN, PLAIN]) feed(m, episode({ shape: s, slow: true, dirty: true }));
    k.eq('slot 5 below: five reversals with two triple and no 7,500+', [cur(m, 5), won(m, 5)], [[5, 2, 0], false]);
    feed(m, episode({ shape: PLAIN, slow: true, dirty: true }));
    k.eq('slot 5 below: six reversals, still none of 7,500+ (7,400 each)', [cur(m, 5), won(m, 5)], [[6, 2, 0], false]);
    k.eq('slot 5 at: a capture of 7,500+', feed(m, episode({ shape: HUGE, slow: true, dirty: true })) & 16, 16);
    m = machine();
    let mask = 0;
    for (const s of [BIG, BIG, PLAIN, PLAIN, PLAIN, PLAIN]) mask = feed(m, episode({ shape: s }));
    k.eq('all five slots from six fast clean reversals (two of them giant)', mask, 31);
    const done = JSON.stringify(m.checkpoint());
    feed(m, episode({ shape: BIG }));
    k.eq('a completed day no longer changes its counters', JSON.stringify(m.checkpoint()), done);

    /* r2 (R4-1): an attacker larger than the child at birth (not the whole mass); a split up to 600 ms after the batch */
    m = machine(); feed(m, episode({ shape: SMALL, slow: true }));
    k.eq('r2: an attacker of 2,500 against a 4,000 start (child 2,000) and two stolen fragments count', [data(m).total, data(m).giant, data(m).huge], [1, 0, 0]);
    m = machine(); feed(m, episode({ splitAfter: 560 }));
    k.eq('r2: a confirmed split 560 ms after the batch counts', data(m).total, 1);
    m = machine(); feed(m, episode({ splitAfter: 680 }));
    k.eq('r2: a confirmed split 680 ms after the batch is too late', data(m).total, 0);
    m = machine(); feed(m, episode({ shape: { ...PLAIN, capture: 4500 } }));
    k.eq('r2: a capture totalling exactly 7,500 is huge', data(m).huge, 1);
    /* the recognition rule: each case alone earns nothing */
    for (const neg of ['noSplit', 'noAttacker', 'ambiguous', 'unrelated', 'multi', 'missing', 'stale', 'weakAttacker', 'removed', 'growth',
        'lostChild', 'lowIntercept', 'rootVirus', 'duplicate', 'late', 'noCapture', 'reverse']) {
        const n = machine();
        feed(n, episode({ [neg]: true } as EpisodeOptions));
        k.eq('no credit: ' + neg, data(n).total, 0);
    }
    k.throws('unknown evidence is refused: a frame without the observed families resets, a malformed one faults', () => {
        const n = machine(), [f] = kit.frames(episode().slice(0, 1), seq + 1);
        n.acceptMask({ ...f, seq: 1, at: 1, world: undefined } as unknown as TrophyDayMessage); // deliberately malformed
        if (data(n).total !== 0) return;
        n.acceptMask({ ...f, seq: 2, at: 2, observed: { ...f.observed, cells: [{ id: 'bad', type: 'player', owner: null, change: 'add', mass: 'x', x: 0, y: 0, r: 1 }] }, life: 7 } as unknown as TrophyDayMessage); // deliberately malformed
    });

    /* F1 (r3, #238 DC-R01): a resource eat (a pellet or ejected mass) of an own cell or of the attacker is neutral;
     * every other eat keeps its revision 2 meaning. Each case runs on revision 3 and on revision 2 (fail first). */
    const r2day = await k.C.loadDay('01-04', 2, async () => { (new Function('DailyTrophies', (require('node:fs') as typeof import('node:fs')).readFileSync((require('node:path') as typeof import('node:path')).join(__dirname, '../r2/day.js'), 'utf8')) as (C: TrophySdkGlobal) => void)(k.C); });
    const both = (o: EpisodeOptions) => {
        const list = episode({ shape: BIG, ...o }), m3 = machine(), m2 = r2day.create(null);
        const s0 = seq;
        feed(m3, list);
        const s3 = seq; seq = s0; feed(m2, list); seq = Math.max(seq, s3);
        return [data(m3), data(m2).total];
    };
    const ALL = { total: 1, fast: 1, giant: 1, clean: 1, triple: 1, huge: 1 }, NONE = { total: 0, fast: 0, giant: 0, clean: 0, triple: 0, huge: 0 };
    k.eq('F1 control: the BIG reversal counts in all six counters (r3, r2)', both({}), [ALL, 1]);
    k.eq('F1 a pellet (mass 1) eaten by the split child mid-episode, its own mass +1: still credited (r2: nothing)', both({ res: { at: 'mid', type: 'food', mass: 1, by: 'child' } }), [ALL, 0]);
    k.eq('F1 ejected mass (13) eaten by the split child mid-episode: credited (r2: nothing)', both({ res: { at: 'mid', type: 'ejected', mass: 13, by: 'child' } }), [ALL, 0]);
    k.eq('F1 the child gains 260 by ejected mass (20 x 13) mid-episode, inside the mass budget: credited (r2: nothing)', both({ res: { at: 'mid', type: 'ejected', mass: 13, times: 20, by: 'child' } }), [ALL, 0]);
    k.eq('F1 a pellet eaten by the other own cell mid-episode: credited (r2: nothing)', both({ res: { at: 'mid', type: 'food', mass: 1, by: 'parent' } }), [ALL, 0]);
    k.eq('F1 the attacker eats ejected mass (13) mid-episode, its capture 13 heavier: credited (r2: nothing)', both({ res: { at: 'mid', type: 'ejected', mass: 13, by: 'attacker' } }), [ALL, 0]);
    k.eq('F1 the child eats a pellet in the capture\'s update, after the capture: credited (r2: nothing)', both({ res: { at: 'capture', type: 'food', mass: 1, by: 'child' } }), [ALL, 0]);
    k.eq('F1 control: a confirmed split two updates before the fragmentation (pre-fragment) counts (r3, r2)', both({ splitBefore: true }), [ALL, 1]);
    k.eq('F1 pre-fragment: the own cell eats a pellet between the split and the batch: the split stays pending, credited (r2: nothing)', both({ splitBefore: true, res: { at: 'pre', type: 'food', mass: 1, by: 'parent' } }), [ALL, 0]);
    k.eq('F1 pre-fragment: the child eats ejected mass between the split and the batch: credited (r2: nothing)', both({ splitBefore: true, res: { at: 'pre', type: 'ejected', mass: 13, by: 'child' } }), [ALL, 0]);
    k.eq('F1 the batch update: an own cell eats a pellet in the fragmentation update: the batch is not declined, credited (r2: nothing)', both({ res: { at: 'batch', type: 'food', mass: 1, by: 'parent' } }), [ALL, 0]);
    k.eq('F1 a remote non-attacker eating a pellet was and stays neutral (r3, r2)', both({ res: { at: 'mid', type: 'food', mass: 1, by: 'root' } }).map(x => typeof x === 'number' ? x : x.total), [1, 1]);
    /* the rejections revision 2 had stay */
    for (const [label, o] of [
        ['the child eats a player cell that is not the attacker (an enemy capture) mid-episode', { res: { at: 'mid', type: 'player', mass: 50, by: 'child' } }],
        ['the child eats a virus mid-episode', { res: { at: 'mid', type: 'virus', mass: 100, by: 'child' } }],
        ['the child gains 2,000 by ejected mass (20 x 100) mid-episode: over the mass budget', { res: { at: 'mid', type: 'ejected', mass: 100, times: 20, by: 'child' } }],
        ['an uncounted fragment eats a pellet', { res: { at: 'mid', type: 'food', mass: 1, by: 'fragment' } }],
        ['the donor root eats a pellet in the batch update', { res: { at: 'batch', type: 'food', mass: 1, by: 'root' } }],
        ['an own loss of the child', { lostChild: true }],
        ['an unknown-loss mid-episode', { unknownLoss: true }],
        ['a pellet eaten by the child and no capture', { res: { at: 'mid', type: 'food', mass: 1, by: 'child' }, noCapture: true }]] as [string, EpisodeOptions][]) {
        k.eq('F1 still no credit (r3, r2): ' + label, both(o).map(x => typeof x === 'number' ? x : x.total), [0, 0]);
    }
    /* migration: revision 2 progress carries over as it is; revision 1 progress starts afresh (as revision 2 did) */
    m = machine(); feed(m, episode({ shape: BIG }));
    const cp3 = m.checkpoint();
    k.eq('F1 a revision 2 checkpoint is migrated as it is', day.create({ ...cp3, revision: 2 }).checkpoint().data, cp3.data);
    k.eq('F1 a revision 1 checkpoint starts afresh, as in revision 2', day.create({ ...cp3, revision: 1 }).checkpoint().data, NONE);
    k.eq('F1 ... and revision 2 does the same with it', r2day.create({ ...cp3, revision: 1 }).checkpoint().data, NONE);
    k.throws('F1 revision 2 refuses a revision 3 checkpoint', () => r2day.create(cp3));

    /* canonical message rules, interruptions, reload */
    kit.wrapper(k, s0 => kit.frames(episode({ shape: BIG }), s0));
    kit.interruptions(k, s0 => kit.frames(episode({ shape: BIG }), s0), 2, n => data(n).total === 1);
    m = machine();
    const half = episode({ shape: BIG }), first = kit.frames(half.slice(0, 3), seq + 1);
    for (const f of first) m.acceptMask(f);
    const r = machine(m.checkpoint());
    for (const f of kit.frames(half.slice(3), first[first.length - 1].seq + 1)) r.acceptMask(f);
    k.eq('a reload inside an episode loses the episode (transient), not durable progress', data(r).total, 0);
    m = machine();
    feed(m, episode({ shape: BIG }));
    k.eq('a reload keeps durable progress', data(machine(m.checkpoint())), { total: 1, fast: 1, giant: 1, clean: 1, triple: 1, huge: 1 });
    k.throws('a checkpoint with giant above total is refused', () => machine({ ...m.checkpoint(), data: { ...data(m), giant: 2 } }));

    /* the SDK runtime and ledger in agario.ffa: three reversals, a page reload, three more, then a replay */
    const run = [BIG, BIG, PLAIN, PLAIN, PLAIN, PLAIN].map(s => episode({ shape: s }));
    const res = await kit.ledger(k, 'agario.ffa', [run.slice(0, 3).flat(), run.slice(3).flat(), run.flat()]);
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
