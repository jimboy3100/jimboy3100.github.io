/* Day 09, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. Revision 3 shows the attempt
 * running now after the durable rows of an unfinished trial (contract 1.12.0 `attempt`), display only: never
 * stored, never a completed stage:
 * - slot 1: the mass of the current Teams life observed from its spawn and not yet credited (toward 2,000);
 * - slot 3: the low point of this life (observed, not yet recovered) and the mass gained since it (toward 2,000);
 * - slot 5: the Teams mass now (toward 10,000), the current dominance hold in seconds (toward 300) and the
 *   eligible Battle Royale wins in a row (toward 2, 0 once the next round could no longer start in time);
 * - slots 2 and 4 show none: each counts a finished round, and a running round has no partial progress; slot 1's
 *   captures are one count per eat.
 * One in-memory field (`now`: the time of the latest accepted frame and the latest Teams mass) is written for
 * these rows and read by no rule. Rules, thresholds, keys and checkpoint (schema 2) unchanged; a revision 1 or 2
 * checkpoint is migrated as it is.
 */
/* January 9, revision 2 (#223 reachability review R9-1). Changes from revision 1 (kept, superseded):
 * - the win streak (slot 5) was unreachable: two wins counted as consecutive only in the same stream, but the
 *   collector gives every Battle Royale round its own life and stream (a new round is a new life, and the end of a
 *   life between two rounds is a gap). Revision 2: two eligible wins are consecutive when this machine observed no
 *   other round start, result or abort, no unfinished round and no Teams play between them, and the second round
 *   started at most STREAK_MS after the first one's result (a whole round played unobserved in between, one of
 *   fewer than 20 players or while not tracked, does not fit into that time);
 * - a running round survives a boundary of the day machine that leaves its stream and life unchanged (revision 1
 *   dropped it at every boundary): its result counts only with the round token, starting population, stream and
 *   life of its observed start, as in revision 1; the collector itself drops the round at a real break
 *   (ineligibility, reconnect, an invalid phase, 30 minutes);
 * - Teams: the life's observed spawn and its low point (share under 20%, slot 3) belong to the life token and
 *   team. Revision 1 cleared both at every break; in Teams a stall is a gap of the competition family (no
 *   combat.accounting is offered in Teams or Battle Royale), so a life that stalled before 2,000 mass or between
 *   its low point and its recovery could no longer count. Neither is a hold: no missing update can fake an
 *   observed spawn, an observed low point or an observed recovery. The dominance hold still restarts at a break.
 * Thresholds and checkpoint (schema 2) unchanged; a revision 1 checkpoint is migrated as it is.
 * Revision 1 header:
 * January 9, revision 1: Conquer & Survive, a grouped day (API 3) of the Daily Trophy SDK.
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
/* R9-1: the longest time from a win's result to the next round's observed start for a streak */
const STREAK_MS = 300000;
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
    low: { mass: number; team: string } | null = null;
    dominanceMs = 0;
    round: { id: string; players: number; stream: string; life: string } | null = null;
    done: string[] = [];
    /* the eligible wins in a row and the time of the last one's result (R9-1) */
    winRun = 0; winAt = 0;
    /* r3 (DC-C05), display only: the time of the latest accepted frame and the latest Teams mass (-1: none
     * since the Teams continuity ended); no rule reads it */
    now = { at: -1, mass: -1 };
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    add(k: Key, n = 1): void { this.p[k] = Math.min(limits[k], this.p[k] + n); }
    /* R9-1: the spawn and the low point stay with the life token (a new life clears them) */
    private teamsReset(): void { this.prev = null; this.dominanceMs = 0; this.now.mass = -1; }
    /* a boundary (gap, reset, death, eligibility change): the Teams continuity ends; a running round stays
     * (R9-1: its result must match its start's round, population, stream and life) */
    resetContinuity(): void { this.teamsReset(); }
    private breakAll(): number { this.teamsReset(); this.round = null; this.winRun = 0; return mask(this.p); }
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
                this.spawn = f.spawnConfirmed; this.grown = false; this.recovered = false; this.low = null;
            }
            const prev = this.prev, dt = prev ? f.at - prev.at : 0;
            const adjacent = !!prev && prev.team === c.team && dt >= 0 && dt <= 1000 && c.intervalMs <= dt && (dt === 0 || c.intervalMs > 0);
            if (!adjacent && prev) this.teamsReset();
            if (adjacent) this.add('captures', c.captures.filter(v => v >= 100).length);
            if (this.spawn && !this.grown && c.mass >= 2000) { this.add('growth'); this.grown = true; }
            if (c.mass >= 10000) this.add('mass');
            if (this.low && this.low.team !== c.team) this.low = null;
            if (!this.recovered && c.share < .20 && !this.low) this.low = { mass: c.mass, team: c.team };
            if (!this.recovered && this.low && c.share > .50 && c.mass >= this.low.mass + 2000) {
                this.add('comebacks'); this.recovered = true; this.low = null;
            }
            const dominant = c.share >= .60 && c.mass >= 3000;
            if (dominant && adjacent && prev && prev.dominant) this.dominanceMs += c.intervalMs;
            else this.dominanceMs = 0;
            if (this.dominanceMs >= DOMINANCE_MS) this.add('dominance');
            this.now.at = f.at; this.now.mass = c.mass;
            this.prev = { team: c.team, at: f.at, dominant };
            return mask(this.p);
        }
        if (c.mode !== 'agario.battleroyale') return this.breakAll();
        if (!A.identity(c.round) || !['start', 'playing', 'result', 'abort'].includes(c.phase) ||
            !Number.isSafeInteger(c.startPlayers) || c.startPlayers < 2 || c.startPlayers > 10000 ||
            (c.phase === 'result' && (!Number.isSafeInteger(c.place) || c.place < 1 || c.place > c.startPlayers))) throw Error('Invalid Battle Royale evidence');
        this.teamsReset(); this.spawn = false; this.low = null; this.life = '';
        this.now.at = f.at;
        const id = c.round, r = this.round;
        if (c.phase === 'start') {
            if (this.done.includes(id) || (r && r.id === id)) return mask(this.p);
            // an unfinished round, or a start too long after the last win, breaks the streak (R9-1)
            if (r || f.at - this.winAt > STREAK_MS) this.winRun = 0;
            this.round = { id, players: c.startPlayers, stream: f.stream, life: f.life };
        } else if (c.phase === 'abort' || !r || r.id !== id || r.players !== c.startPlayers || r.stream !== f.stream || r.life !== f.life) {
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
                this.winRun = this.winRun + 1;
                this.winAt = f.at;
                if (this.winRun >= 2) this.add('streak');
            } else this.winRun = 0;
        }
        return mask(this.p);
    }
    private finish(id: string): void {
        this.done.push(id);
        if (this.done.length > ROUNDS) this.done.shift();
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const m = mask(this.p), mass = this.now.mass;
        switch (slot) {
            case 1: return (m & 1) || this.p.growth >= limits.growth ? [] : [
                row('growth-life', 'This life: mass toward 2,000', this.spawn && !this.grown && mass >= 0 ? Math.min(mass, 2000) : 0, 2000, 'mass')];
            case 3: {
                if (m & 4) return [];
                const low = this.low;
                return [
                    row('comeback-low', 'Low point observed (this life)', low ? 1 : 0, 1, 'count'),
                    row('comeback-gain', 'Mass gained since the low point', low && mass >= 0 ? Math.min(2000, Math.max(0, mass - low.mass)) : 0, 2000, 'mass')];
            }
            case 5: {
                if (m & 16) return [];
                const out: TrophyObjective[] = [];
                if (!this.p.mass) out.push(row('teams-mass', 'Teams mass now', mass >= 0 ? Math.min(mass, 10000) : 0, 10000, 'mass'));
                if (!this.p.dominance) out.push(row('dominance-hold', 'Current dominance hold', Math.floor(this.dominanceMs / 1000), DOMINANCE_MS / 1000, 'seconds'));
                // a win counts toward the streak only while a running round started in time or the next could still
                if (!this.p.streak) out.push(row('win-run', 'Battle Royale wins in a row', this.winRun && (this.round || this.now.at - this.winAt <= STREAK_MS) ? Math.min(this.winRun, 2) : 0, 2, 'count'));
                return out;
            }
            default: return [];
        }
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
    date: '01-09', revision: 3, schema: 2, capabilities, create: initial => new January09(initial), restore,
    project: f => f,
    // revision 1 and 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, s) => (rows[s - 1] as readonly (readonly [Key, string])[]).map(([k, label]) => {
        const target = limits[k], current = Math.min(p[k], target);
        return { id: k, label, current, target, done: current >= target, unit: 'count' as const };
    }),
    attempt: (m, slot) => (m as January09).attempt(slot)
}));
})();
