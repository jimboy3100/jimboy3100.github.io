// @ts-check
/* ban-system.js — the UID ban list: the one owner of the list, its checks and the admin modal.
 *
 * Extracts: UIDcontroller, _lmCheckBannedUID, AgarBannedUIDs, _lmBanAdminKey, _lmPostBanList,
 * AgarBannedUIDsResync, AddAgarBannedUIDs, RemoveAgarBannedUIDs, BannedUIDS, populateBanListConfig.
 * They live on LM.admin.* and as the old window globals. UIDcontroller() runs once, at the first
 * account UID (packet-dispatcher.js); admin.js loads bannedUID.js at startLM().
 *
 * The list (#130, today's lm-settings API: one stored JSON list, replaced whole by an admin POST):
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
 *  - admin add/remove: the UID is checked first, one change at a time (the buttons are disabled), the
 *    change is made on a list loaded just before, and it shows as done only after the server's 200.
 *    No answer or 5xx: the outcome is not known, so the list is loaded again before anything is claimed.
 *    Two admins writing at once can still overwrite each other: the API replaces the whole list.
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

    /* the list: loaded = a valid list was installed, fresh = the last load gave one, failed = it did not */
    var banIndex: Set<string> = new Set();
    var banLoaded = false;
    var banFresh = false;
    var banFailed = false;
    var banGeneration = 0;
    var banPending: { gen: number; done: Array<(ok: boolean) => void> } | null = null;
    /* an admin add/remove is running */
    var banBusy = false;

    /** @param {string} key */
    function storageGet(key: string): string | null { try { return localStorage.getItem(key); } catch (e) { return null; } }
    /** @param {string} key @param {string} value */
    function storageSet(key: string, value: string) { try { localStorage.setItem(key, value); } catch (e) { } }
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

    function UIDcontroller() {
        PremiumUsers();
        AgarBannedUIDs(_lmCheckBannedUID);
        _lmCheckBannedUID();
    }

    /* The current account against the list, and the browser's flag (localStorage bannedUID = "true",
     * bannedUIDFor = the banned account). The flag stays until a fresh list no longer holds that account
     * (or, for a flag without it, the current account); while it stays, the restriction panel shows. */
    function _lmCheckBannedUID() {
        var flagged = storageGet('bannedUID') == 'true';
        var uid = window.agarioUID;
        var bannedFor = storageGet('bannedUIDFor') || uid;
        var lifted = false;
        if (flagged && banFresh && bannedFor && !banIndex.has(bannedFor)) {
            storageDel('bannedUID');
            storageDel('bannedUIDFor');
            flagged = storageGet('bannedUID') == 'true';
            lifted = !flagged;
        }
        var listed = !!uid && banLoaded && banIndex.has(uid);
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
        if (banPending || (!banFresh && !banFailed)) return _lmxT('lmx.ex.banChecking');
        if (!banFresh) return _lmxT('lmx.ex.banUnavailable');
        return '';
    }
    function updateNotice() {
        var status = document.getElementById(NOTICE_ID + '-status');
        if (status) status.textContent = noticeStatus();
        var again = document.getElementById(NOTICE_ID + '-again') as HTMLButtonElement | null;
        if (again) again.disabled = !!banPending;
    }

    /** @param {string} tag @param {string} [text] */
    function el(tag: string, text?: string): HTMLElement {
        var node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /* One restriction panel over the page (the page itself stays: nothing is removed). Idempotent; an
     * unchecked flag starts one list load so the panel can go away when the account is not banned. */
    function showRestriction() {
        var body = document.body;
        if (!body) return;
        if (!document.getElementById(NOTICE_ID)) {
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
            box.style.cssText = 'max-width:460px;width:100%;padding:20px;box-sizing:border-box;text-align:center;border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px)'; // i18n-ok: CSS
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
            again.addEventListener('click', function () { refreshBanList(undefined, true); });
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
        if (!banPending && !banFresh && !banFailed) refreshBanList();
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
    function _lmBanAdminKey(forcePrompt?: boolean) {
        var key = storageGet('lmBanAdminKey') || '';
        if (!key || forcePrompt) {
            key = String(window.prompt(_lmxT('lmx.ex.banKeyPrompt', ['/etc/lm-settings/admin.key'])) || '').trim();
            if (key) storageSet('lmBanAdminKey', key);
        }
        return key;
    }

    /* Write the whole list (the API's only write). done(status): the HTTP status; 0 = no answer (error,
     * timeout: the write may or may not have happened); -1 = not sent. */
    function sendBanList(list: string[], key: string, done: (status: number) => void) {
        var settled = false;
        var finish = function (status: number) {
            if (settled) return;
            settled = true;
            done(status);
        };
        try {
            var xhttp = new XMLHttpRequest();
            xhttp.open('POST', BAN_URL, true);
            xhttp.timeout = BAN_TIMEOUT_MS;
            xhttp.setRequestHeader('username', BAN_USER);
            xhttp.setRequestHeader('password', BAN_PASS);
            xhttp.setRequestHeader('x-lm-admin', key);
            xhttp.onload = function () { finish(xhttp.status); };
            xhttp.onerror = xhttp.ontimeout = xhttp.onabort = function () { finish(0); };
            xhttp.send(JSON.stringify(list));
        } catch (e) {
            finish(-1);
        }
    }

    /* the answer to a write: 200 shows done, then the stored list is installed and loaded again */
    function afterWrite(status: number, list: string[], doneText: string) {
        if (status === 200) {
            toastr.success(doneText);
            installBanList(list);
            refreshBanList(undefined, true);
            return;
        }
        if (status === 403) {
            storageDel('lmBanAdminKey');
            toastr.error(_lmxT('lmx.ex.banWrongKey'));
        } else if (status === -1) {
            toastr.error(_lmxT('lmx.ex.banNetwork'));
        } else if (status === 0 || status >= 500) {
            toastr.warning(_lmxT('lmx.ex.banUncertain'));
            refreshBanList(undefined, true);
        } else {
            toastr.error(_lmxT('lmx.ex.banHttp', [status]));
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

    /* Add or remove one UID: checked first, on the list as loaded just now, one change at a time. */
    function changeBanList(kind: 'add' | 'remove', raw: unknown) {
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
        setBusy(true);
        refreshBanList(function (ok) {
            if (!ok) {
                setBusy(false);
                toastr.error(_lmxT('lmx.ex.banListError'));
                return;
            }
            var has = banIndex.has(uid);
            if (kind === 'add' ? has : !has) {
                setBusy(false);
                toastr.info(_lmxT(kind === 'add' ? 'lmx.ex.banBadUid' : 'lmx.ex.banNotOnList', [_lmEscHtml(uid)]));
                return;
            }
            var next = Array.from(banIndex);
            if (kind === 'add') next.push(uid);
            else next = next.filter(function (x) { return x !== uid; });
            if (next.length > BAN_MAX_UIDS) {
                setBusy(false);
                toastr.error(_lmxT('lmx.ex.banListError'));
                return;
            }
            sendBanList(next, key, function (status) {
                setBusy(false);
                afterWrite(status, next, _lmxT(kind === 'add' ? 'lmx.ex.banAdded' : 'lmx.ex.banRemoved', [_lmEscHtml(uid)]));
            });
        });
    }

    /* the old "save the list" entry: writes the loaded list as it is */
    function _lmPostBanList() {
        var key = _lmBanAdminKey(false);
        if (!key) {
            toastr.error(_lmxT('lmx.ex.banNoKey'));
            AgarBannedUIDsResync();
            return;
        }
        if (!banLoaded || banBusy) {
            toastr.error(_lmxT('lmx.ex.banListError'));
            return;
        }
        var list = Array.from(banIndex);
        setBusy(true);
        sendBanList(list, key, function (status) {
            setBusy(false);
            afterWrite(status, list, _lmxT('lmx.ex.banSaved'));
        });
    }

    /** @param {string} UID */
    function AddAgarBannedUIDs(UID: string) {
        changeBanList('add', UID);
    }

    /** @param {string | null} UID */
    function RemoveAgarBannedUIDs(UID: string | null) {
        changeBanList('remove', UID);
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
                '<div id="CloseBannedUIDS2" class="modal-header"><button id="CloseBannedUIDS" type="button" class="close" data-dismiss="modal"><span aria-hidden="true">&#10005;</span><span class="sr-only">' + Premadeletter113 + '</span></button>' +
                '<h4 class="modal-title" style="font-family: var(--lm-hud-font, Roboto Condensed, sans-serif)">' + _lmxE('lmx.ex.bannedIds') + '</h4>' +
                '</div>' +
                '<div class="modal-body"><input type="text" class="form-control" id="Bannedagario_uid_input" placeholder="*' + _lmxE('lmx.ex.uidToBan') + '" style="width: 85%; display: inline-block">' +
                '<button id="AddBannedUID" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 20%; padding: 4px 0px 6px; text-transform: capitalize;">' + _lmxE('lmx.ex.add') + '</button>' +
                '<br><span style="display:inline; color: red;"> <b>' + _lmxE('lmx.ex.bannedUids') + ':</b></span>' +
                '<br><br>' +
                '<select id="ss-select-BannedUIDS" class="form-control" required="" style="display:inline; width: 80%; margin-top: -30px;"></select>' +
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
            $("#AddBannedUID").click(function () { changeBanList('add', $("#Bannedagario_uid_input").val()); });
            $("#RemoveBannedUID").click(function () { changeBanList('remove', $("#ss-select-BannedUIDS").val()); });
        }
        populateBanListConfig();
        setBusy(banBusy);
        refreshBanList(function (ok) {
            if (!ok) toastr.warning(_lmEscHtml(_lmxT('lmx.ex.banUnavailable')));
        });
    }

    /* the open modal's list = the loaded list (the selected UID stays selected) */
    function populateBanListConfig() {
        var select = document.getElementById("ss-select-BannedUIDS") as HTMLSelectElement | null;
        if (!select) return;
        var selected = select.value;
        var uids = Array.from(banIndex);
        select.options.length = 0;
        for (var i = 0; i < uids.length; i++) select.options[select.options.length] = new Option(uids[i]);
        if (selected && banIndex.has(selected)) select.value = selected;
    }

    /* a later login (another account) is checked against the loaded list; it loads nothing */
    if (window._lmHooks) window._lmHooks.on('accountChanged', function () { if (banLoaded) _lmCheckBannedUID(); });

    /* ---- Register on namespace ---- */
    LM.admin.UIDcontroller        = UIDcontroller;
    LM.admin.checkBannedUID       = _lmCheckBannedUID;
    LM.admin.loadBannedUIDs       = AgarBannedUIDs;
    LM.admin.banAdminKey          = _lmBanAdminKey;
    LM.admin.postBanList          = _lmPostBanList;
    LM.admin.resyncBanList        = AgarBannedUIDsResync;
    LM.admin.addBannedUID         = AddAgarBannedUIDs;
    LM.admin.removeBannedUID      = RemoveAgarBannedUIDs;
    LM.admin.showBannedUIDsModal  = BannedUIDS;
    LM.admin.populateBanList      = populateBanListConfig;
    LM.admin.showRestriction      = showRestriction;
    LM.admin.banListStatus        = function () { return { loaded: banLoaded, fresh: banFresh, checking: !!banPending, busy: banBusy }; };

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
