/* Shortcut bar rows above the minimap (LMexpress.js, legacy, kept as they were): the real functions
 * run against a small fake jQuery. Checks: the Imgur icons / Script commands / Youtube videos /
 * Mini scripts rows open one at a time; a Youtube button posts its [yt] link to team chat only with
 * a clan tag; a Script command is sent as Legend.Mod&?player=..&?com=.. and the receiving side acts
 * on it (Team5 board image, NamePerm and Troll on Death after the toast's button, the troll also
 * without the Dying Light script's playSound); the admin row's disconnect buttons type their line
 * and a teammate gets the reconnect toast. The menu buttons of boot/event-bindings.js: Tk&Pw / TkAll copy
 * the password also after a join by token; turning the shortcut bar off closes its rows, so one press reopens one;
 * a name search started twice keeps quiet about the first one's 8 s fallback,
 * and without snez-relay.js it falls back to the server search;
 * the HideAll command accepted while the HUD is hidden keeps it hidden.
 * ui/button-hover.js: a shortcut button lights up in the current team-board mass colour.
 * The player search: snez-relay.js reads every presence token form; a party link search leaves #Backtomenu shown;
 * a join by token looks the token up without touching the search box or the search log.
 * node developers/tests/shortcutrows.js [LMexpress.js] [ogario.v4.js] */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('LMexpress/' + ('LMexpress.js'))).replace(/\r\n/g, '\n');
const og = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name, ok, info) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
/* a top-level function up to the next top-level function */
const fn = (text, name) => {
    const a = text.indexOf('\nfunction ' + name + '(');
    if (a < 0) { check('found function ' + name, false); return ''; }
    const b = text.indexOf('\nfunction ', a + 1);
    return text.slice(a, b < 0 ? undefined : b);
};
const names = ['seticonfunction', 'setmessagecomfunction', 'setytfunction', 'setscriptingfunction',
    'NoseticonReturn', 'YesseticonReturn', 'NosetMsgComReturn', 'YessetMsgComReturn', 'NosetytReturn', 'YessetytReturn',
    'NosetScriptingComReturn', 'YessetScriptingComReturn', 'sendyt1', 'sendyt6', 'msgcommand1f', 'msgcommand2f',
    'msgcommand3f', 'msgcommand4f', 'msgcommand6f', 'dosendmsgcommand', 'settrolling', 'disconnect2min', 'disconnectnow',
    'dosendadmincommand', 'MsgCommands1', '_lmEscHtml'];
const code = 'window.jQuery = window.$;\n' +
    ['utils/_namespace.js', 'utils/html-escape.js', 'ui/panel-toggles.js', 'chat/chat-media.js', 'chat/chat-commands.js', 'ui/effects.js', 'admin/admin.js', 'chat/chat-embeds.js',
        'server/snez-relay.js', 'boot/event-bindings.js', 'ui/button-hover.js']
        .map((f) => _lmReadSource(path.join(root, 'LMexpress', 'modules', f))).join('\n') +
    '\n' + fn(og, 'getParameterByName');

/* fake jQuery: one state object per selector */
const els = {};
const node = (sel) => {
    if (sel && typeof sel === 'object' && els[sel.sel] === sel) return sel; /* $(this) */
    if (els[sel]) return els[sel];
    const e = els[sel] = { sel, shown: null, cssv: {}, v: '', handlers: [], length: 1, removed: false, attrs: {}, ev: {}, 0: { style: { setProperty() { } } } };
    Object.defineProperties(e[0].style, {
        backgroundImage: { get: () => e.cssv['background-image'] || '', set: v => { e.cssv['background-image'] = v; } },
        opacity: { get: () => String(e.cssv.opacity ?? ''), set: v => { e.cssv.opacity = v; } }
    });
    e.show = () => { e.shown = true; return e; };
    e.hide = () => { e.shown = false; return e; };
    e.css = (k, v) => { if (typeof k === 'object') { Object.assign(e.cssv, k); return e; } if (v === undefined) return e.cssv[k]; e.cssv[k] = v; return e; };
    e.val = (v) => { if (v === undefined) return e.v; e.v = v; return e; };
    e.click = (f) => { if (f) e.handlers.push(f); else e.handlers.forEach((h) => h.call(e)); return e; };
    e.find = (s) => node(sel + ' ' + s);
    e.attr = (k, v) => { if (v === undefined) return e.attrs[k]; e.attrs[k] = v; return e; };
    e.text = () => e; e.html = () => e; e.remove = () => { e.removed = true; };
    /* the other events of boot/event-bindings.js: bound by name, fired with no handler */
    const ev = (n) => (f) => { if (typeof f === 'function') (e.ev[n] = e.ev[n] || []).push(f); else (e.ev[n] || []).forEach((h) => h.call(e, {})); return e; };
    ['mouseenter', 'mouseleave', 'blur', 'keyup', 'focusout'].forEach((n) => { e[n] = ev(n); });
    e.on = e.bind = (n, f) => ev(n.split('.')[0])(f);
    e.off = e.tooltip = e.toggleClass = e.focus = e.select = e.filter = () => e; e.is = () => false;
    return e;
};
const toasts = [], sent = [], typed = [], audio = [];
let submits = 0;
const toast = (kind) => (msg) => { const t = node('toast' + toasts.length); toasts.push({ kind, msg, el: t }); return t; };
const ctx = {
    console: { log() { }, warn() { } }, encodeURIComponent, decodeURIComponent, RegExp, String,
    $: node, toastr: { info: toast('info'), warning: toast('warning'), success: toast('success') },
    application: { lastSentClanTag: 'LM', sendChatMessage: (op, text) => sent.push([op, text]) },
    document: { getElementById: (id) => ({ value: node('#' + id).v }),
        querySelector: sel => node(sel)[0] },
    KeyEvent: { simulate: (k) => typed.push(node('#message').v) },
    setTimeout: (f) => { f(); return 1; }, clearTimeout() { },
    newsubmit: () => { submits++; }, lmHudBgImage() { }, lmHudBgSaved: () => '', canvasbimg: '',
    Audio: function (url) { audio.push(url); this.play = () => ({ catch() { } }); },
    _lmxT: (k) => k, _lmxE: (k) => k,
    Premadeletter22: 'Player', Premadeletter23: 'asks', Premadeletter24: 'Yes', Premadeletter25: 'No', Premadeletter26: 'name',
    Premadeletter27: 'troll', Premadeletter39: 'no tag', Premadeletter123: 'Team',
    seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES', AdminRights: 0,
    playerMsg: '', commandMsg: '', otherMsg: '', LegendClanSymbol: '0',
    yt1url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', yt6url: 'https://www.youtube.com/watch?v=promo000001'
};
const copied = [];
ctx.localStorage = { getItem: () => null, setItem() { } };
ctx.copy = (t) => copied.push(t);
ctx.copyToClipboardAll = () => copied.push(ctx.CopyTkPwLb2);
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const shown = () => ['#images-hud', '#msgcommands-hud', '#yt-hud', '#scripting-hud'].filter((s) => node(s).shown).join();

/* 1. the rows open one at a time, a second press closes the open one */
ctx.setytfunction();
check('Youtube button opens the Youtube videos row', shown() === '#yt-hud', shown());
ctx.setmessagecomfunction();
check('Script commands button: its row replaces the Youtube row', shown() === '#msgcommands-hud', shown());
ctx.seticonfunction();
check('Imgur icons button: its row replaces the Script commands row', shown() === '#images-hud', shown());
ctx.setscriptingfunction(); ctx.setmessagecomfunction();
check('Mini scripts then Script commands: only Script commands open', shown() === '#msgcommands-hud', shown());
ctx.setmessagecomfunction();
check('a second press closes the row', shown() === '', shown());

/* 2. a Youtube button posts its link to team chat only with a clan tag */
node('#clantag').v = ''; node('#nick').v = 'Bob';
ctx.sendyt1();
check('no clan tag: nothing sent, a hint shown', sent.length === 0 && toasts.length === 1 && toasts[0].kind === 'info', JSON.stringify(sent));
node('#clantag').v = 'LM';
ctx.sendyt1(); ctx.sendyt6();
check('Youtube 1 and 6 post [yt]link[/yt] on the team chat (101)', sent.length === 2 && sent[0][0] === 101 && sent[0][1] === '[yt]' + ctx.yt1url + '[/yt]' && sent[1][1] === '[yt]' + ctx.yt6url + '[/yt]', JSON.stringify(sent));

/* 3. script commands are sent in the format the receiving side reads */
sent.length = 0; node('#nick').v = 'Me & you';
ctx.msgcommand1f(); ctx.msgcommand2f(); ctx.msgcommand3f(); ctx.msgcommand4f(); ctx.msgcommand6f();
check('Hello / Laugh / Name / Troll / Insane sent with the nick and command',
    sent.map((s) => s[1]).join('|') === ['Hello', 'Team5', 'NamePerm', 'dTroll2', 'HideAll'].map((c) => 'Legend.Mod&?player=Me%20%26%20you&?com=' + c + '&?do=').join('|'), sent.map((s) => s[1]).join('|'));
sent.length = 0; node('#clantag').v = '';
const before = toasts.length;
ctx.msgcommand1f();
check('script command without a clan tag: nothing sent, a warning', sent.length === 0 && toasts.length === before + 1 && toasts[before].kind === 'warning');

/* 4. the receiving side */
const msgEl = node('msg-line');
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=Team5&?do=', 'Bob', msgEl, true);
check('Team5: the team board shows the laugh banner, the command line leaves the chat', /icogeneral\.gif/.test(node('#top5-hud').cssv['background-image'] || '') && msgEl.removed);
let t0 = toasts.length;
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=NamePerm&?do=', 'Bob', node('m2'), true);
check('NamePerm: a toast asks first', toasts.length === t0 + 1 && /Bob/.test(toasts[t0].msg));
toasts[t0].el.find('.btn.btn-sm.btn-primary.btn-play.btn-do-NamePerm').click();
check('NamePerm accepted: the nick becomes the sender\'s and Play is pressed', node('#nick').v === 'Bob' && submits === 1, node('#nick').v + ' ' + submits);
t0 = toasts.length;
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=dTroll2&?do=', 'Bob', node('m3'), true);
let err = '';
const effectRunNow = ctx.setTimeout; let fixtureEffectTimers = 0;
ctx.setTimeout = () => ++fixtureEffectTimers;
try { toasts[t0].el.find('.btn.btn-sm.btn-primary.btn-play.btn-do-troll').click(); } catch (e) { err = e.message; }
finally { ctx.setTimeout = effectRunNow; }
check('Troll on Death accepted: troll sound and backgrounds, no playSound needed', !err && fixtureEffectTimers === 3 && audio.length === 1 && /troll1\.mp3$/.test(audio[0]) && /giphy/.test(node('#leaderboard-hud').cssv['background-image'] || ''), err || audio.join());
node('#message-box').cssv.display = 'none'; node('#clantag').v = 'LM'; submits = 0;
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=Hello&?do=', 'Bob', node('m4'), true);
check('Hello: renamed to Hello Team, then the own nick back, Play pressed twice', node('#nick').v === 'Bob' && submits === 2, node('#nick').v + ' ' + submits);

/* 5. admin row: disconnect buttons type their line; a teammate without the clan symbol gets the toast */
typed.length = 0; const t1 = toasts.length;
ctx.disconnect2min();
check('disconnect buttons do nothing without admin rights', typed.length === 0 && toasts.length === t1);
ctx.AdminRights = 1;
ctx.disconnect2min(); ctx.disconnectnow();
check('disconnect in 2 minutes / now type their command line', typed.includes('https://agar.io/sip=151.80.91.73:1511&?do=&?com=EU-London') && typed.includes('https://agar.io/sip=151.80.91.73:1511&?do=&?com=RU-Russia'), typed.join(' '));
const t2 = toasts.length; node('#nick').v = 'Bob';
ctx.MsgCommands1('https://agar.io/sip=151.80.91.73:1511&?do=&?com=EU-London', 'Admin', node('m5'), true);
check('a teammate gets the reconnect toast', toasts.length === t2 + 1 && /asksReconnect/.test(toasts[t2].msg));
const t2b = toasts.length; const m5b = node('m5b');
ctx.MsgCommands1('https://agar.io/sip=151.80.91.73:1511&?do=&?com=EU-London', 'Admin', m5b, false);
check('a reconnect line not from the team (AgarTool, replay): no toast, the raw line leaves the chat', toasts.length === t2b && m5b.removed, toasts.length - t2b);

/* 6. the commander's target ([DosAttack] ...): team lines only, as Hello */
ctx.legendmod = { mapOffsetX: 0, mapOffsetY: 0, drawCommander2: false };
ctx.application.calculateMapSector = () => 'C3';
const t3 = toasts.length;
ctx.MsgCommands1('[DosAttack]100,200[/DosAttack]', 'Eve', node('m6'), false);
check('a line not from the team (AgarTool, replay) draws no commander target', !ctx.legendmod.drawCommander2 && toasts.length === t3);
ctx.MsgCommands1('[DosAttack]100,200[/DosAttack]', 'Bob', node('m7'), true);
check('a team line draws it with its toast', ctx.legendmod.drawCommander2 === true && ctx.targetingLeadX === 100 && toasts.length === t3 + 1);

/* 7. the Script commands (Legend.Mod&?player=..&?com=..): team lines only, as [Dos*] */
{
    const t4 = toasts.length; node('#top5-hud').cssv = {}; ctx.playerMsg = ''; ctx.commandMsg = '';
    for (const com of ['Team5', 'NamePerm', 'dTroll2', 'HideAll', 'Hello']) ctx.MsgCommands1('Legend.Mod&?player=Eve&?com=' + com + '&?do=', 'Eve', node('m8-' + com), false);
    check('a Script command line not from the team (AgarTool, replay): no toast, no team board change, no command read',
        toasts.length === t4 && !node('#top5-hud').cssv['background-image'] && ctx.playerMsg === '' && ctx.commandMsg === '', toasts.length - t4);
    check('...and its raw command line leaves the chat (as a team line)', ['Team5', 'NamePerm', 'dTroll2', 'HideAll', 'Hello'].every((com) => node('m8-' + com).removed));
    ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=NamePerm&?do=', 'Bob', node('m9'), true);
    check('a team line (trusted) still asks with its toast', toasts.length === t4 + 1 && /Bob/.test(toasts[t4].msg));
}
/* 8. boot/event-bindings.js: the copy buttons of the leaderboard menu */
ctx.LM.boot.bindEvents();
{
    node('#server-token').v = 'abc123'; node('#clantag').v = 'p&w'; node('#region').v = 'EU-London';
    ctx.realmode = null; ctx.region = null; copied.length = 0;   /* joined by token: adres(null, null, null) */
    node('#copySIPandPass').click(); node('#copySIPPassLB').click(); node('#copySIPBtn').click();
    check('joined by token: Tk&Pw and TkAll copy the token with the password, Token without it',
        copied.join('|') === 'https://agar.io/?sip=abc123&pass=p%26w|https://agar.io/?sip=abc123&pass=p%26w|https://agar.io/?sip=abc123', copied.join('|'));
}
/* 8b. utils/clipboard.js copy(): its own off-screen textarea, not the #tempCopy input (an input
 * drops the line breaks; inside the hidden leaderboard HUD it could not be selected) */
{
    let selected = null;
    const made = [];
    const mk = (tag) => { const e = { tagName: tag.toUpperCase(), style: {}, value: '', select() { selected = e; }, remove() { e.gone = true; } }; made.push(e); return e; };
    const tempCopy = mk('input'); made.length = 0;
    const cc = { navigator: {}, document: { getElementById: (id) => (id === 'tempCopy' ? tempCopy : null), createElement: mk, body: { appendChild() { } },
        execCommand: () => { cc.got = selected && selected.tagName === 'TEXTAREA' ? selected.value : null; return true; } } };
    cc.window = cc;
    vm.createContext(cc);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'utils', 'clipboard.js')), cc);
    const ok = cc.copy('1. Bob\n2. Eve');
    check('copy(): a textarea of its own keeps the line breaks, removed after, #tempCopy untouched',
        ok === true && cc.got === '1. Bob\n2. Eve' && made.length === 1 && made[0].gone === true && tempCopy.value === '', JSON.stringify(cc.got));
}
{
    const sho = node('#SHOSHOBtn');
    sho.click();                                    /* shortcut bar on */
    ctx.setytfunction();
    sho.click();                                    /* off: its rows close */
    check('shortcut bar off closes the open row', shown() === '' && ctx.setyt === 'YES', shown() + ' ' + ctx.setyt);
    sho.click(); ctx.setytfunction();               /* on again, one press on Youtube */
    check('...and after it is on again one press opens the row', shown() === '#yt-hud', shown());
    ctx.setytfunction();
}
/* 9. the player search: two quick searches (a double click, or paste then Enter) */
{
    const sockets = [], timers = [], handled = [];
    function FakeWS(url) { this.url = url; this.readyState = 0; sockets.push(this); }
    FakeWS.prototype.send = function () { }; FakeWS.prototype.close = function () { };
    FakeWS.OPEN = 1;
    ctx.WebSocket = FakeWS;
    const runNow = ctx.setTimeout;
    ctx.setTimeout = (f, ms) => { timers.push({ f, ms }); return timers.length; };
    const fire8s = () => { timers.splice(0).filter((t) => t.ms === 8000).forEach((t) => t.f()); };
    ctx.searchHandler = (q) => handled.push(q);
    node('#searchInput').v = 'SomePlayer';
    const t5 = toasts.length;
    node('#searchBtn').click(); node('#searchBtn').click();
    sockets[1].readyState = 1; sockets[1].onopen();     /* the second (current) search connects */
    fire8s();
    check('two quick searches: the 8 s fallback of the first stays quiet (no "server down", the player is not moved)',
        toasts.length === t5 && handled.length === 0, toasts.slice(t5).map((t) => t.msg).join() + ' / ' + handled.join());
    node('#searchBtn').click(); fire8s();                 /* a search server that does not answer */
    check('...a search that never opens still warns and falls back to the server search',
        toasts.length === t5 + 1 && toasts[t5].kind === 'warning' && handled.join() === 'SomePlayer', toasts.length - t5 + ' / ' + handled.join());
    ctx.setTimeout = runNow;
}
/* 10. the HideAll Script command: its Yes hides the HUD, also when it is hidden already */
{
    const hab = node('#HideAllBthn');
    const yes = () => {
        const t = toasts.length;
        ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=HideAll&?do=', 'Bob', node('m10-' + t), true);
        if (toasts[t]) toasts[t].el.find('.btn.btn-sm.btn-primary.btn-play.btn-do-hideall').click();
    };
    yes();
    check('HideAll command accepted: Hide all is pressed', hab.attrs['aria-pressed'] === 'true', hab.attrs['aria-pressed']);
    yes();
    check('...accepted again while the HUD is hidden: it stays hidden (Hide all is not toggled back)', hab.attrs['aria-pressed'] === 'true', hab.attrs['aria-pressed']);
}
/* 11. the hover colour of the shortcut buttons follows the colour setting changed after boot */
{
    node('#top5MassColor').v = '#111111';
    ctx.bluebtns();
    node('#top5MassColor').v = '#222222';
    node('#sendyt1').mouseenter();
    check('shortcut button hover: the mass colour set after boot', node('#sendyt1').cssv['background-color'] === '#222222', node('#sendyt1').cssv['background-color']);
    node('#sendyt1').mouseleave();
    check('...and transparent again on leave', node('#sendyt1').cssv['background-color'] === 'transparent');
}
/* 12. the player search without snez-relay.js (its script did not load) */
{
    const handled = []; ctx.searchHandler = (q) => handled.push(q);
    const relay = ctx.getSNEZServers; ctx.getSNEZServers = undefined;
    node('#searchInput').v = 'SomePlayer';
    let err = ''; try { node('#searchBtn').click(); } catch (e) { err = e.message; }
    check('search relay missing: a name search falls back to the server search, no error', !err && handled.join() === 'SomePlayer', err || handled.join());
    ctx.getSNEZServers = relay;
}
/* 13. snez-relay.js parseSnezServer reads the presence string updateDetails sends:
 * 'live-arena-' + #server-token + '.agar.io' [+ '&r=' + region + '&m=' + mode], whatever the token is */
{
    const tail = '&r=EU-London&m=:ffa';
    const tokens = { 'packed token': 'abc1234', 'host:port': 'ffa.legendmod.ml:8080', 'host/path': 'ffa.legendmod.ml/el-teams',
        'whole wss arena address': 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-central-2/1-2-3-4' };
    for (const k of Object.keys(tokens)) {
        const t = tokens[k], a = ctx.parseSnezServer('live-arena-' + t + '.agar.io' + tail), b = ctx.parseSnezServer('live-arena-' + t + '.agar.io');
        check('presence ' + k + ': token, region and mode read back', a && a.token === t && a.region === 'EU-London' && a.mode === ':ffa' && b && b.token === t && b.region === '' && b.mode === '', JSON.stringify([a, b]));
    }
    check('presence with markup in the token: rejected', ctx.parseSnezServer('live-arena-<img src=x>.agar.io' + tail) === null);
}
/* 14. server/server-search.js: a party link or IP search leaves the User Scripts panel's Close button (#Backtomenu) alone */
{
    const hidden = [];
    const q = (sel) => { const o = { hide() { hidden.push(sel); return o; }, show() { return o; }, val() { return ''; }, click() { return o; },
        removeClass() { return o; }, addClass() { return o; }, text() { return ''; }, filter() { return { length: 0 }; }, length: 0 }; return o; };
    const c = { console: { log() { }, warn() { } }, $: q, toastr: {}, history: {}, _lmOnLegendWebsite: () => false,
        getParameterByName: ctx.getParameterByName, hideMenu() { }, showSearchHud() { }, hideSearchHud() { }, showMenu2() { } };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'server', 'server-search.js')), c);
    c.searchHandler('agar.io/#ABCDEF');
    check('party link search: #Backtomenu is not hidden', hidden.indexOf('#Backtomenu') < 0, hidden.join());
}
/* 15. server/auto-join.js joinSERVERfindinfo (a join by token, e.g. a click on a player search result): the token's
 * region / mode lookup searches the token itself and leaves the player's search box and search results as they are */
{
    const sockets = [];
    function WS(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    WS.prototype.send = function (d) { this.sent.push(d); }; WS.prototype.close = function () { };
    WS.OPEN = 1;
    ctx.WebSocket = WS;
    ctx._lmSelectHasValue = () => false;
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'server', 'auto-join.js')), ctx);
    let logCleared = false;
    node('#log').html = (v) => { if (v === '') logCleared = true; return node('#log'); };
    node('#searchInput').v = 'MyFriend';
    node('#server-token').v = 'ffa.legendmod.ml:8080';
    ctx.joinSERVERfindinfo();
    const ws = sockets[sockets.length - 1];
    ws.readyState = 1; ws.onopen();
    let err = '';
    try {
        ws.onmessage({ data: JSON.stringify({ type: 'players_list', data: [{ nickname: 'Bob', server: 'live-arena-ffa.legendmod.ml:8080.agar.io&r=EU-London&m=:ffa' }] }) });
    } catch (e) { err = e.message; }
    check('join by token: the lookup searches the token', ws.sent.length === 1 && JSON.parse(ws.sent[0]).data === 'ffa.legendmod.ml:8080', ws.sent.join());
    check('...the search box keeps the player\'s search, the search log is not cleared and gets no lookup line',
        node('#searchInput').v === 'MyFriend' && !logCleared && !err, node('#searchInput').v + ' / ' + logCleared + ' / ' + err);
}
/* 11. admin/ban-system.js: a browser flagged as banned is let in again once the list no longer holds
 * the account, also when the list was deleted (HTTP 404: the page stayed blank) */
for (const resp of [{ status: 200, response: '["aaaa-bbbb"]' }, { status: 404, response: '' }]) {
    const m = new Map([['bannedUID', 'true'], ['bannedUIDFor', '1111-2222']]);
    let reloads = 0, cb = null;
    const bc = { localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) },
        location: { reload: () => reloads++ }, document: { documentElement: {} }, toastr: { error: () => ({ css() { } }) },
        _lmxT: (k) => k, PremiumUsers() { }, getSNEZ: (u, a, b, f) => { cb = f; }, agarioUID: '1111-2222', console: { log() { }, warn() { } } };
    bc.window = bc;
    vm.createContext(bc);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'admin', 'ban-system.js')), bc);
    bc.UIDcontroller();
    cb(resp);
    check('unbanned (ban list HTTP ' + resp.status + '): the ban flag is cleared and the page reloads once',
        !m.has('bannedUID') && !m.has('bannedUIDFor') && reloads === 1 && bc.AgarBannedUIDsAdded === true, JSON.stringify([...m]) + ' reloads ' + reloads);
}
/* Presence consent must cover the exact name and the current attached control. */
{
    const nodes = {}, timers = new Map(), retries = new Map(), packets = [], sockets = [];
    let failSend = false, denyRead = false, denyWrite = false, dropWrite = false;
    const lifecycle = {};
    let nextTimer = 0;
    function el(value = '') {
        return { value, style: {}, children: [], parentElement: null, checked: false, disabled: false, handlers: {},
            appendChild(child) { child.parentElement = this; this.children.push(child); },
            contains(child) { return this === child || this.children.some(c => c.contains && c.contains(child)); },
            remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); this.parentElement = null; },
            addEventListener(name, fn) { this.handlers[name] = fn; }
        };
    }
    for (const id of ['nick','server-token','clantag','server-reconnect','UserProfileName']) nodes[id] = el(id);
    const p = { provider: 'google', id: 'synthetic-id', token: 'synthetic-token', first: 'Test', last: 'Player' };
    const storage = new Map();
    const sc = { URL, Math, Date, JSON, encodeURIComponent, decodeURIComponent, unescape,
        console: { log() {}, warn() {} }, master: { context: p.provider, accessToken: p.token, _lmMonitorProfile: p },
        defaultmapsettings: { hideSkinUrl: true },
        document: { cookie: '', getElementById: id => nodes[id] || null, createElement: () => el(), createTextNode: () => el() },
        localStorage: { getItem: k => { if (denyRead) throw Error('Storage denied'); return storage.get(k) || null; }, setItem: (k,v) => { if (denyWrite) throw Error('Storage denied'); if (!dropWrite) storage.set(k,v); } },
        $: sel => ({ val: () => nodes[sel.slice(1)]?.value || '' }),
        setInterval(fn, ms) { timers.set(++nextTimer,{fn,ms}); return nextTimer; }, clearInterval(id) { timers.delete(id); },
        setTimeout(fn,ms) { retries.set(++nextTimer,{fn,ms}); return nextTimer; }, clearTimeout(id) { retries.delete(id); },
        addEventListener(name,fn) { lifecycle[name] = fn; },
        WebSocket: function () { this.OPEN = 1; this.readyState = 1; this.send = s => { if (failSend) throw Error('synthetic send failure'); packets.push(JSON.parse(s)); }; this.close = () => { this.readyState=3; this.closeCalls=(this.closeCalls||0)+1; }; sockets.push(this); }
    };
    sc.window = sc;
    vm.createContext(sc);
    vm.runInContext(_lmReadSource(path.join(root,'LMexpress','modules','server','snez-relay.js')),sc);
    sc.SNEZServers(); sc.SNEZServers();
    check('presence: repeated startup creates only one UI wait', timers.size === 1);
    const obsoleteWait = [...timers.values()].find(t => t.ms === 100).fn;
    lifecycle.pagehide({persisted:true}); obsoleteWait();
    check('presence: pagehide before UI ready cancels initial wait', timers.size === 0 && sockets.length === 0);
    lifecycle.pageshow({persisted:true}); obsoleteWait();
    check('presence: cached page restores exactly one UI wait and ignores stale wait', timers.size === 1 && sockets.length === 0);
    [...timers.values()].find(t => t.ms === 100).fn(); sockets[0].onopen();
    sc.SNEZServers();
    check('presence: repeated startup creates only one socket and periodic update', sockets.length === 1 && timers.size === 1);
    const update = () => [...timers.values()].find(t => t.ms === 5000).fn();
    const checkbox = () => nodes.UserProfileName.children[0].children[0];
    const namesSent = () => { const d = packets.at(-1).data; return [d.userfirstname,d.userlastname].join('|'); };
    const grant = () => { const c = checkbox(); c.checked = true; c.handlers.change(); };
    check('presence: name off by default', namesSent() === '|' && !checkbox().checked);
    grant(); check('presence: explicit approval sends current name', namesSent() === 'Test|Player' && checkbox().checked);
    p.first = 'Changed'; update();
    check('presence: in-place name change revokes old consent', namesSent() === '|' && !checkbox().checked);
    grant(); check('presence: new name requires fresh consent', namesSent() === 'Changed|Player');
    p.token = sc.master.accessToken = 'synthetic-refresh'; update();
    check('presence: verified same profile and exact name survives token refresh', namesSent() === 'Changed|Player' && checkbox().checked);
    const old = checkbox(); nodes.UserProfileName = el(); update();
    check('presence: replaced control clears live names and recreates unchecked control', namesSent() === '|' && checkbox() !== old && !checkbox().checked);
    old.checked = true; old.handlers.change(); update();
    check('presence: detached old control cannot restore consent', namesSent() === '|' && !checkbox().checked);
    grant(); delete nodes.UserProfileName; update();
    check('presence: missing profile UI clears live names', namesSent() === '|');
    nodes.UserProfileName = el(); update();
    check('presence: restored UI remains opted out', namesSent() === '|' && !checkbox().checked);
    grant(); sc.master._lmMonitorProfile = null; update();
    check('presence: logout clears names and disables consent', namesSent() === '|' && checkbox().disabled);
    let count = packets.length; update(); update(); sockets[0].onopen();
    check('presence: unchanged state and repeated open do not resend', packets.length === count);
    failSend = true; nodes.nick.value = 'new synthetic nickname'; update();
    check('presence: failed send does not publish an update or throw', packets.length === count);
    failSend = false; update();
    check('presence: failed update is retried once without a new state change', packets.length === count+1 && packets.at(-1).data.nickname === nodes.nick.value);
    count = packets.length; update();
    check('presence: successful retry clears pending transmission', packets.length === count);
    const first = sockets[0]; first.readyState = 3; first.onclose(); first.onclose();
    check('presence: duplicate close schedules a single retry', retries.size === 1);
    nodes.nick.value = 'offline synthetic nickname'; update();
    check('presence: disconnected state is not transmitted', packets.length === count);
    const [retryId,retry] = [...retries.entries()][0]; retries.delete(retryId); retry.fn(); retry.fn();
    check('presence: consumed retry cannot create another socket', sockets.length === 2);
    const second = sockets[1]; second.onopen();
    check('presence: reconnect sends latest state exactly once', packets.length === count+1 && packets.at(-1).data.nickname === nodes.nick.value);
    count = packets.length; first.onopen(); first.onclose(); first.onmessage({data:'{"type":"ping"}'});
    check('presence: obsolete socket callbacks cannot send or reconnect', packets.length === count && retries.size === 0);
    second.onmessage({data:'{"type":"ping"}'});
    check('presence: current socket still answers ping', packets.length === count+1 && packets.at(-1).type === 'pong');
    const savedId = storage.get('lm_session_id');
    const changed = () => { nodes.nick.value += 'x'; update(); };
    check('presence: initial generated identifier is persisted and reused', /^lm-/.test(savedId) && packets.filter(x=>x.type==='update_details').every(x=>x.id===savedId));
    sc.document.cookie = 'unrelated=%E0%A4%A'; changed();
    check('presence: malformed unrelated cookie cannot suppress presence', packets.at(-1).id === savedId && packets.at(-1).data.nickname === nodes.nick.value);
    sc.document.cookie = 'unrelated=abc%3B%20__cfduid%3Dsynthetic-forged'; changed();
    check('presence: encoded unrelated cookie cannot supply a session identifier', packets.at(-1).id === savedId);
    sc.document.cookie = 'unrelated=%ZZ; __cfduid=synthetic%2Dlegacy'; changed();
    check('presence: valid legacy cookie retains precedence', packets.at(-1).id === 'synthetic-legacy');
    sc.document.cookie = '__cfduid=%ZZ'; changed();
    check('presence: malformed target cookie falls back to existing storage', packets.at(-1).id === savedId);
    sc.document.cookie = '__cfduid=bad%3Bvalue'; changed();
    check('presence: decoded separator in identifier is rejected', packets.at(-1).id === savedId);
    sc.document.cookie = '__cfduid=bad%7Fvalue'; changed();
    check('presence: decoded control character is rejected', packets.at(-1).id === savedId);
    sc.document.cookie = ''; denyWrite = true; changed();
    check('presence: existing readable identifier works with writes denied', packets.at(-1).id === savedId && packets.at(-1).data.nickname === nodes.nick.value);
    storage.delete('lm_session_id'); count=packets.length; changed();
    check('presence: denied write cannot publish unpersisted identity', packets.length === count);
    denyWrite=false; dropWrite=true; update();
    check('presence: silently dropped write cannot publish unpersisted identity', packets.length === count);
    dropWrite=false; denyRead=true; update();
    check('presence: denied read keeps update pending without new identity', packets.length === count);
    denyRead=false; storage.set('lm_session_id','null'); update();
    check('presence: recovery replaces invalid placeholder and sends latest snapshot once', packets.length === count+1 && /^lm-/.test(packets.at(-1).id) && packets.at(-1).id === storage.get('lm_session_id') && packets.at(-1).data.nickname === nodes.nick.value);
    count=packets.length; update();
    check('presence: recovery does not repeat unchanged snapshot', packets.length === count);
    const oldUpdate = [...timers.values()].find(t=>t.ms===5000).fn;
    const staleOpen=second.onopen, staleClose=second.onclose, staleMessage=second.onmessage;
    nodes['server-reconnect'].handlers.click();
    const staleButton=[...retries.values()][0].fn;
    lifecycle.pagehide({persisted:true}); lifecycle.pagehide({persisted:true});
    check('presence: pagehide closes current socket once and clears periodic and delayed work', second.closeCalls===1 && timers.size===0 && retries.size===0);
    nodes.nick.value='restored nickname'; oldUpdate(); staleButton(); staleOpen(); staleClose(); staleMessage({data:'{"type":"ping"}'});
    check('presence: stale lifecycle callbacks cannot send or reconnect during suspension', packets.length===count && retries.size===0 && sockets.length===2);
    lifecycle.pageshow({persisted:false});
    check('presence: ordinary pageshow does not restart a suspended relay', sockets.length===2 && timers.size===0);
    lifecycle.pageshow({persisted:true}); lifecycle.pageshow({persisted:true});
    check('presence: cached-page restoration creates one connection and one update interval', sockets.length===3 && timers.size===1);
    const third=sockets[2]; third.onopen();
    check('presence: restored connection sends latest snapshot once with existing identifier', packets.length===count+1 && packets.at(-1).data.nickname===nodes.nick.value && packets.at(-1).id===storage.get('lm_session_id'));
    count=packets.length; nodes.nick.value='next nickname'; oldUpdate(); staleButton(); staleClose();
    check('presence: obsolete timers cannot affect a restored connection', packets.length===count && retries.size===0);
    update();
    check('presence: current update interval still sends changed state', packets.length===count+1 && packets.at(-1).data.nickname===nodes.nick.value);
    third.readyState=3; third.onclose(); const staleRetry=[...retries.values()][0].fn;
    lifecycle.pagehide({persisted:true}); staleRetry();
    check('presence: pagehide cancels pending network reconnect', retries.size===0 && timers.size===0 && sockets.length===3);
    lifecycle.pageshow({persisted:true}); staleRetry();
    check('presence: obsolete reconnect cannot create a duplicate after restoration', sockets.length===4 && timers.size===1 && retries.size===0);
    lifecycle.pagehide({persisted:false});
    check('presence: navigating away closes even a not-yet-open connection', sockets[3].closeCalls===1 && timers.size===0 && retries.size===0);
}
/* Archived presence backend: synthetic statements and sockets, no database or network. */
{
    const source = _lmReadSource(path.join(root,'quarantine','server-side','server-side','lm-server','server.js')).replace(/\r\n/g,'\n');
    const extract=(start,end)=>{const i=source.indexOf(start),j=source.indexOf(end,i+start.length);if(i<0||j<0)throw Error('backend test source boundary missing');return source.slice(i,j);};
    const operations=[], clients=new Map(), liveOwners=new Map(), sockets=new Set(), sent=[];
    let connect, heartbeat, rows=[], historyRows=[], nextSession=10, failEvent=false, failUpsert=false, nextSocket=0;
    const closedIds=new Set(), shutdownOps=[];
    let clockOffset=0, searchQueries=0;
    const baseClock=Date.now();
    const Clock={now:()=>baseClock+clockOffset};
    const b={clients, liveOwners, JSON, Date:Clock, Buffer, WebSocket:{OPEN:1}, console:{error(){},log(){}}, PING_INTERVAL_MS:30000,
        db:{transaction:fn=>(...args)=>{const checkpoint=operations.length,oldClosed=new Set(closedIds);try{return fn(...args);}catch(e){operations.length=checkpoint;closedIds.clear();for(const id of oldClosed)closedIds.add(id);throw e;}},prepare:()=>({run:id=>operations.push(['heartbeat',id]),all:()=>historyRows}),close:()=>shutdownOps.push('db-close')},
        clearInterval:()=>shutdownOps.push('clear'), pingInterval:1, httpServer:{close:()=>shutdownOps.push('http-close')}, process:{env:{LM_RELAY_MAX_CONNECTIONS:'32',LM_RELAY_GLOBAL_SEARCH_RATE:'20'},exit:()=>shutdownOps.push('exit')},
        wss:{clients:sockets,on(name,fn){if(name==='connection')connect=fn;},close:()=>shutdownOps.push('ws-close')},
        getClientIP:()=> 'synthetic-ip', geolocateCountry:()=> 'xx', crypto:{randomUUID:()=> 'synthetic-socket-'+ ++nextSocket},
        parseServerString:()=>({region:'',mode:''}), tagHash:v=>v||'', tagPlainFor:()=>'',
        sanitize:v=>String(v||''), resolvePlayerId:(d,sid)=>d.agarioUID||d.AID||'ws:'+sid,
        stmtUpsertPlayer:{run:data=>{if(failUpsert)throw Error('synthetic write failure');operations.push(['upsert',data.session_id]);}},
        stmtUpsertProfile:{run:data=>operations.push(['profile',data.player_id])},
        stmtCreateSession:{run:data=>{operations.push(['create',data.player_id]);return {lastInsertRowid:++nextSession};}},
        stmtDeletePlayer:{run:id=>operations.push(['delete',id])},
        stmtCloseSession:{run:data=>{if(closedIds.has(data.id))return {changes:0};closedIds.add(data.id);operations.push(['close',data.id]);return {changes:1};}},
        stmtRefreshSessionCount:{run:data=>operations.push(['count',data.pid])},
        stmtInsertEvent:{run:data=>{if(failEvent)throw Error('synthetic event failure');operations.push(['event',data.event_type,data.player_id,data.session_id]);}},
        stmtAddPlayTime:{run:(seconds,id)=>operations.push(['play',seconds,id])},
        stmtSearchPlayers:{all:()=>{searchQueries++;return rows;}},
        setInterval(fn){heartbeat=fn;}
    };
    vm.createContext(b);
    vm.runInContext(extract('const WS_MAX_MESSAGE_BYTES =','const wss = new WebSocketServer')+'\n'+extract("wss.on('connection', (ws, req) => {","\nfunction handleSearch")+ '\n'+extract('function handleSearch(ws, msg) {','\n// ---------------------------------------------------------------------------')+'\n'+extract('const pingInterval = setInterval','\n// ---------------------------------------------------------------------------').replace('const pingInterval =','var pingInterval =')+'\n'+extract('function getPlaySessions(','// Helper: determine a stable player_id')+'\n'+extract('function historyInteger(', 'const httpServer = http.createServer')+'\n'+source.slice(source.indexOf('let shuttingDown = false;')),b);
    const socket=()=>{const handlers={};const ws={readyState:1,bufferedAmount:0,on(name,fn){handlers[name]=fn;},terminate(){this.terminated=(this.terminated||0)+1;handlers.close();},send(msg){sent.push(JSON.parse(msg));},close(){shutdownOps.push('socket-close');handlers.close();},handlers};sockets.add(ws);connect(ws,{});return ws;};
    const seed=ws=>{const info=clients.get(ws);liveOwners.set(info.sessionId,ws);Object.assign(info,{historySessionId:++nextSession,playerId:'synthetic-player',accumulatedPlaySecs:20,lastNickname:'synthetic-nick'});};
    rows=[{nickname:'hidden',country:'gr',hidecountry:1},{nickname:'visible',country:'de',hidecountry:0}];
    b.handleSearch({readyState:1,bufferedAmount:0,send(msg){sent.push(JSON.parse(msg));}},{});
    const result=sent.at(-1).data;
    check('backend presence: hidden country suppressed in both public fields',result[0].country==='un' && result[0].extra.ip_info.country==='un' && result[0].hidecountry===true);
    check('backend presence: visible country and response shape preserved',result[1].country==='de' && result[1].extra.ip_info.country==='de' && result[1].hidecountry===false);
    let ws=socket();seed(ws);ws.handlers.close();ws.handlers.close();
    check('backend presence: ordinary close finalizes history exactly once',!clients.has(ws)&&operations.map(o=>o[0]).join(',')==='delete,close,event,play');
    operations.length=0;ws=socket();seed(ws);ws.handlers.error();ws.handlers.close();
    check('backend presence: socket error finalizes history before termination',!clients.has(ws)&&ws.terminated===1&&operations.map(o=>o[0]).join(',')==='delete,close,event,play');
    operations.length=0;ws=socket();seed(ws);clients.get(ws).alive=false;heartbeat();ws.handlers.close();
    check('backend presence: heartbeat expiry finalizes history exactly once',!clients.has(ws)&&ws.terminated===1&&operations.map(o=>o[0]).join(',')==='delete,close,event,play');
    const update=(ws,id,uid,nick='synthetic-nick')=>b.handleUpdateDetails(ws,{id,data:{agarioUID:uid,nickname:nick,server:'synthetic-server'}},'synthetic-ip','xx');
    operations.length=0; const oldSocket=socket(), newSocket=socket();
    update(oldSocket,'shared-id','account-a');update(newSocket,'shared-id','account-b');
    check('backend presence: last successful update owns shared live row',liveOwners.get('shared-id')===newSocket);
    operations.length=0;oldSocket.handlers.message(JSON.stringify({type:'pong'}));oldSocket.handlers.close();
    check('backend presence: superseded socket cannot refresh or delete newer live row',liveOwners.get('shared-id')===newSocket&&!operations.some(o=>o[0]==='delete'||o[0]==='heartbeat'));
    clients.get(newSocket).alive=false;
    newSocket.handlers.message(JSON.stringify({type:'pong'}));
    check('backend presence: current owner can refresh live row',operations.some(o=>o[0]==='heartbeat'&&o[1]==='shared-id'));
    operations.length=0;const prior=clients.get(newSocket).historySessionId;
    update(newSocket,'shared-id','account-c');
    const next=clients.get(newSocket).historySessionId;
    check('backend presence: reported account transition closes old session and creates new one',next!==prior&&operations.some(o=>o[0]==='close'&&o[1]===prior)&&operations.some(o=>o[0]==='create'&&o[1]==='account-c'));
    check('backend presence: transition events reference matching player and session',operations.some(o=>o[0]==='event'&&o[1]==='disconnect'&&o[2]==='account-b'&&o[3]===prior)&&operations.some(o=>o[0]==='event'&&o[1]==='connect'&&o[2]==='account-c'&&o[3]===next));
    operations.length=0;failEvent=true;update(newSocket,'shared-id','account-d');failEvent=false;
    check('backend presence: failed history transaction retains previous in-memory identity',clients.get(newSocket).playerId==='account-c'&&clients.get(newSocket).historySessionId===next&&operations.map(o=>o[0]).join(',')==='upsert');
    update(newSocket,'shared-id','account-d');
    check('backend presence: later update retries failed identity transition',clients.get(newSocket).playerId==='account-d');
    operations.length=0;failUpsert=true;update(newSocket,'changed-id','account-d');failUpsert=false;
    check('backend presence: failed live upsert cannot transfer ownership',liveOwners.get('shared-id')===newSocket&&!liveOwners.has('changed-id')&&clients.get(newSocket).sessionId==='shared-id');
    update(newSocket,'changed-id','account-d');
    check('backend presence: changed live identifier releases only previous owned row',!liveOwners.has('shared-id')&&liveOwners.get('changed-id')===newSocket&&operations.some(o=>o[0]==='delete'&&o[1]==='shared-id'));
    newSocket.handlers.close();
    check('backend presence: closing owner releases current row',!liveOwners.has('changed-id')&&operations.some(o=>o[0]==='delete'&&o[1]==='changed-id'));
    const hist=socket(); operations.length=0; update(hist,'history-id','synthetic-history');
    const histId=clients.get(hist).historySessionId;
    check('backend presence: count refreshed only on successful new session',operations.filter(o=>o[0]==='count').length===1);
    operations.length=0;update(hist,'history-id','synthetic-history','renamed');
    check('backend presence: ordinary state update does not increment session count',!operations.some(o=>o[0]==='count'));
    const now=Math.floor(Clock.now()/1000);
    historyRows=[{player_id:'synthetic-history',session_id:101,event_type:'connect',is_playing:1,timestamp:now-60},{player_id:'synthetic-history',session_id:102,event_type:'disconnect',timestamp:now-30}];
    let history=b.getPlaySessions(null,null,null,null,200);
    check('backend presence: unmatched crash-era session is unknown, not ongoing or cross-paired',history.length===1&&history[0].incomplete&&history[0].duration_secs===null&&history[0].ended_at===null);
    historyRows.push({player_id:'synthetic-history',session_id:101,event_type:'disconnect',timestamp:now-10});
    history=b.getPlaySessions(null,null,null,null,200);
    check('backend presence: playing at connection is paired with same-session end',history.length===1&&history[0].duration_secs===50);
    Object.assign(clients.get(hist),{lastIsPlaying:true,playStartTime:(now-20)*1000});
    historyRows=[{player_id:'synthetic-history',session_id:histId,event_type:'play_start',timestamp:now-20}];
    history=b.getPlaySessions(null,null,null,null,200);
    check('backend presence: ongoing requires matching current live play start',history[0].ongoing&&history[0].duration_secs>=20);
    history=b.getPlaySessions(null,null,now-1,null,200);
    check('backend presence: historical cutoff does not claim ongoing play',history[0].incomplete&&!history[0].ongoing);
    operations.length=0;newSocket.handlers.message(JSON.stringify({type:'pong'}));
    check('backend presence: obsolete connection cannot process messages',operations.length===0);
    const paced=socket();const search=()=>paced.handlers.message(JSON.stringify({type:'search'}));
    let q0=searchQueries;for(let i=0;i<5;i++)search();
    check('backend presence: ordinary search and bounded burst remain supported',searchQueries===q0+5&&clients.has(paced));
    search();
    check('backend presence: excessive search closes before another database query',searchQueries===q0+5&&!clients.has(paced)&&paced.terminated===1);
    const normal=socket();normal.handlers.message(JSON.stringify({type:'search'}));clockOffset+=1000;
    normal.handlers.message(JSON.stringify({type:'search'}));
    check('backend presence: elapsed time replenishes message budget',clients.has(normal)&&clients.get(normal).messageBudget>=32);
    const malformed=socket();for(let i=0;i<41;i++)malformed.handlers.message('{');
    check('backend presence: malformed JSON also consumes bounded message budget',!clients.has(malformed)&&malformed.terminated===1);
    const slow=socket();slow.bufferedAmount=2*1024*1024+1;q0=searchQueries;
    slow.handlers.message(JSON.stringify({type:'search'}));
    check('backend presence: backpressured search closes before SQL',searchQueries===q0&&!clients.has(slow)&&slow.terminated===1);
    const near=socket();near.bufferedAmount=2*1024*1024-1;q0=sent.length;
    near.handlers.message(JSON.stringify({type:'search'}));
    check('backend presence: projected response cannot exceed outbound queue limit',sent.length===q0&&!clients.has(near));
    const unicode=socket(),text=JSON.stringify({type:'players_list',data:['\u0800'.repeat(100)]});
    let encoded,frameOptions;unicode.send=(packet,options)=>{encoded=packet;frameOptions=options;};
    b.sendRelayPacket(unicode,text);
    check('backend presence: Unicode sends UTF-8 bytes as a text frame',Buffer.isBuffer(encoded)&&encoded.length===Buffer.byteLength(text)&&encoded.length>text.length&&encoded.toString('utf8')===text&&frameOptions.binary===false);
    unicode.handlers.close();
    operations.length=0;const pong=socket();update(pong,'pong-id','account-pong');operations.length=0;
    pong.handlers.message(JSON.stringify({type:'pong'}));clients.get(pong).alive=false;pong.handlers.message(JSON.stringify({type:'pong'}));pong.handlers.message(JSON.stringify({type:'pong'}));
    check('backend presence: unsolicited or repeated pong cannot trigger extra database refresh',operations.filter(o=>o[0]==='heartbeat').length===1);
    check('backend presence: transport payload cap is configured',source.includes('maxPayload: WS_MAX_MESSAGE_BYTES')&&source.includes('WS_MAX_MESSAGE_BYTES = 64 * 1024'));
    check('backend presence: invalid pagination is bounded',b.historyInteger('-1',100,1,500)===1&&b.historyInteger('99999',100,1,500)===500&&b.historyInteger('-9',0,0,100000)===0&&b.historyInteger('999999999',0,0,100000)===100000&&b.historyInteger('1e100',100,1,500)===100);
    check('backend presence: optional capacity defaults preserve existing clients',b.relayLimit(undefined)===0&&b.relayLimit('0')===0&&b.relayLimit('32')===32);
    let rejectedConfig=false;try{b.relayLimit('-1')}catch(e){rejectedConfig=true;}
    check('backend presence: invalid capacity configuration fails explicitly',rejectedConfig);
    clockOffset+=1000;const globalBefore=searchQueries;
    for(let i=0;i<20;i++){const s=socket();s.handlers.message(JSON.stringify({type:'search'}));s.handlers.close();}
    const over=socket();over.handlers.message(JSON.stringify({type:'search'}));
    check('backend presence: aggregate search budget spans separate connections',searchQueries===globalBefore+20&&!clients.has(over)&&over.terminated===1);
    clockOffset+=1000;const recovery=socket();recovery.handlers.message(JSON.stringify({type:'search'}));
    check('backend presence: aggregate budget replenishes without reconnect state leakage',clients.has(recovery)&&searchQueries===globalBefore+21);recovery.handlers.close();
    const held=[];while(clients.size<32){held.push(socket());}
    const refused=socket();
    check('backend presence: configured connection limit rejects before state allocation',clients.size===32&&!clients.has(refused)&&refused.terminated===1);
    held.pop().handlers.close();const replacement=socket();
    check('backend presence: released capacity permits replacement connection',clients.size===32&&clients.has(replacement));
    operations.length=0;b.shutdown();b.shutdown();
    check('backend presence: shutdown finalizes active history once before closing database',clients.size===0&&operations.some(o=>o[0]==='close'&&o[1]===histId)&&shutdownOps.filter(x=>x==='db-close').length===1&&shutdownOps.indexOf('db-close')<shutdownOps.indexOf('exit'));
}
/* one owner for the row toggles and their show/hide helpers: ui/panel-toggles.js (chat-panel-toggles.js
 * had a second copy of all 12, never used as panel-toggles.js loads first) */
{
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name)) files.push(p); } };
    walk(path.join(root, 'LMexpress', 'modules'));
    for (const n of names.slice(0, 12)) {
        const re = new RegExp('window\\.' + n + '\\s*=(?!=)|[\'"]' + n + '[\'"]\\s*:|function ' + n + '\\s*\\(');
        const owners = files.filter((f) => re.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(path.join(root, 'LMexpress', 'modules'), f).replace(/\\/g, '/'));
        check(n + ' is defined once (ui/panel-toggles.js)', owners.length === 1 && owners[0] === 'ui/panel-toggles.js', owners.join());
    }
}
console.log(failed ? failed + ' failed' : 'all shortcut row checks passed');
/* Chat embeds must remain escaped even if the owner did not load at startup. */
{
    const original = ctx.LM.utils.escapeHtml;
    const savedOpen = ctx.open;
    const opened = [];
    ctx.open = (...a) => opened.push(a);
    delete ctx.LM.utils.escapeHtml;
    ctx._lmChatEmbedsLoaded = false;
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'chat/chat-embeds.js')), ctx);
    const handle = ctx.LM.chat.handleCommand;
    const start = toasts.length;
    handle('[url]https://example.invalid/a?x=1&y=2[/url]', '<b>test</b>', node('escape-check'));
    const t = toasts[start];
    check('chat link: missing escaper falls back safely, keeps the link and isolates opener',
        !!t && t.msg.includes('&lt;b&gt;test&lt;/b&gt;') && t.msg.includes('x=1&amp;y=2') && t.msg.includes('rel="noopener"'));
    if (t) t.el.find('#acceptURL').click();
    check('chat link: accepted URL uses noopener', opened.length === 1 && opened[0][0] === 'https://example.invalid/a?x=1&y=2' && opened[0][2] === 'noopener');
    let called = 0;
    ctx.LM.utils.escapeHtml = v => { called++; return original(v); };
    handle('[tag]<b>team</b>[/tag]', '<i>nick</i>', node('escape-late'));
    check('chat embed: late-loaded owner used and tag remains escaped', called >= 2 && toasts[toasts.length - 1].msg.includes('&lt;b&gt;team&lt;/b&gt;'));
    ctx.LM.utils.escapeHtml = original;
    ctx.open = savedOpen;
}
{
    const before = toasts.length;
    const unclassified = node('unclassified-command');
    ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=NamePerm&?do=', 'Bob', unclassified);
    check('unknown direct caller cannot authorize a team-only command', toasts.length === before && unclassified.removed);
}
/* Acceptance is a one-shot action tied to the context in which the prompt was created. */
{
    const before = { game: ctx.legendmod, socket: ctx.application.socket, profile: ctx.application.selectedProfile,
        replay: ctx.lmReplayActive, session: ctx._lmRpSess, tag: node('#clantag').v, nick: node('#nick').v };
    ctx.legendmod = { socket: { readyState: 1 }, _connectSeq: 5, ws: 'wss://example.invalid' };
    ctx.application.socket = {}; ctx.application.selectedProfile = 0;
    ctx.lmReplayActive = () => false; ctx._lmRpSess = 1;
    const prompt = () => {
        node('#nick').v = 'Me'; node('#clantag').v = 'LM';
        const start = toasts.length;
        ctx.MsgCommands1('[tag]NEW[/tag]', 'Bob', node('acceptance-' + start), false);
        return toasts[start].el;
    };
    const accept = t => t.find('#acceptURL').click();
    let t = prompt(), n = submits;
    accept(t); accept(t);
    check('chat acceptance: one submission even on repeated click', submits === n + 1 && node('#clantag').v === 'NEW');
    const changes = [
        ['connection generation', () => { ctx.legendmod._connectSeq++; }],
        ['game socket', () => { ctx.legendmod.socket = { readyState: 1 }; }],
        ['game socket close', () => { ctx.legendmod.socket.readyState = 3; }],
        ['server URL', () => { ctx.legendmod.ws = 'wss://other.invalid'; }],
        ['relay socket', () => { ctx.application.socket = {}; }],
        ['profile', () => { ctx.application.selectedProfile = 1; }],
        ['nickname', () => { node('#nick').v = 'Changed'; }],
        ['clan tag', () => { node('#clantag').v = 'Changed'; }],
        ['replay session', () => { ctx._lmRpSess++; }],
        ['active replay', () => { ctx.lmReplayActive = () => true; }]
    ];
    for (const [label, change] of changes) {
        t = prompt(); n = submits; change(); accept(t);
        check('chat acceptance: rejects changed ' + label, submits === n);
    }
    ctx.lmReplayActive = () => false;
    t = prompt(); n = submits;
    t.find('.btn-nodo-hideall, .btn-nodo-NamePerm, .btn-nodo-troll, .btn-lm-norejoin').click();
    accept(t);
    check('chat acceptance: decline consumes action', submits === n && node('#clantag').v === 'LM');
    t = prompt(); n = submits;
    t[0].nodeType = 1; t[0].isConnected = false; accept(t);
    check('chat acceptance: detached toast is inert', submits === n);
    ctx.legendmod = before.game; ctx.application.socket = before.socket; ctx.application.selectedProfile = before.profile;
    ctx.lmReplayActive = before.replay; ctx._lmRpSess = before.session;
    node('#clantag').v = before.tag; node('#nick').v = before.nick;
}
/* Delayed chat callbacks must not overwrite newer UI state. */
{
    const before = { game: ctx.legendmod, profile: ctx.application.selectedProfile, session: ctx._lmRpSess,
        replay: ctx.lmReplayActive, set: ctx.setTimeout, clear: ctx.clearTimeout,
        apply: ctx.lmHudBgImage, saved: ctx.lmHudBgSaved };
    let next = 0, pending = new Map(), callbacks = new Map(), restores = 0;
    ctx.setTimeout = (fn, ms) => { const id = ++next; pending.set(id, ms); callbacks.set(id, fn); return id; };
    ctx.clearTimeout = id => pending.delete(id);
    const fire = id => { pending.delete(id); callbacks.get(id)(); };
    ctx.legendmod = { socket: { readyState: 1 }, _connectSeq: 5, ws: 'wss://example.invalid' };
    ctx.application.selectedProfile = 0; ctx._lmRpSess = 1; ctx.lmReplayActive = () => false;
    const cmd = name => ctx.LM.chat.handleCommand('Legend.Mod&?player=Bob&?com=' + name + '&?do=', 'Bob', node('timer-cmd-' + next), true);
    const hello = () => {
        node('#nick').v = 'Me'; node('#clantag').v = 'LM'; node('#message-box').cssv.display = 'none';
        cmd('Hello'); return next;
    };
    let n = submits, id = hello();
    cmd('Hello');
    check('Hello: one pending timer, repeat does not submit', pending.size === 1 && pending.get(id) === 5000 && submits === n + 1);
    fire(id);
    check('Hello: unchanged context restores nickname and submits once', node('#nick').v === 'Me' && submits === n + 2 && ctx._lmHelloNick == null);
    id = hello(); n = submits; node('#nick').v = 'New Nick'; fire(id);
    check('Hello: user nickname edit is not overwritten', node('#nick').v === 'New Nick' && submits === n && ctx._lmHelloNick == null);
    for (const [label, change] of [
        ['server generation', () => ctx.legendmod._connectSeq++],
        ['profile', () => ctx.application.selectedProfile++],
        ['clan tag', () => { node('#clantag').v = 'NEW'; }],
        ['replay session', () => ctx._lmRpSess++],
        ['active replay', () => { ctx.lmReplayActive = () => true; }]
    ]) {
        id = hello(); n = submits; change(); fire(id);
        check('Hello: stale ' + label + ' cannot submit or restore old nickname', submits === n && node('#nick').v === 'Hello Team' && ctx._lmHelloNick == null);
        ctx.lmReplayActive = () => false;
    }
    id = hello(); n = submits;
    // Simulate an already delivered old timer callback after a new command started.
    fire(id); const newer = hello(); n = submits;
    fire(id);
    check('Hello: old callback cannot clear a newer operation', submits === n && node('#nick').v === 'Hello Team' && pending.has(newer));
    fire(newer);
    ctx.lmHudBgSaved = () => 'saved.png';
    ctx.lmHudBgImage = (sel, image) => { restores++; node(sel).cssv['background-image'] = image; node(sel).cssv.opacity = 0.8; };
    const hud = node('#top5-hud');
    cmd('Team5'); const first = next;
    cmd('Team5'); const latest = next;
    check('Team5: overlapping banners retain one twelve-second timer', !pending.has(first) && pending.get(latest) === 12000 && pending.size === 1);
    fire(first);
    check('Team5: superseded callback does not remove current banner', restores === 0 && /icogeneral/.test(hud.cssv['background-image']));
    fire(latest);
    check('Team5: current timer restores saved theme exactly once', restores === 1 && hud.cssv['background-image'] === 'saved.png');
    cmd('Team5'); id = next; hud.cssv['background-image'] = 'new-theme.png'; fire(id);
    check('Team5: newer theme background remains intact', restores === 1 && hud.cssv['background-image'] === 'new-theme.png');
    cmd('Team5'); id = next; hud.cssv.opacity = 0.4; fire(id);
    check('Team5: temporary image removed while newer opacity is retained', restores === 2 && hud.cssv.opacity === 0.4 && hud.cssv['background-image'] === 'saved.png');
    cmd('Team5'); id = next; const element = hud[0]; hud[0] = { style: {} }; fire(id); hud[0] = element;
    check('Team5: replacement HUD is not overwritten by old callback', restores === 2);
    ctx.legendmod = before.game; ctx.application.selectedProfile = before.profile; ctx._lmRpSess = before.session;
    ctx.lmReplayActive = before.replay; ctx.setTimeout = before.set; ctx.clearTimeout = before.clear;
    ctx.lmHudBgImage = before.apply; ctx.lmHudBgSaved = before.saved;
}
process.exit(failed ? 1 : 0);
