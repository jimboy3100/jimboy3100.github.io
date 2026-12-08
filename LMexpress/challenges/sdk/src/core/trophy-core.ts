/* Daily Trophy SDK core, contract 1.2.2 (#143): window.DailyTrophies.
 *
 * Engine neutral by construction: it uses the ES2022 library and the public declarations
 * (sdk/spec/trophy-sdk.d.ts) only; no DOM, no storage API, no timer and no mod global. The host
 * gives it time, scheduling, storage and day loading through a TrophyPlatform
 * (sdk/src/platform/browser for browsers). The specification is sdk/spec/; where this file and the
 * specification disagree, the specification wins.
 *
 * Owns: the UTC calendar and ledger keys, the award totals, capability negotiation against the
 * registry (sdk/spec/capabilities.json, mirrored in REGISTRY and checked equal by
 * developers/tests/trophy-sdk.js), the authoring library (defineGroupedDay), grouped day
 * registration and the reference dispatcher, the evidence builder (an adapter's canonical evidence
 * from its raw observations, sdk/spec/observations.md) and the attachment runtime: one adapter, one
 * generation-checked evidence ingress, one bounded queue, one day machine, atomic ledger writes.
 *
 * Nothing here is called by gameplay code except the adapter's sink.publish, which validates and
 * queues synchronously (cost proportional to the records of one transaction) and never throws.
 * Delivery to the day machine runs in bounded slices scheduled by the platform. */
const DailyTrophies: TrophySdkGlobal = (function () {
    'use strict';
    const contract = Object.freeze({ major: 1 as const, minor: 2, version: '1.2.2' });
    const limits: TrophyLimits = Object.freeze({
        budgetMs: 4, queueMax: 1024, ownCellsMax: 16, combatMax: 4096, splitMax: 4096, cooperativeMax: 256, consumptionMax: 256,
        ownersMax: 64, groupCheckpointChars: 20480, stagesPerSlot: 64, objectivesPerSlot: 8, callMs: 50, costMs: 250, restartsMax: 3, saveEveryMs: 5000
    });
    /* the API 2 slot checkpoint bound (core/live.ts), checked when a record is read */
    const SLOT_CHARS = 4096;
    /* the capability registry: the view each capability fills and what it requires (capabilities.json) */
    interface Entry { readonly view: string | null; readonly requires: readonly string[] }
    const entry = (view: string | null, ...requires: string[]): Entry => Object.freeze({ view, requires: Object.freeze(requires) });
    const REGISTRY: Readonly<Record<string, Entry>> = Object.freeze({
        'source.agario.live': entry(null, 'lifecycle'),
        'source.agario.party': entry(null, 'source.agario.live', 'party.ownership'),
        'lifecycle': entry(null),
        'ownership': entry(null, 'lifecycle'),
        'world.mass': entry('world', 'lifecycle'),
        'world.cells': entry('world', 'world.mass', 'ownership'),
        'world.interval': entry('world', 'world.mass'),
        'consumption.own': entry('consumption', 'world.mass'),
        'combat.eats': entry('combat', 'ownership'),
        'combat.accounting': entry(null, 'combat.eats'),
        'merge.natural': entry(null, 'combat.eats'),
        'rank.fresh': entry('rank', 'ownership'),
        'rank.listed': entry('board', 'lifecycle'),
        'split.confirmed': entry('splitInteractions', 'ownership'),
        'virus.remote': entry('splitInteractions', 'split.confirmed'),
        'interference': entry(null),
        'party.ownership': entry(null, 'ownership'),
        'split.lineage': entry(null, 'split.confirmed'),
        'jump.motion': entry('cooperativeMotion', 'split.lineage', 'event.time-bounds'),
        'event.time-bounds': entry(null),
        /* the live API version 2 ids (core/live-api.d.ts) */
        'source.agario.ffa': entry(null), 'evidence.life': entry(null), 'evidence.world': entry(null), 'evidence.eat': entry(null),
        'evidence.loss': entry(null), 'evidence.merge': entry(null), 'evidence.cells': entry(null), 'evidence.rank': entry(null)
    });
    const dates = new Set(Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2001, 0, i + 1)).toISOString().slice(5, 10)));
    function isDate(date: string): boolean { return typeof date === 'string' && dates.has(date); }
    function utcDay(wall: number) {
        const d = new Date(wall), year = d.getUTCFullYear(), start = Date.UTC(year, d.getUTCMonth(), d.getUTCDate());
        const date = d.toISOString().slice(5, 10);
        return Object.freeze({ year, date, start, end: start + 86400000, annual: dates.has(date) });
    }
    function key(scope: string, year: number, date: string): string { return scope + '|' + year + '|' + date; }
    /* every total is derived from the unique awards (scope|year|MM-DD|slot): duplicates never add */
    function totals(list: readonly TrophyAward[]) {
        const seen = new Set<string>(), daysSeen = new Set<string>();
        let trophies = 0;
        for (const a of list) {
            if (!a || seen.has(a.id) || !(a.slot >= 1 && a.slot <= 5)) continue;
            seen.add(a.id);
            daysSeen.add(a.scope + '|' + a.year + '|' + a.date);
            trophies += a.slot;
        }
        return Object.freeze({ trophies, slots: seen.size, days: daysSeen.size });
    }
    const ID = /^[a-z][a-z0-9.-]*$/;
    const posInt = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 1;
    /* Array.isArray that keeps a declared readonly element type (Array.isArray narrows it to any[]) */
    const isList = (x: unknown): x is readonly unknown[] => Array.isArray(x);
    /* capability negotiation for one mode (capabilities.md "Negotiation"): an offer counts only in a
     * listed mode and only when everything it requires is offered too */
    function negotiate(required: readonly TrophyCapabilityRequirement[], descriptor: TrophyAdapterDescriptor, mode: string): TrophyNegotiation {
        const inMode = new Map<string, number>(), anyMode = new Map<string, number>(), declared = new Map<string, string>();
        const offers: readonly unknown[] = descriptor && Array.isArray(descriptor.capabilities) ? descriptor.capabilities : [];
        for (const raw of offers) {
            const o = raw as Partial<TrophyCapabilityOffer> | null;
            if (!o || typeof o.id !== 'string' || !ID.test(o.id) || typeof o.revision !== 'number' || !Number.isSafeInteger(o.revision) || o.revision < 1 || !Array.isArray(o.modes)) continue;
            anyMode.set(o.id, Math.max(anyMode.get(o.id) || 0, o.revision));
            if (mode && o.modes.indexOf(mode) >= 0) inMode.set(o.id, Math.max(inMode.get(o.id) || 0, o.revision));
        }
        const gone: readonly unknown[] = descriptor && Array.isArray(descriptor.unavailable) ? descriptor.unavailable : [];
        for (const raw of gone) {
            const u = raw as Partial<TrophyUnavailableCapability> | null;
            if (u && typeof u.id === 'string' && typeof u.reason === 'string') declared.set(u.id, u.reason.slice(0, 400));
        }
        const effective = (id: string, depth: number): boolean => {
            const e = REGISTRY[id];
            if (!e || !inMode.has(id) || declared.has(id) || depth > 16) return false;
            return e.requires.every(r => effective(r, depth + 1));
        };
        const missing: TrophyCapabilityGap[] = [];
        for (const r of required || []) {
            const id = r && typeof r.id === 'string' ? r.id : '', min = r && Number.isSafeInteger(r.minimumRevision) && r.minimumRevision >= 1 ? r.minimumRevision : 1;
            const gap = (reason: TrophyCapabilityGap['reason'], offered: number, detail: string): void => { missing.push(Object.freeze({ id, minimumRevision: min, offered, reason, detail })); };
            if (!REGISTRY[id]) gap('unknown', 0, 'not in the capability registry of contract ' + contract.version);
            else if (declared.has(id)) gap('declared', 0, declared.get(id) || '');
            else if (!anyMode.has(id)) gap('missing', 0, 'not offered');
            else if (!inMode.has(id)) gap('mode', 0, 'not offered in mode ' + (mode || '(none)'));
            else if ((inMode.get(id) || 0) < min) gap('revision', inMode.get(id) || 0, 'offered below revision ' + min);
            else if (!effective(id, 0)) gap('missing', inMode.get(id) || 0, 'requires ' + (REGISTRY[id] || entry(null)).requires.filter(x => !effective(x, 1)).join(', '));
        }
        return Object.freeze({ ok: missing.length === 0, missing: Object.freeze(missing) });
    }
    /* whether one of the ids is the target or requires it, directly or through another capability
     * (the registry's requirements, capabilities.json) */
    function requiresCapability(ids: Iterable<string>, target: string): boolean {
        const seen = new Set<string>(), todo = Array.from(ids);
        for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
            if (id === target) return true;
            if (seen.has(id) || !Object.prototype.hasOwnProperty.call(REGISTRY, id)) continue;
            seen.add(id);
            for (const r of (REGISTRY[id] as Entry).requires) todo.push(r);
        }
        return false;
    }
    /* the offers of one mode, one per id (its highest revision) */
    function offersIn(descriptor: TrophyAdapterDescriptor, mode: string): readonly Readonly<{ id: string; revision: number }>[] {
        const best = new Map<string, number>();
        for (const o of descriptor.capabilities) {
            if (o && typeof o.id === 'string' && ID.test(o.id) && posInt(o.revision) && Array.isArray(o.modes) && o.modes.indexOf(mode) >= 0) best.set(o.id, Math.max(best.get(o.id) || 0, o.revision));
        }
        return Object.freeze(Array.from(best, ([id, revision]) => Object.freeze({ id, revision })));
    }

    /* ---------------------------------------------------------------- authoring library (authoring.md) */

    const identity = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 160;
    function validOwnership(f: Readonly<{ localLife: string; ownedLives: readonly string[] }>): boolean {
        const a = f.ownedLives;
        if (!identity(f.localLife) || !Array.isArray(a) || a.length === 0 || a.length > 64) return false;
        let found = false; const seen = a.length > 8 ? new Set<string>() : null;
        for (let i = 0; i < a.length; i++) {
            const owner = a[i];
            if (!identity(owner)) return false;
            if (seen) { if (seen.has(owner)) return false; seen.add(owner); } else if (a.indexOf(owner) !== i) return false;
            if (owner === f.localLife) found = true;
        }
        return found;
    }
    function independent(f: Readonly<{ localLife: string; ownedLives: readonly string[] }>, owner: unknown): boolean { return identity(owner) && !f.ownedLives.includes(owner); }
    function slotsFromMask(mask: number): TrophySlot[] {
        const out: TrophySlot[] = [];
        for (let i = 0; i < 5; i++) if (mask & (1 << i)) out.push((i + 1) as TrophySlot);
        return out;
    }
    const BOUNDARIES: readonly string[] = ['gap', 'life-end', 'reset', 'ineligible', 'combat-settled'];
    /* checkpoint data: JSON, bounded; a value JSON cannot hold or a checkpoint over the bound throws */
    function jsonData(value: unknown): TrophyJson {
        const text = JSON.stringify(value);
        if (typeof text !== 'string' || text.length > limits.groupCheckpointChars) throw new Error('Checkpoint too large');
        const parsed: unknown = JSON.parse(text);
        return parsed as TrophyJson; /* JSON.parse of JSON.stringify output is JSON data */
    }
    /* The standard grouped-day wrapper (authoring.md "defineGroupedDay"): the January 1-3 candidates'
     * contract boundary, unchanged in behaviour (header validation, ordering, gaps, boundaries). */
    function defineGroupedDay<P extends object, F>(h: TrophyGroupedDayHooks<P, F>): TrophyGroupedDay {
        const ids = h.capabilities.slice().sort();
        if (new Set(ids).size !== ids.length) throw new Error('Duplicate capabilities');
        /* a minimum revision above 1 only for a listed capability (a capability revision, capabilities.md) */
        const revs = h.revisions || {};
        for (const id of Object.keys(revs)) if (ids.indexOf(id) < 0 || !posInt(revs[id])) throw new Error('Invalid capability revision ' + id);
        const requiredCapabilities = Object.freeze(ids.map(id => Object.freeze({ id, minimumRevision: revs[id] || 1 })));
        const date = h.date, revision = h.revision, schema = h.schema;
        return Object.freeze({
            apiVersion: 3 as const, date, revision, checkpointSchema: schema, requiredCapabilities,
            create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
                if (cp && (cp.version !== 1 || cp.date !== date || cp.revision !== revision || cp.schema !== schema)) throw new Error('Incompatible checkpoint');
                const machine = h.create(cp ? h.restore(cp.data) : undefined);
                let lastSeq = -1, lastAt = -1, stream: string | null = null, life: string | null = null, failed = false;
                const reset = (): void => { machine.resetContinuity(); stream = null; life = null; };
                return Object.freeze({
                    acceptMask(m: TrophyDayMessage): number {
                        if (failed) throw new Error('Evaluator faulted');
                        try {
                            if (!m || m.version !== 1 || !identity(m.stream) || !identity(m.life) || !Number.isSafeInteger(m.seq) || m.seq < 1 || !Number.isFinite(m.at) || m.at < 0 || !validOwnership(m) || m.life !== m.localLife) throw new Error('Invalid canonical header');
                            if (m.seq <= lastSeq) return 0;
                            if (m.at < lastAt) throw new Error('Clock reversed');
                            const gap = lastSeq >= 0 && m.seq !== lastSeq + 1;
                            const same = !gap && stream === m.stream && life === m.life;
                            lastSeq = m.seq; lastAt = m.at;
                            if (!same) reset();
                            if (m.kind === 'boundary') {
                                if (BOUNDARIES.indexOf(m.reason) < 0) throw new Error('Unknown boundary');
                                const mask = m.reason === 'combat-settled' && same && m.complete === true && h.settle ? h.settle(machine, true) : 0;
                                reset();
                                return mask;
                            }
                            if (m.kind !== 'frame' || typeof m.eligible !== 'boolean' || typeof m.continuity !== 'boolean' || typeof m.spawnConfirmed !== 'boolean') throw new Error('Invalid canonical message');
                            if (!m.eligible || !m.continuity || gap) { reset(); return 0; }
                            stream = m.stream; life = m.life;
                            const mask = machine.acceptMask(h.project(m));
                            if (!Number.isInteger(mask) || mask < 0 || mask > 31) throw new Error('Invalid mask');
                            return mask;
                        } catch (e) { failed = true; reset(); throw e; }
                    },
                    checkpoint(): TrophyGroupCheckpoint {
                        if (failed) throw new Error('Evaluator faulted');
                        const data = jsonData(h.restore(machine.snapshot()));
                        return Object.freeze({ version: 1 as const, date, revision, schema, data });
                    },
                    progress(slot: TrophySlot): readonly TrophyObjective[] {
                        if (failed) throw new Error('Evaluator faulted');
                        return h.objectives(machine.snapshot(), slot);
                    },
                    resetContinuity: reset
                });
            }
        });
    }
    const authoring: TrophyAuthoringApi = Object.freeze({ slotsFromMask, identity, validOwnership, independent, defineGroupedDay });

    /* ---------------------------------------------------------------- registration and the reference dispatcher */

    /* a grouped day package; sorted: the requirements must be sorted (a registered package) */
    function validDay(day: TrophyGroupedDay, sorted: boolean): void {
        if (!day || day.apiVersion !== 3 || !isDate(day.date) || !posInt(day.revision) || !posInt(day.checkpointSchema) || typeof day.create !== 'function' ||
            (day.migrateV2 !== undefined && typeof day.migrateV2 !== 'function') || !isList(day.requiredCapabilities) || day.requiredCapabilities.length > 64) throw new Error('Unsupported day definition');
        let previous = '';
        const seen = new Set<string>();
        for (const c of day.requiredCapabilities) {
            if (!c || typeof c.id !== 'string' || !ID.test(c.id) || !posInt(c.minimumRevision) || seen.has(c.id) || (sorted && c.id <= previous)) throw new Error('Invalid requirement');
            seen.add(c.id);
            previous = c.id;
        }
    }
    const loaded = new Map<string, TrophyGroupedDay>();
    let loading: { readonly date: string; readonly revision: number; day: TrophyGroupedDay | null } | null = null;
    let chain: Promise<unknown> = Promise.resolve();
    function registerDay(day: TrophyGroupedDay): void {
        validDay(day, true);
        const slot = loading;
        if (!slot || slot.day || day.date !== slot.date || day.revision !== slot.revision) throw new Error('Unexpected day registration');
        slot.day = day;
    }
    /* one load at a time, so a registration always belongs to the load in progress */
    function loadDay(date: string, revision: number, loadScript: () => Promise<unknown>): Promise<TrophyGroupedDay> {
        const id = date + '/r' + revision;
        const known = loaded.get(id);
        if (known) return Promise.resolve(known);
        const run = chain.then(async function (): Promise<TrophyGroupedDay> {
            const again = loaded.get(id);
            if (again) return again;
            if (!isDate(date) || !posInt(revision)) throw new Error('Invalid day ' + id);
            const slot: { readonly date: string; readonly revision: number; day: TrophyGroupedDay | null } = { date, revision, day: null };
            loading = slot;
            try {
                await loadScript();
                const day = slot.day;
                if (!day) throw new Error('Day ' + id + ' did not register');
                loaded.set(id, day);
                return day;
            } finally { if (loading === slot) loading = null; }
        });
        chain = run.catch(() => undefined);
        return run;
    }
    /* the deterministic in-memory reference (the January 1-3 candidates' activate): negotiation of
     * exact revisions once, then one machine; any throw deactivates it */
    function dispatcher(day: TrophyGroupedDay, offers: readonly Pick<TrophyCapabilityOffer, 'id' | 'revision'>[], checkpoint?: TrophyGroupCheckpoint): TrophyDispatcher {
        validDay(day, false);
        const available = new Map<string, number>();
        for (const c of offers) {
            if (!c || typeof c.id !== 'string' || !ID.test(c.id) || !posInt(c.revision) || available.has(c.id)) throw new Error('Invalid capability offer');
            available.set(c.id, c.revision);
        }
        const required = new Set<string>();
        for (const c of day.requiredCapabilities) {
            required.add(c.id);
            if ((available.get(c.id) || 0) < c.minimumRevision) throw new Error('Missing capability ' + c.id);
        }
        const machine = day.create(checkpoint || null);
        let active = true;
        return Object.freeze({
            date: day.date,
            wants: (capability: string): boolean => active && required.has(capability),
            accept(message: TrophyDayMessage): number {
                if (!active) return 0;
                try {
                    const m = machine.acceptMask(message);
                    if (!Number.isInteger(m) || m < 0 || m > 31) throw new Error('Invalid mask');
                    return m;
                } catch (e) { active = false; throw e; }
            },
            checkpoint(): TrophyGroupCheckpoint { if (!active) throw new Error('Dispatcher inactive'); return machine.checkpoint(); },
            progress(slot: TrophySlot): readonly TrophyObjective[] { if (!active) throw new Error('Dispatcher inactive'); return machine.progress(slot); },
            stop(): void { if (active) { active = false; machine.resetContinuity(); } }
        });
    }

    /* ---------------------------------------------------------------- ledger validation (persistence.md) */

    function validCheckpoint(raw: unknown, date: string, revision: number, schema: number): TrophyGroupCheckpoint {
        const c = raw as Partial<TrophyGroupCheckpoint> | null;
        if (!c || typeof c !== 'object' || c.version !== 1 || c.date !== date || c.revision !== revision || c.schema !== schema || c.data === undefined) throw new Error('Invalid checkpoint');
        return Object.freeze({ version: 1 as const, date, revision, schema, data: jsonData(c.data) });
    }
    function validRecord(raw: unknown, id: string): TrophyDayRecord | null {
        if (raw === null || raw === undefined) return null;
        const r = raw as Partial<TrophyDayRecord>;
        if (typeof r !== 'object' || r.id !== id || typeof r.scope !== 'string' || !posInt(r.year) || typeof r.date !== 'string' || !posInt(r.seq) ||
            !Array.isArray(r.slots) || r.slots.length !== 5) throw new Error('Corrupt record');
        r.slots.forEach(function (s: TrophyStoredSlot, i: number) {
            if (!s || s.slot !== i + 1 || !posInt(s.revision) || !posInt(s.schema) || !Array.isArray(s.stages) || s.stages.length > limits.stagesPerSlot ||
                s.stages.some(x => typeof x !== 'string') || JSON.stringify(s.checkpoint === undefined ? null : s.checkpoint).length > SLOT_CHARS) throw new Error('Corrupt record');
        });
        const g = r.group;
        if (g !== undefined && (!g || g.api !== 3 || !posInt(g.revision) || !posInt(g.schema))) throw new Error('Corrupt record');
        if (g) validCheckpoint(g.checkpoint, r.date, g.revision, g.schema);
        return r as TrophyDayRecord;
    }

    /* ---------------------------------------------------------------- evidence validation (evidence.md) */

    function bad(): Error { return new Error('Malformed evidence'); }
    type Fields = Readonly<Record<string, unknown>>;
    const obj = (x: unknown): Fields => { if (!x || typeof x !== 'object' || Array.isArray(x)) throw bad(); return x as Fields; };
    const tok = (x: unknown): string => { if (!identity(x)) throw bad(); return x; };
    const bool = (x: unknown): boolean => { if (typeof x !== 'boolean') throw bad(); return x; };
    const count = (x: unknown): number => { if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0) throw bad(); return x; };
    const mass = (x: unknown): number => { if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1e9) throw bad(); return x; };
    const time = (x: unknown): number => { if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) throw bad(); return x; };
    const list = (x: unknown, max: number): readonly unknown[] => { if (!Array.isArray(x) || x.length > max) throw bad(); return x; };
    const tokens = (x: unknown, max: number): readonly string[] => Object.freeze(list(x, max).map(tok));
    function oneOf<T extends string>(x: unknown, allowed: readonly T[]): T {
        for (const a of allowed) if (x === a) return a;
        throw bad();
    }
    function copyWorld(raw: unknown, cells: boolean, interval: boolean): TrophyWorldView {
        const v = obj(raw);
        return Object.freeze({
            mass: mass(v.mass), count: count(v.count),
            ...(cells ? {
                births: count(v.births),
                cells: Object.freeze(list(v.cells, limits.ownCellsMax).map(function (c): TrophyOwnedCell { const o = obj(c); return Object.freeze({ id: tok(o.id), mass: mass(o.mass), owner: tok(o.owner) }); }))
            } : {}),
            ...(interval ? { intervalMs: time(v.intervalMs) } : {})
        });
    }
    /* marker: the day requires rank.fresh revision 2 (listed and the outside marker, evidence.md
     * "rank"); a revision 1 day gets exactly the revision 1 view */
    function copyRank(raw: unknown, marker: boolean): TrophyRankView {
        const v = obj(raw);
        const rank = v.rank === null ? null : count(v.rank);
        if (rank === 0) throw bad();
        const base = { owner: v.owner === null ? null : tok(v.owner), rank, fresh: bool(v.fresh), population: count(v.population), epoch: count(v.epoch) };
        if (!marker) return Object.freeze(base);
        const listed = count(v.listed), outside = bool(v.outside);
        /* outside: a fresh board of listed rows without the player (the exact rank stays unknown) */
        if (listed > 1000 || (outside && (rank !== null || !base.fresh || listed < 1)) || (rank !== null && rank > listed)) throw bad();
        return Object.freeze({ ...base, listed, outside });
    }
    function copyCombat(raw: unknown): readonly TrophyCombatEat[] {
        return Object.freeze(list(raw, limits.combatMax).map(function (x): TrophyCombatEat {
            const v = obj(x);
            return Object.freeze({
                victim: tok(v.victim), eater: tok(v.eater), victimOwner: tok(v.victimOwner), eaterOwner: v.eaterOwner === null ? null : tok(v.eaterOwner),
                kind: oneOf(v.kind, ['enemy', 'loss', 'merge', 'unknown-loss'] as const), mass: mass(v.mass)
            });
        }));
    }
    function copySplit(raw: unknown): readonly TrophySplitInteraction[] {
        return Object.freeze(list(raw, limits.splitMax).map(function (x): TrophySplitInteraction {
            const v = obj(x);
            switch (v.kind) {
                case 'split': return Object.freeze({ kind: 'split' as const, owner: tok(v.owner), action: tok(v.action), children: tokens(v.children, limits.ownCellsMax), beforeMass: mass(v.beforeMass), beforeCount: count(v.beforeCount) });
                case 'loss': return Object.freeze({ kind: 'loss' as const, victimOwner: tok(v.victimOwner), eaterOwner: tok(v.eaterOwner), victim: tok(v.victim), eater: tok(v.eater), mass: mass(v.mass), eaterMass: mass(v.eaterMass) });
                case 'virus': return Object.freeze({ kind: 'virus' as const, eaterOwner: tok(v.eaterOwner), eater: tok(v.eater), virus: tok(v.virus), beforeMass: mass(v.beforeMass), ordinaryNearby: bool(v.ordinaryNearby) });
                case 'capture': return Object.freeze({ kind: 'capture' as const, victimOwner: tok(v.victimOwner), eaterOwner: tok(v.eaterOwner), victim: tok(v.victim), eater: tok(v.eater), mass: mass(v.mass) });
                case 'unknown-loss': return Object.freeze({ kind: 'unknown-loss' as const });
                default: throw bad();
            }
        }));
    }
    function copyCooperative(raw: unknown): TrophyCooperativeView {
        const v = obj(raw);
        const events = Object.freeze(list(v.events, limits.cooperativeMax).map(function (x): TrophyCooperativeEvent {
            const e = obj(x), lo = time(e.lo), hi = time(e.hi);
            if (hi < lo) throw bad();
            switch (e.kind) {
                case 'begin': return Object.freeze({ kind: 'begin' as const, lo, hi, attacker: tok(e.attacker), donor: tok(e.donor), enemyOwner: tok(e.enemyOwner), target: tok(e.target), root: tok(e.root), initialMass: mass(e.initialMass), targetMass: mass(e.targetMass) });
                case 'donor-split': {
                    const c = tokens(e.children, 2);
                    if (c.length !== 2) throw bad();
                    return Object.freeze({ kind: 'donor-split' as const, lo, hi, owner: tok(e.owner), parent: tok(e.parent), children: Object.freeze([c[0] as string, c[1] as string] as const) });
                }
                case 'jump': return Object.freeze({ kind: 'jump' as const, lo, hi, owner: tok(e.owner), action: tok(e.action), cell: tok(e.cell), totalBefore: mass(e.totalBefore), cellMass: mass(e.cellMass) });
                case 'transfer': return Object.freeze({ kind: 'transfer' as const, lo, hi, victimOwner: tok(e.victimOwner), eaterOwner: tok(e.eaterOwner), victim: tok(e.victim), eater: tok(e.eater), action: tok(e.action), mass: mass(e.mass), inJump: bool(e.inJump) });
                case 'kill': return Object.freeze({ kind: 'kill' as const, lo, hi, eaterOwner: tok(e.eaterOwner), victim: tok(e.victim), owner: tok(e.owner), eater: tok(e.eater), action: tok(e.action), mass: mass(e.mass), eaterMass: mass(e.eaterMass), inJump: bool(e.inJump) });
                case 'interference': return Object.freeze({ kind: 'interference' as const, lo, hi });
                default: throw bad();
            }
        }));
        return Object.freeze({ events, alive: tokens(v.alive, limits.cooperativeMax), donorLeaves: tokens(v.donorLeaves, limits.cooperativeMax) });
    }
    function copyConsumption(raw: unknown): readonly TrophyConsumption[] {
        return Object.freeze(list(raw, limits.consumptionMax).map(function (x): TrophyConsumption {
            const v = obj(x);
            switch (v.kind) {
                case 'eat': return Object.freeze({ kind: 'eat' as const, target: oneOf(v.target, ['food', 'virus', 'ejected', 'cell', 'ownUnit'] as const), mass: mass(v.mass) });
                case 'loss': return Object.freeze({ kind: 'loss' as const, by: oneOf(v.by, ['cell', 'virus', 'ownUnit', 'unknown'] as const), mass: mass(v.mass) });
                case 'merge': return Object.freeze({ kind: 'merge' as const, mass: mass(v.mass) });
                case 'own.added': case 'own.removed': return Object.freeze({ kind: v.kind, mass: mass(v.mass) });
                default: throw bad();
            }
        }));
    }
    function copyBoard(raw: unknown): TrophyBoardView {
        const v = obj(raw), listed = count(v.listed), rank = count(v.rank);
        if (listed < 1 || listed > 1000 || rank > listed) throw bad();
        return Object.freeze({ rank, listed, intervalMs: time(v.intervalMs), worst: count(v.worst) });
    }

    /* ---------------------------------------------------------------- the evidence builder (observations.md) */

    /* records of one update (consumption: limits.consumptionMax; combat and split interactions
     * together: RECORDS_MAX) and the split requests held */
    const RECORDS_MAX = 512, SPLIT_PENDING_MAX = 8;
    /* the requests that need the detail observations */
    const DETAIL: readonly string[] = ['ownership', 'world.cells', 'combat.eats', 'combat.accounting', 'merge.natural', 'rank.fresh', 'split.confirmed', 'virus.remote', 'interference'];
    const NO_UNITS: readonly string[] = Object.freeze([]);
    type Body = TrophyEvidenceMessage extends infer E ? E extends TrophyEvidenceMessage ? Omit<E, 'generation' | 'seq' | 'at'> : never : never;
    type Obs<K extends TrophyObservation['kind']> = Extract<TrophyObservation, { kind: K }>;
    const span = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
    /* One adapter's evidence from its raw observations: the subscription and its generation, status,
     * streams, lives and resets, the transaction of each update (staging, bounds, completeness),
     * own-cell incarnations and births, combat records and their accounting, the rank view, and the
     * correlation of split requests, births and virus pops. Game-specific values are the adapter's
     * options; the tokens are <session>.l<life>, .c<connection>.e<epoch>.s<segment> (stream),
     * .c<connection> (server), .i<n> (own or remote cell incarnation), .p<n> (the owner of remote
     * incarnation n), .x<k> (an eater out of view), .a<k> (a split action), .<unit key> (a unit). */
    function evidenceBuilder(o: TrophyEvidenceBuilderOptions): TrophyEvidenceBuilder {
        const cellsMax = o && o.cellsMax !== undefined ? o.cellsMax : limits.ownCellsMax;
        if (!o || o.version !== 1 || !o.descriptor || !identity(o.session) || typeof o.mono !== 'function' || typeof o.status !== 'function' || !posInt(cellsMax) || cellsMax > limits.ownCellsMax ||
            (o.splitMs !== undefined && !span(o.splitMs)) || (o.popMs !== undefined && !span(o.popMs)) || (o.rankFreshMs !== undefined && !span(o.rankFreshMs))) throw new Error('Invalid evidence builder options');
        const descriptor = o.descriptor, splitMs = o.splitMs, popMs = o.popMs, rankFreshMs = o.rankFreshMs;
        interface Sub {
            readonly generation: string;
            readonly sink: TrophyEvidenceSink;
            seq: number;
            /* the families requested: world (world.mass, world.cells, world.interval), its cells and
             * interval, consumption, combat, split interactions, rank (rank.fresh), board (rank.listed) */
            readonly world: boolean;
            readonly cells: boolean;
            readonly interval: boolean;
            readonly consumption: boolean;
            readonly combat: boolean;
            readonly accounting: boolean;
            readonly split: boolean;
            readonly rank: boolean;
            readonly board: boolean;
            /* any world family: a world update becomes a transaction */
            readonly tx: boolean;
            /* the detail is needed; owners are then complete */
            readonly detail: boolean;
            closed: boolean;
        }
        let sub: Sub | null = null, lastAt = 0, lastStatus = '', scope = '';
        /* the observation header: connection generation, world epoch, life; segment: the stream */
        let conn = 0, epoch = 0, life = 0, segment = 0, packet = 0, spawn = false;
        /* the records of the open update; overflow or an invalid update: no transaction */
        const buffer: TrophyConsumption[] = [];
        const combatBuf: TrophyCombatEat[] = [];
        const splitBuf: TrophySplitInteraction[] = [];
        let bufPacket = -1, bufBad = false, incomplete = false;
        /* the open update: a record no requested kind describes (flaw), records with another player's
         * cell (foreign), an own virus eat (pop) */
        let flaw = false, foreign = 0, popHere = false;
        /* the cells observation of the open update (copied) */
        let wx: { packet: number; cells: number[]; unexplained: boolean } | null = null;
        /* the local lives other than the earning one, and whether a remote cell may be a unit's */
        let units: readonly string[] = NO_UNITS, unitsKey = '', multibox = false;
        /* own incarnations of the last world transaction of this life (two sets in turn); seed: the next
         * one starts the comparison (its cells are not births) */
        let prevCells = new Set<number>(), nextCells = new Set<number>(), seed = true;
        /* the last world transaction of this life: own mass and count (-1: none since the seed) */
        let lastMass = -1, lastCount = -1, popAt = -Infinity, actionSeq = 0, unknownSeq = 0;
        /* split requests not yet matched (their times) */
        const pending: number[] = [];
        /* the last board of this life (rank.fresh) and the rank epoch */
        let lastBoard: Readonly<{ rank: number; listed: number; t: number; stream: string }> | null = null;
        let rankEpoch = 0, rankFresh = false, rankValue: number | null = null, rankPop = -1, rankStream = '', rankOutside = false;
        /* combat.accounting: world transactions of the current stream and whether all were complete */
        let segTx = 0, segClean = true;
        let held: Readonly<{ rank: number; listed: number; t: number }> | null = null;
        const lifeToken = (): string => o.session + '.l' + life;
        const streamToken = (): string => o.session + '.c' + conn + '.e' + epoch + '.s' + segment;
        /* a cell incarnation; the owner of a remote one (one per incarnation: no remote cell is linked to
         * a player); an eater out of view; a split request */
        const cellToken = (n: number): string => o.session + '.i' + n;
        const remoteOwner = (n: number): string => o.session + '.p' + n;

        function send(body: Body, t: number): void {
            const s = sub;
            if (!s || s.closed) return;
            const at = Math.max(lastAt, t);
            lastAt = at;
            try { s.sink.publish(Object.freeze({ ...body, generation: s.generation, seq: ++s.seq, at })); } catch (e) { /* the sink never throws; the game never sees it */ }
        }
        /* combat.accounting: the end of the current stream's accounting segment; complete only when the
         * caller's end loses nothing (a death after its last update, a stall) and every world
         * transaction of the segment was complete */
        function settle(ok: boolean, t: number): void {
            const s = sub, n = segTx, clean = segClean;
            segTx = 0; segClean = true;
            if (!s || s.closed || !s.accounting || !n) return;
            send({ kind: 'lifecycle', transition: 'combat.settled', stream: streamToken(), life: lifeToken(), complete: ok && clean }, t);
        }
        /* evidence of the coming updates may not continue the last one: births and splits restart */
        function forget(): void { seed = true; pending.length = 0; lastMass = -1; lastCount = -1; }
        function statusChanged(): void {
            if (!sub) return;
            const st = o.status();
            const k = st.scope + '|' + st.mode + '|' + st.eligible + '|' + st.reason;
            if (k === lastStatus) return;
            /* an eligibility, scope or mode change starts a new stream */
            if (lastStatus) { settle(false, o.mono()); segment++; }
            lastStatus = k;
            scope = st.scope;
            send({ kind: 'status', session: o.session, scope: st.scope, mode: st.mode, eligible: st.eligible, reason: st.reason }, o.mono());
        }
        function clear(): void {
            buffer.length = 0; combatBuf.length = 0; splitBuf.length = 0;
            bufPacket = -1; bufBad = false; flaw = false; foreign = 0; popHere = false;
        }
        function open(p: number): void { if (p !== bufPacket) { clear(); bufPacket = p; } }
        function header(h: TrophyObservationHeader): void {
            if (h.connection === conn && h.epoch === epoch) return;
            const first = conn === 0 && epoch === 0, why = h.connection !== conn ? 'connection' as const : 'world' as const;
            if (!first) settle(false, h.t);
            conn = h.connection; epoch = h.epoch;
            segment++;
            clear();
            forget();
            lastBoard = null;
            if (!first) send({ kind: 'lifecycle', transition: 'reset', reason: why }, h.t);
        }
        function base() {
            const s = sub, full = !!s && s.detail;
            return {
                kind: 'transaction' as const, session: o.session, scope, server: o.session + '.c' + conn, connection: conn, epoch, packet,
                stream: streamToken(), life: lifeToken(), owners: Object.freeze({ local: lifeToken(), units: full ? units : NO_UNITS, complete: full }),
                spawnConfirmed: spawn, time: null
            };
        }
        /* the rank view of a world transaction (rank.fresh): the own row of the last board of this
         * stream, fresh while at most rankFreshMs old; rank null when not fresh or not listed (an exact
         * rank outside the listed rows is never known); population: the players the board proves (its
         * rows, plus the player when not among them); the epoch changes at every change of rank,
         * freshness, population, the outside marker or stream.
         * Revision 2: listed, the rows of the fresh board (0: not fresh), and outside, the board lists
         * them and none is the player's while he is alive (alive: own cells in this transaction). The
         * board is of this life only (lastBoard is cleared at every life start and reset; the adapter
         * reports a board only while the earning life plays), so a spawn, a death or the time between
         * lives is never "outside" */
        function rankView(t: number, alive: boolean): TrophyRankView {
            const b = lastBoard, stream = streamToken();
            const fresh = !!b && b.stream === stream && t >= b.t && t - b.t <= (rankFreshMs as number);
            const rank = fresh && b && b.rank > 0 ? b.rank : null;
            const population = fresh && b ? (b.rank > 0 ? b.listed : b.listed + 1) : 0;
            const listed = fresh && b ? b.listed : 0, outside = fresh && !!b && b.rank === 0 && alive;
            if (fresh !== rankFresh || rank !== rankValue || population !== rankPop || stream !== rankStream || outside !== rankOutside) {
                rankEpoch++; rankFresh = fresh; rankValue = rank; rankPop = population; rankStream = stream; rankOutside = outside;
            }
            return Object.freeze({ owner: rank !== null ? lifeToken() : null, rank, fresh, population, epoch: rankEpoch, listed, outside });
        }
        /* one world transaction (death: the losses of the update that ended the life) */
        function world(mass: number, count: number, dt: number, t: number, death: boolean): void {
            const s = sub;
            /* the death's losses belong to the life that was eligible: the status the death changed
             * follows its end */
            if (!death) statusChanged();
            const x = wx && wx.packet === packet ? wx : null;
            wx = null;
            if (popHere) popAt = t;
            if (!s || s.closed || !s.tx) { clear(); spawn = false; return; }
            if (bufBad || incomplete || (s.detail && !death && !x)) {
                /* never a partial transaction: a gap instead (a missing cells observation: the
                 * subscription changed inside the update) */
                if (bufBad || (s.detail && !death && !x && !incomplete)) send({ kind: 'gap', reason: bufBad ? 'overflow' : 'capability' }, t);
                settle(false, t);
                clear(); incomplete = false; spawn = false; segment++;
                forget();
                return;
            }
            let complete = true, births = 0, cells: TrophyOwnedCell[] | null = null, split: TrophySplitInteraction | null = null;
            if (s.detail) {
                /* while a remote cell may be a unit's, it is not proven independent */
                if (flaw || (foreign && multibox) || (x && x.unexplained && (s.combat || s.split))) complete = false;
                const L = lifeToken(), list = x ? x.cells : [];
                cells = [];
                const born: string[] = [];
                nextCells.clear();
                for (let i = 0; i + 1 < list.length; i += 2) {
                    const n = list[i] as number, m = list[i + 1] as number;
                    nextCells.add(n);
                    const id = cellToken(n);
                    cells.push(Object.freeze({ id, mass: m, owner: L }));
                    if (!seed && !prevCells.has(n)) born.push(id);
                }
                const swap = prevCells; prevCells = nextCells; nextCells = swap;
                births = born.length;
                if (s.split && !death) {
                    while (pending.length && t - (pending[0] as number) > (splitMs as number)) pending.shift();
                    /* new own cells come from a split request or a pop (an own cell ate a virus), or
                     * are the spawn's (the first world transaction of a life); exactly one request and
                     * no pop near: that request's split, else nothing is said and the update is
                     * incomplete when a request or nothing explains them.
                     * Overlapping requests (#143): one cell before and one new cell is exactly one
                     * split step (a split makes at most one new cell of each cell; two steps of one
                     * cell make two or three), whichever pending request it answers. It is that
                     * step's split; the oldest request is taken (requests act in the order sent) and
                     * the later ones stay pending for their own cells. More cells before leave the
                     * number of steps unknown: nothing is said, as for any other ambiguity */
                    if (born.length && lastCount > 0) {
                        const popNear = t - popAt <= (popMs as number);
                        const step = !popNear && born.length <= lastCount && (pending.length === 1 || (pending.length > 1 && lastCount === 1));
                        if (step) {
                            split = Object.freeze({ kind: 'split' as const, owner: L, action: o.session + '.a' + (++actionSeq), children: Object.freeze(born), beforeMass: lastMass, beforeCount: lastCount });
                            pending.shift();
                        } else {
                            if (pending.length || !popNear) complete = false;
                            pending.length = 0;
                        }
                    }
                }
                seed = false;
                lastMass = mass; lastCount = count;
            }
            segTx++;
            if (!complete) segClean = false;
            const head = base();
            send({
                ...head, source: 'world', complete,
                ...(s.world ? { world: Object.freeze({ mass, count, ...(s.cells && cells ? { births, cells: Object.freeze(cells) } : {}), ...(s.interval ? { intervalMs: dt } : {}) }) } : {}),
                ...(s.rank ? { rank: rankView(t, !death && count > 0) } : {}),
                ...(s.combat ? { combat: Object.freeze(combatBuf.slice()) } : {}),
                /* a split comes first: its request preceded the update */
                ...(s.split ? { splitInteractions: Object.freeze(split ? [split as TrophySplitInteraction, ...splitBuf] : splitBuf.slice()) } : {}),
                ...(s.consumption ? { consumption: Object.freeze(buffer.slice()) } : {})
            }, t);
            clear();
            spawn = false;
        }
        function flush(): void {
            const h = held, s = sub;
            held = null;
            if (!h || !s || s.closed || !s.board) return;
            statusChanged();
            const head = base();
            send({ ...head, source: 'board', complete: true, board: Object.freeze({ rank: h.rank, listed: h.listed, intervalMs: 0, worst: 0 }) }, h.t);
        }
        function record(ev: Exclude<TrophyObservation, Obs<'eat.detail' | 'cells' | 'split.sent'>>): void {
            if (!sub) return;
            if (held && ev.kind !== 'board.interval') flush();
            if (ev.kind === 'life.end') {
                /* the losses of the update that ended the life come first, then the settled
                 * accounting, then the end (mass 0) */
                if (ev.cause === 'death' && (buffer.length || combatBuf.length || splitBuf.length || flaw) && bufPacket > packet) { packet = bufPacket; world(0, 0, 0, ev.t, true); }
                clear();
                settle(ev.cause === 'death', ev.t);
                send({ kind: 'lifecycle', transition: 'life.end', stream: streamToken(), life: lifeToken(), cause: ev.cause }, ev.t);
                header(ev);
                return;
            }
            header(ev);
            switch (ev.kind) {
                case 'life.start':
                    settle(false, ev.t);
                    life = ev.life; segment++; spawn = !ev.joined; incomplete = false;
                    clear();
                    forget();
                    /* a life already running when observation began: its cells are not births */
                    prevCells.clear();
                    seed = ev.joined;
                    lastBoard = null; popAt = -Infinity;
                    statusChanged();
                    send({ kind: 'lifecycle', transition: 'life.start', stream: streamToken(), life: lifeToken(), spawnConfirmed: !ev.joined }, ev.t);
                    return;
                case 'eat': case 'loss': case 'merge': case 'own.added': case 'own.removed': {
                    if (ev.life !== life) return;
                    open(ev.packet);
                    if (buffer.length >= limits.consumptionMax) { bufBad = true; return; }
                    buffer.push(ev.kind === 'eat' ? Object.freeze({ kind: 'eat' as const, target: ev.target, mass: ev.mass }) :
                        ev.kind === 'loss' ? Object.freeze({ kind: 'loss' as const, by: ev.by, mass: ev.mass }) :
                            ev.kind === 'merge' ? Object.freeze({ kind: 'merge' as const, mass: ev.mass }) : Object.freeze({ kind: ev.kind, mass: ev.mass }));
                    return;
                }
                case 'world':
                    if (ev.life !== life) return;
                    if (bufPacket !== ev.packet) clear();
                    packet = ev.packet;
                    world(ev.mass, ev.count, ev.intervalMs, ev.t, false);
                    return;
                case 'gap':
                    /* the stream changes; an update that lost evidence (overflow, invalid) publishes no
                     * transaction. A stall loses no update: its segment settles complete; any other gap
                     * may have lost one: births and splits restart */
                    if (ev.reason === 'overflow' || ev.reason === 'invalid') incomplete = true;
                    settle(ev.reason === 'stall', ev.t);
                    if (ev.reason !== 'stall') forget();
                    segment++;
                    send({ kind: 'gap', reason: ev.reason }, ev.t);
                    return;
                case 'board':
                    if (ev.life !== life) return;
                    held = Object.freeze({ rank: ev.rank, listed: ev.listed, t: ev.t });
                    lastBoard = Object.freeze({ rank: ev.rank, listed: ev.listed, t: ev.t, stream: streamToken() });
                    return;
                case 'board.interval': {
                    const h = held, s = sub;
                    held = null;
                    if (!h || !s || s.closed || !s.board || ev.life !== life) return;
                    statusChanged();
                    const head = base();
                    send({ ...head, source: 'board', complete: true, board: Object.freeze({ rank: h.rank, listed: h.listed, intervalMs: ev.intervalMs, worst: ev.worst }) }, ev.t);
                    return;
                }
            }
        }
        /* one eat with a local cell or a virus involved, as combat and split interaction records. A local
         * cell eating a local cell is the contract's merge (merge.natural, the adapter's offer, certifies
         * that it is a natural one) */
        function eatDetail(x: Obs<'eat.detail'>): void {
            const s = sub;
            open(x.packet);
            if (!s || !s.detail || bufBad) return;
            if (combatBuf.length + splitBuf.length >= RECORDS_MAX - 2) { bufBad = true; return; }
            const L = lifeToken();
            if (x.victimRole === 'virus') {
                /* an own cell ate a virus: a pop (its new cells are no split) */
                if (x.eaterRole === 'own') { popHere = true; return; }
                if (x.eaterRole !== 'player' || !s.split) return;
                foreign++;
                if (!(x.eaterMass > 0)) { flaw = true; return; }
                splitBuf.push(Object.freeze({ kind: 'virus' as const, eaterOwner: remoteOwner(x.eater), eater: cellToken(x.eater), virus: cellToken(x.victim), beforeMass: x.eaterMass, ordinaryNearby: x.ordinary }));
                return;
            }
            if (x.victimRole === 'own') {
                switch (x.eaterRole) {
                    case 'own':
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: L, kind: 'merge' as const, mass: x.mass }));
                        return;
                    case 'player':
                        foreign++;
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: remoteOwner(x.eater), kind: 'loss' as const, mass: x.mass }));
                        if (s.split) {
                            if (x.eaterMass > 0) splitBuf.push(Object.freeze({ kind: 'loss' as const, victimOwner: L, eaterOwner: remoteOwner(x.eater), victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass, eaterMass: x.eaterMass }));
                            else flaw = true;
                        }
                        return;
                    case 'unknown':
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: o.session + '.x' + (++unknownSeq), victimOwner: L, eaterOwner: null, kind: 'unknown-loss' as const, mass: x.mass }));
                        if (s.split) splitBuf.push(Object.freeze({ kind: 'unknown-loss' as const }));
                        return;
                    default:
                        /* no kind of the contract describes it */
                        flaw = true;
                        return;
                }
            }
            if (x.eaterRole !== 'own') return;
            foreign++;
            if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: remoteOwner(x.victim), eaterOwner: L, kind: 'enemy' as const, mass: x.mass }));
            if (s.split) splitBuf.push(Object.freeze({ kind: 'capture' as const, victimOwner: remoteOwner(x.victim), eaterOwner: L, victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass }));
        }
        function detail(x: Obs<'eat.detail' | 'cells' | 'split.sent'>): void {
            const s = sub;
            if (!s || s.closed || !s.detail) return;
            if (held) flush();
            switch (x.kind) {
                case 'eat.detail': eatDetail(x); return;
                case 'cells': {
                    open(x.packet);
                    if (x.cells.length > 2 * cellsMax || x.cells.length % 2) { bufBad = true; return; }
                    wx = { packet: x.packet, cells: x.cells.slice(), unexplained: x.unexplained };
                    multibox = x.remoteUnproven;
                    const k = x.units.join(',');
                    if (k !== unitsKey) { unitsKey = k; units = Object.freeze(x.units.map(u => o.session + '.' + u)); }
                    return;
                }
                case 'split.sent':
                    if (!s.split) return;
                    if (pending.length >= SPLIT_PENDING_MAX) pending.shift();
                    pending.push(x.t);
                    return;
            }
        }
        function observe(x: TrophyObservation): void {
            switch (x.kind) {
                case 'eat.detail': case 'cells': case 'split.sent': detail(x); return;
                default: record(x);
            }
        }
        const adapter: TrophyGameEvidenceAdapter = Object.freeze({
            descriptor,
            subscribe(request: TrophyEvidenceRequest, sink: TrophyEvidenceSink): TrophySubscription {
                const wanted: readonly TrophyCapabilityRequirement[] | null = request && Array.isArray(request.capabilities) ? request.capabilities : null;
                if (!request || request.contractMajor !== 1 || typeof request.generation !== 'string' || !wanted) throw new Error('Unsupported request');
                const ids = new Set(wanted.map(c => c.id));
                const has = (id: string): boolean => ids.has(id);
                const world = has('world.mass') || has('world.interval') || has('world.cells'), consumption = has('consumption.own');
                const combat = has('combat.eats') || has('combat.accounting') || has('merge.natural');
                const split = has('split.confirmed') || has('virus.remote'), rank = has('rank.fresh');
                /* a timing the adapter did not declare is never assumed */
                if ((split && (splitMs === undefined || popMs === undefined)) || (rank && rankFreshMs === undefined)) throw new Error('Unsupported request');
                const s: Sub = {
                    generation: request.generation, sink, seq: 0, closed: false,
                    world, cells: has('world.cells'), interval: has('world.interval'), consumption, combat, accounting: has('combat.accounting'), split, rank,
                    board: has('rank.listed'), tx: world || consumption || combat || split || rank, detail: DETAIL.some(has)
                };
                sub = s;
                lastStatus = '';
                held = null;
                segTx = 0; segClean = true;
                wx = null;
                forget();
                statusChanged();
                return Object.freeze({ close(): void { s.closed = true; if (sub === s) sub = null; } });
            }
        });
        const wants = (): boolean => !!sub && !sub.closed && sub.detail;
        return Object.freeze({ adapter, observe, wants, flush, statusChanged });
    }

    /* ---------------------------------------------------------------- the attachment runtime (lifecycle-and-clocks.md) */

    type Unseq<T> = T extends unknown ? Omit<T, 'seq'> : never;
    type Pending = Unseq<TrophyDayMessage>;
    type Hdr = Readonly<{ stream: string; life: string; localLife: string; ownedLives: readonly string[]; at: number }>;
    interface Group {
        readonly scope: string;
        readonly year: number;
        readonly date: string;
        readonly end: number;
        readonly key: string;
        readonly day: TrophyGroupedDay;
        readonly offers: readonly Readonly<{ id: string; revision: number }>[];
        readonly views: ReadonlySet<string>;
        readonly cells: boolean;
        readonly interval: boolean;
        /* rank.fresh required at revision 2 or more: listed and the outside marker are delivered */
        readonly rankMarker: boolean;
        /* ownership required, directly or through a capability requiring it: owners.complete is promised */
        readonly owned: boolean;
        readonly store: TrophyLedgerStore;
        readonly release: () => void;
        disp: TrophyDispatcher | null;
        record: TrophyDayRecord | null;
        /* masks: stored awards (any API) and prepared, not yet committed ones */
        awarded: number;
        pending: number;
        /* the newest valid checkpoint (prepared or committed): restarts begin here */
        good: TrophyGroupCheckpoint | null;
        readonly stages: string[][];
        restarts: number;
        suspended: boolean;
        closing: Promise<void> | null;
        /* settles the closing group's drain once the pump delivered what was queued */
        drained: (() => void) | null;
        dead: boolean;
        dirty: boolean;
        lastSave: number;
        again: boolean;
        saving: Promise<void> | null;
        tries: number;
        cancelRetry: (() => void) | null;
        calls: number;
        cost: number;
    }
    const REASONS: readonly (TrophyIneligibleReason | '')[] = ['', 'idle', 'source', 'server', 'mode', 'practice', 'replay', 'assisted', 'spectating', 'account', 'unsupported'];
    let attachments = 0;

    function attach(P: TrophyPlatform, adapter: TrophyGameEvidenceAdapter): TrophyAttachment {
        const aid = ++attachments;
        let state: TrophyAttachmentState = 'attaching', reason = '', missing: readonly TrophyCapabilityGap[] = Object.freeze([]);
        const counters = { accepted: 0, delivered: 0, stale: 0, duplicate: 0, malformed: 0, gaps: 0, overflow: 0, faults: 0, late: 0 };
        /* generation -> still open */
        const issued = new Map<string, boolean>();
        let generations = 0, generation = '', sub: TrophySubscription | null = null, lastSeq = 0, lastAt = -Infinity;
        let status: TrophyStatusMessage | null = null;
        let group: Group | null = null, act = 0, activating = false, blocked = '', lastDate = '', lastRevision = 0, lastWall = -Infinity;
        let detached = false, detaching: Promise<void> | null = null;
        const queue: Pending[] = [];
        let head = 0, frameSince = false, hdr: Hdr | null = null, pumpCancel: (() => void) | null = null, daySeq = 0;
        let readyResolve: () => void = () => undefined;
        const ready = new Promise<void>(function (resolve) { readyResolve = resolve; });
        /* the adapter's descriptor, read once into plain data: an adapter that is missing, malformed or
         * throws while it is read is incompatible, never an exception or a rejection */
        let descriptor: TrophyAdapterDescriptor | null = null;
        try {
            const raw: unknown = adapter && typeof adapter === 'object' && typeof adapter.subscribe === 'function' ? JSON.stringify(adapter.descriptor) : undefined;
            descriptor = typeof raw === 'string' ? JSON.parse(raw) as TrophyAdapterDescriptor : null;
        } catch (e) { descriptor = null; }

        const notify = (): void => { try { P.onChange(); } catch (e) { /* the host's repaint is not ours */ } };
        function setState(next: TrophyAttachmentState, why: string): void {
            if (state === 'detached') return;
            if (next === state && why === reason) return;
            state = next; reason = why;
            notify();
        }
        function invalidate(): void { act++; activating = false; }

        /* ---- subscriptions: the new generation is open before subscribe, the old one closed after it */
        const sink: TrophyEvidenceSink = Object.freeze({
            publish(m: TrophyEvidenceMessage): void {
                try { ingest(m); } catch (e) { counters.faults++; }
            }
        });
        function subscribe(reqs: readonly TrophyCapabilityRequirement[]): void {
            const old = sub, oldGen = generation;
            const gen = 'a' + aid + '.g' + (++generations);
            generation = gen;
            issued.set(gen, true);
            lastSeq = 0; lastAt = -Infinity;
            sub = null;
            if (oldGen) issued.set(oldGen, false);
            try {
                /* never a minor beyond the adapter's (versioning.md) */
                const supported = descriptor && Number.isSafeInteger(descriptor.supportedMinor) && descriptor.supportedMinor >= 0 ? descriptor.supportedMinor : 0;
                const request: TrophyEvidenceRequest = Object.freeze({
                    contractMajor: contract.major, contractMinor: Math.min(contract.minor, supported), generation: gen,
                    capabilities: Object.freeze(reqs.map(r => Object.freeze({ id: r.id, minimumRevision: r.minimumRevision })))
                });
                const s = adapter.subscribe(request, sink);
                if (!s || typeof s.close !== 'function') throw new Error('Invalid subscription');
                if (generation === gen && !detached) sub = s;
                else { issued.set(gen, false); s.close(); }
            } catch (e) {
                issued.set(gen, false);
                setState('incompatible', 'subscribe');
                /* no evidence can come: an activation in progress is dropped */
                if (!group) invalidate();
            }
            if (old) try { old.close(); } catch (e) { /* closing is idempotent and best effort */ }
        }

        /* ---- the queue of day messages: bounded, delivered in slices */
        function live(): Group | null {
            const g = group;
            return g && g.disp && !g.closing && !g.suspended ? g : null;
        }
        function push(p: Pending): void {
            if (queue.length - head >= limits.queueMax) {
                /* overflow: the queued evidence is dropped for one gap; no catch-up burst */
                counters.overflow++;
                queue.length = 0; head = 0;
                frameSince = false;
                if (hdr) queue.push(boundaryOf('gap'));
            } else queue.push(p);
            if (!pumpCancel) pumpCancel = P.schedule(pump, 0);
        }
        function boundaryOf(why: TrophyDayBoundary['reason'], complete?: boolean): Pending {
            const h = hdr as Hdr;
            return Object.freeze({
                kind: 'boundary' as const, version: 1 as const, stream: h.stream, life: h.life, at: h.at, localLife: h.localLife, ownedLives: h.ownedLives,
                reason: why, ...(complete === undefined ? {} : { complete })
            });
        }
        /* a boundary is sent only after a frame since the previous one, with that frame's identity */
        function brk(why: TrophyDayBoundary['reason'], complete?: boolean): void {
            if (!live() || !frameSince || !hdr) return;
            frameSince = false;
            push(boundaryOf(why, complete));
        }
        function pump(): void {
            pumpCancel = null;
            const g = group;
            if (!g || !g.disp) { queue.length = 0; head = 0; if (g) drainDone(g); return; }
            const start = P.mono();
            let delivered = false;
            while (head < queue.length && group === g && g.disp) {
                if (delivered && P.mono() - start >= limits.budgetMs) { pumpCancel = P.schedule(pump, 0); break; }
                deliver(g, queue[head++] as Pending);
                delivered = true;
            }
            if (head >= queue.length) { queue.length = 0; head = 0; }
            /* a closing group: its final save follows the drain (finish), no periodic one */
            if (g.closing) { if (!pumpCancel) drainDone(g); }
            else if (group === g && g.dirty && !g.dead && P.mono() - g.lastSave >= limits.saveEveryMs) void save(g);
            if (delivered) notify();
        }
        function drainDone(g: Group): void {
            const done = g.drained;
            g.drained = null;
            if (done) done();
        }
        function deliver(g: Group, p: Pending): void {
            const disp = g.disp;
            if (!disp) return;
            const msg: TrophyDayMessage = Object.freeze({ ...p, seq: ++daySeq });
            const t = P.mono();
            let mask = 0;
            try { mask = disp.accept(msg); } catch (e) { fault(g, 'throw'); return; }
            const dt = P.mono() - t;
            counters.delivered++;
            g.calls++; g.cost += dt;
            if (dt > limits.callMs) { fault(g, 'slow'); return; }
            if (g.calls >= 1000) {
                if (g.cost > limits.costMs) { fault(g, 'slow'); return; }
                g.calls = 0; g.cost = 0;
            }
            g.dirty = true;
            const fresh = mask & ~(g.awarded | g.pending) & 31;
            if (fresh) {
                /* candidates: the checkpoint of the same machine state is prepared with them */
                if (!prepare(g)) return;
                g.pending |= fresh;
                void save(g);
            } else if (msg.kind === 'boundary' && msg.reason !== 'combat-settled') void save(g);
        }
        function prepare(g: Group): boolean {
            if (!g.disp) return false;
            try { g.good = validCheckpoint(g.disp.checkpoint(), g.day.date, g.day.revision, g.day.checkpointSchema); return true; } catch (e) { fault(g, 'checkpoint'); return false; }
        }
        /* a machine fault: discard it and restart from the newest valid checkpoint, at most restartsMax times */
        function fault(g: Group, why: string): void {
            counters.faults++;
            const d = g.disp;
            g.disp = null;
            if (d) try { d.stop(); } catch (e) { /* a faulted machine may throw again */ }
            if (++g.restarts <= limits.restartsMax) {
                try { g.disp = dispatcher(g.day, g.offers, g.good || undefined); return; } catch (e) { why = 'restore'; }
            }
            blocked = g.key;
            void finish(g, 'faulted', why);
        }
        function progressRows(g: Group, slot: TrophySlot): readonly TrophyObjective[] {
            if (!g.disp) return Object.freeze([]);
            const raw: unknown = g.disp.progress(slot);
            if (!Array.isArray(raw) || raw.length > limits.objectivesPerSlot) throw new Error('Invalid progress');
            const rows: readonly unknown[] = raw;
            return Object.freeze(rows.map(function (x): TrophyObjective {
                const o = obj(x);
                if (typeof o.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(o.id) || typeof o.label !== 'string' || !o.label.trim() || o.label.length > 80 ||
                    typeof o.current !== 'number' || !Number.isFinite(o.current) || typeof o.target !== 'number' || !Number.isFinite(o.target) || typeof o.done !== 'boolean' ||
                    typeof o.unit !== 'string' || o.unit.length > 16) throw new Error('Invalid progress');
                return Object.freeze({ id: o.id, label: o.label, current: o.current, target: o.target, done: o.done, unit: o.unit });
            }));
        }

        /* ---- the ledger: one atomic write of the record (its API 2 slots kept), the group and the new awards */
        function save(g: Group): Promise<void> {
            if (g.dead) return Promise.resolve();
            g.again = true;
            if (!g.saving) g.saving = writeLoop(g).then(() => { g.saving = null; }, () => { g.saving = null; });
            return g.saving;
        }
        async function writeLoop(g: Group): Promise<void> {
            while (g.again && !g.dead) {
                g.again = false;
                if (!g.dirty && !g.pending) return;
                if (g.disp) {
                    try {
                        g.good = validCheckpoint(g.disp.checkpoint(), g.day.date, g.day.revision, g.day.checkpointSchema);
                        for (let n = 1; n <= 5; n++) {
                            const st = g.stages[n - 1] as string[];
                            progressRows(g, n as TrophySlot).forEach(p => { if (p.done && st.indexOf(p.id) < 0 && st.length < limits.stagesPerSlot) st.push(p.id); });
                        }
                    } catch (e) { fault(g, 'checkpoint'); if (g.dead) return; }
                }
                const cp = g.good;
                if (!cp) return;
                const base = g.record, bits = g.pending, wall = P.wall(), day = g.day;
                const slots = Object.freeze(([1, 2, 3, 4, 5] as const).map(function (n): TrophyStoredSlot {
                    const s = base ? base.slots[n - 1] : undefined;
                    return Object.freeze({
                        slot: n, revision: s ? s.revision : day.revision, schema: s ? s.schema : day.checkpointSchema,
                        checkpoint: s ? s.checkpoint : null, stages: Object.freeze((g.stages[n - 1] as string[]).slice())
                    });
                }));
                const record: TrophyDayRecord = Object.freeze({
                    id: g.key, scope: g.scope, year: g.year, date: g.date, seq: (base ? base.seq : 0) + 1, slots,
                    group: Object.freeze({ api: 3 as const, revision: day.revision, schema: day.checkpointSchema, checkpoint: cp }), updatedAt: wall
                });
                const awards = Object.freeze(slotsFromMask(bits).map(slot => Object.freeze({
                    id: g.key + '|' + slot, scope: g.scope, year: g.year, date: g.date, slot, trophies: slot, revision: day.revision, at: wall
                })));
                g.dirty = false;
                g.lastSave = P.mono();
                let result: 'ok' | 'conflict';
                try { result = await g.store.write(Object.freeze({ key: g.key, expectSeq: base ? base.seq : 0, record, awards })); } catch (e) {
                    g.dirty = true;
                    retry(g);
                    return;
                }
                if (result === 'conflict') {
                    /* another writer changed the record: stop, never merge stale state over it */
                    blocked = g.key;
                    g.dead = true;
                    void finish(g, 'conflict', 'write');
                    return;
                }
                g.record = record;
                g.awarded |= bits;
                g.pending &= ~bits;
                g.tries = 0;
                if (g.cancelRetry) { g.cancelRetry(); g.cancelRetry = null; }
                if (state === 'saveFailed' && group === g) setState(g.suspended ? 'unavailable' : 'tracking', g.date);
                /* an award is announced only after its write committed */
                for (const a of awards) try { P.onAward(a); } catch (e) { /* the host's notice is not ours */ }
                if (awards.length) notify();
            }
        }
        function retry(g: Group): void {
            g.tries++;
            if (group === g && !g.closing) setState('saveFailed', 'write');
            if (g.tries > 8 || g.cancelRetry || g.dead) return;
            g.cancelRetry = P.schedule(function () { g.cancelRetry = null; void save(g); }, Math.min(60000, 1000 * Math.pow(2, g.tries)));
        }
        /* end the group: deliver what is queued, save, release the lease, subscribe to status only.
         * None of it runs on the caller's stack (a world-update commit reaches it at UTC midnight, on a
         * clock set back or a scope change): the queue (bounded, closed to new messages: live() skips a
         * closing group) drains in the pump's slices, then the one final save, then the release. */
        function finish(g: Group, next: TrophyAttachmentState, why: string): Promise<void> {
            if (g.closing) return g.closing;
            const drained = group !== g ? Promise.resolve() : new Promise<void>(function (resolve) {
                g.drained = resolve;
                if (!pumpCancel) try { pumpCancel = P.schedule(pump, 0); } catch (e) { drainDone(g); }
            });
            g.closing = (async function (): Promise<void> {
                await drained;
                if (group === g) {
                    queue.length = 0; head = 0; frameSince = false; hdr = null;
                    if (pumpCancel) { pumpCancel(); pumpCancel = null; }
                }
                if (!g.dead) { g.again = true; await save(g); }
                if (g.saving) await g.saving;
                g.dead = true;
                if (g.cancelRetry) { g.cancelRetry(); g.cancelRetry = null; }
                if (g.disp) try { g.disp.stop(); } catch (e) { /* already faulted */ }
                try { g.release(); } catch (e) { /* the lease is released by the platform anyway */ }
                if (group === g) {
                    group = null;
                    if (!detached) subscribe([]);
                    setState(next, why);
                }
            })();
            return g.closing;
        }

        /* ---- activation (lifecycle-and-clocks.md "Activation"): every step generation-checked */
        function maybeActivate(): void {
            const st = status;
            if (detached || group || activating || !st || !st.eligible || !st.scope) return;
            const u = utcDay(P.wall());
            const k = key(st.scope, u.year, u.date);
            if (blocked === k || blocked === k + '|' + st.mode) return;
            void activate(++act, st, u);
        }
        async function activate(token: number, st: TrophyStatusMessage, u: ReturnType<typeof utcDay>): Promise<void> {
            activating = true;
            const scope = st.scope, mode = st.mode, k = key(scope, u.year, u.date);
            let release: (() => void) | null = null;
            const stale = (): boolean => token !== act || detached;
            const block = (s: TrophyAttachmentState, why: string, byMode: boolean): void => { blocked = k + (byMode ? '|' + mode : ''); setState(s, why); };
            lastDate = u.date; lastRevision = 0;
            try {
                if (!u.annual) { block('unpublished', u.date, false); return; }
                let day: TrophyGroupedDay | null = null;
                try { day = await P.resolveDay(u.date); } catch (e) { if (!stale()) block('faulted', 'load', false); return; }
                if (stale()) return;
                if (!day) { block('unpublished', u.date, false); return; }
                try { validDay(day, true); if (day.date !== u.date) throw new Error('date'); } catch (e) { block('incompatible', 'day', false); return; }
                lastRevision = day.revision;
                const neg = negotiate(day.requiredCapabilities, descriptor as TrophyAdapterDescriptor, mode);
                if (!neg.ok) { missing = neg.missing; block('unavailable', 'capabilities', true); return; }
                try { release = await P.lease(scope); } catch (e) { if (!stale()) block('storage', 'lease', false); return; }
                if (stale()) return;
                if (!release) { block('otherTab', 'lease', false); return; }
                let store: TrophyLedgerStore, read: Awaited<ReturnType<TrophyLedgerStore['read']>>;
                try { store = await P.openStore(); read = await store.read(k); } catch (e) { if (!stale()) block('storage', 'read', false); return; }
                if (stale()) return;
                let record: TrophyDayRecord | null;
                try { record = validRecord(read.record, k); } catch (e) { block('corrupt', 'record', false); return; }
                let cp: TrophyGroupCheckpoint | null = null;
                const migrate = day.migrateV2;
                try {
                    if (record && record.group) cp = record.group.checkpoint;
                    else if (record && migrate) {
                        const v2 = record.slots.filter(s => s.checkpoint !== null && s.checkpoint !== undefined)
                            .map(s => Object.freeze({ slot: s.slot as TrophySlot, revision: s.revision, schema: s.schema, data: s.checkpoint }));
                        if (v2.length) cp = migrate(Object.freeze(v2));
                        if (cp) cp = validCheckpoint(cp, day.date, day.revision, day.checkpointSchema);
                    }
                } catch (e) { block('faulted', 'migrate', false); return; }
                const offers = offersIn(descriptor as TrophyAdapterDescriptor, mode);
                let disp: TrophyDispatcher;
                try { disp = dispatcher(day, offers, cp || undefined); } catch (e) { block('faulted', 'restore', false); return; }
                const views = new Set<string>(), ids = new Set(day.requiredCapabilities.map(c => c.id));
                ids.forEach(id => { const e = REGISTRY[id]; if (e && e.view) views.add(e.view); });
                const awarded = (Array.isArray(read.awarded) ? read.awarded : []).reduce((m, s) => Number.isInteger(s) && s >= 1 && s <= 5 ? m | (1 << (s - 1)) : m, 0);
                const lease = release;
                release = null;
                group = {
                    scope, year: u.year, date: u.date, end: u.end, key: k, day, offers, views, cells: ids.has('world.cells'), interval: ids.has('world.interval'),
                    rankMarker: day.requiredCapabilities.some(c => c.id === 'rank.fresh' && c.minimumRevision >= 2), owned: requiresCapability(ids, 'ownership'), store, release: lease, disp, record, awarded, pending: 0, good: cp && cp.revision === day.revision && cp.schema === day.checkpointSchema ? cp : null,
                    stages: ([0, 1, 2, 3, 4]).map(i => record ? (record.slots[i] as TrophyStoredSlot).stages.slice(0, limits.stagesPerSlot) : []),
                    restarts: 0, suspended: false, closing: null, drained: null, dead: false, dirty: false, lastSave: P.mono(), again: false, saving: null, tries: 0, cancelRetry: null, calls: 0, cost: 0
                };
                daySeq = 0; frameSince = false; hdr = null; queue.length = 0; head = 0;
                lastWall = P.wall();
                missing = Object.freeze([]);
                setState('tracking', u.date);
                /* the evidence of the day, from a new generation on; the old one is closed */
                subscribe(day.requiredCapabilities);
                /* the adapter refused the day's evidence: the group ends at once (its lease released,
                 * nothing evaluated) and this day is not tried again on this attachment */
                if (!sub && !detached && group) { blocked = k; void finish(group, 'incompatible', 'subscribe'); return; }
                const now = status;
                if (now && now.mode !== mode) renegotiate(now.mode);
            } finally {
                if (release) try { release(); } catch (e) { /* best effort */ }
                if (token === act) activating = false;
                readyResolve();
            }
        }
        function renegotiate(mode: string): void {
            const g = group;
            if (!g || g.closing || !descriptor) return;
            const neg = negotiate(g.day.requiredCapabilities, descriptor, mode);
            if (!neg.ok) {
                if (!g.suspended) { brk('ineligible'); g.suspended = true; }
                missing = neg.missing;
                setState('unavailable', 'mode');
            } else if (g.suspended) {
                g.suspended = false;
                missing = Object.freeze([]);
                setState(g.tries ? 'saveFailed' : 'tracking', g.date);
            }
        }

        /* ---- ingress: one sink, generation, sequence and clock checks, then one handler per kind */
        function ingest(raw: unknown): void {
            if (detached) { counters.late++; return; }
            const m = raw as Partial<TrophyMessageHeader> | null;
            if (!m || typeof m !== 'object' || typeof m.generation !== 'string') { counters.malformed++; return; }
            const open = issued.get(m.generation);
            if (open === undefined) { counters.stale++; return; }
            if (!open) { counters.late++; return; }
            if (typeof m.seq !== 'number' || !Number.isSafeInteger(m.seq) || m.seq < 1 || typeof m.at !== 'number' || !Number.isFinite(m.at) || m.at < 0) {
                counters.malformed++; brk('gap'); return;
            }
            if (m.seq <= lastSeq) { counters.duplicate++; return; }
            if (m.seq > lastSeq + 1) { counters.gaps++; brk('gap'); }
            lastSeq = m.seq;
            if (m.at < lastAt) { counters.gaps++; brk('gap'); return; }
            lastAt = m.at;
            counters.accepted++;
            const msg = raw as TrophyEvidenceMessage;
            try {
                switch (msg.kind) {
                    case 'status': onStatus(msg); return;
                    case 'lifecycle': onLifecycle(msg); return;
                    case 'gap': oneOf(msg.reason, ['stall', 'fault', 'overflow', 'invalid', 'clock', 'capability'] as const); counters.gaps++; brk('gap'); return;
                    case 'transaction': onTransaction(msg); return;
                    default: throw bad();
                }
            } catch (e) {
                counters.malformed++;
                brk('gap');
            }
        }
        function onStatus(m: TrophyStatusMessage): void {
            const v = obj(m);
            if (!identity(v.session) || typeof v.scope !== 'string' || v.scope.length > 160 || typeof v.mode !== 'string' || v.mode.length > 64) throw bad();
            const next: TrophyStatusMessage = Object.freeze({ kind: 'status' as const, generation: m.generation, seq: m.seq, at: m.at, session: v.session, scope: v.scope, mode: v.mode, eligible: bool(v.eligible), reason: oneOf(v.reason, REASONS) });
            const prev = status;
            status = next;
            const g = group;
            if (g && !g.closing) {
                if (next.scope !== g.scope) {
                    /* scopes never merge: save and stop, then activate for the new scope */
                    brk('ineligible');
                    void finish(g, 'idle', 'scope').then(maybeActivate);
                    return;
                }
                if (prev && prev.eligible && !next.eligible) brk('ineligible');
                if (!prev || prev.mode !== next.mode) renegotiate(next.mode);
            } else if (activating && prev && prev.scope !== next.scope) invalidate();
            if (!group && !activating && (state === 'attaching' || state === 'tracking')) setState('idle', next.reason);
            maybeActivate();
        }
        function onLifecycle(m: TrophyLifecycleMessage): void {
            const v = obj(m);
            switch (v.transition) {
                case 'life.start': tok(v.stream); tok(v.life); bool(v.spawnConfirmed); maybeActivate(); return;
                case 'life.end': tok(v.stream); tok(v.life); oneOf(v.cause, ['death', 'disconnect', 'reset', 'ineligible', 'rollover', 'stop'] as const); brk('life-end'); return;
                case 'reset': oneOf(v.reason, ['world', 'server', 'connection'] as const); brk('reset'); return;
                case 'combat.settled': {
                    const stream = tok(v.stream), life = tok(v.life), complete = bool(v.complete), h = hdr;
                    brk('combat-settled', complete && !!h && h.stream === stream && h.life === life);
                    return;
                }
                default: throw bad();
            }
        }
        function onTransaction(m: TrophyTransactionMessage): void {
            const g = live(), st = status;
            if (!g || !st) return;
            const wall = P.wall();
            if (wall >= g.end || wall < lastWall - 2000) {
                /* UTC midnight (the new date activates at once) or a wall clock set back: tracking ends */
                if (wall < g.end) blocked = g.key;
                brk('ineligible');
                void finish(g, 'idle', wall >= g.end ? 'rollover' : 'clock').then(maybeActivate);
                return;
            }
            if (wall > lastWall) lastWall = wall;
            const v = obj(m);
            const source = oneOf(v.source, ['world', 'board'] as const);
            if (source === 'board' && !g.views.has('board')) return;
            tok(v.session); tok(v.server); count(v.connection); count(v.epoch); count(v.packet);
            if (v.scope !== st.scope) throw bad();
            const stream = tok(v.stream), life = tok(v.life), owners = obj(v.owners), local = tok(owners.local);
            const units = tokens(owners.units, limits.ownersMax - 1);
            const listed = bool(owners.complete);
            if (local !== life) throw bad();
            const ownedLives = Object.freeze([local].concat(units));
            if (!validOwnership({ localLife: local, ownedLives })) throw bad();
            /* ownership promises owners.complete on every transaction (capabilities.md): without it an
             * omitted local unit could pass for an independent player, so the packet did not deliver what
             * the offered capabilities promise and is incomplete (evidence.md "transaction"): no continuity */
            const complete = bool(v.complete) && (listed || !g.owned), spawnConfirmed = bool(v.spawnConfirmed);
            if (v.time !== null) { const t = obj(v.time); if (time(t.hi) < time(t.lo)) throw bad(); }
            const base = { kind: 'frame' as const, version: 1 as const, stream, life, at: m.at, localLife: local, ownedLives, eligible: st.eligible, continuity: complete, spawnConfirmed };
            const has = (view: string): boolean => g.views.has(view);
            const frame: Pending = source === 'board' ? Object.freeze({ ...base, board: copyBoard(v.board) }) : Object.freeze({
                ...base,
                ...(has('world') ? { world: copyWorld(v.world, g.cells, g.interval) } : {}),
                ...(has('rank') ? { rank: copyRank(v.rank, g.rankMarker) } : {}),
                ...(has('combat') ? { combat: copyCombat(v.combat) } : {}),
                ...(has('splitInteractions') ? { splitInteractions: copySplit(v.splitInteractions) } : {}),
                ...(has('cooperativeMotion') ? { cooperativeMotion: copyCooperative(v.cooperativeMotion) } : {}),
                ...(has('consumption') ? { consumption: copyConsumption(v.consumption) } : {})
            });
            hdr = Object.freeze({ stream, life, localLife: local, ownedLives, at: m.at });
            frameSince = true;
            push(frame);
        }

        /* ---- the attachment */
        function view(g: Group): TrophyGroupView {
            return Object.freeze({
                date: g.date, year: g.year, revision: g.day.revision,
                slots: Object.freeze(([1, 2, 3, 4, 5] as const).map(function (n): TrophySlotView {
                    let progress: readonly TrophyObjective[] = Object.freeze([]);
                    try { progress = progressRows(g, n); } catch (e) { /* invalid progress is shown as none */ }
                    return Object.freeze({ slot: n, trophies: n, completed: (g.awarded & (1 << (n - 1))) !== 0, progress });
                }))
            });
        }
        function diagnostics(): Readonly<TrophyDiagnosticSnapshot> {
            const g = group;
            return Object.freeze({
                state, reason, adapterId: descriptor && typeof descriptor.adapterId === 'string' ? descriptor.adapterId.slice(0, 64) : '', generation,
                date: g ? g.date : lastDate, revision: g ? g.day.revision : lastRevision, missing, counters: Object.freeze(Object.assign({}, counters)),
                view: g && !g.dead ? view(g) : null
            });
        }
        function detach(): Promise<void> {
            if (detaching) return detaching;
            detached = true;
            invalidate();
            detaching = (async function (): Promise<void> {
                const g = group;
                if (g) await finish(g, 'detached', '');
                group = null;
                issued.forEach((_, gen) => issued.set(gen, false));
                const s = sub;
                sub = null;
                if (s) try { s.close(); } catch (e) { /* idempotent */ }
                setState('detached', '');
                readyResolve();
            })();
            return detaching;
        }
        const attachment: TrophyAttachment = Object.freeze({ ready, diagnostics, detach });
        const d = descriptor;
        if (!d || typeof adapter.subscribe !== 'function' || typeof d.adapterId !== 'string' || !d.adapterId || d.adapterId.length > 64 || d.contractMajor !== contract.major ||
            !Array.isArray(d.capabilities) || !Array.isArray(d.unavailable)) {
            setState('incompatible', 'descriptor');
            readyResolve();
            return attachment;
        }
        subscribe([]);
        if (!activating && !group) {
            if (state === 'attaching') setState('idle', '');
            readyResolve();
        }
        return attachment;
    }
    function create(platform: TrophyPlatform): TrophySdk {
        if (!platform || typeof platform.mono !== 'function' || typeof platform.wall !== 'function' || typeof platform.schedule !== 'function' ||
            typeof platform.openStore !== 'function' || typeof platform.lease !== 'function' || typeof platform.resolveDay !== 'function') throw new Error('Invalid platform');
        return Object.freeze({
            attach(adapter: TrophyGameEvidenceAdapter): Promise<TrophyAttachment> {
                return Promise.resolve().then(() => attach(platform, adapter));
            }
        });
    }
    return Object.freeze({ contract, limits, authoring, registerDay, loadDay, negotiate, dispatcher, create, evidenceBuilder, isDate, utcDay, key, totals });
})();
