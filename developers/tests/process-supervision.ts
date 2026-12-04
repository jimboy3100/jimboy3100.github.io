/* lib/process-supervision (the child supervision of the opt-in Expanding Land runners, #114 AH) with
 * real but harmless Node subprocesses only: no game server, browser, socket or network. A fixture
 * server exit fails a pending or a successful run even at code 0; spawn failures settle without an
 * unhandled rejection; cleanup awaits the actual exit, is idempotent and settles every child. */
'use strict';
import assert = require('node:assert/strict');
import cp = require('node:child_process');
import events = require('node:events');
import crypto = require('node:crypto');
import os = require('node:os');
import path = require('node:path');
import h = require('./lib/process-supervision');

const children: h.ChildWatch[] = [];
const missing = path.join(os.tmpdir(), 'lm-no-such-executable-' + crypto.randomBytes(8).toString('hex'));
let cases = 0;
async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
    await fn();
    cases++;
    console.log('  ok  ' + name);
}
function spawn(source: string): h.ChildWatch {
    const watch = h.watchChild(cp.spawn(process.execPath, ['-e', source], { stdio: ['ignore', 'pipe', 'pipe'] }));
    children.push(watch);
    return watch;
}
function spawnMissing(): h.ChildWatch {
    const watch = h.watchChild(cp.spawn(missing, []));
    children.push(watch);
    return watch;
}
async function ready(watch: h.ChildWatch): Promise<h.ChildWatch> {
    const out = watch.child.stdout;
    assert(out, 'child stdout missing');
    await h.deadline(events.once(out, 'data'), 5000, 'ready');
    return watch;
}
function errorCode(error: Error | undefined): unknown {
    return error && 'code' in error ? (error as NodeJS.ErrnoException).code : undefined;
}
/* Windows has no SIGTERM handler semantics: kill() terminates, so only the termination is asserted there */
function terminated(exit: h.Exit, signal: NodeJS.Signals): void {
    if (process.platform === 'win32') assert(exit.signal !== null || exit.code !== null, 'child not terminated');
    else assert.equal(exit.signal, signal);
}
const idle = 'console.log("READY");setInterval(()=>{},1000);';

async function main(): Promise<void> {
    await check('normal zero exit', async () => {
        const w = spawn('process.exit(0)');
        assert.deepEqual(await h.deadline(w.done, 5000, 'exit'), { code: 0, signal: null });
    });
    await check('nonzero exit', async () => {
        const w = spawn('process.exit(7)');
        assert.equal((await w.done).code, 7);
        assert.throws(() => w.assertAlive('fixture'), /exit 7/);
    });
    await check('late attachment to an exited process', async () => {
        const c = cp.spawn(process.execPath, ['-e', 'process.exit(4)']);
        await events.once(c, 'exit');
        const w = h.watchChild(c);
        children.push(w);
        assert.equal((await w.done).code, 4);
    });
    await check('spawn failure settles without an unhandled rejection', async () => {
        const w = spawnMissing();
        assert.equal(errorCode((await w.done).error), 'ENOENT');
        assert.equal(errorCode(await w.failed), 'ENOENT');
        assert.throws(() => w.assertAlive('fixture'), /ENOENT/);
    });
    await check('successful task with a living server', async () => {
        const w = await ready(spawn(idle));
        assert.equal(await h.whileServerAlive(w, Promise.resolve(42), 1000), 42);
        await h.stopChild(w);
    });
    await check('server exit 0 rejects a successful smoke that is still running', async () => {
        const w = spawn('setTimeout(()=>process.exit(0),100)');
        const smoke = spawn('setTimeout(()=>process.exit(0),1000)');
        await assert.rejects(h.whileServerAlive(w, smoke.done, 5000), /Child stopped: exit 0/);
        assert.equal((await smoke.done).code, 0);
    });
    await check('nonzero server exit rejects a pending smoke', async () => {
        const w = spawn('process.exit(9)');
        await assert.rejects(h.whileServerAlive(w, new Promise<never>(() => undefined), 5000), /exit 9/);
    });
    await check('an already dead server cannot accept an immediate success', async () => {
        const w = spawn('process.exit(0)');
        await w.done;
        await assert.rejects(h.whileServerAlive(w, Promise.resolve(0), 1000), /stopped/i);
    });
    await check('a smoke failure is preserved', async () => {
        const w = await ready(spawn(idle));
        await assert.rejects(h.whileServerAlive(w, Promise.reject(Error('smoke failure')), 1000), /smoke failure/);
        await h.stopChild(w);
    });
    await check('timeout fails a pending task', async () => {
        const w = await ready(spawn(idle));
        await assert.rejects(h.whileServerAlive(w, new Promise<never>(() => undefined), 25), /Timeout: fixture run/);
        await h.stopChild(w);
    });
    await check('deadline resolves', async () => assert.equal(await h.deadline(Promise.resolve('ok'), 500, 'test'), 'ok'));
    await check('deadline rejects with the task reason', async () =>
        assert.rejects(h.deadline(Promise.reject(Error('reason')), 500, 'test'), /reason/));
    await check('invalid timeouts are refused', () => {
        for (const t of [0, -1, NaN, Infinity, 1.5, 2147483648])
            assert.throws(() => h.deadline(Promise.resolve(), t, 'test'), /Invalid timeout/);
    });
    await check('normal termination awaits the actual exit', async () => {
        const w = await ready(spawn(idle));
        terminated(await h.stopChild(w, 1000, 1000), 'SIGTERM');
        assert(w.current());
        assert(w.child.exitCode !== null || w.child.signalCode !== null, 'exit not observed on the child');
    });
    await check('cleanup of an exited child is idempotent', async () => {
        const w = spawn('process.exit(0)');
        const e = await w.done;
        assert.deepEqual(await h.stopChild(w), e);
        assert.deepEqual(await h.stopChild(w), e);
    });
    if (process.platform !== 'win32') {
        await check('a SIGTERM-resistant child escalates to SIGKILL', async () => {
            const w = await ready(spawn('process.on("SIGTERM",()=>{});' + idle));
            assert.equal((await h.stopChild(w, 50, 2000)).signal, 'SIGKILL');
        });
    }
    await check('concurrent cleanup settles every child', async () => {
        const a = await ready(spawn(idle)), b = await ready(spawn(idle));
        await h.stopChildren([a, b]);
        assert(a.current() && b.current());
    });
    await check('cleanup of a failed spawn is safe', async () => {
        const w = spawnMissing();
        assert.equal(errorCode((await h.stopChild(w, 50, 1000)).error), 'ENOENT');
    });
    await check('empty cleanup', () => h.stopChildren([]));
}
void (async (): Promise<void> => {
    try {
        await main();
    } finally {
        await h.stopChildren(children);
    }
})().then(() => {
    console.log('process-supervision: ' + cases + ' cases passed');
}, (error: unknown) => {
    console.error('FAIL process-supervision:', error);
    process.exitCode = 1;
});
