// @ts-check
/* history-badges.js — Match history, personal bests, event banner, and badges.
 * Extracted from LMexpress/engine/ogario.v4.js (L658-L1294).
 */
window.OgVer = 3.7093;
/* Failed soft purchases (boost, potion skip, timed event) only logged to the console, so the
 * player saw "Purchase request sent..." and nothing after it. Same result codes as the potion
 * handler: 2 = not enough currency, 3 = not available. */
/* Login hint for gated buttons: Expanding Land logs in with Discord or Google, agar.io with
 * Google or Facebook (the hint always said Google/Facebook). */
window._lmLoginHint = function () {
    var el = (window.legendmod && (window.legendmod.isLegendWorld === true || window.legendmod.serverType === 'expandingland')) ||
        (function (h) { h = String(h || '').toLowerCase(); return h === 'expanding.land' || h.slice(-15) === '.expanding.land'; })(location.hostname) || window.expandingLand === true;
    return lmT(el ? 'game1.login.hintEl' : 'game1.login.hintAgar');
};
/* Split macro timing from Settings (Macro group). Defaults are the old fixed values
 * (40 ms between splits, 200 ms for pop split), so nothing changes until a slider is moved. */
window._lmSplitDelay = function (n?: number) {
    var d = Number(typeof defaultmapsettings !== 'undefined' && defaultmapsettings.macroSplitDelay);
    if (!(d >= 10 && d <= 500)) d = 40;
    return Math.round(d * (n || 1));
};
window._lmPopSplitDelay = function () {
    var d = Number(typeof defaultmapsettings !== 'undefined' && defaultmapsettings.macroPopSplitDelay);
    if (!(d >= 50 && d <= 1000)) d = 200;
    return d;
};
/* Text for the newer menus in the Legend Mod language (picker value 1-12; 1 = English).
 * Unknown keys or languages fall back to English. */
/* escaped window.lmT for HTML (toastr / innerHTML); English when lmT is missing */
/* game1 texts (developers/i18n/src/game1.json) in HTML built as a string: a span or an attribute that
 * LMi18n.apply fills again when the language changes in Choose Language. _lmG1e escapes for HTML. */
/* The one HTML escaper is LM.utils.escapeHtml (modules/utils/html-escape.js, & < > " ' `); the engine
 * loads before the modules, so a call before it arrived escapes the same way here. */
function _lmG1e(s: unknown): string { var e = window.LM && window.LM.utils && window.LM.utils.escapeHtml; return e ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); } /* owner: utils/html-escape.js */
function _lmG1s(key: string) { return '<span data-i18n="' + key + '">' + _lmG1e(lmT(key)) + '</span>'; }
/* * */
function _lmG1a(attr: string, key: string) { return ' data-i18n-' + attr + '="' + key + '" ' + attr + '="' + _lmG1e(lmT(key)) + '"'; }
/* "<b>[TAG]:</b> text" of the toasts (tagKey and key are pack keys; escape player/server values in vars) */
/* * * */
function _lmG1tag(tagKey: string, key: string, vars?: unknown) { return '<b>[' + _lmG1e(lmT(tagKey)) + ']:</b> ' + lmT(key, vars); }
/* an element's text from the packs that follows a language change */
/* pack HTML (trusted texts with tags) in a span that follows a language change */
function _lmG1h(key: string) { return '<span data-i18n-html="' + key + '">' + lmT(key) + '</span>'; }
/* * */
function _lmG1set(el: HTMLElement | null, key: string) { if (el) { el.setAttribute('data-i18n', key); el.textContent = lmT(key); } return el; }
/* a translated text escaped for HTML (markup, attributes); as plain text (textContent, innerText, title, or escaped again by _lmG1e): _lmMhT */
function _lmTH(key: string, en: string) { return _lmG1e(_lmMhT(key, en)); }
/* Theme > HUD / Minimap image of the leaderboard, team list and minimap boxes (saved as leadbimg,
 * teambimg and minimapbckimg). restore() runs as soon as the HUD is built: the images came only from
 * the last step of LMexpress.js's start, so the HUD showed seconds without them on a slow load and
 * for the whole session when anything earlier in that start threw. A fetch that fails is tried again
 * (2 s, 4 s ... 64 s and when the browser is back online) instead of leaving the box bare. */
window.lmHudBg = (function () {
    var KEYS: [string, string][] = [['#leaderboard-hud', 'leadbimg'], ['#top5-hud', 'teambimg'], ['#minimap-hud', 'minimapbckimg']];
    var MAX_TRIES = 6,  state: Record<string, LmHudBgState> = Object.create(null);
    function owns(sel: string, st: LmHudBgState) {
        return state[sel] === st && document.querySelector(sel) === st.el &&
            st.el.style.backgroundImage === st.css;
    }
    function cancel(st: LmHudBgState) {
        if (st.timer) clearTimeout(st.timer);
        st.timer = 0;
        if (st.image) { st.image.onload = st.image.onerror = null; st.image = null; }
        st.busy = false;
    }
    function load(sel: string, st: LmHudBgState) {
        if (!owns(sel, st)) { st.failed = true; return; }
        var img = new Image();
        st.image = img;
        st.busy = true;
        /** Only the current probe may change retry state. */
        function finish() {
            if (state[sel] !== st || st.image !== img) return false;
            st.image = null;
            st.busy = false;
            img.onload = img.onerror = null;
            if (!owns(sel, st)) { st.failed = true; return false; }
            return true;
        }
        img.onload = function () {
            if (!finish()) return;
            st.failed = false;
            /* Force a repaint only after a retry succeeded, and only on our own element. */
            if (st.n) {
                st.el.style.backgroundImage = 'none';
                void getComputedStyle(st.el).backgroundImage;
                st.el.style.backgroundImage = st.css;
            }
        };
        img.onerror = function () {
            if (!finish()) return;
            if (st.n >= MAX_TRIES) { st.failed = true; return; }
            st.n++;
            var timer = setTimeout(function () {
                if (state[sel] !== st || st.timer !== timer) return;
                st.timer = 0;
                load(sel, st);
            }, 1000 * Math.pow(2, st.n));
            st.timer = timer;
        };
        img.src = st.url;
    }
    function apply(sel: string, url: string | null | undefined) {
        var el =  ((document.querySelector(sel)) as HTMLElement | null), st = state[sel];
        var css = _lmCssUrl(url);
        var value = typeof url === 'string' ? url.trim() : '';
        if (el && css !== 'none' && st && st.url === value && !st.failed && owns(sel, st)) return;
        if (st) cancel(st);
        delete state[sel];
        if (!el) return;
        if (css === 'none') { el.style.backgroundImage = ''; el.style.opacity = ''; return; }
        el.style.backgroundImage = '';
        el.style.backgroundImage = css;
        if (!el.style.backgroundImage) { el.style.opacity = ''; return; }
        el.style.opacity = '0.8';
        st = state[sel] = { url: value, css: el.style.backgroundImage, el: el, image: null, n: 0, timer: 0, busy: false, failed: false };
        load(sel, st);
    }
    function restore() {
        KEYS.forEach(function (k) {
            var v = null;
            try { v = localStorage.getItem(k[1]); } catch (e) { }
            if (v && v !== 'null') apply(k[0], v);
        });
    }
    window.addEventListener('online', function () {
        Object.keys(state).forEach(function (sel) {
            var st = state[sel];
            if (st.busy || (!st.timer && !st.failed)) return;
            if (!owns(sel, st)) { cancel(st); st.failed = true; return; }
            if (st.timer) clearTimeout(st.timer);
            st.timer = 0; st.failed = false; st.n = Math.max(st.n, 1);
            load(sel, st);
        });
    });
    return { apply: apply, restore: restore };
})();
/* Time alive of a player (window.legendmod or a multibox unit): from the moment it has its first
 * own cell to the moment it has none left. The value then stays (death handling) until a first
 * own cell starts the next life from 0. Two timestamps on the player, no timer. n: its own-cell
 * count now (> 0 alive, 0 none left, < 0 forget the life: its connection is gone), omitted to
 * only read. Called where the own cells are added or removed, at a death and a connection
 * change; the stats line reads it. */
/* * (undefined: only read; undefined > 0, === 0 and < 0 are all false) */
function lmTimeAlive(p: LmConnection | LmMbUnit | null | undefined, n: number, now?: number | null) {
    if (!p) return 0;
    if (now == null) now = Date.now();
    if (n > 0) {
        if (!p._lmAliveAt || p._lmAliveEnd) { p._lmAliveAt = now; p._lmAliveEnd = 0; }
    } else if (n === 0) {
        if (p._lmAliveAt && !p._lmAliveEnd) p._lmAliveEnd = now;
    } else if (n < 0) p._lmAliveAt = p._lmAliveEnd = 0;
    return p._lmAliveAt ? Math.max(0, (p._lmAliveEnd || now) - p._lmAliveAt) : 0;
}
/* Session summary: games, best mass and time played in this tab (sessionStorage: resets when the
 * tab closes). update: a life ended, counted first. Returns the line ('' before the first game),
 * shown on the Game Over card under the all-time row (match-results.js _lmRefreshBestRow); owner
 * 2026-12-11: no longer under the menu footer, an old line there is removed. Display only. */
function _lmSessionStats(update?: { best: number, ms: number }): string {
    var s = { g: 0, b: 0, t: 0 };
    /* #212: a refused read leaves the stored counts alone (the write below would replace them) */
    var read = false;
    try { var raw = sessionStorage.getItem('lmSessionStats'); read = true; if (raw) { var o: typeof s | null = /* what it stores below (a missing or edited field reads 0 through + and || 0) */ JSON.parse(raw); if (o && typeof o === 'object') s = { g: +o.g || 0, b: +o.b || 0, t: +o.t || 0 }; } } catch (e) { }
    if (update) {
        s.g += 1;
        s.b = Math.max(s.b, +update.best || 0);
        s.t += Math.max(0, Math.min(+update.ms || 0, 6 * 3600 * 1000));
        if (read) { try { sessionStorage.setItem('lmSessionStats', JSON.stringify(s)); } catch (e) { } }
    }
    var old = typeof document !== 'undefined' ? document.getElementById('lm-session-stats') : null;
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!s.g) return '';
    var mins = Math.round(s.t / 60000);
    var played = mins >= 60 ? lmT('game1.unit.h', Math.floor(mins / 60)) + ' ' + lmT('game1.unit.m', mins % 60) : lmT('game1.unit.m', mins);
    var line = String(lmT('sessionLine'));
    return line.replace('{0}', String(s.g)).replace('{1}', Math.round(s.b).toLocaleString()).replace('{2}', played);
}
window._lmSessionStats = _lmSessionStats;
/* Expanding Land scheduled events (opcode 102 type 196, sent only after our opcode 240 caps bit 0x04):
 * a small countdown banner near the top of the screen ("Double XP in 12:34" / "Double XP: 05:10 left").
 * Shown while the server has sent events for this connection.
 * Event names come from the server and are only ever set as textContent. */
/* the type 196 message (server JSON; undefined: only redraw) */
interface LmElEventBannerInput {
    events?: ReadonlyArray<LmElEvent | LmProtoFields | null | undefined>;
    serverTime?: unknown;
    socket?: WebSocket | null;
}
function _lmEventBanner(data?: LmElEventBannerInput | null) {
    if (data !== undefined) {
        var list: LmElEvent[] = [];
        if (data && Array.isArray(data.events)) {
            data.events.slice(0, 8).forEach(function (ev) {
                if (ev && typeof ev === 'object') {
                    var r: Record<string, unknown> = Object(ev);
                    list.push({
                        start: typeof r['start'] === 'number' || typeof r['start'] === 'string' ? r['start'] : 0,
                        end: typeof r['end'] === 'number' || typeof r['end'] === 'string' ? r['end'] : 0,
                        name: typeof r['name'] === 'string' ? r['name'] : (r['name'] != null ? String(r['name']) : '')
                    });
                }
            });
        }
        var srvNow = Number(data && data.serverTime) || 0;
        window._lmEventState = list.length ? { off: srvNow ? Date.now() / 1000 - srvNow : 0, events: list, socket: (data && data.socket) || null } : null;
        /* the 1 s countdown rests in a hidden tab (nothing to see); the first second shown
         * writes it, or drops a state that ended (another socket) */
        if (window._lmEventState && !window._lmEventTimer) window._lmEventTimer = setInterval(function () { if (!document.hidden) _lmEventBanner(); }, 1000);
    }
    var st = window._lmEventState;
    var lm = window.legendmod;
    if (st && (!lm || !lm.isLegendWorld || (st.socket && lm.socket !== st.socket))) st = window._lmEventState = null;
    if (!st && window._lmEventTimer) { clearInterval(window._lmEventTimer); window._lmEventTimer = null; }
    var lines = [];
    if (st) {
        var fmt = function (secs: number) {
            secs = Math.max(0, Math.ceil(secs));
            var h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60;
            return (h ? h + ':' + (m < 10 ? '0' : '') : (m < 10 ? '0' : '')) + m + ':' + (s < 10 ? '0' : '') + s;
        };
        var now = Date.now() / 1000 - st.off, next = /* in the loop below */ ((null) as LmElEvent | null);
        st.events.forEach( function (e: LmElEvent | null) {
            if (!e) return;
            var start = +e.start || 0, end = +e.end || 0, name = String(e.name || '').slice(0, 40);
            if (!name) return;
            if (start <= now && now < end) {
                if (lines.length < 3) lines.push(_lmMhT('eventLeft', '{0}: {1} left').replace('{0}', '\u0000').replace('{1}', fmt(end - now)).replace('\u0000', function () { return name; }));
            } else if (start > now && (!next || start < +next.start)) next = e;
        });
        if (!lines.length && next && +next.start - now <= 86400) {
            var nextName = String(next.name || '').slice(0, 40);
            lines.push(_lmMhT('itemIn', '{0} in {1}').replace('{0}', '\u0000').replace('{1}', fmt(+next.start - now)).replace('\u0000', function () { return nextName; }));
        }
    }
    var el = document.getElementById('lm-event-banner');
    if (!lines.length) { if (el) el.style.display = 'none'; return; }
    if (!el) {
        if (!document.body) return;
        el = document.createElement('div');
        el.id = 'lm-event-banner';
        el.style.cssText = 'position:fixed;top:28px;left:50%;transform:translateX(-50%);z-index:150;pointer-events:none;max-width:calc(100% - 32px);box-sizing:border-box;padding:3px 12px;border-radius:var(--lm-radius,6px);background:rgba(0,0,0,.55);color:#ffd54a;font:bold 13px Ubuntu,Arial,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 2px #000;';
        document.body.appendChild(el);
    }
    el.textContent = lines.join('  \u00b7  ');
    el.style.display = '';
}
window._lmEventBanner = _lmEventBanner;
/* All-time personal bests (always on, no option): kept in this browser only.
 * Returns which records this life broke (never on the very first recorded game). */
/* #212: one bounded raw copy of a stored record that reads as empty (not JSON, or not its shape), before a
 * write replaces it (lmUtil.lsKeepBroken; best effort, the record's own write goes on) */
function _lmHbKeepBroken(k: string, raw: string | null) {
    try { if (raw && window.lmUtil && typeof window.lmUtil.lsKeepBroken === 'function') window.lmUtil.lsKeepBroken(k, raw); } catch (e) { }
}
function _lmPersonalBests(update?: { best: number, ms: number }) {
    var s = { m: 0, t: 0, g: 0 };
    /* #212: a refused read leaves the stored bests alone (the write below would replace them) */
    var read = false;
    var raw: string | null = null;
    try { raw = localStorage.getItem('lmPersonalBests'); read = true; if (raw) { var o: typeof s | null = /* what it stores below (a missing or edited field reads 0 through + and || 0) */ JSON.parse(raw); if (o && typeof o === 'object') s = { m: +o.m || 0, t: +o.t || 0, g: +o.g || 0 }; else _lmHbKeepBroken('lmPersonalBests', raw); } } catch (e) { _lmHbKeepBroken('lmPersonalBests', raw); }
    var res = { mass: false, time: false, best: s };
    if (update) {
        var m = Math.max(0, +update.best || 0), ms = Math.max(0, Math.min(+update.ms || 0, 6 * 3600 * 1000));
        if (s.g > 0 && m > s.m) res.mass = true;
        if (s.g > 0 && ms > s.t) res.time = true;
        s = { m: Math.max(s.m, m), t: Math.max(s.t, ms), g: s.g + 1 };
        res.best = s;
        if (read) { try { localStorage.setItem('lmPersonalBests', JSON.stringify(s)); } catch (e) { } }
    }
    return res;
}
window._lmPersonalBests = _lmPersonalBests;
/* Match history: the last 50 lives, every one but practice is recorded (with the game's
 * stats, see analytics.js), kept in this browser only (localStorage 'lmMatchHistory').
 * Shown in the Replays window (Match history view). Corrupt data reads as an empty list. */
/* * */
function _lmMatchHistory(add?: LmMatchRecord): LmMatchRecord[] {
    var list = [];
    /* #212: a refused read leaves the stored lives alone (the write below would replace them) */
    var read = false;
    var raw: string | null = null;
    try { raw = localStorage.getItem('lmMatchHistory'); read = true; if (raw) { var o = JSON.parse(raw); if (Array.isArray(o)) list = o.filter(function (r) { return r && typeof r === 'object' && !Array.isArray(r); }); else _lmHbKeepBroken('lmMatchHistory', raw); } } catch (e) { list = []; _lmHbKeepBroken('lmMatchHistory', raw); }
    if (add) {
        list.push(add);
        if (list.length > 50) list = list.slice(list.length - 50);
        if (read) { try { localStorage.setItem('lmMatchHistory', JSON.stringify(list)); } catch (e) { } }
    }
    return list;
}
window._lmMatchHistory = _lmMatchHistory;
/* server address without scheme, port, path, query (tokens) or credentials */
function _lmHostOnly(u: string | null | undefined) {
    u = String(u || '');
    if (!u) return '';
    try { var h = new URL(u.replace(/^ws(s?):/i, 'http$1:')).hostname; if (h) return h.slice(0, 80); } catch (e) { }
    var m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@\/?#]*@)?([^:\/?#@]+)/i.exec(u);
    return m ? m[1].slice(0, 80) : '';
}
window._lmHostOnly = _lmHostOnly;
/* A server address as the connection and menu code compare it (the one parser of ws-client.js and
 * app-menu.js): its host name in lower case without the trailing dot, and its path. An address
 * without a scheme (host:port, //host, user@host) is read as wss://; one URL cannot read gives ''.
 * Only where URL does not exist is the host cut from the text. */
function _lmAddrParts(u: unknown): { host: string, path: string } {
    var s = typeof u === 'string' ? u.trim() : '', r = { host: '', path: '' };
    if (!s) return r;
    if (typeof URL === 'function') {
        try {
            var p = new URL(/^[a-z][a-z0-9+.-]*:\/[/]/i.test(s) ? s : (s.indexOf('//') === 0 ? 'wss:' + s : 'wss://' + s));
            if (typeof p.hostname === 'string') r.host = p.hostname.toLowerCase().replace(/\.$/, '');
            if (typeof p.pathname === 'string') r.path = p.pathname;
        } catch (e) { }
        return r;
    }
    r.host = s.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/[/]/i, '').split(/[\\\/?#]/)[0].replace(/^.*@/, '').replace(/:\d+$/, '').toLowerCase().replace(/\.$/, '');
    return r;
}
window._lmAddrParts = _lmAddrParts;
/* Exact session identity: preserve routing path, escaping, case and query bytes. The
 * scheme remains ignored by the existing token contract (LM-SEARCH-10); only a host's
 * case and the equivalent empty/root path are normalized. The arena browser explicitly
 * requests its old lossy arena-only grouping, which is not a connection identity. */
function _lmServerKey(u: unknown, arena?: boolean): string {
    var s = String(u == null ? '' : u).trim().replace(/^wss?:\/\//i, '');
    if (arena) return s.replace(/[?#].*$/, '').replace(/:443(?=\/|$)/, '').replace(/\/+$/, '').toLowerCase();
    var address = /^(\[[0-9a-f:.]+\](?::\d+)?|[a-z0-9._-]+(?::\d+)?)([^?#]*)([?#].*)?$/i.exec(s);
    if (!address || (address[2] && address[2].charAt(0) !== '/')) return s;
    var path = address[2] === '/' ? '' : address[2];
    return address[1].toLowerCase() + path + (address[3] || '');
}
window._lmServerKey = _lmServerKey;
/* The address's host is one of the domains or a subdomain of one: 'legendmod.ml' takes ffa.legendmod.ml
 * and LEGENDMOD.ML., never legendmod.ml.evil.com, xn--legendmod.ml or a ?sip=legendmod.ml query. */
function _lmAddrHostIs(u: unknown, domains: string | string[]) {
    var h = _lmAddrParts(u).host, list = typeof domains === 'string' ? [domains] : domains;
    if (!h) return false;
    for (var i = 0; i < list.length; i++) {
        var d = list[i];
        if (h === d || h.slice(-(d.length + 1)) === '.' + d) return true;
    }
    return false;
}
window._lmAddrHostIs = _lmAddrHostIs;
/* A multibox unit's life ended in a death (spect.js terminate, before its numbers are reset): it
 * counts as the main player's lives do, by itself: the session line and the personal bests (with
 * 'personalBest', slot 2-6), and, while it was the player you control (active), a match history
 * record with its slot. Its best mass is its playerScore, its time alive runs from its first own
 * cell to none left (lmTimeAlive). Practice and replays record nothing. Once per life (_lmLife).
 * Returns { mass, msAlive } of that life. */
/* * * */
function lmMbUnitLifeEnd(sp: LmMbUnit | null | undefined, active: boolean, now?: number) {
    if (!sp || sp.player !== true) return null;
    now = now || Date.now();
    var ms = lmTimeAlive(sp, 0, now), mass = Math.round(+sp.playerScore || 0), slot = lmMbSlotOf(sp);
    var res = { mass: mass, msAlive: ms };
    if (sp._lmLifeEnded === (sp._lmLife || 0)) return res;
    sp._lmLifeEnded = sp._lmLife || 0;
    if ((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn) return res;
    try { _lmSessionStats({ best: mass, ms: ms }); } catch (e) { }
    try {
        var b = _lmPersonalBests({ best: mass, ms: ms });
        if ((b.mass || b.time) && window.LMEvents._has('personalBest')) {
            window.LMEvents.emit('personalBest', { time: now, mass: mass, msAlive: ms, massRecord: !!b.mass, timeRecord: !!b.time, slot: slot });
        }
        if (window.legendmod && typeof legendmod._lmRefreshBestRow === 'function') legendmod._lmRefreshBestRow();
    } catch (e) { }
    if (active) {
        try {
            /* no killer: the server reports it for the main connection only (_lmKiller) */
            _lmMatchHistory({
                t: now, mass: mass, ms: Math.min(ms, 6 * 3600 * 1000), killer: null,
                server: _lmHostOnly(window.legendmod && legendmod.ws),
                mode: String(($('#gamemode option:selected').text() as string || '').trim() || $('#gamemode').val() || '').slice(0, 30),
                slot: slot
            });
            _lmMatchHistoryRefreshOpen();
        } catch (e) { }
    }
    return res;
}
window.lmMbUnitLifeEnd = lmMbUnitLifeEnd;
/* * */
function _lmMhT(k: string, en: string) { var s = window.lmT && window.lmT(k); return s && s !== k ? s : en; }
/* another language: the private room link under the menu footer is written again (it kept the
 * language it was first written in); the session line is written with each Game Over card */
if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
    try { _lmRoomButton(); } catch (e) { }
    /* #205: the Badges button and an open badge window in the new language and number grouping */
    try { if (_lmBadgesState.m && document.getElementById('lm-badges')) _lmBadgesRender(_lmBadgesState.m, _lmBadgesState.earned); } catch (e) { }
});
/* the chosen list ("This device" or "Account (server)"): kept while the window is drawn again
 * (opened again, another tab, a language change); the account list only while it can be shown */
var _lmMhViewWanted = 'local';
/* an open list after a logout or an account change: drawn again, so the account
 * list of the previous account is never left on screen */
function _lmMatchHistoryRefreshOpen() {
    var m = /* list this file makes */ ((document.getElementById('lm-mh-view')) as LmMhView | null);
    if (m && m._lmRepaint) m._lmRepaint();
}
window._lmMatchHistoryRefreshOpen = _lmMatchHistoryRefreshOpen;
/* fills host with the list: newest first, built with textContent only; "This device | Account
 * (server)" on Expanding Land while logged in; Clear for this device's list */
function _lmMatchHistoryPaint(host: HTMLElement | null) {
    if (!host) return;
    var ds: Partial<LmThemeValues> = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : {};
    /* var(--lm-*) so the open window follows a theme change; the saved value is the fallback */
    /* * * */
    var V = function (n: string, v: string | undefined, d: string) { return 'var(--lm-' + n + ',' + (v || d) + ')'; };
    var mc = V('mc', ds.menuMainColor, '#01d9cc'), pc = V('pc', ds.menuPanelColor, '#00243e'), pc2 = V('pc2', ds.menuPanelColor2, '#002f52');
    var tc2 = V('tc2', ds.menuTextColor2, '#8096a7');
    /* * * * */
    /* the one element builder, LM.ui.el (theme/ui-kit.js; the window opens from Replay Studio, after it) */
    var el = function (tag: keyof HTMLElementTagNameMap, css?: string, text?: string): HTMLElement {
        var u = window.LM && window.LM.ui; if (!u || !u.el) throw new TypeError('match history: LM.ui.el (theme/ui-kit.js) is not loaded');
        return u.el(tag, css, text);
    };
    var fmtTime = function (ms: number) { var s = Math.max(0, Math.round((+ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); s = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s; };
    while (host.firstChild) host.removeChild(host.firstChild);
    var md = /* ('div') makes a div */ ((el('div')) as LmMhView);
    md.id = 'lm-mh-view';
    var bar = el('div', 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;');
    var clr = el('div', 'margin-inline-start:auto;cursor:pointer;font-size:11px;color:' + tc2 + ';line-height:24px;height:24px;padding:0 8px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);', _lmMhT('mhClear', 'Clear'));
    clr.id = 'lm-mh-clear';
    md.appendChild(bar);
    /* Expanding Land while logged in: "This device | Account (server)" */
    var view = 'local',  tabs: HTMLElement | null = null;
    if (_lmMhServerAvailable()) {
        view = _lmMhViewWanted === 'server' ? 'server' : 'local';
        tabs = el('div', 'display:flex;gap:6px;justify-content:center;');
        tabs.id = 'lm-mh-tabs';
        [['local', _lmMhT('mhThisDevice', 'This device')], ['server', _lmMhT('mhAccount', 'Account (server)')]].forEach(function (t) {
            var b = el('div', 'cursor:pointer;font-size:11px;padding:3px 10px;border-radius:var(--lm-radius-s,4px);border:1px solid ' + pc2 + ';', t[1]);
            b.id = 'lm-mh-tab-' + t[0];
            b.addEventListener('click', function (e) { e.stopPropagation(); if (view === t[0]) return; view = _lmMhViewWanted = t[0]; paint(); });
            /* just above */ ((tabs) as HTMLElement).appendChild(b);
        });
        bar.appendChild(tabs);
    }
    var body = el('div', 'padding:4px 0 0;');
    md.appendChild(body);
    var fillServer = function () {
        while (body.firstChild) body.removeChild(body.firstChild);
        var st = window._lmServerMatchHistory;
        if (!st || st.state === 'loading') { body.appendChild(el('div', 'padding:16px;text-align:center;color:' + tc2 + ';', _lmMhT('mhLoading', 'Loading…'))); return; }
        if (st.state === 'noreply') { body.appendChild(el('div', 'padding:16px;text-align:center;color:' + tc2 + ';', _lmMhT('mhNoReply', 'The server did not answer. Try again later.'))); return; }
        var list = (st.games || []).slice().reverse();
        if (!list.length) { body.appendChild(el('div', 'padding:16px;text-align:center;color:' + tc2 + ';', _lmMhT('mhEmpty', 'No games recorded yet.'))); return; }
        var tb = el('table', 'width:100%;border-collapse:collapse;white-space:nowrap;');
        var tr = el('tr');
        [_lmMhT('mhDate', 'Date'), _lmMhT('mhMass', 'Mass'), _lmMhT('timeAlive', 'Time Alive'), _lmMhT('eatenBy', 'Eaten by'), _lmMhT('mhTop', 'Best place'), _lmMhT('mhKills', 'Players / viruses')].forEach(function (h) {
            tr.appendChild(el('th', 'text-align:left;padding:4px 6px;font-size:11px;font-weight:400;color:' + tc2 + ';border-bottom:1px solid ' + pc2 + ';position:sticky;top:0;background:var(--lm-w-bg,' + pc + ');', h));
        });
        tb.appendChild(tr);
        list.forEach( function (g: LmServerGame) {
            var t = (+g.time || 0) * 1000, d = t > 0 ? new Date(t) : null;
            var kt = !g.killerKnown ? '—' : g.killerVirus ? lmT('game1.mh.virus') : (String(g.killerNick || '') || '?') + (+g.killerMass ? ' (' + Math.round(+g.killerMass).toLocaleString() + ')' : '');
            var row = el('tr');
            row.className = 'lm-mh-row lm-mh-srow';
            [d && !isNaN(d.getTime()) ? d.toLocaleString() : '—', Math.round(+g.highestMass || +g.finalMass || 0).toLocaleString(), fmtTime((+g.aliveSecs || 0) * 1000), kt,
             +g.topPosition > 0 ? '#' + (+g.topPosition) : '—', (+g.playersEaten || 0) + ' / ' + (+g.virusesEaten || 0)].forEach(function (v, i) {
                row.appendChild(el('td', 'padding:3px 6px;border-bottom:1px solid rgba(255,255,255,0.05);' + (i === 1 ? 'color:' + mc + ';font-weight:700;' : '') + (i === 3 ? 'max-width:150px;overflow:hidden;text-overflow:ellipsis;' : ''), v));
            });
            tb.appendChild(row);
        });
        body.appendChild(tb);
    };
    var paint = function () {
        if (tabs) {
            for (var i = 0; i < tabs.children.length; i++) {
                var on = tabs.children[i].id === 'lm-mh-tab-' + view;
                /* the tab divs made above */
                 ((tabs.children[i]) as HTMLElement).style.background = on ? mc : 'rgba(255,255,255,0.05)';
                 ((tabs.children[i]) as HTMLElement).style.color = on ? pc : tc2;
                 ((tabs.children[i]) as HTMLElement).style.fontWeight = on ? '700' : '400';
            }
        }
        clr.style.display = view === 'local' ? '' : 'none';
        if (view === 'server') { _lmMatchHistoryServerRequest(); fillServer(); } else fill();
    };
    md._lmServerRefresh = function () { if (view === 'server') { if (_lmMhServerAvailable()) fillServer(); else md._lmRepaint(); } };
    /* the whole list again in the same place (the tabs come and go with the account) */
    md._lmRepaint = function () {
        var h = /* host the list was put in */ ((md.parentNode) as HTMLElement | null);
        if (!h) return;
        var y = h.scrollTop;
        _lmMatchHistoryPaint(h);
        h.scrollTop = y;
    };
    var fill = function () {
        while (body.firstChild) body.removeChild(body.firstChild);
        var list = _lmMatchHistory().slice().reverse();
        if (!list.length) { body.appendChild(el('div', 'padding:16px;text-align:center;color:' + tc2 + ';', _lmMhT('mhEmpty', 'No games recorded yet.'))); return; }
        var tb = el('table', 'width:100%;border-collapse:collapse;white-space:nowrap;');
        var tr = el('tr');
        [_lmMhT('mhDate', 'Date'), _lmMhT('mhMass', 'Mass'), _lmMhT('timeAlive', 'Time Alive'), _lmMhT('eatenBy', 'Eaten by'), _lmMhT('mhServer', 'Server'), _lmMhT('mhMode', 'Mode')].forEach(function (h) {
            tr.appendChild(el('th', 'text-align:left;padding:4px 6px;font-size:11px;font-weight:400;color:' + tc2 + ';border-bottom:1px solid ' + pc2 + ';position:sticky;top:0;background:var(--lm-w-bg,' + pc + ');', h));
        });
        tb.appendChild(tr);
        list.forEach(function (r) {
            var t = +r.t, d = t > 0 ? new Date(t) : null;
            var k = r.killer && typeof r.killer === 'object' ? r.killer : null;
            var kt = !k ? '—' : k.virus ? lmT('game1.mh.virus') : (String(k.nick || '') || '?') + (+k.mass ? ' (' + Math.round(+k.mass).toLocaleString() + ')' : '');
            var row = el('tr');
            row.className = 'lm-mh-row';
            /* a multibox unit's life: its player slot after the mode (P2 ... P6) */
            var sl = Math.floor(+r.slot) >= 2 && Math.floor(+r.slot) <= 6 ? ' · P' + Math.floor(+r.slot) : '';
            [d && !isNaN(d.getTime()) ? d.toLocaleString() : '—', Math.round(+r.mass || 0).toLocaleString(), fmtTime(r.ms), kt, String(r.server || '') || '—', (String(r.mode || '') || '—') + sl].forEach(function (v, i) {
                row.appendChild(el('td', 'padding:3px 6px;border-bottom:1px solid rgba(255,255,255,0.05);' + (i === 1 ? 'color:' + mc + ';font-weight:700;' : '') + (i === 3 || i === 4 ? 'max-width:150px;overflow:hidden;text-overflow:ellipsis;' : ''), v));
            });
            tb.appendChild(row);
        });
        body.appendChild(tb);
    };
    bar.appendChild(clr);
    if (tabs) paint();
    else fill();
    clr.addEventListener('click', function (e) {
        e.stopPropagation();
        /* says what goes and what stays: only this device's list, whose games also leave the
         * Dashboard (it merges this list in) except the ones with their full stats (lmAnalyticsGames,
         * not touched); the account's server history stays */
        var _lmMhAsk = window.lmT ? window.lmT('pkg.rpm.mhClearAsk') : '';
        if (!_lmMhAsk || _lmMhAsk === 'pkg.rpm.mhClearAsk') _lmMhAsk = _lmMhT('mhClearConfirm', 'Clear the match history?');
        if (!window.confirm(_lmMhAsk)) return;
        try { localStorage.removeItem('lmMatchHistory'); } catch (er) { }
        fill();
    });
    host.appendChild(md);
}
window._lmMatchHistoryPaint = _lmMatchHistoryPaint;
/* Server match history: Expanding Land only, logged in, on an open connection
 * (the server answers only after our opcode 240 caps bit 3 and only with this account's games). */
function _lmMhServerAvailable() {
    var lm = window.legendmod;
    return !!(lm && lm.isLegendWorld && window._lwAuth && window._lwAuth.state === 'logged_in' &&
        typeof lm.isSocketOpen === 'function' && lm.isSocketOpen());
}
window._lmMhServerAvailable = _lmMhServerAvailable;
/* ask at most once per 2 s (the server's limit); no answer in 6 s shows "did not answer" */
function _lmMatchHistoryServerRequest() {
    var st = window._lmServerMatchHistory;
    if (st && Date.now() - (st.askedAt || 0) < 2000) return false;
    if (!_lmMhServerAvailable() || !window.application || typeof window.application.sendProto !== 'function') return false;
    var asked = Date.now();
    /* the last reply's games stay with its time (at): the Champion / Hunter badges count them while
     * this request waits or gets no answer (without at they read as unknown and were hidden) */
    var next: LmServerMatchHistory = { state: 'loading', askedAt: asked, games: st && st.games || [] };
    if (st && st.at) next.at = st.at;
    window._lmServerMatchHistory = next;
    if (!window.application.sendProto(1080, { lmMatchHistoryRequestField: {} })) {
        window._lmServerMatchHistory.state = 'noreply';
        return false;
    }
    setTimeout(function () {
        var cur = window._lmServerMatchHistory;
        if (cur && cur.askedAt === asked && cur.state === 'loading') {
            cur.state = 'noreply';
            var m = /* list this file makes */ ((document.getElementById('lm-mh-view')) as LmMhView | null);
            if (m && m._lmServerRefresh) m._lmServerRefresh();
        }
    }, 6000);
    return true;
}
window._lmMatchHistoryServerRequest = _lmMatchHistoryServerRequest;
/* type 1081 reply: keep plain numbers and a cut nick only, then refresh an open window */
/* the type 1081 reply (server JSON) */
function _lmMatchHistoryServerReply(msg: { games?: unknown } | null | undefined) {
    var games = (msg && Array.isArray(msg.games) ? msg.games : []).slice(-50).map(function (g: Partial<Record<keyof LmServerGame, number | string | boolean | null>> | null) {
        g = g || {};
        var n = function (v: number | string | boolean | null | undefined) { v = Number(v); return isFinite(v) && v > 0 ? Math.floor(v) : 0; };
        return { time: n(g.time), aliveSecs: n(g.aliveSecs), finalMass: n(g.finalMass), highestMass: n(g.highestMass), topPosition: n(g.topPosition),
            playersEaten: n(g.playersEaten), virusesEaten: n(g.virusesEaten), killerNick: String(g.killerNick || '').slice(0, 44), killerMass: n(g.killerMass),
            killerVirus: !!g.killerVirus, killerBot: !!g.killerBot, killerKnown: !!g.killerKnown };
    });
    var prev = window._lmServerMatchHistory;
    /* no request of this account: the answer to one sent before a logout or an account switch
     * (agar-auth.js cleared the state); kept, it gave the next account those games and its badges */
    if (!prev) return;
    window._lmServerMatchHistory = { state: 'done', askedAt: prev && prev.askedAt || 0, at: Date.now(), games: games };
    var m = /* list this file makes */ ((document.getElementById('lm-mh-view')) as LmMhView | null);
    if (m && m._lmServerRefresh) m._lmServerRefresh();
    /* Champion / Hunter badges read these games */
    _lmBadgesSchedule();
}
window._lmMatchHistoryServerReply = _lmMatchHistoryServerReply;
/* Badges (client only): computed from the account numbers the server already sends: userStats of the
 * login and game over replies, the account level and, on Expanding Land, the server match history
 * (type 1081, the last 50 games). On Expanding Land longestTimeAlive is the total time alive
 * (proto102.c), on agar.io the longest single life, so each one has its own badge. A badge whose
 * number is missing is hidden. localStorage 'lmBadges' keeps per account (key: a hash of the account
 * id, nothing else of the account) the earned badge ids and which numbers were seen: the first stats
 * of an account and a number seen for the first time never toast; later, one toast per update.
 * #205: the tiers after the first 3 (v 2: Player 10,000 / 50,000 / 100,000 games, Heavyweight 100,000 /
 * 200,000 mass (both games allow 16 cells of 22,500), Glutton 100,000,000 / 1,000,000,000 consumed,
 * Survivor 2 h / 3 h in one life, agar.io only) keep the ids of their place (games4 ...). An account
 * whose record was last evaluated before them (no v) gets the ones it already deserves silently. */
var _lmBadgeVer = 2;
var _lmBadgeDefs = (function () {
    /* id, name key, name, need key, need, icon, thresholds, how many of them version 1 had (all when omitted) */
    var fams: [string, string, string, string, string, string, number[], number?][] = [
        ['games', 'bdgGames', 'Player', 'bdgReqGames', 'Play {n} games', '🎮', [10, 100, 1000, 10000, 50000, 100000], 3],
        ['mass', 'bdgMass', 'Heavyweight', 'bdgReqMass', 'Reach {n} mass', '👑', [1000, 10000, 50000, 100000, 200000], 3],
        ['eat', 'bdgEat', 'Glutton', 'bdgReqEat', 'Consume {n} mass in total', '🍽️', [100000, 1000000, 10000000, 100000000, 1000000000], 3],
        ['life', 'bdgLife', 'Survivor', 'bdgReqLife', 'Stay alive {n} in one life', '⏱️', [600, 1800, 3600, 7200, 10800], 3],
        ['alive', 'bdgAlive', 'Veteran', 'bdgReqAlive', 'Stay alive {n} in total', '⌛', [3600, 36000, 360000]],
        ['level', 'bdgLevel', 'Experienced', 'bdgReqLevel', 'Reach level {n}', '🎖️', [10, 50, 100]],
        ['top', 'bdgTop', 'Champion', 'bdgReqTop', 'Reach #1 on the leaderboard in one of your last 50 games', '🏆', [1]],
        ['hunt', 'bdgHunt', 'Hunter', 'bdgReqHunt', 'Eat {n} players in one of your last 50 games', '⚔️', [5, 20]]
    ];
    /* bronze, silver, gold (as before), then platinum, amethyst, ruby */
    var tiers = ['I', 'II', 'III', 'IV', 'V', 'VI'], cols = ['#cd7f32', '#c0c8d0', '#ffd700', '#4fc3f7', '#b388ff', '#ff6f91'];
    var out: LmBadgeDef[] = [];
    fams.forEach(function (f) {
        var v1 = f[7] === undefined ? f[6].length : f[7];
        f[6].forEach(function (n, i) {
            out.push({ id: f[0] + (i + 1), m: f[0], nameKey: f[1], name: f[2], reqKey: f[3], req: f[4], icon: f[5], n: n,
                tier: f[6].length > 1 ? tiers[i] || String(i + 1) : '', col: f[6].length > 1 ? cols[i] || cols[cols.length - 1] : '#ffd700', v: i < v1 ? 1 : 2 });
        });
    });
    return out;
})();
interface LmBadgeStatsInput {
    longestTimeAlive?: unknown;
    gamesPlayed?: unknown;
    highestMass?: unknown;
    massConsumed?: unknown;
    _lmMassConsumedExact?: unknown;
}
interface LmBadgeUserInput {
    userId?: unknown;
    level?: unknown;
    stats?: unknown;
    info?: { userId?: unknown } | null | undefined;
}
/* a number of the server's JSON or protobuf reply: a number, a decimal string of digits or a Long (toNumber).
 * Anything else (true, ' ', [], [100000], '0x186a0', '1e5', a negative or infinite value) is unknown, not a
 * value that could satisfy a badge (#205 review R2). Every badge number is a whole count (games, mass, seconds,
 * level, mass consumed), so a fraction (99999.9, a Long whose toNumber gives 1.5) is malformed and unknown too:
 * shown rounded it could read as the threshold while still below it (#205 review 7657330812) */
function _lmBdgNum(v: unknown): number | null {
    var n: unknown;
    if (typeof v === 'number') n = v;
    else if (typeof v === 'string') n = /^\d+$/.test(v) ? Number(v) : null;
    else if (v && typeof v === 'object' && !Array.isArray(v)) {
        var obj: { toNumber?: () => unknown } = v;
        n = typeof obj.toNumber === 'function' ? obj.toNumber() : null;
    } else n = null;
    return typeof n === 'number' && isFinite(n) && n >= 0 && Math.floor(n) === n ? n : null;
}
function _lmBdgName(d: LmBadgeDef) { return _lmMhT(d.nameKey, d.name) + (d.tier ? ' ' + d.tier : ''); }
/* a badge number as its need reads: a time as "2 h" / "1 h 20 min" / "45 min", another number grouped
 * in the chosen language (lmUtil.fmtCount) */
function _lmBdgVal(d: LmBadgeDef, v: number) {
    var u = window.lmUtil;
    var fmt = function (x: number) { return u && typeof u.fmtCount === 'function' ? u.fmtCount(x) : Math.round(x).toLocaleString(); };
    if (d.m !== 'life' && d.m !== 'alive') return fmt(v);
    var s = Math.max(0, Math.floor(v)), h = Math.floor(s / 3600), mi = Math.floor(s % 3600 / 60);
    return h ? fmt(h) + ' h' + (mi ? ' ' + mi + ' min' : '') : mi + ' min';
}
function _lmBdgTip(d: LmBadgeDef) {
    return _lmBdgName(d) + ': ' + _lmMhT(d.reqKey, d.req).replace('{n}', _lmBdgVal(d, d.n));
}
/* #205: the next badge of each family: its first tier not earned yet whose number is known */
function _lmBdgNext(m: LmBadgeMetrics, earned: string[]) {
    var next: Record<string, LmBadgeDef> = {};
    _lmBadgeDefs.forEach(function (d) {
        if (!next[d.m] && m[d.m] !== null && m[d.m] !== undefined && earned.indexOf(d.id) === -1) next[d.m] = d;
    });
    return next;
}
/* "67,996 / 100,000" and a bar of the share reached (below 100 % until it is earned); the bar is named after its
 * badge (#205 review 7657330812: a progressbar needs an accessible name, its value text alone is not one) */
function _lmBdgProgress(d: LmBadgeDef, cur: number) {
    var pct = Math.max(0, Math.min(99, Math.floor(cur / d.n * 100))) || 0;
    var text = _lmBdgVal(d, cur) + ' / ' + _lmBdgVal(d, d.n);
    return '<span class="lm-badge-progress" style="display:block;margin-top:3px;">' +
        '<span role="progressbar" aria-label="' + _lmG1e(_lmBdgName(d)) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-valuetext="' + _lmG1e(text) + '" style="display:block;height:4px;border-radius:2px;background:rgba(255,255,255,0.15);overflow:hidden;">' +
        '<span style="display:block;height:100%;width:' + pct + '%;background:var(--lm-mc,#01d9cc);"></span></span>' +
        '<span style="font-size:10px;opacity:0.85;">' + _lmG1e(text) + '</span></span>';
}
/* FNV-1a of the account id: the store never holds the id itself */
/* the account object of the login reply (server JSON) */
function _lmBdgAcct(user: LmBadgeUserInput | null | undefined, el: boolean) {
    var rawId = user && (user.userId || (user.info && user.info.userId));
    if (!rawId) return '';
    var id = String(rawId);
    var h = 0x811c9dc5;
    for (var i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return (el ? 'el' : 'ag') + h.toString(36);
}
/* #212: the last read of lmBadges was refused (the storage threw): its {} holds no other account's
 * badges, so _lmBdgSave writes only once the key reads as not there (lmUtil.lsWritable) */
var _lmBdgUnread = false;
function _lmBdgLoad(): Record<string, LmBadgeRec> {
    var raw: string | null = null;
    _lmBdgUnread = false;
    try { raw = localStorage.getItem('lmBadges'); } catch (e) { _lmBdgUnread = true; return {}; }
    try { var o = JSON.parse(raw || '{}'); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch (e) { }
    _lmHbKeepBroken('lmBadges', raw);
    return {};
}
function _lmBdgSave(o: Record<string, LmBadgeRec>) {
    try {
        if (_lmBdgUnread) { if (!window.lmUtil.lsWritable('lmBadges')) return; _lmBdgUnread = false; }
        var keys = Object.keys(o).sort(function (a, b) { return ((o[b] && o[b].t) || 0) - ((o[a] && o[a].t) || 0); });
        keys.slice(10).forEach(function (k) { delete o[k]; });
        localStorage.setItem('lmBadges', JSON.stringify(o));
    } catch (e) { }
}
/* the stats and the account object of the last displayStats (server JSON) */
var _lmBadgeTimer = 0, _lmBadgeStats: LmBadgeStatsInput | null = null, _lmBadgeStatsUser: LmBadgeUserInput | null = null;
/* displayStats(stats, user) and the 1081 reply call this; one evaluation per burst */
/* userStats of the login / game over reply (server JSON)
 * the account object (server JSON) */
function _lmBadgesSchedule(stats?: LmBadgeStatsInput | null, user?: LmBadgeUserInput | null) {
    if (stats) { _lmBadgeStats = stats; _lmBadgeStatsUser = user || null; }
    if (_lmBadgeTimer) return;
    _lmBadgeTimer = setTimeout(function () {
        _lmBadgeTimer = 0;
        try { _lmBadgesUpdate(); } catch (e) { console.warn('[LM] badges:', e); }
    }, 0);
}
window._lmBadgesSchedule = _lmBadgesSchedule;
/* the account object (server JSON) */
function _lmBadgesMetrics(user: LmBadgeUserInput | null | undefined): { el: boolean, m: LmBadgeMetrics } {
    var el = !!(window.legendmod && window.legendmod.isLegendWorld);
    var rawStats = (user && user.stats && typeof user.stats === 'object')
        ? user.stats
        : (_lmBadgeStatsUser === user ? _lmBadgeStats : null);
    var s: LmBadgeStatsInput = (rawStats && typeof rawStats === 'object') ? Object(rawStats) : {};
    var t = _lmBdgNum(s.longestTimeAlive), lv = user ? _lmBdgNum(user.level) : null;
    /* mass consumed: its exact uint64 digits when the decoder kept them (as the profile, #204) */
    var m: LmBadgeMetrics = { games: _lmBdgNum(s.gamesPlayed), mass: _lmBdgNum(s.highestMass), eat: _lmBdgNum(s._lmMassConsumedExact ?? s.massConsumed),
        life: el ? null : t, alive: el ? t : null, level: /* > 0 is false */ ((lv) as number) > 0 ? lv : null, top: null, hunt: null };
    var h = window._lmServerMatchHistory;
    if (el && h && h.at && Array.isArray(h.games)) {
        m['top'] = 0; m['hunt'] = 0;
        /* top and hunt are set to 0 just above */
        h.games.forEach( function (g: LmServerGame) {
            if (+g.topPosition === 1)  ((m) as { top: number }).top++;
            if (+g.playersEaten >  ((m['hunt']) as number)) m['hunt'] = +g.playersEaten;
        });
    }
    return { el: el, m: m };
}
function _lmBadgesUpdate() {
    /* the login / game over handler and displayStats(s) live on legendmod (this.user) */
    var user: LmBadgeUserInput | null = (window.legendmod && window.legendmod.user) || _lmBadgeStatsUser;
    var r = _lmBadgesMetrics(user), m = r.m;
    var acct = _lmBdgAcct(user, r.el), store = _lmBdgLoad(), rawRec = acct ? store[acct] : null;
    var validRec = !!(rawRec && Array.isArray(rawRec.e) && Array.isArray(rawRec.f));
    var rec: LmBadgeRec = rawRec && Array.isArray(rawRec.e) && Array.isArray(rawRec.f) ? rawRec : { e: [], f: [] }, first = !validRec;
    var fresh: LmBadgeDef[] = [];
    _lmBadgeDefs.forEach(function (d) {
        if (m[d.m] !== null && /* null: checked just before */ ((m[d.m]) as number) >= d.n && /* above when missing */ ((rec) as LmBadgeRec).e.indexOf(d.id) === -1) fresh.push(d);
    });
    /* toast only for numbers already seen in an earlier update of this account, and for a badge that
     * existed when that number was last seen (#205: an upgrade grants the new tiers already reached without
     * toasts). Per number (mv): a number missing from the first update after the upgrade still gets its new
     * tiers silently when it comes (review R1); a record without mv counts every number as seen before them */
    var mv: Record<string, number> = rec.mv && typeof rec.mv === 'object' && !Array.isArray(rec.mv) ? rec.mv : {};
    var seenVer = function (k: string) { var x = mv[k]; return typeof x === 'number' && x > 0 ? x : 1; };
    var toast = first ? [] : fresh.filter(function (d) { return  ((rec) as LmBadgeRec).f.indexOf(d.m) !== -1 && d.v <= seenVer(d.m); });
    if (acct) {
        fresh.forEach(function (d) {  ((rec) as LmBadgeRec).e.push(d.id); });
        Object.keys(m).forEach(function (k) {
            if (m[k] === null) return;
            if (((rec) as LmBadgeRec).f.indexOf(k) === -1)  ((rec) as LmBadgeRec).f.push(k);
            mv[k] = _lmBadgeVer;
        });
        rec.mv = mv;
        rec.v = _lmBadgeVer;
        rec.t = Date.now();
        store[acct] = rec;
        _lmBdgSave(store);
    }
    _lmBadgesRender(m, acct ? rec.e : fresh.map(function (d) { return d.id; }));
    if (toast.length && window.toastr) {
        var last = toast[toast.length - 1];
        toastr.success('<b>' + last.icon + '</b> ' + _lmG1e(_lmMhT('badgeUnlocked', 'Badge unlocked: {name}').replace('{name}', _lmBdgName(last))) + (toast.length > 1 ? ' (+' + (toast.length - 1) + ')' : ''));
    }
    window._lmBadgesLast = { earned: acct ? rec.e.slice() : fresh.map(function (d) { return d.id; }), toasted: toast.map(function (d) { return d.id; }) };
}
/* Badges in the profile stats (#user-stats): one small "Badges 3/14" button (the grid took a lot of
 * room in the profile tab); it opens a window with every badge, its name and what it needs. */
var _lmBadgesState: { m: LmBadgeMetrics | null, earned: string[] } = { m: null, earned: [] };
/* * */
function _lmBadgesShown(m: LmBadgeMetrics, earned: string[]) {
    return _lmBadgeDefs.filter(function (d) { return m[d.m] !== null || earned.indexOf(d.id) !== -1; });
}
/* * */
function _lmBadgesRender(m: LmBadgeMetrics, earned: string[]) {
    _lmBadgesState = { m: m, earned: earned };
    var host = document.getElementById('user-stats');
    if (!host) return;
    var box = /* button made below */ ((document.getElementById('lm-badges')) as HTMLButtonElement | null);
    if (!box) {
        box = document.createElement('button');
        box.type = 'button';
        box.id = 'lm-badges';
        box.style.cssText = 'display:inline-block;vertical-align:top;margin:6px 0 0 6px;cursor:pointer;font:inherit;font-size:11px;min-height:26px;padding:3px 10px;border-radius:var(--lm-radius-s,4px);' +
            'border:1px solid var(--lm-pc2,rgba(255,255,255,0.15));background:rgba(255,255,255,0.06);color:inherit;touch-action:manipulation;';
        box.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); _lmBadgesOpen(); });
        host.appendChild(box);
    }
    var shown = _lmBadgesShown(m, earned);
    box.style.display = shown.length ? 'inline-block' : 'none';
    var got = shown.filter(function (d) { return earned.indexOf(d.id) !== -1; }).length;
    box.textContent = '🏅 ' + _lmMhT('badges', 'Badges') + ' ' + got + '/' + shown.length;
    if (document.getElementById('lm-badges-modal')) _lmBadgesOpen();
}
/* the badges window (standard Legend window chrome: lmPromoChrome); earned ones coloured, others dimmed */
function _lmBadgesOpen() {
    var m = _lmBadgesState.m, earned = _lmBadgesState.earned;
    if (!m) return;
    var shown = _lmBadgesShown(m, earned);
    var old = document.getElementById('lm-badges-modal');
    var list = '', next = _lmBdgNext(m, earned);
    shown.forEach(function (d) {
        var on = earned.indexOf(d.id) !== -1, isNext = !on && next[d.m] === d;
        list += '<div class="lm-badge' + (on ? ' lm-badge-on' : '') + (isNext ? ' lm-badge-next' : '') + '" data-badge="' + d.id + '" style="display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.18);' + (on ? '' : isNext ? 'opacity:0.8;' : 'opacity:0.45;') + '">' +
            '<span style="position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;font-size:16px;border-radius:var(--lm-radius,6px);box-sizing:border-box;' +
            (on ? 'border:2px solid ' + d.col + ';background:rgba(255,255,255,0.08);' : 'border:2px solid rgba(255,255,255,0.15);filter:grayscale(100%);') + '">' + d.icon +
            (d.tier ? '<span style="position:absolute;right:1px;bottom:0;font-size:8px;font-weight:700;color:' + (on ? d.col : '#fff') + ';text-shadow:0 0 2px #000;">' + d.tier + '</span>' : '') + '</span>' +
            '<span style="flex:1 1 auto;min-width:0;font-size:11px;line-height:1.3;"><b>' + _lmG1e(_lmBdgName(d)) + '</b><br><span style="opacity:0.75;">' + _lmG1e(_lmBdgTip(d).slice(_lmBdgName(d).length + 2)) + '</span>' +
            (isNext ? _lmBdgProgress(d,  /* known: _lmBdgNext */ ((m as LmBadgeMetrics)[d.m]) as number) : '') + '</span></div>';
    });
    var got = shown.filter(function (d) { return earned.indexOf(d.id) !== -1; }).length;
    var html = '<div class="modal-backdrop fade in" data-lm-close="1"></div>' +
        '<div class="modal-dialog" style="width:440px;max-width:calc(100vw - 20px);"><div class="modal-content">' +
        '<div class="modal-header"><button type="button" class="close" data-lm-close="1"><span aria-hidden="true">&#10005;</span></button>' +
        '<h4 class="modal-title">🏅 ' + _lmG1e(_lmMhT('badges', 'Badges')) + ' ' + got + '/' + shown.length + '</h4></div>' +
        '<div class="modal-body" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px;max-height:calc(100vh - 140px);overflow-y:auto;">' + list + '</div>' +
        '</div></div>';
    if (old) { old.innerHTML = html; return; }
    var w = document.createElement('div');
    w.className = 'modal fade in';
    w.id = 'lm-badges-modal';
    w.setAttribute('aria-hidden', 'false');
    w.style.display = 'block';
    w.innerHTML = html;
    w.addEventListener('click', function (e) {
        /* a click in the window: its target is an element (closest is checked) */
        var c = e.target &&  ((e.target) as Element).closest ?  ((e.target) as Element).closest('[data-lm-close]') : null;
        if (c) { e.preventDefault(); if (w.parentNode) w.parentNode.removeChild(w); }
    });
    var hc = document.getElementById('helloContainer');
    if (hc && hc.parentNode) hc.parentNode.insertBefore(w, hc.nextSibling); else document.body.appendChild(w);
    if (typeof window.lmPromoChrome === 'function') window.lmPromoChrome('#lm-badges-modal');
}
window._lmBadgesOpen = _lmBadgesOpen;
/* A logout (master-oauth.js continuelogout, every logout and account-domain switch passes it): the last
 * account's badge numbers and earned list are forgotten, a pending evaluation is dropped, and the Badges
 * button, an open badge window and the daily trophy line leave the profile stats. They stayed there with
 * the previous account's badges and trophies (a click opened its badge window, a language change drew it
 * again) until the next account's stats came. The next displayStats or profile open makes them again. */
function _lmBadgesReset() {
    if (_lmBadgeTimer) { clearTimeout(_lmBadgeTimer); _lmBadgeTimer = 0; }
    _lmBadgeStats = null;
    _lmBadgeStatsUser = null;
    _lmBadgesState = { m: null, earned: [] };
    /* the last evaluation's earned / toasted ids (a diagnostic snapshot): not carried to the next account */
    delete window._lmBadgesLast;
    ['lm-badges', 'lm-badges-modal', 'lm-live-trophies-profile'].forEach(function (id) {
        var e = document.getElementById(id);
        if (e && e.parentNode) e.parentNode.removeChild(e);
    });
}
window._lmBadgesReset = _lmBadgesReset;
/* Legend Mod daily trophies (#140) in the profile stats (#user-stats), below the badges: one read-only
 * line with this browser's trophies of the current account, today (of 15), this year and all time.
 * Separate from the official trophy wallet (#trophy). Filled each time the stats open (the profile
 * picture, app-ui-bindings.js), never at boot or in a game: challenges/core/live-game.js reads the
 * ledger (LMLiveGame.profile) and is loaded here the first time, with the same id and address as its
 * spawn loader in feature-loaders.js. Without the loader or that file the line says 'not available'. */
function _lmLiveTrophiesProfile() {
    var host = document.getElementById('user-stats');
    if (!host) return;
    var el = document.getElementById('lm-live-trophies-profile');
    if (!el) {
        el = document.createElement('div');
        el.id = 'lm-live-trophies-profile';
        el.setAttribute('role', 'status');
        el.style.cssText = 'clear:both;font-size:12px;margin-top:6px;white-space:pre-line;';
        host.appendChild(el);
    }
    var box: HTMLElement = el;
    var off = function () { box.textContent = lmT('modules.live.profile') + '\n' + lmT('modules.live.profileOff'); };
    var G = window.LMLiveGame, L = window._lmLoader;
    if (G) { void G.profile(box); return; }
    if (!L || !L.load) { off(); return; }
    L.load('liveGame', 'https://www.legendmod.ml/LMexpress/challenges/core/live-game.js?v=' + (window.OgVer || '')).then(function () {
        var g = window.LMLiveGame;
        if (g) return g.profile(box);
        off();
        return undefined;
    }).catch(off);
}
window._lmLiveTrophiesProfile = _lmLiveTrophiesProfile;
/* The profile's vanilla skin preview (.vanilla-skin-preview) showed the guest picture even when logged
 * in: nothing set it since the profile panel was rebuilt. It now shows the account's equipped skin: the
 * skin read at login (UserVanillaSkin), else the one the server confirmed (userSettings key 1), else the
 * last one equipped here; the guest picture when logged out or the skin's picture is unknown yet. */
window._lmCore_history_badges = true;
