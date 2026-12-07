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
 * start of each calcTarget from its cells (none: no decision, #129 AP-15). Not LM.playerX/Y: that is
 * the camera, which with "View on middle of the players" sits between the players. */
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
 * teammate > chase or split-eat a smaller cell > the nearest food > toward the map's middle (no food
 * in view, #129 AP-15). The points (world coordinates):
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
/* what one calcTarget saw (reused, filled again at each world update; no world state of its own):
 * _apOthers every cell it read that is not food (#129 AP-09: what a split piece could land near),
 * _apHaz the dangers and the viruses that can pop you (#129 AP-14: what an escape keeps away from) */
var _apOthers: LmCell[] = [];
var _apHaz: LmCell[] = [];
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
    /* #129 AP-15: no aim of the last life or connection can go out again */
    _apClear(_apAim);
    _apClear(_apEsc);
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
     * drawn LM.viewXTrue), not the camera.
     * #129 AP-15: no usable observation yet (no live cell of P1 with a place: dead, before the first
     * spawn, spectating): nothing to steer, so nothing goes out and no earlier aim is kept (it steered
     * from the camera toward the food it saw); "no food" is decided below, with a cell of your own */
    _apOthers.length = 0;
    _apHaz.length = 0;
    if (!ownN || !Number.isFinite(ownX) || !Number.isFinite(ownY)) {
        _apClear(_apAim);
        _apClear(_apEsc);
        return;
    }
    _apMe.x = ownX / ownN;
    _apMe.y = ownY / ownN;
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
        /* #129 AP-16: a teammate's nick (on tag) is a teammate only where the team relay reports that
         * teammate (_apMateHere); anyone can take the nick, so elsewhere it is ambiguous: never fed,
         * never chased or split on, still a danger */
        var teamNick = application.lastSentClanTag != "" && window.teammatenicks.includes(nick);
        var mateHere = teamNick && _apMateHere(nick, cx, cy, cr);
        if (teamNick && !mateHere) sure = false;
        if (!PlayerCell.isFood) _apOthers.push(PlayerCell);
        /* a virus that can pop you (as below) near enough to matter for an escape */
        if (PlayerCell.isVirus && biggercell.mass! > 1.25 * cm && LM.playerCells.length !== maxCells && distancePlayerCell < cr + ownSize + 2 * _AP_LOOK) _apHaz.push(PlayerCell);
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
        } else if (distancePlayerCell < cr + ownSize + 760 && sure && mateHere) { //feed teammates on tag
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
            _apHaz.push(PlayerCell);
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
        /* avoid being cornered on wall: its split goes with this escape only, and (#129 AP-09) only
         * when no piece of it lands where a bigger cell can eat it (_apSplitSafe) */
        var cornerSplit = avoidCorners(biggercell, _apEsc, { x: _apX(PlayerCell), y: _apY(PlayerCell) }, false);
        _apCommit(_apEsc, cornerSplit && _apSplitSafe(_apEsc) ? 17 : 0, 8000);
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
    } else {
        /* #129 AP-15: nothing to do and no food in view (known empty: your cells are seen): toward
         * the middle of the map, away from the walls and corners, where it rests (the aim it had
         * before, of another life or an old target, was kept); a map not known yet: stay */
        var mx = (LM.mapMinX + LM.mapMaxX) / 2, my = (LM.mapMinY + LM.mapMaxY) / 2;
        _apAim.x = Number.isFinite(mx) ? mx : _apMe.x;
        _apAim.y = Number.isFinite(my) ? my : _apMe.y;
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
        if (_apEats(cx, cy, cr, cm, _apX(o), _apY(o), _apR(o), _apMass(o))) return true;
    }
    return false;
}
/* Can a cell (ex, ey, er, em) eat a piece (px, py, pr, pm)? 1.25 times its mass when it touches
 * (within 95 of its edge), 2.5 times within a split (_AP_SPLIT of its edge), as _apThreat measures.
 * @param {number} ex @param {number} ey @param {number} er @param {number} em
 * @param {number} px @param {number} py @param {number} pr @param {number} pm @returns {boolean} */
function _apEats(ex: number, ey: number, er: number, em: number, px: number, py: number, pr: number, pm: number): boolean {
    if (!(em > pm * 1.25)) return false;
    var dx = ex - px, dy = ey - py, d2 = dx * dx + dy * dy;
    var far = er + pr + _AP_SPLIT, near = er + pr + 95;
    return (d2 < far * far && em > pm * 2.5) || d2 < near * near;
}
/* how far a split throws a piece and reaches (the 760 of the danger and teammate checks) */
var _AP_SPLIT = 760;

/* #129 AP-09: may the corner escape split toward aim? A split halves every piece of yours that can
 * (36 mass and more, as Practice's MIN_SPLIT); one half stays, the other is thrown _AP_SPLIT toward
 * the aim (kept inside the map). Refused when a cell you saw (_apOthers) can eat a thrown half where
 * it lands, can eat a half left behind that it could not eat whole, or a virus pops a half where it
 * lands. Nothing seen there is not proof of safety beyond the view, but it is what the split knows.
 * @param {LmApTarget} aim @returns {boolean} */
function _apSplitSafe(aim: LmApTarget): boolean {
    var LM = window.legendmod, own = LM.playerCells;
    var ax = Number(aim.x), ay = Number(aim.y);
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) return false;
    for (var i = 0; i < own.length; i++) {
        var o = own[i];
        if (!o || o.removed) continue;
        var om = _apMass(o);
        if (om < 36) continue;
        var ox = _apX(o), oy = _apY(o), orr = _apR(o), hm = om / 2, hr = Math.sqrt(hm * 100);
        var dx = ax - ox, dy = ay - oy, d = Math.sqrt(dx * dx + dy * dy);
        var lx = d > 0 ? ox + dx / d * _AP_SPLIT : ox, ly = d > 0 ? oy + dy / d * _AP_SPLIT : oy;
        lx = Math.min(Math.max(lx, LM.mapMinX + hr), LM.mapMaxX - hr);
        ly = Math.min(Math.max(ly, LM.mapMinY + hr), LM.mapMaxY - hr);
        for (var j = 0; j < _apOthers.length; j++) {
            var e = _apOthers[j]!, ex = _apX(e), ey = _apY(e), er = _apR(e), em = _apMass(e);
            if (e.isVirus) {
                var vx = ex - lx, vy = ey - ly;
                if (hm > em * 1.25 && vx * vx + vy * vy < (er + hr) * (er + hr)) return false;
                continue;
            }
            if (_apEats(ex, ey, er, em, lx, ly, hr, hm)) return false;
            if (_apEats(ex, ey, er, em, ox, oy, hr, hm) && !_apEats(ex, ey, er, em, ox, oy, orr, om)) return false;
        }
    }
    return true;
}

/* #129 AP-16: is a cell with a teammate's nick that teammate? Its nick alone is not enough (anyone
 * can take it): the team relay (application.teamPlayers, the alive record of the last 3 s) must
 * report a player of that nick where the cell is (the reported centre within the cell's radius and
 * _AP_MATE_NEAR: a second of movement and the spread of its pieces). Relay positions are in the
 * minimap's frame, made world places as the teammate arrows do (hudhelpers.js: less mapOffsetX / Y,
 * none for Expanding Land's raw coordinates).
 * @param {string} nick @param {number} cx @param {number} cy @param {number} cr @returns {boolean} */
var _AP_MATE_NEAR = 1000;
function _apMateHere(nick: string, cx: number, cy: number, cr: number): boolean {
    var LM = window.legendmod, tp = application.teamPlayers, now = Date.now();
    if (!nick || !tp) return false;
    for (var i = 0; i < tp.length; i++) {
        var tm = tp[i];
        if (!tm || !tm.alive || tm.nick !== nick || !Number.isFinite(tm.x) || !Number.isFinite(tm.y)) continue;
        if (!(now - (tm.updateTime || 0) < 3000)) continue;
        var raw = LM.isLegendWorld && (tm._elRawCoords || tm.x < 0 || tm.y < 0);
        var dx = tm.x - (raw ? 0 : (+LM.mapOffsetX || 0)) - cx, dy = tm.y - (raw ? 0 : (+LM.mapOffsetY || 0)) - cy;
        var lim = cr + _AP_MATE_NEAR;
        if (dx * dx + dy * dy <= lim * lim) return true;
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


/* #129 AP-14: the escape from PlayerCell (a danger, or the virus you touch). It was one of the four
 * map corners by the sign of the danger's x / y: up to 45 degrees off "away", through another danger
 * or into a wall. Now _AP_DIRS headings around you, each judged at two points of its next _AP_LOOK
 * of travel (half way and the end, shorter where the wall comes first): its score is the smallest
 * clearance (distance less the radius) there from PlayerCell, every danger and every virus that can
 * pop you (_apHaz). The best heading wins (the first one on a tie, so the result does not depend on
 * the order of the cells), and the aim is the point where it meets the map's edge, as the corners
 * were (full speed). The sandwich case and the corner check (avoidCorners) still apply after it.
 * @param {LmApTarget} target2
 * @param {LmCell} PlayerCell
 */
var _AP_DIRS = 16, _AP_LOOK = 1000;
function GeneralAvoiding(target2: LmApTarget, PlayerCell: LmCell): LmApTarget {
    var LM = window.legendmod;
    var minX = LM.mapMinX, minY = LM.mapMinY, maxX = LM.mapMaxX, maxY = LM.mapMaxY;
    var mx = _apMe.x, my = _apMe.y;
    var best = -Infinity, bx = NaN, by = NaN;
    for (var k = 0; k < _AP_DIRS; k++) {
        var a = k * 2 * Math.PI / _AP_DIRS, ux = Math.cos(a), uy = Math.sin(a);
        /* how far this heading runs before the wall */
        var rx = ux > 1e-9 ? (maxX - mx) / ux : ux < -1e-9 ? (minX - mx) / ux : Infinity;
        var ry = uy > 1e-9 ? (maxY - my) / uy : uy < -1e-9 ? (minY - my) / uy : Infinity;
        var run = Math.max(0, Math.min(rx, ry));
        if (!Number.isFinite(run)) continue;
        var reach = Math.min(run, _AP_LOOK), score = Infinity;
        for (var q = 1; q <= 2; q++) {
            var px = mx + ux * reach * q / 2, py = my + uy * reach * q / 2;
            score = Math.min(score, _apClearance(PlayerCell, px, py));
            for (var h = 0; h < _apHaz.length; h++) score = Math.min(score, _apClearance(_apHaz[h]!, px, py));
        }
        if (score > best) {
            best = score;
            bx = mx + ux * run;
            by = my + uy * run;
        }
    }
    if (Number.isFinite(bx) && Number.isFinite(by)) {
        target2.x = Math.round(bx);
        target2.y = Math.round(by);
    } else {
        /* no map known: the corner away from it, as before */
        target2.x = _apX(PlayerCell) - mx > 0 ? minX : maxX;
        target2.y = _apY(PlayerCell) - my > 0 ? minY : maxY;
    }
    return target2;
}
/** @param {LmCell} c @param {number} x @param {number} y @returns {number} */
function _apClearance(c: LmCell, x: number, y: number): number {
    var dx = _apX(c) - x, dy = _apY(c) - y;
    return Math.sqrt(dx * dx + dy * dy) - _apR(c);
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
