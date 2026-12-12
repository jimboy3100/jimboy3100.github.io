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
    /* #223 B6: the Daily Challenges entry and an open window in the new language */
    try { if (document.getElementById('lm-daily-challenges')) _lmLiveTrophiesProfile(); _lmDailyRefresh(); } catch (e) { }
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
}
window._lmMatchHistoryServerReply = _lmMatchHistoryServerReply;
/* Legacy badges (read only since #223 B6, owner decision D14). Until then they were computed from the
 * account numbers the server sends (userStats, the account level, the Expanding Land match history) and
 * kept per account in localStorage 'lmBadges' (key: a hash of the account id, 'ag' or 'el' per game; the
 * earned ids, the numbers seen and the badge version, #205). Daily Challenges replaced them as the
 * profile's badges: nothing evaluates, writes or toasts them any more. The record of each account is
 * kept as it is (never converted into Daily Challenge awards, never counted as trophies) and shown in the
 * read-only "Legacy badges" tab of the Daily Challenges window. The definitions stay for their names and
 * needs, with the ids of their place (games1 ...). */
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
interface LmBadgeUserInput {
    userId?: unknown;
    info?: { userId?: unknown } | null | undefined;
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
function _lmBdgNeed(d: LmBadgeDef) { return _lmMhT(d.reqKey, d.req).replace('{n}', _lmBdgVal(d, d.n)); }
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
/* lmBadges as stored, read only: a refused or broken read shows nothing and changes nothing */
function _lmBdgRead(): Record<string, LmBadgeRec> {
    try {
        var o = JSON.parse(localStorage.getItem('lmBadges') || '{}');
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
}
/* the current account's legacy badges (its game's record), in their definition order */
function _lmBdgLegacy(): { acct: string, earned: LmBadgeDef[] } {
    var lm = window.legendmod, el = !!(lm && lm.isLegendWorld);
    var acct = _lmBdgAcct(lm ? lm.user as LmBadgeUserInput | null | undefined : null, el), rec = acct ? _lmBdgRead()[acct] : null;
    var ids = rec && Array.isArray(rec.e) ? rec.e : [];
    return { acct: acct, earned: _lmBadgeDefs.filter(function (d) { return ids.indexOf(d.id) !== -1; }) };
}
/* Public names kept for older callers (userscripts, installed copies): the stats of a login or game over
 * (user-info.js called it) and the Expanding Land match history no longer evaluate anything */
function _lmBadgesSchedule(_stats?: unknown, _user?: unknown) { /* retired (#223 B6): legacy badges are read only */ }
window._lmBadgesSchedule = _lmBadgesSchedule;
/* the old Badges window: the Legacy badges tab of the Daily Challenges window */
function _lmBadgesOpen() { _lmDailyOpen('legacy'); }
window._lmBadgesOpen = _lmBadgesOpen;
/* Daily Challenges in the profile stats (#user-stats, #223 B6): one compact entry, a button with
 * today's trials (of 5) and trophies (of 15) and this month, this year and all time. It opens the Daily
 * Challenges window: Today (banner, date and reset, the five trials with their reward, live counters
 * while this page tracks today, completed, pending and unavailable), Collection (the 155 badges, earned
 * and locked, by day of the month, with counts and dates), History (the awards, newest first, 20 per
 * page) and Legacy badges (read only). The entry replaced the Badges button and the trophy line. Its data
 * is read through challenges/core/live-game.js (LMLiveGame.profile / daily: read only, the current
 * scope, on request), loaded the first time with the same id and address as its spawn loader in
 * feature-loaders.js; without the loader or that file it says 'not available'. Every result is shown only
 * while its window generation and its scope are still the current ones. */
var _lmDcGen = 0;
var _lmDcView: { tab: string, day: number, show: string, hist: LmDailyAward[], next: string | null, histScope: string } = { tab: 'today', day: 0, show: 'all', hist: [], next: null, histScope: '' };
var _lmDcTabs = ['today', 'collection', 'history', 'legacy'];
var _lmDcHistPage = 20, _lmDcHistMax = 500;
/* modules.daily.* of the packs, escaped */
// i18n-ok: the key is completed by each caller with a literal name of modules.daily (all in the packs)
function _lmDcE(key: string, vars?: unknown) { return _lmG1e(lmT('modules.daily.' + key, vars)); }
function _lmDcGame(): Promise<LmLiveGameApi> {
    var G = window.LMLiveGame, L = window._lmLoader;
    if (G) return Promise.resolve(G);
    if (!L || !L.load) return Promise.reject(new Error('Loader missing'));
    return L.load('liveGame', 'https://www.legendmod.ml/LMexpress/challenges/core/live-game.js?v=' + (window.OgVer || '')).then(function () {
        var g = window.LMLiveGame;
        if (!g) throw new Error('Runtime missing');
        return g;
    });
}
function _lmLiveTrophiesProfile() {
    var host = document.getElementById('user-stats');
    if (!host) return;
    var btn = document.getElementById('lm-daily-challenges'), txt = document.getElementById('lm-daily-challenges-text');
    if (!btn || !txt) {
        if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
        var b = document.createElement('button');
        b.type = 'button';
        b.id = 'lm-daily-challenges';
        b.style.cssText = 'display:block;clear:both;width:100%;box-sizing:border-box;margin-top:6px;text-align:left;cursor:pointer;font:inherit;font-size:12px;min-height:26px;padding:4px 10px;' +
            'border-radius:var(--lm-radius-s,4px);border:1px solid var(--lm-pc2,rgba(255,255,255,0.15));background:rgba(255,255,255,0.06);color:inherit;touch-action:manipulation;';
        var head = document.createElement('span');
        head.style.cssText = 'display:block;font-weight:700;';
        head.innerHTML = '<i class="fa fa-trophy" aria-hidden="true"></i> ' + _lmG1s('modules.daily.title');
        var t = document.createElement('span');
        t.id = 'lm-daily-challenges-text';
        t.setAttribute('role', 'status');
        t.style.cssText = 'display:block;white-space:pre-line;font-size:11px;opacity:0.85;';
        b.appendChild(head);
        b.appendChild(t);
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); _lmDailyOpen('today'); });
        host.appendChild(b);
        txt = t;
    }
    var box: HTMLElement = txt;
    _lmDcGame().then(function (G) { return G.profile(box); }).catch(function () { box.textContent = lmT('modules.live.profileOff'); });
}
window._lmLiveTrophiesProfile = _lmLiveTrophiesProfile;
/* the time until the next UTC midnight: "5 h 12 min" */
function _lmDcLeft(ms: number) {
    var m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
    return (h ? h + ' h ' : '') + (m % 60) + ' min';
}
function _lmDcNote(html: string) { return '<div role="note" style="margin:6px 0;padding:6px 8px;border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.25);">' + html + '</div>'; }
function _lmDcRow(mark: string, body: string, dim?: boolean) {
    return '<div style="display:flex;align-items:flex-start;gap:8px;padding:5px 6px;margin-top:4px;border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.18);' + (dim ? 'opacity:0.6;' : '') + '">' +
        '<span style="padding-top:2px;">' + mark + '</span><span style="flex:1 1 auto;min-width:0;line-height:1.35;">' + body + '</span></div>';
}
function _lmDcPlus(n: number) { return _lmDcE(n === 1 ? 'plusOne' : 'plus', { n: n }); }
function _lmDcTotals(s: LmDailySummary) {
    return _lmDcE('entryTotals', { month: s.month.trophies, year: s.year, yearTotal: s.yearTotals.trophies, all: s.capped ? s.all.trophies + '+' : s.all.trophies });
}
/* why today does not count here (the reasons live-game.js names) */
var _lmDcReasons = ['source', 'server', 'mode', 'practice', 'replay', 'assisted', 'unsupported', 'otherTab', 'storage'];
function _lmDcToday(G: LmLiveGameApi, d: LmDailyToday, s: LmDailySummary) {
    var dd = +d.date.slice(3) || 1, done = d.awarded, html = '';
    var got = done.reduce(function (n, x) { return n + x; }, 0);
    if (d.day && d.day.banner) html += '<img src="' + _lmG1e(d.day.banner) + '" alt="' + _lmG1e(d.day.title) + '" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;max-height:180px;object-fit:cover;border-radius:var(--lm-radius,6px);margin-bottom:6px;">';
    html += '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;"><b>' + (d.day ? _lmG1e(d.day.title) : _lmDcE('noDay')) + '</b><span>' +
        _lmDcE('dateUtc', { date: d.year + '-' + d.date }) + '</span></div>';
    html += '<div style="opacity:0.8;">' + _lmDcE('resetIn', { time: _lmDcLeft(d.resetAt - Date.now()) }) + '</div>';
    html += '<div style="margin-top:4px;"><b>' + _lmDcE('entryToday', { done: done.length, trophies: got, max: s.dayMax }) + '</b></div>';
    if (!d.day) return html + _lmDcNote(_lmDcE('unavailable'));
    var why = d.reason && _lmDcReasons.indexOf(d.reason) >= 0 ? d.reason : '';
    // i18n-ok: only the reasons of _lmDcReasons, each a modules.live.not.* key of the packs
    var whyText = why ? lmT('modules.live.not.' + why) : '';
    if (whyText) html += _lmDcNote(_lmG1e(whyText));
    else if (!d.live && done.length < 5) html += _lmDcNote(_lmDcE('playToSee'));
    var next = 0;
    d.day.trials.forEach(function (tr) {
        var on = done.indexOf(tr.slot) !== -1, lv = d.live ? d.live.filter(function (x) { return x.slot === tr.slot; })[0] : undefined;
        if (!on && !next && !(lv && lv.disabled)) next = tr.slot;
        var state = on ? '<b style="color:var(--lm-mc,#01d9cc);">' + _lmDcE('completed') + '</b>' : lv && lv.disabled ? _lmG1e(lmT('modules.live.slotOff')) :
            next === tr.slot ? '<b>' + _lmDcE('next') + '</b>' : _lmDcE('pending');
        /* the rows as the HUD shows them (DailyTrophiesBrowser.objectiveText: a time in its unit), loaded
         * whenever d.live is set (the tracking day's runtime) */
        var counters = !on && lv && lv.progress.length && typeof DailyTrophiesBrowser !== 'undefined' ? '<span style="display:block;font-size:11px;">' + lv.progress.map(function (p) {
            return _lmG1e(DailyTrophiesBrowser.objectiveText(p));
        }).join('<br>') + '</span>' : '';
        html += _lmDcRow(G.daily.badge(dd, tr.slot, on), '<b>' + _lmG1e(tr.title) + '</b> · ' + _lmDcPlus(tr.trophies) + ' · ' + state +
            '<span style="display:block;font-size:11px;opacity:0.75;">' + _lmG1e(tr.instructions) + '</span>' + counters, !on && next !== tr.slot);
    });
    return html + '<div style="margin-top:6px;font-size:11px;opacity:0.7;">' + _lmDcE('localNote') + '</div>';
}
function _lmDcCollection(G: LmLiveGameApi, s: LmDailySummary, desc: LmDailyDescription | null) {
    var v = _lmDcView, earned = Object.keys(s.badges).length, html = '';
    html += '<div><b>' + _lmDcE('earnedOf', { n: earned, max: 155 }) + '</b> · ' + _lmDcE('awardsAll', { n: s.all.awards }) + '</div><div style="opacity:0.8;">' + _lmDcTotals(s) + '</div>';
    var opt = function (val: string, label: string, sel: boolean) { return '<option value="' + val + '"' + (sel ? ' selected' : '') + '>' + label + '</option>'; };
    var days = opt('0', _lmDcE('allDays'), v.day === 0);
    for (var i = 1; i <= 31; i++) days += opt(String(i), _lmDcE('day', { d: i }), v.day === i);
    /* form-control: the window's readable select colours (promo.js chrome) at their own width */
    var sel = ' class="form-control input-sm" style="display:inline-block;width:auto;height:28px;padding:2px 6px;"';
    html += '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;"><select data-lm-filter="day"' + sel + ' aria-label="' + _lmDcE('filterDay') + '">' + days + '</select>' +
        '<select data-lm-filter="show"' + sel + ' aria-label="' + _lmDcE('filterShow') + '">' + opt('all', _lmDcE('showAll'), v.show === 'all') + opt('earned', _lmDcE('showEarned'), v.show === 'earned') +
        opt('locked', _lmDcE('showLocked'), v.show === 'locked') + '</select></div>';
    var shown = function (on: boolean) { return v.show === 'all' || (v.show === 'earned') === on; };
    if (!v.day) {
        var rows = '';
        for (var d = 1; d <= 31; d++) {
            var marks = '';
            for (var sl = 1; sl <= 5; sl++) {
                var b = s.badges[d + '|' + sl], on = !!b;
                if (!shown(on)) continue;
                marks += '<span title="' + _lmG1e(lmT('modules.daily.trial', { n: sl }) + ' · ' + (b ? lmT('modules.daily.earnedTimes', { n: b.n }) : lmT('modules.daily.locked'))) + '" style="display:inline-flex;align-items:center;gap:2px;margin-right:6px;">' +
                    G.daily.badge(d, sl, on) + (b && b.n > 1 ? '<small>×' + b.n + '</small>' : '') + '</span>';
            }
            if (marks) rows += '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:3px 0;border-top:1px solid rgba(255,255,255,0.08);"><span style="width:56px;flex:0 0 auto;">' + _lmDcE('day', { d: d }) + '</span>' + marks + '</div>';
        }
        return html + (rows || _lmDcNote(_lmDcE('noneShown')));
    }
    if (desc) html += '<div style="margin-top:4px;"><b>' + _lmG1e(desc.title) + '</b></div>';
    var any = false;
    for (var k = 1; k <= 5; k++) {
        var bb = s.badges[v.day + '|' + k], got = !!bb, slot = k;
        if (!shown(got)) continue;
        any = true;
        var tr = desc ? desc.trials.filter(function (x) { return x.slot === slot; })[0] : undefined;
        var body = '<b>' + _lmG1e(tr ? tr.title : lmT('modules.daily.trial', { n: k })) + '</b> · ' + _lmDcPlus(tr ? tr.trophies : k) + ' · ' +
            (bb ? '<b>' + _lmDcE('earnedTimes', { n: bb.n }) + '</b>' : _lmDcE('locked'));
        if (bb) body += '<span style="display:block;font-size:11px;opacity:0.8;">' + _lmDcE('dates', { dates: bb.dates.join(', ') }) + (bb.n > bb.dates.length ? ' ' + _lmDcE('older', { n: bb.n - bb.dates.length }) : '') + '</span>';
        if (tr) body += '<span style="display:block;font-size:11px;opacity:0.75;">' + _lmG1e(tr.instructions) + '</span>';
        html += _lmDcRow(G.daily.badge(v.day, k, got), body, !got);
    }
    return html + (any ? '' : _lmDcNote(_lmDcE('noneShown')));
}
function _lmDcHistory(G: LmLiveGameApi) {
    var v = _lmDcView;
    if (!v.hist.length) return _lmDcNote(_lmDcE('historyEmpty'));
    var html = '';
    v.hist.forEach(function (a) {
        var t = new Date(a.at), dd = +a.date.slice(3) || 1;
        html += _lmDcRow(G.daily.badge(dd, a.slot, true), '<b>' + _lmG1e(a.year + '-' + a.date) + '</b> · ' + _lmDcE('day', { d: dd }) + ' · ' +
            _lmDcE('trial', { n: a.slot }) + ' · ' + _lmDcPlus(a.trophies) + (isNaN(t.getTime()) ? '' : '<span style="display:block;font-size:11px;opacity:0.7;">' + _lmG1e(t.toLocaleString()) + '</span>'));
    });
    if (v.next !== null && v.hist.length < _lmDcHistMax) html += '<button type="button" class="btn btn-default btn-xs" data-lm-more="1" style="margin-top:6px;">' + _lmDcE('more') + '</button>';
    return html;
}
function _lmDcLegacyHtml() {
    var l = _lmBdgLegacy(), html = _lmDcNote(_lmDcE('legacyNote'));
    if (!l.acct) return html + '<p>' + _lmDcE('legacyNoAccount') + '</p>';
    if (!l.earned.length) return html + '<p>' + _lmDcE('legacyNone') + '</p>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px;">';
    l.earned.forEach(function (d) {
        html += '<div class="lm-badge lm-badge-on" data-badge="' + d.id + '" style="display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.18);">' +
            '<span style="position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;font-size:16px;border-radius:var(--lm-radius,6px);box-sizing:border-box;border:2px solid ' + d.col + ';background:rgba(255,255,255,0.08);">' + d.icon +
            (d.tier ? '<span style="position:absolute;right:1px;bottom:0;font-size:8px;font-weight:700;color:' + d.col + ';text-shadow:0 0 2px #000;">' + d.tier + '</span>' : '') + '</span>' +
            '<span style="flex:1 1 auto;min-width:0;font-size:11px;line-height:1.3;"><b>' + _lmG1e(_lmBdgName(d)) + '</b><br><span style="opacity:0.75;">' + _lmG1e(_lmBdgNeed(d)) + '</span></span></div>';
    });
    return html + '</div>';
}
/* a result is shown only in the window that asked for it, for the scope it was read for */
function _lmDcCurrent(gen: number, G: LmLiveGameApi, scope: string) {
    return gen === _lmDcGen && !!document.getElementById('lm-daily-modal') && G.daily.scope() === scope;
}
function _lmDcPaint(gen: number) {
    var body = document.getElementById('lm-daily-body');
    if (!body) return;
    var el: HTMLElement = body, tab = _lmDcView.tab;
    if (tab === 'legacy') { el.innerHTML = _lmDcLegacyHtml(); return; }
    el.innerHTML = '<p role="status">' + _lmDcE('loading') + '</p>';
    var off = function () { if (gen === _lmDcGen) el.innerHTML = _lmDcNote(_lmG1e(lmT('modules.live.profileOff'))); };
    _lmDcGame().then(function (G): Promise<void> | undefined {
        var scope = G.daily.scope();
        if (tab === 'today') return Promise.all([G.daily.today(), G.daily.summary()]).then(function (r) {
            if (_lmDcCurrent(gen, G, scope) && r[0].scope === scope && r[1].scope === scope) el.innerHTML = _lmDcToday(G, r[0], r[1]);
        });
        if (tab === 'collection') {
            var day = _lmDcView.day;
            var desc = day ? G.daily.describe('01-' + (day < 10 ? '0' : '') + day).catch(function () { return null; }) : Promise.resolve(null);
            return Promise.all([G.daily.summary(), desc]).then(function (r) {
                if (_lmDcCurrent(gen, G, scope) && r[0].scope === scope) el.innerHTML = _lmDcCollection(G, r[0], r[1]);
            });
        }
        var v = _lmDcView;
        if (v.histScope === scope && v.hist.length) { el.innerHTML = _lmDcHistory(G); return undefined; }
        return G.daily.history(null, _lmDcHistPage).then(function (p) {
            if (!_lmDcCurrent(gen, G, scope) || p.scope !== scope) return;
            v.histScope = scope; v.hist = p.awards.slice(); v.next = p.next;
            el.innerHTML = _lmDcHistory(G);
        });
    }).catch(off);
}
/* History: the next page after the last shown (one request at a time) */
var _lmDcMoreBusy = false;
function _lmDcMore() {
    var v = _lmDcView, gen = _lmDcGen, before = v.next;
    if (_lmDcMoreBusy || before === null) return;
    var after: string = before;
    _lmDcMoreBusy = true;
    _lmDcGame().then(function (G): Promise<void> | undefined {
        var scope = G.daily.scope();
        if (scope !== v.histScope) return undefined;
        return G.daily.history(after, _lmDcHistPage).then(function (p) {
            if (!_lmDcCurrent(gen, G, scope) || p.scope !== scope || _lmDcView !== v || v.histScope !== scope || v.next !== after) return;
            v.hist = v.hist.concat(p.awards).slice(0, _lmDcHistMax);
            v.next = p.next;
            var body = document.getElementById('lm-daily-body');
            if (body && v.tab === 'history') body.innerHTML = _lmDcHistory(G);
        });
    }).catch(function () { /* the next click reads again */ }).then(function () { _lmDcMoreBusy = false; });
}
function _lmDcClose() {
    _lmDcGen++;
    var w = document.getElementById('lm-daily-modal');
    if (w && w.parentNode) w.parentNode.removeChild(w);
    var b = document.getElementById('lm-daily-challenges');
    if (b && typeof b.focus === 'function') { try { b.focus(); } catch (e) { } }
}
function _lmDailyOpen(tab?: string) {
    var v = _lmDcView;
    v.tab = tab && _lmDcTabs.indexOf(tab) >= 0 ? tab : 'today';
    var gen = ++_lmDcGen;
    if (!document.getElementById('lm-daily-modal')) {
        var m = document.createElement('div');
        m.className = 'modal fade in';
        m.id = 'lm-daily-modal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-labelledby', 'lm-daily-title');
        m.style.display = 'block';
        /* above the phone controls (LMmobile and multibox z-index 100000-100004), as practice.js does, so they are not drawn over the window */
        m.style.zIndex = '100005';
        /* the body has one height for every tab (at most 560 px, within the screen): promo.js centres the
         * window once, when it opens with 'Loading', so a taller tab drawn after it ran off the screen's foot */
        m.innerHTML = '<div class="modal-backdrop fade in" data-lm-close="1"></div>' +
            '<div class="modal-dialog" style="width:520px;max-width:calc(100vw - 20px);"><div class="modal-content">' +
            '<div class="modal-header"><button type="button" class="close" data-lm-close="1"' + _lmG1a('aria-label', 'modules.daily.close') + '><span aria-hidden="true">&#10005;</span></button>' +
            '<h4 class="modal-title" id="lm-daily-title"><i class="fa fa-trophy" aria-hidden="true"></i> ' + _lmG1s('modules.daily.title') + '</h4>' +
            '<div role="tablist" id="lm-daily-tabs" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;"></div></div>' +
            '<div class="modal-body" id="lm-daily-body" style="height:min(560px,calc(100vh - 170px));box-sizing:border-box;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y pinch-zoom;font-size:12px;"></div>' +
            '</div></div>';
        m.addEventListener('click', function (e) {
            /* a click in the window: its target is an element (closest is checked) */
            var t = e.target && (e.target as Element).closest ? e.target as Element : null;
            if (!t) return;
            if (t.closest('[data-lm-close]')) { e.preventDefault(); _lmDcClose(); return; }
            var tb = t.closest('[data-lm-tab]');
            if (tb) { e.preventDefault(); _lmDailyOpen(tb.getAttribute('data-lm-tab') || 'today'); return; }
            if (t.closest('[data-lm-more]')) { e.preventDefault(); _lmDcMore(); }
        });
        m.addEventListener('change', function (e) {
            /* one of the collection's two filters (a select of this window) */
            var s = e.target as HTMLSelectElement | null, f = s && s.getAttribute ? s.getAttribute('data-lm-filter') : null;
            if (!s || !f) return;
            if (f === 'day') _lmDcView.day = Math.max(0, Math.min(31, parseInt(s.value, 10) || 0));
            else _lmDcView.show = s.value === 'earned' || s.value === 'locked' ? s.value : 'all';
            _lmDailyOpen('collection');
        });
        m.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); _lmDcClose(); } });
        /* in the page body, not in the menu (#overlays): its unlock notice opens it during a game, when the
         * game has hidden the menu (a window there was opened but never seen) */
        document.body.appendChild(m);
        if (typeof window.lmPromoChrome === 'function') window.lmPromoChrome('#lm-daily-modal');
    }
    var tabs = document.getElementById('lm-daily-tabs');
    if (tabs) {
        tabs.innerHTML = _lmDcTabs.map(function (t) {
            var on = t === v.tab;
            /* the theme draws every .btn in its text colour: an unselected tab is a quiet outline in that colour
             * (btn-default was white on white) */
            return '<button type="button" role="tab" class="btn btn-xs' + (on ? ' btn-primary' : '') + '" aria-selected="' + on + '" data-lm-tab="' + t + '"' +
                (on ? '' : ' style="background:rgba(255,255,255,0.08);color:var(--lm-tc,#fff);border:1px solid rgba(255,255,255,0.2);"') + '>' +
                _lmDcE('tab' + t.charAt(0).toUpperCase() + t.slice(1)) + '</button>';
        }).join('');
        var sel = tabs.querySelector('[aria-selected="true"]') as HTMLElement | null;
        if (sel && typeof sel.focus === 'function') { try { sel.focus(); } catch (e) { } }
    }
    _lmDcPaint(gen);
}
window._lmDailyOpen = _lmDailyOpen;
/* an award committed on this page (live-game.js) and a language change: an open window reads the ledger again
 * (the entry is read again each time the profile stats open: nothing is read for it while playing) */
function _lmDailyRefresh() {
    if (!document.getElementById('lm-daily-modal')) return;
    if (_lmDcView.tab === 'history') { _lmDcView.hist = []; _lmDcView.next = null; _lmDcView.histScope = ''; }
    _lmDailyOpen(_lmDcView.tab);
}
window._lmDailyRefresh = _lmDailyRefresh;
/* A logout (master-oauth.js continuelogout, every logout and account-domain switch passes it): the Daily
 * Challenges entry and window leave the profile stats with the previous account's numbers, a pending
 * read is dropped (a new generation) and the history is forgotten. The next profile open makes them
 * again for the next account. The ids of the old Badges button, its window and the trophy line are
 * removed too (a page updated while they were shown). */
function _lmBadgesReset() {
    _lmDcGen++;
    _lmDcView = { tab: 'today', day: 0, show: 'all', hist: [], next: null, histScope: '' };
    ['lm-daily-challenges', 'lm-daily-modal', 'lm-badges', 'lm-badges-modal', 'lm-live-trophies-profile'].forEach(function (id) {
        var e = document.getElementById(id);
        if (e && e.parentNode) e.parentNode.removeChild(e);
    });
}
window._lmBadgesReset = _lmBadgesReset;
/* The profile's vanilla skin preview (.vanilla-skin-preview) showed the guest picture even when logged
 * in: nothing set it since the profile panel was rebuilt. It now shows the account's equipped skin: the
 * skin read at login (UserVanillaSkin), else the one the server confirmed (userSettings key 1), else the
 * last one equipped here; the guest picture when logged out or the skin's picture is unknown yet. */
window._lmCore_history_badges = true;
