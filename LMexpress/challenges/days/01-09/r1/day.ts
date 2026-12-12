/* January 9, revision 1: Conquer & Survive, a grouped day (API 3) of the Daily Trophy SDK.
 * Staged package (#223 B2), NOT published: manifest.json lists it only after the owner's certification
 * on official Teams and Battle Royale captures (INVENTORY.md D15). From the candidate
 * sdk/candidates/01-09-r1 (dfc900654a), which stays as the candidate record. Pure API 3 rules on the
 * committed competition family (observe.mode-competition): no game changes, timers, storage, network,
 * DOM or extra collector.
 *
 * Eligible modes: official Agar.io Teams and Battle Royale only (the competition family exists nowhere
 * else). Every frame must be eligible, continuous, owned by one local life and carry complete
 * competition evidence; anything else resets the attempt and the win streak.
 * Teams: the server's team identity and fresh share, verified hostile captures, personal mass.
 * Battle Royale (no fake victories): a result counts only for a round whose start was observed in the
 * same stream with the same starting population, at most once per round, and only with at least 20
 * starting players; two wins are consecutive only when no other result, abort, unfinished round, Teams play, gap,
 * reset or eligibility change (a new stream) lies between them.
 *
 * Changes from the candidate (INVENTORY.md decision log B2-6): frames must be eligible, continuous
 * and validly owned (the candidate checked only the competition family); a finished round is never
 * credited again (the last 64 round tokens are remembered, not only the last one); an ineligible
 * round's result (fewer than 20 starting players) and a stream change break the win streak; slot 5
 * no longer repeats slot 4's wins (it needs 10,000 mass, five minutes of dominance and two
 * consecutive eligible wins) and the wins counter stops at 3. Checkpoint schema 2.
 * Tests: days/01-09/r1/tests.js. */
(function () {
'use strict';
const A = DailyTrophies.authoring;
const limits = Object.freeze({ captures: 20, growth: 3, top10: 5, top5: 2, comebacks: 2, top3: 5, wins: 3, mass: 1, dominance: 1, streak: 1 });
type Key = keyof typeof limits;
type Progress = Record<Key, number>;
type Frame = TrophyDayFrame;
const keys = Object.keys(limits) as Key[];
const ROUNDS = 64, BR_MIN = 20, DOMINANCE_MS = 300000;
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length) throw Error('Invalid January 9 checkpoint');
    const p = {} as Progress;
    for (const k of keys) {
        const v = (raw as Record<string, unknown>)[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid counter ' + k);
        p[k] = v;
    }
    if (p.top5 > p.top10 || p.top3 > p.top10 || p.wins > p.top3) throw Error('Inconsistent January 9 counters');
    return p;
}
function empty(): Progress { return Object.fromEntries(keys.map(k => [k, 0])) as Progress; }
function mask(p: Progress): number {
    return (p.captures >= 20 && p.growth >= 3 ? 1 : 0) |
        (p.top10 >= 5 && p.top5 >= 2 ? 2 : 0) | (p.comebacks >= 2 ? 4 : 0) |
        (p.wins >= 3 && p.top3 >= 5 ? 8 : 0) |
        (p.mass && p.dominance && p.streak ? 16 : 0);
}
function finite(v: number | undefined, max: number): boolean { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max; }
class January09 {
    p: Progress;
    life = ''; spawn = false; grown = false; recovered = false;
    prev: { team: string; at: number; dominant: boolean } | null = null;
    low: { mass: number } | null = null;
    dominanceMs = 0;
    round: { id: string; players: number; stream: string } | null = null;
    done: string[] = [];
    /* the eligible wins in a row and the stream of the last one */
    winRun = 0; winStream = '';
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    add(k: Key, n = 1): void { this.p[k] = Math.min(limits[k], this.p[k] + n); }
    private teamsReset(): void { this.spawn = false; this.prev = null; this.low = null; this.dominanceMs = 0; }
    /* a boundary (gap, reset, death, eligibility change): an unfinished round is lost and breaks the streak */
    resetContinuity(): void {
        this.teamsReset();
        if (this.round) this.winRun = 0;
        this.round = null;
    }
    private breakAll(): number { this.resetContinuity(); this.winRun = 0; return mask(this.p); }
    acceptMask(f: Frame): number {
        const c = f.competition;
        if (!c || c.complete !== true || !f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1) return this.breakAll();
        if (c.mode === 'agario.teams') {
            if (!finite(c.mass, 1e9) || !Number.isInteger(c.count) || c.count < 1 || c.count > 16 ||
                !finite(c.intervalMs, 1000) || !A.identity(c.team) ||
                !finite(c.share, 1) || !Array.isArray(c.captures) || c.captures.length > 256 ||
                c.captures.some(v => !finite(v, 1e9))) throw Error('Invalid Teams evidence');
            // Team identity is server-proven, share is fresh and captures are verified hostile eats.
            // Teams play between two Battle Royale wins breaks the streak
            this.round = null; this.winRun = 0;
            if (f.life !== this.life) {
                this.teamsReset(); this.life = f.life;
                this.spawn = f.spawnConfirmed; this.grown = false; this.recovered = false;
            }
            const prev = this.prev, dt = prev ? f.at - prev.at : 0;
            const adjacent = !!prev && prev.team === c.team && dt >= 0 && dt <= 1000 && c.intervalMs <= dt && (dt === 0 || c.intervalMs > 0);
            if (!adjacent && prev) this.teamsReset();
            if (adjacent) this.add('captures', c.captures.filter(v => v >= 100).length);
            if (this.spawn && !this.grown && c.mass >= 2000) { this.add('growth'); this.grown = true; }
            if (c.mass >= 10000) this.add('mass');
            if (!this.recovered && c.share < .20 && !this.low) this.low = { mass: c.mass };
            if (!this.recovered && this.low && c.share > .50 && c.mass >= this.low.mass + 2000) {
                this.add('comebacks'); this.recovered = true; this.low = null;
            }
            const dominant = c.share >= .60 && c.mass >= 3000;
            if (dominant && adjacent && prev && prev.dominant) this.dominanceMs += c.intervalMs;
            else this.dominanceMs = 0;
            if (this.dominanceMs >= DOMINANCE_MS) this.add('dominance');
            this.prev = { team: c.team, at: f.at, dominant };
            return mask(this.p);
        }
        if (c.mode !== 'agario.battleroyale') return this.breakAll();
        if (!A.identity(c.round) || !['start', 'playing', 'result', 'abort'].includes(c.phase) ||
            !Number.isSafeInteger(c.startPlayers) || c.startPlayers < 2 || c.startPlayers > 10000 ||
            (c.phase === 'result' && (!Number.isSafeInteger(c.place) || c.place < 1 || c.place > c.startPlayers))) throw Error('Invalid Battle Royale evidence');
        this.teamsReset();
        const id = c.round, r = this.round;
        if (c.phase === 'start') {
            if (this.done.includes(id) || (r && r.id === id)) return mask(this.p);
            if (r) this.winRun = 0;
            this.round = { id, players: c.startPlayers, stream: f.stream };
        } else if (c.phase === 'abort' || !r || r.id !== id || r.players !== c.startPlayers || r.stream !== f.stream) {
            // an abort, or a round whose start was not observed here: no result can count, the streak breaks
            this.round = null; this.winRun = 0;
            if (c.phase !== 'playing' && !this.done.includes(id)) this.finish(id);
        } else if (c.phase === 'result') {
            this.round = null; this.finish(id);
            const eligible = c.startPlayers >= BR_MIN;
            if (eligible) {
                if (c.place <= 10) this.add('top10');
                if (c.place <= 5) this.add('top5');
                if (c.place <= 3) this.add('top3');
            }
            if (eligible && c.place === 1) {
                this.add('wins');
                this.winRun = this.winRun > 0 && this.winStream === f.stream ? this.winRun + 1 : 1;
                this.winStream = f.stream;
                if (this.winRun >= 2) this.add('streak');
            } else this.winRun = 0;
        }
        return mask(this.p);
    }
    private finish(id: string): void {
        this.done.push(id);
        if (this.done.length > ROUNDS) this.done.shift();
    }
}
const capabilities = ['lifecycle', 'observe.mode-competition', 'ownership', 'source.agario.live'];
const rows: readonly (readonly (readonly [Key, string])[])[] = [
    [['captures', 'Enemy cells captured'], ['growth', 'Lives reaching 2,000 mass']],
    [['top10', 'Top ten finishes'], ['top5', 'Top five finishes']],
    [['comebacks', 'Verified team comebacks']],
    [['wins', 'Battle Royale wins'], ['top3', 'Top three finishes']],
    [['mass', '10,000 mass in Teams'], ['dominance', 'Five minutes of dominance'], ['streak', 'Two consecutive wins']]
];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, Frame>({
    date: '01-09', revision: 1, schema: 2, capabilities, create: initial => new January09(initial), restore,
    project: f => f,
    objectives: (p, s) => (rows[s - 1] as readonly (readonly [Key, string])[]).map(([k, label]) => {
        const target = limits[k], current = Math.min(p[k], target);
        return { id: k, label, current, target, done: current >= target, unit: 'count' as const };
    })
}));
})();
