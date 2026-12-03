// Little-endian packet reader: botcore.js (shared with Legend Mod's browser bots).
interface BotReaderCtor {
    new (buffer: Uint8Array): {
        buffer: Uint8Array;
        view: DataView;
        byteOffset: number;
        readUint8(): number;
        readUint16(): number;
        readInt32(): number;
        readUint32(): number;
        readDouble(): number;
        readString(): string;
    };
}
let readerCore: { Reader: BotReaderCtor };
try {
    readerCore = require('./botcore') as { Reader: BotReaderCtor };
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        readerCore = require('../botcore') as { Reader: BotReaderCtor };
    } else {
        throw e;
    }
}
export = readerCore.Reader;
