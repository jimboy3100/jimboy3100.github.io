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
const WebSocket = require('ws'),
    { murmur2 } = require('murmurhash-js'),
    core = (() => { try { return require('./botcore'); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') return require('../botcore'); throw e; } })(),
    { fetchUpdateText } = require('./update-check'),
    logger = require("./logger.js"),
    config = require('./config.json');

const tagged = fn => (...args) => fn('[SERVER]:', ...args)
const server = core.createServer({
    WebSocket,
    murmur2,
    // handshakeTimeout: a game server that never answers the upgrade does not hold a bot for ever
    socketOptions: { origin: 'https://agar.io', handshakeTimeout: 10000 },
    log: { good: tagged(logger.good), warn: tagged(logger.warn), error: tagged(logger.error) }
})

async function checkUpdate() {
    if (!config.server.update) {
        logger.error('[SERVER]: Update is false!')
        return
    }
    let data
    try {
        data = await fetchUpdateText(config.server.link)
    } catch (e) {
        logger.error('[SERVER]: Update check failed:', e.message)
        return
    }
    try {
        const requesterConfig = JSON.parse(data)
        if (!requesterConfig || !requesterConfig.server || typeof requesterConfig.server.version !== 'string') {
            throw new Error('Missing update version')
        }
        if (config.server.version < requesterConfig.server.version) {
            logger.warn('[SERVER]: A new update was found!')
            logger.warn('[SERVER]: Download -> https://jimboy3100.github.io/LMexpress/bots/agario-bots2')
        } else {
            logger.good('[SERVER]: No updates found!')
        }
    } catch (e) {
        logger.error('[SERVER]: Update check: invalid response:', e.message)
    }
}

function start(port = config.server.port) {
    logger.warn(`[SERVER]: If error occurs on port ${port} try 8083 on config.json and websocket`);
    checkUpdate()
    logger.good(`[SERVER]: Running version ${config.server.version} on port ${port}`)
    const host = config.server.host || '127.0.0.1'
    return new WebSocket.Server({ host, port, verifyClient: info => core.isAllowedOrigin(info.origin, config.server.allowNoOrigin === true) }).on('connection', server.onUserConnection)
}

module.exports = Object.assign({}, server, { isAllowedOrigin: core.isAllowedOrigin, start })

if (require.main === module) start()
