/* Daily Trophy SDK conformance (#143): node developers/tests/trophy-sdk.js (seconds, no browser).
 *
 * Checks LMexpress/challenges/sdk/: the engine-neutral compilation of the core and the grouped days,
 * the JSON schemas against the registry, the fixtures and generated messages, every case of
 * conformance/cases.json through a reference fake adapter, the stories of conformance/stories.json
 * through two intentionally different synthetic host models, the ledger (atomic award and
 * checkpoint, API 2 records and awards, migration, corruption, retry, conflict, restore failure),
 * machine faults and restarts, midnight, scope changes, detach, no or a broken adapter, the raw
 * observation cases of conformance/observations.json, the January 1-3 candidates and the Legend Mod
 * adapter's offers and translation, with its golden streams (E1), and the January 2 popsplit detection
 * coverage (J, sdk/adapters/legend-mod/COVERAGE-01-02.md). Synthetic evidence only: it proves the SDK and the
 * days are portable, not that any mod's evidence is true (sdk/spec/adapter.md "Certification"). */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');
import childProcess = require('node:child_process');
import os = require('node:os');
import type tsApi = require('typescript');
import dayKit = require('./lib/trophy-day-kit');

const root = path.resolve(__dirname, '..', '..');
const SDK = 'LMexpress/challenges/sdk/';
const CORE = SDK + 'src/core/trophy-core', BROWSER = SDK + 'src/platform/browser/trophy-browser', ADAPTER = SDK + 'adapters/legend-mod/legend-mod-adapter';
/* January 1 and 2 are published days (days/<date>/r1, manifest.json); January 3 is still a candidate */
const CANDIDATES = ['LMexpress/challenges/days/01-01/r1/day', 'LMexpress/challenges/days/01-02/r1/day', SDK + 'candidates/01-03-r1/day'];
/* January 6, Clan Warfare (#221): in its date folder, not in the publication manifest */
const JAN6 = 'LMexpress/challenges/days/01-06/r1/day';
const SPEC_DTS = SDK + 'spec/trophy-sdk.d.ts';
let failures = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    if (ok) console.log('ok   ' + name);
    else { failures++; console.log('FAIL ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail).slice(0, 600))); }
}
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel: string): unknown => JSON.parse(read(rel));
/* the classic scripts, each in this realm (deep equality sees one Object prototype) */
function core(): TrophySdkGlobal { return (new Function(read(CORE + '.js') + '\nreturn DailyTrophies;') as () => unknown)() as TrophySdkGlobal; }
interface LmStatus { scope: string; mode: string; eligible: boolean; reason: TrophyIneligibleReason | '' }
type LmRecord = LmLiveEvidenceV2 extends infer E ? E extends LmLiveEvidenceV2 ? Omit<E, 'seq' | 'session'> : never : never;
/* the collector's API 3 detail (legend-mod-adapter.ts LmTrophyDetailInput) */
type LmDetail =
    | { kind: 'x.eat'; packet: number; victim: number; eater: number; victimRole: 'own' | 'player' | 'virus'; eaterRole: 'own' | 'player' | 'unknown' | 'other'; mass: number; eaterMass: number; ordinary: boolean }
    | { kind: 'x.world'; packet: number; cells: number[]; units: string[]; multibox: boolean; unexplained: boolean }
    | { kind: 'x.split'; t: number }
    | LmFamilyX;
/* the observation families as the collector hands them over (contract 1.3.0: the observation of the same name, kind 'x.' + its kind) */
type LmFamilyKind = 'source' | 'units' | 'own.cells' | 'cell.deltas' | 'eats' | 'input' | 'party' | 'clan' | 'dyinglight' | 'strategy.local' | 'incomplete';
type LmFamilyX = Extract<TrophyObservation, { kind: LmFamilyKind }> extends infer O ? O extends { kind: infer K } ? Omit<O, 'kind'> & { readonly kind: `x.${K & string}` } : never : never;
interface LmHandle {
    readonly adapter: TrophyGameEvidenceAdapter; record(e: LmRecord): void; detail(x: LmDetail): void; wants(family?: TrophyObservationFamily): boolean; plan(): TrophyObservationPlan;
    flush(): void; statusChanged(): void;
}
const LM_OFFERS: readonly string[] = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh', 'rank.listed',
    'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.interval', 'world.mass'];
/* the observation families Legend Mod offers too (contract 1.3.0) */
const LM_OBSERVE: readonly string[] = ['observe.cell-deltas', 'observe.consumption', 'observe.input', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units'];
/* contract 1.4.0 (#221): the same-room clan participants */
const LM_CLAN: readonly string[] = ['observe.clan-ffa'];
/* contracts 1.6.0-1.8.0 (#223, batch B1): the scenery cycle, the local strategy sample and the helper audit */
const LM_B1: readonly string[] = ['assistance.none', 'observe.dyinglight', 'observe.strategy-local'];
interface LmAdapterApi {
    readonly mode: string; readonly experimentalMode: string; readonly expandingLandMode: string; readonly descriptor: TrophyAdapterDescriptor; readonly v2Descriptor: TrophyAdapterDescriptor;
    readonly partyLocalMode: string; readonly partyLocalDescriptor: TrophyAdapterDescriptor;
    createLegendModAdapter(o: { session: string; partyLocal?: boolean; mono(): number; status(): LmStatus; assistance?(): TrophyAssistanceView }): LmHandle;
}
/* the adapter with the core it builds on (one realm); while trace is set every message an adapter
 * publishes is appended to it in canonical form (E: the equivalence golden) */
let trace: string[] | null = null, traced = 0;
function lmAdapter(): LmAdapterApi {
    const A = (new Function(read(CORE + '.js') + '\n' + read(ADAPTER + '.js') + '\nreturn LMTrophyAdapter;') as () => unknown)() as LmAdapterApi;
    return Object.freeze({
        ...A,
        createLegendModAdapter(o: { session: string; partyLocal?: boolean; mono(): number; status(): LmStatus; assistance?(): TrophyAssistanceView }): LmHandle {
            const h = A.createLegendModAdapter(o), tag = 'h' + (++traced) + ' ';
            const adapter: TrophyGameEvidenceAdapter = Object.freeze({
                descriptor: h.adapter.descriptor,
                subscribe: (req: TrophyEvidenceRequest, sink: TrophyEvidenceSink) => h.adapter.subscribe(req, { publish(m) { if (trace) trace.push(tag + canon(m)); sink.publish(m); } })
            });
            return Object.freeze({ ...h, adapter });
        }
    });
}
/* deep, ordered and frozen-aware: '!' marks a frozen object or array */
function canon(v: unknown): string {
    if (v === null || typeof v !== 'object') return typeof v === 'string' ? JSON.stringify(v) : String(v);
    const f = Object.isFrozen(v) ? '!' : '';
    if (Array.isArray(v)) return f + '[' + v.map(canon).join(',') + ']';
    const o = v as Record<string, unknown>;
    return f + '{' + Object.keys(o).map(k => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}';
}
/* slot coverage of 01-06, whose tests are here (every other published day: its package tests; #223 certification,
 * K4e): every machine the day makes reports the slots completed */
const covers = new Map<string, dayKit.Coverage>();
const coverOf = (d: string): dayKit.Coverage => { let c = covers.get(d); if (!c) { c = dayKit.coverage(false); covers.set(d, c); } return c; };
async function loadCandidate(C: TrophySdkGlobal, i: number): Promise<TrophyGroupedDay> {
    const d = ['01-01', '01-02', '01-03'][i] as string, src = read((CANDIDATES[i] as string) + '.js');
    return C.loadDay(d, 1, async () => { (new Function('DailyTrophies', src) as (c: TrophySdkGlobal) => void)(coverOf(d).proxy(C)); });
}
const settle = (): Promise<void> => new Promise(r => setImmediate(r));

/* ---------------------------------------------------------------- test platform */
interface Task { fn: () => void; ms: number; off: boolean }
interface MemStore extends TrophyLedgerStore { mode: 'ok' | 'throw'; writes: number; readonly days: Map<string, TrophyDayRecord>; readonly awardMap: Map<string, TrophyAward> }
function memStore(): MemStore {
    const days = new Map<string, TrophyDayRecord>(), awardMap = new Map<string, TrophyAward>();
    const s: MemStore = {
        mode: 'ok', writes: 0, days, awardMap,
        async read(k) { const r = days.get(k); return { record: r ? structuredClone(r) : null, awarded: [...awardMap.values()].filter(a => a.id.indexOf(k + '|') === 0).map(a => a.slot) }; },
        async write(w) {
            if (s.mode === 'throw') throw new Error('QuotaExceededError');
            const cur = days.get(w.key);
            if ((cur ? cur.seq : 0) !== w.expectSeq) return 'conflict';
            days.set(w.key, structuredClone(w.record));
            for (const a of w.awards) if (!awardMap.has(a.id)) awardMap.set(a.id, structuredClone(a));
            s.writes++;
            return 'ok';
        },
        async awards(scope) { return [...awardMap.values()].filter(a => a.scope === scope); }
    };
    return s;
}
interface Env {
    readonly P: TrophyPlatform; readonly store: MemStore; readonly tasks: Task[]; readonly announced: TrophyAward[];
    wall: number; mono: number; lease: 'free' | 'held'; storeFails: boolean;
    /* runs the queued slices (ms 0) and settles promises; timers too when asked */
    flush(timers?: boolean): Promise<void>;
}
function env(resolve: (date: string) => TrophyGroupedDay | null, store: MemStore = memStore()): Env {
    const tasks: Task[] = [], announced: TrophyAward[] = [];
    const e: Env = {
        store, tasks, announced, wall: Date.UTC(2026, 5, 15, 12), mono: 0, lease: 'free', storeFails: false,
        P: {
            session: 'sess', mono: () => e.mono, wall: () => e.wall,
            schedule(fn, ms) { const t = { fn, ms, off: false }; tasks.push(t); return () => { t.off = true; }; },
            openStore: async () => { if (e.storeFails) throw new Error('blocked'); return store; },
            lease: async () => e.lease === 'free' ? () => undefined : null,
            resolveDay: async date => resolve(date),
            onAward(a) { announced.push(a); }, onChange() { /* repaint */ }
        },
        async flush(timers) {
            for (let i = 0; i < 4000; i++) {
                await settle();
                const live = tasks.filter(t => !t.off && (timers || t.ms === 0)).sort((a, b) => a.ms - b.ms);
                const t = live[0];
                if (!t) { await settle(); if (!tasks.some(x => !x.off && (timers || x.ms === 0))) return; continue; }
                t.off = true;
                t.fn();
            }
        }
    };
    return e;
}
/* detach drains on the platform's scheduler (the queue in slices, then the save): run the slices until it settles */
async function detachAll(att: TrophyAttachment, e: Env): Promise<void> { const p = att.detach(); await e.flush(); await p; }

/* ---------------------------------------------------------------- the probe day (test only, never published) */
interface Probe { food: number; cells: number }
/* revision, carry (#223 sdk-migrate): a later revision of the probe; carry is its hooks.migrate (none: an older
 * revision's progress starts from the initial state) */
function probeDay(C: TrophySdkGlobal, requires: readonly TrophyCapabilityRequirement[], log: string[], o?: { date?: string; schema?: number; revision?: number; carry?: (from: Readonly<{ revision: number; schema: number; data: TrophyJson }>) => Probe | undefined; bomb?: boolean; migrate?: boolean; messages?: TrophyDayMessage[]; attempt?: (streak: number, slot: TrophySlot) => readonly TrophyObjective[] }): TrophyGroupedDay {
    const opt = o || {}, rows = opt.attempt;
    const base = C.authoring.defineGroupedDay<Probe, TrophyDayFrame>({
        date: opt.date || '06-15', revision: opt.revision || 1, schema: opt.schema || 1, capabilities: requires.map(r => r.id),
        ...(opt.carry ? { migrate: opt.carry } : {}),
        /* contract 1.12.0: the running food streak as an attempt row */
        ...(rows ? { attempt: (m: TrophyGroupedLegacyMachine<Probe, TrophyDayFrame>, s: TrophySlot) => rows((m as unknown as { streak(): number }).streak(), s) } : {}),
        create(initial) {
            const p: Probe = initial ? { food: initial.food, cells: initial.cells } : { food: 0, cells: 0 };
            let streak = 0;
            const machine = {
                acceptMask(f: TrophyDayFrame): number {
                    for (const c of f.consumption || []) {
                        if (c.kind === 'eat' && c.target === 'virus' && opt.bomb) throw new Error('bomb');
                        if (c.kind === 'eat' && c.target === 'food') { p.food++; streak++; } else if (c.kind === 'eat' && c.target === 'cell') p.cells++;
                    }
                    return (p.food >= 3 ? 1 : 0) | (p.food >= 5 ? 2 : 0) | (streak >= 4 ? 4 : 0) | (p.cells >= 1 ? 8 : 0);
                },
                snapshot: (): Probe => ({ food: p.food, cells: p.cells }),
                resetContinuity(): void { streak = 0; },
                streak: (): number => streak
            };
            return machine;
        },
        restore(raw) {
            const d = raw as Partial<Probe> | null;
            if (!d || !Number.isSafeInteger(d.food) || !Number.isSafeInteger(d.cells)) throw new Error('Invalid probe checkpoint');
            return { food: d.food as number, cells: d.cells as number };
        },
        project: f => f,
        objectives: (p, s) => [{ id: 'food', label: 'Food', current: p.food, target: s, done: p.food >= s, unit: 'count' }]
    });
    const sorted = requires.slice().sort((a, b) => a.id < b.id ? -1 : 1);
    return Object.freeze({
        apiVersion: 3 as const, date: base.date, revision: base.revision, checkpointSchema: base.checkpointSchema, requiredCapabilities: Object.freeze(sorted),
        create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
            const m = base.create(cp);
            return {
                acceptMask(msg) {
                    const r = m.acceptMask(msg);
                    if (opt.messages) opt.messages.push(msg);
                    log.push(msg.kind === 'frame' ? 'frame:' + String((m.checkpoint().data as unknown as Probe).food) : 'boundary:' + msg.reason);
                    return r;
                },
                checkpoint: () => m.checkpoint(), progress: s => m.progress(s), resetContinuity: () => m.resetContinuity()
            };
        },
        ...(opt.migrate ? {
            migrateV2(slots: readonly TrophyV2SlotCheckpoint[]): TrophyGroupCheckpoint | null {
                const s1 = slots.find(s => s.slot === 1), d = s1 ? s1.data as { food?: unknown } | null : null;
                return d && typeof d.food === 'number' ? { version: 1, date: base.date, revision: 1, schema: base.checkpointSchema, data: { food: d.food, cells: 0 } } : null;
            }
        } : {})
    });
}
const REQ = (ids: readonly string[], min = 1): TrophyCapabilityRequirement[] => ids.map(id => ({ id, minimumRevision: min }));
const offers = (ids: readonly string[], mode = 'm'): TrophyCapabilityOffer[] => ids.map(id => ({ id, revision: 1, modes: [mode] }));

/* ---------------------------------------------------------------- a minimal JSON Schema (2020-12 subset) validator */
const SUPPORTED = new Set(['$schema', '$id', 'title', 'description', 'type', 'required', 'additionalProperties', 'properties', 'minLength', 'maxLength', 'const', 'minimum',
    'maximum', 'exclusiveMinimum', 'maxItems', 'minItems', 'items', 'pattern', 'enum', 'oneOf', '$ref', '$defs']);
const SCHEMA_DIR = SDK + 'spec/schemas/';
const schemas = new Map<string, Record<string, unknown>>();
for (const f of fs.readdirSync(path.join(root, SCHEMA_DIR))) schemas.set(f, json(SCHEMA_DIR + f) as Record<string, unknown>);
function refTarget(ref: string, base: string): [unknown, string] {
    const [file, frag] = ref.split('#');
    const f = file || base;
    let node: unknown = schemas.get(f);
    for (const part of (frag || '').split('/').filter(Boolean)) node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
    if (node === undefined) throw new Error('unresolved $ref ' + ref + ' in ' + base);
    return [node, f];
}
function typeOk(v: unknown, t: unknown): boolean {
    switch (t) {
        case 'integer': return typeof v === 'number' && Number.isInteger(v);
        case 'number': return typeof v === 'number' && Number.isFinite(v);
        case 'string': return typeof v === 'string';
        case 'boolean': return typeof v === 'boolean';
        case 'null': return v === null;
        case 'array': return Array.isArray(v);
        case 'object': return !!v && typeof v === 'object' && !Array.isArray(v);
        default: return false;
    }
}
function validate(v: unknown, s: unknown, base: string, at = '$', errs: string[] = []): string[] {
    if (s === true || s === undefined) return errs;
    if (s === false) { errs.push(at + ' forbidden'); return errs; }
    const o = s as Record<string, unknown>;
    if (typeof o['$ref'] === 'string') { const [t, f] = refTarget(o['$ref'], base); validate(v, t, f, at, errs); }
    if ('const' in o && JSON.stringify(v) !== JSON.stringify(o['const'])) errs.push(at + ' const ' + JSON.stringify(o['const']));
    if (Array.isArray(o['enum']) && !o['enum'].some((x: unknown) => JSON.stringify(x) === JSON.stringify(v))) errs.push(at + ' enum');
    if (o['type'] !== undefined) {
        const types: unknown[] = Array.isArray(o['type']) ? o['type'] : [o['type']];
        if (!types.some(t => typeOk(v, t))) { errs.push(at + ' type ' + types.join('|')); return errs; }
    }
    const num = (k: string): number | undefined => typeof o[k] === 'number' ? o[k] as number : undefined;
    if (typeof v === 'string') {
        const min = num('minLength'), max = num('maxLength');
        if (min !== undefined && v.length < min) errs.push(at + ' minLength');
        if (max !== undefined && v.length > max) errs.push(at + ' maxLength');
        if (typeof o['pattern'] === 'string' && !new RegExp(o['pattern'], 'u').test(v)) errs.push(at + ' pattern');
    }
    if (typeof v === 'number') {
        const min = num('minimum'), max = num('maximum'), ex = num('exclusiveMinimum');
        if (min !== undefined && v < min) errs.push(at + ' minimum');
        if (max !== undefined && v > max) errs.push(at + ' maximum');
        if (ex !== undefined && v <= ex) errs.push(at + ' exclusiveMinimum');
    }
    if (Array.isArray(v)) {
        const min = num('minItems'), max = num('maxItems');
        if (min !== undefined && v.length < min) errs.push(at + ' minItems');
        if (max !== undefined && v.length > max) errs.push(at + ' maxItems');
        if (o['items'] !== undefined) v.forEach((x: unknown, i: number) => validate(x, o['items'], base, at + '[' + i + ']', errs));
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
        const obj = v as Record<string, unknown>, props = (o['properties'] || {}) as Record<string, unknown>;
        if (Array.isArray(o['required'])) for (const k of o['required'] as string[]) if (!(k in obj)) errs.push(at + ' required ' + k);
        for (const [k, x] of Object.entries(obj)) {
            if (k in props) validate(x, props[k], base, at + '.' + k, errs);
            else if (o['additionalProperties'] === false) errs.push(at + ' additional ' + k);
            else if (o['additionalProperties'] && typeof o['additionalProperties'] === 'object') validate(x, o['additionalProperties'], base, at + '.' + k, errs);
        }
    }
    if (Array.isArray(o['oneOf'])) {
        const n = (o['oneOf'] as unknown[]).filter(sub => !validate(v, sub, base, at).length).length;
        if (n !== 1) errs.push(at + ' oneOf matched ' + n);
    }
    return errs;
}
const valid = (v: unknown, file: string): string[] => validate(v, schemas.get(file), file);

/* ---------------------------------------------------------------- N: engine-neutral compilation and sources */
interface BuildTsLoader { loadCompiler(): typeof tsApi }
function neutralTests(): void {
    const ts = (require(path.join(root, 'developers/tools/build-typescript.js')) as BuildTsLoader).loadCompiler();
    const compile = (files: string[], lib: string[]): string[] => {
        const program = ts.createProgram(files.map(f => path.join(root, f)), {
            target: ts.ScriptTarget.ES2022, lib, types: [], strict: true, noEmit: true, noUnusedLocals: true, noUnusedParameters: true,
            exactOptionalPropertyTypes: true, noImplicitReturns: true, skipDefaultLibCheck: true, allowJs: false
        });
        return ts.getPreEmitDiagnostics(program).map(d => (d.file ? path.relative(root, d.file.fileName) + ': ' : '') + ts.flattenDiagnosticMessageText(d.messageText, ' '));
    };
    const neutral = compile([SPEC_DTS, CORE + '.ts', ...CANDIDATES.map(c => c + '.ts'), JAN6 + '.ts'], ['lib.es2022.d.ts']);
    check('N1 the core and the January 1-3 and 6 days compile with the ES2022 library and the public declarations only (no DOM, no Node, no mod types)', neutral.length === 0, neutral);
    const browser = compile([SPEC_DTS, CORE + '.ts', BROWSER + '.ts'], ['lib.es2022.d.ts', 'lib.dom.d.ts']);
    check('N2 the browser services compile with standard web APIs and the public declarations only', browser.length === 0, browser);
    const printer = ts.createPrinter({ removeComments: true });
    const code = (rel: string): string => printer.printFile(ts.createSourceFile(rel, read(rel), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS));
    const ENGINE = /\b(window|document|globalThis|self|navigator|indexedDB|localStorage|performance|setTimeout|setInterval|fetch|XMLHttpRequest|WebSocket|require|import|PIXI|legendmod|lmT|_lm\w*|LM[A-Z]\w*|Lm[A-Z]\w*)\b|Date\.now|Math\.random/;
    const found = [CORE + '.ts', ...CANDIDATES.map(c => c + '.ts'), JAN6 + '.ts'].map(f => [f, (code(f).match(ENGINE) || [''])[0]]).filter(x => x[1]);
    check('N3 no engine, mod, DOM, timer, storage, wall clock or randomness in the core and the days', found.length === 0, found);
    const MOD = /\b(legendmod|lmT|_lm\w*|LM[A-Z]\w*|Lm[A-Z]\w*|PIXI)\b/;
    const inBrowser = (code(BROWSER + '.ts').match(MOD) || [''])[0];
    check('N4 no mod global or type in the browser services', !inBrowser, inBrowser);
}

/* ---------------------------------------------------------------- S: schemas, registry, fixtures */
function schemaTests(): void {
    const keys = new Set<string>();
    const walk = (v: unknown, parent: string): void => {
        if (Array.isArray(v)) { v.forEach(x => walk(x, '')); return; }
        if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (parent !== 'properties' && parent !== '$defs') keys.add(k); walk(x, k); }
    };
    let refs = 0, broken = '';
    for (const [f, s] of schemas) {
        walk(s, '');
        const text = JSON.stringify(s);
        for (const m of text.match(/"\$ref":"[^"]+"/g) || []) { refs++; try { refTarget(m.slice(8, -1), f); } catch (e) { broken = String(e); } }
    }
    const unknown = [...keys].filter(k => !SUPPORTED.has(k));
    check('S1 six schemas parse, use only validated keywords and every $ref resolves', schemas.size === 6 && !unknown.length && refs > 0 && !broken, [unknown, broken]);
    const registry = json(SDK + 'spec/capabilities.json') as { capabilities: { id: string; view: string | null; requires: string[] }[]; api2: { ids: string[] } };
    const src = read(CORE + '.ts'), inCore = new Map<string, string>();
    for (const m of src.matchAll(/'([a-z][a-z0-9.-]*)': entry\(([^)]*)\)/g)) inCore.set(m[1] as string, (m[2] as string).replace(/'/g, '').replace(/\s/g, ''));
    const inJson = new Map<string, string>(registry.capabilities.map(c => [c.id, [c.view === null ? 'null' : c.view, ...c.requires].join(',')]));
    for (const id of registry.api2.ids) inJson.set(id, 'null');
    const diff = [...new Set([...inCore.keys(), ...inJson.keys()])].filter(id => inCore.get(id) !== inJson.get(id));
    check('S2 capabilities.json is valid and equals the core registry (views, requirements, API 2 ids)', !valid(registry, 'capability-registry.schema.json').length && !diff.length && inCore.size === 43,
        [valid(registry, 'capability-registry.schema.json'), diff, inCore.size]);
    /* #223: one additive version line; each addition keeps its minor and no family bit moves */
    const since = (id: string): string => { const c = (registry.capabilities as { id: string; revisions?: { since: string }[] }[]).find(x => x.id === id); return c && c.revisions && c.revisions[0] ? c.revisions[0].since : ''; };
    const Cv = core(), famBits = Cv.families.join();
    check('S2b contract 1.13.0 is one additive line (#223; #238: 1.12.0 adds the authoring hook attempt only, 1.13.0 the observation board.unknown and the reason final of saveFailed): observe.clan-ffa since 1.4.0 keeps family bit 9; observe.mode-competition and source.agario.party-local since 1.5.0 take no family bit; observe.dyinglight 1.6.0 bit 10, observe.strategy-local 1.7.0 bit 11, assistance.none 1.8.0 view assistance and no bit; source.agario.experimental 1.9.0 and source.expandingland.live 1.10.0, no bit; competition needs an adapter of minor 5',
        Cv.contract.version === '1.13.0' && (registry as unknown as { contract: string }).contract === '1.13.0' && since('source.expandingland.live') === '1.10.0' && since('source.agario.experimental') === '1.9.0' && since('observe.clan-ffa') === '1.4.0' && since('observe.mode-competition') === '1.5.0' && since('source.agario.party-local') === '1.5.0' &&
        since('observe.dyinglight') === '1.6.0' && since('observe.strategy-local') === '1.7.0' && since('assistance.none') === '1.8.0' &&
        famBits === 'records,detail,source,units,own-cells,cell-deltas,consumption,input,party,clan-ffa,dyinglight,strategy-local' &&
        Cv.negotiate([{ id: 'observe.mode-competition', minimumRevision: 1 }], { adapterId: 'v', adapterVersion: '1', contractMajor: 1, supportedMinor: 4, capabilities: [{ id: 'observe.mode-competition', revision: 1, modes: ['agario.teams'] }, { id: 'ownership', revision: 1, modes: ['agario.teams'] }, { id: 'lifecycle', revision: 1, modes: ['agario.teams'] }, { id: 'source.agario.live', revision: 1, modes: ['agario.teams'] }], unavailable: [] }, 'agario.teams').ok === false,
        [Cv.contract, famBits]);
    const cases = json(SDK + 'conformance/cases.json');
    check('S3 conformance/cases.json is valid', !valid(cases, 'conformance-case.schema.json').length, valid(cases, 'conformance-case.schema.json'));
    const A = lmAdapter(), ids = new Set(inJson.keys());
    const dErr = [...valid(A.descriptor, 'adapter-descriptor.schema.json'), ...valid(A.v2Descriptor, 'adapter-descriptor.schema.json')];
    const strange = [...A.descriptor.capabilities, ...A.descriptor.unavailable, ...A.v2Descriptor.capabilities].map(c => c.id).filter(id => !ids.has(id));
    check('S4 the Legend Mod descriptors are valid and name registry capabilities only', !dErr.length && !strange.length, [dErr, strange]);
}

/* ---------------------------------------------------------------- C: conformance/cases.json through the reference fake adapter */
interface CaseMessage { [k: string]: unknown; kind: string }
interface Case {
    id: string; title: string; messages: CaseMessage[]; offers?: TrophyCapabilityOffer[]; unavailable?: TrophyUnavailableCapability[];
    requires?: TrophyCapabilityRequirement[]; status?: Partial<LmStatus>;
    expect: { state?: string; delivered?: string[]; counters?: Record<string, number>; awards?: number[]; missing?: string[] };
}
const DEFAULT_OFFERS = offers(['lifecycle', 'world.mass', 'consumption.own', 'rank.listed', 'source.agario.live']);
/* The reference fake adapter: publishes what a case says through one sink, numbering per generation. */
function fakeAdapter(descriptor: TrophyAdapterDescriptor, initial: LmStatus, clock: { at: number }) {
    const gens: string[] = [], seqs = new Map<string, number>();
    let sink: TrophyEvidenceSink | null = null, status = initial;
    const header = (gen: string, at?: number) => { const s = (seqs.get(gen) || 0) + 1; seqs.set(gen, s); clock.at += 40; return { generation: gen, seq: s, at: at === undefined ? clock.at : at }; };
    const adapter: TrophyGameEvidenceAdapter = {
        descriptor,
        subscribe(req, s) {
            gens.push(req.generation); sink = s;
            s.publish(Object.assign(header(req.generation), { kind: 'status' as const, session: 's' }, status));
            return { close() { /* idempotent */ } };
        }
    };
    return {
        adapter, gens, seqs,
        get status() { return status; }, set status(v: LmStatus) { status = v; },
        publish(m: object) { if (sink) sink.publish(m as TrophyEvidenceMessage); },
        header
    };
}
async function caseTests(): Promise<void> {
    const spec = json(SDK + 'conformance/cases.json') as { probeDay: { requires: TrophyCapabilityRequirement[] }; cases: Case[] };
    for (const c of spec.cases) {
        const C = core(), log: string[] = [], messages: TrophyDayMessage[] = [];
        const unpublished = c.messages.some(m => m.kind === '@unpublished');
        const day = probeDay(C, c.requires || spec.probeDay.requires, log, { messages });
        const e = env(date => unpublished || date !== day.date ? null : day);
        const clock = { at: 1000 };
        const f = fakeAdapter({ adapterId: 'reference-fake', adapterVersion: '1', contractMajor: 1, supportedMinor: 0, capabilities: c.offers || DEFAULT_OFFERS, unavailable: c.unavailable || [] },
            Object.assign({ scope: 'u', mode: 'm', eligible: true, reason: '' as const }, c.status || {}), clock);
        const att = await C.create(e.P).attach(f.adapter);
        await att.ready;
        let packet = 0;
        for (const m of c.messages) {
            if (m.kind === '@unpublished') continue;
            if (m.kind === '@detach') { await detachAll(att, e); continue; }
            const repeat = typeof m['repeat'] === 'number' ? m['repeat'] : 1;
            for (let r = 0; r < repeat; r++) {
                let gen = f.gens[f.gens.length - 1] as string;
                if (m['@generation'] === 'previous') gen = f.gens[0] as string;
                if (m['@generation'] === 'unknown') gen = 'never-issued';
                const body: Record<string, unknown> = {};
                for (const [k, v] of Object.entries(m)) if (k[0] !== '@' && k !== 'repeat' && k !== 'at') body[k] = v;
                let msg: Record<string, unknown>;
                if (m.kind === 'status') { f.status = Object.assign({}, f.status, body) as LmStatus; msg = Object.assign({ kind: 'status', session: 's' } as Record<string, unknown>, f.status); }
                else if (m.kind === 'transaction') msg = Object.assign({ source: 'world', session: 's', scope: f.status.scope, server: 'srv', connection: 1, epoch: 1, packet: ++packet, stream: 'st1', life: 'l1',
                    owners: { local: 'l1', units: [], complete: false }, complete: true, spawnConfirmed: false, time: null, world: { mass: 100, count: 1 }, consumption: [] }, body);
                else msg = body;
                if (m['@seq'] === 'repeat') f.seqs.set(gen, (f.seqs.get(gen) || 1) - 1);
                if (m['@seq'] === 'skip') f.seqs.set(gen, (f.seqs.get(gen) || 0) + 1);
                msg = Object.assign(msg, f.header(gen, typeof m['at'] === 'number' ? m['at'] : undefined));
                for (const k of (m['@omit'] || []) as string[]) delete msg[k];
                f.publish(msg);
            }
        }
        await e.flush();
        const d = att.diagnostics(), x = c.expect, bad: string[] = [];
        if (x.state && d.state !== x.state) bad.push('state ' + d.state + ' (' + d.reason + ')');
        if (x.delivered && log.join() !== x.delivered.join()) bad.push('delivered ' + log.join());
        for (const [k, v] of Object.entries(x.counters || {})) if ((d.counters as unknown as Record<string, number>)[k] !== v) bad.push(k + ' ' + (d.counters as unknown as Record<string, number>)[k]);
        const got = [...e.store.awardMap.values()].map(a => a.slot).sort();
        if (x.awards && got.join() !== x.awards.join()) bad.push('awards ' + got.join());
        if (x.awards && e.announced.map(a => a.slot).sort().join() !== got.join()) bad.push('announced ' + e.announced.map(a => a.slot).join());
        const miss = d.missing.map(g => g.id + ':' + g.reason);
        if (x.missing && miss.join() !== x.missing.join()) bad.push('missing ' + miss.join());
        const msgErr = messages.flatMap(m => valid(m, 'day-message.schema.json'));
        if (msgErr.length) bad.push('day-message schema ' + msgErr.slice(0, 3).join(', '));
        for (const r of e.store.days.values()) if (r.group && valid(r.group, 'group-checkpoint.schema.json').length) bad.push('group schema');
        check('C ' + c.id + ': ' + c.title, !bad.length, bad);
    }
}

/* ---------------------------------------------------------------- H: two synthetic host models, one story */
interface Step { step: string; target?: string; mass?: number; by?: string; rank?: number; listed?: number; on?: boolean; sameNameAsPlayer?: boolean }
interface Host { readonly adapter: TrophyGameEvidenceAdapter; run(step: Step): void }
const STORY_OFFERS = offers(['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.mass'], 'story');
const storyDescriptor = (id: string): TrophyAdapterDescriptor => ({ adapterId: id, adapterVersion: '1', contractMajor: 1, supportedMinor: 0, capabilities: STORY_OFFERS, unavailable: [] });
/* Both models report raw observations (spec/observations.md) to the SDK's one evidence builder, each
 * from its own engine shape; neither builds a canonical message itself. */
type StoryStatus = { eligible: boolean; reason: TrophyIneligibleReason | '' };
function storyBuilder(C: TrophySdkGlobal, id: string, session: string, clock: { at: number }, st: StoryStatus): TrophyEvidenceBuilder {
    return C.evidenceBuilder({ version: 1, descriptor: storyDescriptor(id), session, mono: () => clock.at, status: () => ({ scope: 'acct', mode: 'story', eligible: st.eligible, reason: st.reason }) });
}
/* Model A: a callback engine. Numeric wire ids in a cell table; the engine calls eat(eater, victim)
 * per record before it removes the victim, then commit() or fail(). Its adapter stages the records of
 * the update and reports them with the committed own cells at commit, nothing at a failure. A death
 * is a committed update with no own cell left. */
function hostA(C: TrophySdkGlobal, clock: { at: number }): Host {
    type Cell = { kind: 'own' | 'enemy' | 'food' | 'virus' | 'ejected' | 'unit'; mass: number; name: string };
    const cells = new Map<number, Cell>(), st: StoryStatus = { eligible: false, reason: 'idle' }, B = storyBuilder(C, 'host-a', 'A', clock, st);
    let nextId = 1, lifeNo = 0, conn = 1, packetNo = 0, playing = false, mass = 0, count = 0;
    let staged: TrophyConsumption[] = [];
    const hdr = (packet: number): TrophyObservationHeader => ({ t: clock.at, connection: conn, epoch: 1, life: lifeNo, packet });
    const own = (): number => { for (const [id, c] of cells) if (c.kind === 'own') return id; return 0; };
    const add = (c: Cell): number => { const id = nextId++; cells.set(id, c); return id; };
    const begin = (): void => { staged = []; };
    const eat = (eater: number, victim: number): void => {
        const e = cells.get(eater), v = cells.get(victim);
        if (!e || !v) return;
        if (e.kind === 'own' && v.kind === 'own') staged.push({ kind: 'merge', mass: v.mass });
        else if (e.kind === 'own') staged.push({ kind: 'eat', target: v.kind === 'unit' ? 'ownUnit' : v.kind === 'enemy' ? 'cell' : v.kind === 'own' ? 'cell' : v.kind, mass: v.mass });
        else if (v.kind === 'own') staged.push({ kind: 'loss', by: e.kind === 'unit' ? 'ownUnit' : e.kind === 'virus' ? 'virus' : 'cell', mass: v.mass });
        cells.delete(victim);
    };
    const commit = (): void => {
        const p = ++packetNo;
        if (playing) {
            for (const r of staged) B.observe({ ...hdr(p), ...r });
            B.observe({ ...hdr(p), kind: 'world', mass, count, intervalMs: 0 });
        }
        staged = [];
    };
    const setStatus = (el: boolean, why: TrophyIneligibleReason | ''): void => { st.eligible = el; st.reason = why; B.statusChanged(); };
    return {
        adapter: B.adapter,
        run(s) {
            clock.at += 40;
            switch (s.step) {
                case 'spawn': {
                    lifeNo++; playing = true; mass = 100; count = 1;
                    add({ kind: 'own', mass: 100, name: 'me' });
                    st.eligible = true; st.reason = '';
                    B.observe({ ...hdr(0), kind: 'life.start', joined: false });
                    return;
                }
                case 'eat': {
                    const kind = s.target === 'cell' ? 'enemy' : s.target === 'ownUnit' ? 'unit' : s.target as Cell['kind'];
                    const v = add({ kind, mass: s.mass || 0, name: s.sameNameAsPlayer ? 'me' : 'x' });
                    begin();
                    if (playing) { eat(own(), v); mass += s.mass || 0; } else cells.delete(v);
                    commit();
                    return;
                }
                case 'tick': begin(); commit(); return;
                case 'board': if (playing) { B.observe({ ...hdr(0), kind: 'board', rank: s.rank || 0, listed: s.listed || 0 }); B.flush(); } return;
                case 'fault': { begin(); const v = add({ kind: 'food', mass: 1, name: '' }); eat(own(), v); staged = []; B.observe({ ...hdr(0), kind: 'gap', reason: 'fault' }); return; }
                case 'reuseId': {
                    begin(); const piece = add({ kind: 'own', mass: 10, name: 'me' }); staged.push({ kind: 'own.added', mass: 10 }); count++; mass += 10; commit();
                    begin(); cells.delete(piece); staged.push({ kind: 'own.removed', mass: 10 }); count--; mass -= 10; commit();
                    begin(); cells.set(piece, { kind: 'enemy', mass: 50, name: 'x' }); eat(own(), piece); mass += 50; commit();
                    return;
                }
                case 'lose': { begin(); staged.push({ kind: 'loss', by: (s.by || 'unknown') as 'unknown', mass: s.mass || 0 }); mass -= s.mass || 0; commit(); return; }
                case 'merge': { begin(); const p = add({ kind: 'own', mass: s.mass || 0, name: 'me' }); eat(own(), p); mass += s.mass || 0; commit(); return; }
                case 'spectate':
                    if (s.on) { playing = false; B.observe({ ...hdr(0), kind: 'life.end', cause: 'ineligible' }); setStatus(false, 'spectating'); cells.clear(); }
                    else this.run({ step: 'spawn' });
                    return;
                case 'assist': setStatus(!s.on, s.on ? 'assisted' : ''); return;
                case 'die': {
                    begin(); const killer = add({ kind: 'enemy', mass: 1000, name: 'x' }); eat(killer, own()); staged[0] = { kind: 'loss', by: 'cell', mass: s.mass || 0 };
                    mass = 0; count = 0; commit(); playing = false;
                    B.observe({ ...hdr(0), kind: 'life.end', cause: 'death' });
                    setStatus(false, 'idle');
                    return;
                }
                case 'disconnect': conn++; return;
                default: throw new Error('story step ' + s.step);
            }
        }
    };
}
/* Model B: an event-sourced engine. String entity ids with an owner field; each tick produces an
 * event log that its adapter translates after the tick (no per-eat callbacks). A tick that leaves the
 * player no entity reports its consumption without a world observation: the life end that follows
 * is the death (the builder publishes the losses first). */
function hostB(C: TrophySdkGlobal, clock: { at: number }): Host {
    interface Entity { type: 'player' | 'pellet' | 'virus' | 'ejecta'; owner: string | null; mass: number }
    type Ev = { t: 'consume'; by: string; target: string; mass: number } | { t: 'lost'; to: 'unseen'; mass: number } | { t: 'grew'; id: string; mass: number } | { t: 'shrank'; id: string; mass: number };
    const ents: Record<string, Entity> = {}, me = 'account-7', unit = 'account-7/unit-2', st: StoryStatus = { eligible: false, reason: 'idle' }, B = storyBuilder(C, 'host-b', 'B', clock, st);
    let serial = 0, lives = 0, socket = 1, tickNo = 0, alive = false;
    const at = (packet: number): TrophyObservationHeader => ({ t: clock.at, connection: socket, epoch: 1, life: lives, packet });
    const entity = (e: Entity, reuse?: string): string => { const id = reuse || 'e' + (++serial); ents[id] = e; return id; };
    const mine = (): string[] => Object.keys(ents).filter(k => (ents[k] as Entity).owner === me);
    const translate = (log: Ev[], failed: boolean): void => {
        const p = ++tickNo;
        if (failed) { B.observe({ ...at(0), kind: 'gap', reason: 'fault' }); return; }
        if (!alive) return;
        for (const x of log) {
            if (x.t === 'grew') B.observe({ ...at(p), kind: 'own.added', mass: x.mass });
            else if (x.t === 'shrank') B.observe({ ...at(p), kind: 'own.removed', mass: x.mass });
            else if (x.t === 'lost') B.observe({ ...at(p), kind: 'loss', by: 'unknown', mass: x.mass });
            else {
                const eater = ents[x.by], victim = ents[x.target];
                if (!eater || !victim) continue;
                const eaterMine = eater.owner === me, victimMine = victim.owner === me;
                if (eaterMine && victimMine) B.observe({ ...at(p), kind: 'merge', mass: x.mass });
                else if (eaterMine) B.observe({ ...at(p), kind: 'eat', mass: x.mass, target: victim.type === 'pellet' ? 'food' : victim.type === 'virus' ? 'virus' : victim.type === 'ejecta' ? 'ejected' : victim.owner === unit ? 'ownUnit' : 'cell' });
                else if (victimMine) B.observe({ ...at(p), kind: 'loss', mass: x.mass, by: eater.owner === unit ? 'ownUnit' : eater.type === 'virus' ? 'virus' : 'cell' });
                delete ents[x.target];
            }
        }
        const owned = mine();
        if (owned.length) B.observe({ ...at(p), kind: 'world', mass: owned.reduce((n, k) => n + (ents[k] as Entity).mass, 0), count: owned.length, intervalMs: 0 });
    };
    const flip = (eligible: boolean, r: TrophyIneligibleReason | ''): void => { st.eligible = eligible; st.reason = r; B.statusChanged(); };
    const tick = (log: Ev[], failed = false): void => translate(log, failed);
    return {
        adapter: B.adapter,
        run(s) {
            clock.at += 40;
            const body = (): string => mine()[0] as string;
            switch (s.step) {
                case 'spawn': lives++; alive = true; entity({ type: 'player', owner: me, mass: 100 }); st.eligible = true; st.reason = ''; B.observe({ ...at(0), kind: 'life.start', joined: false }); return;
                case 'eat': {
                    if (!alive) return;
                    const type = s.target === 'food' ? 'pellet' : s.target === 'virus' ? 'virus' : s.target === 'ejected' ? 'ejecta' : 'player';
                    const target = entity({ type, owner: s.target === 'ownUnit' ? unit : s.target === 'cell' ? 'account-' + (s.sameNameAsPlayer ? '7b' : '9') : null, mass: s.mass || 0 });
                    const b = body();
                    (ents[b] as Entity).mass += s.mass || 0;
                    tick([{ t: 'consume', by: b, target, mass: s.mass || 0 }]);
                    return;
                }
                case 'tick': tick([]); return;
                case 'board': if (alive) { B.observe({ ...at(0), kind: 'board', rank: s.rank || 0, listed: s.listed || 0 }); B.flush(); } return;
                case 'fault': tick([{ t: 'consume', by: body(), target: entity({ type: 'pellet', owner: null, mass: 1 }), mass: 1 }], true); return;
                case 'reuseId': {
                    const piece = entity({ type: 'player', owner: me, mass: 10 });
                    tick([{ t: 'grew', id: piece, mass: 10 }]);
                    delete ents[piece];
                    tick([{ t: 'shrank', id: piece, mass: 10 }]);
                    entity({ type: 'player', owner: 'account-9', mass: 50 }, piece);
                    const b = body();
                    (ents[b] as Entity).mass += 50;
                    tick([{ t: 'consume', by: b, target: piece, mass: 50 }]);
                    return;
                }
                case 'lose': { const b = body(); (ents[b] as Entity).mass -= s.mass || 0; tick([{ t: 'lost', to: 'unseen', mass: s.mass || 0 }]); return; }
                case 'merge': { const b = body(), p = entity({ type: 'player', owner: me, mass: s.mass || 0 }); (ents[b] as Entity).mass += s.mass || 0; tick([{ t: 'consume', by: b, target: p, mass: s.mass || 0 }]); return; }
                case 'spectate':
                    if (s.on) { alive = false; B.observe({ ...at(0), kind: 'life.end', cause: 'ineligible' }); flip(false, 'spectating'); for (const k of mine()) delete ents[k]; }
                    else this.run({ step: 'spawn' });
                    return;
                case 'assist': flip(!s.on, s.on ? 'assisted' : ''); return;
                case 'die': {
                    const b = body(), killer = entity({ type: 'player', owner: 'account-9', mass: 1000 });
                    tick([{ t: 'consume', by: killer, target: b, mass: s.mass || 0 }]);
                    alive = false;
                    B.observe({ ...at(0), kind: 'life.end', cause: 'death' });
                    flip(false, 'idle');
                    return;
                }
                case 'disconnect': socket++; return;
                default: throw new Error('story step ' + s.step);
            }
        }
    };
}
/* tokens are opaque: compare by first appearance */
function canonical(list: readonly TrophyDayMessage[]): string {
    const names = new Map<string, string>(), n = (t: string): string => { if (!names.has(t)) names.set(t, 't' + names.size); return names.get(t) as string; };
    return JSON.stringify(list.map(m => Object.assign({}, m, { stream: n(m.stream), life: n(m.life), localLife: n(m.localLife), ownedLives: m.ownedLives.map(n) })));
}
async function storyTests(): Promise<void> {
    const stories = (json(SDK + 'conformance/stories.json') as { stories: { id: string; steps: Step[] }[] }).stories;
    for (const story of stories) {
        const results: { messages: string; checkpoint: string; awards: string; food: number; cells: number; errs: string[] }[] = [];
        for (const make of [hostA, hostB]) {
            const C = core(), log: string[] = [], messages: TrophyDayMessage[] = [], clock = { at: 1000 };
            const day = probeDay(C, REQ(['consumption.own', 'lifecycle', 'rank.listed', 'world.mass']), log, { messages });
            const e = env(date => date === day.date ? day : null), host = make(C, clock);
            const att = await C.create(e.P).attach(host.adapter);
            await att.ready;
            for (const s of story.steps) { host.run(s); await e.flush(); }
            await detachAll(att, e);
            const rec = [...e.store.days.values()][0];
            const cp = rec && rec.group ? rec.group.checkpoint : null, data = (cp ? cp.data : {}) as unknown as Probe;
            const counters = att.diagnostics().counters;
            results.push({
                messages: canonical(messages), checkpoint: JSON.stringify(cp), awards: [...e.store.awardMap.values()].map(a => a.slot).sort().join(), food: data.food, cells: data.cells,
                errs: [...messages.flatMap(m => valid(m, 'day-message.schema.json')), ...(counters.malformed || counters.stale || counters.duplicate || counters.faults ? ['counters ' + JSON.stringify(counters)] : [])]
            });
        }
        const [a, b] = results as [typeof results[0], typeof results[0]];
        check('H ' + story.id + ': two host models give identical day messages, checkpoints and awards', a.messages === b.messages && a.checkpoint === b.checkpoint && a.awards === b.awards && !a.errs.length && !b.errs.length,
            [a.errs, b.errs, a.messages === b.messages, a.checkpoint, b.checkpoint, a.awards, b.awards]);
        check('H ' + story.id + ': food counts only own, eligible, committed eats (10); a same-name enemy and a reused id are cells (2); slots 1-4', a.food === 10 && a.cells === 2 && a.awards === '1,2,3,4', [a.food, a.cells, a.awards]);
    }
}

/* ---------------------------------------------------------------- L: ledger, faults, clocks, scopes, detach */
const PROBE_REQ = REQ(['consumption.own', 'lifecycle', 'world.mass']);
interface Rig { C: TrophySdkGlobal; e: Env; f: ReturnType<typeof fakeAdapter>; att: TrophyAttachment; log: string[]; eat(target?: string, n?: number, hold?: boolean): Promise<void> }
async function rig(o?: { store?: MemStore; day?: (C: TrophySdkGlobal, log: string[]) => TrophyGroupedDay; prepare?: (e: Env) => void; descriptor?: Partial<TrophyAdapterDescriptor>; scope?: string }): Promise<Rig> {
    const C = core(), log: string[] = [], opt = o || {};
    const day = opt.day ? opt.day(C, log) : probeDay(C, PROBE_REQ, log);
    const e = env(date => date === day.date ? day : null, opt.store || memStore());
    if (opt.prepare) opt.prepare(e);
    const clock = { at: 1000 };
    const f = fakeAdapter(Object.assign({ adapterId: 'reference-fake', adapterVersion: '1', contractMajor: 1, supportedMinor: 0, capabilities: DEFAULT_OFFERS, unavailable: [] }, opt.descriptor || {}),
        { scope: opt.scope || 'u', mode: 'm', eligible: true, reason: '' }, clock);
    const att = await C.create(e.P).attach(f.adapter);
    await att.ready;
    let packet = 0;
    return {
        C, e, f, att, log,
        /* hold: queued only, no slice runs (as on the world-update call stack) */
        async eat(target = 'food', n = 1, hold = false) {
            for (let i = 0; i < n; i++) {
                const gen = f.gens[f.gens.length - 1] as string;
                f.publish(Object.assign({ kind: 'transaction', source: 'world', session: 's', scope: f.status.scope, server: 'srv', connection: 1, epoch: 1, packet: ++packet, stream: 'st1', life: 'l1',
                    owners: { local: 'l1', units: [], complete: false }, complete: true, spawnConfirmed: false, time: null, world: { mass: 100, count: 1 }, consumption: [{ kind: 'eat', target, mass: 1 }] }, f.header(gen)));
            }
            if (!hold) await e.flush();
        }
    };
}
const KEY = 'u|2026|06-15';
function v2Record(seq: number, slot1: TrophyJson, extra?: object): TrophyDayRecord {
    return Object.assign({ id: KEY, scope: 'u', year: 2026, date: '06-15', seq, updatedAt: 0, slots: [1, 2, 3, 4, 5].map(n => ({ slot: n, revision: 1, schema: 1, checkpoint: n === 1 ? slot1 : null, stages: n === 1 ? ['food'] : [] })) }, extra || {});
}
const award = (slot: number): TrophyAward => ({ id: KEY + '|' + slot, scope: 'u', year: 2026, date: '06-15', slot, trophies: slot, revision: 1, at: 0 });
async function monthlyCycleTests(): Promise<void> {
    const store = memStore();
    const run = (month: number, date: number, year = 2026) => rig({
        store,
        day: (C, log) => probeDay(C, PROBE_REQ, log, { date: '01-' + String(date).padStart(2, '0') }),
        prepare(e) {
            e.wall = Date.UTC(year, month - 1, date, 12);
            e.P.categoryDate = d => '01-' + d.slice(3);
        }
    });
    const first = await run(2, 15);
    await first.eat('food', 3);
    await detachAll(first.att, first.e);
    const id = 'u|2026|02-15';
    check('M1 February earns an award under its actual date; package checkpoint retains category', store.awardMap.has(id + '|1') && store.days.get(id)?.group?.checkpoint.date === '01-15');
    const resumed = await run(2, 15);
    check('M2 same-day reload restores monthly category checkpoint and does not award twice', resumed.att.diagnostics().state === 'tracking' && resumed.att.diagnostics().view?.slots[0]?.completed === true);
    await detachAll(resumed.att, resumed.e);
    const next = await run(3, 15);
    check('M3 same category next month starts fresh', next.att.diagnostics().state === 'tracking' && next.att.diagnostics().view?.slots[0]?.completed === false);
    await next.eat('food', 3);
    await detachAll(next.att, next.e);
    check('M4 monthly repetitions earn independent awards without deleting February', store.awardMap.has(id + '|1') && store.awardMap.has('u|2026|03-15|1'));
    const leap = await run(2, 29, 2028);
    await leap.eat('food', 3);
    await detachAll(leap.att, leap.e);
    check('M5 leap day runs category 29 and retains leap-date award key', store.awardMap.has('u|2028|02-29|1') && store.days.get('u|2028|02-29')?.group?.checkpoint.date === '01-29');
}
/* #238 DC-R07 (contract 1.13.0): a closing group's final write that throws is tried again (bounded) under the same
 * lease and key; still failing, the group ends saveFailed / detached with reason final, never as a clean finish */
async function finalWriteTests(): Promise<void> {
    /* the store throws the next n writes, then writes as before */
    const failNext = (s: MemStore, n: number): void => { const write = s.write; let left = n; s.write = async w => { if (left > 0) { left--; throw new Error('QuotaExceededError'); } return write(w); }; };
    const seen = (r: Rig): string[] => { const out: string[] = [], on = r.e.P.onChange; r.e.P.onChange = () => { const d = r.att.diagnostics(); out.push(d.state + ':' + d.reason); on(); }; return out; };
    /* detach: progress (no award yet) and an award pending after a failed write, the final write fails once */
    const a = await rig();
    await a.eat('food', 1);
    a.e.store.mode = 'throw';
    await a.eat('food', 2);
    a.e.store.mode = 'ok';
    const pendingA = a.e.announced.length;
    failNext(a.e.store, 1);
    const da1 = a.att.detach(), da2 = a.att.detach();
    await a.e.flush(true);
    await da1;
    const recA = a.e.store.days.get(KEY);
    check('R07a detach: a final write that fails once is tried again under the same key; the progress and the award are saved, the award is announced exactly once after its commit; detach stays one promise; a clean detached',
        da1 === da2 && pendingA === 0 && !!recA && !!recA.group && JSON.stringify(recA.group.checkpoint.data) === '{"food":3,"cells":0}' && a.e.store.awardMap.size === 1 &&
        a.e.announced.map(x => x.slot).join() === '1' && a.att.diagnostics().state === 'detached' && a.att.diagnostics().reason === '' && !a.e.tasks.some(t => !t.off),
        [recA && recA.group, [...a.e.store.awardMap.keys()], a.e.announced, a.att.diagnostics().state, a.att.diagnostics().reason]);
    /* detach: the store keeps failing */
    const b = await rig();
    b.e.store.mode = 'throw';
    await b.eat('food', 3);
    const db = b.att.detach();
    await b.e.flush(true);
    await db;
    const triesB = b.e.tasks.length;
    b.e.store.mode = 'ok';
    await b.e.flush(true);
    check('R07b detach: a final write that keeps failing ends detached with reason final (never a clean detach), nothing is written or announced, no retry stays scheduled',
        b.att.diagnostics().state === 'detached' && b.att.diagnostics().reason === 'final' && b.e.store.writes === 0 && b.e.store.awardMap.size === 0 && !b.e.announced.length &&
        b.e.tasks.length === triesB && !b.e.tasks.some(t => !t.off), [b.att.diagnostics().state, b.att.diagnostics().reason, b.e.store.writes, b.e.announced]);
    /* UTC midnight: the final write fails once, then the next date activates */
    const c = await rig({ prepare: e => { e.wall = Date.UTC(2026, 5, 15, 23, 59, 59, 900); } });
    await c.eat('food', 1);
    failNext(c.e.store, 1);
    c.e.wall = Date.UTC(2026, 5, 16, 0, 0, 0, 10);
    await c.eat('food', 2);
    await c.e.flush(true);
    const recC = c.e.store.days.get(KEY);
    check('R07c midnight: the old date\'s final write that fails once is saved on the retry; nothing after midnight counts; the next date activates',
        !!recC && !!recC.group && JSON.stringify(recC.group.checkpoint.data) === '{"food":1,"cells":0}' && c.att.diagnostics().state === 'unpublished' && c.att.diagnostics().date === '06-16',
        [recC && recC.group, c.att.diagnostics().state, c.att.diagnostics().date]);
    await detachAll(c.att, c.e);
    /* UTC midnight: the store keeps failing */
    const d = await rig({ prepare: e => { e.wall = Date.UTC(2026, 5, 15, 23, 59, 59, 900); } });
    const statesD = seen(d);
    await d.eat('food', 1);
    d.e.store.mode = 'throw';
    d.e.wall = Date.UTC(2026, 5, 16, 0, 0, 0, 10);
    await d.eat('food', 2);
    await d.e.flush(true);
    check('R07d midnight: a final write that keeps failing ends the old date saveFailed (reason final), not idle; the next date still activates (no deadlock)',
        statesD.indexOf('saveFailed:final') >= 0 && statesD.indexOf('idle:rollover') < 0 && d.att.diagnostics().state === 'unpublished' && d.att.diagnostics().date === '06-16' && d.e.store.writes === 0,
        [statesD, d.att.diagnostics().state]);
    d.e.store.mode = 'ok';
    await detachAll(d.att, d.e);
    /* a scope change: the old scope's final write fails once */
    const s = await rig();
    await s.eat('food', 2);
    failNext(s.e.store, 1);
    s.f.status = Object.assign({}, s.f.status, { scope: 'v' });
    s.f.publish(Object.assign({ kind: 'status', session: 's' }, s.f.status, s.f.header(s.f.gens[s.f.gens.length - 1] as string)));
    await s.e.flush(true);
    await s.eat('food', 1);
    await detachAll(s.att, s.e);
    const recU = s.e.store.days.get(KEY), recV = s.e.store.days.get('v|2026|06-15');
    check('R07e a scope change: the old scope\'s final write that fails once is saved on the retry under its own key; the new scope starts from zero',
        !!recU && !!recU.group && JSON.stringify(recU.group.checkpoint.data) === '{"food":2,"cells":0}' && !!recV && !!recV.group && JSON.stringify(recV.group.checkpoint.data) === '{"food":1,"cells":0}',
        [recU && recU.group, recV && recV.group]);
    /* #238 DC-R09: the closing group's final write is refused by the store (another writer saved a newer record
     * of the same key, seq 99). The refusal is the group's outcome, never the clean close that was already running:
     * conflict (write) for its own date before the next date or scope activates; detached with reason conflict
     * after detach(). The competing record and its awards are kept, nothing unsaved is announced, the conflict is
     * not tried again, the old lease is released once and no timer stays live */
    for (const path of ['detach', 'detach-throw', 'midnight', 'scope'] as const) {
        let releases = 0;
        const r = await rig({ prepare: e => {
            e.P.lease = async () => () => { releases++; };
            if (path === 'midnight') e.wall = Date.UTC(2026, 5, 15, 23, 59, 59, 900);
        } });
        const states = seen(r);
        await r.eat('food', 1);
        const foreign = v2Record(99, { food: 9 }), before = JSON.stringify(foreign);
        const compete = (): void => { r.e.store.days.set(KEY, foreign); r.e.store.awardMap.set(KEY + '|5', award(5)); };
        /* every write of the old key from here on is counted. detach-throw: the first final write throws; the other
         * writer saves between the retry's recovery read and its write, so the store's seq check refuses the retry */
        const write = r.e.store.write, tries = { n: 0 };
        if (path !== 'detach-throw') compete();
        r.e.store.write = async w => {
            if (w.key === KEY && ++tries.n === 1 && path === 'detach-throw') throw new Error('QuotaExceededError');
            if (w.key === KEY && path === 'detach-throw') compete();
            return write(w);
        };
        /* two more eats queued only (as on the world-update stack): the close drains them, so slot 1 (3 food) is earned
         * but unsaved when the final write is refused */
        await r.eat('food', 2, true);
        if (path === 'detach' || path === 'detach-throw') {
            const p = r.att.detach();
            await r.e.flush(true);
            await p;
        } else if (path === 'midnight') {
            r.e.wall = Date.UTC(2026, 5, 16, 0, 0, 0, 10);
            await r.eat('food', 2);
            await r.e.flush(true);
        } else {
            r.f.status = Object.assign({}, r.f.status, { scope: 'v' });
            r.f.publish(Object.assign({ kind: 'status', session: 's' }, r.f.status, r.f.header(r.f.gens[r.f.gens.length - 1] as string)));
            await r.e.flush(true);
            await r.eat('food', 3);
            await r.e.flush(true);
        }
        const dg = r.att.diagnostics(), conflictAt = states.indexOf('conflict:write');
        const next = path === 'midnight' ? 'unpublished:06-16' : path === 'scope' ? 'tracking:06-15' : 'detached:conflict';
        const nextAt = path === 'detach' || path === 'detach-throw' ? states.length - 1 : states.indexOf(next, conflictAt + 1);
        const recV = r.e.store.days.get('v|2026|06-15');
        const oldAnnounced = r.e.announced.filter(a => a.id.indexOf(KEY + '|') === 0).length;
        check('R09 ' + path + ': a final write refused by the store ends the group as conflict (write) for its own date, not as a clean ' +
            (path === 'midnight' ? 'rollover' : path === 'scope' ? 'scope change' : 'detach') + '; the newer record and its award are kept, nothing unsaved is announced, the conflict is not retried, one lease release, then ' + next,
            r.log.indexOf('frame:3') >= 0 && JSON.stringify(r.e.store.days.get(KEY)) === before && [...r.e.store.awardMap.keys()].filter(k => k.indexOf(KEY + '|') === 0).join() === KEY + '|5' && oldAnnounced === 0 &&
            tries.n === (path === 'detach-throw' ? 2 : 1) && releases === 1 && conflictAt >= 0 && nextAt > conflictAt && states[nextAt] === next &&
            states.indexOf('idle:rollover') < 0 && states.indexOf('idle:scope') < 0 && states.indexOf('detached:') < 0 && states.indexOf('saveFailed:final') < 0 &&
            (path === 'midnight' ? dg.state === 'unpublished' && dg.date === '06-16' : path === 'scope' ? dg.state === 'tracking' && !!recV && !!recV.group &&
                JSON.stringify(recV.group.checkpoint.data) === '{"food":3,"cells":0}' && r.e.store.awardMap.has('v|2026|06-15|1') : dg.state === 'detached' && dg.reason === 'conflict') &&
            !r.e.tasks.some(t => !t.off),
            { log: r.log, states, tries: tries.n, releases, live: r.e.tasks.filter(t => !t.off).length, recV: recV && recV.group && recV.group.checkpoint.data, state: dg.state + ':' + dg.reason, date: dg.date, announced: r.e.announced.map(a => a.id), awards: [...r.e.store.awardMap.keys()] });
        if (path === 'midnight' || path === 'scope') await detachAll(r.att, r.e);
    }
}
/* #251 DC-251-R05: an attachment's initial activation still holds (or may still take) the scope's lease while its lease
 * request, ledger open or read is pending. detach() settles only after that activation released it, and an attachment
 * never asks for a lease its own invalidated activation still holds. One page: the exclusive Web Locks model (a second
 * request for a held scope gets none) shared by its attachments; other: the scope another tab holds */
async function activationLeaseTests(): Promise<void> {
    type Step = 'lease' | 'open' | 'read';
    const C = core(), log: string[] = [], day = probeDay(C, PROBE_REQ, log);
    const page = (other = '') => {
        const e = env(date => date === day.date ? day : null);
        const locks = new Map<string, boolean>(), m = { calls: 0, refused: 0, releases: 0 };
        const gates: ((deny?: boolean) => void)[] = [];
        let defer: Step | '' = '';
        /* the next call of that step waits until the test opens it (deny: a lease request then gets none) */
        const gate = (step: Step): Promise<boolean> => {
            if (defer !== step) return Promise.resolve(false);
            defer = '';
            return new Promise<boolean>(r => { gates.push((deny = false) => r(deny)); });
        };
        const take = (scope: string, deny: boolean): (() => void) | null => {
            m.calls++;
            if (deny || other === scope || locks.get(scope)) { m.refused++; return null; }
            locks.set(scope, true);
            let once = false;
            return () => { if (once) return; once = true; m.releases++; locks.set(scope, false); };
        };
        const read = e.store.read;
        e.store.read = async k => { await gate('read'); return read(k); };
        const P: TrophyPlatform = { ...e.P, lease: async scope => take(scope, await gate('lease')), openStore: async () => { await gate('open'); return e.store; } };
        let packet = 0;
        const attach = async (scope = 'u') => {
            const states: string[] = [], f = fakeAdapter({ adapterId: 'reference-fake', adapterVersion: '1', contractMajor: 1, supportedMinor: 0, capabilities: DEFAULT_OFFERS, unavailable: [] },
                { scope, mode: 'm', eligible: true, reason: '' }, { at: 1000 });
            const box: { att: TrophyAttachment | null } = { att: null };
            const att = await C.create({ ...P, onChange() { if (box.att) { const d = box.att.diagnostics(); states.push(d.state + ':' + d.reason); } } }).attach(f.adapter);
            box.att = att;
            return {
                f, att, states,
                status(s: string) { f.status = Object.assign({}, f.status, { scope: s }); f.publish(Object.assign({ kind: 'status', session: 's' }, f.status, f.header(f.gens[f.gens.length - 1] as string))); },
                async eat(n: number) {
                    for (let i = 0; i < n; i++) f.publish(Object.assign({ kind: 'transaction', source: 'world', session: 's', scope: f.status.scope, server: 'srv', connection: 1, epoch: 1, packet: ++packet, stream: 'st1', life: 'l1',
                        owners: { local: 'l1', units: [], complete: false }, complete: true, spawnConfirmed: false, time: null, world: { mass: 100, count: 1 }, consumption: [{ kind: 'eat', target: 'food', mass: 1 }] }, f.header(f.gens[f.gens.length - 1] as string)));
                    await e.flush();
                }
            };
        };
        return { e, m, gates, locks, attach, deferNext(s: Step) { defer = s; } };
    };
    /* the initial lease request, ledger open or read pending: detach (twice), then the host's replacement attachment of
     * the same scope as soon as detach settles. The step stays pending through every timer (a stall), then completes */
    for (const step of ['lease', 'open', 'read'] as Step[]) {
        const pg = page();
        pg.e.store.awardMap.set(KEY + '|2', award(2));
        const kept = JSON.stringify(pg.e.store.awardMap.get(KEY + '|2'));
        pg.deferNext(step);
        const a1 = await pg.attach();
        await pg.e.flush();
        const pending = pg.gates.length === 1 && (step === 'lease' ? !pg.locks.get('u') : pg.locks.get('u') === true);
        let settled = false;
        let a2: Awaited<ReturnType<typeof pg.attach>> | null = null;
        const d1 = a1.att.detach(), d1b = a1.att.detach();
        void d1.then(async () => { settled = true; a2 = await pg.attach(); });
        await pg.e.flush(true);
        const early = settled;
        (pg.gates[0] as (deny?: boolean) => void)();
        await pg.e.flush(true);
        await d1;
        await pg.e.flush(true);
        const r2 = a2 as Awaited<ReturnType<typeof pg.attach>> | null;
        if (r2) { await r2.att.ready; await r2.eat(3); }
        const d1g = a1.att.diagnostics(), d2 = r2 ? r2.att.diagnostics() : null;
        check('DC-251-R05 (#251) ' + step + ' pending at detach: detach (one promise, repeated) settles only after the initial activation released the lease, never during the stall; ' +
            'the old activation publishes nothing; the replacement attaching at detach\'s settlement gets the lease (no refusal, no otherTab), slot 1 is awarded and announced once, the committed slot 2 kept',
            pending && !early && d1 === d1b && d1g.state === 'detached' && d1g.reason === '' && !d1g.view && a1.states.every(s => !/^(tracking|otherTab|storage)/.test(s)) &&
            pg.m.calls === 2 && pg.m.refused === 0 && pg.m.releases === 1 && !!d2 && d2.state === 'tracking' && r2 !== null && r2.states.indexOf('otherTab:lease') < 0 &&
            pg.e.store.awardMap.has(KEY + '|1') && JSON.stringify(pg.e.store.awardMap.get(KEY + '|2')) === kept && pg.e.announced.map(a => a.slot).join() === '1',
            { pending, early, a1: a1.states, d1: d1g.state + ':' + d1g.reason, lease: pg.m, d2: d2 && d2.state + ':' + d2.reason, announced: pg.e.announced.map(a => a.id) });
        if (r2) await detachAll(r2.att, pg.e);
    }
    /* a scope switch u -> v -> u while u's initial ledger open is pending: v and then u activate only after that activation
     * released u's lease (one activation at a time); u is never refused by its own lease (no otherTab), its food awards once */
    const sw = page();
    sw.deferNext('open');
    const s1 = await sw.attach();
    await sw.e.flush();
    s1.status('v');
    await sw.e.flush(true);
    s1.status('u');
    await sw.e.flush(true);
    const waited = sw.m.calls === 1 && !s1.att.diagnostics().view;
    (sw.gates[0] as (deny?: boolean) => void)();
    await sw.e.flush(true);
    await s1.eat(3);
    const sg = s1.att.diagnostics();
    check('DC-251-R05 (#251) a scope switch and back while the initial open is pending: nothing else activates until that activation released its lease, then the current scope tracks (never refused by its own lease, no otherTab) and its food awards once',
        waited && sg.state === 'tracking' && s1.states.every(s => !/^otherTab/.test(s)) && sw.m.refused === 0 && sw.e.store.awardMap.has(KEY + '|1') && sw.e.announced.length === 1 && !sw.locks.get('v'),
        { waited, states: s1.states, lease: sw.m, state: sg.state + ':' + sg.reason, awards: [...sw.e.store.awardMap.keys()] });
    await detachAll(s1.att, sw.e);
    /* another tab genuinely holds the scope: otherTab as before, detach settles at once; a lease request denied late (another
     * tab took it while it was pending) after detach is no notice of this page */
    const ot = page('u');
    const o1 = await ot.attach();
    await ot.e.flush();
    let otDone = false;
    void o1.att.detach().then(() => { otDone = true; });
    await ot.e.flush();
    const dl = page();
    dl.deferNext('lease');
    const l1 = await dl.attach();
    await dl.e.flush();
    let dlDone = false;
    void l1.att.detach().then(() => { dlDone = true; });
    await dl.e.flush(true);
    const dlEarly = dlDone;
    (dl.gates[0] as (deny?: boolean) => void)(true);
    await dl.e.flush(true);
    check('DC-251-R05 (#251) another tab holding the scope is still otherTab and detach then settles at once; a lease denied late, after detach, settles detach and raises no otherTab',
        o1.states.indexOf('otherTab:lease') >= 0 && otDone && !dlEarly && dlDone && l1.states.every(s => !/^otherTab/.test(s)) && l1.att.diagnostics().state === 'detached' && dl.m.refused === 1 && dl.m.releases === 0,
        { o1: o1.states, otDone, dlEarly, dlDone, l1: l1.states, lease: dl.m });
}
async function ledgerTests(): Promise<void> {
    /* API 2 record and award of the same date */
    const s1 = memStore();
    s1.days.set(KEY, v2Record(3, { food: 6 }));
    s1.awardMap.set(KEY + '|1', award(1));
    const r1 = await rig({ store: s1 });
    await r1.eat('food', 5);
    const rec1 = s1.days.get(KEY);
    check('L1 an API 2 award is never repeated; API 2 slot checkpoints are kept; the group is added', [...s1.awardMap.keys()].sort().join() === [1, 2, 3].map(n => KEY + '|' + n).join() &&
        r1.e.announced.map(a => a.slot).sort().join() === '2,3' && !!rec1 && JSON.stringify(rec1.slots[0]) === JSON.stringify(v2Record(3, { food: 6 }).slots[0]) && !!rec1.group && rec1.seq > 3 &&
        !valid(rec1.group, 'group-checkpoint.schema.json').length, [[...s1.awardMap.keys()], r1.e.announced, rec1]);
    /* migration from API 2 slot checkpoints when there is no group */
    const s2 = memStore();
    s2.days.set(KEY, v2Record(1, { food: 4 }));
    const r2 = await rig({ store: s2, day: (C, log) => probeDay(C, PROBE_REQ, log, { migrate: true }) });
    await r2.eat('food', 1);
    check('L2 migrateV2 starts from the API 2 checkpoint once (4 + 1 food: slots 1 and 2)', r2.log.join() === 'frame:5' && [...s2.awardMap.keys()].length === 2, [r2.log, [...s2.awardMap.keys()]]);
    /* a corrupt record is never overwritten */
    const s3 = memStore();
    s3.days.set(KEY, Object.assign(v2Record(2, null), { slots: [] }));
    const r3 = await rig({ store: s3 });
    await r3.eat('food', 3);
    check('L3 a corrupt record: state corrupt, nothing runs, nothing is written', r3.att.diagnostics().state === 'corrupt' && s3.writes === 0 && !r3.log.length, [r3.att.diagnostics().state, s3.writes]);
    /* a failed write: saveFailed, no award shown; the retry commits it once */
    const r4 = await rig();
    r4.e.store.mode = 'throw';
    await r4.eat('food', 3);
    const failedState = r4.att.diagnostics().state, shownWhileFailing = r4.e.announced.length;
    r4.e.store.mode = 'ok';
    await r4.e.flush(true);
    check('L4 a throwing write shows saveFailed and no award; the retry commits it once and tracking resumes', failedState === 'saveFailed' && shownWhileFailing === 0 &&
        r4.e.announced.map(a => a.slot).join() === '1' && r4.e.store.awardMap.size === 1 && r4.att.diagnostics().state === 'tracking', [failedState, r4.e.announced, r4.att.diagnostics().state]);
    /* RA-18-02: the activation's handle is permanently closed. The next open returns a distinct
     * handle for the same database. Retry runs on the existing deterministic scheduler. */
    for (const scenario of ['resume', 'open-fails-once', 'foreign', 'same-seq', 'deleted', 'awards'] as const) {
        const ledger = memStore();
        ledger.days.set(KEY, v2Record(3, null));
        let closed = false, opens = 0, staleWrites = 0, replacementWrites = 0;
        let failOpen = scenario === 'open-fails-once';
        const oldHandle: TrophyLedgerStore = {
            read: k => ledger.read(k), awards: scope => ledger.awards(scope),
            async write(w) { if (closed) { staleWrites++; throw new Error('InvalidStateError'); } return ledger.write(w); }
        };
        const newHandle: TrophyLedgerStore = {
            /* a host may reconstruct a record with another property order */
            async read(k) {
                const read = await ledger.read(k), r = read.record;
                return { record: r ? Object.assign({}, ...Object.keys(r).reverse().map(key => ({ [key]: r[key as keyof TrophyDayRecord] }))) as TrophyDayRecord : null, awarded: read.awarded };
            },
            awards: scope => ledger.awards(scope),
            async write(w) { replacementWrites++; return ledger.write(w); }
        };
        const r = await rig({ store: ledger, prepare: e => {
            e.P.openStore = async () => {
                opens++;
                if (!closed) return oldHandle;
                if (failOpen) { failOpen = false; throw new Error('temporarily blocked'); }
                return newHandle;
            };
        } });
        closed = true;
        await r.eat('food', 3);
        const failed = r.att.diagnostics().state === 'saveFailed' && r.e.announced.length === 0 && ledger.writes === 0;
        if (scenario === 'foreign') ledger.days.set(KEY, v2Record(4, { food: 1 }));
        if (scenario === 'same-seq') ledger.days.set(KEY, v2Record(3, { food: 1 }));
        if (scenario === 'deleted') ledger.days.delete(KEY);
        if (scenario === 'awards') ledger.awardMap.set(KEY + '|2', award(2));
        const before = JSON.stringify(ledger.days.get(KEY) || null), beforeAwards = [...ledger.awardMap.keys()].join();
        await r.e.flush(true);
        const recovered = scenario === 'resume' || scenario === 'open-fails-once', saved = ledger.days.get(KEY);
        check('#146 RA-18-02: active closed ledger recovery ' + scenario,
            failed && staleWrites === 1 && opens === (scenario === 'open-fails-once' ? 3 : 2) && (recovered ?
                replacementWrites === 1 && ledger.writes === 1 && saved?.seq === 4 && JSON.stringify(saved.group?.checkpoint.data) === '{"food":3,"cells":0}' &&
                r.e.announced.map(a => a.slot).join() === '1' && ledger.awardMap.size === 1 && r.att.diagnostics().state === 'tracking' :
                replacementWrites === 0 && ledger.writes === 0 && JSON.stringify(saved || null) === before && [...ledger.awardMap.keys()].join() === beforeAwards &&
                r.e.announced.length === 0 && r.att.diagnostics().state === 'conflict'),
            { opens, staleWrites, replacementWrites, state: r.att.diagnostics().state, saved, announced: r.e.announced });
        await detachAll(r.att, r.e);
    }
    /* another writer: conflict, nothing overwritten */
    const r5 = await rig();
    await r5.eat('food', 1);
    await detachAll(r5.att, r5.e);
    const r5b = await rig({ store: r5.e.store });
    const foreign = Object.assign(structuredClone(r5.e.store.days.get(KEY) as TrophyDayRecord), { seq: 99 });
    r5.e.store.days.set(KEY, foreign);
    await r5b.eat('food', 3);
    check('L5 a record changed by another writer: conflict, the newer record is kept, no award', r5b.att.diagnostics().state === 'conflict' && (r5.e.store.days.get(KEY) as TrophyDayRecord).seq === 99 &&
        r5.e.store.awardMap.size === 0, [r5b.att.diagnostics().state, r5.e.store.awardMap.size]);
    /* machine faults: restart from the newest valid checkpoint, then faulted */
    const r6 = await rig({ day: (C, log) => probeDay(C, PROBE_REQ, log, { bomb: true }) });
    await r6.eat('food', 3);
    await r6.eat('virus', 1);
    await r6.eat('food', 1);
    const afterOne = { faults: r6.att.diagnostics().counters.faults, state: r6.att.diagnostics().state, log: r6.log.slice(-1)[0] };
    await r6.eat('virus', 3);
    const s6 = r6.att.diagnostics();
    check('L6 a throwing machine restarts from its last checkpoint (no partial state), and after restartsMax faults the day is faulted; the award stays once',
        afterOne.faults === 1 && afterOne.state === 'tracking' && afterOne.log === 'frame:4' && s6.state === 'faulted' && s6.counters.faults === 4 && r6.e.store.awardMap.size === 1, [afterOne, s6.state, s6.counters]);
    /* UTC midnight */
    const r7 = await rig({ prepare: e => { e.wall = Date.UTC(2026, 5, 15, 23, 59, 59, 900); } });
    await r7.eat('food', 3);
    r7.e.wall = Date.UTC(2026, 5, 16, 0, 0, 0, 10);
    await r7.eat('food', 2);
    const rec7 = r7.e.store.days.get(KEY);
    check('L7 midnight ends the day (saved), nothing after it counts, the next date activates (unpublished here)', r7.att.diagnostics().state === 'unpublished' && r7.att.diagnostics().date === '06-16' &&
        !!rec7 && !!rec7.group && JSON.stringify(rec7.group.checkpoint.data) === '{"food":3,"cells":0}' && r7.e.store.awardMap.size === 1, [r7.att.diagnostics().state, rec7 && rec7.group]);
    /* scope change */
    const r8 = await rig();
    await r8.eat('food', 2);
    r8.f.status = Object.assign({}, r8.f.status, { scope: 'v' });
    r8.f.publish(Object.assign({ kind: 'status', session: 's' }, r8.f.status, r8.f.header(r8.f.gens[r8.f.gens.length - 1] as string)));
    await r8.e.flush();
    await r8.eat('food', 1);
    const stateV = r8.att.diagnostics().state;
    await detachAll(r8.att, r8.e);
    const recU = r8.e.store.days.get(KEY), recV = r8.e.store.days.get('v|2026|06-15');
    check('L8 a scope change saves the old scope and starts the new one from zero; scopes never merge', !!recU && !!recU.group && JSON.stringify(recU.group.checkpoint.data) === '{"food":2,"cells":0}' &&
        !!recV && !!recV.group && JSON.stringify(recV.group.checkpoint.data) === '{"food":1,"cells":0}' && stateV === 'tracking' && r8.log.slice(-1)[0] === 'frame:1', [recU && recU.group, recV && recV.group, r8.log, stateV]);
    /* detach */
    const r9 = await rig();
    await r9.eat('food', 1);
    const d1 = r9.att.detach(), d2 = r9.att.detach();
    await r9.e.flush();
    await d1;
    await r9.eat('food', 1);
    check('L9 detach is idempotent (same promise), saves, and every later message is late', d1 === d2 && r9.att.diagnostics().state === 'detached' && r9.att.diagnostics().counters.late === 1 &&
        !!(r9.e.store.days.get(KEY) || { group: null }).group, [r9.att.diagnostics().state, r9.att.diagnostics().counters]);
    await finalWriteTests();
    await activationLeaseTests();
    /* a stored checkpoint the day refuses: faulted, record untouched */
    const s10 = memStore();
    s10.days.set(KEY, v2Record(2, null, { group: { api: 3, revision: 1, schema: 2, checkpoint: { version: 1, date: '06-15', revision: 1, schema: 2, data: { food: 1, cells: 0 } } } }));
    const r10 = await rig({ store: s10 });
    await r10.eat('food', 3);
    check('L10 a stored checkpoint the day cannot restore: faulted (restore), the record is kept', r10.att.diagnostics().state === 'faulted' && r10.att.diagnostics().reason === 'restore' && s10.writes === 0, r10.att.diagnostics());
    /* #223 (sdk-migrate): a revision published while its date is live. The stored group checkpoint of an older
     * revision of the same date reaches the new revision (hooks.migrate, or the initial state on purpose); the
     * awards and completed stages stay; a newer revision's checkpoint is refused and the record kept */
    const olderStore = (revision: number, food: number): MemStore => {
        const s = memStore();
        s.days.set(KEY, v2Record(2, null, { group: { api: 3, revision, schema: 1, checkpoint: { version: 1, date: '06-15', revision, schema: 1, data: { food, cells: 0 } } } }));
        s.awardMap.set(KEY + '|1', award(1));
        return s;
    };
    const carry = (from: Readonly<{ revision: number; schema: number; data: TrophyJson }>): Probe | undefined =>
        from.revision === 1 ? { food: (from.data as unknown as Probe).food, cells: 0 } : undefined;
    const s13 = olderStore(1, 4), r13a = await rig({ store: s13, day: (C, log) => probeDay(C, PROBE_REQ, log, { revision: 2 }) });
    const st13 = r13a.att.diagnostics().state, kept13 = r13a.att.diagnostics().view?.slots[0]?.completed === true;
    await r13a.eat('food', 5);
    await detachAll(r13a.att, r13a.e);
    const rec13 = s13.days.get(KEY);
    check('L10a an older revision\'s checkpoint without a migration: the day stays tracking, its progress starts from the initial state, the slot 1 award and stage stay (never awarded again), the next save writes revision 2',
        st13 === 'tracking' && kept13 && r13a.log[0] === 'frame:1' && r13a.log.slice(-1)[0] === 'frame:5' && [...s13.awardMap.keys()].sort().join() === [1, 2, 3].map(n => KEY + '|' + n).join() &&
        (s13.awardMap.get(KEY + '|1') as TrophyAward).revision === 1 && (s13.awardMap.get(KEY + '|2') as TrophyAward).revision === 2 &&
        !!rec13 && !!rec13.group && rec13.group.revision === 2 && rec13.group.checkpoint.revision === 2 && JSON.stringify(rec13.group.checkpoint.data) === '{"food":5,"cells":0}' &&
        (rec13.slots[0] as TrophyStoredSlot).stages.indexOf('food') >= 0, [st13, kept13, r13a.log, [...s13.awardMap.keys()], rec13 && rec13.group]);
    const s14 = olderStore(1, 4), r14a = await rig({ store: s14, day: (C, log) => probeDay(C, PROBE_REQ, log, { revision: 2, carry }) });
    await r14a.eat('food', 1);
    await detachAll(r14a.att, r14a.e);
    const s14b = olderStore(1, 4), r14b = await rig({ store: s14b, day: (C, log) => probeDay(C, PROBE_REQ, log, { revision: 2, carry, bomb: true }) });
    await r14b.eat('virus', 1);
    await r14b.eat('food', 1);
    check('L10b an older revision\'s checkpoint with hooks.migrate: progress carries (4 + 1 food: slot 2 awarded, slot 1 not again); a fault before the first save restarts from the migrated state, not from zero',
        r14a.att.diagnostics().state === 'detached' && r14a.log.join() === 'frame:5' && [...s14.awardMap.keys()].sort().join() === KEY + '|1,' + KEY + '|2' &&
        r14b.att.diagnostics().counters.faults === 1 && r14b.log.slice(-1)[0] === 'frame:5', [r14a.log, [...s14.awardMap.keys()], r14b.log, r14b.att.diagnostics().counters]);
    const s15 = olderStore(3, 4), before15 = JSON.stringify(s15.days.get(KEY)), r15a = await rig({ store: s15, day: (C, log) => probeDay(C, PROBE_REQ, log, { revision: 2, carry }) });
    await r15a.eat('food', 3);
    check('L10c a newer revision\'s checkpoint (a withdrawn revision): faulted (restore), nothing runs or is written, the record and award are kept',
        r15a.att.diagnostics().state === 'faulted' && r15a.att.diagnostics().reason === 'restore' && !r15a.log.length && s15.writes === 0 && JSON.stringify(s15.days.get(KEY)) === before15 && s15.awardMap.size === 1,
        [r15a.att.diagnostics(), r15a.log, s15.writes]);
    /* the reference dispatcher and defineGroupedDay directly */
    const C16 = core(), m1 = probeDay(C16, PROBE_REQ, []), m2 = probeDay(C16, PROBE_REQ, [], { revision: 2, carry }), m2fresh = probeDay(C16, PROBE_REQ, [], { revision: 2 });
    const off16 = PROBE_REQ.map(r => ({ id: r.id, revision: 1 }));
    const cp1: TrophyGroupCheckpoint = { version: 1, date: '06-15', revision: 1, schema: 1, data: { food: 4, cells: 0 } };
    const refused16 = (day: TrophyGroupedDay, cp: TrophyGroupCheckpoint): string => { try { C16.dispatcher(day, off16, cp); return 'accepted'; } catch (e) { return String((e as Error).message); } };
    const up = C16.dispatcher(m2, off16, cp1).checkpoint(), fresh = C16.dispatcher(m2fresh, off16, cp1).checkpoint();
    const bad16 = [
        refused16(m1, up), refused16(m2, Object.assign({}, cp1, { date: '06-16' })), refused16(m2, Object.assign({}, cp1, { revision: 0 })), refused16(m2, Object.assign({}, cp1, { revision: 2, schema: 2 })),
        refused16(m2, Object.assign({}, cp1, { version: 2 })), refused16(m2, Object.assign({}, cp1, { data: { food: 'x' } })), refused16(m2, Object.assign({}, cp1, { schema: 1.5 }))
    ];
    check('L10d defineGroupedDay: revision 1 into 2 migrates (or starts fresh without migrate) and checkpoints as revision 2; revision 2 into 1, another date, version, schema of the same revision, a malformed revision or schema, or a migrated value restore refuses: Incompatible checkpoint / a restore error',
        up.revision === 2 && JSON.stringify(up.data) === '{"food":4,"cells":0}' && fresh.revision === 2 && JSON.stringify(fresh.data) === '{"food":0,"cells":0}' &&
        bad16.slice(0, 5).concat(bad16.slice(6)).every(x => x === 'Incompatible checkpoint') && bad16[5] === 'Invalid probe checkpoint', [up, fresh, bad16]);
    /* the issue's reproduction: the January 14 packages (r1 published, r2 its reachability revision) */
    const C17 = core(), pkg = (rv: number) => C17.loadDay('01-14', rv, async () => { new Function('DailyTrophies', read('LMexpress/challenges/days/01-14/r' + rv + '/day.js'))(C17); });
    const j1 = await pkg(1), j2 = await pkg(2), off = (d: TrophyGroupedDay) => d.requiredCapabilities.map(c => ({ id: c.id, revision: c.minimumRevision }));
    let r17 = '', back17 = '';
    try { const cp = C17.dispatcher(j2, off(j2), j1.create(null).checkpoint()).checkpoint(); r17 = cp.date + '/r' + cp.revision; } catch (e) { r17 = String((e as Error).message); }
    try { C17.dispatcher(j1, off(j1), j2.create(null).checkpoint()); back17 = 'accepted'; } catch (e) { back17 = String((e as Error).message); }
    check('L10e January 14: the r1 checkpoint reaches the r2 day (no "Incompatible checkpoint"; it checkpoints as r2); the r2 checkpoint is refused by r1', r17 === '01-14/r2' && back17 === 'Incompatible checkpoint', [r17, back17]);
    /* #238 DC-C05, contract 1.12.0: hooks.attempt rows of the running attempt follow the durable rows, are never done
     * (never a completed stage), never stored, an invalid atRow is left out, a throw shows none, the rows stay within
     * limits.objectivesPerSlot, and none of it faults the machine or changes a mask */
    const atRow = (id: string, current: number, done = false, unit = 'count'): TrophyObjective => ({ id, label: 'Current ' + id, current, target: 4, done, unit });
    const attemptOf = (streak: number, s: TrophySlot): readonly TrophyObjective[] => {
        if (s === 1) return [atRow('run', streak, streak >= 4)];
        if (s === 2) throw new Error('display bug');
        if (s === 3) return [atRow('Bad Id', 1), atRow('food', 1), { ...atRow('nan', 1), current: NaN }, atRow('ok', streak), ...Array.from({ length: 12 }, (_, i) => atRow('extra' + i, i))];
        if (s === 4) return 'rows' as unknown as readonly TrophyObjective[];
        return [];
    };
    const rA = await rig({ day: (C, log) => probeDay(C, PROBE_REQ, log, { attempt: attemptOf }) });
    await rA.eat('food', 2);
    const vA = rA.att.diagnostics().view, atS1 = vA ? (vA.slots[0] as TrophySlotView).progress.map(r => r.id + '=' + r.current + (r.done ? '!' : '')).join() : '';
    const atS2 = vA ? (vA.slots[1] as TrophySlotView).progress.map(r => r.id).join() : '', atS3 = vA ? (vA.slots[2] as TrophySlotView).progress.map(r => r.id) : [];
    const atS4 = vA ? (vA.slots[3] as TrophySlotView).progress.map(r => r.id).join() : '';
    await rA.eat('food', 3);
    const vB = rA.att.diagnostics().view, runB = vB ? (vB.slots[0] as TrophySlotView).progress.filter(r => r.id === 'run').map(r => r.current + (r.done ? '!' : '')).join() : '';
    await detachAll(rA.att, rA.e);
    const recA = rA.e.store.days.get(KEY), stagesA = recA ? recA.slots.map(s => s.stages.join('+')).join('|') : '';
    check('AT1 contract 1.12.0 attempt rows: shown after the durable rows (slot 1 food 2 done, run 2); a throw shows none (slot 2); invalid, duplicate and surplus rows are left out within 8 rows (slot 3); a non-array shows none (slot 4); a row the day calls done is shown not done and never becomes a completed stage; no fault; the checkpoint holds only the durable progress',
        atS1 === 'food=2!,run=2' && atS2 === 'food' && atS3.length === 8 && atS3[0] === 'food' && atS3[1] === 'ok' && atS3.indexOf('Bad Id') < 0 && atS3.indexOf('nan') < 0 && atS4 === 'food' && runB === '5' &&
        !!recA && !!recA.group && JSON.stringify(recA.group.checkpoint.data) === '{"food":5,"cells":0}' && stagesA.indexOf('run') < 0 && stagesA.indexOf('extra') < 0 && stagesA.indexOf('food') >= 0 &&
        rA.att.diagnostics().counters.faults === 0, [atS1, atS2, atS3, atS4, runB, stagesA, recA && recA.group, rA.att.diagnostics().counters]);
    const r11 = await rig({ prepare: e => { e.lease = 'held'; } }), r12 = await rig({ prepare: e => { e.storeFails = true; } });
    check('L11 another tab holds the lease: otherTab; the ledger cannot open: storage (nothing runs)', r11.att.diagnostics().state === 'otherTab' && r12.att.diagnostics().state === 'storage', [r11.att.diagnostics().state, r12.att.diagnostics().state]);
    const r13 = await rig({ descriptor: { contractMajor: 2 } });
    check('L12 another contract major: incompatible; attach still resolves', r13.att.diagnostics().state === 'incompatible', r13.att.diagnostics().state);
    let threw = '';
    try { r13.C.registerDay(probeDay(r13.C, PROBE_REQ, [])); } catch (e) { threw = String(e); }
    check('L13 registerDay outside loadDay throws', /Unexpected day registration/.test(threw), threw);
    /* the queue and the record bounds: a full queue never grows */
    check('L14 the limits are the documented ones', JSON.stringify(r13.C.limits) === JSON.stringify({ budgetMs: 4, queueMax: 1024, ownCellsMax: 16, combatMax: 4096, splitMax: 4096, cooperativeMax: 256,
        consumptionMax: 256, ownersMax: 64, deltasMax: 512, eatsMax: 256, inputsMax: 32, groupCheckpointChars: 20480, stagesPerSlot: 64, objectivesPerSlot: 8, callMs: 50, costMs: 250, restartsMax: 3, saveEveryMs: 5000 }), r13.C.limits);
}

/* ---------------------------------------------------------------- R: ending a group never runs on the caller's stack (LM-R01) */
async function drainTests(): Promise<void> {
    const N = 600;
    /* one order log: each slice that runs ('task'), each delivery (the probe day's log), each ledger write, the lease release */
    const order: string[] = [], messages: TrophyDayMessage[] = [];
    const instrument = (e: Env): void => {
        const schedule = e.P.schedule, write = e.store.write;
        Object.assign(e.P, {
            schedule: (fn: () => void, ms: number) => schedule(() => { order.push('task'); fn(); }, ms),
            lease: async () => () => { order.push('release'); }
        });
        Object.assign(e.store, { write: (w: TrophyLedgerWrite) => { order.push('write'); return write(w); } });
    };
    const rest = (o: readonly string[]): string[] => o.filter(x => x !== 'task');
    const frames = (n: number, food = 0): string[] => Array.from({ length: n }, () => 'frame:' + food);
    /* detach (live-game commit -> deactivate -> stop) with a full queue, then a second detach during the drain */
    const r1 = await rig({ prepare: instrument, day: C => probeDay(C, PROBE_REQ, order, { messages }) });
    await r1.eat('ejected', N, true);
    order.length = 0;
    const d1 = r1.att.detach();
    const sync1 = { delivered: r1.att.diagnostics().counters.delivered, order: order.slice() };
    const d2 = r1.att.detach();
    await r1.e.flush();
    await d1;
    check('R1 detach returns before any queued delivery, save or release (nothing on the caller\'s stack); a second detach is the same promise',
        sync1.delivered === 0 && !sync1.order.length && d1 === d2, sync1);
    check('R2 the pump then delivers every queued message in order, then exactly one save, then the lease is released',
        order[0] === 'task' && JSON.stringify(rest(order)) === JSON.stringify(frames(N).concat(['write', 'release'])) && messages.length === N &&
        messages.every((m, i) => i === 0 || (m.seq > (messages[i - 1] as TrophyDayMessage).seq && m.at > (messages[i - 1] as TrophyDayMessage).at)) &&
        r1.att.diagnostics().state === 'detached', [order.slice(0, 3), rest(order).slice(N - 1), messages.length, r1.att.diagnostics().state]);
    /* the first transaction at UTC midnight ends the group from inside the commit (onTransaction -> finish) */
    const r2 = await rig({ prepare: e => { instrument(e); e.wall = Date.UTC(2026, 5, 15, 23, 59, 59, 900); }, day: C => probeDay(C, PROBE_REQ, order) });
    await r2.eat('ejected', N, true);
    r2.e.wall = Date.UTC(2026, 5, 16, 0, 0, 0, 10);
    order.length = 0;
    await r2.eat('ejected', 1, true);
    const sync2 = { delivered: r2.att.diagnostics().counters.delivered, order: order.slice() };
    await r2.e.flush();
    check('R3 midnight inside a commit: nothing is delivered or saved on its stack; the slices deliver the queue and the boundary, then one save, then the release, then the next date',
        sync2.delivered === 0 && !sync2.order.length && JSON.stringify(rest(order)) === JSON.stringify(frames(N).concat(['boundary:ineligible', 'write', 'release'])) &&
        r2.att.diagnostics().state === 'unpublished' && r2.att.diagnostics().date === '06-16', [sync2, rest(order).slice(N - 1), r2.att.diagnostics().state]);
    /* an account change: the new scope attaches while the old one still drains */
    const r3 = await rig();
    await r3.eat('food', 3, true);
    const d3 = r3.att.detach();
    const r4 = await rig({ store: r3.e.store, scope: 'v' });
    const during = r3.att.diagnostics().counters.delivered;
    await r4.eat('food', 1);
    await r3.e.flush();
    await d3;
    const d4 = r4.att.detach();
    await r4.e.flush();
    await d4;
    const s = r3.e.store, recU = s.days.get(KEY), recV = s.days.get('v|2026|06-15');
    check('R4 a re-attach during the drain gets none of the old group: each scope saves its own deliveries, the old award stays with the old scope',
        during === 0 && r3.log.join() === 'frame:1,frame:2,frame:3' && r4.log.join() === 'frame:1' && !!recU && !!recU.group && JSON.stringify(recU.group.checkpoint.data) === '{"food":3,"cells":0}' &&
        !!recV && !!recV.group && JSON.stringify(recV.group.checkpoint.data) === '{"food":1,"cells":0}' && [...s.awardMap.keys()].join() === KEY + '|1' &&
        r3.att.diagnostics().state === 'detached' && r4.att.diagnostics().state === 'detached', [during, r3.log, r4.log, recU && recU.group, recV && recV.group, [...s.awardMap.keys()]]);
}

/* ---------------------------------------------------------------- W: owners.complete under ownership (#143) */
/* capabilities.md: `ownership` promises owners.complete on every transaction. A day requiring it,
 * directly or through a capability requiring it, gets no continuity from a transaction whose owners
 * are not complete (an omitted Multibox unit could pass for an independent player); a day that does
 * not require it is unaffected. The probe day: food 3 = slot 1, food 5 = slot 2, a streak of 4 = slot 3. */
async function ownersTests(): Promise<void> {
    const OWN_OFFERS = offers(['lifecycle', 'world.mass', 'consumption.own', 'rank.listed', 'source.agario.live', 'ownership', 'party.ownership']);
    async function run(requires: readonly string[], owners: readonly boolean[]) {
        const messages: TrophyDayMessage[] = [];
        const r = await rig({ day: (C, log) => probeDay(C, REQ(requires), log, { messages }), descriptor: { capabilities: OWN_OFFERS } });
        let packet = 0;
        for (const complete of owners) {
            const gen = r.f.gens[r.f.gens.length - 1] as string;
            r.f.publish(Object.assign({ kind: 'transaction', source: 'world', session: 's', scope: r.f.status.scope, server: 'srv', connection: 1, epoch: 1, packet: ++packet, stream: 'st1', life: 'l1',
                owners: { local: 'l1', units: ['u1'], complete }, complete: true, spawnConfirmed: false, time: null, world: { mass: 100, count: 1 }, consumption: [{ kind: 'eat', target: 'food', mass: 1 }] }, r.f.header(gen)));
        }
        await r.e.flush();
        const d = r.att.diagnostics();
        return {
            state: d.state, log: r.log.join(), awards: [...r.e.store.awardMap.values()].map(a => a.slot).sort().join(),
            continuity: messages.map(m => m.kind === 'frame' ? String(m.continuity) : m.kind).join(), malformed: d.counters.malformed, gaps: d.counters.gaps
        };
    }
    const T = true, F = false;
    const OWN = ['consumption.own', 'lifecycle', 'ownership', 'world.mass'], PARTY = ['consumption.own', 'lifecycle', 'party.ownership', 'world.mass'];
    const none = await run(OWN, [F, F, F, F, F, F]), viaParty = await run(PARTY, [F, F, F, F, F, F]);
    check('W1 a day requiring ownership (directly, or through party.ownership) gets no continuity from transactions whose owners are not complete: no progress, no award',
        [none, viaParty].every(x => x.state === 'tracking' && x.log === 'frame:0,frame:0,frame:0,frame:0,frame:0,frame:0' && x.awards === '' && x.continuity === 'false,false,false,false,false,false'),
        [none, viaParty]);
    const mid = await run(OWN, [T, T, T, F, T, T]);
    check('W2 one transaction with incomplete owners breaks the streak like an incomplete transaction: food 5 (slots 1 and 2), no streak of 4 (no slot 3); nothing malformed',
        mid.log === 'frame:1,frame:2,frame:3,frame:3,frame:4,frame:5' && mid.awards === '1,2' && mid.continuity === 'true,true,true,false,true,true' && mid.malformed === 0 && mid.gaps === 0, mid);
    const full = await run(OWN, [T, T, T, T, T, T]), free = await run(['consumption.own', 'lifecycle', 'world.mass'], [F, F, F, F, F, F]);
    check('W3 complete owners under ownership, and any owners on a day without it, are continuous as before: food 6, slots 1, 2 and 3',
        [full, free].every(x => x.log === 'frame:1,frame:2,frame:3,frame:4,frame:5,frame:6' && x.awards === '1,2,3' && x.continuity === 'true,true,true,true,true,true' && x.malformed === 0), [full, free]);
}

/* ---------------------------------------------------------------- K: the January 1-3 candidates */
const JAN: readonly (readonly string[])[] = [
    ['combat.accounting', 'combat.eats', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells'],
    ['combat.eats', 'interference', 'lifecycle', 'ownership', 'source.agario.live', 'split.confirmed', 'virus.remote', 'world.mass'],
    ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'ownership', 'source.agario.live', 'split.confirmed', 'world.cells']
];
/* what Legend Mod cannot prove for each day (January 1 and 2: nothing) */
const JAN_MISSING_ON_LM: readonly string[] = ['', '', ''];
/* the requirements plus every capability they imply (an offer counts only with its own requirements) */
function withImplied(ids: readonly string[]): string[] {
    const registry = (json(SDK + 'spec/capabilities.json') as { capabilities: { id: string; requires: string[] }[] }).capabilities;
    const all = new Set(ids);
    for (let grew = true; grew;) {
        grew = false;
        for (const c of registry) if (all.has(c.id)) for (const r of c.requires) if (!all.has(r)) { all.add(r); grew = true; }
    }
    return [...all].sort();
}
async function candidateTests(): Promise<void> {
    const C = core(), A = lmAdapter(), days: TrophyGroupedDay[] = [];
    for (let i = 0; i < 3; i++) days.push(await loadCandidate(C, i));
    const again = await loadCandidate(C, 0);
    check('K1 the January 1-3 candidates register as grouped days (API 3, revision 1) with their sorted requirements, once',
        days.every((d, i) => d.apiVersion === 3 && d.date === '01-0' + (i + 1) && d.revision === 1 && d.requiredCapabilities.map(c => c.id + '@' + c.minimumRevision).join() === (JAN[i] as string[]).map(id => id + '@' + (i === 0 && id === 'rank.fresh' ? 2 : 1)).join()) && again === days[0],
        days.map(d => d.requiredCapabilities.map(c => c.id)));
    const gaps = days.map(d => C.negotiate(d.requiredCapabilities, A.descriptor, A.mode));
    check('K2 on Legend Mod all three candidates negotiate; January 3 remains unpublished',
        gaps.every((g, i) => g.ok === !JAN_MISSING_ON_LM[i] && g.missing.map(m => m.id).sort().join() === JAN_MISSING_ON_LM[i] && g.missing.every(m => m.reason === 'declared' && m.detail.length > 10)), gaps.map(g => g.missing.map(m => m.id + ':' + m.reason)));
    /* the published days (manifest.json): the whole January calendar (#223, owner approval 2026-12-12), one
     * revision per category: revision 2 for January 11 and 12 (January 12 revision 1 must never be published:
     * it would negotiate observe.input@2 with another meaning) (later revisions: the #223 per-slot reachability and settled-stall
     * reviews, the earlier revisions stay as published), revision 1 for every other day; the January 1
     * and 2 descriptions are API 3 and declare the capabilities their packages require */
    const manifest = json('LMexpress/challenges/manifest.json') as { schemaVersion: number; days: { date: string; revision: number }[] };
    const descs = [0, 1].map(i => json('LMexpress/challenges/days/01-0' + (i + 1) + '/r1/description.json') as { date: string; revision: number; apiVersion: number; capabilities: string[]; trials: { slot: number }[] });
    const calendar = Array.from({ length: 31 }, (_, i) => '01-' + String(i + 1).padStart(2, '0'));
    check('K4 the 31 January categories are published once each in date order (revision 2 for January 11 and 12 and the categories revised by the #223 reachability review, one more for every category but 3, 4 and 29 since #238 (attempt rows), never January 12 revision 1, revision 1 otherwise); January 1 and 2 are API 3 descriptions listing their requirements, five trials',
        manifest.schemaVersion === 1 && manifest.days.map(d => d.date + '/r' + d.revision).join() === calendar.map(d => d + '/r' + ((['01-03', '01-04', '01-29'].indexOf(d) < 0 ? 1 : 0) + (['01-04', '01-13', '01-15', '01-22', '01-23'].indexOf(d) >= 0 ? 1 : 0) + (d === '01-23' ? 1 : 0) + (['01-07', '01-08', '01-10', '01-11', '01-14'].indexOf(d) >= 0 ? 4 : ['01-12', '01-15', '01-17', '01-24', '01-25', '01-28', '01-30', '01-31'].indexOf(d) >= 0 ? 3 : ['01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07', '01-08', '01-09', '01-10', '01-11', '01-12', '01-13', '01-14', '01-15', '01-16', '01-17', '01-19', '01-20', '01-21', '01-22', '01-23', '01-24', '01-25', '01-28', '01-30', '01-31'].indexOf(d) >= 0 ? 2 : 1))).join() &&
        descs.every((d, i) => d.date === '01-0' + (i + 1) && d.revision === 1 && d.apiVersion === 3 && d.trials.length === 5 &&
            [...d.capabilities].sort().join() === (days[i] as TrophyGroupedDay).requiredCapabilities.map(c => c.id).sort().join()) &&
        !manifest.days.some(d => d.date === '01-12' && d.revision === 1) &&
        manifest.days.every(d => fs.existsSync(path.join(root, 'LMexpress/challenges/days', d.date, 'r' + d.revision, 'day.js'))), [manifest, descs.map(d => d.capabilities)]);
    /* PRO GAMING (#223): retargeted from 01-06 to category 01-22, an unpublished candidate (folder candidates/01-06-r1);
     * category 01-22 publishes its own package (days/01-22/r1, The Art of Precision, D2), never the candidate */
    const pro = await C.loadDay('01-22',1,async()=>{new Function('DailyTrophies',read('LMexpress/challenges/sdk/candidates/01-06-r1/day.js'))(C);});
    const proDesc = json('LMexpress/challenges/sdk/candidates/01-06-r1/description.json') as {date:string;revision:number;apiVersion:number;capabilities:string[];trials:{slot:number;trophies:number}[]};
    const day22 = json('LMexpress/challenges/days/01-22/r1/description.json') as {title:string};
    check('K4b the PRO GAMING candidate (01-22) negotiates and matches its description; category 01-22 publishes its own package, not the candidate', C.negotiate(pro.requiredCapabilities,A.descriptor,A.mode).ok && manifest.days.some(d => d.date === '01-22' && d.revision >= 1) && day22.title !== (proDesc as unknown as {title:string}).title && proDesc.date === '01-22' && proDesc.revision === 1 && proDesc.apiVersion === 3 && proDesc.capabilities.join() === pro.requiredCapabilities.map(x=>x.id).join() && proDesc.trials.length === 5 && proDesc.trials.every((t,i)=>t.slot===i+1&&t.trophies===i+1), proDesc);
    /* every published day's progress rows pass the runtime's row rule (trophy-core.ts progressRows: id lower case,
     * digits, - and _, at most 32; a label of at most 80; a unit of at most 16; at most 8 rows a slot): a row that
     * does not faults the day at its first save (#223 certification: Day 20's patrolA ids; B2-5: Day 8's captureMass) */
    const rowBad: string[] = [];
    for (const d of manifest.days) {
        const C2 = core(), file = 'LMexpress/challenges/days/' + d.date + '/r' + d.revision + '/day.js';
        const g = await C2.loadDay(d.date, d.revision, async () => { new Function('DailyTrophies', read(file))(C2); });
        const m = g.create(null);
        for (const slot of [1, 2, 3, 4, 5] as const) {
            const rows = m.progress(slot);
            if (rows.length < 1 || rows.length > 8) rowBad.push(d.date + '/' + slot + ' rows ' + rows.length);
            for (const o of rows) if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(o.id) || !o.label.trim() || o.label.length > 80 || o.unit.length > 16) rowBad.push(d.date + '/' + slot + ' ' + o.id);
        }
    }
    check('K4c every published day (31) gives progress rows the runtime accepts in all five slots (ids, labels, units, row count)', rowBad.length === 0 && manifest.days.length === 31, rowBad);
    /* #238 DC-V02: the negative contract of every published day (31, 155 trials) from its actual day.js: the initial
     * checkpoint round-trips; a frame with only a header (no evidence) credits nothing (mask 0, checkpoint unchanged) or
     * faults; an ineligible or discontinuous frame credits nothing; a reversed clock faults; a checkpoint of another date, a
     * newer revision, another envelope version or with an extra key is refused; the previous published revision's checkpoint
     * is accepted (migrated or started fresh, never disabled) and the current one is refused by that previous revision */
    const negBad: string[] = [];
    for (const d of manifest.days) {
        const C2 = core(), load = (rv: number): Promise<TrophyGroupedDay> => C2.loadDay(d.date, rv, async () => { new Function('DailyTrophies', read('LMexpress/challenges/days/' + d.date + '/r' + rv + '/day.js'))(C2); });
        const g = await load(d.revision), tag = d.date + '/r' + d.revision + ' ';
        const cp0 = g.create(null).checkpoint();
        if (JSON.stringify(g.create(cp0).checkpoint()) !== JSON.stringify(cp0)) negBad.push(tag + 'round trip');
        const hdr = (seq: number, at: number, more: object): TrophyDayMessage => Object.assign({ kind: 'frame', version: 1, stream: 'st', life: 'L1', localLife: 'L1', ownedLives: ['L1'], seq, at, eligible: true, continuity: true, spawnConfirmed: true }, more) as unknown as TrophyDayMessage;
        for (const [name, more] of [['bare', {}], ['ineligible', { eligible: false }], ['discontinuous', { continuity: false }]] as const) {
            const m = g.create(null);
            let mask = -1;
            try { mask = m.acceptMask(hdr(1, 1000, more)) | m.acceptMask(hdr(2, 2000, more)); } catch (e) { if (name !== 'bare') negBad.push(tag + name + ' threw'); continue; }
            if (mask !== 0 || JSON.stringify(m.checkpoint().data) !== JSON.stringify(cp0.data)) negBad.push(tag + name + ' credited ' + mask);
        }
        const mr = g.create(null);
        try { mr.acceptMask(hdr(1, 5000, { eligible: false })); mr.acceptMask(hdr(2, 4000, { eligible: false })); negBad.push(tag + 'reversed clock accepted'); } catch (e) { /* faulted, as required */ }
        const refused = (cp: unknown): boolean => { try { g.create(cp as TrophyGroupCheckpoint); return false; } catch (e) { return true; } };
        const data = cp0.data as Record<string, unknown>;
        if (!refused({ ...cp0, date: '06-15' }) || !refused({ ...cp0, revision: d.revision + 1 }) || !refused({ ...cp0, version: 2 }) || !refused({ ...cp0, data: { ...data, zz238: 1 } })) negBad.push(tag + 'bad checkpoint accepted');
        if (d.revision > 1 && fs.existsSync(path.join(root, 'LMexpress/challenges/days', d.date, 'r' + (d.revision - 1), 'day.js'))) {
            const prev = await load(d.revision - 1);
            try { const up = g.create(prev.create(null).checkpoint()).checkpoint(); if (up.revision !== d.revision) negBad.push(tag + 'previous checkpoint not migrated'); } catch (e) { negBad.push(tag + 'previous checkpoint disables the day'); }
            if (!(() => { try { prev.create(cp0); return false; } catch (e) { return true; } })()) negBad.push(tag + 'previous revision accepted the newer checkpoint');
        }
    }
    check('V02 every published day (31 days, 155 trials): initial checkpoint round trip; a header-only, ineligible or discontinuous frame credits nothing; a reversed clock faults; another date, a newer revision, another envelope or an extra key is refused; the previous revision\'s checkpoint migrates and the previous revision refuses the current one',
        negBad.length === 0 && manifest.days.length === 31, negBad);
    /* the monthly cycle (#223, owner 2026-12-12): day N of every month plays category 01-N of the real manifest at its
     * published revision (12-13 -> 01-13 from 2026-12-13 00:00 UTC; 11 and 12 at revision 2); 29-31 only where the
     * month has them (02-29 a leap day; 02-30, 04-31 are no date); the UTC day changes exactly at midnight */
    const S = new Function(read('LMexpress/challenges/core/sdk.js') + '\nreturn LMChallengeSDK;')() as {
        today(now?: Date): string;
        readDay(t: { readJson(p: string, s: AbortSignal): Promise<unknown>; loadScript(): Promise<unknown> }, date: string, s: AbortSignal): Promise<{ date: string; revision: number; monthly?: boolean } | null>;
    };
    const fileT = { readJson: async (p: string) => json(p), loadScript: async () => { throw new Error('no code'); } }, sig = new AbortController().signal;
    const cycle: string[] = [];
    for (const [date, want] of [['12-13', '01-13/r4'], ['12-12', '01-12/r4'], ['12-04', '01-04/r3'], ['07-15', '01-15/r5'], ['05-22', '01-22/r4'], ['08-23', '01-23/r5'], ['11-11', '01-11/r5'], ['01-31', '01-31/r4'], ['02-01', '01-01/r3'], ['02-28', '01-28/r4'], ['02-29', '01-29/r1'], ['03-31', '01-31/r4'], ['04-30', '01-30/r4'], ['12-31', '01-31/r4']] as const) {
        const d = await S.readDay(fileT, date, sig);
        if (!d || d.date + '/r' + d.revision !== want || d.monthly !== true) cycle.push(date + ' -> ' + (d ? d.date + '/r' + d.revision : 'null'));
    }
    for (const date of ['02-30', '04-31', '06-31', '13-01']) { try { await S.readDay(fileT, date, sig); cycle.push(date + ' accepted'); } catch (e) { /* no such date */ } }
    const mid = Date.UTC(2026, 11, 13);
    if (S.today(new Date(mid - 1)) !== '12-12' || S.today(new Date(mid)) !== '12-13' || S.today(new Date(Date.UTC(2027, 0, 1) - 1)) !== '12-31' || S.today(new Date(Date.UTC(2027, 0, 1))) !== '01-01') cycle.push('utc midnight');
    check('K4d the monthly cycle: day N of any month resolves category 01-N of the manifest at its revision (12-13 -> 01-13 at r4, 1 at r3, 4 at r3, 7, 8, 10, 11, 14, 15 and 23 at r5, 12, 17, 22, 24, 25, 28, 30 and 31 at r4, 29 at r1 (#238), February, 29-31, year end); no category for a date a month lacks; the day changes at 00:00 UTC', cycle.length === 0, cycle);
    /* #234: the category's summary is the manifest entry's optional `summary`, read with the day (metadata only): the
     * same text every month (13th of any month, February 29 -> 01-29); a missing or invalid one is left out and never
     * refuses the day; the published revision and its description are read as released */
    type SumDay = { date: string; revision: number; title: string; introduction: string; summary?: string; trials: readonly unknown[] };
    const SS = S as unknown as { readDay(t: typeof fileT, date: string, s: AbortSignal): Promise<SumDay | null> };
    const sumBad: string[] = [];
    for (const e of manifest.days as { date: string; revision: number; summary?: string }[]) {
        for (const actual of ['01-', '06-', '12-'].map(m => m + e.date.slice(3)).filter(x => x !== '06-31')) {
            const d = await SS.readDay(fileT, actual, sig);
            const desc = json('LMexpress/challenges/days/' + e.date + '/r' + e.revision + '/description.json') as { title: string; introduction: string };
            if (!d || d.summary !== e.summary || !e.summary || d.title !== desc.title || d.introduction !== desc.introduction || d.trials.length !== 5) sumBad.push(actual);
        }
    }
    const leap = await SS.readDay(fileT, '02-29', sig);
    if (!leap || leap.summary !== (manifest.days as { date: string; summary?: string }[]).find(x => x.date === '01-29')?.summary) sumBad.push('02-29');
    const withEntry = (entry: object): typeof fileT => ({ readJson: async (p: string) => /manifest\.json$/.test(p) ? { schemaVersion: 1, cadence: 'monthly', days: [Object.assign({ date: '01-13', revision: 2 }, entry)] } : json(p), loadScript: fileT.loadScript });
    for (const [name, entry] of [['missing', {}], ['number', { summary: 7 }], ['empty', { summary: '  ' }], ['long', { summary: 'x'.repeat(601) }], ['control', { summary: 'a\u0007b' }]] as const) {
        const d = await SS.readDay(withEntry(entry), '03-13', sig);
        if (!d || d.revision !== 2 || 'summary' in d || d.trials.length !== 5) sumBad.push('fallback ' + name);
    }
    const kept = await SS.readDay(withEntry({ summary: 'Plain <b>text</b>' }), '03-13', sig);
    if (!kept || kept.summary !== 'Plain <b>text</b>') sumBad.push('kept as given (escaped by the views)');
    check('K4e #234 every category\'s summary comes with its day in any month (31 categories, February 29 -> 01-29) next to the unchanged title, introduction and trials; a missing, empty, too long or invalid summary is left out and the day still reads', sumBad.length === 0, sumBad);
    /* through the SDK runtime with an adapter that offers everything they need: frames they accept */
    for (let i = 0; i < 3; i++) {
        const day = days[i] as TrophyGroupedDay, ids = JAN[i] as readonly string[];
        const e = env(date => date === day.date ? day : null);
        e.wall = Date.UTC(2026, 0, i + 1, 12);
        const clock = { at: 1000 };
        const f = fakeAdapter({ adapterId: 'full-fake', adapterVersion: '1', contractMajor: 1, supportedMinor: 0, capabilities: offers(withImplied(ids)).map(o => o.id === 'rank.fresh' ? { ...o, revision: 2 } : o), unavailable: [] }, { scope: 'u', mode: 'm', eligible: true, reason: '' }, clock);
        const att = await C.create(e.P).attach(f.adapter);
        await att.ready;
        const gen = f.gens[f.gens.length - 1] as string;
        f.publish(Object.assign({ kind: 'lifecycle', transition: 'life.start', stream: 'st', life: 'me', spawnConfirmed: true }, f.header(gen)));
        for (let k = 1; k <= 5; k++) {
            f.publish(Object.assign({
                kind: 'transaction', source: 'world', session: 's', scope: 'u', server: 'srv', connection: 1, epoch: 1, packet: k, stream: 'st', life: 'me',
                owners: { local: 'me', units: ['unit'], complete: true }, complete: true, spawnConfirmed: k === 1, time: { lo: clock.at, hi: clock.at },
                world: { mass: 100, count: 1, births: k === 1 ? 1 : 0, cells: [{ id: 'c1', mass: 100, owner: 'me' }] },
                rank: { owner: 'me', rank: null, fresh: false, population: 0, epoch: 0, listed: 0, outside: false }, combat: [], splitInteractions: [],
                cooperativeMotion: { events: [], alive: ['me'], donorLeaves: [] }, consumption: []
            }, f.header(gen)));
        }
        await e.flush();
        await detachAll(att, e);
        const d = att.diagnostics(), rec = [...e.store.days.values()][0];
        check('K3 January ' + (i + 1) + ' runs in the SDK with complete synthetic evidence: 5 frames, no fault, its checkpoint saved', d.state === 'detached' && d.counters.delivered === 5 && d.counters.faults === 0 &&
            d.counters.malformed === 0 && !!rec && !!rec.group && !valid(rec.group, 'group-checkpoint.schema.json').length, [d.counters, rec && rec.group]);
    }
}

/* January 3 candidate: actual canonical receipt-time sequences, with exact child identity.
 * Synthetic but physically plausible mass budgets; no server timing or party ownership invented. */
async function january3Tests(): Promise<void> {
    const C = core(), day = await loadCandidate(C, 2);
    const m = day.create(null);
    let seq = 0, at = 0, life = 0;
    type Variant = 'good' | 'slow' | 'dirty' | 'ordinary' | 'wrong-child' | 'multibox' | 'gap' | 'duplicate' | 'unexplained' | 'expired' | 'unknown-owner' | 'extra-split';
    function sequence(machine: TrophyDayMachine, variant: Variant, base = 4000, target = 12000): number {
        const stream = 'jan3-' + (++life), local = 'local-' + life, parent = stream + '.p', child = stream + '.c';
        let size = base / 2;
        const frame = (combat: TrophyCombatEat[] = [], splitInteractions: TrophySplitInteraction[] = [], consumption: TrophyConsumption[] = [], births = 0,
            ownedLives: string[] = [local], nextStream = stream): number => {
            at += variant === 'slow' ? 110 : 40;
            return machine.acceptMask({ kind: 'frame', version: 1, seq: ++seq, at, stream: nextStream, life: local, localLife: local,
                ownedLives, eligible: true, continuity: true, spawnConfirmed: false,
                world: { count: 2, mass: base / 2 + size, births, cells: [{ id: parent, owner: local, mass: base / 2 }, { id: child, owner: local, mass: size }] },
                splitInteractions, combat, consumption });
        };
        const split: TrophySplitInteraction = { kind: 'split', owner: local, action: stream + '.a', children: [child], beforeMass: base, beforeCount: 1 };
        frame([], [split], [{ kind: 'own.added', mass: size }], 1, variant === 'multibox' ? [local, 'other-local'] : [local]);
        const fragmentMasses = base === 4000 ? [1000, 2000, 3000, 3000, 3000, 3000] : [600, 1100, 1400];
        let result = 0;
        if (variant !== 'ordinary') {
            for (let i = 0; i < fragmentMasses.length; i++) {
                const mass = fragmentMasses[i] as number;
                const id = stream + '.v' + (variant === 'duplicate' ? 0 : i);
                size += mass;
                const eat: TrophyCombatEat = { kind: 'enemy', victim: id, victimOwner: variant === 'unknown-owner' ? local : id + '.owner',
                    eater: variant === 'wrong-child' ? parent : child, eaterOwner: local, mass };
                const records: TrophyConsumption[] = [{ kind: 'eat', target: 'cell', mass }];
                if (variant === 'dirty' && i === 0) records.push({ kind: 'eat', target: 'food', mass: 1 });
                if (variant === 'unexplained' && i === 0) size += 1000;
                frame([eat], variant === 'extra-split' && i === 0 ? [split] : [], records, 0,
                    variant === 'multibox' ? [local, 'other-local'] : [local], variant === 'gap' ? stream + '.new' : stream);
            }
        }
        if (variant === 'expired') at += 1001;
        size += target;
        result = frame([{ kind: 'enemy', victim: stream + '.target', victimOwner: stream + '.target-owner',
            eater: child, eaterOwner: local, mass: target }], [], [{ kind: 'eat', target: 'cell', mass: target }], 0,
            variant === 'multibox' ? [local, 'other-local'] : [local], variant === 'gap' ? stream + '.new' : stream);
        return result;
    }
    const progress = (machine: TrophyDayMachine, slot: TrophySlot) => machine.progress(slot).map(x => x.current);
    const negatives: Variant[] = ['ordinary', 'wrong-child', 'multibox', 'gap', 'duplicate', 'unexplained', 'expired', 'unknown-owner', 'extra-split'];
    for (const variant of negatives) {
        const n = day.create(null);
        sequence(n, variant);
        check('K5 January 3 rejects ' + variant, progress(n, 1)[0] === 0);
    }
    const q = day.create(null);
    sequence(q, 'good', 2000, 2500);
    sequence(q, 'slow');
    sequence(q, 'dirty');
    check('K6 January 3 normal/slow/dirty captures: selective fast and clean progress', progress(q, 1)[0] === 3 &&
        progress(q, 2)[0] === 2 && progress(q, 4)[0] === 2 && progress(q, 3)[0] === 2 &&
        JSON.stringify(progress(q, 5)) === '[3,2,2]', q.checkpoint());
    let last = 0;
    for (let i = 1; i <= 60; i++) {
        last = sequence(m, 'good');
        if (i === 10) check('K7 January 3 slots 1 and 3 reach exact thresholds', last === 5, last);
        if (i === 15) check('K8 January 3 slot 2 reaches its exact threshold', last === 7, last);
        if (i === 25) check('K9 January 3 slot 4 reaches its exact threshold', last === 15, last);
    }
    const cp = m.checkpoint(), restored = day.create(cp);
    check('K10 January 3 all five slots, bounded counters and checkpoint restore', last === 31 &&
        JSON.stringify(restored.checkpoint()) === JSON.stringify(cp) && JSON.stringify(progress(restored, 5)) === '[60,15,10]', cp);
    sequence(restored, 'good');
    check('K11 completed January 3 evaluator does not advance counters', JSON.stringify(restored.checkpoint()) === JSON.stringify(cp));
    const slots = day.slotCapabilities;
    check('K12 January 3 slot-specific demand: only the clean slot needs consumption.own', !!slots &&
        slots.length === 5 && slots.every((s, i) => s.includes('consumption.own') === (i === 3)));
    const desc = json(SDK + 'candidates/01-03-r1/description.json') as { apiVersion: number; capabilities: string[]; trials: { slot: number; trophies: number }[] };
    check('K13 January 3 metadata matches evaluator and five trophy tiers', desc.apiVersion === 3 &&
        desc.capabilities.join() === day.requiredCapabilities.map(c => c.id).join() &&
        desc.trials.length === 5 && desc.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1));
    /* Microbenchmark: same machine, bounded idle/active work, includes fixture construction and canonical wrapper.
     * Heap delta is a process observation, not retained heap or engine frame-time measurement. */
    const before = process.memoryUsage().heapUsed, start = performance.now();
    const samples: number[] = [];
    for (let i = 0; i < 1000; i++) {
        const n = day.create(null), t = performance.now();
        sequence(n, 'good');
        samples.push(performance.now() - t);
    }
    samples.sort((a, b) => a - b);
    console.log('January 3 microbenchmark (1000 eight-frame sequences, fixture+machine): ' +
        JSON.stringify({ totalMs: performance.now() - start, p50Ms: samples[500], p95Ms: samples[950],
            p99Ms: samples[990], maxMs: samples[999], heapDeltaBytes: process.memoryUsage().heapUsed - before }));
}

/* ---------------------------------------------------------------- A: the Legend Mod adapter */
async function adapterTests(): Promise<void> {
    const A = lmAdapter();
    check('A1 Legend Mod offers 26 agario.ffa capabilities (15, the 7 observation families of 1.3.0, observe.clan-ffa of 1.4.0 and the 1.6.0-1.8.0 additions) and separate competition evidence in Teams and Battle Royale (1.5.0), each with its requirements offered; 5 declared gaps: party, donor lineage, jump motion, time bounds',
        A.descriptor.capabilities.filter(c => c.modes.includes('agario.ffa')).map(c => c.id + '@' + c.revision).sort().join() === LM_OFFERS.concat(LM_OBSERVE, LM_CLAN, LM_B1).sort().map(id => id + '@' + (id === 'rank.fresh' || id === 'observe.source' || id === 'observe.input' ? 2 : 1)).join() && ['agario.teams','agario.battleroyale'].every(mode => A.descriptor.capabilities.filter(c => c.modes.includes(mode)).map(c => c.id).sort().join() === 'lifecycle,observe.mode-competition,ownership,source.agario.live') &&
        withImplied(LM_OFFERS).join() === LM_OFFERS.join() && withImplied(LM_OFFERS.concat(LM_OBSERVE, LM_CLAN)).join() === LM_OFFERS.concat(LM_OBSERVE, LM_CLAN).sort().join() && A.descriptor.unavailable.map(u => u.id).sort().join() === 'event.time-bounds,jump.motion,party.ownership,source.agario.party,split.lineage' &&
        A.mode === 'agario.ffa', A.descriptor);
    const C = core(), log: string[] = [], messages: TrophyDayMessage[] = [], raw: TrophyEvidenceMessage[] = [];
    const day = probeDay(C, REQ(['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass']), log, { messages });
    const e = env(date => date === day.date ? day : null);
    let t = 1000;
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'S', mono: () => t, status: () => st });
    const before = raw.length;
    h.record({ kind: 'world', t, conn: 1, life: 1, epoch: 1, packet: 1, mass: 1, cells: 1, dt: 0, fed: false });
    const spy: TrophyGameEvidenceAdapter = {
        descriptor: h.adapter.descriptor,
        subscribe(req, sink) { return h.adapter.subscribe(req, { publish(m) { raw.push(m); sink.publish(m); } }); }
    };
    const att = await C.create(e.P).attach(spy);
    await att.ready;
    await e.flush();
    const rec = (o: object): void => { t += 40; h.record(Object.assign({ t, conn: 1, life: 1, epoch: 1, packet: 0 }, o) as LmRecord); };
    rec({ kind: 'life.start', joined: false });
    rec({ kind: 'eat', target: 'food', id: 9, mass: 1, eater: 3, packet: 1 });
    rec({ kind: 'eat', target: 'ownUnit', id: 10, mass: 30, eater: 3, packet: 1 });
    rec({ kind: 'own.added', id: 11, mass: 12, packet: 1 });
    rec({ kind: 'world', mass: 140, cells: 2, dt: 0, fed: true, packet: 1 });
    rec({ kind: 'rank', rank: 2, listed: 10 });
    rec({ kind: 'rank.time', ms: 500, worst: 3 });
    rec({ kind: 'rank', rank: 0, listed: 10 });
    h.flush();
    rec({ kind: 'gap', reason: 'stall' });
    rec({ kind: 'world', mass: 140, cells: 2, dt: 0, fed: true, packet: 2 });
    for (let i = 0; i < 300; i++) rec({ kind: 'eat', target: 'food', id: 100 + i, mass: 1, eater: 3, packet: 3 });
    rec({ kind: 'world', mass: 440, cells: 2, dt: 40, fed: true, packet: 3 });
    rec({ kind: 'eat', target: 'food', id: 500, mass: 1, eater: 3, packet: 4 });
    rec({ kind: 'world', mass: 441, cells: 2, dt: 40, fed: true, packet: 4 });
    rec({ kind: 'loss', by: 'cell', id: 3, mass: 441, packet: 5 });
    rec({ kind: 'life.end', cause: 'death', mass: 0 });
    rec({ kind: 'life.start', joined: false, conn: 2, life: 2 });
    await e.flush();
    await detachAll(att, e);
    const errs = raw.flatMap(m => valid(m, 'evidence-message.schema.json'));
    const d = att.diagnostics();
    check('A2 without a subscription the adapter publishes nothing; every message it publishes is a valid canonical message, none rejected by the SDK',
        before === 0 && !errs.length && raw[0] !== undefined && raw[0].kind === 'status' && d.counters.malformed === 0 && d.counters.stale === 0 && d.counters.duplicate === 0 && d.counters.faults === 0, [errs.slice(0, 5), d.counters]);
    const tx = raw.filter((m): m is TrophyTransactionMessage => m.kind === 'transaction');
    const first = tx.find(m => m.source === 'world'), boards = tx.filter(m => m.source === 'board');
    check('A3 a world record becomes one transaction with its packet\'s consumption (own unit feeding stays ownUnit, own.added unexplained), interval and mass',
        !!first && JSON.stringify(first.consumption) === JSON.stringify([{ kind: 'eat', target: 'food', mass: 1 }, { kind: 'eat', target: 'ownUnit', mass: 30 }, { kind: 'own.added', mass: 12 }]) &&
        !!first.world && first.world.mass === 140 && first.world.count === 2 && first.world.intervalMs === 0 && first.owners.complete === false && first.time === null, first);
    check('A4 rank and rank.time become one board transaction; a rank without a credited interval is flushed alone (0 = outside the listed rows)',
        boards.length === 2 && JSON.stringify(boards.map(b => b.board)) === JSON.stringify([{ rank: 2, listed: 10, intervalMs: 500, worst: 3 }, { rank: 0, listed: 10, intervalMs: 0, worst: 0 }]), boards.map(b => b.board));
    const last = raw.length ? (raw[raw.length - 1] as TrophyEvidenceMessage).generation : '';
    const kinds = raw.filter(m => m.generation === last).map(m => m.kind === 'lifecycle' ? m.transition : m.kind === 'gap' ? 'gap:' + m.reason : m.kind === 'transaction' ? m.source + ':' + m.packet : m.kind);
    check('A5 an overflowing packet publishes a gap instead of a partial transaction; a death publishes its losses, then life.end; a new connection is a reset',
        kinds.join() === 'status,life.start,world:1,board:1,board:1,gap:stall,world:2,gap:overflow,world:4,world:5,life.end,reset,life.start' &&
        JSON.stringify((tx.find(m => m.packet === 5) || { consumption: null }).consumption) === JSON.stringify([{ kind: 'loss', by: 'cell', mass: 441 }]), kinds);
    const streams = new Set(tx.filter(m => m.source === 'world').map(m => m.stream));
    check('A6 the SDK delivers the translated evidence: frames with the required families only, boundaries at the gaps and the death',
        log.filter(x => x.startsWith('frame')).length === 6 && log.indexOf('boundary:gap') >= 0 && log.indexOf('boundary:life-end') >= 0 && streams.size >= 3 &&
        messages.every(m => m.kind !== 'frame' || (m.board ? !m.world && !m.consumption : !!m.world && !!m.consumption && m.world.intervalMs !== undefined)), [log, streams.size]);
    const V2 = A.v2Descriptor.capabilities.map(c => c.id);
    check('A7 the API 2 offers live in the adapter too (one place for Legend Mod\'s offers)', V2.join() === 'evidence.cells,evidence.eat,evidence.life,evidence.loss,evidence.merge,evidence.rank,evidence.world,source.agario.ffa', V2);
}

/* ---------------------------------------------------------------- D: the Legend Mod adapter with the collector's detail */
type EatX = Omit<Extract<LmDetail, { kind: 'x.eat' }>, 'kind' | 'packet'>;
const eatX = (victim: number, eater: number, victimRole: EatX['victimRole'], eaterRole: EatX['eaterRole'], mass: number, eaterMass = -1, ordinary = false): EatX =>
    ({ victim, eater, victimRole, eaterRole, mass, eaterMass, ordinary });
interface LmRun { h: LmHandle; raw: TrophyEvidenceMessage[]; rec(o: object): void; x(o: LmDetail): void; split(): void; wait(ms: number): void }
function lmDriver(h: LmHandle, raw: TrophyEvidenceMessage[], clock: { t: number }): LmRun {
    return {
        h, raw,
        rec(o) { clock.t += 40; h.record(Object.assign({ t: clock.t, conn: 1, life: 1, epoch: 1, packet: 0 }, o) as LmRecord); },
        x(o) { h.detail(o); },
        split() { h.detail({ kind: 'x.split', t: clock.t }); },
        wait(ms) { clock.t += ms; }
    };
}
/* one committed world packet as the collector hands it over: its eats' detail, the world detail,
 * the world record (cells: incarnation, mass, ...) */
function pk(r: LmRun, n: number, cells: number[], eats: readonly EatX[] = [], o: { units?: string[]; multibox?: boolean; unexplained?: boolean; conn?: number; life?: number } = {}): void {
    for (const e of eats) r.x(Object.assign({ kind: 'x.eat' as const, packet: n }, e));
    r.x({ kind: 'x.world', packet: n, cells, units: o.units || [], multibox: !!o.multibox, unexplained: !!o.unexplained });
    let mass = 0;
    for (let i = 1; i < cells.length; i += 2) mass += cells[i] as number;
    r.rec(Object.assign({ kind: 'world', packet: n, mass, cells: cells.length / 2, dt: 40, fed: false }, o.conn ? { conn: o.conn } : {}, o.life ? { life: o.life } : {}));
}
/* a January candidate through the SDK on the Legend Mod adapter */
async function lmDay(i: number, store?: MemStore): Promise<LmRun & { att: TrophyAttachment; e: Env }> {
    const C = core(), A = lmAdapter(), day = await loadCandidate(C, i);
    const e = env(date => date === day.date ? day : null, store);
    e.wall = Date.UTC(2026, 0, i + 1, 12);
    const clock = { t: 1000 }, raw: TrophyEvidenceMessage[] = [];
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'S', mono: () => clock.t, status: () => st });
    const spy: TrophyGameEvidenceAdapter = { descriptor: h.adapter.descriptor, subscribe(req, sink) { return h.adapter.subscribe(req, { publish(m) { raw.push(m); sink.publish(m); } }); } };
    const att = await C.create(e.P).attach(spy);
    await att.ready;
    await e.flush();
    return Object.assign(lmDriver(h, raw, clock), { att, e });
}
const worldTx = (raw: readonly TrophyEvidenceMessage[]): TrophyTransactionMessage[] => raw.filter((m): m is TrophyTransactionMessage => m.kind === 'transaction' && m.source === 'world');
const groupData = (e: Env): unknown => { const r = [...e.store.days.values()][0]; return r && r.group ? r.group.checkpoint.data : null; };
/* Actual Legend Mod adapter translation, lease/ledger, subscription narrowing and duplicate protection. */
async function january3AdapterTests(): Promise<void> {
    const j = await lmDay(2);
    let packet = 0, token = 100;
    j.rec({ kind: 'life.start', joined: false });
    async function attempt(multibox = false): Promise<void> {
        const parent = ++token, child = ++token;
        const units = multibox ? ['u2.g1.l1'] : [];
        const opt = { units, multibox };
        j.rec({ kind: 'gap', reason: 'stall' });
        await j.e.flush(true);
        pk(j, ++packet, [parent, 4000], [], opt);
        j.split();
        j.rec({ kind: 'own.added', id: child, mass: 2000, packet: packet + 1 });
        pk(j, ++packet, [parent, 2000, child, 2000], [], opt);
        let mass = 2000;
        for (const fragment of [1000, 2000, 3000, 3000, 3000, 3000]) {
            const victim = ++token;
            j.rec({ kind: 'eat', target: 'cell', id: victim, eater: child, mass: fragment, packet: packet + 1 });
            pk(j, ++packet, [parent, 2000, child, mass + fragment], [eatX(victim, child, 'player', 'own', fragment, mass)], opt);
            mass += fragment;
        }
        const target = ++token;
        j.rec({ kind: 'eat', target: 'cell', id: target, eater: child, mass: 12000, packet: packet + 1 });
        pk(j, ++packet, [parent, 2000, child, mass + 12000], [eatX(target, child, 'player', 'own', 12000, mass)], opt);
        await j.e.flush(true);
    }
    await attempt(true);
    const rejected = j.att.diagnostics().view?.slots[0]?.progress[0]?.current;
    check('K14 January 3 actual adapter rejects Multibox captures', rejected === 0 && j.e.store.awardMap.size === 0, rejected);
    await attempt();
    const live = j.att.diagnostics().view?.slots.map(slot => slot.progress.map(row => row.current));
    j.rec({ kind: 'gap', reason: 'stall' });
    await j.e.flush(true);
    const first = groupData(j.e), tx = worldTx(j.raw);
    check('K15 January 3 actual adapter confirms child, committed eats and all qualifying counters',
        JSON.stringify(live) === '[[1],[1],[1],[1],[1,1,1]]' &&
        JSON.stringify(first) === JSON.stringify({ total: 1, fast: 1, giant: 1, clean: 1, triple: 1, huge: 1 }) &&
        tx.some(t => !!t.splitInteractions?.some(e => e.kind === 'split')) &&
        tx.some(t => !!t.consumption?.some(e => e.kind === 'eat' && e.target === 'cell')), [live, first]);
    for (let i = 1; i < 25; i++) await attempt();
    const before = j.h.plan(), beforeTx = worldTx(j.raw).at(-1), withClean = beforeTx?.consumption !== undefined;
    const beforeBytes = beforeTx ? Buffer.byteLength(JSON.stringify(beforeTx.consumption)) : 0;
    await attempt();
    const after = j.h.plan(), afterTx = worldTx(j.raw).at(-1), withoutClean = afterTx?.consumption === undefined;
    console.log('January 3 demand: clean capture packet consumption bytes ' + beforeBytes + ' before, 0 after; common plan ' + before.families + ' -> ' + after.families);
    check('K16 January 3 clean slot awarded; after boundary consumption view released, common evidence retained',
        withClean && withoutClean && after.generation > before.generation && after.families !== 0 &&
        [...j.e.store.awardMap.keys()].some(k => k.endsWith('4')), [before, after, withClean, withoutClean, groupData(j.e)]);
    for (let i = 26; i < 60; i++) await attempt();
    const final = groupData(j.e), awards = [...j.e.store.awardMap.keys()].map(k => k.slice(-1)).sort().join();
    const counters = j.att.diagnostics().counters, idle = j.h.plan().families === 0;
    await detachAll(j.att, j.e);
    check('K17 January 3 actual adapter all awards exactly once, persistence, no evidence after completion',
        JSON.stringify(final) === JSON.stringify({ total: 60, fast: 15, giant: 10, clean: 25, triple: 15, huge: 10 }) &&
        awards === '1,2,3,4,5' && idle && counters.malformed === 0 && counters.faults === 0, [final, awards, idle, counters]);
    const reload = await lmDay(2, j.e.store);
    check('K18 January 3 completed ledger reload does not resubscribe to gameplay evidence',
        reload.h.plan().families === 0 && reload.e.store.awardMap.size === 5, [reload.h.plan(), reload.e.store.awardMap.size]);
    reload.e.wall = Date.UTC(2026, 0, 4, 0);
    await reload.e.flush(true);
    check('K19 January 3 UTC rollover leaves awards intact and no gameplay demand', reload.h.plan().families === 0 && reload.e.store.awardMap.size === 5);
    await detachAll(reload.att, reload.e);
}

async function detailTests(): Promise<void> {
    /* January 1: ownership, cells, combat with accounting, natural merge, fresh rank */
    const j1 = await lmDay(0);
    const wants1 = j1.h.wants();
    j1.rec({ kind: 'life.start', joined: false });
    pk(j1, 1, [1, 200]);
    j1.rec({ kind: 'rank', rank: 3, listed: 10 });
    pk(j1, 2, [1, 320], [eatX(50, 1, 'player', 'own', 120, 200)]);
    pk(j1, 3, [1, 160, 2, 160]);
    pk(j1, 4, [1, 320], [eatX(2, 1, 'own', 'own', 160, 160)]);
    j1.x({ kind: 'x.eat', packet: 5, ...eatX(1, 0, 'own', 'unknown', 320) });
    j1.rec({ kind: 'life.end', cause: 'death', mass: 0 });
    await j1.e.flush();
    await detachAll(j1.att, j1.e);
    const t1 = worldTx(j1.raw), d1 = j1.att.diagnostics();
    const after1 = j1.raw.slice(j1.raw.indexOf(t1[4] as TrophyEvidenceMessage) + 1).map(m => m.kind === 'lifecycle' ? m.transition + (m.transition === 'combat.settled' ? ':' + m.complete : '') : m.kind);
    const errs1 = j1.raw.flatMap(m => valid(m, 'evidence-message.schema.json'));
    check('D1 January 1 negotiates on Legend Mod and asks for the detail; every message is canonical, none rejected, no fault', wants1 && !errs1.length && d1.counters.malformed === 0 && d1.counters.faults === 0 && d1.counters.delivered >= 5,
        [wants1, errs1.slice(0, 3), d1.counters]);
    check('D2 own cells are incarnation tokens owned by the life (births: the spawn, then the new cell); owners are complete; the fresh rank is the board\'s own row',
        t1.length === 5 && JSON.stringify(t1.map(m => [m.world && m.world.births, m.world && m.world.cells && m.world.cells.map(c => c.id + ':' + c.mass + ':' + c.owner).join('|')])) ===
        JSON.stringify([[1, 'S.i1:200:S.l1'], [0, 'S.i1:320:S.l1'], [1, 'S.i1:160:S.l1|S.i2:160:S.l1'], [0, 'S.i1:320:S.l1'], [0, '']]) &&
        t1.every(m => m.owners.complete && m.owners.local === 'S.l1' && m.complete) && JSON.stringify(t1[0] && t1[0].rank) === JSON.stringify({ owner: null, rank: null, fresh: false, population: 0, epoch: 1, listed: 0, outside: false }) &&
        JSON.stringify(t1[1] && t1[1].rank) === JSON.stringify({ owner: 'S.l1', rank: 3, fresh: true, population: 10, epoch: 2, listed: 10, outside: false }), t1.map(m => [m.world, m.rank, m.owners]));
    check('D3 eat records become combat: enemy (remote owner per incarnation), natural merge, unknown loss (a new eater token, owner null); the death packet, then the settled accounting (complete), then life.end',
        JSON.stringify(t1.map(m => m.combat)) === JSON.stringify([[], [{ victim: 'S.i50', eater: 'S.i1', victimOwner: 'S.p50', eaterOwner: 'S.l1', kind: 'enemy', mass: 120 }], [],
            [{ victim: 'S.i2', eater: 'S.i1', victimOwner: 'S.l1', eaterOwner: 'S.l1', kind: 'merge', mass: 160 }], [{ victim: 'S.i1', eater: 'S.x1', victimOwner: 'S.l1', eaterOwner: null, kind: 'unknown-loss', mass: 320 }]]) &&
        after1.join() === 'combat.settled:true,life.end', [t1.map(m => m.combat), after1]);
    const c1 = groupData(j1.e) as Record<string, number> | null;
    check('D4 January 1 credits the enemy cell, its combat after the settled segment, and the hostile loss', !!c1 && c1['enemyCells'] === 1 && c1['enemyMass'] === 120 && c1['cells100'] === 1 &&
        c1['combatMass'] === 120 && c1['hostileLoss'] === 320 && c1['peak'] === 320, c1);

    /* January 2: a confirmed split, its child eaten by an enemy, the enemy pops on a virus, the same enemy captured */
    const j2 = await lmDay(1);
    j2.rec({ kind: 'life.start', joined: false });
    pk(j2, 1, [1, 2000]);
    j2.split();
    pk(j2, 2, [1, 1000, 2, 1000]);
    pk(j2, 3, [1, 1000], [eatX(2, 7, 'own', 'player', 1000, 1500)]);
    pk(j2, 4, [1, 1000], [eatX(9, 7, 'virus', 'player', 100, 2500, true)]);
    pk(j2, 5, [1, 2000], [eatX(7, 1, 'player', 'own', 1000, 1000)]);
    await j2.e.flush();
    await detachAll(j2.att, j2.e);
    const t2 = worldTx(j2.raw), d2 = j2.att.diagnostics(), errs2 = j2.raw.flatMap(m => valid(m, 'evidence-message.schema.json'));
    check('D5 January 2: one split request and one new own cell are its split (children, before mass and count); loss, virus and capture name the same enemy incarnation and owner',
        !errs2.length && d2.counters.malformed === 0 && d2.counters.faults === 0 && JSON.stringify(t2.map(m => m.splitInteractions)) === JSON.stringify([[],
            [{ kind: 'split', owner: 'S.l1', action: 'S.a1', children: ['S.i2'], beforeMass: 2000, beforeCount: 1 }],
            [{ kind: 'loss', victimOwner: 'S.l1', eaterOwner: 'S.p7', victim: 'S.i2', eater: 'S.i7', mass: 1000, eaterMass: 1500 }],
            [{ kind: 'virus', eaterOwner: 'S.p7', eater: 'S.i7', virus: 'S.i9', beforeMass: 2500, ordinaryNearby: true }],
            [{ kind: 'capture', victimOwner: 'S.p7', eaterOwner: 'S.l1', victim: 'S.i7', eater: 'S.i1', mass: 1000 }]]) && t2.every(m => m.complete), [errs2.slice(0, 3), d2.counters, t2.map(m => m.splitInteractions)]);
    check('D6 January 2 credits the popsplit (substantial, near equal, clean)', JSON.stringify(groupData(j2.e)) === JSON.stringify({ pops: 1, substantial: 1, doubles: 0, nearEqual: 1, clean: 1, giant: 0, capturedMass: 1000, tripleLives: 0 }), groupData(j2.e));

    /* what is not proven: ambiguous births, unexplained births, multibox, unexplained removals, a
     * reconnect, an old subscription */
    const A = lmAdapter(), clock = { t: 1000 }, got: TrophyEvidenceMessage[] = [], got2: TrophyEvidenceMessage[] = [];
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'S', mono: () => clock.t, status: () => st });
    const want = REQ(['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'ownership', 'split.confirmed', 'virus.remote', 'world.cells', 'world.mass']);
    const sub1 = h.adapter.subscribe({ contractMajor: 1, contractMinor: 0, capabilities: want, generation: 'g1' }, { publish(m) { got.push(m); } });
    const r = lmDriver(h, got, clock);
    r.rec({ kind: 'life.start', joined: false });
    pk(r, 1, [1, 1000]);
    r.rec({ kind: 'gap', reason: 'stall' });
    r.split(); r.split();
    pk(r, 2, [1, 500, 2, 250, 3, 250]);
    pk(r, 3, [1, 450, 2, 250, 3, 250, 4, 100], [eatX(20, 1, 'virus', 'own', 100, 500)]);
    r.split();
    pk(r, 4, [1, 450, 2, 250, 3, 250, 4, 50, 5, 50]);
    r.wait(600);
    pk(r, 5, [1, 450, 2, 250, 3, 250, 4, 50, 5, 25, 6, 25]);
    pk(r, 6, [1, 650, 2, 250, 3, 250, 4, 50, 5, 25, 6, 25], [eatX(30, 1, 'player', 'own', 200, 450)], { multibox: true, units: ['u2.g5.l3'] });
    pk(r, 7, [1, 650, 2, 250, 3, 250, 4, 50, 5, 25], [], { unexplained: true });
    pk(r, 8, [1, 650, 2, 250, 3, 250, 4, 50], [eatX(5, 40, 'own', 'other', 25), eatX(4, 0, 'own', 'unknown', 50)]);
    r.rec({ kind: 'gap', reason: 'fault' });
    r.split();
    r.rec({ kind: 'life.end', cause: 'disconnect' });
    r.rec({ kind: 'life.start', joined: true, conn: 2, life: 2 });
    pk(r, 1, [40, 500], [], { conn: 2, life: 2 });
    pk(r, 2, [40, 250, 41, 250], [], { conn: 2, life: 2 });
    const tx = worldTx(got), ends = got.filter(m => m.kind === 'lifecycle' && m.transition === 'combat.settled').map(m => m.kind === 'lifecycle' && m.transition === 'combat.settled' ? m.complete : null);
    const seq = tx.map(m => (m.complete ? 'C' : 'I') + (m.world ? m.world.births : '-') + ((m.splitInteractions || []).some(e => e.kind === 'split') ? 'S' : ''));
    check('D7 births are a split only for exactly one request and no pop: two requests, a pop beside a request, a birth without request are incomplete, a pop alone is complete; no split guessed',
        seq.slice(0, 5).join() === 'C1,I2,C1,I1,I1', seq);
    const mb = tx[5];
    check('D8 while a multibox unit exists a record with another player\'s cell is incomplete; the unit\'s life is a complete owner; an unexplained removal and an eater no kind describes are incomplete',
        !!mb && !mb.complete && JSON.stringify(mb.owners) === JSON.stringify({ local: 'S.l1', units: ['S.u2.g5.l3'], complete: true }) &&
        JSON.stringify(mb.splitInteractions) === JSON.stringify([{ kind: 'capture', victimOwner: 'S.p30', eaterOwner: 'S.l1', victim: 'S.i30', eater: 'S.i1', mass: 200 }]) &&
        seq.slice(6, 8).join() === 'I0,I0' && JSON.stringify((tx[7] as TrophyTransactionMessage).combat) === JSON.stringify([{ victim: 'S.i4', eater: 'S.x1', victimOwner: 'S.l1', eaterOwner: null, kind: 'unknown-loss', mass: 50 }]), [mb, seq]);
    check('D9 the accounting settles complete at a stall after complete transactions, incomplete at a fault after incomplete ones, not after an empty segment',
        ends.join() === 'true,false', ends);
    check('D10 a reconnect resets: a request before it is never matched; a life joined running has no births',
        got.some(m => m.kind === 'lifecycle' && m.transition === 'reset') && seq.slice(8).join() === 'C0,I1' && tx.slice(8).every(m => m.stream.indexOf('S.c2.') === 0), seq.slice(8));
    const before = got.length;
    h.adapter.subscribe({ contractMajor: 1, contractMinor: 0, capabilities: want, generation: 'g2' }, { publish(m) { got2.push(m); } });
    sub1.close();
    pk(r, 3, [40, 250, 41, 250], [], { conn: 2, life: 2 });
    check('D11 a new subscription replaces the old one: nothing more for the old generation, the new one numbers from 1 with a status first',
        got.length === before && got2.length >= 2 && got2.every(m => m.generation === 'g2') && got2[0] !== undefined && got2[0].kind === 'status' && got2[0].seq === 1, [got.length - before, got2.map(m => m.kind)]);
    await climbTests();
    doubleSplitTests();
}

/* January 2 double splits (owner decision 2026-12-08: uncredited when ambiguous): two requests
 * whose cells arrive in one update confirm nothing; a request after the first split's cells arrived
 * is a second confirmed split; two requests pending at one cell are proven one step at a time */
function doubleSplitTests(): void {
    const A = lmAdapter(), clock = { t: 1000 }, got: TrophyEvidenceMessage[] = [];
    const h = A.createLegendModAdapter({ session: 'S', mono: () => clock.t, status: () => ({ scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' }) });
    h.adapter.subscribe({ contractMajor: 1, contractMinor: 1, capabilities: REQ(['interference', 'lifecycle', 'ownership', 'split.confirmed', 'virus.remote', 'world.mass']), generation: 'g' }, { publish(m) { got.push(m); } });
    const r = lmDriver(h, got, clock);
    r.rec({ kind: 'life.start', joined: false });
    pk(r, 1, [1, 2000]);
    r.split(); r.split();
    pk(r, 2, [1, 500, 2, 500, 3, 500, 4, 500]);
    pk(r, 3, [1, 2000]);
    r.split();
    pk(r, 4, [1, 1000, 5, 1000]);
    r.split();
    pk(r, 5, [1, 500, 5, 500, 6, 500, 7, 500]);
    /* overlapping requests (#143): one cell and one new cell is one split step, the oldest request's;
     * the later request stays pending for the next update's cells. With more cells before, the number
     * of steps is unknown: nothing is confirmed */
    pk(r, 6, [1, 4000]);
    r.split(); r.split();
    pk(r, 7, [1, 2000, 8, 2000]);
    pk(r, 8, [1, 1000, 8, 1000, 9, 1000, 10, 1000]);
    r.split(); r.split();
    pk(r, 9, [1, 500, 8, 500, 9, 1000, 10, 1000, 11, 500, 12, 500]);
    const seq = worldTx(got).map(m => (m.complete ? 'C' : 'I') + (m.splitInteractions || []).map(e => e.kind === 'split' ? ':' + e.beforeCount : '').join(''));
    check('D17 January 2 doubles: two split requests whose cells arrive together confirm no split (incomplete); one request, its cells, then another request are two confirmed splits (1 then 2 cells before); two requests pending at one cell: its one new cell is the first split and the next update\'s cells the second; two requests pending at 4 cells confirm nothing',
        seq.join() === 'C,I,C,C:1,C:2,C,C:1,C:2,I', seq);
}

/* January 1 slot 5 `climbs` (owner decision 2026-12-08): rank.fresh revision 2's outside marker.
 * The stored checkpoint has slot 5 complete except climbs 9 of 10; one climb from unlisted to rank 1
 * in one life completes it. Before the revision no rank above 10 ever came, so it never completed. */
const J1_SLOT5_BUT_ONE: TrophyJson = {
    growth5k: 0, growth10k: 0, peak: 25000, enemyCells: 500, enemyMass: 250000, cells100: 0, cells1000: 0, cells3000: 0, combatMass: 0, hostileLoss: 0, clean: 0,
    fragment: 0, recovery: 0, top10Ms: 5400000, top3Ms: 2700000, firstMs: 1200000, climbs: 9
};
function janStore(date: string, data: TrophyJson): MemStore {
    const s = memStore(), id = 'local|2026|' + date;
    s.days.set(id, {
        id, scope: 'local', year: 2026, date, seq: 1, updatedAt: 0, slots: [1, 2, 3, 4, 5].map(n => ({ slot: n, revision: 1, schema: 1, checkpoint: null, stages: [] })),
        group: { api: 3, revision: 1, schema: 1, checkpoint: { version: 1, date, revision: 1, schema: 1, data } }
    });
    return s;
}
/* one life of January 1 on the Legend Mod adapter: boards (rank, listed) between packets; 'die'
 * ends the life; returns the stored climbs and the slots awarded */
async function climbRun(steps: readonly (readonly [string, number?, number?])[]): Promise<{ climbs: unknown; awarded: string; raw: TrophyEvidenceMessage[] }> {
    const store = janStore('01-01', J1_SLOT5_BUT_ONE);
    const r = await lmDay(0, store);
    let n = 0, life = 1;
    r.rec({ kind: 'life.start', joined: false, life });
    for (const [what, a, b] of steps) {
        if (what === 'pk') pk(r, ++n, [life, 400], [], { life });
        else if (what === 'board') r.rec({ kind: 'rank', rank: a, listed: b, life });
        else if (what === 'wait') r.wait(a || 0);
        else if (what === 'die') { r.rec({ kind: 'life.end', cause: 'death', mass: 0, life }); life++; r.rec({ kind: 'life.start', joined: false, life }); }
    }
    await r.e.flush();
    await detachAll(r.att, r.e);
    const d = groupData(r.e) as Record<string, unknown> | null;
    return { climbs: d ? d['climbs'] : null, awarded: [...r.e.store.awardMap.values()].map(a => a.slot).sort().join(), raw: r.raw };
}
async function climbTests(): Promise<void> {
    const C = core(), A = lmAdapter(), day = await loadCandidate(C, 0);
    const rf = day.requiredCapabilities.find(c => c.id === 'rank.fresh'), offer = A.descriptor.capabilities.find(c => c.id === 'rank.fresh');
    const old = { ...A.descriptor, capabilities: A.descriptor.capabilities.map(c => c.id === 'rank.fresh' ? { ...c, revision: 1 } : c) };
    const gap = C.negotiate(day.requiredCapabilities, old, A.mode).missing;
    check('D12 January 1 requires rank.fresh revision 2 and Legend Mod offers it; on an adapter offering revision 1 the day is unavailable (reason revision), never run without the marker',
        !!rf && rf.minimumRevision === 2 && !!offer && offer.revision === 2 && A.descriptor.supportedMinor === 11 && C.negotiate(day.requiredCapabilities, A.descriptor, A.mode).ok &&
        gap.length === 1 && gap[0] !== undefined && gap[0].id === 'rank.fresh' && gap[0].reason === 'revision' && gap[0].offered === 1, [rf, offer, gap]);
    /* unlisted (alive, fresh, 10 rows) then rank 1 in the same life: the climb, slot 5 awarded */
    const ok = await climbRun([['pk'], ['board', 0, 10], ['pk'], ['board', 1, 10], ['pk']]);
    const ranks = worldTx(ok.raw).map(m => m.rank);
    check('D13 the outside marker: alive, fresh and not among the 10 listed rows; rank stays null; the epoch changes with it',
        JSON.stringify(ranks.map(v => v && [v.rank, v.fresh, v.listed, v.outside, v.population])) === JSON.stringify([[null, false, 0, false, 0], [null, true, 10, true, 11], [1, true, 10, false, 10]]) &&
        new Set(ranks.map(v => v && v.epoch)).size === 3, ranks);
    check('D14 January 1: a climb from unlisted to rank 1 completes slot 5 (climbs 10, 5 trophies once)', ok.climbs === 10 && ok.awarded === '5', [ok.climbs, ok.awarded]);
    /* what is no climb: the unlisted state of another life (a death between), a stale board, fewer
     * than 10 listed rows, a rank 1 without an unlisted state before it (a spawn) */
    const died = await climbRun([['pk'], ['board', 0, 10], ['pk'], ['die'], ['pk'], ['board', 1, 10], ['pk']]);
    const stale = await climbRun([['pk'], ['board', 0, 10], ['wait', 3500], ['pk'], ['board', 1, 10], ['pk']]);
    const few = await climbRun([['pk'], ['board', 0, 5], ['pk'], ['board', 1, 10], ['pk']]);
    const spawn = await climbRun([['pk'], ['board', 1, 10], ['pk']]);
    const staleView = worldTx(stale.raw)[1], diedViews = worldTx(died.raw);
    check('D15 no climb: unlisted in a life that died, a stale unlisted board, an unlisted board of 5 rows, rank 1 without unlisted before it (nothing awarded)',
        [died, stale, few, spawn].every(x => x.climbs === 9 && x.awarded === '') && !!staleView && !!staleView.rank && !staleView.rank.fresh && staleView.rank.outside === false &&
        diedViews.every(m => !m.rank || m.rank.outside === (m.world !== undefined && m.world.count > 0 && m.rank.listed === 10 && m.rank.rank === null && m.rank.fresh)) &&
        diedViews.filter(m => m.rank && m.rank.outside).length === 1, [died, stale, few, spawn].map(x => [x.climbs, x.awarded]));
    /* backward compatible: a day requiring rank.fresh revision 1 gets exactly the revision 1 view */
    const log: string[] = [], messages: TrophyDayMessage[] = [];
    const probe = probeDay(C, REQ(['lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass']), log, { messages });
    const e = env(date => date === probe.date ? probe : null);
    let t = 1000;
    const h = A.createLegendModAdapter({ session: 'S', mono: () => t, status: () => ({ scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' }) });
    const att = await C.create(e.P).attach(h.adapter);
    await att.ready;
    await e.flush();
    const r = lmDriver(h, [], { t });
    r.rec({ kind: 'life.start', joined: false });
    pk(r, 1, [1, 400]);
    r.rec({ kind: 'rank', rank: 0, listed: 10 });
    pk(r, 2, [1, 400]);
    await e.flush();
    await detachAll(att, e);
    const views = messages.filter((m): m is TrophyDayFrame => m.kind === 'frame').map(m => m.rank);
    check('D16 a day requiring rank.fresh revision 1 sees exactly the revision 1 view (no listed, no outside) from the same adapter',
        views.length === 2 && views.every(v => !!v && Object.keys(v).sort().join() === 'epoch,fresh,owner,population,rank'), views);
}

/* ---------------------------------------------------------------- Z: no adapter, a broken adapter, a detached one */
/* Without a working adapter the SDK does nothing, silently and bounded: attach resolves (never
 * rejects), no task stays scheduled, the lease is released, nothing is written, awarded or announced. */
async function noAdapterTests(): Promise<void> {
    const C = core();
    const quiet = async (e: Env, att: TrophyAttachment | null): Promise<string[]> => {
        const bad: string[] = [];
        await e.flush(true);
        if (e.tasks.some(t => !t.off)) bad.push('task left');
        if (e.store.writes || e.store.awardMap.size || e.announced.length) bad.push('recorded');
        if (att) { const d = att.diagnostics(); if (d.view || d.counters.delivered) bad.push('evaluated'); await detachAll(att, e); if (att.diagnostics().state !== 'detached') bad.push('detach'); }
        return bad;
    };
    /* created, never attached: nothing runs */
    const e0 = env(() => { throw new Error('resolveDay called'); });
    C.create(e0.P);
    check('Z1 an SDK no host attaches to does nothing: no task, no store, no day', !(await quiet(e0, null)).length && e0.tasks.length === 0);
    /* attach without an adapter, or with a malformed or throwing one */
    const throwing = (what: string): TrophyGameEvidenceAdapter => new Proxy({} as TrophyGameEvidenceAdapter, { get(_t, k) { throw new Error(what + ' ' + String(k)); } });
    const getter = { subscribe() { return { close() { /* nothing */ } }; } } as unknown as TrophyGameEvidenceAdapter;
    Object.defineProperty(getter, 'descriptor', { get() { throw new Error('descriptor'); } });
    const day = probeDay(C, PROBE_REQ, []);
    const broken: [string, unknown][] = [
        ['null', null], ['undefined', undefined], ['empty', {}], ['proxy', throwing('any')], ['descriptor getter', getter],
        ['no subscribe', { descriptor: storyDescriptor('x') }], ['major 2', { descriptor: { ...storyDescriptor('x'), contractMajor: 2 }, subscribe: () => ({ close() { /* nothing */ } }) }],
        ['subscribe throws', { descriptor: storyDescriptor('x'), subscribe() { throw new Error('no'); } }],
        ['subscribe returns nothing', { descriptor: storyDescriptor('x'), subscribe: () => null }]
    ];
    const results: string[] = [];
    for (const [name, adapter] of broken) {
        const e = env(date => date === day.date ? day : null);
        let att: TrophyAttachment | null = null, threw = '';
        try { att = await C.create(e.P).attach(adapter as TrophyGameEvidenceAdapter); await att.ready; } catch (err) { threw = String(err); }
        const state = att ? att.diagnostics().state : 'rejected';
        const bad = threw ? ['rejected ' + threw] : await quiet(e, att);
        if (state !== 'incompatible' || bad.length) results.push(name + ': ' + state + ' ' + bad.join());
    }
    check('Z2 attach without an adapter or with a malformed, throwing or refusing one resolves as incompatible: nothing runs, nothing is recorded, detach works', !results.length, results);
    /* an adapter that offers what the day needs but refuses the day's subscription (it publishes an
     * eligible status first): the group ends at once, its lease is released, nothing is evaluated */
    let leases = 0, released = 0, calls = 0;
    const refusing: TrophyGameEvidenceAdapter = {
        descriptor: storyDescriptor('refusing'),
        subscribe(req, sink) {
            if (++calls > 1) throw new Error('refused');
            sink.publish({ kind: 'status', generation: req.generation, seq: 1, at: 1, session: 's', scope: 'acct', mode: 'story', eligible: true, reason: '' });
            return { close() { /* nothing */ } };
        }
    };
    const fixedDay = probeDay(C, REQ(['consumption.own', 'lifecycle', 'world.mass']), [], { date: '06-15' });
    const e3b = env(date => date === fixedDay.date ? fixedDay : null);
    const P3b: TrophyPlatform = { ...e3b.P, lease: async () => { leases++; return () => { released++; }; } };
    const att3 = await C.create(P3b).attach(refusing);
    await att3.ready;
    await e3b.flush(true);
    const d3 = att3.diagnostics(), freed = released;
    const bad3 = await quiet(e3b, att3);
    check('Z3 an adapter refusing the day\'s subscription: incompatible, the lease released at once, nothing evaluated or recorded, no task left, the day not retried',
        d3.state === 'incompatible' && !d3.view && leases === 1 && freed === 1 && calls === 3 && !bad3.length, [d3.state, d3.reason, leases, freed, calls, bad3]);
    /* a detached adapter that keeps publishing: every message is late, nothing is recorded */
    const e4 = env(date => date === day.date ? day : null);
    let sink4: TrophyEvidenceSink | null = null;
    const att4 = await C.create(e4.P).attach({ descriptor: storyDescriptor('late'), subscribe(req, sink) { sink4 = sink; void req; return { close() { /* keeps the sink on purpose */ } }; } });
    await att4.ready;
    await detachAll(att4, e4);
    for (let i = 1; i <= 5; i++) (sink4 as TrophyEvidenceSink | null)?.publish({ kind: 'gap', reason: 'stall', generation: 'a1.g1', seq: i, at: i });
    await e4.flush(true);
    const d4 = att4.diagnostics();
    check('Z4 after detach an adapter\'s messages are late: nothing is accepted, recorded or scheduled', d4.state === 'detached' && d4.counters.late === 5 && d4.counters.accepted === 0 && !e4.store.writes && !e4.tasks.some(t => !t.off), d4.counters);
}

/* ---------------------------------------------------------------- O: the evidence builder (conformance/observations.json) */
interface ObsCase { id: string; title: string; options?: Record<string, number | null>; capabilities: string[]; steps: Record<string, unknown>[]; throws?: string; expect?: unknown[] }
interface ObsFixture { version: number; contract: string; session: string; options: Record<string, number>; status: TrophyObservedStatus; cases: ObsCase[] }
const OBSERVATIONS = SDK + 'conformance/observations.json';
const HEADED: readonly string[] = ['life.start', 'life.end', 'gap', 'eat', 'loss', 'merge', 'own.added', 'own.removed', 'world', 'board', 'board.interval', 'board.unknown'];
function observationCase(C: TrophySdkGlobal, f: ObsFixture, c: ObsCase): { messages: TrophyEvidenceMessage[]; threw: string } {
    const clock = { t: 1000 }, st: TrophyObservedStatus = { ...f.status }, messages: TrophyEvidenceMessage[] = [];
    const options: Record<string, unknown> = { version: 1, descriptor: storyDescriptor('observations'), session: f.session, mono: () => clock.t, status: () => ({ ...st }), ...f.options };
    for (const [k, v] of Object.entries(c.options || {})) { if (v === null) delete options[k]; else options[k] = v; }
    const B = C.evidenceBuilder(options as unknown as TrophyEvidenceBuilderOptions);
    let threw = '';
    try { B.adapter.subscribe({ contractMajor: 1, contractMinor: 2, capabilities: REQ(c.capabilities), generation: 'g' }, { publish(m) { messages.push(m); } }); } catch (e) { threw = (e as Error).message; }
    for (const step of c.steps) {
        clock.t += 40;
        if (step['@status']) { Object.assign(st, step['@status']); B.statusChanged(); continue; }
        if (step['@flush']) { B.flush(); continue; }
        if (typeof step['@clock'] === 'number') { clock.t += step['@clock']; continue; }
        const o: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(step)) if (k[0] !== '@') o[k] = v;
        if (HEADED.indexOf(String(o['kind'])) >= 0) for (const [k, v] of Object.entries({ t: clock.t, connection: 1, epoch: 1, life: 1, packet: 0 })) if (!(k in o)) o[k] = v;
        if (o['kind'] === 'split.sent' && !('t' in o)) o['t'] = clock.t;
        for (let i = typeof step['@repeat'] === 'number' ? step['@repeat'] : 1; i > 0; i--) B.observe(o as unknown as TrophyObservation);
    }
    return { messages, threw };
}
function observationTests(): void {
    const spec = json(OBSERVATIONS) as ObsFixture, C = core();
    const record = process.argv.indexOf('--record-observations') >= 0;
    check('O0 the evidence builder refuses invalid options (version, session, cells bound above limits.ownCellsMax, a negative window)',
        [{ version: 2 }, { session: '' }, { cellsMax: 17 }, { cellsMax: 0 }, { splitMs: -1 }].every(bad => {
            try { C.evidenceBuilder(Object.assign({ version: 1, descriptor: storyDescriptor('x'), session: 'S', mono: () => 0, status: () => spec.status }, bad) as unknown as TrophyEvidenceBuilderOptions); return false; } catch (e) { return /Invalid evidence builder options/.test(String(e)); }
        }));
    for (const c of spec.cases) {
        const r = observationCase(C, spec, c);
        if (record && !c.throws) c.expect = JSON.parse(JSON.stringify(r.messages)) as unknown[];
        const errs = r.messages.flatMap(m => valid(m, 'evidence-message.schema.json'));
        const ok = c.throws ? r.threw === c.throws && !r.messages.length : !r.threw && JSON.stringify(r.messages) === JSON.stringify(c.expect) && !errs.length && r.messages.every(m => Object.isFrozen(m));
        check('O ' + c.id + ': ' + c.title, ok, [r.threw, errs.slice(0, 3), r.messages.length, (c.expect || []).length]);
    }
    if (record) {
        const lines = (k: string, v: unknown): string => Array.isArray(v) && (k === 'steps' || k === 'expect') && v.length ? '[\n' + v.map(x => '        ' + JSON.stringify(x)).join(',\n') + '\n      ]' : JSON.stringify(v);
        const text = JSON.stringify({ ...spec, cases: '@' }, null, 2).replace('"@"', '[\n' + spec.cases.map(c => '    {\n' + Object.entries(c).map(([k, v]) => '      ' + JSON.stringify(k) + ': ' + lines(k, v)).join(',\n') + '\n    }').join(',\n') + '\n  ]');
        fs.writeFileSync(path.join(root, OBSERVATIONS), text + '\n');
        console.log('recorded ' + OBSERVATIONS);
    }
}

/* ---------------------------------------------------------------- E: the Legend Mod adapter's message streams (golden) */
/* A seeded random collector session through the Legend Mod adapter: lives (spawned and joined),
 * packets with consumption records and eat detail of every role, births, removals, splits, pops,
 * boards with and without a credited interval, flushes, gaps of every reason, deaths with and without
 * a final packet, every life end cause, connection and world changes, multibox units, unexplained
 * cells, missing and stale detail, overflows (consumption, detail records, cells), records of another
 * life, status changes, sink errors, invalid requests, subscriptions changed inside an update, closed
 * and replaced subscriptions, the clock going back. Returns every published message, canonical. */
interface FuzzSdk { readonly e: Env; attach(adapter: TrophyGameEvidenceAdapter): Promise<unknown> }
async function fuzzRun(seed: number, steps: number, sdk?: FuzzSdk): Promise<string[]> {
    const out: string[] = [];
    let s = seed >>> 0;
    const R = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const int = (n: number): number => Math.floor(R() * n);
    const pick = <T>(a: readonly T[]): T => a[int(a.length)] as T;
    const A = lmAdapter(), clock = { t: 1000 };
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'F' + seed, mono: () => clock.t, status: () => ({ ...st }) });
    let gen = 0, sub = null as TrophySubscription | null;
    function subscribe(): void {
        if (sdk) return;
        const g = 'f' + (++gen), r = R();
        const ids = r < 0.15 ? [] : r < 0.45 ? LM_OFFERS.slice() : LM_OFFERS.filter(() => R() < 0.5);
        try {
            const next = h.adapter.subscribe({ contractMajor: R() < 0.03 ? 2 : 1, contractMinor: 1, capabilities: REQ(ids), generation: g },
                { publish(m) { out.push(g + ' ' + canon(m)); if (R() < 0.02) throw new Error('sink'); } });
            const old = sub;
            sub = next;
            if (old && R() < 0.85) old.close();
        } catch (e) { out.push(g + ' threw ' + (e as Error).message); }
    }
    let conn = 1, epoch = 1, life = 0, lives = 0, packet = 0, inc = 0;
    let cells: number[] = [];
    const rec = (o: object): void => { h.record(Object.assign({ t: clock.t, conn, life, epoch, packet: 0 }, o) as LmRecord); };
    const ownInc = (): number => cells.length && R() < 0.8 ? cells[2 * int(cells.length / 2)] as number : ++inc;
    function eats(p: number): void {
        const n = R() < 0.01 ? 260 : int(4);
        for (let k = 0; k < n; k++) {
            const victimRole = pick(['own', 'player', 'virus'] as const), eaterRole = pick(['own', 'own', 'player', 'unknown', 'other'] as const);
            h.detail({ kind: 'x.eat', packet: p, victim: victimRole === 'own' ? ownInc() : ++inc, eater: eaterRole === 'own' ? ownInc() : eaterRole === 'unknown' ? 0 : ++inc,
                victimRole, eaterRole, mass: int(800), eaterMass: pick([-1, 0, int(2000), int(2000)]), ordinary: R() < 0.5 });
        }
    }
    function consumption(p: number): void {
        const n = R() < 0.02 ? 250 + int(20) : int(5);
        for (let k = 0; k < n; k++) {
            const kind = pick(['eat', 'eat', 'loss', 'merge', 'own.added', 'own.removed'] as const);
            rec(kind === 'eat' ? { kind, packet: p, target: pick(['food', 'virus', 'ejected', 'cell', 'ownUnit']), id: k, mass: int(300), eater: 1 } :
                kind === 'loss' ? { kind, packet: p, by: pick(['cell', 'virus', 'ownUnit', 'unknown']), id: k, mass: int(300) } :
                    kind === 'merge' ? { kind, packet: p, id: k, mass: int(300), eater: 1 } : { kind, packet: p, id: k, mass: int(300) });
        }
    }
    if (sdk) {
        const outer = h.adapter;
        await sdk.attach({ descriptor: outer.descriptor, subscribe: (req, sink) => outer.subscribe(req, { publish(m) { out.push(req.generation + ' ' + canon(m)); sink.publish(m); } }) });
    }
    for (let i = 0; i < steps; i++) {
        if (i === 40) subscribe();
        if (sdk) {
            /* the SDK's slices run between updates; storage failures, UTC midnight and load bursts */
            const q = R();
            if (q < 0.1) await sdk.e.flush(R() < 0.2);
            else if (q < 0.104) sdk.e.store.mode = sdk.e.store.mode === 'ok' ? 'throw' : 'ok';
            else if (q < 0.1045 && i > steps / 2) sdk.e.wall += 86400000;
            else if (q < 0.106 && life) for (let k = 0; k < 1100; k++) {
                clock.t += 40; packet++;
                cells = [cells.length ? cells[0] as number : ++inc, 100];
                if (h.wants()) h.detail({ kind: 'x.world', packet, cells: cells.slice(), units: [], multibox: false, unexplained: false });
                rec({ kind: 'world', packet, mass: 100, cells: 1, dt: 40, fed: false });
            }
            sdk.e.mono = clock.t;
        }
        clock.t = Math.max(0, clock.t + (R() < 0.03 ? 700 + int(3500) : R() < 0.02 ? -int(60) : int(80)));
        const r = R();
        if (r < 0.04) {
            life = ++lives;
            rec({ kind: 'life.start', joined: R() < 0.3 });
            cells = [++inc, 10 + int(500)];
            if (R() < 0.3) cells.push(++inc, 10 + int(500));
        } else if (r < 0.07) {
            const cause = pick(['death', 'death', 'disconnect', 'reset', 'ineligible', 'rollover', 'stop'] as const);
            if (cause === 'death' && R() < 0.6) {
                const p = packet + 1;
                if (R() < 0.7) consumption(p);
                if (R() < 0.8) eats(p);
            }
            rec({ kind: 'life.end', cause, mass: cause === 'death' ? 0 : int(500) });
            life = 0; cells = [];
        } else if (r < 0.10) rec({ kind: 'gap', reason: pick(['stall', 'fault', 'overflow', 'invalid', 'clock']) });
        else if (r < 0.12) { if (R() < 0.5) conn++; else epoch++; }
        else if (r < 0.16) {
            rec({ kind: 'rank', rank: int(11), listed: 1 + int(10), life: R() < 0.1 ? life + 1 : life });
            const q = R();
            if (q < 0.4) rec({ kind: 'rank.time', ms: int(3000), worst: int(11), life: R() < 0.1 ? life + 1 : life });
            else if (q < 0.7) h.flush();
        } else if (r < 0.18) h.flush();
        else if (r < 0.21) {
            for (let k = 1 + int(3); k > 0; k--) if (h.wants() || R() < 0.2) h.detail({ kind: 'x.split', t: clock.t });
        } else if (r < 0.23) {
            const q = R();
            if (q < 0.5) { st.eligible = !st.eligible; st.reason = st.eligible ? '' : pick(['idle', 'assisted', 'practice'] as const); }
            else if (q < 0.75) st.scope = pick(['local', 'other', '']);
            else st.mode = pick(['agario.ffa', '']);
            if (R() < 0.8) h.statusChanged();
        } else if (r < 0.25) subscribe();
        else if (r < 0.26) { if (sub) { sub.close(); if (R() < 0.5) sub.close(); } }
        else {
            const p = ++packet;
            consumption(p);
            const detail = h.wants() || R() < 0.1;
            if (detail) eats(p);
            if (cells.length && R() < 0.2) cells.splice(2 * int(cells.length / 2), 2);
            if (R() < 0.25) for (let k = 1 + int(3); k > 0 && cells.length < 32; k--) cells.push(++inc, 10 + int(400));
            for (let k = 1; k < cells.length; k += 2) cells[k] = Math.max(1, (cells[k] as number) + int(21) - 10);
            const sent = R() < 0.01 ? cells.concat(Array.from({ length: 34 }, (_, k) => k + 1)) : R() < 0.005 ? cells.concat([1]) : cells;
            if (detail && R() > 0.05) h.detail({ kind: 'x.world', packet: R() < 0.02 ? p - 1 : p, cells: sent.slice(), units: pick([[], [], ['u2.g1.l1'], ['u2.g1.l1', 'u3.g2.l4']]), multibox: R() < 0.2, unexplained: R() < 0.1 });
            if (R() < 0.03) subscribe();
            let mass = 0;
            for (let k = 1; k < cells.length; k += 2) mass += cells[k] as number;
            rec({ kind: 'world', packet: p, mass, cells: cells.length / 2, dt: int(100), fed: false, life: R() < 0.03 ? life + 1 : life });
        }
    }
    return out;
}
const GOLDEN = 'developers/tests/fixtures/trophy-adapter-golden.json';
interface GoldenRun { readonly messages: number; readonly sha256: string }
const goldenOf = (list: readonly string[]): GoldenRun => ({ messages: list.length, sha256: crypto.createHash('sha256').update(list.join('\n')).digest('hex') });
/* the streams of the adapter before its game-general logic moved into the core's evidence builder
 * (recorded once with --record-golden from that adapter): every message of the A and D tests above
 * and of three seeded random sessions must stay identical, seq, at, generation and frozen-ness
 * included. Re-recorded once for the overlapping split requests of #143 (one cell before, one new
 * cell: a confirmed split): the only messages that changed were one transaction of fuzz-2 and one
 * of fuzz-3 (each now carries that split) and D17's new steps; January 1 and 2 through the SDK
 * (sdk-01-01, sdk-01-02) were unchanged. Re-recorded for contract 1.13.0 (#238 DC-R07): only sdk-01-01 and sdk-01-02
 * changed (a closing group's failed final write is now tried again on the scheduler's timers before the next group
 * activates, and saved when the store recovered); the adapter streams (existing, fuzz-1..3) were unchanged */
async function equivalenceTests(existing: readonly string[]): Promise<void> {
    const runs: Record<string, GoldenRun> = { existing: goldenOf(existing) };
    let records = 0;
    for (const seed of [1, 2, 3]) {
        runs['fuzz-' + seed] = goldenOf(await fuzzRun(seed, 3000));
        records += 3000;
    }
    /* the same sessions through the SDK on January 1 and 2: the adapter stream, every day message
     * with its mask, the stored records (checkpoints, stages), the awards and the diagnostics */
    for (const i of [0, 1]) {
        const C = core(), day = await loadCandidate(C, i), log: string[] = [];
        const spy: TrophyGroupedDay = Object.freeze({
            ...day,
            create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
                const m = day.create(cp);
                return { acceptMask(msg) { const r = m.acceptMask(msg); log.push(canon(msg) + '=' + r); return r; }, checkpoint: () => m.checkpoint(), progress: s => m.progress(s), resetContinuity: () => m.resetContinuity() };
            }
        });
        const e = env(date => date === day.date ? spy : null);
        e.wall = Date.UTC(2026, 0, i + 1, 12);
        let att: TrophyAttachment | null = null;
        const out = await fuzzRun(10 + i, 3000, { e, async attach(adapter) { att = await C.create(e.P).attach(adapter); await (att as TrophyAttachment).ready; await e.flush(); } });
        records += 3000;
        e.store.mode = 'ok';
        await e.flush(true);
        if (att) await detachAll(att, e);
        const d = att ? (att as TrophyAttachment).diagnostics() : null;
        const ids = e.announced.map(a => a.id);
        check('E2 ' + day.date + ' through the SDK with storage failures, midnights and scope changes: every announced award is stored and announced once (' + ids.length + ')',
            new Set(ids).size === ids.length && ids.every(id => e.store.awardMap.has(id)), ids);
        runs['sdk-' + day.date] =goldenOf(out.concat(log, [...e.store.days.values()].map(canon), [...e.store.awardMap.values()].map(canon), e.announced.map(canon), [canon(d)]));
    }
    if (process.argv.indexOf('--record-golden') >= 0) {
        fs.writeFileSync(path.join(root, GOLDEN), JSON.stringify({ about: 'node developers/tests/trophy-sdk.js --record-golden: the Legend Mod adapter message streams of check E1', runs }, null, 2) + '\n');
        console.log('recorded ' + GOLDEN);
    }
    const golden = (json(GOLDEN) as { runs: Record<string, GoldenRun> }).runs;
    const differ = Object.keys(runs).filter(k => JSON.stringify(runs[k]) !== JSON.stringify(golden[k]));
    check('E1 the Legend Mod adapter publishes exactly the recorded streams, and the SDK delivers, stores and awards exactly the recorded results (' + Object.values(runs).reduce((n, r) => n + r.messages, 0) +
        ' lines: the A and D tests, ' + records + ' seeded random steps, January 1 and 2 through the SDK)',
        differ.length === 0 && Object.keys(golden).length === Object.keys(runs).length, differ.map(k => [k, runs[k], golden[k]]));
}
/* ---------------------------------------------------------------- J: January 2 popsplit detection coverage (#143) */
/* Seeded synthetic popsplits through the Legend Mod adapter, the SDK and the published January 2 day,
 * one life per variant (sdk/adapters/legend-mod/COVERAGE-01-02.md quotes the numbers asserted here).
 * A model of the network, not a capture: the server sends one update per 40 ms tick; an update
 * reaches the client `down` ms later plus 0..jitter ms, in order (a late update holds back the later
 * ones); a split request sent at s reaches the server up ms later and acts at the next tick. The
 * collector's stall rule (live-game.ts commit: a gap 'stall' when the receipt interval exceeds
 * min(GAP_MAX, max(GAP_MIN, 6 x cadence))) is applied as the collector does. Own cells, eats and
 * requests are what the collector hands the adapter (x.eat, x.world, x.split, world). */
interface J2Tick { readonly cells: readonly number[]; readonly eats: readonly EatX[] }
interface J2Plan { readonly ticks: readonly J2Tick[]; readonly requests: readonly number[]; readonly r: readonly number[]; readonly multibox?: boolean; readonly units?: readonly string[]; readonly idle?: boolean }
type J2Rng = () => number;
const J2_TICK = 40, J2_JITTER = 150;
function j2Rng(seed: number): J2Rng { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const j2Int = (R: J2Rng, lo: number, hi: number): number => lo + Math.floor(R() * (hi - lo + 1));
/* the receipt time of every tick's update */
function j2Receipts(R: J2Rng, down: number, spike?: { tick: number; ms: number }): number[] {
    const r: number[] = [];
    let last = 0;
    for (let k = 0; k < 120; k++) { last = Math.max(last, k * J2_TICK + down + j2Int(R, 0, J2_JITTER) + (spike && spike.tick === k ? spike.ms : 0)); r.push(last); }
    return r;
}
/* the send time of a request that acts at server tick k */
const j2Request = (R: J2Rng, k: number, up: number): number => k * J2_TICK - up - j2Int(R, 0, J2_TICK - 1);
type J2Variant = 'direct' | 'fragment' | 'fragment-first' | 'reenter' | 'unseen-pop' | 'reenter-before-pop' | 'other-target' | 'remote-only' | 'remote-after-split' | 'self-merge' | 'unknown-loss' | 'own-pop' | 'second-pop';
interface J2Shape { b: number; k1: number; k2?: number; bait: number; pop: number; cap: number; v?: J2Variant; kv?: number }
/* the server's ticks of one popsplit: own cells b+1.. (one cell of 2000, of 4000 for a double), the
 * enemy E = b+100 (1500 before the sacrifice), a fragment b+101, E seen again as a new object b+110,
 * the virus b+900. k1 (and k2): the split ticks (k2 === k1: both in one tick); bait: E eats the last
 * child; pop: E eats the virus; cap: an own cell eats E's piece (600) */
function j2Ticks(o: J2Shape): J2Tick[] {
    const b = o.b, v = o.v || 'direct', E = b + 100, dbl = o.k2 !== undefined;
    const own = new Map<number, number>([[b + 1, dbl ? 4000 : 2000]]);
    if (v === 'unknown-loss') own.set(b + 3, 30);
    const steps = new Map<number, EatX[]>(), cellsAt = new Map<number, number[]>();
    const snap = (): number[] => [...own].flat();
    const at = (k: number, eats: EatX[]): void => { steps.set(k, (steps.get(k) || []).concat(eats)); cellsAt.set(k, snap()); };
    let child = b + 2, childMass = 1000, capturer = b + 1;
    if (v === 'own-pop' && o.kv !== undefined) {
        /* an own cell pops on a virus before the split: its piece b+5 is the capturer */
        own.set(b + 1, 1050); own.set(b + 5, 1050);
        at(o.kv, [eatX(b + 950, b + 1, 'virus', 'own', 100, 2000)]);
        own.set(b + 1, 525); own.set(b + 2, 525); childMass = 525; capturer = b + 5;
        at(o.k1, []);
    } else if (v !== 'remote-only') {
        if (dbl && o.k2 !== o.k1) { own.set(b + 1, 2000); own.set(b + 2, 2000); at(o.k1, []); }
        if (dbl) { own.set(b + 1, 1000); own.set(b + 2, 1000); own.set(b + 3, 1000); own.set(b + 4, 1000); child = b + 4; at(o.k2 as number, []); }
        else { own.set(b + 1, 1000); own.set(b + 2, 1000); at(o.k1, []); }
        /* a second request that never acts, then an own cell pops on a virus (new cells b+7) */
        if (v === 'second-pop') { own.set(b + 1, 550); own.set(b + 7, 550); at(o.k1 + 2, [eatX(b + 960, b + 1, 'virus', 'own', 100, 1000)]); }
    }
    if (v === 'self-merge') { own.set(b + 1, (own.get(b + 1) as number) + childMass); own.delete(child); at(o.bait, [eatX(child, b + 1, 'own', 'own', childMass, own.get(b + 1) as number - childMass)]); }
    else if (v !== 'remote-only' && v !== 'remote-after-split') { own.delete(child); at(o.bait, [eatX(child, E, 'own', 'player', childMass, 1500)]); }
    const popper = v === 'reenter-before-pop' || v === 'other-target' ? b + 110 : E;
    if (v === 'unknown-loss') { own.delete(b + 3); at(o.pop, [eatX(b + 3, 0, 'own', 'unknown', 30)]); }
    if (v !== 'unseen-pop') at(o.pop, [eatX(b + 900, popper, 'virus', 'player', 100, 1500 + childMass, true)]);
    const capture = (victim: number, mass: number, k: number): void => {
        const m = own.get(capturer) as number;
        own.set(capturer, m + mass);
        at(k, [eatX(victim, capturer, 'player', 'own', mass, m)]);
    };
    if (v === 'fragment-first') { capture(b + 101, 300, o.cap); capture(E, 600, o.cap + 3); }
    else capture(v === 'fragment' ? b + 101 : v === 'reenter' || v === 'reenter-before-pop' || v === 'other-target' ? b + 110 : E, 600, o.cap);
    const last = Math.max(...cellsAt.keys()) + 3, ticks: J2Tick[] = [];
    let cells = [b + 1, dbl ? 4000 : 2000].concat(v === 'unknown-loss' ? [b + 3, 30] : []);
    for (let k = 0; k <= last; k++) { const c = cellsAt.get(k); if (c) cells = c; ticks.push({ cells, eats: steps.get(k) || [] }); }
    return ticks;
}
interface J2Session { readonly h: LmHandle; readonly st: LmStatus; readonly clock: { t: number }; readonly e: Env; readonly att: TrophyAttachment; machine: TrophyDayMachine | null; life: number; packet: number; T: number }
async function j2Session(): Promise<J2Session> {
    const C = core(), A = lmAdapter(), day = await loadCandidate(C, 1);
    const s = { machine: null as TrophyDayMachine | null };
    const spy: TrophyGroupedDay = Object.freeze({ ...day, create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine { const m = day.create(cp); s.machine = m; return m; } });
    const e = env(date => date === day.date ? spy : null);
    e.wall = Date.UTC(2026, 0, 2, 12);
    const clock = { t: 0 }, st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'J', mono: () => clock.t, status: () => ({ ...st }) });
    const att = await C.create(e.P).attach(h.adapter);
    await att.ready;
    await e.flush();
    return Object.assign(s, { h, st, clock, e, att, life: 0, packet: 0, T: 10000 });
}
const j2Counts = (s: J2Session): { pops: number; doubles: number } => {
    const d = s.machine ? s.machine.checkpoint().data as unknown as Record<string, number> : { pops: 0, doubles: 0 };
    return { pops: d['pops'] as number, doubles: d['doubles'] as number };
};
/* one plan as one life; the popsplits and double popsplits the day credited for it */
async function j2Run(s: J2Session, p: J2Plan): Promise<{ pops: number; doubles: number; stalls: number }> {
    const before = j2Counts(s), T = s.T, life = ++s.life, h = s.h;
    const rec = (t: number, o: object): void => { s.clock.t = T + t; h.record(Object.assign({ t: T + t, conn: 1, life, epoch: 1, packet: 0 }, o) as LmRecord); };
    if (p.idle) { s.st.eligible = false; s.st.reason = 'idle'; }
    rec(-200, { kind: 'life.start', joined: false });
    /* receipts before requests at the same time */
    const events: [number, number, number][] = p.ticks.map((_, k) => [p.r[k] as number, 0, k] as [number, number, number]).concat(p.requests.map((t, i) => [t, 1, i] as [number, number, number]));
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    let lastT = 0, cadence = J2_TICK, end = 0, stalls = 0;
    for (const [t, kind, k] of events) {
        end = Math.max(end, t);
        if (kind === 1) { s.clock.t = T + t; h.detail({ kind: 'x.split', t: T + t }); continue; }
        const tick = p.ticks[k] as J2Tick, packet = ++s.packet;
        for (const x of tick.eats) h.detail(Object.assign({ kind: 'x.eat' as const, packet }, x));
        h.detail({ kind: 'x.world', packet, cells: tick.cells.slice(), units: (p.units || []).slice(), multibox: !!p.multibox, unexplained: false });
        let dt = 0;
        if (lastT) {
            const delta = t - lastT;
            if (delta >= 0 && delta <= Math.min(1000, Math.max(250, 6 * cadence))) { dt = delta; cadence += (delta - cadence) * 0.1; }
            else { stalls++; rec(t, { kind: 'gap', reason: 'stall' }); }
        }
        lastT = t;
        let mass = 0;
        for (let i = 1; i < tick.cells.length; i += 2) mass += tick.cells[i] as number;
        rec(t, { kind: 'world', packet, mass, cells: tick.cells.length / 2, dt, fed: false });
    }
    rec(end + 5, { kind: 'life.end', cause: 'reset', mass: 0 });
    if (p.idle) { s.st.eligible = true; s.st.reason = ''; h.statusChanged(); }
    s.T += end + 5000;
    await s.e.flush();
    const after = j2Counts(s);
    return { pops: after.pops - before.pops, doubles: after.doubles - before.doubles, stalls };
}
/* a network and one popsplit shape; extra: plan fields */
function j2Net(R: J2Rng, spike?: { tick: number; ms: number }): { up: number; r: number[] } {
    const up = j2Int(R, 20, 100), down = j2Int(R, 20, 100);
    return { up, r: j2Receipts(R, down, spike) };
}
async function popsplitCoverageTests(): Promise<void> {
    const started = Date.now(), s = await j2Session();
    let variants = 0;
    const b = (): number => (variants + 1) * 1000;
    /* T: true positives. A single popsplit with every phase well inside its window; a clean double:
     * the second request goes out 1..200 ms after the first split's cells arrived */
    let R = j2Rng(201), single = 0, singleN = 0, dbl = 0, dblN = 0;
    for (let i = 0; i < 60; i++, variants++) {
        const n = j2Net(R), k1 = 5, bait = k1 + j2Int(R, 5, 25), pop = bait + j2Int(R, 3, 20), cap = pop + j2Int(R, 3, 30);
        const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap }), requests: [j2Request(R, k1, n.up)], r: n.r });
        singleN++; if (got.pops === 1 && got.doubles === 0) single++;
    }
    for (let i = 0; i < 60; i++, variants++) {
        const n = j2Net(R), k1 = 5, s1 = j2Request(R, k1, n.up), s2 = (n.r[k1] as number) + j2Int(R, 1, 200), k2 = Math.ceil((s2 + n.up) / J2_TICK);
        const bait = k2 + j2Int(R, 2, 5), pop = bait + j2Int(R, 3, 15), cap = pop + j2Int(R, 3, 20);
        const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, k2, bait, pop, cap }), requests: [s1, s2], r: n.r });
        dblN++; if (got.pops === 1 && got.doubles === 1) dbl++;
    }
    check('J1 January 2 true positives: every single popsplit (' + single + '/' + singleN + ') and every clean double popsplit, second request after the first split\'s cells (' + dbl + '/' + dblN + '), is credited',
        single === 60 && dbl === 60, [single, dbl]);

    /* O: overlapping split intents. A double with the second request g ms after the first (0..880,
     * step 40: the double split hotkey's default 40, the popsplit hotkey's 200); a single popsplit with
     * a second request the server ignores (a stray intent) g ms later. Overlapping: the second request
     * went out before the first split's cells arrived; same tick: both splits acted in one server tick,
     * so their cells arrive in one update */
    R = j2Rng(202);
    const ov = { n: 0, overlap: 0, sameTick: 0, pops: 0, doubles: 0, wrong: 0 }, st = { n: 0, overlap: 0, pops: 0, doubles: 0, wrong: 0 };
    const at40 = { n: 0, pops: 0 }, at200 = { n: 0, pops: 0 };
    for (let g = 0; g <= 880; g += 40) for (let i = 0; i < 8; i++) {
        let n = j2Net(R), k1 = 5, s1 = j2Request(R, k1, n.up), s2 = s1 + g, k2 = Math.max(k1, Math.ceil((s2 + n.up) / J2_TICK));
        let bait = k2 + j2Int(R, 2, 5), pop = bait + j2Int(R, 3, 15), cap = pop + j2Int(R, 3, 20);
        let overlap = s2 < (n.r[k1] as number);
        let got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, k2, bait, pop, cap }), requests: [s1, s2], r: n.r });
        variants++; ov.n++; if (overlap) ov.overlap++; if (k2 === k1) ov.sameTick++;
        ov.pops += got.pops; ov.doubles += got.doubles;
        if (got.pops !== (k2 === k1 ? 0 : 1) || got.doubles !== got.pops) ov.wrong++;
        if (g === 40) { at40.n++; at40.pops += got.pops; }
        if (g === 200) { at200.n++; at200.pops += got.pops; }
        n = j2Net(R); s1 = j2Request(R, k1, n.up); s2 = s1 + g;
        bait = k1 + j2Int(R, 5, 25); pop = bait + j2Int(R, 3, 15); cap = pop + j2Int(R, 3, 20);
        overlap = s2 < (n.r[k1] as number);
        got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap }), requests: [s1, s2], r: n.r });
        variants++; st.n++; if (overlap) st.overlap++;
        st.pops += got.pops; st.doubles += got.doubles;
        if (got.pops !== 1 || got.doubles !== 0) st.wrong++;
    }
    /* the numbers of COVERAGE-01-02.md: a change that moves them must update it */
    check('J2 overlapping split intents: a double is credited exactly when its two splits\' cells arrived in different updates (' + ov.doubles + '/' + ov.n + ' doubles; ' + ov.overlap +
        ' overlapping; ' + ov.sameTick + ' in one server tick: neither a double nor a single popsplit; gap 40 ms ' + at40.pops + '/' + at40.n + ', 200 ms ' + at200.pops + '/' + at200.n + '); a stray request is never a second split (single popsplits ' + st.pops + '/' + st.n + ', ' + st.overlap + ' overlapping, doubles ' + st.doubles + ')',
        ov.wrong === 0 && st.wrong === 0 && JSON.stringify([ov, st, at40, at200]) === JSON.stringify([{ n: 184, overlap: 51, sameTick: 8, pops: 176, doubles: 176, wrong: 0 }, { n: 184, overlap: 45, pops: 184, doubles: 0, wrong: 0 }, { n: 8, pops: 8 }, { n: 8, pops: 8 }]), [ov, st, at40, at200]);

    /* I: the same target incarnation. 12 seeded networks per variant */
    R = j2Rng(203);
    const inc: Record<string, number> = {};
    for (const v of ['direct', 'fragment-first', 'fragment', 'reenter', 'reenter-before-pop', 'unseen-pop'] as const) {
        inc[v] = 0;
        for (let i = 0; i < 12; i++, variants++) {
            const n = j2Net(R), k1 = 5, bait = k1 + j2Int(R, 5, 25), pop = bait + j2Int(R, 3, 15), cap = pop + j2Int(R, 3, 20);
            inc[v] += (await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap, v }), requests: [j2Request(R, k1, n.up)], r: n.r })).pops;
        }
    }
    check('J3 the same target incarnation: credited when the enemy cell that ate the child is the one captured (direct ' + inc['direct'] + '/12, a fragment captured first ' + inc['fragment-first'] + '/12); never when only another incarnation is captured (fragment ' + inc['fragment'] + '/12, seen again as a new object ' + inc['reenter'] + '/12, before its pop ' + inc['reenter-before-pop'] + '/12) or its virus eat was not seen (' + inc['unseen-pop'] + '/12)',
        JSON.stringify(inc) === JSON.stringify({ direct: 12, 'fragment-first': 12, fragment: 0, reenter: 0, 'reenter-before-pop': 0, 'unseen-pop': 0 }), inc);

    /* W: receipt timing. Split latency (request to the cells' receipt) around splitMs; each day window
     * with the server's interval around its edge; one late update (a spike) during an attempt */
    R = j2Rng(204);
    const lat = { n: 0, within: 0, pops: 0, wrong: 0 };
    for (let X = 800; X <= 1200; X += 50) for (let i = 0; i < 6; i++, variants++) {
        const up = 50, down = X - 145, r = j2Receipts(R, down), k1 = 5, s1 = j2Request(R, k1, up);
        const bait = k1 + j2Int(R, 5, 15), pop = bait + j2Int(R, 3, 10), cap = pop + j2Int(R, 3, 10);
        const within = (r[k1] as number) - s1 <= 1000;
        const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap }), requests: [s1], r });
        lat.n++; if (within) lat.within++; lat.pops += got.pops; if (got.pops !== (within ? 1 : 0)) lat.wrong++;
    }
    const edge = async (name: 'bait' | 'pop' | 'cap', limit: number, from: number, to: number): Promise<{ n: number; inside: number; insideLost: number; outsideCredited: number; pops: number; wrong: number }> => {
        const o = { n: 0, inside: 0, insideLost: 0, outsideCredited: 0, pops: 0, wrong: 0 };
        for (let dk = from; dk <= to; dk++) for (let i = 0; i < 6; i++, variants++) {
            const n = j2Net(R), k1 = 5;
            const bait = k1 + (name === 'bait' ? dk : j2Int(R, 5, 15)), pop = bait + (name === 'pop' ? dk : j2Int(R, 3, 10)), cap = pop + (name === 'cap' ? dk : j2Int(R, 3, 10));
            const a = name === 'bait' ? k1 : name === 'pop' ? bait : pop, z = name === 'bait' ? bait : name === 'pop' ? pop : cap;
            const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap }), requests: [j2Request(R, k1, n.up)], r: n.r });
            const inside = dk * J2_TICK <= limit, received = (n.r[z] as number) - (n.r[a] as number) <= limit;
            o.n++; o.pops += got.pops;
            if (inside) { o.inside++; if (!got.pops) o.insideLost++; } else if (got.pops) o.outsideCredited++;
            if (got.pops !== (received ? 1 : 0)) o.wrong++;
        }
        return o;
    };
    const wb = await edge('bait', 1500, 33, 42), wp = await edge('pop', 1200, 26, 35), wc = await edge('cap', 2000, 46, 55);
    const spike = { n: 0, stalls: 0, pops: 0, wrong: 0 };
    for (let ms = 0; ms <= 400; ms += 50) for (let i = 0; i < 6; i++, variants++) {
        const k1 = 5, bait = k1 + j2Int(R, 5, 15), pop = bait + 6, cap = pop + j2Int(R, 3, 10);
        const n = j2Net(R, { tick: bait + 2, ms });
        const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop, cap }), requests: [j2Request(R, k1, n.up)], r: n.r });
        spike.n++; if (got.stalls) spike.stalls++; spike.pops += got.pops; if (got.pops !== (got.stalls ? 0 : 1)) spike.wrong++;
    }
    const edgeText = (o: typeof wb): string => o.pops + '/' + o.n + ': ' + o.insideLost + ' of ' + o.inside + ' inside lost, ' + o.outsideCredited + ' outside credited';
    check('J4 receipt timing: a split is confirmed exactly when its cells arrived within 1000 ms of its request (' + lat.pops + '/' + lat.n + '); each day window is measured on receipt times, so jitter moves a sequence near its edge either way (bait ' +
        edgeText(wb) + '; virus ' + edgeText(wp) + '; capture ' + edgeText(wc) + '); a late update over the collector\'s stall limit ends the attempt (' + spike.pops + '/' + spike.n + ', ' + spike.stalls + ' stalls)',
        lat.wrong + wb.wrong + wp.wrong + wc.wrong + spike.wrong === 0 && JSON.stringify([lat, wb, wp, wc, spike]) === JSON.stringify([{ n: 54, within: 25, pops: 25, wrong: 0 },
            { n: 60, inside: 30, insideLost: 3, outsideCredited: 4, pops: 31, wrong: 0 }, { n: 60, inside: 30, insideLost: 3, outsideCredited: 2, pops: 29, wrong: 0 },
            { n: 60, inside: 30, insideLost: 7, outsideCredited: 2, pops: 25, wrong: 0 }, { n: 54, stalls: 29, pops: 25, wrong: 0 }]), [lat, wb, wp, wc, spike]);

    /* X: other classes. An own virus pop within popMs before the split's cells; Multibox in use (a
     * unit alive, a unit closed less than 60 s ago); an own cell lost to an eater out of view */
    R = j2Rng(205);
    const pop = { n: 0, near: 0, pops: 0, wrong: 0 };
    for (let d = 1; d <= 20; d++) for (let i = 0; i < 3; i++, variants++) {
        const n = j2Net(R), k1 = 25, kv = k1 - d, bait = k1 + j2Int(R, 5, 15), pp = bait + j2Int(R, 3, 10), cap = pp + j2Int(R, 3, 10);
        const near = (n.r[k1] as number) - (n.r[kv] as number) <= 500;
        const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, kv, bait, pop: pp, cap, v: 'own-pop' }), requests: [j2Request(R, k1, n.up)], r: n.r });
        pop.n++; if (near) pop.near++; pop.pops += got.pops; if (got.pops !== (near ? 0 : 1)) pop.wrong++;
    }
    const other: Record<string, number> = { unit: 0, linger: 0, unknown: 0 };
    for (const v of ['unit', 'linger', 'unknown'] as const) for (let i = 0; i < 12; i++, variants++) {
        const n = j2Net(R), k1 = 5, bait = k1 + j2Int(R, 5, 25), pp = bait + j2Int(R, 3, 15), cap = pp + j2Int(R, 3, 20);
        other[v] += (await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop: pp, cap, v: v === 'unknown' ? 'unknown-loss' : 'direct' }), requests: [j2Request(R, k1, n.up)], r: n.r,
            multibox: v !== 'unknown', units: v === 'unit' ? ['u2.g1.l1'] : [] })).pops;
    }
    check('J5 other false negatives: an own virus pop within 500 ms before the split\'s cells (' + pop.pops + '/' + pop.n + ', ' + pop.near + ' within), Multibox in use (a unit ' + other['unit'] + '/12, closed under 60 s ' + other['linger'] + '/12), an own cell lost out of view during the attempt (' + other['unknown'] + '/12)',
        JSON.stringify(pop) === JSON.stringify({ n: 60, near: 36, pops: 24, wrong: 0 }) &&JSON.stringify(other) === JSON.stringify({ unit: 0, linger: 0, unknown: 0 }), [pop, other]);

    /* N: what must stay negative, each with the true positive's timing */
    R = j2Rng(206);
    const neg: Record<string, number> = {};
    for (const v of ['remote-only', 'remote-after-split', 'other-target', 'unit-feed', 'unit-closed', 'self-merge', 'spectator', 'second-pop'] as const) {
        neg[v] = 0;
        for (let i = 0; i < 12; i++, variants++) {
            const n = j2Net(R), k1 = 5, bait = k1 + j2Int(R, 5, 25), pp = bait + j2Int(R, 3, 15), cap = pp + j2Int(R, 3, 20);
            const shape: J2Variant = v === 'unit-feed' || v === 'unit-closed' || v === 'spectator' ? 'direct' : v, s1 = j2Request(R, k1, n.up);
            const got = await j2Run(s, { ticks: j2Ticks({ b: b(), k1, bait, pop: pp, cap, v: shape }), requests: v === 'second-pop' ? [s1, s1 + 40] : [s1], r: n.r,
                multibox: v === 'unit-feed' || v === 'unit-closed', units: v === 'unit-feed' ? ['u2.g1.l1'] : [], idle: v === 'spectator' });
            neg[v] += got.pops + got.doubles;
        }
    }
    const d = s.att.diagnostics();
    await detachAll(s.att, s.e);
    check('J6 never credited: a remote-player-only popsplit matched in time with a local request, a remote popsplit after an own split, another enemy cell popping and captured, an own Multibox unit eating the child (alive or closed under 60 s), an own cell eating the child, the whole sequence while not playing (spectating), a second request that never acts followed by an own virus pop\'s cells: 0 of 12 each',
        Object.values(neg).every(x => x === 0) && Object.keys(neg).length === 8, neg);
    check('J7 the ' + variants + ' coverage lives run through the SDK without a fault or a rejected message (' + (Date.now() - started) + ' ms)',
        d.counters.faults === 0 && d.counters.malformed === 0 && d.counters.stale === 0 && d.counters.duplicate === 0, d.counters);
}
/* ---------------------------------------------------------------- F: the observation families (contract 1.3.0) */
const FAMILY_ORDER = 'records,detail,source,units,own-cells,cell-deltas,consumption,input,party,clan-ffa,dyinglight,strategy-local';
/* F7: one story in two engine shapes, each reporting the families itself. The story: a spawn with
 * five cells in view (own O, enemies E1 and E2, a pellet, a remote R); O eats the pellet, E1 eats E2,
 * O and E1 move, R leaves the view; E1 eats O (the death). Codes as observations.md "Families" */
type FamCell = { type: number; own: boolean; x: number; y: number; r: number; m: number };
const FAM_STORY: readonly FamCell[] = [
    { type: 1, own: true, x: 0, y: 0, r: 100, m: 100 }, { type: 1, own: false, x: 500, y: 0, r: 72, m: 52 }, { type: 1, own: false, x: 520, y: 0, r: 40, m: 16 },
    { type: 4, own: false, x: 5, y: 0, r: 10, m: 1 }, { type: 1, own: false, x: 900, y: 900, r: 30, m: 9 }];
function famRun(C: TrophySdkGlobal, shape: 'a' | 'b'): { msgs: TrophyEvidenceMessage[]; canonical: string } {
    const clock = { at: 1000 }, msgs: TrophyEvidenceMessage[] = [], st: StoryStatus = { eligible: true, reason: '' };
    const B = storyBuilder(C, 'fam-' + shape, 'H', clock, st);
    B.adapter.subscribe({
        contractMajor: 1, contractMinor: 3, generation: 'g',
        capabilities: REQ(['combat.eats', 'consumption.own', 'lifecycle', 'observe.cell-deltas', 'observe.consumption', 'observe.own-cells', 'observe.source', 'ownership', 'world.cells', 'world.mass'])
    }, { publish(m) { msgs.push(m); } });
    const h = (p: number): TrophyObservationHeader => ({ t: clock.at, connection: 1, epoch: 1, life: 1, packet: p });
    B.observe({ kind: 'source', game: 'story', protocol: 'v1', mode: 'story', cellsMax: 16, features: ['split'], border: [0, 0, 1000, 1000] });
    B.observe({ ...h(0), kind: 'life.start', joined: false });
    if (shape === 'a') famShapeA(B, h, clock); else famShapeB(B, h, clock);
    B.observe({ ...h(0), kind: 'life.end', cause: 'death' });
    /* tokens renamed by first appearance */
    const names = new Map<string, string>();
    const walk = (v: unknown): unknown => {
        if (typeof v === 'string') { if (v.indexOf('H.') !== 0) return v; if (!names.has(v)) names.set(v, 't' + names.size); return names.get(v); }
        if (Array.isArray(v)) return v.map(walk);
        if (!v || typeof v !== 'object') return v;
        const o: Record<string, unknown> = {};
        for (const k of Object.keys(v)) o[k] = walk((v as Record<string, unknown>)[k]);
        return o;
    };
    return { msgs, canonical: JSON.stringify(msgs.map(walk)) };
}
/* shape A: numeric wire ids 1-5 are its incarnations; the engine calls eat() per record before the
 * victim goes, put() per applied record and left() per removal; flat arrays as the families */
function famShapeA(B: TrophyEvidenceBuilder, h: (p: number) => TrophyObservationHeader, clock: { at: number }): void {
    const world = new Map<number, FamCell>();
    let deltas: number[] = [], eats: number[] = [];
    const row = (id: number, change: number): void => { const c = world.get(id) as FamCell; deltas.push(id, change, c.type, c.own ? 1 : 0, c.x, c.y, c.r, c.m); };
    const put = (id: number, c: FamCell): void => { const add = !world.has(id); world.set(id, c); row(id, add ? 1 : 2); };
    const left = (id: number): void => { row(id, 3); world.delete(id); };
    const eat = (p: number, eater: number, victim: number): void => {
        const e = world.get(eater) as FamCell, v = world.get(victim) as FamCell;
        if (e.own && v.type === 4) B.observe({ ...h(p), kind: 'eat', target: 'food', mass: v.m });
        if (v.own) {
            B.observe({ ...h(p), kind: 'loss', by: 'cell', mass: v.m });
            B.observe({ kind: 'eat.detail', packet: p, victim, eater, victimRole: 'own', eaterRole: 'player', mass: v.m, eaterMass: e.m, ordinary: false });
        }
        if (v.type !== 4) eats.push(victim, eater, v.type, e.type, v.own ? 1 : 0, e.own ? 1 : 0, v.m, e.m, v.x, v.y, e.x, e.y);
        row(victim, 4);
        world.delete(victim);
    };
    const commit = (p: number): void => {
        clock.at += 40;
        B.observe({ kind: 'eats', packet: p, eats, overflow: false });
        B.observe({ kind: 'cell.deltas', packet: p, deltas, overflow: false });
        const own = [...world].filter(([, c]) => c.own);
        if (own.length) {
            B.observe({ kind: 'own.cells', packet: p, cells: own.flatMap(([id, c]) => [id, c.x, c.y, c.r, c.m]) });
            B.observe({ kind: 'cells', packet: p, cells: own.flatMap(([id, c]) => [id, c.m]), units: [], remoteUnproven: false, unexplained: false });
            B.observe({ ...h(p), kind: 'world', mass: own.reduce((n, [, c]) => n + c.m, 0), count: own.length, intervalMs: 40 });
        }
        deltas = []; eats = [];
    };
    FAM_STORY.forEach((c, i) => put(i + 1, c));
    commit(1);
    eat(2, 1, 4); eat(2, 2, 3);
    put(1, { ...FAM_STORY[0] as FamCell, x: 10, r: 100.5, m: 101 }); put(2, { ...FAM_STORY[1] as FamCell, x: 480 }); left(5);
    commit(2);
    eat(3, 2, 1);
    commit(3);
}
/* shape B: string entity ids with an owner account; each tick is an event log the translator walks
 * after the engine ran it, numbering entities by first sight (its own incarnation counter) */
function famShapeB(B: TrophyEvidenceBuilder, h: (p: number) => TrophyObservationHeader, clock: { at: number }): void {
    interface Ent { kind: 'player' | 'pellet'; owner: string | null; pos: readonly [number, number]; radius: number; mass: number }
    type Ev = { e: 'seen' | 'moved'; id: string; ent: Ent } | { e: 'gone'; id: string } | { e: 'ate'; by: string; id: string };
    const me = 'acct-1', ents = new Map<string, Ent>(), inc = new Map<string, number>();
    const num = (id: string): number => { let k = inc.get(id); if (k === undefined) { k = inc.size + 1; inc.set(id, k); } return k; };
    const code = (x: Ent): number => x.kind === 'pellet' ? 4 : 1, mine = (x: Ent): number => x.owner === me ? 1 : 0;
    const ent = (c: FamCell, owner: string | null): Ent => ({ kind: c.type === 4 ? 'pellet' : 'player', owner, pos: [c.x, c.y], radius: c.r, mass: c.m });
    const tick = (p: number, log: readonly Ev[]): void => {
        clock.at += 40;
        const changed: number[] = [], eaten: number[] = [];
        for (const ev of log) {
            if (ev.e === 'ate') {
                const by = ents.get(ev.by) as Ent, v = ents.get(ev.id) as Ent;
                if (by.owner === me && v.kind === 'pellet') B.observe({ ...h(p), kind: 'eat', target: 'food', mass: v.mass });
                if (v.owner === me) {
                    B.observe({ ...h(p), kind: 'loss', by: 'cell', mass: v.mass });
                    B.observe({ kind: 'eat.detail', packet: p, victim: num(ev.id), eater: num(ev.by), victimRole: 'own', eaterRole: 'player', mass: v.mass, eaterMass: by.mass, ordinary: false });
                }
                if (v.kind !== 'pellet') eaten.push(num(ev.id), num(ev.by), code(v), code(by), mine(v), mine(by), v.mass, by.mass, v.pos[0], v.pos[1], by.pos[0], by.pos[1]);
                changed.push(num(ev.id), 4, code(v), mine(v), v.pos[0], v.pos[1], v.radius, v.mass);
                ents.delete(ev.id);
            } else if (ev.e === 'gone') {
                const v = ents.get(ev.id) as Ent;
                changed.push(num(ev.id), 3, code(v), mine(v), v.pos[0], v.pos[1], v.radius, v.mass);
                ents.delete(ev.id);
            } else {
                ents.set(ev.id, ev.ent);
                changed.push(num(ev.id), ev.e === 'seen' ? 1 : 2, code(ev.ent), mine(ev.ent), ev.ent.pos[0], ev.ent.pos[1], ev.ent.radius, ev.ent.mass);
            }
        }
        B.observe({ kind: 'eats', packet: p, eats: eaten, overflow: false });
        B.observe({ kind: 'cell.deltas', packet: p, deltas: changed, overflow: false });
        const own = [...ents].filter(([, x]) => x.owner === me);
        if (!own.length) return;
        B.observe({ kind: 'own.cells', packet: p, cells: own.flatMap(([id, x]) => [num(id), x.pos[0], x.pos[1], x.radius, x.mass]) });
        B.observe({ kind: 'cells', packet: p, cells: own.flatMap(([id, x]) => [num(id), x.mass]), units: [], remoteUnproven: false, unexplained: false });
        B.observe({ ...h(p), kind: 'world', mass: own.reduce((n, [, x]) => n + x.mass, 0), count: own.length, intervalMs: 40 });
    };
    const ids = ['me#0', 'foe-a#3', 'foe-b#8', 'pellet#41', 'far#2'], owners = [me, 'acct-7', 'acct-9', null, 'acct-4'];
    tick(1, FAM_STORY.map((c, i) => ({ e: 'seen' as const, id: ids[i] as string, ent: ent(c, owners[i] as string | null) })));
    tick(2, [{ e: 'ate', by: 'me#0', id: 'pellet#41' }, { e: 'ate', by: 'foe-a#3', id: 'foe-b#8' },
        { e: 'moved', id: 'me#0', ent: ent({ ...FAM_STORY[0] as FamCell, x: 10, r: 100.5, m: 101 }, me) }, { e: 'moved', id: 'foe-a#3', ent: ent({ ...FAM_STORY[1] as FamCell, x: 480 }, 'acct-7') },
        { e: 'gone', id: 'far#2' }]);
    tick(3, [{ e: 'ate', by: 'foe-a#3', id: 'me#0' }]);
}
/* p50 / p95 / p99 / max of a list of milliseconds, rounded to 0.1 microsecond */
function quantiles(ms: number[]): string {
    const s = ms.slice().sort((a, b) => a - b), q = (p: number): number => s[Math.min(s.length - 1, Math.floor(p * s.length))] as number;
    const f = (v: number): string => (Math.round(v * 10000) / 10000).toFixed(4);
    return 'p50 ' + f(q(0.5)) + ' p95 ' + f(q(0.95)) + ' p99 ' + f(q(0.99)) + ' max ' + f(s[s.length - 1] as number) + ' ms';
}
async function familyTests(): Promise<void> {
    const C = core(), A = lmAdapter();
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    /* F1 the plan of a subscription */
    const clock = { t: 1000 }, h = A.createLegendModAdapter({ session: 'S', mono: () => clock.t, status: () => st });
    const quiet: TrophyEvidenceSink = { publish() { /* nothing */ } };
    const planOf = (ids: readonly string[], g: string) => ({ sub: h.adapter.subscribe({ contractMajor: 1, contractMinor: 3, capabilities: REQ(ids), generation: g }, quiet), plan: h.plan() });
    const p0 = h.plan();
    const a = planOf(['consumption.own', 'lifecycle', 'world.mass'], 'a'), b = planOf(LM_OBSERVE.concat(['lifecycle']), 'b'), c = planOf(['lifecycle', 'observe.source'], 'c');
    const wantsC = [h.wants('source'), h.wants('units'), h.wants()].join();
    const d = planOf([], 'd');
    d.sub.close();
    const p1 = h.plan();
    check('F1 the demand plan: one per subscription, its families in DailyTrophies.families bit order (records, detail, then the 1.3.0 families); a family naming local lives brings the detail; none before or after a subscription; an empty subscription requests nothing',
        C.families.join() === FAMILY_ORDER && p0.generation === 0 && p0.families === 0 && a.plan.families === 1 && b.plan.families === 511 && c.plan.families === 5 && wantsC === 'true,false,false' &&
        a.plan.generation < b.plan.generation && b.plan.generation < c.plan.generation && c.plan.generation < d.plan.generation && d.plan.families === 0 && p1.generation === 0 && p1.families === 0 &&
        Object.isFrozen(b.plan), [C.families, p0, a.plan, b.plan, c.plan, wantsC, d.plan, p1]);

    /* F2 slot demand: slot 1 needs consumption, slot 2 the source. Slot 1 awarded: the narrower plan
     * waits for the next boundary (no running attempt is cut); every slot awarded: released at once */
    let mask = 0;
    const day = C.authoring.defineGroupedDay<{ n: number }, TrophyDayFrame>({
        date: '06-15', revision: 1, schema: 1, capabilities: ['consumption.own', 'lifecycle', 'observe.consumption', 'observe.source', 'world.mass'],
        slotCapabilities: [['observe.consumption'], ['observe.source'], [], [], []],
        create: () => ({ acceptMask: () => mask, snapshot: () => ({ n: 0 }), resetContinuity() { /* nothing per attempt */ } }),
        restore: () => ({ n: 0 }), project: f => f, objectives: () => []
    });
    const e = env(dt => dt === day.date ? day : null), clk = { t: 1000 };
    const h2 = A.createLegendModAdapter({ session: 'T', mono: () => clk.t, status: () => st });
    const att = await C.create(e.P).attach(h2.adapter);
    await att.ready;
    await e.flush();
    const r = lmDriver(h2, [], clk);
    const q0 = h2.plan();
    r.rec({ kind: 'life.start', joined: false });
    pk(r, 1, [1, 100]);
    mask = 1;
    pk(r, 2, [1, 100]);
    await e.flush(true);
    const q1 = h2.plan();
    r.rec({ kind: 'gap', reason: 'stall' });
    await e.flush(true);
    const q2 = h2.plan();
    mask = 31;
    pk(r, 3, [1, 100]);
    await e.flush(true);
    const q3 = h2.plan(), awarded = [...e.store.awardMap.keys()].map(k => k.slice(-1)).sort().join();
    await detachAll(att, e);
    check('F2 slot demand (slotCapabilities): slot 1 awarded keeps its family until the next boundary, then only what the unfinished slots need is computed; every slot awarded releases the plan at once (nothing requested)',
        q0.families === (1 | 2 | 4 | 64) && q1.generation === q0.generation && q2.families === (1 | 4) && q2.generation > q1.generation && q3.generation > q2.generation && q3.families === 0 &&
        awarded === '1,2,3,4,5', [q0, q1, q2, q3, awarded]);
    let refused = 0;
    for (const bad of [[['observe.party'], [], [], [], []], [[], [], [], []], [['world.mass'], [], [], [], [], []]]) {
        try {
            C.authoring.defineGroupedDay<{ n: number }, TrophyDayFrame>({
                date: '06-15', revision: 1, schema: 1, capabilities: ['lifecycle', 'world.mass'], slotCapabilities: bad,
                create: () => ({ acceptMask: () => 0, snapshot: () => ({ n: 0 }), resetContinuity() { /* nothing */ } }), restore: () => ({ n: 0 }), project: f => f, objectives: () => []
            });
        } catch (err) { refused++; }
    }
    check('F3 slotCapabilities is five lists of the day\'s own requirements (an id it does not require, four or six lists: refused)', refused === 3, refused);

    /* F4 the recognition helper: semantics, ceilings, then a seeded stress run that never exceeds a bound */
    const watch = C.authoring.watch;
    let over = 0;
    for (const o of [{ windowMs: 0 }, { windowMs: 60001 }, { windowMs: 1000, nodesMax: 65 }, { windowMs: 1000, episodesMax: 5 }, { windowMs: 1000, idsMax: 257 }, { windowMs: 1000, samplesMax: 9 }, { windowMs: 1000, nodesMax: 0 }]) {
        try { watch(o); } catch (err) { over++; }
    }
    const w = watch({ windowMs: 1000 });
    const began = w.begin('e1', 'r', 0) && !w.begin('e1', 'x', 0);
    w.relate('e1', 'a', ['r'], true, 1); w.relate('e1', 'b', ['a'], false, 2); w.relate('e1', 'c', ['a', 'b'], false, 3); w.relate('e1', 'd', [], false, 4);
    const lin = ['r', 'a', 'b', 'c', 'd'].map(id => w.lineage('e1', id) + ':' + w.depth('e1', id)).join();
    w.remove('e1', 'a');
    const front = w.frontier('e1').join();
    for (let i = 0; i < 12; i++) w.sample('b', 10 + i, i, i, 1);
    w.sample('zz', 30, 0, 0, 1);
    const mot = w.motion('b'), early = w.expire(500), late = w.expire(1001), z = w.size();
    const small = watch({ windowMs: 1000, nodesMax: 3 });
    small.begin('k', 'r', 0);
    const fill = [small.relate('k', 'a', ['r'], true, 1), small.relate('k', 'b', ['a'], true, 2), small.relate('k', 'c', ['b'], true, 3)].join(), smallValid = small.valid('k');
    check('F4 watch: options above the ceilings are refused; known, unique, multiple and unknown lineage with depths; the frontier drops removed ids; the newest 8 samples of a watched id only; a reached bound invalidates its episode; expiry frees everything',
        over === 7 && began && lin === 'known:0,known:1,unique:2,multiple:-1,unknown:-1' && front === 'r,b,c,d' && mot.length === 8 && (mot[7] as TrophyMotionSample).t === 21 && (mot[0] as TrophyMotionSample).t === 14 &&
        !w.motion('zz').length && early === 0 && late === 1 && z.episodes === 0 && z.ids === 0 && z.samples === 0 && fill === 'true,true,false' && !smallValid,
        [over, began, lin, front, mot.length, early, late, z, fill, smallValid]);
    const R = j2Rng(143), fw = watch({ windowMs: 3000 });
    let worst = { episodes: 0, ids: 0, samples: 0, nodes: 0 }, invalid = 0, broken = 0;
    for (let i = 0; i < 20000; i++) {
        const key = 'k' + Math.floor(R() * 6), id = 'c' + Math.floor(R() * 600), op = R();
        if (op < 0.08) fw.begin(key, id, i);
        else if (op < 0.6) {
            const f = fw.frontier(key), n = Math.floor(R() * 3), ps: string[] = [];
            for (let j = 0; j < n && f.length; j++) ps.push(f[Math.floor(R() * f.length)] as string);
            const was = fw.valid(key), ok = fw.relate(key, id, ps, R() < 0.5, i);
            if (was && !ok) { invalid++; if (fw.valid(key)) broken++; }
        } else if (op < 0.9) fw.sample(id, i, R() * 1000, R() * 1000, R() * 100);
        else if (op < 0.97) fw.remove(key, id);
        else fw.expire(i);
        const sz = fw.size();
        let nodes = 0;
        for (let k = 0; k < 6; k++) nodes = Math.max(nodes, fw.frontier('k' + k).length);
        worst = { episodes: Math.max(worst.episodes, sz.episodes), ids: Math.max(worst.ids, sz.ids), samples: Math.max(worst.samples, sz.samples), nodes: Math.max(worst.nodes, nodes) };
        if (sz.samples > sz.ids * 8) broken++;
    }
    fw.reset();
    const after = fw.size();
    check('F5 watch stress (20000 seeded steps, 6 keys, 600 ids): never more than 4 episodes, 64 nodes an episode, 256 ids, 8 samples an id; every refused relation of a valid episode invalidates it; reset frees everything (worst ' + JSON.stringify(worst) + ', ' + invalid + ' invalidations)',
        worst.episodes <= 4 && worst.nodes <= 64 && worst.ids <= 256 && worst.samples <= 256 * 8 && invalid > 0 && broken === 0 && after.episodes === 0 && after.ids === 0 && after.samples === 0, [worst, invalid, broken, after]);

    /* F7 two engine shapes report the families of one story to the builder, neither with Legend Mod's
     * engine or adapter (#143: portable input): A numbers its cells by their numeric wire ids and fills
     * flat arrays from per-eat callbacks; B has string entity ids with an owner and its own incarnation
     * counter, and translates an event log. The evidence is identical (tokens by first appearance) */
    const famA = famRun(C, 'a'), famB = famRun(C, 'b');
    const famTx = famA.msgs.filter((m): m is Extract<TrophyEvidenceMessage, { kind: 'transaction' }> => m.kind === 'transaction');
    const o2 = famTx[1] && famTx[1].observed, o3 = famTx[2] && famTx[2].observed, life = famTx[0] ? famTx[0].life : '?';
    const changes = (o: TrophyObservedView | undefined): string => ((o && o.cells) || []).map(c => c.change + ':' + c.type + ':' + (c.owner === life ? 'own' : String(c.owner))).join();
    check('F7 two engine shapes (numeric wire ids and flat arrays; string entity ids, owners and an event log) give identical evidence with the families: every view complete, the remote-to-remote eat with unknown owners, the pellet, the move and the departure, the death\'s eat of the own cell',
        famA.canonical === famB.canonical && famTx.length === 3 && famTx.every(m => !!m.observed && !m.observed.incomplete.length && !!m.observed.source && !!m.observed.source.border) &&
        changes(o2) === 'eaten:food:null,eaten:player:null,update:player:own,update:player:null,removed:player:null' &&
        !!o2 && (o2.eats || []).length === 1 && !!o2.eats && !!o2.eats[0] && o2.eats[0].victimOwner === null && o2.eats[0].eaterOwner === null && o2.eats[0].mass === 16 &&
        !!o2.ownCells && o2.ownCells.length === 1 && !!o2.ownCells[0] && o2.ownCells[0].mass === 101 &&
        !!o3 && !!o3.eats && !!o3.eats[0] && o3.eats[0].victimOwner === life && o3.eats[0].eaterOwner === null && changes(o3) === 'eaten:player:own' && !(o3.ownCells || []).length,
        [famA.canonical === famB.canonical, famTx.length, changes(o2), o2 && o2.eats, o3]);

    /* F6 cost of one committed update in the adapter and builder: families off (the January 1 shape)
     * and on (all seven, a busy update: 2 eats, 12 changed cells, 2 units, 2 own cells, an input).
     * Counts are exact; the times are reported for the record, never asserted (no benchmark) */
    const cost = (fams: boolean): { ms: number[]; observations: number; messages: number; observed: number } => {
        const t = { t: 1000 }, out: TrophyEvidenceMessage[] = [];
        const hh = A.createLegendModAdapter({ session: 'M', mono: () => t.t, status: () => st });
        hh.adapter.subscribe({ contractMajor: 1, contractMinor: 3, capabilities: REQ(['combat.eats', 'consumption.own', 'lifecycle', 'ownership', 'world.cells', 'world.mass'].concat(fams ? LM_OBSERVE : [])), generation: 'm' },
            { publish(m) { out.push(m); } });
        const rr = lmDriver(hh, out, t);
        rr.rec({ kind: 'life.start', joined: false });
        const ms: number[] = [];
        let observations = 0;
        const x = (o: LmDetail): void => { observations++; rr.x(o); };
        const deltas: number[] = [];
        for (let i = 0; i < 12; i++) deltas.push(10 + i, 2, i % 4 + 1, i < 2 ? 1 : 0, i * 10, i * 10, 20, 4);
        for (let n = 1; n <= 3000; n++) {
            const t0 = performance.now();
            if (fams) {
                x({ kind: 'x.eats', packet: n, eats: [30, 1, 4, 1, 0, 1, 1, 200, 5, 5, 6, 6, 31, 2, 1, 1, 0, 1, 40, 200, 7, 7, 8, 8], overflow: false });
                x({ kind: 'x.cell.deltas', packet: n, deltas, overflow: false });
                x({ kind: 'x.units', packet: n, keys: ['', 'u2.g1.l1'], data: [1, 1, 2, 400, 1, 0, 1, 50] });
                x({ kind: 'x.own.cells', packet: n, cells: [1, 0, 0, 141, 200, 2, 10, 10, 141, 200] });
                if (n % 4 === 0) x({ kind: 'x.input', t: t.t, action: 'aim', unit: '', x: 1, y: 1 });
                if (n === 1) { x({ kind: 'x.source', game: 'agario', protocol: 'p22.c31', mode: ':ffa', cellsMax: 16, features: ['split'], border: null }); x({ kind: 'x.party', mode: ':ffa', token: false, relayClaims: 0 }); }
            }
            observations++;
            rr.x({ kind: 'x.world', packet: n, cells: [1, 200, 2, 200], units: ['u2.g1.l1'], multibox: true, unexplained: false });
            observations++;
            rr.rec({ kind: 'world', packet: n, mass: 400, cells: 2, dt: 40, fed: false });
            ms.push(performance.now() - t0);
        }
        return { ms: ms.slice(500), observations, messages: out.length, observed: out.filter(m => m.kind === 'transaction' && !!m.observed).length };
    };
    cost(true); cost(false);
    const off = cost(false), on = cost(true);
    console.log('     F6 adapter+builder per committed update, families off: ' + quantiles(off.ms) + ', ' + (off.observations / 3000).toFixed(2) + ' observations');
    console.log('     F6 adapter+builder per committed update, all 7 families on: ' + quantiles(on.ms) + ', ' + (on.observations / 3000).toFixed(2) + ' observations');
    check('F6 cost of an update: families off, no observed view and 2 observations an update (cells, world); on, every transaction carries the view and 6.25 observations an update (times above: reported, not asserted)',
        off.observed === 0 && off.observations === 6000 && on.observed === 3000 && on.observations === 6000 + 4 * 3000 + 750 + 2 && off.messages === on.messages, [off.observed, off.observations, on.observed, on.observations, off.messages, on.messages]);
}

async function trustedTxParityTests(): Promise<void> {
    const C = core(), A = lmAdapter();
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const allCaps = [
        'combat.accounting', 'combat.eats', 'consumption.own', 'lifecycle', 'merge.natural',
        'ownership', 'rank.fresh', 'rank.listed', 'split.confirmed', 'virus.remote',
        'world.cells', 'world.interval', 'world.mass',
        'observe.source', 'observe.units', 'observe.own-cells', 'observe.cell-deltas',
        'observe.consumption', 'observe.input', 'observe.party'
    ];

    /* 1. Valid multi-family + rank v2 + split/pop/combat/consumption parity between trustedTx (fast)
     * and shallow-cloned msg (ordinary copy* validation). */
    const mkDual = (caps: readonly string[], rev = 2) => {
        const fastMsgs: TrophyDayMessage[] = [], slowMsgs: TrophyDayMessage[] = [];
        let fastDone = 0, slowDone = 0;
        const makeDay = (out: TrophyDayMessage[]) => C.authoring.defineGroupedDay<{ n: number }, TrophyDayFrame>({
            date: '06-15', revision: 1, schema: 1, capabilities: caps,
            revisions: caps.indexOf('rank.fresh') >= 0 ? { 'rank.fresh': rev } : {},
            create: () => ({
                acceptMask(m) { out.push(m); return 0; },
                snapshot: () => ({ n: out.length }),
                resetContinuity() { /* tracked via m boundary kinds */ }
            }),
            restore: () => ({ n: 0 }), project: f => f, objectives: () => []
        });
        const dFast = makeDay(fastMsgs), dSlow = makeDay(slowMsgs);
        const eFast = env(dt => dt === dFast.date ? dFast : null);
        const eSlow = env(dt => dt === dSlow.date ? dSlow : null);
        const clk = { t: 1000 };
        const h = A.createLegendModAdapter({ session: 'PAR', mono: () => clk.t, status: () => st });
        let slowSink: TrophyEvidenceSink | null = null, slowGen = '', slowTok: object | null = null, statusMsg: TrophyEvidenceMessage | null = null;
        const fastAdapter: TrophyGameEvidenceAdapter = {
            descriptor: h.adapter.descriptor,
            subscribe: (req, sink) => h.adapter.subscribe(req, {
                publish(m) {
                    fastDone++;
                    if (m.kind === 'status') statusMsg = m;
                    sink.publish(m);
                    if (slowSink) {
                        slowDone++;
                        slowSink.publish(Object.freeze({ ...m, generation: slowGen }));
                    }
                }
            })
        };
        const slowAdapter: TrophyGameEvidenceAdapter = {
            descriptor: h.adapter.descriptor,
            subscribe: (req, sink) => {
                const tok = {};
                slowTok = tok;
                slowGen = req.generation;
                slowSink = sink;
                if (statusMsg) {
                    slowDone++;
                    sink.publish(Object.freeze({ ...statusMsg, generation: slowGen }));
                }
                return Object.freeze({ close() { if (slowTok === tok) slowSink = null; } });
            }
        };
        return { h, clk, fastAdapter, slowAdapter, eFast, eSlow, fastMsgs, slowMsgs, counts: () => ({ fastDone, slowDone }) };
    };

    {
        const d = mkDual(allCaps, 2);
        const attF = await C.create(d.eFast.P).attach(d.fastAdapter);
        await attF.ready;
        const attS = await C.create(d.eSlow.P).attach(d.slowAdapter);
        await attS.ready;
        await d.eFast.flush(); await d.eSlow.flush();
        const r = lmDriver(d.h, [], d.clk);
        r.rec({ kind: 'life.start', joined: false });
        d.h.detail({ kind: 'x.source', game: 'agario', protocol: 'p22.c31', mode: ':ffa', cellsMax: 16, features: ['split', 'virus'], border: [-7071, -7071, 7071, 7071] });
        d.h.detail({ kind: 'x.party', mode: ':ffa', token: true, relayClaims: 2 });
        r.rec({ kind: 'rank', rank: 4, listed: 10 });
        d.h.detail({ kind: 'x.units', packet: 1, keys: ['', 'u2.g1.l1'], data: [1, 1, 1, 200, 1, 0, 1, 50] });
        d.h.detail({ kind: 'x.own.cells', packet: 1, cells: [10, 0, 0, 141, 200] });
        d.h.detail({ kind: 'x.cell.deltas', packet: 1, deltas: [10, 1, 1, 1, 0, 0, 141, 200], overflow: false });
        d.h.detail({ kind: 'x.eats', packet: 1, eats: [], overflow: false });
        d.h.detail({ kind: 'x.world', packet: 1, cells: [10, 200], units: ['u2.g1.l1'], multibox: true, unexplained: false });
        r.rec({ kind: 'world', packet: 1, mass: 200, cells: 1, dt: 40, fed: false });

        d.clk.t += 40;
        d.h.detail({ kind: 'x.split', t: d.clk.t - 10 });
        d.h.detail({ kind: 'x.input', t: d.clk.t - 10, action: 'split', unit: '', x: 100, y: 200 });
        d.h.detail({ kind: 'x.input', t: d.clk.t - 5, action: 'aim', unit: 'u2.g1.l1', x: 50, y: -50 });
        r.rec({ kind: 'eat', packet: 2, target: 'food', id: 20, mass: 1, eater: 10 });
        d.h.detail({ kind: 'x.eat', packet: 2, victim: 21, eater: 10, victimRole: 'player', eaterRole: 'own', mass: 30, eaterMass: 200, ordinary: false });
        d.h.detail({ kind: 'x.eat', packet: 2, victim: 22, eater: 23, victimRole: 'virus', eaterRole: 'player', mass: 100, eaterMass: 400, ordinary: true });
        d.h.detail({ kind: 'x.units', packet: 2, keys: ['', 'u2.g1.l1'], data: [1, 1, 2, 231, 1, 0, 1, 50] });
        d.h.detail({ kind: 'x.own.cells', packet: 2, cells: [10, 10, 0, 107, 115, 11, 20, 0, 107, 116] });
        d.h.detail({ kind: 'x.cell.deltas', packet: 2, deltas: [11, 1, 1, 1, 20, 0, 107, 116], overflow: false });
        d.h.detail({ kind: 'x.eats', packet: 2, eats: [21, 10, 1, 1, 0, 1, 30, 200, 15, 5, 10, 0], overflow: false });
        d.h.detail({ kind: 'x.world', packet: 2, cells: [10, 115, 11, 116], units: ['u2.g1.l1'], multibox: false, unexplained: false });
        r.rec({ kind: 'world', packet: 2, mass: 231, cells: 2, dt: 40, fed: false });

        d.clk.t += 40;
        r.rec({ kind: 'rank', rank: 0, listed: 10 }); /* outside listed rows (fresh rev 2) */
        r.rec({ kind: 'loss', packet: 3, by: 'cell', id: 10, mass: 115 });
        d.h.detail({ kind: 'x.eat', packet: 3, victim: 10, eater: 23, victimRole: 'own', eaterRole: 'player', mass: 115, eaterMass: 400, ordinary: false });
        d.h.detail({ kind: 'x.units', packet: 3, keys: [''], data: [1, 1, 1, 116] });
        d.h.detail({ kind: 'x.own.cells', packet: 3, cells: [11, 20, 0, 107, 116] });
        d.h.detail({ kind: 'x.cell.deltas', packet: 3, deltas: [10, 4, 1, 1, 10, 0, 107, 115], overflow: false });
        d.h.detail({ kind: 'x.eats', packet: 3, eats: [10, 23, 1, 1, 1, 0, 115, 400, 10, 0, 15, 0], overflow: false });
        d.h.detail({ kind: 'x.world', packet: 3, cells: [11, 116], units: [], multibox: false, unexplained: false });
        r.rec({ kind: 'world', packet: 3, mass: 116, cells: 1, dt: 40, fed: false });
        r.rec({ kind: 'life.end', cause: 'death', mass: 0 });
        await d.eFast.flush(true); await d.eSlow.flush(true);
        const eq = JSON.stringify(d.fastMsgs) === JSON.stringify(d.slowMsgs) &&
            JSON.stringify(attF.diagnostics().counters) === JSON.stringify(attS.diagnostics().counters) &&
            d.fastMsgs.some(m => m.kind === 'frame' && !!m.observed && !!(m.rank && m.rank.outside));
        await detachAll(attF, d.eFast); await detachAll(attS, d.eSlow);
        check('P-FAST-1 trustedTx fast path and ordinary copy* validation produce identical frames, boundaries and diagnostics across all 7 families + rank v2 + split/combat/consumption',
            eq, JSON.stringify({ fLen: d.fastMsgs.length, sLen: d.slowMsgs.length, fC: attF.diagnostics().counters, sC: attS.diagnostics().counters }));
    }

    /* 2. Malformed & validation-bypass parity: every invalid payload rejected identically by trustedTx and copy*. */
    const badCases: Array<{ name: string; caps: readonly string[]; rev?: number; run: (b: TrophyEvidenceBuilder, clk: { t: number }) => void }> = [
        {
            name: 'cells negative mass',
            caps: ['lifecycle', 'ownership', 'world.mass', 'world.cells'],
            run: (b, clk) => {
                b.observe({ kind: 'cells', packet: 1, cells: [1, -5], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'cells over-cap mass (1e12)',
            caps: ['lifecycle', 'ownership', 'world.mass', 'world.cells'],
            run: (b, clk) => {
                b.observe({ kind: 'cells', packet: 1, cells: [1, 1e12], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'rank.fresh v2 outside with listed=0 while alive',
            caps: ['lifecycle', 'ownership', 'world.mass', 'rank.fresh'],
            rev: 2,
            run: (b, clk) => {
                b.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'board', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, rank: 0, listed: 0 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'rank.fresh v2 listed > 1000',
            caps: ['lifecycle', 'ownership', 'world.mass', 'rank.fresh'],
            rev: 2,
            run: (b, clk) => {
                b.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'board', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, rank: 1, listed: 1001 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'rank.fresh v2 rank > listed',
            caps: ['lifecycle', 'ownership', 'world.mass', 'rank.fresh'],
            rev: 2,
            run: (b, clk) => {
                b.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'board', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, rank: 5, listed: 3 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'combat eat.detail negative mass',
            caps: ['lifecycle', 'ownership', 'world.mass', 'combat.eats'],
            run: (b, clk) => {
                b.observe({ kind: 'eat.detail', packet: 1, victim: 2, eater: 1, victimRole: 'own', eaterRole: 'own', mass: -1, eaterMass: 100, ordinary: false });
                b.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'split virus eaterMass > 1e9 & non-boolean ordinary',
            caps: ['lifecycle', 'ownership', 'world.mass', 'split.confirmed', 'virus.remote'],
            run: (b, clk) => {
                b.observe({ kind: 'eat.detail', packet: 1, victim: 2, eater: 3, victimRole: 'virus', eaterRole: 'player', mass: 100, eaterMass: 1e12, ordinary: 'yes' as unknown as boolean });
                b.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'consumption.own invalid mass (1e12)',
            caps: ['lifecycle', 'world.mass', 'consumption.own'],
            run: (b, clk) => {
                b.observe({ kind: 'eat', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, target: 'food', mass: 1e12 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'consumption.own invalid target string',
            caps: ['lifecycle', 'world.mass', 'consumption.own'],
            run: (b, clk) => {
                b.observe({ kind: 'eat', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, target: 'invalid' as unknown as 'food', mass: 5 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        },
        {
            name: 'consumption.own loss invalid by string',
            caps: ['lifecycle', 'world.mass', 'consumption.own'],
            run: (b, clk) => {
                b.observe({ kind: 'loss', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, by: 'invalid' as unknown as 'cell', mass: 5 });
                b.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
            }
        }
    ];

    for (const bc of badCases) {
        const clk = { t: 1000 };
        const fastMsgs: TrophyDayMessage[] = [], slowMsgs: TrophyDayMessage[] = [];
        const mkDay = (out: TrophyDayMessage[]) => C.authoring.defineGroupedDay<{ n: number }, TrophyDayFrame>({
            date: '06-15', revision: 1, schema: 1, capabilities: bc.caps,
            revisions: bc.caps.indexOf('rank.fresh') >= 0 ? { 'rank.fresh': bc.rev || 1 } : {},
            create: () => ({ acceptMask(m) { out.push(m); return 0; }, snapshot: () => ({ n: out.length }), resetContinuity() { /* noop */ } }),
            restore: () => ({ n: 0 }), project: f => f, objectives: () => []
        });
        const df = mkDay(fastMsgs), ds = mkDay(slowMsgs);
        const ef = env(dt => dt === df.date ? df : null), es = env(dt => dt === ds.date ? ds : null);
        const B = C.evidenceBuilder({ version: 1, descriptor: A.descriptor, session: 'BAD', mono: () => clk.t, status: () => st, cellsMax: 16, splitMs: 1000, popMs: 500, rankFreshMs: 3000 });
        let slowSink: TrophyEvidenceSink | null = null, slowGen = '', slowTok: object | null = null, statusMsg: TrophyEvidenceMessage | null = null;
        const fastAd: TrophyGameEvidenceAdapter = {
            descriptor: B.adapter.descriptor,
            subscribe: (req, sink) => B.adapter.subscribe(req, {
                publish(m) {
                    if (m.kind === 'status') statusMsg = m;
                    sink.publish(m);
                    if (slowSink) slowSink.publish(Object.freeze({ ...m, generation: slowGen }));
                }
            })
        };
        const slowAd: TrophyGameEvidenceAdapter = {
            descriptor: B.adapter.descriptor,
            subscribe: (req, sink) => {
                const tok = {};
                slowTok = tok;
                slowGen = req.generation;
                slowSink = sink;
                if (statusMsg) sink.publish(Object.freeze({ ...statusMsg, generation: slowGen }));
                return Object.freeze({ close() { if (slowTok === tok) slowSink = null; } });
            }
        };
        const af = await C.create(ef.P).attach(fastAd);
        await af.ready;
        const as = await C.create(es.P).attach(slowAd);
        await as.ready;
        await ef.flush(); await es.flush();
        B.observe({ kind: 'life.start', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 0, joined: false });
        clk.t += 40;
        bc.run(B, clk);
        await ef.flush(true); await es.flush(true);
        const fc = af.diagnostics().counters, sc = as.diagnostics().counters;
        const same = fc.malformed > 0 && JSON.stringify(fc) === JSON.stringify(sc) && JSON.stringify(fastMsgs) === JSON.stringify(slowMsgs);
        await detachAll(af, ef); await detachAll(as, es);
        check('P-FAST-2 invalid payload rejected identically by trustedTx and copy*: ' + bc.name,
            same, JSON.stringify({ fc, sc, fastMsgs, slowMsgs }));
    }

    /* 3. View mismatch parity: a builder transaction missing a capability required by the day attachment (or
     * carrying world.cells when g.cells=false) must behave identically on fast vs copy* paths. */
    {
        const clk = { t: 1000 };
        const fastMsgs: TrophyDayMessage[] = [], slowMsgs: TrophyDayMessage[] = [];
        const mkDay = (out: TrophyDayMessage[]) => C.authoring.defineGroupedDay<{ n: number }, TrophyDayFrame>({
            date: '06-15', revision: 1, schema: 1, capabilities: ['lifecycle', 'world.mass', 'consumption.own'],
            create: () => ({ acceptMask(m) { out.push(m); return 0; }, snapshot: () => ({ n: out.length }), resetContinuity() { /* noop */ } }),
            restore: () => ({ n: 0 }), project: f => f, objectives: () => []
        });
        const df = mkDay(fastMsgs), ds = mkDay(slowMsgs);
        const ef = env(dt => dt === df.date ? df : null), es = env(dt => dt === ds.date ? ds : null);
        const B = C.evidenceBuilder({ version: 1, descriptor: A.descriptor, session: 'MIS', mono: () => clk.t, status: () => st, cellsMax: 16, splitMs: 1000, popMs: 500, rankFreshMs: 3000 });
        let slowSink: TrophyEvidenceSink | null = null, slowGen = '', slowTok: object | null = null, statusMsg: TrophyEvidenceMessage | null = null;
        /* Subscribe builder WITHOUT consumption.own even though day asks for consumption.own. */
        const fastAd: TrophyGameEvidenceAdapter = {
            descriptor: A.descriptor,
            subscribe: (req, sink) => B.adapter.subscribe({
                contractMajor: req.contractMajor, contractMinor: req.contractMinor, generation: req.generation,
                capabilities: req.capabilities.length ? REQ(['lifecycle', 'world.mass', 'world.cells', 'ownership']) : req.capabilities
            }, {
                publish(m) {
                    if (m.kind === 'status') statusMsg = m;
                    sink.publish(m);
                    if (slowSink) slowSink.publish(Object.freeze({ ...m, generation: slowGen }));
                }
            })
        };
        const slowAd: TrophyGameEvidenceAdapter = {
            descriptor: A.descriptor,
            subscribe: (req, sink) => {
                const tok = {};
                slowTok = tok;
                slowGen = req.generation;
                slowSink = sink;
                if (statusMsg) sink.publish(Object.freeze({ ...statusMsg, generation: slowGen }));
                return Object.freeze({ close() { if (slowTok === tok) slowSink = null; } });
            }
        };
        const af = await C.create(ef.P).attach(fastAd);
        await af.ready;
        const as = await C.create(es.P).attach(slowAd);
        await as.ready;
        await ef.flush(); await es.flush();
        B.observe({ kind: 'life.start', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 0, joined: false });
        clk.t += 40;
        B.observe({ kind: 'cells', packet: 1, cells: [1, 100], units: [], remoteUnproven: false, unexplained: false });
        B.observe({ kind: 'world', t: clk.t, connection: 1, epoch: 1, life: 1, packet: 1, mass: 100, count: 1, intervalMs: 40 });
        await ef.flush(true); await es.flush(true);
        const fc = af.diagnostics().counters, sc = as.diagnostics().counters;
        const ok = fc.malformed === 1 && JSON.stringify(fc) === JSON.stringify(sc) && JSON.stringify(fastMsgs) === JSON.stringify(slowMsgs);
        await detachAll(af, ef); await detachAll(as, es);
        check('P-FAST-3 subscription view mismatch (missing consumption on builder msg) fails identically on trustedTx vs copy*',
            ok, JSON.stringify({ fc, sc, fastMsgs, slowMsgs }));
    }
}


/* ---------------------------------------------------------------- JAN6: January 6, Clan Warfare (#221), observe.clan-ffa (contract 1.4.0)
 * The rules on the real grouped-day wrapper with synthetic frames; negotiation; the evidence builder's
 * clan family through the Legend Mod adapter and the real attachment (trusted fast path and the
 * canonical copy of a re-serialised message alike); the Legend Mod participants source
 * (core/clan-ffa.js) with a fake relay and clock. Synthetic evidence only: real clan play still has
 * to calibrate the thresholds (the day is not in the publication manifest). */
interface Jan6Member { participant: string; life: string; primary: boolean; eligible: boolean; alive: boolean; mass: number; ageMs: number; rank: number | null; rankAgeMs: number; listed: number }
async function loadJan6(C: TrophySdkGlobal): Promise<TrophyGroupedDay> {
    const src = read(JAN6 + '.js');
    return C.loadDay('01-06', 1, async () => { (new Function('DailyTrophies', src) as (c: TrophySdkGlobal) => void)(coverOf('01-06').proxy(C)); });
}
async function clanFfaRuleTests(): Promise<void> {
    const C = core(), day = await loadJan6(C);
    function driver(cp: TrophyGroupCheckpoint | null = null) {
        const machine = day.create(cp);
        let seq = 0, at = 0, serial = 0, life = 'local.1', scope = 'clan.room.1', spawn = true;
        const members = (): Jan6Member[] => [1, 2, 3, 4].map((r, i) => ({
            participant: 'member.' + i, life: i === 0 ? life : 'remote.' + i, primary: true, eligible: true, alive: true, mass: 30000, ageMs: 0, rank: r, rankAgeMs: 0, listed: 10
        }));
        function step(options: { edit?: (m: Jan6Member[]) => Jan6Member[]; dt?: number; sample?: boolean; repeat?: boolean; missing?: boolean; gap?: boolean; serialDelta?: number; eligible?: boolean; continuity?: boolean } = {}): number {
            const dt = options.dt ?? 1000;
            at += dt; if (!options.repeat) serial += options.serialDelta ?? 1;
            const m = options.edit ? options.edit(members()) : members();
            const clanFfa: TrophyClanFfaView = {
                mode: 'agario.ffa', provenance: 'relay-claimed', scope, localParticipant: 'member.0',
                serial, at, intervalMs: options.repeat ? 0 : dt, complete: !options.missing, members: m
            };
            const incomplete: TrophyFamilyGap[] = options.gap ? [{ family: 'observe.clan-ffa', reason: 'unavailable' }] : [];
            const f: TrophyDayFrame = {
                kind: 'frame', version: 1, stream: 'stream.' + life, life, localLife: life, ownedLives: [life, 'unit.2'],
                seq: ++seq, at, eligible: options.eligible ?? true, continuity: options.continuity ?? true, spawnConfirmed: spawn,
                ...(options.sample === false ? {} : { observed: { incomplete, clanFfa } })
            };
            spawn = false;
            return machine.acceptMask(f);
        }
        function run(n: number, options: Parameters<typeof step>[0] = {}): number { let m = 0; for (let i = 0; i < n; i++) m = step(options); return m; }
        function nextLife(n: number): void { life = 'local.' + n; spawn = true; serial = 0; }
        function nextScope(n: number): void { scope = 'clan.room.' + n; serial = 0; }
        function value(slot: TrophySlot, id: string): number { return machine.progress(slot).find(r => r.id === id)?.current ?? -1; }
        function joined(): void { spawn = false; }
        return { machine, step, run, nextLife, nextScope, value, joined };
    }
    const a = driver();
    a.run(181); check('JAN6 R1 growth: exactly three minutes of the full hold', a.value(2, 'growth') === 1);
    a.run(1620); check('JAN6 R2 gathering, survival, top-ten time and first place from four distinct players',
        a.value(1, 'gathering') === 1800000 && a.value(3, 'survival') === 1 && a.value(4, 'top-ten') === 1800000 && a.value(4, 'first') === 600000 && a.value(5, 'empire') === 1);
    a.run(1201); check('JAN6 R3 no second survival or empire in the same life', a.value(3, 'survival') === 1 && a.value(5, 'empire') === 1);
    a.nextLife(2); a.run(1201); a.nextLife(3); const winning = a.run(1201);
    check('JAN6 R4 all five slots over three observed lives', winning === 31 && a.value(3, 'survival') === 3 && a.value(5, 'empire') === 3, winning);
    const restored = driver(a.machine.checkpoint()); restored.joined();
    check('JAN6 R5 reload: validated cumulative progress restores from the checkpoint', restored.step() === 31);
    const b = driver(); b.run(180); check('JAN6 R6 no growth at 179 s', b.value(2, 'growth') === 0);
    b.step({ edit: m => m.slice(0, 2) }); b.run(180); check('JAN6 R7 a lost clan member restarts the growth hold', b.value(2, 'growth') === 0);
    b.step(); check('JAN6 R8 growth after a fresh full hold', b.value(2, 'growth') === 1);
    const c = driver(); c.step(); c.run(200, { repeat: true }); check('JAN6 R9 a repeated sample (same serial) never credits time', c.value(1, 'gathering') === 0 && c.value(4, 'top-ten') === 0);
    const d = driver(); d.run(400, { edit: m => m.map(x => ({ ...x, rank: 1 })) });
    check('JAN6 R10 rank conflicts (two members claim one rank) fail closed for rank objectives; mass objectives stay', d.value(2, 'growth') === 1 && d.value(4, 'top-ten') === 0 && d.value(5, 'empire') === 0);
    const d2 = driver(); d2.run(400, { edit: m => m.map((x, i) => i === 1 ? { ...x, rankAgeMs: 2001 } : x) });
    check('JAN6 R11 a stale rank claim is no rank (three fresh ranks are not four in the top ten)', d2.value(4, 'top-ten') === 0 && d2.value(2, 'growth') === 1);
    const e = driver(); e.run(200, { edit: m => m.map((x, i) => i === 1 ? { ...x, life: 'unit.2' } : x) });
    check('JAN6 R12 an own Multibox unit never counts as a clan participant (the sample is refused)', e.value(1, 'gathering') === 0 && e.value(2, 'growth') === 0);
    const dup = driver(); dup.run(200, { edit: m => m.map((x, i) => i === 1 ? { ...x, participant: 'member.0' } : x) });
    check('JAN6 R13 a duplicate participant invalidates the sample', dup.value(1, 'gathering') === 0 && dup.value(2, 'growth') === 0);
    const stale = driver(); stale.run(400, { edit: m => m.map((x, i) => i === 0 ? x : { ...x, ageMs: 2001 }) });
    check('JAN6 R14 stale clan members never count', stale.value(1, 'gathering') === 0 && stale.value(2, 'growth') === 0);
    const inel = driver(); inel.run(400, { edit: m => m.map((x, i) => i === 0 ? x : { ...x, eligible: false }) });
    const dead = driver(); dead.run(400, { edit: m => m.map((x, i) => i === 0 ? x : { ...x, alive: false }) });
    const sec = driver(); sec.run(400, { edit: m => m.map((x, i) => i === 0 ? x : { ...x, primary: false }) });
    check('JAN6 R15 ineligible, dead (disconnected) and non-primary members never count', [inel, dead, sec].every(x => x.value(1, 'gathering') === 0 && x.value(2, 'growth') === 0));
    const f = driver(); f.run(180); f.nextScope(2); f.run(180);
    check('JAN6 R16 a clan or server switch (new scope) restarts the unfinished hold', f.value(2, 'growth') === 0);
    f.step({ dt: 5000 }); f.run(179); check('JAN6 R17 an interval over 2 s breaks the hold and is never caught up', f.value(2, 'growth') === 0);
    const gap = driver(); gap.run(180); gap.step({ serialDelta: 2 }); gap.run(179);
    check('JAN6 R18 a missing sample (serial gap) breaks a continuous hold', gap.value(2, 'growth') === 0);
    const joined = driver(); joined.joined(); joined.run(1201);
    check('JAN6 R19 a joined or reloaded life is no fresh survival or empire episode', joined.value(3, 'survival') === 0 && joined.value(5, 'empire') === 0);
    joined.nextLife(2); joined.run(1201);
    check('JAN6 R20 the next observed spawn can count', joined.value(3, 'survival') === 1 && joined.value(5, 'empire') === 1);
    const unproven = driver(); unproven.run(300, { sample: false }); unproven.run(300, { missing: true }); unproven.run(300, { gap: true });
    check('JAN6 R21 missing, partial (complete false) or unavailable clan evidence gives no progress', unproven.value(1, 'gathering') === 0 && unproven.value(2, 'growth') === 0);
    const replace = driver(); replace.run(700); replace.run(600, { edit: m => m.map((x, i) => i === 1 ? { ...x, life: 'remote.new' } : x) });
    check('JAN6 R22 a respawned member is no member of the running survival cohort', replace.value(3, 'survival') === 0);
    const noRank = driver(); noRank.run(400, { edit: m => m.map((x, i) => i === 0 ? { ...x, rank: null } : x) });
    check('JAN6 R23 the earning player must hold a qualifying leaderboard row', noRank.value(4, 'top-ten') === 0 && noRank.value(5, 'empire') === 0);
    const cp = driver(); cp.run(180); const resumed = driver(cp.machine.checkpoint()); resumed.joined(); resumed.step();
    check('JAN6 R24 a checkpoint keeps validated time only, never an unfinished hold', resumed.value(2, 'growth') === 0 && resumed.value(1, 'gathering') === 179000);
    const description = json(JAN6.replace(/day$/, 'description.json')) as { date: string; apiVersion: number; capabilities: string[]; trials: { slot: number; trophies: number }[] };
    check('JAN6 R25 description and package agree; five slots, 15 trophies; never observe.party or party.ownership as clan identity',
        description.date === day.date && description.apiVersion === day.apiVersion &&
        JSON.stringify(description.capabilities) === JSON.stringify(day.requiredCapabilities.map(r => r.id)) && description.trials.length === 5 &&
        description.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1) &&
        !day.requiredCapabilities.some(r => r.id === 'observe.party' || r.id === 'party.ownership'));
    const manifest = json('LMexpress/challenges/manifest.json') as { days: { date: string; revision: number }[] };
    const menu = read('LMexpress/engine/core/app/app-menu-build.ts'), settingsSrc = read('LMexpress/engine/core/settings/map-settings.ts');
    check('JAN6 R26 published (revision 1 with the owner approval of 2026-12-12, revision 2 since the #223 reachability review R6-1, revision 3 since #238 (attempt rows); these tests keep revision 1) and still opt-in: clanTrophyReports defaults off and has its switch in Settings > Gameplay > Team and clan (#226; it was in Chat)',
        manifest.days.some(x => x.date === '01-06' && x.revision === 3) && /clanTrophyReports: false,/.test(settingsSrc) && /this\.addOptions\(\["clanTrophyReports"\], "clanGroup"\);/.test(menu) &&
        /id: 'gameplay'[^\n]*'clanGroup'/.test(menu) && !/"agarToolTeam", "clanTrophyReports"/.test(menu));
}

/* negotiation: the Legend Mod adapter of contract 1.4.0 offers the family; an adapter of 1.3.0 does not */
async function clanFfaNegotiationTests(): Promise<void> {
    const C = core(), A = lmAdapter(), day = await loadJan6(C);
    const ok = C.negotiate(day.requiredCapabilities, A.descriptor, A.mode);
    const old: TrophyAdapterDescriptor = { ...A.descriptor, supportedMinor: 3, capabilities: A.descriptor.capabilities.filter(c => c.id !== 'observe.clan-ffa') };
    const gone = C.negotiate(day.requiredCapabilities, old, A.mode);
    const declared = C.negotiate(day.requiredCapabilities, { ...A.descriptor, unavailable: [...A.descriptor.unavailable, { id: 'observe.clan-ffa', reason: 'no relay' }] }, A.mode);
    const otherMode = C.negotiate(day.requiredCapabilities, A.descriptor, 'agario.party');
    check('JAN6 N1 negotiation: Legend Mod (contract 1.4.0 and later) offers observe.clan-ffa and the day negotiates; a 1.3.0 adapter, a declared gap or another mode leaves it unavailable naming observe.clan-ffa',
        C.contract.version === '1.13.0' && ok.ok && !gone.ok && gone.missing.length === 1 && gone.missing[0]!.id === 'observe.clan-ffa' && gone.missing[0]!.reason === 'missing' &&
        !declared.ok && declared.missing.some(m => m.id === 'observe.clan-ffa' && m.reason === 'declared') && !otherMode.ok, [ok, gone, declared.missing]);
    /* the older days keep their plans: the family is requested only by a day requiring it */
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'N', mono: () => 1000, status: () => st });
    h.adapter.subscribe({ contractMajor: 1, contractMinor: 3, capabilities: REQ(['lifecycle', 'observe.party', 'observe.source']), generation: 'n1' }, { publish() { /* nothing */ } });
    const without = h.wants('clan-ffa');
    h.adapter.subscribe({ contractMajor: 1, contractMinor: 4, capabilities: day.requiredCapabilities, generation: 'n2' }, { publish() { /* nothing */ } });
    check('JAN6 N2 the demand plan requests clan-ffa only for a day requiring it, with the detail (it names the earning life)', !without && h.wants('clan-ffa') && h.wants() && C.families.indexOf('clan-ffa') === 9);
}

/* the clan family through the Legend Mod adapter, the builder and the attachment */
interface Jan6Run { r: LmRun; clock: { t: number }; att: TrophyAttachment; e: Env; raw: TrophyEvidenceMessage[]; serial: number; n: number; life: number }
async function jan6Run(o: { store?: MemStore; reserialise?: boolean; corrupt?: boolean } = {}): Promise<Jan6Run> {
    const C = core(), A = lmAdapter(), day = await loadJan6(C);
    const e = env(date => date === day.date ? day : null, o.store);
    e.wall = Date.UTC(2026, 0, 6, 12);
    const clock = { t: 1000 }, raw: TrophyEvidenceMessage[] = [];
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'S', mono: () => clock.t, status: () => st });
    /* reserialise: every message as plain JSON (no trusted fast path: the runtime's canonical copy) */
    const spy: TrophyGameEvidenceAdapter = {
        descriptor: h.adapter.descriptor, subscribe(req, sink) {
            return h.adapter.subscribe(req, {
                publish(m) {
                    raw.push(m);
                    if (!o.reserialise) { sink.publish(m); return; }
                    const copy = JSON.parse(JSON.stringify(m)) as Record<string, unknown>;
                    const ob = copy['observed'] as { clanFfa?: { localParticipant: string; members: { participant: string }[] } } | undefined;
                    if (o.corrupt && ob && ob.clanFfa && ob.clanFfa.members[1]) ob.clanFfa.members[1].participant = ob.clanFfa.localParticipant;
                    sink.publish(copy as unknown as TrophyEvidenceMessage);
                }
            });
        }
    };
    const att = await C.create(e.P).attach(spy);
    await att.ready;
    await e.flush();
    return { r: lmDriver(h, raw, clock), clock, att, e, raw, serial: 0, n: 0, life: 1 };
}
type Jan6Sample = { keys?: string[]; data?: number[]; scope?: string; serial?: number; complete?: boolean; skip?: boolean; incomplete?: boolean; wait?: number };
const jan6Data = (masses: readonly number[], ranks: readonly number[]): number[] =>
    masses.flatMap((m, i) => [i === 0 ? 0 : 10 + i, 7, m, i === 0 ? 40 : 300, ranks[i] || 0, ranks[i] ? 300 : 0, ranks[i] ? 10 : 0]);
/* one second: a sample (unless skipped) then one committed packet of the earning life */
async function jan6Second(j: Jan6Run, s: Jan6Sample = {}): Promise<void> {
    j.r.wait(s.wait ?? 960);
    if (s.incomplete) j.r.x({ kind: 'x.incomplete', packet: j.n + 1, family: 'clan-ffa', reason: 'unavailable' });
    else if (!s.skip) {
        j.serial = s.serial ?? j.serial + 1;
        j.r.x({ kind: 'x.clan', mode: 'agario.ffa', scope: s.scope || 'rA', serial: j.serial, t: j.clock.t, complete: s.complete ?? true,
            keys: s.keys || ['', 'p1', 'p2', 'p3'], data: s.data || jan6Data([30000, 30000, 30000, 30000], [1, 2, 3, 4]) });
    }
    pk(j.r, ++j.n, [j.life, 30000], [], { life: j.life });
    if (j.n % 50 === 0) await j.e.flush();
}
const jan6Views = (raw: readonly TrophyEvidenceMessage[]): (TrophyObservedView | undefined)[] => worldTx(raw).map(m => m.observed);
async function jan6End(j: Jan6Run): Promise<string> {
    await j.e.flush();
    await detachAll(j.att, j.e);
    return [...j.e.store.awardMap.values()].map(a => a.slot).sort().join();
}
async function clanFfaPipelineTests(): Promise<void> {
    /* P1 three minutes of the full hold: slot 2 awarded; the view is canonical and bound to the earning life */
    const j = await jan6Run();
    j.r.rec({ kind: 'life.start', joined: false, life: 1 });
    for (let i = 0; i < 182; i++) await jan6Second(j);
    const views = jan6Views(j.raw), tx = worldTx(j.raw);
    const v1 = views[1] && views[1].clanFfa, v0 = views[0] && views[0].clanFfa, t1 = tx[1];
    const schemaErr = tx.slice(0, 3).flatMap(m => valid(m, 'evidence-message.schema.json'));
    const awarded = await jan6End(j);
    check('JAN6 P1 the Legend Mod adapter and the builder deliver observed.clanFfa: relay-claimed, the local member bound to owners.local, remote lives never owned, interval 1000 ms between consecutive samples (0 for the first), schema valid; three minutes award slot 2',
        awarded === '2' && !!v0 && !!v1 && !!t1 && v0.intervalMs === 0 && v1.intervalMs === 1000 && v1.provenance === 'relay-claimed' && v1.members.length === 4 &&
        v1.members.filter(m => m.participant === v1.localParticipant).length === 1 && v1.members.find(m => m.participant === v1.localParticipant)!.life === t1.owners.local &&
        v1.members.every(m => m.participant === v1.localParticipant || (t1.owners.units.indexOf(m.life) < 0 && m.life !== t1.owners.local)) &&
        v1.members.every(m => m.life.indexOf('S.') === 0 && m.participant.indexOf('S.k') === 0) && !schemaErr.length, [awarded, v1, schemaErr]);
    /* P2 the same run, every message re-serialised: the runtime's canonical copy gives the same award */
    const jr = await jan6Run({ reserialise: true });
    jr.r.rec({ kind: 'life.start', joined: false, life: 1 });
    for (let i = 0; i < 182; i++) await jan6Second(jr);
    const dr = jr.att.diagnostics();
    const awardedR = await jan6End(jr);
    const jc = await jan6Run({ reserialise: true, corrupt: true });
    jc.r.rec({ kind: 'life.start', joined: false, life: 1 });
    for (let i = 0; i < 20; i++) await jan6Second(jc);
    const dc = jc.att.diagnostics();
    const awardedC = await jan6End(jc);
    check('JAN6 P2 canonical validation: a re-serialised message gives the same award; one with a second local member is malformed (never delivered)',
        awardedR === '2' && dr.counters.malformed === 0 && awardedC === '' && dc.counters.malformed > 0, [awardedR, dr.counters, awardedC, dc.counters]);
    /* P3 life switch: the kept sample is void at the life's end and start (missing until the next one) */
    const l = await jan6Run();
    l.r.rec({ kind: 'life.start', joined: false, life: 1 });
    for (let i = 0; i < 100; i++) await jan6Second(l);
    l.r.rec({ kind: 'life.end', cause: 'death', mass: 0, life: 1 });
    l.life = 2;
    l.r.rec({ kind: 'life.start', joined: false, life: 2 });
    pk(l.r, ++l.n, [2, 30000], [], { life: 2 });
    for (let i = 0; i < 100; i++) await jan6Second(l);
    const lv = jan6Views(l.raw), after = lv[100];
    const awardedL = await jan6End(l);
    check('JAN6 P3 life switch: the next transaction has no sample (observe.clan-ffa missing) and the hold restarts (200 s across two lives award nothing)',
        awardedL === '' && !!after && !after.clanFfa && after.incomplete.some(g => g.family === 'observe.clan-ffa' && g.reason === 'missing') &&
        !!lv[102] && !!lv[102].clanFfa && lv[102].clanFfa.members[0]!.life === worldTx(l.raw)[102]!.owners.local, [awardedL, after]);
    /* P4 server or clan switch (scope), replay, unavailable and malformed samples */
    const s = await jan6Run();
    s.r.rec({ kind: 'life.start', joined: false, life: 1 });
    await jan6Second(s); await jan6Second(s);
    await jan6Second(s, { scope: 'rB', serial: 1 });
    await jan6Second(s, { serial: 1, scope: 'rB' });
    await jan6Second(s, { scope: 'rB' });
    await jan6Second(s, { incomplete: true });
    await jan6Second(s, { scope: 'rB' });
    await jan6Second(s, { keys: ['', ''], data: jan6Data([1, 1], [0, 0]) });
    await jan6Second(s, { keys: ['', 'bad key!'], data: jan6Data([1, 1], [0, 0]) });
    await jan6Second(s, { keys: ['', 'p1'], data: [0, 7, 1] });
    await jan6Second(s, { keys: ['p1'], data: jan6Data([1], [0]) });
    await jan6Second(s, { keys: ['', 'p1'], data: jan6Data([1, 1], [5, 11]) });
    await jan6Second(s, { complete: false });
    const sv = jan6Views(s.raw).map(v => v && v.clanFfa ? v.clanFfa.scope + '#' + v.clanFfa.serial + '@' + v.clanFfa.intervalMs + (v.clanFfa.complete ? '' : '!') : v ? 'none:' + v.incomplete.map(g => g.reason).join() : '-');
    await jan6End(s);
    const scopes = sv.map(x => x.split('#')[0]);
    check('JAN6 P4 a new scope key is a new scope token (interval 0); a replayed serial, an unavailable source and malformed samples (two locals, bad key, short data, no local, rank over listed) are missing; the next consecutive sample counts its time (at most 2 s); partial samples stay marked, with interval 0',
        sv.length === 13 && sv[1]!.endsWith('#2@1000') && scopes[2] !== scopes[1] && sv[2]!.endsWith('#1@0') && sv[3] === 'none:missing' && sv[4]!.endsWith('#2@2000') &&
        sv[5] === 'none:unavailable' && sv[6]!.endsWith('#3@2000') && sv.slice(7, 12).every(x => x === 'none:missing') && sv[12]!.endsWith('!'), sv);
    /* #221 JAN6-R01: the clan source stamps samples with performance.now(), so intervals are fractional. Through the real
     * adapter, builder, attachment and ledger: 999.75 ms seconds (a packet's own 40 ms included) */
    const frac = async (n: number, store?: MemStore): Promise<{ awarded: string; top: number; data: Record<string, unknown> | null; interval: number }> => {
        const fj = await jan6Run(store ? { store } : {});
        fj.r.rec({ kind: 'life.start', joined: false, life: 1 });
        for (let i = 0; i < n; i++) await jan6Second(fj, { wait: 959.75 });
        await fj.e.flush();
        const v = fj.att.diagnostics().view, s4 = v ? v.slots.find(s => s.slot === 4) : undefined, row = s4 ? s4.progress.find(p => p.id === 'top-ten') : undefined;
        const fv = jan6Views(fj.raw), last = fv[fv.length - 1], interval = last && last.clanFfa ? last.clanFfa.intervalMs : -1;
        const awarded = await jan6End(fj);
        const rec = [...fj.e.store.days.values()][0], cp = rec && rec.group ? rec.group.checkpoint.data as unknown as Record<string, unknown> : null;
        return { awarded, top: row ? row.current : -1, data: cp, interval };
    };
    const f181 = await frac(181), f182 = await frac(182);
    check('JAN6 F1 (#221 JAN6-R01) fractional monotonic intervals count: 999.75 ms samples through the adapter and attachment; 181 samples (180 intervals, 179,955 ms) do not award the three-minute hold, 182 (180,954.75 ms) do; credited time is the floor of the exact sum (180,954 ms top-ten), never a per-packet rounding (180,819 or 181,000)',
        f181.interval === 999.75 && f181.awarded === '' && f182.awarded === '2' && f182.top === 180954, [f181.awarded, f182.awarded, f182.top, f181.interval]);
    const fs1 = memStore();
    const r1 = await frac(11, fs1), r2 = await frac(11, fs1);
    const ints = (d: Record<string, unknown> | null): boolean => !!d && Object.values(d).every(x => typeof x === 'number' && Number.isSafeInteger(x));
    check('JAN6 F2 (#221 JAN6-R01) the checkpoint persists whole milliseconds only (9,997 of 9,997.5) and restores; after a reload the next session adds its own floor (19,994: the dropped half milliseconds are never credited)',
        r1.top === 9997 && !!r1.data && r1.data['topTenMs'] === 9997 && ints(r1.data) && r2.top === 19994 && !!r2.data && r2.data['topTenMs'] === 19994 && ints(r2.data), [r1.top, r1.data, r2.top, r2.data]);
}

/* the Legend Mod participants source (core/clan-ffa.js) with a fake relay, clock and account */
interface ClanSrcSample { mode: string; scope: string; serial: number; t: number; complete: boolean; keys: readonly string[]; data: readonly number[] }
interface ClanSrc {
    start(date: string): void; stop(): void; receive(pid: number, payload: string, gen: number, room: number): void;
    tick(l: { life: number; eligible: boolean; mass: number; worldAt: number; rank: number; listed: number; rankAt: number }): ClanSrcSample | null | false;
    stats(): { received: number; accepted: number; dropped: number; sent: number; samples: number; roster: number };
}
async function clanFfaSourceTests(): Promise<void> {
    const api = (new Function(read('LMexpress/challenges/core/clan-ffa.js') + '\nreturn LMClanFfa;') as () => { create(env: unknown): ClanSrc })();
    const sha = (t: string): string => crypto.createHash('sha256').update(t).digest('hex');
    const roomHash = (date: string, server: string, clan: string): string => sha('lm-clan-ffa/1|' + date + '|' + server + '|' + clan).slice(0, 8);
    const acct = (date: string, server: string, clan: string, uid: string): string => sha('lm-clan-ffa/1|' + date + '|' + server + '|' + clan + '|' + uid).slice(0, 16);
    function make(o: { account?: string; optedIn?: boolean; clan?: string; sendOk?: boolean; link?: boolean } = {}) {
        const w = { t: 1000, sent: [] as string[], room: { server: 'srvToken', clan: o.clan ?? 'LC' }, account: o.account ?? '12345678', optedIn: o.optedIn ?? true, sendOk: o.sendOk ?? true,
            link: { gen: 3, seq: 1 } };
        const src = api.create({
            mono: () => w.t, room: () => w.room.server && w.room.clan ? w.room : null, account: () => w.account, optedIn: () => w.optedIn,
            send(p: string) { if (!w.sendOk) return false; w.sent.push(p); return true; }, digest: async (t: string) => sha(t),
            ...(o.link ? { link: () => w.link } : {})
        });
        return { w, src };
    }
    const local = (w: { t: number }, rank = 2) => ({ life: 1, eligible: true, mass: 25000, worldAt: w.t - 20, rank, listed: 10, rankAt: w.t - 500 });
    const rep = (date: string, uid: string, serial: number, o: { mass?: number; rank?: number; life?: number; flags?: number; clan?: string } = {}): string =>
        'c1.' + roomHash(date, 'srvToken', o.clan || 'LC') + '.' + acct(date, 'srvToken', o.clan || 'LC', uid) + '.' + serial.toString(36) + '.' + (o.life || 1).toString(36) + '.' + (o.flags ?? 7) + '.' +
        (o.mass ?? 20000).toString(36) + '.' + (o.rank ?? 1) + '.10';
    /* S1 opt-in and identity: unavailable without opt-in, account, clan tag or the digest yet */
    const optOut = make({ optedIn: false }), guest = make({ account: '' }), noTag = make({ clan: '' }), a = make();
    for (const x of [optOut, guest, noTag, a]) x.src.start('01-06');
    const before = [optOut, guest, noTag, a].map(x => x.src.tick(local(x.w)));
    await settle();
    const firstA = a.src.tick(local(a.w));
    check('JAN6 S1 fail closed: no opt-in, a guest (no account), no clan tag, or the digest not yet made: unavailable and nothing sent',
        before.every(x => x === false) && optOut.src.tick(local(optOut.w)) === false && guest.src.tick(local(guest.w)) === false && noTag.src.tick(local(noTag.w)) === false &&
        [optOut, guest, noTag].every(x => x.w.sent.length === 0) && !!firstA && a.w.sent.length === 1, before);
    /* S2 the report: 64 ASCII bytes at most, no raw account id; one report and one sample a second */
    const r0 = a.w.sent[0] || '';
    let samples = 0;
    for (let i = 0; i < 25 * 60; i++) { a.w.t += 40; if (a.src.tick(local(a.w))) samples++; }
    check('JAN6 S2 bounded overhead: a report of at most 64 ASCII bytes without the raw account id; 25 updates a second for 60 s send 60 reports and make 60 samples',
        r0.length <= 64 && /^[ -~]+$/.test(r0) && r0.indexOf('12345678') < 0 && r0.indexOf(acct('01-06', 'srvToken', 'LC', '12345678')) > 0 && a.w.sent.length === 61 && samples === 60 &&
        a.src.stats().sent === 61, [r0, a.w.sent.length, samples]);
    /* S3 receiving: a fresh report is a member; duplicate, burst, other room, malformed are dropped */
    const b = make();
    b.src.start('01-06'); b.src.tick(local(b.w)); await settle(); b.src.tick(local(b.w));
    b.w.t += 1000;
    b.src.receive(7, rep('01-06', 'u7', 1, { mass: 40000, rank: 1 }), 3, 1);
    b.src.receive(7, rep('01-06', 'u7', 1), 3, 1);
    b.w.t += 100; b.src.receive(7, rep('01-06', 'u7', 2), 3, 1);
    b.src.receive(8, rep('01-06', 'u8', 1, { clan: 'OTHER' }), 3, 1);
    b.src.receive(9, rep('01-05', 'u9', 1), 3, 1);
    b.src.receive(10, 'c1.zz', 3, 1);
    b.src.receive(11, rep('01-06', 'u11', 1, { rank: 11 }), 3, 1);
    b.w.t += 900;
    const s3 = b.src.tick(local(b.w));
    const st3 = b.src.stats();
    const m7 = s3 ? s3.keys.indexOf(s3.keys.find(k => k.indexOf('p7g') === 0) || '?') : -1;
    check('JAN6 S3 a fresh report of the room is one member (relay id key, its life, flags, mass, receiver age, rank); a duplicate serial, a burst, another clan, yesterday\'s room and malformed reports are dropped',
        !!s3 && s3.keys.length === 2 && s3.keys[0] === '' && m7 === 1 && s3.data.slice(7, 14).join() === [1, 7, 40000, 1000, 1, 1000, 10].join() &&
        st3.accepted === 1 && st3.dropped >= 5 && s3.complete, [s3, st3]);
    /* S4 one account twice (two relay ids, one digest) is left out; the player's own account elsewhere too; both mark the sample partial */
    b.w.t += 500;
    b.src.receive(20, rep('01-06', 'twin', 1), 3, 1);
    b.src.receive(21, rep('01-06', 'twin', 1), 3, 1);
    b.w.t += 600;
    const s4 = b.src.tick(local(b.w));
    const twins = s4 ? s4.keys.filter(k => /^p(k|l)g/.test(k)).length : -1;
    const self = make();
    self.src.start('01-06'); self.src.tick(local(self.w)); await settle(); self.src.tick(local(self.w));
    self.w.t += 500; self.src.receive(30, rep('01-06', '12345678', 1), 3, 1);
    self.w.t += 600;
    const s4b = self.src.tick(local(self.w));
    check('JAN6 S4 duplicate accounts: two relay ids with one account digest are both left out, and a sender with the player\'s own digest (another tab or device) too; the sample is then not complete',
        !!s4 && twins === 0 && s4.keys.length === 2 && !s4.complete && !!s4b && s4b.keys.length === 1 && !s4b.complete, [s4, s4b]);
    /* S5 a stale member leaves; a new relay generation or room registration starts the roster and the scope again */
    b.w.t += 5000;
    const s5 = b.src.tick(local(b.w));
    /* keys and data are buffers reused by the next tick */
    const s5Keys = s5 ? s5.keys.length : -1, s5Scope = s5 ? s5.scope : '';
    b.src.receive(7, rep('01-06', 'u7', 9), 4, 1);
    b.w.t += 1000;
    const s5b = b.src.tick(local(b.w));
    check('JAN6 S5 a member older than 5 s leaves the sample (disconnected); a new relay generation starts a new roster and a new scope (serial 1)',
        s5Keys === 1 && !!s5b && s5b.keys.length === 2 && s5b.scope !== s5Scope && s5b.serial === 1 && /^p7g4r1a/.test(s5b.keys[1] || ''), [s5Keys, s5Scope, s5b]);
    /* S6 midnight: the next day's start forgets the roster; yesterday's reports no longer match the room */
    b.src.start('01-07');
    await settle(); b.src.tick(local(b.w)); await settle();
    b.w.t += 1000;
    b.src.receive(7, rep('01-06', 'u7', 10), 4, 1);
    b.src.receive(40, rep('01-07', 'u40', 1), 4, 1);
    b.w.t += 1000;
    const s6 = b.src.tick(local(b.w));
    check('JAN6 S6 midnight: a new date resets the source; reports salted with yesterday\'s date are dropped, today\'s are members',
        !!s6 && s6.keys.length === 2 && /^p14g/.test(s6.keys[1] || ''), s6);
    /* S7 bounded roster and send failure: at most 31 remote senders; a report that could not be sent leaves the sample partial */
    const big = make({ sendOk: false });
    big.src.start('01-06'); big.src.tick(local(big.w)); await settle(); big.src.tick(local(big.w));
    for (let p = 100; p < 140; p++) big.src.receive(p, rep('01-06', 'u' + p, 1), 1, 1);
    big.w.t += 1000;
    const s7 = big.src.tick(local(big.w));
    check('JAN6 S7 bounded: 40 senders keep at most 31 (32 members with the player); an unsent report marks the sample partial',
        !!s7 && s7.keys.length === 32 && big.src.stats().roster === 31 && big.src.stats().dropped >= 9 && !s7.complete && big.w.sent.length === 0, [s7 && s7.keys.length, big.src.stats()]);
    /* S8 stop: nothing is received or sent afterwards */
    big.src.stop();
    big.src.receive(200, rep('01-06', 'u200', 1), 1, 1);
    check('JAN6 S8 stopped: unavailable, nothing received', big.src.tick(local(big.w)) === false && big.src.stats().roster === 0);
    /* S9 a stale own rank is not reported */
    const rk = make();
    rk.src.start('01-06'); rk.src.tick(local(rk.w)); await settle();
    const s9 = rk.src.tick({ life: 1, eligible: true, mass: 1000, worldAt: rk.w.t, rank: 1, listed: 10, rankAt: rk.w.t - 2500 });
    check('JAN6 S9 the player\'s rank older than 2 s is no rank in the report or the sample', !!s9 && s9.data[4] === 0 && /\.0\.0$/.test(rk.w.sent[0] || ''), [s9, rk.w.sent]);
    /* S10 (#221 JAN6-R03) invalidation without an intervening peer report: a complete two-member sample, then the source
     * unavailable (opt-out, no account, no clan tag), a relay reconnect or new room registration seen by the transport
     * owner (link), or the Agile connection gone: the next sample has no cached member and a new scope (serial 1), so no
     * hold bridges the gap (P4: a new scope is a new scope token, interval 0); a return to eligibility needs the identity
     * made again (unavailable until then) and fresh reports. Own death and respawn are no invalidation: a member's claim
     * stays while its report is under 5 s old on the receiver's clock (receiver-age expiry, not disconnect knowledge) */
    let pSerial = 100;
    const establish = async (x: ReturnType<typeof make>) => {
        x.src.start('01-06'); x.src.tick(local(x.w)); await settle(); x.src.tick(local(x.w));
        x.w.t += 1000; x.src.receive(7, rep('01-06', 'u7', ++pSerial), x.w.link.gen, x.w.link.seq);
        x.w.t += 1000;
        const s = x.src.tick(local(x.w));
        return s ? { n: s.keys.length, scope: s.scope, complete: s.complete } : null;
    };
    const after = (x: ReturnType<typeof make>) => { x.w.t += 1000; const s = x.src.tick(local(x.w)); return s === false ? 'off' : s ? { n: s.keys.length, scope: s.scope, serial: s.serial } : null; };
    const r10: Record<string, unknown> = {};
    for (const kind of ['optOut', 'account', 'clanTag'] as const) {
        const x = make({ link: true });
        const e = await establish(x);
        if (kind === 'optOut') x.w.optedIn = false; else if (kind === 'account') x.w.account = ''; else x.w.room.clan = '';
        const gone = after(x);
        if (kind === 'optOut') x.w.optedIn = true; else if (kind === 'account') x.w.account = '12345678'; else x.w.room.clan = 'LC';
        const back = after(x);
        await settle();
        const fresh = after(x);
        r10[kind] = !!e && e.n === 2 && e.complete && gone === 'off' && back === 'off' && !!fresh && typeof fresh === 'object' && fresh.n === 1 &&
            fresh.scope !== e.scope && fresh.serial === 1 || { e, gone, back, fresh };
    }
    for (const kind of ['reconnect', 'register', 'agileGone'] as const) {
        const x = make({ link: true });
        const e = await establish(x);
        if (kind === 'reconnect') x.w.link = { gen: 4, seq: 1 }; else if (kind === 'register') x.w.link = { gen: 3, seq: 2 }; else x.w.link = { gen: 0, seq: 0 };
        const next = after(x);
        r10[kind] = !!e && e.n === 2 && !!next && typeof next === 'object' && next.n === 1 && next.scope !== e.scope && next.serial === 1 || { e, next };
    }
    {
        /* the new connection's first report is a member again in that scope */
        const x = make({ link: true });
        await establish(x);
        x.w.link = { gen: 4, seq: 1 };
        const first = after(x);
        x.src.receive(7, rep('01-06', 'u7', ++pSerial), 4, 1);
        const again = after(x);
        r10['newConnection'] = !!first && typeof first === 'object' && !!again && typeof again === 'object' && again.n === 2 && again.scope === first.scope || { first, again };
    }
    {
        /* own death and respawn: no invalidation; the member leaves when its report is over 5 s old */
        const x = make({ link: true });
        const e = await establish(x);
        x.w.t += 2000;
        const s1 = x.src.tick({ ...local(x.w), life: 2 });
        const kept = s1 ? s1.keys.length : -1;
        x.w.t += 3500;
        const s2 = x.src.tick({ ...local(x.w), life: 2 });
        r10['respawn'] = !!e && kept === 2 && !!s2 && s2.keys.length === 1 && s2.scope === e.scope || { e, kept, s2: s2 && s2.keys.length };
    }
    {
        /* without link (an older collector) the earlier behaviour: the roster changes with a report's generation */
        const x = make();
        const e = await establish(x);
        const next = after(x);
        r10['noLink'] = !!e && e.n === 2 && !!next && typeof next === 'object' && next.n === 2 || { e, next };
    }
    check('JAN6 S10 (#221 JAN6-R03) opt-out, no account, no clan tag, a relay reconnect, a new room registration or the Agile connection gone end the roster and the scope at the next tick, with no peer report in between; a return needs the identity made again and fresh reports; own respawn is no invalidation (receiver-age expiry only)',
        Object.keys(r10).every(k => r10[k] === true), r10);
}

/* ---------------------------------------------------------------- B1: contracts 1.6.0-1.8.0 (#223) */
interface B1Run { r: LmRun; clock: { t: number }; e: Env; att: TrophyAttachment; raw: TrophyEvidenceMessage[]; messages: TrophyDayMessage[]; h: LmHandle }
async function b1Run(req: readonly string[], probe?: () => TrophyAssistanceView): Promise<B1Run> {
    const C = core(), A = lmAdapter(), log: string[] = [], messages: TrophyDayMessage[] = [];
    const day = probeDay(C, REQ(req), log, { messages });
    const e = env(date => date === day.date ? day : null);
    const clock = { t: 1000 }, raw: TrophyEvidenceMessage[] = [];
    const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
    const h = A.createLegendModAdapter({ session: 'B1', mono: () => clock.t, status: () => st, ...(probe ? { assistance: probe } : {}) });
    const spy: TrophyGameEvidenceAdapter = { descriptor: h.adapter.descriptor, subscribe(q, sink) { return h.adapter.subscribe(q, { publish(m) { raw.push(m); sink.publish(m); } }); } };
    const att = await C.create(e.P).attach(spy);
    await att.ready;
    await e.flush();
    const r = lmDriver(h, raw, clock);
    r.rec({ kind: 'life.start', joined: false });
    return { r, clock, e, att, raw, messages, h };
}
const b1Frames = (b: B1Run): TrophyDayFrame[] => b.messages.filter((m): m is TrophyDayFrame => m.kind === 'frame');
const b1Gaps = (v: TrophyObservedView | undefined, id: string): string => v ? v.incomplete.filter(g => g.family === id).map(g => g.reason).join() : 'none';
async function b1CapabilityTests(): Promise<void> {
    const C = core(), A = lmAdapter();
    /* registry, version line and negotiation by contract minor */
    const offer = (ids: readonly string[], minor: number): TrophyAdapterDescriptor => ({ adapterId: 'v', adapterVersion: '1', contractMajor: 1, supportedMinor: minor, capabilities: offers(ids.concat(['lifecycle', 'ownership'])), unavailable: [] });
    const neg = (id: string, minor: number): boolean => C.negotiate(REQ([id]), offer([id], minor), 'm').ok;
    const refused = (id: string, minor: number): boolean => {
        const B = C.evidenceBuilder({ version: 1, descriptor: offer([id], 8), session: 'v', mono: () => 0, status: () => ({ scope: 'u', mode: 'm', eligible: true, reason: '' }), assistance: () => ({ complete: true, unassistedSinceSpawn: true }) });
        try { B.adapter.subscribe({ contractMajor: 1, contractMinor: minor, generation: 'g', capabilities: REQ([id]) }, { publish() { /* nothing */ } }); return false; } catch (e) { return true; }
    };
    check('B1-1 observe.dyinglight needs an adapter of minor 6, observe.strategy-local 7, assistance.none 8 (negotiation and subscription); the earlier capabilities keep their minors',
        neg('observe.dyinglight', 6) && !neg('observe.dyinglight', 5) && neg('observe.strategy-local', 7) && !neg('observe.strategy-local', 6) && neg('assistance.none', 8) && !neg('assistance.none', 7) &&
        refused('observe.dyinglight', 5) && !refused('observe.dyinglight', 6) && refused('observe.strategy-local', 6) && refused('assistance.none', 7) && !refused('assistance.none', 8) &&
        C.families.indexOf('dyinglight') === 10 && C.families.indexOf('strategy-local') === 11 && C.families.indexOf('clan-ffa') === 9);
    /* every older day still negotiates with an adapter of contract 1.5 (no family bit or meaning moved) */
    const v6: TrophyAdapterDescriptor = { ...A.descriptor, adapterVersion: '6', supportedMinor: 5, capabilities: A.descriptor.capabilities.filter(c => LM_B1.indexOf(c.id) < 0) };
    const olds = await Promise.all([0, 1].map(i => loadCandidate(core(), i)));
    check('B1-2 January 1 and 2 still negotiate on a contract 1.5 adapter (version 6) and on version 7', olds.every(d => C.negotiate(d.requiredCapabilities, v6, A.mode).ok && C.negotiate(d.requiredCapabilities, A.descriptor, A.mode).ok));
    /* observe.dyinglight: one sample per packet, never kept; missing, duplicate and unavailable are gaps */
    const d = await b1Run(['lifecycle', 'observe.dyinglight']);
    d.r.x({ kind: 'x.dyinglight', packet: 1, active: true, generation: 3, clockMs: 5000 }); pk(d.r, 1, [1, 100]);
    pk(d.r, 2, [1, 100]);
    d.r.x({ kind: 'x.dyinglight', packet: 3, active: true, generation: 3, clockMs: 5040 }); d.r.x({ kind: 'x.dyinglight', packet: 3, active: true, generation: 3, clockMs: 5040 }); pk(d.r, 3, [1, 100]);
    d.r.x({ kind: 'x.incomplete', packet: 4, family: 'dyinglight', reason: 'unavailable' }); pk(d.r, 4, [1, 100]);
    d.r.x({ kind: 'x.dyinglight', packet: 5, active: false, generation: -1, clockMs: 1 }); pk(d.r, 5, [1, 100]);
    await d.e.flush();
    const df = b1Frames(d).map(f => f.observed);
    check('B1-3 observe.dyinglight: the packet\'s sample reaches the day; a missing, duplicate, unavailable or malformed one is a gap, never the previous sample; every message schema-valid',
        df.length === 5 && JSON.stringify(df[0] && df[0].dyingLight) === '{"active":true,"generation":3,"clockMs":5000}' && b1Gaps(df[0], 'observe.dyinglight') === '' &&
        !(df[1] && df[1].dyingLight) && b1Gaps(df[1], 'observe.dyinglight') === 'missing' && !(df[2] && df[2].dyingLight) && b1Gaps(df[2], 'observe.dyinglight') === 'missing' &&
        b1Gaps(df[3], 'observe.dyinglight') === 'unavailable' && b1Gaps(df[4], 'observe.dyinglight') === 'missing' &&
        d.raw.every(m => !valid(m, 'evidence-message.schema.json').length) && d.messages.every(m => !valid(m, 'day-message.schema.json').length), [df, d.raw.flatMap(m => valid(m, 'evidence-message.schema.json')).slice(0, 4)]);
    await detachAll(d.att, d.e);
    /* observe.strategy-local: fresh samples only, audio only with both readiness flags */
    const s = await b1Run(['lifecycle', 'observe.strategy-local']);
    const sample = (at: number, audio: boolean, map = true): TrophyLocalStrategyView => ({ sampleAt: at, mapReady: map, voiceConnected: true, audioActive: audio });
    s.r.x({ kind: 'x.strategy.local', packet: 1, sample: sample(s.clock.t, true) }); pk(s.r, 1, [1, 100]);
    s.r.x({ kind: 'x.strategy.local', packet: 2, sample: sample(s.clock.t - 1500, false) }); pk(s.r, 2, [1, 100]);
    s.r.x({ kind: 'x.strategy.local', packet: 3, sample: sample(s.clock.t, true, false) }); pk(s.r, 3, [1, 100]);
    s.r.x({ kind: 'x.strategy.local', packet: 4, sample: sample(s.clock.t + 500, false) }); pk(s.r, 4, [1, 100]);
    s.r.x({ kind: 'x.strategy.local', packet: 5, sample: sample(s.clock.t - 200, false) }); pk(s.r, 5, [1, 100]);
    await s.e.flush();
    const sf = b1Frames(s).map(f => f.observed);
    check('B1-4 observe.strategy-local: a fresh sample reaches the day; one older than 1 s, from the future, or audio without map coverage is a gap',
        sf.length === 5 && !!(sf[0] && sf[0].localStrategy && sf[0].localStrategy.audioActive) && b1Gaps(sf[1], 'observe.strategy-local') === 'missing' && !(sf[1] && sf[1].localStrategy) &&
        b1Gaps(sf[2], 'observe.strategy-local') === 'missing' && b1Gaps(sf[3], 'observe.strategy-local') === 'missing' && !!(sf[4] && sf[4].localStrategy && !sf[4].localStrategy.audioActive) &&
        s.raw.every(m => !valid(m, 'evidence-message.schema.json').length), sf);
    await detachAll(s.att, s.e);
    /* assistance.none: the adapter's probe on every world transaction, fail closed */
    let probe: () => TrophyAssistanceView = () => ({ complete: true, unassistedSinceSpawn: true });
    const a = await b1Run(['assistance.none', 'lifecycle', 'ownership'], () => probe());
    pk(a.r, 1, [1, 100]);
    probe = () => { throw new Error('probe'); }; pk(a.r, 2, [1, 100]);
    probe = () => ({ complete: false, unassistedSinceSpawn: true }); pk(a.r, 3, [1, 100]);
    probe = () => ({ complete: true, unassistedSinceSpawn: false }); pk(a.r, 4, [1, 100]);
    await a.e.flush();
    const af = b1Frames(a).map(f => f.assistance ? f.assistance.complete + ':' + f.assistance.unassistedSinceSpawn : '-').join();
    const noProbe = await b1Run(['assistance.none', 'lifecycle', 'ownership']);
    const other = await b1Run(['consumption.own', 'lifecycle', 'world.mass'], () => ({ complete: true, unassistedSinceSpawn: true }));
    pk(other.r, 1, [1, 100]);
    await other.e.flush();
    check('B1-5 assistance.none: the probe\'s proof on every frame; a throwing or contradictory probe is unknown (complete false); without a probe the handle does not offer it (unavailable); a day not requiring it gets no assistance and no new family bit',
        af === 'true:true,false:false,false:false,true:false' && a.raw.every(m => !valid(m, 'evidence-message.schema.json').length) && a.messages.every(m => !valid(m, 'day-message.schema.json').length) &&
        !noProbe.h.adapter.descriptor.capabilities.some(c => c.id === 'assistance.none') && noProbe.att.diagnostics().state === 'unavailable' &&
        b1Frames(other).length === 1 && b1Frames(other).every(f => f.assistance === undefined && f.observed === undefined) && (other.h.plan().families & (1024 | 2048)) === 0,
        [af, noProbe.att.diagnostics().state, a.raw.flatMap(m => valid(m, 'evidence-message.schema.json')).slice(0, 4)]);
    for (const b of [a, noProbe, other]) await detachAll(b.att, b.e);
    /* contract 1.9.0 (#223 L7): official Experimental is its own mode; a day requiring source.agario.experimental never
     * negotiates in FFA, and the Experimental offers leave out what depends on telling a virus from a mothercell */
    const exp = A.descriptor.capabilities.filter(c => c.modes.includes('agario.experimental')).map(c => c.id).sort().join();
    const jan7 = (JSON.parse(read(SDK + 'candidates/01-07-r1/description.json')) as { capabilities: string[] }).capabilities;
    const xNeed = REQ(jan7.concat(['source.agario.experimental']));
    const xOffer = offer(['source.agario.experimental', 'source.agario.live'], 9);
    check('B1-6 source.agario.experimental (1.9.0): needs minor 9; offered by Legend Mod in agario.experimental only, with the Experimental set; January 7 plus it negotiates in Experimental, never in FFA; January 1 and 2 negotiate in FFA as before',
        C.negotiate(REQ(['source.agario.experimental']), xOffer, 'm').ok && !C.negotiate(REQ(['source.agario.experimental']), { ...xOffer, supportedMinor: 8 }, 'm').ok &&
        A.descriptor.capabilities.find(c => c.id === 'source.agario.experimental')!.modes.join() === 'agario.experimental' &&
        exp === 'assistance.none,combat.accounting,combat.eats,consumption.own,lifecycle,observe.cell-deltas,observe.consumption,observe.dyinglight,observe.input,observe.own-cells,observe.source,observe.strategy-local,observe.units,ownership,rank.fresh,rank.listed,source.agario.experimental,source.agario.live,world.cells,world.interval,world.mass' &&
        C.negotiate(xNeed, A.descriptor, 'agario.experimental').ok && !C.negotiate(xNeed, A.descriptor, 'agario.ffa').ok && !C.negotiate(xNeed, A.descriptor, 'agario.teams').ok &&
        A.experimentalMode === 'agario.experimental' && olds.every(dd => C.negotiate(dd.requiredCapabilities, A.descriptor, A.mode).ok), exp);
    /* contract 1.10.0 (#223, Day 10): the official Expanding Land FFA server, its own mode */
    const land = A.descriptor.capabilities.filter(c => c.modes.includes('expandingland.ffa')).map(c => c.id).sort().join();
    const lNeed = REQ(['consumption.own', 'lifecycle', 'ownership', 'rank.fresh', 'source.expandingland.live', 'world.interval', 'world.mass']);
    check('B1-7 source.expandingland.live (1.10.0): needs minor 10; offered by Legend Mod in expandingland.ffa only, with the Expanding Land set (no Agar.io source, merge.natural, interference, split, virus, units, clan, party, competition or Full Map sample; combat.eats and combat.accounting since adapter 11); a day requiring it never negotiates on Agar.io, and Agar.io days never in expandingland.ffa',
        C.negotiate(REQ(['source.expandingland.live']), offer(['source.expandingland.live'], 10), 'm').ok && !C.negotiate(REQ(['source.expandingland.live']), offer(['source.expandingland.live'], 9), 'm').ok &&
        A.descriptor.capabilities.find(c => c.id === 'source.expandingland.live')!.modes.join() === 'expandingland.ffa' && A.expandingLandMode === 'expandingland.ffa' &&
        land === 'assistance.none,combat.accounting,combat.eats,consumption.own,lifecycle,observe.dyinglight,observe.own-cells,observe.source,ownership,rank.fresh,rank.listed,source.expandingland.live,world.cells,world.interval,world.mass' &&
        C.negotiate(lNeed, A.descriptor, 'expandingland.ffa').ok && ['agario.ffa', 'agario.experimental', 'agario.teams'].every(m => !C.negotiate(lNeed, A.descriptor, m).ok) &&
        olds.every(dd => !C.negotiate(dd.requiredCapabilities, A.descriptor, 'expandingland.ffa').ok), land);
    /* #223 B1: the UTC day boundaries a rollover in a live game relies on (live-trophies.js G4r: the same-game restart) */
    const edge = (y: number, m: number, d: number): string => {
        const last = Date.UTC(y, m, d, 23, 59, 59, 999), a = C.utcDay(last), b = C.utcDay(last + 1);
        return a.year + '-' + a.date + '>' + b.year + '-' + b.date + ':' + (a.end === last + 1 && b.start === a.end && a.end - a.start === 86400000 && b.end - b.start === 86400000);
    };
    const edges = [edge(2028, 1, 29), edge(2027, 1, 28), edge(2028, 1, 28), edge(2027, 3, 30), edge(2027, 10, 30), edge(2027, 0, 31), edge(2027, 11, 31)].join(' ');
    check('B1-8 UTC rollover dates: leap day 2028-02-29 then 03-01, 2027-02-28 then 03-01, 2028-02-28 then 02-29, 30-day months (April, November), January 31 and the year end; every day exactly 24 h with end = next start',
        edges === '2028-02-29>2028-03-01:true 2027-02-28>2027-03-01:true 2028-02-28>2028-02-29:true 2027-04-30>2027-05-01:true 2027-11-30>2027-12-01:true 2027-01-31>2027-02-01:true 2027-12-31>2028-01-01:true', edges);
    /* contract 1.11.0 (#223, Days 20, 23, 27): observe.input revision 2 (the input device) and observe.source revision 2
     * (the map border in the frame of the positions) through the Legend Mod adapter and the builder */
    const devRun = (min: number, minor = 11): { raw: TrophyEvidenceMessage[]; r: LmRun } | string => {
        const clock = { t: 1000 }, raw: TrophyEvidenceMessage[] = [];
        const st: LmStatus = { scope: 'local', mode: 'agario.ffa', eligible: true, reason: '' };
        const h = A.createLegendModAdapter({ session: 'V', mono: () => clock.t, status: () => st });
        try {
            h.adapter.subscribe({ contractMajor: 1, contractMinor: minor, generation: 'dv' + min, capabilities: [...REQ(['lifecycle', 'ownership']), { id: 'observe.input', minimumRevision: min }, { id: 'observe.source', minimumRevision: min }] }, { publish(m) { raw.push(m); } });
        } catch (e) { return String((e as Error).message); }
        const r = lmDriver(h, raw, clock);
        r.rec({ kind: 'life.start', joined: false });
        r.x({ kind: 'x.source', game: 'agario', protocol: 'p22.c31', mode: ':ffa', cellsMax: 16, features: ['split'], border: [-7071, -7000, 7071, 7142] });
        r.x({ kind: 'x.input', t: clock.t, action: 'split', unit: '', x: 1, y: 2, device: 'touch' });
        r.x({ kind: 'x.input', t: clock.t, action: 'eject', unit: '', x: 1, y: 2, device: 'joystick' as unknown as TrophyInputDevice });
        r.x({ kind: 'x.input', t: clock.t, action: 'aim', unit: '', x: 1, y: 2 });
        r.x({ kind: 'x.input', t: clock.t, action: 'aim', unit: '', x: 3, y: 4, device: 'mouse' });
        pk(r, 1, [1, 100]);
        return { raw, r };
    };
    const d2 = devRun(2), d1 = devRun(1), dOld = devRun(2, 10);
    const ins = (x: ReturnType<typeof devRun>): string => typeof x === 'string' ? x : worldTx(x.raw).flatMap(m => (m.observed && m.observed.inputs) || []).map(i => i.action + ':' + (i.device === undefined ? '-' : i.device)).join();
    const bord = (x: ReturnType<typeof devRun>): string => { if (typeof x === 'string') return x; const s = worldTx(x.raw).map(m => m.observed && m.observed.source)[0]; return s && s.border ? [s.border.minX, s.border.minY, s.border.maxX, s.border.maxY].join() : 'none'; };
    const devValid = typeof d2 !== 'string' && d2.raw.every(m => !valid(m, 'evidence-message.schema.json').length);
    const r2Offer: TrophyAdapterDescriptor = { adapterId: 'v', adapterVersion: '1', contractMajor: 1, supportedMinor: 10, capabilities: [{ id: 'observe.input', revision: 2, modes: ['m'] }, { id: 'ownership', revision: 1, modes: ['m'] }, { id: 'lifecycle', revision: 1, modes: ['m'] }], unavailable: [] };
    check('B1-9 observe.input revision 2 (1.11.0): a day requiring it gets each intent\'s device (touch, mouse; a device the adapter did not name or named wrongly is unknown, never guessed); a revision 1 day gets none; a request below minor 11 and an adapter below minor 11 claiming revision 2 are refused; schema valid',
        ins(d2) === 'split:touch,eject:unknown,aim:unknown,aim:mouse' && ins(d1) === 'split:-,eject:-,aim:-,aim:-' && /requires contract 1\.11/.test(ins(dOld)) && devValid &&
        !C.negotiate([{ id: 'observe.input', minimumRevision: 2 }], r2Offer, 'm').ok && C.negotiate([{ id: 'observe.input', minimumRevision: 2 }], { ...r2Offer, supportedMinor: 11 }, 'm').ok &&
        C.negotiate([{ id: 'observe.input', minimumRevision: 2 }, { id: 'observe.source', minimumRevision: 2 }], A.descriptor, A.mode).ok, [ins(d2), ins(d1), ins(dOld), devValid]);
    check('B1-10 observe.source revision 2 (1.11.0): the border reaches the day in the frame of the positions (raw minX, minY, maxX, maxY), for revision 1 days too (it was always allowed); positions are placed on the map from it',
        bord(d2) === '-7071,-7000,7071,7142' && bord(d1) === '-7071,-7000,7071,7142', [bord(d2), bord(d1)]);
    /* #223 stall-modes: combat.accounting in Experimental, Expanding Land and Party-local (adapter 11, 7-party-local). The
     * same builder settles a segment complete at a stall after complete transactions only: a spiked cell (role other)
     * eating an own cell, or an own cell that left without an eat record, makes the segment incomplete */
    const settleRun = (mode: string, partyLocal: boolean, source: string): string => {
        const clock = { t: 1000 }, raw: TrophyEvidenceMessage[] = [];
        const st: LmStatus = { scope: 'local', mode, eligible: true, reason: '' };
        const h = A.createLegendModAdapter({ session: 'M', mono: () => clock.t, status: () => st, ...(partyLocal ? { partyLocal: true } : {}) });
        const ids = ['combat.accounting', 'combat.eats', 'lifecycle', 'ownership', source];
        if (!C.negotiate(REQ(ids), h.adapter.descriptor, mode).ok) return 'refused';
        h.adapter.subscribe({ contractMajor: 1, contractMinor: h.adapter.descriptor.supportedMinor, generation: 'sm' + mode, capabilities: REQ(ids) }, { publish(m) { raw.push(m); } });
        const r = lmDriver(h, raw, clock);
        r.rec({ kind: 'life.start', joined: false });
        pk(r, 1, [1, 100]); pk(r, 2, [1, 100], [eatX(7, 1, 'player', 'own', 20)]);
        r.wait(700); r.rec({ kind: 'gap', reason: 'stall' });
        pk(r, 3, [1, 120]); pk(r, 4, [1, 120, 2, 50]); pk(r, 5, [1, 120], [eatX(2, 9, 'own', 'other', 50)]);
        r.wait(700); r.rec({ kind: 'gap', reason: 'stall' });
        pk(r, 6, [1, 120, 3, 40]); pk(r, 7, [1, 120], [], { unexplained: true });
        r.wait(700); r.rec({ kind: 'gap', reason: 'stall' });
        pk(r, 8, [1, 120]);
        return raw.filter(m => m.kind === 'lifecycle' && m.transition === 'combat.settled').map(m => m.kind === 'lifecycle' && m.transition === 'combat.settled' ? String(m.complete) : '').join();
    };
    const sx = settleRun(A.experimentalMode, false, 'source.agario.experimental'), sl = settleRun(A.expandingLandMode, false, 'source.expandingland.live');
    const sp = settleRun(A.partyLocalMode, true, 'source.agario.party-local');
    const modeOf = (d: TrophyAdapterDescriptor, id: string): string => (d.capabilities.find(c => c.id === id) || { modes: [] as readonly string[] }).modes.join();
    const r3 = ['01-07', '01-08', '01-10'].map(date => (json('LMexpress/challenges/days/' + date + '/r3/description.json') as { capabilities: string[] }).capabilities);
    check('B1-11 combat.accounting in Experimental, Expanding Land and Party-local (adapter 11, 7-party-local): offered there with combat.eats (merge.natural and interference still not); a stall after complete transactions settles complete, a spiked eater of an own cell (role other) or an unexplained own removal settles incomplete; Days 7, 8 and 10 r3 negotiate in their modes only',
        [sx, sl, sp].every(x => x === 'true,false,false') && A.descriptor.adapterVersion === '11' && A.partyLocalDescriptor.adapterVersion === '7-party-local' &&
        modeOf(A.descriptor, 'combat.accounting') === 'agario.ffa,agario.experimental,expandingland.ffa' && modeOf(A.descriptor, 'combat.eats') === 'agario.ffa,agario.experimental,expandingland.ffa' &&
        modeOf(A.descriptor, 'merge.natural') === 'agario.ffa' && modeOf(A.descriptor, 'interference') === 'agario.ffa' &&
        modeOf(A.partyLocalDescriptor, 'combat.accounting') === 'agario.party' && modeOf(A.partyLocalDescriptor, 'combat.eats') === 'agario.party' &&
        C.negotiate(REQ(r3[0] as string[]), A.descriptor, A.experimentalMode).ok && C.negotiate(REQ(r3[1] as string[]), A.partyLocalDescriptor, A.partyLocalMode).ok &&
        C.negotiate(REQ(r3[2] as string[]), A.descriptor, A.expandingLandMode).ok &&
        r3.every(c => [A.mode, 'agario.teams'].every(m => !C.negotiate(REQ(c), A.descriptor, m).ok)) && !C.negotiate(REQ(r3[0] as string[]), A.descriptor, A.expandingLandMode).ok &&
        !C.negotiate(REQ(r3[2] as string[]), A.descriptor, A.experimentalMode).ok && !C.negotiate(REQ(r3[1] as string[]), A.descriptor, A.partyLocalMode).ok,
        [sx, sl, sp, modeOf(A.descriptor, 'combat.accounting'), modeOf(A.partyLocalDescriptor, 'combat.accounting')]);
}

async function main(): Promise<void> {
    const started = Date.now();
    neutralTests();
    schemaTests();
    await caseTests();
    await storyTests();
    observationTests();
    await noAdapterTests();
    await ledgerTests();
    await monthlyCycleTests();
    await drainTests();
    await ownersTests();
    await candidateTests();
    await january3Tests();
    await clanFfaRuleTests();
    await clanFfaNegotiationTests();
    await clanFfaPipelineTests();
    await clanFfaSourceTests();
    trace = []; traced = 0;
    await adapterTests();
    await detailTests();
    const existing = trace;
    trace = null;
    await equivalenceTests(existing);
    await january3AdapterTests();
    await popsplitCoverageTests();
    await familyTests();
    await b1CapabilityTests();
    await trustedTxParityTests();
    /* K4e (#223 certification): every slot of every published day is completed by at least one executed scenario of
     * the real SDK machine: 01-06 here (its pipeline tests), every other day by its package tests (days/01-DD/rN/tests.js,
     * which fail when a slot was never completed), run here, each in its own process, a few at a time */
    const pubDays = (json('LMexpress/challenges/manifest.json') as { days: { date: string; revision: number }[] }).days;
    const runPkg = (rel: string): Promise<{ status: number | null; out: string }> => new Promise((resolve) => {
        childProcess.execFile(process.execPath, [path.join(root, rel)], { cwd: root, encoding: 'utf8', timeout: 60000, maxBuffer: 16 << 20 }, (err, stdout, stderr) => {
            resolve({ status: err ? (typeof err.code === 'number' ? err.code : null) : 0, out: String(stdout || '') + String(stderr || '') });
        });
    });
    const runAll = async (rels: readonly string[]): Promise<Map<string, { status: number | null; out: string }>> => {
        const res = new Map<string, { status: number | null; out: string }>();
        let next = 0;
        const worker = async (): Promise<void> => { while (next < rels.length) { const rel = rels[next++] as string; res.set(rel, await runPkg(rel)); } };
        await Promise.all(Array.from({ length: Math.max(1, Math.min(8, os.cpus().length - 1)) }, worker));
        return res;
    };
    const failLine = (r: { status: number | null; out: string }): string => r.out.split('\n').find(l => /FAIL/.test(l)) || 'exit ' + r.status;
    const pkgBad: string[] = [];
    const pubRels: string[] = [];
    for (const d of pubDays) {
        if (d.date === '01-06') continue;
        const rel = 'LMexpress/challenges/days/' + d.date + '/r' + d.revision + '/tests.js';
        if (!fs.existsSync(path.join(root, rel))) { pkgBad.push(d.date + ': no tests.js'); continue; }
        pubRels.push(rel);
    }
    /* every other package test of a TypeScript source (the earlier revisions of the days and the SDK candidates of
     * tsconfig.trophy-tests.json): it runs too and passes, so no package test is counted as verified unexecuted */
    const pkgDirs: string[] = [];
    for (const d of fs.readdirSync(path.join(root, 'LMexpress/challenges/days')).sort()) {
        const dd = 'LMexpress/challenges/days/' + d;
        if (!fs.statSync(path.join(root, dd)).isDirectory()) continue;
        for (const r of fs.readdirSync(path.join(root, dd)).sort()) pkgDirs.push(dd + '/' + r);
    }
    for (const c of fs.readdirSync(path.join(root, 'LMexpress/challenges/sdk/candidates')).sort()) pkgDirs.push('LMexpress/challenges/sdk/candidates/' + c);
    const otherRels = pkgDirs.filter(d => fs.existsSync(path.join(root, d, 'tests.ts'))).map(d => d + '/tests.js').filter(rel => pubRels.indexOf(rel) < 0);
    const ran = await runAll(pubRels.concat(otherRels));
    for (const rel of pubRels) {
        const r = ran.get(rel) as { status: number | null; out: string };
        if (r.status !== 0 || !/slot coverage/.test(r.out) || /FAIL/.test(r.out)) pkgBad.push(rel.split('/')[3] + ': ' + failLine(r));
    }
    const otherBad = otherRels.filter(rel => { const r = ran.get(rel); return !r || r.status !== 0 || /FAIL/.test(r.out); }).map(rel => rel + ': ' + failLine(ran.get(rel) as { status: number | null; out: string }));
    const six = covers.get('01-06')?.missing() ?? [1, 2, 3, 4, 5];
    check('K4e slot coverage: every slot of the 31 published days is completed by an executed scenario of the SDK machine (01-06 here, the others by their package tests, all passing)', pkgBad.length === 0 && six.length === 0 && pubDays.length === 31, { pkgBad, six });
    check('K4e every other package test with a TypeScript source (' + otherRels.length + ': earlier revisions of the days, the SDK candidates) runs and passes', otherRels.length > 0 && otherBad.length === 0, otherBad);
    console.log((failures ? failures + ' FAILED' : 'all trophy SDK checks passed') + ' (' + (Date.now() - started) + ' ms)');
    process.exitCode = failures ? 1 : 0;
}
void main().catch(e => { console.log('FAIL ' + String(e && (e as Error).stack || e)); process.exitCode = 1; });
