/* Live daily trophies runtime, API version 2 (#140). Trusted first-party classic script, loaded on
 * demand by live-game.js only when today's UTC date is published; nothing of it runs otherwise.
 *
 * Owns: the external package contract (live-api.d.ts: register, evaluator), the deterministic
 * evaluator runtime (LmLiveTracker: ordered evidence delivery, bounded queue and work, failure
 * isolation per slot, continuity breaks, checkpoints, award candidates) and the local trophy ledger
 * (LmLiveStore: the IndexedDB store or a test store; awards are unique per scope, year, date and
 * slot, and every total is derived from them). It knows no date-specific rule: each published day's
 * package (days/MM-DD/rN/live.js) brings its own five evaluators.
 *
 * Never on the gameplay path: the game adapter (live-game.js) only pushes frozen evidence; delivery
 * runs later in bounded slices (schedule), storage is asynchronous and nothing waits for it. A
 * throwing, slow or invalid evaluator disables its own slot for the session and nothing else.
 * Not a sandbox for hostile code and not anti-cheat: local storage can be edited (LIVE.md). */
interface LmLiveStoredSlot {
    readonly slot: number;
    readonly revision: number;
    readonly schema: number;
    readonly checkpoint: LmLiveJsonV2;
    readonly stages: readonly string[];
}
/* one scope, year and date: its five slots' durable progress; seq: the write counter of the record */
interface LmLiveDayRecord {
    readonly id: string;
    readonly scope: string;
    readonly year: number;
    readonly date: string;
    readonly seq: number;
    readonly slots: readonly LmLiveStoredSlot[];
    readonly updatedAt: number;
}
/* one award: unique by id (scope|year|MM-DD|slot); the revision is metadata, not part of the id */
interface LmLiveAward {
    readonly id: string;
    readonly scope: string;
    readonly year: number;
    readonly date: string;
    readonly slot: number;
    readonly trophies: number;
    readonly revision: number;
    readonly at: number;
}
interface LmLiveWrite {
    readonly key: string;
    readonly expectSeq: number;
    readonly record: LmLiveDayRecord;
    readonly awards: readonly LmLiveAward[];
}
/* The ledger. write is one atomic transaction: 'conflict' (nothing written) when the stored record's
 * seq is not expectSeq; an award already stored is kept as it is (never counted twice). */
interface LmLiveStore {
    read(key: string): Promise<{ readonly record: LmLiveDayRecord | null; readonly awarded: readonly number[] }>;
    write(w: LmLiveWrite): Promise<'ok' | 'conflict'>;
    awards(scope: string): Promise<readonly LmLiveAward[]>;
}
type LmLiveEvidenceInputV2 = LmLiveEvidenceV2 extends infer E ? E extends LmLiveEvidenceV2 ? Omit<E, 'seq' | 'session'> : never : never;
type LmLiveStatus = 'loading' | 'tracking' | 'saveFailed' | 'conflict' | 'failed' | 'stopped';
interface LmLiveSlotView {
    readonly slot: number;
    readonly trophies: number;
    readonly completed: boolean;
    /* '' or why the slot is not evaluated this session: error, slow, invalid, restore */
    readonly disabled: string;
    readonly progress: readonly LmLiveProgressV2[];
}
interface LmLiveView {
    readonly status: LmLiveStatus;
    readonly reason: string;
    readonly date: string;
    readonly year: number;
    readonly revision: number;
    readonly slots: readonly LmLiveSlotView[];
}
interface LmLiveTrackerOptions {
    readonly day: LmLiveDayV2;
    readonly scope: string;
    readonly year: number;
    readonly session: string;
    readonly store: LmLiveStore;
    /* runs fn after ms (0: as soon as the page is free); returns its cancel */
    schedule(fn: () => void, ms: number): () => void;
    /* monotonic milliseconds (performance.now) and the wall clock (Date.now, award time only) */
    mono(): number;
    wall(): number;
    /* a durably stored new award (after its write committed) */
    onAward(award: LmLiveAward): void;
    /* the view changed (the caller coalesces its repaint) */
    onChange(): void;
    readonly budgetMs?: number;
    readonly queueMax?: number;
    readonly saveEveryMs?: number;
}
interface LmLiveTracker {
    readonly ready: Promise<void>;
    push(evidence: LmLiveEvidenceInputV2): void;
    view(): LmLiveView;
    /* delivers what is queued, saves and ends; idempotent */
    stop(): Promise<void>;
    /* the save now (tests, page hide); resolves when it settled */
    save(): Promise<void>;
}
interface LmLiveInstance {
    reduce(evidence: LmLiveEvidenceV2): boolean;
    progress(): readonly LmLiveProgressV2[];
    checkpoint(): LmLiveJsonV2;
}
interface LmLiveErased {
    start(checkpoint: LmLiveCheckpointV2 | null): LmLiveInstance;
}
interface LmLiveRuntimeApi extends LmLiveAuthoringApiV2 {
    readonly capabilities: Readonly<Record<string, readonly LmLiveCapabilityV2[]>>;
    readonly limits: Readonly<{ checkpointChars: number; progressLines: number; queueMax: number; budgetMs: number; callMs: number; saveEveryMs: number }>;
    isDate(date: string): boolean;
    utcDay(wall: number): Readonly<{ year: number; date: string; start: number; end: number; annual: boolean }>;
    key(scope: string, year: number, date: string): string;
    load(date: string, revision: number, loadScript: () => Promise<unknown>): Promise<LmLiveDayV2>;
    tracker(options: LmLiveTrackerOptions): LmLiveTracker;
    totals(awards: readonly LmLiveAward[]): Readonly<{ trophies: number; slots: number; days: number }>;
    indexedDbStore(name?: string): Promise<LmLiveStore>;
}
const LMLiveTrophies: LmLiveRuntimeApi = (function (): LmLiveRuntimeApi {
    'use strict';
    const limits = Object.freeze({ checkpointChars: 4096, progressLines: 8, queueMax: 1024, budgetMs: 4, callMs: 50, saveEveryMs: 5000 });
    const allCaps: readonly LmLiveCapabilityV2[] = Object.freeze(['evidence.cells', 'evidence.eat', 'evidence.life', 'evidence.loss', 'evidence.merge', 'evidence.rank', 'evidence.world', 'source.agario.ffa']);
    /* what each source supports; a mode missing here supports nothing (Experimental waits for its captured protocol tests) */
    const capabilities: Readonly<Record<string, readonly LmLiveCapabilityV2[]>> = Object.freeze({ 'agario.ffa': allCaps });
    const dates = new Set(Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2001, 0, i + 1)).toISOString().slice(5, 10)));
    const handles = new WeakMap<LmLiveSlotHandleV2, LmLiveErased>();
    const days = new Map<string, LmLiveDayV2>();
    let pending = '';
    function isDate(date: string): boolean { return typeof date === 'string' && dates.has(date); }
    function utcDay(wall: number) {
        const d = new Date(wall), year = d.getUTCFullYear(), start = Date.UTC(year, d.getUTCMonth(), d.getUTCDate());
        const date = d.toISOString().slice(5, 10);
        return Object.freeze({ year, date, start, end: start + 86400000, annual: dates.has(date) });
    }
    function key(scope: string, year: number, date: string): string { return scope + '|' + year + '|' + date; }
    function evaluator<S>(e: LmLiveEvaluatorV2<S>): LmLiveSlotHandleV2 {
        if (!e || typeof e.initial !== 'function' || typeof e.restore !== 'function' || typeof e.reduce !== 'function' ||
            typeof e.progress !== 'function' || typeof e.checkpoint !== 'function') throw new Error('Invalid live evaluator');
        const erased: LmLiveErased = {
            start(checkpoint) {
                let state: S = checkpoint ? e.restore(checkpoint) : e.initial();
                return {
                    reduce(evidence) {
                        const step: unknown = e.reduce(state, evidence);
                        if (!step || typeof step !== 'object' || typeof (step as { completed?: unknown }).completed !== 'boolean' || !('state' in step)) throw new Error('Invalid live step');
                        const next = step as LmLiveStepV2<S>;
                        state = next.state;
                        return next.completed;
                    },
                    progress() { return e.progress(state); },
                    checkpoint() { return e.checkpoint(state); }
                };
            }
        };
        const handle: LmLiveSlotHandleV2 = Object.freeze({ lmLiveSlotHandle: 2 as const });
        handles.set(handle, erased);
        return handle;
    }
    function validDay(day: LmLiveDayV2, date: string, revision: number): LmLiveDayV2 {
        const caps: unknown = day && day.requiredCapabilities;
        if (!day || day.apiVersion !== 2 || day.date !== date || day.revision !== revision || typeof day.create !== 'function' ||
            !Number.isInteger(day.checkpointSchema) || day.checkpointSchema < 1 || day.checkpointSchema > 999999 || !Array.isArray(caps) || caps.length > 32) throw new Error('Invalid live day');
        const list: readonly unknown[] = caps;
        for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (typeof c !== 'string' || allCaps.indexOf(c as LmLiveCapabilityV2) < 0 || (i && String(list[i - 1]) >= c)) throw new Error('Invalid live capabilities');
        }
        const create = day.create;
        return Object.freeze({ apiVersion: 2 as const, date, revision, checkpointSchema: day.checkpointSchema, requiredCapabilities: Object.freeze(list.slice() as LmLiveCapabilityV2[]), create: (slot: LmLiveSlotV2) => create.call(day, slot) });
    }
    function register(day: LmLiveDayV2): void {
        const id = day && typeof day.date === 'string' ? day.date + '/r' + day.revision : '';
        if (!id || id !== pending || days.has(id)) throw new Error('Unexpected live registration');
        days.set(id, validDay(day, day.date, day.revision));
    }
    /* The day's package: its classic script loaded once (loadScript: _lmLoader.load), then its
     * registration. A missing registration after a resolved load is a failure. */
    async function load(date: string, revision: number, loadScript: () => Promise<unknown>): Promise<LmLiveDayV2> {
        if (!isDate(date) || !Number.isInteger(revision) || revision < 1 || revision > 999999) throw new Error('Invalid live date');
        const id = date + '/r' + revision;
        let day = days.get(id);
        if (!day) {
            if (pending) throw new Error('Another live day is loading');
            pending = id;
            try { await loadScript(); } finally { pending = ''; }
            day = days.get(id);
        }
        if (!day) throw new Error('Live registration missing');
        return day;
    }
    function json(value: unknown): LmLiveJsonV2 {
        const text = JSON.stringify(value);
        if (typeof text !== 'string' || text.length > limits.checkpointChars) throw new Error('Invalid checkpoint');
        const parsed: unknown = JSON.parse(text);
        return parsed as LmLiveJsonV2; /* JSON.parse of JSON.stringify output is JSON data */
    }
    function progressOf(instance: LmLiveInstance): readonly LmLiveProgressV2[] {
        const raw: unknown = instance.progress();
        if (!Array.isArray(raw) || raw.length > limits.progressLines) throw new Error('Invalid progress');
        const list: readonly unknown[] = raw;
        return Object.freeze(list.map(function (item): LmLiveProgressV2 {
            const p = item as Partial<Record<keyof LmLiveProgressV2, unknown>> | null;
            if (!p || typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(p.id) || typeof p.label !== 'string' || !p.label.trim() ||
                p.label.length > 80 || typeof p.current !== 'number' || !isFinite(p.current) || p.current < 0 || typeof p.target !== 'number' ||
                !isFinite(p.target) || p.target <= 0 || p.target > 1e9 || typeof p.done !== 'boolean') throw new Error('Invalid progress line');
            return Object.freeze({ id: p.id, label: p.label, current: Math.min(p.current, 1e9), target: p.target, done: p.done });
        }));
    }
    function validRecord(raw: LmLiveDayRecord | null, id: string): LmLiveDayRecord | null {
        if (raw === null) return null;
        if (!raw || raw.id !== id || !Number.isInteger(raw.seq) || raw.seq < 1 || !Array.isArray(raw.slots) || raw.slots.length !== 5) throw new Error('Corrupt live record');
        raw.slots.forEach(function (s, i) {
            if (!s || s.slot !== i + 1 || !Number.isInteger(s.revision) || s.revision < 1 || !Number.isInteger(s.schema) || s.schema < 1 ||
                !Array.isArray(s.stages) || s.stages.length > 64 || JSON.stringify(s.checkpoint === undefined ? null : s.checkpoint).length > limits.checkpointChars) throw new Error('Corrupt live record');
        });
        return raw;
    }
    function tracker(o: LmLiveTrackerOptions): LmLiveTracker {
        const day = o.day, id = key(o.scope, o.year, day.date);
        const budget = o.budgetMs || limits.budgetMs, queueMax = o.queueMax || limits.queueMax, saveEvery = o.saveEveryMs || limits.saveEveryMs;
        interface Slot {
            readonly slot: LmLiveSlotV2;
            erased: LmLiveErased | null;
            inst: LmLiveInstance | null;
            done: boolean;
            disabled: string;
            stored: LmLiveStoredSlot | null;
            stages: string[];
            cost: number;
            calls: number;
        }
        const slots: Slot[] = ([1, 2, 3, 4, 5] as const).map(n => ({ slot: n, erased: null, inst: null, done: false, disabled: '', stored: null, stages: [], cost: 0, calls: 0 }));
        let queue: LmLiveEvidenceV2[] = [], head = 0, seq = 0, recSeq = 0, status: LmLiveStatus = 'loading', reason = '';
        let cancelDrain: (() => void) | null = null, cancelSave: (() => void) | null = null, dirty = false;
        let saving: Promise<void> | null = null, saveAgain = false, failures = 0, stopping: Promise<void> | null = null;
        const awards: LmLiveAward[] = [];
        function changed(): void { try { o.onChange(); } catch (e) { } }
        function disable(s: Slot, why: string): void {
            if (s.disabled) return;
            s.disabled = why;
            s.inst = null;
            changed();
        }
        function cp(s: Slot): LmLiveCheckpointV2 | null {
            return s.stored ? { revision: s.stored.revision, schema: s.stored.schema, data: s.stored.checkpoint } : null;
        }
        function start(s: Slot, checkpoint: LmLiveCheckpointV2 | null): void {
            try {
                if (!s.erased) throw new Error('Missing evaluator');
                s.inst = s.erased.start(checkpoint ? Object.freeze({ revision: checkpoint.revision, schema: checkpoint.schema, data: json(checkpoint.data) }) : null);
                progressOf(s.inst);
            } catch (e) { disable(s, checkpoint ? 'restore' : 'error'); }
        }
        /* a continuity break: only the durable part of each state goes on */
        function rebuild(s: Slot): void {
            if (!s.inst || s.done) return;
            try {
                const data = json(s.inst.checkpoint());
                start(s, { revision: day.revision, schema: day.checkpointSchema, data });
            } catch (e) { disable(s, 'invalid'); }
        }
        function award(s: Slot): void {
            s.done = true;
            try { if (s.inst) progressOf(s.inst).forEach(p => { if (p.done && s.stages.indexOf(p.id) < 0) s.stages.push(p.id); }); } catch (e) { }
            awards.push(Object.freeze({ id: id + '|' + s.slot, scope: o.scope, year: o.year, date: day.date, slot: s.slot, trophies: s.slot, revision: day.revision, at: o.wall() }));
            void save();
        }
        function deliver(ev: LmLiveEvidenceV2): void {
            const boundary = ev.kind === 'life.end' || ev.kind === 'gap';
            for (const s of slots) {
                if (s.done || !s.inst) continue;
                const t0 = o.mono();
                let completed = false;
                try { completed = s.inst.reduce(ev) === true; } catch (e) { disable(s, 'error'); continue; }
                const spent = o.mono() - t0;
                s.cost += spent;
                if (++s.calls >= 1000) { s.calls = 0; s.cost = 0; }
                if (spent > limits.callMs || s.cost > 250) { disable(s, 'slow'); continue; }
                dirty = true;
                if (completed) award(s);
                else if (boundary) rebuild(s);
            }
            if (boundary) void save();
        }
        function drain(): void {
            cancelDrain = null;
            if (status !== 'tracking' && status !== 'saveFailed') return;
            const t0 = o.mono();
            while (head < queue.length) {
                const ev = queue[head++];
                if (ev) deliver(ev);
                if (o.mono() - t0 >= budget) break;
            }
            if (head >= queue.length) { queue = []; head = 0; }
            else if (head > 256) { queue = queue.slice(head); head = 0; }
            if (head < queue.length) cancelDrain = o.schedule(drain, 0);
            if (dirty && !cancelSave && !saving) cancelSave = o.schedule(function () { cancelSave = null; void save(); }, saveEvery);
            changed();
        }
        function push(input: LmLiveEvidenceInputV2): void {
            if (status === 'stopped' || status === 'failed' || status === 'conflict' || stopping) return;
            if (queue.length - head >= queueMax) {
                /* overflow: what is queued is dropped and replaced by one gap (continuity broken) */
                queue = []; head = 0;
                const gap: LmLiveGapV2 = { kind: 'gap', reason: 'overflow', t: input.t, conn: input.conn, life: input.life, epoch: input.epoch, packet: input.packet, seq: ++seq, session: o.session };
                queue.push(Object.freeze(gap));
                return;
            }
            const ev = Object.freeze(Object.assign({}, input, { seq: ++seq, session: o.session })) as LmLiveEvidenceV2;
            queue.push(ev);
            if (!cancelDrain && status !== 'loading') cancelDrain = o.schedule(drain, 0);
        }
        function snapshot(): LmLiveDayRecord {
            return Object.freeze({
                id, scope: o.scope, year: o.year, date: day.date, seq: recSeq + 1, updatedAt: o.wall(),
                slots: Object.freeze(slots.map(function (s): LmLiveStoredSlot {
                    if (s.inst && !s.disabled) {
                        try {
                            const data = json(s.inst.checkpoint());
                            if (!s.done) progressOf(s.inst).forEach(p => { if (p.done && s.stages.indexOf(p.id) < 0 && s.stages.length < 64) s.stages.push(p.id); });
                            return Object.freeze({ slot: s.slot, revision: day.revision, schema: day.checkpointSchema, checkpoint: data, stages: Object.freeze(s.stages.slice()) });
                        } catch (e) { disable(s, 'invalid'); }
                    }
                    /* a disabled slot keeps what was stored (no destructive recovery) */
                    return s.stored || Object.freeze({ slot: s.slot, revision: day.revision, schema: day.checkpointSchema, checkpoint: null, stages: Object.freeze(s.stages.slice()) });
                }))
            });
        }
        function save(): Promise<void> {
            if (status === 'loading' || status === 'failed' || status === 'conflict' || (status === 'stopped' && !stopping)) return Promise.resolve();
            if (saving) { saveAgain = true; return saving; }
            if (cancelSave) { cancelSave(); cancelSave = null; }
            const record = snapshot(), batch = awards.slice();
            dirty = false;
            saving = (async function () {
                try {
                    const result = await o.store.write({ key: id, expectSeq: recSeq, record, awards: batch });
                    if (result !== 'ok') { status = 'conflict'; reason = 'otherWriter'; queue = []; head = 0; changed(); return; }
                    recSeq = record.seq;
                    slots.forEach((s, i) => { s.stored = record.slots[i] || s.stored; });
                    failures = 0;
                    if (status === 'saveFailed') { status = 'tracking'; reason = ''; }
                    batch.forEach(a => {
                        const at = awards.indexOf(a);
                        if (at >= 0) awards.splice(at, 1);
                        try { o.onAward(a); } catch (e) { }
                    });
                    changed();
                } catch (e) {
                    dirty = true;
                    failures++;
                    if (status === 'tracking') { status = 'saveFailed'; reason = 'storage'; }
                    changed();
                    /* bounded retry: 2 s, 4 s, ... at most 60 s apart; awards stay pending, never shown */
                    if (!stopping && failures < 8 && !cancelSave) cancelSave = o.schedule(function () { cancelSave = null; void save(); }, Math.min(60000, 1000 * Math.pow(2, failures)));
                } finally {
                    saving = null;
                    if (saveAgain && status !== 'conflict') { saveAgain = false; void save(); }
                }
            })();
            return saving;
        }
        const ready = (async function () {
            try {
                const got = await o.store.read(id);
                const record = validRecord(got.record, id);
                recSeq = record ? record.seq : 0;
                for (const s of slots) {
                    const stored = record ? record.slots[s.slot - 1] || null : null;
                    s.stored = stored;
                    s.stages = stored ? stored.stages.slice() : [];
                    s.done = got.awarded.indexOf(s.slot) >= 0;
                    if (s.done) continue;
                    try { s.erased = handles.get(day.create(s.slot)) || null; } catch (e) { s.erased = null; }
                    start(s, cp(s));
                }
                if (status === 'loading') status = 'tracking';
            } catch (e) {
                status = 'failed';
                reason = e instanceof Error && /Corrupt/.test(e.message) ? 'corrupt' : 'storage';
                queue = []; head = 0;
            }
            changed();
            if (status === 'tracking' && head < queue.length && !cancelDrain) cancelDrain = o.schedule(drain, 0);
        })();
        function view(): LmLiveView {
            return Object.freeze({
                status, reason, date: day.date, year: o.year, revision: day.revision,
                slots: Object.freeze(slots.map(function (s): LmLiveSlotView {
                    let progress: readonly LmLiveProgressV2[] = [];
                    if (s.inst && !s.disabled) { try { progress = progressOf(s.inst); } catch (e) { disable(s, 'invalid'); } }
                    return Object.freeze({ slot: s.slot, trophies: s.slot, completed: s.done, disabled: s.disabled, progress });
                }))
            });
        }
        function stop(): Promise<void> {
            if (stopping) return stopping;
            stopping = (async function () {
                await ready;
                if (cancelDrain) { cancelDrain(); cancelDrain = null; }
                if (status === 'tracking' || status === 'saveFailed') {
                    while (head < queue.length) { const ev = queue[head++]; if (ev) deliver(ev); }
                    queue = []; head = 0;
                    if (saving) await saving;
                    await save();
                }
                if (cancelSave) { cancelSave(); cancelSave = null; }
                if (status !== 'failed' && status !== 'conflict') status = 'stopped';
                changed();
            })();
            return stopping;
        }
        return Object.freeze({ ready, push, view, stop, save: function () { return save(); } });
    }
    function totals(list: readonly LmLiveAward[]) {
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
    /* The browser ledger: database lmLiveTrophies, stores days (keyPath id) and awards (keyPath id,
     * index scope). Separate from every official wallet; nothing is sent anywhere. */
    function indexedDbStore(name?: string): Promise<LmLiveStore> {
        return new Promise<LmLiveStore>(function (resolve, reject) {
            if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
            let settled = false;
            const timer = setTimeout(function () { if (!settled) { settled = true; reject(new Error('IndexedDB open timed out')); } }, 10000);
            const req = indexedDB.open(name || 'lmLiveTrophies', 1);
            req.onupgradeneeded = function () {
                const db = req.result;
                if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('awards')) db.createObjectStore('awards', { keyPath: 'id' }).createIndex('scope', 'scope');
            };
            req.onblocked = function () { if (!settled) { settled = true; clearTimeout(timer); reject(new Error('IndexedDB blocked')); } };
            req.onerror = function () { if (!settled) { settled = true; clearTimeout(timer); reject(req.error || new Error('IndexedDB failed')); } };
            req.onsuccess = function () {
                const db = req.result;
                if (settled) { db.close(); return; }
                settled = true;
                clearTimeout(timer);
                db.onversionchange = function () { db.close(); };
                function done<T>(tx: IDBTransaction, value: () => T): Promise<T> {
                    return new Promise<T>(function (ok, fail) {
                        tx.oncomplete = function () { ok(value()); };
                        tx.onabort = tx.onerror = function () { fail(tx.error || new Error('IndexedDB transaction failed')); };
                    });
                }
                resolve(Object.freeze({
                    read(key: string) {
                        const tx = db.transaction(['days', 'awards'], 'readonly');
                        let record: LmLiveDayRecord | null = null;
                        const awarded: number[] = [];
                        const r = tx.objectStore('days').get(key);
                        r.onsuccess = function () { record = (r.result as LmLiveDayRecord | undefined) || null; };
                        const a = tx.objectStore('awards').getAll(IDBKeyRange.bound(key + '|', key + '|￿'));
                        a.onsuccess = function () { (a.result as LmLiveAward[]).forEach(x => { if (x && x.slot >= 1 && x.slot <= 5) awarded.push(x.slot); }); };
                        return done(tx, () => ({ record, awarded }));
                    },
                    write(w: LmLiveWrite) {
                        const tx = db.transaction(['days', 'awards'], 'readwrite');
                        let result: 'ok' | 'conflict' = 'ok';
                        const daysStore = tx.objectStore('days'), awardStore = tx.objectStore('awards');
                        const r = daysStore.get(w.key);
                        r.onsuccess = function () {
                            const cur = r.result as LmLiveDayRecord | undefined;
                            if ((cur ? cur.seq : 0) !== w.expectSeq) { result = 'conflict'; return; }
                            daysStore.put(w.record);
                            w.awards.forEach(function (award) {
                                const g = awardStore.get(award.id);
                                g.onsuccess = function () { if (g.result === undefined) awardStore.put(award); };
                            });
                        };
                        return done(tx, () => result);
                    },
                    awards(scope: string) {
                        const tx = db.transaction(['awards'], 'readonly');
                        let list: readonly LmLiveAward[] = [];
                        const r = tx.objectStore('awards').index('scope').getAll(scope);
                        r.onsuccess = function () { list = r.result as LmLiveAward[]; };
                        return done(tx, () => list);
                    }
                }));
            };
        });
    }
    return Object.freeze({ apiVersion: 2 as const, capabilities, limits, isDate, utcDay, key, evaluator, register, load, tracker, totals, indexedDbStore });
})();
