/* A FAKE grouped daily package (API 3) for developers/tests/live-trophies.js only (#140). It is not
 * a daily challenge, is never published, never listed in LMexpress/challenges/manifest.json and never
 * placed under LMexpress/challenges/days/. It requires only what Legend Mod's adapter offers and
 * exercises the API 3 path of live-game.js: slot 1 at 3 food in total (durable), slot 2 at 1 s of
 * credited leaderboard time in the top 3 (durable). Every day message it receives is written to
 * globalThis.lmTrophyFixtureSink when a test provides one (a test-only side effect a real package
 * must never have); globalThis.lmTrophyFixtureCaps, when a test provides it, replaces its required
 * capabilities (the collector's detail is then exercised by the families they name), and
 * globalThis.lmTrophyFixtureDate, when set at load, its date (a second day of the same page).
 * globalThis.lmTrophyFixtureAll, while true, makes any accepted frame complete all five slots (a fully awarded
 * day: the demand plan then requests nothing, #238 DC-C02). */
declare const DailyTrophies: TrophySdkGlobal;
declare const lmTrophyFixtureSink: TrophyDayMessage[] | undefined;
declare const lmTrophyFixtureCaps: readonly string[] | undefined;
declare const lmTrophyFixtureDate: string | undefined;
declare const lmTrophyFixtureAll: boolean | undefined;
(function () {
    'use strict';
    interface Progress { food: number; top3: number }
    const restore = (raw: unknown): Progress => {
        const d = raw as { food?: unknown; top3?: unknown } | null;
        if (!d || typeof d.food !== 'number' || typeof d.top3 !== 'number') throw new Error('Invalid fixture checkpoint');
        return { food: d.food, top3: d.top3 };
    };
    const base = DailyTrophies.authoring.defineGroupedDay<Progress, TrophyDayFrame>({
        date: typeof lmTrophyFixtureDate === 'string' ? lmTrophyFixtureDate : '06-15', revision: 1, schema: 1,
        capabilities: typeof lmTrophyFixtureCaps !== 'undefined' && lmTrophyFixtureCaps ? lmTrophyFixtureCaps.slice() :
            ['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass'],
        create(initial) {
            const p: Progress = initial ? { food: initial.food, top3: initial.top3 } : { food: 0, top3: 0 };
            return {
                acceptMask(f) {
                    for (const c of f.consumption || []) if (c.kind === 'eat' && c.target === 'food') p.food++;
                    if (f.board && f.board.worst >= 1 && f.board.worst <= 3) p.top3 += f.board.intervalMs;
                    if (typeof lmTrophyFixtureAll !== 'undefined' && lmTrophyFixtureAll === true) return 31;
                    return (p.food >= 3 ? 1 : 0) | (p.top3 >= 1000 ? 2 : 0);
                },
                snapshot: () => ({ food: p.food, top3: p.top3 }),
                resetContinuity() { /* nothing per attempt */ }
            };
        },
        restore,
        project: f => f,
        objectives: (p, slot) => slot === 1 ? [{ id: 'food', label: 'Food eaten', current: p.food, target: 3, done: p.food >= 3, unit: 'count' }] :
            slot === 2 ? [{ id: 'top3', label: 'Time in the top 3', current: p.top3, target: 1000, done: p.top3 >= 1000, unit: 'ms' }] : []
    });
    DailyTrophies.registerDay(Object.freeze({
        apiVersion: base.apiVersion, date: base.date, revision: base.revision, checkpointSchema: base.checkpointSchema, requiredCapabilities: base.requiredCapabilities,
        create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
            const m = base.create(cp);
            return {
                acceptMask(msg) {
                    if (typeof lmTrophyFixtureSink !== 'undefined' && lmTrophyFixtureSink) lmTrophyFixtureSink.push(msg);
                    return m.acceptMask(msg);
                },
                checkpoint: () => m.checkpoint(), progress: s => m.progress(s), resetContinuity: () => m.resetContinuity()
            };
        }
    }));
})();
