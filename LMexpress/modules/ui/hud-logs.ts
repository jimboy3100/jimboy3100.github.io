// @ts-check
/* Search Log HUD helpers & quick play-submit trigger.
 * Extracts appendLog, appendLog2, appendLog3, appendLog4, bumpLog, newsubmit
 * from LMexpress.js (L2505-2694, L2726-2730, L3659-3663).
 *
 * Depends on: utils/html-escape.js (_lmEscHtml), server/server-search.js (connectto*)
 * The Fake / Nick-Switch Detector window (also Report as fake): theme/modal-chrome.js
 * (createModalOverlay), ui/leaderboard-skins.js (fakeSkinReport), both looked up when used.
 */
(function () {
    'use strict';
    if (window._lmHudLogsLoaded) return;
    window._lmHudLogsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function bumpLog() {
        $('#log').animate({ scrollTop: 0 }, 'slow');
    }

    /* Shared builder for appendLog2/3/4 trusted markup entries */
    /** @param {unknown} markup trusted HTML @param {() => void} onClick */
    function prependLogLink(markup: unknown, onClick: () => void) {
        var paragraph = document.createElement('p');
        paragraph.style.display = 'none';
        paragraph.style.whiteSpace = 'nowrap';
        paragraph.style.marginBottom = '10px';

        var link = document.createElement('a');
        link.href = '#'; // i18n-ok: DOM element attribute
        link.className = 'logEntry';
        link.setAttribute('data-token', window.currentToken || '');
        link.style.color = 'lightgrey';
        link.style.fontSize = '14px';
        link.innerHTML = String(markup == null ? '' : markup);
        link.addEventListener('click', function (event) {
            event.preventDefault();
            onClick();
        });
        paragraph.appendChild(link);

        var log = document.getElementById('log');
        if (!log) return;
        log.insertBefore(paragraph, log.firstChild);
        $(paragraph).show(100);
        bumpLog();
    }

    /** @param {unknown} message */
    function appendLog(message: unknown) {
        var region = String($('#region').val() || '');
        $('#log').prepend(
            '<p style="display: none;white-space: nowrap;margin-bottom: 10px;">' +
            '<span class="main-color">' + esc(region.substring(0, 2)) + '</span> &nbsp;' +
            '<a href="javascript:void(0);" class="logEntry" data-token="' + esc(window.currentToken) + '" style="color: lightgrey; font-size: 14px;">' + esc(message) + '</a></p>'
        );
        $('#log p').first().show(100);
        bumpLog();
    }

    /** @param {unknown} message @param {unknown} message2 */
    function appendLog2(message: unknown, message2: unknown) {
        prependLogLink(message, function () {
            if (!message2) return;
            if (typeof window.connectto === 'function') window.connectto(String(message2));
        });
    }

    /** @param {unknown} message @param {unknown} message2 @param {unknown} message3 @param {unknown} message4 */
    function appendLog3(message: unknown, message2: unknown, message3: unknown, message4: unknown) {
        prependLogLink(message, function () {
            if (typeof window.connectto === 'function')  window.connectto(String(message2 || ''));
            if (typeof window.connectto2 === 'function') window.connectto2(String(message3 || ''));
            if (typeof window.connectto3 === 'function') window.connectto3(String(message4 || ''));
        });
    }

    /** @param {unknown} message @param {unknown} message2 */
    function appendLog4(message: unknown, message2: unknown) {
        prependLogLink(message, function () {
            if (typeof window.connectto1a === 'function') window.connectto1a(String(message2 || ''));
        });
    }

    function newsubmit() {
        if (window.legendmod && window.legendmod.play == true) {
            $('*[data-itr="page_play"]').click();
        }
    }

    /* ---- Fake / Nick-Switch Detector (wires ID tracker) -------------- */

    var FAKE_DB_NAME = 'lm_fake_detector';
    var FAKE_STORE = 'switches';
    var FAKE_LS_KEY = 'lmFakeDetectorCache';
    var FAKE_MAX_ENTRIES = 600;
    var FAKE_MAX_HISTORY = 16;
    var FAKE_PRUNE_EVERY = 64;
    var _fakeAdded = 0;
    var _fakeCache: Record<string, LmUiFakeEntry> = Object.create(null);
    var _fakeLoaded = false;
    var _fakeDb: IDBDatabase | null = null;
    var _fakeDbOpening = false;
    var _fakeModalRefresh: (() => void) | null = null;
    /* #146 LM-PERSIST-01/02. The localStorage cache mirrors the IndexedDB rows (it is not a stream of new
     * switches): _fakeBase keeps each entry as loaded from it, _fakeObs the nicks this page saw before the
     * rows were read (bounded; null once read or when the store cannot open). The read replays only those
     * on the newest stored copy, so a reload never counts the stored history twice. _fakeGen: bumped by
     * Clear (a read begun before it is not merged); _fakeClearPending: a Clear not yet committed
     * by IndexedDB, also kept in the local mirror until that transaction succeeds. */
    var FAKE_MAX_OBS = 64;
    var _fakeBase: Record<string, LmUiFakeEntry> = Object.create(null);
    var _fakeObs: Record<string, Array<{ nick: string; at: number }>> | null = Object.create(null);
    var _fakeObsKeys = 0;
    var _fakeGen = 0;
    var _fakeClearPending = false;
    var _fakeClearRunning = false;
    var _fakeClearRetryAt = 0;
    var _fakeClearToken = 0;

    function fkT(key: string, vars?: Record<string, string>): string {
        var out = typeof window._lmxT === 'function' ? window._lmxT(key) : key;
        if (out === key && typeof window.lmT === 'function') out = window.lmT(key);
        if (vars) {
            var ks = Object.keys(vars);
            for (var i = 0; i < ks.length; i++) out = out.split('{' + ks[i] + '}').join(vars[ks[i]]);
        }
        return out;
    }

    /** "1 switch", "{count} switches" @param {number} n @returns {string} */
    function fakeSwitchCount(n: number): string {
        return n === 1 ? fkT('lmx.fake.switchOne') : fkT('lmx.fake.switches', { count: String(n) });
    }

    function normalizeServerKey(wsUrl: unknown): string {
        var s = String(wsUrl || '').trim();
        if (!s) return 'default';
        try {
            var clean = s.replace(/^wss?:\/\//i, '');
            var q = clean.indexOf('?');
            if (q >= 0) clean = clean.slice(0, q);
            return clean.slice(0, 120) || 'default';
        } catch (e) {
            return s.slice(0, 120) || 'default';
        }
    }

    function loadFakeLocal() {
        if (_fakeLoaded) return;
        _fakeLoaded = true;
        try {
            var raw = localStorage.getItem(FAKE_LS_KEY);
            if (!raw) return;
            /* the stored text is untrusted: either the rows array or the { clearPending, rows }
             * record saveFakeLocal writes while a clear is pending */
            var arr: unknown = JSON.parse(raw);
            /* A clear that has not committed must survive a reload. The same record holds only
             * post-clear observations, so there is no split marker/mirror write window. */
            if (typeof arr === 'object' && arr !== null && 'clearPending' in arr && arr.clearPending === true
                && 'rows' in arr && Array.isArray(arr.rows)) {
                _fakeClearPending = true;
                endFakeObs();
                arr = arr.rows;
            }
            if (Array.isArray(arr)) {
                for (var i = 0; i < arr.length; i++) {
                    var item: LmUiFakeEntry | null = arr[i]; /* a stored entry: its key and wire id checked */
                    if (item && typeof item.k === 'string' && typeof item.wireId === 'number') {
                        _fakeCache[item.k] = item;
                        _fakeBase[item.k] = cloneFakeEntry(item);
                    }
                }
            }
        } catch (e) { }
    }

    function pruneFakeCache() {
        var keys = Object.keys(_fakeCache);
        if (keys.length <= FAKE_MAX_ENTRIES) return;
        keys.sort(function (a, b) {
            var sa = _fakeCache[a].switches > 0 ? 1 : 0;
            var sb = _fakeCache[b].switches > 0 ? 1 : 0;
            if (sa !== sb) return sb - sa;
            return _fakeCache[b].updatedAt - _fakeCache[a].updatedAt;
        });
        for (var i = FAKE_MAX_ENTRIES; i < keys.length; i++) {
            delete _fakeCache[keys[i]];
        }
    }

    function saveFakeLocal() {
        pruneFakeCache();
        try {
            var all: LmUiFakeEntry[] = [];
            var keys = Object.keys(_fakeCache);
            for (var i = 0; i < keys.length; i++) {
                if (_fakeCache[keys[i]].switches > 0) all.push(_fakeCache[keys[i]]);
            }
            all.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
            var rows = all.slice(0, 300);
            localStorage.setItem(FAKE_LS_KEY, JSON.stringify(_fakeClearPending ? { clearPending: true, rows: rows } : rows));
        } catch (e) { }
    }
    /* the localStorage mirror is written at most once per 2 s, not in the leaderboard packet that
     * saw the switch (the IndexedDB put stays at once); leaving the page writes a pending one */
    var _fakeSaveT = 0;
    function scheduleFakeSave() {
        if (!_fakeSaveT) _fakeSaveT = window.setTimeout(flushFakeSave, 2000);
    }
    function flushFakeSave() {
        if (!_fakeSaveT) return;
        clearTimeout(_fakeSaveT);
        _fakeSaveT = 0;
        saveFakeLocal();
    }
    window.addEventListener('pagehide', flushFakeSave);

    function cloneFakeEntry(e: LmUiFakeEntry): LmUiFakeEntry {
        var c: LmUiFakeEntry = JSON.parse(JSON.stringify(e));
        if (!Array.isArray(c.history)) c.history = [];
        return c;
    }
    /* a nick seen for rec: a switch when both the old and the new nick are set; returns that change */
    function applyFakeNick(rec: LmUiFakeEntry, nick: string, ts: number, serverKey: string): LmUiFakeChange | null {
        if (rec.lastNick === nick || !(rec.lastNick || nick)) return null;
        var prev = rec.lastNick, change: LmUiFakeChange | null = null;
        if (prev && nick) {
            rec.switches++;
            change = { wireId: rec.wireId, prevNick: prev, nextNick: nick, switches: rec.switches, at: ts, server: serverKey };
        }
        rec.lastNick = nick;
        rec.updatedAt = ts;
        if (nick && (!rec.history.length || rec.history[rec.history.length - 1].nick !== nick)) {
            rec.history.push({ nick: nick, at: ts });
            if (rec.history.length > FAKE_MAX_HISTORY) rec.history.shift();
        }
        return change;
    }
    /* a nick this page saw before the stored rows were read (replayed on them once, in openFakeDb) */
    function logFakeObs(k: string, nick: string, ts: number) {
        if (!_fakeObs) return;
        var list = _fakeObs[k];
        if (!list) {
            if (_fakeObsKeys >= FAKE_MAX_ENTRIES) return;
            list = _fakeObs[k] = [];
            _fakeObsKeys++;
        }
        list.push({ nick: nick, at: ts });
        if (list.length > FAKE_MAX_OBS) list.shift();
    }
    /* no stored rows will be read (no IndexedDB, or it failed): the cache stands as it is */
    function endFakeObs() { _fakeObs = null; _fakeObsKeys = 0; }

    /* Retry on the next demand, at most once per 2 s after failure. Never read old rows
     * or put new rows into a store whose previous clear has not committed. */
    function clearFakeDb() {
        const db = _fakeDb;
        if (!db || !_fakeClearPending || _fakeClearRunning || Date.now() < _fakeClearRetryAt) return;
        _fakeClearRunning = true;
        var gen = _fakeGen, token = ++_fakeClearToken, settled = false;
        var tx: IDBTransaction | null = null;
        var fail = function () {
            if (settled || token !== _fakeClearToken || db !== _fakeDb) return;
            settled = true;
            _fakeClearRunning = false;
            _fakeClearRetryAt = gen === _fakeGen ? Date.now() + 2000 : 0;
        };
        try {
            tx = db.transaction(FAKE_STORE, 'readwrite');
            tx.onabort = fail;
            tx.onerror = fail;
            tx.oncomplete = function () {
                if (settled || token !== _fakeClearToken || db !== _fakeDb) return;
                settled = true;
                _fakeClearRunning = false;
                if (gen !== _fakeGen) {
                    /* A newer Clear owns the store; the earlier completion cannot release it. */
                    clearFakeDb();
                    return;
                }
                _fakeClearPending = false;
                _fakeClearRetryAt = 0;
                /* Reinsert observations made after Clear, including those made while its transaction
                 * was pending. The local mirror is the existing fallback if these puts fail. */
                saveFakeLocal();
                try {
                    var store = db.transaction(FAKE_STORE, 'readwrite').objectStore(FAKE_STORE);
                    Object.keys(_fakeCache).forEach(function (k) {
                        if (_fakeCache[k].switches > 0) store.put(_fakeCache[k]);
                    });
                } catch (ePut) { }
            };
            var store = tx.objectStore(FAKE_STORE);
            var req = store.clear();
            req.onerror = fail;
            /* The request callback is inside the transaction, not the leaderboard packet. Keep
             * a post-clear snapshot atomically with the clear, then catch up at commit. */
            req.onsuccess = function () {
                if (settled || token !== _fakeClearToken || db !== _fakeDb || gen !== _fakeGen) return;
                try {
                    pruneFakeCache();
                    Object.keys(_fakeCache).forEach(function (k) {
                        if (_fakeCache[k].switches > 0) store.put(_fakeCache[k]);
                    });
                } catch (ePut) {
                    if (tx) { try { tx.abort(); } catch (eAbort) { } }
                    fail();
                }
            };
        } catch (eClr) {
            if (tx) { try { tx.abort(); } catch (eAbort) { } }
            fail();
        }
    }

    function openFakeDb() {
        loadFakeLocal();
        if (_fakeDb) { clearFakeDb(); return; }
        if (_fakeDbOpening) return;
        if (typeof indexedDB === 'undefined') { endFakeObs(); return; }
        _fakeDbOpening = true;
        try {
            var req = indexedDB.open(FAKE_DB_NAME, 1);
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(FAKE_STORE)) {
                    db.createObjectStore(FAKE_STORE, { keyPath: 'k' });
                }
            };
            req.onsuccess = function () {
                var db = _fakeDb = req.result;
                _fakeDbOpening = false;
                var disconnect = function () {
                    if (_fakeDb !== db) return;
                    _fakeDb = null;
                    _fakeClearToken++;
                    _fakeClearRunning = false;
                    _fakeClearRetryAt = 0;
                };
                db.onclose = disconnect;
                db.onversionchange = function () {
                    disconnect();
                    try { db.close(); } catch (eClose) { }
                };
                /* a Clear while the store was not open: its rows go before they are read */
                if (_fakeClearPending) {
                    clearFakeDb();
                    return;
                }
                var gen = _fakeGen;
                try {
                    var tx = _fakeDb.transaction(FAKE_STORE, 'readonly');
                    var getAll = tx.objectStore(FAKE_STORE).getAll();
                    getAll.onerror = function () { if (gen === _fakeGen && db === _fakeDb) endFakeObs(); };
                    getAll.onsuccess = function () {
                        /* Stale reads must not merge rows or end another generation's observations. */
                        if (gen !== _fakeGen || db !== _fakeDb || _fakeClearPending) return;
                        var obs = _fakeObs || Object.create(null) as Record<string, Array<{ nick: string; at: number }>>;
                        endFakeObs();
                        var rows = getAll.result;
                        if (Array.isArray(rows)) {
                            var mergedLive = false;
                            for (var i = 0; i < rows.length; i++) {
                                var r = rows[i] as LmUiFakeEntry;
                                if (!r || !r.k) continue;
                                var cur = _fakeCache[r.k], seen = obs[r.k], lb = _fakeBase[r.k];
                                if (!cur) {
                                    _fakeCache[r.k] = r;
                                } else if (seen) {
                                    /* the newest stored copy (this row or the local mirror as loaded), then the
                                     * nicks this page saw on it, once */
                                    var merged = cloneFakeEntry(lb && lb.updatedAt > r.updatedAt ? lb : r);
                                    for (var si = 0; si < seen.length; si++) applyFakeNick(merged, seen[si].nick, seen[si].at, merged.server);
                                    _fakeCache[r.k] = merged;
                                    mergedLive = true;
                                    putFakeDb(merged);
                                } else if (r.updatedAt > cur.updatedAt) {
                                    _fakeCache[r.k] = r;
                                }
                            }
                            if (mergedLive) saveFakeLocal();
                            /* the store kept every switched wire id of every session (read whole at the
                             * first board): over FAKE_MAX_ENTRIES, the rows the prune drops go from it too */
                            if (rows.length > FAKE_MAX_ENTRIES) {
                                pruneFakeCache();
                                try {
                                    var store = req.result.transaction(FAKE_STORE, 'readwrite').objectStore(FAKE_STORE);
                                    for (var di = 0; di < rows.length; di++) {
                                        var dk = rows[di] && (rows[di] as LmUiFakeEntry).k;
                                        if (dk && !_fakeCache[dk]) store.delete(dk);
                                    }
                                } catch (eDel) { }
                            }
                            if (typeof _fakeModalRefresh === 'function') _fakeModalRefresh();
                        }
                    };
                } catch (eRead) { endFakeObs(); }
            };
            req.onerror = function () { _fakeDbOpening = false; endFakeObs(); };
        } catch (e) { _fakeDbOpening = false; endFakeObs(); }
    }

    function putFakeDb(entry: LmUiFakeEntry) {
        if (!_fakeDb || _fakeClearPending) return;
        try {
            var tx = _fakeDb.transaction(FAKE_STORE, 'readwrite');
            tx.objectStore(FAKE_STORE).put(entry);
        } catch (e) { }
    }

    function recordFakeEntries(
        entries: ArrayLike<{ nick?: unknown; id?: unknown; wireId?: unknown; hasWireId?: unknown }>,
        serverKey: string,
        now?: number
    ): LmUiFakeChange[] {
        loadFakeLocal();
        var ts = typeof now === 'number' && now > 0 ? now : Date.now();
        var changes: LmUiFakeChange[] = [];
        var dirty = false, added = 0;
        for (var i = 0; i < entries.length; i++) {
            var row = entries[i];
            if (!row || !row.hasWireId || row.id === 'isPlayer') continue;
            var wid = Number(row.wireId);
            if (!Number.isFinite(wid) || wid <= 0) continue;
            var nick = String(row.nick == null ? '' : row.nick).trim().slice(0, 60);
            var k = serverKey + '::' + wid;
            var rec = _fakeCache[k];
            if (!rec) {
                _fakeCache[k] = {
                    k: k, server: serverKey, wireId: wid,
                    lastNick: nick, switches: 0, updatedAt: ts,
                    history: nick ? [{ nick: nick, at: ts }] : []
                };
                if (nick) logFakeObs(k, nick, ts);
                added++;
                continue;
            }
            if (rec.lastNick !== nick && (rec.lastNick || nick)) {
                logFakeObs(k, nick, ts);
                var change = applyFakeNick(rec, nick, ts, serverKey);
                if (change) {
                    changes.push(change);
                    dirty = true;
                }
                if (dirty) putFakeDb(rec);
            }
        }
        if (dirty) scheduleFakeSave();
        /* every new wire id of the board added an entry and only a save (a nick switch) pruned
         * them, so a session without switches kept every id of every server: pruned to
         * FAKE_MAX_ENTRIES after each FAKE_PRUNE_EVERY new ones */
        else if (added && (_fakeAdded += added) >= FAKE_PRUNE_EVERY) {
            _fakeAdded = 0;
            pruneFakeCache();
        }
        return changes;
    }

    function recordFakeLeaderboard(
        entries: ArrayLike<{ nick?: unknown; id?: unknown; wireId?: unknown; hasWireId?: unknown }> | null | undefined,
        wsUrl?: string
    ): LmUiFakeChange[] {
        if (!entries || !entries.length) return [];
        openFakeDb();
        var serverKey = normalizeServerKey(wsUrl || (window.legendmod && window.legendmod.ws));
        var changes = recordFakeEntries(entries, serverKey);
        /* an open window shows a new switch (and the board's nicks then) at once; nothing else redraws it */
        if (changes.length && typeof _fakeModalRefresh === 'function') _fakeModalRefresh();
        return changes;
    }

    function getFakeHistory(serverKey?: string): LmUiFakeEntry[] {
        loadFakeLocal();
        openFakeDb();
        var out: LmUiFakeEntry[] = [];
        var keys = Object.keys(_fakeCache);
        for (var i = 0; i < keys.length; i++) {
            var rec = _fakeCache[keys[i]];
            if (!rec || rec.switches <= 0) continue;
            if (serverKey && rec.server !== serverKey) continue;
            out.push(rec);
        }
        out.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
        return out;
    }

    function clearFakeHistory() {
        _fakeCache = Object.create(null);
        _fakeLoaded = true;
        /* a read of the store begun before this is not merged, the nicks seen before it are not replayed,
         * and a store not open yet is cleared when it opens, before it is read (#146 LM-PERSIST-02) */
        _fakeGen++;
        _fakeBase = Object.create(null);
        endFakeObs();
        clearTimeout(_fakeSaveT);
        _fakeSaveT = 0;
        _fakeClearPending = true;
        _fakeClearRetryAt = 0;
        /* Persist the clear intent before attempting IndexedDB. A failed storage write cannot
         * promise crash/reload durability, but the live generation still remains protected. */
        saveFakeLocal();
        openFakeDb();
    }

    /** The name a row gives its server: the token of the address bar's ?sip= link and the Join box
     * (an agar.io arena id such as 8pr1cbc, a private or LegendWorld server's host and path), from the
     * server session's own identity (app-server-session.js, window._lmServerIdentity); the stored
     * address as it is when that is not loaded or names nothing.
     * @param {string} serverKey the stored address (normalizeServerKey) @returns {string} */
    function fakeServerLabel(serverKey: string): string {
        if (!serverKey || serverKey === 'default') return '—';
        var ident = window._lmServerIdentity;
        if (typeof ident === 'function') {
            try {
                var text = ident('wss://' + serverKey, window._lmIsRoomUrl).text;
                /* an agar.io region the arena token cannot pack keeps its address: region/ip */
                if (text) return String(text).replace(/^wss?:\/\//i, '').replace(/^web-arenas-live-v25-0\.agario\.miniclippt\.com\//i, '');
            } catch (e) { }
        }
        return serverKey;
    }

    /** Report a nick as fake: the one report, LM.ui.fakeSkinReport (ui/leaderboard-skins.js), looked
     * up when clicked. The window holds the former Report as Fake (change Skin) window's job.
     * @param {unknown} nick @returns {boolean} whether a report was asked for */
    function reportFakeNick(nick: unknown): boolean {
        var n = String(nick == null ? '' : nick).trim();
        var rep = LM.ui && LM.ui.fakeSkinReport;
        if (!n || typeof rep !== 'function') return false;
        rep(n);
        return true;
    }

    /** The other players' nicks of the current leaderboard (not the player's own row), once each.
     * @returns {string[]} */
    function fakeBoardNicks(): string[] {
        var lb = window.legendmod && window.legendmod.leaderboard;
        var out: string[] = [];
        if (!lb || !lb.length) return out;
        for (var i = 0; i < lb.length && i < 10; i++) {
            var row = lb[i];
            if (!row || row.id === 'isPlayer') continue;
            var nick = String(row.nick == null ? '' : row.nick).trim();
            if (nick && out.indexOf(nick) < 0) out.push(nick);
        }
        return out;
    }

    /** A window button with the report icon (fa-wpexplorer, as the former report buttons had).
     * @param {string} label @param {string} cls @returns {HTMLButtonElement} */
    function fakeReportBtn(label: string, cls: string): HTMLButtonElement {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        var ic = document.createElement('i');
        ic.className = 'fa fa-wpexplorer';
        b.appendChild(ic);
        b.appendChild(document.createTextNode(label));
        return b;
    }

    /* the window's own parts on the theme's window variables (theme/ui-kit.js: --lm-w-*, set from the
     * theme's --lm-pc/--lm-pc2/--lm-tc/--lm-mc by app-theme-apply.js), as the Practice, Discovery and
     * Small Tools windows do; its frame, header, title, close button and footer are the shared modal
     * chrome (theme/modal-chrome.js) */
    function ensureFakeModalStyle() {
        if (document.getElementById('lm-fake-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-fake-style';
        st.textContent = // i18n-ok: stylesheet CSS only, no UI text
            '#lm-fake-modal .lm-modal-container{width:660px;background:var(--lm-w-bg,var(--lm-pc,#00243e));color:var(--lm-tc,#fff);font-size:var(--lm-w-fs,12px)}' +
            '#lm-fake-controls{display:flex;gap:var(--lm-w-gap,6px);flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '#lm-fake-modal .lm-fake-in{flex:1;min-width:160px;min-height:var(--lm-w-ctl,28px);box-sizing:border-box;background:var(--lm-w-field,var(--lm-pc2,#002f52));color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,4px);padding:2px 8px;font:inherit}' +
            '#lm-fake-modal .lm-fake-btn{min-height:var(--lm-w-ctl,28px);padding:2px 12px;border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,.06));color:var(--lm-tc,#fff);font:inherit;cursor:pointer;white-space:nowrap}' +
            '#lm-fake-modal .lm-fake-btn:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.14))}' +
            '#lm-fake-modal .lm-fake-btn .fa{margin-right:4px}' +
            '#lm-fake-list{padding:10px 14px;display:flex;flex-direction:column;gap:8px}' +
            '.lm-fake-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,.04));border:1px solid var(--lm-w-sep,rgba(255,255,255,.08))}' +
            '.lm-fake-info{flex:1;min-width:0}' +
            '#lm-fake-report{flex:none;display:flex;flex-direction:column;gap:6px;padding:8px 14px;border-top:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '.lm-fake-rhead{font-weight:600;color:var(--lm-w-acc,var(--lm-mc,#01d9cc))}' +
            '#lm-fake-board{display:flex;flex-wrap:wrap;gap:4px;max-height:96px;overflow:auto}' +
            '#lm-fake-modal .lm-fake-chip{padding:2px 8px;font-size:var(--lm-w-fs-s,11px);max-width:180px;overflow:hidden;text-overflow:ellipsis}' +
            '.lm-fake-nickrow{display:flex;gap:var(--lm-w-gap,6px)}' +
            '.lm-fake-warn{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,#8096a7)}' +
            '.lm-fake-meta{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,#8096a7);display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap}' +
            '.lm-fake-badge{padding:0 6px;border-radius:var(--lm-radius-s,4px);border:1px solid var(--lm-w-acc,var(--lm-mc,#01d9cc));color:var(--lm-w-acc,var(--lm-mc,#01d9cc));font-weight:600}' +
            '.lm-fake-chain{line-height:1.45;word-break:break-word}' +
            '.lm-fake-empty{padding:26px 12px;text-align:center;color:var(--lm-tc2,#8096a7)}';
        document.head.appendChild(st);
    }

    function openFakeDetectorModal() {
        /* the shared overlay (theme/modal-chrome.js, loaded before this file): its backdrop click and Esc
         * (with the window stack) close it; it replaces an open one */
        var mkOverlay = LM.ui && LM.ui.createModalOverlay;
        if (typeof mkOverlay !== 'function') return;
        _fakeModalRefresh = null;
        var ov = mkOverlay('lm-fake-modal', 1000000);
        ensureFakeModalStyle();
        var onlyCurrent = true;
        function closeFakeModal() {
            _fakeModalRefresh = null;
            ov.remove();
        }

        var box = document.createElement('div');
        box.className = 'lm-modal-container lm-w';
        var head = document.createElement('div');
        head.className = 'lm-modal-header';
        var title = document.createElement('div');
        title.className = 'lm-modal-title';
        title.textContent = fkT('lmx.fake.title');
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'lm-modal-close';
        closeBtn.textContent = '×';
        closeBtn.setAttribute('aria-label', fkT('close'));
        closeBtn.addEventListener('click', closeFakeModal);
        head.appendChild(title);
        head.appendChild(closeBtn);

        var controls = document.createElement('div');
        controls.id = 'lm-fake-controls';
        var searchIn = document.createElement('input');
        searchIn.id = 'lm-fake-filter';
        searchIn.className = 'lm-fake-in';
        searchIn.type = 'text';
        searchIn.placeholder = fkT('lmx.fake.search');
        var scopeBtn = document.createElement('button');
        scopeBtn.type = 'button';
        scopeBtn.className = 'lm-fake-btn';
        controls.appendChild(searchIn);
        controls.appendChild(scopeBtn);

        var listEl = document.createElement('div');
        listEl.id = 'lm-fake-list';
        listEl.className = 'lm-modal-body';

        /* Report as fake: the current leaderboard's nicks and a nick typed in, for a player the
         * detector has not seen switch (the former Report as Fake (change Skin) window) */
        var reportEl = document.createElement('div');
        reportEl.id = 'lm-fake-report';
        var reportHead = document.createElement('div');
        reportHead.className = 'lm-fake-rhead';
        reportHead.textContent = fkT('pack.reportAsFakeChange');
        var boardEl = document.createElement('div');
        boardEl.id = 'lm-fake-board';
        var nickRow = document.createElement('div');
        nickRow.className = 'lm-fake-nickrow';
        var nickIn = document.createElement('input');
        nickIn.id = 'lm-fake-nick';
        nickIn.className = 'lm-fake-in';
        nickIn.type = 'text';
        nickIn.placeholder = fkT('pack.enterYourExactName');
        var nickBtn = fakeReportBtn(fkT('lmx.fake.report'), 'lm-fake-btn');
        nickBtn.addEventListener('click', function () { reportFakeNick(nickIn.value); });
        nickIn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') reportFakeNick(nickIn.value); });
        nickRow.appendChild(nickIn);
        nickRow.appendChild(nickBtn);
        var warnEl = document.createElement('div');
        warnEl.className = 'lm-fake-warn';
        warnEl.textContent = fkT('pack.abusingPlayersAndInappropriate') + ' ' + fkT('pack.toPermanentBanFrom');
        reportEl.appendChild(reportHead);
        reportEl.appendChild(boardEl);
        reportEl.appendChild(nickRow);
        reportEl.appendChild(warnEl);

        var foot = document.createElement('div');
        foot.className = 'lm-modal-footer';
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn btn-sm btn-danger';
        clearBtn.textContent = fkT('lmx.fake.clear');
        var doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'lm-fake-btn';
        doneBtn.textContent = fkT('close');
        doneBtn.addEventListener('click', closeFakeModal);
        foot.appendChild(clearBtn);
        foot.appendChild(doneBtn);

        box.appendChild(head);
        box.appendChild(controls);
        box.appendChild(listEl);
        box.appendChild(reportEl);
        box.appendChild(foot);
        ov.appendChild(box);
        document.body.appendChild(ov);

        function render() {
            /* closed by the overlay's own backdrop click or Esc: the IndexedDB load no longer redraws it */
            if (!ov.isConnected) { if (_fakeModalRefresh === render) _fakeModalRefresh = null; return; }
            var curSrv = normalizeServerKey(window.legendmod && window.legendmod.ws);
            scopeBtn.textContent = fkT(onlyCurrent ? 'lmx.fake.thisServer' : 'lmx.fake.allServers');
            var q = String(searchIn.value || '').trim().toLowerCase();
            var rows = getFakeHistory(onlyCurrent ? curSrv : undefined);
            listEl.textContent = '';
            var shown = 0;
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i];
                var nicks: string[] = [];
                for (var h = 0; h < r.history.length; h++) nicks.push(r.history[h].nick);
                var chainStr = nicks.join(' -> ');
                var srvName = fakeServerLabel(r.server);
                if (q && chainStr.toLowerCase().indexOf(q) < 0 && String(r.wireId).indexOf(q) < 0 && r.server.toLowerCase().indexOf(q) < 0 && srvName.toLowerCase().indexOf(q) < 0) continue;
                shown++;
                var rowEl = document.createElement('div');
                rowEl.className = 'lm-fake-row';
                var metaEl = document.createElement('div');
                metaEl.className = 'lm-fake-meta';
                var badge = document.createElement('span');
                badge.className = 'lm-fake-badge';
                badge.textContent = '#' + r.wireId + ' · ' + fakeSwitchCount(r.switches);
                var srvSpan = document.createElement('span');
                srvSpan.textContent = srvName + ' · ' + new Date(r.updatedAt).toLocaleTimeString();
                srvSpan.title = r.server;
                metaEl.appendChild(badge);
                metaEl.appendChild(srvSpan);
                var chainEl = document.createElement('div');
                chainEl.className = 'lm-fake-chain';
                chainEl.textContent = chainStr;
                var infoEl = document.createElement('div');
                infoEl.className = 'lm-fake-info';
                infoEl.appendChild(metaEl);
                infoEl.appendChild(chainEl);
                rowEl.appendChild(infoEl);
                /* the entry's current nick */
                if (r.lastNick) rowEl.appendChild(reportBtnFor(r.lastNick, fkT('lmx.fake.report'), 'lm-fake-btn'));
                listEl.appendChild(rowEl);
            }
            if (!shown) {
                var emp = document.createElement('div');
                emp.className = 'lm-fake-empty';
                emp.textContent = fkT('lmx.fake.empty');
                listEl.appendChild(emp);
            }
            boardEl.textContent = '';
            var board = fakeBoardNicks();
            for (var b = 0; b < board.length; b++) boardEl.appendChild(reportBtnFor(board[b], board[b], 'lm-fake-btn lm-fake-chip'));
        }
        /** @param {string} nick @param {string} label @param {string} cls @returns {HTMLButtonElement} */
        function reportBtnFor(nick: string, label: string, cls: string): HTMLButtonElement {
            var btn = fakeReportBtn(label, cls);
            btn.title = fkT('lmx.fake.reportNick', { nick: nick });
            btn.addEventListener('click', function () { reportFakeNick(nick); });
            return btn;
        }

        scopeBtn.addEventListener('click', function () { onlyCurrent = !onlyCurrent; render(); });
        searchIn.addEventListener('input', render);
        clearBtn.addEventListener('click', function () { clearFakeHistory(); render(); });
        _fakeModalRefresh = render;
        render();
    }

    LM.ui.appendLog  = appendLog;
    LM.ui.appendLog2 = appendLog2;
    LM.ui.appendLog3 = appendLog3;
    LM.ui.appendLog4 = appendLog4;
    LM.ui.bumpLog    = bumpLog;
    LM.ui.newsubmit  = newsubmit;
    LM.ui.recordFakeLeaderboard = recordFakeLeaderboard;
    LM.ui.getFakeHistory        = getFakeHistory;
    LM.ui.clearFakeHistory      = clearFakeHistory;
    LM.ui.openFakeDetectorModal = openFakeDetectorModal;
    LM.ui._fakeHelpers          = { normalizeServerKey: normalizeServerKey, recordEntries: recordFakeEntries, serverLabel: fakeServerLabel, switchCount: fakeSwitchCount, report: reportFakeNick, boardNicks: fakeBoardNicks };
    LM.ui.appendLog4 = appendLog4;
    LM.ui.bumpLog    = bumpLog;
    LM.ui.newsubmit  = newsubmit;

    if (typeof window.appendLog !== 'function')  window.appendLog  = appendLog;
    if (typeof window.appendLog2 !== 'function') window.appendLog2 = appendLog2;
    if (typeof window.appendLog3 !== 'function') window.appendLog3 = appendLog3;
    if (typeof window.appendLog4 !== 'function') window.appendLog4 = appendLog4;
    if (typeof window.bumpLog !== 'function')    window.bumpLog    = bumpLog;
    if (typeof window.newsubmit !== 'function')  window.newsubmit  = newsubmit;
})();
