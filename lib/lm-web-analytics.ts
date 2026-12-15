/* Website analytics (#260): the one owner of the site's measurement on the public pages. Each eligible page
 * loads this file once (defer). Eligible: only the registered site, legendmod.ml and its subdomains (Cloudflare
 * accepts a beacon only from the registered host name and its subdomains: jimboy3100.github.io, agar.io through
 * the userscript or the extension, expanding.land, file: and local test servers do nothing), not the Monitor and
 * quarantine pages, not when the browser sends Global Privacy Control or Do Not Track (there only the privacy
 * page's controls and state work, and they say off), and not twice (a second
 * load, or a frame whose same-origin parent has it).
 *
 * 1. Cloudflare Web Analytics (WA-01): Cloudflare's beacon script, once per document. Async: no page, game start
 *    or gameplay waits for it, and a blocked or failed beacon changes nothing. The token is Cloudflare's public
 *    site token for browser HTML, not an API credential. Cookieless: no storage, no identifier of ours.
 * 2. Website measurement (Stage B, WA-04/WA-05), opt-in only: nothing is sent and nothing is stored before the
 *    visitor allows it in the notice (or on privacy.html); the default is no measurement. Allowed, the tab keeps
 *    its session state in sessionStorage (this tab only; no persistent identifier, no fingerprint) and sends, once
 *    per session each, small batches to api.legendmod.ml/wa/v1/collect (server/lm-server/web-events.ts, daily
 *    aggregates only): the entry (landing path, referring host, ?ref= and utm codes captured on entry, before any
 *    URL clean-up), visible-time marks (10 s .. 30 min), the game connection ready, the first real play of the
 *    session and 5 / 15 minutes of real play (LMEvents: live context only, not Practice or Replay; Multibox units
 *    count once). No per-frame or per-input work: one timer at a time for the next mark, a flush a few seconds
 *    after an event and a best-effort final flush when the tab is hidden or closed; no retry, no keepalive timer,
 *    no catch-up. A new session starts after 30 minutes without activity. The only value kept across visits is
 *    the visitor's choice (localStorage lm_wa_measure), shared by the open tabs of the origin: a stop in one tab
 *    ends the others at once (storage event, BroadcastChannel when storage is blocked) and every mark, send and
 *    resume checks the choice first. Play time counts only in a visible tab while the live game says it plays. */
(function (win: Window, doc: Document) {
    'use strict';
    var BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
    var TOKEN = '52e08ca10e504c7ca230e8d22c6561f1';
    var SELECTOR = 'script[data-cf-beacon]';
    var COLLECT = 'https://api.legendmod.ml/wa/v1/collect';
    var CHOICE = 'lm_wa_measure';
    var SESSION = 'lm_wa_session';
    var IDLE_MS = 30 * 60000;
    var VISIBLE_MARKS = [10, 30, 60, 180, 600, 1800];
    var PLAY_MARKS = [300, 900];
    var SEGMENT_CAP_MS = 30 * 60000;
    var PLAY_CAP_MS = 4 * 3600000;
    var FLUSH_MS = 4000;
    var MAX_BATCH = 12;
    var CODE = /^[A-Za-z0-9_-]{1,40}$/;
    type Timer = ReturnType<typeof setTimeout>;
    interface Dims { p: string; rh: string; ref?: string; us?: string; um?: string; uc?: string }
    interface Session { s: number; l: number; d: Dims; m: Record<string, number>; vis: number; pl: number }
    var hostWin = win as Window & { __lmWebAnalytics?: number; lmT?: (key: string) => string };

    function eligible(): boolean {
        var loc = win.location;
        if (loc.protocol !== 'https:' && loc.protocol !== 'http:') return false;
        if (!/(?:^|\.)legendmod\.ml$/i.test(loc.hostname)) return false;
        if (/^\/(?:monitor|quarantine)\//i.test(loc.pathname)) return false;
        return true;
    }
    /* Global Privacy Control / Do Not Track: no beacon, no notice and no measurement; the privacy page's controls
     * and its state still work (WA-R09: the state shown says off) */
    function signal(): boolean {
        var nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
        return !!nav && (nav.globalPrivacyControl === true || nav.doNotTrack === '1');
    }
    /* a same-origin parent that has the beacon already counts the visit; a cross-origin one throws */
    function parentHasBeacon(): boolean {
        try {
            return win.parent !== win && !!win.parent.document.querySelector(SELECTOR);
        } catch (_) { return false; }
    }
    try {
        if (!eligible() || hostWin.__lmWebAnalytics || parentHasBeacon()) return;
        hostWin.__lmWebAnalytics = 1;
        if (!signal() && !doc.querySelector(SELECTOR)) {
            var script = doc.createElement('script');
            script.defer = true;
            script.src = BEACON;
            script.setAttribute('data-cf-beacon', JSON.stringify({ token: TOKEN }));
            (doc.head || doc.documentElement).appendChild(script);
        }
    } catch (_) { return; /* analytics never breaks a page */ }

    /* ---- 2. website measurement (opt-in) ---- */
    var session: Session | null = null;
    var queue: string[] = [];
    var flushTimer: Timer | null = null;
    var visStart = -1, playStart = -1;
    var visTimer: Timer | null = null, playTimer: Timer | null = null;
    var hooked = false, listening = false;
    /* this document's explicit choice ('1' / '0'; '' none): it decides when the shared choice cannot be read
     * (storage blocked), and an explicit stop here always wins until a later explicit choice */
    var memChoice = '';
    var bus: BroadcastChannel | null = null;

    function tr(key: string, english: string): string {
        try { var s = typeof hostWin.lmT === 'function' ? hostWin.lmT(key) : ''; return s && s !== key ? s : english; } catch (_) { return english; }
    }
    function clock(): number { return win.performance && typeof win.performance.now === 'function' ? win.performance.now() : Date.now(); }
    function getChoice(): string {
        try { return win.localStorage.getItem(CHOICE) || ''; } catch (_) { return 'blocked'; }
    }
    /* true when stored (false: not kept, asked again next time) */
    function setChoice(v: string): boolean { try { win.localStorage.setItem(CHOICE, v); return true; } catch (_) { return false; } }
    /* WA-R01: fail-closed check before every mark, send, resume and timer step. The choice is shared by every
     * open tab of the same origin (localStorage), so a stop in another tab ends this one too; www.legendmod.ml and
     * legendmod.ml are separate origins with separate choices (no cross-origin identifier is made to join them).
     * Global Privacy Control / Do Not Track turned on later also stop it. */
    function allowed(): boolean {
        if (memChoice === '0' || signal()) return false;
        var c = getChoice();
        return c === '1' || (c === 'blocked' && memChoice === '1');
    }
    function revalidate(): boolean {
        if (allowed()) return true;
        if (session || queue.length || flushTimer || visTimer || playTimer) { stop(); showState(); }
        return false;
    }
    /* the entry: the address the document was loaded with (the navigation entry keeps it after play.html's own
     * scripts rewrite the address to /play?sip=..., which runs before this deferred file), else the current one;
     * kept in memory until allowed */
    function entryUrl(): URL {
        try {
            var perf = win.performance;
            var navEntry = perf && typeof perf.getEntriesByType === 'function' ? perf.getEntriesByType('navigation')[0] : undefined;
            var u = navEntry && navEntry.name ? new URL(navEntry.name) : null;
            if (u && u.origin === win.location.origin) return u;
        } catch (_) { /* the current address */ }
        return new URL(win.location.href);
    }
    function capture(): Dims {
        var d: Dims = { p: '/', rh: '' };
        var at: URL | null = null;
        try { at = entryUrl(); } catch (_) { at = null; }
        try { d.p = (String(at ? at.pathname : '/').match(/^\/[^?#\s]{0,199}/) || ['/'])[0]; } catch (_) { /* '/' */ }
        try { d.rh = doc.referrer ? new URL(doc.referrer).hostname.slice(0, 253) : ''; } catch (_) { d.rh = ''; }
        try {
            var q = new URLSearchParams(at ? at.search : '');
            var pairs: Array<[string, 'ref' | 'us' | 'um' | 'uc']> = [['ref', 'ref'], ['utm_source', 'us'], ['utm_medium', 'um'], ['utm_campaign', 'uc']];
            for (var i = 0; i < pairs.length; i++) {
                var pair = pairs[i];
                if (!pair) continue;
                var v = q.get(pair[0]);
                if (v && CODE.test(v)) d[pair[1]] = v;
            }
        } catch (_) { /* no codes */ }
        return d;
    }
    var entry = capture();

    function loadSession(): Session | null {
        try {
            var raw = JSON.parse(win.sessionStorage.getItem(SESSION) || 'null') as Session | null;
            if (raw && typeof raw.s === 'number' && typeof raw.l === 'number' && raw.d && typeof raw.d.p === 'string' && raw.m && typeof raw.vis === 'number' && typeof raw.pl === 'number') return raw;
        } catch (_) { /* a new session */ }
        return null;
    }
    function save(): void {
        if (!session) return;
        session.l = Date.now();
        try { win.sessionStorage.setItem(SESSION, JSON.stringify(session)); } catch (_) { /* this page only */ }
    }
    function newSession(d: Dims): void {
        var now = Date.now();
        session = { s: now, l: now, d: d, m: {}, vis: 0, pl: 0 };
        mark('entry');
    }
    function mark(name: string): void {
        if (!session || session.m[name] || !revalidate()) return;
        session.m[name] = 1;
        queue.push(name);
        save();
        if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
    }
    function send(body: string): void {
        if (!COLLECT) return; /* rollback: an empty COLLECT sends nothing */
        try {
            if (typeof win.fetch === 'function') {
                win.fetch(COLLECT, { method: 'POST', body: body, keepalive: true, mode: 'no-cors', credentials: 'omit', headers: { 'content-type': 'text/plain' } }).catch(function () { /* best effort */ });
                return;
            }
            if (win.navigator && typeof win.navigator.sendBeacon === 'function') win.navigator.sendBeacon(COLLECT, body);
        } catch (_) { /* best effort: no retry */ }
    }
    function flush(): void {
        if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
        if (!revalidate()) return;
        while (session && queue.length) send(JSON.stringify({ v: 1, d: session.d, e: queue.splice(0, MAX_BATCH) }));
    }

    /* visible time: one timer, for the next mark only */
    function visibleNow(): boolean { return doc.visibilityState !== 'hidden'; }
    function visMarks(): void {
        if (!session) return;
        /* a mark can end the measurement (a stop seen by revalidate): check the session on every step */
        for (var i = 0; i < VISIBLE_MARKS.length && session; i++) { var m = VISIBLE_MARKS[i] || 0; if (session.vis >= m * 1000) mark('v' + m); }
    }
    function visStop(): void {
        if (visTimer) { clearTimeout(visTimer); visTimer = null; }
        if (session && visStart >= 0) session.vis += Math.min(Math.max(0, clock() - visStart), SEGMENT_CAP_MS);
        visStart = -1;
        visMarks();
        save();
    }
    function visGo(): void {
        if (!session || visStart >= 0 || !visibleNow() || !revalidate()) return;
        if (Date.now() - session.l > IDLE_MS) {
            /* WA-R02: the old session's queued marks leave with the old session's dimensions before the new one starts */
            playStop(true);
            flush();
            if (!session) return;
            newSession({ p: entry.p, rh: '' });
            if (!session) return;
        }
        visStart = clock();
        for (var i = 0; i < VISIBLE_MARKS.length; i++) {
            var m = (VISIBLE_MARKS[i] || 0) * 1000;
            if (session.vis < m) { visTimer = setTimeout(function () { visStop(); visGo(); }, Math.max(1000, m - session.vis) + 50); return; }
        }
    }

    /* real play (WA-R02): foreground play in the live game. Play time counts only while the tab is visible and the
     * authoritative LMEvents lifecycle says a live game is being played; hidden, closed or frozen (BFCache) it
     * stops, and it resumes from the current state (isPlaying in the live context), not from an assumed spawn. */
    function playMarks(): void {
        if (!session) return;
        for (var i = 0; i < PLAY_MARKS.length && session; i++) { var m = PLAY_MARKS[i] || 0; if (session.pl >= m * 1000) mark('p' + m / 60); }
    }
    /* validate: credit the running segment only when the game still says live play now (a timer step, hidden, page
     * hide); a lifecycle end event (death, disconnect, server change, replay) is itself the end and is credited */
    function playStop(validate: boolean): void {
        if (playTimer) { clearTimeout(playTimer); playTimer = null; }
        if (session && playStart >= 0 && (!validate || stillPlaying())) session.pl += Math.min(Math.max(0, clock() - playStart), PLAY_CAP_MS);
        playStart = -1;
        playMarks();
        save();
    }
    function stillPlaying(): boolean {
        try { var api = win.LMEvents && win.LMEvents.api; return !!api && api.isPlaying() && api.getContext() === 'live'; } catch (_) { return false; }
    }
    function playGo(): void {
        if (!session || playStart >= 0 || !visibleNow() || !revalidate()) return;
        playStart = clock();
        for (var i = 0; i < PLAY_MARKS.length; i++) {
            var m = (PLAY_MARKS[i] || 0) * 1000;
            if (session.pl < m) {
                playTimer = setTimeout(function () { var live = stillPlaying(); playStop(true); if (live) playGo(); }, Math.max(1000, m - session.pl) + 50);
                return;
            }
        }
    }
    /* resume from the authoritative state: playing live now counts as this session's play */
    function playResume(): void {
        if (session && stillPlaying()) { mark('play'); playGo(); }
    }
    function hook(): void {
        var ev = win.LMEvents as LmEvents | undefined;
        if (hooked || !ev || typeof ev.on !== 'function') return;
        hooked = true;
        ev.on('connectionReady', function (d) { if (d && d.context === 'live') mark('ready'); });
        ev.on('playerSpawned', function (d) { closeNotice(); if (session && d && d.context === 'live') { mark('play'); playGo(); } });
        ev.on('playerDied', function (d) { if (d && (d.scope === 'all' || !(d.living > 0))) playStop(false); });
        ev.on('disconnect', function () { playStop(false); });
        ev.on('serverChange', function () { playStop(false); });
        ev.on('replayStart', function () { playStop(false); });
    }

    function hidden(): void { visStop(); playStop(true); flush(); }
    function resume(): void { if (!revalidate()) return; visGo(); playResume(); }
    function start(): void {
        if (session || !allowed()) return;
        var s = loadSession();
        if (s && Date.now() - s.l <= IDLE_MS) session = s;
        else newSession(entry);
        if (!listening) {
            listening = true;
            doc.addEventListener('visibilitychange', function () { if (visibleNow()) resume(); else hidden(); });
            win.addEventListener('pagehide', hidden);
            win.addEventListener('pageshow', resume);
        }
        visGo();
        hook();
        playResume();
    }
    function stop(): void {
        if (visTimer) clearTimeout(visTimer);
        if (playTimer) clearTimeout(playTimer);
        if (flushTimer) clearTimeout(flushTimer);
        visTimer = playTimer = flushTimer = null;
        visStart = playStart = -1;
        session = null;
        queue = [];
        try { win.sessionStorage.removeItem(SESSION); } catch (_) { /* nothing kept */ }
    }
    function choose(allow: boolean): void {
        memChoice = allow ? '1' : '0';
        /* s: the choice is stored, so a tab that can read the storage takes it from there (WA-R11) */
        var stored = setChoice(memChoice);
        try { if (bus) bus.postMessage({ c: memChoice, s: stored }); } catch (_) { /* the storage event still tells the other tabs */ }
        apply();
    }
    /* the choice now in force, after a choice here or in another tab of this origin */
    function apply(): void {
        var c = getChoice();
        if (c === '1' || c === '0' || memChoice) closeNotice();
        if (allowed()) start(); else stop();
        showState();
    }
    /* WA-R01: another tab's choice (the storage event, or a BroadcastChannel message when storage is blocked) */
    function listenChoice(): void {
        win.addEventListener('storage', function (e: StorageEvent) {
            if (e.key !== CHOICE && e.key !== null) return;
            memChoice = '';
            apply();
        });
        try {
            var Channel = (win as Window & { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
            if (typeof Channel === 'function') {
                var channel = new Channel(CHOICE);
                bus = channel;
                channel.onmessage = function (e: MessageEvent) {
                    var data = e && e.data ? e.data as { c?: unknown; s?: unknown } : null;
                    var c = data ? data.c : '';
                    if (c !== '1' && c !== '0') return;
                    /* WA-R11: a choice that was stored is read from the storage, the one in force now: a late message
                     * (a stop after a newer allow) changes nothing. Only a choice that could not be stored, or a tab
                     * whose storage is blocked, takes the message's value (a stop there still stops) */
                    memChoice = data && data.s === true && getChoice() !== 'blocked' ? '' : c;
                    apply();
                };
            }
        } catch (_) { bus = null; }
    }

    /* the opt-in notice: the invitation banner's look, bottom left, small, never over the game while playing */
    function closeNotice(): void {
        var n = doc.getElementById('lm-wa-consent');
        if (n && n.parentNode) n.parentNode.removeChild(n);
    }
    function showNotice(): void {
        if (doc.getElementById('lm-wa-consent') || !doc.body || stillPlaying()) return;
        var box = doc.createElement('div');
        box.id = 'lm-wa-consent';
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', tr('site.measureTitle', 'Website measurement'));
        box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:999998;max-width:min(380px,calc(100vw - 24px));box-sizing:border-box;' +
            'background:linear-gradient(135deg,#01d9cc,#7c3aed);color:#fff;border-radius:8px;padding:12px 14px;' +
            'font-family:"Segoe UI",Arial,sans-serif;font-size:13px;line-height:1.4;box-shadow:0 4px 18px rgba(0,0,0,0.35);';
        var text = doc.createElement('div');
        text.textContent = tr('site.measureNotice', 'Help improve Legend Mod? If you allow it, we count without cookies or any identifier which links bring visitors, how long pages stay open and whether a first game starts. Only totals are kept.') + ' ';
        var link = doc.createElement('a');
        link.href = '/privacy.html#website-measurement';
        link.textContent = tr('site.measurePrivacy', 'Privacy notice');
        link.style.cssText = 'color:#fff;text-decoration:underline;';
        text.appendChild(link);
        var row = doc.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;margin-top:8px;';
        var button = function (label: string, allow: boolean): HTMLButtonElement {
            var b = doc.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.style.cssText = 'background:' + (allow ? '#fff;color:#4c1d95;' : 'rgba(0,0,0,0.22);color:#fff;') + 'border:1px solid rgba(255,255,255,0.6);border-radius:4px;' +
                'cursor:pointer;font:inherit;font-weight:600;padding:4px 12px;';
            b.addEventListener('click', function () { choose(allow); });
            return b;
        };
        row.appendChild(button(tr('site.measureDecline', 'No thanks'), false));
        row.appendChild(button(tr('site.measureAllow', 'Allow'), true));
        box.appendChild(text);
        box.appendChild(row);
        doc.body.appendChild(box);
    }
    /* privacy.html: [data-lm-wa-choice="1|0"] buttons change the choice; of the [data-lm-wa-state="on|off"] texts
     * (translated by the page's data-i18n) the one that is true is shown */
    function showState(): void {
        /* WA-R09: the measurement in force (allowed()), not only the stored choice: an allow kept in this page while
         * storage is blocked shows on, a stored allow under Global Privacy Control / Do Not Track or after a stop shows off */
        var on = allowed();
        var nodes = doc.querySelectorAll<HTMLElement>('[data-lm-wa-state]');
        for (var i = 0; i < nodes.length; i++) { var n = nodes[i]; if (n) n.hidden = (n.getAttribute('data-lm-wa-state') === 'on') !== on; }
    }
    function bindControls(): void {
        var nodes = doc.querySelectorAll('[data-lm-wa-choice]');
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i] as HTMLElement | undefined;
            if (!n) continue;
            var allow = n.getAttribute('data-lm-wa-choice') === '1';
            n.addEventListener('click', allow ? function () { choose(true); } : function () { choose(false); });
        }
        if (nodes.length) showState();
    }
    function ready(): void {
        try {
            bindControls();
            listenChoice();
            var c = getChoice();
            /* WA-R10: not measuring now (no allow, or Global Privacy Control / Do Not Track): a session kept from before
             * is retired, so a later page without the signal does not resume it */
            if (!allowed()) { try { win.sessionStorage.removeItem(SESSION); } catch (_) { /* nothing kept */ } }
            if (c === '1') start();
            else if (c === '' && !signal() && !doc.querySelector('[data-lm-wa-choice]')) { showNotice(); hook(); }
        } catch (_) { /* measurement never breaks a page */ }
    }
    try {
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ready);
        else ready();
    } catch (_) { /* measurement never breaks a page */ }
})(window, document);
