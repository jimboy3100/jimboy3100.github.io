// @ts-check
/* ws-codec.js — Client version and key, ping timer, message decompression.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-aim-auth.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        setClientVersion(version, string) {

            if (window.disableIntegrity != true) { //
                this.clientVersion = version;
                this.clientVersionString = string;
                var tempooo
                if (window.getLatestconfigVersion) tempooo = "v" + window.getLatestconfigVersion

                console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Versions: client:', version, string, "x-proto:", this.xsupportprotoversion, "protocol:", this.protocolVersion, "config:", tempooo, "configId:", window.getLatestID);
            } //
            else { //
                this.clientVersion = 0;
                this.clientVersionString = string;
                console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Client version:', version, string); //
            } //
        },
        generateClientKey(ip, options) {
            /* no server URL (ws null: closed meanwhile) is a failed key, not a missing one: the opcode
             * 241 caller closes the socket on a throw (its reconnect runs), a null key would leave it
             * silent (sendMessage sends nothing without a key) until the server times it out */
            if (ip == null) throw new Error('generateClientKey: no server URL');
            if (!ip.length || !options.byteLength) {
                return null;
            }
            var x = lmGenerateClientKey(ip, options);
            window.generatedClientKey = x;
            return x;
        },
        /* the packet cipher (runtime-globals.js lmShiftKey / lmShiftMessage, the same as a Spect's);
         * window.disableIntegrity == true turns it off on this connection only: the bytes go as
         * they are and the next key is 0 (setClientVersion then sends client version 0) */
        "shiftKey": function (key) {
            return lmShiftKey(key, window.disableIntegrity == true);
        },
        "shiftMessage": function (view, key, write) {
            return lmShiftMessage(view, key, write, window.disableIntegrity == true);
        },
        //https://github.com/pierrec/node-lz4/blob/master/lib/binding.js
        pingTimer() {
            if (!this.pingUsed) {
                this.pingUsed = 0;
            }
            if (!this.pingArray) {
                this.pingArray = [];
            }
            if (this.pingTime) {
                this.ping = Date.now() - this.pingTime
            }
            this.pingTime = Date.now();
            this.pingUsed++;
            this.pingArray.push(this.ping);
            if (this.pingUsed === 99) {
                //console.log('standardDeviation - usePopulation', standardDeviation(this.pingArray, true));
                console.log('standardDeviation', this.pingArray.stDev());
                this.pingArray = [];
                this.pingUsed = 0;
            }
        },
        decompressMessage(message) {
            const buffer = window.buffer.Buffer;

            if (!message ||
                !message.buffer ||
                typeof message.byteLength !== "number") {
                throw new TypeError(
                    "Invalid compressed packet object"
                );
            }

            const messageBuffer =
                new buffer(
                    message.buffer,
                    message.byteOffset || 0,
                    message.byteLength
                );

            const MAX_COMPRESSED_PACKET_SIZE =
                8 * 1024 * 1024;

            const MAX_DECOMPRESSED_PACKET_SIZE =
                32 * 1024 * 1024;

            const MAX_COMPRESSION_RATIO =
                256;

            if (messageBuffer.length < 6) {
                throw new RangeError(
                    "Compressed packet is too short"
                );
            }

            if (messageBuffer.length >
                MAX_COMPRESSED_PACKET_SIZE) {
                throw new RangeError(
                    "Compressed packet exceeds size limit"
                );
            }

            const outputSize =
                messageBuffer.readUInt32LE(1);

            const compressedSize =
                messageBuffer.length - 5;

            if (!Number.isSafeInteger(outputSize) ||
                outputSize <= 0 ||
                outputSize >
                MAX_DECOMPRESSED_PACKET_SIZE) {
                throw new RangeError(
                    "Invalid decompressed packet size"
                );
            }

            if (compressedSize <= 0 ||
                outputSize >
                compressedSize *
                MAX_COMPRESSION_RATIO) {
                throw new RangeError(
                    "Invalid compressed packet ratio"
                );
            }

            /* ── LZ4 WASM decoder (1.3 KB inline) ── */
            if (!window._lz4wasm) {
                /* One-time async init — first packet
                 * uses JS fallback, then WASM takes over */
                if (!window._lz4wasmLoading) {
                    window._lz4wasmLoading = true;
                    var WASM_B64 = "AGFzbQEAAAABDgNgAABgAAF/YAJ/fwF/AwUEAAEBAgUDAQAgBk4LfwFBgIjUAAt/AEGACAt/AEGAiNAAC38AQYCI0AALfwBBgIjUAAt/AEGACAt/AEGAiNQAC38AQYCAgAELfwBBAAt/AEEBC38AQYCABAsH6AEPBm1lbW9yeQIAEV9fd2FzbV9jYWxsX2N0b3JzAAALZ2V0X3NyY19wdHIAAQtnZXRfZHN0X3B0cgACEGx6NF9kZWNvZGVfYmxvY2sAAwxfX2Rzb19oYW5kbGUDAQpfX2RhdGFfZW5kAwILX19zdGFja19sb3cDAwxfX3N0YWNrX2hpZ2gDBA1fX2dsb2JhbF9iYXNlAwULX19oZWFwX2Jhc2UDBgpfX2hlYXBfZW5kAwcNX19tZW1vcnlfYmFzZQMIDF9fdGFibGVfYmFzZQMJFV9fd2FzbV9maXJzdF9wYWdlX2VuZAMKCvoEBAIACwgAQYCIgIAACwgAQYCIkIAAC+IEAQh/AkACQCAAQQFODQBBACECDAELQQAhA0EAIQIDQCACIQQgA0EBaiEFAkACQAJAAkAgA0GAiICAAGotAAAiBkEEdiIHQQ9HDQBBDyEHIAUhCANAIAcgCEGAiICAAGotAAAiAmohByAIQQFqIgUhCCACQf8BRg0ADAILCyAGQRBJDQELQX8hAiAHIARqIgkgAUoNAyAHIAVqIgggAEoNAyAHQQFIDQAgB0UNASAEQYCIkIAAaiAFQYCIgIAAaiAH/AoAAAwBCyAEIQkgBSEICwJAIAggAEgNACAJDwtBfyECIAhBAmoiAyAASg0BIAhBgIiAgABqLwAAIgRFDQECQAJAIAZBD3EiCEEPRg0AIAhBBGohBwwBC0ETIQcgAyEIA0AgByAIQYCIgIAAai0AACIFaiEHIAhBAWoiAyEIIAVB/wFGDQALCyAJIARrIgRBAEgNASAHIAlqIAFKDQEgB0EBIAdBAUobIghBA3EhBQJAAkAgB0EETg0AIAkhAgwBCyAIQfz///8HcSEGQQAhCANAIAkgCGoiAkGAiJCAAGogBCAIaiIHQYCIkIAAai0AADoAACACQYGIkIAAaiAHQYGIkIAAai0AADoAACACQYKIkIAAaiAHQYKIkIAAai0AADoAACACQYOIkIAAaiAHQYOIkIAAai0AADoAACAGIAhBBGoiCEcNAAsgCSAIaiECIAQgCGohBAsCQCAFRQ0AIARBgIiQgABqIQgDQCACQYCIkIAAaiAILQAAOgAAIAhBAWohCCACQQFqIQIgBUF/aiIFDQALCyADIABIDQALCyACCwBtBG5hbWUAEA9sejRfZGVjb2RlLndhc20BQAQAEV9fd2FzbV9jYWxsX2N0b3JzAQtnZXRfc3JjX3B0cgILZ2V0X2RzdF9wdHIDEGx6NF9kZWNvZGVfYmxvY2sHEgEAD19fc3RhY2tfcG9pbnRlcgA4CXByb2R1Y2VycwEMcHJvY2Vzc2VkLWJ5AQxVYnVudHUgY2xhbmcRMjEuMS44ICg2dWJ1bnR1MSkAlAEPdGFyZ2V0X2ZlYXR1cmVzCCsLYnVsay1tZW1vcnkrD2J1bGstbWVtb3J5LW9wdCsWY2FsbC1pbmRpcmVjdC1vdmVybG9uZysKbXVsdGl2YWx1ZSsPbXV0YWJsZS1nbG9iYWxzKxNub250cmFwcGluZy1mcHRvaW50Kw9yZWZlcmVuY2UtdHlwZXMrCHNpZ24tZXh0";
                    try {
                        var bin = Uint8Array.from(
                            atob(WASM_B64),
                            function(c) {
                                return c.charCodeAt(0);
                            }
                        );
                        WebAssembly.instantiate(
                            bin.buffer, {}
                        ).then(function(result) {
                            var exp = /** @type {LmLz4Exports} */ ((/** @type {unknown} */ (((result.instance.exports)) as unknown)) as LmLz4Exports); /* WASM_B64's exports */
                            window._lz4wasm = {
                                decode: exp.lz4_decode_block,
                                srcPtr: exp.get_src_ptr(),
                                dstPtr: exp.get_dst_ptr(),
                                mem: new Uint8Array(
                                    exp.memory.buffer
                                )
                            };
                            /* LZ4 WASM init success (silent) */
                        }).catch(function(e) {
                            console.warn(
                                '[LZ4] WASM init failed, using JS fallback:', e
                            );
                        });
                    } catch (e) {
                        console.warn(
                            '[LZ4] WASM load failed:', e
                        );
                    }
                }
            }

            var src = new Uint8Array(
                message.buffer,
                (message.byteOffset || 0) + 5,
                compressedSize
            );

            /* ── Try WASM path ── */
            var wasm = window._lz4wasm;
            if (wasm &&
                compressedSize <= 262144 &&
                outputSize <= 1048576) {
                wasm.mem.set(src, wasm.srcPtr);
                var decoded = wasm.decode(
                    compressedSize, outputSize
                );
                /* A short decode means truncated/corrupt input: the zero tail
                 * would be parsed as phantom cell records. */
                if (decoded === outputSize) {
                    var out = new Uint8Array(outputSize);
                    out.set(
                        wasm.mem.subarray(
                            wasm.dstPtr,
                            wasm.dstPtr + decoded
                        )
                    );
                    return new buffer(out.buffer);
                }
                throw new RangeError(
                    "LZ4 WASM decompression failed"
                );
            }

            /* ── JS fallback (typed arrays) ── */
            var dst = new Uint8Array(outputSize);
            var sPos = 0, dPos = 0;
            var sEnd = compressedSize;

            while (sPos < sEnd) {
                var token = src[sPos++];

                var litLen = token >>> 4;
                if (litLen === 15) {
                    var addByte;
                    do {
                        if (sPos >= sEnd) {
                            throw new RangeError(
                                "LZ4: truncated literal length"
                            );
                        }
                        addByte = src[sPos++];
                        litLen += addByte;
                    } while (addByte === 255);
                }
                if (sPos + litLen > sEnd || dPos + litLen > outputSize) {
                    throw new RangeError(
                        "LZ4: literal run out of bounds"
                    );
                }
                if (litLen > 0) {
                    dst.set(
                        src.subarray(sPos, sPos + litLen),
                        dPos
                    );
                    sPos += litLen;
                    dPos += litLen;
                }
                if (sPos >= sEnd) break;
                if (sPos + 2 > sEnd) {
                    throw new RangeError(
                        "LZ4: truncated match offset"
                    );
                }

                var offset =
                    src[sPos] | (src[sPos + 1] << 8);
                sPos += 2;
                if (offset === 0) {
                    throw new RangeError(
                        "LZ4: zero match offset"
                    );
                }
                /* A corrupt packet must be rejected, not decoded into garbage
                 * (a negative matchPos wraps around in subarray()). */
                if (offset > dPos) {
                    throw new RangeError(
                        "LZ4: match offset beyond decoded data"
                    );
                }

                var matchLen = (token & 0xF) + 4;
                if ((token & 0xF) === 15) {
                    var addByte2;
                    do {
                        if (sPos >= sEnd) {
                            throw new RangeError(
                                "LZ4: truncated match length"
                            );
                        }
                        addByte2 = src[sPos++];
                        matchLen += addByte2;
                    } while (addByte2 === 255);
                }
                if (dPos + matchLen > outputSize) {
                    throw new RangeError(
                        "LZ4: match run out of bounds"
                    );
                }

                var matchPos = dPos - offset;
                if (offset >= matchLen) {
                    dst.set(
                        dst.subarray(
                            matchPos,
                            matchPos + matchLen
                        ),
                        dPos
                    );
                    dPos += matchLen;
                } else {
                    var mEnd = dPos + matchLen;
                    while (dPos < mEnd) {
                        dst[dPos++] = dst[matchPos++];
                    }
                }
            }

            if (dPos !== outputSize) {
                throw new RangeError(
                    "LZ4 decompression failed"
                );
            }
            return new buffer(dst.buffer);
        },
    });
    window._lmCore_ws_codec = true;
})();
