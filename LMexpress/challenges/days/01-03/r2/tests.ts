/* January 3 r2 package tests (#223 B2, reachability R3-1): node LMexpress/challenges/days/01-03/r2/tests.js
 * Synthetic committed evidence through the real SDK core and the generated day.js (and the Legend Mod
 * adapter's descriptors for negotiation): every slot below, at and above its threshold, the
 * negative cases of the recognition rule, duplicate, older, out-of-order and unknown evidence, gaps,
 * resets, deaths, reloads and the ledger. Not a capture certification (INVENTORY.md D15). */
'use strict';
const kit = require('../../../../../developers/tests/lib/trophy-day-kit.js') as TrophyDayKitModule;
/* the day's durable progress (day.ts Progress), as the checks read it from the checkpoint */
type Progress = { readonly total: number; readonly fast: number; readonly giant: number; readonly clean: number; readonly triple: number; readonly huge: number };
interface Shape { readonly base: number; readonly frags: readonly number[]; readonly target: number }
interface AttemptOptions {
    readonly life?: string; readonly stream?: string; readonly shape?: Shape; readonly fast?: boolean; readonly multibox?: boolean;
    readonly targetInSplit?: boolean; readonly kind?: TrophyCombatEat['kind']; readonly duplicate?: boolean; readonly ownVictim?: boolean;
    readonly wrongChild?: boolean; readonly dirty?: boolean; readonly unexplained?: boolean; readonly extraSplit?: boolean;
    readonly late?: boolean; readonly reverse?: boolean; readonly pellets?: number;
}
/* a fixture of this test: a canonical frame's fields, its time rewritten by the out-of-order case */
type Fixture = TrophyKitFixture & { at: number };

(async () => {
    const k = await kit.load(__dirname, 'January 3 package');
    const { A, day } = k;
    kit.contract(k, [
        { label: 'in Legend Mod FFA', descriptor: A.descriptor, mode: A.mode, ok: true },
        { label: 'in Experimental', descriptor: A.descriptor, mode: A.experimentalMode, ok: false },
        { label: 'in Teams', descriptor: A.descriptor, mode: 'agario.teams', ok: false },
        { label: 'in Battle Royale', descriptor: A.descriptor, mode: 'agario.battleroyale', ok: false },
        { label: 'with the Party-local descriptor', descriptor: A.partyLocalDescriptor, mode: A.partyLocalMode, ok: false }
    ]);
    k.check('only the clean slot needs consumption.own', !!day.slotCapabilities && day.slotCapabilities.every((s, i) => s.includes('consumption.own') === (i === 3)));

    /* one attempt: a confirmed split from one cell, the child eats the fragments, then the target */
    let clock = 0, uid = 0;
    /* r2 (R3-1): a target is larger than the child at birth (base / 2); giant 3,000+ and 1.5x the birth mass;
     * triple larger than the whole starting mass; huge 5,000+ */
    const PLAIN = { base: 4000, frags: [300, 400], target: 2100 };               // none of the three
    const GIANT = { base: 4000, frags: [1000, 1200], target: 3000 };             // giant only
    const TRIPLE = { base: 2400, frags: [900, 1500], target: 2500 };             // triple only
    const HUGE = { base: 8000, frags: [2000, 3000], target: 5500 };              // huge only (below 1.5x the birth)
    const BIG = { base: 4000, frags: [1500, 1900, 1900], target: 5000 };         // giant + triple + huge
    function attempt(o: AttemptOptions = {}) {
        const n = ++uid, life = o.life || 'life' + n, stream = o.stream || 's' + n, parent = stream + '.p', child = stream + '.c';
        const { base, frags, target } = { ...PLAIN, ...o.shape }, dt = o.fast ? 40 : Math.ceil(900 / (frags.length + 1));
        const owned = o.multibox ? [life, 'other.local'] : [life];
        let size = base / 2;
        const out: Fixture[] = [];
        const split: TrophySplitInteraction = { kind: 'split', owner: life, action: stream + '.a', children: [child], beforeMass: base, beforeCount: 1 };
        const push = (combat: readonly TrophyCombatEat[], splits: readonly TrophySplitInteraction[], consumption: readonly TrophyConsumption[], births: number, extra = {}) => {
            clock += dt;
            out.push({ life, stream, at: clock, ownedLives: owned, splitInteractions: splits, combat, consumption,
                world: { count: 2, mass: base / 2 + size, births, cells: [{ id: parent, owner: life, mass: base / 2 }, { id: child, owner: life, mass: size }] }, ...extra });
        };
        const targetEat: TrophyCombatEat = { kind: 'enemy', victim: stream + '.t', victimOwner: stream + '.to', eater: child, eaterOwner: life, mass: target };
        if (o.targetInSplit) { size += target; push([targetEat], [split], [{ kind: 'own.added', mass: base / 2 }], 1); return out; }
        push([], [split], [{ kind: 'own.added', mass: size }], 1);
        frags.forEach((mass, i) => {
            size += mass;
            const eat: TrophyCombatEat = { kind: o.kind && i === 0 ? o.kind : 'enemy', victim: stream + '.v' + (o.duplicate ? 0 : i), victimOwner: o.ownVictim ? life : stream + '.o' + i,
                eater: o.wrongChild ? parent : child, eaterOwner: life, mass };
            const cons: TrophyConsumption[] = [{ kind: 'eat', target: 'cell', mass }];
            if (o.dirty && i === 0) cons.push({ kind: 'eat', target: 'food', mass: 1 });
            if (o.pellets && i === 0) cons.push({ kind: 'eat', target: 'food', mass: o.pellets });
            if (o.unexplained && i === 0) size += 1000;
            if (o.pellets && i === 0) size += o.pellets;
            push([eat], o.extraSplit && i === 0 ? [split] : [], cons, 0);
        });
        if (o.late) clock += 1001;
        size += target;
        push([targetEat], [], [{ kind: 'eat', target: 'cell', mass: target }], 0);
        if (o.reverse) { const t = out.pop()!; out.splice(1, 0, t); out.forEach((f, i) => { f.at = out[0].at + i * dt; }); clock = out[out.length - 1].at; }
        return out;
    }
    let seq = 0;
    const machine = (cp: TrophyGroupCheckpoint | null = null) => day.create(cp);
    const feed = (m: TrophyDayMachine, list: readonly Fixture[]) => { let mask = 0; for (const f of kit.frames(list, seq + 1)) { seq = f.seq; mask = m.acceptMask(f); } return mask; };
    const cur = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).map(x => x.current);
    const won = (m: TrophyDayMachine, s: TrophySlot) => m.progress(s).every(x => x.done);

    /* slot 1: one qualifying capture */
    let m = machine();
    feed(m, attempt({ shape: { ...PLAIN, frags: [600] }, dirty: true }));
    k.eq('slot 1 below: a chain with one fragment is no capture', cur(m, 1), [0]);
    k.eq('slot 1 at: the first qualifying capture completes it', feed(m, attempt({ dirty: true })) & 1, 1);
    k.eq('slot 1 above: more captures keep it and count towards slot 5', [feed(m, attempt({ dirty: true })) & 1, cur(m, 5)], [1, [2, 0, 0]]);
    /* slot 2: three captures within 750 ms */
    m = machine();
    feed(m, attempt({ fast: true, dirty: true })); feed(m, attempt({ fast: true, dirty: true }));
    feed(m, attempt({ dirty: true }));
    k.eq('slot 2 below: two fast captures and a slow one (target 800 ms after the split)', [cur(m, 2), cur(m, 5)[0]], [[2], 3]);
    k.eq('slot 2 at: the third fast capture', feed(m, attempt({ fast: true, dirty: true })) & 2, 2);
    feed(m, attempt({ fast: true, dirty: true }));
    k.eq('slot 2 above: its counter stays at its target', cur(m, 2), [3]);
    /* slot 3: two targets of 3,000+ and at least 1.5x the child's birth mass */
    m = machine();
    feed(m, attempt({ shape: GIANT, dirty: true })); feed(m, attempt({ dirty: true })); feed(m, attempt({ shape: HUGE, dirty: true }));
    k.eq('slot 3 below: one giant target (and an ordinary one, and a 5,500 one under 1.5x the birth mass)', [cur(m, 3), won(m, 3)], [[1], false]);
    k.eq('slot 3 at: the second giant target', feed(m, attempt({ shape: GIANT, dirty: true })) & 4, 4);
    k.eq('slot 3 above: saturated', (feed(m, attempt({ shape: BIG, dirty: true })), cur(m, 3)), [2]);
    m = machine();
    feed(m, attempt({ shape: { base: 3000, frags: [600, 900], target: 2900 }, dirty: true }));
    k.eq('slot 3: 1.5x the birth mass but under 3,000 does not count', [cur(m, 1), cur(m, 3)], [[1], [0]]);
    /* slot 4: three clean captures */
    m = machine();
    for (let i = 0; i < 2; i++) feed(m, attempt());
    feed(m, attempt({ dirty: true }));
    k.eq('slot 4 below: two clean captures and one with a pellet', [cur(m, 4), cur(m, 5)[0]], [[2], 3]);
    k.eq('slot 4 at: the third clean capture', feed(m, attempt()) & 8, 8);
    feed(m, attempt());
    k.eq('slot 4 above: saturated', cur(m, 4), [3]);
    /* r2 pellets: the child may grow by 20 + 2% of its birth mass that the evidence does not name */
    m = machine(); feed(m, attempt({ pellets: 55 }));
    k.eq('pellets within the allowance (55 of 60 for a 2,000 child) keep the chain, not clean', [cur(m, 1), cur(m, 4)], [[1], [0]]);
    m = machine(); feed(m, attempt({ pellets: 70 }));
    k.eq('growth above the allowance (70 of 60) ends the chain', cur(m, 1), [0]);
    /* slot 5: eight captures, three larger than the starting mass and two of 5,000+ */
    m = machine();
    for (const s of [TRIPLE, TRIPLE, TRIPLE, HUGE, HUGE, PLAIN, PLAIN]) feed(m, attempt({ shape: s, dirty: true }));
    k.eq('slot 5 below: seven captures with three triple and two huge targets', [cur(m, 5), won(m, 5)], [[7, 3, 2], false]);
    k.eq('slot 5 at: the eighth capture', feed(m, attempt({ dirty: true })) & 16, 16);
    m = machine();
    for (const s of [TRIPLE, TRIPLE, HUGE, HUGE, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN]) feed(m, attempt({ shape: s, dirty: true }));
    k.eq('slot 5 below: nine captures but only two triple targets', [cur(m, 5), won(m, 5)], [[8, 2, 2], false]);
    k.eq('slot 5 at: the third triple target', feed(m, attempt({ shape: TRIPLE, dirty: true })) & 16, 16);
    m = machine();
    const all = [BIG, BIG, BIG, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN].map(s => attempt({ shape: s, fast: true }));
    let mask = 0;
    for (const a of all) mask = feed(m, a);
    k.eq('all five slots from eight fast clean captures (three giant ones)', mask, 31);
    const done = JSON.stringify(m.checkpoint());
    feed(m, attempt({ shape: BIG, fast: true }));
    k.eq('a completed day no longer changes its counters', JSON.stringify(m.checkpoint()), done);

    /* the recognition rule: each case alone, on a fresh machine, earns nothing */
    const negatives: Record<string, AttemptOptions> = {
        'no fragment (an ordinary split and capture)': { shape: { ...PLAIN, frags: [] } },
        'the capture by the parent instead of the split child': { wrongChild: true },
        'a second local life (Multibox)': { multibox: true },
        'the same fragment counted twice (duplicate victim)': { duplicate: true },
        'unexplained growth of the child': { unexplained: true },
        'the target after 1,000 ms': { late: true },
        'a fragment owned by the earning life (own-unit feeding)': { ownVictim: true },
        'a second split during the attempt': { extraSplit: true },
        'the target eaten in the split packet itself': { targetInSplit: true },
        'a fragment as large as the starting mass': { shape: { base: 2000, frags: [2000, 600], target: 2500 } },
        'a target below 2,000 mass': { shape: { base: 1500, frags: [500, 1000], target: 1900 } },
        'a target not larger than the child at birth': { shape: { base: 4000, frags: [500, 600], target: 2000 } },
        'a loss of an own cell during the chain': { kind: 'loss' },
        'an unknown loss during the chain': { kind: 'unknown-loss' },
        'a merge record during the chain': { kind: 'merge' },
        'out of order: the target before the fragments': { reverse: true }
    };
    for (const [label, o] of Object.entries(negatives)) {
        const n = machine();
        feed(n, attempt(o));
        k.eq('no credit: ' + label, cur(n, 1), [0]);
    }
    k.throws('unknown evidence: a frame without combat evidence faults the evaluator', () => {
        const n = machine(), [f] = kit.frames(attempt().slice(0, 1), seq + 1);
        n.acceptMask({ ...f, combat: undefined } as unknown as TrophyDayMessage); // deliberately malformed: combat missing
    });

    /* canonical message rules, interruptions, reload */
    kit.wrapper(k, (s0) => kit.frames(attempt(), s0));
    kit.interruptions(k, (s0) => kit.frames(attempt(), s0), 2, n => cur(n, 1)[0] === 1);
    m = machine();
    const half = attempt(), first = kit.frames(half.slice(0, 3), seq + 1);
    for (const f of first) m.acceptMask(f);
    const r = machine(m.checkpoint());
    for (const f of kit.frames(half.slice(3), first[first.length - 1].seq + 1)) r.acceptMask(f);
    k.eq('a reload inside an attempt loses the attempt (it is transient), not durable progress', cur(r, 1), [0]);
    m = machine();
    feed(m, attempt()); feed(m, attempt({ fast: true }));
    const back = machine(m.checkpoint());
    k.eq('a reload keeps durable progress', [cur(back, 1), cur(back, 2), cur(back, 4)], [[1], [1], [2]]);
    k.throws('a checkpoint with fast above total is refused', () => machine({ ...m.checkpoint(), data: { ...(m.checkpoint().data as Progress), fast: 3, total: 2 } }));

    /* the SDK runtime and ledger in agario.ffa: four captures, a page reload, four more, then a replay */
    const ledgerRun = [BIG, BIG, BIG, PLAIN, PLAIN, PLAIN, PLAIN, PLAIN].map(s => attempt({ shape: s, fast: true }));
    const res = await kit.ledger(k, 'agario.ffa', [ledgerRun.slice(0, 4).flat(), ledgerRun.slice(4).flat(), ledgerRun.flat()]);
    kit.ledgerComplete(k, res, 'ledger (two page loads, then a replay of everything)');
    k.finish();
})().catch(e => { console.error(e); process.exitCode = 1; });
