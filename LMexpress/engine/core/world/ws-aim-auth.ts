// @ts-check
/* ws-aim-auth.js — Cursor position and access token / login senders.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-spawn.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    /* A deliberate no-packet aim hold may be used for an action only when the server
     * actually received a finite target belonging to this socket and life. */
    function heldAim(conn: LmConnection): false | 'held' {
        return conn._lmLastCursorSocket === conn.socket &&
            conn._lmLastCursorGen === (conn._connectSeq || 0) &&
            conn._lmLastCursorLife === (conn._lmLife || 0) &&
            conn._lmLastCursorK === conn.protocolKey &&
            Number.isFinite(conn._lmLastCursorX) && Number.isFinite(conn._lmLastCursorY) ? 'held' : false;
    }

    window._lmMergeDescriptors(LM, {
        /* Legacy cursor calls retain their false/void contract; an action explicitly asks for
         * 'sent', 'held' or false. A throttled periodic call can never qualify as action aim. */
        sendPosition(cell, target2, specialcommand, periodic, forAction): false | void | 'sent' | 'held' {
            /* _lmKeep: this send is a movement of the controlled main player, its offset is what
             * "Keep moving" runs on by once it is inactive (distX/Y) */
            var cursorX, cursorY, _lmKeep = false, _lmBlurHold = false, _lmCommitAim = false, _lmAimAttempt = 0;
            var _lmAimSock = this.socket, _lmAimGen = this._connectSeq || 0, _lmAimLife = this._lmLife || 0,
                _lmAimKey = this.protocolKey, _lmAimFocus = window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0;
            /* inactive while the focus is on a unit (lmMbFocused: a focus left on a unit gone is
             * moved on first, so it is never a number this player and the roster disagree on) */
            var _lmIdle = !!window.multiboxPlayerEnabled && (typeof lmMbFocused !== 'function' || lmMbFocused() !== this) && !window.multiboxFollowMouse && !window.autoPlay;
            /* Replay Studio cursor overlay: the mouse target in world space (at most 10/s), only while
             * the mouse steers this player (inactive, it holds or runs on: the mouse aims at a unit) */
            if (window._lmRecLive && this.play && this === window.legendmod && !_lmIdle) window._lmRecCur(this.cursorX, this.cursorY);
            if (forAction && (periodic || !this.play || this.socket !== _lmAimSock ||
                (this._connectSeq || 0) !== _lmAimGen || (this._lmLife || 0) !== _lmAimLife ||
                (window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0) !== _lmAimFocus)) return false;
            if (this.isSocketOpen() && this._lmConnIs('live') && (this.clientKey || !legendmod.integrity)) {
                if (_lmIdle) {
                    /* switched away during its own crazy double split (window._lmLockBy.to): its aim
                     * stays held, as a unit's (spect.js _lmAimHeld), until that split ends */
                    if (window.lockPosition && window._lmLockBy && window._lmLockBy.to === this) return forAction ? heldAim(this) : false;
                    /* Server-space view centre (viewXTrue is client space; mirrored maps differ). */
                    var _viewServerX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.viewXTrue) : this.viewXTrue;
                    var _viewServerY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.viewYTrue) : this.viewYTrue;
                    /* no view centre yet (no view or own cell since the connection): nothing to
                     * hold or run from; NaN went out as (0, 0) and the cells ran to the corner */
                    if (!Number.isFinite(_viewServerX) || !Number.isFinite(_viewServerY)) return false;
                    /* "Inactive players" (lmMbInactiveMode, as the inactive units in spect.js
                     * sendCursor): Keep moving runs on by the offset of the last aim, Move to last
                     * target goes to that aim's point (_lmAimPt, server space: Rotate Map and the
                     * camera do not move it) only while it is of this life and connection, else it
                     * holds; Stay still holds; Pause holds too (the unit holds on Pause as well):
                     * it kept running. */
                    var _lmMode = lmMbInactiveMode(), _lmPt = this._lmAimPt;
                    if (!this.pause && _lmMode === 'target' && _lmPt && this.play && _lmPt.life === (this._lmLife || 0) && _lmPt.gen === (this._connectSeq || 0)) {
                        /* the same point every tick (no new send beyond what a hold sends) */
                        cursorX = _lmPt.x;
                        cursorY = _lmPt.y;
                    } else if (!this.pause && _lmMode === 'move' && Number.isFinite(this.distX) && Number.isFinite(this.distY)) {
                        //cursorX = this.playerX + this.distX;
                        //cursorY = this.playerY + this.distY;
                        cursorX = _viewServerX + this.distX;
                        cursorY = _viewServerY + this.distY;
                    } else {
                        /* Inactive main player holds position. cursorX/Y used to stay
                         * undefined here and were sent as (0,0): cells ran to the corner. */
                        cursorX = _viewServerX;
                        cursorY = _viewServerY;
                    }
                } else if ((LM.dance || window.followStraight) && !this.lineSplitActive) {
                    /* (a running line split keeps its locked cursor over these) */
                    let d = ~~((Date.now() / 40) % 8),
                        distance = 50000;
                    /* from P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with
                     * "View on middle of the players" sits between the players (the line went the wrong way) */
                    var _lmOp = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
                    var _lmOx = _lmOp ? _lmOp.x : this.playerX, _lmOy = _lmOp ? _lmOp.y : this.playerY;
                    if (window.followStraight) {
                        /* Snap to the nearest of the 8 directions (0 up, 1 up-right, 2 right,
                         * 3 down-right, 4 down, 5 down-left, 6 left, 7 up-left). The sign-only
                         * test could only reach the diagonals: straight needed dx or dy == 0.
                         * Cursor on the cell: keep the last direction (it used the dance clock). */
                        var _lmLdx = this.cursorX - _lmOx, _lmLdy = this.cursorY - _lmOy;
                        if (_lmLdx || _lmLdy) {
                            d = (Math.round(Math.atan2(_lmLdy, _lmLdx) / (Math.PI / 4)) + 10) % 8;
                            this._lmLineDir = d;
                        } else if (this._lmLineDir !== undefined) {
                            d = this._lmLineDir;
                        }
                    }
                    switch (d) {
                        case 7:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy - distance;
                            break;
                        case 6:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy;
                            break;
                        case 5:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy + distance;
                            break;
                        case 4:
                            cursorX = _lmOx;
                            cursorY = _lmOy + distance;
                            break;
                        case 3:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy + distance;
                            break;
                        case 2:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy;
                            break;
                        case 1:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy - distance;
                            break;
                        case 0:
                            cursorX = _lmOx;
                            cursorY = _lmOy - distance;
                            break;
                        default:
                            cursorX = this.cursorX;
                            cursorY = this.cursorY;
                            break;
                    }
                    cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(cursorX) : cursorX; //Sonia3
                    cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(cursorY) : cursorY; //Sonia3	
                    /* Keep moving (distX/Y, server space) runs on where the player was going: the
                     * Limit position / dance aim that went out, not the cursor (it kept the offset
                     * from before Limit position, so the inactive main cell turned off its line) */
                    _lmKeep = true;
                } else {
                    //if (specialcommand) {
                    //console.log('hi')
                    //cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.cursorX) : this.cursorX; //Sonia3
                    //cursorY=9999;					
                    //}
                    /* the hold of a crazy double split pressed for this player (window._lmLockBy.to;
                     * one pressed for a unit you switched away from holds that unit, not this one).
                     * It holds autoplay's aim too (#129: your own input first; autoplay sent its next
                     * point between the two splits, and its split or eject after it) */
                    if (window.lockPosition && (!window._lmLockBy || !window._lmLockBy.to || window._lmLockBy.to === this)) {
                        /* no log here: it ran every frame for 40 ms per crazy double split */
                        return forAction ? heldAim(this) : false;
                    }
                    if (!window.autoPlay) {
                        _lmBlurHold = !!(this.play && !this.pause && window.application && window.application._lmWindowBlur);
                        if (_lmBlurHold) {
                            /* #186 NO FOCUS (C): hold active P1 at its own stationary centre while unfocused without mutating keep-moving/target aim */
                            var _lmHoldOp = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
                            var _lmHoldX = _lmHoldOp ? _lmHoldOp.x : (Number.isFinite(this.viewXTrue) ? this.viewXTrue : this.playerX);
                            var _lmHoldY = _lmHoldOp ? _lmHoldOp.y : (Number.isFinite(this.viewYTrue) ? this.viewYTrue : this.playerY);
                            if (!Number.isFinite(_lmHoldX) || !Number.isFinite(_lmHoldY)) {
                                return forAction ? heldAim(this) : false;
                            }
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmHoldX) : _lmHoldX;
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmHoldY) : _lmHoldY;
                        } else {
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.cursorX) : this.cursorX; //Sonia3
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.cursorY) : this.cursorY; //Sonia3
                            /* a free spectate follow (leaderboard / clicked player) wins over teammate targeting */
                            var _lmSpFol = !this.play && this.isFreeSpectate && (this._lmSpecLb != null || !!this._lmSpecCell);
                            /* Spectator director (LMexpress/modules/director.js): the point its camera looks at, local
                             * coordinates like the follows below; null while it leaves the camera alone (always while
                             * playing, and while one of the follows below runs) */
                            var _lmDirP = !this.play && this.isFreeSpectate && this === window.legendmod && window.LMDirector && window.LMDirector.enabled ? window.LMDirector.camPoint(this) : null;
                            if (_lmDirP) {
                                cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmDirP.x) : _lmDirP.x;
                                cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmDirP.y) : _lmDirP.y;
                            }
                            else if (!this.play && this.targeting && !_lmSpFol || this.pause) {
                                /* targetX/Y are local (rotated) coordinates: translate like the cursor. */
                                cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.targetX) : this.targetX;
                                cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.targetY) : this.targetY;
                            }
                            /* free spectate following a leaderboard player: ghost cells are local
                             * (rotated) coordinates like targetX/Y, so translate the same way */
                            else if (this._lmSpecLb != null) {
                                /* the ghost of the followed row's player, or his last place (_lmSpecLbGhost) */
                                var _lmSpG = this._lmSpecLbGhost();
                                if (_lmSpG) {
                                    cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmSpG.x) : _lmSpG.x;
                                    cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmSpG.y) : _lmSpG.y;
                                } else this._lmSpecLbCheck(); /* left free spectate, spawned or index gone: stop */
                            }
                            /* free spectate following a clicked player: the mass-weighted
                             * centre of its visible cells, local coordinates like the ghost cells above */
                            else if (this._lmSpecCell) {
                                var _lmSpC = this._lmSpecCellPos();
                                if (_lmSpC) {
                                    cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmSpC.x) : _lmSpC.x;
                                    cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmSpC.y) : _lmSpC.y;
                                }
                            }
                        }
                    }
                    //autoplay handling
                    else if (!specialcommand) {
                        //if (typeof cell != "undefined") { //when used, autoplay not working as expected
                        //if (target2 && Object.keys(target2).length == 0) {
                        /* calcTarget's escape / chase / feed point (target2, world coords) wins
                         * per axis over the nearest food: split and eject went toward the food */
                        var _apT2X = target2 && Number.isFinite(target2.x);
                        var _apT2Y = target2 && Number.isFinite(target2.y);
                        if (cell || _apT2X || _apT2Y) {
                            /* _apT2X / _apT2Y: target2 is there */
                            var _apX = _apT2X ? Number(/** @type {LmApTarget} */ ((target2) as LmApTarget).x) : (cell ? cell.x : this.playerX);
                            var _apY = _apT2Y ? Number(/** @type {LmApTarget} */ ((target2) as LmApTarget).y) : (cell ? cell.y : this.playerY);
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_apX) : _apX; //Sonia3
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_apY) : _apY; //Sonia3
                            // var cursorX = cell.x;
                            //var cursorY = cell.y;
                            //} else if (target2){
                        } else {
                            return forAction ? heldAim(this) : false;
                            //cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(target2.x) : target2.x; //Sonia3
                            //cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(target2.y) : target2.y; //Sonia3
                            //var cursorX = target2.x;
                            //var cursorY = target2.y;
                        }
                        //}
                    }
                    /* Keep distX/distY in server space, matching cursorX/cursorY. Pause and unfocused hold are holds
                     * of the player, not a direction: Keep moving goes on with the one from before (#186). */
                    _lmKeep = !this.pause && !_lmBlurHold;
                }
                /* The periodic timer now runs every 40 ms (the official client's rate). An unchanged
                 * cursor is skipped only if it went out less than 35 ms ago: with "< 40", timer
                 * jitter (a tick after 39 ms) skipped every other resend while the mouse rested.
                 * A moving cursor, splits, feeds and other direct calls still go out at once. */
                var _lmCursorNow = Date.now();
                if (periodic && cursorX === this._lmLastCursorX && cursorY === this._lmLastCursorY &&
                    _lmCursorNow - (this._lmLastCursorAt || 0) < 35) {
                    return;
                }
                /* #125 NET-02 / #186 NO FOCUS: an inactive hold or unfocused stationary hold goes again only as a 1 s keepalive;
                 * a changed target goes at once. Not while bots run. */
                if (periodic && (_lmIdle || _lmBlurHold) && this._lmLastCursorGen === (this._connectSeq || 0) && this._lmLastCursorLife === (this._lmLife || 0) &&
                    this._lmLastCursorK === this.protocolKey && (Number(cursorX) | 0) === (Number(this._lmLastCursorX) | 0) &&
                    (Number(cursorY) | 0) === (Number(this._lmLastCursorY) | 0) && _lmCursorNow - (this._lmLastCursorAt || 0) < 1000 &&
                    !(window.userBots.startedBots && window.userBots.isAlive)) {
                    return;
                }
                /* #125 NET-01: the browser still holds 16 KiB or more for this socket: the timer's aim
                 * waits for the next tick (computed again then); a direct aim (split, feed) goes */
                if (periodic && lmAimBackpressure(this.socket)) return;
                /* _lmCommitAim: the packet was queued on the open socket (#125 NET-03: every protocol
                 * through lmSendViewBytes / sendBuffer / sendMessage, a closed socket, a false or a
                 * thrown send is no commit: no last-sent aim, time, keep-moving offset or point) */
                var _lmSendX = Number(cursorX), _lmSendY = Number(cursorY);
                /* A direct action must not send toward NaN/undefined coerced to (0,0), or
                 * continue after a synchronous cursor hook changed its owner. */
                if (forAction && (!Number.isFinite(_lmSendX) || !Number.isFinite(_lmSendY) ||
                    this.socket !== _lmAimSock || (this._connectSeq || 0) !== _lmAimGen ||
                    (this._lmLife || 0) !== _lmAimLife || this.protocolKey !== _lmAimKey ||
                    (window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0) !== _lmAimFocus || !this.play)) return false;
                var _lmAimAttempt = (this._lmAimAttemptSeq = (this._lmAimAttemptSeq || 0) + 1);
                // Sigmally: cursor position via qe[16] + Int32 x,y + UInt32 0
                if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                    var sigBuf = new ArrayBuffer(13);
                    var sigDv = new DataView(sigBuf);
                    sigDv.setUint8(0, this.sigOpcodeMap[16]);
                    sigDv.setInt32(1, _lmSendX, true);
                    sigDv.setInt32(5, _lmSendY, true);
                    sigDv.setUint32(9, 0, true);
                    _lmCommitAim = this.isSocketOpen() && lmSendViewBytes(this.socket, sigDv);
                } else if (this.serverType === 'senpa') {
                    // Senpa: opcode 20 + spectate(u8) + [unitId(u8) if !spectate] + x(i32) + y(i32)
                    var isSpec = this._senpaSpectate ? (this._senpaSpecMode || 1) : 0;
                    var senpaBufLen = isSpec ? 10 : 11; // 1+1+4+4 or 1+1+1+4+4
                    var senpaBuf = new ArrayBuffer(senpaBufLen);
                    var senpaDv = new DataView(senpaBuf);
                    var so = 0;
                    senpaDv.setUint8(so, 20); so += 1;
                    senpaDv.setUint8(so, isSpec); so += 1;
                    if (!isSpec) { senpaDv.setUint8(so, 0); so += 1; } // unitId = 0
                    senpaDv.setInt32(so, _lmSendX, true); so += 4;
                    senpaDv.setInt32(so, _lmSendY, true);
                    _lmCommitAim = this.isSocketOpen() && lmSendViewBytes(this.socket, senpaDv);
                } else if (this.serverType === 'garix') {
                    // Garix: mouse packet includes tabID at bytes 1-2
                    // Server uses message.length to pick precision: 11=Int16, 15=Int32, 23=Float64
                    var gv = this.createView(15); // 15 bytes → server reads Int32
                    gv.setUint8(0, 16);
                    gv.setUint16(1, this.garixTabID1 || 0, true);
                    gv.setInt32(3, _lmSendX, true);
                    gv.setInt32(7, _lmSendY, true);
                    // bytes 11-14 unused padding (server only checks length)
                    _lmCommitAim = this.sendBuffer(gv) === true;
                } else {
                    var view = this.createView(13);
                    view.setUint8(0, 16);
                    view.setInt32(1, _lmSendX, true);
                    view.setInt32(5, _lmSendY, true);
                    view.setUint32(9, /** @type {number} */ ((this.protocolKey) as number), true); /* none (null): 0 */
                    _lmCommitAim = this.sendMessage(view) === true;
                }
                /* the committed-aim token of the role timing (profiler-net.js): queued (1) or not (0) */
                if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.aim(this, _lmCommitAim ? 1 : 0);
                if (_lmCommitAim && (this._lmAimCommitSeq || 0) < _lmAimAttempt && this.socket === _lmAimSock && (this._connectSeq || 0) === _lmAimGen &&
                    (this._lmLife || 0) === _lmAimLife && this.protocolKey === _lmAimKey) {
                    this._lmAimCommitSeq = _lmAimAttempt;
                    this._lmLastCursorSocket = _lmAimSock;
                    this._lmLastCursorX = cursorX;
                    this._lmLastCursorY = cursorY;
                    this._lmLastCursorAt = _lmCursorNow;
                    this._lmLastCursorK = this.protocolKey;
                    this._lmLastCursorGen = this._connectSeq || 0;
                    this._lmLastCursorLife = this._lmLife || 0;
                    if (_lmKeep) {
                        /* the aim that goes out now, minus the view centre; only finite values (no
                         * view centre yet: the last offset stays) */
                        var _lmKdx = _lmSendX - (window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.viewXTrue) : this.viewXTrue);
                        var _lmKdy = _lmSendY - (window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.viewYTrue) : this.viewYTrue);
                        if (Number.isFinite(_lmKdx) && Number.isFinite(_lmKdy)) {
                            this.distX = _lmKdx;
                            this.distY = _lmKdy;
                        }
                        /* Move to last target: the aim itself, in this socket's raw server space as it
                         * goes out (Rotate Map and the camera do not change it), with the life and
                         * connection it belongs to; only while the main player lives. Its own field:
                         * _lmLastCursorX/Y and targetX/Y are written by other sends too. */
                        if (this.play && typeof cursorX === 'number' && typeof cursorY === 'number' && Number.isFinite(cursorX) && Number.isFinite(cursorY)) {
                            var _lmAp = this._lmAimPt || (this._lmAimPt = { x: 0, y: 0, life: 0, gen: 0 });
                            _lmAp.x = cursorX;
                            _lmAp.y = cursorY;
                            _lmAp.life = this._lmLife || 0;
                            _lmAp.gen = this._connectSeq || 0;
                        }
                    }
                }
            }
            if (window.userBots.startedBots && window.userBots.isAlive) {
                /* The bots get the mouse in the player's server frame, centred on the map and in canonical
                   units (scale = 14142.135623730952 / map width, _lmOnServerBorder): undo a Rotate map /
                   teammate mirror first, or every bot followed the mirrored point. Each bot maps it into
                   its own frame (centre, scale + its own mirror, opcode 10 below). */
                var _lmBv = window.legendmod.vector[window.legendmod.vnr];
                window.userBots.mouseX = ((_lmBv[0] ? this.translateX(this.cursorX) : this.cursorX) - window.userBots.offsetX) * (window.userBots.scaleX || 1);
                window.userBots.mouseY = ((_lmBv[1] ? this.translateY(this.cursorY) : this.cursorY) - window.userBots.offsetY) * (window.userBots.scaleY || 1);
                window.connectionBots.send(window.buffers.mousePosition(window.userBots.mouseX, window.userBots.mouseY))
            }
            if (forAction) return _lmCommitAim && this._lmAimAttemptSeq === _lmAimAttempt && this._lmAimCommitSeq === _lmAimAttempt &&
                this.socket === _lmAimSock &&
                (this._connectSeq || 0) === _lmAimGen && (this._lmLife || 0) === _lmAimLife &&
                this.protocolKey === _lmAimKey && this.play && this.isSocketOpen() && this._lmConnIs('live') &&
                (window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0) === _lmAimFocus ? 'sent' : false;
        },
        /*            sendAccessToken(t, e, i) {
                        if (!this['accessTokenSent']) {
                            i || (i = 102);
                            for (var s = t.length, o = this.clientVersionString.length, a = [i, 8, 1, 18, s + o + 23, 1, 8, 10, 0x52, s + o + 18, 1, 8, e, 18, o + 8, 8, 5, 18, o], n = 0; n < o; n++) a.push(this.clientVersionString.charCodeAt(n));
                            for (a.push(24, 0, 32, 0, 26, s + 3, 1, 10, s, 1), n = 0; n < s; n++) a.push(t.charCodeAt(n));
                            a = new Uint8Array(a);
                            var r = new DataView(a['buffer']);
                            this.sendMessage(r);
                        }
                    }, */
        //8, 1, 18, 23, 8, 112, 130, 7, 18, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104
        //[102, 8, 1, 18, 215, 9, 8, 10, 82, 210, 9, 8, 4, 18, 15, 8, 5, 18, 7, 51, 46, 49, 49, 46, 49, 54, 24, 0, 32, 0, 26, 188, 9, 10, 185, 9, 101, 121, 74, 104, 98, 71, 99, 105, 79, 105, 74, 83, 85, 122, 73, 49, 78, 105, 73, 115, 73, 109, 116, 112, 90, 67, 73, 54, 73, 109, 70, 106, 90, 71, 69, 122, 78, 106, 66, 109, 89, 106, 77, 50, 89, 50, 81, 120, 78, 87, 90, 109, 79, 68, 78, 104, 90, 106, 103, 122, 90, 84, 69, 51, …]
        sendAccessToken(shapes, options, oW) {
            // Removed legendmod.integrity guard — auth tokens should always
            // be sent, even on private servers. Integrity only gates
            // recaptcha/client key, not social login.
            /*
             * Send the login token at most once per connection (same rule as
             * Delta). setNick() calls master.login() on every Play/respawn;
             * re-sending the token on an already-authenticated agar.io socket
             * gets the session disconnected. The flag is reset by connect()
             * and by master.logout().
             */
            if (!shapes || typeof shapes !== 'string') {
                return false;
            }
            var _authSeq = this._connectSeq || 0;
            if (this.accessTokenSent && (this._lmAuthSentSeq === undefined || this._lmAuthSentSeq === _authSeq)) {
                return false;
            }
            if (!this.isSocketOpen()) {
                return false;
            }
            /* The agar.io login token is only for agar.io and Expanding Land; never send it
             * (unencrypted) to Imsolo, Agar2, Garix, Sigmally, Senpa or private servers. */
            /* Expanding Land (also when only its beacon said so) only on an Expanding Land host:
             * any server can send the beacon. */
            if (!(this.serverType === 'agario' || ((this.serverType === 'expandingland' || this.isLegendWorld) && this._lmElTokenHost === true))) {
                return false;
            }
            /* sendMessage() silently drops packets until the 241 key exists. */
            if (this.connectionIntegrity && !this.clientKey) {
                return false;
            }
            if (!oW) {
                oW = 102;
            }
            /* Expanding Land keys the account on a "SID:" prefix and otherwise hashes the
             * token itself. A Google id_token is reissued every session/hour, so Google
             * progress was stored under a new account each time. Send the token's stable
             * subject as SID, raw like the Discord login (_lw_sendLogin102):
             * "SID:<sub>\n<token>". No NAME: line (it would be the user's real name). */
            if (options === 4 && oW === 102 && (this.serverType === 'expandingland' || this.isLegendWorld)) {
                var _lmGSub = '';
                try {
                    var _lmJwtPart = (String(shapes).split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
                    while (_lmJwtPart.length % 4) _lmJwtPart += '=';
                    var _lmJwtBin = atob(_lmJwtPart);
                    var _lmJwtBytes = new Uint8Array(_lmJwtBin.length);
                    for (var _lmJ = 0; _lmJ < _lmJwtBin.length; _lmJ++) _lmJwtBytes[_lmJ] = _lmJwtBin.charCodeAt(_lmJ);
                    var _lmClaims: { sub?: unknown } | null = JSON.parse(new TextDecoder().decode(_lmJwtBytes));
                    _lmGSub = _lmClaims && _lmClaims.sub != null ? String(_lmClaims.sub) : '';
                } catch (e) {
                    _lmGSub = '';
                }
                /* The server keeps at most 30 SID bytes; a Google subject is 21 digits. */
                if (/^[0-9]{1,30}$/.test(_lmGSub)) {
                    var _lmHead = 'SID:' + _lmGSub + '\n';
                    var _lmView = this.createView(1 + _lmHead.length + shapes.length);
                    _lmView.setUint8(0, 102);
                    var _lmPos = 1;
                    for (var _lmH = 0; _lmH < _lmHead.length; _lmH++) _lmView.setUint8(_lmPos++, _lmHead.charCodeAt(_lmH));
                    for (var _lmT = 0; _lmT < shapes.length; _lmT++) _lmView.setUint8(_lmPos++, shapes.charCodeAt(_lmT) & 0xFF);
                    if (this.sendMessage(_lmView) === false) return false;
                    this.accessTokenSent = true;
                    this._lmAuthSentSeq = _authSeq;
                    this._lmAuthSendSerial = (this._lmAuthSendSerial || 0) + 1;
                    return true;
                }
            }
            var curr = shapes.length;
            var count = this.clientVersionString.length;
            /** @type {number[] | Uint8Array} the bytes, then the Uint8Array made of them */
            var data: number[] | Uint8Array = [oW, 8, 1, 18];
            //this.writeUint32(data, curr + count + 23);
            application.writeUint32(data, curr + count + 23);
            data.push(8, 10, 82);
            application.writeUint32(data, curr + count + 18);
            //this.writeUint32(data, curr + count + 18);
            data.push(8, options, 18, count + 8, 8, 5, 18, count);
            var prev = 0;
            for (; prev < count; prev++) {
                data.push(this.clientVersionString.charCodeAt(prev));
            }
            data.push(24, 0, 32, 0, 26);
            application.writeUint32(data, curr + 3);
            //this.writeUint32(data, curr + 3);
            data.push(10);
            application.writeUint32(data, curr);
            //this.writeUint32(data, curr);
            prev = 0;
            for (; prev < curr; prev++) {
                data.push(shapes.charCodeAt(prev));
            }
            //console.log(data); 
            data = new Uint8Array(data);
            var raw_basefont = new DataView(data.buffer);
            if (this.sendMessage(raw_basefont) === false) return false;
            this.accessTokenSent = true;
            this._lmAuthSentSeq = _authSeq;
            /* which login this socket answers: a type-11 reply inflating across a newer send belongs to the older one */
            this._lmAuthSendSerial = (this._lmAuthSendSerial || 0) + 1;
            return true;
        },
        sendFbToken(token) {
            //                console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Facebook token: " + token);
            this.sendAccessToken(token, 2);
        },
        sendGplusToken(token) {
            //                console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Google Plus token: " + token);
            //this.sendAccessToken(token, 3);
            this.sendAccessToken(token, 4);
        },
        sendRecaptcha(token) {
            var v2 = this._lmV2CaptchaReq;
            if (v2) {
                if (v2.settled || (this._connectSeq || 0) !== v2.seq || this.socket !== v2.sock) {
                    v2.settled = true;
                    window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                    this._lmCaptchaDone = null;
                    return;
                }
                v2.settled = true;
            }
            if (typeof token !== 'string' || !token) {
                var emptyAuthDone = this._lmCaptchaDone;
                if (emptyAuthDone) {
                    this._lmCaptchaDone = null;
                    emptyAuthDone(false);
                }
                return;
            }
            var view = this.createView(2 + token.length);
            view.setUint8(0, 86);
            for (var length = 0; length < token.length; length++) view.setUint8(1 + length, token.charCodeAt(length));
            view.setUint8(token.length + 1, 0);
            var sent = this.sendMessage(view);
            /* the captcha (opcode 85) of a pending Quick Respawn is answered: its spawn is waited for again */
            var authDone = this._lmCaptchaDone;
            if (authDone) {
                this._lmCaptchaDone = null;
                authDone(sent !== false);
            }
        },
    });
    window._lmCore_ws_aim_auth = true;
})();
