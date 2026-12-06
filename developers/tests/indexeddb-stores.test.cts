'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
const { test } = nodeTest;

const identitySource = fs.readFileSync(
    path.join(__dirname, '../../LMexpress/engine/core/agar-config/agar-identity.js'),
    'utf8'
);

interface StoredEntry {
    data?: unknown;
    timestamp?: number;
}

interface IdEvent {
    target: unknown;
}

interface MockError {
    name: string;
    message: string;
}

interface MockRequest {
    result: unknown;
    error: MockError | null;
    onsuccess: ((ev: IdEvent) => void) | null;
    onerror: ((ev: IdEvent) => void) | null;
}

interface MockOpenRequest extends MockRequest {
    onupgradeneeded: ((ev: { target: MockOpenRequest; oldVersion: number; newVersion: number }) => void) | null;
}

interface MockCursor {
    value: unknown;
    key: string;
    delete(): void;
    continue(): void;
}

interface MockIndex {
    openCursor(): MockRequest;
}

interface MockObjectStore {
    createIndex(name: string, keyPath: string, opts?: { unique?: boolean }): void;
    index(name: string): MockIndex;
    get(key: string): MockRequest;
    put(value: unknown, key: string): MockRequest;
    count(): MockRequest;
    clear(): MockRequest;
}

interface MockTransaction {
    mode: string;
    error: MockError | null;
    oncomplete: (() => void) | null;
    onerror: (() => void) | null;
    onabort: (() => void) | null;
    objectStore(name: string): MockObjectStore;
}

interface TxRecord {
    stores: string[];
    mode: string;
    state: 'active' | 'complete' | 'abort';
}

interface FaultHooks {
    throwOnOpen?: boolean;
    failOpen?: boolean;
    oldVersion?: number;
    prepopulate?: {
        skins?: Array<[string, unknown]>;
        audio?: Array<[string, unknown]>;
    };
    throwOnTransaction?: (stores: string[], mode: string) => MockError | null;
    failGet?: (storeName: string, key: string) => MockError | null;
    failCount?: (storeName: string) => MockError | null;
    abortCountTx?: (storeName: string) => MockError | null;
    abortPutWith?: (storeName: string, key: string) => MockError | null;
    abortDeleteTxWith?: (storeName: string) => MockError | null;
    errorDeleteTxWith?: (storeName: string) => MockError | null;
}

interface StoreBacking {
    records: Map<string, unknown>;
    indexes: Set<string>;
}

interface LMSkinStorageApi {
    db: unknown;
    ready: boolean;
    queue: Array<{ type: string; url: string; cb: (data: unknown) => void }>;
    evictingSkins: boolean;
    evictingAudio: boolean;
    init(): void;
    _touch(storeName: string, url: string): void;
    evictIfNeeded(storeName: string, limit: number): void;
    get(url: string, cb: (data: unknown) => void): void;
    put(url: string, data: unknown): void;
    getAudio(url: string, cb: (data: unknown) => void): void;
    putAudio(url: string, data: unknown): void;
    clear(cb?: (ok: boolean) => void): void;
    count(cb?: (n: { skins: number; audio: number }) => void): void;
}

interface FakeWindow {
    LMSkinStorage?: LMSkinStorageApi;
    localStorage: {
        getItem(k: string): string | null;
        setItem(k: string, v: string): void;
        removeItem(k: string): void;
    };
    setTimeout(fn: () => void, ms?: number): number;
}

function createIdbMock(faults: FaultHooks = {}) {
    const stores = new Map<string, StoreBacking>();
    if (faults.prepopulate) {
        if (faults.prepopulate.skins) {
            stores.set('skins', { records: new Map(faults.prepopulate.skins), indexes: new Set(['timestamp']) });
        }
        if (faults.prepopulate.audio) {
            stores.set('audio', { records: new Map(faults.prepopulate.audio), indexes: new Set(['timestamp']) });
        }
    }
    const idbTasks: Array<() => void> = [];
    const pendingOpens: Array<{ req: MockOpenRequest; name: string; version: number }> = [];
    const txLog: TxRecord[] = [];
    let openedName = '';
    let openedVersion = 0;

    function makeReq(): MockRequest {
        return { result: undefined, error: null, onsuccess: null, onerror: null };
    }

    function createDbHandle() {
        const dbHandle = {
            objectStoreNames: {
                contains(name: string): boolean {
                    return stores.has(name);
                }
            },
            createObjectStore(name: string) {
                const backing: StoreBacking = { records: new Map(), indexes: new Set() };
                stores.set(name, backing);
                return {
                    createIndex(indexName: string, _keyPath: string, _opts?: { unique?: boolean }): void {
                        backing.indexes.add(indexName);
                    }
                };
            },
            deleteObjectStore(name: string): void {
                stores.delete(name);
            },
            transaction(storeNames: string | string[], mode: string = 'readonly'): MockTransaction {
                const scope = Array.isArray(storeNames) ? storeNames.slice() : [storeNames];
                if (faults.throwOnTransaction) {
                    const err = faults.throwOnTransaction(scope, mode);
                    if (err) {
                        const e = new Error(err.message);
                        e.name = err.name;
                        throw e;
                    }
                }
                for (const name of scope) {
                    if (!stores.has(name)) {
                        const e = new Error('Missing object store: ' + name);
                        e.name = 'NotFoundError';
                        throw e;
                    }
                }
                const snapshots = new Map<string, Map<string, unknown>>();
                for (const name of scope) {
                    const backing = stores.get(name);
                    if (backing) snapshots.set(name, new Map(backing.records));
                }
                const record: TxRecord = { stores: scope, mode, state: 'active' };
                txLog.push(record);
                let pendingOps = 0;
                let scheduledFinish = false;
                let abortReason: MockError | null = null;
                let errorReason: MockError | null = null;

                const tx: MockTransaction = {
                    mode,
                    error: null,
                    oncomplete: null,
                    onerror: null,
                    onabort: null,
                    objectStore(name: string): MockObjectStore {
                        if (!scope.includes(name)) {
                            const e = new Error('Store not in transaction scope: ' + name);
                            e.name = 'NotFoundError';
                            throw e;
                        }
                        const backing = stores.get(name);
                        if (!backing) {
                            const e = new Error('Store missing: ' + name);
                            e.name = 'NotFoundError';
                            throw e;
                        }
                        const ensureActive = (): void => {
                            if (record.state !== 'active') {
                                const e = new Error('Transaction is not active');
                                e.name = 'TransactionInactiveError';
                                throw e;
                            }
                        };
                        const ensureWritable = (): void => {
                            if (mode !== 'readwrite') {
                                const e = new Error('Transaction is readonly');
                                e.name = 'ReadOnlyError';
                                throw e;
                            }
                        };
                        const scheduleOp = (run: () => void): void => {
                            pendingOps++;
                            idbTasks.push(() => {
                                if (record.state !== 'active') {
                                    pendingOps--;
                                    maybeFinish();
                                    return;
                                }
                                run();
                                pendingOps--;
                                maybeFinish();
                            });
                        };
                        return {
                            createIndex(indexName: string): void {
                                backing.indexes.add(indexName);
                            },
                            index(indexName: string): MockIndex {
                                if (!backing.indexes.has(indexName)) {
                                    const e = new Error('Index not found: ' + indexName);
                                    e.name = 'NotFoundError';
                                    throw e;
                                }
                                return {
                                    openCursor(): MockRequest {
                                        ensureActive();
                                        const req = makeReq();
                                        const ordered = [...backing.records.entries()]
                                            .map(([key, val]) => {
                                                const ts = val !== null && typeof val === 'object' && 'timestamp' in val && typeof val.timestamp === 'number'
                                                    ? val.timestamp
                                                    : 0;
                                                return { key, ts };
                                            })
                                            .sort((a, b) => a.ts - b.ts || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
                                        let idx = 0;
                                        const stepCursor = (): void => {
                                            scheduleOp(() => {
                                                if (faults.abortDeleteTxWith) {
                                                    const err = faults.abortDeleteTxWith(name);
                                                    if (err) {
                                                        abortReason = err;
                                                        return;
                                                    }
                                                }
                                                if (faults.errorDeleteTxWith) {
                                                    const err = faults.errorDeleteTxWith(name);
                                                    if (err) {
                                                        errorReason = err;
                                                        return;
                                                    }
                                                }
                                                if (idx >= ordered.length) {
                                                    req.result = null;
                                                    if (req.onsuccess) req.onsuccess({ target: req });
                                                    return;
                                                }
                                                const currentKey = ordered[idx].key;
                                                const currentVal = backing.records.get(currentKey);
                                                const cursor: MockCursor = {
                                                    key: currentKey,
                                                    value: currentVal,
                                                    delete(): void {
                                                        ensureActive();
                                                        ensureWritable();
                                                        backing.records.delete(currentKey);
                                                    },
                                                    continue(): void {
                                                        ensureActive();
                                                        idx++;
                                                        stepCursor();
                                                    }
                                                };
                                                req.result = cursor;
                                                if (req.onsuccess) req.onsuccess({ target: req });
                                            });
                                        };
                                        stepCursor();
                                        return req;
                                    }
                                };
                            },
                            get(key: string): MockRequest {
                                ensureActive();
                                const req = makeReq();
                                scheduleOp(() => {
                                    const err = faults.failGet ? faults.failGet(name, key) : null;
                                    if (err) {
                                        req.error = err;
                                        if (req.onerror) req.onerror({ target: req });
                                        return;
                                    }
                                    req.result = backing.records.get(key);
                                    if (req.onsuccess) req.onsuccess({ target: req });
                                });
                                return req;
                            },
                            put(value: unknown, key: string): MockRequest {
                                ensureActive();
                                ensureWritable();
                                const req = makeReq();
                                scheduleOp(() => {
                                    const abortErr = faults.abortPutWith ? faults.abortPutWith(name, key) : null;
                                    if (abortErr) {
                                        abortReason = abortErr;
                                        return;
                                    }
                                    backing.records.set(key, value);
                                    req.result = key;
                                    if (req.onsuccess) req.onsuccess({ target: req });
                                });
                                return req;
                            },
                            count(): MockRequest {
                                ensureActive();
                                const req = makeReq();
                                scheduleOp(() => {
                                    if (faults.abortCountTx) {
                                        const abortErr = faults.abortCountTx(name);
                                        if (abortErr) {
                                            abortReason = abortErr;
                                            return;
                                        }
                                    }
                                    const err = faults.failCount ? faults.failCount(name) : null;
                                    if (err) {
                                        req.error = err;
                                        if (req.onerror) req.onerror({ target: req });
                                        return;
                                    }
                                    req.result = backing.records.size;
                                    if (req.onsuccess) req.onsuccess({ target: req });
                                });
                                return req;
                            },
                            clear(): MockRequest {
                                ensureActive();
                                ensureWritable();
                                const req = makeReq();
                                scheduleOp(() => {
                                    backing.records.clear();
                                    req.result = undefined;
                                    if (req.onsuccess) req.onsuccess({ target: req });
                                });
                                return req;
                            }
                        };
                    }
                };

                function rollback(): void {
                    for (const [name, snap] of snapshots) {
                        const backing = stores.get(name);
                        if (backing) backing.records = new Map(snap);
                    }
                }

                function maybeFinish(): void {
                    if (record.state !== 'active') return;
                    if (abortReason) {
                        rollback();
                        record.state = 'abort';
                        tx.error = abortReason;
                        if (tx.onabort) tx.onabort();
                        return;
                    }
                    if (errorReason) {
                        rollback();
                        record.state = 'abort';
                        tx.error = errorReason;
                        if (tx.onerror) tx.onerror();
                        return;
                    }
                    if (pendingOps === 0) {
                        record.state = 'complete';
                        if (tx.oncomplete) tx.oncomplete();
                    }
                }

                if (!scheduledFinish) {
                    scheduledFinish = true;
                    idbTasks.push(() => {
                        if (record.state === 'active' && pendingOps === 0) maybeFinish();
                    });
                }
                return tx;
            }
        };
        return dbHandle;
    }

    const dbHandle = createDbHandle();

    const indexedDB = {
        open(name: string, version: number): MockOpenRequest {
            openedName = name;
            openedVersion = version;
            if (faults.throwOnOpen) {
                throw new Error('IndexedDB blocked');
            }
            const req: MockOpenRequest = {
                result: undefined,
                error: null,
                onsuccess: null,
                onerror: null,
                onupgradeneeded: null
            };
            pendingOpens.push({ req, name, version });
            return req;
        }
    };

    function deliverOpen(): void {
        while (pendingOpens.length > 0) {
            const next = pendingOpens.shift();
            if (!next) break;
            if (faults.failOpen) {
                next.req.error = { name: 'UnknownError', message: 'open failed' };
                if (next.req.onerror) next.req.onerror({ target: next.req });
                continue;
            }
            const oldVersion = faults.oldVersion ?? 0;
            next.req.result = dbHandle;
            if (oldVersion < next.version && next.req.onupgradeneeded) {
                next.req.onupgradeneeded({
                    target: next.req,
                    oldVersion,
                    newVersion: next.version
                });
            }
            if (next.req.onsuccess) {
                next.req.onsuccess({ target: next.req });
            }
        }
    }

    function drainIdb(): void {
        let guard = 0;
        while (idbTasks.length > 0) {
            const task = idbTasks.shift();
            if (task) task();
            guard++;
            if (guard > 50000) throw new Error('IDB task loop exceeded limit');
        }
    }

    return {
        indexedDB,
        stores,
        txLog,
        deliverOpen,
        drainIdb,
        opened: () => ({ name: openedName, version: openedVersion }),
        activeTxCount: () => txLog.filter(t => t.state === 'active').length
    };
}

function bootStorage(opts: {
    faults?: FaultHooks;
    now?: number;
    persisted?: boolean;
    persistGranted?: boolean;
    withStorageApi?: boolean;
} = {}) {
    const idb = createIdbMock(opts.faults);
    let nowMs = opts.now ?? 1_700_000_000_000;
    const timers: Array<() => void> = [];
    const lsMap = new Map<string, string>();
    const logs: string[] = [];
    let persistCalls = 0;

    const win: FakeWindow = {
        localStorage: {
            getItem(k: string) { return lsMap.get(k) ?? null; },
            setItem(k: string, v: string) { lsMap.set(k, v); },
            removeItem(k: string) { lsMap.delete(k); }
        },
        setTimeout() { return 0; }
    };
    const doc = {
        addEventListener() { },
        getElementById() { return null; }
    };
    const nav = opts.withStorageApi
        ? {
            storage: {
                persisted: () => Promise.resolve(Boolean(opts.persisted)),
                persist: () => {
                    persistCalls++;
                    return Promise.resolve(Boolean(opts.persistGranted));
                }
            }
        }
        : {};

    const fakeDate = {
        now: () => nowMs
    };

    const ctx = vm.createContext({
        window: win,
        document: doc,
        navigator: nav,
        indexedDB: idb.indexedDB,
        Date: fakeDate,
        setTimeout(fn: () => void) {
            timers.push(fn);
            return timers.length;
        },
        console: {
            log(...args: unknown[]) { logs.push(args.map(String).join(' ')); },
            warn() { },
            error() { }
        }
    });
    vm.runInContext(identitySource, ctx);
    if (!win.LMSkinStorage) throw new Error('Expected window.LMSkinStorage');
    const storage = win.LMSkinStorage;

    function flushAll(): void {
        let guard = 0;
        while (true) {
            idb.drainIdb();
            if (timers.length === 0) break;
            const batch = timers.splice(0, timers.length);
            for (const fn of batch) fn();
            guard++;
            if (guard > 1000) throw new Error('Timer flush exceeded limit');
        }
    }

    return {
        storage,
        idb,
        logs,
        persistCalls: () => persistCalls,
        setNow: (ms: number) => { nowMs = ms; },
        advanceNow: (ms: number) => { nowMs += ms; },
        flushTimersOnly: () => {
            const batch = timers.splice(0, timers.length);
            for (const fn of batch) fn();
        },
        flushAll
    };
}

test('opens LegendModSkinCache v3, upgrades pre-v3 stores, and drains queued skin/audio reads', async () => {
    const env = bootStorage({
        faults: {
            oldVersion: 2,
            prepopulate: {
                skins: [['stale-v2-skin', { data: 'old', timestamp: 1 }]],
                audio: [['stale-v2-audio', { data: 'old-sound', timestamp: 1 }]]
            }
        },
        withStorageApi: true,
        persisted: false,
        persistGranted: true
    });

    assert.deepEqual(env.idb.opened(), { name: 'LegendModSkinCache', version: 3 });
    assert.equal(env.storage.ready, false);

    const queuedResults: Array<[string, unknown]> = [];
    env.storage.get('https://skins.example/s1.png', d => queuedResults.push(['skin', d]));
    env.storage.getAudio('https://audio.example/a1.mp3', d => queuedResults.push(['audio', d]));
    assert.equal(env.storage.queue.length, 2);

    env.idb.deliverOpen();
    env.flushAll();
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(env.storage.ready, true);
    assert.equal(env.storage.queue.length, 0);
    assert.equal(env.persistCalls(), 1);
    assert.equal(env.idb.stores.get('skins')?.records.size, 0);
    assert.equal(env.idb.stores.get('audio')?.records.size, 0);
    assert.equal(env.idb.stores.get('skins')?.indexes.has('timestamp'), true);
    assert.equal(env.idb.stores.get('audio')?.indexes.has('timestamp'), true);
    assert.deepEqual(queuedResults, [['skin', null], ['audio', null]]);
    assert.equal(env.idb.activeTxCount(), 0);
});

test('open error or synchronous open throw sets ready and flushes queued reads with null', () => {
    const openErrEnv = bootStorage({ faults: { failOpen: true } });
    const seenErr: unknown[] = [];
    openErrEnv.storage.get('s1', d => seenErr.push(d));
    openErrEnv.storage.getAudio('a1', d => seenErr.push(d));
    openErrEnv.idb.deliverOpen();
    assert.equal(openErrEnv.storage.ready, true);
    assert.deepEqual(seenErr, [null, null]);

    const afterFail: unknown[] = [];
    openErrEnv.storage.get('s2', d => afterFail.push(d));
    openErrEnv.storage.getAudio('a2', d => afterFail.push(d));
    assert.deepEqual(afterFail, [null, null]);

    const throwEnv = bootStorage({ faults: { throwOnOpen: true } });
    assert.equal(throwEnv.storage.ready, true);
    assert.equal(throwEnv.storage.db, null);
    let cleared = true;
    throwEnv.storage.clear(ok => { cleared = ok; });
    assert.equal(cleared, false);
    let counted = { skins: -1, audio: -1 };
    throwEnv.storage.count(n => { counted = n; });
    assert.equal(counted.skins, 0);
    assert.equal(counted.audio, 0);
});

test('put/get/count handle valid records, corrupted records, request errors, and 24h LRU _touch', () => {
    const startTs = 1_700_000_000_000;
    const env = bootStorage({ now: startTs });
    env.idb.deliverOpen();

    env.storage.put('skin-1', { kind: 'blob', bytes: 42 });
    env.storage.putAudio('sound-1', 'data:audio/mp3;base64,AAA');
    env.flushAll();

    // Corrupt records directly in the store
    const skinsRecords = env.idb.stores.get('skins')?.records;
    const audioRecords = env.idb.stores.get('audio')?.records;
    if (!skinsRecords || !audioRecords) throw new Error('Expected stores');
    skinsRecords.set('corrupt-null', null);
    skinsRecords.set('corrupt-missing-data', { timestamp: startTs });
    audioRecords.set('corrupt-empty-data', { data: '', timestamp: startTs });

    const hits: Array<[string, unknown]> = [];
    env.storage.get('skin-1', d => hits.push(['skin-1', d]));
    env.storage.get('corrupt-null', d => hits.push(['corrupt-null', d]));
    env.storage.get('corrupt-missing-data', d => hits.push(['corrupt-missing-data', d]));
    env.storage.getAudio('sound-1', d => hits.push(['sound-1', d]));
    env.storage.getAudio('corrupt-empty-data', d => hits.push(['corrupt-empty-data', d]));
    env.flushAll();

    assert.deepEqual(hits, [
        ['skin-1', { kind: 'blob', bytes: 42 }],
        ['corrupt-null', null],
        ['corrupt-missing-data', null],
        ['sound-1', 'data:audio/mp3;base64,AAA'],
        ['corrupt-empty-data', null]
    ]);

    // Within 24h, timestamp must not change
    const readTs = (map: Map<string, unknown>, key: string): number | undefined => {
        const v = map.get(key);
        return v !== null && typeof v === 'object' && 'timestamp' in v && typeof v.timestamp === 'number'
            ? v.timestamp
            : undefined;
    };
    assert.equal(readTs(skinsRecords, 'skin-1'), startTs);

    // Advance beyond 86,400,000 ms and read again: _touch refreshes timestamp
    const afterOneDay = startTs + 86_400_001;
    env.setNow(afterOneDay);
    let refreshedSkin: unknown = null;
    let refreshedAudio: unknown = null;
    env.storage.get('skin-1', d => { refreshedSkin = d; });
    env.storage.getAudio('sound-1', d => { refreshedAudio = d; });
    env.flushAll();

    assert.deepEqual(refreshedSkin, { kind: 'blob', bytes: 42 });
    assert.equal(refreshedAudio, 'data:audio/mp3;base64,AAA');
    assert.equal(readTs(skinsRecords, 'skin-1'), afterOneDay);
    assert.equal(readTs(audioRecords, 'sound-1'), afterOneDay);

    let counts = { skins: 0, audio: 0 };
    env.storage.count(c => { counts = c; });
    env.flushAll();
    assert.equal(counts.skins, 3);
    assert.equal(counts.audio, 2);
    assert.equal(env.idb.activeTxCount(), 0);
});

test('get and getAudio fall back to null on IDB request error or missing store', () => {
    const env = bootStorage({
        faults: {
            failGet: (_store, key) => key === 'boom' ? { name: 'DataError', message: 'corrupt key' } : null
        }
    });
    env.idb.deliverOpen();

    let skinRes: unknown = 'unset';
    let audioRes: unknown = 'unset';
    env.storage.get('boom', d => { skinRes = d; });
    env.storage.getAudio('boom', d => { audioRes = d; });
    env.flushAll();
    assert.equal(skinRes, null);
    assert.equal(audioRes, null);

    // Missing object store returns null immediately without throwing
    env.idb.stores.delete('skins');
    env.idb.stores.delete('audio');
    skinRes = 'unset';
    audioRes = 'unset';
    env.storage.get('any', d => { skinRes = d; });
    env.storage.getAudio('any', d => { audioRes = d; });
    assert.equal(skinRes, null);
    assert.equal(audioRes, null);
    // put / putAudio no-op safely when stores are missing
    env.storage.put('any', 'x');
    env.storage.putAudio('any', 'x');
    assert.equal(env.idb.activeTxCount(), 0);
});

test('put evicts oldest skins over 1,000 and putAudio evicts oldest audio over 100 by timestamp', () => {
    const skins: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 1004; i++) {
        skins.push(['skin-' + String(i).padStart(4, '0'), { data: 's' + i, timestamp: i }]);
    }
    const audio: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 102; i++) {
        audio.push(['audio-' + String(i).padStart(3, '0'), { data: 'a' + i, timestamp: i }]);
    }

    const env = bootStorage({
        now: 50_000,
        faults: {
            oldVersion: 3,
            prepopulate: { skins, audio }
        }
    });
    env.idb.deliverOpen();

    env.storage.put('skin-1005', { data: 'newest-skin' });
    env.storage.putAudio('audio-103', 'newest-audio');
    env.flushAll();

    const skinsMap = env.idb.stores.get('skins')?.records;
    const audioMap = env.idb.stores.get('audio')?.records;
    if (!skinsMap || !audioMap) throw new Error('Expected stores');

    assert.equal(skinsMap.size, 1000);
    for (let i = 1; i <= 5; i++) {
        assert.equal(skinsMap.has('skin-' + String(i).padStart(4, '0')), false, 'oldest skin evicted: ' + i);
    }
    assert.equal(skinsMap.has('skin-0006'), true);
    assert.equal(skinsMap.has('skin-1005'), true);

    assert.equal(audioMap.size, 100);
    for (let i = 1; i <= 3; i++) {
        assert.equal(audioMap.has('audio-' + String(i).padStart(3, '0')), false, 'oldest audio evicted: ' + i);
    }
    assert.equal(audioMap.has('audio-004'), true);
    assert.equal(audioMap.has('audio-103'), true);
    assert.equal(env.storage.evictingSkins, false);
    assert.equal(env.storage.evictingAudio, false);
    assert.equal(env.idb.activeTxCount(), 0);
});

test('QuotaExceededError on put or putAudio triggers eviction down to 600 skins / 60 sounds; non-quota abort does not', () => {
    const skins: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 650; i++) {
        skins.push(['s-' + i, { data: i, timestamp: i }]);
    }
    const audio: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 75; i++) {
        audio.push(['a-' + i, { data: i, timestamp: i }]);
    }

    let quotaActive = true;
    const env = bootStorage({
        now: 10_000,
        faults: {
            oldVersion: 3,
            prepopulate: { skins, audio },
            abortPutWith: (_store, key) => {
                if (key === 'non-quota') return { name: 'AbortError', message: 'cancelled' };
                if (quotaActive) return { name: 'QuotaExceededError', message: 'disk full' };
                return null;
            }
        }
    });
    env.idb.deliverOpen();

    // Non-quota abort must not trigger quota eviction
    env.storage.put('non-quota', 'x');
    env.flushAll();
    assert.equal(env.idb.stores.get('skins')?.records.size, 650);

    // QuotaExceededError evicts skins down to 600 and audio down to 60
    env.storage.put('overflow-skin', 'x');
    env.storage.putAudio('overflow-audio', 'x');
    env.flushAll();

    const skinsMap = env.idb.stores.get('skins')?.records;
    const audioMap = env.idb.stores.get('audio')?.records;
    if (!skinsMap || !audioMap) throw new Error('Expected stores');

    assert.equal(skinsMap.size, 600);
    assert.equal(skinsMap.has('s-1'), false);
    assert.equal(skinsMap.has('s-50'), false);
    assert.equal(skinsMap.has('s-51'), true);
    assert.equal(skinsMap.has('overflow-skin'), false);

    assert.equal(audioMap.size, 60);
    assert.equal(audioMap.has('a-1'), false);
    assert.equal(audioMap.has('a-15'), false);
    assert.equal(audioMap.has('a-16'), true);
    assert.equal(audioMap.has('overflow-audio'), false);

    // Subsequent puts succeed cleanly once quota pressure clears
    quotaActive = false;
    env.storage.put('recovered-skin', 'ok');
    env.storage.putAudio('recovered-audio', 'ok');
    env.flushAll();
    assert.equal(skinsMap.has('recovered-skin'), true);
    assert.equal(audioMap.has('recovered-audio'), true);
    assert.equal(env.idb.activeTxCount(), 0);
});

test('single-flight eviction lock isolates skins vs audio and clears flag on every failure/abort exit path', () => {
    const skins: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 10; i++) skins.push(['s-' + i, { data: i, timestamp: i }]);
    const audio: Array<[string, StoredEntry]> = [];
    for (let i = 1; i <= 10; i++) audio.push(['a-' + i, { data: i, timestamp: i }]);

    let abortCount = false;
    let failCount = false;
    let throwDeleteTx = false;
    let errorDeleteTx = false;
    let abortDeleteTx = false;

    const env = bootStorage({
        faults: {
            oldVersion: 3,
            prepopulate: { skins, audio },
            abortCountTx: () => abortCount ? { name: 'AbortError', message: 'count aborted' } : null,
            failCount: () => failCount ? { name: 'UnknownError', message: 'count failed' } : null,
            throwOnTransaction: (_stores, mode) => {
                if (throwDeleteTx && mode === 'readwrite') return { name: 'InvalidStateError', message: 'closing' };
                return null;
            },
            errorDeleteTxWith: () => errorDeleteTx ? { name: 'UnknownError', message: 'delete tx error' } : null,
            abortDeleteTxWith: () => abortDeleteTx ? { name: 'AbortError', message: 'delete tx abort' } : null
        }
    });
    env.idb.deliverOpen();

    // Re-entrant call for the same store is ignored while in progress; other store runs independently
    env.storage.evictIfNeeded('skins', 5);
    assert.equal(env.storage.evictingSkins, true);
    assert.equal(env.storage.evictingAudio, false);
    const txBeforeDuplicate = env.idb.txLog.length;
    env.storage.evictIfNeeded('skins', 5);
    assert.equal(env.idb.txLog.length, txBeforeDuplicate);

    env.storage.evictIfNeeded('audio', 5);
    assert.equal(env.storage.evictingAudio, true);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    assert.equal(env.storage.evictingAudio, false);
    assert.equal(env.idb.stores.get('skins')?.records.size, 5);
    assert.equal(env.idb.stores.get('audio')?.records.size, 5);

    // Exit path 1: readonly count tx aborts
    abortCount = true;
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    abortCount = false;

    // Exit path 2: countReq errors
    failCount = true;
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    failCount = false;

    // Exit path 3: deleteTx creation throws
    throwDeleteTx = true;
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    throwDeleteTx = false;

    // Exit path 4: deleteTx fires onerror
    errorDeleteTx = true;
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    assert.equal(env.idb.stores.get('skins')?.records.size, 5);
    errorDeleteTx = false;

    // Exit path 5: deleteTx fires onabort
    abortDeleteTx = true;
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    assert.equal(env.idb.stores.get('skins')?.records.size, 5);
    abortDeleteTx = false;

    // Exit path 6: self.db cleared before deleteTx opens
    env.storage.evictIfNeeded('skins', 2);
    const savedDb = env.storage.db;
    env.storage.db = null;
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    env.storage.db = savedDb;

    // After all failures, eviction still recovers and runs cleanly
    env.storage.evictIfNeeded('skins', 2);
    env.flushAll();
    assert.equal(env.storage.evictingSkins, false);
    assert.equal(env.idb.stores.get('skins')?.records.size, 2);
    assert.equal(env.idb.activeTxCount(), 0);
});

test('clear empties both skins and audio stores and handles transaction failure', () => {
    let throwClear = false;
    const env = bootStorage({
        faults: {
            throwOnTransaction: (scope, mode) => {
                if (throwClear && mode === 'readwrite' && scope.length === 2) {
                    return { name: 'InvalidStateError', message: 'db closing' };
                }
                return null;
            }
        }
    });
    env.idb.deliverOpen();

    env.storage.put('s1', 'skin-data');
    env.storage.putAudio('a1', 'audio-data');
    env.flushAll();

    throwClear = true;
    let failedClear = true;
    env.storage.clear(ok => { failedClear = ok; });
    assert.equal(failedClear, false);

    throwClear = false;
    let cleared = false;
    env.storage.clear(ok => { cleared = ok; });
    env.flushAll();
    assert.equal(cleared, true);

    let counts = { skins: -1, audio: -1 };
    env.storage.count(n => { counts = n; });
    env.flushAll();
    assert.equal(counts.skins, 0);
    assert.equal(counts.audio, 0);
    assert.equal(env.idb.activeTxCount(), 0);
});
