// Native autoplay contracts; these type declarations emit no JavaScript.
type LmApParseValue = string | number | undefined;
interface LmApOwnCandidate { mass?: number; x?: number; y?: number; }
interface LmApNamedMarks extends Array<unknown> { [name: string]: unknown; }
//v7.4
/* Nicks and colours come from other players: escape before .html() with _lmG1e (stats/history-badges.js:
 * LM.utils.escapeHtml, modules/utils/html-escape.js). */

window.autoteammatenicks = [];
window.targetFood = null;
/* Autoplay forces no display setting (#129 AP-07: it reads the server's record of each cell, _apX ..
 * _apNick); the ?autoplayplayer= launch settings (auto-join.js) are a session override that
 * lmSetAutoPlay (lib-guard.js) clears when it stops: never saved (STATE-10). */
/* Where autoplay measures from: P1's own centre (autoplay drives the main player), filled at the
 * start of each calcTarget (lmPlayerPoint). Not LM.playerX/Y: that is the camera, which with
 * "View on middle of the players" sits between the players. */
var _apMe = { x: 0, y: 0, mass: 0 };
var _apOn = false;
Object.defineProperty(window, 'autoPlay', {
    configurable: true,
    get: function () { return _apOn; },
    /* #129 AP-19: switching autoplay on or off starts it clean (_apReset) */
    set: function (v: unknown) { var on = !!v; if (on !== _apOn) _apReset(); _apOn = on; }
});
/* Cooldown timestamps — replace boolean+setTimeout pattern.
 * A flag is 'ready' when performance.now() >= the timestamp. */
window._cooldownSplitUntil = 0;
window._cooldownVirusUntil = 0;
window._cooldownBiggerUntil = 0;
window._cooldownSmallerUntil = 0;
window.bestDist = 10000;
/* #129 AP-01 / AP-13: one decision per world update. The cells loop only collects what it sees (the
 * dangers, the viruses, the virus we touch, the teammate to feed, the smaller cell to chase); the
 * sandwich case of the dangers and the virus shot are judged after it, on everything collected, and
 * then ONE aim goes out with only the action that belongs to it (_apCommit): whatever order the cells
 * come in, an escape never carries the split or eject meant for another point. Priority, safety
 * first (the v7.4 virus shot at a top-5 danger kept): the virus shot (not while a virus touches us)
 * > escape from the closest danger (with its corner split) > away from the virus we touch > feed a
 * teammate > chase or split-eat a smaller cell > the nearest food. The points (world coordinates):
 * _apEsc escape, _apAim the one that goes out. */
/* #129 AP-02 / AP-03 / AP-11: the cells of the main connection's list autoplay reads. Never its own
 * (P1's playerCells, _apOwn: by the cell, not by the nick: an enemy named like you is an enemy, and
 * with an empty nick every unnamed cell and virus was skipped), never a cell of another of your players
 * (the one ownership read, lmMbOwnUnitCell, mb-ghosts.js: a valid unit of its generation and ids, its
 * twin or drawn proxy), never a copy from another connection (multibox units, Full Map tiles:
 * spectator > 0; they repeat what the main socket sees, or sit where an unverified transform puts
 * them), never a removed cell or one without a finite place and size. */
var _apOwn: Set<LmCell> = new Set();
/** @param {LmCell | null | undefined} c @returns {c is LmCell} */
function _apSeen(c: LmCell | null | undefined): c is LmCell {
    if (!c || c.removed || _apOwn.has(c)) return false;
    if (typeof c.spectator === 'number' && c.spectator > 0) return false;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !(c.size > 0)) return false;
    return !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(c, c.id));
}
var _apEsc: LmApTarget = {};
var _apAim: LmApTarget = {};
/** @param {LmApTarget} t @returns {LmApTarget} */
function _apClear(t: LmApTarget): LmApTarget {
    t.x = NaN;
    t.y = NaN;
    return t;
}


/* #129 AP-07: what autoplay decides on is the server's latest record of a cell (targetX / targetY /
 * targetSize / targetNick, written by the world update before calcTarget runs), never what the
 * renderer drew: cell.x / y / size move only when a frame is drawn (a background tab, a slow device),
 * cell.mass is the label's number (0 until drawn, a virus's shots left under Canvas2D with "virus
 * mass as shots" but its mass under PixiJS) and cell.nick the drawn name (empty while names are
 * hidden). Mass: radius² / 100, as the server's. */
/** @param {LmCell} c @returns {number} */
function _apX(c: LmCell): number { return Number.isFinite(c.targetX) ? c.targetX : c.x; }
/** @param {LmCell} c @returns {number} */
function _apY(c: LmCell): number { return Number.isFinite(c.targetY) ? c.targetY : c.y; }
/** @param {LmCell} c @returns {number} the radius */
function _apR(c: LmCell): number { return Number.isFinite(c.targetSize) && c.targetSize > 0 ? c.targetSize : c.size > 0 ? c.size : 0; }
/** @param {LmCell} c @returns {number} */
function _apMass(c: LmCell): number { var r = _apR(c); return r * r / 100; }
/** @param {LmCell} c @returns {string} */
function _apNick(c: LmCell): string { return typeof c.targetNick === 'string' ? c.targetNick : String(c.nick || ''); }
/* #129 AP-17: the most cells a player can have (a virus cannot pop a player that has them all): the
 * agar.io client configuration's maxPlayerCells on agar.io (getAgarGameplayCapabilities, a local
 * prediction, config-values.js), else 16 as before */
function _apMaxCells(): number {
    var LM = window.legendmod;
    var cap = LM.serverType === 'agario' && typeof window.getAgarGameplayCapabilities === 'function' ? window.getAgarGameplayCapabilities(undefined) : null;
    var m = cap ? cap.maxPlayerCells : null;
    return typeof m === 'number' && Number.isSafeInteger(m) && m > 0 ? m : 16;
}


/* #129 AP-19: autoplay's own state belongs to one life on one connection: its cooldowns (split,
 * eject, the 1 s HUD notes), the teammates it fed and its HUD note start over at a new life, a
 * reconnect or server change (_connectSeq, _lmLife) and when autoplay is switched on or off. Only
 * autoplay's state: the other players (multibox) and the merge timer keep theirs. */
var _apGen: number | undefined = -1, _apLife: number | undefined = -1;
function _apReset(): void {
    window._cooldownSplitUntil = 0;
    window._cooldownVirusUntil = 0;
    window._cooldownBiggerUntil = 0;
    window._cooldownSmallerUntil = 0;
    window._lmTeamFeedUntil = 0;
    window.autoteammatenicks = [];
    _apHudKey = '';
    _apHudHtml = '';
    _apHudAt = -Infinity;
}
/* #129 AP-18: the pause HUD note (#pause-hud) is written only when it changes: a new kind of note at
 * once, a new text of the same kind at most every 200 ms (the teammate note, the corner, the
 * sandwich and the shooting notes were written on every world update). The text is lmT's with the
 * names escaped (_lmG1e) as before.
 * @param {string} key the kind of note @param {string} html */
var _apHudKey = '', _apHudHtml = '', _apHudAt = -Infinity;
function _apHud(key: string, html: string): void {
    var now = performance.now();
    if (html === _apHudHtml || (key === _apHudKey && now - _apHudAt < 200)) return;
    _apHudKey = key;
    _apHudHtml = html;
    _apHudAt = now;
    $('#pause-hud').html(html);
}


function calcTarget(): void {
    //legendmod.zoomValue=0.3;
    var LM = window.legendmod;
    if (LM._connectSeq !== _apGen || LM._lmLife !== _apLife) {
        _apGen = LM._connectSeq;
        _apLife = LM._lmLife;
        _apReset();
    }
    let target: LmCell | undefined;
    let bestDist = 10000;
    let bestDist2 = 10000;
    let PlayerCell: LmCell;
    /* what the cells loop found (#129 AP-01): the closest danger, the closest virus we touch, the
     * closest teammate to feed (and whether it may be fed now), the closest smaller cell to chase
     * (and whether to split on it) */
    let danger: LmCell | null = null;
    let virusTouch: LmCell | null = null, virusTouchDist = Infinity;
    let mate: LmCell | null = null, mateDist = Infinity, mateFeed = false;
    let prey: LmCell | null = null, preyDist = Infinity, preySplit = false;
    window.DistanceX = [];
    window.DistanceY = [];
    window.DistanceName = []; //names of all cells
    window.DistanceId = [];
    window.DangerDistanceX = [];
    window.DangerDistanceY = [];
    window.DangerDistanceName = []; //names of all cells that can harm
    window.VirusDistanceX = [];
    window.VirusDistanceY = [];

    window.FlagDangerCells = [];
    window.FlagVirusCells = [];

    window.BadCellsDistanceX = [];
    window.BadCellsDistanceY = [];
    window.BadCellsDistanceName = []; //top 5 leaderboard names
    /* your biggest cell (its server place and mass; with no cell { mass: 0 }: x / y undefined, every
     * comparison false) and the sum of your cells' radii (was LM.playerSize, the drawn sizes) */
    let biggercell: LmApOwnCandidate = { mass: 0 };
    let ownSize = 0, ownN = 0, ownX = 0, ownY = 0;
    window.SandwichCellCase = null;

    _apOwn.clear();
    for (var i = 0; i < LM.playerCells.length; i++) {
        var oc = LM.playerCells[i];
        if (!oc || oc.removed) continue;
        _apOwn.add(oc);
        var om = _apMass(oc);
        ownSize += _apR(oc);
        ownN++; ownX += _apX(oc); ownY += _apY(oc);
        if (om > biggercell.mass!) {
            biggercell = { mass: om, x: _apX(oc), y: _apY(oc) };
        }
    }
    /* where autoplay measures from: P1's own centre (the mean of its cells' server places, as the
     * drawn LM.viewXTrue), not the camera; with no cell of its own lmPlayerPoint as before */
    if (ownN && Number.isFinite(ownX) && Number.isFinite(ownY)) { _apMe.x = ownX / ownN; _apMe.y = ownY / ownN; }
    else if (!(typeof lmPlayerPoint === 'function' && lmPlayerPoint(true, false, _apMe))) { _apMe.x = LM.playerX; _apMe.y = LM.playerY; }
    var maxCells = _apMaxCells();

    Object.keys(LM.food).forEach(node => { //function to define and eat food
        var f = LM.food[node as `${number}`];
        /* #129 AP-11: the main connection's live food only (as _apSeen) */
        if (f && f.isFood && !f.removed && !(typeof f.spectator === 'number' && f.spectator > 0) && Number.isFinite(_apX(f)) && Number.isFinite(_apY(f))) {
            let distance = calcDist(_apX(f), _apY(f));
            if (distance < bestDist) {
                //acting
                target = f;
                bestDist = distance;
            }
        } //
    });
    var distcounterflag = 0;
    var now = performance.now();
    Object.keys(LM.cells).forEach(node => { //function to define and act to cells
        distcounterflag++
        var seen = LM.cells[node as `${number}`];
        if (!_apSeen(seen)) return;
        PlayerCell = seen;
        var cx = _apX(PlayerCell), cy = _apY(PlayerCell), cr = _apR(PlayerCell), cm = _apMass(PlayerCell), nick = _apNick(PlayerCell);
        let distancePlayerCell = calcDist(cx, cy);
        /* #129 AP-03: flagged as someone's own but not confirmed by the ownership read (_apSeen): it
         * may still be a danger, never a prey or a teammate to feed */
        var sure = !(PlayerCell.isPlayerCell || PlayerCell.isPlayerCellMulti || PlayerCell._lmOwnProxy);
        //remember cells
        window.DistanceX[PlayerCell.id] = cx - _apMe.x;
        window.DistanceY[PlayerCell.id] = cy - _apMe.y;
        window.DistanceName[PlayerCell.id] = nick;
        window.DistanceId[distcounterflag] = PlayerCell.id; //not used
        if (PlayerCell.isVirus) {
            window.FlagVirusCells.push(PlayerCell.id);
        }
        /* a virus pops a cell 1.25 times its mass (125 for a new 100-mass virus, the threshold the
         * shots label gave); at the most cells a player can have it pops nothing */
        if (distancePlayerCell < ownSize + cr && biggercell.mass! > 1.25 * cm && PlayerCell.isVirus && LM.playerCells.length !== maxCells) { //avoid viruses
            if (distancePlayerCell < virusTouchDist || (distancePlayerCell === virusTouchDist && virusTouch && PlayerCell.id < virusTouch.id)) {
                virusTouch = PlayerCell;
                virusTouchDist = distancePlayerCell;
            }
        } else if (distancePlayerCell < cr + ownSize + 760 && sure && window.teammatenicks.includes(nick) && application.lastSentClanTag != "") { //feed teammates on tag
            if (distancePlayerCell < mateDist || (distancePlayerCell === mateDist && mate && PlayerCell.id < mate.id)) {
                mate = PlayerCell;
                mateDist = distancePlayerCell;
                /* it ejected on every update packet until the bot was tiny: keep at least
                 * 200 mass and feed at most every 100 ms */
                mateFeed = cm > 0 && nick != "" && biggercell.mass! > 200 && now >= (window._lmTeamFeedUntil || 0);
            }
        }
        //window.legendmod.cells[0].isPlayerCell is our cell
        else if (_apThreat(PlayerCell, cx, cy, cr, cm, distancePlayerCell, ownSize, biggercell.mass!)) { //avoid danger cells
            window.DangerDistanceX[PlayerCell.id] = window.DistanceX[PlayerCell.id];
            window.DangerDistanceY[PlayerCell.id] = window.DistanceY[PlayerCell.id];
            window.DangerDistanceName[PlayerCell.id] = window.DistanceName[PlayerCell.id];
            window.FlagDangerCells.push(PlayerCell.id);
            /* the closest one (its edge): the escape is planned from it after the loop */
            if (distancePlayerCell - cr < bestDist2 || (distancePlayerCell - cr === bestDist2 && danger && PlayerCell.id < danger.id)) {
                bestDist2 = distancePlayerCell - cr;
                danger = PlayerCell;
            }
        } else if (distancePlayerCell < cr + ownSize + 320 && cm * 1.4 < biggercell.mass! && biggercell.mass! > 130 && !PlayerCell.isVirus && sure) { //acting when you have the upper hand (never a virus: following one popped the bot)
            var split = cm > 0 && nick != "" && cm * 3 < biggercell.mass! && LM.playerCells.length == 1 && !(cm * 10 < biggercell.mass! && biggercell.mass! > 260); //split only when you have 1 cell
            if (split || (cm * 1.4 < biggercell.mass! && !(cm * 10 < biggercell.mass!))) { //split-eat or follow cell
                if (distancePlayerCell < preyDist || (distancePlayerCell === preyDist && prey && PlayerCell.id < prey.id)) {
                    prey = PlayerCell;
                    preyDist = distancePlayerCell;
                    preySplit = split;
                }
            }
        }
    });
    /* #129 AP-13: evaluated once, on everything the loop collected */
    for (var i = 0; i < FlagVirusCells.length; i++) {
        window.VirusDistanceX[FlagVirusCells[i]] = window.DistanceX[FlagVirusCells[i]];
        window.VirusDistanceY[FlagVirusCells[i]] = window.DistanceY[FlagVirusCells[i]];
    }
    DefineSandwichCellCase(); //announce Sandwich Case when players are on opposite axes
    let shot = false;
    //define if top 5 who are not teammates and on tag are behind the virus, announce, act
    /* leaderboard can have fewer than 5 entries (party/private servers): [n].nick threw and stopped the AI */
    if (window.FlagDangerCells.length && legendmod.leaderboard.slice(0, 5).some(/** @param {{ nick: string } | undefined} entry */ function (entry: { nick: string } | undefined) { return entry && window.DangerDistanceName.includes(entry.nick); }) &&
        ownSize > 140) {
        for (var i = 0; i < window.FlagDangerCells.length; i++) {
            for (var j = 0; j < legendmod.leaderboard.length && j < 5; j++) {
                if (legendmod.leaderboard[j] && window.DangerDistanceName[window.FlagDangerCells[i]] == legendmod.leaderboard[j].nick) {
                    window.BadCellsDistanceX[window.FlagDangerCells[i]] = window.DangerDistanceX[window.FlagDangerCells[i]];
                    window.BadCellsDistanceY[window.FlagDangerCells[i]] = window.DangerDistanceY[window.FlagDangerCells[i]];
                    window.BadCellsDistanceName[window.FlagDangerCells[i]] = window.DangerDistanceName[window.FlagDangerCells[i]];
                }
            }
        }
        /* not toward a virus while one touches us: that pops the bot */
        shot = !virusTouch && DefineVirusshootCaseAndShoot(_apClear(_apAim)) === true;
    }
    /* #129 AP-01: one aim and only its own action */
    if (shot) {
        /* #129 AP-05: the same eject rules as the teammate feed: at least 200 mass kept, at most
         * one eject every 100 ms (it ejected on every world update: 3 in 80 ms); the aim goes on */
        _apCommit(_apAim, biggercell.mass! > 200 && now >= (window._lmTeamFeedUntil || 0) ? 21 : 0, 0);
    } else if (danger) {
        PlayerCell = danger;
        if (now >= window._cooldownBiggerUntil) {
            window._cooldownBiggerUntil = now + 1000;
            _apHud('close', lmT('game2.apClose', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
        }
        _apClear(_apEsc);
        if (window.SandwichCellCase != null) {
            handleSandwichCellCase(_apEsc);
            window.SandwichCellCase = null;
        } else {
            GeneralAvoiding(_apEsc, PlayerCell); //avoid dangerous cells by going back
        }
        /* avoid being cornered on wall: its split goes with this escape only */
        _apCommit(_apEsc, avoidCorners(biggercell, _apEsc, { x: _apX(PlayerCell), y: _apY(PlayerCell) }, false) ? 17 : 0, 8000);
    } else if (virusTouch) {
        PlayerCell = virusTouch;
        if (now >= window._cooldownVirusUntil) {
            window._cooldownVirusUntil = now + 1000;
            _apHud('virus', lmT('game2.apVirusClose', { c: _lmG1e(PlayerCell.color), x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
        }
        _apCommit(GeneralAvoiding(_apClear(_apAim), PlayerCell), 0, 0);
    } else if (mate) {
        PlayerCell = mate;
        (window.autoteammatenicks as LmApNamedMarks)[String(PlayerCell.name)] = true;
        _apHud('mate', lmT('game2.apTeammate', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
        _apAim.x = _apX(PlayerCell);
        _apAim.y = _apY(PlayerCell);
        _apCommit(_apAim, mateFeed ? 21 : 0, 0);
    } else if (prey) {
        PlayerCell = prey;
        if (now >= window._cooldownSmallerUntil) {
            window._cooldownSmallerUntil = now + 1000;
            _apHud(preySplit ? 'split' : 'follow', lmT(preySplit ? 'game2.apSplitEat' : 'game2.apFollow', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
        }
        _apAim.x = _apX(PlayerCell);
        _apAim.y = _apY(PlayerCell);
        _apCommit(_apAim, preySplit && now >= window._cooldownSplitUntil ? 17 : 0, 2000);
    } else if (target != undefined) {
        _apAim.x = _apX(target);
        _apAim.y = _apY(target);
        _apCommit(_apAim, 0, 0);
    }
}

/* #129 AP-08: a cell is a danger when it can eat your biggest cell (2.5 times its mass within a split
 * of 760, 1.25 times when it touches: as before, measured from your centre) OR any smaller piece of
 * yours, measured from that piece: one 1000 and one 100 mass cell made a 300 mass enemy prey, while it
 * could eat the 100.
 * @param {LmCell} c @param {number} cx @param {number} cy @param {number} cr @param {number} cm
 * @param {number} dist from your centre @param {number} ownSize @param {number} bigMass
 * @returns {boolean} */
function _apThreat(c: LmCell, cx: number, cy: number, cr: number, cm: number, dist: number, ownSize: number, bigMass: number): boolean {
    if ((dist < cr + ownSize + 760 && cm > bigMass * 2.5) || (dist < cr + ownSize + 95 && cm > bigMass * 1.25)) return true;
    var own = window.legendmod.playerCells;
    for (var i = 0; i < own.length; i++) {
        var o = own[i];
        if (!o || o.removed || o === c) continue;
        var om = _apMass(o), or = _apR(o);
        if (!(cm > om * 1.25)) continue;
        var dx = cx - _apX(o), dy = cy - _apY(o), d2 = dx * dx + dy * dy;
        var far = cr + or + 760, near = cr + or + 95;
        if ((d2 < far * far && cm > om * 2.5) || d2 < near * near) return true;
    }
    return false;
}

/* #129 AP-04 / AP-10: the one way a decision goes out. The aim first, through the transport
 * (sendPosition; the autoplay branch, Rotate Map applied there). sendPosition returns nothing when an
 * aim went out, so its commit record says it: _lmLastCursorAt is stamped only when the aim was sent
 * (as the role timing of world-init.js reads it), and _lmLastCursorX / Y must be this aim (a dance,
 * a straight line or a held aim sends another point). Only then, on the same connection and life,
 * the action: 17 split (cooldown splitMs) or 21 eject (the teammate feed cooldown of 100 ms). A
 * refused aim or action consumes no cooldown and nothing is queued or retried; none while your own
 * feed runs.
 * @param {LmApTarget} aim @param {0 | 17 | 21} action @param {number} splitMs */
function _apCommit(aim: LmApTarget, action: 0 | 17 | 21, splitMs: number): void {
    var LM = window.legendmod;
    var x = Number(aim.x), y = Number(aim.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    var at = LM._lmLastCursorAt, gen = LM._connectSeq, life = LM._lmLife;
    LM.sendPosition(undefined, aim);
    /* your own input first (#129): while your held or permanent feed runs (application.macroFeedActive,
     * feedIntervalPerm) or a split macro (double, triple, 16 split: _lmSplitBusyUntil, _lmSplitRun)
     * autoplay adds no split or eject of its own; the aim goes on. A crazy double split holds the aim
     * itself (sendPosition), so nothing follows it either. */
    if (!action || application.macroFeedActive || application.feedIntervalPerm || (application._lmSplitBusyUntil || 0) > performance.now()) return;
    var v = LM.vector && LM.vector[LM.vnr];
    var cx = v && v[0] ? LM.translateX(x) : x, cy = v && v[1] ? LM.translateY(y) : y;
    if (LM._lmLastCursorAt === at || LM._lmLastCursorX !== cx || LM._lmLastCursorY !== cy ||
        LM._connectSeq !== gen || LM._lmLife !== life || !LM.play) return;
    if (!_apSendAction(LM, action)) return;
    var now = performance.now();
    if (action === 17) window._cooldownSplitUntil = now + splitMs;
    else window._lmTeamFeedUntil = now + 100;
}

/* #129 AP-10: the split / eject of the server's protocol. Senpa has its own split (22 + unit + count)
 * and eject (23 + unit + macro flag): sendSplit / sendEject (ws-actions.js) build them; their own
 * sendPosition() sends nothing during autoplay (no point given), so the aim above stays. Elsewhere
 * sendAction, which reports whether the action went out (and tells the merge timer of a split).
 * @param {LmConnection} LM @param {17 | 21} action @returns {boolean} */
function _apSendAction(LM: LmConnection, action: 17 | 21): boolean {
    if (LM.serverType === 'senpa') {
        if (!LM._senpaCanSend()) return false;
        if (action === 17) LM.sendSplit();
        else LM.sendEject();
        return true;
    }
    return LM.sendAction(action) === true;
}


/**
 * @param {LmApTarget} target2
 * @param {LmCell} PlayerCell
 */
function GeneralAvoiding(target2: LmApTarget, PlayerCell: LmCell): LmApTarget {
    if (window.DistanceX[PlayerCell.id] > 0) {
        target2.x = legendmod.mapMinX;
    } else {
        target2.x = legendmod.mapMaxX;
    }
    if (window.DistanceY[PlayerCell.id] > 0) {
        target2.y = legendmod.mapMinY;
    } else {
        target2.y = legendmod.mapMaxY;
    }
    return target2;
}
//function DefineVirusshootCase(){}

/**
 * @param {LmApTarget} target2
 * @param {boolean} [_doFeed] unused
 * @param {boolean} [_VirusCellDontDoTheRest] unused
 * @returns {true | void} true: a shot is set in target2
 */
function DefineVirusshootCaseAndShoot(target2: LmApTarget, _doFeed?: boolean, _VirusCellDontDoTheRest?: boolean): true | void {
    if (window.FlagVirusCells.length > 0 && window.BadCellsDistanceName.length > 0) {
        for (var i = 0; i < window.FlagVirusCells.length; i++) {
            for (var j = 0; j < window.FlagDangerCells.length; j++) {
                var vx = window.VirusDistanceX[window.FlagVirusCells[i]], vy = window.VirusDistanceY[window.FlagVirusCells[i]];
                var bx = window.BadCellsDistanceX[window.FlagDangerCells[j]], by = window.BadCellsDistanceY[window.FlagDangerCells[j]];
                if (Math.abs(vx) < 700 && Math.abs(vx) > 20 && Math.abs(bx) < 760) {
                    if (application.lastSentClanTag != "" || !window.teammatenicks.includes(window.BadCellsDistanceName[window.FlagDangerCells[j]])) {
                        /* #129 AP-06: the virus between us and the top player, on the same side (same
                         * quadrant around us): two of its four cases took the OPPOSITE quadrant, a shot
                         * away from him, and two quadrants were missing */
                        if (Math.abs(vx) < Math.abs(bx) && Math.abs(vy) < Math.abs(by) && vx * bx > 0 && vy * by > 0) {
                            AnnounceBadCellShooting(vx, vy, window.BadCellsDistanceName[window.FlagDangerCells[j]], bx, by);
                            target2.x = _apMe.x + vx;
                            target2.y = _apMe.y + vy;
                            return true;
                        }
                    }
                }
            }
        }
    }
}

/* #129 AP-13: any two dangers on opposite sides (opposite quadrants around us), after the loop has
 * collected them all: it compared only neighbours in the order the cells came in, so a third danger
 * between them hid the sandwich. The case (0-3: the first one's quadrant) of the first such pair. */
function DefineSandwichCellCase(): void {
    var F = window.FlagDangerCells, DX = window.DangerDistanceX, DY = window.DangerDistanceY;
    for (var a = 0; a < F.length; a++) {
        for (var b = a + 1; b < F.length; b++) {
            //x<0 left y<0 up
            var ax = DX[F[a]], ay = DY[F[a]], bx = DX[F[b]], by = DY[F[b]];
            var c: 0 | 1 | 2 | 3 | null = ax > 0 && ay > 0 && bx < 0 && by < 0 ? 0 : ax > 0 && ay < 0 && bx < 0 && by > 0 ? 1 :
                ax < 0 && ay > 0 && bx > 0 && by < 0 ? 2 : ax < 0 && ay < 0 && bx > 0 && by > 0 ? 3 : null;
            if (c !== null) {
                AnnounceDangerCellOpposite(window.DangerDistanceName[F[a]], window.DangerDistanceName[F[b]]);
                window.SandwichCellCase = c;
                return;
            }
        }
    }
}

/** @param {LmApTarget} target2 */
function handleSandwichCellCase(target2: LmApTarget): LmApTarget {
    var closestX = 1000;
    var closestY = 1000;
    var negativeX = false;
    var negativeY = false;
    Object.keys(window.FlagDangerCells).forEach(function(key) {
        //console.log(key, window.FlagDangerCells[key as `${number}`], window.DangerDistanceX[window.FlagDangerCells[key as `${number}`]], window.DangerDistanceY[window.FlagDangerCells[key as `${number}`]]);
        //console.log(window.DangerDistanceX[window.FlagDangerCells[key as `${number}`]], window.DangerDistanceY[window.FlagDangerCells[key as `${number}`]]);
        if (Math.abs(window.DangerDistanceX[window.FlagDangerCells[key as `${number}`]]) < closestX) {
            closestX = Math.abs(window.DangerDistanceX[window.FlagDangerCells[key as `${number}`]]);
            if (window.DangerDistanceX[window.FlagDangerCells[key as `${number}`]] < 0) {
                negativeX = true;
            } else {
                negativeX = false;
            }
        }
        if (Math.abs(window.DangerDistanceY[window.FlagDangerCells[key as `${number}`]]) < closestY) {
            closestY = Math.abs(window.DangerDistanceY[window.FlagDangerCells[key as `${number}`]]);
            if (window.DangerDistanceY[window.FlagDangerCells[key as `${number}`]] < 0) {
                negativeY = true;
            } else {
                negativeY = false;
            }
        }
    });
    if (negativeX) {
        closestX = -closestX;
    }
    if (negativeY) {
        closestY = -closestY;
    }
    //console.log(closestX, closestY);
    //here is the difference with the GeneralAvoiding
    if (Math.abs(-closestX) < Math.abs(-closestY)) {
        target2.x = _apMe.x - closestX;
        target2.y = _apMe.y + closestY;
    } else {
        target2.x = _apMe.x + closestX;
        target2.y = _apMe.y - closestY;
    }
    //target2.x = -closestX; normaly
    //target2.y = -closestY; normaly
    return target2;
}

/**
 * @param {LmCell} biggercell your biggest cell (with none yet { mass: 0 }: its x / y undefined, every comparison false)
 * @param {LmApTarget} target2
 * @param {{ x: number, y: number }} PlayerCell the danger's place (#129 AP-07: its server place)
 * @param {boolean} doSplittoAvoidCorner
 */
function avoidCorners(biggercell: LmApOwnCandidate, target2: LmApTarget, PlayerCell: { x: number; y: number }, doSplittoAvoidCorner: boolean): boolean {
    if (((biggercell.x ?? NaN) < legendmod.mapMinX + 760 || (biggercell.y ?? NaN) < legendmod.mapMinY + 760 || (biggercell.x ?? NaN) > legendmod.mapMaxX - 760 || (biggercell.y ?? NaN) > legendmod.mapMaxY - 760) && (PlayerCell.x < legendmod.mapMinX + 760 || PlayerCell.y < legendmod.mapMinY + 760 || PlayerCell.x > legendmod.mapMaxX - 760 || PlayerCell.y > legendmod.mapMaxY - 760)) {
        let defineCornercaseX: "left" | "right" | undefined, defineCornercaseY: "up" | "down" | undefined, distanceCornerX: number | undefined, distanceCornerY: number | undefined;
        if (PlayerCell.x < legendmod.mapMinX + 760) {
            if ((biggercell.y ?? NaN) < PlayerCell.y) { //if i am more up
                target2.y = legendmod.mapMinY; //go up
            } else {
                target2.y = legendmod.mapMaxY; //go down
            }
            defineCornercaseX = "left";
            distanceCornerX = PlayerCell.x - legendmod.mapMinX;
            _apHud('corner', lmT('game2.apCorner', ['X-', PlayerCell.x]));
        }
        if (PlayerCell.y < legendmod.mapMinY + 760) {
            if ((biggercell.x ?? NaN) < PlayerCell.x) { //if i am more left
                target2.x = legendmod.mapMinX; //go left
            } else {
                target2.x = legendmod.mapMaxX; //go right
            }
            defineCornercaseY = "up";
            distanceCornerY = PlayerCell.y - legendmod.mapMinY;
            _apHud('corner', lmT('game2.apCorner', ['Y-', PlayerCell.y]));
        }
        if (PlayerCell.x > legendmod.mapMaxX - 760) {
            if ((biggercell.y ?? NaN) < PlayerCell.y) { //if i am more up
                target2.y = legendmod.mapMinY; //go up
            } else {
                target2.y = legendmod.mapMaxY; //go down
            }
            defineCornercaseX = "right";
            /* distance to the RIGHT wall (it measured from the left wall, so the
             * "closest wall" choice below was wrong near the right side) */
            distanceCornerX = legendmod.mapMaxX - PlayerCell.x;
            _apHud('corner', lmT('game2.apCorner', ['X+', PlayerCell.x]));
        }
        if (PlayerCell.y > legendmod.mapMaxY - 760) {
            if ((biggercell.x ?? NaN) < PlayerCell.x) { //if i am more left
                target2.x = legendmod.mapMinX;
            } else {
                target2.x = legendmod.mapMaxX; //go right
            }
            defineCornercaseY = "down";
            /* distance to the BOTTOM wall (it measured from the top wall) */
            distanceCornerY = legendmod.mapMaxY - PlayerCell.y;
            _apHud('corner', lmT('game2.apCorner', ['Y+', PlayerCell.y]));
        }
        //min are up left, max are down right
        /* distanceCornerX / Y: set with defineCornercaseX / Y, which each condition below checks */

        if (defineCornercaseX == "left" && defineCornercaseY == "up" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very left
                target2.x = legendmod.mapMaxX; //go right
            } else { //is very up
                target2.y = legendmod.mapMaxY; //go down 
            }
        } else if (defineCornercaseX == "left" && defineCornercaseY == "down" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very left
                target2.x = legendmod.mapMaxX; //go right
            } else { //is very down
                target2.y = legendmod.mapMinY; //go up
            }
        } else if (defineCornercaseX == "right" && defineCornercaseY == "up" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very right
                target2.x = legendmod.mapMinX; //go left (it used mapMaxX: straight into the right wall)
            } else { //is very up
                target2.y = legendmod.mapMaxY; //go down
            }
        } else if (defineCornercaseX == "right" && defineCornercaseY == "down" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is vey right
                target2.x = legendmod.mapMinX; //go left
            } else { //is very down
                target2.y = legendmod.mapMinY; //go up
            }
        }
        doSplittoAvoidCorner = true;
    }
    return doSplittoAvoidCorner; // target2 is changed in place; the caller applies the split flag
}

/**
 * @param {number} x
 * @param {number} y
 */
function calcDist(x: number, y: number): number {
    return Math.round(Math.sqrt(Math.pow(_apMe.x - x, 2) + Math.pow(_apMe.y - y, 2)));
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} vx
 * @param {number} vy
 */
function calcDistVirus(x: number, y: number, vx: number, vy: number): number {
    return Math.round(Math.sqrt(Math.pow(vx - x, 2) + Math.pow(vy - y, 2)));
}

/**
 * @param {string} x a nick
 * @param {string} y a nick
 */
function AnnounceDangerCellOpposite(x: string | undefined, y: string | undefined): void {
    _apHud('sandwich', lmT('game2.apDanger', [_lmG1e(x), _lmG1e(y)]));
}

/* the distances come from the window.*Distance* arrays (untyped page state, any) and parseInt reads them
 * as text */
/**
 * @param {LmApParseValue} vx
 * @param {LmApParseValue} vy
 * @param {string} name
 * @param {LmApParseValue} x
 * @param {LmApParseValue} y
 */
function AnnounceBadCellShooting(vx: LmApParseValue, vy: LmApParseValue, name: string | undefined, x: LmApParseValue, y: LmApParseValue): void {
    _apHud('shoot', lmT('game2.apShooting', { name: _lmG1e(name), x: (parseInt as (value: LmApParseValue) => number)(x), y: (parseInt as (value: LmApParseValue) => number)(y), vx: (parseInt as (value: LmApParseValue) => number)(vx), vy: (parseInt as (value: LmApParseValue) => number)(vy) }));
}
