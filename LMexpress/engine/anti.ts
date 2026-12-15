// @ts-check
/* Anti-cheat mass monitoring — v2.0
 * Replaced recursive setTimeout polling with a single managed interval.
 * Fixed: .tofixed -> .toFixed, optimizedmass -> optimizedMass case mismatch,
 *        permanent "ding" console spam, no timer cancellation on disconnect. */
var mycells;
var mycellshistoryMass;
/* your biggest / smallest cell of the last tick (a live cell once you have one): each tick starts
 * from fresh objects, never by writing .mass onto the cell kept from the tick before */
var mybiggercell = { mass: 0 };
var mysmallercell = { mass: 25000 };
/** @type {number | null} */
var _antiTimerInterval: number | null = null;

function CellTimerTrigger() {
    if (_antiTimerInterval) return; // already running
    if (window.legendmod5.mergeTimer) {
        _antiTimerInterval = setInterval(celltimer, 1000);
    }
}

function celltimerstop() {
    if (_antiTimerInterval) {
        clearInterval(_antiTimerInterval);
        _antiTimerInterval = null;
    }
}
/* the cell timer stops when the life ends or the connection closes (the core's lifecycle hooks, EV-3) */
if (window._lmHooks) { window._lmHooks.on('lifeEnded', celltimerstop); window._lmHooks.on('connectionClosed', celltimerstop); }

function celltimer() {
    // Stop polling if setting changed
    if (!window.legendmod5.mergeTimer) {
        celltimerstop();
        return;
    }

    mycells = [];
    mycellshistoryMass = [];
    /* fresh locals (as autoplay.js): mybiggercell / mysmallercell may still point at a live
     * player cell, and setting their .mass zeroed that cell's mass */
    var bigger = { mass: 0 }, smaller = { mass: 25000 };

    if (window.playerCellsId != null && window.legendmod.playerCells.length != 0) {
        for (var i = 0; i < window.legendmod.playerCells.length; i++) {
            mycells.push(window.legendmod.playerCells[i]);
            if (window.legendmod.playerCells[i].mass > bigger.mass) {
                bigger = window.legendmod.playerCells[i];
            }
            if (window.legendmod.playerCells[i].mass < smaller.mass) {
                smaller = window.legendmod.playerCells[i];
            }
        }
        for (var i = 0; i < mycells.length; i++) {
            /* read from mergetimer.js's projection, not copied onto the cell (#266 FX-RENDER-24) */
            var _lmHe = window.playerCellsId[mycells[i].id];
            var _lmHm = _lmHe ? _lmHe.historyMass : undefined;
            if (!_lmHm) continue;
            for (var j = 0; j < _lmHm.length; j++) {
                if (mycellshistoryMass[j] == undefined) {
                    mycellshistoryMass[j] = 0;
                }
                mycellshistoryMass[j] += _lmHm[j];
            }
        }
    }
    mybiggercell = bigger;
    mysmallercell = smaller;

    try {
        var mycellshistoryMasstop = 0;
        var mycellshistoryMassbottom = 25000;
        var mycellshistoryMasstopi = 0;
        var mycellshistoryMassbottomi = 0;
        for (var i = 0; i < window.legendmod2.fps - 5; i++) {
            if (mycellshistoryMass[i] < mycellshistoryMassbottom) {
                mycellshistoryMassbottom = mycellshistoryMass[i];
                mycellshistoryMasstopi = i;
            }
            if (mycellshistoryMass[i] > mycellshistoryMasstop) {
                mycellshistoryMasstop = mycellshistoryMass[i];
                mycellshistoryMassbottomi = i;
            }
        }
        if (mycellshistoryMasstop != 0 && mycellshistoryMasstop != mycellshistoryMassbottom) {
            if (mycellshistoryMassbottom < mycellshistoryMasstop && mycellshistoryMasstopi < mycellshistoryMassbottomi) {
                if (window.lastejected) {
                    window.lastejected = false;
                } else if (1 - mycellshistoryMassbottom / mycellshistoryMasstop < 1000) {
                    var tempshow = Number((1 - mycellshistoryMassbottom / mycellshistoryMasstop).toFixed(5)) * 100; /* the rounded text as a number (it was coerced by the *) */
                    if (tempshow < 10 && tempshow > 0.1) {
                        /* a 3 s note on the pause HUD, through its owner (#266 FX-INPUT-11: app-spectator-controls.js
                         * _lmPauseHudNote; the text shown before comes back after it) */
                        if (window.application && typeof window.application._lmPauseHudNote === 'function') window.application._lmPauseHudNote('beat', lmT('game2.antiBeat', [tempshow.toFixed(5)]));
                    }
                }
            }
        }
    } catch (e) {}
}
