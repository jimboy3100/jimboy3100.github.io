'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import http = require('node:http');
import events = require('node:events');
const { test, before, after } = nodeTest;
const { once } = events;

interface UpdateCheckMod {
    fetchUpdateText(url: string, opts?: { timeoutMs?: number; maxBytes?: number }): Promise<string>;
}
const { fetchUpdateText } = require('../../LMexpress/bots/agario-bots2/update-check') as UpdateCheckMod;

const payload = '{"server":{"version":"1.0.11"}}';
let server: http.Server | undefined;
let base = '';

before(async () => {
    server = http.createServer((req, res) => {
        switch (req.url) {
        case '/ok': res.end(payload); break;
        case '/redirect': res.writeHead(302, { Location: '/ok' }).end(); break;
        case '/loop': res.writeHead(302, { Location: '/loop' }).end(); break;
        case '/invalid-redirect': res.writeHead(302).end(); break;
        case '/missing': res.writeHead(404).end('not found'); break;
        case '/large': res.writeHead(200, { 'Content-Length': 128 }).end('a'.repeat(128)); break;
        case '/stream': res.write('a'.repeat(64)); res.end('b'.repeat(64)); break;
        case '/partial':
            res.writeHead(200, { 'Content-Length': 128 });
            res.write('partial');
            setImmediate(() => res.destroy());
            break;
        case '/headers-timeout': break;
        case '/body-timeout': res.writeHead(200); res.write('partial'); break;
        default: res.writeHead(500).end();
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Expected listening address');
    base = 'http://127.0.0.1:' + addr.port;
});
after(async () => {
    if (!server) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
});

test('native updater reads the response and follows relative redirects', async () => {
    assert.equal(await fetchUpdateText(base + '/ok'), payload);
    assert.equal(await fetchUpdateText(base + '/redirect'), payload);
});
test('native updater rejects failed HTTP status and invalid or excessive redirects', async () => {
    await assert.rejects(fetchUpdateText(base + '/missing'), /404/);
    await assert.rejects(fetchUpdateText(base + '/invalid-redirect'), /redirect/);
    await assert.rejects(fetchUpdateText(base + '/loop'), /redirect/);
});
test('native updater limits declared and streamed response sizes', async () => {
    await assert.rejects(fetchUpdateText(base + '/large', { maxBytes: 64 }), /too large/);
    await assert.rejects(fetchUpdateText(base + '/stream', { maxBytes: 64 }), /too large/);
});
test('native updater rejects an interrupted response', async () => {
    await assert.rejects(fetchUpdateText(base + '/partial'));
});
test('native updater enforces a deadline before and after response headers', async () => {
    for (const route of ['/headers-timeout', '/body-timeout']) {
        await assert.rejects(fetchUpdateText(base + route, { timeoutMs: 200 }));
    }
});
test('native updater rejects unsupported schemes and embedded credentials', async () => {
    await assert.rejects(fetchUpdateText('file:///update.json'), /protocol/);
    await assert.rejects(fetchUpdateText(base.replace('://', '://user:pass@') + '/ok'), /Credentials/);
});

/* botcore.js (the bots of server.js and Legend Mod's browser bots): what a bot makes of the cells it sees */
interface CoreEntity { id: number; name: string; size: number }
interface CoreAggregate { x: number; y: number; size: number; biggestCellsize: number; smallestCellsize: number }
interface CoreBot {
    cellsIDs: number[];
    viewportEntities: Record<number, CoreEntity>;
    updateViewportEntities(reader: unknown): void;
    getClosestEntity(type: 'upperhand', bot: CoreAggregate): { distance: number; entity: CoreEntity | null };
    destroy(): void;
}
interface BotCoreMod {
    Reader: new (buffer: Uint8Array) => unknown;
    createServer(opts: { WebSocket: unknown }): { Bot: new () => CoreBot; user: { nickName: string } };
}
const botCore = require('../../LMexpress/bots/botcore') as BotCoreMod;
/* a bot's game socket that never connects (the test feeds the packets itself) */
class FakeGameSocket {
    readyState = 0;
    onopen: unknown = null;
    onmessage: unknown = null;
    onerror: unknown = null;
    onclose: unknown = null;
    send(): void { /* never open */ }
    close(): void { this.readyState = 3; }
}
/* opcode 16's body: no eat records, the cells (a name only when given), no remove records */
function cellUpdate(cells: Array<{ id: number; x: number; y: number; size: number; name?: string }>): Uint8Array {
    const bytes: number[] = [0, 0];
    const u32 = (v: number): void => { bytes.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); };
    for (const c of cells) {
        u32(c.id); u32(c.x); u32(c.y);
        bytes.push(c.size & 255, c.size >> 8, c.name === undefined ? 0 : 8);
        if (c.name !== undefined) { for (const ch of c.name) bytes.push(ch.charCodeAt(0)); bytes.push(0); }
    }
    u32(0);
    bytes.push(0, 0);
    return new Uint8Array(bytes);
}
test('botcore keeps the name the game server sends only with a cell\'s first appearance', () => {
    const server = botCore.createServer({ WebSocket: FakeGameSocket });
    const bot = new server.Bot();
    try {
        bot.updateViewportEntities(new botCore.Reader(cellUpdate([{ id: 7, x: 100, y: 0, size: 60, name: 'Me' }])));
        bot.updateViewportEntities(new botCore.Reader(cellUpdate([{ id: 7, x: 110, y: 0, size: 61 }])));
        assert.equal(bot.viewportEntities[7]?.name, 'Me');
        /* so the player's own cell (sendMode nick) stays no victim of a bot's split */
        server.user.nickName = 'Me';
        bot.cellsIDs = [1];
        const own: CoreAggregate = { x: 0, y: 0, size: 150, biggestCellsize: 150, smallestCellsize: 150 };
        assert.equal(bot.getClosestEntity('upperhand', own).entity, null);
    } finally {
        bot.destroy();
    }
});
test('botcore: a bot of one cell never takes that cell for the victim of its split', () => {
    const server = botCore.createServer({ WebSocket: FakeGameSocket });
    const bot = new server.Bot();
    try {
        bot.updateViewportEntities(new botCore.Reader(cellUpdate([
            { id: 1, x: 0, y: 0, size: 150, name: 'bot' }, { id: 7, x: 200, y: 0, size: 60, name: 'other' }])));
        bot.cellsIDs = [1];
        const own: CoreAggregate = { x: 0, y: 0, size: 150, biggestCellsize: 150, smallestCellsize: 150 };
        assert.equal(bot.getClosestEntity('upperhand', own).entity?.id, 7);
    } finally {
        bot.destroy();
    }
});
