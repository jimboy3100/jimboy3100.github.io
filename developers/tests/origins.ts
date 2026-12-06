/* Trusted origins: every inline origin list equals its purpose in fixtures/trusted-origins.json, and the
 * Discord login result carries the state's nonce (relay.html sends it, agar-auth.js requires it).
 * node developers/tests/origins.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

interface OriginPurpose { why: string; lists: string[]; origins: string[] }
interface TrustedOriginsFixture { about: string; purposes: Record<string, OriginPurpose> }
const fixture = JSON.parse(read('developers/tests/fixtures/trusted-origins.json')) as TrustedOriginsFixture;

let fail = 0;
const check = (name: string, ok: boolean, info?: string): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (info && !ok ? ' [' + info + ']' : ''));
    if (!ok) fail++;
};

/* the string literals of an array literal body; null when it holds anything but strings and commas */
function literalList(body: string): string[] | null {
    const out: string[] = [];
    const rest = body.replace(/'([^'\\]*)'|"([^"\\]*)"/g, (_m: string, a?: string, b?: string) => { out.push(a !== undefined ? a : b || ''); return ''; });
    return /^[\s,]*$/.test(rest) ? out : null;
}
/* the list a pattern (one capture: the array body) finds exactly once in a file */
function listIn(rel: string, re: RegExp): string[] | null {
    const src = read(rel);
    const all = src.match(new RegExp(re.source, 'g')) || [];
    if (all.length !== 1) return null;
    const m = re.exec(src);
    return m && m[1] !== undefined ? literalList(m[1]) : null;
}
const purpose = (name: string): string[] => {
    const p = fixture.purposes[name];
    if (!p) throw new Error('trusted-origins.json has no purpose ' + name);
    return p.origins;
};
const sorted = (a: string[]): string => a.slice().sort().join(' ');
function sameOrigins(name: string, list: string[] | null, want: string[]): void {
    check(name, !!list && list.length === new Set(list).size && sorted(list) === sorted(want),
        list ? 'list: ' + sorted(list) + ' / fixture: ' + sorted(want) : 'list not found (or not only string literals)');
}

/* ---- fixture shape: the four purposes of the plan, plus the theme message origins ---- */
const names = Object.keys(fixture.purposes);
check('fixture: purposes oauth-result, theme, theme-message, i18n, extension-fetch',
    sorted(names) === sorted(['oauth-result', 'theme', 'theme-message', 'i18n', 'extension-fetch']), names.join(' '));
check('fixture: every origin is an exact https origin, sorted, without duplicates',
    names.every((n) => {
        const o = purpose(n);
        return o.every((x) => /^https:\/\/[a-z0-9.-]+$/.test(x) && new URL(x).origin === x) && sorted(o) === o.join(' ') && new Set(o).size === o.length;
    }));

/* ---- each inline list equals its purpose ---- */
const AUTH = 'LMexpress/engine/core/agar-config/agar-auth.ts';
const RELAY = 'Lc/auth/discord/relay.html';
const BRIDGE = 'lib/lm-theme-bridge.ts';
const I18N = 'developers/i18n/runtime.ts';
sameOrigins('oauth-result: agar-auth.ts accepts the login result from these origins',
    listIn(AUTH, /var trusted = \[([^\]]*)\];/), purpose('oauth-result'));
sameOrigins('oauth-result: relay.html posts the login result to these origins',
    listIn(RELAY, /var trustedOrigins = \[([^\]]*)\];/), purpose('oauth-result'));
sameOrigins('extension-fetch: extension/background.ts allowedOrigins',
    listIn('LMexpress/extension/background.ts', /const allowedOrigins = \[([^\]]*)\];/), purpose('extension-fetch'));
sameOrigins('theme: theme-data.ts ORIGINS',
    listIn('LMexpress/modules/theme/theme-data.ts', /var ORIGINS = \[([^\]]*)\];/), purpose('theme'));
const legend = listIn(BRIDGE, /var LEGEND = \[([^\]]*)\];/);
sameOrigins('theme: lm-theme-bridge.ts LEGEND', legend, purpose('theme'));
const gameExtra = listIn(BRIDGE, /var GAME = LEGEND\.concat\(\[([^\]]*)\]\);/);
sameOrigins('theme-message: lm-theme-bridge.ts GAME (LEGEND and agar.io)',
    legend && gameExtra ? legend.concat(gameExtra) : null, purpose('theme-message'));
sameOrigins('i18n: developers/i18n/runtime.ts PEERS', listIn(I18N, /var PEERS = \[([^\]]*)\];/), purpose('i18n'));

/* the language part of a theme message: lm-i18n's origin test is a regular expression; it must accept exactly
 * the theme-message origins among every fixture origin and its near misses */
{
    const m = /if \(!(\/\^https:[^\n]*?\$\/)\.test\(ev\.origin\) && ev\.origin !== W\.location\.origin\)/.exec(read(I18N));
    let accepted: string[] | null = null;
    if (m && m[1]) {
        const re = vm.runInNewContext(m[1]) as RegExp;
        const pool = new Set<string>();
        for (const n of names) {
            for (const o of purpose(n)) {
                const host = new URL(o).host;
                [o, 'http://' + host, 'https://evil.' + host, o + '.evil.example', o + ':8443', 'https://www.' + host,
                    'https://' + host.replace(/^www\./, '')].forEach((x) => pool.add(x));
            }
        }
        accepted = Array.from(pool).filter((x) => re.test(x));
    }
    sameOrigins('theme-message: developers/i18n/runtime.ts accepts a theme language only from these origins', accepted, purpose('theme-message'));
}

/* ---- relay.html: the result goes with the state's nonce, to the trusted origins, not into storage ---- */
interface RelayMsg { type: string; data: { token?: string; nonce?: unknown } }
interface RelayRun { posts: Array<{ win: string; msg: RelayMsg; target: string }>; broadcast: RelayMsg[]; storage: string[]; errorShown: boolean }
const relayScript = ((): string => {
    const scripts = read(RELAY).match(/<script>([\s\S]*?)<\/script>/g) || [];
    const s = scripts.filter((x) => x.indexOf('legendmod_discord_login') >= 0);
    if (s.length !== 1) throw new Error('relay.html: the login script was not found');
    return s[0]!.replace(/^<script>/, '').replace(/<\/script>$/, '');
})();
function runRelay(search: string, withOpener: boolean): RelayRun {
    const run: RelayRun = { posts: [], broadcast: [], storage: [], errorShown: false };
    const els: Record<string, { style: Record<string, string>; textContent: string }> = {};
    const el = (id: string) => (els[id] || (els[id] = { style: {}, textContent: '' }));
    const win = (name: string) => ({ postMessage(msg: RelayMsg, target: string) { run.posts.push({ win: name, msg: JSON.parse(JSON.stringify(msg)) as RelayMsg, target }); } });
    const opener = withOpener ? Object.assign(win('opener'), { frames: [win('frame0'), win('frame1')] }) : null;
    class BroadcastChannelStub { constructor(public name: string) { } postMessage(msg: RelayMsg) { run.broadcast.push(JSON.parse(JSON.stringify(msg)) as RelayMsg); } close() { } }
    const storageRecorder = { setItem(k: string) { run.storage.push('set ' + k); }, removeItem(k: string) { run.storage.push('remove ' + k); },
        getItem(k: string) { run.storage.push('get ' + k); return null; }, clear() { run.storage.push('clear'); } };
    const ctx: Record<string, unknown> = {
        location: { search, origin: 'https://www.legendmod.ml' }, opener,
        document: { getElementById: el, addEventListener() { } }, console: { log() { } },
        URLSearchParams, BroadcastChannel: BroadcastChannelStub, localStorage: storageRecorder,
        setTimeout() { return 0; }, close() { }
    };
    ctx['window'] = ctx;
    vm.runInNewContext(relayScript, ctx);
    run.errorShown = el('error-msg').style['display'] === 'block';
    return run;
}
{
    const r = runRelay('?code=abc&state=n1', true);
    const targets = r.posts.map((p) => p.target);
    check('relay: posts the result to the opener at https://www.legendmod.ml', r.posts.some((p) => p.win === 'opener' && p.target === 'https://www.legendmod.ml'), targets.join(' '));
    check('relay: posts to the opener and its frames at the oauth-result origins only (never *)',
        r.posts.length > 0 && targets.every((t) => purpose('oauth-result').indexOf(t) >= 0) &&
        ['opener', 'frame0', 'frame1'].every((w) => sorted(r.posts.filter((p) => p.win === w).map((p) => p.target)) === sorted(purpose('oauth-result'))), targets.join(' '));
    const payloads = r.posts.map((p) => p.msg).concat(r.broadcast);
    check('relay: every payload has nonce n1 and the code', payloads.length > 0 &&
        payloads.every((m) => m.type === 'legendmod_discord_login' && m.data.nonce === 'n1' && m.data.token === 'abc'), JSON.stringify(payloads[0]));
    check('relay: with an opener localStorage is untouched', r.storage.length === 0, r.storage.join(', '));

    const s = runRelay('?code=abc&state=' + encodeURIComponent('https://www.legendmod.ml|0123abcd'), true);
    check('relay: state "<origin>|<nonce>" (agar-auth.js) sends the nonce part',
        s.posts.length > 0 && s.posts.every((p) => p.msg.data.nonce === '0123abcd'));

    const n = runRelay('?code=abc&state=n1', false);
    check('relay: without an opener the result is kept in localStorage for the game page',
        n.storage.length === 1 && n.storage[0] === 'set legendmod_discord' && n.posts.length === 0 &&
        n.broadcast.length === 1 && n.broadcast[0]!.data.nonce === 'n1', n.storage.join(', '));

    const none = runRelay('?code=abc', true);
    check('relay: without a state nothing is sent or stored, the error shows',
        none.posts.length === 0 && none.broadcast.length === 0 && none.storage.length === 0 && none.errorShown);
}

/* ---- agar-auth.js: the login result must carry this page's nonce, from every channel ---- */
{
    const js = read('LMexpress/engine/core/agar-config/agar-auth.js');
    const a = js.indexOf('function acceptDiscordUser(');
    const b = js.indexOf('function readStoredDiscordUser(');
    check('agar-auth.js: acceptDiscordUser found', a > 0 && b > a);
    const applied: unknown[] = [];
    const session: Record<string, string> = { discord_oauth_nonce: 'n1' };
    const ctx: Record<string, unknown> = {
        sessionStorage: { getItem(k: string) { return Object.prototype.hasOwnProperty.call(session, k) ? session[k] : null; }, removeItem(k: string) { delete session[k]; } },
        console: { log() { }, warn() { } },
        stopDiscordPolling() { }, rememberDiscordProfile() { },
        window: { _lwAuth: { discordAttemptId: 1 }, _lwTryConsume() { return true; }, _lw_applyDiscordLogin(u: unknown) { applied.push(u); } }
    };
    const accept = vm.runInNewContext('var _discordNonceLive = "n1"; var discordPopupRef = null;\n' + js.slice(a, b) + '\nacceptDiscordUser', ctx) as
        (u: Record<string, unknown>, channel: string, fromLoginWindow?: boolean) => boolean;
    const user = (extra: Record<string, unknown>) => Object.assign({ id: 'discord_abc', token: 'abc', username: 'Discord User' }, extra);
    check('agar-auth: a result without a nonce is rejected, also from the login window', !accept(user({}), 'postMessage', true) && !accept(user({}), 'localStorage') && applied.length === 0);
    check('agar-auth: a wrong nonce is rejected', !accept(user({ nonce: 'other' }), 'postMessage') && applied.length === 0);
    check('agar-auth: the right nonce is accepted once (then consumed)', accept(user({ nonce: 'n1' }), 'postMessage') && applied.length === 1 &&
        !accept(user({ nonce: 'n1' }), 'BroadcastChannel') && applied.length === 1);
}

console.log(fail ? fail + ' FAILED' : 'all origins checks passed');
process.exitCode = fail ? 1 : 0;
