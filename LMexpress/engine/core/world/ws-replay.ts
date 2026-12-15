// @ts-check
/* ws-replay.js — Replay functions of the main connection.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-lifecycle.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        replayfunctions() {
            var _rfHost = typeof _lmAddrParts === 'function'
                ? _lmAddrParts(this.ws || '').host
                : String(this.ws || '').replace(/^[a-z]+:\/\//i, '').split(/[/?#:]/)[0].toLowerCase();
            var _rfIsReplay = _rfHost === 'imsolo.pro.replay' || this._lmConnState === 'replay';
            var _rfIsPractice = this._lmConnState === 'practice' || (typeof this.ws === 'string' && this.ws.indexOf('lm-practice:') === 0);
            /* a live server was joined: the replay is left (Replay Studio ends its session at once:
             * the recording's skins go before the live cells come, replayStop 'left', the pause flag,
             * and the one watched last is not kept from the memory budget as the playing one): the
             * one leave owner, replay/replay-runtime.js lmReplayLeave (Practice's start uses it too) */
            if (this.ws && !_rfIsReplay && typeof lmReplayLeave === 'function') lmReplayLeave(this);
            /* Use authoritative connection identity for replay/practice/excluded-port detection and live
             * slot naming (application.serverToken for this.ws, else this.ws), redacting room tickets. */
            var _rfImsolo2109 = typeof this.ws === 'string' && _rfHost === 'imsolo.pro' &&
                /^(?:wss?:\/\/)?imsolo\.pro:2109(?:\/|$)/i.test(this.ws);
            var _rfExcluded = _rfIsReplay || _rfIsPractice || _rfImsolo2109;
            if (!_rfExcluded) {
                var _lmTok = (window.application && window.application.ws === this.ws && window.application.serverToken)
                    ? String(window.application.serverToken)
                    : String(this.ws || '');
                if (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) _lmTok = _lmTok.split('?')[0];
                if (!_lmTok) {
                    window.temporaryRecordedProtocol = null;
                    lmSetRecLive(false, 'unrecorded');
                    return;
                }
                /* every connect attempt opened a new slot: 5 failed reconnects pushed every real
                 * recording out of the list of 5. A slot that got almost nothing (10 packets or
                 * fewer, hidden in the replay list anyway) is dropped first. */
                var _lmPrevArena = window.temporaryRecordedProtocol;
                if (_lmPrevArena && window.RecordedProtocol[_lmPrevArena] && window.RecordedProtocol[_lmPrevArena].length <= 10 &&
                    lmRecCanEvict(_lmPrevArena, true)) {
                    lmRecDrop(_lmPrevArena, true);
                }
                /* Sigmally and Senpa: no recording (not in LM_REPLAY_PROTOCOLS: onMessage reads their
                 * packets, never handleMessage, which records and plays back). No slot either, so
                 * nothing of this game (skins, nick, Studio samples, Death recap links) goes to the
                 * recording before; Replay Studio and the Death recap say there are no replays. */
                if (typeof this.serverType === 'string' && window.LM_REPLAY_PROTOCOLS && window.LM_REPLAY_PROTOCOLS.indexOf(/** @type {LmReplayProtocol} indexOf is the membership test */ ((this.serverType) as LmReplayProtocol)) === -1) {
                    window.temporaryRecordedProtocol = null;
                    lmSetRecLive(false, 'no replay protocol');
                    return;
                }
                if (window.RecordedArenasSpecifications[_lmTok]) {
                    /* Fallback when all 9 numbered slots are taken, so an older recording is never overwritten. */
                    window.temporaryRecordedProtocol = _lmTok + '(' + Date.now() + ')'
                    for (var i = 1; i < 10; i++) {
                        if (!window.RecordedArenasSpecifications[_lmTok + '(' + i + ')']) {
                            window.temporaryRecordedProtocol = _lmTok + '(' + i + ')'
                            break;
                        } else {

                        }
                    }
                } else {
                    window.temporaryRecordedProtocol = _lmTok
                }
                window.catholicCalculator = 0
                window._lmRecSlotBytes = 0
                /* memory budget (window._lmRecBudgetCheck): not full, checked from the 11th packet on */
                window._lmRecFull = false
                window._lmRecChkAt = 0
                window.RecordedProtocol[window.temporaryRecordedProtocol] = []
                /* Replay Studio times and samples (see window._lmRecM) */
                lmSetRecLive(true, 'recording');
                /* cf 1: the cursor is kept in server coordinates (window._lmRecCur, #229 R1) */
                window.RecordedProtocol[window.temporaryRecordedProtocol]._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: [], s: [], e: [], c: [], cf: 1 };
                /* the server's protocol, so a replay is read the same way whatever its file is called */
                if (window.LM_REPLAY_PROTOCOLS && window.LM_REPLAY_PROTOCOLS.indexOf(/** @type {LmReplayProtocol} */ ((this.serverType) as LmReplayProtocol)) !== -1) /* undefined: not in it */ window.RecordedProtocol[window.temporaryRecordedProtocol]._lm!.p = this.serverType!;
                /* Dying Light at the start (window._lmRecDl): nothing when it is off */
                if (typeof window._lmRecDl === 'function') window._lmRecDl();
                window.RecordedProtocolArenas.push(window.temporaryRecordedProtocol)
                window.RecordedArenasSpecifications[window.temporaryRecordedProtocol] = [Date.now(), application.gameMode, application.region, window.ogarcopythelb ? window.ogarcopythelb.nick : ''] /* the nick box as setPlayerSettings took it; the spawn writes the sent one (app-ppv7.js) */
                /* At most 5 in memory, a safety net: the 11th packet of this recording frees the
                 * older ones anyway (window._lmRecKeepLatest, only the latest game is kept). */
                while (window.RecordedProtocolArenas.length > 5) {
                    var _lmOldIdx = -1;
                    for (var _lmJ = 0; _lmJ < window.RecordedProtocolArenas.length - 1; _lmJ++) {
                        var _lmJa = window.RecordedProtocolArenas[_lmJ];
                        if (lmRecCanEvict(_lmJa) && (!window.RecordedProtocol[_lmJa] || window.RecordedProtocol[_lmJa].length <= 10)) { _lmOldIdx = _lmJ; break; }
                    }
                    for (var _lmJ = 0; _lmOldIdx < 0 && _lmJ < window.RecordedProtocolArenas.length - 1; _lmJ++) {
                        if (lmRecCanEvict(window.RecordedProtocolArenas[_lmJ])) { _lmOldIdx = _lmJ; break; }
                    }
                    if (_lmOldIdx < 0 || !lmRecDrop(window.RecordedProtocolArenas[_lmOldIdx])) break;
                }
            } else {
                /* a replay, practice, or an unrecorded connection: clear slot and Studio samples */
                window.temporaryRecordedProtocol = null;
                lmSetRecLive(false, 'replay or practice');
            }


            //}				
        },
    });
    window._lmCore_ws_replay = true;
})();
/* lmSetRecLive: the one writer of window._lmRecLive (centralized-state STATE-14): true only while the
 * main connection is recorded (replayfunctions above), false on a replay, practice, an unrecorded or
 * a closed connection (ws-close.js closeConnection, modules/practice.js setRecording). why: the
 * caller, kept in lmSetRecLive.why for a reader of the last change. */
function lmSetRecLive(on: boolean, why: string): void {
    var w: LmReplayFlagsWrite = window; w._lmRecLive = !!on; lmSetRecLive.why = why;
}
lmSetRecLive.why = 'initial';
lmSetRecLive(false, 'initial'); /* the start value (set in runtime-globals.js before) */
/* lmRecSuspend / lmRecResume: the recording of the main connection set aside by a mode that plays on it unrecorded
 * (Practice: modules/practice.js) and given back when it ends; the recorder's slot (window.temporaryRecordedProtocol)
 * and flag stay written here only (#253 ROOT-A14-05, #266 FX-OTHER-09: Practice wrote both itself). Resume gives
 * the slot and the flag back only while no slot was opened meanwhile: a live connection that replaced the mode keeps
 * its recording whole, its flag too (#253 RECHECK-253-02: the old hold's flag was written over the new recording's). */
interface LmRecHold { slot: string | null | undefined; live: boolean | undefined }
function lmRecSuspend(why: string): LmRecHold {
    var hold: LmRecHold = { slot: window.temporaryRecordedProtocol, live: window._lmRecLive };
    window.temporaryRecordedProtocol = null;
    lmSetRecLive(false, why);
    return hold;
}
function lmRecResume(hold: LmRecHold, why: string): void {
    if (window.temporaryRecordedProtocol != null) return;
    window.temporaryRecordedProtocol = hold.slot;
    lmSetRecLive(!!hold.live, why);
}
