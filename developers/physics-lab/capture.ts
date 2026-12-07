/* Legend Physics Lab capture: developer-only classic script, never loaded by the normal client.
 * Captures metadata beside the existing main replay, not a second packet stream.
 * Load it from the developer console of play.html (same origin, the one feature loader):
 *   await window._lmLoader.load('physicsLab', '/developers/physics-lab/capture.js');
 *   const physics = window.LMPhysicsLab.capture;
 * Start before a controlled experiment, stop and export the original full .lm before leaving.
 * window.LMPhysicsLab.createCapture(win) builds a controller for any window-like object
 * (developers/physics-lab/test.js passes a fake one). */
(function () {
    'use strict';
    const MAX_PACKETS = 90000;
    const MAX_INPUTS = 200000;
    const MAX_HASH_BYTES = 110 * 1024 * 1024;

    interface CaptureState {
        conn: LmConnection; socket: WebSocket | null; generation: number | undefined; arr: LmRecording;
        firstIndex: number; lastIndex: number; origin: number; rx: number | null; rxIndex: number | null; reason: string | null;
        endCount: number | null; packetTimes: Array<[number, number]>; inputs: LmPhysicsInput[];
        missingReceiveCount: number;
    }

    function createCapture(win: Window): LmPhysicsCaptureController {
        let state: CaptureState | null = null;
        function detach(s: CaptureState, reason: string): void {
            if (!s.reason) {
                s.reason = reason;
                s.endCount = s.lastIndex + 1;
            }
            if (win.LMPhysicsCapture === hooks) win.LMPhysicsCapture = undefined;
        }
        function valid(conn: LmConnection): CaptureState | null {
            const s = state;
            if (!s || s.reason || conn !== s.conn) return null;
            /* a hook the engine dropped (a hook threw) and the page still holds in a local */
            if (win.LMPhysicsCapture !== hooks) {
                detach(s, 'hook-detached');
                return null;
            }
            if (!win._lmRecLive || conn.socket !== s.socket ||
                conn._connectSeq !== s.generation || conn.serverType !== 'agario' ||
                win.RecordedProtocol?.[String(win.temporaryRecordedProtocol)] !== s.arr) {
                detach(s, 'connection-or-recording-changed');
                return null;
            }
            return s;
        }
        function budgetAvailable(s: CaptureState): boolean {
            if (win._lmRecFull || win._lmRecSlotBytes >= 104857600 || s.arr.length >= MAX_PACKETS) {
                detach(s, 'replay-budget');
                return false;
            }
            return true;
        }
        /* The engine reads window.LMPhysicsCapture once per received message (ws-receive.js: onReceive
         * before decoding, afterReceive in its finally) and once per sent one (ws-actions.js). A message
         * of the main connection was recorded when the recorder's packet index (window.catholicCalculator,
         * packet-dispatcher.js) moved from the index onReceive saw to the next one. */
        const hooks: LmPhysicsTrace = {
            onReceive(conn) {
                const s = valid(conn);
                if (s && budgetAvailable(s)) {
                    s.rx = win.performance.now() - s.origin;
                    s.rxIndex = win.catholicCalculator;
                }
            },
            afterReceive(conn) {
                const s = state;
                if (!s || conn !== s.conn) return;
                const rx = s.rx, index = s.rxIndex;
                s.rx = s.rxIndex = null;
                if (index === null || win.catholicCalculator === index || !valid(conn)) return;
                if (!Number.isInteger(index) || win.catholicCalculator !== index + 1 ||
                    index !== s.lastIndex + 1 || index >= MAX_PACKETS) {
                    detach(s, 'packet-index-discontinuity-or-cap');
                    return;
                }
                s.lastIndex = index;
                if (rx === null || !Number.isFinite(rx) || rx < 0) s.missingReceiveCount++;
                else s.packetTimes.push([index, rx]);
            },
            beforeSend(conn, message) {
                const s = valid(conn);
                if (!s || !budgetAvailable(s) || !message || typeof message.getUint8 !== 'function' || message.byteLength < 1) return null;
                const op = message.getUint8(0);
                if (op === 16 && message.byteLength === 13) {
                    return [win.performance.now() - s.origin, 16, message.getInt32(1, true), message.getInt32(5, true)];
                }
                if ((op === 17 || op === 21) && message.byteLength === 1) {
                    return [win.performance.now() - s.origin, op];
                }
                return null; // Never keep auth, spawn/nick, chat, keys, or other payloads.
            },
            afterSend(conn, input) {
                const s = valid(conn);
                if (!s) return;
                if (s.inputs.length >= MAX_INPUTS) {
                    detach(s, 'input-cap');
                    return;
                }
                s.inputs.push(input);
            }
        };
        function start(): { firstIndex: number } {
            if (state) throw new Error('Stop or discard the previous physics trace first');
            if (win.LMPhysicsCapture) throw new Error('A physics capture is already installed');
            const conn = win.legendmod;
            const key = String(win.temporaryRecordedProtocol);
            const arr = win.RecordedProtocol?.[key];
            if (!win._lmRecLive || !conn || conn.serverType !== 'agario' ||
                !conn.socket || conn.socket.readyState !== 1 || !Array.isArray(arr)) {
                throw new Error('Join an official Agar.io server with live replay recording first');
            }
            if (arr.length >= MAX_PACKETS || win._lmRecFull) throw new Error('Replay recording is full');
            state = {
                conn, socket: conn.socket, generation: conn._connectSeq, arr,
                firstIndex: arr.length, lastIndex: arr.length - 1,
                origin: win.performance.now(), rx: null, rxIndex: null, reason: null, endCount: null,
                packetTimes: [], inputs: [], missingReceiveCount: 0
            };
            win.LMPhysicsCapture = hooks;
            return { firstIndex: state.firstIndex };
        }
        function discard(): void {
            if (state) detach(state, 'discarded');
            state = null;
        }
        async function stop(): Promise<LmPhysicsTraceFile> {
            const s = state;
            if (!s) throw new Error('No physics capture to stop');
            const wasAttached = win.LMPhysicsCapture === hooks;
            detach(s, wasAttached ? 'manual-stop' : 'hook-detached');
            state = null; // release controller reference before hashing; no active hooks.
            /* detach set endCount */
            const n = s.endCount as number;
            if (n <= s.firstIndex) throw new Error('No replay packet was captured');
            // SHA-256 binds this trace to the exact full-replay prefix, including each packet length.
            // Allocated only after capture stops; no extra packet copies during normal gameplay.
            let total = 0;
            for (let i = 0; i < n; i++) {
                const p = s.arr[i];
                if (!p || !Number.isInteger(p.byteLength)) throw new Error('Replay prefix unavailable');
                total += 4 + p.byteLength;
                if (total > MAX_HASH_BYTES) throw new Error('Replay prefix exceeds research hashing budget');
            }
            const bytes = new Uint8Array(total), dv = new DataView(bytes.buffer);
            let at = 0;
            for (let i = 0; i < n; i++) {
                /* checked above: every packet of the prefix is there */
                const p = s.arr[i] as DataView;
                dv.setUint32(at, p.byteLength, true);
                at += 4;
                bytes.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at);
                at += p.byteLength;
            }
            if (!win.crypto?.subtle) throw new Error('SHA-256 requires a secure browser context');
            const hash = new Uint8Array(await win.crypto.subtle.digest('SHA-256', bytes));
            const sha256 = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
            return {
                version: 1, protocol: 'agario', clock: 'performance.now receive callback',
                packetCount: n, firstIndex: s.firstIndex, replayPrefixSha256: sha256,
                reason: s.reason, missingReceiveCount: s.missingReceiveCount,
                packetTimes: s.packetTimes, inputs: s.inputs
            };
        }
        async function download(): Promise<{ packetCount: number; inputs: number; reason: string | null }> {
            const result = await stop();
            const url = win.URL.createObjectURL(new Blob([JSON.stringify(result)], {type:'application/json'}));
            const a = win.document.createElement('a');
            a.href = url;
            a.download = 'legend-physics-' + result.replayPrefixSha256.slice(0, 12) + '.json';
            a.click();
            win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
            return { packetCount: result.packetCount, inputs: result.inputs.length, reason: result.reason };
        }
        function status(): LmPhysicsCaptureStatus {
            if (!state) return { active: false };
            return {
                active: !state.reason && win.LMPhysicsCapture === hooks,
                packets: state.packetTimes.length, inputs: state.inputs.length,
                missingReceiveCount: state.missingReceiveCount, reason: state.reason
            };
        }
        return Object.freeze({ start, stop, download, discard, status });
    }
    window.LMPhysicsLab = Object.freeze({ createCapture, capture: createCapture(window) });
})();
