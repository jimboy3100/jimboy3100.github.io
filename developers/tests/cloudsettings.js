// Cloud settings (LMexpress.js SNEZOgarUpload / SNEZOgarDownload): the logged-in Google / Facebook
// account is the key (header lm-auth, checked by the settings server). Never asks for a sync code;
// old records (this browser's sync code record, then the plain one) are still read when the
// account has none, and an upload blanks them.
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = _lmReadSource(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'settings', 'cloud-settings.js'));
if (!code.includes('function SNEZOgarUpload') || !code.includes('function SNEZOgarDownload')) { console.log('FAIL: cloud settings code not found'); process.exit(1); }

let failed = 0;
const check = (name, ok) => { if (!ok) { failed++; console.log('FAIL ' + name); } };

check('no sync code prompt left', !/prompt\(/.test(code));

// the English texts of the language packs (developers/i18n/src), as lmT gives them with no language file loaded
const I = require(path.join(__dirname, '..', 'i18n', 'lib'));
const EN = {};
(function () { const all = I.readAll(); Object.keys(all).forEach((a) => Object.keys(all[a]).forEach((k) => { EN[k] = all[a][k].en; })); })();
function lmT(k, v) {
  const t = k in EN ? EN[k] : k;
  if (v == null) return t;
  if (typeof v !== 'object') v = [v];
  return t.replace(/\{([A-Za-z0-9_]+)\}/g, (m, n) => (v[n] != null ? String(v[n]) : m));
}
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const jwt = 'h.' + b64url({ sub: '1122334455', aud: 'x' }) + '.s';

function setup(opts) {
  const reqs = [], toasts = [], posts = [], store = Object.assign({}, opts.store || {});
  let imported = null, clicked = 0, prompted = 0;
  const confirmations = [];
  const ctx = {
    console, JSON, String, Object, Array, Math, Date, encodeURIComponent, decodeURIComponent, unescape,
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    Premadeletter123: 'SERVER',
    lmT, _lmxT: lmT, _lmxE: (k, v) => esc(lmT(k, v)),
    userid: opts.userid === undefined ? '1122334455' : opts.userid,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    toastr: { warning: m => toasts.push(['w', m]), info: m => toasts.push(['i', m]), error: m => toasts.push(['e', m]) },
    confirm: message => { confirmations.push(message); if (opts.onConfirm) opts.onConfirm(ctx); return opts.confirm !== false; },
    prompt: () => { prompted++; return ''; },
    postSNEZ: (url, u, p, body) => posts.push([u, p, body]),
    _lmOnLegendWebsite: () => false,
    IdfromLegendmod: () => { },
    _lmCloudSettingsFilter: t => t,
    $: sel => ({
      val: v => { if (v === undefined) return opts.exportText === undefined ? '{"a":1}' : opts.exportText; if (sel === '#import-settings') imported = v; },
      click: () => { if (sel === '#import-settings-btn2') clicked++; }
    }),
    XMLHttpRequest: function () {
      const r = { headers: {} };
      this.open = (m, u) => { r.method = m; r.url = u; };
      this.setRequestHeader = (h, v) => { r.headers[h] = v; };
      this.send = body => {
        r.body = body; reqs.push(r);
        const ans = opts.server(r);
        const self = this;
        setImmediate(() => { if (!ans) return self.onerror(); self.status = ans[0]; self.response = ans[1]; self.onload(); });
      };
    }
  };
  ctx.window = ctx;
  ctx.window.master = opts.master === undefined ? { context: 'google', accessToken: jwt } : opts.master;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, reqs, toasts, posts, confirmations, get imported() { return imported; }, get clicked() { return clicked; }, get prompted() { return prompted; } };
}
const tick = () => new Promise(r => setTimeout(r, 20));

(async () => {
  // 1. not logged in: no request, a hint, no prompt
  let t = setup({ master: null, server: () => [200, 'x'] });
  t.ctx.SNEZOgarDownload({ shiftKey: true });
  t.ctx.SNEZOgarUpload();
  await tick();
  check('not logged in: no request', t.reqs.length === 0);
  check('not logged in: says to log in', t.toasts.length === 2 && /Log in with Google or Facebook/.test(t.toasts[0][1]));
  check('not logged in: no prompt or confirmation', t.prompted === 0 && t.confirmations.length === 0);

  // 2. upload with Google: lm-auth + the token's account; old records blanked
  t = setup({ store: { lmCloudSyncCode: 'ab'.repeat(12) }, userid: 'someone-else', server: () => [200, 'OK'] });
  t.ctx.SNEZOgarUpload();
  await tick();
  check('upload: one POST', t.reqs.length === 1 && t.reqs[0].method === 'POST');
  check('upload: lm-auth header', t.reqs[0].headers['lm-auth'] === 'google:' + jwt);
  check('upload: username is the token account', t.reqs[0].headers.username === '1122334455');
  check('upload: no password header', !('password' in t.reqs[0].headers));
  check('upload: blanks the plain and the sync code record', t.posts.length === 2 && t.posts[0][1] === 'LMSettings' && t.posts[1][1] === 'LMSettings:' + 'ab'.repeat(12) && t.posts.every(p => p[2] === '{}'));
  check('upload: says saved, no sync code', t.toasts.some(x => x[0] === 'i' && /Google account/.test(x[1]) && !/sync code/i.test(x[1])));

  // Upload consent must precede all network writes. Use only synthetic configuration in these fixtures.
  const sensitive = JSON.stringify({legendSettings:{discwebhook1:'https://example.invalid/synthetic-webhook',Userscript1:'synthetic script',note1:'synthetic note'},ogarioSettings:{x:true}});
  t = setup({ exportText: sensitive, confirm: false, server: () => [200, 'OK'] });
  t.ctx.SNEZOgarUpload(); await tick();
  check('declined upload: no POST and no legacy cleanup', t.confirmations.length === 1 && t.reqs.length === 0 && t.posts.length === 0);
  check('confirmation describes sensitive data without displaying actual values', /webhook/i.test(t.confirmations[0]) && /script/i.test(t.confirmations[0]) && !/synthetic/.test(t.confirmations[0]));
  t = setup({ exportText: sensitive, server: () => [200, 'OK'] });
  t.ctx.SNEZOgarUpload(); await tick();
  check('confirmed upload preserves exact export snapshot', t.confirmations.length === 1 && t.reqs.length === 1 && decodeURIComponent(t.reqs[0].body) === sensitive);
  for (const invalid of ['', '{', 'null', '[]', '{}', '42']) {
    t = setup({ exportText: invalid, server: () => [200, 'OK'] });
    t.ctx.SNEZOgarUpload();
    check('invalid upload rejected before consent or requests: '+JSON.stringify(invalid), t.confirmations.length === 0 && t.reqs.length === 0 && t.posts.length === 0 && t.toasts.some(x => x[0] === 'w'));
  }

  // 3. upload with an expired login
  t = setup({ server: () => [401, 'Login not verified'] });
  t.ctx.SNEZOgarUpload();
  await tick();
  check('upload 401: expired hint, nothing blanked', t.posts.length === 0 && t.toasts.some(x => /expired/.test(x[1])));

  // 4. download: the account's record
  t = setup({ server: r => r.headers['lm-auth'] ? [200, encodeURIComponent('{"acct":1}')] : [404, ''] });
  t.ctx.SNEZOgarDownload({});
  await tick();
  check('download: account record imported', t.imported === '{"acct":1}' && t.clicked === 1 && t.reqs.length === 1);

  // 5. download: none for the account -> this browser's sync code record -> plain record
  const codeRec = 'cd'.repeat(12);
  t = setup({ store: { lmCloudSyncCode: codeRec }, server: r => r.headers['lm-auth'] ? [404, ''] : r.headers.password === 'LMSettings:' + codeRec ? [200, '{}'] : [200, encodeURIComponent('{"old":1}')] });
  t.ctx.SNEZOgarDownload({});
  await tick(); await tick();
  check('download fallback: account, code, plain', t.reqs.length === 3 && t.reqs[1].headers.password === 'LMSettings:' + codeRec && t.reqs[2].headers.password === 'LMSettings');
  check('download fallback: plain record imported', t.imported === '{"old":1}');
  check('download: never prompts', t.prompted === 0);

  // 6. nothing anywhere
  t = setup({ server: () => [404, ''] });
  t.ctx.SNEZOgarDownload({});
  await tick(); await tick();
  check('download none: says not found', t.imported === null && t.toasts.some(x => /No cloud settings found/.test(x[1])));

  // 7. download with an expired login: no fallback to the readable old records
  t = setup({ server: r => r.headers['lm-auth'] ? [401, ''] : [200, '{"old":1}'] });
  t.ctx.SNEZOgarDownload({});
  await tick();
  check('download 401: expired hint only', t.reqs.length === 1 && t.toasts.some(x => /expired/.test(x[1])) && t.imported === null);

  // A response from a previous login must never initiate import or additional writes.
  const changedLogin = ctx => { ctx.master = { context: 'facebook', accessToken: 'synthetic-new-login' }; ctx.userid = 'another-account'; };
  const changedWarning = t => t.toasts.some(x => /login changed/i.test(x[1]));
  t = setup({ server: () => [200, '{"acct":1}'] });
  t.ctx.SNEZOgarDownload(); changedLogin(t.ctx); await tick();
  check('download after account change: no import and no fallback', t.reqs.length === 1 && t.imported === null && t.clicked === 0 && changedWarning(t));
  t = setup({ server: () => [404, ''] });
  t.ctx.SNEZOgarDownload(); t.ctx.master = null; await tick();
  check('logout before missing-account response: no legacy request', t.reqs.length === 1 && t.imported === null && changedWarning(t));
  t = setup({ server: r => r.headers['lm-auth'] ? [404, ''] : (changedLogin(t.ctx), [200, '{"old":1}']) });
  t.ctx.SNEZOgarDownload(); await tick(); await tick();
  check('legacy response after account change: no import or further lookup', t.reqs.length === 2 && t.imported === null && changedWarning(t));
  t = setup({ server: () => [200, encodeURIComponent(sensitive)], onConfirm: changedLogin });
  t.ctx.SNEZOgarDownload(); await tick();
  check('account changes during download confirmation: no import or retained approval', t.imported === null && t.clicked === 0 && changedWarning(t) && Object.keys(t.ctx._lmCloudConfirmedScripts || {}).length === 0);
  t = setup({ server: () => [200, 'OK'], onConfirm: changedLogin });
  t.ctx.SNEZOgarUpload(); await tick();
  check('account changes during upload confirmation: no transmission', t.reqs.length === 0 && t.posts.length === 0 && changedWarning(t));
  t = setup({ server: () => [200, 'OK'], store: { lmCloudSyncCode: 'old-code' } });
  t.ctx.SNEZOgarUpload(); changedLogin(t.ctx); await tick();
  check('account changes after upload: no additional legacy writes or misleading success', t.reqs.length === 1 && t.posts.length === 0 && changedWarning(t) && !t.toasts.some(x => x[0] === 'i'));
  t = setup({ server: () => [200, 'OK'], store: { lmCloudSyncCode: 'old-code' } });
  t.ctx.SNEZOgarUpload(); t.ctx.localStorage.setItem('lmCloudSyncCode','new-code'); await tick();
  check('legacy cleanup uses original sync code, not a newer setting', t.posts.length === 2 && t.posts[1][1] === 'LMSettings:old-code');
  t = setup({ server: () => [200, '{"acct":1}'] });
  t.ctx.SNEZOgarDownload(); t.ctx.master.accessToken = jwt + '-refreshed'; await tick();
  check('token refresh conservatively requires a fresh download', t.imported === null && changedWarning(t));

  // 8. Facebook login: provider in lm-auth, username = userid
  t = setup({ master: { context: 'facebook', accessToken: 'EAAB' }, userid: '987', server: () => [200, 'OK'] });
  t.ctx.SNEZOgarUpload();
  await tick();
  check('facebook: lm-auth + userid', t.reqs[0].headers['lm-auth'] === 'facebook:EAAB' && t.reqs[0].headers.username === '987');

  console.log(failed ? failed + ' failed' : 'cloudsettings: all checks pass');
  process.exit(failed ? 1 : 0);
})();
