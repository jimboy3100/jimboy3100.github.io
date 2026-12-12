// @ts-check
/* ban-system.js — the UID ban list: the one owner of the list, its checks and the admin modal.
 *
 * Extracts: UIDcontroller, _lmCheckBannedUID, AgarBannedUIDs, _lmBanAdminKey, _lmPostBanList,
 * AgarBannedUIDsResync, AddAgarBannedUIDs, RemoveAgarBannedUIDs, BannedUIDS, populateBanListConfig.
 * They live on LM.admin.* and as the old window globals. UIDcontroller() runs once, at the first
 * account UID (packet-dispatcher.js); admin.js loads bannedUID.js at startLM().
 *
 * Banning System 2.0 (#130): the moderation store of the lm-server (api.legendmod.ml/moderation) is the
 * one writer and the authority:
 *  - the own status: GET /moderation/me?provider=agar&subject=<UID> answers that UID's public state only
 *    (refreshOwnStatus: one request per UID at a time, a generation drops older answers, the same
 *    deadline). Its last valid answer per UID decides; a failed refresh keeps it, marked stale. Only when
 *    the endpoint never answered for that UID (not deployed, down, timeout, malformed answer) the legacy
 *    list below decides, with its own stale rules;
 *  - the relay sends { type: 'restriction' } to the socket of a restricted UID (snez-relay.js calls
 *    onRelayRestriction): the own status is loaded again, nothing is taken from the event itself;
 *  - admin add/remove: POST /moderation/bans and POST /moderation/bans/<id>/revoke with the admin key
 *    (header x-lm-admin) and an Idempotency-Key that is reused when the answer was not known (a retry
 *    commits once); done only after the server's committed answer. The old whole-list write is gone.
 *    The modal sends a reason and a duration (permanent or one of BAN_DURATIONS: durationMs) with an add
 *    and an optional reason with a revoke; its rows show each restriction's reason, expiry and created
 *    time (option text: never HTML).
 *
 * The legacy list (read only now; lm-settings: one stored JSON list, frozen at the import):
 *  - one loader (refreshBanList) behind AgarBannedUIDs and AgarBannedUIDsResync: one request at a time,
 *    a request generation (a newer request or a confirmed write drops the answer of an older one) and a
 *    deadline of BAN_TIMEOUT_MS;
 *  - only a valid answer replaces the list: a JSON array, or an object with numeric keys only (PHP's
 *    array with holes), of at most BAN_MAX_CHARS characters and BAN_MAX_UIDS entries. A network error,
 *    a timeout, 403, 5xx or a malformed answer keeps the last valid list and marks it stale; it never
 *    becomes an empty list. 404 is the empty list: the settings store answers 404 when nothing is stored
 *    (server/lmsettings-master/index.php), and the loader always read it so;
 *  - membership is a Set; window.bannedUserUIDs stays the same array for its readers and is refilled
 *    from it on every valid answer (entries that are no UID are skipped and counted, not used);
 *  - a banned browser keeps its page: one restriction panel (text set with textContent) covers it, in
 *    place of emptying the document; a fresh list without the banned account removes the panel again.
 */
(function () {
    'use strict';
    if (window._lmBanSystemLoaded) return;
    window._lmBanSystemLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.admin = LM.admin || {};
    window.bannedUserUIDs = window.bannedUserUIDs || [];

    var BAN_URL = 'https://api.legendmod.ml/lm-settings';
    var BAN_USER = 'LMAgarBannedUIDs';
    var BAN_PASS = 'LMAgarBannedUIDsPass';
    var BAN_TIMEOUT_MS = 8000;
    var BAN_MAX_CHARS = 2000000;
    var BAN_MAX_UIDS = 50000;
    var BAN_UID_MAX_LEN = 200;
    var NOTICE_ID = 'lm-ban-notice';
    var BAN_APPEAL_URL = 'https://discord.com/invite/JUfpR9k';
    var MOD_URL = 'https://api.legendmod.ml/moderation';
    var OWN_CACHE_MAX = 8;
    var ADMIN_PAGE = 200;
    var REASON_MAX = 300;
    /* the modal's duration choices (0 = permanent; the others are sent as durationMs) */
    var BAN_DURATIONS: Array<[number, string]> = [[0, 'lmx.ex.banPermanent'], [3600000, 'lmx.ex.banFor1h'], [86400000, 'lmx.ex.banFor1d'],
        [7 * 86400000, 'lmx.ex.banFor7d'], [30 * 86400000, 'lmx.ex.banFor30d']];

    /* the list: loaded = a valid list was installed, fresh = the last load gave one, failed = it did not */
    var banIndex: Set<string> = new Set();
    var banLoaded = false;
    var banFresh = false;
    var banFailed = false;
    var banGeneration = 0;
    var banPending: { gen: number; done: Array<(ok: boolean) => void> } | null = null;
    /* an admin add/remove is running */
    var banBusy = false;

    /* the moderation store's answers: the last valid own status per UID (fresh = the last refresh gave it) */
    var ownStatus: Map<string, { restricted: boolean; fresh: boolean }> = new Map();
    var ownGeneration = 0;
    var ownPending: { uid: string; gen: number; done: Array<(ok: boolean) => void> } | null = null;
    /* the admin modal's rows (active restrictions, newest first) and the Idempotency-Keys of writes whose
     * outcome is not known yet (a retry of the same change sends the same key) */
    var adminRows: Array<BanAdminRow> = [];
    var adminLoaded = false;
    var opKeys: Map<string, string> = new Map();

    interface BanAdminRow { id: string; subjectId: string; revision: number; reason: string; createdAt: number | null; expiresAt: number | null }
    /* what the admin gives with an add (reason, duration) or a remove (reason) */
    interface BanChangeOptions { reason?: unknown; durationMs?: unknown }

    /* the shared storage reads and writes (utils/_namespace.js, first on every page): a blocked storage gives null / false */
    var storageGet = window.lmUtil.lsGet, storageSet = window.lmUtil.lsSet;
    /** @param {string} key */
    function storageDel(key: string) { try { localStorage.removeItem(key); } catch (e) { } }

    /* a UID of the stored list, kept exactly as stored (no trimming, no case change: the account UID is
     * compared as it is); empty, too long, control characters and placeholders are no UID */
    function listUid(raw: unknown): string | null {
        if (typeof raw !== 'string' || !raw.length || raw.length > BAN_UID_MAX_LEN) return null;
        if (/[\u0000-\u001f\u007f]/.test(raw) || /^(0|null|undefined|nan|true|false)$/i.test(raw)) return null;
        return raw;
    }
    /* a UID an admin types: trimmed, then no white space, the account UID's length (8+) and its dash */
    function inputUid(raw: unknown): string | null {
        if (typeof raw !== 'string') return null;
        var uid = raw.trim();
        if (uid.length < 8 || /\s/.test(uid) || uid.indexOf('-') < 0) return null;
        return listUid(uid);
    }

    /* the stored list's text -> its UIDs, or null when it is not a list (then nothing is replaced) */
    function decodeBanList(text: unknown): { uids: string[]; skipped: number } | null {
        if (typeof text !== 'string' || text.length > BAN_MAX_CHARS) return null;
        var data: unknown;
        try { data = JSON.parse(text); } catch (e) { return null; }
        var values: unknown[];
        if (Array.isArray(data)) {
            values = data;
        } else if (data !== null && typeof data === 'object') {
            var rec = data as Record<string, unknown>;
            var keys = Object.keys(rec);
            if (keys.length > BAN_MAX_UIDS) return null;
            for (var k = 0; k < keys.length; k++) if (!/^(0|[1-9][0-9]{0,8})$/.test(keys[k])) return null;
            keys.sort(function (a, b) { return Number(a) - Number(b); });
            values = keys.map(function (key) { return rec[key]; });
        } else {
            return null;
        }
        if (values.length > BAN_MAX_UIDS) return null;
        var seen: Set<string> = new Set(), uids: string[] = [], skipped = 0;
        for (var i = 0; i < values.length; i++) {
            var uid = listUid(values[i]);
            if (uid === null) { skipped++; continue; }
            if (!seen.has(uid)) { seen.add(uid); uids.push(uid); }
        }
        return { uids: uids, skipped: skipped };
    }

    /* a valid list replaces the old one whole; the current account and the open modal follow it */
    function installBanList(uids: string[]) {
        banIndex = new Set(uids);
        var legacy = window.bannedUserUIDs;
        legacy.length = 0;
        for (var i = 0; i < uids.length; i++) legacy.push(uids[i]);
        banLoaded = banFresh = true;
        banFailed = false;
        window.AgarBannedUIDsAdded = true;
        populateBanListConfig();
        _lmCheckBannedUID();
    }

    /* Load the list. One request at a time: a call while one runs waits for it. force: the running
     * request's answer may predate a write, so it is dropped and a new one is sent (its waiters move). */
    function refreshBanList(done?: (ok: boolean) => void, force?: boolean) {
        if (banPending && !force) { if (done) banPending.done.push(done); return; }
        var waiters: Array<(ok: boolean) => void> = banPending ? banPending.done : [];
        if (done) waiters.push(done);
        var pending = { gen: ++banGeneration, done: waiters };
        banPending = pending;
        updateNotice();
        var answer = function (xhttp: XMLHttpRequest | null) {
            if (banPending !== pending || pending.gen !== banGeneration) return;
            banPending = null;
            var ok = false;
            if (xhttp && xhttp.status === 404) {
                installBanList([]);
                ok = true;
            } else if (xhttp && xhttp.status === 200) {
                var list = decodeBanList(xhttp.responseText);
                if (list) {
                    if (list.skipped) console.warn('[LM] ban list: ' + list.skipped + ' entries are no UID and are not used');
                    installBanList(list.uids);
                    ok = true;
                }
            }
            if (!ok) { banFresh = false; banFailed = true; }
            updateNotice();
            for (var i = 0; i < pending.done.length; i++) {
                try { pending.done[i](ok); } catch (e) { }
            }
        };
        try {
            getSNEZ(BAN_URL, BAN_USER, BAN_PASS, answer, BAN_TIMEOUT_MS);
        } catch (e) {
            answer(null);
        }
    }

    /* One request to the moderation store. done(status, data): the HTTP status (0 = no answer: error,
     * timeout; -1 = not sent) and the JSON object of the answer (null when there is none). */
    function modRequest(method: string, route: string, body: unknown, key: string, opKey: string,
        done: (status: number, data: Record<string, unknown> | null) => void) {
        var settled = false;
        var finish = function (status: number, textBody: string) {
            if (settled) return;
            settled = true;
            var data: Record<string, unknown> | null = null;
            if (textBody && textBody.length <= BAN_MAX_CHARS) {
                try {
                    var parsed: unknown = JSON.parse(textBody);
                    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
                } catch (e) { }
            }
            done(status, data);
        };
        try {
            var xhttp = new XMLHttpRequest();
            xhttp.open(method, MOD_URL + route, true);
            xhttp.timeout = BAN_TIMEOUT_MS;
            if (key) xhttp.setRequestHeader('x-lm-admin', key);
            if (opKey) xhttp.setRequestHeader('idempotency-key', opKey);
            if (body !== null) xhttp.setRequestHeader('content-type', 'application/json');
            xhttp.onload = function () { finish(xhttp.status, String(xhttp.responseText || '')); };
            xhttp.onerror = xhttp.ontimeout = xhttp.onabort = function () { finish(0, ''); };
            xhttp.send(body === null ? null : JSON.stringify(body));
        } catch (e) {
            finish(-1, '');
        }
    }

    /* the subject whose state the page shows: the banned account of the flag, else the current account */
    function subjectUid(): string {
        var uid = window.agarioUID;
        return listUid(storageGet('bannedUID') == 'true' && storageGet('bannedUIDFor') || uid) || '';
    }

    /* Load one UID's own status from the moderation store. One request per UID at a time (a call for the
     * same UID waits for it unless force); a newer request drops an older answer. A valid answer is kept for
     * that UID; no valid answer keeps the last one (stale), or, when there never was one, loads the legacy
     * list instead. done(ok): a valid answer (from either) was installed. */
    function refreshOwnStatus(uid: string, done?: (ok: boolean) => void, force?: boolean) {
        var subject = listUid(uid);
        if (subject === null) { if (done) done(false); return; }
        var who: string = subject;
        if (ownPending && ownPending.uid === who && !force) { if (done) ownPending.done.push(done); return; }
        var superseded = ownPending && ownPending.uid !== who ? ownPending : null;
        var waiters: Array<(ok: boolean) => void> = ownPending && ownPending.uid === who ? ownPending.done : [];
        if (done) waiters.push(done);
        var pending = { uid: who, gen: ++ownGeneration, done: waiters };
        ownPending = pending;
        if (superseded) {
            for (var si = 0; si < superseded.done.length; si++) {
                try { superseded.done[si](false); } catch (e) { }
            }
        }
        updateNotice();
        var doneSettled = false;
        var settle = function (ok: boolean) {
            if (doneSettled) return;
            doneSettled = true;
            updateNotice();
            for (var i = 0; i < pending.done.length; i++) {
                try { pending.done[i](ok); } catch (e) { }
            }
        };
        modRequest('GET', '/me?provider=agar&subject=' + encodeURIComponent(who), null, '', '', function (status, data) {
            if (ownPending !== pending || pending.gen !== ownGeneration) { settle(false); return; }
            if (status === 200 && data && data['subjectId'] === who && typeof data['restricted'] === 'boolean') {
                ownPending = null;
                ownStatus.delete(who);
                ownStatus.set(who, { restricted: data['restricted'], fresh: true });
                if (ownStatus.size > OWN_CACHE_MAX) {
                    var oldest = ownStatus.keys().next();
                    if (!oldest.done) ownStatus.delete(oldest.value);
                }
                window.AgarBannedUIDsAdded = true;
                _lmCheckBannedUID();
                settle(true);
                return;
            }
            var known = ownStatus.get(who);
            if (known) {
                ownPending = null;
                known.fresh = false;
                _lmCheckBannedUID();
                settle(false);
                return;
            }
            /* the moderation store never answered for this UID: the legacy list decides */
            if (banFresh && !banPending) { ownPending = null; _lmCheckBannedUID(); settle(true); return; }
            refreshBanList(function (ok) {
                if (ownPending === pending) ownPending = null;
                if (pending.gen !== ownGeneration) { settle(false); return; }
                _lmCheckBannedUID();
                settle(ok);
            });
        });
    }

    /* a restriction event of the relay for this page's account: its status is loaded again */
    function onRelayRestriction(data: unknown) {
        if (data === null || typeof data !== 'object') return;
        var uid = listUid((data as Record<string, unknown>)['subjectId']);
        if (uid !== null && (uid === window.agarioUID || uid === storageGet('bannedUIDFor'))) refreshOwnStatus(uid, undefined, true);
    }

    function UIDcontroller() {
        PremiumUsers();
        _lmCheckBannedUID();
        var uid = listUid(window.agarioUID);
        if (uid !== null) refreshOwnStatus(uid);
    }

    /* what is known of one UID: banned or not, and whether that comes from a fresh answer; null = nothing */
    function decision(uid: string | null | undefined): { banned: boolean; fresh: boolean } | null {
        if (!uid) return null;
        var own = ownStatus.get(uid);
        if (own) return { banned: own.restricted, fresh: own.fresh };
        if (banLoaded) return { banned: banIndex.has(uid), fresh: banFresh };
        return null;
    }

    /* The current account against the moderation store (or the legacy list), and the browser's flag
     * (localStorage bannedUID = "true", bannedUIDFor = the banned account). The flag stays until a fresh
     * answer no longer bans that account (or, for a flag without it, the current account); while it
     * stays, the restriction panel shows. */
    function _lmCheckBannedUID() {
        var flagged = storageGet('bannedUID') == 'true';
        var uid = window.agarioUID;
        var bannedFor = storageGet('bannedUIDFor') || uid;
        var lifted = false;
        var forFlag = decision(bannedFor);
        if (flagged && forFlag && forFlag.fresh && !forFlag.banned) {
            storageDel('bannedUID');
            storageDel('bannedUIDFor');
            flagged = storageGet('bannedUID') == 'true';
            lifted = !flagged;
        }
        var mine = decision(uid);
        var listed = !!uid && !!mine && mine.banned;
        if (listed) {
            storageSet('bannedUID', 'true');
            storageSet('bannedUIDFor', uid);
        }
        if (listed || flagged) {
            window._lmBanApplied = true;
            showRestriction();
            return;
        }
        window._lmBanApplied = false;
        liftRestriction(lifted);
    }

    /* the restriction panel's status line: checking / could not be checked / nothing (the list holds it) */
    function noticeStatus(): string {
        if (ownPending || banPending) return _lmxT('lmx.ex.banChecking');
        var known = decision(subjectUid());
        if (known && known.fresh) return '';
        if (!known && !banFailed && subjectUid()) return _lmxT('lmx.ex.banChecking');
        return _lmxT('lmx.ex.banUnavailable');
    }
    function updateNotice() {
        var status = document.getElementById(NOTICE_ID + '-status');
        if (status) status.textContent = noticeStatus();
        var again = document.getElementById(NOTICE_ID + '-again') as HTMLButtonElement | null;
        if (again) again.disabled = !!(ownPending || banPending);
    }

    /** @param {string} tag @param {string} [text] */
    function el(tag: string, text?: string): HTMLElement {
        var node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /* One restriction panel over the page (the page itself stays: nothing is removed). Idempotent; an
     * unchecked flag starts one status check so the panel can go away when the account is not banned. */
    function showRestriction() {
        var body = document.body;
        if (!body) return;
        if (!document.getElementById(NOTICE_ID)) {
            /* #200: the notice box has the main menu panel's look (ui-kit.js --lm-w-bg) */
            if (typeof window.lmUiKit === 'function') window.lmUiKit();
            var root = el('div');
            root.id = NOTICE_ID;
            root.setAttribute('role', 'alertdialog');
            root.setAttribute('aria-modal', 'true');
            root.setAttribute('aria-labelledby', NOTICE_ID + '-title');
            root.setAttribute('aria-describedby', NOTICE_ID + '-text');
            root.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' + // i18n-ok: CSS
                'padding:16px;box-sizing:border-box;pointer-events:auto;background:var(--lm-pc,#00243e);color:var(--lm-tc,#fff);font-family:var(--lm-hud-font,Roboto Condensed,sans-serif)'; // i18n-ok: CSS
            /* the game's hotkeys do not see keys pressed in the panel */
            root.addEventListener('keydown', function (e) { e.stopPropagation(); });
            var box = el('div');
            box.style.cssText = 'max-width:460px;width:100%;padding:20px;box-sizing:border-box;text-align:center;background:var(--lm-w-bg,transparent);border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px)'; // i18n-ok: CSS
            var title = el('h2', _lmxT('lmx.ex.banTitle'));
            title.id = NOTICE_ID + '-title';
            var text = el('p', _lmxT('lmx.ex.banNotice'));
            text.id = NOTICE_ID + '-text';
            var status = el('p');
            status.id = NOTICE_ID + '-status';
            status.setAttribute('aria-live', 'polite');
            var again = el('button', _lmxT('lmx.ex.banCheckAgain')) as HTMLButtonElement;
            again.id = NOTICE_ID + '-again';
            again.type = 'button';
            again.className = 'btn btn-primary';
            again.addEventListener('click', function () { refreshOwnStatus(subjectUid(), undefined, true); });
            /* the appeal: the Legend Mod Discord (the invite the site and the old menu entry use) */
            var link = document.createElement('a');
            link.id = NOTICE_ID + '-appeal';
            link.href = BAN_APPEAL_URL;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = _lmxT('lmx.ex.banDiscord');
            link.style.cssText = 'display:block;margin-top:12px;color:inherit;text-decoration:underline'; // i18n-ok: CSS
            box.appendChild(title);
            box.appendChild(text);
            box.appendChild(status);
            box.appendChild(again);
            box.appendChild(link);
            root.appendChild(box);
            body.appendChild(root);
            try { again.focus(); } catch (e) { }
        }
        var subject = subjectUid();
        if (subject && !ownPending && !banPending && !decision(subject) && !banFailed) refreshOwnStatus(subject);
        updateNotice();
    }

    /* The panel goes. A page emptied by an older bannedUID.js (still cached) comes back only by a reload. */
    function liftRestriction(lifted: boolean) {
        var notice = document.getElementById(NOTICE_ID);
        if (notice) {
            if (notice.parentNode) notice.parentNode.removeChild(notice);
            return;
        }
        if (lifted && (!document.body || !document.body.firstChild)) location.reload();
    }

    /** @param {() => void} [onLoaded] */
    function AgarBannedUIDs(onLoaded?: () => void) {
        refreshBanList(function (ok) {
            if (ok && typeof onLoaded === 'function') onLoaded();
        });
    }

    function AgarBannedUIDsResync() {
        refreshBanList(undefined, true);
    }

    /** @param {boolean} [forcePrompt] */
    var sessionAdminKey = '';
    function _lmBanAdminKey(forcePrompt?: boolean) {
        var key = storageGet('lmBanAdminKey') || sessionAdminKey || '';
        if (!key || forcePrompt) {
            key = String(window.prompt(_lmxT('lmx.ex.banKeyPrompt', ['/etc/lm-settings/admin.key'])) || '').trim();
            if (key) { sessionAdminKey = key; storageSet('lmBanAdminKey', key); }
        }
        return key;
    }

    /* The server rejected the admin key (401/403): it is forgotten and the admin tools lose their rights
     * (window.AdminRights: admin.js sets 1 only after the server accepted the key). */
    function keyRejected() {
        sessionAdminKey = '';
        storageDel('lmBanAdminKey');
        window.AdminRights = 0;
        var hud = document.getElementById('administrationtool-hud');
        if (hud) hud.style.display = 'none';
        if (typeof $ === 'function') {
            try { ($('#BannedUIDSModal') as { modal?: (cmd: string) => void }).modal?.('hide'); } catch (e) { }
            try { $('#BannedUIDSModal').remove(); } catch (e) { }
        }
        var modal = document.getElementById('BannedUIDSModal');
        if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    }

    /* Does the server accept this admin key? The admin tools' unlock (admin.js): GET /moderation/bans (one
     * row) with the key. key '' = the stored key ('none' without a request when there is none).
     * 'ok': kept as the admin key; 'rejected' (401/403): forgotten; 'unavailable': no clear answer, a stored
     * key stays. */
    function _lmVerifyBanAdminKey(key: string, done: (state: LmBanKeyState) => void) {
        var given = String(key || '').trim() || storageGet('lmBanAdminKey') || sessionAdminKey || '';
        if (!given) { done('none'); return; }
        modRequest('GET', '/bans?status=active&limit=1', null, given, '', function (status, data) {
            if (status === 200 && data && Array.isArray(data['items'])) {
                sessionAdminKey = given;
                storageSet('lmBanAdminKey', given);
                done('ok');
            } else if (status === 401 || status === 403) {
                if (storageGet('lmBanAdminKey') === given || sessionAdminKey === given) keyRejected();
                else window.AdminRights = 0;
                done('rejected');
            } else {
                done('unavailable');
            }
        });
    }

    /* an Idempotency-Key: one per change, kept while its outcome is not known */
    function opKeyFor(change: string): string {
        var known = opKeys.get(change);
        if (known) return known;
        var key = '';
        try { key = crypto.randomUUID(); } catch (e) { }
        if (!key) key = 'k' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        opKeys.set(change, key);
        return key;
    }

    /* the admin rows (active restrictions, newest first; at most ADMIN_PAGE of them) for the modal */
    function loadAdminList(key: string, done?: (ok: boolean, status: number) => void) {
        modRequest('GET', '/bans?status=active&limit=' + ADMIN_PAGE, null, key, '', function (status, data) {
            var items = data && Array.isArray(data['items']) ? data['items'] as unknown[] : null;
            if (status === 200 && items) {
                var rows: Array<BanAdminRow> = [];
                for (var i = 0; i < items.length; i++) {
                    var it = items[i] as Record<string, unknown> | null;
                    var uid = it ? listUid(it['subjectId']) : null;
                    if (it && uid !== null && typeof it['id'] === 'string' && typeof it['revision'] === 'number') rows.push({
                        id: it['id'], subjectId: uid, revision: it['revision'],
                        reason: typeof it['reason'] === 'string' ? it['reason'].slice(0, REASON_MAX) : '',
                        createdAt: timeOf(it['createdAt']), expiresAt: timeOf(it['expiresAt'])
                    });
                }
                adminRows = rows;
                adminLoaded = true;
                populateBanListConfig();
            } else if (status === 401 || status === 403) {
                keyRejected();
            }
            if (done) done(status === 200 && !!items, status);
        });
    }

    /* a server time in ms, or null (none, or not a time) */
    function timeOf(raw: unknown): number | null {
        return typeof raw === 'number' && isFinite(raw) && raw > 0 ? raw : null;
    }
    /** @param {number} ms */
    function when(ms: number): string {
        try { return new Date(ms).toLocaleString(); } catch (e) { return String(ms); }
    }
    /* one admin row as text: UID | reason | permanent or until <expiry> | added <created> */
    function rowLabel(r: BanAdminRow): string {
        var parts = [r.subjectId, r.reason || _lmxT('lmx.ex.banNoReason'),
            r.expiresAt === null ? _lmxT('lmx.ex.banPermanent') : _lmxT('lmx.ex.banUntil', [when(r.expiresAt)])];
        if (r.createdAt !== null) parts.push(_lmxT('lmx.ex.banSince', [when(r.createdAt)]));
        return parts.join(' | ');
    }
    /* a reason the admin typed: one line, trimmed, at most REASON_MAX characters ('' = none) */
    function reasonOf(raw: unknown): string {
        return typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, REASON_MAX) : '';
    }
    /* a duration of the modal's choices in ms (0 = permanent; anything else is permanent too) */
    function durationOf(raw: unknown): number {
        var ms = Number(raw);
        for (var i = 0; i < BAN_DURATIONS.length; i++) if (BAN_DURATIONS[i][0] === ms) return ms;
        return 0;
    }

    /* the answer to a committed-or-not write: done only after the server's committed answer */
    function afterWrite(kind: 'add' | 'remove', uid: string, change: string, status: number, key: string) {
        if (status === 200 || status === 201) {
            opKeys.delete(change);
            toastr.success(_lmxT(kind === 'add' ? 'lmx.ex.banAdded' : 'lmx.ex.banRemoved', [_lmEscHtml(uid)]));
            if (uid === window.agarioUID || uid === storageGet('bannedUIDFor')) refreshOwnStatus(uid, undefined, true);
            loadAdminList(key);
            return;
        }
        if (status !== 0 && status < 500) opKeys.delete(change);
        if (status === 401 || status === 403) {
            keyRejected();
            toastr.error(_lmxT('lmx.ex.banWrongKey'));
        } else if (status === -1) {
            toastr.error(_lmxT('lmx.ex.banNetwork'));
        } else if (status === 0 || status >= 500) {
            toastr.warning(_lmxT('lmx.ex.banUncertain'));
            loadAdminList(key, function (ok) {
                if (!ok) return;
                var present = adminRows.some(function (r) { return r.subjectId === uid; });
                if ((kind === 'add' && present) || (kind === 'remove' && !present)) opKeys.delete(change);
            });
        } else if (status === 409 && kind === 'add') {
            toastr.info(_lmxT('lmx.ex.banBadUid', [_lmEscHtml(uid)]));
            loadAdminList(key);
        } else {
            toastr.error(_lmxT('lmx.ex.banHttp', [status]));
            if (status === 409) loadAdminList(key);
        }
    }

    /** @param {boolean} on */
    function setBusy(on: boolean) {
        banBusy = on;
        var ids = ['AddBannedUID', 'RemoveBannedUID'];
        for (var i = 0; i < ids.length; i++) {
            var button = document.getElementById(ids[i]) as HTMLButtonElement | null;
            if (button) button.disabled = on;
        }
    }

    /* Add or remove one UID in the moderation store: checked first, one change at a time. A remove looks
     * the UID's active restriction up just before and revokes that one (with its revision). opts: the
     * reason (add and remove) and the duration (add) the admin chose; none = no reason, permanent. */
    function changeBanList(kind: 'add' | 'remove', raw: unknown, opts?: BanChangeOptions) {
        if (banBusy) return;
        var checked = kind === 'add' ? inputUid(raw) : listUid(raw);
        if (checked === null) {
            toastr.info(_lmxT('lmx.ex.banBadUid', [_lmEscHtml(raw)]));
            return;
        }
        var uid: string = checked;
        if (kind === 'add' && uid === window.agarioUID && !window.confirm(_lmxT('lmx.ex.banSelfConfirm'))) return;
        var key = _lmBanAdminKey(false);
        if (!key) {
            toastr.error(_lmxT('lmx.ex.banNoKey'));
            return;
        }
        var reason = reasonOf(opts && opts.reason);
        var durationMs = kind === 'add' ? durationOf(opts && opts.durationMs) : 0;
        /* another reason or duration is another request: it gets its own Idempotency-Key */
        var change = kind + ' ' + uid + (reason || durationMs ? '\u0000' + reason + '\u0000' + durationMs : '');
        setBusy(true);
        if (kind === 'add') {
            var add: Record<string, unknown> = { provider: 'agar', subjectId: uid, scope: 'service' };
            if (reason) add['reason'] = reason;
            if (durationMs) add['durationMs'] = durationMs;
            modRequest('POST', '/bans', add, key, opKeyFor(change), function (status) {
                setBusy(false);
                afterWrite(kind, uid, change, status, key);
            });
            return;
        }
        modRequest('GET', '/bans?status=active&limit=1&subject=' + encodeURIComponent(uid), null, key, '', function (status, data) {
            var items = data && Array.isArray(data['items']) ? data['items'] as unknown[] : null;
            var row = items && items.length ? items[0] as Record<string, unknown> : null;
            if (status !== 200 || !items) {
                setBusy(false);
                if (status === 401 || status === 403) afterWrite(kind, uid, change, status, key);
                else toastr.error(_lmxT('lmx.ex.banListError'));
                return;
            }
            if (!row || typeof row['id'] !== 'string' || !/^[0-9a-f-]{36}$/.test(row['id']) || typeof row['revision'] !== 'number') {
                setBusy(false);
                opKeys.delete(change);
                toastr.info(_lmxT('lmx.ex.banNotOnList', [_lmEscHtml(uid)]));
                return;
            }
            var revokeChange = change + '\u0000' + row['id'];
            var revoke: Record<string, unknown> = { expectedRevision: row['revision'] };
            if (reason) revoke['reason'] = reason;
            modRequest('POST', '/bans/' + row['id'] + '/revoke', revoke, key, opKeyFor(revokeChange), function (rstatus) {
                setBusy(false);
                afterWrite(kind, uid, revokeChange, rstatus, key);
            });
        });
    }

    /* the old "save the list" entry: the moderation store has no whole-list write; it loads the rows again */
    function _lmPostBanList() {
        var key = _lmBanAdminKey(false);
        if (!key) {
            toastr.error(_lmxT('lmx.ex.banNoKey'));
            return;
        }
        loadAdminList(key, function (ok) {
            if (!ok) toastr.error(_lmxT('lmx.ex.banListError'));
        });
    }

    /** @param {string} UID @param {BanChangeOptions} [opts] */
    function AddAgarBannedUIDs(UID: string, opts?: BanChangeOptions) {
        changeBanList('add', UID, opts);
    }

    /** @param {string | null} UID @param {BanChangeOptions} [opts] */
    function RemoveAgarBannedUIDs(UID: string | null, opts?: BanChangeOptions) {
        changeBanList('remove', UID, opts);
    }

    function BannedUIDS() {
        if (AdminRights != 1) {
            toastr.info(_lmxT('lmx.ex.noAuthority'));
            return;
        }
        if (!window.AgarBannedUIDsAdded) {
            toastr.info(_lmxT('lmx.ex.playFirst'));
            return;
        }
        /* one modal: a second open refreshes the one shown */
        if (!document.getElementById('BannedUIDSModal')) {
            $('#helloContainer').after(
                '<div class="modal fade in" id="BannedUIDSModal" aria-hidden="false" style="display: block;">' +
                '<div class="modal-backdrop fade in"></div>' +
                '<div class="modal-dialog" style="top: calc(50vh - 241.5px); width: 500px;">' +
                '<div class="modal-content">' +
                '<div id="CloseBannedUIDS2" class="modal-header"><button id="CloseBannedUIDS" type="button" class="close" data-dismiss="modal"><span aria-hidden="true">&#10005;</span><span class="sr-only">' + _lmxE('core.close') + '</span></button>' +
                '<h4 class="modal-title" style="font-family: var(--lm-hud-font, Roboto Condensed, sans-serif)">' + _lmxE('lmx.ex.bannedIds') + '</h4>' +
                '</div>' +
                '<div class="modal-body"><input type="text" class="form-control" id="Bannedagario_uid_input" placeholder="*' + _lmxE('lmx.ex.uidToBan') + '" style="width: 85%; display: inline-block">' +
                '<input type="text" class="form-control" id="BannedReason_input" maxlength="' + REASON_MAX + '" placeholder="' + _lmxE('lmx.ex.banReason') + '" aria-label="' + _lmxE('lmx.ex.banReason') + '" style="width: 85%; display: inline-block; margin-top: 4px">' +
                '<select id="BannedDuration_select" class="form-control" title="' + _lmxE('lmx.ex.banDuration') + '" aria-label="' + _lmxE('lmx.ex.banDuration') + '" style="width: 85%; display: inline-block; margin-top: 4px">' +
                BAN_DURATIONS.map(function (d) { return '<option value="' + d[0] + '">' + _lmxE(d[1]) + '</option>'; }).join('') + '</select>' +
                '<button id="AddBannedUID" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 20%; padding: 4px 0px 6px; text-transform: capitalize;">' + _lmxE('lmx.ex.add') + '</button>' +
                '<br><span style="display:inline; color: red;"> <b>' + _lmxE('lmx.ex.bannedUids') + ':</b></span>' +
                '<br><br>' +
                '<select id="ss-select-BannedUIDS" class="form-control" required="" style="display:inline; width: 80%; margin-top: -30px;"></select>' +
                '<input type="text" class="form-control" id="RevokeReason_input" maxlength="' + REASON_MAX + '" placeholder="' + _lmxE('lmx.ex.banRevokeReason') + '" aria-label="' + _lmxE('lmx.ex.banRevokeReason') + '" style="width: 80%; display: inline-block; margin-top: 4px">' +
                '<button id="RemoveBannedUID" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 20%; padding: 4px 0px 6px; text-transform: capitalize;">' + _lmxE('lmx.ex.remove') + '</button>' +
                '<br>' +
                '<p class="alert-warning text-center">' + _lmxE('lmx.ex.careUids') + '<br>' + _lmxE('lmx.ex.yourUid') + ': <span class="alert-success" id="exp-uid">' + _lmEscHtml(window.agarioUID) + '</span></p>' +
                '</div>' +
                '</div>' +
                '</div>' +
                '</div>'
            );
            lmPromoChrome("#BannedUIDSModal");
            $("#CloseBannedUIDS").click(function () { $("#BannedUIDSModal").remove(); });
            $("#AddBannedUID").click(function () {
                changeBanList('add', $("#Bannedagario_uid_input").val(), { reason: $("#BannedReason_input").val(), durationMs: $("#BannedDuration_select").val() });
            });
            $("#RemoveBannedUID").click(function () { changeBanList('remove', $("#ss-select-BannedUIDS").val(), { reason: $("#RevokeReason_input").val() }); });
            $("#ss-select-BannedUIDS").on('change', populateBanListConfig);
        }
        populateBanListConfig();
        setBusy(banBusy);
        /* the admin key the admin tools were unlocked with (admin.js); a rejected one locks them again */
        var key = _lmBanAdminKey(false);
        if (key) loadAdminList(key, function (ok, status) {
            if (status === 401 || status === 403) toastr.error(_lmEscHtml(_lmxT('lmx.ex.adminKeyRejected')));
            else if (!ok) toastr.warning(_lmEscHtml(_lmxT('lmx.ex.banUnavailable')));
        });
    }

    /* the open modal's list = the moderation store's active rows, each with its reason, expiry and created
     * time as text (before they load: the legacy list's UIDs, read only); the value stays the UID and the
     * selected UID stays selected (its whole row is the list's tooltip) */
    function populateBanListConfig() {
        var select = document.getElementById("ss-select-BannedUIDS") as HTMLSelectElement | null;
        if (!select) return;
        var selected = select.value;
        var uids = adminLoaded ? adminRows.map(function (r) { return r.subjectId; }) : Array.from(banIndex);
        var labels = adminLoaded ? adminRows.map(rowLabel) : uids;
        select.options.length = 0;
        for (var i = 0; i < uids.length; i++) select.options[select.options.length] = new Option(labels[i], uids[i]);
        if (selected && uids.indexOf(selected) >= 0) select.value = selected;
        var at = uids.indexOf(select.value);
        select.title = at >= 0 ? labels[at] : '';
    }

    /* a later login (another account): checked against what is known now, and its own status is loaded
     * (once per UID; the same UID again loads nothing while its answer is fresh) */
    if (window._lmHooks) window._lmHooks.on('accountChanged', function () {
        _lmCheckBannedUID();
        var uid = listUid(window.agarioUID);
        var known = uid === null ? null : ownStatus.get(uid);
        if (uid !== null && !(known && known.fresh)) refreshOwnStatus(uid);
    });

    /* ---- Register on namespace ---- */
    LM.admin.UIDcontroller        = UIDcontroller;
    LM.admin.checkBannedUID       = _lmCheckBannedUID;
    LM.admin.loadBannedUIDs       = AgarBannedUIDs;
    LM.admin.banAdminKey          = _lmBanAdminKey;
    LM.admin.verifyBanAdminKey    = _lmVerifyBanAdminKey;
    LM.admin.postBanList          = _lmPostBanList;
    LM.admin.resyncBanList        = AgarBannedUIDsResync;
    LM.admin.addBannedUID         = AddAgarBannedUIDs;
    LM.admin.removeBannedUID      = RemoveAgarBannedUIDs;
    LM.admin.showBannedUIDsModal  = BannedUIDS;
    LM.admin.populateBanList      = populateBanListConfig;
    LM.admin.showRestriction      = showRestriction;
    LM.admin.refreshOwnStatus     = function (uid?: string, force?: boolean) { refreshOwnStatus(uid === undefined ? subjectUid() : uid, undefined, force); };
    LM.admin.onRelayRestriction   = onRelayRestriction;
    LM.admin.banListStatus        = function () { return { loaded: banLoaded, fresh: banFresh, checking: !!(banPending || ownPending), busy: banBusy }; };

    /* Backward-compat window globals */
    /** @type {Record<string, (...args: never[]) => unknown>} */
    var globals: Record<string, (...args: never[]) => unknown> = {
        UIDcontroller: UIDcontroller,
        _lmCheckBannedUID: _lmCheckBannedUID,
        AgarBannedUIDs: AgarBannedUIDs,
        _lmBanAdminKey: _lmBanAdminKey,
        _lmPostBanList: _lmPostBanList,
        AgarBannedUIDsResync: AgarBannedUIDsResync,
        AddAgarBannedUIDs: AddAgarBannedUIDs,
        RemoveAgarBannedUIDs: RemoveAgarBannedUIDs,
        BannedUIDS: BannedUIDS,
        populateBanListConfig: populateBanListConfig
    };
    for (var name in globals) {
        if (Object.prototype.hasOwnProperty.call(globals, name)) {
            if (typeof window.lmWinGet(name) === 'undefined') {
                window.lmWinSet(name, globals[name]);
            }
        }
    }
})();
