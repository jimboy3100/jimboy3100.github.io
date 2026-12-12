/* Explicitly invoked local integration runner; delegates browser and offline lifecycle to smoke.js. */
import fs = require('node:fs');
import path = require('node:path');
import os = require('node:os');
import http = require('node:http');
import cp = require('node:child_process');
import local = require('./expanding-land-loopback');
import supervision = require('./process-supervision');

export type BrowserScenario = 'base' | 'dense' | 'motion' | 'combat';
interface Scenario { readonly tier: 1 | 3; readonly limit: 75 | 100 }
const SCENARIOS: Readonly<Record<BrowserScenario, Scenario>> = Object.freeze({
    base: { tier: 1, limit: 75 },
    dense: { tier: 3, limit: 100 },
    motion: { tier: 3, limit: 100 },
    combat: { tier: 1, limit: 100 }
});
export function isBrowserScenario(value: string | undefined): value is BrowserScenario {
    return value === 'base' || value === 'dense' || value === 'motion' || value === 'combat';
}
export function scenario(mode: BrowserScenario): Scenario {
    if (!isBrowserScenario(mode)) throw Error('Unknown browser scenario');
    return SCENARIOS[mode];
}
export function prepareProbe(source: string, port: number): string {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid loopback port');
    return source.replace(/ws:\/\/127\.0\.0\.1:\d+/g, 'ws://127.0.0.1:' + port)
        .replace("if(typeof window.play==='function')window.play();else LM.sendNick('LM_BROWSER?');",
            "if(typeof window.play==='function')window.play();else if(typeof A.onPlay==='function')A.onPlay();else LM.sendNick('LM_BROWSER?');");
}
export function prepareNativeProbe(source: string, mode: BrowserScenario, port: number): string {
    if (!isBrowserScenario(mode)) throw Error('Unknown browser scenario');
    const marker = '"__LM_LOCAL_SCENARIO__"';
    if (source.split(marker).length !== 2) throw Error('Missing or duplicate native probe scenario marker');
    const old = 'ws://127.0.0.1:12345';
    if (source.split(old).length !== 2) throw Error('Missing or duplicate native probe loopback marker');
    const prepared = prepareProbe(source.replace(marker, JSON.stringify(mode)), port);
    if (prepared.includes('__LM_LOCAL_SCENARIO__') ||
        (port !== 12345 && prepared.includes(old))) throw Error('Unresolved native probe marker');
    return prepared;
}
function record(value: unknown): Record<string, unknown> | null {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown> : null;
}
export function passed(code: number | null, value: unknown): boolean {
    const result = record(value), probe = record(result?.['probe']), offline = record(result?.['offline']);
    return code === 0 && probe?.['ok'] === true && Array.isArray(result?.['errors']) && result['errors'].length === 0 &&
        offline?.['on'] === true && Array.isArray(offline['nonLocalSockets']) && offline['nonLocalSockets'].length === 0;
}
const MIME: Readonly<Record<string, string>> = {
    '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'
};
function isPublicLocalPath(root: string, file: string): boolean {
    const rel = path.relative(root, file);
    return !!rel && !path.isAbsolute(rel) && !rel.split(path.sep).some(part => part.startsWith('.'));
}
export function staticServer(root: string): http.Server {
    const canonical = fs.realpathSync(root);
    return http.createServer((req, res) => {
        try {
            if (!req.url) throw Error('missing path');
            const requested = path.resolve(canonical, '.' + new URL(req.url, 'http://127.0.0.1').pathname);
            if (!isPublicLocalPath(canonical, requested)) throw Error('private path');
            const file = fs.realpathSync(requested);
            if (!isPublicLocalPath(canonical, file) || !fs.statSync(file).isFile()) throw Error('not found');
            res.writeHead(200, { 'Content-Type': MIME[path.extname(requested)] || 'application/octet-stream',
                'Access-Control-Allow-Origin': '*' });
            const stream = fs.createReadStream(file);
            stream.on('error', () => res.destroy());
            res.on('close', () => stream.destroy());
            stream.pipe(res);
        } catch { if (res.headersSent) res.destroy(); else { res.writeHead(404); res.end(); } }
    });
}
// Probe: the generated native expression of the target checkout (fails closed when missing or invalid).
export async function run(mode: BrowserScenario, repoArg: string, exeArg: string): Promise<number> {
    const selected = scenario(mode), repo = fs.realpathSync(repoArg), exe = fs.realpathSync(exeArg);
    if (!fs.existsSync(path.join(repo, 'developers/tests/smoke.js')) || !fs.statSync(exe).isFile())
        throw Error('Invalid candidate paths');
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-browser-local-'));
    const web = staticServer(repo);
    const children: supervision.ChildWatch[] = [];
    let primary: { error: unknown } | undefined;
    try {
        const webPort = await local.listen(web), port = await local.freePort();
        const world = path.join(out, 'world');
        fs.mkdirSync(world);
        const probeSource = prepareNativeProbe(fs.readFileSync(path.join(repo, 'developers/tests/probes/expanding-land-local.js'), 'utf8'), mode, port);
        fs.writeFileSync(path.join(out, 'probe.js'), probeSource);
        const log = fs.openSync(path.join(out, 'server.log'), 'w');
        let fixture: supervision.ChildWatch;
        try {
            const server = cp.spawn(exe, ['--bind', '127.0.0.1', '--port', String(port), '--bots', '0', '--ephemeral', '--tier', String(selected.tier)], {
                cwd: world, env: { ...process.env, DATA_DIR: world, OMP_NUM_THREADS: '1', ADMIN_PASSWORD: '', DISCORD_CLIENT_SECRET: '' },
                stdio: ['ignore', log, log], windowsHide: true
            });
            fixture = supervision.watchChild(server);
            children.push(fixture);
        } finally { fs.closeSync(log); }
        console.log('OUT=' + out + ' PORT=' + port + ' SERVER=' + fixture.child.pid);
        // A fixture exit (even code 0) or a process error during startup fails the run.
        await supervision.whileServerAlive(fixture, local.sleep(1500), 5000);
        const env: NodeJS.ProcessEnv = { ...process.env,
            SMOKE_BLOCK: 'fonts.googleapis.com,fonts.gstatic.com,cdnjs.cloudflare.com,cdn.jsdelivr.net',
            SMOKE_PROBE_LIMIT: String(selected.limit) };
        delete env['LM_TEST_ONLINE'];
        const child = cp.spawn(process.execPath, ['developers/tests/smoke.js', repo, out, '10',
            'http://127.0.0.1:' + webPort + '/play.html'], { cwd: repo, env, stdio: 'inherit' });
        const smoke = supervision.watchChild(child);
        children.push(smoke);
        const exit = await supervision.whileServerAlive(fixture, smoke.done, 300000);
        if (exit.error) throw exit.error;
        const code = exit.code;
        console.log('SMOKE EXIT', code);
        const resultFile = path.join(out, 'result.json');
        if (!fs.existsSync(resultFile)) return 1;
        const value: unknown = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
        const result = record(value);
        if (result) console.log('RESULT', JSON.stringify({ probe: result['probe'], errors: result['errors'], served: result['served'], offline: result['offline'] }));
        fixture.assertAlive('Fixture server stopped before result acceptance');
        return passed(code, value) ? 0 : 1;
    } catch (error: unknown) {
        primary = { error };
        throw error;
    } finally {
        // Both children and the HTTP server are always stopped; a cleanup failure never hides the run's own error.
        const problems: unknown[] = [];
        try { await supervision.stopChildren(children); } catch (error: unknown) { problems.push(error); }
        if (web.listening) {
            try {
                await supervision.deadline(new Promise<void>((resolve, reject) => {
                    web.close(error => { if (error) reject(error); else resolve(); });
                    web.closeAllConnections();
                }), 5000, 'local HTTP server shutdown');
            } catch (error: unknown) { problems.push(error); }
        }
        if (problems.length)
            throw new AggregateError(primary ? [primary.error, ...problems] : problems, 'Fixture cleanup failed');
    }
}
if (require.main === module) {
    const [mode, repo, exe] = process.argv.slice(2);
    if (!isBrowserScenario(mode) || !repo || !exe) {
        console.error('Usage: node expanding-land-browser-runner.js base|dense|motion|combat LM_REPO ABSOLUTE_SERVER_EXE');
        process.exitCode = 1;
    } else {
        void run(mode, repo, exe).then(code => { process.exitCode = code; }, error => {
            console.error(error); process.exitCode = 1;
        });
    }
}
