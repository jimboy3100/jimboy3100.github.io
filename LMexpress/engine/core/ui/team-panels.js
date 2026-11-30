// @ts-check
/* team-panels.js — Socket3 team relay, menu panel hide/restore, helper/namechars modals, minimap sectors.
 * Extracted from LMexpress/engine/ogario.v4.js (L91794-L92436).
 */
/** @param {unknown} [srv] */
function Socket3enabler(srv) {
    if (!window.socket3Opened && window.noOgarioSocket) {
        $("#message").keydown(/** @param {KeyboardEvent} event */ function (event) {
            if (event.keyCode === 13) {
                enterChatMessage2();
            }
        });
        window.socket3Opened = true;
    }
    return null;
}

/** @param {unknown} dataObj */
window.encodeLMInvisibleData = function (dataObj) {
    try {
        var str = JSON.stringify(dataObj);
        var header = "\uFEFF\u200B";
        var binStr = "";
        for (var i = 0; i < str.length; i++) {
            binStr += str.charCodeAt(i).toString(2).padStart(8, '0');
        }
        var encoded = header;
        for (var j = 0; j < binStr.length; j++) {
            encoded += (binStr[j] === '1') ? "\u200C" : "\u200B";
        }
        return encoded;
    } catch (e) { return null; }
};

/** @param {unknown} str */
window.decodeLMInvisibleData = function (str) {
    try {
        if (!str || typeof str !== 'string' || !str.startsWith("\uFEFF\u200B")) return null;
        var body = str.substring(2);
        var binStr = "";
        for (var i = 0; i < body.length; i++) {
            if (body[i] === "\u200C") binStr += "1";
            else if (body[i] === "\u200B") binStr += "0";
        }
        var decoded = "";
        for (var k = 0; k < binStr.length; k += 8) {
            var b = binStr.substring(k, k + 8);
            if (b.length === 8) decoded += String.fromCharCode(parseInt(b, 2));
        }
        return JSON.parse(decoded);
    } catch (e) { return null; }
};

/** @param {any} message a socket 3 relay message: its JSON text or the parsed object (server JSON) */
function Socket3handler(message) {
    var Socket3data;
    try {
        if (typeof message === 'object') {
            Socket3data = message;
        } else {
            var parsed = JSON.parse(message);
            Socket3data = parsed.msg || parsed;
        }
    } catch (err) { return; }

    if (Socket3data == null) {
        return;
    } else if (Socket3data.com == "chat") {
        Socket3DisplaychatMsg(Socket3data.chattype, Socket3data.tid, Socket3data.nick, Socket3data.chat);
    } else if (Socket3data.com == "sendPlayerSkinURL") {
        Socket3updateTeamPlayer(Socket3data);
    } else if (Socket3data.com == "pos") {
        Socket3updateTeamPlayerPosition(Socket3data);
    } else if (Socket3data.com == "death") {
        Socket3updateTeamPlayerDeath(Socket3data);
    } else if (Socket3data.com == "info") {
        if (Socket3data.com2 == "spfc" || Socket3data.com2 === "spfc") {
            Socket3updateTeamPlayerSpfc(Socket3data);
        }
    }
}


/** @param {any} Socket3data a socket 3 relay message (server JSON) */
function Socket3updateTeamPlayerSpfc(Socket3data) {
    var h = window.decodeURIComponent(escape(Socket3data.id));
    var message = Socket3data.x;
    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Player ', h, 'uses Special Effect ', message);
    if (h && message) {
        SpecialEffectPlayers[h] = message;
        animateCustomSkin(h, message)
    }
}

/* Teammates' skins as the team list shows them (top5: .skinURL or .skin), by nick, for their
 * cells. The nick entries of customSkinsMap can lose them while the team list still has them:
 * a name skin (flag "bait") took the entry, or the map was flushed. loose: the nick without
 * spaces and symbols, kept only when no two teammates share it. Built once per leaderboard. */
/** @param {unknown} nick */
function lmLooseNick(nick) {
    return String(nick).replace(/[^\p{L}\p{N}]+/gu, '');
}
/**
 * @param {ArrayLike<{ nick?: unknown, skinURL?: string, skin?: string } | null | undefined> | null | undefined} top5
 * @param {((url: string) => string) | null} [check]
 * @param {Record<string, unknown> | null} [blank]
 * @returns {LmTeamSkins}
 */
function lmTeamSkinMap(top5, check, blank) {
    var team = { exact: new Map(), loose: new Map() };
    for (var i = 0; top5 && i < top5.length; i++) {
        var p = top5[i];
        if (!p || typeof p.nick !== 'string' || !p.nick.trim()) continue;
        var u = p.skinURL || p.skin;
        if (typeof u !== 'string' || !u) continue;
        if (check) u = check(u);
        if (!/^https?:\/\/[^/]+\.[^/]+/i.test(u) || (blank && blank[u])) continue;
        if (!team.exact.has(p.nick)) team.exact.set(p.nick, u);
        var k = lmLooseNick(p.nick);
        if (k) team.loose.set(k, team.loose.has(k) && team.loose.get(k) !== u ? '' : u);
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
function lmTeamSkinFor(team, nick, loose, memo) {
    if (!team || !nick) return null;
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
/**
 * @param {Record<string, any> | null | undefined} teamPlayers application.teamPlayers (team player objects: no contract yet)
 * @param {any[] | null | undefined} top5 application.top5 (same objects)
 * @param {number} now
 */
function lmTop5TempTeammates(teamPlayers, top5, now) {
    if (!teamPlayers || !top5) return;
    var keys = Object.getOwnPropertyNames(teamPlayers);
    for (var k = 0; k < keys.length; k++) {
        var p = teamPlayers[keys[k]];
        if (!p || p.lbgpi !== -2 || !(p.mass > 1)) continue;
        if (p.lastUpdatedTime && now - p.lastUpdatedTime > LM_TEMP_TEAMMATE_TIMEOUT) {
            p.mass = 1;
            p.alive = false;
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

/** @param {any} Socket3data a socket 3 relay message (server JSON) */
function Socket3updateTeamPlayer(Socket3data) {
    /** @type {LmSocket3Application} see its type */
    var application = window.application;
    if (!Socket3data) return;
    var rawId = Socket3data.id || Socket3data.nick;
    if (!rawId) return;
    var h;
    try {
        h = window.decodeURIComponent(escape(application.checkPlayerNick(rawId)));
    } catch (e) {
        h = rawId;
    }
    if (!application.teamPlayers[h]) {
        h = application.teamPlayers.length;
        application.teamPlayers[h] = {};
    }
    application.teamPlayers[h].id = Socket3data.id || h;
    application.teamPlayers[h].nick = Socket3data.nick;
    application.teamPlayers[h].skinID = Socket3data.nick;
    application.teamPlayers[h].skinURL = Socket3data.skin || '';
    application.teamPlayers[h].color = Socket3data.color || '#000000';

    application.teamPlayers[h].lbgpi = -2;
    application.teamPlayers[h].x = Socket3data.x;
    application.teamPlayers[h].y = Socket3data.y;
    application.teamPlayers[h].alive = true;
    application.teamPlayers[h].mass = Socket3data.mass || 1;
    application.teamPlayers[h].temp = true;
    application.teamPlayers[h].drawPosition = function () { };
    var tempTime = new Date().getTime();
    application.teamPlayers[h].lastUpdatedTime = tempTime;

    if (Socket3data.skin && Socket3data.nick) {
        application.cacheCustomSkin(Socket3data.nick, Socket3data.color || '#000000', Socket3data.skin);
    }
}

/** @param {any} Socket3data a socket 3 relay message (server JSON) */
function Socket3updateTeamPlayerPosition(Socket3data) {
    /** @type {LmSocket3Application} see its type */
    var application = window.application;
    var h = window.decodeURIComponent(escape(application.checkPlayerNick(Socket3data.id)));
    if (!application.teamPlayers[h]) {
        return;
    }
    if (application.teamPlayers[h].setPosition) {
        application.teamPlayers[h].setPosition(Socket3data.x, Socket3data.y);
    } else {
        application.teamPlayers[h].x = Socket3data.x;
        application.teamPlayers[h].y = Socket3data.y;
    }
    application.teamPlayers[h].mass = Socket3data.mass;
    application.teamPlayers[h].alive = true;
    var tempTime = new Date().getTime();
    application.teamPlayers[h].lastUpdatedTime = tempTime;
}

/** @param {any} Socket3data a socket 3 relay message (server JSON) */
function Socket3updateTeamPlayerDeath(Socket3data) {
    /** @type {LmSocket3Application} see its type */
    var application = window.application;
    //var h = application.checkPlayerNick(Socket3data.id);	
    var h = window.decodeURIComponent(escape(application.checkPlayerNick(Socket3data.id)));
    application.teamPlayers[h].alive = false;
    application.teamPlayers[h].mass = 1;
}



//Socket3.send(JSON.stringify({ com: "death", id: customLMID}));
//Socket3.send(JSON.stringify({ com: "sendPlayerSkinURL", nick: ogarcopythelb.nick, token: application.serverToken, tag: ogarcopythelb.clanTag, skin: ogarcopythelb.skinURL, color: ogarcopythelb.color, id: customLMID, x: application.getPlayerX(), y: application.getPlayerY(), mass: legendmod.playerMass}));
//Socket3.send(JSON.stringify({ com: "pos", id: customLMID, x: application.getPlayerX(), y: application.getPlayerY(), mass: legendmod.playerMass}));

//sending commands
/**
 * @param {number} chattypemsg
 * @param {string} chatreader
 */
function Socket3MessageChat(chattypemsg, chatreader) {
    var temp = {
        com: "chat",
        //id: customLMID,
        //id: application.playerID,
        id: window.unescape(window.encodeURIComponent(application.lastSentNick)),
        nick: ogarcopythelb.nick,
        chat: chatreader,
        chattype: chattypemsg
    };
    //Socket3.send(JSON.stringify({ "toH": "legendmod", "msg": temp}));
    Socket3.send(JSON.stringify({
        "toH": $("#server-token").val() + "3",
        "msg": temp
    }));
    Socket3DisplaychatMsg(chattypemsg, customLMID, ogarcopythelb.nick, chatreader)
    //Socket3DisplaychatMsg(chattypemsg, application.playerID, ogarcopythelb.nick, chatreader)
}

/**
 * @param {number} b chat type
 * @param {LmChatUserId} c sender id
 * @param {string} x nick
 * @param {string} d text
 */
function Socket3DisplaychatMsg(b, c, x, d) {
    /* the time of the line, as the other chat lines show it (HH:MM); timernow()'s value was thrown away */
    var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
    application.displayChatMessage(time, b, c, x + ": " + d);
}

//enterChatMessage();					
function enterChatMessage2() {
    var t = $('#message-box');
    var e = $('#message');
    if (t.is(':visible')) {
        var o = e.val();
        o.length ? (Socket3MessageChat(101, o), legendmod.play && (e.blur(), t.hide())) : (e.blur(), t.hide()), e.val('');
        setTimeout(function () {
            t.hide();
        }, 10);
    } else {
        t.show();
        e.focus();
        e.val('');
    }
}

function repeatSendingSpecialSkins() {
    /* Skip entirely if tab is hidden — no one sees the skin anyway */
    if (document.hidden) return;
    var temp = localStorage.getItem("isActualUsingSpecialEffectsSkin")
    //var temp= temp.split(';')
    /* the nick box is read once per tick (it was read three times). The stored effect stays read
     * here: the shop page (LMexpress/shop/shopscript.js) and other tabs write it, a cached copy
     * would send an old effect. */
    var nick;
    if (temp && temp != "null" && (((nick = $("#nick").val()).includes('?') && $("#clantag").val() === window.clanTagLc) || window.proLicenceUID || temp === "Byzantium" || window.tempAnimatedCoolArray.includes(temp))) {
        if (application.lastSentNick === "") application.lastSentNick = nick
        SpecialEffectPlayers[application.lastSentNick] = temp
        //
        animateCustomSkin(nick, temp)
        //
        window.application.sendSocket3Info("spfc", temp)
    }
}

/* Windows in the place of the menu (Mod Info / Templates, Nick characters) hide the menu panels.
 * Closing them shows again only the panels that were shown: the skins panel turned off in the
 * settings, or the quick menu that the quick bots replace, stayed visible after a close. */
var LM_MENU_PANELS = '#main-menu, #skins-panel, #quick-menu, #exp-bar';
function lmMenuPanelsHide() {
    /* a second window opened over the first keeps the first one's record */
    if (!window._lmMenuPanelsShown) window._lmMenuPanelsShown = $(LM_MENU_PANELS).filter(/** @this {HTMLElement} */ function () { return $(this).css('display') !== 'none'; });
    $(LM_MENU_PANELS).hide();
}
function lmMenuPanelsRestore() {
    var shown = window._lmMenuPanelsShown;
    window._lmMenuPanelsShown = null;
    if (shown) shown.show(); else $(LM_MENU_PANELS).show();
}
function openhelper() {
    if ($('#legendhelper').length) {
        $('#legendhelper').show();
        lmMenuPanelsHide();
        return;
    }
    /* the one feature loader (feature-loaders.js): each address once, a failed one is loaded again on
     * the next click; legendmod.ml may be blocked or slow: then the GitHub mirror */
    var L = window._lmLoader, v = window.OgVer || '';
    if (!L || !L.load) return;
    var load = L.load;
    load('legendHelper', 'https://www.legendmod.ml/LMexpress/utils/legendhelper.js?v=' + v).catch(function () {
        return load('legendHelperMirror', 'https://jimboy3100.github.io/LMexpress/utils/legendhelper.js?v=' + v);
    }).catch(function () {
        if (window.toastr) toastr.error(lmT('game2.helperFailed'));
    });
}

function opennamechars() {
    /* nicknamechars.js adds the #legendchars window and its Back button only hides it:
     * show that window again instead of adding another window and iframe on every click */
    if ($('#legendchars').length) {
        lmMenuPanelsHide();
        $('#legendchars').show();
        return;
    }
    var s = document.createElement("script");
    s.type = "text/javascript";
    s.src = "https://www.legendmod.ml/nicks/nicknamechars.js";
    $("body").append(s);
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
     * Explicit user rotation wins over automatic teammate reconciliation.
     *
     * updatevnr() in the new implementation already contains:
     *
     *      if (window.manualRotationLocked) {
     *          return;
     *      }
     *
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

/** @param {unknown} [fullornot] */
function toggleFullScreen(fullornot) {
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
function launchIntoFullscreen(element) {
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

function appendLMhiFbPs() {
    $("body").on('DOMNodeInserted', ".toast.toast-warning", function () {
        MSGCOMMANDS2 = $(".toast.toast-warning").html();
        if (MSGCOMMANDS2.includes("You are using an old version of OGARio by")) {
            toastr.error(Premadeletter0);
        } else if (MSGCOMMANDS2.includes("Welcome! You are connected to the OGARio")) {
            $(".toast.toast-warning").remove();
        }
    });
    $("body").on('DOMSubtreeModified', "#chat-box", function () {
        var MSGCOMMANDS3 = $(".command-text").text();
        if (MSGCOMMANDS3.includes("You are using an old version of OGARio by")) {
            $(".command-text").text(Premadeletter0);
        } else if (MSGCOMMANDS3.includes("Welcome! You are connected to the OGARio by szymy server. Have a nice mass!")) {
            $(".command-text").text(Premadeletter0);
        }
    });

    $("body").on('DOMNodeInserted', ".toast.toast-success", function () {
        MSGCOMMANDS = $(".toast.toast-success").text();
        MSGNICK = $(".message-nick").last().text().replace(": ", "");
    });
    $("body").on('DOMSubtreeModified', "#chat-box", function () {
        MSGCOMMANDS = $(".message-text").text();
        MSGNICK = $(".message-nick").last().text().replace(": ", "");
    });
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
