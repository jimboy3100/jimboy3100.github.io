// Fast variant of server.js (no update check, console logging, port from config.json).
// Same bots as server.js: the bot session, captcha handling, cipher and AI are in
// botcore.js (shared with server.js and Legend Mod's browser bots).
import WebSocket = require('ws');
import murmurhash = require('murmurhash-js');

interface BotFastConfig {
    server: {
        port: number;
        host?: string;
        allowNoOrigin?: boolean;
    };
}
interface BotFastControlWs {
    readyState: number;
    send(data: ArrayBuffer | Uint8Array): void;
    on(event: string, listener: (...args: unknown[]) => void): void;
}
interface BotFastCoreModule {
    isAllowedOrigin(origin: string | undefined, allowNoOrigin?: boolean): boolean;
    createServer(options: {
        WebSocket: typeof WebSocket;
        murmur2: (str: string, seed: number) => number;
        socketOptions: { origin: string; handshakeTimeout: number };
        log: {
            good(...args: unknown[]): void;
            warn(...args: unknown[]): void;
            error(...args: unknown[]): void;
        };
    }): {
        onUserConnection(ws: BotFastControlWs): void;
        onUserClose(ws: BotFastControlWs): void;
        handleUserMessage(ws: BotFastControlWs, data: unknown): void;
    };
}

let core: BotFastCoreModule;
try {
    core = require('./botcore') as BotFastCoreModule;
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        core = require('../botcore') as BotFastCoreModule;
    } else {
        throw e;
    }
}

const config = require('./config.json') as BotFastConfig;

const PORT = config.server.port;

const tagged = (...args: unknown[]): void => console.log('[SERVER]', ...args);
const server = core.createServer({
    WebSocket,
    murmur2: murmurhash.murmur2,
    // handshakeTimeout: a game server that never answers the upgrade does not hold a bot for ever
    socketOptions: { origin: 'https://agar.io', handshakeTimeout: 10000 },
    log: { good: tagged, warn: tagged, error: tagged }
});

function start(port: number = PORT) {
    console.log('[SERVER] Server has started. Awaiting user connection...');
    // config.json server.host: 127.0.0.1 (this computer only) unless set; a VPS sets "0.0.0.0"
    const host = config.server.host || '127.0.0.1';
    const wss = new WebSocket.Server({
        host,
        port,
        verifyClient: (info: { origin?: string }) => core.isAllowedOrigin(info.origin, config.server.allowNoOrigin === true)
    }).on('connection', server.onUserConnection);
    wss.on('error', (err: Error) => {
        console.error('[SERVER] WebSocket server error:', err.message);
        process.exit(1);
    });
    return wss;
}

const exported = Object.assign({}, server, { isAllowedOrigin: core.isAllowedOrigin, start });
export = exported;

if (require.main === module) start();
