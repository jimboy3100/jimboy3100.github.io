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
            var sl = Math.floor(+r.slot) >= 2 && Math.floor(+r.slot) <= 54 ? ' · P' + Math.floor(+r.slot) : '';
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
/* Daily Challenges in the profile stats (#user-stats, #223 B6; its look and pages: #223 owner request
 * 2026-12-12). One entry, a button with today's trials (five dots, of 5) and trophies (of 15) and this month,
 * this year and all time, replaced the Badges button and the trophy line. It opens the Daily Challenges
 * window, drawn in the theme's window colours (promo.js chrome, ui-kit.js variables: light and dark themes):
 * - Today: the four totals, today's challenge (its banner, date and reset, the five trials with their tier,
 *   reward, state and, while this page tracks today, the evaluators' counters, updated in place);
 * - Calendar: this month's days, each with its category's emblem and the trials completed on it;
 * - Collection: the 155 badges (31 categories of 5 tiers), filtered by day, state, tier and period, 20 a page;
 * - History: the awards, newest first, 20 a page;
 * - Legacy badges: read only.
 * Every badge, day and award opens the page of its challenge in the window: the category, its
 * introduction, the five trials and their rules, the trophies, when and how often each was earned, and a
 * link to the package's own challenge page (days/<date>/r<revision>/banner/index.html). The data is read
 * through challenges/core/live-game.js (LMLiveGame.profile / daily: read only, the current scope, on
 * request), loaded the first time with the same id and address as its spawn loader in feature-loaders.js;
 * without the loader or that file it says 'not available'. Every result is shown only while its window
 * generation and its scope are still the current ones. */
var _lmDcGen = 0;
interface LmDcView {
    tab: string; day: number; show: string; tier: number; period: string; page: number;
    hist: LmDailyAward[]; next: string | null; histScope: string; histPage: number;
    detail: { day: number; slot: number; from: string } | null;
    today: LmDailyToday | null; liveSig: string; shownEpoch: number; painting: number;
    /* #238 DC-R05: the shown challenge page is today's category (null: another day, historical): the scope, the
     * day, whether it showed live counters, their signature, the ledger epoch and the next UTC midnight it was read for */
    detailLive: { scope: string; day: number; on: boolean; sig: string; epoch: number; resetAt: number } | null;
}
function _lmDcFresh(): LmDcView {
    return { tab: 'today', day: 0, show: 'all', tier: 0, period: 'all', page: 0, hist: [], next: null, histScope: '', histPage: 0, detail: null, today: null, liveSig: '', shownEpoch: -1, painting: 0, detailLive: null };
}
var _lmDcView: LmDcView = _lmDcFresh();
var _lmDcTabs = ['today', 'month', 'collection', 'history', 'legacy'];
var _lmDcPageSize = 20, _lmDcHistMax = 500, _lmDcBadgeMax = 155;
/* the tiers' colours (1★ bronze to 5★ pink), as the badges' rings (live-game.js TIERS) */
var _lmDcTierCol = ['#cd7f32', '#c0c8d0', '#ffd700', '#4fc3f7', '#ff6f91'];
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
/* The window's and the entry's look, once per page. Colours come from the theme (--lm-tc text, --lm-tc2 quiet
 * text, --lm-mc accent, --lm-w-* surfaces mixed from the text colour), so a light theme reads as well as a dark
 * one; the tiers keep their metal colours. Short screens (a phone held sideways) get a lower banner. */
function _lmDcCss() {
    if (document.getElementById('lm-dc-css')) return;
    var st = document.createElement('style');
    st.id = 'lm-dc-css';
    var S = 'var(--lm-w-btn,rgba(127,127,127,.1))', SH = 'var(--lm-w-btn-h,rgba(127,127,127,.18))', SEP = 'var(--lm-w-sep,rgba(127,127,127,.2))',
        T = 'var(--lm-tc,#fff)', T2 = 'var(--lm-tc2,#8096a7)', A = 'var(--lm-mc,#01d9cc)', AT = 'var(--lm-w-acc,var(--lm-mc,#01d9cc))', R = 'var(--lm-radius,6px)';
    st.textContent =
        '#lm-daily-challenges{display:block;clear:both;width:100%;box-sizing:border-box;margin-top:8px;text-align:left;cursor:pointer;font:inherit;padding:8px 10px;border-radius:' + R + ';' + /* i18n-ok: CSS */
        'border:1px solid ' + SEP + ';border-left:3px solid ' + A + ';background:' + S + ';color:inherit;touch-action:manipulation}' + /* i18n-ok: CSS */
        '#lm-daily-challenges:hover{background:' + SH + '}' + /* i18n-ok: CSS */
        '#lm-daily-challenges .lm-dc-entry-h{display:flex;align-items:center;gap:6px;font-weight:700;font-size:12px}' +
        '#lm-daily-challenges .lm-dc-entry-h .fa{color:#ffd700}' +
        '#lm-daily-challenges .lm-dc-entry-go{margin-inline-start:auto;opacity:.6;font-size:14px;line-height:1}' +
        '#lm-daily-challenges-pips{display:flex;gap:4px;margin:6px 0 4px}' +
        '#lm-daily-challenges-text{display:block;white-space:pre-line;font-size:11px;line-height:1.45;color:' + T2 + '}' + /* i18n-ok: CSS */
        '.lm-dc-pip{display:inline-block;width:9px;height:9px;border-radius:50%;box-sizing:border-box;border:1.5px solid currentColor;opacity:.35}' +
        '.lm-dc-pip.on{opacity:1;border-color:var(--tier);background:var(--tier);box-shadow:0 0 0 1px rgba(0,0,0,.25)}' +
        '#lm-daily-modal .modal-dialog{width:700px;max-width:calc(100vw - 16px)}' +
        '#lm-daily-modal .modal-header{padding-bottom:0}' +
        '#lm-daily-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:2px;margin:8px -44px 0}' +
        '.lm-dc-tab{appearance:none;-webkit-appearance:none;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;color:' + T2 + ';font:inherit;font-size:12px;font-weight:700;padding:6px 10px 7px;cursor:pointer;text-transform:none;letter-spacing:0}' +
        '.lm-dc-tab:hover{color:' + T + '}' +
        '.lm-dc-tab[aria-selected="true"]{color:' + AT + ';border-bottom-color:' + A + '}' +
        '#lm-daily-body{height:min(600px,calc(100vh - 150px));box-sizing:border-box;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y pinch-zoom;font-size:12px;line-height:1.4;color:' + T + ';text-align:left}' +
        '#lm-daily-body b{color:inherit}' +
        '.lm-dc-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:10px}' +
        '.lm-dc-stat{padding:8px 10px;border-radius:' + R + ';background:' + S + ';border:1px solid ' + SEP + ';min-width:0}' +
        '.lm-dc-stat-l,.lm-dc-eyebrow{font-size:10px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:' + T2 + '}' +
        '.lm-dc-stat-v{font-size:20px;font-weight:700;line-height:1.2;color:' + T + ';font-variant-numeric:tabular-nums;white-space:nowrap}' +
        '.lm-dc-stat-v small{font-size:12px;font-weight:600;color:' + T2 + '}' +
        '.lm-dc-stat-s{font-size:11px;color:' + T2 + ';display:flex;flex-wrap:wrap;align-items:center;gap:4px}' +
        '.lm-dc-pips{display:inline-flex;gap:3px;vertical-align:middle}' +
        '.lm-dc-hero{border-radius:' + R + ';overflow:hidden;margin-bottom:8px;background:' + S + ';border:1px solid ' + SEP + '}' +
        '.lm-dc-hero img{display:block;width:100%;height:auto;aspect-ratio:3/1;object-fit:cover;background:#05101d}' +
        '.lm-dc-hero-c{padding:8px 12px 9px;color:' + T + ';min-width:0}' +
        '.lm-dc-h{font-size:19px;font-weight:700;line-height:1.2;margin-top:2px}' +
        '.lm-dc-sum{margin:0 2px 8px;font-size:12.5px;line-height:1.5;color:' + T + ';overflow-wrap:anywhere}' +
        '.lm-dc-meta{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;font-size:11px;color:' + T2 + ';margin:0 0 6px}' +
        '.lm-dc-meta b{color:' + T + '}' +
        '.lm-dc-note{margin:6px 0 8px;padding:7px 10px;border-radius:' + R + ';background:' + S + ';border-left:3px solid ' + A + '}' +
        '.lm-dc-note.lm-dc-warn{border-left-color:#f0ad4e}' +
        '.lm-dc-note.lm-dc-live{border-left-color:#5cb85c}' +
        '.lm-dc-trial{display:flex;gap:12px;align-items:flex-start;padding:10px;margin-top:6px;border-radius:' + R + ';background:' + S + ';border:1px solid ' + SEP + ';box-shadow:inset 3px 0 0 var(--tier)}' +
        '.lm-dc-trial.lm-dc-is-next{border-color:' + A + '}' +
        '.lm-dc-trial.lm-dc-is-sel{border-color:' + A + ';background:' + SH + '}' +
        '.lm-dc-trial.lm-dc-is-dim .lm-dc-trial-b{opacity:.78}' +
        '.lm-dc-trial-b{flex:1 1 auto;min-width:0}' +
        '.lm-dc-trial-h{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}' +
        '.lm-dc-trial-t{font-weight:700;font-size:13px}' +
        '.lm-dc-stars{color:var(--tier);letter-spacing:1px;font-size:11px;text-shadow:0 0 1px rgba(0,0,0,.6)}' +
        '.lm-dc-chip{display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;background:' + SH + ';color:' + T + ';white-space:nowrap}' +
        '.lm-dc-chip.lm-dc-done{background:rgba(92,184,92,.16);box-shadow:inset 0 0 0 1px rgba(92,184,92,.6);color:' + T + '}' +
        '.lm-dc-chip.lm-dc-next{background:none;box-shadow:inset 0 0 0 1px ' + A + ';color:' + AT + '}' +
        '.lm-dc-chip.lm-dc-warn{background:#f0ad4e;color:#000}' +
        '.lm-dc-plus{font-size:11px;font-weight:700;color:' + AT + ';white-space:nowrap}' +
        '.lm-dc-ins{font-size:11.5px;color:' + T2 + ';margin-top:3px}' +
        '.lm-dc-ctr{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}' +
        '.lm-dc-ctr:empty{display:none}' +
        '.lm-dc-ctr span{font-size:11px;padding:2px 7px;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-field,rgba(0,0,0,.22));font-variant-numeric:tabular-nums}' +
        '.lm-dc-small{font-size:11px;color:' + T2 + ';margin-top:4px}' +
        '.lm-dc-link{appearance:none;-webkit-appearance:none;background:none!important;border:0!important;padding:0!important;margin:0;color:' + AT + '!important;font:inherit;font-size:11px;font-weight:700;cursor:pointer;text-decoration:none}' +
        '.lm-dc-link:hover{text-decoration:underline}' +
        '.lm-dc-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;margin-bottom:8px}' +
        '.lm-dc-head .lm-dc-h{font-size:16px}' +
        '.lm-dc-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}' +
        '.lm-dc-bar select{display:inline-block;width:auto;height:28px;padding:2px 6px;font-size:12px}' +
        '.lm-dc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px}' +
        '.lm-dc-tile,.lm-dc-row,.lm-dc-day{appearance:none;-webkit-appearance:none;color:inherit!important;font:inherit;cursor:pointer;min-width:0;border-radius:' + R + '!important;background:' + S + '!important;border:1px solid ' + SEP + '!important}' +
        '.lm-dc-tile:hover,.lm-dc-row:hover,.lm-dc-day:hover{background:' + SH + '!important}' +
        '.lm-dc-tile{display:flex;flex-direction:column;align-items:center;text-align:center;gap:5px;padding:12px 6px 9px!important}' +
        '.lm-dc-tile-t{font-size:11.5px;font-weight:700;line-height:1.25;height:2.5em;overflow:hidden;width:100%}' +
        '.lm-dc-tile-s{font-size:10.5px;color:' + T2 + ';line-height:1.3}' +
        '.lm-dc-tile.lm-dc-locked .lm-dc-tile-t{color:' + T2 + '}' +
        '.lm-dc-tile .lm-dc-got{font-size:10.5px;font-weight:700;color:' + AT + '}' +
        '.lm-dc-pager{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:10px;font-size:11px;color:' + T2 + '}' +
        '.lm-dc-btn{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:30px;height:28px;padding:0 10px;border-radius:' + R + ';border:1px solid ' + SEP + ';background:' + S + ';color:' + T + ';font:inherit;font-size:12px;font-weight:700;line-height:1;cursor:pointer}' +
        '.lm-dc-btn:hover{background:' + SH + ';border-color:' + A + '}' +
        '.lm-dc-btn:focus-visible{outline:2px solid ' + A + ';outline-offset:1px}' +
        '.lm-dc-btn[disabled]{opacity:.35;cursor:default;border-color:' + SEP + ';background:' + S + '}' +
        '.lm-dc-pager .lm-dc-btn{font-size:16px}' +
        '.lm-dc-rows{display:flex;flex-direction:column;gap:5px}' +
        '.lm-dc-row{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:7px 10px!important}' +
        '.lm-dc-row-b{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}' +
        '.lm-dc-row-t{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.lm-dc-row-s{font-size:11px;color:' + T2 + '}' +
        '.lm-dc-row-r{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:1px}' +
        '.lm-dc-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}' +
        '.lm-dc-wd{font-size:10px;font-weight:700;text-transform:uppercase;text-align:center;color:' + T2 + ';padding:2px 0}' +
        '.lm-dc-day{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 2px 6px!important}' +
        '.lm-dc-day-n{position:absolute;top:3px;left:6px;font-size:10px;font-weight:700;color:' + T2 + '}' +
        '.lm-dc-day.lm-dc-is-today{box-shadow:inset 0 0 0 2px ' + A + '}' +
        '.lm-dc-day.lm-dc-is-today .lm-dc-day-n{color:' + AT + '}' +
        '.lm-dc-day.lm-dc-is-future{opacity:.55}' +
        '.lm-dc-day .lm-dc-pip{width:6px;height:6px;border-width:1px}' +
        '.lm-dc-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:11px;color:' + T2 + '}' +
        '.lm-dc-back{margin-bottom:8px}' +
        '.lm-dc-dates{font-size:11px;color:' + T2 + ';margin-top:4px;word-break:break-word}' +
        '.lm-dc-legacy{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px}' +
        '.lm-dc-legacy>div{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:' + R + ';background:' + S + ';border:1px solid ' + SEP + '}' +
        '@media (max-width:560px),(max-height:500px){.lm-dc-hero{display:flex;align-items:center}.lm-dc-hero img{width:min(240px,45%);flex:0 0 auto}.lm-dc-h{font-size:16px}.lm-dc-stat{padding:6px 8px}.lm-dc-stat-v{font-size:16px}' +
        '#lm-daily-body{height:calc(100vh - 118px)}#lm-daily-modal .modal-header{padding-top:6px}#lm-daily-tabs{margin-top:2px}.lm-dc-tab{padding:5px 8px 6px}}' +
        '@media (prefers-reduced-motion:reduce){#lm-daily-modal *{transition:none!important;animation:none!important}}';
    var host = document.head || document.documentElement || document.body;
    if (host) host.appendChild(st);
}
/* the entry: the Daily Challenges button of the profile stats (made once; every open reads its lines) */
function _lmLiveTrophiesProfile() {
    var host = document.getElementById('user-stats');
    if (!host) return;
    _lmDcCss();
    var btn = document.getElementById('lm-daily-challenges'), txt = document.getElementById('lm-daily-challenges-text');
    if (!btn || !txt) {
        if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
        var b = document.createElement('button');
        b.type = 'button';
        b.id = 'lm-daily-challenges';
        var head = document.createElement('span');
        head.className = 'lm-dc-entry-h';
        head.innerHTML = '<i class="fa fa-trophy" aria-hidden="true"></i> ' + _lmG1s('modules.daily.title') + '<span class="lm-dc-entry-go" aria-hidden="true">&#8250;</span>';
        var pips = document.createElement('span');
        pips.id = 'lm-daily-challenges-pips';
        pips.setAttribute('aria-hidden', 'true');
        var t = document.createElement('span');
        t.id = 'lm-daily-challenges-text';
        t.setAttribute('role', 'status');
        b.appendChild(head);
        b.appendChild(pips);
        b.appendChild(t);
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); _lmDailyOpen('today'); });
        host.appendChild(b);
        txt = t;
    }
    var box: HTMLElement = txt;
    _lmDcGame().then(function (G) {
        return G.profile(box).then(function () {
            /* today's five dots: the same summary the lines were read from (cached, no second read) */
            var scope = G.daily.scope();
            return G.daily.summary().then(function (s) {
                var p = document.getElementById('lm-daily-challenges-pips');
                if (p && s.scope === scope && G.daily.scope() === scope) p.innerHTML = _lmDcPips(s.todaySlots);
            });
        });
    }).catch(function () { if (box.textContent === '') box.textContent = lmT('modules.live.profileOff'); });
}
window._lmLiveTrophiesProfile = _lmLiveTrophiesProfile;
/* the time until the next UTC midnight: "5 h 12 min" */
function _lmDcLeft(ms: number) {
    var m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
    return (h ? h + ' h ' : '') + (m % 60) + ' min';
}
function _lmDcNote(html: string, kind?: string) { return '<div role="note" class="lm-dc-note' + (kind ? ' lm-dc-' + kind : '') + '">' + html + '</div>'; }
/* a count of a history longer than the pages read is a lower bound: '12+' */
function _lmDcN(n: number, capped: boolean): number | string { return capped ? n + '+' : n; }
function _lmDcPlus(n: number) { return _lmDcE(n === 1 ? 'plusOne' : 'plus', { n: n }); }
function _lmDcTier(slot: number) { return _lmDcTierCol[Math.max(1, Math.min(5, slot)) - 1] as string; }
function _lmDcStars(slot: number) { var s = Math.max(1, Math.min(5, slot)), o = ''; for (var i = 0; i < s; i++) o += '★'; return '<span class="lm-dc-stars" aria-label="' + _lmDcE('tierN', { n: s }) + '">' + o + '</span>'; }
/* five dots, one per trial (its tier's colour when done) */
function _lmDcPips(slots: readonly number[]) {
    var o = '';
    for (var s = 1; s <= 5; s++) o += '<span class="lm-dc-pip' + (slots.indexOf(s) >= 0 ? ' on' : '') + '" style="--tier:' + _lmDcTier(s) + ';"></span>';
    /* an accessible name in whole numbers: the dots alone say nothing to a screen reader (#205) */
    return '<span class="lm-dc-pips" role="img" aria-label="' + _lmDcE('statSubToday', { n: slots.length }) + '">' + o + '</span>';
}
function _lmDcCat(day: number) { return '01-' + (day < 10 ? '0' : '') + day; }
function _lmDcLang() { var l = document.documentElement && document.documentElement.lang; return l || undefined; }
/* the four totals: today, this month, this year and all time */
function _lmDcStats(s: LmDailySummary) {
    var tile = function (label: string, value: string, sub: string) {
        return '<div class="lm-dc-stat"><div class="lm-dc-stat-l">' + label + '</div><div class="lm-dc-stat-v">' + value + '</div><div class="lm-dc-stat-s">' + sub + '</div></div>';
    };
    var earned = Object.keys(s.badges).length, plus = s.capped ? '+' : '';
    return '<div class="lm-dc-stats">' +
        tile(_lmDcE('statToday'), s.today.trophies + '<small> / ' + s.dayMax + '</small>', _lmDcPips(s.todaySlots) + ' ' + _lmDcE('statSubToday', { n: s.todaySlots.length })) +
        tile(_lmDcE('statMonth'), String(s.month.trophies), _lmDcE('statSub', { n: s.month.awards })) +
        tile(_lmG1e(s.year), String(s.yearTotals.trophies), _lmDcE('statSub', { n: s.yearTotals.awards })) +
        tile(_lmDcE('statAll'), s.all.trophies + plus, _lmDcE('statSubAll', { n: _lmDcN(earned, s.capped), max: _lmDcBadgeMax })) + '</div>';
}
/* why today does not count here (the reasons live-game.js names) */
var _lmDcReasons = ['source', 'server', 'mode', 'practice', 'replay', 'assisted', 'unsupported', 'otherTab', 'storage'];
/* the tracked day's states that stop it counting (the SDK's attachment states): no trial is 'next' then */
var _lmDcHeld = ['faulted', 'conflict', 'otherTab', 'storage', 'corrupt', 'unavailable', 'incompatible'];
/* what holds a tracked day, in the player's words ('' while it counts) */
function _lmDcStateText(state: string) {
    if (state === 'saveFailed') return lmT('modules.live.saveFailed');
    if (state === 'conflict' || state === 'otherTab') return lmT('modules.live.not.otherTab');
    if (state === 'storage' || state === 'corrupt') return lmT('modules.live.not.storage');
    if (state === 'unavailable' || state === 'incompatible') return lmT('modules.live.not.unsupported');
    /* loadFailed (live-game.js): the challenge scripts did not load; the next spawn after the backoff loads them again */
    if (state === 'faulted' || state === 'loadFailed') return lmT('modules.daily.faulted');
    return '';
}
/* each trial of today: its state (a committed award, a completion not committed yet, off, held, next,
 * pending), its chip and its counters (the rows as DailyTrophiesBrowser.objectiveText writes them: a time in
 * its unit, never a percentage) */
interface LmDcTrialModel { slot: number; kind: string; chip: string; counters: string; cls: string }
function _lmDcTodayModel(d: LmDailyToday): LmDcTrialModel[] {
    /* #251 DC-251-R01: no day runs (live-game.js today(): no live view) while the SDK's state, a failed load (loadFailed)
     * or an unsupported day holds today: no trial is offered as next either; a gameplay notice (mode, source...) or no
     * reason keeps the normal pre-play next */
    var dayHeld = d.live ? _lmDcHeld.indexOf(d.state) >= 0 : _lmDcHeld.indexOf(d.reason) >= 0 || d.reason === 'loadFailed' || d.reason === 'unsupported', next = 0;
    return (d.day ? d.day.trials : []).map(function (tr) {
        var on = d.awarded.indexOf(tr.slot) !== -1, lv = d.live ? d.live.filter(function (x) { return x.slot === tr.slot; })[0] : undefined;
        /* a stopped API 3 day names its state on every unfinished slot (live-game.js view) */
        var lvOff = lv && lv.disabled !== 'saveFailed' ? lv.disabled : '';
        var saving = !on && !!lv && lv.completed, held = !on && !saving && (dayHeld || _lmDcHeld.indexOf(lvOff) >= 0 || lvOff === 'detached' || lvOff === 'unpublished');
        var off = !on && !saving && !held && !!lvOff;
        var kind = on ? 'done' : saving ? 'saving' : held ? 'held' : off ? 'off' : '';
        if (!kind) { if (!next) { next = tr.slot; kind = 'next'; } else kind = 'pending'; }
        var chip = kind === 'done' ? '<span class="lm-dc-chip lm-dc-done">&#10003; ' + _lmDcE('completed') + '</span>' :
            kind === 'saving' ? '<span class="lm-dc-chip lm-dc-warn">' + _lmDcE('saving') + '</span>' :
            kind === 'off' ? '<span class="lm-dc-chip">' + _lmG1e(lmT('modules.live.slotOff')) + '</span>' :
            kind === 'held' ? '<span class="lm-dc-chip lm-dc-warn">' + _lmDcE('held') + '</span>' :
            kind === 'next' ? '<span class="lm-dc-chip lm-dc-next">' + _lmDcE('next') + '</span>' : '<span class="lm-dc-chip">' + _lmDcE('pending') + '</span>';
        var counters = (kind === 'next' || kind === 'pending' || kind === 'held') && lv && lv.progress.length && typeof DailyTrophiesBrowser !== 'undefined' ? lv.progress.map(function (p) {
            return '<span>' + _lmG1e(DailyTrophiesBrowser.objectiveText(p)) + '</span>';
        }).join('') : '';
        return { slot: tr.slot, kind: kind, chip: chip, counters: counters, cls: 'lm-dc-trial' + (kind === 'next' ? ' lm-dc-is-next' : kind === 'done' ? '' : ' lm-dc-is-dim') };
    });
}
/* the signature of today's live view: a change repaints its parts */
function _lmDcLiveSig(state: string, slots: readonly LmDailySlotView[] | null) {
    return slots ? state + '|' + slots.map(function (s) { return s.slot + (s.completed ? '+' : '-') + s.disabled + ':' + s.progress.map(function (p) { return p.current + '/' + p.target + (p.done ? '!' : ''); }).join(','); }).join(';') : '';
}
/* the category's player-facing introduction below its title (#234), escaped plain text; none without one */
function _lmDcSummary(desc: LmDailyDescription | null | undefined) {
    return desc && typeof desc.summary === 'string' && desc.summary ? '<p class="lm-dc-sum">' + _lmG1e(desc.summary) + '</p>' : '';
}
function _lmDcToday(G: LmLiveGameApi, d: LmDailyToday, s: LmDailySummary) {
    var dd = +d.date.slice(3) || 1, done = d.awarded, html = '';
    var got = done.reduce(function (n, x) { return n + x; }, 0);
    var title = d.day ? _lmG1e(d.day.title) : _lmDcE('noDay');
    html += '<div class="lm-dc-hero' + (d.day && d.day.banner ? '' : ' lm-dc-noimg') + '">' +
        (d.day && d.day.banner ? '<img src="' + _lmG1e(d.day.banner) + '" alt="' + _lmG1e(d.day.title) + '" loading="lazy" decoding="async">' : '') +
        '<div class="lm-dc-hero-c"><div class="lm-dc-eyebrow">' + _lmDcE('statToday') + ' · ' + _lmDcE('dateUtc', { date: d.year + '-' + d.date }) + '</div><div class="lm-dc-h">' + title + '</div></div></div>';
    html += _lmDcSummary(d.day);
    html += '<div class="lm-dc-meta"><b>' + _lmDcE('entryToday', { done: done.length, trophies: got, max: s.dayMax }) + '</b><span id="lm-dc-reset">' + _lmDcE('resetIn', { time: _lmDcLeft(d.resetAt - Date.now()) }) + '</span>' +
        (d.day ? '<button type="button" class="lm-dc-link" data-lm-detail="' + dd + '|0">' + _lmDcE('details') + ' &#8250;</button>' : '') + '</div>';
    if (!d.day) return html + _lmDcNote(_lmDcE('unavailable'));
    if (d.live) {
        var st = _lmDcStateText(d.state);
        html += st ? _lmDcNote(_lmG1e(st), 'warn') : d.state === 'tracking' ? _lmDcNote(_lmDcE('liveNow'), 'live') : '';
        /* #238 DC-V01: the running life began before tracking did (never a confirmed spawn): say when whole-life trials start */
        if (!st && d.state === 'tracking' && d.joined) html += _lmDcNote(_lmDcE('joinedLife'));
    } else {
        var why = d.reason && _lmDcReasons.indexOf(d.reason) >= 0 ? d.reason : '';
        /* #251 DC-P03: else the state of a tracked day that runs nothing (its package or ledger failed) */
        // i18n-ok: only the reasons of _lmDcReasons, each a modules.live.not.* key of the packs
        var whyText = why ? lmT('modules.live.not.' + why) : d.reason !== 'saveFailed' ? _lmDcStateText(d.reason) : '';
        if (whyText) html += _lmDcNote(_lmG1e(whyText), 'warn');
        else if (done.length < 5) html += _lmDcNote(_lmDcE('playToSee'));
    }
    var model = _lmDcTodayModel(d);
    d.day.trials.forEach(function (tr, i) {
        var m = model[i] as LmDcTrialModel;
        html += '<div class="' + m.cls + '" data-lm-slot="' + tr.slot + '" style="--tier:' + _lmDcTier(tr.slot) + ';">' + G.daily.badge(dd, tr.slot, m.kind === 'done', 44) +
            '<div class="lm-dc-trial-b"><div class="lm-dc-trial-h"><span class="lm-dc-trial-t"><b>' + _lmG1e(tr.title) + '</b></span>' + _lmDcStars(tr.slot) +
            '<span class="lm-dc-plus">' + _lmDcPlus(tr.trophies) + '</span><span data-lm-state="' + tr.slot + '">' + m.chip + '</span></div>' +
            '<div class="lm-dc-ins">' + _lmG1e(tr.instructions) + '</div><div class="lm-dc-ctr" data-lm-live="' + tr.slot + '">' + m.counters + '</div>' +
            '<div class="lm-dc-small"><button type="button" class="lm-dc-link" data-lm-detail="' + dd + '|' + tr.slot + '">' + _lmDcE('details') + ' &#8250;</button></div></div></div>';
    });
    return html;
}
/* the open Today view's live parts, changed in place (no ledger read; scroll and focus stay) */
function _lmDcPatchToday(d: LmDailyToday) {
    var body = document.getElementById('lm-daily-body');
    if (!body || typeof body.querySelector !== 'function') return;
    var el: HTMLElement = body;
    _lmDcTodayModel(d).forEach(function (m) {
        var row = el.querySelector('[data-lm-slot="' + m.slot + '"]'), chip = el.querySelector('[data-lm-state="' + m.slot + '"]'), ctr = el.querySelector('[data-lm-live="' + m.slot + '"]');
        if (row && row.className !== m.cls) row.className = m.cls;
        if (chip && chip.innerHTML !== m.chip) chip.innerHTML = m.chip;
        if (ctr && ctr.innerHTML !== m.counters) ctr.innerHTML = m.counters;
    });
}
/* The month calendar: the days of this UTC month (29-31 only when the month has them), Monday first, each
 * with its category's emblem and the trials completed on it this month; today marked, later days quiet. */
function _lmDcMonth(G: LmLiveGameApi, s: LmDailySummary) {
    var y = s.year, mo = +s.date.slice(0, 2) || 1, today = +s.date.slice(3) || 1, lang = _lmDcLang();
    var days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7;
    var name = '';
    try { name = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch (e) { name = y + '-' + s.date.slice(0, 2); }
    var full = 0, any = 0, html = '<div class="lm-dc-head"><span class="lm-dc-h">' + _lmG1e(name) + '</span><span class="lm-dc-row-s">' + s.month.trophies + ' ' + _lmDcE('statSub', { n: s.month.awards }) + '</span></div><div class="lm-dc-cal">';
    for (var w = 0; w < 7; w++) {
        var wd = '';
        try { wd = new Date(Date.UTC(2024, 0, 1 + w)).toLocaleDateString(lang, { weekday: 'short', timeZone: 'UTC' }); } catch (e) { wd = ''; }
        html += '<div class="lm-dc-wd" aria-hidden="true">' + _lmG1e(wd) + '</div>';
    }
    for (var i = 0; i < lead; i++) html += '<span aria-hidden="true"></span>';
    for (var d = 1; d <= days; d++) {
        var slots = s.monthDays[(d < 10 ? '0' : '') + d] || [], top = slots.length ? Math.max.apply(null, slots as number[]) : 5;
        if (slots.length === 5) full++;
        if (slots.length) any++;
        var cls = 'lm-dc-day' + (d === today ? ' lm-dc-is-today' : '') + (d > today ? ' lm-dc-is-future' : '');
        html += '<button type="button" class="' + cls + '" data-lm-detail="' + d + '|0" title="' + _lmDcE('calDay', { d: d, n: slots.length }) + '"' + (d === today ? ' aria-current="date"' : '') + '>' +
            '<span class="lm-dc-day-n">' + d + '</span>' + G.daily.badge(d, top, slots.length > 0, 30, false) + _lmDcPips(slots) + '</button>';
    }
    html += '</div><div class="lm-dc-legend"><span>' + _lmDcPips([1, 2, 3]) + ' ' + _lmDcE('calLegend') + '</span><span>' + _lmDcE('calSummary', { days: any, full: full }) + '</span></div>';
    return html;
}
/* the badges the collection's filters keep: (day, tier) in calendar order, earned in the chosen period */
function _lmDcCount(b: LmDailyBadgeStat | undefined, period: string) { return !b ? 0 : period === 'year' ? b.year : period === 'month' ? b.month : b.n; }
function _lmDcFiltered(s: LmDailySummary) {
    var v = _lmDcView, out: { d: number, sl: number, n: number }[] = [];
    for (var d = 1; d <= 31; d++) {
        if (v.day && v.day !== d) continue;
        for (var sl = 1; sl <= 5; sl++) {
            if (v.tier && v.tier !== sl) continue;
            var n = _lmDcCount(s.badges[d + '|' + sl], v.period);
            if (v.show === 'earned' && !n) continue;
            if (v.show === 'locked' && n) continue;
            out.push({ d: d, sl: sl, n: n });
        }
    }
    return out;
}
/* known trial titles (the categories' descriptions read for the shown page): 'D|slot' -> title */
var _lmDcTitles: Record<string, string> = {};
function _lmDcTitle(d: number, sl: number) { var t = _lmDcTitles[d + '|' + sl]; return t ? _lmG1e(t) : _lmDcE('trial', { n: sl }); }
function _lmDcCollection(G: LmLiveGameApi, s: LmDailySummary) {
    var v = _lmDcView, html = '';
    var earned = 0;
    for (var k in s.badges) if (_lmDcCount(s.badges[k], v.period) > 0) earned++;
    var opt = function (val: string, label: string, sel: boolean) { return '<option value="' + val + '"' + (sel ? ' selected' : '') + '>' + label + '</option>'; };
    var days = opt('0', _lmDcE('allDays'), v.day === 0);
    for (var i = 1; i <= 31; i++) days += opt(String(i), _lmDcE('day', { d: i }), v.day === i);
    var tiers = opt('0', _lmDcE('allTiers'), v.tier === 0);
    for (var t = 1; t <= 5; t++) tiers += opt(String(t), _lmDcE('tierN', { n: t }), v.tier === t);
    /* form-control: the window's readable select colours (promo.js chrome) */
    var sel = ' class="form-control input-sm"';
    html += '<div class="lm-dc-head"><span class="lm-dc-h">' + _lmDcE('earnedOf', { n: _lmDcN(earned, s.capped), max: _lmDcBadgeMax }) + '</span><span class="lm-dc-row-s">' + _lmDcE('awardsAll', { n: _lmDcN(s.all.awards, s.capped) }) + '</span></div>';
    html += '<div class="lm-dc-bar"><select data-lm-filter="day"' + sel + ' aria-label="' + _lmDcE('filterDay') + '">' + days + '</select>' +
        '<select data-lm-filter="show"' + sel + ' aria-label="' + _lmDcE('filterShow') + '">' + opt('all', _lmDcE('showAll'), v.show === 'all') + opt('earned', _lmDcE('showEarned'), v.show === 'earned') +
        opt('locked', _lmDcE('showLocked'), v.show === 'locked') + '</select>' +
        '<select data-lm-filter="tier"' + sel + ' aria-label="' + _lmDcE('filterTier') + '">' + tiers + '</select>' +
        '<select data-lm-filter="period"' + sel + ' aria-label="' + _lmDcE('filterPeriod') + '">' + opt('all', _lmDcE('statAll'), v.period === 'all') + opt('year', _lmDcE('statYear'), v.period === 'year') +
        opt('month', _lmDcE('statMonth'), v.period === 'month') + '</select></div>';
    /* a history longer than the pages read: the counts are lower bounds, a badge earned only before the oldest
     * award read shows as locked (#224 review, P3) */
    if (s.capped) html += _lmDcNote(_lmDcE('cappedNote', { n: s.readMax, date: s.oldest }), 'warn');
    var list = _lmDcFiltered(s);
    if (!list.length) return html + _lmDcNote(_lmDcE('noneShown'));
    var pages = Math.max(1, Math.ceil(list.length / _lmDcPageSize));
    v.page = Math.max(0, Math.min(pages - 1, v.page));
    var from = v.page * _lmDcPageSize, shown = list.slice(from, from + _lmDcPageSize);
    html += '<div class="lm-dc-grid">';
    shown.forEach(function (x) {
        var b = s.badges[x.d + '|' + x.sl];
        html += '<button type="button" class="lm-dc-tile' + (x.n ? '' : ' lm-dc-locked') + '" data-lm-detail="' + x.d + '|' + x.sl + '" style="--tier:' + _lmDcTier(x.sl) + ';">' + G.daily.badge(x.d, x.sl, x.n > 0, 48) +
            '<span class="lm-dc-tile-t" data-lm-title="' + x.d + '|' + x.sl + '">' + _lmDcTitle(x.d, x.sl) + '</span>' +
            '<span class="lm-dc-tile-s">' + _lmDcE('day', { d: x.d }) + ' · ' + _lmDcStars(x.sl) + '</span>' +
            (x.n ? '<span class="lm-dc-got">' + _lmDcE('earnedTimes', { n: _lmDcN(x.n, s.capped) }) + '</span>' + (b && b.dates[0] ? '<span class="lm-dc-tile-s">' + _lmG1e(b.dates[0]) + '</span>' : '') :
                '<span class="lm-dc-tile-s">' + _lmDcE('locked') + '</span>') + '</button>';
    });
    html += '</div>';
    return html + _lmDcPager('page', v.page > 0, v.page < pages - 1, _lmDcE('page', { n: v.page + 1, max: pages }) + ' · ' + _lmDcE('showing', { from: from + 1, to: from + shown.length, n: list.length }));
}
function _lmDcPager(kind: string, prev: boolean, next: boolean, label: string) {
    return '<div class="lm-dc-pager"><button type="button" class="lm-dc-btn" data-lm-' + kind + '="prev"' + (prev ? '' : ' disabled') + _lmG1a('aria-label', 'modules.daily.prevPage') + '>&#8249;</button><span>' + label +
        '</span><button type="button" class="lm-dc-btn" data-lm-' + kind + '="next"' + (next ? '' : ' disabled') + _lmG1a('aria-label', 'modules.daily.nextPage') + '>&#8250;</button></div>';
}
function _lmDcHistory(G: LmLiveGameApi) {
    var v = _lmDcView;
    if (!v.hist.length) return _lmDcNote(_lmDcE('historyEmpty'));
    var from = v.histPage * _lmDcPageSize, rows = v.hist.slice(from, from + _lmDcPageSize), html = '<div class="lm-dc-rows">';
    rows.forEach(function (a) {
        var t = new Date(a.at), dd = +a.date.slice(3) || 1;
        html += '<button type="button" class="lm-dc-row" data-lm-detail="' + dd + '|' + a.slot + '" style="--tier:' + _lmDcTier(a.slot) + ';">' + G.daily.badge(dd, a.slot, true, 34) +
            '<span class="lm-dc-row-b"><span class="lm-dc-row-t" data-lm-title="' + dd + '|' + a.slot + '">' + _lmDcTitle(dd, a.slot) + '</span>' +
            '<span class="lm-dc-row-s"><b>' + _lmG1e(a.year + '-' + a.date) + '</b> · ' + _lmDcE('day', { d: dd }) + ' · ' + _lmDcStars(a.slot) + '</span></span>' +
            '<span class="lm-dc-row-r"><span class="lm-dc-plus">' + _lmDcPlus(a.trophies) + '</span>' + (isNaN(t.getTime()) ? '' : '<span class="lm-dc-row-s">' + _lmG1e(t.toLocaleString(_lmDcLang())) + '</span>') + '</span></button>';
    });
    html += '</div>';
    var more = from + _lmDcPageSize < v.hist.length || (v.next !== null && v.hist.length < _lmDcHistMax);
    return html + _lmDcPager('hpage', v.histPage > 0, more, _lmDcE('pageN', { n: v.histPage + 1 }));
}
/* A challenge's page in the window: its category (the day of every month), banner and introduction, the five
 * trials with their rules, tier and trophies, and per trial whether, how often and when it was earned (all time,
 * this year, this month); slot marks the trial it was opened for. A badge earned under an older revision of the
 * rules says so (the award keeps its revision; the text shown is the current one). */
/* #238 DC-R05: today's tracked day while it is the given category in the current scope (read only, synchronous), else
 * null; and one slot's counters from it as Today writes them (none for a completed slot) */
function _lmDcDetailLive(G: LmLiveGameApi, day: number): LmDailyLive | null {
    var lv = G.daily.live();
    return lv && lv.scope === G.daily.scope() && +lv.date.slice(3) === day ? lv : null;
}
function _lmDcDetailCounters(lv: LmDailyLive | null, sl: number): string {
    var x = lv ? lv.slots.filter(function (s) { return s.slot === sl; })[0] : undefined;
    return x && !x.completed && x.progress.length && typeof DailyTrophiesBrowser !== 'undefined' ? x.progress.map(function (p) {
        return '<span>' + _lmG1e(DailyTrophiesBrowser.objectiveText(p)) + '</span>';
    }).join('') : '';
}
function _lmDcDetailHtml(G: LmLiveGameApi, day: number, slot: number, s: LmDailySummary, desc: LmDailyDescription | null, lv?: LmDailyLive | null) {
    var html = '<button type="button" class="lm-dc-btn lm-dc-back" data-lm-back="1">&#8249; ' + _lmDcE('back') + '</button>';
    var title = desc ? _lmG1e(desc.title) : _lmDcE('day', { d: day });
    html += '<div class="lm-dc-hero' + (desc && desc.banner ? '' : ' lm-dc-noimg') + '">' + (desc && desc.banner ? '<img src="' + _lmG1e(desc.banner) + '" alt="' + _lmG1e(desc.title) + '" loading="lazy" decoding="async">' : '') +
        '<div class="lm-dc-hero-c"><div class="lm-dc-eyebrow">' + _lmDcE('everyMonth', { d: day }) + '</div><div class="lm-dc-h">' + title + '</div></div></div>' + _lmDcSummary(desc);
    var got = 0, times = 0, older = false;
    for (var k = 1; k <= 5; k++) {
        var bk = s.badges[day + '|' + k];
        if (bk) { got++; times += bk.n; if (desc && desc.revision && bk.revisions.some(function (r) { return r !== desc.revision; })) older = true; }
    }
    html += '<div class="lm-dc-meta"><b>' + _lmDcE('trialsDone', { n: got }) + '</b><span>' + _lmDcE('earnedTimes', { n: _lmDcN(times, s.capped) }) + '</span>' +
        (desc && desc.page ? '<a class="lm-dc-link" href="' + _lmG1e(desc.page) + '" target="_blank" rel="noopener noreferrer">' + _lmDcE('openPage') + ' &#8599;</a>' : '') + '</div>';
    if (!desc) html += _lmDcNote(_lmDcE('notPublished'), 'warn');
    else if (desc.introduction) html += '<div class="lm-dc-ins" style="margin-bottom:6px;">' + _lmG1e(desc.introduction) + '</div>';
    if (older) html += _lmDcNote(_lmDcE('revNote'));
    if (s.capped) html += _lmDcNote(_lmDcE('cappedNote', { n: s.readMax, date: s.oldest }), 'warn');
    for (var sl = 1; sl <= 5; sl++) {
        var b = s.badges[day + '|' + sl], n = sl, tr = desc ? desc.trials.filter(function (x) { return x.slot === n; })[0] : undefined;
        html += '<div class="lm-dc-trial' + (sl === slot ? ' lm-dc-is-sel' : b ? '' : ' lm-dc-is-dim') + '"' + (sl === slot ? ' id="lm-dc-sel"' : '') + ' style="--tier:' + _lmDcTier(sl) + ';">' + G.daily.badge(day, sl, !!b, 48) +
            '<div class="lm-dc-trial-b"><div class="lm-dc-trial-h"><span class="lm-dc-trial-t"><b>' + _lmG1e(tr ? tr.title : lmT('modules.daily.trial', { n: sl })) + '</b></span>' + _lmDcStars(sl) +
            '<span class="lm-dc-plus">' + _lmDcPlus(tr ? tr.trophies : sl) + '</span>' +
            (b ? '<span class="lm-dc-chip lm-dc-done">' + _lmDcE('earnedTimes', { n: _lmDcN(b.n, s.capped) }) + '</span>' : '<span class="lm-dc-chip">' + _lmDcE('locked') + '</span>') + '</div>' +
            (tr ? '<div class="lm-dc-ins">' + _lmG1e(tr.instructions) + '</div>' : '') +
            /* #238 DC-R05: today's category only: the trial's live counters, changed in place by the same notice as Today */
            (lv ? '<div class="lm-dc-ctr" data-lm-live="' + sl + '">' + _lmDcDetailCounters(lv, sl) + '</div>' : '') +
            (b ? '<div class="lm-dc-dates">' + _lmDcE('firstLast', { first: b.first, last: b.dates[0] || b.first }) + ' · ' + _lmDcE('periodCounts', { y: b.year, m: b.month }) +
                (b.dates.length > 1 ? '<br>' + _lmDcE('dates', { dates: b.dates.join(', ') }) + (b.n > b.dates.length ? ' ' + _lmDcE('older', { n: b.n - b.dates.length }) : '') : '') + '</div>' : '') + '</div></div>';
    }
    return html;
}
function _lmDcLegacyHtml() {
    var l = _lmBdgLegacy(), html = _lmDcNote(_lmDcE('legacyNote'));
    if (!l.acct) return html + '<p>' + _lmDcE('legacyNoAccount') + '</p>';
    if (!l.earned.length) return html + '<p>' + _lmDcE('legacyNone') + '</p>';
    html += '<div class="lm-dc-legacy">';
    l.earned.forEach(function (d) {
        html += '<div class="lm-badge lm-badge-on" data-badge="' + d.id + '">' +
            '<span style="position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;font-size:16px;border-radius:50%;box-sizing:border-box;border:2px solid ' + d.col + ';background:rgba(127,127,127,0.12);">' + d.icon +
            (d.tier ? '<span style="position:absolute;right:-3px;bottom:-3px;font-size:8px;font-weight:700;padding:1px 2px;border-radius:4px;background:' + d.col + ';color:#000;">' + d.tier + '</span>' : '') + '</span>' +
            '<span style="flex:1 1 auto;min-width:0;font-size:11px;line-height:1.3;"><b>' + _lmG1e(_lmBdgName(d)) + '</b><br><span class="lm-dc-row-s">' + _lmG1e(_lmBdgNeed(d)) + '</span></span></div>';
    });
    return html + '</div>';
}
/* a result is shown only in the window that asked for it, for the scope it was read for */
function _lmDcCurrent(gen: number, G: LmLiveGameApi, scope: string) {
    return gen === _lmDcGen && !!document.getElementById('lm-daily-modal') && G.daily.scope() === scope;
}
/* the trial titles of the categories on the shown page, read when first needed (the descriptions are cached by
 * live-game.js), then written into the page's tiles or rows */
function _lmDcLoadTitles(G: LmLiveGameApi, gen: number, el: HTMLElement) {
    if (typeof el.querySelectorAll !== 'function') return;
    var need: number[] = [];
    Array.prototype.forEach.call(el.querySelectorAll('[data-lm-title]'), function (n: Element) {
        var k = n.getAttribute('data-lm-title') || '', d = +k.split('|')[0];
        if (d >= 1 && d <= 31 && !_lmDcTitles[k] && need.indexOf(d) < 0) need.push(d);
    });
    need.forEach(function (d) {
        G.daily.describe(_lmDcCat(d)).then(function (desc) {
            if (!desc) return;
            desc.trials.forEach(function (t) { _lmDcTitles[d + '|' + t.slot] = t.title; });
            if (gen !== _lmDcGen) return;
            Array.prototype.forEach.call(el.querySelectorAll('[data-lm-title^="' + d + '|"]'), function (n: Element) {
                var t = _lmDcTitles[n.getAttribute('data-lm-title') || ''];
                if (t) n.textContent = t;
            });
        }).catch(function () { /* the tile keeps 'Trial n' */ });
    });
}
function _lmDcPaint(gen: number, keep?: boolean) {
    var body = document.getElementById('lm-daily-body');
    if (!body) return;
    var el: HTMLElement = body, v = _lmDcView, tab = v.tab, det = v.detail, top = keep ? el.scrollTop || 0 : 0;
    _lmDcTick(tab === 'today' && !det);
    if (tab === 'legacy' && !det) { el.innerHTML = _lmDcLegacyHtml(); return; }
    if (!keep) el.innerHTML = '<p role="status">' + _lmDcE('loading') + '</p>';
    var show = function (html: string) { el.innerHTML = html; if (keep) el.scrollTop = top; else if (det && det.slot && typeof el.querySelector === 'function') { var x = el.querySelector('#lm-dc-sel'); if (x && x.scrollIntoView) x.scrollIntoView({ block: 'nearest' }); } };
    var off = function () { if (gen === _lmDcGen) el.innerHTML = _lmDcNote(_lmG1e(lmT('modules.live.profileOff'))); };
    v.painting++;
    _lmDcGame().then(function (G): Promise<void> | undefined {
        var scope = G.daily.scope();
        if (det) { var dd = det.day, ds = det.slot; return Promise.all([G.daily.summary(), G.daily.describe(_lmDcCat(dd)).catch(function () { return null; })]).then(function (r) {
            if (!_lmDcCurrent(gen, G, scope) || r[0].scope !== scope) return;
            /* #238 DC-R05: today's category shows its live counters on its page too (the Today owner's notice and 15 s
             * clock keep them current); any other day's page stays historical, with no clock */
            var cur = +r[0].date.slice(3) === dd, lv = cur ? _lmDcDetailLive(G, dd) : null, t = new Date();
            v.detailLive = cur ? { scope: scope, day: dd, on: !!lv, sig: lv ? _lmDcLiveSig(lv.state, lv.slots) : '', epoch: r[0].epoch,
                resetAt: Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1) } : null;
            show(_lmDcDetailHtml(G, dd, ds, r[0], r[1], lv));
            if (cur) _lmDcTick(true);
        }); }
        if (tab === 'today') return Promise.all([G.daily.today(), G.daily.summary()]).then(function (r) {
            if (!_lmDcCurrent(gen, G, scope) || r[0].scope !== scope || r[1].scope !== scope) return;
            v.today = r[0]; v.liveSig = _lmDcLiveSig(r[0].state, r[0].live); v.shownEpoch = r[1].epoch;
            show(_lmDcStats(r[1]) + _lmDcToday(G, r[0], r[1]));
        });
        if (tab === 'month') return G.daily.summary().then(function (s) {
            if (_lmDcCurrent(gen, G, scope) && s.scope === scope) show(_lmDcStats(s) + _lmDcMonth(G, s));
        });
        if (tab === 'collection') return G.daily.summary().then(function (s) {
            if (!_lmDcCurrent(gen, G, scope) || s.scope !== scope) return;
            show(_lmDcCollection(G, s));
            _lmDcLoadTitles(G, gen, el);
        });
        if (v.histScope === scope && v.hist.length) { show(_lmDcHistory(G)); _lmDcLoadTitles(G, gen, el); return undefined; }
        return G.daily.history(null, _lmDcPageSize).then(function (p) {
            if (!_lmDcCurrent(gen, G, scope) || p.scope !== scope) return;
            v.histScope = scope; v.hist = p.awards.slice(); v.next = p.next; v.histPage = 0;
            show(_lmDcHistory(G));
            _lmDcLoadTitles(G, gen, el);
        });
    }).catch(off).then(function () { v.painting = Math.max(0, v.painting - 1); });
}
/* History: the previous or the next page (the next one read after the last shown, one request at a time) */
var _lmDcMoreBusy = false;
function _lmDcHistGo(step: number) {
    var v = _lmDcView, gen = _lmDcGen, want = v.histPage + step;
    var body = document.getElementById('lm-daily-body');
    if (want < 0 || _lmDcMoreBusy) return;
    var draw = function (G: LmLiveGameApi) { if (body && v.tab === 'history' && !v.detail) { body.innerHTML = _lmDcHistory(G); body.scrollTop = 0; _lmDcLoadTitles(G, gen, body); } };
    if (want * _lmDcPageSize < v.hist.length) { v.histPage = want; void _lmDcGame().then(draw).catch(function () { }); return; }
    var before = v.next;
    if (before === null || v.hist.length >= _lmDcHistMax) return;
    var after: string = before;
    _lmDcMoreBusy = true;
    _lmDcGame().then(function (G): Promise<void> | undefined {
        var scope = G.daily.scope();
        if (scope !== v.histScope) return undefined;
        return G.daily.history(after, _lmDcPageSize).then(function (p) {
            if (!_lmDcCurrent(gen, G, scope) || p.scope !== scope || _lmDcView !== v || v.histScope !== scope || v.next !== after) return;
            v.hist = v.hist.concat(p.awards).slice(0, _lmDcHistMax);
            v.next = p.next;
            if (want * _lmDcPageSize < v.hist.length) v.histPage = want;
            draw(G);
        });
    }).catch(function () { /* the next click reads again */ }).then(function () { _lmDcMoreBusy = false; });
}
/* The open Today view, kept current without reading the ledger (#224 review P2). Its counters and state come
 * from LMLiveGame.daily.live() (synchronous): live-game.js calls _lmDailyProgress from its 500 ms tick when the
 * tracked day changed and the page is visible, and the parts that changed are written in place (scroll and focus
 * stay). Its own slow clock (every 15 s, only while the window shows Today on a visible page) moves the reset
 * countdown and notices a new UTC day or a day that is no longer tracked. A new UTC day, another account, an
 * award committed on this page or a start or stop of tracking reads the view again, keeping its scroll. */
var _lmDcTimer: ReturnType<typeof setInterval> | 0 = 0;
function _lmDcTick(on: boolean) {
    if (on && !_lmDcTimer && typeof setInterval === 'function') _lmDcTimer = setInterval(_lmDcTicked, 15000);
    else if (!on && _lmDcTimer) { clearInterval(_lmDcTimer); _lmDcTimer = 0; }
}
function _lmDailyProgress() {
    var v = _lmDcView;
    if (!_lmDcTimer || (v.detail ? !v.detailLive : v.tab !== 'today')) return;
    _lmDcTicked();
}
window._lmDailyProgress = _lmDailyProgress;
/* #238 DC-R05: the open page of today's category, kept current as Today is: its counters written in place; a new
 * UTC day, another account, an award committed here or a start or stop of tracking reads the page again (scroll kept) */
function _lmDcDetailTicked(v: LmDcView, G: LmLiveGameApi | undefined) {
    var dl = v.detailLive;
    if (!document.getElementById('lm-daily-modal') || !dl || !G || !v.detail || v.detail.day !== dl.day) { _lmDcTick(false); return; }
    if (document.hidden || v.painting) return;
    var lv = _lmDcDetailLive(G, dl.day);
    if (Date.now() >= dl.resetAt || G.daily.scope() !== dl.scope || G.daily.epoch() !== dl.epoch || !!lv !== dl.on) { _lmDcPaint(++_lmDcGen, true); return; }
    if (!lv) return;
    var sig = _lmDcLiveSig(lv.state, lv.slots), body = document.getElementById('lm-daily-body');
    if (sig === dl.sig || !body || typeof body.querySelector !== 'function') return;
    dl.sig = sig;
    for (var sl = 1; sl <= 5; sl++) {
        var ctr = body.querySelector('[data-lm-live="' + sl + '"]'), html = _lmDcDetailCounters(lv, sl);
        if (ctr && ctr.innerHTML !== html) ctr.innerHTML = html;
    }
}
function _lmDcTicked() {
    var v = _lmDcView, G = window.LMLiveGame, d = v.today;
    if (v.detail) { _lmDcDetailTicked(v, G); return; }
    if (!document.getElementById('lm-daily-modal') || v.tab !== 'today' || v.detail || !G) { _lmDcTick(false); return; }
    if (document.hidden || v.painting || !d) return;
    var now = Date.now(), lv = G.daily.live();
    if (now >= d.resetAt || G.daily.scope() !== d.scope || G.daily.epoch() !== v.shownEpoch || !!lv !== !!d.live || (lv ? lv.state : d.state) !== d.state || (!!lv && lv.joined) !== d.joined) { _lmDcPaint(++_lmDcGen, true); return; }
    var r = document.getElementById('lm-dc-reset');
    if (r) { var txt = lmT('modules.daily.resetIn', { time: _lmDcLeft(d.resetAt - now) }); if (r.textContent !== txt) r.textContent = txt; }
    if (!lv) return;
    var sig = _lmDcLiveSig(lv.state, lv.slots);
    if (sig === v.liveSig) return;
    v.liveSig = sig;
    v.today = Object.freeze(Object.assign({}, d, { live: lv.slots, state: lv.state, joined: lv.joined }));
    _lmDcPatchToday(v.today);
}
function _lmDcClose() {
    _lmDcGen++;
    _lmDcTick(false);
    _lmDcView.detail = null;
    var w = document.getElementById('lm-daily-modal');
    if (w && w.parentNode) w.parentNode.removeChild(w);
    var b = document.getElementById('lm-daily-challenges');
    if (b && typeof b.focus === 'function') { try { b.focus(); } catch (e) { } }
}
function _lmDcTabsHtml() {
    var tabs = document.getElementById('lm-daily-tabs'), v = _lmDcView;
    if (!tabs) return;
    tabs.innerHTML = _lmDcTabs.map(function (t) {
        var on = t === v.tab && !v.detail;
        return '<button type="button" role="tab" class="lm-dc-tab" aria-selected="' + on + '" data-lm-tab="' + t + '">' + _lmDcE('tab' + t.charAt(0).toUpperCase() + t.slice(1)) + '</button>';
    }).join('');
}
/* the window: tab (today, month, collection, history, legacy); with day (1-31) the page of that day's
 * challenge, slot its trial (0: none) */
function _lmDailyOpen(tab?: string, day?: number, slot?: number) {
    var v = _lmDcView;
    v.tab = tab && _lmDcTabs.indexOf(tab) >= 0 ? tab : 'today';
    var dd = Math.floor(Number(day)) || 0;
    v.detail = dd >= 1 && dd <= 31 ? { day: dd, slot: Math.max(0, Math.min(5, Math.floor(Number(slot)) || 0)), from: v.tab } : null;
    var gen = ++_lmDcGen;
    _lmDcCss();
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
        /* the body has one height for every tab (lm-dc-css, within the screen): promo.js centres the window once */
        m.innerHTML = '<div class="modal-backdrop fade in" data-lm-close="1"></div>' +
            '<div class="modal-dialog"><div class="modal-content">' +
            '<div class="modal-header"><button type="button" class="close" data-lm-close="1"' + _lmG1a('aria-label', 'modules.daily.close') + '><span aria-hidden="true">&#10005;</span></button>' +
            '<h4 class="modal-title" id="lm-daily-title"><i class="fa fa-trophy" aria-hidden="true"></i> ' + _lmG1s('modules.daily.title') + '</h4>' +
            '<div role="tablist" id="lm-daily-tabs"></div></div>' +
            '<div class="modal-body" id="lm-daily-body"></div>' +
            '</div></div>';
        m.addEventListener('click', function (e) {
            /* a click in the window: its target is an element (closest is checked) */
            var t = e.target && (e.target as Element).closest ? e.target as Element : null;
            if (!t) return;
            if (t.closest('[data-lm-close]')) { e.preventDefault(); _lmDcClose(); return; }
            var tb = t.closest('[data-lm-tab]');
            if (tb) { e.preventDefault(); _lmDailyOpen(tb.getAttribute('data-lm-tab') || 'today'); return; }
            /* a link of the window (the challenge page) opens as a link */
            if (t.closest('a[href]')) return;
            var dt = t.closest('[data-lm-detail]');
            if (dt) { e.preventDefault(); var p = (dt.getAttribute('data-lm-detail') || '').split('|'); _lmDailyOpen(_lmDcView.tab, +(p[0] || 0), +(p[1] || 0)); return; }
            if (t.closest('[data-lm-back]')) { e.preventDefault(); _lmDailyOpen(_lmDcView.detail ? _lmDcView.detail.from : _lmDcView.tab); return; }
            var pg = t.closest('[data-lm-page]');
            if (pg) { e.preventDefault(); if (!pg.hasAttribute('disabled')) { _lmDcView.page += pg.getAttribute('data-lm-page') === 'prev' ? -1 : 1; _lmDailyOpen('collection'); } return; }
            var hp = t.closest('[data-lm-hpage]');
            if (hp) { e.preventDefault(); if (!hp.hasAttribute('disabled')) _lmDcHistGo(hp.getAttribute('data-lm-hpage') === 'prev' ? -1 : 1); }
        });
        m.addEventListener('change', function (e) {
            /* one of the collection's filters (a select of this window): the first page of the new list */
            var s = e.target as HTMLSelectElement | null, f = s && s.getAttribute ? s.getAttribute('data-lm-filter') : null;
            if (!s || !f) return;
            var v2 = _lmDcView;
            if (f === 'day') v2.day = Math.max(0, Math.min(31, parseInt(s.value, 10) || 0));
            else if (f === 'tier') v2.tier = Math.max(0, Math.min(5, parseInt(s.value, 10) || 0));
            else if (f === 'period') v2.period = s.value === 'year' || s.value === 'month' ? s.value : 'all';
            else v2.show = s.value === 'earned' || s.value === 'locked' ? s.value : 'all';
            v2.page = 0;
            _lmDailyOpen('collection');
        });
        /* _lmEsc: it closes on the "Close window" key, so a window under it (User Scripts in the menu) leaves the key to it (#233) */
        (m as HTMLDivElement & { _lmEsc?: boolean })._lmEsc = true;
        m.addEventListener('keydown', function (e) {
            /* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
            var ws = window.LMWinStack;
            if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape')) return;
            e.preventDefault();
            /* Escape leaves a challenge's page first, then the window */
            if (_lmDcView.detail) _lmDailyOpen(_lmDcView.detail.from); else _lmDcClose();
        });
        /* in the page body, not in the menu (#overlays): its unlock notice opens it during a game, when the
         * game has hidden the menu (a window there was opened but never seen) */
        document.body.appendChild(m);
        if (typeof window.lmPromoChrome === 'function') window.lmPromoChrome('#lm-daily-modal');
    }
    _lmDcTabsHtml();
    var tabs = document.getElementById('lm-daily-tabs'), sel = tabs && typeof tabs.querySelector === 'function' ? tabs.querySelector('[aria-selected="true"]') as HTMLElement | null : null;
    if (sel && typeof sel.focus === 'function') { try { sel.focus(); } catch (e) { } }
    _lmDcPaint(gen);
}
window._lmDailyOpen = _lmDailyOpen;
/* is an element drawn (not in a hidden menu or panel) */
function _lmDcShown(el: HTMLElement) { return typeof el.getClientRects !== 'function' || el.getClientRects().length > 0; }
/* An award committed on this page (live-game.js, after every commit, with or without a notice): the profile
 * entry is read again when it shows (else at the next profile open, as always: nothing is read for it while
 * playing), an open window reads its view again (keeping its scroll; the history from its first page) */
function _lmDailyRefresh() {
    /* the entry's lines are read again by live-game.js (profile, its element); its five dots here, when it shows */
    var btn = document.getElementById('lm-daily-challenges'), G = window.LMLiveGame;
    if (btn && G && _lmDcShown(btn)) {
        var scope = G.daily.scope(), g = G;
        G.daily.summary().then(function (s) {
            var p = document.getElementById('lm-daily-challenges-pips');
            if (p && s.scope === scope && g.daily.scope() === scope) p.innerHTML = _lmDcPips(s.todaySlots);
        }).catch(function () { /* the dots stay */ });
    }
    if (!document.getElementById('lm-daily-modal')) return;
    var v = _lmDcView;
    v.hist = []; v.next = null; v.histScope = ''; v.histPage = 0;
    _lmDcTabsHtml();
    _lmDcPaint(++_lmDcGen, true);
}
window._lmDailyRefresh = _lmDailyRefresh;
/* A logout (master-oauth.js continuelogout, every logout and account-domain switch passes it): the Daily
 * Challenges entry and window leave the profile stats with the previous account's numbers, a pending
 * read is dropped (a new generation) and the history is forgotten. The next profile open makes them
 * again for the next account. The ids of the old Badges button, its window and the trophy line are
 * removed too (a page updated while they were shown). */
function _lmBadgesReset() {
    _lmDcGen++;
    _lmDcTick(false);
    _lmDcView = _lmDcFresh();
    ['lm-daily-challenges', 'lm-daily-modal', 'lm-badges', 'lm-badges-modal', 'lm-live-trophies-profile'].forEach(function (id) {
        var e = document.getElementById(id);
        if (e && e.parentNode) e.parentNode.removeChild(e);
    });
    /* logged out on agar.io or Expanding Land the entry is all of the account part that shows (ogario.v3.css,
     * owner 2026-12-13): a logout on the open Profile tab makes it again at once (logged in, the stats render
     * (user-info.js) or the next open makes it) */
    setTimeout(function () {
        try {
            var hello = document.getElementById('helloContainer'), host = document.getElementById('user-stats');
            if (!hello || hello.getAttribute('data-logged-in') === '1' || !host || !host.getClientRects().length) return;
            if (!document.getElementById('lm-daily-challenges')) _lmLiveTrophiesProfile();
        } catch (e) { }
    }, 0);
}
window._lmBadgesReset = _lmBadgesReset;
/* The profile's vanilla skin preview (.vanilla-skin-preview) showed the guest picture even when logged
 * in: nothing set it since the profile panel was rebuilt. It now shows the account's equipped skin: the
 * skin read at login (UserVanillaSkin), else the one the server confirmed (userSettings key 1), else the
 * last one equipped here; the guest picture when logged out or the skin's picture is unknown yet. */
window._lmCore_history_badges = true;
