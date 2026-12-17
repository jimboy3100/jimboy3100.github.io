#!/usr/bin/env node
// Secret scanning: no credential is committed to the repository (SEC-11).
// - every tracked file (git ls-files; binary files, those with a NUL byte in their first 8000 bytes,
//   are skipped) is searched for Discord webhook URLs with a token, Google API keys (AIza...), AWS
//   access key IDs (AKIA...), GitHub tokens (ghp_/gho_/ghu_/ghs_/ghr_..., github_pat_...), PEM private key headers,
//   client_secret values and MONITOR_KEY assignments with a literal value;
// - no tracked file is an .env file, a PEM / key file or a database (.db, .db-wal, .sqlite);
// - .gitignore keeps such files out (lm.db and its journals, *.db, *.sqlite, .env*, *.pem, *.key);
// - the known test fakes are listed, with the reason, in fixtures/secrets-allowlist.json (an entry that
//   no longer matches anything is reported, so it can go).
// A found value is never printed in full: only its first characters and its length.
// A self-test runs first: a fake webhook with a 68-character token, a fake AIza key and a PEM header must
// be found, and the harmless look-alikes of the real tests must not.
// Usage: node developers/tests/secrets.js
'use strict';
import cp = require('node:child_process');
import fs = require('node:fs');
import path = require('node:path');

const t0 = Date.now();
const repo = path.resolve(__dirname, '..', '..');
const ALLOWLIST = path.join(__dirname, 'fixtures', 'secrets-allowlist.json');

interface Rule { readonly id: string; readonly re: RegExp; /* index of the group that is the secret; 0 = the whole match, -1 = the whole match, shown as it is (a PEM header holds no secret) */ readonly secret: number; }
interface Finding { readonly file: string; readonly line: number; readonly rule: string; readonly value: string; readonly shown: string; }
interface AllowEntry { readonly path: string; readonly rule: string; readonly value: string; readonly reason: string; }

const RULES: readonly Rule[] = [
    { id: 'discord-webhook', re: /discord(?:app)?\.com\/api\/webhooks\/(\d{5,30})\/([A-Za-z0-9_-]{30,})/g, secret: 2 },
    { id: 'google-api-key', re: /AIza[0-9A-Za-z_-]{35}/g, secret: 0 },
    { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/g, secret: 0 },
    { id: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})/g, secret: 0 },
    { id: 'pem-private-key', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g, secret: -1 },
    { id: 'client-secret', re: /client_secret["'`]?(?:\s*[=:]\s*(["'`])([^"'`\s]{6,})\1|=([A-Za-z0-9_.~-]{8,}))/gi, secret: 2 },
    { id: 'monitor-key', re: /MONITOR_KEY["'`]?(?:\s*[=:]\s*(["'`])([^"'`\r\n]+)\1|=([^\s"'`$<{}(),;]+))/g, secret: 2 }
];
/* one cheap test before the rules: most files contain none of these */
const QUICK = /webhooks|AIza|AKIA|gh[pousr]_|github_pat_|PRIVATE KEY|client_secret|MONITOR_KEY/i;
const SECRET_FILE = /(?:^|\/)\.env(?:\.[^/]*)?$|\.(?:pem|key|p12|pfx|db|db-wal|db-shm|db-journal|sqlite|sqlite3)$/i;

function mask(value: string): string {
    return value.slice(0, Math.min(4, Math.floor(value.length / 4))) + '...(' + value.length + ' chars)';
}
function lineOf(text: string, index: number): number {
    let n = 1;
    for (let i = text.indexOf('\n'); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) n++;
    return n;
}
function scanText(file: string, text: string): Finding[] {
    const out: Finding[] = [];
    if (!QUICK.test(text)) return out;
    for (const rule of RULES) {
        rule.re.lastIndex = 0;
        for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
            /* the quoted form puts the value in the group after the quote, the bare form in the next one */
            const value = rule.secret <= 0 ? m[0] : (m[rule.secret] ?? m[rule.secret + 1] ?? '');
            if (!value) continue;
            /* a replacer function: a string replacement would expand $& or $' in the masked text back into the value */
            const shown = rule.secret < 0 ? m[0] : m[0].replace(value, () => mask(value));
            out.push({ file, line: lineOf(text, m.index), rule: rule.id, value, shown });
        }
    }
    return out;
}
function scanName(file: string): Finding[] {
    return SECRET_FILE.test(file) ? [{ file, line: 0, rule: 'secret-file', value: file, shown: 'tracked ' + path.posix.basename(file) }] : [];
}

let fails = 0;
function fail(msg: string): void { fails++; console.log('FAIL ' + msg); }

/* self-test: the rules find the fakes, mask them, and leave the look-alikes alone */
{
    const token = 'Fk' + 'x'.repeat(62) + 'Q9_-';
    const fakes: Record<string, string> = {
        'discord-webhook': 'const hook = "https://discord.com/api/webhooks/123456789012345678/' + token + '";',
        'google-api-key': 'apiKey: "AI' + 'za' + 'SyFAKE0123456789abcdefghijklmnopqrs"',
        'pem-private-key': '-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIfake\n-----END RSA PRIVATE KEY-----',
        'aws-access-key': 'aws_access_key_id=AK' + 'IAFAKEFAKEFAKE0123',
        'github-token': 'token ghp' + '_' + 'a'.repeat(36),
        'client-secret': 'https://x.example/token?client_' + 'secret=abcdEFGH1234&code=1',
        'monitor-key': 'MONITOR' + '_KEY=hunter2hunter2 node server.js'
    };
    /* the JSON forms (an OAuth client file, a config), a non-ghp GitHub token, and a value that holds $& */
    const more: readonly (readonly [string, string])[] = [
        ['client-secret', '{"installed":{"client_' + 'secret": "GOCSPX-fakefakefakefake"}}'],
        ['monitor-key', '{ "MONITOR' + '_KEY": "fake-monitor-key-value" }'],
        ['github-token', 'GH_TOKEN=gho' + '_' + 'b'.repeat(36)],
        ['monitor-key', 'MONITOR' + "_KEY: '$&" + "fakefakefake'"]
    ];
    if (token.length !== 68) fail('self-test: the fake webhook token is ' + token.length + ' characters, not 68');
    for (const [rule, text] of Object.entries(fakes)) {
        const found = scanText('self-test', text).filter(f => f.rule === rule);
        if (found.length !== 1) { fail('self-test: ' + rule + ' found ' + found.length + ' time(s) in its fake, not once'); continue; }
        const f = found[0];
        if (f && rule !== 'pem-private-key' && f.shown.includes(f.value)) fail('self-test: ' + rule + ' prints the value in full');
    }
    for (const [rule, text] of more) {
        const found = scanText('self-test', text).filter(f => f.rule === rule);
        if (found.length !== 1) fail('self-test: ' + rule + ' found ' + found.length + ' time(s) in ' + text.length + ' characters, not once');
        else if (found.some(f => f.shown.includes(f.value))) fail('self-test: ' + rule + ' prints the value in full');
    }
    const hook = scanText('self-test', fakes['discord-webhook'] || '')[0];
    if (!hook || hook.value !== token || hook.shown.includes(token.slice(8))) fail('self-test: the webhook token is not the masked part');
    const harmless = [
        "store.discwebhook1 = 'https://discord.com/api/webhooks/1/mine';",
        "env: { ADMIN_PASSWORD: '', DISCORD_CLIENT_SECRET: '' }",
        "const MONITOR_KEY = process.env.MONITOR_KEY || '';",
        "secret: process.env.DISCORD_CLIENT_SECRET, client_secret: clientSecret,",
        "'&client_secret=' + encodeURIComponent(secret)",
        '`MONITOR_KEY`, `LM_RELAY_MAX_CONNECTIONS` and',
        "const r = 'AIza' + key;"
    ];
    for (const text of harmless) {
        const found = scanText('self-test', text);
        if (found.length) fail('self-test: a harmless line is reported as ' + found.map(f => f.rule).join(', ') + ': ' + text);
    }
    for (const name of ['.env', 'server/.env.local', 'quarantine/x/lm.db', 'lm.db-wal', 'data.sqlite', 'certs/site.pem', 'id.key'])
        if (!scanName(name).length) fail('self-test: the file name ' + name + ' is not reported');
    for (const name of ['.well-known/pki-validation/43FCDC6FD07B63A0B0F91E8AD96A4255.txt', 'environment.js', 'LMexpress/engine/keys.js', 'monkey.png'])
        if (scanName(name).length) fail('self-test: the file name ' + name + ' is reported');
}

/* the allowlist */
const allow: AllowEntry[] = [];
{
    const raw: unknown = JSON.parse(fs.readFileSync(ALLOWLIST, 'utf8'));
    const list = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>)['allow'] : undefined;
    if (!Array.isArray(list)) throw new Error('fixtures/secrets-allowlist.json: no "allow" array');
    for (const item of list) {
        const e = item as Partial<Record<keyof AllowEntry, unknown>>;
        if (typeof e.path !== 'string' || typeof e.rule !== 'string' || typeof e.value !== 'string' || typeof e.reason !== 'string' || !e.reason.trim())
            throw new Error('fixtures/secrets-allowlist.json: an entry needs path, rule, value and a reason: ' + JSON.stringify(item));
        allow.push({ path: e.path, rule: e.rule, value: e.value, reason: e.reason });
    }
}

/* the tracked files */
const git = (args: readonly string[], input?: string): string =>
    cp.execFileSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: repo, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8', ...(input === undefined ? {} : { input }) });
const files = git(['ls-files', '-z']).split('\0').filter(Boolean);
const findings: Finding[] = [];
let read = 0, binary = 0;
for (const file of files) {
    findings.push(...scanName(file));
    const abs = path.join(repo, file);
    let st: fs.Stats;
    try { st = fs.lstatSync(abs); } catch (_e) { continue; } /* deleted in the working tree */
    if (!st.isFile()) continue;
    /* The binary rule is unchanged: only the first 8000 bytes decide.
     * Do not read tens of MiB of image/video data just to discard it. Use
     * the same open descriptor for the prefix and any subsequent text read. */
    const fd = fs.openSync(abs, 'r');
    let buf: Buffer;
    try {
        const prefix = Buffer.allocUnsafe(Math.min(8000, st.size));
        let offset = 0;
        while (offset < prefix.length) {
            const n = fs.readSync(fd, prefix, offset, prefix.length - offset, offset);
            if (n === 0) break;
            offset += n;
        }
        if (prefix.subarray(0, offset).includes(0)) { binary++; continue; }
        /* Positional reads above leave the descriptor at offset zero. */
        buf = fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
    if (buf.subarray(0, 8000).includes(0)) { binary++; continue; }
    read++;
    findings.push(...scanText(file, buf.toString('utf8')));
}
const used = new Set<AllowEntry>();
for (const f of findings) {
    const entry = allow.find(e => e.path === f.file && e.rule === f.rule && e.value === f.value);
    if (entry) { used.add(entry); continue; }
    fail(f.file + (f.line ? ':' + f.line : '') + ' ' + f.rule + ': ' + f.shown +
        ' (remove it and rotate the credential; a test fake goes into developers/tests/fixtures/secrets-allowlist.json with a reason)');
}
for (const e of allow) if (!used.has(e)) fail('fixtures/secrets-allowlist.json: ' + e.path + ' ' + e.rule + ' no longer matches anything; remove the entry');

/* .gitignore keeps such files out of a commit */
{
    const samples = ['server/lm-server/lm.db', 'server/lm-server/lm.db-wal',
        'server/lm-server/lm.db-shm', 'data/x.db', 'data/x.sqlite', '.env', 'developers/.env.local',
        'certs/site.pem', 'certs/site.key'];
    let ignored: string[] = [];
    try { ignored = git(['check-ignore', '--stdin'], samples.join('\n') + '\n').split('\n').filter(Boolean); } catch (_e) { /* exit 1: none ignored */ }
    for (const s of samples) if (!ignored.includes(s)) fail('.gitignore does not ignore ' + s);
}

console.log('secrets: ' + read + ' text files read (' + binary + ' binary skipped), ' + findings.length + ' match(es), ' +
    used.size + ' allowlisted test fake(s) - ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
console.log('secrets: OK');
