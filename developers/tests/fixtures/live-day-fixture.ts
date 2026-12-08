/* A FAKE live daily package for developers/tests/live-trophies.js only (#140). It is not a daily
 * challenge, is never published, never listed in LMexpress/challenges/manifest.json and never placed
 * under LMexpress/challenges/days/. It shows the shape of a real package (days/MM-DD/rN/live.ts) and
 * exercises the runtime: durable counters, a per-life sequence, rank time, a throwing slot and a
 * recorder. The recorder slot writes the evidence it sees to globalThis.lmLiveFixtureSink when a test
 * provides one (a test-only side effect a real package must never have). */
declare const LMLiveTrophies: LmLiveAuthoringApiV2;
declare const lmLiveFixtureSink: LmLiveEvidenceV2[] | undefined;
(function () {
    'use strict';
    const date = (typeof lmLiveFixtureDate === 'string' ? lmLiveFixtureDate : '06-15'), revision = (typeof lmLiveFixtureRevision === 'number' ? lmLiveFixtureRevision : 1);
    /* slot 1: 10 food in total, over any lives and sessions (durable) */
    interface Food { readonly food: number }
    const food = LMLiveTrophies.evaluator<Food>({
        initial: () => ({ food: 0 }),
        restore: cp => {
            const d = cp.data as { food?: unknown } | null;
            return { food: d && typeof d.food === 'number' && d.food >= 0 ? Math.min(d.food, 10) : 0 };
        },
        reduce: (s, ev) => {
            if (ev.kind !== 'eat' || ev.target !== 'food') return { state: s, completed: false };
            const next = { food: s.food + 1 };
            return { state: next, completed: next.food >= 10 };
        },
        progress: s => [{ id: 'food', label: 'Food eaten', current: s.food, target: 10, done: s.food >= 10 }],
        checkpoint: s => ({ food: s.food })
    });
    /* slot 2: 2 other players' cells in one life (the life count is not durable) */
    interface Hunt { readonly best: number; readonly life: number }
    const hunt = LMLiveTrophies.evaluator<Hunt>({
        initial: () => ({ best: 0, life: 0 }),
        restore: cp => {
            const d = cp.data as { best?: unknown } | null;
            return { best: d && typeof d.best === 'number' ? d.best : 0, life: 0 };
        },
        reduce: (s, ev) => {
            if (ev.kind === 'life.start') return { state: { best: s.best, life: 0 }, completed: false };
            if (ev.kind !== 'eat' || ev.target !== 'cell') return { state: s, completed: false };
            const life = s.life + 1;
            return { state: { best: Math.max(s.best, life), life }, completed: life >= 2 };
        },
        progress: s => [{ id: 'hunt', label: 'Cells in one life', current: s.life, target: 2, done: s.best >= 2 }],
        checkpoint: s => ({ best: s.best })
    });
    /* slot 3: 3 s in the top 3 (rank.time worst <= 3), cumulative */
    interface Top { readonly ms: number }
    const top = LMLiveTrophies.evaluator<Top>({
        initial: () => ({ ms: 0 }),
        restore: cp => {
            const d = cp.data as { ms?: unknown } | null;
            return { ms: d && typeof d.ms === 'number' ? d.ms : 0 };
        },
        reduce: (s, ev) => {
            if (ev.kind !== 'rank.time' || ev.worst > 3) return { state: s, completed: false };
            const next = { ms: s.ms + ev.ms };
            return { state: next, completed: next.ms >= 3000 };
        },
        progress: s => [{ id: 'top3', label: 'Time in the top 3 (ms)', current: s.ms, target: 3000, done: s.ms >= 3000 }],
        checkpoint: s => ({ ms: s.ms })
    });
    /* slot 4: throws on a merge (failure isolation) */
    const broken = LMLiveTrophies.evaluator<number>({
        initial: () => 0,
        restore: () => 0,
        reduce: (s, ev) => {
            if (ev.kind === 'merge') throw new Error('fixture failure');
            return { state: s, completed: false };
        },
        progress: () => [{ id: 'never', label: 'Never', current: 0, target: 1, done: false }],
        checkpoint: () => null
    });
    /* slot 5: the recorder; completes at a world update with 1000 mass or more */
    const recorder = LMLiveTrophies.evaluator<number>({
        initial: () => 0,
        restore: () => 0,
        reduce: (s, ev) => {
            if (typeof lmLiveFixtureSink !== 'undefined' && lmLiveFixtureSink) lmLiveFixtureSink.push(ev);
            return { state: s + 1, completed: ev.kind === 'world' && ev.mass >= 1000 };
        },
        progress: s => [{ id: 'seen', label: 'Evidence seen', current: s, target: 1e9, done: false }],
        checkpoint: () => null
    });
    const slots = [food, hunt, top, broken, recorder] as const;
    LMLiveTrophies.register({
        apiVersion: 2,
        date,
        revision,
        checkpointSchema: 1,
        requiredCapabilities: ['evidence.eat', 'evidence.life', 'evidence.merge', 'evidence.rank', 'evidence.world', 'source.agario.ffa'],
        create: slot => slots[slot - 1]
    });
})();
declare const lmLiveFixtureDate: string | undefined;
declare const lmLiveFixtureRevision: number | undefined;
