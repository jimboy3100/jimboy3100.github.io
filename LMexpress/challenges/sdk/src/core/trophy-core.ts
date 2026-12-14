/* Daily Trophy SDK core, contract 1.13.0 (#143, #221, #223, #238): window.DailyTrophies.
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
    const contract = Object.freeze({ major: 1 as const, minor: 13, version: '1.13.0' });
    const limits: TrophyLimits = Object.freeze({
        budgetMs: 4, queueMax: 1024, ownCellsMax: 16, combatMax: 4096, splitMax: 4096, cooperativeMax: 256, consumptionMax: 256,
        ownersMax: 64, deltasMax: 512, eatsMax: 256, inputsMax: 32, groupCheckpointChars: 20480, stagesPerSlot: 64, objectivesPerSlot: 8, callMs: 50, costMs: 250, restartsMax: 3, saveEveryMs: 5000
    });
    /* the observation families of a demand plan, in bit order (observations.md "Families"), and the
     * observe.* capability of each contract 1.3.0 family */
    const FAMILIES: readonly TrophyObservationFamily[] = Object.freeze(['records', 'detail', 'source', 'units', 'own-cells', 'cell-deltas', 'consumption', 'input', 'party', 'clan-ffa', 'dyinglight', 'strategy-local'] as const);
    const F_RECORDS = 1, F_DETAIL = 2, F_SOURCE = 4, F_UNITS = 8, F_OWN = 16, F_DELTAS = 32, F_EATS = 64, F_INPUT = 128, F_PARTY = 256, F_CLAN = 512, F_DYING = 1024, F_STRATEGY = 2048;
    const OBSERVE: Readonly<Record<string, number>> = Object.freeze({
        'observe.source': F_SOURCE, 'observe.units': F_UNITS, 'observe.own-cells': F_OWN, 'observe.cell-deltas': F_DELTAS,
        'observe.consumption': F_EATS, 'observe.input': F_INPUT, 'observe.party': F_PARTY, 'observe.clan-ffa': F_CLAN,
        'observe.dyinglight': F_DYING, 'observe.strategy-local': F_STRATEGY
    });
    const OBSERVE_IDS: readonly string[] = Object.freeze(Object.keys(OBSERVE));
    /* the families whose facts name local lives: the owners they rely on must be complete (detail) */
    const F_OWNED = F_UNITS | F_OWN | F_DELTAS | F_EATS | F_INPUT | F_CLAN;
    /* observe.clan-ffa: the longest interval between two consecutive samples that counts (a longer one
     * counts 0, never caught up), and an adapter's scope or participant key */
    /* observe.strategy-local: the oldest local sample an update may carry */
    const STRATEGY_AGE_MS = 1000;
    const CLAN_GAP_MS = 2000, CLAN_KEY = /^[A-Za-z0-9_-]{1,40}$/;
    const observeMask = (ids: Iterable<string>): number => { let m = 0; for (const id of ids) m |= OBSERVE[id] || 0; return m; };
    /* the API 2 slot checkpoint bound (core/live.ts), checked when a record is read */
    const SLOT_CHARS = 4096;
    /* the capability registry: the view each capability fills and what it requires (capabilities.json) */
    interface Entry { readonly view: string | null; readonly requires: readonly string[] }
    const entry = (view: string | null, ...requires: string[]): Entry => Object.freeze({ view, requires: Object.freeze(requires) });
    const REGISTRY: Readonly<Record<string, Entry>> = Object.freeze({
        'source.agario.live': entry(null, 'lifecycle'),
        'source.agario.party': entry(null, 'source.agario.live', 'party.ownership'),
        /* contract 1.5.0 (#223): official Party mode, local-player evidence only (capabilities.md) */
        'source.agario.party-local': entry(null, 'source.agario.live', 'observe.party'),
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
        /* contract 1.3.0: the observation families (evidence.md "observed") */
        'observe.source': entry('observed', 'lifecycle'),
        'observe.units': entry('observed', 'ownership'),
        'observe.own-cells': entry('observed', 'world.cells'),
        'observe.cell-deltas': entry('observed', 'ownership', 'observe.source'),
        'observe.consumption': entry('observed', 'ownership', 'observe.source'),
        'observe.input': entry('observed', 'ownership'),
        'observe.party': entry('observed', 'observe.source'),
        /* contract 1.4.0: relay-claimed same-room clan participants (evidence.md "clanFfa") */
        'observe.clan-ffa': entry('observed', 'ownership'),
        /* contract 1.5.0 (#223; proposed as a second 1.4.0 on the challenges branch): Teams and Battle Royale competition (evidence.md "competition") */
        'observe.mode-competition': entry('competition', 'ownership', 'source.agario.live'),
        /* contract 1.6.0 (#223, Day 14): the local Dying Light scenery cycle (evidence.md "dyingLight") */
        'observe.dyinglight': entry('observed', 'lifecycle'),
        /* contract 1.7.0 (#223, Day 11 r2): sampled local Full Map coverage and voice activity (evidence.md "localStrategy") */
        'observe.strategy-local': entry('observed', 'lifecycle'),
        /* contract 1.8.0 (#223, Day 15): latched local unassisted play since the spawn (evidence.md "assistance") */
        'assistance.none': entry('assistance', 'lifecycle', 'ownership'),
        /* contract 1.9.0 (#223, Day 7): official Agar.io Experimental mode (capabilities.md) */
        'source.agario.experimental': entry(null, 'source.agario.live'),
        /* contract 1.10.0 (#223, Day 10): the official Expanding Land FFA server (capabilities.md) */
        'source.expandingland.live': entry(null, 'lifecycle'),
        /* the live API version 2 ids (core/live-api.d.ts) */
        'source.agario.ffa': entry(null), 'evidence.life': entry(null), 'evidence.world': entry(null), 'evidence.eat': entry(null),
        'evidence.loss': entry(null), 'evidence.merge': entry(null), 'evidence.cells': entry(null), 'evidence.rank': entry(null)
    });
    /* the contract minor that added a capability after 1.4.0 (versioning.md "The 1.x version line"): an
     * adapter whose supportedMinor is lower never offers it, and a request below it is refused */
    const SINCE_MINOR: Readonly<Record<string, number>> = Object.freeze({
        'observe.mode-competition': 5, 'observe.dyinglight': 6, 'observe.strategy-local': 7, 'assistance.none': 8,
        'source.agario.experimental': 9, 'source.expandingland.live': 10
    });
    /* capability revisions added after 1.10.0 (id@revision: minor): contract 1.11.0, observe.source revision 2 (the
     * border in the frame of the positions) and observe.input revision 2 (the input device of each intent) */
    const REVISION_SINCE: Readonly<Record<string, number>> = Object.freeze({ 'observe.source@2': 11, 'observe.input@2': 11 });
    const revisionSince = (id: string, min: number): number => { let m = 0; for (let r = 2; r <= min; r++) m = Math.max(m, REVISION_SINCE[id + '@' + r] || 0); return m; };
    /* observe.input revision 2: what produced an intent (evidence.md "observed") */
    const DEVICES: readonly TrophyInputDevice[] = Object.freeze(['touch', 'mouse', 'pen', 'keyboard', 'unknown'] as const);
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
            else if ((SINCE_MINOR[id] || 0) > descriptor.supportedMinor) gap('missing', 0, (id === 'observe.mode-competition' ? 'competition' : id) + ' requires contract 1.' + SINCE_MINOR[id]);
            else if (revisionSince(id, min) > descriptor.supportedMinor) gap('revision', 0, id + ' revision ' + min + ' requires contract 1.' + revisionSince(id, min));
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
    /* contract 1.12.0 (#238 DC-C05): the rows of the attempt running now (hooks.attempt), shown after the
     * durable rows and never stored: each is checked here and is never done (so it never becomes a
     * completed stage); an invalid row is left out, a throw shows none, and the rows never exceed
     * limits.objectivesPerSlot with the durable ones. A display row never changes a mask, a
     * checkpoint or the machine's fault state. */
    function attemptRows<M>(fn: (machine: M, slot: TrophySlot) => readonly TrophyObjective[], machine: M, slot: TrophySlot, durable: readonly TrophyObjective[]): TrophyObjective[] {
        let raw: unknown;
        try { raw = fn(machine, slot); } catch (e) { return []; }
        if (!Array.isArray(raw)) return [];
        const list: readonly unknown[] = raw, out: TrophyObjective[] = [], ids = durable.map(r => r && r.id);
        for (const x of list) {
            if (durable.length + out.length >= limits.objectivesPerSlot) break;
            if (!x || typeof x !== 'object') continue;
            const o = x as Record<string, unknown>, id = o['id'], label = o['label'], current = o['current'], target = o['target'], unit = o['unit'];
            if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id) || ids.indexOf(id) >= 0 || typeof label !== 'string' || !label.trim() || label.length > 80 ||
                typeof current !== 'number' || !Number.isFinite(current) || typeof target !== 'number' || !Number.isFinite(target) || typeof unit !== 'string' || unit.length > 16) continue;
            ids.push(id);
            out.push(Object.freeze({ id, label, current: Math.max(0, current), target, done: false, unit }));
        }
        return out;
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
        /* contract 1.3.0: what each slot needs (only ids of the day's own requirements) */
        const slots = h.slotCapabilities;
        if (slots !== undefined && (!isList(slots) || slots.length !== 5 || slots.some(s => !isList(s) || s.some(id => ids.indexOf(id) < 0)))) throw new Error('Invalid slot capabilities');
        return Object.freeze({
            apiVersion: 3 as const, date, revision, checkpointSchema: schema, requiredCapabilities,
            ...(slots ? { slotCapabilities: Object.freeze(slots.map(s => Object.freeze(s.slice()))) } : {}),
            create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
                /* contract 1.11.1 (#223): a checkpoint of an older revision of the same date goes to
                 * hooks.migrate (its result is checked by hooks.restore like every checkpoint); without
                 * migrate that progress starts from the initial state on purpose (the runtime keeps the
                 * awards and completed stages). Another envelope version or date, a newer revision, or
                 * another schema of this revision is refused. */
                if (cp && (cp.version !== 1 || cp.date !== date || !posInt(cp.revision) || !posInt(cp.schema) || cp.revision > revision ||
                    (cp.revision === revision && cp.schema !== schema))) throw new Error('Incompatible checkpoint');
                let start: P | undefined;
                if (cp && cp.revision === revision) start = h.restore(cp.data);
                else if (cp && h.migrate) {
                    const moved = h.migrate(Object.freeze({ revision: cp.revision, schema: cp.schema, data: jsonData(cp.data) }));
                    if (moved !== undefined) start = h.restore(jsonData(moved));
                }
                const machine = h.create(start);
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
                        const rows = h.objectives(machine.snapshot(), slot);
                        return h.attempt ? rows.concat(attemptRows(h.attempt, machine, slot, rows)) : rows;
                    },
                    resetContinuity: reset
                });
            }
        });
    }
    /* Recognition helper (contract 1.3.0, authoring.md "Recognition helpers"): a bounded, transient
     * store of lineage episodes and committed motion samples for a day's own recognition code. It holds
     * no rule: a day decides what starts an episode, which candidates a child has and what a lineage
     * proves. Bounds are the SDK's ceilings (or lower); a bound reached invalidates the episode
     * concerned instead of dropping facts silently. Nothing is kept beyond reset(). */
    const WATCH = Object.freeze({ nodesMax: 64, episodesMax: 4, idsMax: 256, samplesMax: 8 });
    const LINEAGE: readonly TrophyLineage[] = ['known', 'unique', 'multiple', 'unknown'];
    function watch(opt: TrophyWatchOptions): TrophyWatch {
        const lim = (v: number | undefined, max: number): number => {
            const n = v === undefined ? max : v;
            if (!posInt(n) || n > max) throw new Error('Invalid watch options');
            return n;
        };
        if (!opt || typeof opt.windowMs !== 'number' || !(opt.windowMs >= 1 && opt.windowMs <= 60000)) throw new Error('Invalid watch options');
        const windowMs = opt.windowMs, nodesMax = lim(opt.nodesMax, WATCH.nodesMax), episodesMax = lim(opt.episodesMax, WATCH.episodesMax);
        const idsMax = lim(opt.idsMax, WATCH.idsMax), samplesMax = lim(opt.samplesMax, WATCH.samplesMax);
        /* kind: the worst step up to the parent (index of LINEAGE) */
        interface Node { readonly parent: string | null; readonly kind: number; readonly depth: number; live: boolean }
        interface Episode { readonly t: number; ok: boolean; readonly nodes: Map<string, Node>; readonly order: string[] }
        const episodes = new Map<string, Episode>(), refs = new Map<string, number>(), tracks = new Map<string, TrophyMotionSample[]>();
        let samples = 0;
        function ref(id: string): boolean {
            const n = refs.get(id);
            if (n === undefined && refs.size >= idsMax) return false;
            refs.set(id, (n || 0) + 1);
            return true;
        }
        function unref(id: string): void {
            const n = (refs.get(id) || 0) - 1;
            if (n > 0) { refs.set(id, n); return; }
            refs.delete(id);
            const tr = tracks.get(id);
            if (tr) { samples -= tr.length; tracks.delete(id); }
        }
        function end(key: string): void {
            const ep = episodes.get(key);
            if (!ep) return;
            episodes.delete(key);
            ep.nodes.forEach((_, id) => unref(id));
        }
        function find(key: string, id: string): Node | null {
            const ep = episodes.get(key);
            return ep && ep.ok ? ep.nodes.get(id) || null : null;
        }
        return Object.freeze({
            begin(key: string, root: string, t: number): boolean {
                if (!identity(key) || !identity(root) || !Number.isFinite(t) || episodes.has(key) || episodes.size >= episodesMax || !ref(root)) return false;
                episodes.set(key, { t, ok: true, nodes: new Map([[root, { parent: null, kind: 0, depth: 0, live: true }]]), order: [root] });
                return true;
            },
            relate(key: string, child: string, parents: readonly string[], known: boolean, _t: number): boolean {
                const ep = episodes.get(key);
                if (!ep || !ep.ok || !identity(child) || !isList(parents)) return false;
                if (ep.nodes.has(child)) return true;
                if (ep.nodes.size >= nodesMax || !ref(child)) { ep.ok = false; return false; }
                const p = parents.length === 1 ? ep.nodes.get(parents[0] as string) : undefined;
                /* one parent of the episode: known or the unique candidate; several: multiple; none: unknown */
                const node: Node = p ? { parent: parents[0] as string, kind: Math.max(p.kind, known ? 0 : 1), depth: p.depth + 1, live: true } :
                    { parent: null, kind: parents.length > 1 ? 2 : 3, depth: -1, live: true };
                ep.nodes.set(child, node);
                ep.order.push(child);
                return true;
            },
            sample(id: string, t: number, x: number, y: number, r: number): void {
                if (!refs.has(id) || !Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r)) return;
                let tr = tracks.get(id);
                if (!tr) { tr = []; tracks.set(id, tr); }
                tr.push(Object.freeze({ t, x, y, r }));
                samples++;
                if (tr.length > samplesMax) { tr.shift(); samples--; }
            },
            remove(key: string, id: string): void { const n = find(key, id); if (n) n.live = false; },
            lineage(key: string, id: string): TrophyLineage {
                const n = find(key, id);
                return n ? LINEAGE[n.kind] as TrophyLineage : 'unknown';
            },
            depth(key: string, id: string): number { const n = find(key, id); return n && n.kind < 2 ? n.depth : -1; },
            frontier(key: string): readonly string[] {
                const ep = episodes.get(key);
                return Object.freeze(ep && ep.ok ? ep.order.filter(id => (ep.nodes.get(id) as Node).live) : []);
            },
            motion(id: string): readonly TrophyMotionSample[] { return Object.freeze((tracks.get(id) || []).slice()); },
            valid(key: string): boolean { const ep = episodes.get(key); return !!ep && ep.ok; },
            invalidate(key: string): void { const ep = episodes.get(key); if (ep) ep.ok = false; },
            end,
            expire(t: number): number {
                let n = 0;
                episodes.forEach((ep, key) => { if (!(t - ep.t <= windowMs)) { end(key); n++; } });
                return n;
            },
            reset(): void { episodes.clear(); refs.clear(); tracks.clear(); samples = 0; },
            size() { return Object.freeze({ episodes: episodes.size, ids: refs.size, samples }); }
        });
    }
    const authoring: TrophyAuthoringApi = Object.freeze({ slotsFromMask, identity, validOwnership, independent, defineGroupedDay, watch });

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
        const sc = day.slotCapabilities;
        if (sc !== undefined && (!isList(sc) || sc.length !== 5 || sc.some(s => !isList(s) || s.some(id => typeof id !== 'string' || !seen.has(id))))) throw new Error('Invalid slot capabilities');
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
    function validRecord(raw: unknown, id: string, category: string): TrophyDayRecord | null {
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
        if (g) validCheckpoint(g.checkpoint, category, g.revision, g.schema);
        return r as TrophyDayRecord;
    }
    function storedAwardMask(awarded: readonly number[]): number {
        return (Array.isArray(awarded) ? awarded : []).reduce((m, s) => Number.isInteger(s) && s >= 1 && s <= 5 ? m | (1 << (s - 1)) : m, 0);
    }
    /* JSON ledger records may be returned with a different object key order by a host. Compare
     * their content, not that order. This runs only after a failed write, not per evidence packet. */
    function ledgerFingerprint(record: TrophyDayRecord | null): string {
        return JSON.stringify(record, function (_key, value: unknown) {
            if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
            const fields = value as Record<string, unknown>, sorted: Record<string, unknown> = Object.create(null);
            for (const name of Object.keys(fields).sort()) sorted[name] = fields[name];
            return sorted;
        });
    }

    /* ---------------------------------------------------------------- evidence validation (evidence.md) */

    function bad(): Error { return new Error('Malformed evidence'); }
    type Fields = Readonly<Record<string, unknown>>;
    const obj = (x: unknown): Fields => { if (!x || typeof x !== 'object' || Array.isArray(x)) throw bad(); return x as Fields; };
    const tok = (x: unknown): string => { if (!identity(x)) throw bad(); return x; };
    const bool = (x: unknown): boolean => { if (typeof x !== 'boolean') throw bad(); return x; };
    /* assistance.none: unassistedSinceSpawn only with complete */
    function copyAssistance(raw: unknown): TrophyAssistanceView {
        const v = obj(raw), complete = bool(v['complete']), unassisted = bool(v['unassistedSinceSpawn']);
        if (!complete && unassisted) throw bad();
        return Object.freeze({ complete, unassistedSinceSpawn: unassisted });
    }
    const count = (x: unknown): number => { if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0) throw bad(); return x; };
    const mass = (x: unknown): number => { if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1e9) throw bad(); return x; };
    const time = (x: unknown): number => { if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) throw bad(); return x; };
    const list = (x: unknown, max: number): readonly unknown[] => { if (!Array.isArray(x) || x.length > max) throw bad(); return x; };
    const tokens = (x: unknown, max: number): readonly string[] => Object.freeze(list(x, max).map(tok));
    function oneOf<T extends string>(x: unknown, allowed: readonly T[]): T {
        for (const a of allowed) if (x === a) return a;
        throw bad();
    }
    function copyCompetition(raw: unknown): TrophyCompetitionView {
        const v = obj(raw), mode = oneOf(v['mode'], ['agario.teams', 'agario.battleroyale'] as const);
        if (v['complete'] !== true) throw bad();
        if (mode === 'agario.teams') {
            const share = time(v['share']), n = count(v['count']), intervalMs = time(v['intervalMs']);
            if (share > 1 || n < 1 || n > 16 || intervalMs > 1000) throw bad();
            return Object.freeze({ mode, complete: true as const, team: tok(v['team']), share,
                captures: Object.freeze(list(v['captures'], 256).map(mass)), mass: mass(v['mass']), count: n, intervalMs });
        }
        const phase = oneOf(v['phase'], ['start', 'playing', 'result', 'abort'] as const);
        const startPlayers = count(v['startPlayers']), place = count(v['place']);
        if (startPlayers < 2 || startPlayers > 10000 || (phase === 'result' ? place < 1 || place > startPlayers : place !== 0)) throw bad();
        return Object.freeze({ mode, complete: true as const, round: tok(v['round']), phase, startPlayers, place });
    }
    function copyWorld(raw: unknown, cells: boolean, interval: boolean): TrophyWorldView {
        const v = obj(raw);
        return Object.freeze({
            mass: mass(v['mass']), count: count(v['count']),
            ...(cells ? {
                births: count(v['births']),
                cells: Object.freeze(list(v['cells'], limits.ownCellsMax).map(function (c): TrophyOwnedCell { const o = obj(c); return Object.freeze({ id: tok(o['id']), mass: mass(o['mass']), owner: tok(o['owner']) }); }))
            } : {}),
            ...(interval ? { intervalMs: time(v['intervalMs']) } : {})
        });
    }
    /* marker: the day requires rank.fresh revision 2 (listed and the outside marker, evidence.md
     * "rank"); a revision 1 day gets exactly the revision 1 view */
    function copyRank(raw: unknown, marker: boolean): TrophyRankView {
        const v = obj(raw);
        const rank = v['rank'] === null ? null : count(v['rank']);
        if (rank === 0) throw bad();
        const base = { owner: v['owner'] === null ? null : tok(v['owner']), rank, fresh: bool(v['fresh']), population: count(v['population']), epoch: count(v['epoch']) };
        if (!marker) return Object.freeze(base);
        const listed = count(v['listed']), outside = bool(v['outside']);
        /* outside: a fresh board of listed rows without the player (the exact rank stays unknown) */
        if (listed > 1000 || (outside && (rank !== null || !base.fresh || listed < 1)) || (rank !== null && rank > listed)) throw bad();
        return Object.freeze({ ...base, listed, outside });
    }
    function copyCombat(raw: unknown): readonly TrophyCombatEat[] {
        return Object.freeze(list(raw, limits.combatMax).map(function (x): TrophyCombatEat {
            const v = obj(x);
            return Object.freeze({
                victim: tok(v['victim']), eater: tok(v['eater']), victimOwner: tok(v['victimOwner']), eaterOwner: v['eaterOwner'] === null ? null : tok(v['eaterOwner']),
                kind: oneOf(v['kind'], ['enemy', 'loss', 'merge', 'unknown-loss'] as const), mass: mass(v['mass'])
            });
        }));
    }
    function copySplit(raw: unknown): readonly TrophySplitInteraction[] {
        return Object.freeze(list(raw, limits.splitMax).map(function (x): TrophySplitInteraction {
            const v = obj(x);
            switch (v['kind']) {
                case 'split': return Object.freeze({ kind: 'split' as const, owner: tok(v['owner']), action: tok(v['action']), children: tokens(v['children'], limits.ownCellsMax), beforeMass: mass(v['beforeMass']), beforeCount: count(v['beforeCount']) });
                case 'loss': return Object.freeze({ kind: 'loss' as const, victimOwner: tok(v['victimOwner']), eaterOwner: tok(v['eaterOwner']), victim: tok(v['victim']), eater: tok(v['eater']), mass: mass(v['mass']), eaterMass: mass(v['eaterMass']) });
                case 'virus': return Object.freeze({ kind: 'virus' as const, eaterOwner: tok(v['eaterOwner']), eater: tok(v['eater']), virus: tok(v['virus']), beforeMass: mass(v['beforeMass']), ordinaryNearby: bool(v['ordinaryNearby']) });
                case 'capture': return Object.freeze({ kind: 'capture' as const, victimOwner: tok(v['victimOwner']), eaterOwner: tok(v['eaterOwner']), victim: tok(v['victim']), eater: tok(v['eater']), mass: mass(v['mass']) });
                case 'unknown-loss': return Object.freeze({ kind: 'unknown-loss' as const });
                default: throw bad();
            }
        }));
    }
    function copyCooperative(raw: unknown): TrophyCooperativeView {
        const v = obj(raw);
        const events = Object.freeze(list(v['events'], limits.cooperativeMax).map(function (x): TrophyCooperativeEvent {
            const e = obj(x), lo = time(e['lo']), hi = time(e['hi']);
            if (hi < lo) throw bad();
            switch (e['kind']) {
                case 'begin': return Object.freeze({ kind: 'begin' as const, lo, hi, attacker: tok(e['attacker']), donor: tok(e['donor']), enemyOwner: tok(e['enemyOwner']), target: tok(e['target']), root: tok(e['root']), initialMass: mass(e['initialMass']), targetMass: mass(e['targetMass']) });
                case 'donor-split': {
                    const c = tokens(e['children'], 2);
                    if (c.length !== 2) throw bad();
                    return Object.freeze({ kind: 'donor-split' as const, lo, hi, owner: tok(e['owner']), parent: tok(e['parent']), children: Object.freeze([c[0] as string, c[1] as string] as const) });
                }
                case 'jump': return Object.freeze({ kind: 'jump' as const, lo, hi, owner: tok(e['owner']), action: tok(e['action']), cell: tok(e['cell']), totalBefore: mass(e['totalBefore']), cellMass: mass(e['cellMass']) });
                case 'transfer': return Object.freeze({ kind: 'transfer' as const, lo, hi, victimOwner: tok(e['victimOwner']), eaterOwner: tok(e['eaterOwner']), victim: tok(e['victim']), eater: tok(e['eater']), action: tok(e['action']), mass: mass(e['mass']), inJump: bool(e['inJump']) });
                case 'kill': return Object.freeze({ kind: 'kill' as const, lo, hi, eaterOwner: tok(e['eaterOwner']), victim: tok(e['victim']), owner: tok(e['owner']), eater: tok(e['eater']), action: tok(e['action']), mass: mass(e['mass']), eaterMass: mass(e['eaterMass']), inJump: bool(e['inJump']) });
                case 'interference': return Object.freeze({ kind: 'interference' as const, lo, hi });
                default: throw bad();
            }
        }));
        return Object.freeze({ events, alive: tokens(v['alive'], limits.cooperativeMax), donorLeaves: tokens(v['donorLeaves'], limits.cooperativeMax) });
    }
    function copyConsumption(raw: unknown): readonly TrophyConsumption[] {
        return Object.freeze(list(raw, limits.consumptionMax).map(function (x): TrophyConsumption {
            const v = obj(x);
            switch (v['kind']) {
                case 'eat': return Object.freeze({ kind: 'eat' as const, target: oneOf(v['target'], ['food', 'virus', 'ejected', 'cell', 'ownUnit'] as const), mass: mass(v['mass']) });
                case 'loss': return Object.freeze({ kind: 'loss' as const, by: oneOf(v['by'], ['cell', 'virus', 'ownUnit', 'unknown'] as const), mass: mass(v['mass']) });
                case 'merge': return Object.freeze({ kind: 'merge' as const, mass: mass(v['mass']) });
                case 'own.added': case 'own.removed': return Object.freeze({ kind: v['kind'], mass: mass(v['mass']) });
                default: throw bad();
            }
        }));
    }
    function copyBoard(raw: unknown): TrophyBoardView {
        const v = obj(raw), listed = count(v['listed']), rank = count(v['rank']);
        if (listed < 1 || listed > 1000 || rank > listed) throw bad();
        return Object.freeze({ rank, listed, intervalMs: time(v['intervalMs']), worst: count(v['worst']) });
    }
    /* the observed view (evidence.md "observed"): only the families of mask, each bounded; a family the
     * adapter could not send is absent or empty only with its gap listed */
    const coord = (x: unknown): number => { if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1e9) throw bad(); return x; };
    const word = (x: unknown): string => { if (typeof x !== 'string' || x.length > 64) throw bad(); return x; };
    const CELL_TYPES = ['player', 'virus', 'ejected', 'food', 'other'] as const;
    /* observe.clan-ffa (evidence.md "clanFfa"): bounded relay-claimed members; tokens unique, exactly
     * one local member (the localParticipant), a rank only within the listed rows */
    const CLAN_MEMBERS = 32, CLAN_LISTED = 100, CLAN_AGE = 86400000;
    const clanInt = (x: unknown, max: number): number => { if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0 || x > max) throw bad(); return x; };
    function copyClan(raw: unknown): TrophyClanFfaView {
        const c = obj(raw), mRaw = list(c['members'], CLAN_MEMBERS), local = tok(c['localParticipant']);
        const seen = new Set<string>(), lives = new Set<string>(), members: TrophyClanMember[] = new Array(mRaw.length);
        let locals = 0;
        for (let i = 0; i < mRaw.length; i++) {
            const m = obj(mRaw[i]), participant = tok(m['participant']), life = tok(m['life']);
            const listed = clanInt(m['listed'], CLAN_LISTED), rank = m['rank'] === null ? null : clanInt(m['rank'], listed);
            if (seen.has(participant) || lives.has(life) || rank === 0) throw bad();
            seen.add(participant); lives.add(life);
            if (participant === local) locals++;
            members[i] = Object.freeze({
                participant, life, primary: bool(m['primary']), eligible: bool(m['eligible']), alive: bool(m['alive']), mass: clanInt(m['mass'], 1e9),
                ageMs: clanInt(m['ageMs'], CLAN_AGE), rank, rankAgeMs: clanInt(m['rankAgeMs'], CLAN_AGE), listed
            });
        }
        if (locals !== 1) throw bad();
        const serial = count(c['serial']), intervalMs = time(c['intervalMs']);
        if (serial < 1 || intervalMs > CLAN_GAP_MS) throw bad();
        return Object.freeze({
            mode: word(c['mode']), provenance: oneOf(c['provenance'], ['relay-claimed'] as const), scope: tok(c['scope']), localParticipant: local,
            serial, at: time(c['at']), intervalMs, complete: bool(c['complete']), members: Object.freeze(members)
        });
    }
    /* observe.dyinglight and observe.strategy-local (evidence.md "dyingLight", "localStrategy") */
    function copyDying(raw: unknown): TrophyDyingLightView {
        const d = obj(raw), clockMs = time(d['clockMs']);
        if (clockMs > Number.MAX_SAFE_INTEGER) throw bad();
        return Object.freeze({ active: bool(d['active']), generation: count(d['generation']), clockMs });
    }
    function copyStrategy(raw: unknown): TrophyLocalStrategyView {
        const v = obj(raw), sampleAt = time(v['sampleAt']), mapReady = bool(v['mapReady']), voiceConnected = bool(v['voiceConnected']), audioActive = bool(v['audioActive']);
        if (audioActive && (!mapReady || !voiceConnected)) throw bad();
        return Object.freeze({ sampleAt, mapReady, voiceConnected, audioActive });
    }
    const ownerOf = (x: unknown): string | null => x === null ? null : tok(x);
    type Mutable<T> = { -readonly [K in keyof T]: T[K] };
    function copyObserved(raw: unknown, mask: number): TrophyObservedView {
        const v = obj(raw);
        const incRaw = list(v['incomplete'], 16), incLen = incRaw.length;
        let incArr: TrophyFamilyGap[];
        if (incLen === 0) {
            incArr = [];
        } else {
            incArr = new Array(incLen);
            for (let i = 0; i < incLen; i++) {
                const g = obj(incRaw[i]);
                incArr[i] = Object.freeze({ family: oneOf(g['family'], OBSERVE_IDS), reason: oneOf(g['reason'], ['unavailable', 'overflow', 'missing'] as const) });
            }
        }
        const incomplete = Object.freeze(incArr);
        const gapped = (id: string): boolean => {
            for (let i = 0; i < incLen; i++) if ((incomplete[i] as TrophyFamilyGap).family === id) return true;
            return false;
        };
        const out: Mutable<TrophyObservedView> = { incomplete };
        if (mask & F_SOURCE) {
            if (v['source'] === undefined) { if (!gapped('observe.source')) throw bad(); } else {
                const s = obj(v['source']), b = s['border'] === null ? null : obj(s['border']);
                const fRaw = list(s['features'], 16), feats: string[] = new Array(fRaw.length);
                for (let i = 0; i < fRaw.length; i++) feats[i] = word(fRaw[i]);
                out.source = Object.freeze({
                    revision: count(s['revision']), game: word(s['game']), protocol: word(s['protocol']), mode: word(s['mode']), cellsMax: count(s['cellsMax']),
                    features: Object.freeze(feats), border: b ? Object.freeze({ minX: coord(b['minX']), minY: coord(b['minY']), maxX: coord(b['maxX']), maxY: coord(b['maxY']) }) : null
                });
            }
        }
        if (mask & F_UNITS) {
            const uRaw = list(v['units'], limits.ownersMax), uOut: TrophyLocalUnit[] = new Array(uRaw.length);
            for (let i = 0; i < uRaw.length; i++) {
                const u = obj(uRaw[i]);
                uOut[i] = Object.freeze({ life: tok(u['life']), earning: bool(u['earning']), state: oneOf(u['state'], ['alive', 'dead', 'connecting', 'reconnecting', 'unknown'] as const), input: bool(u['input']), cells: count(u['cells']), mass: mass(u['mass']) });
            }
            out.units = Object.freeze(uOut);
        }
        if (mask & F_OWN) {
            const oRaw = list(v['ownCells'], limits.ownCellsMax), oOut: TrophyCellState[] = new Array(oRaw.length);
            for (let i = 0; i < oRaw.length; i++) {
                const c = obj(oRaw[i]);
                oOut[i] = Object.freeze({ id: tok(c['id']), x: coord(c['x']), y: coord(c['y']), r: mass(c['r']), mass: mass(c['mass']) });
            }
            out.ownCells = Object.freeze(oOut);
        }
        if (mask & F_DELTAS) {
            const cRaw = list(v['cells'], limits.deltasMax), cOut: TrophyCellDelta[] = new Array(cRaw.length);
            for (let i = 0; i < cRaw.length; i++) {
                const c = obj(cRaw[i]);
                const d: Mutable<TrophyCellDelta> = { id: tok(c['id']), change: oneOf(c['change'], ['add', 'update', 'removed', 'eaten'] as const), type: oneOf(c['type'], CELL_TYPES), owner: ownerOf(c['owner']) };
                if (c['x'] !== undefined) d.x = coord(c['x']);
                if (c['y'] !== undefined) d.y = coord(c['y']);
                if (c['r'] !== undefined) d.r = mass(c['r']);
                if (c['mass'] !== undefined) d.mass = mass(c['mass']);
                cOut[i] = Object.freeze(d);
            }
            out.cells = Object.freeze(cOut);
        }
        if (mask & F_EATS) {
            const eRaw = list(v['eats'], limits.eatsMax), eOut: TrophyObservedEat[] = new Array(eRaw.length);
            for (let i = 0; i < eRaw.length; i++) {
                const e = obj(eRaw[i]);
                const d: Mutable<TrophyObservedEat> = {
                    victim: tok(e['victim']), eater: ownerOf(e['eater']), victimType: oneOf(e['victimType'], CELL_TYPES), eaterType: e['eaterType'] === null ? null : oneOf(e['eaterType'], CELL_TYPES),
                    victimOwner: ownerOf(e['victimOwner']), eaterOwner: ownerOf(e['eaterOwner']), mass: mass(e['mass']), eaterMass: e['eaterMass'] === null ? null : mass(e['eaterMass'])
                };
                if (e['vx'] !== undefined) d.vx = coord(e['vx']);
                if (e['vy'] !== undefined) d.vy = coord(e['vy']);
                if (e['ex'] !== undefined) d.ex = coord(e['ex']);
                if (e['ey'] !== undefined) d.ey = coord(e['ey']);
                eOut[i] = Object.freeze(d);
            }
            out.eats = Object.freeze(eOut);
        }
        if (mask & F_INPUT) {
            const iRaw = list(v['inputs'], limits.inputsMax), iOut: TrophyInputIntent[] = new Array(iRaw.length);
            for (let i = 0; i < iRaw.length; i++) {
                const inp = obj(iRaw[i]);
                const d: Mutable<TrophyInputIntent> = { action: oneOf(inp['action'], ['split', 'eject', 'aim'] as const), life: tok(inp['life']), t: time(inp['t']) };
                if (inp['x'] !== undefined) d.x = coord(inp['x']);
                if (inp['y'] !== undefined) d.y = coord(inp['y']);
                if (inp['device'] !== undefined) d.device = oneOf(inp['device'], DEVICES);
                iOut[i] = Object.freeze(d);
            }
            out.inputs = Object.freeze(iOut);
        }
        if (mask & F_PARTY) {
            if (v['party'] === undefined) { if (!gapped('observe.party')) throw bad(); } else {
                const p = obj(v['party']);
                out.party = Object.freeze({ mode: word(p['mode']), token: bool(p['token']), relayClaims: count(p['relayClaims']), membership: oneOf(p['membership'], ['claimed', 'unknown'] as const) });
            }
        }
        if (mask & F_CLAN) {
            if (v['clanFfa'] === undefined) { if (!gapped('observe.clan-ffa')) throw bad(); } else out.clanFfa = copyClan(v['clanFfa']);
        }
        if (mask & F_DYING) {
            if (v['dyingLight'] === undefined) { if (!gapped('observe.dyinglight')) throw bad(); } else out.dyingLight = copyDying(v['dyingLight']);
        }
        if (mask & F_STRATEGY) {
            if (v['localStrategy'] === undefined) { if (!gapped('observe.strategy-local')) throw bad(); } else out.localStrategy = copyStrategy(v['localStrategy']);
        }
        return Object.freeze(out);
    }

    /* ---------------------------------------------------------------- the evidence builder (observations.md) */

    /* unforgeable marker for frozen transaction messages built & validated inside evidenceBuilder */
    interface TrustedTx {
        readonly world: boolean;
        readonly cells: boolean;
        readonly interval: boolean;
        readonly rank: boolean;
        readonly combat: boolean;
        readonly split: boolean;
        readonly consumption: boolean;
        readonly assistance: boolean;
        readonly observe: number;
    }
    const trustedTx = new WeakMap<object, TrustedTx>();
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
            (o.assistance !== undefined && typeof o.assistance !== 'function') ||
            (o.splitMs !== undefined && !span(o.splitMs)) || (o.popMs !== undefined && !span(o.popMs)) || (o.rankFreshMs !== undefined && !span(o.rankFreshMs))) throw new Error('Invalid evidence builder options');
        const descriptor = o.descriptor, splitMs = o.splitMs, popMs = o.popMs, rankFreshMs = o.rankFreshMs;
        interface Sub {
            readonly generation: string;
            readonly sink: TrophyEvidenceSink;
            seq: number;
            /* the families requested: world (world.mass, world.cells, world.interval), its cells and
             * interval, consumption, combat, split interactions, rank (rank.fresh), board (rank.listed) */
            readonly competition: boolean;
            readonly world: boolean;
            readonly cells: boolean;
            readonly interval: boolean;
            readonly consumption: boolean;
            readonly combat: boolean;
            readonly accounting: boolean;
            readonly split: boolean;
            readonly rank: boolean;
            readonly board: boolean;
            /* assistance.none (contract 1.8.0): the adapter's probe on every world transaction */
            readonly assistance: boolean;
            /* observe.input revision 2 (contract 1.11.0): each intent names its input device */
            readonly device: boolean;
            /* any world family: a world update becomes a transaction */
            readonly tx: boolean;
            /* the detail is needed; owners are then complete */
            readonly detail: boolean;
            /* contract 1.3.0: the observe.* families requested, and the demand plan (every family) */
            readonly observe: number;
            readonly plan: TrophyObservationPlan;
            closed: boolean;
        }
        let sub: Sub | null = null, lastAt = 0, lastStatus = '', scope = '';
        /* the observation header: connection generation, world epoch, life; segment: the stream */
        let conn = 0, epoch = 0, life = 0, segment = 0, packet = 0, spawn = false;
        /* the records of the open update; overflow or an invalid update: no transaction */
        const buffer: TrophyConsumption[] = [];
        const combatBuf: TrophyCombatEat[] = [];
        const splitBuf: TrophySplitInteraction[] = [];
        let bufPacket = -1, bufBad = false, bufTrustOk = true, incomplete = false;
        const massOk = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e9;
        const countOk = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
        const timeOk = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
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
        /* contract 1.3.0, the families of the open update (canonical, made when observed), its
         * family gaps, the inputs since the last transaction of the life, the last source profile and
         * party state (kept across updates; their revision counts changes) */
        let fUnits: readonly TrophyLocalUnit[] | null = null, fOwn: readonly TrophyCellState[] | null = null;
        let fDeltas: readonly TrophyCellDelta[] | null = null, fEats: readonly TrophyObservedEat[] | null = null;
        const fGaps: TrophyFamilyGap[] = [], fInputs: TrophyInputIntent[] = [];
        let fInputsOver = false, fSource: TrophySourceProfile | null = null, fSourceKey = '', fSourceRev = 0, fParty: TrophyPartyView | null = null, fPartyKey = '';
        /* contract 1.4.0, observe.clan-ffa: the last valid sample bound to the current earning life (kept
         * across updates, void at every life start, life end and reset), the last accepted sample of any
         * scope (serial and time: a replay or a reordered sample is refused), the scope token of the
         * current adapter scope key and its participants' tokens (bounded, made again with the scope) */
        let fClan: TrophyClanFfaView | null = null, fClanPrev: { key: string; serial: number; t: number; complete: boolean; life: number } | null = null;
        let clanKey = '', clanScopeTok = '', clanSeq = 0;
        /* contracts 1.6.0 and 1.7.0: the scenery cycle and the strategy sample of the open update (per packet, never kept) */
        let fDying: TrophyDyingLightView | null = null, fStrategy: TrophyLocalStrategyView | null = null;
        const clanParts = new Map<string, string>();
        let planGen = 0;
        const canTrustSession = o.session.length <= 120;
        const sessDot = o.session + '.', sessI = o.session + '.i', sessP = o.session + '.p', sessL = o.session + '.l';
        const cellTokCache = new Map<number, string>(), remoteTokCache = new Map<number, string>(), unitTokCache = new Map<string, string>();
        let tokLife = -1, tokLifeStr = '', tokConn = -1, tokEpoch = -1, tokSeg = -1, tokStreamStr = '', tokServerStr = '';
        let cachedOwnersLife = '', cachedOwnersKey = '', cachedOwnersFull = false;
        let cachedOwnersObj: { readonly local: string; readonly units: readonly string[]; readonly complete: boolean } | null = null;
        let lastUnitsLife = '', lastUnitsKeys: readonly string[] = [], lastUnitsData: readonly number[] = [], lastUnitsOut: readonly TrophyLocalUnit[] | null = null;
        const lifeToken = (): string => {
            if (tokLife !== life) { tokLife = life; tokLifeStr = sessL + life; }
            return tokLifeStr;
        };
        const serverToken = (): string => {
            if (tokConn !== conn || !tokServerStr) tokServerStr = o.session + '.c' + conn;
            return tokServerStr;
        };
        const streamToken = (): string => {
            if (tokConn !== conn || tokEpoch !== epoch || tokSeg !== segment) {
                tokConn = conn; tokEpoch = epoch; tokSeg = segment;
                tokServerStr = o.session + '.c' + conn;
                tokStreamStr = tokServerStr + '.e' + epoch + '.s' + segment;
            }
            return tokStreamStr;
        };
        /* a cell incarnation; the owner of a remote one (one per incarnation: no remote cell is linked to
         * a player); an eater out of view; a split request */
        const cellToken = (n: number): string => {
            let s = cellTokCache.get(n);
            if (s === undefined) {
                s = sessI + n;
                if (!identity(s)) { bufTrustOk = false; return s; }
                if (cellTokCache.size >= 4096) cellTokCache.clear();
                cellTokCache.set(n, s);
            }
            return s;
        };
        const remoteOwner = (n: number): string => {
            let s = remoteTokCache.get(n);
            if (s === undefined) {
                s = sessP + n;
                if (!identity(s)) { bufTrustOk = false; return s; }
                if (remoteTokCache.size >= 2048) remoteTokCache.clear();
                remoteTokCache.set(n, s);
            }
            return s;
        };
        const unitToken = (k: string): string => {
            let s = unitTokCache.get(k);
            if (s === undefined) {
                s = sessDot + k;
                if (!identity(s)) { bufTrustOk = false; return s; }
                if (unitTokCache.size >= 512) unitTokCache.clear();
                unitTokCache.set(k, s);
            }
            return s;
        };

        function send(body: Body, t: number): void {
            const s = sub;
            if (!s || s.closed) return;
            const at = Math.max(lastAt, t);
            lastAt = at;
            try { s.sink.publish(Object.freeze({ ...body, generation: s.generation, seq: ++s.seq, at })); } catch (e) { /* the sink never throws; the game never sees it */ }
        }
        function ownersOf(full: boolean) {
            const L = lifeToken();
            if (!cachedOwnersObj || cachedOwnersLife !== L || cachedOwnersKey !== unitsKey || cachedOwnersFull !== full) {
                cachedOwnersLife = L; cachedOwnersKey = unitsKey; cachedOwnersFull = full;
                cachedOwnersObj = Object.freeze({ local: L, units: full ? units : NO_UNITS, complete: full });
            }
            return cachedOwnersObj;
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
        function forget(): void { seed = true; pending.length = 0; lastMass = -1; lastCount = -1; fInputs.length = 0; fInputsOver = false; }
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
            bufPacket = -1; bufBad = false; bufTrustOk = true; flaw = false; foreign = 0; popHere = false;
            fUnits = null; fOwn = null; fDeltas = null; fEats = null; fDying = null; fStrategy = null; fGaps.length = 0;
        }
        function open(p: number): void { if (p !== bufPacket) { clear(); bufPacket = p; } }
        function header(h: TrophyObservationHeader): void {
            if (h.connection === conn && h.epoch === epoch) return;
            const first = conn === 0 && epoch === 0, why = h.connection !== conn ? 'connection' as const : 'world' as const;
            if (!first) settle(false, h.t);
            conn = h.connection; epoch = h.epoch;
            fClan = null;
            segment++;
            clear();
            forget();
            lastBoard = null;
            if (!first) send({ kind: 'lifecycle', transition: 'reset', reason: why }, h.t);
        }
        function base() {
            const s = sub, full = !!s && s.detail;
            return {
                kind: 'transaction' as const, session: o.session, scope, server: serverToken(), connection: conn, epoch, packet,
                stream: streamToken(), life: lifeToken(), owners: ownersOf(full),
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
            let worldCellsTrustOk = true;
            if (s.detail) {
                /* while a remote cell may be a unit's, it is not proven independent */
                if (flaw || (foreign && multibox) || (x && x.unexplained && (s.combat || s.split))) complete = false;
                const L = lifeToken(), list = x ? x.cells : [];
                if (!identity(L)) worldCellsTrustOk = false;
                cells = [];
                const born: string[] = [];
                nextCells.clear();
                for (let i = 0; i + 1 < list.length; i += 2) {
                    const n = list[i] as number, m = list[i + 1] as number;
                    nextCells.add(n);
                    const id = cellToken(n);
                    if (!massOk(m)) worldCellsTrustOk = false;
                    cells.push(Object.freeze({ id, mass: m, owner: L }));
                    if (!seed && !prevCells.has(n)) born.push(id);
                }
                if (cells.length > limits.ownCellsMax) worldCellsTrustOk = false;
                const swap = prevCells; prevCells = nextCells; nextCells = swap;
                births = born.length;
                if (s.split && !death) {
                    while (pending.length && t - (pending[0] as number) > (splitMs as number)) pending.shift();
                    if (born.length && lastCount > 0) {
                        const popNear = t - popAt <= (popMs as number);
                        const step = !popNear && born.length <= lastCount && (pending.length === 1 || (pending.length > 1 && lastCount === 1));
                        if (step) {
                            const actTok = o.session + '.a' + (++actionSeq);
                            if (!identity(actTok) || !massOk(lastMass) || !countOk(lastCount)) worldCellsTrustOk = false;
                            split = Object.freeze({ kind: 'split' as const, owner: L, action: actTok, children: Object.freeze(born), beforeMass: lastMass, beforeCount: lastCount });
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
            const full = !!s.detail;
            const at = Math.max(lastAt, t);
            lastAt = at;
            const tx: Record<string, unknown> = {
                kind: 'transaction', session: o.session, scope, server: serverToken(), connection: conn, epoch, packet,
                stream: streamToken(), life: lifeToken(), owners: ownersOf(full),
                spawnConfirmed: spawn, time: null, source: 'world', complete
            };
            let trust = canTrustSession && !s.closed && bufTrustOk && worldCellsTrustOk;
            if (s.world) {
                if (!(massOk(mass) && countOk(count) && (!s.interval || timeOk(dt)))) {
                    trust = false;
                }
                const wObj: Record<string, unknown> = { mass, count };
                if (s.cells && cells) { wObj['births'] = births; wObj['cells'] = Object.freeze(cells); }
                if (s.interval) wObj['intervalMs'] = dt;
                tx['world'] = Object.freeze(wObj);
            }
            if (s.assistance) {
                /* the adapter's positive proof; a missing, throwing or malformed probe is unknown (fail closed) */
                let a: TrophyAssistanceView = UNKNOWN_ASSIST;
                try { a = copyAssistance(o.assistance ? o.assistance() : null); } catch (e) { /* unknown */ }
                tx['assistance'] = a;
            }
            if (s.rank) {
                const rk = rankView(t, !death && count > 0);
                if (trust && !(countOk(rk.population) && countOk(rk.epoch) && countOk(rk.listed) && rk.listed <= 1000 &&
                    (rk.owner === null || identity(rk.owner)) &&
                    (rk.rank === null || (countOk(rk.rank) && rk.rank >= 1)) &&
                    !(rk.outside && (rk.rank !== null || !rk.fresh || rk.listed < 1)) &&
                    !(rk.rank !== null && rk.rank > rk.listed))) {
                    trust = false;
                }
                tx['rank'] = rk;
            }
            if (s.combat) tx['combat'] = Object.freeze(combatBuf.slice());
            if (s.split) tx['splitInteractions'] = Object.freeze(split ? [split as TrophySplitInteraction, ...splitBuf] : splitBuf.slice());
            if (s.consumption) tx['consumption'] = Object.freeze(buffer.slice());
            if (s.observe) tx['observed'] = observed(s.observe, death);
            tx['generation'] = s.generation;
            tx['seq'] = ++s.seq;
            tx['at'] = at;
            const msg = Object.freeze(tx) as unknown as TrophyEvidenceMessage;
            if (trust && !fGaps.length && !fInputsOver) {
                /* check unit tokens did not overflow identity length when trusted */
                if (s.observe & F_UNITS && fUnits) {
                    for (let i = 0; i < fUnits.length; i++) if ((fUnits[i] as TrophyLocalUnit).life.length > 160) { trust = false; break; }
                }
                if (trust && (s.observe & F_INPUT)) {
                    const inps = (tx['observed'] as TrophyObservedView).inputs;
                    if (inps) for (let i = 0; i < inps.length; i++) if ((inps[i] as TrophyInputIntent).life.length > 160) { trust = false; break; }
                }
                if (trust) trustedTx.set(msg, {
                    world: s.world, cells: s.cells, interval: s.interval, rank: s.rank,
                    combat: s.combat, split: s.split, consumption: s.consumption, assistance: s.assistance, observe: s.observe
                });
            }
            try { s.sink.publish(msg); } catch (e) { /* the sink never throws; the game never sees it */ }
            clear();
            spawn = false;
        }
        /* the observed view of the update (contract 1.3.0): each requested family, the missing ones
         * listed as gaps (a death has no own cells after it) */
        const NONE: readonly never[] = Object.freeze([]);
        const MISS_SOURCE = Object.freeze({ family: 'observe.source', reason: 'missing' as const });
        const MISS_UNITS = Object.freeze({ family: 'observe.units', reason: 'missing' as const });
        const MISS_OWN = Object.freeze({ family: 'observe.own-cells', reason: 'missing' as const });
        const MISS_DELTAS = Object.freeze({ family: 'observe.cell-deltas', reason: 'missing' as const });
        const MISS_EATS = Object.freeze({ family: 'observe.consumption', reason: 'missing' as const });
        const MISS_PARTY = Object.freeze({ family: 'observe.party', reason: 'missing' as const });
        const MISS_CLAN = Object.freeze({ family: 'observe.clan-ffa', reason: 'missing' as const });
        const MISS_DYING = Object.freeze({ family: 'observe.dyinglight', reason: 'missing' as const });
        const MISS_STRATEGY = Object.freeze({ family: 'observe.strategy-local', reason: 'missing' as const });
        const UNKNOWN_ASSIST: TrophyAssistanceView = Object.freeze({ complete: false, unassistedSinceSpawn: false });
        const OVER_INPUT = Object.freeze({ family: 'observe.input', reason: 'overflow' as const });
        function addGap(gaps: TrophyFamilyGap[] | null, item: TrophyFamilyGap): TrophyFamilyGap[] {
            if (!gaps) return [item];
            for (let i = 0; i < gaps.length; i++) if ((gaps[i] as TrophyFamilyGap).family === item.family) return gaps;
            gaps.push(item);
            return gaps;
        }
        function observed(m: number, death: boolean): TrophyObservedView {
            let gaps: TrophyFamilyGap[] | null = null;
            for (let i = 0; i < fGaps.length; i++) {
                const g = fGaps[i] as TrophyFamilyGap;
                if (m & (OBSERVE[g.family] || 0)) gaps = addGap(gaps, g);
            }
            if (fInputsOver) gaps = addGap(gaps, OVER_INPUT);
            if ((m & F_SOURCE) && !fSource) gaps = addGap(gaps, MISS_SOURCE);
            if ((m & F_UNITS) && !fUnits) gaps = addGap(gaps, MISS_UNITS);
            if ((m & F_OWN) && !fOwn && !death) gaps = addGap(gaps, MISS_OWN);
            if ((m & F_DELTAS) && !fDeltas) gaps = addGap(gaps, MISS_DELTAS);
            if ((m & F_EATS) && !fEats) gaps = addGap(gaps, MISS_EATS);
            if ((m & F_PARTY) && !fParty) gaps = addGap(gaps, MISS_PARTY);
            if ((m & F_CLAN) && !fClan) gaps = addGap(gaps, MISS_CLAN);
            if ((m & F_DYING) && !fDying) gaps = addGap(gaps, MISS_DYING);
            if ((m & F_STRATEGY) && !fStrategy) gaps = addGap(gaps, MISS_STRATEGY);
            const view: Mutable<TrophyObservedView> = { incomplete: gaps ? Object.freeze(gaps) : NONE };
            if ((m & F_SOURCE) && fSource) view.source = fSource;
            if (m & F_UNITS) view.units = fUnits || NONE;
            if (m & F_OWN) view.ownCells = fOwn || NONE;
            if (m & F_DELTAS) view.cells = fDeltas || NONE;
            if (m & F_EATS) view.eats = fEats || NONE;
            if (m & F_INPUT) { view.inputs = fInputs.length ? Object.freeze(fInputs.slice()) : NONE; fInputs.length = 0; fInputsOver = false; }
            if ((m & F_PARTY) && fParty) view.party = fParty;
            if ((m & F_CLAN) && fClan) view.clanFfa = fClan;
            if ((m & F_DYING) && fDying) view.dyingLight = fDying;
            if ((m & F_STRATEGY) && fStrategy) view.localStrategy = fStrategy;
            return Object.freeze(view);
        }
        /* one clan sample (observations.md "clan"): canonical and bound to the earning life, or null (the
         * family is then missing: fail closed). The adapter's keys are opaque; '' is the earning player.
         * intervalMs is the builder's: the time since the previous sample when both are complete, of the
         * same scope and earning life, consecutive and at most CLAN_GAP_MS apart, else 0 */
        function clanView(x: Obs<'clan'>): TrophyClanFfaView | null {
            const keys: readonly unknown[] = isList(x.keys) ? x.keys : [], d: readonly unknown[] = isList(x.data) ? x.data : [], n = keys.length, t = x.t;
            if (!life || typeof x.scope !== 'string' || !CLAN_KEY.test(x.scope) || !posInt(x.serial) || !span(t) || t > o.mono() || typeof x.mode !== 'string' ||
                !x.mode || x.mode.length > 64 || n < 1 || n > CLAN_MEMBERS || d.length !== n * 7) return null;
            const prev = fClanPrev;
            if (prev && prev.key === x.scope && (x.serial <= prev.serial || t < prev.t)) return null;
            if (x.scope !== clanKey || !clanScopeTok) { clanKey = x.scope; clanScopeTok = o.session + '.k' + (++clanSeq); clanParts.clear(); }
            const L = lifeToken(), me = clanScopeTok + '.u0', seen = new Set<string>(), members: TrophyClanMember[] = new Array(n);
            const int = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
            let locals = 0;
            for (let i = 0; i < n; i++) {
                const k = keys[i], b = i * 7;
                const lifeN = d[b], flags = d[b + 1], m = d[b + 2], age = d[b + 3], rank = d[b + 4], rankAge = d[b + 5], listed = d[b + 6];
                if (typeof k !== 'string' || seen.has(k) || (k !== '' && !CLAN_KEY.test(k)) || !int(lifeN, 2147483647) || !int(flags, 7) || !int(m, 1e9) || !int(age, CLAN_AGE) ||
                    !int(listed, CLAN_LISTED) || !int(rank, listed) || !int(rankAge, CLAN_AGE)) return null;
                seen.add(k);
                let participant: string, lifeTok: string;
                if (k === '') { locals++; participant = me; lifeTok = L; } else {
                    if (lifeN < 1) return null;
                    let p = clanParts.get(k);
                    if (p === undefined) {
                        if (clanParts.size >= 256) return null;
                        p = clanScopeTok + '.u' + (clanParts.size + 1);
                        clanParts.set(k, p);
                    }
                    participant = p; lifeTok = p + '.l' + lifeN;
                }
                if (!identity(participant) || !identity(lifeTok)) return null;
                members[i] = Object.freeze({
                    participant, life: lifeTok, primary: (flags & 1) !== 0, eligible: (flags & 2) !== 0, alive: (flags & 4) !== 0, mass: m,
                    ageMs: age, rank: rank > 0 ? rank : null, rankAgeMs: rankAge, listed
                });
            }
            if (locals !== 1) return null;
            const complete = x.complete === true;
            const intervalMs = prev && prev.key === x.scope && prev.life === life && prev.complete && complete && x.serial === prev.serial + 1 && t > prev.t && t - prev.t <= CLAN_GAP_MS ? t - prev.t : 0;
            fClanPrev = { key: x.scope, serial: x.serial, t, complete, life };
            return Object.freeze({
                mode: x.mode, provenance: 'relay-claimed' as const, scope: clanScopeTok, localParticipant: me, serial: x.serial, at: t, intervalMs, complete,
                members: Object.freeze(members)
            });
        }
        const num = (x: number | undefined): x is number => typeof x === 'number' && x >= -1e9 && x <= 1e9;
        const nonNeg = (x: number | undefined): x is number => typeof x === 'number' && x >= 0 && x <= 1e9;
        const posFast = (x: number): boolean => ((x | 0) === x && x >= 1) || (Number.isSafeInteger(x) && x >= 1);
        const TYPE_OF: readonly (TrophyCellDelta['type'] | null)[] = [null, 'player', 'virus', 'ejected', 'food', 'other'];
        const CHANGE_OF: readonly (TrophyCellDelta['change'] | null)[] = [null, 'add', 'update', 'removed', 'eaten'];
        const STATE_OF: readonly TrophyLocalUnit['state'][] = ['unknown', 'alive', 'dead', 'connecting', 'reconnecting'];
        const gapOf = (id: string, reason: TrophyFamilyGap['reason']): void => { if (!fGaps.some(g => g.family === id)) fGaps.push(Object.freeze({ family: id, reason })); };
        /* one family observation (contract 1.3.0): validated and made canonical at once, for the open
         * update; a malformed entry is dropped and its family is incomplete ('missing') */
        function family(x: Obs<'source' | 'units' | 'own.cells' | 'cell.deltas' | 'eats' | 'input' | 'party' | 'clan' | 'dyinglight' | 'strategy.local' | 'incomplete'>): void {
            const s = sub;
            switch (x.kind) {
                case 'source': {
                    const feats = isList(x.features) ? x.features.filter(f => typeof f === 'string' && f.length <= 64).slice(0, 16) : [];
                    const b = isList(x.border) && x.border.length === 4 && x.border.every(num) ? x.border : null;
                    const game = String(x.game).slice(0, 64), protocol = String(x.protocol).slice(0, 64), mode = String(x.mode).slice(0, 64);
                    const cellsMax = posInt(x.cellsMax) ? x.cellsMax : 0;
                    const k = game + '|' + protocol + '|' + mode + '|' + cellsMax + '|' + feats.join(',') + '|' + (b ? b.join(',') : '');
                    if (k === fSourceKey) return;
                    fSourceKey = k;
                    fSource = Object.freeze({
                        revision: ++fSourceRev, game, protocol, mode, cellsMax, features: Object.freeze(feats),
                        border: b ? Object.freeze({ minX: b[0] as number, minY: b[1] as number, maxX: b[2] as number, maxY: b[3] as number }) : null
                    });
                    return;
                }
                case 'party': {
                    const relayClaims = Number.isSafeInteger(x.relayClaims) && x.relayClaims > 0 ? x.relayClaims : 0, mode = String(x.mode).slice(0, 64), token = x.token === true;
                    const k = mode + '|' + token + '|' + relayClaims;
                    if (k !== fPartyKey) { fPartyKey = k; fParty = Object.freeze({ mode, token, relayClaims, membership: relayClaims ? 'claimed' as const : 'unknown' as const }); }
                    return;
                }
                default:
            }
            if (!s || s.closed || !s.observe) return;
            if (x.kind === 'clan') {
                /* kept across updates like party; an invalid sample voids the kept one */
                if (s.observe & F_CLAN) fClan = clanView(x);
                return;
            }
            if (x.kind === 'input') {
                if (!(s.observe & F_INPUT) || !life || !span(x.t) || (x.action !== 'split' && x.action !== 'eject' && x.action !== 'aim') || typeof x.unit !== 'string') return;
                if (fInputs.length >= limits.inputsMax) { fInputsOver = true; return; }
                const uLife = x.unit ? unitToken(x.unit) : lifeToken();
                if (!identity(uLife)) return;
                const i: Mutable<TrophyInputIntent> = { action: x.action, life: uLife, t: x.t };
                if (num(x.x) && num(x.y)) { i.x = x.x; i.y = x.y; }
                /* revision 2 only: a device the adapter did not name, or named wrongly, is 'unknown' (never guessed) */
                if (s.device) i.device = x.device !== undefined && DEVICES.indexOf(x.device) >= 0 ? x.device : 'unknown';
                fInputs.push(Object.freeze(i));
                return;
            }
            open(x.packet);
            switch (x.kind) {
                case 'dyinglight': {
                    /* one sample per committed packet; a second or malformed one voids it (a gap) */
                    if (!(s.observe & F_DYING)) return;
                    if (fDying || typeof x.active !== 'boolean' || !Number.isSafeInteger(x.generation) || x.generation < 0 || !span(x.clockMs) || x.clockMs > Number.MAX_SAFE_INTEGER) {
                        fDying = null; gapOf('observe.dyinglight', 'missing'); return;
                    }
                    fDying = Object.freeze({ active: x.active, generation: x.generation, clockMs: x.clockMs });
                    return;
                }
                case 'strategy.local': {
                    if (!(s.observe & F_STRATEGY)) return;
                    let v: TrophyLocalStrategyView | null = null;
                    try { v = copyStrategy(x.sample); } catch (e) { v = null; }
                    /* a sample from the future, or older than STRATEGY_AGE_MS, is no sample */
                    const now = o.mono();
                    if (fStrategy || !v || v.sampleAt > now || now - v.sampleAt > STRATEGY_AGE_MS) { fStrategy = null; gapOf('observe.strategy-local', 'missing'); return; }
                    fStrategy = v;
                    return;
                }
                case 'incomplete': {
                    const id = 'observe.' + x.family;
                    if (s.observe & (OBSERVE[id] || 0)) gapOf(id, x.reason === 'overflow' ? 'overflow' : 'unavailable');
                    /* the source cannot say who plays in the clan room now: the kept sample is void */
                    if (id === 'observe.clan-ffa') fClan = null;
                    return;
                }
                case 'units': {
                    if (!(s.observe & F_UNITS)) return;
                    const keys = isList(x.keys) ? x.keys : [], d = isList(x.data) ? x.data : [];
                    const n = keys.length;
                    if (n > limits.ownersMax || d.length !== n * 4) { gapOf('observe.units', 'missing'); return; }
                    const L = lifeToken();
                    if (lastUnitsOut && lastUnitsLife === L && lastUnitsKeys.length === n && lastUnitsData.length === d.length) {
                        let same = true;
                        for (let i = 0; i < n; i++) if (keys[i] !== lastUnitsKeys[i]) { same = false; break; }
                        if (same) for (let i = 0; i < d.length; i++) if (d[i] !== lastUnitsData[i]) { same = false; break; }
                        if (same) { fUnits = lastUnitsOut; return; }
                    }
                    const out: TrophyLocalUnit[] = new Array(n), kCopy: string[] = new Array(n);
                    for (let i = 0; i < n; i++) {
                        const k = keys[i], st = d[4 * i] as number, cells = d[4 * i + 2], m = d[4 * i + 3];
                        if (typeof k !== 'string' || !(STATE_OF[st] !== undefined) || !Number.isSafeInteger(cells) || (cells as number) < 0 || !nonNeg(m)) { gapOf('observe.units', 'missing'); return; }
                        const uLife = k ? unitToken(k) : L;
                        if (!identity(uLife)) { gapOf('observe.units', 'missing'); return; }
                        kCopy[i] = k;
                        out[i] = Object.freeze({ life: uLife, earning: !k, state: STATE_OF[st] as TrophyLocalUnit['state'], input: d[4 * i + 1] === 1, cells: cells as number, mass: m });
                    }
                    fUnits = Object.freeze(out);
                    lastUnitsLife = L; lastUnitsKeys = kCopy; lastUnitsData = d.slice(); lastUnitsOut = fUnits;
                    return;
                }
                case 'own.cells': {
                    if (!(s.observe & F_OWN)) return;
                    const c = isList(x.cells) ? x.cells : [];
                    if (c.length % 5 || c.length > 5 * cellsMax) { gapOf('observe.own-cells', 'overflow'); return; }
                    const out: TrophyCellState[] = new Array(c.length / 5);
                    let w = 0;
                    for (let i = 0; i < c.length; i += 5) {
                        const n = c[i] as number, px = c[i + 1], py = c[i + 2], r = c[i + 3], m = c[i + 4];
                        if (!posInt(n) || !num(px) || !num(py) || !nonNeg(r) || !nonNeg(m)) { gapOf('observe.own-cells', 'missing'); return; }
                        out[w++] = Object.freeze({ id: cellToken(n), x: px, y: py, r, mass: m });
                    }
                    fOwn = Object.freeze(out);
                    return;
                }
                case 'cell.deltas': {
                    if (!(s.observe & F_DELTAS)) return;
                    const c = isList(x.deltas) ? x.deltas : [], cLen = c.length;
                    if (cLen % 8 || cLen > 8 * limits.deltasMax) { gapOf('observe.cell-deltas', 'overflow'); fDeltas = NONE; return; }
                    if (x.overflow) gapOf('observe.cell-deltas', 'overflow');
                    const L = lifeToken();
                    const out: TrophyCellDelta[] = new Array(cLen >> 3);
                    let w = 0;
                    for (let i = 0; i < cLen; i += 8) {
                        const n = c[i] as number, change = CHANGE_OF[c[i + 1] as number], type = TYPE_OF[c[i + 2] as number];
                        if (!posFast(n) || !change || !type) { gapOf('observe.cell-deltas', 'missing'); continue; }
                        const ow = c[i + 3] === 1 ? L : null;
                        const px = c[i + 4], py = c[i + 5], r = c[i + 6], m = c[i + 7];
                        const xyOk = typeof px === 'number' && px >= -1e9 && px <= 1e9 && typeof py === 'number' && py >= -1e9 && py <= 1e9;
                        const rOk = typeof r === 'number' && r >= 0 && r <= 1e9;
                        const mOk = typeof m === 'number' && m >= 0 && m <= 1e9;
                        if (xyOk && rOk && mOk) {
                            out[w++] = Object.freeze({ id: cellToken(n), change, type, owner: ow, x: px, y: py, r, mass: m });
                        } else {
                            const d: Mutable<TrophyCellDelta> = { id: cellToken(n), change, type, owner: ow };
                            if (xyOk) { d.x = px; d.y = py; }
                            if (rOk) d.r = r;
                            if (mOk) d.mass = m;
                            out[w++] = Object.freeze(d);
                        }
                    }
                    if (w !== out.length) out.length = w;
                    fDeltas = Object.freeze(out);
                    return;
                }
                case 'eats': {
                    if (!(s.observe & F_EATS)) return;
                    const c = isList(x.eats) ? x.eats : [], cLen = c.length;
                    if (cLen % 12 || cLen > 12 * limits.eatsMax) { gapOf('observe.consumption', 'overflow'); fEats = NONE; return; }
                    if (x.overflow) gapOf('observe.consumption', 'overflow');
                    const L = lifeToken();
                    const out: TrophyObservedEat[] = new Array((cLen / 12) | 0);
                    let w = 0;
                    for (let i = 0; i < cLen; i += 12) {
                        const v = c[i] as number, e = c[i + 1] as number, vt = TYPE_OF[c[i + 2] as number], et = TYPE_OF[c[i + 3] as number], m = c[i + 6], em = c[i + 7];
                        if (!posFast(v) || !(e === 0 || posFast(e)) || !vt || !nonNeg(m)) { gapOf('observe.consumption', 'missing'); continue; }
                        const vx = c[i + 8], vy = c[i + 9], ex = c[i + 10], ey = c[i + 11];
                        const vxyOk = typeof vx === 'number' && vx >= -1e9 && vx <= 1e9 && typeof vy === 'number' && vy >= -1e9 && vy <= 1e9;
                        const exyOk = e !== 0 && typeof ex === 'number' && ex >= -1e9 && ex <= 1e9 && typeof ey === 'number' && ey >= -1e9 && ey <= 1e9;
                        const eTok = e ? cellToken(e) : null;
                        const eType = e && et ? et : null;
                        const vOwn = c[i + 4] === 1 ? L : null;
                        const eOwn = e && c[i + 5] === 1 ? L : null;
                        const eMass = e && nonNeg(em) ? em : null;
                        if (vxyOk && exyOk) {
                            out[w++] = Object.freeze({ victim: cellToken(v), eater: eTok, victimType: vt, eaterType: eType, victimOwner: vOwn, eaterOwner: eOwn, mass: m, eaterMass: eMass, vx, vy, ex, ey });
                        } else {
                            const d: Mutable<TrophyObservedEat> = { victim: cellToken(v), eater: eTok, victimType: vt, eaterType: eType, victimOwner: vOwn, eaterOwner: eOwn, mass: m, eaterMass: eMass };
                            if (vxyOk) { d.vx = vx; d.vy = vy; }
                            if (exyOk) { d.ex = ex; d.ey = ey; }
                            out[w++] = Object.freeze(d);
                        }
                    }
                    if (w !== out.length) out.length = w;
                    fEats = Object.freeze(out);
                    return;
                }
            }
        }
        function flush(): void {
            const h = held, s = sub;
            held = null;
            if (!h || !s || s.closed || !s.board) return;
            statusChanged();
            const head = base();
            send({ ...head, source: 'board', complete: true, board: Object.freeze({ rank: h.rank, listed: h.listed, intervalMs: 0, worst: 0 }) }, h.t);
        }
        function record(ev: Exclude<TrophyObservation, Obs<'eat.detail' | 'cells' | 'split.sent' | 'source' | 'units' | 'own.cells' | 'cell.deltas' | 'eats' | 'input' | 'party' | 'clan' | 'dyinglight' | 'strategy.local' | 'incomplete'>>): void {
            if (!sub) return;
            if (held && ev.kind !== 'board.interval') flush();
            if (ev.kind === 'life.end') {
                /* the losses of the update that ended the life come first, then the settled
                 * accounting, then the end (mass 0) */
                if (ev.cause === 'death' && (buffer.length || combatBuf.length || splitBuf.length || flaw) && bufPacket > packet) { packet = bufPacket; world(0, 0, 0, ev.t, true); }
                clear();
                fClan = null;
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
                    fClan = null;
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
                    if (!massOk(ev.mass) ||
                        (ev.kind === 'eat' && ev.target !== 'food' && ev.target !== 'virus' && ev.target !== 'ejected' && ev.target !== 'cell' && ev.target !== 'ownUnit') ||
                        (ev.kind === 'loss' && ev.by !== 'cell' && ev.by !== 'virus' && ev.by !== 'ownUnit' && ev.by !== 'unknown')) {
                        bufTrustOk = false;
                    }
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
                case 'board.unknown':
                    /* contract 1.13.0 (#238 DC-R08): a committed board that proves no rank (no rows, or the own row past
                     * them): the last board ends (rank not fresh, never outside); no board transaction, nothing else ends */
                    if (ev.life !== life) return;
                    held = null; lastBoard = null;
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
                if (!massOk(x.eaterMass) || typeof x.ordinary !== 'boolean') bufTrustOk = false;
                splitBuf.push(Object.freeze({ kind: 'virus' as const, eaterOwner: remoteOwner(x.eater), eater: cellToken(x.eater), virus: cellToken(x.victim), beforeMass: x.eaterMass, ordinaryNearby: x.ordinary }));
                return;
            }
            if (x.victimRole === 'own') {
                switch (x.eaterRole) {
                    case 'own':
                        if (s.combat) {
                            if (!massOk(x.mass)) bufTrustOk = false;
                            combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: L, kind: 'merge' as const, mass: x.mass }));
                        }
                        return;
                    case 'player':
                        foreign++;
                        if (s.combat) {
                            if (!massOk(x.mass)) bufTrustOk = false;
                            combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: remoteOwner(x.eater), kind: 'loss' as const, mass: x.mass }));
                        }
                        if (s.split) {
                            if (x.eaterMass > 0) {
                                if (!massOk(x.mass) || !massOk(x.eaterMass)) bufTrustOk = false;
                                splitBuf.push(Object.freeze({ kind: 'loss' as const, victimOwner: L, eaterOwner: remoteOwner(x.eater), victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass, eaterMass: x.eaterMass }));
                            }
                            else flaw = true;
                        }
                        return;
                    case 'unknown':
                        if (s.combat) {
                            const unk = o.session + '.x' + (++unknownSeq);
                            if (!massOk(x.mass) || !identity(unk)) bufTrustOk = false;
                            combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: unk, victimOwner: L, eaterOwner: null, kind: 'unknown-loss' as const, mass: x.mass }));
                        }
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
            if (s.combat) {
                if (!massOk(x.mass)) bufTrustOk = false;
                combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: remoteOwner(x.victim), eaterOwner: L, kind: 'enemy' as const, mass: x.mass }));
            }
            if (s.split) {
                if (!massOk(x.mass)) bufTrustOk = false;
                splitBuf.push(Object.freeze({ kind: 'capture' as const, victimOwner: remoteOwner(x.victim), eaterOwner: L, victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass }));
            }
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
                    if (k !== unitsKey) {
                        unitsKey = k;
                        const uOut: string[] = new Array(x.units.length);
                        for (let i = 0; i < x.units.length; i++) uOut[i] = unitToken(x.units[i] as string);
                        units = Object.freeze(uOut);
                    }
                    return;
                }
                case 'split.sent':
                    if (!s.split) return;
                    if (pending.length >= SPLIT_PENDING_MAX) pending.shift();
                    pending.push(x.t);
                    return;
            }
        }
        // Competition uses the same subscription, generation, clock and sink.
        function competition(x: TrophyCompetitionObservation): void {
            if (!sub || sub.closed || !sub.competition) return;
            try {
                const v = copyCompetition(x.view), st = o.status();
                if (!st.eligible || st.mode !== v.mode || !timeOk(x.t) || !countOk(x.connection) ||
                    !countOk(x.epoch) || !countOk(x.packet) || !posInt(x.life) || typeof x.spawnConfirmed !== 'boolean') return;
                statusChanged();
                header(x);
                if (life !== x.life) { life = x.life; segment++; }
                packet = x.packet;
                const local = lifeToken();
                send({ kind: 'transaction', source: 'competition', session: o.session, scope,
                    server: serverToken(), connection: conn, epoch, packet, stream: streamToken(), life: local,
                    owners: Object.freeze({ local, units: NO_UNITS, complete: true }), complete: true,
                    spawnConfirmed: x.spawnConfirmed, time: null, competition: v }, x.t);
            } catch (e) {
                segment++;
                send({ kind: 'gap', reason: 'invalid' }, o.mono());
            }
        }
        function observe(x: TrophyObservation): void {
            switch (x.kind) {
                case 'eat.detail': case 'cells': case 'split.sent': detail(x); return;
                case 'source': case 'units': case 'own.cells': case 'cell.deltas': case 'eats': case 'input': case 'party': case 'clan': case 'dyinglight': case 'strategy.local': case 'incomplete':
                    if (held && sub && !sub.closed) flush();
                    family(x);
                    return;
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
                for (const id of ids) if ((SINCE_MINOR[id] || 0) > request.contractMinor) throw new Error(id + ' requires contract 1.' + SINCE_MINOR[id]);
                for (const c of wanted) if (c && revisionSince(c.id, c.minimumRevision) > request.contractMinor) throw new Error(c.id + ' revision ' + c.minimumRevision + ' requires contract 1.' + revisionSince(c.id, c.minimumRevision));
                const world = has('world.mass') || has('world.interval') || has('world.cells'), consumption = has('consumption.own');
                const combat = has('combat.eats') || has('combat.accounting') || has('merge.natural');
                const split = has('split.confirmed') || has('virus.remote'), rank = has('rank.fresh');
                /* a timing the adapter did not declare is never assumed */
                if ((split && (splitMs === undefined || popMs === undefined)) || (rank && rankFreshMs === undefined)) throw new Error('Unsupported request');
                /* contract 1.3.0: the requested observe.* families; those naming local lives need complete
                 * owners, hence the detail. The demand plan is made here once */
                /* contract 1.8.0: assistance.none needs the adapter's probe */
                const assistance = has('assistance.none');
                if (assistance && typeof o.assistance !== 'function') throw new Error('Unsupported assistance evidence');
                const observe = observeMask(ids), tx = world || consumption || combat || split || rank || assistance || observe !== 0, board = has('rank.listed');
                const detail = DETAIL.some(has) || (observe & F_OWNED) !== 0;
                const s: Sub = {
                    generation: request.generation, sink, seq: 0, closed: false,
                    competition: has('observe.mode-competition'), world, cells: has('world.cells'), interval: has('world.interval'), consumption, combat, accounting: has('combat.accounting'), split, rank,
                    board, assistance, tx, detail, observe, device: wanted.some(c => !!c && c.id === 'observe.input' && c.minimumRevision >= 2),
                    plan: Object.freeze({ generation: ++planGen, families: (tx || board ? F_RECORDS : 0) | (detail ? F_DETAIL : 0) | observe })
                };
                sub = s;
                lastStatus = '';
                held = null;
                segTx = 0; segClean = true;
                wx = null;
                fClan = null;
                forget();
                statusChanged();
                return Object.freeze({ close(): void { s.closed = true; if (sub === s) sub = null; } });
            }
        });
        const NO_PLAN: TrophyObservationPlan = Object.freeze({ generation: 0, families: 0 });
        const wants = (f?: TrophyObservationFamily): boolean => {
            const s = sub;
            if (!s || s.closed) return false;
            return f === undefined ? s.detail : (s.plan.families & (1 << FAMILIES.indexOf(f))) !== 0 && FAMILIES.indexOf(f) >= 0;
        };
        const plan = (): TrophyObservationPlan => { const s = sub; return s && !s.closed ? s.plan : NO_PLAN; };
        return Object.freeze({ adapter, observe, wants, plan, flush, statusChanged, competition, wantsCompetition: () => !!sub && !sub.closed && sub.competition, competitionGap: () => { if (sub && !sub.closed && sub.competition) { segment++; send({ kind: 'gap', reason: 'invalid' }, o.mono()); } } });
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
        /* what the current subscription requests (Shape; narrowed as slots complete, contract 1.3.0) */
        views: ReadonlySet<string>;
        cells: boolean;
        interval: boolean;
        /* rank.fresh required at revision 2 or more: listed and the outside marker are delivered */
        rankMarker: boolean;
        /* ownership required, directly or through a capability requiring it: owners.complete is promised */
        owned: boolean;
        /* the observe.* families delivered */
        observe: number;
        /* the requested ids (sorted, joined); a narrower request waits for the next boundary (narrow) */
        need: string;
        narrow: boolean;
        /* null after a failed write: reacquire and revalidate the ledger before the next write */
        store: TrophyLedgerStore | null;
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
        /* contract 1.13.0 (#238 DC-R07): the group closed with progress or awards its final writes could not save */
        lost: boolean;
        /* #238 DC-R09: the store refused a write of the group (another writer's newer record): its outcome is conflict,
         * whatever close (detach, midnight, clock, scope change) was already running when the refusal came */
        conflicted: boolean;
    }
    const REASONS: readonly (TrophyIneligibleReason | '')[] = ['', 'idle', 'source', 'server', 'mode', 'practice', 'replay', 'assisted', 'spectating', 'account', 'unsupported'];
    let attachments = 0;
    /* what a request delivers to the day (its views and their options) */
    function shapeOf(reqs: readonly TrophyCapabilityRequirement[]) {
        const views = new Set<string>(), ids = new Set(reqs.map(c => c.id));
        ids.forEach(id => { const e = REGISTRY[id]; if (e && e.view) views.add(e.view); });
        return {
            views, cells: ids.has('world.cells'), interval: ids.has('world.interval'), rankMarker: reqs.some(c => c.id === 'rank.fresh' && c.minimumRevision >= 2),
            owned: requiresCapability(ids, 'ownership'), observe: observeMask(ids), need: Array.from(ids).sort().join()
        };
    }
    /* contract 1.3.0, the demand of a group: nothing once every slot is awarded; with the day's
     * slotCapabilities only what the unfinished slots need (and every id no slot lists); else the
     * day's requirements */
    const NO_REQUIREMENTS: readonly TrophyCapabilityRequirement[] = Object.freeze([]);
    function demandOf(day: TrophyGroupedDay, awarded: number): readonly TrophyCapabilityRequirement[] {
        if ((awarded & 31) === 31) return NO_REQUIREMENTS;
        const sc = day.slotCapabilities;
        if (!sc) return day.requiredCapabilities;
        const listed = new Set<string>(), keep = new Set<string>();
        sc.forEach((ids, i) => { for (const id of ids) { listed.add(id); if (!(awarded & (1 << i))) keep.add(id); } });
        return Object.freeze(day.requiredCapabilities.filter(r => keep.has(r.id) || !listed.has(r.id)));
    }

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
        /* #251 DC-251-R05: the activation coroutine still running, current or invalidated (it may hold or still take the
         * scope's lease and the ledger's open or read); settles once its finally released what it did not hand to a group */
        let run: Promise<void> | null = null;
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
                if (typeof o['id'] !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(o['id']) || typeof o['label'] !== 'string' || !o['label'].trim() || o['label'].length > 80 ||
                    typeof o['current'] !== 'number' || !Number.isFinite(o['current']) || typeof o['target'] !== 'number' || !Number.isFinite(o['target']) || typeof o['done'] !== 'boolean' ||
                    typeof o['unit'] !== 'string' || o['unit'].length > 16) throw new Error('Invalid progress');
                return Object.freeze({ id: o['id'], label: o['label'], current: o['current'], target: o['target'], done: o['done'], unit: o['unit'] });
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
                try {
                    let store = g.store;
                    if (!store) {
                        /* The browser platform drops a closed connection from its cache, but an active
                         * attachment also held the old handle. Keep the existing scope lease; reopen
                         * off the evidence path and check that neither the record nor its awards were
                         * replaced/deleted while the handle was unavailable (#146 RA-18-02). */
                        const reopened = await P.openStore();
                        const read = await reopened.read(g.key);
                        const current = validRecord(read.record, g.key, g.day.date);
                        if (ledgerFingerprint(current) === ledgerFingerprint(base) && storedAwardMask(read.awarded) === g.awarded) {
                            g.store = store = reopened;
                        }
                    }
                    /* The store's atomic seq check remains the final authority (including a writer
                     * racing the recovery read). An incompatible snapshot takes the conflict path. */
                    result = store ? await store.write(Object.freeze({ key: g.key, expectSeq: base ? base.seq : 0, record, awards })) : 'conflict';
                } catch (e) {
                    g.store = null;
                    g.dirty = true;
                    retry(g);
                    return;
                }
                if (result === 'conflict') {
                    /* another writer changed the record: stop, never merge stale state over it */
                    blocked = g.key;
                    g.dead = true;
                    g.conflicted = true;
                    void finish(g, 'conflict', 'write');
                    return;
                }
                g.record = record;
                g.awarded |= bits;
                g.pending &= ~bits;
                if (bits) redemand(g, false);
                g.tries = 0;
                if (g.cancelRetry) { g.cancelRetry(); g.cancelRetry = null; }
                if (state === 'saveFailed' && group === g) setState(g.suspended ? 'unavailable' : 'tracking', g.date);
                /* an award is announced only after its write committed */
                for (const a of awards) try { P.onAward(a); } catch (e) { /* the host's notice is not ours */ }
                if (awards.length) notify();
            }
        }
        /* contract 1.3.0: the demand after an award. Every slot awarded: released at once (status and
         * lifecycle only, the adapter computes nothing more). A narrower demand (slotCapabilities) waits
         * for the next continuity boundary (atBoundary), so no running attempt of an unfinished slot is
         * cut. The new subscription is made off the caller's stack (never inside an adapter's publish),
         * with the group's shape in the same step: frames always match their subscription */
        function redemand(g: Group, atBoundary: boolean): void {
            const d = demandOf(g.day, g.awarded);
            if (shapeOf(d).need === g.need) { g.narrow = false; return; }
            if (!atBoundary && d.length) { g.narrow = true; return; }
            g.narrow = false;
            P.schedule(function () {
                if (group !== g || g.closing || g.dead || detached) return;
                const next = demandOf(g.day, g.awarded), sh = shapeOf(next);
                if (sh.need === g.need) return;
                g.views = sh.views; g.cells = sh.cells; g.interval = sh.interval; g.rankMarker = sh.rankMarker; g.owned = sh.owned; g.observe = sh.observe; g.need = sh.need;
                subscribe(next);
            }, 0);
        }
        function boundary(): void { const g = group; if (g && g.narrow && !g.closing) redemand(g, true); }
        /* UTC midnight or a wall clock set back: the group ends (checked at every transaction, and at a
         * life start while nothing is requested: then no transaction comes) */
        function rolled(g: Group): boolean {
            const wall = P.wall();
            if (wall >= g.end || wall < lastWall - 2000) {
                /* UTC midnight (the new date activates at once) or a wall clock set back: tracking ends */
                if (wall < g.end) blocked = g.key;
                brk('ineligible');
                void finish(g, 'idle', wall >= g.end ? 'rollover' : 'clock').then(maybeActivate);
                return true;
            }
            if (wall > lastWall) lastWall = wall;
            return false;
        }
        /* contract 1.13.0 (#238 DC-R07): the attempts of a closing group's final write after a failed one */
        const FINAL_TRIES = 3;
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
                /* contract 1.13.0 (#238 DC-R07): a final write that failed (the store threw: writeLoop kept the
                 * record dirty and scheduled its retry) is tried again here, still under the old scope's lease,
                 * with the same key, prepared checkpoint, award ids and seq check, at most FINAL_TRIES times
                 * (0.5, 1, 2 s apart, off the caller's stack); a conflict ends it as before (dead). Still unsaved:
                 * the group ends saveFailed (reason final) for its own date and scope, never a clean finish */
                for (let n = 0; n < FINAL_TRIES && !g.dead && !!g.good && (g.dirty || g.pending !== 0); n++) {
                    if (g.cancelRetry) { g.cancelRetry(); g.cancelRetry = null; }
                    await new Promise<void>(function (resolve) { try { P.schedule(resolve, 500 * Math.pow(2, n)); } catch (e) { resolve(); } });
                    if (g.dead) break;
                    g.again = true;
                    await save(g);
                    if (g.saving) await g.saving;
                }
                if (!g.dead && !!g.good && (g.dirty || g.pending !== 0)) g.lost = true;
                g.dead = true;
                if (g.cancelRetry) { g.cancelRetry(); g.cancelRetry = null; }
                if (g.disp) try { g.disp.stop(); } catch (e) { /* already faulted */ }
                try { g.release(); } catch (e) { /* the lease is released by the platform anyway */ }
                if (group === g) {
                    group = null;
                    /* the state names the group's own date (set before the status-only subscription, which may
                     * start the next date's activation at once) */
                    if (g.lost) { lastDate = g.date; lastRevision = g.day.revision; setState('saveFailed', 'final'); }
                    /* #238 DC-R09: a write the store refused (conflict) is the group's outcome even when a close had already
                     * started (its first finish keeps running): named for its own date before the next date or scope activates */
                    else if (g.conflicted) { lastDate = g.date; lastRevision = g.day.revision; setState('conflict', 'write'); }
                    if (!detached) subscribe([]);
                    if (!g.lost && !g.conflicted) setState(next, why);
                }
            })();
            return g.closing;
        }

        /* ---- activation (lifecycle-and-clocks.md "Activation"): every step generation-checked */
        function maybeActivate(): void {
            const st = status;
            /* #251 DC-251-R05: one activation coroutine at a time: an invalidated one still running is waited for (its
             * finally calls this again), so the attachment never asks for a lease it may still hold itself */
            if (detached || group || activating || run || !st || !st.eligible || !st.scope) return;
            const u = utcDay(P.wall());
            const k = key(st.scope, u.year, u.date);
            if (blocked === k || blocked === k + '|' + st.mode) return;
            void activate(++act, st, u);
        }
        async function activate(token: number, st: TrophyStatusMessage, u: ReturnType<typeof utcDay>): Promise<void> {
            activating = true;
            let settle: () => void = () => undefined;
            run = new Promise<void>(function (resolve) { settle = resolve; });
            const scope = st.scope, mode = st.mode, k = key(scope, u.year, u.date);
            let release: (() => void) | null = null;
            const stale = (): boolean => token !== act || detached;
            const block = (s: TrophyAttachmentState, why: string, byMode: boolean): void => { blocked = k + (byMode ? '|' + mode : ''); setState(s, why); };
            lastDate = u.date; lastRevision = 0;
            try {
                let category: string;
                try { category = P.categoryDate ? P.categoryDate(u.date) : u.date; } catch (e) { block('incompatible', 'category', false); return; }
                if (!isDate(category)) { block('unpublished', u.date, false); return; }
                let day: TrophyGroupedDay | null = null;
                try { day = await P.resolveDay(category); } catch (e) { if (!stale()) block('faulted', 'load', false); return; }
                if (stale()) return;
                if (!day) { block('unpublished', u.date, false); return; }
                try { validDay(day, true); if (day.date !== category) throw new Error('date'); } catch (e) { block('incompatible', 'day', false); return; }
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
                try { record = validRecord(read.record, k, category); } catch (e) { block('corrupt', 'record', false); return; }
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
                /* a checkpoint of a newer revision than the one served (a withdrawn revision) is never
                 * given to the older day: faulted (restore) for this session, the record kept */
                if (cp && cp.revision > day.revision) { block('faulted', 'restore', false); return; }
                const offers = offersIn(descriptor as TrophyAdapterDescriptor, mode);
                let disp: TrophyDispatcher;
                /* contract 1.11.1 (#223): an older revision's checkpoint is migrated (or started fresh) by the
                 * day's create; its result is the newest valid checkpoint, so a restart never goes back to it */
                let good: TrophyGroupCheckpoint | null = null;
                try {
                    disp = dispatcher(day, offers, cp || undefined);
                    if (cp) good = cp.revision === day.revision && cp.schema === day.checkpointSchema ? cp : validCheckpoint(disp.checkpoint(), day.date, day.revision, day.checkpointSchema);
                } catch (e) { block('faulted', 'restore', false); return; }
                const awarded = storedAwardMask(read.awarded);
                const lease = release;
                release = null;
                /* contract 1.3.0: the demand of the unfinished slots (a day already complete: status and
                 * lifecycle only) */
                const demand = demandOf(day, awarded);
                group = {
                    scope, year: u.year, date: u.date, end: u.end, key: k, day, offers, ...shapeOf(demand), narrow: false,
                    store, release: lease, disp, record, awarded, pending: 0, good,
                    stages: ([0, 1, 2, 3, 4]).map(i => record ? (record.slots[i] as TrophyStoredSlot).stages.slice(0, limits.stagesPerSlot) : []),
                    restarts: 0, suspended: false, closing: null, drained: null, dead: false, dirty: false, lastSave: P.mono(), again: false, saving: null, tries: 0, cancelRetry: null, calls: 0, cost: 0, lost: false, conflicted: false
                };
                daySeq = 0; frameSince = false; hdr = null; queue.length = 0; head = 0;
                lastWall = P.wall();
                missing = Object.freeze([]);
                setState('tracking', u.date);
                /* the evidence of the day, from a new generation on; the old one is closed */
                subscribe(demand);
                /* the adapter refused the day's evidence: the group ends at once (its lease released,
                 * nothing evaluated) and this day is not tried again on this attachment */
                if (!sub && !detached && group) { blocked = k; void finish(group, 'incompatible', 'subscribe'); return; }
                const now = status;
                if (now && now.mode !== mode) renegotiate(now.mode);
            } finally {
                if (release) try { release(); } catch (e) { /* best effort */ }
                if (token === act) activating = false;
                run = null;
                settle();
                readyResolve();
                /* #251 DC-251-R05: an invalidated run (a scope change, a refused subscription) released what it held only
                 * now: the status of now activates again (generation-checked, never after a detach) */
                if (token !== act && !detached) maybeActivate();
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
                    case 'gap': oneOf(msg.reason, ['stall', 'fault', 'overflow', 'invalid', 'clock', 'capability'] as const); counters.gaps++; brk('gap'); boundary(); return;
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
            if (!identity(v['session']) || typeof v['scope'] !== 'string' || v['scope'].length > 160 || typeof v['mode'] !== 'string' || v['mode'].length > 64) throw bad();
            const next: TrophyStatusMessage = Object.freeze({ kind: 'status' as const, generation: m.generation, seq: m.seq, at: m.at, session: v['session'], scope: v['scope'], mode: v['mode'], eligible: bool(v['eligible']), reason: oneOf(v['reason'], REASONS) });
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
            switch (v['transition']) {
                case 'life.start': {
                    tok(v['stream']); tok(v['life']); bool(v['spawnConfirmed']);
                    /* a released group receives no transaction: midnight is seen here */
                    const g = live();
                    if (g && !g.need) rolled(g);
                    maybeActivate();
                    return;
                }
                case 'life.end': tok(v['stream']); tok(v['life']); oneOf(v['cause'], ['death', 'disconnect', 'reset', 'ineligible', 'rollover', 'stop'] as const); brk('life-end'); boundary(); return;
                case 'reset': oneOf(v['reason'], ['world', 'server', 'connection'] as const); brk('reset'); boundary(); return;
                case 'combat.settled': {
                    const stream = tok(v['stream']), life = tok(v['life']), complete = bool(v['complete']), h = hdr;
                    brk('combat-settled', complete && !!h && h.stream === stream && h.life === life);
                    return;
                }
                default: throw bad();
            }
        }
        function onTransaction(m: TrophyTransactionMessage): void {
            const g = live(), st = status;
            if (!g || !st) return;
            if (rolled(g)) return;
            const v = obj(m);
            const source = oneOf(v['source'], ['world', 'board', 'competition'] as const);
            if (source === 'competition' && !g.views.has('competition')) return;
            if (source !== 'competition' && g.views.has('competition')) { brk('gap'); return; }
            if (source === 'board' && !g.views.has('board')) return;
            tok(v['session']); tok(v['server']); count(v['connection']); count(v['epoch']); count(v['packet']);
            if (v['scope'] !== st.scope) throw bad();
            const stream = tok(v['stream']), life = tok(v['life']), owners = obj(v['owners']), local = tok(owners['local']);
            const units = tokens(owners['units'], limits.ownersMax - 1);
            const listed = bool(owners['complete']);
            if (local !== life) throw bad();
            const ownedLives = Object.freeze([local].concat(units));
            if (!validOwnership({ localLife: local, ownedLives })) throw bad();
            /* ownership promises owners.complete on every transaction (capabilities.md): without it an
             * omitted local unit could pass for an independent player, so the packet did not deliver what
             * the offered capabilities promise and is incomplete (evidence.md "transaction"): no continuity */
            const complete = bool(v['complete']) && (listed || !g.owned), spawnConfirmed = bool(v['spawnConfirmed']);
            if (v['time'] !== null) { const t = obj(v['time']); if (time(t['hi']) < time(t['lo'])) throw bad(); }
            const has = (view: string): boolean => g.views.has(view);
            const tr = source === 'world' ? trustedTx.get(m) : undefined;
            const fast = !!tr &&
                (!has('world') || (tr.world && tr.cells === g.cells && tr.interval === g.interval)) &&
                (!has('rank') || tr.rank) &&
                (!has('combat') || tr.combat) &&
                (!has('splitInteractions') || tr.split) &&
                (!has('consumption') || tr.consumption) &&
                (!has('assistance') || tr.assistance) &&
                (!has('observed') || tr.observe === g.observe) &&
                !has('cooperativeMotion');
            let frame: Pending;
            if (source === 'competition') {
                const competition = copyCompetition(v['competition']);
                if (competition.mode !== st.mode || !listed || units.length) throw bad();
                frame = Object.freeze({ kind: 'frame' as const, version: 1 as const, stream, life, at: m.at, localLife: local, ownedLives, eligible: st.eligible, continuity: complete, spawnConfirmed, competition });
            } else if (source === 'board') {
                frame = Object.freeze({ kind: 'frame' as const, version: 1 as const, stream, life, at: m.at, localLife: local, ownedLives, eligible: st.eligible, continuity: complete, spawnConfirmed, board: copyBoard(v['board']) });
            } else if (fast) {
                const p: Mutable<Pending> = { kind: 'frame', version: 1, stream, life, at: m.at, localLife: local, ownedLives, eligible: st.eligible, continuity: complete, spawnConfirmed };
                if (has('world')) p.world = v['world'] as TrophyWorldView;
                if (has('assistance')) p.assistance = v['assistance'] as TrophyAssistanceView;
                if (has('rank')) p.rank = g.rankMarker ? v['rank'] as TrophyRankView : copyRank(v['rank'], false);
                if (has('combat')) p.combat = v['combat'] as readonly TrophyCombatEat[];
                if (has('splitInteractions')) p.splitInteractions = v['splitInteractions'] as readonly TrophySplitInteraction[];
                if (has('consumption')) p.consumption = v['consumption'] as readonly TrophyConsumption[];
                if (has('observed')) p.observed = v['observed'] as TrophyObservedView;
                frame = Object.freeze(p);
            } else {
                const base = { kind: 'frame' as const, version: 1 as const, stream, life, at: m.at, localLife: local, ownedLives, eligible: st.eligible, continuity: complete, spawnConfirmed };
                frame = Object.freeze({
                    ...base,
                    ...(has('world') ? { world: copyWorld(v['world'], g.cells, g.interval) } : {}),
                    ...(has('assistance') ? { assistance: copyAssistance(v['assistance']) } : {}),
                    ...(has('rank') ? { rank: copyRank(v['rank'], g.rankMarker) } : {}),
                    ...(has('combat') ? { combat: copyCombat(v['combat']) } : {}),
                    ...(has('splitInteractions') ? { splitInteractions: copySplit(v['splitInteractions']) } : {}),
                    ...(has('cooperativeMotion') ? { cooperativeMotion: copyCooperative(v['cooperativeMotion']) } : {}),
                    ...(has('consumption') ? { consumption: copyConsumption(v['consumption']) } : {}),
                    ...(has('observed') ? { observed: copyObserved(v['observed'], g.observe) } : {})
                });
            }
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
                /* #251 DC-251-R05: an activation still running (invalidated above, so it publishes nothing) may hold or
                 * still take the scope's lease: detach settles only after its finally released it, so a host that waits
                 * for detach never asks for that lease again while this attachment still holds it */
                const r = run;
                if (r) await r;
                const g = group;
                if (g) await finish(g, 'detached', '');
                group = null;
                /* contract 1.13.0 (#238 DC-R07): progress or awards the final writes could not save stay named */
                const lost = !!g && g.lost, conflicted = !!g && g.conflicted;
                issued.forEach((_, gen) => issued.set(gen, false));
                const s = sub;
                sub = null;
                if (s) try { s.close(); } catch (e) { /* idempotent */ }
                /* #238 DC-R09: a final write refused by the store (another writer's newer record) is not a clean detach */
                setState('detached', lost ? 'final' : conflicted ? 'conflict' : '');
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
    return Object.freeze({ contract, limits, families: FAMILIES, authoring, registerDay, loadDay, negotiate, dispatcher, create, evidenceBuilder, isDate, utcDay, key, totals });
})();
