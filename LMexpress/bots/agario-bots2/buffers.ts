// Packets to the game server, as Node Buffers. The packets themselves are built by
// botcore.js (shared with Legend Mod's browser bots).
interface BotBuffersCore {
    buffers: {
        toBytes(value: unknown): Uint8Array;
        protocolVersion(version: number): Uint8Array;
        clientVersion(version: number): Uint8Array;
        spawn(name: unknown, token?: unknown): Uint8Array;
        spawn2(name: unknown): Uint8Array;
        captchaV3(token: unknown): Uint8Array;
        move(x: number, y: number, key: number): Uint8Array;
    };
}
let buffersCore: BotBuffersCore;
try {
    buffersCore = require('./botcore') as BotBuffersCore;
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        buffersCore = require('../botcore') as BotBuffersCore;
    } else {
        throw e;
    }
}

const toBuffer = (bytes: Uint8Array): Buffer => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const wrap = <Args extends unknown[]>(fn: (...args: Args) => Uint8Array): ((...args: Args) => Buffer) =>
    (...args: Args): Buffer => toBuffer(fn(...args));

export = {
    toBytes: wrap(buffersCore.buffers.toBytes),
    protocolVersion: wrap(buffersCore.buffers.protocolVersion),
    clientVersion: wrap(buffersCore.buffers.clientVersion),
    spawn: wrap(buffersCore.buffers.spawn),
    spawn2: wrap(buffersCore.buffers.spawn2),
    captchaV3: wrap(buffersCore.buffers.captchaV3),
    move: wrap(buffersCore.buffers.move)
};
