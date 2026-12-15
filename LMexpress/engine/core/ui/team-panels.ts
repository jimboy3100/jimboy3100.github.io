// @ts-check
/* team-panels.js — menu panel hide/restore, helper/namechars modals, minimap sectors.
 * Extracted from LMexpress/engine/ogario.v4.js (L91794-L92436).
 */

/* Teammates' skins as the team list shows them (top5: .skinURL or .skin), by nick, for their
 * cells. The nick entries of customSkinsMap can lose them while the team list still has them:
 * a name skin (flag "bait") took the entry, or the map was flushed. loose: the nick without
 * spaces and symbols, kept only when no two teammates share it. Built once per leaderboard. */
/** @param {unknown} nick */
function lmLooseNick(nick: unknown) {
    return String(nick).replace(/[^\p{L}\p{N}]+/gu, '');
}
/**
 * @param {ArrayLike<{ nick?: unknown, skinURL?: string, skin?: string, gameSkin?: string, color?: string | null } | null | undefined> | null | undefined} top5
 * @param {((url: string) => string) | null} [check]
 * @param {Record<string, unknown> | null} [blank]
 * @returns {LmTeamSkins}
 */
function lmTeamSkinMap(top5: ArrayLike<{ nick?: unknown, skinURL?: string, skin?: string, gameSkin?: string, color?: string | null } | null | undefined> | null | undefined, check?: ((url: string) => string) | null, blank?: Record<string, unknown> | null): LmTeamSkins {
    var team: LmTeamSkins = { exact: new Map(), loose: new Map(), gameExact: new Map() };
    for (var i = 0; top5 && i < top5.length; i++) {
        var p = top5[i];
        if (!p || typeof p.nick !== 'string' || !p.nick.trim()) continue;
        var u = p.skinURL || p.skin;
        var raw = u;
        if (typeof u === 'string' && u && check) u = check(u);
        var valid = typeof u === 'string' && /^https?:\/\/[^/]+\.[^/]+/i.test(u) && !(blank && blank[u]);
        /* An explicit cell identity is stronger than a nickname. Only an unambiguous exact
         * relay row with the same game skin ID and colour may supply its deliberate override.
         * updateTeamPlayers publishes its actual URL as .skin; the teamboard may fill .skinURL
         * from a name alias, which is not evidence. A second same-name row is ambiguous. */
        var relayUrl = typeof p.skin === 'string' && p.skin ? (p.skin === raw ? u : check ? check(p.skin) : p.skin) : '';
        var relayValid = typeof relayUrl === 'string' && /^https?:\/\/[^/]+\.[^/]+/i.test(relayUrl) && !(blank && blank[relayUrl]);
        team.gameExact.set(p.nick, !team.gameExact.has(p.nick) && relayValid && relayUrl &&
            typeof p.gameSkin === 'string' && p.gameSkin && typeof p.color === 'string' && p.color ?
            { skinId: p.gameSkin, color: p.color.toLowerCase(), url: relayUrl } : null);
        /* two teammates of one nick with different skins: neither (as the loose map), so a teammate does not
         * get the other's skin by the list's mass order (#146 LM-TEAM-02); a skin they share stays. #255 R40: a row of
         * that nick with no skin (none, or not a loadable one) is a different skin too: the name alone cannot tell
         * which of the two a cell is ('' is kept for it, in either order) */
        var sk = valid && u ? u : '';
        team.exact.set(p.nick, team.exact.has(p.nick) && team.exact.get(p.nick) !== sk ? '' : sk);
        var k = lmLooseNick(p.nick);
        if (k) team.loose.set(k, team.loose.has(k) && team.loose.get(k) !== sk ? '' : sk);
    }
    return team;
}
/* the skin of a teammate's cell from lmTeamSkinMap; memo: nick -> loose nick */
/**
 * @param {LmTeamSkins | null | undefined} team
 * @param {string} nick
 * @param {boolean} [loose]
 * @param {Map<string, string>} [memo]
 * @returns {string | null}
 */
function lmTeamSkinFor(team: LmTeamSkins | null | undefined, nick: string, loose?: boolean, memo?: Map<string, string>, skinId?: string | null, color?: string | null): string | null {
    if (!team || !nick) return null;
    if (skinId) {
        var evidence = !loose && team.gameExact && team.gameExact.get(nick);
        return evidence && evidence.skinId === skinId && evidence.color === color ? evidence.url : null;
    }
    if (!loose) return team.exact.get(nick) || null;
    if (!team.loose.size) return null;
    var k = memo ? memo.get(nick) : undefined;
    if (k === undefined) {
        k = lmLooseNick(nick);
        if (memo) {
            if (memo.size >= 2000) memo.clear();
            memo.set(nick, k);
        }
    }
    return k ? (team.loose.get(k) || null) : null;
}
/* Temporary (socket 3) teammates on the teamboard with skins. They carry no updateTime, so
 * updateTeamPlayers never expires them; one whose last update is over 6 s old has left.
 * The test used to be lastUpdatedTime - now < 6000, true for every past update, so each
 * teammate was marked dead on the first teamboard refresh after its update (it flickered).
 * updateTeamPlayers already lists live teammates as copies, so only a missing one is added
 * (displayTop5 also runs on its own when the row limit changes). */
var LM_TEMP_TEAMMATE_TIMEOUT = 6000;
/* a temporary (socket 3) teammate whose last update is over 6 s old: it has left. updateTeamPlayers
 * expires it whatever the teamboard shows (#146 LM-TEAM-03: only the teamboard with skins did, and it
 * left the row already copied into top5) */
/** @param {LmTeamMate | null | undefined} p @param {number} now */
function lmTempTeammateExpired(p: LmTeamMate | null | undefined, now: number): boolean {
    var t = p ? (p as LmTeamMate & { lastUpdatedTime?: number }).lastUpdatedTime : 0;
    return !!p && p.lbgpi === -2 && !!t && now - t > LM_TEMP_TEAMMATE_TIMEOUT;
}
/**
 * @param {Record<string, LmTeamMate> | LmTeamMate[] | null | undefined} teamPlayers application.teamPlayers (team player objects: no contract yet)
 * @param {LmTop5Row[] | null | undefined} top5 application.top5 (same objects)
 * @param {number} now
 */
function lmTop5TempTeammates(teamPlayers: Record<string, LmTeamMate> | LmTeamMate[] | null | undefined, top5: LmTop5Row[] | null | undefined, now: number) {
    if (!teamPlayers || !top5) return;
    var keys = Object.getOwnPropertyNames(teamPlayers);
    for (var k = 0; k < keys.length; k++) {
        var p = (teamPlayers as unknown as Record<string, LmTeamMate & {lastUpdatedTime?: number}>)[keys[k]];
        if (!p || p.lbgpi !== -2 || !(p.mass > 1)) continue;
        if (lmTempTeammateExpired(p, now)) {
            p.mass = 1;
            p.alive = false;
            /* and its row (updateTeamPlayers lists copies) */
            for (var r = top5.length - 1; r >= 0; r--) {
                if (top5[r] === p || (top5[r] && top5[r].id === p.id)) top5.splice(r, 1);
            }
            continue;
        }
        if (p.alive === false) continue;
        var listed = false;
        for (var j = 0; j < top5.length; j++) {
            if (top5[j] === p || (top5[j] && top5[j].id === p.id)) { listed = true; break; }
        }
        if (!listed) top5.push(p);
    }
}

function repeatSendingSpecialSkins() {
    /* Skip entirely if tab is hidden — no one sees the skin anyway */
    if (document.hidden) return;
    if (application && application._lmSpfxInitialized) {
        var activeEff = application._lmLocalSpfx || '';
        if (!activeEff) return;
        if (typeof application._lmCanUseSpecialEffect === 'function' && !application._lmCanUseSpecialEffect(activeEff)) {
            if (typeof application.setLocalSpecialEffect === 'function') application.setLocalSpecialEffect(null);
            return;
        }
        if (typeof application._lmApplySpfxBindings === 'function') application._lmApplySpfxBindings();
        if (typeof application.syncSpecialEffect === 'function') application.syncSpecialEffect(false);
        return;
    }
    var temp: string | null = null;
    /* a blocked storage throws (it did every 10 s): as nothing stored (inline: ogario.v4.js can load this file before utils/_namespace.js) */
    try { temp = (window.lmStore || window.localStorage).getItem("isActualUsingSpecialEffectsSkin"); } catch (e) { }
    if (application) application._lmSpfxInitialized = true;
    var nick = String($("#nick").val() || (application && application.lastSentNick) || "");
    if (temp && temp != "null") {
        var entitled = typeof application !== 'undefined' && application && typeof application._lmCanUseSpecialEffect === 'function'
            ? application._lmCanUseSpecialEffect(temp)
            : ((nick.includes('℄') && $("#clantag").val() === window.clanTagLc) || window.proLicenceUID ||
                temp === "Byzantium" || temp === "LegendHeroes" || temp === "LegendClan" || temp === "HappyNewYear" ||
                temp === "ThanksGivings" || temp === "ChristmasTree" || temp === "SantaHat" || temp === "Flag4July" ||
                (window.tempAnimatedCoolArray && window.tempAnimatedCoolArray.includes(temp)));
        if (!entitled) return;
        /* application.lastSentNick is the relay's sent-nick cache (sendPlayerData) and is not written here: set to the
         * typed nick without a send, the next sendPlayerNick skipped that nick as already sent (#253 ROOT-A01-08). The
         * effect owner finds the nick itself (ogarcopythelb.nick, then #nick) */
        if (application && typeof application.setLocalSpecialEffect === "function") {
            application.setLocalSpecialEffect(temp);
        } else {
            var targetNick = nick || (application && application.lastSentNick) || "";
            if (targetNick) {
                SpecialEffectPlayers[targetNick] = temp;
                animateCustomSkin(targetNick, temp);
            }
        }
    }
}

/* Windows in the place of the menu (Mod Info / Templates, Nick characters) hide the menu panels.
 * Closing them shows again only the panels that were shown: the skins panel turned off in the
 * settings, or the quick menu that the quick bots replace, stayed visible after a close. */
var LM_MENU_PANELS = '#main-menu, #skins-panel, #quick-menu, #exp-bar';
/* The windows shown in the menu's place (Mod Info, Nick characters, User Scripts, Admin tools). While one
 * of them is still open the panels stay hidden: User Scripts open, Mod Info opened over it and closed
 * brought the panels back beside User Scripts. A window closes itself (hidden or removed) before it
 * calls lmMenuPanelsRestore. */
var LM_MENU_PLACE_WINDOWS = '#legendhelper, #legendchars, #userscripts, #administrationtools';
function lmMenuPanelsHide() {
    /* a second window opened over the first keeps the first one's record */
    if (!window._lmMenuPanelsShown) window._lmMenuPanelsShown = $(LM_MENU_PANELS).filter(/** @this {HTMLElement} */ function (this: HTMLElement) { return $(this).css('display') !== 'none'; });
    $(LM_MENU_PANELS).hide();
}
function lmMenuPanelsRestore() {
    var shown = window._lmMenuPanelsShown;
    if (!shown) return;
    if ($(LM_MENU_PLACE_WINDOWS).filter(/** @this {HTMLElement} */ function (this: HTMLElement) { return $(this).css('display') !== 'none'; }).length) return;
    window._lmMenuPanelsShown = null;
    shown.show();
}
var openhelper = (function () {
    var loading = false;
    return function openhelper() {
        var api = window.LMLegendHelper;
        if (api && typeof api.open === 'function') {
            api.open();
            return;
        }
        if ($('#legendhelper').length) {
            $('#legendhelper').show();
            lmMenuPanelsHide();
            return;
        }
        if (loading) return;
        /* the one feature loader (feature-loaders.js): each address once, a failed one is loaded again on
         * the next click; legendmod.ml may be blocked or slow: then the GitHub mirror */
        var L = window._lmLoader, v = window.OgVer || '';
        if (!L || !L.load) return;
        var load = L.load;
        loading = true;
        load('legendHelper', 'https://www.legendmod.ml/LMexpress/utils/legendhelper.js?v=' + v).catch(function (error: unknown) {
            if (error && typeof error === 'object' && (error as { name?: unknown }).name === 'LmFeatureLoadTimeout') throw error;
            return load('legendHelperMirror', 'https://jimboy3100.github.io/LMexpress/utils/legendhelper.js?v=' + v);
        }).then(function () {
            loading = false;
            var loaded = window.LMLegendHelper;
            if (!loaded || typeof loaded.open !== 'function') throw new Error('LMLegendHelper missing');
            loaded.open();
        }).catch(function () {
            loading = false;
            if (window.toastr) toastr.error(lmT('game2.helperFailed'));
        });
    };
})();

function opennamechars() {
    /* nicknamechars.js adds the #legendchars window; its close button removes it, Back only hides it:
     * show a hidden window again instead of adding another window and iframe on every click */
    if ($('#legendchars').length) {
        lmMenuPanelsHide();
        $('#legendchars').show();
        return;
    }
    /* L.script, not L.load: after a close removed the window the file must run again */
    var L = window._lmLoader;
    if (L && L.script) L.script('https://www.legendmod.ml/nicks/nicknamechars.js?v=' + (window.OgVer || ''), false);
}

/* legendformIframe() removed: it loaded /legendformIframe.js, which does not exist, and its only caller is commented out */

/*
 * ═════════════════════════════════════════════════════════════════════════════
 * MANUAL MINIMAP / WORLD ROTATION
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Manual rotation works in the SAME canonical VNR coordinate system used by:
 *
 *      settechvnr()
 *      _applyAbsoluteVnr()
 *      updatevnr()
 *
 * Canonical orientations:
 *
 *      0 = normal
 *      1 = mirror X
 *      2 = mirror X + Y
 *      3 = mirror Y
 *
 * IMPORTANT:
 *
 * The previous implementation had two independent bugs:
 *
 *  1. It used:
 *
 *         if (!window.manualRotation)
 *
 *     but 0 is a VALID rotation value and JavaScript considers 0 falsy.
 *     Therefore rotation 0 was repeatedly treated as "uninitialised".
 *
 *  2. It initialized manualRotation from bgpi.
 *
 *         manualRotation = legendmod.bgpi
 *
 *     bgpi is NOT the current transformation.
 *
 *     bgpi = raw world quadrant fingerprint
 *     vnr  = current coordinate transformation
 *
 *     settechvnr() expects a VNR, therefore the correct starting value
 *     is legendmod.vnr.
 *
 * Manual rotation also locks automatic teammate-based correction until
 * the next server connection. Otherwise updatevnr() could immediately
 * undo the user's explicit rotation.
 */
function rotateminimapsectors() {

    /*
     * Multibox units and Full Map tiles stay open: every connection keeps
     * its raw coordinates and its own raw -> world transform; Rotate Map
     * is a display flip of the main frame on top of them (spect.js getX /
     * convertX read it, _retranslateAllOnFlip moves what was drawn already,
     * a tile target is world -> raw and does not move). It was refused while
     * any of them was open.
     */

    /*
     * #213 one team frame: while a Legend Mod teammate shares its
     * orientation (a quadrant, opcode 43) the map stays in the team's
     * frame (application.updatevnr); a turn by hand would put our
     * positions, waves and pings into another frame than theirs. By hand
     * it still aligns a team without one (Delta players, an older build).
     * Only a teammate updatevnr counts holds the frame: alive, with mass and
     * heard in the last 3 s; the cached quadrant of a dead or silent one
     * (its entry stays until the age-out) does not refuse the turn (#229 F10).
     */
    var mates = application && application.teamPlayers, mNow = Date.now();
    if (mates) for (var mi = 0; mi < mates.length; mi++) {
        var mate = mates[mi];
        var mq = mate ? Number(mate.lbgpi) : -1;
        var mFresh = !!mate && !!mate.alive && mate.mass > 0 && typeof mate.updateTime === 'number' && mNow - mate.updateTime < 3000;
        if (mFresh && Number.isInteger(mq) && mq >= 0 && mq <= 3) {
            if (window.toastr) {
                /* a press while this toast still shows replaces it, it does not stack a second one
                 * (owner report 2026-12-14); clear() needs the element: without it every toast goes */
                var holder = rotateminimapsectors as typeof rotateminimapsectors & { _lmToast?: LmJQuery };
                var prevToast = holder._lmToast;
                if (prevToast && prevToast.length && typeof toastr.clear === 'function') {
                    try { toastr.clear(prevToast, { force: true }); } catch (e) { }
                }
                holder._lmToast = toastr.info(lmT('game2.rotateTeamFrame'));
            }
            return;
        }
    }


    /*
     * Read the ACTUAL currently selected map transformation.
     *
     * Do not initialise from bgpi.
     *
     * bgpi tells us where the untransformed server coordinates place
     * the player. It is an orientation fingerprint used for comparison
     * between clients.
     *
     * vnr tells us which X/Y mirror operation is currently applied.
     */
    var currentVnr =
        Number(
            window.legendmod &&
            window.legendmod.vnr
        );


    /*
     * Defensive recovery.
     *
     * vnr should always be one of 0,1,2,3 after the new canonical
     * orientation implementation, but never propagate corrupted legacy
     * state into the manual selector.
     */
    if (
        !Number.isFinite(
            currentVnr
        ) ||
        currentVnr < 0 ||
        currentVnr > 3
    ) {
        currentVnr =
            0;
    }

    currentVnr =
        currentVnr | 0;


    /*
     * Initialise manualRotation ONLY when it genuinely does not contain
     * a valid orientation.
     *
     * Explicit numeric validation is required because:
     *
     *     0
     *
     * is a perfectly valid orientation.
     */
    var manualVnr =
        Number(
            window.manualRotation
        );

    if (
        !Number.isFinite(
            manualVnr
        ) ||
        manualVnr < 0 ||
        manualVnr > 3
    ) {
        manualVnr =
            currentVnr;
    } else {
        manualVnr =
            manualVnr | 0;
    }


    /*
     * Preserve the original Legend Mod button direction:
     *
     *      0 -> 3 -> 2 -> 1 -> 0
     *
     * This changes only the selected transformation. The actual coordinate
     * conversion remains centralized inside settechvnr() /
     * _applyAbsoluteVnr().
     */
    manualVnr--;

    if (
        manualVnr < 0
    ) {
        manualVnr =
            3;
    }

    window.manualRotation =
        manualVnr;


    /*
     * Explicit user rotation wins over automatic teammate reconciliation:
     * updatevnr() reads window.manualRotationLocked as a locked frame
     * (its `locked`), until the next server connection.
     * The old button never actually SET that state, making the check useless.
     */
    window.manualRotationLocked =
        true;


    /*
     * Keep the legacy "rotation established" state coherent as well.
     *
     * Automatic setvnr() sets these values when it chooses an orientation,
     * therefore a manual selection should represent the same established
     * state.
     */
    if (
        window.legendmod
    ) {
        window.legendmod.setrot =
            1;

        window.legendmod.rotcnt =
            0;
    }
    /* #213 our frame, set by hand: teammates who join align to it; it gives way to nobody */
    if (application && typeof application._lmOriState === 'function') {
        var ori = application._lmOriState();
        ori.why = 'manual';
        ori.joined = false;
    }


    console.log(
        "\x1b[32m%s\x1b[34m%s\x1b[0m",
        consoleMsgLM,
        " Map manually rotated. VNR:",
        window.manualRotation
    );


    /*
     * settechvnr() now accepts an ABSOLUTE VNR and routes through
     * _applyAbsoluteVnr().
     *
     * Do not manipulate:
     *
     *      vector[]
     *      teamPlayers[].x/y
     *      mapOffset
     *      minimapCell coordinates
     *
     * here.
     */
    if (
        application &&
        typeof application.settechvnr ===
            "function"
    ) {
        application.settechvnr(
            window.manualRotation
        );
    }
}

/** @param {unknown} [_fullornot] */
function toggleFullScreen(_fullornot?: unknown) {
    /* Use the real fullscreen state: a private flag went out of sync when
     * the user left fullscreen with Esc/F11, so the next click did nothing. */
    var isFull = !!(document.fullscreenElement || document.webkitFullscreenElement ||
        document.mozFullScreenElement || document.msFullscreenElement);
    if (!isFull) {
        launchIntoFullscreen(document.documentElement);
        window.fullornot = true
    } else {
        exitFullscreen();
        window.fullornot = false
    }
}

/** @param {LmFullscreenElement} element */
function launchIntoFullscreen(element: LmFullscreenElement) {
    if (element.requestFullscreen) {
        var req = element.requestFullscreen();
        if (req && typeof req.catch === 'function') req.catch(function () { });
    } else if (element.mozRequestFullScreen) {
        element.mozRequestFullScreen();
    } else if (element.webkitRequestFullscreen) {
        element.webkitRequestFullscreen();
    } else if (element.msRequestFullscreen) {
        element.msRequestFullscreen();
    }
}

function exitFullscreen() {
    if (document.exitFullscreen) {
        var ex = document.exitFullscreen();
        if (ex && typeof ex.catch === 'function') ex.catch(function () { });
    } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen();
    } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
    }
}

function preEmbPassword() {
    if (!window.preEmbPass) {
        window.preEmbPass = true
        embPassword()
    }
}

function embPassword() {
    if (clanpass != null && clanpass != "") {
        $("#clantag").val(clanpass);
        $('#clantag').css('background-color', '#ff6347');
    }
}

/* The OGARio server's own notices: "old version" becomes Legend Mod's notice, its welcome toast
 * goes. A MutationObserver on the added nodes (DOMNodeInserted / DOMSubtreeModified are no longer
 * fired since Chrome 127): only the toast or command line that holds the text changes, not every
 * command line. MSGCOMMANDS / MSGNICK of the chat lines are set by chat-embeds.js (initEmbedObserver). */
function appendLMhiFbPs() {
    /* the observer is kept on the function: a second call adds no second one */
    var self = /** @type {{ _obs?: MutationObserver }} the public function, typed () => void */ ((/** @type {unknown} */ (((appendLMhiFbPs)) as unknown)) as { _obs?: MutationObserver });
    if (self._obs || typeof MutationObserver !== 'function') return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', appendLMhiFbPs); return; }
    var OLD = 'You are using an old version of OGARio by';
    /** @param {Element} el @param {string} sel @returns {Element[]} el itself and its descendants that match */
    var within = function (el: Element, sel: string): Element[] {
        var r = Array.prototype.slice.call(el.querySelectorAll(sel));
        if (el.matches(sel)) r.unshift(el);
        return r;
    };
    /** @param {Element} el */
    var seen = function (el: Element) {
        within(el, '.toast.toast-warning').forEach(function (t) {
            MSGCOMMANDS2 = t.innerHTML;
            if (MSGCOMMANDS2.includes(OLD)) {
                if (window.toastr) toastr.error(Premadeletter0);
            } else if (MSGCOMMANDS2.includes('Welcome! You are connected to the OGARio')) {
                t.remove();
            }
        });
        within(el, '.command-text').forEach(function (c) {
            var text = c.textContent || '';
            if (text.includes(OLD) || text.includes('Welcome! You are connected to the OGARio by szymy server. Have a nice mass!')) c.textContent = Premadeletter0;
        });
    };
    var obs = self._obs = new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
            for (var n = list[i].addedNodes, k = 0; k < n.length; k++) if (n[k].nodeType === 1) seen(/** @type {Element} */ ((n[k]) as Element));
        }
    });
    /* only the chat box and the toast container (it watched the whole page): both are children of
     * the body, made later (app-menu) or again (toastr removes an empty container and makes a new
     * one with its toast already in it); the body's own children say when */
    /** @type {Element | null} */
    var box: Element | null = null;
    /** @type {Element | null} */
    var tc: Element | null = null;
    /** @param {boolean} added made after the start: what it holds is new as well */
    var attach = function (added: boolean) {
        var b = document.getElementById('chat-box'), t = document.getElementById('toast-container');
        if (b && b !== box) { box = b; obs.observe(b, { childList: true, subtree: true }); if (added) seen(b); }
        if (t && t !== tc) { tc = t; obs.observe(t, { childList: true, subtree: true }); if (added) seen(t); }
    };
    attach(false);
    new MutationObserver(function () { attach(true); }).observe(document.body, { childList: true });
}
window.appendLMhiFbPs = appendLMhiFbPs;
appendLMhiFbPs();

/* ═══════════════════════════════════════════════════════════════════════════════
 * §11b  SERVER BROWSER
 *       A dropdown under the server token box (#server-info) that lists the
 *       agar.io arenas of the selected region and mode with their player counts.
 *       The server you are on is always first; picking another one joins it.
 *
 *       Finding servers: findServer is asked a few times for the selected region
 *       and mode (the bouncer hands out another arena now and then), the same
 *       request master sends once when it connects.
 *       Counting players: the server you are on is counted from its opcode 69
 *       list (LM.ghostCells), plus you while you play FFA. Every other server
 *       gets a short spectator connection ("probe") that waits for the same list
 *       and closes. Probes use the WebSocket of an about:blank iframe, so the
 *       WebSocket wrappers on this page never see them, and they only run while
 *       nobody (main player or multibox unit) is playing and the tab is visible.
 *
 *       Each region + mode (FFA, Battle Royale, Teams, Experimental) keeps its own
 *       list. Party arenas belong to one party each, so Party mode only shows the
 *       current server and never scans: findServer(":party") makes a new party.
 *       Private servers and the legendmod.ml website get no list (the row hides).
 * ═══════════════════════════════════════════════════════════════════════════════ */
window._lmCore_team_panels = true;
