/* Daily Trophy SDK browser services, contract 1.0.0 (#143): window.DailyTrophiesBrowser.
 *
 * The shared, engine-neutral services of a browser host: session id, monotonic and wall clock,
 * scheduler, the scope's tracking lease (Web Locks), the IndexedDB ledger, once-per-reason notices
 * and the HUD text model. Standard web APIs only: no mod global, no game object, no rendering. Used
 * by the API 2 runtime (core/live.js), the API 3 runtime (sdk/src/core/trophy-core.js through
 * platform()) and a host's presentation mount (core/live-game.js for Legend Mod), which only places
 * the lines and notices these models produce. Specification: sdk/spec/persistence.md,
 * sdk/spec/lifecycle-and-clocks.md. */
const DailyTrophiesBrowser: TrophyBrowserServices = (function (): TrophyBrowserServices {
    'use strict';
    function sessionId(): string {
        const b = new Uint8Array(8);
        try { crypto.getRandomValues(b); } catch (e) { for (let i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256); }
        return Array.from(b, x => (x < 16 ? '0' : '') + x.toString(16)).join('') + '-' + Date.now().toString(36);
    }
    function mono(): number { return performance.now(); }
    function wall(): number { return Date.now(); }
    function schedule(fn: () => void, ms: number): () => void {
        const id = setTimeout(fn, ms);
        return function () { clearTimeout(id); };
    }
    /* one tracking owner per scope across tabs (released by the browser when the tab closes or
     * crashes). Without Web Locks, the ledger's seq check stops the second writer. */
    function lease(scope: string): Promise<(() => void) | null> {
        const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
        if (!locks || typeof locks.request !== 'function') return Promise.resolve(function () { });
        return new Promise(function (resolve) {
            locks.request('lm-live-trophies|' + scope, { ifAvailable: true }, function (lock) {
                if (!lock) { resolve(null); return undefined; }
                return new Promise<void>(function (release) { resolve(function () { release(); }); });
            }).catch(function () { resolve(null); });
        });
    }
    /* The browser ledger: database lmLiveTrophies, stores days (keyPath id) and awards (keyPath id,
     * index scope). Separate from every official wallet; this file sends nothing anywhere (a host may
     * keep its own copy and add it back with merge: Legend Mod's live-game.ts). write is one
     * readwrite transaction over both stores: the seq check, the record and the new awards commit
     * together or not at all. */
    function indexedDbStore(name?: string): Promise<TrophyLedgerStore> {
        return openIndexedDbStore(name, null);
    }
    /* onClosed: called once when the opened connection closes (another tab's upgrade or delete, or the
     * browser closing it), so a cached store can be dropped and the next open gets a live connection */
    function openIndexedDbStore(name: string | undefined, onClosed: (() => void) | null): Promise<TrophyLedgerStore> {
        return new Promise<TrophyLedgerStore>(function (resolve, reject) {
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
                let closed = false;
                const gone = function () { if (closed) return; closed = true; if (onClosed) { try { onClosed(); } catch (e) { } } };
                db.onversionchange = function () { db.close(); gone(); };
                db.onclose = gone;
                function done<T>(tx: IDBTransaction, value: () => T): Promise<T> {
                    return new Promise<T>(function (ok, fail) {
                        tx.oncomplete = function () { ok(value()); };
                        tx.onabort = tx.onerror = function () { fail(tx.error || new Error('IndexedDB transaction failed')); };
                    });
                }
                resolve(Object.freeze({
                    read(key: string) {
                        const tx = db.transaction(['days', 'awards'], 'readonly');
                        let record: TrophyDayRecord | null = null;
                        const awarded: number[] = [];
                        const r = tx.objectStore('days').get(key);
                        r.onsuccess = function () { record = (r.result as TrophyDayRecord | undefined) || null; };
                        const a = tx.objectStore('awards').getAll(IDBKeyRange.bound(key + '|', key + '|￿'));
                        a.onsuccess = function () { (a.result as TrophyAward[]).forEach(x => { if (x && x.slot >= 1 && x.slot <= 5) awarded.push(x.slot); }); };
                        return done(tx, () => ({ record, awarded }));
                    },
                    write(w: TrophyLedgerWrite) {
                        const tx = db.transaction(['days', 'awards'], 'readwrite');
                        let result: 'ok' | 'conflict' = 'ok';
                        const daysStore = tx.objectStore('days'), awardStore = tx.objectStore('awards');
                        const r = daysStore.get(w.key);
                        r.onsuccess = function () {
                            const cur = r.result as TrophyDayRecord | undefined;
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
                        let list: readonly TrophyAward[] = [];
                        const r = tx.objectStore('awards').index('scope').getAll(scope);
                        r.onsuccess = function () { list = r.result as TrophyAward[]; };
                        return done(tx, () => list);
                    },
                    /* a host's history page (read only): a cursor over the ids 'scope|...' newest first,
                     * stopped after limit awards, so a long history is never read at once */
                    page(scope: string, before: string | null, limit: number) {
                        const n = Math.max(1, Math.min(500, Math.floor(limit) || 1)), lo = scope + '|';
                        if (before !== null && (before.slice(0, lo.length) !== lo || before.length === lo.length)) return Promise.resolve({ awards: [] as readonly TrophyAward[], next: null });
                        const tx = db.transaction(['awards'], 'readonly');
                        const out: TrophyAward[] = [];
                        let more = false;
                        const r = tx.objectStore('awards').openCursor(IDBKeyRange.bound(lo, before === null ? lo + '￿' : before, false, before !== null), 'prev');
                        r.onsuccess = function () {
                            const c = r.result;
                            if (!c) return;
                            if (out.length >= n) { more = true; return; }
                            const v = c.value as TrophyAward;
                            if (v && v.scope === scope) out.push(v);
                            c.continue();
                        };
                        return done(tx, () => ({ awards: out as readonly TrophyAward[], next: more && out.length ? (out[out.length - 1] as TrophyAward).id : null }));
                    },
                    /* a host's copy from another device (never the SDK core): each award whose id is not
                     * stored is added; a stored one stays as it is; the day records are not touched */
                    merge(list: readonly TrophyAward[]) {
                        const tx = db.transaction(['awards'], 'readwrite');
                        const awardStore = tx.objectStore('awards');
                        let added = 0;
                        list.forEach(function (award) {
                            const g = awardStore.get(award.id);
                            g.onsuccess = function () { if (g.result === undefined) { awardStore.put(award); added++; } };
                        });
                        return done(tx, () => added);
                    }
                }));
            };
        });
    }
    function notices(show: (reason: string) => void): TrophyNotices {
        const told = new Set<string>();
        return Object.freeze({
            tell(reason: string): boolean {
                if (told.has(reason)) return false;
                told.add(reason);
                try { show(reason); } catch (e) { }
                return true;
            },
            told(reason: string): boolean { return told.has(reason); }
        });
    }
    /* one objective row as text, in the row's unit (TrophyObjective.unit): 'ms' and 'seconds' as a
     * clock time (m:ss, h:mm:ss from an hour), every other unit (count, mass, ratio, ...) and a row
     * without one (API 2) as the whole number; never a percentage. The HUD and the profile's Today
     * view both show rows through it. */
    function clock(seconds: number): string {
        const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
        return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (r < 10 ? '0' : '') + r;
    }
    function objectiveValue(n: number, unit: string | undefined): string {
        return unit === 'ms' ? clock(n / 1000) : unit === 'seconds' ? clock(n) : String(Math.floor(n));
    }
    function objectiveText(p: TrophyHudObjective): string {
        return p.label + ': ' + objectiveValue(p.current, p.unit) + ' / ' + objectiveValue(p.target, p.unit) + (p.done ? ' ✓' : '');
    }
    /* the generic HUD: what the evaluators report, never a rule of a day and never a percentage */
    function hudLines(v: TrophyHudInput, labels: TrophyHudLabels): string[] {
        const lines: string[] = [labels.title + ' ' + v.date];
        if (v.status === 'saveFailed') lines.push(labels.saveFailed);
        else if (v.status === 'conflict') lines.push(labels.otherWriter);
        else if (v.status === 'failed') lines.push(labels.storage);
        for (const s of v.slots) {
            const head = s.slot + '★ ';
            if (s.completed) { lines.push(head + '✓'); continue; }
            if (s.disabled) { lines.push(head + labels.slotOff); continue; }
            for (const p of s.progress) lines.push(head + objectiveText(p));
        }
        return lines;
    }
    function platform(o: TrophyPlatformOptions): TrophyPlatform {
        const session = o.session || sessionId(), database = o.database;
        let store: Promise<TrophyLedgerStore> | null = null;
        return Object.freeze({
            session, mono, wall, schedule, lease,
            openStore() {
                /* a store whose connection closed is dropped (only that one: a newer open stays), so a
                 * retry opens a live connection instead of the closed one (#146 LM-MED-TROPHY-DB) */
                if (!store) {
                    const opened: Promise<TrophyLedgerStore> = openIndexedDbStore(database, function () { if (store === opened) store = null; })
                        .catch(function (e: unknown) { if (store === opened) store = null; throw e; });
                    store = opened;
                }
                return store;
            },
            ...(o.categoryDate ? { categoryDate: o.categoryDate } : {}),
            resolveDay: o.resolveDay, onAward: o.onAward, onChange: o.onChange
        });
    }
    return Object.freeze({ sessionId, mono, wall, schedule, lease, indexedDbStore, notices, objectiveText, hudLines, platform });
})();
