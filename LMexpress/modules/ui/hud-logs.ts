// @ts-check
/* Search Log HUD helpers & quick play-submit trigger.
 * Extracts appendLog, appendLog2, appendLog3, appendLog4, bumpLog, newsubmit
 * from LMexpress.js (L2505-2694, L2726-2730, L3659-3663).
 *
 * Depends on: utils/html-escape.js (_lmEscHtml), server/server-search.js (connectto*)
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

    function fkT(key: string, vars?: Record<string, string>): string {
        var out = typeof window._lmxT === 'function' ? window._lmxT(key) : key;
        if (out === key && typeof window.lmT === 'function') out = window.lmT(key);
        if (vars) {
            var ks = Object.keys(vars);
            for (var i = 0; i < ks.length; i++) out = out.split('{' + ks[i] + '}').join(vars[ks[i]]);
        }
        return out;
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
            var arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
                for (var i = 0; i < arr.length; i++) {
                    var item: LmUiFakeEntry | null = arr[i]; /* a stored entry: its key and wire id checked */
                    if (item && typeof item.k === 'string' && typeof item.wireId === 'number') {
                        _fakeCache[item.k] = item;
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
            localStorage.setItem(FAKE_LS_KEY, JSON.stringify(all.slice(0, 300)));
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

    function openFakeDb() {
        if (_fakeDb || _fakeDbOpening || typeof indexedDB === 'undefined') return;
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
                _fakeDb = req.result;
                _fakeDbOpening = false;
                try {
                    var tx = _fakeDb.transaction(FAKE_STORE, 'readonly');
                    var getAll = tx.objectStore(FAKE_STORE).getAll();
                    getAll.onsuccess = function () {
                        var rows = getAll.result;
                        if (Array.isArray(rows)) {
                            var mergedLive = false;
                            for (var i = 0; i < rows.length; i++) {
                                var r = rows[i] as LmUiFakeEntry;
                                if (!r || !r.k) continue;
                                var cur = _fakeCache[r.k];
                                if (!cur) {
                                    _fakeCache[r.k] = r;
                                } else if (r.updatedAt > cur.updatedAt) {
                                    _fakeCache[r.k] = r;
                                } else if (r.switches > 0 || (r.lastNick && cur.lastNick && r.lastNick !== cur.lastNick)) {
                                    /* Session already observed this wireId before IDB opened: preserve earlier switches + transition. */
                                    var prevHist = Array.isArray(r.history) ? r.history.slice() : [];
                                    var curHist = Array.isArray(cur.history) ? cur.history : [];
                                    for (var hi = 0; hi < curHist.length; hi++) {
                                        var item = curHist[hi];
                                        if (!prevHist.length || prevHist[prevHist.length - 1].nick !== item.nick) prevHist.push(item);
                                    }
                                    while (prevHist.length > FAKE_MAX_HISTORY) prevHist.shift();
                                    cur.history = prevHist;
                                    cur.switches = (r.switches || 0) + (cur.switches || 0) + (r.lastNick && cur.lastNick && r.lastNick !== cur.lastNick ? 1 : 0);
                                    mergedLive = true;
                                    putFakeDb(cur);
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
                } catch (eRead) { }
            };
            req.onerror = function () { _fakeDbOpening = false; };
        } catch (e) { _fakeDbOpening = false; }
    }

    function putFakeDb(entry: LmUiFakeEntry) {
        if (!_fakeDb) return;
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
                added++;
                continue;
            }
            if (rec.lastNick !== nick && (rec.lastNick || nick)) {
                var prev = rec.lastNick;
                if (prev && nick) {
                    rec.switches++;
                    changes.push({ wireId: wid, prevNick: prev, nextNick: nick, switches: rec.switches, at: ts, server: serverKey });
                    dirty = true;
                }
                rec.lastNick = nick;
                rec.updatedAt = ts;
                if (nick && (!rec.history.length || rec.history[rec.history.length - 1].nick !== nick)) {
                    rec.history.push({ nick: nick, at: ts });
                    if (rec.history.length > FAKE_MAX_HISTORY) rec.history.shift();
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
        return recordFakeEntries(entries, serverKey);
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
        clearTimeout(_fakeSaveT);
        _fakeSaveT = 0;
        try { localStorage.removeItem(FAKE_LS_KEY); } catch (e) { }
        if (_fakeDb) {
            try {
                var tx = _fakeDb.transaction(FAKE_STORE, 'readwrite');
                tx.objectStore(FAKE_STORE).clear();
            } catch (eDb) { }
        }
    }

    function ensureFakeModalStyle() {
        if (document.getElementById('lm-fake-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-fake-style';
        st.textContent =
            '#lm-fake-backdrop{position:fixed;inset:0;z-index:10060;background:rgba(0,0,0,.68);display:flex;align-items:center;justify-content:center;padding:16px}' +
            '#lm-fake-box{width:min(660px,96vw);max-height:84vh;display:flex;flex-direction:column;background:var(--lm-bg-panel,#161b22);color:var(--lm-text,#e6edf3);border:1px solid rgba(255,255,255,.14);border-radius:8px;box-shadow:0 16px 48px rgba(0,0,0,.55);overflow:hidden}' +
            '#lm-fake-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1)}' +
            '#lm-fake-head h3{margin:0;font-size:15px;font-weight:600}' +
            '#lm-fake-controls{display:flex;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.08);flex-wrap:wrap}' +
            '#lm-fake-filter{flex:1;min-width:160px;background:rgba(255,255,255,.06);color:inherit;border:1px solid rgba(255,255,255,.16);border-radius:4px;padding:5px 9px;font-size:12px}' +
            '#lm-fake-list{flex:1;overflow:auto;padding:10px 14px;display:flex;flex-direction:column;gap:8px}' +
            '.lm-fake-row{padding:9px 11px;border-radius:6px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}' +
            '.lm-fake-meta{font-size:11px;opacity:.78;display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap}' +
            '.lm-fake-badge{padding:1px 6px;border-radius:4px;background:rgba(255,193,7,.2);color:#ffd54f;font-weight:600;font-size:10px}' +
            '.lm-fake-chain{font-size:12px;line-height:1.45;word-break:break-word}' +
            '.lm-fake-empty{padding:26px 12px;text-align:center;opacity:.7;font-size:13px}' +
            '#lm-fake-foot{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid rgba(255,255,255,.1)}';
        document.head.appendChild(st);
    }

    function openFakeDetectorModal() {
        ensureFakeModalStyle();
        if (typeof _fakeModalRefresh === 'function') _fakeModalRefresh = null;
        var old = document.getElementById('lm-fake-backdrop');
        if (old) old.remove();

        var onlyCurrent = true;
        var backdrop = document.createElement('div');
        backdrop.id = 'lm-fake-backdrop';
        var box = document.createElement('div');
        box.id = 'lm-fake-box';

        var head = document.createElement('div');
        head.id = 'lm-fake-head';
        var title = document.createElement('h3');
        title.textContent = fkT('lmx.fake.title');
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'btn btn-xs btn-default';
        closeBtn.textContent = '×';
        function onEsc(ev: KeyboardEvent) {
            if (ev.key === 'Escape') closeFakeModal();
        }
        function closeFakeModal() {
            _fakeModalRefresh = null;
            document.removeEventListener('keydown', onEsc);
            backdrop.remove();
        }
        closeBtn.addEventListener('click', closeFakeModal);
        document.addEventListener('keydown', onEsc);
        head.appendChild(title);
        head.appendChild(closeBtn);

        var controls = document.createElement('div');
        controls.id = 'lm-fake-controls';
        var searchIn = document.createElement('input');
        searchIn.id = 'lm-fake-filter';
        searchIn.type = 'text';
        searchIn.placeholder = fkT('lmx.fake.search');
        var scopeBtn = document.createElement('button');
        scopeBtn.type = 'button';
        scopeBtn.className = 'btn btn-xs btn-primary';
        controls.appendChild(searchIn);
        controls.appendChild(scopeBtn);

        var listEl = document.createElement('div');
        listEl.id = 'lm-fake-list';

        var foot = document.createElement('div');
        foot.id = 'lm-fake-foot';
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn btn-xs btn-danger';
        clearBtn.textContent = fkT('lmx.fake.clear');
        var doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-xs btn-default';
        doneBtn.textContent = fkT('lmx.ex.historyClose');
        doneBtn.addEventListener('click', closeFakeModal);
        foot.appendChild(clearBtn);
        foot.appendChild(doneBtn);

        box.appendChild(head);
        box.appendChild(controls);
        box.appendChild(listEl);
        box.appendChild(foot);
        backdrop.appendChild(box);
        backdrop.addEventListener('click', function (ev) { if (ev.target === backdrop) closeFakeModal(); });
        document.body.appendChild(backdrop);

        function render() {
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
                if (q && chainStr.toLowerCase().indexOf(q) < 0 && String(r.wireId).indexOf(q) < 0 && r.server.toLowerCase().indexOf(q) < 0) continue;
                shown++;
                var rowEl = document.createElement('div');
                rowEl.className = 'lm-fake-row';
                var metaEl = document.createElement('div');
                metaEl.className = 'lm-fake-meta';
                var badge = document.createElement('span');
                badge.className = 'lm-fake-badge';
                badge.textContent = '#' + r.wireId + ' · ' + fkT('lmx.fake.switches', { count: String(r.switches) });
                var srvSpan = document.createElement('span');
                srvSpan.textContent = r.server + ' · ' + new Date(r.updatedAt).toLocaleTimeString();
                metaEl.appendChild(badge);
                metaEl.appendChild(srvSpan);
                var chainEl = document.createElement('div');
                chainEl.className = 'lm-fake-chain';
                chainEl.textContent = chainStr;
                rowEl.appendChild(metaEl);
                rowEl.appendChild(chainEl);
                listEl.appendChild(rowEl);
            }
            if (!shown) {
                var emp = document.createElement('div');
                emp.className = 'lm-fake-empty';
                emp.textContent = fkT('lmx.fake.empty');
                listEl.appendChild(emp);
            }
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
    LM.ui._fakeHelpers          = { normalizeServerKey: normalizeServerKey, recordEntries: recordFakeEntries };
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
