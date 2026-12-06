/* Shortcut bar rows above the minimap (LMexpress.js, legacy, kept as they were)
 * node developers/tests/shortcutrows.js [LMexpress.js (no longer read)] [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const root = path.join(__dirname, '..', '..');
const og = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};
/* a top-level function up to the next top-level function */
const fn = (text: string, name: string): string => {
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

interface FakeStyle {
    setProperty?(): void;
    backgroundImage?: string;
    opacity?: string;
}
interface FakeDomHolder {
    style: FakeStyle;
    nodeType?: number;
    isConnected?: boolean;
}
type EventFn = (ev?: Record<string, unknown>) => void;
interface FakeJq {
    sel: string;
    shown: boolean | null;
    cssv: Record<string, unknown>;
    v: string;
    handlers: Array<() => void>;
    length: number;
    removed: boolean;
    attrs: Record<string, string>;
    ev: Record<string, EventFn[]>;
    0: FakeDomHolder;
    show(): FakeJq;
    hide(): FakeJq;
    css(k: string | Record<string, unknown>, v?: unknown): unknown;
    val(v?: string): unknown;
    click(f?: () => void): FakeJq;
    find(s: string): FakeJq;
    attr(k: string, v?: string): unknown;
    text(): FakeJq;
    html(v?: unknown): FakeJq;
    remove(): void;
    mouseenter(f?: EventFn): FakeJq;
    mouseleave(f?: EventFn): FakeJq;
    blur(f?: EventFn): FakeJq;
    keyup(f?: EventFn): FakeJq;
    focusout(f?: EventFn): FakeJq;
    on(n: string, f?: EventFn): FakeJq;
    bind(n: string, f?: EventFn): FakeJq;
    off(): FakeJq;
    tooltip(): FakeJq;
    toggleClass(): FakeJq;
    focus(): FakeJq;
    select(): FakeJq;
    filter(): FakeJq;
    is(): boolean;
}
interface FakeWsInstance {
    url: string;
    readyState: number;
    onopen?: () => void;
    close(): void;
    send(d: string): void;
}
interface FakeWsCtor {
    new(url: string): FakeWsInstance;
    OPEN: number;
}
interface FakeToastItem {
    kind: string;
    msg: string;
    el: FakeJq;
}
interface ShortcutCtx extends vm.Context {
    window: ShortcutCtx;
    $: (sel: string | FakeJq) => FakeJq;
    AdminRights: number;
    playerMsg: string;
    commandMsg: string;
    yt1url: string;
    yt6url: string;
    CopyTkPwLb2?: string;
    realmode: unknown;
    region: unknown;
    setyt: string;
    legendmod: Record<string, unknown>;
    targetingLeadX?: number;
    setTimeout: (f: () => void, ms?: number) => number;
    clearTimeout: (id: number) => void;
    WebSocket: FakeWsCtor;
    searchHandler?: (q: string) => void;
    getSNEZServers?: unknown;
    _lmChatEmbedsLoaded?: boolean;
    open?: ((...a: unknown[]) => void) | undefined;
    application: { lastSentClanTag: string; socket?: Record<string, unknown> | undefined; selectedProfile?: number | undefined; sendChatMessage(op: number, text: string): void; calculateMapSector?: () => string };
    LM: {
        boot: { bindEvents(): void };
        utils: { escapeHtml?: (v: unknown) => string };
        chat: { handleCommand(msg: string, sender: string, el: FakeJq, trusted?: boolean): void };
    };
    lmReplayActive?: (() => boolean) | undefined;
    _lmRpSess?: number | undefined;
    _lmHelloNick?: unknown;
    lmHudBgImage(sel: string, image: string): void;
    lmHudBgSaved(): string;
    setytfunction(): void;
    setmessagecomfunction(): void;
    seticonfunction(): void;
    setscriptingfunction(): void;
    sendyt1(): void;
    sendyt6(): void;
    msgcommand1f(): void;
    msgcommand2f(): void;
    msgcommand3f(): void;
    msgcommand4f(): void;
    msgcommand6f(): void;
    MsgCommands1(msg: string, sender: string, el: FakeJq, trusted?: boolean): void;
    disconnect2min(): void;
    disconnectnow(): void;
    bluebtns(): void;
    parseSnezServer(s: string): { token: string; region: string; mode: string } | null;
    joinSERVERfindinfo(): void;
}

/* fake jQuery: one state object per selector */
const els: Record<string, FakeJq> = {};
const node = (sel: string | FakeJq): FakeJq => {
    if (sel && typeof sel === 'object' && els[sel.sel] === sel) return sel;
    const key = sel as string;
    if (els[key]) return els[key];
    const e = {
        sel: key, shown: null as boolean | null, cssv: {} as Record<string, unknown>, v: '', handlers: [] as Array<() => void>, length: 1, removed: false,
        attrs: {} as Record<string, string>, ev: {} as Record<string, EventFn[]>,
        0: { style: { setProperty() { } } as FakeStyle }
    } as unknown as FakeJq;
    els[key] = e;
    Object.defineProperties(e[0].style, {
        backgroundImage: { get: () => String(e.cssv['background-image'] || ''), set: (v: unknown) => { e.cssv['background-image'] = v; } },
        opacity: { get: () => String(e.cssv.opacity ?? ''), set: (v: unknown) => { e.cssv.opacity = v; } }
    });
    e.show = () => { e.shown = true; return e; };
    e.hide = () => { e.shown = false; return e; };
    e.css = (k: string | Record<string, unknown>, v?: unknown) => { if (typeof k === 'object') { Object.assign(e.cssv, k); return e; } if (v === undefined) return e.cssv[k]; e.cssv[k] = v; return e; };
    e.val = (v?: string) => { if (v === undefined) return e.v; e.v = v; return e; };
    e.click = (f?: () => void) => { if (f) e.handlers.push(f); else e.handlers.forEach((h) => h.call(e)); return e; };
    e.find = (s: string) => node(key + ' ' + s);
    e.attr = (k: string, v?: string) => { if (v === undefined) return e.attrs[k]; e.attrs[k] = v; return e; };
    e.text = () => e; e.html = () => e; e.remove = () => { e.removed = true; };
    const ev = (n: string) => (f?: EventFn) => { if (typeof f === 'function') (e.ev[n] = e.ev[n] || []).push(f); else (e.ev[n] || []).forEach((h) => h.call(e, {})); return e; };
    (['mouseenter', 'mouseleave', 'blur', 'keyup', 'focusout'] as const).forEach((n) => { e[n] = ev(n); });
    e.on = e.bind = (n: string, f?: EventFn) => ev(n.split('.')[0])(f);
    e.off = e.tooltip = e.toggleClass = e.focus = e.select = e.filter = () => e; e.is = () => false;
    return e;
};
const toasts: FakeToastItem[] = [], sent: Array<[number, string]> = [], typed: string[] = [], audio: string[] = [];
let submits = 0;
const toast = (kind: string) => (msg: string): FakeJq => { const t = node('toast' + toasts.length); toasts.push({ kind, msg, el: t }); return t; };
const copied: unknown[] = [];
const ctx = {
    console: { log() { }, warn() { } }, encodeURIComponent, decodeURIComponent, RegExp, String,
    $: node, toastr: { info: toast('info'), warning: toast('warning'), success: toast('success') },
    application: { lastSentClanTag: 'LM', sendChatMessage: (op: number, text: string) => sent.push([op, text]) },
    document: { getElementById: (id: string) => ({ value: node('#' + id).v }), querySelector: (sel: string) => node(sel)[0] },
    KeyEvent: { simulate: () => typed.push(node('#message').v) },
    setTimeout: (f: () => void) => { f(); return 1; }, clearTimeout() { },
    newsubmit: () => { submits++; }, lmHudBgImage() { }, lmHudBgSaved: () => '', canvasbimg: '',
    Audio: function (this: { play: () => { catch: () => void } }, url: string) { audio.push(url); this.play = () => ({ catch() { } }); },
    _lmxT: (k: string) => k, _lmxE: (k: string) => k,
    Premadeletter22: 'Player', Premadeletter23: 'asks', Premadeletter24: 'Yes', Premadeletter25: 'No', Premadeletter26: 'name',
    Premadeletter27: 'troll', Premadeletter39: 'no tag', Premadeletter123: 'Team',
    seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES', AdminRights: 0,
    playerMsg: '', commandMsg: '', otherMsg: '', LegendClanSymbol: '0',
    yt1url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', yt6url: 'https://www.youtube.com/watch?v=promo000001',
    localStorage: { getItem: () => null, setItem() { } },
    copy: (t: unknown) => copied.push(t),
    copyToClipboardAll: () => copied.push(ctx.CopyTkPwLb2)
} as unknown as ShortcutCtx;
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const shown = (): string => ['#images-hud', '#msgcommands-hud', '#yt-hud', '#scripting-hud'].filter((s) => node(s).shown).join();

/* 1. row toggles */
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

/* 2. Youtube button */
node('#clantag').v = ''; node('#nick').v = 'Bob';
ctx.sendyt1();
check('no clan tag: nothing sent, a hint shown', sent.length === 0 && toasts.length === 1 && toasts[0].kind === 'info', JSON.stringify(sent));
node('#clantag').v = 'LM';
ctx.sendyt1(); ctx.sendyt6();
check('Youtube 1 and 6 post [yt]link[/yt] on the team chat (101)', sent.length === 2 && sent[0][0] === 101 && sent[0][1] === '[yt]' + ctx.yt1url + '[/yt]' && sent[1][1] === '[yt]' + ctx.yt6url + '[/yt]', JSON.stringify(sent));

/* 3. script commands sent */
sent.length = 0; node('#nick').v = 'Me & you';
ctx.msgcommand1f(); ctx.msgcommand2f(); ctx.msgcommand3f(); ctx.msgcommand4f(); ctx.msgcommand6f();
check('Hello / Laugh / Name / Troll / Insane sent with the nick and command',
    sent.map((s) => s[1]).join('|') === ['Hello', 'Team5', 'NamePerm', 'dTroll2', 'HideAll'].map((c) => 'Legend.Mod&?player=Me%20%26%20you&?com=' + c + '&?do=').join('|'), sent.map((s) => s[1]).join('|'));
sent.length = 0; node('#clantag').v = '';
const before = toasts.length;
ctx.msgcommand1f();
check('script command without a clan tag: nothing sent, a warning', sent.length === 0 && toasts.length === before + 1 && toasts[before].kind === 'warning');

/* 4. receiving side */
const msgEl = node('msg-line');
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=Team5&?do=', 'Bob', msgEl, true);
check('Team5: the team board shows the laugh banner, the command line leaves the chat', /icogeneral\.gif/.test(String(node('#top5-hud').cssv['background-image'] || '')) && msgEl.removed);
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
try { toasts[t0].el.find('.btn.btn-sm.btn-primary.btn-play.btn-do-troll').click(); } catch (e: unknown) { err = (e as { message?: string }).message || ''; }
finally { ctx.setTimeout = effectRunNow; }
check('Troll on Death accepted: troll sound and backgrounds, no playSound needed', !err && fixtureEffectTimers === 3 && audio.length === 1 && /troll1\.mp3$/.test(audio[0]) && /giphy/.test(String(node('#leaderboard-hud').cssv['background-image'] || '')), err || audio.join());
node('#message-box').cssv.display = 'none'; node('#clantag').v = 'LM'; submits = 0;
ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=Hello&?do=', 'Bob', node('m4'), true);
check('Hello: renamed to Hello Team, then the own nick back, Play pressed twice', node('#nick').v === 'Bob' && submits === 2, node('#nick').v + ' ' + submits);

/* 5. admin row */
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

/* 6. commander target */
ctx.legendmod = { mapOffsetX: 0, mapOffsetY: 0, drawCommander2: false };
ctx.application.calculateMapSector = () => 'C3';
const t3 = toasts.length;
ctx.MsgCommands1('[DosAttack]100,200[/DosAttack]', 'Eve', node('m6'), false);
check('a line not from the team (AgarTool, replay) draws no commander target', !ctx.legendmod.drawCommander2 && toasts.length === t3);
ctx.MsgCommands1('[DosAttack]100,200[/DosAttack]', 'Bob', node('m7'), true);
check('a team line draws it with its toast', ctx.legendmod.drawCommander2 === true && ctx.targetingLeadX === 100 && toasts.length === t3 + 1);

/* 7. Script commands */
{
    const t4 = toasts.length; node('#top5-hud').cssv = {}; ctx.playerMsg = ''; ctx.commandMsg = '';
    for (const com of ['Team5', 'NamePerm', 'dTroll2', 'HideAll', 'Hello']) ctx.MsgCommands1('Legend.Mod&?player=Eve&?com=' + com + '&?do=', 'Eve', node('m8-' + com), false);
    check('a Script command line not from the team (AgarTool, replay): no toast, no team board change, no command read',
        toasts.length === t4 && !node('#top5-hud').cssv['background-image'] && ctx.playerMsg === '' && ctx.commandMsg === '', toasts.length - t4);
    check('...and its raw command line leaves the chat (as a team line)', ['Team5', 'NamePerm', 'dTroll2', 'HideAll', 'Hello'].every((com) => node('m8-' + com).removed));
    ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=NamePerm&?do=', 'Bob', node('m9'), true);
    check('a team line (trusted) still asks with its toast', toasts.length === t4 + 1 && /Bob/.test(toasts[t4].msg));
}

/* 8. boot/event-bindings.js */
ctx.LM.boot.bindEvents();
{
    node('#server-token').v = 'abc123'; node('#clantag').v = 'p&w'; node('#region').v = 'EU-London';
    ctx.realmode = null; ctx.region = null; copied.length = 0;
    node('#copySIPandPass').click(); node('#copySIPPassLB').click(); node('#copySIPBtn').click();
    check('joined by token: Tk&Pw and TkAll copy the token with the password, Token without it',
        copied.join('|') === 'https://agar.io/?sip=abc123&pass=p%26w|https://agar.io/?sip=abc123&pass=p%26w|https://agar.io/?sip=abc123', copied.join('|'));
}

/* 8b. utils/clipboard.js copy() */
{
    interface ClipEl { tagName: string; style: Record<string, unknown>; value: string; gone?: boolean; select(): void; remove(): void }
    let selected: ClipEl | null = null;
    const made: ClipEl[] = [];
    const mk = (tag: string): ClipEl => { const e: ClipEl = { tagName: tag.toUpperCase(), style: {}, value: '', select() { selected = e; }, remove() { e.gone = true; } }; made.push(e); return e; };
    const tempCopy = mk('input'); made.length = 0;
    const cc = {
        navigator: {}, got: null as string | null, window: null as unknown, copy: null as unknown as (s: string) => boolean,
        document: {
            getElementById: (id: string) => (id === 'tempCopy' ? tempCopy : null), createElement: mk, body: { appendChild() { } },
            execCommand: () => { cc.got = selected && selected.tagName === 'TEXTAREA' ? selected.value : null; return true; }
        }
    };
    cc.window = cc;
    vm.createContext(cc);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'utils', 'clipboard.js')), cc);
    const ok = cc.copy('1. Bob\n2. Eve');
    check('copy(): a textarea of its own keeps the line breaks, removed after, #tempCopy untouched',
        ok === true && cc.got === '1. Bob\n2. Eve' && made.length === 1 && made[0].gone === true && tempCopy.value === '', JSON.stringify(cc.got));
}
{
    const sho = node('#SHOSHOBtn');
    sho.click();
    ctx.setytfunction();
    sho.click();
    check('shortcut bar off closes the open row', shown() === '' && ctx.setyt === 'YES', shown() + ' ' + ctx.setyt);
    sho.click(); ctx.setytfunction();
    check('...and after it is on again one press opens the row', shown() === '#yt-hud', shown());
    ctx.setytfunction();
}

/* 9. player search */
{
    const sockets: FakeWsInstance[] = [], timers: Array<{ f: () => void; ms?: number | undefined }> = [], handled: string[] = [];
    const FakeWS = function (this: FakeWsInstance, url: string) { this.url = url; this.readyState = 0; sockets.push(this); } as unknown as FakeWsCtor;
    FakeWS.prototype.send = function () { }; FakeWS.prototype.close = function () { };
    FakeWS.OPEN = 1;
    ctx.WebSocket = FakeWS;
    const runNow = ctx.setTimeout;
    ctx.setTimeout = (f: () => void, ms?: number) => { timers.push({ f, ms }); return timers.length; };
    const fire8s = () => { timers.splice(0).filter((t) => t.ms === 8000).forEach((t) => t.f()); };
    ctx.searchHandler = (q: string) => handled.push(q);
    node('#searchInput').v = 'SomePlayer';
    const t5 = toasts.length;
    node('#searchBtn').click(); node('#searchBtn').click();
    sockets[1].readyState = 1; sockets[1].onopen!();
    fire8s();
    check('two quick searches: the 8 s fallback of the first stays quiet (no "server down", the player is not moved)',
        toasts.length === t5 && handled.length === 0, toasts.slice(t5).map((t) => t.msg).join() + ' / ' + handled.join());
    node('#searchBtn').click(); fire8s();
    check('...a search that never opens still warns and falls back to the server search',
        toasts.length === t5 + 1 && toasts[t5].kind === 'warning' && handled.join() === 'SomePlayer', toasts.length - t5 + ' / ' + handled.join());
    ctx.setTimeout = runNow;
}

/* 10. HideAll */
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

/* 11. hover colour */
{
    node('#top5MassColor').v = '#111111';
    ctx.bluebtns();
    node('#top5MassColor').v = '#222222';
    node('#sendyt1').mouseenter();
    check('shortcut button hover: the mass colour set after boot', node('#sendyt1').cssv['background-color'] === '#222222', node('#sendyt1').cssv['background-color']);
    node('#sendyt1').mouseleave();
    check('...and transparent again on leave', node('#sendyt1').cssv['background-color'] === 'transparent');
}

/* 12. player search without snez-relay.js */
{
    const handled: string[] = []; ctx.searchHandler = (q: string) => handled.push(q);
    const relay = ctx.getSNEZServers; ctx.getSNEZServers = undefined;
    node('#searchInput').v = 'SomePlayer';
    let errMsg = ''; try { node('#searchBtn').click(); } catch (e: unknown) { errMsg = (e as { message?: string }).message || ''; }
    check('search relay missing: a name search falls back to the server search, no error', !errMsg && handled.join() === 'SomePlayer', errMsg || handled.join());
    ctx.getSNEZServers = relay;
}

/* 13. parseSnezServer */
{
    const tail = '&r=EU-London&m=:ffa';
    const tokens: Record<string, string> = {
        'packed token': 'abc1234', 'host:port': 'ffa.legendmod.ml:8080', 'host/path': 'ffa.legendmod.ml/el-teams',
        'whole wss arena address': 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-central-2/1-2-3-4'
    };
    for (const k of Object.keys(tokens)) {
        const t = tokens[k], a = ctx.parseSnezServer('live-arena-' + t + '.agar.io' + tail), b = ctx.parseSnezServer('live-arena-' + t + '.agar.io');
        check('presence ' + k + ': token, region and mode read back', a && a.token === t && a.region === 'EU-London' && a.mode === ':ffa' && b && b.token === t && b.region === '' && b.mode === '', JSON.stringify([a, b]));
    }
    check('presence with markup in the token: rejected', ctx.parseSnezServer('live-arena-<img src=x>.agar.io' + tail) === null);
}

/* 14. server-search.js */
{
    const hidden: string[] = [];
    const q = (sel: string) => {
        const o = {
            hide() { hidden.push(sel); return o; }, show() { return o; }, val() { return ''; }, click() { return o; },
            removeClass() { return o; }, addClass() { return o; }, text() { return ''; }, filter() { return { length: 0 }; }, length: 0
        };
        return o;
    };
    const c = {
        console: { log() { }, warn() { } }, $: q, toastr: {}, history: {}, _lmOnLegendWebsite: () => false,
        getParameterByName: ctx.getParameterByName, hideMenu() { }, showSearchHud() { }, hideSearchHud() { }, showMenu2() { },
        window: null as unknown, searchHandler: null as unknown as (q: string) => void
    };
    c.window = c;
    vm.createContext(c);
    testHelpers.loadNamespace(c);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'server', 'server-search.js')), c);
    c.searchHandler('agar.io/#ABCDEF');
    check('party link search: #Backtomenu is not hidden', hidden.indexOf('#Backtomenu') < 0, hidden.join());
}

/* 15. auto-join.js joinSERVERfindinfo */
{
    interface JoinWs extends FakeWsInstance { sent: string[]; onmessage?: (e: { data: string }) => void }
    const sockets: JoinWs[] = [];
    const WS = function (this: JoinWs, _url: string) { this.readyState = 0; this.sent = []; sockets.push(this); } as unknown as FakeWsCtor;
    WS.prototype.send = function (this: JoinWs, d: string) { this.sent.push(d); }; WS.prototype.close = function () { };
    WS.OPEN = 1;
    ctx.WebSocket = WS;
    ctx._lmSelectHasValue = () => false;
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'server', 'auto-join.js')), ctx);
    let logCleared = false;
    node('#log').html = (v?: unknown) => { if (v === '') logCleared = true; return node('#log'); };
    node('#searchInput').v = 'MyFriend';
    node('#server-token').v = 'ffa.legendmod.ml:8080';
    ctx.joinSERVERfindinfo();
    const ws = sockets[sockets.length - 1];
    ws.readyState = 1; ws.onopen!();
    let errMsg = '';
    try {
        ws.onmessage!({ data: JSON.stringify({ type: 'players_list', data: [{ nickname: 'Bob', server: 'live-arena-ffa.legendmod.ml:8080.agar.io&r=EU-London&m=:ffa' }] }) });
    } catch (e: unknown) { errMsg = (e as { message?: string }).message || ''; }
    check('join by token: the lookup searches the token', ws.sent.length === 1 && JSON.parse(ws.sent[0]).data === 'ffa.legendmod.ml:8080', ws.sent.join());
    check('...the search box keeps the player\'s search, the search log is not cleared and gets no lookup line',
        node('#searchInput').v === 'MyFriend' && !logCleared && !errMsg, node('#searchInput').v + ' / ' + logCleared + ' / ' + errMsg);
}

/* 11. admin/ban-system.js */
for (const resp of [{ status: 200, response: '["aaaa-bbbb"]' }, { status: 404, response: '' }]) {
    const m = new Map<string, string>([['bannedUID', 'true'], ['bannedUIDFor', '1111-2222']]);
    let reloads = 0;
    let cb: ((r: { status: number; response: string }) => void) | null = null;
    const bc: {
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        location: { reload(): void };
        document: { documentElement: Record<string, unknown> };
        toastr: { error(): { css(): void } };
        _lmxT(k: string): string;
        PremiumUsers(): void;
        getSNEZ(_u: unknown, _a: unknown, _b: unknown, f: (r: { status: number; response: string }) => void): void;
        agarioUID: string;
        console: { log(): void; warn(): void };
        window: unknown;
        UIDcontroller?: () => void;
        AgarBannedUIDsAdded: boolean;
    } = {
        localStorage: { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: unknown) => m.set(k, String(v)), removeItem: (k: string) => m.delete(k) },
        location: { reload: () => reloads++ }, document: { documentElement: {} }, toastr: { error: () => ({ css() { } }) },
        _lmxT: (k: string) => k, PremiumUsers() { }, getSNEZ: (_u: unknown, _a: unknown, _b: unknown, f: (r: { status: number; response: string }) => void) => { cb = f; }, agarioUID: '1111-2222', console: { log() { }, warn() { } },
        window: null as unknown, AgarBannedUIDsAdded: false
    };
    bc.window = bc;
    vm.createContext(bc);
    testHelpers.loadNamespace(bc);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'admin', 'ban-system.js')), bc);
    bc.UIDcontroller!();
    cb!(resp);
    check('unbanned (ban list HTTP ' + resp.status + '): the ban flag is cleared and the page reloads once',
        !m.has('bannedUID') && !m.has('bannedUIDFor') && reloads === 1 && bc.AgarBannedUIDsAdded === true, JSON.stringify([...m]) + ' reloads ' + reloads);
}

/* Presence consent */
{
    interface PresenceEl {
        value: string;
        style: Record<string, unknown>;
        children: PresenceEl[];
        parentElement: PresenceEl | null;
        checked: boolean;
        disabled: boolean;
        handlers: Record<string, () => void>;
        appendChild(child: PresenceEl): void;
        contains(child: PresenceEl): boolean;
        remove(): void;
        addEventListener(name: string, fn: () => void): void;
    }
    interface PresenceSocket {
        OPEN: number;
        readyState: number;
        closeCalls?: number;
        onopen: () => void;
        onclose: () => void;
        onmessage: (e: { data: string }) => void;
        send(s: string): void;
        close(): void;
    }
    interface PresencePacket {
        type: string;
        id: string;
        data: { userfirstname: string; userlastname: string; nickname: string; features?: number };
    }
    const nodes: Record<string, PresenceEl> = {};
    const timers = new Map<number, { fn: () => void; ms: number }>();
    const retries = new Map<number, { fn: () => void; ms: number }>();
    const packets: PresencePacket[] = [];
    const sockets: PresenceSocket[] = [];
    let failSend = false, denyRead = false, denyWrite = false, dropWrite = false;
    const lifecycle: Record<string, (e: { persisted: boolean }) => void> = {};
    let nextTimer = 0;
    function el(value: string = ''): PresenceEl {
        return {
            value, style: {}, children: [], parentElement: null, checked: false, disabled: false, handlers: {},
            appendChild(child) { child.parentElement = this; this.children.push(child); },
            contains(child) { return this === child || this.children.some((c) => c.contains && c.contains(child)); },
            remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this); this.parentElement = null; },
            addEventListener(name, fn) { this.handlers[name] = fn; }
        };
    }
    for (const id of ['nick', 'server-token', 'clantag', 'server-reconnect', 'UserProfileName']) nodes[id] = el(id);
    const p: { provider: string; id: string; token: string; first: string; last: string } | null = { provider: 'google', id: 'synthetic-id', token: 'synthetic-token', first: 'Test', last: 'Player' };
    const storage = new Map<string, string>();
    let nowMs = 1780000000000;
    const sc = {
        URL, Math, Date: { now: (): number => nowMs }, JSON, encodeURIComponent, decodeURIComponent, unescape,
        console: { log() { }, warn() { } }, master: { context: p.provider, accessToken: p.token, _lmMonitorProfile: p as typeof p | null },
        defaultmapsettings: { hideSkinUrl: true },
        LM: { presenceFeatures: { fullMap: false, bots: false } }, legendmod: { multiBoxPlayerExists: false },
        document: { cookie: '', getElementById: (id: string) => nodes[id] || null, createElement: () => el(), createTextNode: () => el() },
        localStorage: { getItem: (k: string) => { if (denyRead) throw Error('Storage denied'); return storage.get(k) || null; }, setItem: (k: string, v: string) => { if (denyWrite) throw Error('Storage denied'); if (!dropWrite) storage.set(k, v); } },
        $: (sel: string) => ({ val: () => nodes[sel.slice(1)]?.value || '' }),
        setInterval(fn: () => void, ms: number) { timers.set(++nextTimer, { fn, ms }); return nextTimer; }, clearInterval(id: number) { timers.delete(id); },
        setTimeout(fn: () => void, ms: number) { retries.set(++nextTimer, { fn, ms }); return nextTimer; }, clearTimeout(id: number) { retries.delete(id); },
        addEventListener(name: string, fn: (e: { persisted: boolean }) => void) { lifecycle[name] = fn; },
        WebSocket: function (this: PresenceSocket) {
            this.OPEN = 1; this.readyState = 1;
            this.send = (s: string) => { if (failSend) throw Error('synthetic send failure'); packets.push(JSON.parse(s) as PresencePacket); };
            this.close = () => { this.readyState = 3; this.closeCalls = (this.closeCalls || 0) + 1; };
            sockets.push(this);
        },
        window: null as unknown, SNEZServers: null as unknown as () => void
    };
    sc.window = sc;
    vm.createContext(sc);
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'server', 'snez-relay.js')), sc);
    sc.SNEZServers(); sc.SNEZServers();
    check('presence: repeated startup creates only one UI wait', timers.size === 1);
    const obsoleteWait = [...timers.values()].find((t) => t.ms === 100)!.fn;
    lifecycle.pagehide({ persisted: true }); obsoleteWait();
    check('presence: pagehide before UI ready cancels initial wait', timers.size === 0 && sockets.length === 0);
    lifecycle.pageshow({ persisted: true }); obsoleteWait();
    check('presence: cached page restores exactly one UI wait and ignores stale wait', timers.size === 1 && sockets.length === 0);
    [...timers.values()].find((t) => t.ms === 100)!.fn(); sockets[0].onopen();
    sc.SNEZServers();
    check('presence: repeated startup creates only one socket and periodic update', sockets.length === 1 && timers.size === 1);
    const update = (): void => [...timers.values()].find((t) => t.ms === 5000)!.fn();
    const namesSent = (): string => { const d = packets[packets.length - 1].data; return [d.userfirstname, d.userlastname].join('|'); };
    check('presence: share-name toggle removed from profiles tab', nodes.UserProfileName.children.length === 0);
    check('presence: authenticated profile name enabled by default', namesSent() === 'Test|Player');
    p.first = 'Changed'; update();
    check('presence: in-place name change updates sent name automatically', namesSent() === 'Changed|Player');
    p.token = sc.master.accessToken = 'synthetic-refresh'; update();
    check('presence: verified same profile and exact name survives token refresh', namesSent() === 'Changed|Player');
    p.token = 'mismatch'; update();
    check('presence: token mismatch suppresses sent names', namesSent() === '|');
    p.token = sc.master.accessToken; update();
    delete nodes.UserProfileName; update();
    check('presence: missing profile UI keeps authenticated live names', namesSent() === 'Changed|Player');
    nodes.UserProfileName = el(); update();
    check('presence: restored UI stays clean without toggle', namesSent() === 'Changed|Player' && nodes.UserProfileName.children.length === 0);
    sc.master._lmMonitorProfile = null; update();
    check('presence: logout clears sent names', namesSent() === '|');
    let count = packets.length; update(); update(); sockets[0].onopen();
    check('presence: unchanged state and repeated open do not resend', packets.length === count);
    failSend = true; nodes.nick.value = 'new synthetic nickname'; update();
    check('presence: failed send does not publish an update or throw', packets.length === count);
    failSend = false; update();
    check('presence: failed update is retried once without a new state change', packets.length === count + 1 && packets[packets.length - 1].data.nickname === nodes.nick.value);
    count = packets.length; update();
    check('presence: successful retry clears pending transmission', packets.length === count);
    const first = sockets[0]; first.readyState = 3; first.onclose(); first.onclose();
    check('presence: duplicate close schedules a single retry', retries.size === 1);
    nodes.nick.value = 'offline synthetic nickname'; update();
    check('presence: disconnected state is not transmitted', packets.length === count);
    const [retryId, retry] = [...retries.entries()][0]; retries.delete(retryId); retry.fn(); retry.fn();
    check('presence: consumed retry cannot create another socket', sockets.length === 2);
    const second = sockets[1]; second.onopen();
    check('presence: reconnect sends latest state exactly once', packets.length === count + 1 && packets[packets.length - 1].data.nickname === nodes.nick.value);
    count = packets.length; first.onopen(); first.onclose(); first.onmessage({ data: '{"type":"ping"}' });
    check('presence: obsolete socket callbacks cannot send or reconnect', packets.length === count && retries.size === 0);
    second.onmessage({ data: '{"type":"ping"}' });
    check('presence: current socket still answers ping', packets.length === count + 1 && packets[packets.length - 1].type === 'pong');
    const savedId = storage.get('lm_session_id')!;
    const changed = (): void => { nodes.nick.value += 'x'; update(); };
    check('presence: initial generated identifier is persisted and reused', /^lm-/.test(savedId) && packets.filter((x) => x.type === 'update_details').every((x) => x.id === savedId));
    sc.document.cookie = 'unrelated=%E0%A4%A'; changed();
    check('presence: malformed unrelated cookie cannot suppress presence', packets[packets.length - 1].id === savedId && packets[packets.length - 1].data.nickname === nodes.nick.value);
    sc.document.cookie = 'unrelated=abc%3B%20__cfduid%3Dsynthetic-forged'; changed();
    check('presence: encoded unrelated cookie cannot supply a session identifier', packets[packets.length - 1].id === savedId);
    sc.document.cookie = 'unrelated=%ZZ; __cfduid=synthetic%2Dlegacy'; changed();
    check('presence: valid legacy cookie retains precedence', packets[packets.length - 1].id === 'synthetic-legacy');
    sc.document.cookie = '__cfduid=%ZZ'; changed();
    check('presence: malformed target cookie falls back to existing storage', packets[packets.length - 1].id === savedId);
    sc.document.cookie = '__cfduid=bad%3Bvalue'; changed();
    check('presence: decoded separator in identifier is rejected', packets[packets.length - 1].id === savedId);
    sc.document.cookie = '__cfduid=bad%7Fvalue'; changed();
    check('presence: decoded control character is rejected', packets[packets.length - 1].id === savedId);
    sc.document.cookie = ''; denyWrite = true; changed();
    check('presence: existing readable identifier works with writes denied', packets[packets.length - 1].id === savedId && packets[packets.length - 1].data.nickname === nodes.nick.value);
    storage.delete('lm_session_id'); count = packets.length; changed();
    check('presence: denied write cannot publish unpersisted identity', packets.length === count);
    denyWrite = false; dropWrite = true; update();
    check('presence: silently dropped write cannot publish unpersisted identity', packets.length === count);
    dropWrite = false; denyRead = true; update();
    check('presence: denied read keeps update pending without new identity', packets.length === count);
    denyRead = false; storage.set('lm_session_id', 'null'); update();
    check('presence: recovery replaces invalid placeholder and sends latest snapshot once', packets.length === count + 1 && /^lm-/.test(packets[packets.length - 1].id) && packets[packets.length - 1].id === storage.get('lm_session_id') && packets[packets.length - 1].data.nickname === nodes.nick.value);
    count = packets.length; update();
    check('presence: recovery does not repeat unchanged snapshot', packets.length === count);
    const oldUpdate = [...timers.values()].find((t) => t.ms === 5000)!.fn;
    const staleOpen = second.onopen, staleClose = second.onclose, staleMessage = second.onmessage;
    nodes['server-reconnect'].handlers.click();
    const staleButton = [...retries.values()][0].fn;
    lifecycle.pagehide({ persisted: true }); lifecycle.pagehide({ persisted: true });
    check('presence: pagehide closes current socket once and clears periodic and delayed work', second.closeCalls === 1 && timers.size === 0 && retries.size === 0);
    nodes.nick.value = 'restored nickname'; oldUpdate(); staleButton(); staleOpen(); staleClose(); staleMessage({ data: '{"type":"ping"}' });
    check('presence: stale lifecycle callbacks cannot send or reconnect during suspension', packets.length === count && retries.size === 0 && sockets.length === 2);
    lifecycle.pageshow({ persisted: false });
    check('presence: ordinary pageshow does not restart a suspended relay', sockets.length === 2 && timers.size === 0);
    lifecycle.pageshow({ persisted: true }); lifecycle.pageshow({ persisted: true });
    check('presence: cached-page restoration creates one connection and one update interval', sockets.length === 3 && timers.size === 1);
    const third = sockets[2]; third.onopen();
    check('presence: restored connection sends latest snapshot once with existing identifier', packets.length === count + 1 && packets[packets.length - 1].data.nickname === nodes.nick.value && packets[packets.length - 1].id === storage.get('lm_session_id'));
    count = packets.length; nodes.nick.value = 'next nickname'; oldUpdate(); staleButton(); staleClose();
    check('presence: obsolete timers cannot affect a restored connection', packets.length === count && retries.size === 0);
    update();
    check('presence: current update interval still sends changed state', packets.length === count + 1 && packets[packets.length - 1].data.nickname === nodes.nick.value && packets[packets.length - 1].data.features === 0);
    count = packets.length; nowMs += 5000; sc.LM.presenceFeatures.fullMap = true; update();
    check('presence: flag-only change inside cooldown does not spam the server', packets.length === count);
    nodes.nick.value = 'piggyback nickname'; update();
    check('presence: core change piggybacks latest feature bitmask in one update', packets.length === count + 1 && packets[packets.length - 1].data.features === 1);
    count = packets.length; nowMs += 5000; sc.LM.presenceFeatures.bots = true; sc.legendmod.multiBoxPlayerExists = true; update();
    check('presence: hidden bots + multibox toggle inside cooldown is coalesced', packets.length === count);
    nowMs += 16000; update();
    check('presence: settled feature bitmask sends once after cooldown and stays clean', packets.length === count + 1 && packets[packets.length - 1].data.features === 7);
    count = packets.length; update();
    check('presence: unchanged feature flags do not resend', packets.length === count);
    sc.LM.presenceFeatures.fullMap = false; sc.LM.presenceFeatures.bots = false; sc.legendmod.multiBoxPlayerExists = false;
    nowMs += 25000; nodes.nick.value = 'next nickname'; update();
    third.readyState = 3; third.onclose(); const staleRetry = [...retries.values()][0].fn;
    lifecycle.pagehide({ persisted: true }); staleRetry();
    check('presence: pagehide cancels pending network reconnect', retries.size === 0 && timers.size === 0 && sockets.length === 3);
    lifecycle.pageshow({ persisted: true }); staleRetry();
    check('presence: obsolete reconnect cannot create a duplicate after restoration', sockets.length === 4 && timers.size === 1 && retries.size === 0);
    lifecycle.pagehide({ persisted: false });
    check('presence: navigating away closes even a not-yet-open connection', sockets[3].closeCalls === 1 && timers.size === 0 && retries.size === 0);
}

/* one owner for the row toggles */
{
    const files: string[] = [];
    const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name)) files.push(p); } };
    walk(path.join(root, 'LMexpress', 'modules'));
    for (const n of names.slice(0, 12)) {
        const re = new RegExp('window\\.' + n + '\\s*=(?!=)|[\'"]' + n + '[\'"]\\s*:|function ' + n + '\\s*\\(');
        const owners = files.filter((f) => re.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(path.join(root, 'LMexpress', 'modules'), f).replace(/\\/g, '/'));
        check(n + ' is defined once (ui/panel-toggles.js)', owners.length === 1 && owners[0] === 'ui/panel-toggles.js', owners.join());
    }
}
console.log(failed ? failed + ' failed' : 'all shortcut row checks passed');

/* Chat embeds escaping fallback */
{
    const original = ctx.LM.utils.escapeHtml!;
    const savedOpen = ctx.open;
    const opened: unknown[][] = [];
    ctx.open = (...a: unknown[]) => opened.push(a);
    delete ctx.LM.utils.escapeHtml;
    ctx._lmChatEmbedsLoaded = false;
    vm.runInContext(_lmReadSource(path.join(root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js')), ctx);
    const handle = ctx.LM.chat.handleCommand;
    const start = toasts.length;
    handle('[url]https://example.invalid/a?x=1&y=2[/url]', '<b>test</b>', node('escape-check'));
    const t = toasts[start];
    check('chat link: missing escaper falls back safely, keeps the link and isolates opener',
        !!t && t.msg.includes('&lt;b&gt;test&lt;/b&gt;') && t.msg.includes('x=1&amp;y=2') && t.msg.includes('rel="noopener"'));
    if (t) t.el.find('#acceptURL').click();
    check('chat link: accepted URL uses noopener', opened.length === 1 && opened[0][0] === 'https://example.invalid/a?x=1&y=2' && opened[0][2] === 'noopener');
    let called = 0;
    ctx.LM.utils.escapeHtml = (v: unknown) => { called++; return original(v); };
    handle('[tag]<b>team</b>[/tag]', '<i>nick</i>', node('escape-late'));
    check('chat embed: late-loaded owner used and tag remains escaped', called >= 2 && toasts[toasts.length - 1].msg.includes('&lt;b&gt;team&lt;/b&gt;'));
    ctx.LM.utils.escapeHtml = original;
    ctx.open = savedOpen;
}
{
    const before2 = toasts.length;
    const unclassified = node('unclassified-command');
    ctx.MsgCommands1('Legend.Mod&?player=Bob&?com=NamePerm&?do=', 'Bob', unclassified);
    check('unknown direct caller cannot authorize a team-only command', toasts.length === before2 && unclassified.removed);
}
/* Acceptance is a one-shot action */
{
    const beforeState = {
        game: ctx.legendmod, socket: ctx.application.socket, profile: ctx.application.selectedProfile,
        replay: ctx.lmReplayActive, session: ctx._lmRpSess, tag: node('#clantag').v, nick: node('#nick').v
    };
    ctx.legendmod = { socket: { readyState: 1 }, _connectSeq: 5, ws: 'wss://example.invalid' };
    ctx.application.socket = {}; ctx.application.selectedProfile = 0;
    ctx.lmReplayActive = () => false; ctx._lmRpSess = 1;
    const prompt = (): FakeJq => {
        node('#nick').v = 'Me'; node('#clantag').v = 'LM';
        const start = toasts.length;
        ctx.MsgCommands1('[tag]NEW[/tag]', 'Bob', node('acceptance-' + start), false);
        return toasts[start].el;
    };
    const accept = (t: FakeJq) => t.find('#acceptURL').click();
    let t = prompt(), n = submits;
    accept(t); accept(t);
    check('chat acceptance: one submission even on repeated click', submits === n + 1 && node('#clantag').v === 'NEW');
    const changes: Array<[string, () => void]> = [
        ['connection generation', () => { (ctx.legendmod._connectSeq as number)++; }],
        ['game socket', () => { ctx.legendmod.socket = { readyState: 1 }; }],
        ['game socket close', () => { (ctx.legendmod.socket as { readyState: number }).readyState = 3; }],
        ['server URL', () => { ctx.legendmod.ws = 'wss://other.invalid'; }],
        ['relay socket', () => { ctx.application.socket = {}; }],
        ['profile', () => { ctx.application.selectedProfile = 1; }],
        ['nickname', () => { node('#nick').v = 'Changed'; }],
        ['clan tag', () => { node('#clantag').v = 'Changed'; }],
        ['replay session', () => { ctx._lmRpSess!++; }],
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
    ctx.legendmod = beforeState.game; ctx.application.socket = beforeState.socket; ctx.application.selectedProfile = beforeState.profile;
    ctx.lmReplayActive = beforeState.replay; ctx._lmRpSess = beforeState.session;
    node('#clantag').v = beforeState.tag; node('#nick').v = beforeState.nick;
}
/* Delayed chat callbacks */
{
    const beforeState = {
        game: ctx.legendmod, profile: ctx.application.selectedProfile, session: ctx._lmRpSess,
        replay: ctx.lmReplayActive, set: ctx.setTimeout, clear: ctx.clearTimeout,
        apply: ctx.lmHudBgImage, saved: ctx.lmHudBgSaved
    };
    let next = 0, restores = 0;
    const pending = new Map<number, number | undefined>(), callbacks = new Map<number, () => void>();
    ctx.setTimeout = (fn: () => void, ms?: number) => { const id = ++next; pending.set(id, ms); callbacks.set(id, fn); return id; };
    ctx.clearTimeout = (id: number) => { pending.delete(id); };
    const fire = (id: number) => { pending.delete(id); callbacks.get(id)!(); };
    ctx.legendmod = { socket: { readyState: 1 }, _connectSeq: 5, ws: 'wss://example.invalid' };
    ctx.application.selectedProfile = 0; ctx._lmRpSess = 1; ctx.lmReplayActive = () => false;
    const cmd = (name: string) => ctx.LM.chat.handleCommand('Legend.Mod&?player=Bob&?com=' + name + '&?do=', 'Bob', node('timer-cmd-' + next), true);
    const hello = (): number => {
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
    const helloChanges: Array<[string, () => void]> = [
        ['server generation', () => { (ctx.legendmod._connectSeq as number)++; }],
        ['profile', () => { ctx.application.selectedProfile!++; }],
        ['clan tag', () => { node('#clantag').v = 'NEW'; }],
        ['replay session', () => { ctx._lmRpSess!++; }],
        ['active replay', () => { ctx.lmReplayActive = () => true; }]
    ];
    for (const [label, change] of helloChanges) {
        id = hello(); n = submits; change(); fire(id);
        check('Hello: stale ' + label + ' cannot submit or restore old nickname', submits === n && node('#nick').v === 'Hello Team' && ctx._lmHelloNick == null);
        ctx.lmReplayActive = () => false;
    }
    id = hello(); n = submits;
    fire(id); const newer = hello(); n = submits;
    fire(id);
    check('Hello: old callback cannot clear a newer operation', submits === n && node('#nick').v === 'Hello Team' && pending.has(newer));
    fire(newer);
    ctx.lmHudBgSaved = () => 'saved.png';
    ctx.lmHudBgImage = (sel: string, image: string) => { restores++; node(sel).cssv['background-image'] = image; node(sel).cssv.opacity = 0.8; };
    const hud = node('#top5-hud');
    cmd('Team5'); const first = next;
    cmd('Team5'); const latest = next;
    check('Team5: overlapping banners retain one twelve-second timer', !pending.has(first) && pending.get(latest) === 12000 && pending.size === 1);
    fire(first);
    check('Team5: superseded callback does not remove current banner', restores === 0 && /icogeneral/.test(String(hud.cssv['background-image'])));
    fire(latest);
    check('Team5: current timer restores saved theme exactly once', restores === 1 && hud.cssv['background-image'] === 'saved.png');
    cmd('Team5'); id = next; hud.cssv['background-image'] = 'new-theme.png'; fire(id);
    check('Team5: newer theme background remains intact', restores === 1 && hud.cssv['background-image'] === 'new-theme.png');
    cmd('Team5'); id = next; hud.cssv.opacity = 0.4; fire(id);
    check('Team5: temporary image removed while newer opacity is retained', restores === 2 && hud.cssv.opacity === 0.4 && hud.cssv['background-image'] === 'saved.png');
    cmd('Team5'); id = next; const element = hud[0]; hud[0] = { style: {} }; fire(id); hud[0] = element;
    check('Team5: replacement HUD is not overwritten by old callback', restores === 2);
    ctx.legendmod = beforeState.game; ctx.application.selectedProfile = beforeState.profile; ctx._lmRpSess = beforeState.session;
    ctx.lmReplayActive = beforeState.replay; ctx.setTimeout = beforeState.set; ctx.clearTimeout = beforeState.clear;
    ctx.lmHudBgImage = beforeState.apply; ctx.lmHudBgSaved = beforeState.saved;
}
process.exit(failed ? 1 : 0);
