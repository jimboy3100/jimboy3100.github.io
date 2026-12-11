// These bots are working with www.jimboy3100.github.io extension or agar.io
// version 1.3 version B
// creator Jimboy3100

// Url https://repl.it/@legendmod/party-bots
// Websocket wss://party-bots--legendmod.repl.co

// By comparing Url and Websocket, imagine how your websocket should below
// If repl.it not loading, wait or make a new repo. Sometimes repl.it bugs
// TLS: the native update check verifies the certificate.
// Do NOT globally disable TLS via process.env.
// Listens on config.json server.host (default 127.0.0.1, this computer only); a VPS sets "0.0.0.0".
//
// The bots themselves (session, captcha, cipher, AI) are in botcore.js, the same file
// Legend Mod runs in the browser for its browser bots. This file adds the WebSocket
// server for the client, the allowed origins and the update check.
import WebSocket = require('ws');
import murmurhash = require('murmurhash-js');
import updateCheck = require('./update-check');
import logger = require('./logger.js');

interface BotWsServerConfig {
    server: {
        port: number;
        host?: string;
        update?: boolean;
        link: string;
        version: string;
        allowNoOrigin?: boolean;
    };
}
interface BotControlWs {
    readyState: number;
    send(data: ArrayBuffer | Uint8Array): void;
    on(event: string, listener: (...args: unknown[]) => void): void;
}
interface BotServerCoreModule {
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
        onUserConnection(ws: BotControlWs): void;
        onUserClose(ws: BotControlWs): void;
        handleUserMessage(ws: BotControlWs, data: unknown): void;
    };
}

let core: BotServerCoreModule;
try {
    core = require('./botcore') as BotServerCoreModule;
} catch (e) {
    if (e && (e as { code?: string }).code === 'MODULE_NOT_FOUND') {
        core = require('../botcore') as BotServerCoreModule;
    } else {
        throw e;
    }
}
const config = require('./config.json') as BotWsServerConfig;

const tagged = (fn: (...args: unknown[]) => void) => (...args: unknown[]): void => fn('[SERVER]:', ...args);
const server = core.createServer({
    WebSocket,
    murmur2: murmurhash.murmur2,
    // handshakeTimeout: a game server that never answers the upgrade does not hold a bot for ever
    socketOptions: { origin: 'https://agar.io', handshakeTimeout: 10000 },
    log: { good: tagged(logger.good), warn: tagged(logger.warn), error: tagged(logger.error) }
});

function isNewerVersion(current: string, remote: string): boolean {
    const a = current.split('.').map((p) => parseInt(p, 10) || 0);
    const b = remote.split('.').map((p) => parseInt(p, 10) || 0);
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
        const av = a[i] || 0, bv = b[i] || 0;
        if (av !== bv) return bv > av;
    }
    return false;
}

async function checkUpdate(): Promise<void> {
    if (!config.server.update) {
        logger.error('[SERVER]: Update is false!');
        return;
    }
    let data: string;
    try {
        data = await updateCheck.fetchUpdateText(config.server.link);
    } catch (e) {
        logger.error('[SERVER]: Update check failed:', (e as Error).message);
        return;
    }
    try {
        const requesterConfig = JSON.parse(data) as { server?: { version?: unknown } } | null;
        if (!requesterConfig || !requesterConfig.server || typeof requesterConfig.server.version !== 'string') {
            throw new Error('Missing update version');
        }
        if (isNewerVersion(config.server.version, requesterConfig.server.version)) {
            logger.warn('[SERVER]: A new update was found!');
            logger.warn('[SERVER]: Download -> https://jimboy3100.github.io/LMexpress/bots/agario-bots2');
        } else {
            logger.good('[SERVER]: No updates found!');
        }
    } catch (e) {
        logger.error('[SERVER]: Update check: invalid response:', (e as Error).message);
    }
}

function start(port: number = config.server.port) {
    logger.warn(`[SERVER]: If error occurs on port ${port} try 8083 on config.json and websocket`);
    checkUpdate();
    logger.good(`[SERVER]: Running version ${config.server.version} on port ${port}`);
    const host = config.server.host || '127.0.0.1';
    const wss = new WebSocket.Server({
        host,
        port,
        verifyClient: (info: { origin?: string }) => core.isAllowedOrigin(info.origin, config.server.allowNoOrigin === true)
    }).on('connection', server.onUserConnection);
    wss.on('error', (err: Error) => {
        logger.error('[SERVER]: WebSocket server error:', err.message);
        process.exit(1);
    });
    return wss;
}

const exported = Object.assign({}, server, { isAllowedOrigin: core.isAllowedOrigin, start });
export = exported;

if (require.main === module) start();
