// Native autoplay contracts; these type declarations emit no JavaScript.
type LmApParseValue = string | number | undefined;
interface LmApOwnCandidate { mass?: number; x?: number; y?: number; }
interface LmApNamedMarks extends Array<unknown> { [name: string]: unknown; }
//v7.4
/* Nicks and colours come from other players: escape before .html(). */
/** @param {unknown} value */
function _apEsc(value: unknown): string {
    return String(value == null ? '' : value).replace(/[&<>"'`]/g, function (c) {
        return /** @type {Record<string, string>} */ (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }) as Record<string, string>)[c];
    });
}

window.autoteammatenicks = [];
window.targetFood = null;
/* calcTarget forces some display settings while autoplay runs. Remember the user's
 * values on the first packet and put them back when autoplay is turned off, so they
 * are not lost (and saved) after a J/R toggle. */
/** @type {Record<string, boolean>} */
var _apForcedDisplay: Record<string, boolean> = {
    virMassShots: true, noNames: false, autoHideNames: false, autoHideMass: false,
    hideMyName: false, hideTeammatesNames: false, showMass: true, hideEnemiesMass: false,
    autoHideFood: false, autoHideFoodOnZoom: false
};
/** @type {Record<string, unknown> | null} */
var _apSavedDisplay: Record<string, unknown> | null = null;
/* Where autoplay measures from: P1's own centre (autoplay drives the main player), filled at the
 * start of each calcTarget (lmPlayerPoint). Not LM.playerX/Y: that is the camera, which with
 * "View on middle of the players" sits between the players. */
var _apMe = { x: 0, y: 0, mass: 0 };
var _apOn = false;
Object.defineProperty(window, 'autoPlay', {
    configurable: true,
    get: function () { return _apOn; },
    set: function (v: unknown) {
        _apOn = !!v;
        if (!_apOn && _apSavedDisplay && window.legendmod5) {
            Object.keys(_apSavedDisplay).forEach(function (k) { (window.legendmod5 as Record<string, unknown>)[k] = /** @type {Record<string, unknown>} */ (_apSavedDisplay!)[k]; }); /* checked just above */
            _apSavedDisplay = null;
        }
    }
});
/* Cooldown timestamps — replace boolean+setTimeout pattern.
 * A flag is 'ready' when performance.now() >= the timestamp. */
window._cooldownSplitUntil = 0;
window._cooldownVirusUntil = 0;
window._cooldownBiggerUntil = 0;
window._cooldownSmallerUntil = 0;
window.bestDist = 10000;


function calcTarget(): void {
    //legendmod.zoomValue=0.3;
    if (!_apSavedDisplay) {
        _apSavedDisplay = {};
        Object.keys(_apForcedDisplay).forEach(function (k) { /** @type {Record<string, unknown>} */ (_apSavedDisplay!)[k] = (window.legendmod5 as Record<string, unknown>)[k]; }); /* set just above */
    }
    Object.keys(_apForcedDisplay).forEach(function (k) { (window.legendmod5 as Record<string, unknown>)[k] = _apForcedDisplay[k]; });
    if (!(typeof lmPlayerPoint === 'function' && lmPlayerPoint(true, false, _apMe))) { _apMe.x = window.legendmod.playerX; _apMe.y = window.legendmod.playerY; }
    let target: LmCell | undefined;
    /** @type {LmApTarget} */
    let target2: LmApTarget = {};
    let bestDist = 10000;
    let bestDist2 = 10000;
    let PlayerCell: LmCell;
    let bestDistVirus: number | undefined;
    let doSplit: boolean = /** @type {boolean} */ ((false) as boolean); /* set in the cells loop below */
    let doSplittoAvoidCorner: boolean = /** @type {boolean} */ ((false) as boolean);
    let doFeed = false as boolean;
    window.DistanceX = [];
    window.DistanceY = [];
    window.DistanceName = []; //names of all cells
    window.DistanceId = [];
    window.DangerDistanceX = [];
    window.DangerDistanceY = [];
    window.DangerDistanceName = []; //names of all cells that can harm
    window.VirusDistanceX = [];
    window.VirusDistanceY = [];
    let VirusCellDontDoTheRest = false;

    window.FlagDangerCells = [];
    window.FlagVirusCells = [];

    window.BadCellsDistanceX = [];
    window.BadCellsDistanceY = [];
    window.BadCellsDistanceName = []; //top 5 leaderboard names
    let biggercell: LmApOwnCandidate = /** @type {LmCell} */ ({}); //your biggest cell (mass set below; x / y stay undefined until it is one of your cells)
    let smallercell: LmApOwnCandidate = {}; //your smallest cell
    biggercell.mass = 0;
    smallercell.mass = 25000;
    window.SandwichCellCase = null;

    for (var i = 0; i < window.legendmod.playerCells.length; i++) {
        if (window.legendmod.playerCells[i].mass > biggercell.mass!) {
            biggercell = window.legendmod.playerCells[i];
        }
        if (window.legendmod.playerCells[i].mass < smallercell.mass!) {
            smallercell = window.legendmod.playerCells[i];
        }
    }

    Object.keys(window.legendmod.food).forEach(node => { //function to define and eat food
        if (window.legendmod.food[node as `${number}`].isFood) { //not needed					
            let cell = window.legendmod.food[node as `${number}`];
            let distance = calcDist(cell.x, cell.y);
            if (distance < bestDist) {
                //acting
                target = cell;
                bestDist = distance;
            }
        } //
    });
    var distcounterflag = 0;
    Object.keys(window.legendmod.cells).forEach(node => { //function to define and act to cells
        distcounterflag++
        PlayerCell = window.legendmod.cells[node as `${number}`];
        let distancePlayerCell = calcDist(PlayerCell.x, PlayerCell.y);
        if (PlayerCell.nick != window.legendmod.playerNick) {
            //remember cells

            try {
                window.DistanceX[PlayerCell.id] = PlayerCell.x - _apMe.x;
                window.DistanceY[PlayerCell.id] = PlayerCell.y - _apMe.y;
                window.DistanceName[PlayerCell.id] = PlayerCell.nick;
                window.DistanceId[distcounterflag] = PlayerCell.id; //not used
                if (PlayerCell.isVirus) {
                    window.FlagVirusCells.push(PlayerCell.id);
                }
                for (var i = 0; i < FlagVirusCells.length; i++) {
                    window.VirusDistanceX[FlagVirusCells[i]] = window.DistanceX[FlagVirusCells[i]];
                    window.VirusDistanceY[FlagVirusCells[i]] = window.DistanceY[FlagVirusCells[i]];
                }
            } catch (err) {
                //document.getElementById("demo").innerHTML = err.message;
            } finally {
                if (distancePlayerCell < window.legendmod.playerSize + (PlayerCell.size) && biggercell.mass! > 125 + 1.25 * ((7 - PlayerCell.mass) * 12) && PlayerCell.isVirus && window.legendmod.playerCells.length != 16) { //avoid viruses

                    //console.log(PlayerCell.mass, PlayerCell.size); //window.legendmod5.virMassShots=false-> 7, 100... 6, 105.9999999999999  .....    window.legendmod5.virMassShots=true->100,100... 112, 106 


                    if (performance.now() >= window._cooldownVirusUntil) {
                        window._cooldownVirusUntil = performance.now() + 1000;
                        $('#pause-hud').html(lmT('game2.apVirusClose', { c: _apEsc(PlayerCell.color), x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
                    }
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
                } else if (distancePlayerCell < PlayerCell.size + window.legendmod.playerSize + 760 && window.teammatenicks.includes(PlayerCell.nick) && application.lastSentClanTag != "") { //feed teammates on tag
                    //if (!window.autoteammatenicks.includes(PlayerCell.name)) {
                    console.log("feed!");
                    (window.autoteammatenicks as LmApNamedMarks)[PlayerCell.name] = true;
                    target2.x = PlayerCell.x;
                    target2.y = PlayerCell.y;
                    //console.log("Target mass: " + PlayerCell.mass);
                    /* it ejected on every update packet until the bot was tiny: keep at least
                     * 200 mass and feed at most every 100 ms */
                    if (PlayerCell.mass != 0 && (PlayerCell.mass as number | string) != "0" && PlayerCell.name != "" && PlayerCell.nick != null &&
                        biggercell && biggercell.mass! > 200 && performance.now() >= (window._lmTeamFeedUntil || 0)) { //2nd time to check
                        window._lmTeamFeedUntil = performance.now() + 100;
                        doFeed = true;
                    }
                    //}
                    $('#pause-hud').html(lmT('game2.apTeammate', { c: _apEsc(PlayerCell.color), name: _apEsc(PlayerCell.nick), mass: PlayerCell.mass, x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
                }
                //window.legendmod.cells[0].isPlayerCell is our cell		
                else if ((distancePlayerCell < PlayerCell.size + window.legendmod.playerSize + 760 && PlayerCell.mass > biggercell.mass! * 2.5) || (distancePlayerCell < PlayerCell.size + window.legendmod.playerSize + 95 && PlayerCell.mass > biggercell.mass! * 1.25)) { //avoid danger cells
                    window.DangerDistanceX[PlayerCell.id] = window.DistanceX[PlayerCell.id];
                    window.DangerDistanceY[PlayerCell.id] = window.DistanceY[PlayerCell.id];
                    window.DangerDistanceName[PlayerCell.id] = window.DistanceName[PlayerCell.id];
                    window.FlagDangerCells.push(PlayerCell.id);
                    DefineSandwichCellCase(); //announce Sandwich Case when players are on opposite axes

                    if (distancePlayerCell - PlayerCell.size < bestDist2) {
                        bestDist2 = distancePlayerCell - PlayerCell.size;
                    }

                    //define if top 5 who are not teammates and on tag are behind the virus, announce, act
                    /* leaderboard can have fewer than 5 entries (party/private servers): [n].nick threw and stopped the AI */
                    if (legendmod.leaderboard.slice(0, 5).some(/** @param {{ nick: string } | undefined} entry */ function (entry: { nick: string } | undefined) { return entry && window.DangerDistanceName.includes(entry.nick); }) &&
                        window.legendmod.playerSize > 140) {
                        for (var i = 0; i < 5; i++) {
                            //for (var j = 0; j < 5; j++) {
                            for (var j = 0; j < legendmod.leaderboard.length; j++) {
                                if (window.DangerDistanceName[window.FlagDangerCells[i]] == legendmod.leaderboard[j].nick) {
                                    window.BadCellsDistanceX[window.FlagDangerCells[i]] = window.DangerDistanceX[window.FlagDangerCells[i]];
                                    window.BadCellsDistanceY[window.FlagDangerCells[i]] = window.DangerDistanceY[window.FlagDangerCells[i]];
                                    window.BadCellsDistanceName[window.FlagDangerCells[i]] = window.DangerDistanceName[window.FlagDangerCells[i]];
                                    //console.log(window.DangerDistanceName[window.FlagDangerCells[i]], BadCellsDistanceX[window.FlagDangerCells[i]], BadCellsDistanceY[window.FlagDangerCells[i]]);
                                }

                            }
                        }
                        // the helper reports a shot; assigning its parameters only changed locals
                        if (DefineVirusshootCaseAndShoot(target2)) {
                            doFeed = true;
                            VirusCellDontDoTheRest = true;
                        }

                    }
                    if (distancePlayerCell - PlayerCell.size <= bestDist2 && !VirusCellDontDoTheRest) { //watch the closer cells

                        if (performance.now() >= window._cooldownBiggerUntil) {
                            window._cooldownBiggerUntil = performance.now() + 1000;
                            $('#pause-hud').html(lmT('game2.apClose', { c: _apEsc(PlayerCell.color), name: _apEsc(PlayerCell.nick), mass: PlayerCell.mass, x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
                        }

                        if (window.SandwichCellCase != null) {
                            if (window.SandwichCellCase == 0) {
                                handleSandwichCellCase(target2);
                                window.SandwichCellCase = null;
                            } else if (window.SandwichCellCase == 1) {
                                handleSandwichCellCase(target2)
                                window.SandwichCellCase = null;
                            } else if (window.SandwichCellCase == 2) {
                                handleSandwichCellCase(target2);
                                window.SandwichCellCase = null;
                            } else if (window.SandwichCellCase == 3) {
                                handleSandwichCellCase(target2);
                                window.SandwichCellCase = null;
                            }
                            doSplittoAvoidCorner = avoidCorners(biggercell, target2, PlayerCell, doSplittoAvoidCorner); //avoid being cornered on wall
                        }
                        //General acting
                        else {
                            GeneralAvoiding(target2, PlayerCell); //avoid dangerous cells by going back
                            doSplittoAvoidCorner = avoidCorners(biggercell, target2, PlayerCell, doSplittoAvoidCorner); //avoid being cornered on wall
                        }


                    }
                } else if (distancePlayerCell < PlayerCell.size + window.legendmod.playerSize + 320 && PlayerCell.mass * 1.4 < biggercell.mass! && biggercell.mass! > 130 && !VirusCellDontDoTheRest && !PlayerCell.isVirus) { //acting when you have the upper hand (never a virus: following one popped the bot)


                    if (PlayerCell.mass != 0 && PlayerCell.nick != "" && PlayerCell.mass * 3 < biggercell.mass! && window.legendmod.playerCells.length == 1 && !(PlayerCell.mass * 10 < biggercell.mass! && biggercell.mass! > 260)) { //split only when you have 1 cell 
                        //760 

                        if (performance.now() >= window._cooldownSmallerUntil) {
                            window._cooldownSmallerUntil = performance.now() + 1000;
                            $('#pause-hud').html(lmT('game2.apSplitEat', { c: _apEsc(PlayerCell.color), name: _apEsc(PlayerCell.nick), mass: PlayerCell.mass, x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
                        }
                        target2.x = PlayerCell.x;
                        target2.y = PlayerCell.y;
                        //console.log("Target mass: " + PlayerCell.mass);
                        if (PlayerCell.mass != 0 && (PlayerCell.mass as number | string) != "0") { //2nd time to check
                            doSplit = true;
                        }
                    } else if (PlayerCell.mass * 1.4 < biggercell.mass! && !(PlayerCell.mass * 10 < biggercell.mass!)) { //follow cell

                        if (performance.now() >= window._cooldownSmallerUntil) {
                            window._cooldownSmallerUntil = performance.now() + 1000;
                            $('#pause-hud').html(lmT('game2.apFollow', { c: _apEsc(PlayerCell.color), name: _apEsc(PlayerCell.nick), mass: PlayerCell.mass, x: (parseInt as (value: LmApParseValue) => number)(window.DistanceX[PlayerCell.id]), y: (parseInt as (value: LmApParseValue) => number)(window.DistanceY[PlayerCell.id]) }));
                        }
                        target2.x = PlayerCell.x;
                        target2.y = PlayerCell.y;
                        //console.log("Target mass: " + PlayerCell.mass);
                    }

                }
            }
        }
    });
    /* also with no food in view when an escape / chase / feed point is set */
    if (target != undefined || Number.isFinite(target2.x) || Number.isFinite(target2.y)) {
        window.legendmod.sendPosition(target, target2);
    }
    var _now = performance.now();
    if (doSplit == true && _now >= window._cooldownSplitUntil) {
        doSplit = false;
        window._cooldownSplitUntil = _now + 2000;
        window.legendmod.sendAction(17);
    } else if (doSplittoAvoidCorner == true && _now >= window._cooldownSplitUntil) {
        doSplittoAvoidCorner = false;
        window._cooldownSplitUntil = _now + 8000;
        window.legendmod.sendAction(17);
    } else if (doFeed) {
        doFeed = false;
        window.legendmod.sendAction(21);
    }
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
 * @param {boolean} [doFeed] unused
 * @param {boolean} [VirusCellDontDoTheRest] unused
 * @returns {true | void} true: a shot is set in target2
 */
function DefineVirusshootCaseAndShoot(target2: LmApTarget, doFeed?: boolean, VirusCellDontDoTheRest?: boolean): true | void {
    if (window.FlagVirusCells.length > 0 && window.BadCellsDistanceName.length > 0) {
        for (var i = 0; i < window.FlagVirusCells.length; i++) {
            for (var j = 0; j < window.FlagDangerCells.length; j++) {
                if (Math.abs(window.VirusDistanceX[window.FlagVirusCells[i]]) < 700 && Math.abs(window.VirusDistanceX[window.FlagVirusCells[i]]) > 20 && Math.abs(window.BadCellsDistanceX[window.FlagDangerCells[j]]) < 760) {
                    if (application.lastSentClanTag != "" || !window.teammatenicks.includes(window.BadCellsDistanceName[window.FlagDangerCells[j]])) {
                        if (Math.abs(window.VirusDistanceX[window.FlagVirusCells[i]]) < Math.abs(window.BadCellsDistanceX[window.FlagDangerCells[j]]) && Math.abs(window.VirusDistanceY[window.FlagVirusCells[i]]) < Math.abs(window.BadCellsDistanceY[window.FlagDangerCells[j]])) {
                            if (window.VirusDistanceX[window.FlagVirusCells[i]] > 0 && window.BadCellsDistanceX[window.FlagDangerCells[j]] > 0 && window.VirusDistanceY[window.FlagVirusCells[i]] > 0 && window.BadCellsDistanceY[window.FlagDangerCells[j]] > 0) {
                                AnnounceBadCellShooting(window.VirusDistanceX[window.FlagVirusCells[i]], window.VirusDistanceY[window.FlagVirusCells[i]], window.BadCellsDistanceName[window.FlagDangerCells[j]], window.BadCellsDistanceX[window.FlagDangerCells[j]], window.BadCellsDistanceY[window.FlagDangerCells[j]]);
                                target2.x = _apMe.x + window.VirusDistanceX[window.FlagVirusCells[i]];
                                target2.y = _apMe.y + window.VirusDistanceY[window.FlagVirusCells[i]];
                                return true;
                            } else if (window.VirusDistanceX[window.FlagVirusCells[i]] > 0 && window.BadCellsDistanceX[window.FlagDangerCells[j]] < 0 && window.VirusDistanceY[window.FlagVirusCells[i]] > 0 && window.BadCellsDistanceY[window.FlagDangerCells[j]] < 0) {
                                AnnounceBadCellShooting(window.VirusDistanceX[window.FlagVirusCells[i]], window.VirusDistanceY[window.FlagVirusCells[i]], window.BadCellsDistanceName[window.FlagDangerCells[j]], window.BadCellsDistanceX[window.FlagDangerCells[j]], window.BadCellsDistanceY[window.FlagDangerCells[j]]);
                                target2.x = _apMe.x + window.VirusDistanceX[window.FlagVirusCells[i]];
                                target2.y = _apMe.y + window.VirusDistanceY[window.FlagVirusCells[i]];
                                return true;
                            } else if (window.VirusDistanceX[window.FlagVirusCells[i]] < 0 && window.BadCellsDistanceX[window.FlagDangerCells[j]] > 0 && window.VirusDistanceY[window.FlagVirusCells[i]] < 0 && window.BadCellsDistanceY[window.FlagDangerCells[j]] > 0) {
                                AnnounceBadCellShooting(window.VirusDistanceX[window.FlagVirusCells[i]], window.VirusDistanceY[window.FlagVirusCells[i]], window.BadCellsDistanceName[window.FlagDangerCells[j]], window.BadCellsDistanceX[window.FlagDangerCells[j]], window.BadCellsDistanceY[window.FlagDangerCells[j]]);
                                target2.x = _apMe.x + window.VirusDistanceX[window.FlagVirusCells[i]];
                                target2.y = _apMe.y + window.VirusDistanceY[window.FlagVirusCells[i]];
                                return true;
                            } else if (window.VirusDistanceX[window.FlagVirusCells[i]] < 0 && window.BadCellsDistanceX[window.FlagDangerCells[j]] < 0 && window.VirusDistanceY[window.FlagVirusCells[i]] < 0 && window.BadCellsDistanceY[window.FlagDangerCells[j]] < 0) {
                                AnnounceBadCellShooting(window.VirusDistanceX[window.FlagVirusCells[i]], window.VirusDistanceY[window.FlagVirusCells[i]], window.BadCellsDistanceName[window.FlagDangerCells[j]], window.BadCellsDistanceX[window.FlagDangerCells[j]], window.BadCellsDistanceY[window.FlagDangerCells[j]]);
                                target2.x = _apMe.x + window.VirusDistanceX[window.FlagVirusCells[i]];
                                target2.y = _apMe.y + window.VirusDistanceY[window.FlagVirusCells[i]];
                                return true;
                            }
                        }
                    }
                }
            }
        }
    }
}

function DefineSandwichCellCase(): void {
    if (window.FlagDangerCells.length > 1) {
        for (var i = 1; i < window.FlagDangerCells.length; i++) {
            //x<0 left y<0 up
            if (window.DangerDistanceX[window.FlagDangerCells[i - 1]] > 0) {
                if (window.DangerDistanceY[window.FlagDangerCells[i - 1]] > 0) {
                    if (window.DangerDistanceX[window.FlagDangerCells[i]] < 0 && window.DangerDistanceY[window.FlagDangerCells[i]] < 0) {
                        AnnounceDangerCellOpposite(window.DangerDistanceName[window.FlagDangerCells[i - 1]], window.DangerDistanceName[window.FlagDangerCells[i]]);
                        window.SandwichCellCase = 0;
                    }
                } else if (window.DangerDistanceY[window.FlagDangerCells[i - 1]] < 0) {
                    if (window.DangerDistanceX[window.FlagDangerCells[i]] < 0 && window.DangerDistanceY[window.FlagDangerCells[i]] > 0) {
                        AnnounceDangerCellOpposite(window.DangerDistanceName[window.FlagDangerCells[i - 1]], window.DangerDistanceName[window.FlagDangerCells[i]]);
                        window.SandwichCellCase = 1;
                    }
                }
            } else if (window.DangerDistanceX[window.FlagDangerCells[i - 1]] < 0) {
                if (window.DangerDistanceY[window.FlagDangerCells[i - 1]] > 0) {
                    if (window.DangerDistanceX[window.FlagDangerCells[i]] > 0 && window.DangerDistanceY[window.FlagDangerCells[i]] < 0) {
                        AnnounceDangerCellOpposite(window.DangerDistanceName[window.FlagDangerCells[i - 1]], window.DangerDistanceName[window.FlagDangerCells[i]]);
                        window.SandwichCellCase = 2;
                    }
                } else if (window.DangerDistanceY[window.FlagDangerCells[i - 1]] < 0) {
                    if (window.DangerDistanceX[window.FlagDangerCells[i]] > 0 && window.DangerDistanceY[window.FlagDangerCells[i]] > 0) {
                        AnnounceDangerCellOpposite(window.DangerDistanceName[window.FlagDangerCells[i - 1]], window.DangerDistanceName[window.FlagDangerCells[i]]);
                        window.SandwichCellCase = 3;
                    }
                }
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
 * @param {LmCell} PlayerCell
 * @param {boolean} doSplittoAvoidCorner
 */
function avoidCorners(biggercell: LmApOwnCandidate, target2: LmApTarget, PlayerCell: LmCell, doSplittoAvoidCorner: boolean): boolean {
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
            $('#pause-hud').html(lmT('game2.apCorner', ['X-', PlayerCell.x]));
        }
        if (PlayerCell.y < legendmod.mapMinY + 760) {
            if ((biggercell.x ?? NaN) < PlayerCell.x) { //if i am more left
                target2.x = legendmod.mapMinX; //go left
            } else {
                target2.x = legendmod.mapMaxX; //go right
            }
            defineCornercaseY = "up";
            distanceCornerY = PlayerCell.y - legendmod.mapMinY;
            $('#pause-hud').html(lmT('game2.apCorner', ['Y-', PlayerCell.y]));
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
            $('#pause-hud').html(lmT('game2.apCorner', ['X+', PlayerCell.x]));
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
            $('#pause-hud').html(lmT('game2.apCorner', ['Y+', PlayerCell.y]));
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
    $('#pause-hud').html(lmT('game2.apDanger', [_apEsc(x), _apEsc(y)]));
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
    $('#pause-hud').html(lmT('game2.apShooting', { name: _apEsc(name), x: (parseInt as (value: LmApParseValue) => number)(x), y: (parseInt as (value: LmApParseValue) => number)(y), vx: (parseInt as (value: LmApParseValue) => number)(vx), vy: (parseInt as (value: LmApParseValue) => number)(vy) }));
}
