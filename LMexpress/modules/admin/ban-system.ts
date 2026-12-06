// @ts-check
/* ban-system.js — UID ban list management (admin-only).
 *
 * Extracts: UIDcontroller, _lmCheckBannedUID, AgarBannedUIDs,
 * _lmBanAdminKey, _lmPostBanList, AgarBannedUIDsResync,
 * AddAgarBannedUIDs, RemoveAgarBannedUIDs, BannedUIDS, populateBanListConfig.
 *
 * Most are called from button click handlers (HTML onclick) or from
 * UIDcontroller() which is called from startLM(). The frozen file's
 * startLM() call uses its own local scope copy; this module version
 * lives on LM.admin.* for other modules.
 *
 * Calls getSNEZ (global on window from LMexpress.js).
 */
(function () {
    'use strict';
    if (window._lmBanSystemLoaded) return;
    window._lmBanSystemLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.admin = LM.admin || {};
    window.bannedUserUIDs = window.bannedUserUIDs || [];

    function UIDcontroller() {
        PremiumUsers();
        AgarBannedUIDs(_lmCheckBannedUID);
        _lmCheckBannedUID();
    }

    function _lmCheckBannedUID() {
        var bannedUID = localStorage.getItem("bannedUID");
        /* unbanned: the list has loaded and no longer holds this account, so the browser's flag goes
         * too (it stayed set forever, and bannedUID.js blanked every page); one reload brings the page back */
        var bannedFor = localStorage.getItem("bannedUIDFor") || window.agarioUID;
        if (bannedUID == "true" && window.AgarBannedUIDsAdded && bannedFor &&
            !bannedUserUIDs.includes(bannedFor)) {
            try { localStorage.removeItem("bannedUID"); localStorage.removeItem("bannedUIDFor"); } catch (e) { }
            if (localStorage.getItem("bannedUID") == null) location.reload();
            return;
        }
        if (window._lmBanApplied) return;
        if ((window.agarioUID && bannedUserUIDs.includes(window.agarioUID)) || bannedUID == "true") {
            window._lmBanApplied = true;
            localStorage.setItem("bannedUID", /** @type {string} */ ((/** @type {unknown} */ (((true)) as unknown)) as string));  /* stored as "true" */
            /* the banned account: only its removal from the list lifts the flag */
            if (window.agarioUID && bannedUserUIDs.includes(window.agarioUID)) localStorage.setItem("bannedUIDFor", window.agarioUID);
            document.documentElement.innerHTML = "";
            toastr.error(_lmxT('lmx.ex.banned', [
                '<a target="_blank" href="https://www.legendmod.ml/">' +
                '<font color="blue"><b><u>jimboy3100.github.io</u></b></font></a>'
            ])).css("width", "350px");
        }
    }

    /** @param {() => void} [onLoaded] */
    function AgarBannedUIDs(onLoaded?: () => void) {
        try {
            getSNEZ("https://api.legendmod.ml/lm-settings", "LMAgarBannedUIDs", "LMAgarBannedUIDsPass", function (xhttp) {
                try {
                    if (!xhttp) return;
                    if (xhttp.status === 404) {
                        /* no list (deleted): nobody is banned, so a browser flagged before is let in again */
                        window.AgarBannedUIDsAdded = true;
                        if (typeof onLoaded === "function") onLoaded();
                        return;
                    }
                    if (xhttp.status !== 200 || !xhttp.response) return;
                    var responseLMAgarBannedUIDs = JSON.parse(xhttp.response);
                    for (var i = 0; i < Object.keys(responseLMAgarBannedUIDs).length; i++) {
                        if (window.bannedUserUIDs) {
                            if (!bannedUserUIDs.includes(responseLMAgarBannedUIDs[i])) {
                                window.bannedUserUIDs.push(responseLMAgarBannedUIDs[i]);
                            }
                        }
                    }
                    window.AgarBannedUIDsAdded = true;
                    if (typeof onLoaded === "function") onLoaded();
                } catch (error) { }
            });
        } catch (error) { }
    }

    /** @param {boolean} [forcePrompt] */
    function _lmBanAdminKey(forcePrompt?: boolean) {
        var key = '';
        try { key = localStorage.getItem('lmBanAdminKey') || ''; } catch (e) { }
        if (!key || forcePrompt) {
            key = String(window.prompt(_lmxT('lmx.ex.banKeyPrompt', ['/etc/lm-settings/admin.key'])) || '').trim();
            if (key) { try { localStorage.setItem('lmBanAdminKey', key); } catch (e) { } }
        }
        return key;
    }

    function _lmPostBanList() {
        var key = _lmBanAdminKey(false);
        if (!key) {
            toastr.error(_lmxT('lmx.ex.banNoKey'));
            AgarBannedUIDsResync();
            return;
        }
        try {
            var xhttp = new XMLHttpRequest();
            xhttp.open("POST", 'https://api.legendmod.ml/lm-settings', true);
            xhttp.setRequestHeader("username", 'LMAgarBannedUIDs');
            xhttp.setRequestHeader("password", 'LMAgarBannedUIDsPass');
            xhttp.setRequestHeader("x-lm-admin", key);
            xhttp.onload = function () {
                if (xhttp.status === 200) {
                    toastr.success(_lmxT('lmx.ex.banSaved'));
                    return;
                }
                if (xhttp.status === 403) {
                    try { localStorage.removeItem('lmBanAdminKey'); } catch (e) { }
                    toastr.error(_lmxT('lmx.ex.banWrongKey'));
                } else {
                    toastr.error(_lmxT('lmx.ex.banHttp', [xhttp.status]));
                }
                AgarBannedUIDsResync();
            };
            xhttp.onerror = function () {
                toastr.error(_lmxT('lmx.ex.banNetwork'));
                AgarBannedUIDsResync();
            };
            xhttp.send(JSON.stringify(window.bannedUserUIDs));
        } catch (e) { }
    }

    function AgarBannedUIDsResync() {
        getSNEZ("https://api.legendmod.ml/lm-settings", "LMAgarBannedUIDs", "LMAgarBannedUIDsPass", function (xhttp) {
            try {
                if (!xhttp) return;
                if (xhttp.status === 404) { window.bannedUserUIDs.length = 0; return; }
                if (xhttp.status !== 200 || !xhttp.response) return;
                var list = JSON.parse(xhttp.response);
                window.bannedUserUIDs.length = 0;
                for (var k in list) {
                    if (Object.prototype.hasOwnProperty.call(list, k) && typeof list[k] === 'string') {
                        window.bannedUserUIDs.push(list[k]);
                    }
                }
            } catch (e) { }
        });
    }

    /** @param {string} UID */
    function AddAgarBannedUIDs(UID: string) {
        if (window.bannedUserUIDs && window.AgarBannedUIDsAdded) {
            if (!window.bannedUserUIDs.includes(UID) && UID != null && UID != "" && String(UID).includes('-')) {
                window.bannedUserUIDs[window.bannedUserUIDs.length] = UID;
                _lmPostBanList();
            }
        }
    }

    /** @param {string | null} UID */
    function RemoveAgarBannedUIDs(UID: string | null) {
        if (window.bannedUserUIDs && window.AgarBannedUIDsAdded) {
            if (UID != null) {
                for (var i = bannedUserUIDs.length - 1; i >= 0; i--) {
                    if (bannedUserUIDs[i] == UID) bannedUserUIDs.splice(i, 1);
                }
                _lmPostBanList();
            }
        }
    }

    function BannedUIDS() {
        if (AdminRights == 1) {
            if (window.AgarBannedUIDsAdded) {
                var _e = typeof _lmEscHtml === 'function' ? _lmEscHtml : /** @param {string} s */ function (s: string) { return s; };
                var _t = typeof _lmxE === 'function' ? _lmxE : /** @param {string} k */ function (k: string) { return k; };
                var _tt = typeof _lmxT === 'function' ? _lmxT : /** @param {string} k */ function (k: string) { return k; };

                $('#helloContainer').after(
                    '<div class="modal fade in" id="BannedUIDSModal" aria-hidden="false" style="display: block;">' +
                    '<div class="modal-backdrop fade in"></div>' +
                    '<div class="modal-dialog" style="top: calc(50vh - 241.5px); width: 500px;">' +
                    '<div class="modal-content">' +
                    '<div id="CloseBannedUIDS2" class="modal-header"><button id="CloseBannedUIDS" type="button" class="close" data-dismiss="modal"><span aria-hidden="true">&#10005;</span><span class="sr-only">' + Premadeletter113 + '</span></button>' +
                    '<h4 class="modal-title" style="font-family: var(--lm-hud-font, Roboto Condensed, sans-serif)">' + _t('lmx.ex.bannedIds') + '</h4>' +
                    '</div>' +
                    '<div class="modal-body"><input type="text" class="form-control" id="Bannedagario_uid_input" placeholder="*' + _t('lmx.ex.uidToBan') + '" style="width: 85%; display: inline-block">' +
                    '<button id="AddBannedUID" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 20%; padding: 4px 0px 6px; text-transform: capitalize;">' + _t('lmx.ex.add') + '</button>' +
                    '<br><span style="display:inline; color: red;"> <b>' + _t('lmx.ex.bannedUids') + ':</b></span>' +
                    '<br><br>' +
                    '<select id="ss-select-BannedUIDS" class="form-control" required="" style="display:inline; width: 80%; margin-top: -30px;"></select>' +
                    '<button id="RemoveBannedUID" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 20%; padding: 4px 0px 6px; text-transform: capitalize;">' + _t('lmx.ex.remove') + '</button>' +
                    '<br>' +
                    '<p class="alert-warning text-center">' + _t('lmx.ex.careUids') + '<br>' + _t('lmx.ex.yourUid') + ': <span class="alert-success" id="exp-uid">' + _e(window.agarioUID) + '</span></p>' +
                    '</div>' +
                    '</div>' +
                    '</div>' +
                    '</div>'
                );
                populateBanListConfig();
                lmPromoChrome("#BannedUIDSModal");

                $("#CloseBannedUIDS").click(function () { $("#BannedUIDSModal").remove(); });
                $("#AddBannedUID").click(function () {
                    var temp = $("#Bannedagario_uid_input").val();
                    if (!bannedUserUIDs.includes(temp) && temp != null && temp != "" && temp.includes('-')) {
                        AddAgarBannedUIDs(temp);
                        if (!bannedUserUIDs.includes(temp)) bannedUserUIDs.push(temp);
                        var opt = document.createElement("option");
                        opt.text = temp;
                        /** @type {HTMLSelectElement} */ ((document.getElementById('ss-select-BannedUIDS')) as HTMLSelectElement).options.add(opt);
                        toastr.info(_tt('lmx.ex.banAdded', [_e(temp)]));
                    } else {
                        toastr.info(_tt('lmx.ex.banBadUid', [_e(temp)]));
                    }
                });
                $("#RemoveBannedUID").click(function () {
                    var temp = $("#ss-select-BannedUIDS").val();
                    var x = /** @type {HTMLSelectElement} */ ((document.getElementById("ss-select-BannedUIDS")) as HTMLSelectElement);
                    x.remove(x.selectedIndex);
                    RemoveAgarBannedUIDs(temp);
                    toastr.info(_tt('lmx.ex.banRemoved', [_e(temp)]));
                });
            } else {
                toastr.info(_lmxT('lmx.ex.playFirst'));
            }
        } else {
            toastr.info(_lmxT('lmx.ex.noAuthority'));
        }
    }

    function populateBanListConfig() {
        var select = /** @type {HTMLSelectElement} */ ((document.getElementById("ss-select-BannedUIDS")) as HTMLSelectElement);
        for (var i = 0; i < Object.keys(window.bannedUserUIDs).length; i++) {
            select.options[select.options.length] = new Option(window.bannedUserUIDs[i]);
        }
    }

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
