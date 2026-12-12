/* Shared harness of the daily package tests (days/01-DD/rN/tests.js, #223). Synthetic evidence only:
 * it proves that a package's rules and its SDK wrapping behave as described, never that any mod's
 * evidence is true (sdk/spec/adapter.md "Certification"). It loads the real SDK core, the Legend Mod
 * adapter (for its descriptors) and the package's generated day.js, and it offers:
 *  - check / eq / throws and finish (prints the count, sets the exit code on a failure);
 *  - contract(): description.json against the registered day (API 3, five trials worth 1-5 trophies,
 *    the declared capabilities are exactly the requirements) and the adapter negotiation by mode;
 *  - wrapper(): the canonical-message rules every grouped day inherits (duplicate and older sequence
 *    numbers are ignored, a reversed clock faults the machine, a sequence gap, a boundary or an
 *    ineligible or incomplete frame resets the unfinished attempt, an invalid or foreign checkpoint is
 *    refused, a checkpoint round trip is exact);
 *  - ledger(): the same fixture frames as transactions of a fake adapter through C.create, the
 *    durable ledger and onAward, then a reload of the attachment with the same store: every slot is
 *    awarded once, with its trophies, and no message is malformed and no evaluator faults;
 *  - slot coverage (#223 certification): every machine the package's day makes (its own tests and the
 *    ledger runs) reports the slots its rules completed; finish() checks that each of the five slots
 *    was completed by at least one executed scenario (the day's acceptMask, never a test's own claim). */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const SDK = 'LMexpress/challenges/sdk/';
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

interface AdapterApi {
    readonly mode: string; readonly experimentalMode: string; readonly partyLocalMode: string;
    readonly descriptor: TrophyAdapterDescriptor; readonly partyLocalDescriptor: TrophyAdapterDescriptor;
}
export interface Description {
    readonly date: string; readonly revision: number; readonly apiVersion: number; readonly title: string; readonly introduction: string;
    readonly capabilities: readonly string[];
    readonly trials: readonly { readonly slot: number; readonly title: string; readonly instructions: string; readonly trophies: number }[];
}
/* a fixture frame: the canonical frame fields a test writes; header fields are filled in */
export type Fixture = Partial<Omit<TrophyDayFrame, 'kind' | 'version'>> & { readonly life: string };

export interface Kit {
    readonly C: TrophySdkGlobal; readonly A: AdapterApi; readonly day: TrophyGroupedDay; readonly desc: Description; readonly name: string;
    /* the slots (bit n-1 for slot n) any of the day's machines completed so far */
    covered(): number;
    check(label: string, ok: boolean, detail?: unknown): void;
    eq(label: string, actual: unknown, expected: unknown): void;
    throws(label: string, fn: () => unknown): void;
    finish(): void;
}

/* Slot coverage (#223 certification) for a package test: proxy(C) is the SDK as the day's day.js sees it,
 * with authoring.defineGroupedDay wrapped once at registration, so that every state machine the day makes
 * (the test's own and the SDK's) reports the slots completed after each message it accepted. With report (the package tests
 * that do not use load()), the process prints the coverage at its exit and fails when a slot was never
 * completed by any executed scenario. */
export interface Coverage { proxy(C: TrophySdkGlobal): TrophySdkGlobal; covered(): number; missing(): number[] }
export function coverage(report = true): Coverage {
    let cover = 0;
    const missing = (): number[] => [1, 2, 3, 4, 5].filter(n => !(cover & (1 << (n - 1))));
    if (report) process.on('exit', () => {
        const miss = missing();
        if (miss.length) { console.log('FAIL slot coverage: slots never completed by an executed scenario: ' + miss.join()); process.exitCode = 1; }
        else console.log('slot coverage: each of the five slots completed by at least one executed scenario (the SDK machine\'s completed slots)');
    });
    return {
        covered: () => cover, missing,
        proxy(C) {
            const authoring: TrophyAuthoringApi = Object.freeze(Object.assign({}, C.authoring, {
                defineGroupedDay<P extends object, F>(h: TrophyGroupedDayHooks<P, F>): TrophyGroupedDay {
                    /* the SDK machine (frames, boundaries and settlements alike): its acceptMask result is the
                     * day's completed slots after each canonical message */
                    const g = C.authoring.defineGroupedDay<P, F>(h);
                    return Object.freeze(Object.assign({}, g, {
                        create(cp: TrophyGroupCheckpoint | null): TrophyDayMachine {
                            const m = g.create(cp);
                            return Object.freeze({
                                acceptMask(msg: TrophyDayMessage): number { const r = m.acceptMask(msg); cover |= r; return r; },
                                checkpoint: () => m.checkpoint(), progress: (slot: TrophySlot) => m.progress(slot), resetContinuity: () => m.resetContinuity()
                            });
                        }
                    }));
                }
            }));
            return Object.freeze(Object.create(C, { authoring: { value: authoring, enumerable: true } }) as TrophySdkGlobal);
        }
    };
}

export async function load(dir: string, name: string): Promise<Kit> {
    const rel = path.relative(root, dir).replace(/\\/g, '/') + '/';
    const desc = JSON.parse(read(rel + 'description.json')) as Description;
    const env = (new Function(read(SDK + 'src/core/trophy-core.js') + '\n' + read(SDK + 'adapters/legend-mod/legend-mod-adapter.js') +
        '\nreturn { C: DailyTrophies, A: LMTrophyAdapter };') as () => { C: TrophySdkGlobal; A: AdapterApi })();
    const C = env.C;
    const cov = coverage(false), proxy = cov.proxy(C);
    const day = await C.loadDay(desc.date, desc.revision, async () => { (new Function('DailyTrophies', read(rel + 'day.js')) as (d: TrophySdkGlobal) => void)(proxy); });
    let passed = 0, failed = 0;
    const kit: Kit = {
        C, A: env.A, day, desc, name,
        covered: () => cov.covered(),
        check(label, ok, detail) {
            if (ok) passed++;
            else { failed++; console.log('FAIL ' + label + (detail === undefined ? '' : '  ' + JSON.stringify(detail).slice(0, 400))); }
        },
        eq(label, actual, expected) {
            const a = JSON.stringify(actual), b = JSON.stringify(expected);
            kit.check(label, a === b, { actual, expected });
        },
        throws(label, fn) {
            let threw = false;
            try { fn(); } catch { threw = true; }
            kit.check(label, threw);
        },
        finish() {
            const miss = cov.missing();
            kit.check('slot coverage: each of the five slots is completed by at least one executed scenario (the SDK machine\'s completed slots)', miss.length === 0, { missing: miss });
            if (!miss.length) console.log('slot coverage: each of the five slots completed by at least one executed scenario (the SDK machine\'s completed slots)');
            console.log(name + ': ' + passed + ' checks passed' + (failed ? ', ' + failed + ' FAILED' : ''));
            if (failed) process.exitCode = 1;
        }
    };
    return kit;
}

/* description.json is the canonical text of the package: it must describe what the day registers */
export function contract(k: Kit, modes: readonly { readonly label: string; readonly descriptor: TrophyAdapterDescriptor; readonly mode: string; readonly ok: boolean }[]): void {
    const d = k.desc, ids = k.day.requiredCapabilities.map(c => c.id);
    k.check('description: API 3, date ' + k.day.date + ', revision ' + k.day.revision + ', five trials in slot order worth 1-5 trophies, with titles and instructions',
        d.apiVersion === 3 && d.date === k.day.date && d.revision === k.day.revision && k.day.apiVersion === 3 && d.trials.length === 5 &&
        d.trials.every((t, i) => t.slot === i + 1 && t.trophies === i + 1 && t.title.length > 2 && t.instructions.length > 10) &&
        d.title.length > 2 && d.introduction.length > 40 &&
        Object.keys(d).sort().join() === 'apiVersion,capabilities,date,introduction,revision,title,trials', d);
    k.eq('description lists exactly the capabilities the day requires (sorted, unique)', d.capabilities, ids);
    const slots = k.day.slotCapabilities;
    k.check('slot capabilities, when declared, name only required capabilities', !slots || (slots.length === 5 && slots.every(s => s.every(id => ids.indexOf(id) >= 0))));
    for (const m of modes) {
        const n = k.C.negotiate(k.day.requiredCapabilities, m.descriptor, m.mode);
        k.check('negotiation ' + m.label + (m.ok ? ' succeeds' : ' is refused'), n.ok === m.ok, n.missing);
    }
    for (let s = 1 as TrophySlot; s <= 5; s = (s + 1) as TrophySlot) {
        const rows = k.day.create(null).progress(s);
        k.check('slot ' + s + ' objectives start at zero and not done', rows.length > 0 && rows.every(r => r.current === 0 && !r.done && r.target > 0), rows);
        /* the SDK's own row rule (progressRows): a row it refuses faults the day at its first save */
        k.check('slot ' + s + ' objective ids and labels pass the SDK row rule', rows.every(r => /^[a-z0-9][a-z0-9_-]{0,31}$/.test(r.id) && r.label.trim().length > 0 && r.label.length <= 80 && r.unit.length <= 16), rows.map(r => r.id));
    }
}

/* The canonical message rules every grouped day inherits (defineGroupedDay). make(seq, at) must
 * return a frame that, accepted after `prime` (a frame list starting the attempt), changes the
 * checkpoint; it is used to prove that a duplicate or older message changes nothing. */
export function wrapper(k: Kit, frames: (seq0: number, at0: number) => TrophyDayFrame[]): void {
    const m = k.day.create(null), fs1 = frames(1, 1000);
    for (const f of fs1) m.acceptMask(f);
    const cp = JSON.stringify(m.checkpoint());
    k.check('the fixture changes progress (a test of the test)', cp !== JSON.stringify(k.day.create(null).checkpoint()), cp);
    for (const f of fs1) m.acceptMask(f);
    k.eq('every frame delivered again (duplicate sequence numbers) is ignored', JSON.stringify(m.checkpoint()), cp);
    const last = fs1[fs1.length - 1] as TrophyDayFrame;
    k.eq('an older sequence number is ignored', m.acceptMask({ ...last, seq: last.seq - 1 }) === 0 && JSON.stringify(m.checkpoint()) === cp, true);
    k.throws('a reversed clock faults the machine', () => m.acceptMask({ ...last, seq: last.seq + 1, at: last.at - 1 }));
    k.throws('a faulted machine stays faulted', () => m.checkpoint());
    const r = k.day.create(JSON.parse(cp) as TrophyGroupCheckpoint);
    k.eq('checkpoint round trip (reload) is exact', JSON.stringify(r.checkpoint()), cp);
    const c = JSON.parse(cp) as TrophyGroupCheckpoint;
    k.throws('a checkpoint of another schema is refused', () => k.day.create({ ...c, schema: c.schema + 1 }));
    k.throws('a checkpoint of another revision is refused', () => k.day.create({ ...c, revision: c.revision + 1 }));
    k.throws('a checkpoint of another date is refused', () => k.day.create({ ...c, date: c.date === '01-01' ? '01-02' : '01-01' }));
    k.throws('a checkpoint with an unknown field is refused', () => k.day.create({ ...c, data: { ...(c.data as object), extra: 1 } }));
    k.throws('a checkpoint with a negative counter is refused', () => {
        const data = { ...(c.data as Record<string, number>) };
        const key = Object.keys(data)[0] as string;
        data[key] = -1;
        k.day.create({ ...c, data });
    });
}

/* A gap in the sequence numbers, a boundary, or an ineligible or incomplete frame inside an attempt:
 * attempt(insert) replays the attempt frames with `insert` applied before the frame at index cut, and
 * returns the progress mask; the attempt must not complete. */
export function interruptions(k: Kit, attempt: (seq0: number, at0: number) => TrophyDayFrame[], cut: number, completes: (m: TrophyDayMachine) => boolean): void {
    const run = (edit: (fs: TrophyDayFrame[]) => TrophyDayMessage[]): TrophyDayMachine => {
        const m = k.day.create(null);
        for (const f of edit(attempt(1, 1000))) m.acceptMask(f);
        return m;
    };
    k.check('the uninterrupted attempt completes (a test of the test)', completes(run(fs => fs)));
    const shift = (fs: TrophyDayFrame[], by: number, from: number): TrophyDayFrame[] => fs.map((f, i) => i >= from ? { ...f, seq: f.seq + by } : f);
    k.check('a skipped sequence number (gap) inside the attempt resets it', !completes(run(fs => shift(fs, 1, cut))));
    for (const reason of ['gap', 'life-end', 'reset', 'ineligible'] as const) {
        k.check('a ' + reason + ' boundary inside the attempt resets it', !completes(run(fs => {
            const g = shift(fs, 1, cut), at = (fs[cut - 1] as TrophyDayFrame).at, b = fs[cut - 1] as TrophyDayFrame;
            const out: TrophyDayMessage[] = g.slice(0, cut);
            out.push({ kind: 'boundary', version: 1, stream: b.stream, life: b.life, localLife: b.localLife, ownedLives: b.ownedLives, seq: b.seq + 1, at, reason });
            return out.concat(g.slice(cut));
        })));
    }
    k.check('an ineligible frame inside the attempt resets it', !completes(run(fs => fs.map((f, i) => i === cut ? { ...f, eligible: false } : f))));
    k.check('an incomplete frame (continuity false) inside the attempt resets it', !completes(run(fs => fs.map((f, i) => i === cut ? { ...f, continuity: false } : f))));
    k.check('a new stream (reconnect) inside the attempt resets it', !completes(run(fs => fs.map((f, i) => i >= cut ? { ...f, stream: f.stream + '.again' } : f))));
}

/* frames in canonical form from fixtures: consecutive sequence numbers, the given times */
export function frames(list: readonly (Fixture & { readonly at: number })[], seq0 = 1): TrophyDayFrame[] {
    return list.map((x, i) => ({
        kind: 'frame', version: 1, seq: seq0 + i, stream: x.stream || 'stream', localLife: x.life, ownedLives: x.ownedLives || [x.life],
        eligible: x.eligible !== false, continuity: x.continuity !== false, spawnConfirmed: x.spawnConfirmed === true, ...x
    }) as TrophyDayFrame);
}

/* ---- the SDK runtime and its ledger, with a fake adapter that offers the day's requirements ---- */
interface Task { fn: () => void; ms: number; off: boolean }
interface Store extends TrophyLedgerStore { readonly days: Map<string, TrophyDayRecord>; readonly awarded: Map<string, TrophyAward> }
function memStore(): Store {
    const days = new Map<string, TrophyDayRecord>(), awarded = new Map<string, TrophyAward>();
    const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    return {
        days, awarded,
        async read(key) { return { record: days.has(key) ? clone(days.get(key) as TrophyDayRecord) : null, awarded: [...awarded.values()].filter(a => a.id.startsWith(key + '|')).map(a => a.slot) }; },
        async write(w) {
            if ((days.get(w.key)?.seq || 0) !== w.expectSeq) return 'conflict';
            days.set(w.key, clone(w.record));
            for (const a of w.awards) if (!awarded.has(a.id)) awarded.set(a.id, clone(a));
            return 'ok';
        },
        async awards(scope) { return [...awarded.values()].filter(a => a.scope === scope); }
    };
}
function implied(C: TrophySdkGlobal, ids: readonly string[]): string[] {
    void C;
    const registry = (JSON.parse(read(SDK + 'spec/capabilities.json')) as { capabilities: { id: string; requires: string[] }[] }).capabilities;
    const all = new Set(ids);
    for (let grew = true; grew;) {
        grew = false;
        for (const c of registry) if (all.has(c.id)) for (const r of c.requires) if (!all.has(r)) { all.add(r); grew = true; }
    }
    return [...all].sort();
}
export interface LedgerResult { readonly awards: readonly TrophyAward[]; readonly announced: readonly TrophyAward[]; readonly counters: TrophyIngressCounters; readonly states: readonly string[] }
/* runs: one list of fixtures per attachment (the second and later are reloads of the page with the
 * same store). Each fixture becomes a transaction (source 'competition' when it carries competition);
 * a new life starts with a life.start lifecycle message. */
export async function ledger(k: Kit, modes: string | readonly string[], runs: readonly (readonly Fixture[])[], day = 1): Promise<LedgerResult> {
    /* one mode for every run, or one per run (a day of several modes plays each run in its own) */
    const modeOf = (i: number): string => typeof modes === 'string' ? modes : modes[i] as string, all = typeof modes === 'string' ? [modes] : [...new Set(modes)];
    const C = k.C, store = memStore(), tasks: Task[] = [], announced: TrophyAward[] = [], states: string[] = [];
    let mono = 1000;
    const minor = C.contract.minor, revs = new Map(k.day.requiredCapabilities.map(r => [r.id, r.minimumRevision]));
    const descriptor: TrophyAdapterDescriptor = { adapterId: 'package-test', adapterVersion: '1', contractMajor: 1, supportedMinor: minor,
        capabilities: implied(C, k.day.requiredCapabilities.map(r => r.id)).map(id => ({ id, revision: revs.get(id) || 1, modes: all })), unavailable: [] };
    const [mm, dd] = k.day.date.split('-').map(Number) as [number, number];
    const P: TrophyPlatform = {
        session: 'sess', mono: () => mono, wall: () => Date.UTC(2027, mm - 1, dd + day - 1, 12),
        schedule(fn, ms) { const t = { fn, ms, off: false }; tasks.push(t); return () => { t.off = true; }; },
        openStore: async () => store, lease: async () => () => undefined,
        resolveDay: async date => date === k.day.date ? k.day : null,
        onAward(a) { announced.push(a); }, onChange() { /* repaint */ }
    };
    const settle = async (): Promise<void> => { for (let j = 0; j < 20; j++) await Promise.resolve(); };
    const flush = async (): Promise<void> => {
        for (let i = 0; i < 20000; i++) {
            await settle();
            const t = tasks.filter(x => !x.off && x.ms === 0)[0];
            if (!t) { await settle(); if (!tasks.some(x => !x.off && x.ms === 0)) return; continue; }
            t.off = true; t.fn();
        }
        throw new Error('SDK scheduler did not settle');
    };
    let counters: TrophyIngressCounters | null = null;
    for (const [ri, run] of runs.entries()) {
        const mode = modeOf(ri);
        let sink: TrophyEvidenceSink | null = null, gen = '', seq = 0, packet = 0, life = '', stream = '', offset: number | null = null, wanted = true;
        /* a fixture with a time keeps its spacing (a day may compare world.intervalMs with the elapsed
         * time), shifted once per run so that the clock never goes back across runs */
        const header = (at?: number): TrophyMessageHeader => {
            if (at === undefined) mono += 40;
            else { if (offset === null) offset = mono + 40 - at; mono = Math.max(mono, at + offset); }
            return { generation: gen, seq: ++seq, at: mono };
        };
        const adapter: TrophyGameEvidenceAdapter = {
            descriptor,
            subscribe(req, s) {
                /* a request without capabilities (every slot awarded) wants status and lifecycle only */
                gen = req.generation; seq = 0; sink = s; wanted = req.capabilities.length > 0;
                s.publish({ ...header(), kind: 'status', session: 's', scope: 'u', mode, eligible: true, reason: '' });
                return { close() { /* idempotent */ } };
            }
        };
        const att = await C.create(P).attach(adapter);
        await att.ready; await flush();
        for (const f of run) {
            const send = (m: object): void => { if (sink) sink.publish(m as TrophyEvidenceMessage); };
            const st = f.stream || 'stream';
            if (f.life !== life || st !== stream) {
                life = f.life; stream = st;
                send({ ...header(f.at), kind: 'lifecycle', transition: 'life.start', stream, life, spawnConfirmed: f.spawnConfirmed === true });
            }
            if (!wanted) continue;
            const h = header(f.at);
            const body: Record<string, unknown> = {
                ...h, kind: 'transaction', source: f.competition ? 'competition' : 'world', session: 's', scope: 'u', server: 'srv', connection: 1, epoch: 1,
                packet: ++packet, stream, life, owners: { local: life, units: (f.ownedLives || [life]).filter(x => x !== life), complete: true },
                complete: f.continuity !== false, spawnConfirmed: f.spawnConfirmed === true, time: { lo: h.at, hi: h.at }
            };
            for (const fam of ['world', 'rank', 'combat', 'splitInteractions', 'consumption', 'observed', 'competition', 'assistance', 'board'] as const) if (f[fam] !== undefined) body[fam] = f[fam];
            send(body);
            if (seq % 16 === 0) await flush();
        }
        await flush();
        const d = att.diagnostics();
        states.push(d.state);
        counters = d.counters;
        const done = att.detach(); await flush(); await done;
    }
    return { awards: [...store.awarded.values()].sort((a, b) => a.slot - b.slot), announced, counters: counters as TrophyIngressCounters, states };
}
/* the checks of a complete ledger run: five awards once each, worth 1-5 trophies (15), announced once */
export function ledgerComplete(k: Kit, r: LedgerResult, label: string): void {
    k.eq(label + ': the ledger holds each of the five slots once', r.awards.map(a => a.slot), [1, 2, 3, 4, 5]);
    k.eq(label + ': fifteen trophies', r.awards.reduce((n, a) => n + a.trophies, 0), 15);
    k.eq(label + ': each award announced once (onAward after its commit)', r.announced.map(a => a.slot).sort(), [1, 2, 3, 4, 5]);
    k.eq(label + ': no malformed message and no evaluator fault', [r.counters.malformed, r.counters.faults], [0, 0]);
}
