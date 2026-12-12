// @ts-check
/* Legend Mod — Official Friends Modal (opcode 147).
 *
 * Unifies authentication/Facebook/connection validation cleanly with the
 * opcode 147 friend list renderer (userId, status, realmInfo).
 *
 * Exposes on LM.social:
 *   showFriendsModal(), refreshFriendsList(), renderFriendsList(data), spectateFriend(realmId)
 */
(function () {
    'use strict';
    if (window._lmFriendsLoaded) return;
    window._lmFriendsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.social = LM.social || {};

    var _ur = window._lmUR || String;
    var _lmUE = window._lmUE || String;
    /* the one HTML escaper (utils/html-escape.js loads before this file in every list that has it,
     * developers/tests/helperowners.js) */
    var escapeHtml = /** @type {(v: unknown) => string} */ ((LM.utils && LM.utils.escapeHtml) as (v: unknown) => string);
    /** server data: only a text or a number is shown @param {unknown} v */
    function _esc(v: unknown) { return typeof v === 'string' || typeof v === 'number' ? escapeHtml(v) : ''; }

    /** @type {HTMLElement | null} */
    var activeModal: HTMLElement | null = null;
    /** @type {MutationObserver | null} */
    var modalObserver: MutationObserver | null = null;
    /** @type {number | null} */
    var refreshTimer: number | null = null;
    function cancelRefresh() {
        if (refreshTimer !== null) clearTimeout(refreshTimer);
        refreshTimer = null;
    }

    /** @param {HTMLElement | null} modal */
    function releaseModal(modal: HTMLElement | null) {
        if (activeModal !== modal) return;
        cancelRefresh();
        if (modalObserver) { modalObserver.disconnect(); modalObserver = null; }
        if (window._friendsModalListener) {
            document.removeEventListener('friendListUpdate', window._friendsModalListener);
            window._friendsModalListener = null;
        }
        activeModal = null;
    }

    function resetFriends() {
        window.lmIdentitySet({ _friendListData: null }, 'friends-reset');
        var modal = activeModal;
        releaseModal(modal);
        if (modal) modal.remove();
    }
    document.addEventListener('accountDomainRuntimeReset', resetFriends);
    document.addEventListener('logout', resetFriends);

    /** @param {unknown} data the friend list (server data) */
    function renderFriendsList(data: unknown) {
        var t = /** @type {() => Record<string, string>} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['getModalTheme']) as () => Record<string, string>)();
        var content = document.getElementById('lm-friends-content');
        var summary = document.getElementById('lm-friends-summary');
        if (!content) return;

        /** @type {Record<string, unknown>[]} the friend records (server data) */
        var friends: Record<string, unknown>[] = Array.isArray(data && (data as Record<string, unknown>)['friends']) ? (/** @type {unknown[]} */ ((((data as Record<string, unknown>)['friends'])) as unknown[])).filter(function (f) { return f && typeof f === 'object'; }) as Record<string, unknown>[] : [];
        var totalOnline = Math.max(0, Math.floor(Number(data && (data as Record<string, unknown>)['totalOnline']) || 0));
        if (!Number.isFinite(totalOnline)) totalOnline = 0;

        if (summary) {
            if (friends.length === 0) {
                var sumHint = document.createElement('span');
                sumHint.style.color = t['mc'];
                sumHint.textContent = _ur('lmx.ui.loginFbForFriends');
                summary.replaceChildren(document.createTextNode(_ur('lmx.ui.noFriendsFoundShort') + ' \u2022 '), sumHint);
            } else {
                var sumOnline = document.createElement('span');
                sumOnline.style.cssText = 'color:#4caf50;font-weight:800;';
                sumOnline.textContent = _ur('lmx.ui.friendsOnline', [totalOnline]);
                summary.replaceChildren(sumOnline, document.createTextNode(' \u2022 ' + _ur('lmx.ui.friendsTotal', [friends.length])));
            }
        }

        if (friends.length === 0) {
            var emptyWrap = document.createElement('div');
            emptyWrap.style.cssText = 'text-align:center;padding:30px;color:' + t['tc2'] + ';';
            var emptyIcon = document.createElement('div');
            emptyIcon.style.cssText = 'font-size:40px;margin-bottom:12px;opacity:0.5;';
            emptyIcon.textContent = '👥';
            var emptyTitle = document.createElement('div');
            emptyTitle.style.cssText = 'font-size:14px;font-weight:700;color:' + t['tc'] + ';margin-bottom:6px;';
            emptyTitle.textContent = _ur('lmx.ui.noFriendsFound');
            var emptySub = document.createElement('div');
            emptySub.style.cssText = 'font-size:12px;color:' + t['tc2'] + ';line-height:1.6;';
            var fbParts = _ur('lmx.ui.friendsFromFb').split(/<br\s*\/?>/i);
            for (var pi = 0; pi < fbParts.length; pi++) {
                if (pi > 0) emptySub.appendChild(document.createElement('br'));
                emptySub.appendChild(document.createTextNode(fbParts[pi]));
            }
            emptyWrap.appendChild(emptyIcon);
            emptyWrap.appendChild(emptyTitle);
            emptyWrap.appendChild(emptySub);
            content.replaceChildren(emptyWrap);
            return;
        }

        friends.sort(function (a, b) {
            return (a['status'] === 1 ? 0 : 1) - (b['status'] === 1 ? 0 : 1);
        });

        var html = '';
        for (var i = 0; i < friends.length; i++) {
            var f = friends[i];
            var isOnline = (f['status'] === 1);
            var userId = f['userId'] || f['user_id'] || '';
            userId = typeof userId === 'string' || typeof userId === 'number' ? String(userId) : '';
            var realm = f['realmInfo'] || f['realm_info'] || null;
            var avatarUrl = (realm && ((realm as Record<string, unknown>)['avatarUrl'] || (realm as Record<string, unknown>)['avatar_url'])) || '';
            try {
                var parsedAvatar = new URL(String(avatarUrl));
                avatarUrl = /^https?:$/.test(parsedAvatar.protocol) && !parsedAvatar.username && !parsedAvatar.password ? parsedAvatar.href : '';
            } catch (e) { avatarUrl = ''; }

            var statusColor = isOnline ? '#4caf50' : '#666';
            var statusText = isOnline ? _lmUE('lmx.ui.online') : _lmUE('lmx.ui.offline');

            var realmText = '';
            if (realm) {
                var realmName = '';
                switch ((realm as Record<string, unknown>)['realm'] || 0) {
                    case 2: realmName = 'Facebook'; break;
                    case 3: case 4: realmName = 'Google'; break;
                    case 1: realmName = _lmUE('lmx.ui.guest'); break;
                }
                if (realmName) {
                    realmText = '<div style="font-size:10px;color:#2196f3;font-weight:600;margin-top:2px;">' + realmName + '</div>';
                }
            }

            var displayId = userId;
            if ((userId as string).length > 20) {
                displayId = (userId as string).substring(0, 8) + '...' + (userId as string).substring((userId as string).length - 6);
            }

            var avatarHtml = avatarUrl
                ? '<img src="' + _esc(avatarUrl) + '" referrerpolicy="no-referrer" style="width:40px;height:40px;border-radius:50%;border:2px solid ' + statusColor + ';object-fit:cover;" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';">' +
                  '<div style="display:none;width:40px;height:40px;border-radius:50%;border:2px solid ' + statusColor + ';background:rgba(255,255,255,0.08);align-items:center;justify-content:center;font-size:18px;">👤</div>'
                : '<div style="width:40px;height:40px;border-radius:50%;border:2px solid ' + statusColor + ';background:rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:center;font-size:18px;">👤</div>';

            html +=
                '<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--lm-radius,6px);background:rgba(255,255,255,' + (isOnline ? '0.06' : '0.02') + ');border:1px solid rgba(255,255,255,' + (isOnline ? '0.1' : '0.04') + ');margin-bottom:6px;' + (isOnline ? '' : 'opacity:0.7;') + '">' +
                    avatarHtml +
                    '<div style="flex:1;min-width:0;">' +
                        '<div style="display:flex;align-items:center;gap:6px;">' +
                            '<div style="width:8px;height:8px;border-radius:50%;background:' + statusColor + ';flex-shrink:0;' + (isOnline ? 'box-shadow:0 0 6px ' + statusColor + ';' : '') + '"></div>' +
                            '<span style="font-weight:700;font-size:13px;color:' + t['tc'] + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(displayId) + '</span>' +
                        '</div>' +
                        '<div style="font-size:10px;color:' + statusColor + ';font-weight:600;">' + statusText + '</div>' +
                        realmText +
                    '</div>' +
                    '<div style="flex-shrink:0;"></div>' +
                '</div>';
        }

        content.innerHTML = html;
    }

    function refreshFriendsList() {
        var modal = activeModal;
        if (!modal || document.getElementById('lm-friends-modal') !== modal) return;
        cancelRefresh();
        if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn()) { resetFriends(); return; }
        var content = document.getElementById('lm-friends-content');
        var t = /** @type {() => Record<string, string>} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['getModalTheme']) as () => Record<string, string>)();
        if (content && (!window._friendListData || !window._friendListData.friends || !window._friendListData.friends.length)) {
            var loadBox = document.createElement('div');
            loadBox.style.cssText = 'text-align:center;padding:40px;color:' + t['tc2'] + ';';
            var loadSpin = document.createElement('div');
            loadSpin.className = 'spinner';
            loadSpin.style.cssText = 'width:30px;height:30px;border:3px solid rgba(255,255,255,0.1);border-top-color:' + t['mc'] + ';border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto 12px;';
            loadBox.appendChild(loadSpin);
            loadBox.appendChild(document.createTextNode(_ur('lmx.ui.requestingFriends')));
            content.replaceChildren(loadBox);
        }

        /* No answer is not an empty list (#146 LM-FRIENDS-UNKNOWN-EMPTY): false (no list pushed by the
         * server yet) keeps the waiting text, the push (friendListUpdate above) draws the list; no request
         * method or a failure shows the list already received, or Unavailable, never "no friends". */
        var unavailable = function () {
            var body = document.getElementById('lm-friends-content');
            if (!body) return;
            var data = window._friendListData;
            if (data && Array.isArray(data.friends) && data.friends.length) { renderFriendsList(data); return; }
            var box = document.createElement('div');
            box.style.cssText = 'text-align:center;padding:40px;color:' + t['tc2'] + ';';
            box.textContent = _ur('lmx.ui.unavailable');
            body.replaceChildren(box);
        };
        var result = false, failed = true;
        try {
            if (window.application && typeof window.application.requestFriendListUpdate === 'function') {
                result = window.application.requestFriendListUpdate();
                failed = false;
            }
        } catch (e) {
            console.warn('[Friends] Could not request friend list:', e);
        }

        if (failed) { unavailable(); return; }
        if (result === false) return;
        /* The canonical method replays the cached push synchronously. An optional
         * asynchronous compatibility implementation gets one modal-owned timeout. */
        if (!content || !content.querySelector('.spinner')) return;
        var timer = setTimeout(function () {
            if (refreshTimer !== timer) return;
            refreshTimer = null;
            if (activeModal !== modal || document.getElementById('lm-friends-modal') !== modal) return;
            var body = document.getElementById('lm-friends-content');
            if (body && body.querySelector('.spinner')) unavailable();
        }, 5000);
        refreshTimer = timer;
    }

    /** @param {string} realmId */
    function spectateFriend(realmId: string) {
        if (!realmId) return;
        console.log('[Friends] Spectating friend on realm:', realmId);

        var modal = document.getElementById('lm-friends-modal');
        if (modal) modal.remove();

        if (typeof window.joinGame === 'function') {
            try { window.joinGame(realmId); } catch (e) { }
        } else if (window.core && typeof window.core.connect === 'function') {
            try { window.core.connect(realmId); } catch (e) { }
        }

        if (window.toastr) {
            toastr.info('<b>[' + _lmUE('friends') + ']:</b> ' + _lmUE('lmx.ui.joiningFriendServer', [realmId.substring(0, 12)]), '', { lmPrivate: 'server' });
        }
    }

    function showFriendsModal() {
        var loggedIn = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn();
        var token = window.legendmod ? window.legendmod.accessToken : null;

        if ((!token && !loggedIn) || !loggedIn) {
            if (window.toastr) toastr.error('<b>[' + _lmUE('lmx.ui.tagFriendsUpper') + ']:</b> ' + _lmUE('lmx.ui.friendsLogin'));
            return;
        }
        if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isFacebookAccount()) {
            if (window.toastr) toastr.error('<b>[' + _lmUE('lmx.ui.tagFriendsUpper') + ']:</b> ' + _lmUE('lmx.ui.friendsNeedFb'));
            return;
        }
        if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).hasServerConnection()) {
            if (window.toastr) toastr.error('<b>[' + _lmUE('lmx.ui.tagFriendsUpper') + ']:</b> ' + _lmUE('lmx.ui.friendsNoServer'));
            return;
        }

        var t = /** @type {() => Record<string, string>} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['getModalTheme']) as () => Record<string, string>)();
        releaseModal(activeModal);
        var modal = /** @type {(id: string, zIndex?: number) => HTMLDivElement} */ ((/** @type {Record<string, unknown>} */ ((LM.ui) as Record<string, unknown>)['createModalOverlay']) as (id: string, zIndex?: number) => HTMLDivElement)('lm-friends-modal', 1000000);

        var container = document.createElement('div');
        container.className = 'lm-modal-container';
        container.style.cssText = 'background:' + t['pc'] + ';width:420px;';

        var header = document.createElement('div');
        header.className = 'lm-modal-header';
        header.style.cssText = 'background:' + t['pc2'] + ';padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.1);';
        var headerInner = document.createElement('div');
        headerInner.style.cssText = 'width:100%;text-align:center;position:relative;';
        var titleSpan = document.createElement('span');
        titleSpan.style.cssText = 'font-size:17px;font-weight:900;color:' + t['tc'] + ';';
        var titleIcon = document.createElement('i');
        titleIcon.className = 'fa fa-users';
        titleSpan.appendChild(titleIcon);
        titleSpan.appendChild(document.createTextNode(' ' + _ur('friends')));
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', _ur('close'));
        closeBtn.className = 'lm-modal-close';
        closeBtn.style.cssText = 'position:absolute;right:0;top:-4px;color:' + t['tc'] + ';';
        closeBtn.textContent = '\u00D7';
        closeBtn.onclick = function () { modal.remove(); };
        headerInner.appendChild(titleSpan);
        headerInner.appendChild(closeBtn);
        header.appendChild(headerInner);
        container.appendChild(header);

        var summaryDiv = document.createElement('div');
        summaryDiv.id = 'lm-friends-summary';
        summaryDiv.style.cssText = 'padding:8px 20px;text-align:center;font-size:12px;color:' + t['tc2'] + ';font-weight:600;background:rgba(255,255,255,0.03);border-bottom:1px solid rgba(255,255,255,0.06);';
        container.appendChild(summaryDiv);

        var bodyDiv = document.createElement('div');
        bodyDiv.id = 'lm-friends-content';
        bodyDiv.className = 'lm-modal-body';
        bodyDiv.style.cssText = 'padding:12px 16px;min-height:200px;max-height:400px;overflow-y:auto;';
        var initLoad = document.createElement('div');
        initLoad.style.cssText = 'text-align:center;padding:40px;color:' + t['tc2'] + ';';
        var initSpin = document.createElement('div');
        initSpin.className = 'spinner';
        initSpin.style.cssText = 'width:30px;height:30px;border:3px solid rgba(255,255,255,0.1);border-top-color:' + t['mc'] + ';border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto 12px;';
        initLoad.appendChild(initSpin);
        initLoad.appendChild(document.createTextNode(_ur('lmx.ui.requestingFriendsServer')));
        bodyDiv.appendChild(initLoad);
        container.appendChild(bodyDiv);

        var footer = document.createElement('div');
        footer.style.cssText = 'padding:12px 20px;text-align:center;background:' + t['pc2'] + ';border-top:1px solid rgba(255,255,255,0.1);display:flex;gap:8px;justify-content:center;';
        var refreshBtn = document.createElement('button');
        refreshBtn.id = 'lm-friends-refresh-btn';
        refreshBtn.style.cssText = 'background:' + t['b1'] + ';color:' + t['btc'] + ';font-weight:800;padding:8px 20px;border-radius:var(--lm-radius,6px);border:none;cursor:pointer;font-size:12px;';
        /* #200: a Font Awesome 4.7 icon (the bundled set), not an emoji */
        var refreshIcon = document.createElement('i');
        refreshIcon.className = 'fa fa-refresh';
        refreshIcon.setAttribute('aria-hidden', 'true');
        refreshBtn.appendChild(refreshIcon);
        refreshBtn.appendChild(document.createTextNode(' ' + _ur('roomRefresh')));
        refreshBtn.onclick = function () { refreshFriendsList(); };
        var footerCloseBtn = document.createElement('button');
        footerCloseBtn.style.cssText = 'background:rgba(255,255,255,0.08);color:' + t['tc'] + ';font-weight:800;padding:8px 20px;border-radius:var(--lm-radius,6px);border:1px solid rgba(255,255,255,0.15);cursor:pointer;font-size:12px;';
        footerCloseBtn.textContent = _ur('close');
        footerCloseBtn.onclick = function () { modal.remove(); };
        footer.appendChild(refreshBtn);
        footer.appendChild(footerCloseBtn);
        container.appendChild(footer);

        modal.appendChild(container);

        document.body.appendChild(modal);

        activeModal = modal;
        window._friendsModalListener = /** @param {CustomEvent} e */ function (e: CustomEvent) {
            if (activeModal !== modal || document.getElementById('lm-friends-modal') !== modal) return;
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn()) { resetFriends(); return; }
            cancelRefresh();
            renderFriendsList(e.detail);
        };
        document.addEventListener('friendListUpdate', window._friendsModalListener);
        // Observe removal only while this particular dialog is open. A queued
        // old observer cannot release a replacement dialog.
        if (typeof MutationObserver !== 'undefined') {
            var observer = new MutationObserver(function () {
                if (modalObserver !== observer) return;
                if (document.getElementById('lm-friends-modal') !== modal || !modal.isConnected) releaseModal(modal);
            });
            modalObserver = observer;
            observer.observe(document.body, { childList: true });
        }
        refreshFriendsList();
    }

    LM.social.showFriendsModal   = showFriendsModal;
    LM.social.refreshFriendsList = refreshFriendsList;
    LM.social.renderFriendsList  = renderFriendsList;
    LM.social.spectateFriend     = spectateFriend;

    window.showFriendsModal    = showFriendsModal;
    window._refreshFriendsList = refreshFriendsList;
    window._renderFriendsList  = renderFriendsList;
    window._spectacteFriend    = spectateFriend;
})();
