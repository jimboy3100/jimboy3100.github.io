// @ts-check
/* Practice arena for Legend Mod: offline drills against bots, with personal bests and a ghost
 * of your best run. No server is involved: LMexpress/modules/practice-sim.js (window.LMPracticeSim)
 * runs the world in this page.
 *
 * How it plugs into the client: starting a session leaves the current server the way a replay
 * does (closeConnection + flushCellsData), then puts a stand-in socket on window.legendmod. The
 * simulation's world is encoded as MultiOgar private-server packets and fed to
 * legendmod.handleMessage, so the normal parser, renderer and HUD show it. Everything the
 * client sends goes to the stand-in socket's send(): mouse (16), split (17, macros 26-28),
 * feed (21) and spawn (0) are decoded into input, so keyboard, mouse, touch controls and
 * gamepad all work unchanged. Nothing is sent to any server; recording replays, team
 * positions, personal bests and match history are skipped while a session runs (see the
 * LMPractice.on checks in ogario.v4.js and analytics.js).
 *
 * Loaded the first time it is opened (window.lmPractice in ogario.v4.js). Settings and personal
 * bests stay in this browser (localStorage 'lmPracticeCfg' / 'lmPracticeStore', validated). */
(function () {
    'use strict';
    function prNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('practice: a needed value is not set');
        return v;
    }
    if (window._lmPracticeLoaded) return;
    window._lmPracticeLoaded = true;
    /* ------------------------------------------------------------------ */
    /* Types (JSDoc only)                                                  */
    /* ------------------------------------------------------------------ */
    /* What this file reads of practice-sim.js's objects (its own Sim* typedefs are local to its
     * function, so the parts used here are written out again). */
    /* settings (practice-sim.js sanitizeConfig): numbers by field name, plus these */
    /** @typedef {{ exercise: string, splitMode: string, name: string, color: number[], rounds: number, duration: number, [key: string]: unknown }} PrConfig */
    /** @typedef {{ id: number, k: number, x: number, y: number, fed: number, mergeAt: number, dead: boolean, shot?: boolean }} PrCell */
    /** @typedef {{ cells: PrCell[], splits: number, ejects: number, kills: number }} PrPlayer */
    /** @typedef {{ ok: boolean, score: number, reason: string, lines: Array<Array<string | number>> }} PrResult */
    /* the drills' own fields of w.ex: only those of the running drill exist (the code checks
     * cfg.exercise or the field first) */
    /** @typedef {{ path: Array<{ x: number, y: number }>, goals: Array<{ x: number, y: number, r: number }>, next: number, pops: number, targetP: PrPlayer, phase: string, round: number, log: Array<{ ok: boolean }>, cur: { ejects: number } | null, eaten: number, total: number, got: number, shots: number, ready: number }} PrEx */
    /** @typedef {LmSimWorld & { ex: PrEx }} PrWorld */
    /** @typedef {{ best: Record<string, { s: number, t: number, ok: boolean, g: number[] }>, hist: Array<{ k: string, s: number, t: number, ok: boolean, a?: true }> }} PrStore */
    /* the part of window.LMPracticeSim (practice-sim.js API) this file uses; a view is opaque here */
    /** @typedef {{ TICK_MS: number, K_VIRUS: number, VIRUS_FEED: number, FIELDS: Record<string, { min: number, max: number, def: number }>, EXERCISES: Record<string, { uses: string[] }>, EX_IDS: string[], SPLIT_MODES: string[], sanitizeConfig(c: unknown): PrConfig, withDefaults(c: Record<string, unknown>, ex: string): PrConfig, bestKey(c: unknown): string, createWorld(c: unknown): LmSimWorld, step(w: PrWorld): void, input(w: PrWorld, cmd: { t: string } | null | undefined): void, human(w: PrWorld): PrPlayer, centre(p: PrPlayer): { x: number, y: number, m: number } | null, secs(w: PrWorld): number, radius(m: number): number, createView(): object, encodeFrame(w: PrWorld, view: object): ArrayBuffer[], decodeClient(buf: unknown): { t: string } | null, validateStore(o: unknown): PrStore, emptyStore(): PrStore, recordRun(store: PrStore | null | undefined, key: string, result: PrResult, samples: number[] | null | undefined, now: number, assisted?: boolean): { store: PrStore, best: boolean, prev: number | null }, ghostAt(g: number[] | null | undefined, tick: number): { x: number, y: number, m: number } | null }} PrSim */
    /* the server played before the session (to go back to) */
    /** @typedef {{ ws: string | null, token: string, serverType: LmServerType | undefined, integrity: boolean, connectionIntegrity: boolean, gameMode: string, gm: string, nick: string, pnick: string }} PrPrev */
    /* the stand-in socket (makeSocket); as legendmod.socket it stands for a WebSocket (it has the members legendmod uses) */
    /** @typedef {{ readyState: number, OPEN: number, CONNECTING: number, CLOSING: number, CLOSED: number, binaryType: string, bufferedAmount: number, url: string, _lmPractice: boolean, onopen: null, onmessage: null, onclose: null, onerror: null, send(data: unknown): void, close(): void }} PrSocket */
    /* a session: built in start() in two steps (the object first, then w, view, key, best, sock, timer) */
    /** @typedef {{ cfg: PrConfig, prev: PrPrev, errors: number, acc: number, last: number, idleAt: number, done: boolean, paused: boolean, sock: PrSocket & WebSocket, w: PrWorld, view: object, key: string, best: { s: number, g: number[] } | null, timer: number, rec?: { slot: string | null | undefined, live: boolean | undefined }, reloaded?: boolean, assisted?: boolean, lastRun?: { r: PrResult, best: boolean, prev: number | null, assisted?: boolean } }} PrSession */
    /* the HUD bar and the window: elements with their parts as extra properties */
    /** @typedef {HTMLDivElement & { txt: HTMLElement, l1: HTMLElement, l2: HTMLElement, graph: HTMLCanvasElement }} PrHud */
    /** @typedef {HTMLDivElement & { _lmEsc?: boolean, status: HTMLElement, ex: HTMLSelectElement, desc: HTMLElement, grid: HTMLElement, inputs: Record<string, HTMLInputElement | HTMLSelectElement>, startB: HTMLButtonElement, stopB: HTMLButtonElement, backB: HTMLButtonElement, warn: HTMLElement, res: HTMLElement, best: HTMLElement, hist: HTMLElement }} PrWin */
    /** @typedef {string | (() => string)} PrLabel */
    /** @typedef {{ on: boolean, sim: PrSim, open(): void, close(): void, toggle(): void, isOpen(): boolean, start(c: unknown, opts?: { confirm?: boolean, keepOpen?: boolean }): boolean, stop(rejoin: boolean): void, restart(): void, state(): Record<string, unknown>, liquidClockMs(lm: unknown): number | null, mergeAtMs(lm: unknown, id: unknown): number | null, config(): PrConfig, reloadCfg(): void, run(action?: string, arg?: unknown): void }} PrApi */

    /* practice-sim.js (window.LMPracticeSim, LmPracticeSimApi; this view is the part used here): feature-loaders.js
     * loads this file only once it is there; absent, the line after returns */
    /** @type {PrSim} */
    type PrConfig = { exercise: string, splitMode: string, name: string, color: number[], rounds: number, duration: number, [key: string]: unknown };
    type PrCell = { id: number, k: number, x: number, y: number, fed: number, mergeAt: number, dead: boolean, shot?: boolean };
    type PrPlayer = { cells: PrCell[], splits: number, ejects: number, kills: number };
    type PrResult = { ok: boolean, score: number, reason: string, lines: Array<Array<string | number>> };
    type PrEx = { path: Array<{ x: number, y: number }>, goals: Array<{ x: number, y: number, r: number }>, next: number, pops: number, targetP: PrPlayer, phase: string, round: number, log: Array<{ ok: boolean }>, cur: { ejects: number } | null, eaten: number, total: number, got: number, shots: number, ready: number };
    type PrWorld = LmSimWorld & { ex: PrEx };
    type PrStore = { best: Record<string, { s: number, t: number, ok: boolean, g: number[] }>, hist: Array<{ k: string, s: number, t: number, ok: boolean, a?: true }> };
    type PrSim = { TICK_MS: number, K_VIRUS: number, VIRUS_FEED: number, FIELDS: Record<string, { min: number, max: number, def: number }>, EXERCISES: Record<string, { uses: string[] }>, EX_IDS: string[], SPLIT_MODES: string[], sanitizeConfig(c: unknown): PrConfig, withDefaults(c: Record<string, unknown>, ex: string): PrConfig, bestKey(c: unknown): string, createWorld(c: unknown): LmSimWorld, step(w: PrWorld): void, input(w: PrWorld, cmd: { t: string } | null | undefined): void, human(w: PrWorld): PrPlayer, centre(p: PrPlayer): { x: number, y: number, m: number } | null, secs(w: PrWorld): number, radius(m: number): number, createView(): object, encodeFrame(w: PrWorld, view: object): ArrayBuffer[], decodeClient(buf: unknown): { t: string } | null, validateStore(o: unknown): PrStore, emptyStore(): PrStore, recordRun(store: PrStore | null | undefined, key: string, result: PrResult, samples: number[] | null | undefined, now: number, assisted?: boolean): { store: PrStore, best: boolean, prev: number | null }, ghostAt(g: number[] | null | undefined, tick: number): { x: number, y: number, m: number } | null };
    type PrPrev = { ws: string | null, token: string, serverType: LmServerType | undefined, integrity: boolean, connectionIntegrity: boolean, gameMode: string, gm: string, nick: string, pnick: string };
    type PrSocket = { readyState: number, OPEN: number, CONNECTING: number, CLOSING: number, CLOSED: number, binaryType: string, bufferedAmount: number, url: string, _lmPractice: boolean, onopen: null, onmessage: null, onclose: null, onerror: null, send(data: unknown): void, close(): void };
    type PrSplitMeter = { prevCount: number, lastMs: number, intervalMs: number | null, windowTs: number[] };
    type PrSession = { cfg: PrConfig, prev: PrPrev, errors: number, acc: number, last: number, idleAt: number, done: boolean, paused: boolean, initializing?: boolean, sock: (PrSocket & WebSocket) | null, w: PrWorld | null, view: object | null, key: string, best: { s: number, g: number[] } | null, timer: number, splitMeter?: PrSplitMeter, rec?: { slot: string | null | undefined, live: boolean | undefined }, reloaded?: boolean, assisted?: boolean, lastRun?: { r: PrResult, best: boolean, prev: number | null, assisted?: boolean } };
    type PrHud = HTMLDivElement & { txt: HTMLElement, l1: HTMLElement, l2: HTMLElement, graph: HTMLCanvasElement };
    type PrWin = HTMLDivElement & { _lmEsc?: boolean, status: HTMLElement, ex: HTMLSelectElement, desc: HTMLElement, grid: HTMLElement, inputs: Record<string, HTMLInputElement | HTMLSelectElement>, startB: HTMLButtonElement, stopB: HTMLButtonElement, backB: HTMLButtonElement, warn: HTMLElement, res: HTMLElement, best: HTMLElement, hist: HTMLElement };
    type PrLabel = string | (() => string);
    type PrApi = { on: boolean, sim: PrSim, open(): void, close(): void, toggle(): void, isOpen(): boolean, start(c: unknown, opts?: { confirm?: boolean, keepOpen?: boolean }): boolean, stop(rejoin: boolean): void, restart(): void, state(): Record<string, unknown>, liquidClockMs(lm: unknown): number | null, mergeAtMs(lm: unknown, id: unknown): number | null, config(): PrConfig, reloadCfg(): void, run(action?: string, arg?: unknown): void };
    var S = /** @type {PrSim} its API (absent: the next line returns) */ ((window.LMPracticeSim) as PrSim);
    if (!S) return;

    var PRACTICE_WS = 'lm-practice://local';
    var KEY_CFG = 'lmPracticeCfg', KEY_STORE = 'lmPracticeStore';

    /* ------------------------------------------------------------------ */
    /* Text                                                                */
    /* ------------------------------------------------------------------ */
    /* texts come from the language packs (developers/i18n/src/modules*.json);
     * the text direction is window.LMi18n.dir() (languages/lm-i18n.js, required before feature-loaders.js
     * on every page, so no local fallback) */
    var TK = 'modules.practice.';
    /** @param {string} k @param {unknown[]} [v] */
    function T(k: string, v?: unknown[]) { return typeof window.lmT === 'function' ? window.lmT(TK + k, v) : k; }
    /* K('stop'): a label read again after a language change (see relabels) */
    /** @param {string} k */
    function K(k: string) { return function () { return T(k); }; }
    /** @type {LmUiLocalizedControls | null} */
    var ctl: LmUiLocalizedControls | null = null;
    /* register a label updater (see ctl) and apply it immediately */
    /** @param {() => void} fn */
    function L(fn: () => void) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((prNeed(window.LM && window.LM.ui).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-pr-b');
        ctl.register(fn);
    }
    /** @param {'success' | 'info' | 'warning' | 'error'} kind @param {unknown} text */
    function toast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown) {
        /* the one plain-text toast, LM.ui.toast (theme/ui-kit.js: escaped, fails closed); this window
         * is built with LM.ui (el, LocalizedControls), so it keeps no copy of the toastr fallback */
        var u: LmUi | undefined = window.LM && window.LM.ui;
        if (u && typeof u.toast === 'function') u.toast(kind, text);
    }
    function LM() { return window.legendmod || null; }
    /* the theme as shown (an expansion's colours while it is on), not only the saved one */
    function accent() { var c = ((typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) || window.defaultSettings || {}).menuMainColor; return typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#01d9cc'; }

    /* ------------------------------------------------------------------ */
    /* Storage                                                             */
    /* ------------------------------------------------------------------ */
    /* a read of the stored configuration / bests that failed (the storage threw, #212): the defaults /
     * an empty record serve this session, and no save replaces what was not read (lmUtil.lsWritable) */
    var cfgUnread = false, storeUnread = false;
    function loadCfg() {
        var rd = window.lmUtil.lsRead(KEY_CFG);
        cfgUnread = !rd.ok;
        var c: PrConfig, raw: unknown = null;
        try { raw = JSON.parse(rd.value || 'null'); c = S.sanitizeConfig(raw); } catch (e) { raw = null; c = S.sanitizeConfig(null); keepBroken(KEY_CFG, rd.value); }
        /* #212: the store and this tab's configuration as read: what saveCfg compares with (map-settings.js lmBagText);
         * a stored field this version does not know (a newer version's) is written back as it is */
        if (rd.ok && typeof lmBagLoad === 'function') lmBagLoad(KEY_CFG, rd.value, lmBagRows(cfgStored(c)), raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null, ['name', 'color']);
        return c;
    }
    /* #212: one bounded raw copy of a stored value that cannot be used, before a save replaces it (lmUtil.lsKeepBroken) */
    function keepBroken(k: string, raw: string | null) { var U = window.lmUtil; if (raw && typeof U.lsKeepBroken === 'function') U.lsKeepBroken(k, raw); }
    /* the stored form of the configuration: the player's name and colour are not kept */
    /** @param {PrConfig} c */
    function cfgStored(c: PrConfig) {
        /** @type {Record<string, unknown>} */
        var o: Record<string, unknown> = {};
        Object.keys(c).forEach(function (k) { if (k !== 'name' && k !== 'color') o[k] = c[k]; });
        return o;
    }
    /** @param {PrConfig} c */
    function saveCfg(c: PrConfig) {
        if (cfgUnread) { if (!window.lmUtil.lsWritable(KEY_CFG)) return; cfgUnread = false; }
        var o = cfgStored(c);
        try {
            /* #212: the fields another tab changed stay (lmBagText); a refused read or write notes nothing */
            if (typeof lmBagText === 'function') {
                var rows = lmBagRows(o), w = lmBagText(KEY_CFG, localStorage.getItem(KEY_CFG), o, rows);
                if (w.text !== null) localStorage.setItem(KEY_CFG, w.text);
                lmBagNote(KEY_CFG, w.text, rows, w.kept, w.gone, w.extra);
            } else localStorage.setItem(KEY_CFG, JSON.stringify(o));
        } catch (e) { }
    }
    /** @type {PrStore | null} */
    var storeMem: PrStore | null = null;
    /* the session copy holds records the storage refused: it stays the copy a run is put over */
    var storeHeld = false;
    /* fresh (#212 review, finding 6): read the store again instead of this session's copy (a finished run is put
     * over the bests and the history stored now, so another tab's runs stay); a refused read keeps the copy */
    function loadStore(fresh?: boolean) {
        if (storeMem && (!fresh || storeHeld)) return storeMem;
        var rd = window.lmUtil.lsRead(KEY_STORE);
        if (!rd.ok && storeMem) return storeMem;
        storeUnread = !rd.ok;
        var o: unknown = null;
        try { o = JSON.parse(rd.value || 'null'); } catch (e) { o = null; }
        /* #212: bests that are not JSON or of another format (v 1) read as none and the next record replaces them */
        if (rd.value && !(o && typeof o === 'object' && (o as { v?: unknown }).v === 1)) keepBroken(KEY_STORE, rd.value);
        try { storeMem = S.validateStore(o); } catch (e) { storeMem = S.emptyStore(); }
        return storeMem;
    }
    /** @param {PrStore} st */
    /* false when the bests were not stored (a full or blocked storage, or an unread one): they last this session */
    function saveStore(st: PrStore): boolean {
        storeMem = st;
        storeHeld = true;
        if (storeUnread) { if (!window.lmUtil.lsWritable(KEY_STORE)) return false; storeUnread = false; }
        try { localStorage.setItem(KEY_STORE, JSON.stringify(st)); } catch (e) { return false; }
        storeHeld = false;
        return true;
    }

    /* ------------------------------------------------------------------ */
    /* Session                                                             */
    /* ------------------------------------------------------------------ */
    /* the rest of the API is added at the end of the file */
    var P = window.LMPractice = /** @type {PrApi} */ (({ on: false, sim: S }) as PrApi);
    var cfg = loadCfg();
    /** @type {PrSession | null} */
    var ses: PrSession | null = null;          /* { w, view, cfg, key, best, prev, sock, timer, last, acc, done, errors, rec } */
    /* while a restart tears its session down: a stop then (1, 2: rejoin) ends the restart (start) */
    var restarting: { stop: number } | null = null;
    var leaveArmed = 0;

    function playerName() {
        var l = LM(), n = l && l.playerNick;
        if (!n) { try { n = /** @type {HTMLInputElement} */ ((document.getElementById('nick')) as HTMLInputElement).value; } catch (e) { } }
        return String(n || '').slice(0, 30) || (typeof window.lmT === 'function' ? window.lmT('modules.practicesim.you') : 'You');
    }
    /** @param {unknown} ws @returns {ws is string} */
    function isRealWs(ws: unknown): ws is string {
        return typeof ws === 'string' && /^wss?:\/\//.test(ws) && !lmIsReplayConn({ ws: ws }) && ws.indexOf('/el-room/') === -1;
    }
    /* a packet of run to the client: only while run is the session and its stand-in socket the
     * client's (a listener inside handleMessage may restart or end it); its errors are its own */
    /** @param {ArrayBuffer} buf @param {PrSession} run */
    function feed(buf: ArrayBuffer, run: PrSession) {
        var l = LM();
        if (!l || ses !== run || l.socket !== run.sock) return;
        try { l.handleMessage(new DataView(buf)); } catch (e) {
            run.errors++;
            if (run.errors === 1) console.warn('[Practice] packet failed:', e);
            if (run.errors > 20 && ses === run) { toast('error', T('failed')); stop(false); }
        }
    }
    /* the stand-in socket: legendmod's send paths reach it as on a real connection */
    /** @returns {PrSocket} */
    function makeSocket(): PrSocket {
        return {
            readyState: 1, OPEN: 1, CONNECTING: 0, CLOSING: 2, CLOSED: 3, binaryType: 'arraybuffer', bufferedAmount: 0,
            url: PRACTICE_WS, _lmPractice: true, onopen: null, onmessage: null, onclose: null, onerror: null,
            /* only the session's own socket while it is still the client's (a stale or replaced one sends nothing) */
            /** @param {unknown} data what legendmod sends */
            send: function (data: unknown) { var l = LM(); if (this.readyState === 1 && ses && ses.sock === this && l && l.socket === ses.sock) onClientPacket(data); },
            /* closeConnection() of a new connection (server list, region change...) ends the session */
            close: function () {
                if (this.readyState === 3) return;
                this.readyState = 3;
                if (ses && ses.sock === this) teardown(true);
            }
        };
    }
    /** @param {unknown} data what legendmod sends */
    function onClientPacket(data: unknown) {
        if (!ses || !ses.w) return;
        var w = ses.w;
        var cmd = S.decodeClient(data);
        if (!cmd) return;
        if (cmd.t === 'spawn') {
            /* Play / respawn while a run is over starts it again (not while its results are open) */
            if ((w.over || !S.human(w).cells.length) && !isOpen()) restart();
            return;
        }
        if (cmd.t === 'spectate') return;
        /* the window is open: moves, splits and feeds are dropped (they would all fire on resume);
         * a finished run takes none either (only spawn above starts it again) */
        if (ses.paused || w.over) return;
        S.input(w, cmd);
    }
    /* one wake of run's timer: nothing once another session (a restart) or none replaced it, also
     * between the packets of its frame (a listener inside handleMessage may restart or stop it) */
    /** @param {PrSession} run */
    function loop(run: PrSession) {
        if (ses !== run || !run.w || !run.view) return;
        var w = run.w, view = run.view;
        var now = performance.now(), dt = now - run.last;
        run.acc += dt > 0 && isFinite(dt) ? dt : 0;
        run.last = now;
        if (run.paused || w.over) {
            run.acc = 0;
            if (run.splitMeter) { run.splitMeter.lastMs = 0; run.splitMeter.windowTs.length = 0; }
            /* an empty update twice a second keeps the client's world "alive" */
            if (now - run.idleAt > 500) {
                run.idleAt = now;
                var ip = S.encodeFrame(w, view);
                for (var j = 0; j < ip.length && ses === run; j++) feed(ip[j], run);
            }
            return;
        }
        /* #129: autoplay on at any time of this run (before the steps whose frames it acts on): the
         * run is assisted, kept for the run (a new run is a new session) */
        if (window.autoPlay === true) run.assisted = true;
        var n = 0;
        var baseStepNow = now - run.acc;
        while (run.acc >= S.TICK_MS && n < 4) {
            S.step(w);
            run.acc -= S.TICK_MS;
            n++;
            updateSplitMeter(run, S.human(w).splits, baseStepNow + n * S.TICK_MS);
        }
        if (run.acc > 200) run.acc = 0;
        if (n) {
            run.idleAt = now;
            var pk = S.encodeFrame(w, view);
            for (var i = 0; i < pk.length; i++) { feed(pk[i], run); if (ses !== run) return; }
        }
        if (ses === run && w.over && !run.done) finished(run);
    }
    /** @param {PrSession} run @param {number} splits @param {number} now */
    function updateSplitMeter(run: PrSession, splits: number, now: number) {
        if (!run.splitMeter) run.splitMeter = { prevCount: 0, lastMs: 0, intervalMs: null, windowTs: [] };
        var m = run.splitMeter;
        if (splits > m.prevCount) {
            var delta = Math.min(8, splits - m.prevCount);
            for (var k = 0; k < delta; k++) {
                var evTs = delta > 1 ? now : now;
                if (m.lastMs > 0) m.intervalMs = Math.max(1, Math.round(evTs - m.lastMs));
                else if (delta > 1 && k > 0) m.intervalMs = 1;
                m.lastMs = evTs;
                m.windowTs.push(evTs);
            }
            m.prevCount = splits;
        }
        while (m.windowTs.length && now - m.windowTs[0] > 2000) m.windowTs.shift();
    }
    /** @param {PrSplitMeter | undefined} m @param {number} now */
    function formatSplitCadence(m: PrSplitMeter | undefined, now: number): string {
        if (!m || m.intervalMs == null || !m.lastMs || now - m.lastMs > 2000) return '';
        while (m.windowTs.length && now - m.windowTs[0] > 2000) m.windowTs.shift();
        var sps = m.windowTs.length / 2;
        return ' \u00b7 \u26a1 ' + T('h_splitCadence', [m.intervalMs]) + (sps > 0 ? ' (' + sps.toFixed(1) + '/s)' : '');
    }
    /** @param {boolean} off */
    function setRecording(off: boolean) {
        if (off) {
            /* start() calls it with true right after making the session */
            prNeed(ses).rec = { slot: window.temporaryRecordedProtocol, live: window._lmRecLive };
            window.temporaryRecordedProtocol = null;
            lmSetRecLive(false, 'practice');
        } else if (ses && ses.rec) {
            if (window.temporaryRecordedProtocol == null) window.temporaryRecordedProtocol = ses.rec.slot;
            lmSetRecLive(!!ses.rec.live, 'practice end');
        }
    }
    /* starts a session (or restarts it: the original server stays the one to go back to) */
    /** @param {unknown} c settings in any state (sanitized below), else the window's @param {{ confirm?: boolean, keepOpen?: boolean, again?: boolean }} [opts]
     * again: restart() runs the session's own settings again; they are not written back over the
     * window's settings, which may be newer (changed meanwhile, or imported: reloadCfg) */
    function start(c: unknown, opts?: { confirm?: boolean, keepOpen?: boolean, again?: boolean }) {
        opts = opts || {};
        var l = LM();
        if (!l || typeof l.handleMessage !== 'function') return false;
        c = S.sanitizeConfig(c || cfg);
        (c as PrConfig).name = playerName();
        /* the window shows (and keeps) the settings of the run */
        if (!opts.again) {
            cfg = (c as PrConfig);
            saveCfg(cfg);
        }
        /* alive in the live game: the main player or a multibox unit (main dead, a unit still plays;
         * lmMbLiving of mb-players.js, never a Full Map tile); the main player without the multibox core.
         * A replay is not a server played on: its recorded life starts Practice at once */
        if (!ses && l.socket && !(typeof lmIsReplayConn === 'function' && lmIsReplayConn(l)) && (typeof lmMbLiving === 'function' ? lmMbLiving() > 0 : l.play) && !opts.confirm && Date.now() - leaveArmed > 6000) {
            leaveArmed = Date.now();
            toast('info', T('leave'));
            ui();
            return false;
        }
        leaveArmed = 0;
        var prev = ses ? ses.prev : null, first = !prev;
        if (ses) {
            /* a stop inside this teardown (a listener of its flush) finds no session: it ends the restart
             * (it was lost: the new run started anyway, #146 LM-B08); a teardown superseded by a connection
             * or another run started from its world flush is not made over that newer one (#146 B68) */
            var rq = restarting = { stop: 0 }, tdOk = true;
            try { tdOk = teardown(false, true); } finally { restarting = null; }
            if (!tdOk) return !!ses;
            if (rq.stop && prev) {
                if (!restorePrev(l, prev, false)) return !!ses;
                hud(false);
                overlayRemove();
                ui();
                if (rq.stop === 2) rejoinPrev(prev);
                else showMenu();
                return false;
            }
        }        if (!prev) {
            var tok = /** @type {HTMLInputElement | null} */ ((document.getElementById('server-token')) as HTMLInputElement | null);
            prev = {
                ws: l.ws, token: tok ? tok.value : '', serverType: l.serverType, integrity: l.integrity,
                connectionIntegrity: l.connectionIntegrity, gameMode: l.gameMode,
                gm: (function () { try { return String($('#gamemode').val() || ''); } catch (e) { return ''; } })(),
                /* the nick before (pnick: the practice name given to an empty one, restorePrev) */
                nick: l.playerNick, pnick: ''
            };
            /* a pending automatic reconnect or delayed join of the old connection would replace the
             * session mid-run: cancel them as connect() does for a new server, master's too (an agar.io
             * reconnect, findServer or realm retry still pending: core.connect's master._lmSupersede) */
            if (window.master && typeof window.master._lmSupersede === 'function') window.master._lmSupersede();
            if (l._reconnTimer) { clearTimeout(l._reconnTimer); l._reconnTimer = null; }
            l._reconnAttempts = 0; l._reconnStartTime = 0; l._lmReconnWs = null;
            if (l._accountDomainSwitchTimer) { clearTimeout(l._accountDomainSwitchTimer); l._accountDomainSwitchTimer = null; }
            l._connectSeq = /** @type {ConnectionGeneration} */ (((l._connectSeq || 0) + 1) as ConnectionGeneration);
            /* a replay join still pending (Replay Studio's ticket, the app's 500 ms request) never plays
             * into the session: dropped as core.disconnect drops it (RP-PENDING) */
            var rs = window.LMReplayStudio;
            if (rs && typeof rs.rejectPendingJoin === 'function') { try { rs.rejectPendingJoin(); } catch (e) { } }
            if (window.application && typeof application.cancelReplayJoin === 'function') application.cancelReplayJoin();
            try { l.closeConnection(); } catch (e) { }
            /* party bots stop as connect() stops them for a new server (ws-client.js _lmConnResetServer):
             * else the practice spawn marks them alive and its cursor steers them on the old server */
            if (typeof window._lmBotsStop === 'function') window._lmBotsStop(true);
            if (window.userBots) window.userBots.isAlive = false;
            if (tok) tok.value = '';
        }
        /* keepOpen with the window open: the run waits, paused, until it closes (as open() pauses it) */
        var run: PrSession = ses = { cfg: (c as PrConfig), prev: prev, errors: 0, acc: 0, last: performance.now(), idleAt: 0, done: false, paused: !!opts.keepOpen && isOpen(), initializing: true, sock: null, w: null, view: null, key: '', best: null, timer: 0 };
        /* The initial flush and selection emit synchronous events, before the stand-in socket
         * exists to notify teardown. Retire only this run if another connection owns the client (#146 LM-B68). */
        var startGen = l._connectSeq, startSock = l.socket;
        var startupOwned = function () {
            if (ses !== run) return false;
            if (LM() === l && l._connectSeq === startGen && l.socket === startSock) return true;
            if (run.timer) { clearInterval(run.timer); run.timer = 0; }
            if (run.sock) run.sock.readyState = 3;
            ses = null;
            P.on = false;
            /* The replacement owns connection state and recording flags; do not restore prev. */
            hud(false);
            overlayRemove();
            ui();
            return false;
        };
        setRecording(true);
        try { l.flushCellsData(); } catch (e) { }
        if (!startupOwned()) return !!ses;
        /* back to P1 through the one selection operation (an automatic why: no spawn; it calls
         * lmSetMbUnit, the one writer of the controlled unit, which sends multiboxSwap) */
        if (window.lmMbPlayers && typeof window.lmMbPlayers.selectPlayer === 'function') window.lmMbPlayers.selectPlayer(null, 'practice');
        else if (typeof window.lmSetMbUnit === 'function') window.lmSetMbUnit(0);
        if (!startupOwned()) return !!ses;
        if (window.lmMbPlayers) window.lmMbPlayers.setMainHeld(false, 'practice');
        if (!startupOwned()) return !!ses;
        l.play = false;
        l._spawnTransitGate = false;
        l.socket = run.sock = /** @type {PrSocket & WebSocket} */ ((makeSocket()) as PrSocket & WebSocket);
        startSock = l.socket;
        l.ws = PRACTICE_WS;
        l.serverType = 'private';
        l.integrity = false;
        l.connectionIntegrity = false;
        l.connectionOpened = true;
        if (typeof l._lmConnTo === 'function') l._lmConnTo('practice', 'practice start');
        if (!startupOwned()) return !!ses;
        /* entered from a Replay (playing, paused with Replay Studio closed, stopped or mid-seek): it is left
         * as a live join leaves it (world/ws-replay.js replayfunctions), once per session, now that the
         * stand-in URL is set (the Studio sees no replay and sends replayStop 'left' itself) */
        if (first && typeof lmReplayLeave === 'function') lmReplayLeave(l);
        if (!startupOwned()) return !!ses;
        l.protocolKey = 0;
        l.clientKey = null;
        window.lmSetLegendWorld(false, 'practice start');
        if (!startupOwned()) return !!ses;
        /* the server before's counts and join entrance, as a new connection (_lmConnResetServer) drops
         * them: from Expanding Land its tick rate stayed on the stats HUD (opcode 203, read without an
         * Expanding Land check) and a join entrance still running turned and scaled the Practice world */
        if (typeof l._lmClearServerCounts === 'function') l._lmClearServerCounts();
        l._elWorldEntrance = null;
        if (!startupOwned()) return !!ses;
        l.vnr = 0;
        /* an Expanding Land mode made Practice an Expanding Land client (_isExpandingLandClient): its eat
         * FX, death cinematic, shake and death UI lock (showMenu dropped); teardown restores it */
        if (l.gameMode === ':teams' || l.gameMode === ':party' || l.gameMode === ':expandingland') window.lmSetGameMode(':ffa', 'practice start');
        if (!startupOwned()) return !!ses;
        if (!l.playerNick) l.playerNick = run.prev.pnick = (c as PrConfig).name;
        run.w = /** @type {PrWorld} createWorld ran the exercise's setup, which gave ex its fields */ ((S.createWorld(c)) as PrWorld);
        if (!startupOwned()) return !!ses;
        run.view = S.createView();
        run.key = S.bestKey(c);
        var b = loadStore().best[run.key];
        run.best = b ? { s: b.s, g: b.g } : null;
        if (!startupOwned()) return !!ses;
        P.on = true;
        run.initializing = false;
        /* the timer and every frame belong to this run (loop, feed and finished check it) */
        run.timer = setInterval(function () { loop(run); }, 15);
        loop(run);
        /* a listener replaced or stopped the run during its first frame: that start / stop did the rest */
        if (!startupOwned()) return !!ses;
        hud(true);
        overlayOn();
        if (isOpen() && !opts.keepOpen) close();
        ui();
        return true;
    }
    /* the same run again; after a settings import during the session (reloadCfg) the imported
     * settings, the last ones the player chose */
    function restart() {
        if (ses && ses.reloaded) start(cfg, { confirm: true });
        else if (ses) start(ses.cfg, { confirm: true, again: true });
        else start(cfg);
    }
    /* ends the session; byClose: a new connection is already replacing the stand-in socket;
     * again: a restart follows at once */
    /* Returns false when superseded: a listener of the world flush or of the game mode change (both
     * synchronous events) started a connection or a new Practice run meanwhile. The old session's own
     * parts (timer, stand-in socket, recording) are released either way; the connection's state, the
     * server token and the HUD then belong to the newer one and are not written (#146 B68). */
    /** @param {boolean} byClose @param {boolean} [again] @returns {boolean} */
    function teardown(byClose: boolean, again?: boolean): boolean {
        if (!ses) return true;
        var l = LM(), s = ses;
        if (s.timer) { clearInterval(s.timer); s.timer = 0; }
        if (s.sock) s.sock.readyState = 3;
        setRecording(false);
        ses = null;
        P.on = false;
        var gen = l ? l._connectSeq : 0;
        /* a newer Practice run, a new connection (its generation) or another socket on the client */
        var superseded = function () { return !!ses || !!(l && (l._connectSeq !== gen || (l.socket && l.socket !== s.sock))); };
        /* superseded: this session's HUD and overlay go unless a newer Practice run has them now */
        var yieldTo = function () { if (!ses) { hud(false); overlayRemove(); } ui(); return false; };
        if (l) {
            if (s.sock && l.socket === s.sock) { l.socket = null; l.ws = null; l.connectionOpened = false; if (!byClose && typeof l._lmConnTo === 'function') l._lmConnTo('idle', 'practice end'); }
            if (!byClose && !s.initializing) {
                try { l.flushCellsData(); } catch (e) { }
            }
            if (!byClose && superseded()) return yieldTo();
            l.play = false;
            if (!again && !restorePrev(l, s.prev, byClose, superseded)) return yieldTo();        }
        if (!again) {
            hud(false); overlayRemove();
            try { if (window.application && typeof window.application._lmApplySpfxBindings === 'function') window.application._lmApplySpfxBindings(); } catch (e) { }
        }
        ui();
        return true;
    }
    /* the connection's settings of before the session back (teardown, a restart stopped in its teardown);
     * false when superseded by the game mode change (a listener started a connection or run, #146 B68) */
    /** @param {LmConnection} l @param {PrPrev} prev @param {boolean} byClose @param {() => boolean} [superseded] @returns {boolean} */
    function restorePrev(l: LmConnection, prev: PrPrev, byClose: boolean, superseded?: () => boolean): boolean {
        /* the practice name an empty nick got goes (it stayed the connection's nick after the session) */
        if (prev.pnick && l.playerNick === prev.pnick) l.playerNick = prev.nick;
        if (!byClose || l.serverType === 'private') {
            l.serverType = prev.serverType;
            l.integrity = prev.integrity;
            l.connectionIntegrity = prev.connectionIntegrity;
        }
        if (!byClose) {
            var gen = l._connectSeq, sock = l.socket;
            if (prev.gameMode && l.gameMode === ':ffa') window.lmSetGameMode(prev.gameMode, 'practice end');
            if (superseded ? superseded() : (l._connectSeq !== gen || l.socket !== sock || !!ses)) return false;
            var tok = /** @type {HTMLInputElement | null} */ ((document.getElementById('server-token')) as HTMLInputElement | null);
            if (tok && tok.value === '') tok.value = prev.token || '';
        }
        return true;
    }
    /* stop the session; rejoin: go back to the server played before. Superseded meanwhile (teardown):
     * no menu and no rejoin, the newer connection or run stays */    /** @param {boolean} rejoin */
    function stop(rejoin: boolean) {
        /* inside a restart's teardown: the restart ends there (start) */
        if (!ses && restarting) { restarting.stop = rejoin ? 2 : 1; return; }
        if (!ses) { if (rejoin) rejoinPrev(null); return; }
        var prev = ses.prev;
        if (!teardown(false)) return;
        if (rejoin) rejoinPrev(prev);
        else showMenu();
    }
    function showMenu() { try { if (window.application && application.showMenu) application.showMenu(); } catch (e) { } }
    /** @param {PrPrev | null} prev */
    function rejoinPrev(prev: PrPrev | null) {
        var app = window.application;
        if (prev && isRealWs(prev.ws) && app && app.gameServerJoin) {
            try { if (prev.gm && $('#gamemode option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === prev.gm; }).length) $('#gamemode').val(prev.gm); } catch (e) { }
            app.gameServerJoin(prev.ws);
            return;
        }
        if (typeof window._lmJoinPrevServer === 'function' && window._lmJoinPrevServer()) return;
        showMenu();
    }
    /* loop() calls it with its run, the session, whose world is over (w.result set) */
    /** @param {PrSession} run */
    function finished(run: PrSession) {
        if (!run.w) return;
        var w = run.w, r = /** @type {PrResult} */ ((w.result) as PrResult);
        run.done = true;
        /* #129 (owner decision): a run played with autoplay is no personal best: its history entry
         * is marked assisted, no best, ghost or "new best"; the results say why */
        var assisted = !!run.assisted;
        var res = S.recordRun(loadStore(true), run.key, r, w.samples, Date.now(), assisted);
        /* #212 review: a record the storage refused is said to last this session only */
        if (!saveStore(res.store) && typeof window.lmT === 'function') toast('warning', window.lmT('modules.smalltools.storageFull'));
        run.lastRun = assisted ? { r: r, best: false, prev: res.prev, assisted: true } : { r: r, best: res.best, prev: res.prev };
        if (res.best) toast('success', T('newBest') + ' ' + T('score') + ': ' + r.score);
        open();
    }
    function state() {
        if (!ses || !ses.w) return { on: false };
        var w = ses.w, h = S.human(w);
        return {
            on: true, exercise: ses.cfg.exercise, tick: w.tick, over: w.over, paused: ses.paused, done: ses.done,
            humanCells: h.cells.length, splits: h.splits, ejects: h.ejects, cells: w.cells.length, errors: ses.errors, key: ses.key, result: w.result
        };
    }

    /* ------------------------------------------------------------------ */
    /* Overlay: ghost, goals, path, aim line                               */
    /* ------------------------------------------------------------------ */
    var ov: HTMLCanvasElement | null = null;
    /* the overlay is painted in the game frame (drawRender._lmPaintFrameOverlays), not by a loop of its own */
    function overlayOn() { var dr = window.drawRender; if (dr) dr._lmPracticeOverlayFrame = drawOverlay; }
    function overlayClear() { if (ov) prNeed(ov.getContext('2d')).clearRect(0, 0, ov.width, ov.height); }
    /* leaving practice: the overlay canvas goes away (made again by the next session) */
    function overlayRemove() {
        var dr = window.drawRender;
        if (dr && dr._lmPracticeOverlayFrame === drawOverlay) dr._lmPracticeOverlayFrame = null;
        if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
        ov = null;
    }
    function paintOverlay(ctx: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, sc: number, u: number, pxMode: boolean, w: PrWorld) {
        var ex = w.ex, A = accent();
        ctx.lineWidth = 2 * u;
        if (ex.path) {
            ctx.strokeStyle = 'rgba(255,215,0,0.35)';
            ctx.setLineDash([10 * u, 8 * u]);
            ctx.beginPath();
            ex.path.forEach(function (p, i) { if (i) ctx.lineTo(sx(p.x), sy(p.y)); else ctx.moveTo(sx(p.x), sy(p.y)); });
            ctx.stroke();
            ctx.setLineDash([]);
        }
        if (ex.goals) {
            ex.goals.forEach(function (g, i) {
                if (i < ex.next) return;
                var cur = i === ex.next;
                ctx.strokeStyle = cur ? A : 'rgba(255,255,255,0.35)';
                ctx.lineWidth = (cur ? 4 : 2) * u;
                ctx.beginPath(); ctx.arc(sx(g.x), sy(g.y), Math.max(8 * u, g.r * sc), 0, Math.PI * 2); ctx.stroke();
                ctx.fillStyle = ctx.strokeStyle;
                ctx.font = 'bold ' + (pxMode ? (16 * u).toFixed(3) : String(Math.round(16 * u))) + 'px sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(String(i + 1), sx(g.x), sy(g.y));
            });
        }
        /* virus drill: the line the shot has to fly */
        if (ex.targetP && w.cfg.exercise === 'virus' && ex.phase === 'play') {
            var t = ex.targetP.cells[0], v = null;
            for (var i = 0; i < w.cells.length; i++) if (w.cells[i].k === S.K_VIRUS && !w.cells[i].shot) { v = w.cells[i]; break; }
            if (t && v) {
                ctx.strokeStyle = 'rgba(255,255,255,0.3)';
                ctx.setLineDash([6 * u, 6 * u]);
                ctx.beginPath(); ctx.moveTo(sx(v.x), sy(v.y)); ctx.lineTo(sx(t.x), sy(t.y)); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = 'rgba(255,255,255,0.8)';
                ctx.font = 'bold ' + (pxMode ? (14 * u).toFixed(3) : String(Math.round(14 * u))) + 'px sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(v.fed + ' / ' + S.VIRUS_FEED, sx(v.x), sy(v.y));
            }
        }
        /* the ghost: where the personal best run was at this moment, as large as it was */
        if (ses && ses.best && ses.best.g && ses.best.g.length) {
            var tick = w.tick + Math.min(1, ses.acc / S.TICK_MS);
            var g = S.ghostAt(ses.best.g, tick);
            if (g) {
                var gr = Math.max(6 * u, S.radius(g.m) * sc);
                ctx.fillStyle = 'rgba(255,255,255,0.10)';
                ctx.strokeStyle = 'rgba(255,255,255,0.55)';
                ctx.setLineDash([8 * u, 6 * u]);
                ctx.beginPath(); ctx.arc(sx(g.x), sy(g.y), gr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = 'rgba(255,255,255,0.75)';
                ctx.font = 'bold ' + (pxMode ? (12 * u).toFixed(3) : String(Math.round(12 * u))) + 'px sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(T('pbShort', [Math.round(g.m)]), sx(g.x), sy(g.y));
            }
        }
    }
    function drawOverlay() {
        if (!ses || !ses.w) { overlayClear(); return; }
        var dr = window.drawRender;
        if (!dr) return;
        /* #142: draw natively into PixiJS FX layer 3 ('under', same order as the bridge extras) when active,
         * avoiding a full-screen DOM overlay canvas allocation and per-frame bridge texture upload. */
        var pxCtx = typeof dr._lmPixiCtxFor === 'function' ? dr._lmPixiCtxFor(3) : null;
        if (pxCtx) {
            if (ov) {
                if (ov.parentNode) ov.parentNode.removeChild(ov);
                ov = null;
            }
            var w = ses.w, u = 1 / Math.max(dr.scale || 1, 1e-4);
            var id = function (v: number) { return v; };
            var paintPx = function (c: CanvasRenderingContext2D) {
                c.save();
                try {
                    c.setTransform(1, 0, 0, 1, 0, 0);
                    c.globalAlpha = 1;
                    c.globalCompositeOperation = 'source-over';
                    c.setLineDash([]);
                    c.lineCap = 'butt';
                    c.lineJoin = 'miter';
                    paintOverlay(c, id, id, 1, u, true, w);
                } finally {
                    c.restore();
                }
            };
            if (!(typeof dr._lmPixiFeature === 'function' && dr._lmPixiFeature(pxCtx, paintPx))) paintPx(pxCtx as unknown as CanvasRenderingContext2D);
            return;
        }
        var game = document.getElementById('canvas');
        if (!game) return;
        var ui = /** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi);
        ov = prNeed(ui.ensureOverlayCanvas)(game, ov, 'lm-pr-overlay');
        var r = game.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        var ctx = prNeed(ui.prepareOverlayCanvas)(ov, r, dpr);
        var k = (r.width / (dr.canvasWidth || r.width || 1)) * dpr, sc = (dr.scale || 1) * k;
        /** @param {number} x */
        var sx = function (x: number) { return ((x - dr.camX) * dr.scale + (dr.canvasWidth || r.width) / 2) * k; };
        /** @param {number} y */
        var sy = function (y: number) { return ((y - dr.camY) * dr.scale + (dr.canvasHeight || r.height) / 2) * k; };
        paintOverlay(ctx, sx, sy, sc, dpr, false, ses.w);
    }

    /* ------------------------------------------------------------------ */
    /* HUD: exercise, progress, current vs best mass graph, quick buttons  */
    /* ------------------------------------------------------------------ */
    var H: PrHud | null = null, hudTimer = 0;
    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} [css] @param {string | null} [text] @param {Record<string, string>} [attrs] @returns {HTMLElementTagNameMap[K]} */
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string | null, attrs?: Record<string, string>): HTMLElementTagNameMap[K] {
        return prNeed(prNeed(window.LM && window.LM.ui).el)(tag, css, text, attrs);
    };
    /** @param {PrLabel} label @param {PrLabel} title @param {(e: MouseEvent) => void} fn @param {string} [css] */
    function btn(label: PrLabel, title: PrLabel, fn: (e: MouseEvent) => void, css?: string) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((prNeed(window.LM && window.LM.ui).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-pr-b');
        return ctl.button(label, title, fn, css);
    }
    var styled = false;
    function css() {
        if (styled) return;
        styled = true;
        /* the shared window look (LMexpress.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        var st = el('style');
        st.textContent =
            /* the HUD bar follows the HUD scale (Theme > HUD), the window the shared window size */
            '#lm-pr{font-size:var(--lm-w-fs,12px);}#lm-pr-hud{font-size:calc(12px * var(--lm-hud-scale,1));}' +
            '#lm-pr,#lm-pr-hud{line-height:1.35;font-family:inherit;touch-action:manipulation;user-select:none;-webkit-user-select:none;}' +
            '#lm-pr{color:var(--lm-tc,#e8e8e8);}#lm-pr-hud{color:var(--lm-hud-tc,#e8e8e8);}' +
            '#lm-pr *,#lm-pr-hud *{box-sizing:border-box;}' +
            /* above the phone controls (LMmobile z-index 100000-100004) so its buttons take the taps */
            '#lm-pr{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(660px,calc(100vw - 12px));max-height:calc(100vh - 12px);z-index:100005;display:flex;flex-direction:column;' + // i18n-ok: CSS
            'background:var(--lm-w-bg,var(--lm-pc,rgba(14,17,23,.96)));border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-top:3px solid var(--lm-pr-a,#01d9cc);border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);overflow:hidden;}' + // i18n-ok: CSS
            '#lm-pr .lm-pr-head{border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.15));background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,transparent) 0%,var(--lm-pc,transparent) 100%));}' +
            '#lm-pr .lm-pr-head>b{font-size:var(--lm-w-title,12px);}' +
            '#lm-pr .lm-pr-body{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:var(--lm-w-pad,4px 10px 8px);display:flex;flex-wrap:wrap;gap:8px 14px;}' +
            '#lm-pr .lm-pr-col{flex:1 1 280px;min-width:0;}' +
            '.lm-pr-b{min-height:30px;min-width:30px;padding:2px 9px;margin:0 4px 4px 0;border:1px solid rgba(255,255,255,.18);border-radius:var(--lm-radius-s,5px);background:rgba(255,255,255,.07);color:inherit;font:inherit;cursor:pointer;white-space:nowrap;}' +
            '#lm-pr .lm-pr-b{border-color:var(--lm-pc2,rgba(255,255,255,.18));background:var(--lm-w-btn,rgba(255,255,255,.05));min-height:var(--lm-w-ctl,30px);}' +
            '#lm-pr .lm-pr-b:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.16));}' +
            '.lm-pr-b:hover{background:rgba(255,255,255,.16);}' +
            '.lm-pr-b:disabled{opacity:.4;cursor:default;}' +
            '.lm-pr-b.main{border-color:var(--lm-pr-a);color:var(--lm-pr-a);font-weight:bold;}' +
            '#lm-pr select,#lm-pr input{min-height:var(--lm-w-ctl,28px);width:100%;background:var(--lm-w-field,var(--lm-pc2,#1d222b));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,5px);font:inherit;padding:2px 6px;}' +
            '#lm-pr .lm-pr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(122px,1fr));gap:4px 8px;margin:6px 0;}' +
            '#lm-pr .lm-pr-grid label{display:flex;flex-direction:column;gap:1px;font-size:var(--lm-w-fs-s,11px);opacity:.9;}' +
            '#lm-pr .lm-pr-dim{opacity:.7;font-size:var(--lm-w-fs-s,11px);}' +
            '#lm-pr .lm-pr-res div{display:flex;justify-content:space-between;gap:8px;padding:1px 0;border-bottom:1px solid rgba(255,255,255,.06);}' +
            '#lm-pr h4{margin:6px 0 3px;font-size:12px;color:var(--lm-pr-a);}' +
            '#lm-pr-hud{position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:100003;display:flex;align-items:center;gap:6px;padding:3px 4px 3px 8px;' +
            'background:var(--lm-hud-bg,rgba(14,17,23,.72));border:1px solid rgba(255,255,255,.12);border-radius:var(--lm-radius,6px);pointer-events:none;max-width:calc(100vw - 8px);}' +
            '#lm-pr-hud .lm-pr-b{pointer-events:auto;margin:0;min-height:calc(28px * var(--lm-hud-scale,1));}' +
            '#lm-pr-hud .lm-pr-t{display:flex;flex-direction:column;min-width:0;white-space:nowrap;overflow:hidden;}' +
            '@media (max-height:460px){#lm-pr{font-size:11px;}#lm-pr .lm-pr-b{min-height:28px;}#lm-pr-hud canvas{display:none;}}';
        document.head.appendChild(st);
    }
    /** @param {boolean} on */
    function hud(on: boolean) {
        /* while the bar shows (the phone's top centre column starts below it, LMmobile.js) */
        document.body.classList.toggle('lm-pr-on', on);
        if (!on) {
            if (H) H.style.display = 'none';
            if (hudTimer) { clearInterval(hudTimer); hudTimer = 0; }
            return;
        }
        css();
        if (!H) {
            H = /** @type {PrHud} */ ((el('div', '', null, { id: 'lm-pr-hud' })) as PrHud);
            L(function () { prNeed(H).dir = window.LMi18n.dir(); });
            H.style.setProperty('--lm-pr-a', 'var(--lm-hud-mc,' + accent() + ')');
            prNeed(prNeed(window.LM && window.LM.ui).shield)(H);
            var t = H.txt = el('div', '', null, { 'class': 'lm-pr-t' });
            H.l1 = el('b', 'color:var(--lm-pr-a);overflow:hidden;text-overflow:ellipsis;');
            H.l2 = el('span', 'font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;');
            t.appendChild(H.l1); t.appendChild(H.l2);
            H.appendChild(t);
            H.graph = el('canvas', 'width:120px;height:34px;flex:0 0 auto;', null, { width: '240', height: '68' });
            L(function () { prNeed(H).graph.title = T('ghost'); });
            H.appendChild(H.graph);
            H.appendChild(btn('\u2699', K('settings'), function () { toggle(); }));
            H.appendChild(btn('\u21bb', K('restart'), function () { restart(); }));
            H.appendChild(btn('\u23cf', K('backGame'), function () { stop(true); }));
            H.appendChild(btn('\u2715', K('stop'), function () { stop(false); }, 'min-width:34px;'));
            document.body.appendChild(H);
        }
        H.style.display = 'flex';
        if (!hudTimer) hudTimer = setInterval(hudTick, 250);
        hudTick();
    }
    /** @param {number} t */
    function fmtS(t: number) { return (Math.round(t * 10) / 10).toFixed(1) + ' s'; }
    /** @param {PrWorld} w */
    function hudLine(w: PrWorld) {
        var ex = w.ex, c = w.cfg, h = S.human(w), m = S.centre(h), t = S.secs(w);
        switch (c.exercise) {
            case 'split': case 'virus':
                var hits = (ex.log || []).filter(function (r) { return r.ok; }).length;
                return T('h_round') + ' ' + (ex.round || 0) + '/' + c.rounds + ' \u00b7 ' + T('r_hits') + ' ' + hits + (c.exercise === 'virus' && ex.cur ? ' \u00b7 ' + T('r_shots') + ' ' + ex.cur.ejects : '');
            case 'dodge': return T('h_goal') + ' ' + Math.min(ex.next + 1, ex.goals.length) + '/' + ex.goals.length + ' \u00b7 ' + T('r_pops') + ' ' + ex.pops + ' \u00b7 ' + fmtS(t);
            case 'path': return T('r_pellets') + ' ' + ex.eaten + '/' + ex.total + ' \u00b7 ' + fmtS(t);
            case 'escape': return T('r_survived') + ' ' + Math.floor(t) + '/' + c.duration + ' s \u00b7 ' + T('r_mass') + ' ' + (m ? Math.round(m.m) : 0);
            case 'feed': return T('r_fed') + ' ' + Math.round(ex.got) + ' \u00b7 ' + T('r_accuracy') + ' ' + (ex.shots ? Math.round(ex.got / (ex.shots * 14) * 100) : 0) + '%';
            case 'merge':
                var left = (ex.ready - w.tick) * S.TICK_MS / 1000;
                return left > 0 ? T('h_mergeIn') + ' ' + fmtS(left) : T('h_mergeNow') + ' ' + T('r_cells') + ' ' + h.cells.length;
            default: return T('r_mass') + ' ' + (m ? Math.round(m.m) : 0) + ' \u00b7 ' + T('r_kills') + ' ' + h.kills + ' \u00b7 ' + Math.floor(t) + '/' + c.duration + ' s';
        }
    }
    function hudTick() {
        /* text and graph only: nothing to see in a hidden tab (the stats line's 115 W8 U3 check);
         * the run itself is loop(), and the next tick after the tab is shown repaints */
        if (!ses || !ses.w || !H || document.hidden) return;
        var w = ses.w;
        H.l1.textContent = T('ex_' + ses.cfg.exercise) + ' \u00b7 ' + (ses.done ? T('finished') + (w.result ? ' ' + w.result.score : '') : ses.paused ? T('paused') : T('running'));
        H.l2.textContent = hudLine(w) + formatSplitCadence(ses.splitMeter, performance.now());
        drawGraph(H.graph, w.samples, ses.best && ses.best.g);
    }
    /* mass over time: this run (accent) against the personal best (white, dashed) */
    /** @param {HTMLCanvasElement} cv @param {number[]} cur @param {number[] | null} best */
    function drawGraph(cv: HTMLCanvasElement, cur: number[], best: number[] | null) {
        if (!cv || !cv.offsetWidth) return;
        var ctx = /** @type {CanvasRenderingContext2D} */ ((cv.getContext('2d')) as CanvasRenderingContext2D), W = cv.width, Hh = cv.height;
        ctx.clearRect(0, 0, W, Hh);
        var tMax = 1, mMax = 1, i;
        for (i = 0; i + 3 < cur.length; i += 4) { tMax = Math.max(tMax, cur[i]); mMax = Math.max(mMax, cur[i + 3]); }
        if (best) for (i = 0; i + 3 < best.length; i += 4) { tMax = Math.max(tMax, best[i]); mMax = Math.max(mMax, best[i + 3]); }
        /** @param {number[] | null} a @param {string} color @param {number[]} [dash] */
        var line = function (a: number[] | null, color: string, dash?: number[]) {
            if (!a || a.length < 8) return;
            ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.setLineDash(dash || []);
            ctx.beginPath();
            for (var j = 0; j + 3 < a.length; j += 4) {
                var x = a[j] / tMax * (W - 2) + 1, y = Hh - 2 - a[j + 3] / mMax * (Hh - 4);
                if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
        };
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(0, 0, W, Hh);
        line(best, 'rgba(255,255,255,0.6)', [6, 5]);
        line(cur, accent());
    }

    /* ------------------------------------------------------------------ */
    /* Window                                                              */
    /* ------------------------------------------------------------------ */
    /** @type {PrWin | null} */
    var Wn: PrWin | null = null;
    function isOpen() { return !!(Wn && Wn.style.display !== 'none'); }
    /** @param {string} key @param {HTMLElement} node */
    function field(key: string, node: HTMLElement) {
        var lab = el('label', '', null);
        var sp = el('span');
        L(function () { sp.textContent = T(key); });
        lab.appendChild(sp);
        lab.appendChild(node);
        lab.dataset['k'] = key;
        return lab;
    }
    /** @param {string} key */
    function numInput(key: string) {
        var f = S.FIELDS[key];
        var inp = el('input', '', null, { type: 'number', min: String(f.min), max: String(f.max), step: '1', inputmode: 'numeric' });
        inp.addEventListener('change', function () {
            var o: Record<string, unknown> = {}; o[key] = +inp.value;
            setCfg(o);
        });
        return inp;
    }
    /** @param {string} key @param {Array<[string | number, string]>} opts */
    function selInput(key: string, opts: Array<[string | number, string]>) {
        var s = el('select');
        /* opts: [value, text key] */
        opts.forEach(function (o) { var op = el('option'); op.value = String(o[0]); s.appendChild(op); L(function () { op.textContent = T(o[1]); }); });
        s.addEventListener('change', function () { var o: Record<string, unknown> = {}; o[key] = key === 'splitMode' ? s.value : +s.value; setCfg(o); });
        return s;
    }
    /** @param {Record<string, unknown> & { exercise?: string }} o */
    function setCfg(o: Record<string, unknown> & { exercise?: string }) {
        /** @type {Record<string, unknown>} */
        var n: Record<string, unknown> = {};
        Object.keys(cfg).forEach(function (k) { n[k] = cfg[k]; });
        Object.keys(o).forEach(function (k) { n[k] = o[k]; });
        cfg = o.exercise && o.exercise !== cfg.exercise ? S.withDefaults(n, o.exercise) : S.sanitizeConfig(n);
        saveCfg(cfg);
        ui();
    }
    function build() {
        if (Wn) return Wn;
        css();
        Wn = /** @type {PrWin} */ ((el('div', '', null, { id: 'lm-pr', role: 'dialog' })) as PrWin);
        Wn.classList.add('lm-modal-container', 'lm-w');
        L(function () { prNeed(Wn).setAttribute('aria-label', T('title')); prNeed(Wn).dir = window.LMi18n.dir(); });
        Wn.style.setProperty('--lm-pr-a', 'var(--lm-mc,' + accent() + ')');
        prNeed(prNeed(window.LM && window.LM.ui).shield)(Wn);
        /* the header stays left-to-right in Arabic too (close button on the right) */
        var head = el('div', 'display:flex;align-items:center;padding:var(--lm-w-hpad,4px 4px 4px 10px);gap:6px;flex:0 0 auto;', null, { 'class': 'lm-pr-head', dir: 'ltr' });
        var hb = el('b', 'color:var(--lm-pr-a);white-space:nowrap;flex:1 1 auto;text-transform:uppercase;letter-spacing:1px;');
        L(function () { hb.textContent = T('title'); });
        head.appendChild(hb);
        Wn.status = el('span', '', '', { 'class': 'lm-pr-dim' });
        head.appendChild(Wn.status);
        head.appendChild(btn('\u2715', K('close'), close, 'min-width:var(--lm-w-x,38px);min-height:var(--lm-w-x,30px);font-size:18px;margin:0;color:var(--lm-tc2,#eee);'));
        Wn.appendChild(head);
        var body = el('div', '', null, { 'class': 'lm-pr-body' });
        var left = el('div', '', null, { 'class': 'lm-pr-col' }), right = el('div', '', null, { 'class': 'lm-pr-col' });
        body.appendChild(left); body.appendChild(right);
        Wn.appendChild(body);
        /* exercise */
        var ex = Wn.ex = el('select');
        S.EX_IDS.forEach(function (id) { var o = el('option'); o.value = id; ex.appendChild(o); L(function () { o.textContent = T('ex_' + id); }); });
        var mb = el('option'); mb.value = 'multibox'; mb.disabled = true; ex.appendChild(mb);
        L(function () { mb.textContent = T('exLater', [T('ex_multibox')]); });
        ex.addEventListener('change', function () { if (S.EXERCISES[ex.value]) setCfg({ exercise: ex.value }); });
        left.appendChild(field('exercise', ex));
        Wn.desc = el('div', 'margin:4px 0;', '', { 'class': 'lm-pr-dim' });
        left.appendChild(Wn.desc);
        /* settings */
        var grid = Wn.grid = el('div', '', null, { 'class': 'lm-pr-grid' });
        Wn.inputs = {};
        var lv = [1, 2, 3, 4].map(function (v): [number, string] { return [v, 'lv' + v]; });
        var vd = [0, 1, 2, 3, 4].map(function (v): [number, string] { return [v, 'vd' + v]; });
        /** @param {string} key @param {HTMLInputElement | HTMLSelectElement} node */
        var add = function (key: string, node: HTMLInputElement | HTMLSelectElement) { prNeed(Wn).inputs[key] = node; grid.appendChild(field(key, node)); };
        add('splitMode', selInput('splitMode', S.SPLIT_MODES.map(function (m): [string, string] { return [m, 'sm_' + m]; })));
        add('difficulty', selInput('difficulty', lv));
        ['startMass', 'oppMass', 'bots'].forEach(function (k) { add(k, numInput(k)); });
        add('viruses', selInput('viruses', vd));
        ['mapSize', 'duration', 'rounds', 'mergeSecs', 'latency', 'seed'].forEach(function (k) { add(k, numInput(k)); });
        left.appendChild(grid);
        var row = el('div', 'display:flex;flex-wrap:wrap;');
        row.appendChild(btn(K('randomSeed'), '', function () { setCfg({ seed: 1 + Math.floor(Math.random() * 999998) }); }));
        row.appendChild(btn(K('defaults'), '', function () { cfg = S.withDefaults(cfg, cfg.exercise); saveCfg(cfg); ui(); }));
        left.appendChild(row);
        /* actions */
        var act = el('div', 'display:flex;flex-wrap:wrap;margin-top:4px;');
        Wn.startB = btn(function () { return ses ? T('restart') : T('start'); }, '', function () { if (ses) start(cfg, { confirm: true }); else start(cfg); }, '');
        Wn.startB.classList.add('main');
        Wn.stopB = btn(K('stop'), '', function () { stop(false); });
        Wn.backB = btn(K('backGame'), '', function () { stop(true); });
        act.appendChild(Wn.startB); act.appendChild(Wn.stopB); act.appendChild(Wn.backB);
        right.appendChild(act);
        Wn.warn = el('div', 'color:#ffb020;margin:2px 0 4px;display:none;');
        L(function () { prNeed(Wn).warn.textContent = T('leave'); });
        right.appendChild(Wn.warn);
        /** @param {string} k */
        var h4 = function (k: string) { var h = el('h4'); L(function () { h.textContent = T(k); }); right.appendChild(h); };
        h4('results');
        Wn.res = el('div', '', null, { 'class': 'lm-pr-res' });
        right.appendChild(Wn.res);
        h4('best');
        Wn.best = el('div', '', null, { 'class': 'lm-pr-res' });
        right.appendChild(Wn.best);
        h4('recent');
        Wn.hist = el('div', '', null, { 'class': 'lm-pr-res' });
        right.appendChild(Wn.hist);
        var off = el('div', 'margin-top:8px;', null, { 'class': 'lm-pr-dim' });
        L(function () { off.textContent = T('offline'); });
        right.appendChild(off);
        document.body.appendChild(Wn);
        return Wn;
    }
    /** @param {HTMLElement} box @param {PrResult | null | undefined} r */
    function resLines(box: HTMLElement, r: PrResult | null | undefined) {
        while (box.firstChild) box.removeChild(box.firstChild);
        if (!r) return;
        /** @param {string} a @param {unknown} b */
        var row = function (a: string, b: unknown) { var d = el('div'); d.appendChild(el('span', '', a)); d.appendChild(el('b', '', String(b))); box.appendChild(d); };
        row(T('score'), r.score + (ses && ses.lastRun && ses.lastRun.r === r && ses.lastRun.best ? ' \u2605' : ''));
        row(r.ok ? T('ok') : T('notOk'), r.reason === 'eaten' ? T('eaten') : '');
        if (ses && ses.lastRun && ses.lastRun.r === r && ses.lastRun.assisted) row(T('assisted'), '');
        (r.lines || []).forEach(function (l) { row(T('r_' + l[0]), l[1]); });
    }
    /** @param {number} t */
    function fmtDate(t: number) { try { return new Date(t).toLocaleString(); } catch (e) { return ''; } }
    function ui() {
        if (!Wn) return;
        var c = cfg;
        Wn.ex.value = c.exercise;
        Wn.desc.textContent = T('d_' + c.exercise);
        /** @type {string[]} */
        var uses: string[] = S.EXERCISES[c.exercise].uses.concat(['latency', 'seed']);
        Object.keys(Wn.inputs).forEach(function (k) {
            var inp = prNeed(Wn).inputs[k];
            /** @type {HTMLElement} */ ((inp.parentNode) as HTMLElement).style.display = uses.indexOf(k) !== -1 ? '' : 'none';
            if (document.activeElement !== inp) inp.value = String(c[k]);
        });
        Wn.startB.textContent = ses ? T('restart') : T('start');
        Wn.stopB.disabled = !ses;
        Wn.warn.style.display = !ses && leaveArmed && Date.now() - leaveArmed < 6000 ? '' : 'none';
        Wn.status.textContent = ses ? (ses.done ? T('finished') : T('paused')) + ' \u00b7 ' + T('ex_' + ses.cfg.exercise) : '';
        var key = S.bestKey(c), st = loadStore(), b = st.best[key];
        resLines(Wn.res, ses && ses.done && ses.w ? ses.w.result : (ses && ses.lastRun ? ses.lastRun.r : null));
        while (Wn.best.firstChild) Wn.best.removeChild(Wn.best.firstChild);
        if (b) {
            var d = el('div'); d.appendChild(el('span', '', fmtDate(b.t))); d.appendChild(el('b', '', b.s + (b.ok ? ' \u2713' : ''))); Wn.best.appendChild(d);
        } else Wn.best.appendChild(el('div', '', T('noBest'), { 'class': 'lm-pr-dim' }));
        while (Wn.hist.firstChild) Wn.hist.removeChild(Wn.hist.firstChild);
        st.hist.filter(function (h) { return h.k === key; }).slice(-5).reverse().forEach(function (h) {
            var d = el('div'); d.appendChild(el('span', '', fmtDate(h.t))); d.appendChild(el('b', '', h.s + (h.ok ? ' \u2713' : '') + (h.a ? ' \u00b7 ' + T('assistedMark') : ''))); prNeed(Wn).hist.appendChild(d);
        });
    }
    /* Esc closes the window wherever the focus is (it opened the
     * game menu over it); a window in front that closes on Esc takes it first (winstack.js) */
    /** @param {KeyboardEvent} e */
    function onEsc(e: KeyboardEvent) {
        /* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
        var ws = window.LMWinStack;
        /* no Ctrl, Alt or Meta with the Escape default; a bound combination closes it (DLM-R04) */
        if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e, true) : (e.key === 'Escape' || e.keyCode === 27) && !e.ctrlKey && !e.altKey && !e.metaKey) || !isOpen()) return;
        if (ws && typeof ws.escFor === 'function' && !ws.escFor(Wn, e)) return;
        e.preventDefault();
        e.stopPropagation();
        close();
    }
    function open() {
        build();
        prNeed(Wn)._lmEsc = true;
        window.addEventListener('keydown', onEsc, true);
        /* the arena waits while its settings are open (phones: the window covers the game) */
        if (ses) ses.paused = true;
        prNeed(Wn).style.display = 'flex';
        ui();
        hudTick();
    }
    function close() {
        window.removeEventListener('keydown', onEsc, true);
        if (Wn) Wn.style.display = 'none';
        if (ses) { ses.paused = false; ses.last = performance.now(); ses.acc = 0; }
        hudTick();
    }
    function toggle() { if (isOpen()) close(); else open(); }

    /* a language change: the fixed labels, then what ui() and the HUD draw */
    if (window.LMi18n && window.LMi18n.onChange) window.LMi18n.onChange(function () {
        if (ctl) ctl.refresh();
        ui();
        hudTick();
    });

    P.open = open; P.close = close; P.toggle = toggle; P.isOpen = isOpen;
    P.start = start; P.stop = stop; P.restart = restart; P.state = state;
    /* Liquid physics' clock (#126 A25, world-state.js prepareLiquidCells): the simulation time of the
     * run whose stand-in socket is lm's (its ticks, w.tick x TICK_MS: the time of the frame last fed;
     * it stands still while the run is paused or over), else null (no run, another or a closed socket) */
    P.liquidClockMs = function (lm: unknown): number | null {
        var run = ses, l = LM();
        if (!run || !run.w || !run.sock || !l || lm !== l || l.socket !== run.sock || run.sock.readyState !== 1) return null;
        var ms = run.w.tick * S.TICK_MS;
        return isFinite(ms) && ms >= 0 ? ms : null;
    };
    /* the merge timing's Practice deadline (mergetimer.js, #146 LM-COMBO-PRACTICE-MERGE): on the clock
     * of liquidClockMs, the time own cell id of the run whose stand-in socket is lm's may merge again
     * (the simulation's merge seconds and ticks, S.mergeTicks), else null (unknown) */
    P.mergeAtMs = function (lm: unknown, id: unknown): number | null {
        if (P.liquidClockMs(lm) === null || !ses || !ses.w) return null;
        var own = S.human(ses.w).cells;
        for (var i = 0; i < own.length; i++) {
            var c = own[i];
            if (c.id !== id || c.dead) continue;
            var ms = c.mergeAt * S.TICK_MS;
            return isFinite(ms) && ms >= 0 ? ms : null;
        }
        return null;
    };
    P.config = function () { return S.sanitizeConfig(cfg); };
    /* a settings import wrote lmPracticeCfg (app-menu.js _lmImportLive): read it again, or the next
     * Start writes the old settings back over it; a running session keeps its own until restart() */
    /* after an import: the configuration, and the bests read again at their next use (#212: they are exported) */
    P.reloadCfg = function () { cfg = loadCfg(); storeMem = null; storeHeld = false; if (ses) ses.reloaded = true; ui(); };
    P.run = function (action, arg) {
        if (action === 'open') open();
        else if (action === 'close') close();
        else if (action === 'start') start(arg || cfg, { confirm: true });
        else if (action === 'stop') stop(!!arg);
        else toggle();
    };
})();
