// Packet cipher and LZ4 decoder: botcore.js (shared with Legend Mod's browser bots).
interface BotAlgorithmModule {
    rotateEncryptionKey(key: number): number;
    rotateBufferBytes(buffer: Uint8Array, key: number): Uint8Array;
    uncompressBuffer(input: Uint8Array, output: Uint8Array): Uint8Array | number;
}
let algorithmCore: { algorithm: BotAlgorithmModule };
try {
    algorithmCore = require('./botcore') as { algorithm: BotAlgorithmModule };
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        algorithmCore = require('../botcore') as { algorithm: BotAlgorithmModule };
    } else {
        throw e;
    }
}
export = algorithmCore.algorithm;
