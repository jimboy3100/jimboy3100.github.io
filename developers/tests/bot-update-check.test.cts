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
