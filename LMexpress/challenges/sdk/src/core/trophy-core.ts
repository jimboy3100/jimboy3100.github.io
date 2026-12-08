/* Daily Trophy SDK core, contract 1.0.0 (#140): window.DailyTrophies.
 *
 * Engine neutral by construction: it uses the ES2022 library and the public declarations
 * (sdk/spec/trophy-sdk.d.ts) only; no DOM, no storage API, no timer and no mod global. The host
 * gives it time, scheduling, storage and day loading through a TrophyPlatform
 * (sdk/src/platform/browser for browsers). The specification is sdk/spec/; where this file and the
 * specification disagree, the specification wins.
 *
 * Owns: the UTC calendar and ledger keys, the award totals, capability negotiation against the
 * registry (sdk/spec/capabilities.json, mirrored in REGISTRY and checked equal by
 * developers/tests/trophy-sdk.js). */
const DailyTrophies: Pick<TrophySdkGlobal, 'contract' | 'limits' | 'negotiate' | 'isDate' | 'utcDay' | 'key' | 'totals'> = (function () {
    'use strict';
    const contract = Object.freeze({ major: 1 as const, minor: 0 as const, version: '1.0.0' });
    const limits: TrophyLimits = Object.freeze({
        budgetMs: 4, queueMax: 1024, ownCellsMax: 16, combatMax: 4096, splitMax: 4096, cooperativeMax: 256, consumptionMax: 256,
        ownersMax: 64, groupCheckpointChars: 20480, stagesPerSlot: 64, objectivesPerSlot: 8, callMs: 50, costMs: 250, restartsMax: 3, saveEveryMs: 5000
    });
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
    return Object.freeze({ contract, limits, negotiate, isDate, utcDay, key, totals });
})();
