// @ts-check
/* Replay Studio for Legend Mod: a timeline with automatic bookmarks, playback at the recorded
 * speed (0.25x-4x) forwards or backwards, pause and packet-by-packet stepping, colour filters,
 * a replay library in IndexedDB and clip export (.lm). Next to the Player and the Library it shows the
 * recorded games: the Match history list (ogario.v4.js _lmMatchHistoryPaint) and their stats, the
 * Dashboard, Heatmaps, Coach and Objectives (LMexpress/modules/analytics.js LMAnalytics.paint); every game
 * is recorded (no switch) and only the latest game's replay stays in memory (the library keeps saved ones). It plays every replay: the Replay button, a replay^ server token, Death recap links and
 * ?replay= links (with ?replayStart= / ?replayEnd= packet numbers) all open it.
 *
 * Loaded the first time it is opened (window.lmReplayStudio in ogario.v4.js). The recording side
 * lives in ogario.v4.js: every recording (window.RecordedProtocol[key]) gets ._lm with the time of
 * each packet and a few samples (see window._lmRecM there). Old recordings and .lm files without
 * these times still play: their packets are spaced 40 ms apart (shown as "estimated").
 *
 * .lm files stay readable by older versions: the file is still a JSON array of packets (binary
 * strings) with the game info array last; the Studio data is one extra object at the end of
 * that info array ({lmrs: 1, ...}), which older versions never read.
 *
 * Seeking back empties the world and replays the packets from the newest complete starting point
 * (packet 0, or a "clear all" packet the playback has passed: see CARRY) up to the target, in slices
 * so the page stays responsive; forward seeks only run ahead. Playing backwards goes in such steps
 * (the packets only say what changed, so they cannot be undone one by one); it is not continuous. */
(function () {
    'use strict';
    /* Types for the check (comments only). RsFlat: flat tuples whose element type depends on the
     * position (events [ms, type letter, value], carry [packet index, kind]), which one array type
     * cannot say, so its elements are any. RsSpec: a recording's game info [date, mode, region,
     * nick, skins JSON, ...] from files, links and the page, read with typeof checks and +. */
    /** @typedef {(number | string)[]} RsFlat */
    /** @typedef {unknown[]} RsSpec */
    /** @typedef {Error & { lmBig?: boolean, lmStale?: boolean }} RsErr */
    /* a Dying Light point (cleanDl); RsDlLook: the look at a time (dlAt; t and ps added for a clip) */
    /** @typedef {{ t: number, on: number, i?: string, cy?: number, ck?: number, ps?: number }} RsDl */
    /** @typedef {{ t?: number, on: number, i?: string | undefined, cy?: number | undefined, ck?: number, ps?: number }} RsDlLook */
    /* a recording's ._lm while it records (window._lmRecM in ogario.v4.js) */
    /** @typedef {{ t: number[], s: number[], e: RsFlat, c: number[], dl?: RsDl[] | null, p?: string }} RsLive */
    /* the Studio data in memory (readSidecar, or a live recording's: live set) */
    /** @typedef {{ t: number[] | null, est: boolean, s: number[], e: RsFlat, c: number[], start: number, p?: string, dl: RsDl[] | null, live?: RsLive }} RsSide */
    /* the stored form (files, library entries): t holds deltas; older files may lack any field */
    /** @typedef {{ lmrs: number, t?: number[] | null, s?: number[], e?: RsFlat, c?: number[], start?: number, p?: string, dl?: RsDlLook[] }} RsStored */
    /** @typedef {{ s?: number[] | null, e?: RsFlat | null }} RsMarkSrc */
    /** @typedef {{ t: number, k: string, v: number, n: number }} RsMark */
    /** @typedef {{ checkpoints?: number[], carry?: RsFlat, own?: number[], compact?: boolean, isCell?: (i: number) => boolean, warmMs?: number }} RsCutOpts */
    /** @typedef {{ id: string, v: number, name: string, tags: string[], date: number, server: string, key: string, nick: string, duration: number, peakMass: number, packets: number, bytes: number, marks: number, est: boolean, clip: boolean }} RsRecord */
    /** @typedef {{ id?: string, buf: ArrayBufferLike, lens: ArrayBufferLike, spec: RsSpec, side: RsStored }} RsData */
    /** @typedef {{ packets: DataView[], spec: RsSpec, side: RsStored, key: string, name: string, tags?: string[], clip?: boolean }} RsEntryIn */
    /** @typedef {{ url: string, name: string, start?: unknown, end?: unknown }} RsUrlJob */
    /** @typedef {{ fetch: (url: string, opts: RequestInit) => Promise<Response>, done: (text: string, job: RsUrlJob, current: () => boolean) => void, fail: (e: unknown, job: RsUrlJob) => void, limit: () => number }} RsUrlOpts */
    /* window.RecordedProtocol[key]: the packets, with the Studio's fields */
    /** @typedef {DataView[] & { _lm?: RsLive, _lmSide?: RsSide, _lmLib?: string, _lmSaving?: boolean }} RsRecording */
    /** @typedef {{ key: string, arr: RsRecording, spec: RsSpec, side: RsSide, n: number, t: number[], marks: RsMark[], cps: number[], cpSet: Record<number, number>, carry: RsFlat, own: number[], cpsScan: number, marksAt: number, refAt: number, endT: number }} RsRec */
    /* the starting state of a world reset (grab): the CARRY fields of window.legendmod */
    /** @typedef {Record<string, unknown>} RsCarry */
    /** @typedef {Record<number, RsCarry | null>} RsCps */
    /** @typedef {{ target: number, resume: boolean, timer: number, from: number, rev: boolean, t0: number }} RsJob */
    /** @typedef {{ key: string, pos: number, autoplay: boolean, at: number }} RsPending */
    /** @typedef {{ driving: boolean, playing: boolean, pos: number, speed: number, dir: number, stopAt: number, baseWall: number, baseT: number, timer: number, ff: RsJob | null, pending: RsPending | null, warnCount: number, inMs: number | null, outMs: number | null, base: RsCarry | null, cpRec: RsCps | null, cpN: number, chatTo: number }} RsPlay */
    /** @typedef {HTMLDivElement & { _lmAnView?: string | null }} RsHost */
    /** @typedef {HTMLDivElement & { tabP: HTMLButtonElement, tabL: HTMLButtonElement, tabG: HTMLButtonElement, tabD: HTMLButtonElement, tabH: HTMLButtonElement, tabC: HTMLButtonElement, tabO: HTMLButtonElement, pv: HTMLDivElement, sel: HTMLSelectElement, info: HTMLSpanElement, track: HTMLDivElement, io: HTMLDivElement, fill: HTMLDivElement, marks: HTMLDivElement, headEl: HTMLDivElement, isDragging: () => boolean, time: HTMLSpanElement, revB: HTMLButtonElement, playB: HTMLButtonElement, spd: HTMLSelectElement, saveB: HTMLButtonElement, backB: HTMLButtonElement, fx: HTMLSelectElement, proto: HTMLSelectElement, chips: HTMLDivElement, lv: HTMLDivElement, q: HTMLInputElement, sort: HTMLSelectElement, mem: HTMLDivElement, list: HTMLDivElement, usage: HTMLDivElement, av: RsHost, selSig?: string, marksSig?: string, protoSig?: string }} RsWin */
    type RsFlat = (number | string)[];
    type RsSpec = unknown[];
    type RsErr = Error & { lmBig?: boolean, lmStale?: boolean };
    type RsDl = { t: number, on: number, i?: string, cy?: number, ck?: number, ps?: number };
    type RsDlLook = { t?: number, on: number, i?: string | undefined, cy?: number | undefined, ck?: number, ps?: number };
    type RsLive = { t: number[], s: number[], e: RsFlat, c: number[], dl?: RsDl[] | null, p?: string };
    type RsSide = { t: number[] | null, est: boolean, s: number[], e: RsFlat, c: number[], start: number, p?: string, dl: RsDl[] | null, live?: RsLive };
    type RsStored = { lmrs: number, t?: number[] | null, s?: number[], e?: RsFlat, c?: number[], start?: number, p?: string, dl?: RsDlLook[] };
    type RsMarkSrc = { s?: number[] | null, e?: RsFlat | null };
    type RsMark = { t: number, k: string, v: number, n: number };
    type RsCutOpts = { checkpoints?: number[], carry?: RsFlat, own?: number[], compact?: boolean, isCell?: (i: number) => boolean, warmMs?: number };
    type RsRecord = { id: string, v: number, name: string, tags: string[], date: number, server: string, key: string, nick: string, duration: number, peakMass: number, packets: number, bytes: number, marks: number, est: boolean, clip: boolean };
    type RsData = { id?: string, buf: ArrayBufferLike, lens: ArrayBufferLike, spec: RsSpec, side: RsStored };
    type RsEntryIn = { packets: DataView[], spec: RsSpec, side: RsStored, key: string, name: string, tags?: string[], clip?: boolean };
    type RsUrlJob = { url: string, name: string, start?: unknown, end?: unknown };
    type RsUrlOpts = { fetch: (url: string, opts: RequestInit) => Promise<Response>, done: (text: string, job: RsUrlJob, current: () => boolean) => void, fail: (e: unknown, job: RsUrlJob) => void, limit: () => number };
    type RsRecording = DataView[] & { _lm?: RsLive, _lmSide?: RsSide, _lmLib?: string, _lmSaving?: boolean };
    type RsRec = { key: string, arr: RsRecording, spec: RsSpec, side: RsSide, n: number, t: number[], marks: RsMark[], cps: number[], cpSet: Record<number, number>, carry: RsFlat, own: number[], cpsScan: number, marksAt: number, refAt: number, endT: number };
    type RsCarry = Record<string, unknown>;
    type RsCps = Record<number, RsCarry | null>;
    type RsJob = { target: number, resume: boolean, timer: number, from: number, rev: boolean, t0: number };
    type RsPending = { key: string, pos: number, autoplay: boolean, at: number };
    type RsPlay = { driving: boolean, playing: boolean, pos: number, speed: number, dir: number, stopAt: number, baseWall: number, baseT: number, timer: number, ff: RsJob | null, pending: RsPending | null, warnCount: number, inMs: number | null, outMs: number | null, base: RsCarry | null, cpRec: RsCps | null, cpN: number, chatTo: number };
    type RsHost = HTMLDivElement & { _lmAnView?: string | null };
    type RsWin = HTMLDivElement & { tabP: HTMLButtonElement, tabL: HTMLButtonElement, tabG: HTMLButtonElement, tabD: HTMLButtonElement, tabH: HTMLButtonElement, tabC: HTMLButtonElement, tabO: HTMLButtonElement, pv: HTMLDivElement, sel: HTMLSelectElement, info: HTMLSpanElement, track: HTMLDivElement, io: HTMLDivElement, fill: HTMLDivElement, marks: HTMLDivElement, headEl: HTMLDivElement, isDragging: () => boolean, time: HTMLSpanElement, revB: HTMLButtonElement, playB: HTMLButtonElement, spd: HTMLSelectElement, saveB: HTMLButtonElement, backB: HTMLButtonElement, fx: HTMLSelectElement, proto: HTMLSelectElement, chips: HTMLDivElement, lv: HTMLDivElement, q: HTMLInputElement, sort: HTMLSelectElement, mem: HTMLDivElement, list: HTMLDivElement, usage: HTMLDivElement, av: RsHost, selSig?: string, marksSig?: string, protoSig?: string };
    if (window._lmReplayStudioLoaded) return;
    window._lmReplayStudioLoaded = true;

    /* ------------------------------------------------------------------ */
    /* Pure helpers (unit tested: developers/tests/replaystudio.js)        */
    /* ------------------------------------------------------------------ */

    var EST_MS = 40;                  /* packet spacing assumed for recordings without times */
    var MAX_PACKETS = 200000;
    var MAX_SPAN = 24 * 3600 * 1000;  /* longest believable recording */
    var EV_TYPES = 'dskvpf';
    /* Size budgets for replays read from .lm files and ?replay= links (lib.LIMITS; scripts may
     * change them). A recording stops at 90000 packets or 100 MiB of packets (lmRecRoom in
     * ogario.v4.js); older versions had no byte limit, hence the room above that. A .lm file is
     * 2 to 6 times its packet bytes (3.7 for extras/jim.lm, about 2.1 for compressed agar.io
     * packets, 6 when every byte is a control byte written as \u00XX), so a 100 MiB recording is
     * a file of about 200-370 MiB; 512 MiB is also about the longest text a browser tab holds. */
    var LIMITS = {
        packets: MAX_PACKETS,          /* packets in one replay */
        packetBytes: 4 * 1048576,      /* one packet (a live WebSocket message is far smaller) */
        bytes: 256 * 1048576,          /* all packets of one replay together */
        fileBytes: 512 * 1048576       /* a .lm file, or a link's download, as text */
    };
    /** @param {string} what @returns {RsErr} */
    function limitErr(what: string): RsErr { var e = /** @type {RsErr} */ ((new Error('replay too large: ' + what)) as RsErr); e.lmBig = true; return e; }
    /** @returns {RsErr} */
    function staleErr(): RsErr { var e = /** @type {RsErr} */ ((new Error('replaced by a newer request')) as RsErr); e.lmStale = true; return e; }

    /** @param {unknown} v @returns {v is number} */
    function isNum(v: unknown): v is number { return typeof v === 'number' && isFinite(v); }

    /* absolute times -> whole-ms deltas (smaller in JSON) */
    /** @param {number[]} t @param {number} [n] @returns {number[]} */
    function encodeTimes(t: number[], n?: number): number[] {
        n = n == null ? t.length : Math.min(n, t.length);
        var out = new Array(n), prev = 0;
        for (var i = 0; i < n; i++) {
            var v = +t[i];
            if (!isNum(v) || v < prev) v = prev;
            v = Math.round(v);
            out[i] = v - prev;
            prev = v;
        }
        return out;
    }
    /* deltas -> absolute times; null when they do not fit n packets or are not valid */
    /** @param {unknown} d deltas from a file or library entry (untrusted) @param {number} n @returns {number[] | null} */
    function decodeTimes(d: unknown, n: number): number[] | null {
        if (!Array.isArray(d) || d.length !== n) return null;
        var out = new Array(n), acc = 0;
        for (var i = 0; i < n; i++) {
            var v = d[i];
            if (!isNum(v) || v < 0) return null;
            acc += v;
            if (acc > MAX_SPAN) return null;
            out[i] = acc;
        }
        return out;
    }
    /* live times (may lag the packets by one while a packet is handled): non-decreasing copy
     * of the first n entries, or null when too many are missing (then estimate). */
    /** @param {ArrayLike<number | undefined> | null | undefined} t @param {number} n @returns {number[] | null} */
    function cleanTimes(t: ArrayLike<number | undefined> | null | undefined, n: number): number[] | null {
        if (!t || !n) return null;
        var out = new Array(n), prev = 0, bad = 0;
        for (var i = 0; i < n; i++) {
            var v = t[i];
            if (!isNum(v)) { bad++; v = prev; }
            if (v < prev) v = prev;
            out[i] = v;
            prev = v;
        }
        return bad > Math.max(2, n * 0.02) ? null : out;
    }
    /** @param {number} n @returns {number[]} */
    function estTimes(n: number): number[] {
        var out = new Array(n);
        for (var i = 0; i < n; i++) out[i] = i * EST_MS;
        return out;
    }
    /* number of packets whose time is <= ms (the playback position for that time) */
    /** @param {number[]} t @param {number} n @param {number} ms */
    function posAtTime(t: number[], n: number, ms: number) {
        var lo = 0, hi = n;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (t[mid] <= ms) lo = mid + 1; else hi = mid;
        }
        return lo;
    }
    /* first packet index whose time is >= ms */
    /** @param {number[]} t @param {number} n @param {number} ms */
    function firstAtOrAfter(t: number[], n: number, ms: number) {
        var lo = 0, hi = n;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (t[mid] < ms) lo = mid + 1; else hi = mid;
        }
        return lo;
    }
    /* newest checkpoint index <= i (cps sorted, starts with 0) */
    /** @param {number[]} cps @param {number} i */
    function checkpointBefore(cps: number[], i: number) {
        var lo = 0, hi = cps.length - 1, best = 0;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (cps[mid] <= i) { best = cps[mid]; lo = mid + 1; } else hi = mid - 1;
        }
        return best;
    }

    /* flat numeric tuples: keeps whole valid tuples only, at most max of them */
    /** @param {unknown} a stored tuples (untrusted) @param {number} stride @param {number} max @param {number} [typeAt] @returns {RsFlat} */
    function cleanFlat(a: unknown, stride: number, max: number, typeAt?: number): RsFlat {
        if (!Array.isArray(a)) return [];
        var out = [];
        for (var i = 0; i + stride <= a.length && out.length < max * stride; i += stride) {
            var ok = true;
            for (var j = 0; j < stride; j++) {
                var v = a[i + j];
                if (j === typeAt) { if (typeof v !== 'string' || v.length !== 1 || EV_TYPES.indexOf(v) === -1) { ok = false; break; } }
                else if (!isNum(v) || Math.abs(v) > 1e9) { ok = false; break; }
            }
            if (ok && a[i] >= 0) for (j = 0; j < stride; j++) out.push(a[i + j]);
        }
        return out;
    }
    /* Studio data for a file or library entry: { t (deltas), s, e, c, start } */
    /** @param {RsLive | null | undefined} meta @param {number} n @param {{ start: number }} [extra] @returns {RsStored} */
    function makeSidecar(meta: RsLive | null | undefined, n: number, extra?: { start: number }): RsStored {
        /** @type {RsStored} */
        var side: RsStored = { lmrs: 1, t: meta && meta.t ? encodeTimes(cleanTimes(meta.t, n) || estTimes(n), n) : null };
        side.s = meta && meta.s ? meta.s.slice() : [];
        side.e = meta && meta.e ? meta.e.slice() : [];
        side.c = meta && meta.c ? meta.c.slice() : [];
        if (!side.t) delete side.t;
        if (extra && extra.start > 0) side.start = extra.start;
        /* protoOk() found meta.p */
        if (protoOk(meta && meta.p)) side.p = /** @type {string} */ ((/** @type {RsLive} */ ((meta) as RsLive).p) as string);
        var dl = cleanDl(meta && meta.dl);
        if (dl.length) side.dl = dl;
        return side;
    }
    /* dl: Dying Light during the recording (window._lmRecDl in ogario.v4.js), a list of
     * { t, on, i, cy, ck, ps } in time order. Files and entries without it, or with a newer form
     * this version does not know, play with the normal look; unknown fields are dropped. */
    var DL_INTENSITIES = ['competitive', 'immersive', 'nightmare'], DL_MAX = 512;
    /** @param {unknown} a Dying Light points from a file, an entry or the page (untrusted) @returns {RsDl[]} */
    function cleanDl(a: unknown): RsDl[] {
        /** @type {RsDl[]} */
        var out: RsDl[] = [];
        if (!Array.isArray(a)) return out;
        for (var i = 0, lastT = 0; i < a.length && out.length < DL_MAX; i++) {
            var o = a[i];
            if (!o || typeof o !== 'object' || Array.isArray(o) || !isNum(o.t) || o.t < lastT || o.t > 1e9) continue;
            lastT = o.t;
            if (!o.on) { out.push({ t: o.t, on: 0 }); continue; }
            /** @type {RsDl} */
            var e: RsDl = { t: o.t, on: 1, i: DL_INTENSITIES.indexOf(o.i) !== -1 ? o.i : 'immersive', cy: o.cy === 0 || o.cy === false ? 0 : 1 };
            if (isNum(o.ck) && o.ck >= 0 && o.ck <= 1e10) {
                e.ck = Math.round(o.ck);
                if (o.ps) e.ps = 1;
            }
            out.push(e);
        }
        return out;
    }
    /* Dying Light at ms of the recording: null (normal look) or { on: 1, i, cy, ck } with the
     * director's clock moved on to ms (ck absent when it was not recorded) */
    /** @param {RsDl[] | null | undefined} dl @param {number} ms @returns {RsDlLook | null} */
    function dlAt(dl: RsDl[] | null | undefined, ms: number): RsDlLook | null {
        var e = null;
        for (var i = 0; dl && i < dl.length && dl[i].t <= ms; i++) e = dl[i];
        if (!e || !e.on) return null;
        /** @type {RsDlLook} */
        var r: RsDlLook = { on: 1, i: e.i, cy: e.cy };
        if (e.ck != null) r.ck = e.ck + (e.ps ? 0 : Math.max(0, ms - e.t));
        return r;
    }
    /* the part of dl for a clip from fromT to toT, times from base: the state at fromT first */
    /** @param {RsDl[] | null | undefined} dl @param {number} base @param {number} fromT @param {number} toT @returns {RsDlLook[]} */
    function cutDl(dl: RsDl[] | null | undefined, base: number, fromT: number, toT: number): RsDlLook[] {
        var out = /** @type {RsDlLook[]} */ (([]) as RsDlLook[]), s = dlAt(dl, fromT), last = null;
        for (var i = 0; dl && i < dl.length && dl[i].t <= fromT; i++) last = dl[i];
        if (s) {
            s.t = Math.max(0, fromT - base);
            if (last && last.ps) s.ps = 1;
            out.push(s);
        }
        for (i = 0; dl && i < dl.length; i++) {
            var e = dl[i];
            if (e.t <= fromT || e.t > toT) continue;
            var c = /** @type {RsDlLook} */ (({}) as RsDlLook);
            /* a copy field by field (the fields cleanDl kept) */
            for (var k in e) /** @type {Record<string, unknown>} */ ((c) as Record<string, unknown>)[k] = /** @type {Record<string, unknown>} */ ((e) as Record<string, unknown>)[k];
            c.t = e.t - base;
            out.push(c);
        }
        return out;
    }
    /* p: the protocol of the server the packets came from (legendmod.serverType when it was
     * recorded, one of window.LM_REPLAY_PROTOCOLS in ogario.v4.js). Not the replay connection,
     * which is never the original server. Files without it (older ones) guess it from the name. */
    /** @param {unknown} p @returns {p is string} */
    function protoOk(p: unknown): p is string {
        /* as strings: any text is looked up */
        /** @type {readonly string[] | undefined} */
        var list: readonly string[] | undefined = window.LM_REPLAY_PROTOCOLS;
        return typeof p === 'string' && !!list && list.indexOf(p) !== -1;
    }
    /* validates an untrusted sidecar (files can come from links); returns
     * { t: absolute times or null, est, s, e, c, start, p, dl } */
    /** @param {unknown} o a Studio object from a file, link or entry (untrusted JSON, checked field by field) @param {number} n @returns {RsSide} */
    function readSidecar(o: unknown, n: number): RsSide {
        /** @type {RsSide} */
        var r: RsSide = { t: null, est: true, s: [], e: [], c: [], start: 0, p: '', dl: [] };
        if (!o || typeof o !== 'object' || Array.isArray(o) || (o as Record<string, unknown>).lmrs !== 1) return r;
        var t = decodeTimes((o as Record<string, unknown>).t, n);
        if (t) { r.t = t; r.est = false; }
        r.s = cleanFlat((o as Record<string, unknown>).s, 4, 100000) as number[];
        r.e = cleanFlat((o as Record<string, unknown>).e, 3, 60000, 1);
        r.c = cleanFlat((o as Record<string, unknown>).c, 3, 150000) as number[];
        if (Number.isInteger((o as Record<string, unknown>).start) && ((o as Record<string, unknown>).start as number) > 0 && ((o as Record<string, unknown>).start as number) < n) r.start = (o as Record<string, unknown>).start as number;
        if (protoOk((o as Record<string, unknown>).p)) r.p = (o as Record<string, unknown>).p as string;
        r.dl = cleanDl((o as Record<string, unknown>).dl);
        return r;
    }
    /* readSidecar's form (an in-memory recording) back to the stored form */
    /** @param {RsSide} rs @param {number} n @returns {RsStored} */
    function sideOut(rs: RsSide, n: number): RsStored {
        /** @type {RsStored} */
        var o: RsStored = { lmrs: 1, s: rs.s || [], e: rs.e || [], c: rs.c || [] };
        if (rs.t && !rs.est) o.t = encodeTimes(rs.t, n);
        if (rs.start > 0) o.start = rs.start;
        if (protoOk(rs.p)) o.p = rs.p;
        if (rs.dl && rs.dl.length) o.dl = cleanDl(rs.dl);
        return o;
    }
    /** @param {unknown} spec */
    function findSidecar(spec: unknown) {
        if (!Array.isArray(spec)) return null;
        for (var i = spec.length - 1; i >= 0; i--) {
            var o = spec[i];
            if (o && typeof o === 'object' && !Array.isArray(o) && o.lmrs === 1) return o;
        }
        return null;
    }

    /* Bookmarks from the samples and events (times in ms from the recording start). */
    /** @param {RsMarkSrc} side @param {{ endT?: number }} [opts] @returns {RsMark[]} */
    function detectBookmarks(side: RsMarkSrc, opts?: { endT?: number }): RsMark[] {
        opts = opts || {};
        var e = side.e || [], s = side.s || [], marks = /** @type {RsMark[]} */ (([]) as RsMark[]);
        var endT = isNum(opts.endT) ? opts.endT : Infinity;
        /** @param {string} type */
        var ev = function (type: string) {
            var out = [];
            for (var i = 0; i + 2 < e.length; i += 3) if (e[i + 1] === type && (e[i] as number) <= endT) out.push([e[i] as number, e[i + 2] as number]);
            /* recorded in order; a file may not be */
            return out.sort(function (a, b) { return a[0] - b[0]; });
        };
        /* events of one type close together are one bookmark */
        /** @param {number[][]} list @param {number} gap @param {string} kind @param {number} minN */
        var group = function (list: number[][], gap: number, kind: string, minN: number) {
            var cur = /** @type {{ t: number, last: number, v: number, n: number } | null} */ ((null) as { t: number, last: number, v: number, n: number } | null);
            list.forEach(function (x) {
                if (cur && x[0] - cur.last <= gap) { cur.n++; cur.v += x[1]; cur.last = x[0]; return; }
                if (cur && cur.n >= minN) marks.push({ t: cur.t, k: kind, v: cur.v, n: cur.n });
                cur = { t: x[0], last: x[0], v: x[1], n: 1 };
            });
            if (cur && cur.n >= minN) marks.push({ t: cur.t, k: kind, v: cur.v, n: cur.n });
        };
        var deaths = ev('d');
        deaths.forEach(function (d) { marks.push({ t: d[0], k: 'death', v: d[1], n: 1 }); });
        var kills = ev('k');
        group(kills, 1500, 'kill', 1);
        var viruses = ev('v');
        group(viruses, 1000, 'virus', 1);
        /* big split: a burst of 2+ splits within 350 ms (double split or more) */
        var splits = ev('p'), feeds = ev('f'), cur = /** @type {{ t: number, n: number } | null} */ ((null) as { t: number, n: number } | null);
        var flushSplit = function () { if (cur && cur.n >= 2) marks.push({ t: cur.t, k: 'split', v: cur.n, n: cur.n }); };
        splits.forEach(function (x) {
            if (cur && x[0] - cur.t <= 350) { cur.n += Math.max(1, x[1]); return; }
            flushSplit();
            cur = { t: x[0], n: Math.max(1, x[1]) };
        });
        flushSplit();
        /** @param {number[][]} list @param {number} t @param {number} before @param {number} after */
        var near = function (list: number[][], t: number, before: number, after: number) {
            for (var i = 0; i < list.length; i++) if (list[i][0] >= t - before && list[i][0] <= t + after) return true;
            return false;
        };
        var splitMarks = marks.filter(function (m) { return m.k === 'split'; }).map(function (m) { return [m.t]; });
        /* from the samples: cells jump (splits not sent by this client), 1st place, big loss/gain */
        var prev = null, maxWin = [], wasFirst = false, lostFirstAt = -Infinity, lossCool = -Infinity, gainCool = -Infinity;
        var noKillEvents = !kills.length;
        for (var i = 0; i + 3 < s.length; i += 4) {
            var t = s[i], m = s[i + 1], c = s[i + 2], pos = s[i + 3];
            if (t > endT) break;
            if (prev && t - prev.t <= 700 && c - prev.c >= 6 && !near(splitMarks, t, 1000, 1000) && !near(viruses, t, 700, 100)) {
                marks.push({ t: prev.t, k: 'split', v: c, n: c - prev.c });
                splitMarks.push([prev.t]);
            }
            if (pos === 1 && !wasFirst && t - lostFirstAt >= 5000) marks.push({ t: t, k: 'top1', v: m, n: 1 });
            if (pos === 1) wasFirst = true;
            else if (wasFirst) { wasFirst = false; lostFirstAt = t; }
            /* window of the last 2 s */
            while (maxWin.length && t - maxWin[0][0] > 2000) maxWin.shift();
            var hi = 0, lo = Infinity;
            for (var w = 0; w < maxWin.length; w++) { if (maxWin[w][1] > hi) hi = maxWin[w][1]; if (maxWin[w][1] < lo) lo = maxWin[w][1]; }
            if (m > 0 && hi - m >= 300 && m <= hi * 0.65 && t >= lossCool && !near(feeds, t, 2000, 0)) {
                marks.push({ t: t, k: 'loss', v: hi - m, n: 1 });
                lossCool = t + 3000;
            }
            if (noKillEvents && lo !== Infinity && m - lo >= 200 && m >= lo * 1.3 && t >= gainCool && !near(viruses, t, 1000, 200)) {
                marks.push({ t: t, k: 'gain', v: m - lo, n: 1 });
                gainCool = t + 3000;
            }
            maxWin.push([t, m]);
            prev = { t: t, m: m, c: c };
        }
        /* a loss right before a death is part of that death */
        marks = marks.filter(function (mk) {
            if (mk.k !== 'loss') return true;
            return !deaths.some(function (d) { return d[0] >= mk.t && d[0] - mk.t <= 1500; });
        });
        marks.sort(function (a, b) { return a.t - b.t; });
        return marks;
    }
    /** @param {RsMarkSrc} side */
    function peakMass(side: RsMarkSrc) {
        var p = 0, s = side.s || [], e = side.e || [], i;
        for (i = 1; i < s.length; i += 4) if (s[i] > p) p = s[i];
        for (i = 0; i + 2 < e.length; i += 3) if (e[i + 1] === 'd' && (e[i + 2] as number) > p) p = e[i + 2] as number;
        return Math.round(p);
    }

    /* What a packet (a DataView, opened if compressed) gives a clip that starts later (cutInterval
     * carry): its kind, '' for none. A "clear all" keeps these and servers send them again only
     * when they change, so the newest one of each kind before the clip goes with it: the map border
     * (64; 'bg' the handshake one with the game type, 'bf' a full agar.io border, which comes only
     * at the handshake, 'b' the others, such as agar.io's view rects or Expanding Land's tier
     * changes), the Expanding Land beacon (240 'LW', else it is read as a private server), the
     * leaderboard (49, 53, 54), the team pie (50), the camera (17) and the Expanding Land map event
     * (200 'me', its zone): only in an Expanding Land recording (el: its beacon came before), since
     * opcode 200 is also Agar2's and Imsolo's shop reply, an 11-byte header and JSON of any length. */
    /** @param {DataView} d @param {boolean} [el] an Expanding Land beacon came earlier in the recording */
    function carryKind(d: DataView, el?: boolean) {
        try {
            var n = d.byteLength, op = d.getUint8(0);
            if (op === 64) {
                if (n < 33) return '';
                var w = d.getFloat64(17, true) - d.getFloat64(1, true), h = d.getFloat64(25, true) - d.getFloat64(9, true);
                if (n >= 37) { var gt = d.getUint32(33, true); if (gt === 0 || gt === 1) return 'bg'; }
                return w > 14000 && h > 14000 ? 'bf' : 'b';
            }
            if (op === 240) return n >= 3 && d.getUint8(1) === 0x4C && d.getUint8(2) === 0x57 ? 'el' : '';
            if (op === 49 || op === 53 || op === 54) return 'lb';
            if (op === 50) return 'pie';
            if (op === 17) return 'cam';
            if (op === 200) return el && n >= 42 ? 'me' : '';
        } catch (e) { }
        return '';
    }
    /* Cut packets [a, b) (indices) for a clip. The world state at a depends on what came
     * before, so the clip starts at the newest world reset <= a (checkpoint). Compact mode
     * leaves out cell updates (isCell) older than warmMs before a: the cells come back with
     * the warm-up packets; names sent only once long before may be missing in such a clip.
     * carry: [index, kind, ...] of the recording in packet order (carryKind); the newest packet
     * of each kind before that checkpoint comes first, at time 0, so the clip has the border,
     * leaderboard and camera the recording had there. own: packet indices before that checkpoint
     * that come first too (the opcode 32 of each own cell living there, which an Expanding Land
     * resync's "clear all" keeps: makeClip).
     * Returns { idx: kept original indices, times (rebased), start: playback position, base }. */
    /** @param {number[]} times @param {number} a @param {number} b @param {RsCutOpts} [opts] */
    function cutInterval(times: number[], a: number, b: number, opts?: RsCutOpts) {
        opts = opts || {};
        var n = times.length;
        a = Math.max(0, Math.min(n - 1, a | 0));
        b = Math.max(a + 1, Math.min(n, b | 0));
        var cps = opts.checkpoints && opts.checkpoints.length ? opts.checkpoints : [0];
        var p = checkpointBefore(cps, a);
        var warm = isNum(opts.warmMs) ? opts.warmMs : 10000;
        var w = Math.max(p, Math.min(a, firstAtOrAfter(times, n, times[a] - warm)));
        var idx = [], i;
        /* cy: null only when the loop below does not run (i starts at -1) */
        var cy = /** @type {RsFlat} */ ((p > 0 && Array.isArray(opts.carry) ? opts.carry : null) as RsFlat), seen = /** @type {Record<string, number>} */ (({}) as Record<string, number>);
        for (i = cy ? cy.length - 2 : -1; i >= 0; i -= 2) {
            if (!((cy[i] as number) < p) || !cy[i + 1] || seen[cy[i + 1] as string]) continue;
            seen[cy[i + 1] as string] = 1;
            idx.push(cy[i] as number);
        }
        if (p > 0 && Array.isArray(opts.own)) {
            for (i = 0; i < opts.own.length; i++) if (opts.own[i] < p && idx.indexOf(opts.own[i]) === -1) idx.push(opts.own[i]);
        }
        /* in packet order */
        idx.sort(function (x, y) { return x - y; });
        for (i = p; i < w; i++) if (!opts.compact || !opts.isCell || !opts.isCell(i)) idx.push(i);
        for (i = w; i < b; i++) idx.push(i);
        var base = opts.compact ? times[w] : times[p];
        var nt = idx.map(function (j) { return Math.max(0, times[j] - base); });
        var start = 0;
        while (start < idx.length && idx[start] < a) start++;
        return { idx: idx, times: nt, start: start, base: base, endT: times[b - 1] };
    }
    /* samples/events/cursor of the clip span, rebased */
    /** @param {RsSide} side @param {number} base @param {number} fromT @param {number} toT */
    function cutSide(side: RsSide, base: number, fromT: number, toT: number) {
        /** @param {RsFlat} a @param {number} stride @returns {RsFlat} */
        var f = function (a: RsFlat, stride: number): RsFlat {
            var out = [];
            for (var i = 0; i + stride <= (a || []).length; i += stride) {
                if ((a[i] as number) < fromT || (a[i] as number) > toT) continue;
                out.push((a[i] as number) - base);
                for (var j = 1; j < stride; j++) out.push(a[i + j]);
            }
            return out;
        };
        return { s: f(side.s, 4) as number[], e: f(side.e, 3), c: f(side.c, 3) as number[], dl: cutDl(side.dl || (side.live && side.live.dl), base, fromT, toT) };
    }

    /* Library entries (metadata only; the packets are stored separately) */
    /** @param {unknown} v @param {number} max */
    function cleanText(v: unknown, max: number) {
        return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
    }
    /** @param {unknown} r a stored or new entry (untrusted, checked field by field) @returns {RsRecord | null} */
    function validateRecord(r: unknown): RsRecord | null {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
        if (typeof (r as Record<string, unknown>).id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test((r as Record<string, unknown>).id as string)) return null;
        if (!isNum((r as Record<string, unknown>).date) || ((r as Record<string, unknown>).date as number) <= 0) return null;
        if (!Number.isInteger((r as Record<string, unknown>).packets) || ((r as Record<string, unknown>).packets as number) < 1 || ((r as Record<string, unknown>).packets as number) > MAX_PACKETS) return null;
        var tags = Array.isArray((r as Record<string, unknown>).tags) ? (r as Record<string, unknown>).tags as unknown[] : [];
        /** @type {RsRecord} */
        var out: RsRecord = {
            id: (r as Record<string, unknown>).id as string,
            v: 1,
            name: cleanText((r as Record<string, unknown>).name, 80) || 'Replay', // i18n-ok: stored default name of a library entry (data, not UI)
            tags: [],
            date: (r as Record<string, unknown>).date as number,
            server: cleanText((r as Record<string, unknown>).server, 200),
            key: cleanText((r as Record<string, unknown>).key, 300),
            nick: cleanText((r as Record<string, unknown>).nick, 60),
            duration: isNum((r as Record<string, unknown>).duration) && ((r as Record<string, unknown>).duration as number) >= 0 ? Math.min((r as Record<string, unknown>).duration as number, MAX_SPAN) : 0,
            peakMass: isNum((r as Record<string, unknown>).peakMass) && ((r as Record<string, unknown>).peakMass as number) >= 0 ? Math.round(Math.min((r as Record<string, unknown>).peakMass as number, 1e9)) : 0,
            packets: (r as Record<string, unknown>).packets as number,
            bytes: isNum((r as Record<string, unknown>).bytes) && ((r as Record<string, unknown>).bytes as number) >= 0 ? (r as Record<string, unknown>).bytes as number : 0,
            marks: Number.isInteger((r as Record<string, unknown>).marks) && ((r as Record<string, unknown>).marks as number) >= 0 ? (r as Record<string, unknown>).marks as number : 0,
            est: !!(r as Record<string, unknown>).est,
            clip: !!(r as Record<string, unknown>).clip
        };
        for (var i = 0; i < tags.length && out.tags.length < 10; i++) {
            var tg = cleanText(tags[i], 24).toLowerCase();
            if (tg && out.tags.indexOf(tg) === -1) out.tags.push(tg);
        }
        return out;
    }
    /** @param {unknown} text @returns {string[]} */
    function parseTags(text: unknown): string[] {
        return String(text || '').split(/[,;#]+/).map(function (x) { return cleanText(x, 24).toLowerCase(); }).filter(Boolean).slice(0, 10);
    }
    /** @param {RsRecord[]} list @param {string} how */
    function sortRecords(list: RsRecord[], how: string) {
        var f = /** @type {Record<string, (a: RsRecord, b: RsRecord) => number>} */ (({
            old: function (a, b) { return a.date - b.date; },
            name: function (a, b) { return a.name.localeCompare(b.name); },
            duration: function (a, b) { return b.duration - a.duration; },
            mass: function (a, b) { return b.peakMass - a.peakMass; },
            size: function (a, b) { return b.bytes - a.bytes; }
        }) as Record<string, (a: RsRecord, b: RsRecord) => number>)[how] || function (a, b) { return b.date - a.date; };
        return list.slice().sort(f);
    }
    /** @param {RsRecord[]} list @param {string} q */
    function searchRecords(list: RsRecord[], q: string) {
        q = cleanText(q, 80).toLowerCase();
        if (!q) return list;
        var words = q.split(/\s+/);
        return list.filter(function (r) {
            var hay = (r.name + ' ' + r.server + ' ' + r.nick + ' ' + r.tags.map(function (t) { return '#' + t; }).join(' ')).toLowerCase();
            return words.every(function (w) { return hay.indexOf(w.replace(/^#/, '')) !== -1; });
        });
    }

    /* packets <-> one buffer + lengths (IndexedDB) */
    /** @param {DataView} dv */
    function viewBytes(dv: DataView) { return new Uint8Array(dv.buffer, dv.byteOffset || 0, dv.byteLength); }
    /** @param {DataView[]} list */
    function packPackets(list: DataView[]) {
        var total = 0, i;
        for (i = 0; i < list.length; i++) total += list[i] ? list[i].byteLength : 0;
        /* checked before the copy is allocated */
        if (list.length > LIMITS.packets) throw limitErr('packets');
        if (total > LIMITS.bytes) throw limitErr('bytes');
        var buf = new Uint8Array(total), lens = new Uint32Array(list.length), off = 0;
        for (i = 0; i < list.length; i++) {
            if (!list[i]) continue;
            buf.set(viewBytes(list[i]), off);
            lens[i] = list[i].byteLength;
            off += list[i].byteLength;
        }
        return { buf: buf.buffer, lens: lens.buffer };
    }
    /* each packet gets its own buffer, like live ones (some handlers read data.buffer) */
    /** @param {unknown} buf @param {unknown} lens @returns {DataView[] | null} */
    function unpackPackets(buf: unknown, lens: unknown): DataView[] | null {
        if (!(buf instanceof ArrayBuffer) || !(lens instanceof ArrayBuffer) || lens.byteLength % 4) return null;
        var L = new Uint32Array(lens), off = 0, i, sum = 0;
        /* the lengths must fit the stored bytes before any packet is copied */
        if (L.length > LIMITS.packets) return null;
        for (i = 0; i < L.length; i++) sum += L[i];
        if (sum > buf.byteLength) return null;
        var out = new Array(L.length);
        for (i = 0; i < L.length; i++) {
            if (off + L[i] > buf.byteLength) return null;
            out[i] = new DataView(buf.slice(off, off + L[i]));
            off += L[i];
        }
        return out;
    }
    /* .lm text: a JSON array of packets as binary strings, the game info array last (the layout
     * of the old replay window's files, which open here unchanged) */
    /** @param {DataView} dv */
    function binStr(dv: DataView) {
        var bytes = viewBytes(dv), out = '';
        /* apply takes a typed array as the argument list too (its declared type wants number[]) */
        for (var i = 0; i < bytes.length; i += 32768) out += /** @type {{ apply(thisArg: null, args: Uint8Array): string }} */ ((String.fromCharCode) as { apply(thisArg: null, args: Uint8Array): string }).apply(null, bytes.subarray(i, i + 32768));
        return out;
    }
    /** @param {string} str */
    function strView(str: string) {
        var n = str.length, buf = new ArrayBuffer(n), v = new Uint8Array(buf);
        for (var i = 0; i < n; i++) {
            var c = str.charCodeAt(i);
            /* every character is one byte: a bigger one means the file is not a replay (it was
             * cut to its low byte, which turned the text into other packets) */
            if (c > 255) throw new Error('packet byte ' + i + ' out of range');
            v[i] = c;
        }
        return new DataView(buf);
    }
    /* game info for a file: [date, mode, region, nick, skins JSON, ..., Studio data] */
    /** @param {unknown} spec @param {RsStored | null} [side] */
    function fileSpec(spec: unknown, side?: RsStored | null) {
        var out = [];
        (Array.isArray(spec) ? spec : []).forEach(function (v) {
            if (v && typeof v === 'object') return; /* an older Studio object */
            out.push(v);
        });
        while (out.length < 4) out.push(out.length === 0 ? Date.now() : '');
        if (out.length < 5) out.push('{}');
        if (side) out.push(side);
        return out;
    }
    /** @param {DataView[]} packets @param {unknown} spec @param {RsStored | null} [side] @returns {string[]} */
    function lmFileParts(packets: DataView[], spec: unknown, side?: RsStored | null): string[] {
        var parts = ['['];
        for (var i = 0; i < packets.length; i++) parts.push(JSON.stringify(packets[i] ? binStr(packets[i]) : ''), ',');
        parts.push(JSON.stringify(fileSpec(spec, side)), ']');
        return parts;
    }
    /** @param {string} text */
    function parseLmText(text: string) {
        if (text.length > LIMITS.fileBytes) throw limitErr('file');
        var a = JSON.parse(text);
        if (!Array.isArray(a) || a.length < 2) throw new Error('not a replay file');
        if (a.length - 1 > LIMITS.packets) throw limitErr('packets');
        var n = a.length - 1, packets = new Array(n), i, total = 0;
        /* all packets are checked before their bytes are allocated */
        for (i = 0; i < n; i++) {
            if (typeof a[i] !== 'string') throw new Error('packet ' + i + ' is not a string');
            if (a[i].length > LIMITS.packetBytes) throw limitErr('packet ' + i);
            total += a[i].length;
        }
        if (total > LIMITS.bytes) throw limitErr('bytes');
        for (i = 0; i < n; i++) packets[i] = strView(a[i]);
        var spec = Array.isArray(a[n]) ? a[n] : [];
        return { packets: packets, spec: spec, side: readSidecar(findSidecar(spec), n) };
    }

    /* ?replay= links: an http(s) address of a .lm file (https from an https page, where the
     * browser blocks http anyway) without a user name or password in it. Files on any site
     * load (links point to several), when that site allows it (CORS). { url, name } or null. */
    /** @param {string | null | undefined} raw @param {string} [page] */
    function replayUrl(raw: string | null | undefined, page?: string) {
        raw = String(raw == null ? '' : raw).trim();
        /* jimboy3100.github.io answers with a 301 that has no CORS header; www.legendmod.ml allows the load */
        raw = raw.replace(/^(https?:)?\/\/jimboy3100\.github\.io\//i, 'https://www.legendmod.ml/');
        if (!raw || raw.length > 2048 || typeof URL !== 'function') return null;
        var u;
        try { u = new URL(raw, page || undefined); } catch (e) { return null; }
        var pageHttps = !page || /^https:/i.test(page);
        if (!(u.protocol === 'https:' || (u.protocol === 'http:' && !pageHttps))) return null;
        if (u.username || u.password) return null;
        /** @param {unknown} s */
        var lmName = function (s: unknown) {
            var x;
            try { x = decodeURIComponent(String(s || '')); } catch (e) { return ''; }
            /* split gives at least one part */
            x = /** @type {string} */ ((x.split(/[\/\\]/).pop()) as string);
            return /\.lm$/i.test(x) ? x : '';
        };
        var name = lmName(u.pathname);
        /* a download address that names the file in its query (?file=match.lm) */
        if (!name && u.searchParams) u.searchParams.forEach(function (v) { if (!name) name = lmName(v); });
        if (!name) return null;
        return { url: u.href, name: cleanText(name, 100) };
    }
    /* a replay file on a Legend Mod site (or the page's own) loads by itself; one from any
     * other site is asked about first (its packets would be played and kept in the library) */
    var REPLAY_HOSTS = ['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io', 'expanding.land', 'www.expanding.land'];
    /** @param {string} url @param {string} [page] */
    function replayTrusted(url: string, page?: string) {
        var h = '', p = '';
        try { h = new URL(url).hostname.toLowerCase(); } catch (e) { return false; }
        try { p = page ? new URL(page).hostname.toLowerCase() : ''; } catch (e) { }
        return REPLAY_HOSTS.indexOf(h) !== -1 || (!!p && h === p);
    }
    /* a download's text, refused as soon as it passes max bytes (Content-Length first, then
     * while it streams); cur() false = the download was replaced: it stops */
    /** @param {Response} r @param {number} max @param {() => boolean} cur @returns {Promise<string>} */
    function readCapped(r: Response, max: number, cur: () => boolean): Promise<string> {
        /* no header: parseInt(null) is NaN, no length known */
        var len = parseInt(/** @type {string} */ ((r.headers && typeof r.headers.get === 'function' ? r.headers.get('content-length') : '') as string), 10);
        if (len > max) return Promise.reject(limitErr('download'));
        var rd = r.body && typeof r.body.getReader === 'function' && typeof TextDecoder === 'function' ? r.body.getReader() : null;
        if (!rd) return Promise.resolve(r.text()).then(function (t) { if (t.length > max) throw limitErr('download'); return t; });
        var dec = new TextDecoder('utf-8'), parts = /** @type {string[]} */ (([]) as string[]), got = 0;
        /** @param {unknown} e @returns {never} */
        var stop = function (e: unknown): never { try { /** @type {ReadableStreamDefaultReader<Uint8Array>} */ ((rd) as ReadableStreamDefaultReader<Uint8Array>).cancel(); } catch (x) { } throw e; };
        /** @type {() => Promise<string>} */
        var next: () => Promise<string> = function () {
            /* rd: checked above (no reader: r.text()) */
            return /** @type {ReadableStreamDefaultReader<Uint8Array>} */ ((rd) as ReadableStreamDefaultReader<Uint8Array>).read().then(/** @param {ReadableStreamReadResult<Uint8Array>} c */ function (c: ReadableStreamReadResult<Uint8Array>) {
                if (!cur()) return stop(staleErr());
                if (c.done) { parts.push(dec.decode()); return parts.join(''); }
                got += c.value.byteLength;
                if (got > max) return stop(limitErr('download'));
                parts.push(dec.decode(c.value, { stream: true }));
                return next();
            });
        };
        return next();
    }
    /* one link download at a time: a newer load() or cancel() makes the older one stale (its
     * result is dropped even when it still arrives) and aborts its request.
     * o: { fetch(url, opts), done(text, job, current: still the newest link), fail(error, job), limit() } */
    /** @param {RsUrlOpts} o */
    function urlLoader(o: RsUrlOpts) {
        var id = 0, ctl = /** @type {AbortController | null} */ ((null) as AbortController | null), busy = false;
        var api = {
            /** @param {RsUrlJob} job */
            load: function (job: RsUrlJob) {
                api.cancel();
                var my = id, cur = function () { return my === id; };
                ctl = typeof AbortController === 'function' ? new AbortController() : null;
                busy = true;
                /** @type {RequestInit} */
                var opt: RequestInit = { cache: 'no-store' };
                if (ctl) opt.signal = ctl.signal;
                /* started at once: the request it replaces is already aborted */
                var req;
                try { req = Promise.resolve(o.fetch(job.url, opt)); } catch (e) { req = Promise.reject(e); }
                return req.then(function (r) {
                    if (!cur()) throw staleErr();
                    if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status));
                    return readCapped(r, o.limit(), cur);
                }).then(function (text) {
                    if (!cur()) return false;
                    busy = false; ctl = null;
                    o.done(text, job, cur);
                    return true;
                }).catch(function (e) {
                    if (!cur() || (e && (e.name === 'AbortError' || e.lmStale))) return false;
                    busy = false; ctl = null;
                    o.fail(e, job);
                    return false;
                });
            },
            cancel: function () {
                id++;
                if (ctl) { try { ctl.abort(); } catch (e) { } }
                ctl = null; busy = false;
            },
            pending: function () { return busy; }
        };
        return api;
    }
    /* what a finished link download does: 'watch' plays it at once (a link opened at start or
     * from the menu, or another replay playing); 'ask' while a live game is played: the Studio
     * shows it and Play asks before leaving the game, like any replay started while playing.
     * Played: by the main player or a multibox unit (main dead), lmMbLiving of mb-players.js; only
     * the main player without the multibox core */
    /** @param {{ play?: boolean } | null} l @param {boolean} replaying */
    function urlPlan(l: { play?: boolean } | null, replaying: boolean) { return l && !replaying && (typeof lmMbLiving === 'function' ? lmMbLiving() > 0 : l.play) ? 'ask' : 'watch'; }

    /** @param {number} ms */
    function fmtTime(ms: number) {
        ms = Math.max(0, ms || 0);
        var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
        s = s % 60;
        return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    /** @param {number} v */
    function fmtMass(v: number) { v = Math.round(v || 0); return v >= 10000 ? (v / 1000).toFixed(1) + 'k' : String(v); }
    /** @param {number} b */
    function fmtBytes(b: number) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
    /** @param {string | null | undefined} key */
    function serverLabel(key: string | null | undefined) {
        key = String(key || '').replace(/\.lm$/i, '').replace(/\(\d+\)$/, '');
        var m = /^wss?:\/\/([^\/?#]+)/i.exec(key);
        return (m ? m[1] : key).slice(0, 60);
    }

    var lib = {
        EST_MS: EST_MS, encodeTimes: encodeTimes, decodeTimes: decodeTimes, cleanTimes: cleanTimes, estTimes: estTimes,
        posAtTime: posAtTime, firstAtOrAfter: firstAtOrAfter, checkpointBefore: checkpointBefore, carryKind: carryKind,
        makeSidecar: makeSidecar, readSidecar: readSidecar, findSidecar: findSidecar, cleanDl: cleanDl, dlAt: dlAt,
        detectBookmarks: detectBookmarks, peakMass: peakMass, cutInterval: cutInterval, cutSide: cutSide,
        validateRecord: validateRecord, parseTags: parseTags, sortRecords: sortRecords, searchRecords: searchRecords,
        packPackets: packPackets, unpackPackets: unpackPackets, lmFileParts: lmFileParts, parseLmText: parseLmText,
        fileSpec: fileSpec, fmtTime: fmtTime, serverLabel: serverLabel,
        LIMITS: LIMITS, strView: strView, sideOut: sideOut, replayUrl: replayUrl, replayTrusted: replayTrusted, readCapped: readCapped,
        urlLoader: urlLoader, urlPlan: urlPlan
    };

    /* window.LMReplayStudio: lib for the tests, the rest once the page part below has run; the
     * args of run and command come from ogario.v4.js and scripts (untyped callers), hence any */
    /** @typedef {{ lib: typeof lib, takeOver?: (key: string, startAt?: number) => boolean, isDriving?: () => boolean, dispose?: (reason?: string) => void, recordingEvicted?: (key: string) => void, command?: (cmd: string, arg?: unknown) => boolean, run?: (action: string, arg?: unknown) => unknown, open?: (key?: string) => void, close?: () => void, store?: object, state?: () => object, drive?: object }} RsApi */
    /** @type {RsApi} */
    type RsApi = { lib: typeof lib, takeOver?: (key: string, startAt?: number) => boolean, isDriving?: () => boolean, dispose?: (reason?: string) => void, recordingEvicted?: (key: string) => void, command?: (cmd: string, arg?: unknown) => boolean, run?: (action: string, arg?: unknown) => unknown, open?: (key?: string) => void, close?: () => void, store?: object, state?: () => object, drive?: object };
    var RS: RsApi = window.LMReplayStudio = { lib: lib };
    /* Node tests load this file without a page */
    if (!window.document || !window.document.createElement) return;

    /* ------------------------------------------------------------------ */
    /* Text                                                                */
    /* ------------------------------------------------------------------ */
    /* texts come from the language packs (developers/i18n/src/modules*.json);
     * the text direction is window.LMi18n.dir() (languages/lm-i18n.js, required before feature-loaders.js
     * on every page, so no local fallback) */
    var TK = 'modules.replaystudio.';
    /* the backwards play, colour filter and ?replay= link texts (developers/i18n/src/pkg-rp.json) */
    /** @type {Record<string, number>} */
    var TK2: Record<string, number> = { playRev: 1, fx: 1, fxNone: 1, fxGrey: 1, fxSepia: 1, fxHue: 1, urlFailed: 1, urlNotLm: 1 };
    /* size limit, link check and source server texts (developers/i18n/src/pkg-n56.json) */
    /** @type {Record<string, number>} */
    var TK3: Record<string, number> = { tooBig: 1, urlBad: 1, proto: 1, protoGuess: 1, protoPriv: 1 };
    /** @param {string} k @param {unknown} [v] @returns {string} */
    function T(k: string, v?: unknown): string { return typeof window.lmT === 'function' ? window.lmT((TK3[k] ? 'pkg.n56.' : TK2[k] ? 'pkg.rp.' : TK) + k, v) : k; }
    /* K('play'): a label read again after a language change (see relabels) */
    /** @param {string} k @returns {() => string} */
    function K(k: string): () => string { return function () { return T(k); }; }
    /* a text by its full key (the Match history, Dashboard and Heatmaps view names) */
    /** @param {string} k @returns {string} */
    function TF(k: string): string { return typeof window.lmT === 'function' ? window.lmT(k) : k; }
    /** @type {LmUiLocalizedControls | null} */
    var ctl: LmUiLocalizedControls | null = null;
    /* register a label updater for window elements built once, run again on language change */
    /** @param {() => void} fn */
    function L(fn: () => void) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((/** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-rs-b');
        ctl.register(fn);
    }
    /** @type {Record<string, { c: string, s: string }>} */
    var KIND: Record<string, { c: string, s: string }> = {
        death: { c: '#ff4d4d', s: '\u2716' }, kill: { c: '#ffb020', s: '\u25cf' }, virus: { c: '#3ddc84', s: '\u2739' },
        split: { c: '#4da3ff', s: '\u2194' }, top1: { c: '#ffd700', s: '\u2605' }, loss: { c: '#ff7ab6', s: '\u25bc' },
        gain: { c: '#c792ea', s: '\u25b2' }
    };
    /** @param {RsMark} m */
    function markLabel(m: RsMark) {
        var l = T(m.k);
        if (m.k === 'kill') l += (m.n > 1 ? ' \u00d7' + m.n : '') + ' +' + fmtMass(m.v);
        else if (m.k === 'virus' && m.n > 1) l += ' \u00d7' + m.n;
        else if (m.k === 'split') l += ' \u00d7' + m.n;
        else if (m.k === 'death') l += ' (' + fmtMass(m.v) + ')';
        else if (m.k === 'loss') l += ' -' + fmtMass(m.v);
        else if (m.k === 'gain') l += ' +' + fmtMass(m.v);
        return l;
    }
    /** @param {'success' | 'info' | 'warning' | 'error'} kind @param {unknown} text */
    function toast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown) {
        /* the one plain-text toast, LM.ui.toast (theme/ui-kit.js: escaped, fails closed); this window
         * is built with LM.ui (el, LocalizedControls), so it keeps no copy of the toastr fallback */
        var u = /** @type {LmUi | undefined} */ ((window.LM && window.LM.ui) as LmUi | undefined);
        if (u && typeof u.toast === 'function') u.toast(kind, text);
    }

    /* ------------------------------------------------------------------ */
    /* Recordings in memory                                                */
    /* ------------------------------------------------------------------ */
    function LM() { return window.legendmod || null; }
    function dms() { return typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : (window.legendmod5 || {}); }
    /** @param {string | null | undefined} key @returns {RsRecording | null} */
    function recArr(key: string | null | undefined): RsRecording | null { return key != null && window.RecordedProtocol ? window.RecordedProtocol[key] : null; }
    /** @returns {string[]} */
    function recKeys(): string[] {
        var a = window.RecordedProtocolArenas || [];
        return a.filter(/** @param {string} k */ function (k: string) { var r = recArr(k); return r && r.length > 10; });
    }
    /** @returns {string | null} */
    function liveKey(): string | null {
        var k = window.temporaryRecordedProtocol, a = recArr(k);
        return window._lmRecLive && a ? k : null;
    }
    function inReplay() { var l = LM(); return !!(l && String(l.ws || '').indexOf('replay') !== -1); }
    /* the live server's games are not recorded (Sigmally, Senpa: not in LM_REPLAY_PROTOCOLS, see
     * replayfunctions in ws-client.js) */
    function liveUnrecorded() {
        var l = LM();
        /** @type {readonly string[] | undefined} */
        var list: readonly string[] | undefined = window.LM_REPLAY_PROTOCOLS;
        return !!(l && list && !inReplay() && typeof l.serverType === 'string' && list.indexOf(l.serverType) === -1);
    }
    /* the replay connection plays this recording: playReplayLM set playingReplayServer from the joined
     * token (a live server joined clears it, replayfunctions); the Join box is not read, typing in it
     * during a replay changes nothing until Join */
    /** @param {string} key */
    function inReplayOf(key: string) {
        var l = LM();
        return inReplay() && l.playingReplayServer === key;
    }
    /* the recording the Studio shows: times, samples, bookmarks, checkpoints */
    /* code that runs only while a recording is shown (a playback session, after open()) casts it
     * to RsRec */
    /** @type {RsRec | null} */
    var REC: RsRec | null = null;
    /** @param {string} key @returns {RsRec | null} */
    function openRec(key: string): RsRec | null {
        var arr = recArr(key);
        if (!arr) return null;
        if (REC && REC.key === key && REC.arr === arr) { refreshRec(); return REC; }
        var spec = (window.RecordedArenasSpecifications || {})[key];
        var side = arr._lmSide || null;
        if (!side) {
            var meta = arr._lm;
            side = meta ? { t: null, est: false, s: meta.s, e: meta.e, c: meta.c, dl: meta.dl || null, start: 0, live: meta } : readSidecar(findSidecar(spec), arr.length);
            if (!meta && !side.t) side.est = true;
            arr._lmSide = side;
        }
        /* t, refAt and endT are filled in by refreshRec() just below, before anything reads them */
        REC = /** @type {RsRec} */ ((/** @type {unknown} */ ((({ key: key, arr: arr, spec: Array.isArray(spec) ? spec : [], side: side, n: 0, t: null, marks: [], cps: [0], cpSet: {}, carry: [], own: [], cpsScan: 0, marksAt: -1 })) as unknown)) as RsRec);
        refreshRec();
        return REC;
    }
    /* a recording that is still being recorded grows: extend times, checkpoints, bookmarks */
    function refreshRec() {
        var r = REC;
        if (!r) return;
        var n = r.arr.length;
        if (n === r.n && r.t) return;
        var meta = r.side.live;
        /* still recording: the copy of its times is refreshed once a second */
        if (meta && r.t && Date.now() - r.refAt < 1000) return;
        r.refAt = Date.now();
        if (meta) {
            /* Dying Light changes are added while it records (window._lmRecDl) */
            r.side.dl = meta.dl || null;
            var t = cleanTimes(meta.t, n);
            if (!t) { t = estTimes(n); r.side.est = true; } else r.side.est = false;
            r.t = t;
        } else if (r.side.t && r.side.t.length === n) {
            r.t = r.side.t;
        } else {
            r.t = estTimes(n);
            r.side.est = true;
        }
        r.n = n;
        /* an Expanding Land recording: its beacon was carried (opcode 200 is its map event only there) */
        var el = r.carry.indexOf('el') !== -1;
        for (var i = r.cpsScan; i < n; i++) {
            var d = r.arr[i];
            if (!d || !d.byteLength) continue;
            var op = d.getUint8(0), dv = d;
            /* P1 fix #40: LZ4-compressed packets (opcode 255) must be decompressed
             * before the opcode can be checked. Without this, cps stays [0] for
             * compressed recordings and all backward seeks replay from packet 0. The
             * decompressed packet is the one carryKind reads too (the border, the beacon,
             * the leaderboard, team pie and camera inside compressed packets). */
            if (op === 255) {
                var l = LM();
                if (l && typeof l.decompressMessage === 'function') {
                    try { var m = l.decompressMessage(d); if (m && m.length) { op = m.readUInt8(0); dv = new DataView(m.buffer, m.byteOffset || 0, m.length); } } catch (e) { }
                }
            }
            if (op === 18 && i > 0) { r.cps.push(i); r.cpSet[i] = 1; }
            /* what a clip that starts at a later checkpoint takes along (cutInterval carry) */
            var ck = (op === 64 || op === 240 || op === 49 || op === 50 || op === 53 || op === 54 || op === 17 || op === 200) ? carryKind(dv, el) : '';
            if (ck) r.carry.push(i, ck);
            if (ck === 'el') el = true;
            /* an Expanding Land own cell id (opcode 32: u32 id): what a clip that starts at a resync
             * "clear all" takes along for the own cells living there (makeClip, cutInterval own) */
            if (op === 32 && el && dv.byteLength >= 5) r.own.push(i, dv.getUint32(1, true));
        }
        r.cpsScan = n;
        r.endT = n ? r.t[n - 1] : 0;
        r.marks = detectBookmarks(r.side, { endT: r.endT });
    }
    /* time at a playback position (packets handled); before the first packet it is that
     * packet's time, so playing from the start does not wait for the connection set-up */
    /** @param {number} pos */
    function tAt(pos: number) { return REC && REC.n ? REC.t[Math.max(1, Math.min(pos, REC.n)) - 1] : 0; }

    /* ------------------------------------------------------------------ */
    /* Playback driver                                                     */
    /* ------------------------------------------------------------------ */
    /* dir: 1 forwards, -1 backwards; stopAt: pause there (the End packet of a ?replay= link) */
    /* driving: the playback session (the Studio plays the replay connection shown); playing / paused /
     * at the end is only the transport inside it. base, cpRec: the starting states (see CARRY) */
    /** @type {RsPlay} */
    var P: RsPlay = { driving: false, playing: false, pos: 0, speed: 1, dir: 1, stopAt: 0, baseWall: 0, baseT: 0, timer: 0, ff: null, pending: null, warnCount: 0, inMs: null, outMs: null, base: null, cpRec: null, cpN: 0, chatTo: 0 };
    var SPEEDS = [0.25, 0.5, 1, 2, 4];
    /* fx: colour filter of the replay's cells ('' none, grey, sepia, hue) */
    var FX = ['', 'grey', 'sepia', 'hue'];
    var OPT = { cur: true, spl: true, compact: true, speed: 1, sort: 'new', fx: '' };
    try {
        var _o = JSON.parse(localStorage.getItem('lmReplayStudio') || 'null');
        if (_o && typeof _o === 'object') {
            if (typeof _o.cur === 'boolean') OPT.cur = _o.cur;
            if (typeof _o.spl === 'boolean') OPT.spl = _o.spl;
            if (typeof _o.compact === 'boolean') OPT.compact = _o.compact;
            if (SPEEDS.indexOf(_o.speed) !== -1) OPT.speed = _o.speed;
            if (typeof _o.sort === 'string' && /^(new|old|name|duration|mass|size)$/.test(_o.sort)) OPT.sort = _o.sort;
            if (FX.indexOf(_o.fx) !== -1) OPT.fx = _o.fx;
        }
    } catch (e) { }
    P.speed = OPT.speed;
    function saveOpt() { try { localStorage.setItem('lmReplayStudio', JSON.stringify(OPT)); } catch (e) { } }
    /* the cell renderers read these flags while a replay is shown: PixiJS applies them as a colour
     * matrix filter on its cell layers (render-pixi-cells.ts _lmPixiReplay); Canvas2D uses
     * ctx.filter (cell-model.ts), and the custom WebGL renderer leaves such a frame to Canvas2D */
    function applyFx() {
        window.replayGreyScale = OPT.fx === 'grey';
        window.replaySepia = OPT.fx === 'sepia';
        window.replayHueRotate = OPT.fx === 'hue';
    }
    applyFx();
    /* where the playback is (ms of the recording) at the time now */
    /** @param {number} now */
    function vNow(now: number) { return P.baseT + (now - P.baseWall) * P.speed * P.dir; }
    /* the replay bar and the phone pause button show the paused state */
    /** @param {boolean} on */
    function setPaused(on: boolean) { window._lmReplayPaused = !!on; }
    /* Dying Light in a replay: a recording made with the theme on (REC.side.dl, see cleanDl) is
     * shown with its look while the Studio plays it (LMDyingLight.replayLook in
     * LMexpress/utils/dyinglight.js: the fallback zombie skins, the recorded intensity, the scene of the
     * recorded clock at the position, its sounds and scares silent), the player's switch and
     * settings unchanged; the end of the session (dispose) gives the normal look back. Recordings
     * without dl: one check per tick, nothing else. DLS.on: a look was given to LMDyingLight;
     * at: the dl entry it came from; wall: when (the clock is given again once a second while
     * playing); sess: a look was given in this session (its end is told at dispose, also from an
     * off point, so a turn-off by the player in the replay holds until then); noLoad: its script
     * could not be loaded in this session (not tried again). */
    /** @type {{ on: boolean, sess: boolean, at: RsDl | null, wall: number, loading: boolean, noLoad: boolean }} */
    var DLS: { on: boolean, sess: boolean, at: RsDl | null, wall: number, loading: boolean, noLoad: boolean } = { on: false, sess: false, at: null, wall: 0, loading: false, noLoad: false };
    function dlApi() {
        var a = window.LMDyingLight;
        return a && a._lm === 1 && typeof a.replayLook === 'function' ? a : null;
    }
    /* off: a recorded off point (the session goes on); else the end of the session (dispose) */
    /** @param {boolean} [off] */
    function dlEnd(off?: boolean) {
        DLS.at = null;
        if (off ? !DLS.on : !DLS.sess) return;
        DLS.on = false;
        if (!off) DLS.sess = false;
        var a = dlApi();
        if (a) { try { a.replayLook(null, !!off); } catch (e) { } }
    }
    /* force: a seek, the take-over or the script that came (else: the same entry within 1 s waits) */
    /** @param {boolean} force */
    function dlSync(force: boolean) {
        var dl = P.driving && REC && REC.side ? REC.side.dl : null;
        if (!dl || !dl.length) { if (DLS.on) dlEnd(true); return; }
        var ms = tAt(shownPos()), e = null;
        for (var i = 0; i < dl.length && dl[i].t <= ms; i++) e = dl[i];
        if (!e || !e.on) { if (DLS.on) dlEnd(true); return; }
        var now = performance.now();
        if (!force && DLS.on && DLS.at === e && now - DLS.wall < 1000) return;
        var a = dlApi();
        if (!a) { dlLoad(); return; }
        DLS.on = DLS.sess = true;
        DLS.at = e;
        DLS.wall = now;
        try { a.replayLook(dlAt(dl, ms)); } catch (e2) { }
    }
    /* the theme's script, when it was never turned on in this visit (LMexpress.js lmDyingLightScript) */
    function dlLoad() {
        if (DLS.loading || DLS.noLoad || typeof window.lmDyingLightScript !== 'function') return;
        DLS.loading = true;
        /** @param {boolean} ok */
        var done = function (ok: boolean) {
            DLS.loading = false;
            if (!ok) DLS.noLoad = true;
            else if (P.driving && dlApi()) dlSync(true);
        };
        try { window.lmDyingLightScript().then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
    }
    /* The replay context (window._lmEvReplayOn, LMEvents context 'replay'; Analytics, Death recap,
     * macros and the match history skip it): on at the take-over of a replay connection, off only once
     * that connection is left for a live server (dispose 'left', from ogario.v4.js). Pause, the end,
     * stepping, seeking and closing the Studio keep it: the replay world is still what is shown.
     * ctxKey: the recording it was started for (another one gets its own replayStart). */
    /** @type {string | null} */
    var ctxKey: string | null = null;
    /** @param {boolean} on @param {string} reason @param {number} [start] */
    function evReplay(on: boolean, reason: string, start?: number) {
        ctxKey = on && REC ? REC.key : null;
        if (typeof window._lmEvReplay === 'function') window._lmEvReplay(on, reason, start == null ? P.pos : start);
    }

    function active() {
        return !!(P.driving && REC && inReplayOf(REC.key) && recArr(REC.key) === REC.arr);
    }
    function stopTimers() {
        if (P.timer) { clearTimeout(P.timer); P.timer = 0; }
        if (P.ff && P.ff.timer) clearTimeout(P.ff.timer);
        P.ff = null;
        window._lmReplayHoldUntil = 0;
    }
    /* The one end of a playback session: another recording chosen or imported, the recording gone,
     * the Studio closed, Back to game, the replay connection lost, or a live server joined ('left').
     * Close and Back to game differ only in what follows: closing leaves the stopped replay world on
     * screen until a server is joined, Back to game joins the previous server. Safe to call again. */
    /** @param {string} reason */
    function dispose(reason: string) {
        stopTimers();
        P.driving = false;
        P.playing = false;
        P.stopAt = 0;
        P.base = P.cpRec = null;
        P.cpN = 0;
        if (reason === 'left') P.pending = null;
        setPaused(false);
        restoreSkins();
        dlEnd();
        overlayClear();
        if (window._lmEvReplayOn && !inReplay()) evReplay(false, reason === 'left' ? 'left' : 'stopped');
        ui();
    }

    /* What a world reset (lmReplayResetWorld) keeps but the packets change: the map border (Expanding
     * Land grows and shrinks it) and its map event (zone), the camera, the leaderboard, the colours by name. A rebuild puts back
     * the copy taken at its starting packet, so it ends where playing forwards got: P.base is taken at
     * the take-over (before packet 0), P.cpRec[i] before "clear all" packet i when the playback passes
     * it (only those checkpoints are used). Every cell goes with the reset; the own cell ids
     * (playerCellIDs) come back with the copy: an Expanding Land "clear all" while alive (its
     * resync) keeps them, the cells come again with the same ids and no opcode 32 (the
     * dispatcher's case 18; any other "clear all" drops them again when it is handled), and the
     * next world update builds its lookup (_playerCellIDSet) from the list. P.base has an empty list (the
     * world was just emptied). */
    /** @type {(keyof LmConnection)[]} */ var CARRY: (keyof LmConnection)[] = ['mapMinX', 'mapMinY', 'mapMaxX', 'mapMaxY', 'mapMidX', 'mapMidY', 'mapOffsetX', 'mapOffsetY', 'mapOffset', 'mapOffsetFixed',
        'mapSize', 'mapTier', 'viewMinX', 'viewMinY', 'viewMaxX', 'viewMaxY', '_lmServerBorder', 'isLegendWorld', 'gameMode',
        'viewX', 'viewY', 'viewXTrue', 'viewYTrue', 'scale', 'play', 'playerColor', 'leaderboard', 'playerPosition', 'pieChart', 'ghostCells', 'cellcolors', 'mapEvent',
        'playerCellIDs'];
    var CP_MAX = 64;
    /* a copy one level deep (leaderboard rows, colours by name); frozen values are shared */
    /** @param {unknown} v @returns {unknown} */
    function copy1(v: unknown): unknown {
        if (!v || typeof v !== 'object' || Object.isFrozen(v)) return v;
        if (Array.isArray(v)) return v.map(copy1Obj);
        return copy1Obj(v);
    }
    /** @param {unknown} v @returns {unknown} */
    function copy1Obj(v: unknown): unknown {
        if (!v || typeof v !== 'object' || Object.isFrozen(v)) return v;
        return Array.isArray(v) ? v.slice() : Object.assign(Object.create(Object.getPrototypeOf(v)), v);
    }
    function grab() {
        var l = LM(), o = /** @type {RsCarry} */ (({}) as RsCarry);
        if (!l) return null;
        for (var i = 0; i < CARRY.length; i++) o[CARRY[i]] = copy1(l[CARRY[i]]);
        return o;
    }
    /** @param {RsCarry | null | undefined} o (the game mode goes back through its writer world-state.js lmSetGameMode: a change sends gameModeChange, EV-10a) */
    function putBack(o: RsCarry | null | undefined) {
        var l = LM();
        if (!l || !o) return;
        /** @type {RsCarry} */ var u: RsCarry = {}; for (var i = 0, v: unknown; i < CARRY.length; i++) if (CARRY[i] === 'gameMode' && typeof (v = copy1(o.gameMode)) === 'string' && typeof window.lmSetGameMode === 'function') window.lmSetGameMode(v, 'replay seek'); else u[CARRY[i]] = copy1(o[CARRY[i]]); Object.assign(l, u);
    }
    /* the newest checkpoint at or before packet i whose starting state is known (else 0) */
    /** @param {number} i */
    function startFor(i: number) {
        var cps = /** @type {RsRec} */ ((REC) as RsRec).cps, c = checkpointBefore(cps, i);
        for (var j = cps.length - 1; j > 0 && c > 0; j--) {
            if (cps[j] <= c && P.cpRec && P.cpRec[cps[j]]) return cps[j];
        }
        return 0;
    }
    /* an empty world as it was before the newest complete starting point for target; returns it */
    /** @param {number} target */
    function rebuildAt(target: number) {
        var c = target > 0 ? startFor(target - 1) : 0;
        if (window.lmReplayResetWorld) window.lmReplayResetWorld();
        /* c > 0 only for a checkpoint whose state P.cpRec has (startFor) */
        putBack(c ? /** @type {RsCps} */ ((P.cpRec) as RsCps)[c] : P.base);
        P.pos = c; /* the replay bar follows the rebuild (setPos) */
        return c;
    }
    /* quiet: a packet of a seek or a step backwards (seekTo). The game then changes only the world
     * (window._lmReplayQuiet, see lmReplayChatCut in ogario.v4.js): what the packets did besides was
     * shown already or is skipped over. 2: this packet's chat lines are still in the chat box
     * (P.chatTo: the packets of this session whose chat lines are there). The packet number goes
     * with its chat lines (window._lmRpAt), so seeking back can take them out again. */
    /** @param {number} i @param {boolean} [quiet] */
    function handle(i: number, quiet?: boolean) {
        var d = /** @type {RsRec} */ ((REC) as RsRec).arr[i], l = LM();
        if (!d || !l) return;
        if (P.cpRec && /** @type {RsRec} */ ((REC) as RsRec).cpSet[i] && !P.cpRec[i] && P.cpN < CP_MAX) { P.cpRec[i] = grab(); P.cpN++; }
        window._lmRpAt = i;
        window._lmReplayQuiet = quiet ? (i < P.chatTo ? 2 : 1) : 0;
        try { l.handleMessage(d); } catch (e) {
            /* P1 fix #48: allow up to 5 warnings per replay instead of silencing after the first */
            if (P.warnCount < 5) { P.warnCount++; console.warn('[Replay Studio] packet ' + i + ' failed:', e); }
        } finally {
            window._lmReplayQuiet = 0;
            window._lmRpAt = -1;
        }
        if (i >= P.chatTo) P.chatTo = i + 1;
    }
    /* Toasts have no one place in the game to check: while the packets of a seek are handled (one
     * slice, synchronously) a toastr whose toasts do nothing stands in. Returns the real one. */
    /* the stand-in toastr (vendor toastr is untyped) */
    /** @type {{ _lmHushed: boolean, success: () => unknown, info: () => unknown, warning: () => unknown, error: () => unknown } | null} */
    var hushed: { _lmHushed: boolean, success: () => unknown, info: () => unknown, warning: () => unknown, error: () => unknown } | null = null;
    function hushToasts() {
        var t = window.toastr;
        if (!t || t._lmHushed) return null;
        if (!hushed || Object.getPrototypeOf(hushed) !== t) {
            var none = function () { return window.jQuery ? window.jQuery() : undefined; };
            hushed = Object.create(t) as NonNullable<typeof hushed>;
            hushed._lmHushed = true;
            hushed.success = hushed.info = hushed.warning = hushed.error = none;
        }
        window.toastr = hushed;
        return t;
    }
    /* the frames drawn while a seek is rebuilt in slices would show the world running up to the
     * target: the game keeps its last frame until then (drawRender.render). An end time, renewed
     * by every slice, so a lost job can never keep the picture for good. 5 s: a slow or busy
     * device can stall 1 to 3 s between two slices, and with 1 s the frames then showed the
     * world half rebuilt */
    var HOLD_MS = 5000;
    /** @param {number} pos */
    function setPos(pos: number) {
        P.pos = pos;
        var l = LM();
        /* the replay bar: not the rebuild of a step backwards running up to it */
        if (l && !(P.ff && P.ff.rev)) l.playingReplayRecord = pos;
    }
    function tick() {
        P.timer = 0;
        if (!active()) { if (P.driving) dispose('stopped'); return; }
        /* active(): REC is the recording played (cast to RsRec below) */
        if (!P.playing) return;
        refreshRec();
        var now = performance.now(), vt = vNow(now), k = 0;
        if (P.dir < 0) {
            /* backwards, in steps: handling an earlier packet again does not undo a later one (a cell
             * it removed stays removed), so each step rebuilds the world at the earlier packet
             * (seekTo). The playback time runs on meanwhile: a slow rebuild gives fewer, longer steps */
            if (P.pos <= 1) { atEnd(); return; }
            if (vt - /** @type {RsRec} */ ((REC) as RsRec).t[P.pos - 2] > 3000) { P.baseT = vt = /** @type {RsRec} */ ((REC) as RsRec).t[P.pos - 2] + 40; P.baseWall = now; }
            var back = Math.max(1, posAtTime(/** @type {RsRec} */ ((REC) as RsRec).t, /** @type {RsRec} */ ((REC) as RsRec).n, vt));
            if (back < P.pos) { seekTo(back, true, true); return; }
            P.timer = setTimeout(tick, Math.max(0, Math.min(250, (vt - /** @type {RsRec} */ ((REC) as RsRec).t[P.pos - 1]) / P.speed + 1)));
            return;
        }
        /* the End packet of a ?replay= link */
        if (P.stopAt && P.pos >= P.stopAt) { P.stopAt = 0; pause(); return; }
        /* skip dead air: gaps over 3 s (a hidden tab while recording) */
        if (P.pos < /** @type {RsRec} */ ((REC) as RsRec).n && /** @type {RsRec} */ ((REC) as RsRec).t[P.pos] - vt > 3000) { P.baseT = vt = /** @type {RsRec} */ ((REC) as RsRec).t[P.pos] - 40; P.baseWall = now; }
        var lim = P.stopAt ? Math.min(/** @type {RsRec} */ ((REC) as RsRec).n, P.stopAt) : /** @type {RsRec} */ ((REC) as RsRec).n;
        while (P.pos < lim && /** @type {RsRec} */ ((REC) as RsRec).t[P.pos] <= vt && k < 300) { handle(P.pos); setPos(P.pos + 1); k++; }
        if (k >= 300) { P.baseT = tAt(P.pos); P.baseWall = now; } /* the page cannot keep up: slow down instead of freezing */
        dlSync(false);
        if (P.pos >= /** @type {RsRec} */ ((REC) as RsRec).n) {
            /* P1 fix #43: when playing a live recording, the playhead can reach the end
             * of currently available packets while recording is still ongoing. Instead of
             * stopping permanently, wait 200ms and try again (refreshRec will pick up
             * newly recorded packets). Only stop if the recording is not live. */
            if (liveKey() === /** @type {RsRec} */ ((REC) as RsRec).key) {
                P.timer = setTimeout(tick, 200);
                return;
            }
            atEnd(); return;
        }
        if (P.stopAt && P.pos >= P.stopAt) { P.stopAt = 0; pause(); return; }
        var d = (/** @type {RsRec} */ ((REC) as RsRec).t[P.pos] - vt) / P.speed;
        P.timer = setTimeout(tick, Math.max(0, Math.min(250, d)));
    }
    /* dir: 1 forwards, -1 backwards, none: the direction it played last */
    /** @param {number} [dir] */
    function play(dir?: number) {
        cancelPendingSelection();
        urlJob.cancel();
        if (dir) P.dir = dir < 0 ? -1 : 1;
        if (!REC) return;
        if (!P.driving || !active()) {
            var at = P.driving ? P.pos : (P.pos || REC.side.start || 0);
            startReplay(REC.key, P.dir < 0 && at <= 1 ? REC.n : at, true);
            return;
        }
        if (P.ff) { P.ff.resume = true; return; }
        if (P.dir > 0 && P.pos >= REC.n) { seekTo(REC.side.start || 0, true); return; }
        /* backwards from the start: from the end, like the old replay window's negative delay */
        if (P.dir < 0 && P.pos <= 1) { seekTo(REC.n, true); return; }
        setPaused(false);
        P.playing = true;
        P.baseT = tAt(P.pos);
        P.baseWall = performance.now();
        if (P.timer) clearTimeout(P.timer);
        P.timer = 0;
        tick();
        ui();
        overlayOn();
    }
    /* the end of the playback, either way: the session goes on (paused there; step, seek or play again) */
    function atEnd() {
        P.playing = false;
        setPaused(true);
        ui();
    }
    /* a step backwards is rebuilt (revStep): show it, then the next one after at least REV_GAP ms
     * and at least as long as the rebuild took (never more than half of the time rebuilding) */
    var REV_GAP = 100;
    /** @param {RsJob} job */
    function revStepDone(job: RsJob) {
        P.playing = true;
        setPaused(false);
        if (P.timer) clearTimeout(P.timer);
        P.timer = setTimeout(tick, Math.max(REV_GAP, performance.now() - job.t0));
        ui();
    }
    function pause() {
        P.playing = false;
        if (P.driving) setPaused(true);
        if (P.timer) { clearTimeout(P.timer); P.timer = 0; }
        if (P.ff) P.ff.resume = false;
        ui();
    }
    /* run packets until target (packets handled), in slices of ~25 ms; rev: a step of playing backwards */
    /** @param {number} target @param {boolean | null} [resume] @param {boolean} [rev] */
    function seekTo(target: number, resume?: boolean | null, rev?: boolean) {
        if (!REC) return;
        refreshRec();
        target = Math.max(0, Math.min(REC.n, target | 0));
        if (!P.driving || !active()) { startReplay(REC.key, target, resume == null ? P.playing : resume); return; }
        var wasPlaying = resume == null ? (P.playing || !!(P.ff && P.ff.resume)) : resume;
        if (P.stopAt && target >= P.stopAt) P.stopAt = 0;
        stopTimers();
        P.playing = false;
        /* back: the packets only add, change and remove, so the world is emptied and rebuilt from a
         * complete starting point (cells of the later position would stay as ghosts) */
        /* the chat lines of the packets from target on go too (they come again when played) */
        if (target < P.pos) {
            rebuildAt(target);
            if (target < P.chatTo) { if (window.lmReplayChatCut) window.lmReplayChatCut(+window._lmRpSess || 0, target); P.chatTo = target; }
        }
        var job = P.ff = { target: target, resume: wasPlaying, timer: 0, from: P.pos, rev: !!rev, t0: performance.now() };
        if (rev && LM()) LM().playingReplayRecord = target;
        var step = function () {
            job.timer = 0;
            if (P.ff !== job) return;
            if (!active()) { dispose('stopped'); return; }
            var t0 = performance.now(), toasts = hushToasts();
            try {
                while (P.pos < job.target) {
                    handle(P.pos, true);
                    setPos(P.pos + 1);
                    /* P1 fix #41: check the 25ms budget every 4 packets instead of every 16.
                     * Heavy world-update packets can take 15-20ms each, so 16 of them
                     * could lock the UI for 240-320ms before yielding. */
                    if ((P.pos & 3) === 0 && performance.now() - t0 > 25) break;
                }
            } finally {
                if (toasts) window.toastr = toasts;
            }
            if (P.pos < job.target) {
                window._lmReplayHoldUntil = performance.now() + HOLD_MS;
                job.timer = setTimeout(step, 0); ui(); return;
            }
            P.ff = null;
            window._lmReplayHoldUntil = 0;
            setPos(P.pos);
            dlSync(true);
            if (job.resume && job.rev && P.dir < 0) revStepDone(job);
            else if (job.resume) play(); else ui();
            overlayOn();
        };
        step();
    }
    /** @param {number} ms @param {boolean} [resume] */
    function seekTime(ms: number, resume?: boolean) { if (REC) seekTo(posAtTime(REC.t, REC.n, ms), resume); }
    /* the position shown: while a seek or a step backwards is rebuilt, where it goes */
    function shownPos() { return P.ff ? P.ff.target : P.pos; }
    /** @param {number} dir */
    function stepPacket(dir: number) {
        if (!REC) return;
        if (!P.driving || !active()) { startReplay(REC.key, Math.max(0, P.pos + dir), false); return; }
        var at = shownPos();
        pause();
        if (dir > 0 && !P.ff) { if (P.pos < REC.n) { handle(P.pos); setPos(P.pos + 1); dlSync(false); } ui(); }
        else seekTo(at + (dir > 0 ? 1 : -1), false);
    }
    var leaveAt = 0;
    /* opens the replay connection (the live server is left) and takes over in takeOver() */
    /* quiet: joined for the player (a link, Death recap), not added to the recent servers */
    /** @param {string} key @param {number} pos @param {boolean} autoplay @param {boolean} [quiet] */
    function startReplay(key: string, pos: number, autoplay: boolean, quiet?: boolean) {
        var l = LM();
        if (!l || !recArr(key)) return;
        if (inReplayOf(key)) {
            P.pending = { key: key, pos: pos, autoplay: autoplay, at: Date.now() };
            if (typeof window.playReplayLM === 'function') window.playReplayLM(key, 0);
            return;
        }
        /* a live game played (also by a multibox unit only): the first Play asks before leaving it */
        if (urlPlan(l, inReplay()) === 'ask' && Date.now() - leaveAt > 4000) {
            leaveAt = Date.now();
            toast('info', T('leave'));
            return;
        }
        leaveAt = 0;
        P.pending = { key: key, pos: pos, autoplay: autoplay, at: Date.now() };
        $('#server-token').val('replay^' + key);
        if (quiet && window.application && typeof application.gameServerJoin === 'function') application.gameServerJoin('replay^' + key);
        else $('#server-join').trigger('click');
    }
    /* plays a recording from packet pos on, in the Studio window (Death recap links, a replay^
     * token joined without the Studio, ?replay= links); seeks when it already plays */
    /** @param {string} key @param {number} pos */
    function watch(key: string, pos: number) {
        if (!recArr(key)) return false;
        open(key);
        P.dir = 1;
        pos = Math.max(0, pos | 0);
        if (active() && /** @type {RsRec} */ ((REC) as RsRec).key === key) { seekTo(pos, true); return true; }
        leaveAt = Date.now(); /* asked for: no "leaves the game" notice */
        startReplay(key, pos, true, true);
        return true;
    }
    /* called by playReplayLM after it emptied the world: true = the Studio plays this replay */
    RS.takeOver = function (key, startAt) {
        var p = P.pending;
        P.pending = null;
        if (!p || p.key !== key || Date.now() - p.at > 30000 || !recArr(key)) {
            if (P.driving) dispose('stopped');
            return false;
        }
        if (P.driving && REC && REC.key !== key) dispose('stopped');
        stopTimers();
        openRec(key);
        P.driving = true;
        P.playing = false;
        P.warnCount = 0;
        setPos(0);
        /* a new session: its chat lines are told apart from earlier ones (lmReplayChatCut) */
        window._lmRpSess = (+window._lmRpSess || 0) + 1;
        P.chatTo = 0;
        /* playReplayLM has just emptied the world: the state before packet 0, no checkpoints yet */
        P.base = grab();
        P.cpRec = {};
        P.cpN = 0;
        DLS.noLoad = false;
        applySkins(/** @type {RsRec} */ ((REC) as RsRec).spec);
        /* one replayStart per recording shown (switching recordings: the old one stops first) */
        if (window._lmEvReplayOn && ctxKey !== key) evReplay(false, 'stopped');
        evReplay(true, '', p.pos || 0);
        setPaused(!p.autoplay);
        $('#pause-hud').hide();
        seekTo(p.pos || 0, !!p.autoplay);
        ui();
        return true;
    };
    RS.isDriving = function () { return active(); };
    /* ogario.v4.js (replayfunctions): a live server was joined, the replay is left */
    RS.dispose = function (reason) { dispose(reason === 'left' ? 'left' : 'stopped'); };
    /* the replay bar and the phone buttons (ogario.v4.js lmReplayTogglePause / lmReplaySeek) */
    RS.command = function (cmd, arg) {
        if (cmd === 'pause') { if (P.playing || (P.ff && P.ff.resume)) pause(); else play(); return true; }
        if (cmd === 'seek') { seekTo(shownPos() + ((arg as number) | 0)); return true; }
        /* to a packet (the replay bar's click): where it was clicked, also while a seek still runs */
        if (cmd === 'seekTo') { seekTo((arg as number) | 0); return true; }
        return false;
    };
    /** @param {number} v */
    function setSpeed(v: number) {
        v = Math.max(0.25, Math.min(4, v));
        /* playing backwards, the clock also runs while a step is rebuilt */
        if (P.playing || (P.ff && P.ff.rev && P.ff.resume)) { var now = performance.now(); P.baseT = vNow(now); P.baseWall = now; }
        P.speed = v;
        OPT.speed = v;
        saveOpt();
        /* P2 fix #88: reschedule the active tick timer so the new speed takes
         * effect immediately, rather than waiting for the old-speed timer to fire.
         * Backwards the timer is the pause between two rebuilt steps (revStepDone): it stays. */
        if (P.playing && P.timer && P.dir > 0) { clearTimeout(P.timer); P.timer = setTimeout(tick, 0); }
        ui();
    }
    /* skins saved with the recording: plain nick -> http(s) URL pairs (as playReplayLM).
     * P1 fix: save a backup of overwritten entries so they can be restored after replay. */
    /** @type {Record<string, string | undefined> | null} the original URLs (undefined: there was none) */
    var skinBackup: Record<string, string | undefined> | null = null;
    /** @param {RsSpec} spec */
    function applySkins(spec: RsSpec) {
        var app = window.application;
        if (!app || !app.customSkinsMap || typeof spec[4] !== 'string') return;
        try {
            var o = JSON.parse(spec[4]);
            if (!o || typeof o !== 'object') return;
            skinBackup = skinBackup || {};
            Object.keys(o).forEach(function (k) {
                var u = o[k];
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
                if (typeof u !== 'string' || !/^https?:\/\/[^\s"'<>`]+$/i.test(u)) return;
                /* only save the original the first time (subsequent replays shouldn't clobber it) */
                /* skinBackup: set just above */
                if (!Object.prototype.hasOwnProperty.call(skinBackup, k)) /** @type {Record<string, string | undefined>} */ ((skinBackup) as Record<string, string | undefined>)[k] = app.customSkinsMap[k];
                app.customSkinsMap[k] = u;
            });
        } catch (e) { }
    }
    function restoreSkins() {
        if (!skinBackup) return;
        var app = window.application;
        if (app && app.customSkinsMap) {
            /* skinBackup: checked at the top */
            Object.keys(skinBackup).forEach(function (k) {
                if (/** @type {Record<string, string | undefined>} */ ((skinBackup) as Record<string, string | undefined>)[k] === undefined) delete app.customSkinsMap[k];
                else app.customSkinsMap[k] = /** @type {Record<string, string>} */ ((skinBackup) as Record<string, string>)[k]; /* undefined: checked just above */
            });
        }
        skinBackup = null;
    }

    /* ------------------------------------------------------------------ */
    /* Overlays: recorded cursor and split moments                         */
    /* ------------------------------------------------------------------ */
    var ov = /** @type {HTMLCanvasElement | null} */ ((null) as HTMLCanvasElement | null), ovRaf = 0;
    function overlayOn() {
        if (ovRaf || !(OPT.cur || OPT.spl) || !P.driving) return;
        ovRaf = requestAnimationFrame(drawOverlay);
    }
    function overlayClear() {
        if (ovRaf) { cancelAnimationFrame(ovRaf); ovRaf = 0; }
        /* P2 fix #87: remove the overlay canvas from the DOM when clearing,
         * preventing an orphaned canvas when the game canvas is replaced */
        if (ov) {
            try { /** @type {CanvasRenderingContext2D} */ ((ov.getContext('2d')) as CanvasRenderingContext2D).clearRect(0, 0, ov.width, ov.height); } catch (e) { }
            if (ov.parentNode) ov.parentNode.removeChild(ov);
            ov = null;
        }
    }
    /** @param {number[]} a flat tuples, the time first @param {number} stride @param {number} t */
    function lastIdx(a: RsFlat, stride: number, t: number) {
        var lo = 0, hi = Math.floor(a.length / stride) - 1, best = -1;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if ((a[mid * stride] as number) <= t) { best = mid; lo = mid + 1; } else hi = mid - 1;
        }
        return best;
    }
    function drawOverlay() {
        ovRaf = 0;
        if (!P.driving || !active() || !(OPT.cur || OPT.spl)) { overlayClear(); return; }
        /* a seek being rebuilt: the overlay of the last frame stays, like the game's (HOLD_MS) */
        if (P.ff && window._lmReplayHoldUntil) { ovRaf = requestAnimationFrame(drawOverlay); return; }
        var game = document.getElementById('canvas'), dr = window.drawRender, l = LM();
        if (!game || !dr || !l) return;
        var ui = /** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi);
        ov = /** @type {NonNullable<LmUi['ensureOverlayCanvas']>} */ ((ui.ensureOverlayCanvas) as NonNullable<LmUi['ensureOverlayCanvas']>)(game, ov, 'lm-rs-overlay');
        var r = game.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        /* a 2d context of a canvas made here */
        var ctx = /** @type {NonNullable<LmUi['prepareOverlayCanvas']>} */ ((ui.prepareOverlayCanvas) as NonNullable<LmUi['prepareOverlayCanvas']>)(ov, r, dpr);
        var k = (r.width / (dr.canvasWidth || r.width || 1)) * dpr;
        /** @param {number} x */
        var sx = function (x: number) { return ((x - dr.camX) * dr.scale + (dr.canvasWidth || r.width) / 2) * k; };
        /** @param {number} y */
        var sy = function (y: number) { return ((y - dr.camY) * dr.scale + (dr.canvasHeight || r.height) / 2) * k; };
        var vt = !P.playing ? tAt(P.pos) : P.dir < 0 ? Math.max(tAt(P.pos - 1), vNow(performance.now())) : Math.min(tAt(P.pos + 1), vNow(performance.now()));
        /* own cells' centre */
        var cx = 0, cy = 0, cn = 0, cs = 0;
        (l.playerCells || []).forEach(/** @param {LmCell} c an engine cell (untyped) */ function (c: LmCell) { if (c && isNum(c.x)) { cx += c.x; cy += c.y; cn++; cs = Math.max(cs, c.size || 0); } });
        if (cn) { cx /= cn; cy /= cn; }
        var side = /** @type {RsRec} */ ((REC) as RsRec).side;
        if (OPT.cur && side.c && side.c.length) {
            var i = lastIdx(side.c, 3, vt);
            if (i >= 0 && vt - side.c[i * 3] < 1500) {
                var px = sx(side.c[i * 3 + 1]), py = sy(side.c[i * 3 + 2]);
                ctx.lineWidth = 2 * dpr;
                ctx.strokeStyle = 'rgba(255,255,255,0.85)';
                if (cn) {
                    ctx.setLineDash([6 * dpr, 6 * dpr]);
                    ctx.beginPath(); ctx.moveTo(sx(cx), sy(cy)); ctx.lineTo(px, py); ctx.stroke();
                    ctx.setLineDash([]);
                }
                ctx.beginPath(); ctx.arc(px, py, 9 * dpr, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(px - 14 * dpr, py); ctx.lineTo(px + 14 * dpr, py); ctx.moveTo(px, py - 14 * dpr); ctx.lineTo(px, py + 14 * dpr); ctx.stroke();
            }
        }
        if (OPT.spl && cn && side.e && side.e.length) {
            var j = lastIdx(side.e, 3, vt);
            for (; j >= 0 && vt - (side.e[j * 3] as number) < 700; j--) {
                if (side.e[j * 3 + 1] !== 'p') continue;
                var age = (vt - (side.e[j * 3] as number)) / 700;
                ctx.globalAlpha = 1 - age;
                ctx.strokeStyle = KIND.split.c;
                ctx.lineWidth = 4 * dpr;
                ctx.beginPath(); ctx.arc(sx(cx), sy(cy), (cs * dr.scale * k) + (20 + 60 * age) * dpr, 0, Math.PI * 2); ctx.stroke();
                ctx.font = 'bold ' + Math.round(16 * dpr) + 'px sans-serif';
                ctx.fillStyle = KIND.split.c;
                ctx.textAlign = 'center';
                ctx.fillText(T('splitOv') + ((side.e[j * 3 + 2] as number) > 1 ? ' \u00d7' + side.e[j * 3 + 2] : ''), sx(cx), sy(cy) - (cs * dr.scale * k) - 28 * dpr);
                ctx.globalAlpha = 1;
                break;
            }
        }
        ovRaf = requestAnimationFrame(drawOverlay);
    }

    /* ------------------------------------------------------------------ */
    /* Library (IndexedDB: 'meta' entries for the list, 'data' packets)    */
    /* ------------------------------------------------------------------ */
    /** @type {Promise<IDBDatabase> | null} */
    var dbP: Promise<IDBDatabase> | null = null;
    /* the open connection, kept while it lasts: the browser closing it (Safari drops it after a
     * while in the background, onclose) or another tab's upgrade (onversionchange) forgets it, so
     * the next operation opens a new one instead of failing until a reload */
    function db() {
        if (dbP) return dbP;
        var p = dbP = new Promise<IDBDatabase>(function (res, rej) {
            var abandoned = false;
            function fail(error: unknown) {
                abandoned = true;
                rej(error);
            }
            try {
                if (!window.indexedDB) throw new Error('no IndexedDB');
                var rq = indexedDB.open('lmReplayStudio', 1);
                rq.onupgradeneeded = function () {
                    if (abandoned) {
                        if (rq.transaction) rq.transaction.abort();
                        return;
                    }
                    var d = rq.result;
                    if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
                    if (!d.objectStoreNames.contains('data')) d.createObjectStore('data', { keyPath: 'id' });
                };
                rq.onsuccess = function () {
                    var d = rq.result;
                    // A blocked request cannot be cancelled. It may succeed
                    // after rejection and after a replacement request began.
                    if (abandoned || dbP !== p) {
                        d.close();
                        return;
                    }
                    d.onclose = function () { if (dbP === p) dbP = null; };
                    d.onversionchange = function () { try { d.close(); } catch (e) { } if (dbP === p) dbP = null; };
                    res(d);
                };
                rq.onerror = function () { fail(rq.error || new Error('IndexedDB open failed')); };
                rq.onblocked = function () { fail(new Error('IndexedDB blocked')); };
            } catch (e) { fail(e); }
        });
        p.catch(function () { if (dbP === p) dbP = null; });
        return p;
    }
    /* run(d) on the open connection; a connection closed without onclose (InvalidStateError from
     * transaction()) is forgotten and run once more on a new one */
    /** @template T @param {(d: IDBDatabase) => T | PromiseLike<T>} run @returns {Promise<T>} */
    function withDb<T>(run: (d: IDBDatabase) => T | PromiseLike<T>): Promise<T> {
        var p = db();
        return p.then(run).catch(function (e) {
            if (!e || e.name !== 'InvalidStateError') throw e;
            if (dbP === p) {
                dbP = null;
                // InvalidStateError may occur without a close notification.
                // Release the invalidated connection before opening another.
                p.then(function (d) { try { d.close(); } catch (err) { } }, function () { });
            }
            return db().then(run);
        });
    }
    /** @param {IDBTransaction} tx @returns {Promise<void>} */
    function txDone(tx: IDBTransaction): Promise<void> {
        return new Promise(function (res, rej) {
            tx.oncomplete = function () { res(); };
            // Request errors normally abort the transaction. Wait for its
            // terminal event, not the earlier bubbling request error.
            tx.onabort = function () { rej(tx.error || new Error('aborted')); };
        });
    }
    /** Register terminal handlers before issuing requests. A synchronous
     * request failure must abort the entire transaction, including any earlier writes. */
    function runTx<T>(tx: IDBTransaction, issue: () => T): Promise<T> {
        var done = txDone(tx);
        var value: T;
        try {
            value = issue();
        } catch (error) {
            try { tx.abort(); } catch (e) { }
            return done.then(function () { throw error; }, function () { throw error; });
        }
        return done.then(function () { return value; });
    }
    /** @returns {Promise<RsRecord[]>} */
    function libList(): Promise<RsRecord[]> {
        return withDb(function (d) {
            var tx = d.transaction('meta', 'readonly');
            return runTx(tx, function () { return tx.objectStore('meta').getAll(); }).then(function (rq) {
                return (rq.result || []).map(validateRecord).filter(Boolean) as RsRecord[];
            });
        });
    }
    /** @param {string} id @returns {Promise<{ meta?: RsRecord | null, data?: RsData }>} */
    function libGet(id: string): Promise<{ meta?: RsRecord | null, data?: RsData }> {
        return withDb(function (d) {
            var tx = d.transaction(['meta', 'data'], 'readonly');
            return runTx(tx, function () {
                return { meta: tx.objectStore('meta').get(id), data: tx.objectStore('data').get(id) };
            }).then(function (requests) {
                return { meta: validateRecord(requests.meta.result), data: requests.data.result };
            });
        });
    }
    /** @param {number} bytes */
    function quotaCheck(bytes: number) {
        if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve();
        return navigator.storage.estimate().then(function (q) {
            if (q && q.quota && q.usage != null && q.quota - q.usage < bytes * 1.2 + 1048576) {
                var e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
            }
        }, function () { });
    }
    /** @param {unknown} meta an entry to store (built, edited or a script's: validateRecord checks it) @param {RsData} data @returns {Promise<RsRecord>} */
    function libPut(meta: unknown, data: RsData): Promise<RsRecord> {
        meta = validateRecord(meta);
        if (!meta) return Promise.reject(new Error('invalid entry'));
        data.id = (meta as RsRecord).id;
        return quotaCheck((meta as RsRecord).bytes).then(function () {
            return withDb(function (d) {
                var tx = d.transaction(['meta', 'data'], 'readwrite');
                return runTx(tx, function () {
                    tx.objectStore('data').put(data);
                    tx.objectStore('meta').put(meta);
                });
            });
        }).then(function () { return meta as RsRecord; });
    }
    /** @param {unknown} meta an edited entry (validateRecord checks it) @returns {Promise<void>} */
    function libUpdateMeta(meta: unknown): Promise<void> {
        meta = validateRecord(meta);
        if (!meta) return Promise.reject(new Error('invalid entry'));
        return withDb(function (d) {
            var tx = d.transaction('meta', 'readwrite');
            return runTx(tx, function () { tx.objectStore('meta').put(meta); });
        });
    }
    /** @param {string} id @returns {Promise<void>} */
    function libDelete(id: string): Promise<void> {
        return withDb(function (d) {
            var tx = d.transaction(['meta', 'data'], 'readwrite');
            return runTx(tx, function () {
                tx.objectStore('meta').delete(id);
                tx.objectStore('data').delete(id);
            });
        });
    }
    /** @param {unknown} e a rejection: any thrown value */
    function libError(e: unknown) {
        var q = e && ((e as { name?: unknown; message?: unknown }).name === 'QuotaExceededError' || /quota/i.test(String((e as { name?: unknown; message?: unknown }).message || e)));
        toast('error', q ? T('quota') : T('noLib'));
        if (!q) console.warn('[Replay Studio] library:', e);
    }
    function newId() { return 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36); }
    /* a library entry from packets + Studio data */
    /** @param {RsEntryIn} o */
    function buildEntry(o: RsEntryIn) {
        var side = o.side, packed = packPackets(o.packets);
        var n = o.packets.length, t = side.t ? decodeTimes(side.t, n) : null;
        var rs = readSidecar(side, n);
        var spec = Array.isArray(o.spec) ? o.spec.filter(function (v) { return !(v && typeof v === 'object'); }) : [];
        var meta = {
            id: newId(), name: o.name, tags: o.tags || [], date: +(spec[0] as number) > 0 ? +(spec[0] as number) : Date.now(),
            server: serverLabel(o.key), key: o.key, nick: typeof spec[3] === 'string' ? spec[3] : '',
            duration: t ? t[n - 1] : n * EST_MS, peakMass: peakMass(rs), packets: n,
            bytes: packed.buf.byteLength + packed.lens.byteLength, marks: detectBookmarks(rs, {}).length, est: !t, clip: !!o.clip
        };
        return { meta: meta, data: { buf: packed.buf, lens: packed.lens, spec: spec, side: side } };
    }
    /** @param {string} key @param {RsSpec} spec */
    function defaultName(key: string, spec: RsSpec) {
        var d = new Date(+(spec[0] as number) > 0 ? +(spec[0] as number) : Date.now());
        /** @param {number} v */
        var p = function (v: number) { return (v < 10 ? '0' : '') + v; };
        var nick = typeof spec[3] === 'string' && spec[3] ? ' ' + spec[3] : '';
        return (d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + serverLabel(key) + nick).slice(0, 80);
    }
    /* the game info as saved (library copy, .lm file, clip): the game being recorded has no skins
     * slot yet (flushSkinsMap adds it at the next server change), so its custom skins now are added
     * to a copy; the live game info itself is not changed */
    /** @param {string} key @param {RsSpec | null | undefined} spec @returns {RsSpec} */
    function savedSpec(key: string, spec: RsSpec | null | undefined): RsSpec {
        var s = Array.isArray(spec) ? spec : [], app = window.application;
        if (key !== window.temporaryRecordedProtocol || typeof s[4] === 'string' || s.length < 4 || !app || !app.customSkinsMap) return s;
        return s.slice(0, 4).concat([JSON.stringify(app.customSkinsMap)]);
    }
    /** @param {string} key @returns {Promise<void> | undefined} */
    function saveMemory(key: string): Promise<void> | undefined {
        var arr = recArr(key);
        if (!arr || arr.length <= 10) return;
        /* P2 fix #90: prevent duplicate saves by flagging while in progress */
        if (arr._lmSaving) return;
        arr._lmSaving = true;
        var spec = savedSpec(key, (window.RecordedArenasSpecifications || {})[key]);
        var side;
        if (arr._lm) side = makeSidecar(arr._lm, arr.length);
        else if (arr._lmSide) side = sideOut(arr._lmSide, arr.length);
        else side = { lmrs: 1, s: [], e: [], c: [] };
        var entry;
        try { entry = buildEntry({ packets: arr.slice(0, arr.length), spec: spec, side: side, key: key, name: defaultName(key, spec) }); } catch (e) {
            /* over the size budget (LIMITS): nothing was allocated */
            arr._lmSaving = false;
            importError(e);
            return;
        }
        /* arr: checked at the top */
        return libPut(entry.meta, entry.data).then(function (m) {
            /** @type {RsRecording} */ ((arr) as RsRecording)._lmSaving = false;
            /* a recording still in progress can be saved again later (it keeps growing) */
            if (key !== liveKey()) /** @type {RsRecording} */ ((arr) as RsRecording)._lmLib = m.id;
            toast('success', T('saved') + ': ' + m.name);
            refreshLibrary();
            ui();
        }, function (e) { /** @type {RsRecording} */ ((arr) as RsRecording)._lmSaving = false; libError(e); });
    }
    /* a library entry as an in-memory recording (the replay engine plays RecordedProtocol keys) */
    /** @param {RsRecord} meta @param {RsData} data */
    function materialize(meta: RsRecord, data: RsData) {
        var packets = data ? unpackPackets(data.buf, data.lens) : null;
        if (!packets || packets.length !== meta.packets) { toast('error', T('badFile')); return null; }
        return addMemory(meta.key || meta.name, packets, Array.isArray(data.spec) ? data.spec : [], data.side, meta.id);
    }
    /** @param {string} baseKey @param {DataView[]} packets @param {RsSpec} spec @param {unknown} sideObj @param {string | null} libId */
    function addMemory(baseKey: string, packets: DataView[], spec: RsSpec, sideObj: unknown, libId: string | null) {
        var rp = window.RecordedProtocol, specs = window.RecordedArenasSpecifications, list = window.RecordedProtocolArenas;
        if (!rp || !specs || !list) return null;
        for (var i = 0; i < list.length; i++) { var a0 = rp[list[i]]; if (libId && a0 && a0._lmLib === libId) return list[i]; }
        /* Plan the eviction before mutating anything. Match the recorder's
         * protection for playing and saving entries; never evict a pending save
         * just to satisfy the count cap. */
        // An already open page can lazy-load this newer Studio before it
        // reloads the engine. Keep a compatibility path for that case only.
        var shared = typeof lmRecCanEvict === 'function' && typeof lmRecDrop === 'function';
        var evict: string[] = [];
        var needed = Math.max(0, list.length - 9);
        for (var j = 0; j < list.length && evict.length < needed; j++) {
            var candidate = list[j];
            if (shared ? lmRecCanEvict(candidate) : candidate !== liveKey() &&
                candidate !== (window.legendmod || {}).playingReplayServer &&
                !(rp[candidate] && rp[candidate]._lmSaving)) evict.push(candidate);
        }
        if (evict.length < needed) { toast('warning', T('tooBig')); return null; }
        baseKey = String(baseKey || 'replay').replace(/\^/g, '');
        var ext = /\.lm$/i.test(baseKey) ? '.lm' : '', root = baseKey.replace(/\.lm$/i, '').replace(/\(\d+\)$/, ''), key = root + ext;
        // Find a genuinely unused name before deleting older recordings.
        for (i = 1; rp[key] || specs[key]; i++) key = root + '(' + i + ')' + ext;
        var arr = /** @type {RsRecording} */ ((packets.slice()) as RsRecording);
        arr._lmSide = readSidecar(sideObj, packets.length);
        if (libId) arr._lmLib = libId;
        evict.forEach(function (old) {
            if (shared) lmRecDrop(old);
            else {
                var idx = list.indexOf(old);
                if (idx !== -1) list.splice(idx, 1);
                delete rp[old]; delete specs[old];
                if (RS.recordingEvicted) RS.recordingEvicted(old);
            }
        });
        rp[key] = arr;
        specs[key] = spec.filter(function (v) { return !(v && typeof v === 'object'); });
        list.push(key);
        return key;
    }
    /** @param {string[]} parts @param {string} name */
    function download(parts: string[], name: string) {
        var blob = new Blob(parts, { type: 'text/plain' }), url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        /* P2 fix #85: strip existing .lm extension before adding one, preventing double .lm.lm */
        a.download = String(name || 'replay').replace(/[\\\/:*?"<>|]+/g, '_').replace(/\.lm$/i, '').slice(0, 100) + '.lm';
        a.href = url;
        a.style.display = 'none';
        try {
            document.body.appendChild(a);
            a.click();
        } finally {
            a.remove();
            // The browser may still be consuming the URL after click returns.
            setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        }
    }
    /** @param {string} key */
    function exportMemory(key: string) {
        var arr = recArr(key);
        if (!arr) return;
        var spec = savedSpec(key, (window.RecordedArenasSpecifications || {})[key]);
        var side = arr._lm ? makeSidecar(arr._lm, arr.length)
            : arr._lmSide && (!arr._lmSide.est || arr._lmSide.p || (arr._lmSide.dl && arr._lmSide.dl.length)) ? sideOut(arr._lmSide, arr.length) : null;
        download(lmFileParts(arr.slice(0, arr.length), spec, side), String(key).replace(/\.lm$/i, ''));
    }
    /** @param {RsRecord} meta */
    function exportLibrary(meta: RsRecord) {
        libGet(meta.id).then(function (o) {
            var packets = o.data && unpackPackets(o.data.buf, o.data.lens);
            if (!packets) { toast('error', T('badFile')); return; }
            /* packets came from o.data */
            download(lmFileParts(packets, /** @type {RsData} */ ((o.data) as RsData).spec, /** @type {RsData} */ ((o.data) as RsData).side), meta.name);
        }, libError);
    }
    /* a file or link that could not be opened: told, the game goes on */
    /** @param {unknown} e any thrown value */
    function importError(e: unknown) {
        console.warn('[Replay Studio] replay not opened:', e && (e as { message?: unknown; lmBig?: unknown }).message);
        toast('error', e && (e as { message?: unknown; lmBig?: unknown }).lmBig ? T('tooBig') : T('badFile'));
    }
    /* a .lm file's text read with its library entry; null: refused (told) */
    /** @param {unknown} text @param {string} name */
    function readLm(text: unknown, name: string) {
        try {
            var parsed = parseLmText(String(text || '')), side = sideOut(parsed.side, parsed.packets.length);
            /* the library copy first: over the budget nothing is kept in memory */
            return { parsed: parsed, side: side, entry: buildEntry({ packets: parsed.packets, spec: parsed.spec, side: side, key: name, name: name.replace(/\.lm$/i, ''), clip: parsed.side.start > 0 }) };
        } catch (e) { importError(e); return null; }
    }
    /* a read .lm file into memory, and into the library unless it is library entry libId already;
     * returns the recording's key or null */
    /** @param {string} name @param {NonNullable<ReturnType<typeof readLm>>} r @param {string | null} libId @returns {string | null} */
    function keepLm(name: string, r: NonNullable<ReturnType<typeof readLm>>, libId: string | null): string | null {
        var key = addMemory(name, r.parsed.packets, r.parsed.spec, r.side, libId);
        if (!key || libId) return key;
        var candidate = recArr(key);
        if (!candidate) return key;
        const owner: RsRecording = candidate;
        // Automatic persistence is also a save in progress. Do not allow a
        // second manual save or attach its result to a reused recording key.
        owner._lmSaving = true;
        libPut(r.entry.meta, r.entry.data).then(function (m) {
            owner._lmSaving = false;
            if (recArr(key) === owner) owner._lmLib = m.id;
            refreshLibrary();
        }, function (e) { owner._lmSaving = false; libError(e); });
        return key;
    }
    /* a .lm file's text: into memory and the library; returns the recording's key or null */
    /** @param {unknown} text @param {string | null | undefined} name @returns {string | null} */
    function importText(text: unknown, name: string | null | undefined): string | null {
        var n = String(name || 'replay.lm'), r = readLm(text, n);
        return r ? keepLm(n, r, null) : null;
    }
    var selectionGeneration = 0;
    var activeImportReader: FileReader | null = null;
    function cancelPendingSelection() {
        selectionGeneration++;
        if (activeImportReader) {
            var reader = activeImportReader;
            activeImportReader = null;
            reader.onload = reader.onerror = reader.onabort = null;
            if (reader.readyState === FileReader.LOADING) reader.abort();
        }
    }
    /** @param {File | null | undefined} file */
    function importFile(file: File | null | undefined) {
        if (!file) return;
        cancelPendingSelection();
        urlJob.cancel();
        if (file.size > LIMITS.fileBytes) { importError(limitErr('file')); return; }
        var generation = selectionGeneration, fr = activeImportReader = new FileReader();
        var name = file.name;
        function finish() {
            if (activeImportReader !== fr || generation !== selectionGeneration) return false;
            activeImportReader = null;
            fr.onload = fr.onerror = fr.onabort = null;
            return isOpen() && tab === 'library';
        }
        fr.onload = function () {
            if (!finish()) return;
            var key = importText(fr.result, name);
            if (!key) return;
            select(key);
            setTab('player');
        };
        fr.onerror = function () { if (finish()) toast('error', T('badFile')); };
        fr.onabort = function () { finish(); };
        try { fr.readAsText(file, 'UTF-8'); }
        catch (e) { if (finish()) importError(e); }
    }
    /* ?replay=<.lm URL>&replayStart=<packet>&replayEnd=<packet> (the links on the website):
     * downloads the file, plays it from Start and pauses at End. Only the newest link counts:
     * a newer one, closing the Studio or watching another replay cancels the download. */
    var urlJob = urlLoader({
        fetch: function (u, o) { return fetch(u, o); },
        limit: function () { return LIMITS.fileBytes; },
        done: function (text, job, cur) {
            var name = String(job.name || 'replay.lm'), r = readLm(text, name);
            if (!r) return;
            /* the same link opened again (a reload, the link shared once more): its earlier download's
             * library entry (same name, packets and size) is the one used, no other copy is stored */
            var got = r, me = validateRecord(r.entry.meta);
            libList().then(function (list) {
                for (var i = 0; me && i < list.length; i++) if (list[i].key === me.key && list[i].packets === me.packets && list[i].bytes === me.bytes) return list[i].id;
                return null;
            }, function () { return null; }).then(function (id) {
                /* a newer link, closing the Studio or another replay since: not opened */
                if (!cur()) return;
                var key = keepLm(name, got, id);
                if (key) urlOpen(key, job.start, job.end);
            });
        },
        fail: function (e, job) {
            console.warn('[Replay Studio] ' + job.url + ':', e);
            if (e && (e as { lmBig?: unknown }).lmBig) importError(e); else toast('error', T('urlFailed'));
        }
    });
    /** @param {string | null | undefined} url @param {unknown} [start] @param {unknown} [end] */
    function loadUrl(url: string | null | undefined, start?: unknown, end?: unknown) {
        var u = replayUrl(url, location.href);
        if (!u) { toast('warning', String(url || '').indexOf('.lm') === -1 ? T('urlNotLm') : T('urlBad')); return; }
        if (typeof fetch !== 'function') { toast('error', T('urlFailed')); return; }
        if (!replayTrusted(u.url, location.href) && !window.confirm(T('title') + ': ' + T('import') + '?\n\n' + u.url)) return;
        cancelPendingSelection();
        urlJob.load({ url: u.url, name: u.name, start: start, end: end });
    }
    /** @param {string} key @param {unknown} start @param {unknown} end packet numbers from a link or a script */
    function urlOpen(key: string, start: unknown, end: unknown) {
        open(key);
        setTab('player');
        /* open() showed key; parseInt reads a number or a missing value too (NaN: none) */
        var last = /** @type {RsRec} */ ((REC) as RsRec).n - 1, a = parseInt(/** @type {string} */ ((start) as string), 10), b = parseInt(/** @type {string} */ ((end) as string), 10);
        a = a >= 0 && a <= last ? a : 0;
        b = b > a && b <= last ? b : 0;
        if (b) { P.inMs = tAt(a + 1); P.outMs = tAt(b + 1); }
        if (urlPlan(LM(), inReplay()) === 'ask') {
            /* the download finished during a live game: it is not left by itself; this is the
             * usual notice, and Play (within a few seconds) watches from Start */
            P.pos = a;
            P.stopAt = b ? b + 1 : 0;
            leaveAt = 0;
            startReplay(key, a, true, true);
            ui();
            return;
        }
        watch(key, a);
        /* after watch(): the new playback clears an End left from before */
        P.stopAt = b ? b + 1 : 0;
        if (window.application && typeof application.onSpectate === 'function') { try { application.onSpectate(); } catch (e) { } }
    }
    /* The server a recording comes from decides how its packets are read (ogario.v4.js
     * lmReplaySourceType). New recordings store it; for older files it is guessed from the
     * name, which a renamed file fools: the list shows the guess and lets the player choose. */
    /** @type {Record<string, string>} */
    var PROTO_NAMES: Record<string, string> = { agario: 'Agar.io', expandingland: 'Expanding Land', imsolo: 'Imsolo', agar2: 'Agar2', garix: 'Garix', sigmally: 'Sigmally', senpa: 'Senpa', deltio: 'Delt.io' };
    /** @param {string} p */
    function protoName(p: string) { return p === 'private' ? T('protoPriv') : PROTO_NAMES[p] || p; }
    /** @param {RsRec | null} r */
    function recProto(r: RsRec | null) {
        var s = r && r.side, p = s && (s.p || (s.live && s.live.p));
        return protoOk(p) ? p : '';
    }
    function protoUi() {
        if (!W || !W.proto) return;
        var list = window.LM_REPLAY_PROTOCOLS || [];
        var guess = REC && typeof window.lmReplayGuessType === 'function' ? window.lmReplayGuessType(REC.key) : '';
        W.proto.style.display = REC && list.length ? '' : 'none';
        if (!REC) return;
        var first = T('protoGuess', [protoName(guess)]), sig = REC.key + '|' + first + '|' + T('proto');
        if (W.protoSig !== sig) {
            W.protoSig = sig;
            while (W.proto.firstChild) W.proto.removeChild(W.proto.firstChild);
            var o = el('option', '', first);
            o.value = '';
            W.proto.appendChild(o);
            list.forEach(/** @param {string} k */ function (k: string) { var x = el('option', '', protoName(k)); x.value = k; /** @type {RsWin} */ ((W) as RsWin).proto.appendChild(x); });
            W.proto.title = T('proto');
            W.proto.setAttribute('aria-label', T('proto'));
        }
        var p = recProto(REC);
        if (W.proto.value !== p) W.proto.value = p;
    }
    /* the player's choice ('' = guess from the name); kept in saves, exports and clips made after it */
    /** @param {string} v */
    function setProto(v: string) {
        if (!REC || (v && !protoOk(v))) return;
        REC.side.p = v;
        if (REC.side.live) { if (v) REC.side.live.p = v; else delete REC.side.live.p; }
        if (active() && typeof window.lmReplayApplyType === 'function') {
            window.lmReplayApplyType(REC.key);
            /* the packets so far were read the other way: read them again up to here */
            var at = P.pos, go = P.playing || !!(P.ff && P.ff.resume);
            /* starting states kept at "clear all" packets were read the other way too */
            if (P.cpRec) { P.cpRec = {}; P.cpN = 0; }
            seekTo(0, false);
            seekTo(at, go);
        }
        ui();
    }
    /* the opcode 32 packets (indices) of the own cells living at "clear all" checkpoint p, from the
     * starting state taken there (P.cpRec: a checkpoint the playback passed, else none): an Expanding
     * Land resync keeps their ids and sends no opcode 32 again, so a clip that starts there plays
     * them first (cutInterval own), as the recording had them */
    /** @param {number} p */
    function ownBefore(p: number) {
        var st = p > 0 && P.cpRec ? P.cpRec[p] : null, ids = st && st.play && st.isLegendWorld === true ? st.playerCellIDs : null, out = /** @type {number[]} */ (([]) as number[]);
        if (!REC || !Array.isArray(ids)) return out;
        for (var k = 0; k < ids.length; k++) {
            for (var j = REC.own.length - 2; j >= 0; j -= 2) {
                if (REC.own[j] < p && REC.own[j + 1] === ids[k]) { out.push(REC.own[j]); break; }
            }
        }
        return out;
    }
    /* clip [In, Out] of the shown recording */
    function makeClip() {
        if (!REC || P.inMs == null || P.outMs == null || P.outMs <= P.inMs) { toast('info', T('needIO')); return null; }
        refreshRec();
        var a = firstAtOrAfter(REC.t, REC.n, P.inMs), b = posAtTime(REC.t, REC.n, P.outMs);
        if (b - a < 2) { toast('info', T('needIO')); return null; }
        var l = LM();
        /** @param {number} i */
        var isCell = function (i: number) {
            var d = /** @type {RsRec} */ ((REC) as RsRec).arr[i];
            if (!d || !d.byteLength) return false;
            var op = d.getUint8(0);
            if (op === 16) return true;
            if (op === 255 && l && typeof l.decompressMessage === 'function') {
                try { var m = l.decompressMessage(d); return !!(m && m.length && m.readUInt8(0) === 16); } catch (e) { return false; }
            }
            return false;
        };
        var cut = cutInterval(REC.t, a, b, { checkpoints: REC.cps, carry: REC.carry, own: ownBefore(checkpointBefore(REC.cps, a)), compact: OPT.compact, isCell: isCell, warmMs: 10000 });
        var cs = cutSide(REC.side, cut.base, cut.base, cut.endT);
        /** @type {RsStored} */
        var side: RsStored = { lmrs: 1, t: encodeTimes(cut.times), s: cs.s, e: cs.e, c: cs.c };
        if (cs.dl.length) side.dl = cs.dl;
        if (cut.start > 0) side.start = cut.start;
        /* a clip comes from the same server */
        if (recProto(REC)) side.p = recProto(REC);
        var packets = cut.idx.map(function (i) { return /** @type {RsRec} */ ((REC) as RsRec).arr[i]; });
        var spec = savedSpec(REC.key, REC.spec).filter(function (v) { return !(v && typeof v === 'object'); }).slice();
        if (+(spec[0] as number) > 0) spec[0] = +(spec[0] as number) + Math.round(P.inMs);
        return { packets: packets, spec: spec, side: side, name: defaultName(REC.key, REC.spec) + ' ' + T('clip') + ' ' + fmtTime(P.inMs) + '-' + fmtTime(P.outMs) };
    }

    /* ------------------------------------------------------------------ */
    /* Window                                                              */
    /* ------------------------------------------------------------------ */
    /* W: set by build(); code that runs after it (and the window's handlers) casts it to RsWin */
    var W = /** @type {RsWin | null} */ ((null) as RsWin | null), tab = 'player', uiTimer = 0, libCache = /** @type {RsRecord[]} */ (([]) as RsRecord[]), libState = 'idle';
    var delArm: { id: string, button: HTMLButtonElement, timer: number } | null = null;
    function clearDeleteArm() {
        var arm = delArm;
        delArm = null;
        if (!arm) return;
        clearTimeout(arm.timer);
        arm.button.textContent = '\u2716';
    }
    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} [css] @param {string | null} [text] @param {Record<string, string>} [attrs] @returns {HTMLElementTagNameMap[K]} */
    function el<K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string | null, attrs?: Record<string, string>): HTMLElementTagNameMap[K] {
        return /** @type {NonNullable<LmUi['el']>} */ ((/** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi).el) as NonNullable<LmUi['el']>)(tag, css, text, attrs);
    }
    /** @param {string | (() => string)} label @param {string | (() => string)} title @param {(e: MouseEvent) => void} fn @param {string} [css] */
    function btn(label: string | (() => string), title: string | (() => string), fn: (e: MouseEvent) => void, css?: string) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((/** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-rs-b');
        return ctl.button(label, title, fn, css);
    }
    /* the theme as shown (an expansion's colours while it is on), not only the saved one */
    function accent() { return ((typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) || window.defaultSettings || {}).menuMainColor || '#01d9cc'; }
    /* window chrome follows the menu theme live (CSS variables set by the theme); canvas keeps accent() */
    function cssMc() { return 'var(--lm-mc,' + accent() + ')'; }
    /* The window is moved by its title bar (mouse or touch), like the other Legend
     * windows: kept on screen, the place remembered. Buttons in the bar are not handles, and on a
     * phone the tab strip scrolls sideways instead of moving the window. */
    var POS_KEY = 'lmReplayStudioPos';
    /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} vw @param {number} vh */
    function clampPos(x: number, y: number, w: number, h: number, vw: number, vh: number) {
        return { x: Math.round(Math.min(Math.max(0, x), Math.max(0, vw - w))), y: Math.round(Math.min(Math.max(0, y), Math.max(0, vh - h))) };
    }
    /** @param {number} x @param {number} y */
    function placeAt(x: number, y: number) {
        var r = /** @type {RsWin} */ ((W) as RsWin).getBoundingClientRect();
        var p = clampPos(x, y, r.width, r.height, window.innerWidth, window.innerHeight);
        /** @type {RsWin} */ ((W) as RsWin).style.left = p.x + 'px'; /** @type {RsWin} */ ((W) as RsWin).style.top = p.y + 'px';
        /** @type {RsWin} */ ((W) as RsWin).style.bottom = 'auto'; /** @type {RsWin} */ ((W) as RsWin).style.transform = 'none';
        return p;
    }
    /* a moved window that grew (another tab) or a smaller screen (phone turned): back on screen */
    function keepOnScreen() {
        if (W && W.style.top && W.style.display !== 'none') { var r = W.getBoundingClientRect(); placeAt(r.left, r.top); }
    }
    function savedPos() {
        try {
            var p = JSON.parse(window.localStorage.getItem(POS_KEY) || 'null');
            if (p && isNum(p.x) && isNum(p.y)) return p;
        } catch (e) { }
        return null;
    }
    /** @param {HTMLElement} handle @param {HTMLElement} tabs */
    function dragBy(handle: HTMLElement, tabs: HTMLElement) {
        handle.style.cursor = 'move';
        handle.style.touchAction = 'none';
        /** @type {{ id: number, dx: number, dy: number } | null} */
        var drag: { id: number, dx: number, dy: number } | null = null;
        /** @param {unknown} t an event target, then its parents (DOM nodes) */
        var onControl = function (t: unknown) {
            for (; t && t !== handle; t = (t as { parentNode?: unknown }).parentNode) if (/^(BUTTON|SELECT|INPUT|A)$/.test((t as { tagName: string }).tagName)) return true;
            return false;
        };
        handle.addEventListener('pointerdown', function (e) {
            if ((e.button !== undefined && e.button > 0) || onControl(e.target)) return;
            if (e.pointerType === 'touch' && tabs.contains(/** @type {Node | null} */ ((e.target) as Node | null))) return;
            var r = /** @type {RsWin} */ ((W) as RsWin).getBoundingClientRect();
            drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
            try { handle.setPointerCapture(e.pointerId); } catch (er) { }
            e.preventDefault();
        });
        handle.addEventListener('pointermove', function (e) {
            if (!drag || e.pointerId !== drag.id) return;
            placeAt(e.clientX - drag.dx, e.clientY - drag.dy);
            e.preventDefault();
        });
        /** @param {PointerEvent} e */
        var end = function (e: PointerEvent) {
            if (!drag || e.pointerId !== drag.id) return;
            drag = null;
            try { handle.releasePointerCapture(e.pointerId); } catch (er) { }
            var r = /** @type {RsWin} */ ((W) as RsWin).getBoundingClientRect();
            try { window.localStorage.setItem(POS_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })); } catch (er) { }
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
        window.addEventListener('resize', keepOnScreen);
        if (typeof ResizeObserver === 'function') new ResizeObserver(keepOnScreen).observe(/** @type {RsWin} */ ((W) as RsWin));
    }
    function build() {
        if (W) return W;
        /* the shared window look (LMexpress.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        /* above the phone controls (LMmobile z-index 100000-100004) so its buttons take the taps */
        var st = el('style');
        st.textContent =
            '#lm-rs{position:fixed;left:50%;transform:translateX(-50%);bottom:30px;width:min(760px,calc(100vw - 12px));max-height:calc(100vh - 40px);' + // i18n-ok: CSS
            'z-index:100005;display:flex;flex-direction:column;background:var(--lm-w-bg,var(--lm-pc,rgba(14,17,23,.95)));color:var(--lm-tc,#e8e8e8);font-size:var(--lm-w-fs,12px);line-height:1.3;font-family:inherit;overflow:hidden;' +
            'border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-top:3px solid ' + cssMc() + ';border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);touch-action:manipulation;user-select:none;-webkit-user-select:none;}' + // i18n-ok: CSS
            '#lm-rs *{box-sizing:border-box;}' +
            '#lm-rs .lm-rs-hd{border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.15));background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,transparent) 0%,var(--lm-pc,transparent) 100%));}' +
            '#lm-rs .lm-rs-hd>b{font-size:var(--lm-w-title,12px);}' +
            '#lm-rs .lm-rs-b{min-height:var(--lm-w-ctl,30px);min-width:var(--lm-w-ctl,30px);padding:2px 8px;margin:0 3px 0 0;border:1px solid var(--lm-pc2,rgba(255,255,255,.18));border-radius:var(--lm-radius-s,5px);background:var(--lm-w-btn,rgba(255,255,255,.05));color:var(--lm-tc,#eee);font:inherit;cursor:pointer;white-space:nowrap;flex:0 0 auto;}' +
            '#lm-rs .lm-rs-b:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.16));}' +
            '#lm-rs .lm-rs-b.on{border-color:' + cssMc() + ';color:' + cssMc() + ';}' + // i18n-ok: CSS
            '#lm-rs .lm-rs-b:disabled{opacity:.4;cursor:default;}' +
            '#lm-rs .lm-rs-row{display:flex;align-items:center;padding:3px 8px;gap:2px;}' +
            '#lm-rs .lm-rs-scroll{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:thin;}' +
            '#lm-rs select,#lm-rs input[type=text],#lm-rs input[type=search]{min-height:var(--lm-w-ctl,30px);background:var(--lm-w-field,var(--lm-pc2,#1d222b));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,5px);font:inherit;padding:2px 6px;}' +
            '#lm-rs label{display:inline-flex;align-items:center;gap:3px;margin-right:8px;white-space:nowrap;cursor:pointer;}' +
            '#lm-rs .lm-rs-track{position:relative;height:26px;margin:2px 8px;background:rgba(255,255,255,.08);border-radius:var(--lm-radius-s,5px);cursor:pointer;touch-action:none;}' +
            '#lm-rs .lm-rs-fill{position:absolute;left:0;top:0;bottom:0;background:rgba(255,255,255,.12);border-radius:5px 0 0 5px;pointer-events:none;}' +
            '#lm-rs .lm-rs-io{position:absolute;top:0;bottom:0;background:rgba(255,215,0,.16);border-left:2px solid #ffd700;border-right:2px solid #ffd700;pointer-events:none;}' +
            '#lm-rs .lm-rs-head{position:absolute;top:-2px;bottom:-2px;width:2px;margin-left:-1px;background:#fff;pointer-events:none;}' +
            '#lm-rs .lm-rs-mk{position:absolute;top:0;bottom:0;width:14px;margin-left:-7px;display:flex;align-items:center;justify-content:center;font-size:10px;cursor:pointer;}' +
            '#lm-rs .lm-rs-mk i{display:block;width:4px;height:16px;border-radius:2px;pointer-events:none;}' +
            '#lm-rs .lm-rs-chip{display:inline-flex;align-items:center;gap:4px;min-height:26px;padding:1px 8px;margin-right:4px;border-radius:13px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);cursor:pointer;white-space:nowrap;flex:0 0 auto;}' +
            '#lm-rs .lm-rs-item{padding:5px 8px;border-top:1px solid var(--lm-pc2,rgba(255,255,255,.08));}' +
            '#lm-rs .lm-rs-tag{display:inline-block;padding:0 6px;margin:0 3px 0 0;border-radius:8px;background:var(--lm-w-btn-h,rgba(255,255,255,.1));font-size:var(--lm-w-fs-s,11px);}' +
            '#lm-rs .lm-rs-dim{opacity:.7;}' +
            '@media (max-height:460px){#lm-rs{bottom:4px;max-height:calc(100vh - 8px);font-size:11px;}#lm-rs .lm-rs-b{min-height:28px;}}';
        document.head.appendChild(st);
        /* the window: its parts are added to it below (RsWin) */
        W = /** @type {RsWin} */ ((el('div', '', null, { id: 'lm-rs', role: 'dialog' })) as RsWin);
        W.classList.add('lm-modal-container', 'lm-w');
        L(function () { /** @type {RsWin} */ ((W) as RsWin).setAttribute('aria-label', T('title')); /** @type {RsWin} */ ((W) as RsWin).dir = window.LMi18n.dir(); });
        /* clicks, wheel and typing inside fields on the window stay out of game input */
        /** @type {NonNullable<LmUi['shield']>} */ ((/** @type {LmUi} */ ((window.LM && window.LM.ui) as LmUi).shield) as NonNullable<LmUi['shield']>)(/** @type {RsWin} */ ((W) as RsWin));
        /* P0 fix: block game-action keys (split, feed, spawn, spectate) from reaching
         * the game engine while Replay Studio is driving playback. This prevents macros
         * from firing, the player from accidentally spawning, and camera desyncs.
         * active(): a paused replay left for a live server must not keep blocking them. */
        /** @type {Record<string, number>} */
        var BLOCK_KEYS: Record<string, number> = { ' ': 1, w: 1, W: 1, e: 1, E: 1, r: 1, R: 1, t: 1, T: 1, Enter: 1, Escape: 1 };
        /* typing in a text box is not game input: those letters, space, Enter and Esc could not be
         * typed (a search box, chat, renaming a recording) and Esc did not close the box */
        /** @param {unknown} t an event target (an element or not) */
        var typingIn = function (t: unknown) { return !!(t && (/^(INPUT|SELECT|TEXTAREA)$/.test((t as { tagName: string }).tagName) || (t as { isContentEditable?: unknown }).isContentEditable)); };
        document.addEventListener('keydown', function (e) {
            if (P.driving && BLOCK_KEYS[e.key] && !typingIn(e.target) && active()) { e.stopImmediatePropagation(); e.preventDefault(); }
        }, true);
        document.addEventListener('keyup', function (e) {
            if (P.driving && BLOCK_KEYS[e.key] && !typingIn(e.target) && active()) { e.stopImmediatePropagation(); e.preventDefault(); }
        }, true);
        /* header */
        /* header, timeline and transport stay left-to-right in Arabic too (close button on the right) */
        var head = el('div', 'display:flex;align-items:center;padding:var(--lm-w-hpad,4px 4px 4px 10px);gap:4px;', null, { 'class': 'lm-rs-hd', dir: 'ltr' });
        var hb = el('b', 'margin-right:6px;color:' + cssMc() + ';white-space:nowrap;text-transform:uppercase;letter-spacing:1px;');
        L(function () { hb.textContent = T('title'); });
        head.appendChild(hb);
        /* Player, Library and the recorded games' views; they scroll sideways on a narrow screen */
        var tabs = el('div', 'display:flex;flex:1 1 auto;min-width:0;', null, { 'class': 'lm-rs-scroll' });
        W.tabP = btn(K('player'), '', function () { setTab('player'); });
        W.tabL = btn(K('library'), '', function () { setTab('library'); });
        W.tabG = btn(function () { return TF('matchHistory'); }, '', function () { setTab('games'); });
        W.tabD = btn(function () { return TF('modules.analytics.tabDash'); }, '', function () { setTab('dash'); });
        W.tabH = btn(function () { return TF('modules.analytics.tabHeat'); }, '', function () { setTab('heat'); });
        W.tabC = btn(function () { return TF('modules.analytics.tabCoach'); }, '', function () { setTab('coach'); });
        W.tabO = btn(function () { return TF('modules.analytics.tabGoals'); }, '', function () { setTab('goals'); });
        W.tabG.id = 'lm-rs-tab-games'; W.tabD.id = 'lm-rs-tab-dash'; W.tabH.id = 'lm-rs-tab-heat'; W.tabC.id = 'lm-rs-tab-coach'; W.tabO.id = 'lm-rs-tab-goals';
        [W.tabP, W.tabL, W.tabG, W.tabD, W.tabH, W.tabC, W.tabO].forEach(function (b) { tabs.appendChild(b); });
        head.appendChild(tabs);
        head.appendChild(btn('\u2715', K('close'), close, 'min-width:38px;font-size:15px;color:var(--lm-tc2,#eee);'));
        W.appendChild(head);
        dragBy(head, tabs);
        /* player */
        var pv = W.pv = el('div', 'display:flex;flex-direction:column;min-height:0;');
        var r1 = el('div', '', null, { 'class': 'lm-rs-row' });
        W.sel = el('select', 'max-width:46%;flex:0 1 auto;');
        /** @type {RsWin} */ ((W) as RsWin).sel.addEventListener('change', function () { select(/** @type {RsWin} */ ((W) as RsWin).sel.value); });
        r1.appendChild(W.sel);
        W.info = el('span', 'flex:1 1 auto;margin-left:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', '', { 'class': 'lm-rs-dim' });
        r1.appendChild(W.info);
        pv.appendChild(r1);
        /* timeline */
        var tr = W.track = el('div', '', null, { 'class': 'lm-rs-track', dir: 'ltr' });
        W.io = el('div', 'display:none;', null, { 'class': 'lm-rs-io' });
        W.fill = el('div', '', null, { 'class': 'lm-rs-fill' });
        W.marks = el('div', 'position:absolute;inset:0;');
        W.headEl = el('div', '', null, { 'class': 'lm-rs-head' });
        tr.appendChild(W.fill); tr.appendChild(W.io); tr.appendChild(W.marks); tr.appendChild(W.headEl);
        var dragging = false, dragMs = /** @type {number | null} */ ((null) as number | null);
        /** @param {PointerEvent} e */
        var frac = function (e: PointerEvent) { var r = tr.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))); };
        tr.addEventListener('pointerdown', function (e) {
            if (!REC || /** @type {HTMLElement} */ ((e.target) as HTMLElement).classList.contains('lm-rs-mk')) return;
            dragging = true; dragMs = frac(e) * REC.endT;
            try { tr.setPointerCapture(e.pointerId); } catch (x) { }
            ui();
        });
        tr.addEventListener('pointermove', function (e) { if (dragging && REC) { dragMs = frac(e) * REC.endT; /** @type {RsWin} */ ((W) as RsWin).headEl.style.left = (frac(e) * 100) + '%'; /** @type {RsWin} */ ((W) as RsWin).time.textContent = fmtTime(dragMs) + ' / ' + fmtTime(REC.endT); } });
        var endDrag = function () { if (!dragging) return; dragging = false; if (REC && dragMs != null) seekTime(dragMs); dragMs = null; };
        tr.addEventListener('pointerup', endDrag);
        tr.addEventListener('pointercancel', function () { dragging = false; dragMs = null; ui(); });
        W.isDragging = function () { return dragging; };
        pv.appendChild(tr);
        /* controls */
        var r2 = el('div', '', null, { 'class': 'lm-rs-row lm-rs-scroll', dir: 'ltr' });
        W.time = el('span', 'min-width:84px;margin-right:4px;font-variant-numeric:tabular-nums;white-space:nowrap;');
        r2.appendChild(W.time);
        r2.appendChild(btn('\u23ee', K('toStart'), function () { seekTo(REC ? REC.side.start || 0 : 0); }));
        r2.appendChild(btn('-5', K('back5'), function () { seekTime(tAt(shownPos()) - 5000); }));
        r2.appendChild(btn('\u25c0|', K('stepB'), function () { stepPacket(-1); }));
        /* backwards at the chosen speed (the old replay window's negative delay) */
        W.revB = btn('\u25c0', K('playRev'), function () { if ((P.playing || (P.ff && P.ff.resume)) && P.dir < 0) pause(); else play(-1); }, 'min-width:42px;');
        r2.appendChild(W.revB);
        W.playB = btn('\u25b6', K('play'), function () { if ((P.playing || (P.ff && P.ff.resume)) && P.dir > 0) pause(); else play(1); }, 'min-width:42px;');
        r2.appendChild(W.playB);
        r2.appendChild(btn('|\u25b6', K('stepF'), function () { stepPacket(1); }));
        r2.appendChild(btn('+5', K('fwd5'), function () { seekTime(tAt(shownPos()) + 5000); }));
        W.spd = el('select', 'margin-right:3px;');
        L(function () { /** @type {RsWin} */ ((W) as RsWin).spd.title = T('speed'); });
        SPEEDS.forEach(function (v) { var o = el('option', '', v + 'x'); o.value = String(v); /** @type {RsWin} */ ((W) as RsWin).spd.appendChild(o); });
        /** @type {RsWin} */ ((W) as RsWin).spd.addEventListener('change', function () { setSpeed(+/** @type {RsWin} */ ((W) as RsWin).spd.value); });
        r2.appendChild(W.spd);
        r2.appendChild(btn(function () { return '[ ' + T('inPt'); }, K('inTitle'), function () { P.inMs = tAt(P.pos); if (P.outMs != null && P.outMs <= P.inMs) P.outMs = null; ui(); }));
        r2.appendChild(btn(function () { return T('outPt') + ' ]'; }, K('outTitle'), function () { P.outMs = tAt(P.pos); if (P.inMs != null && P.inMs >= P.outMs) P.inMs = null; ui(); }));
        r2.appendChild(btn('\u2715[]', '', function () { P.inMs = P.outMs = null; ui(); }));
        r2.appendChild(btn(K('clipX'), '', function () { var c = makeClip(); if (c) download(lmFileParts(c.packets, c.spec, c.side), c.name); }));
        r2.appendChild(btn(K('clipL'), '', function () {
            var c = makeClip();
            if (!c) return;
            var entry = buildEntry({ packets: c.packets, spec: c.spec, side: c.side, key: /** @type {RsRec} */ ((REC) as RsRec).key, name: c.name, tags: ['clip'], clip: true });
            libPut(entry.meta, entry.data).then(function (m) { toast('success', T('saved') + ': ' + m.name); refreshLibrary(); }, libError);
        }));
        W.saveB = btn(K('save'), '', function () { if (REC) saveMemory(REC.key); });
        r2.appendChild(W.saveB);
        r2.appendChild(btn(K('export'), '', function () { if (REC) exportMemory(REC.key); }));
        /* leave the replay: end the session (skins back), then join the previous server */
        W.backB = btn(K('backGame'), '', function () { dispose('stopped'); if (window._lmJoinPrevServer) window._lmJoinPrevServer(); });
        r2.appendChild(W.backB);
        pv.appendChild(r2);
        /* overlay toggles + bookmark chips */
        var r3 = el('div', '', null, { 'class': 'lm-rs-row lm-rs-scroll' });
        /** @param {'cur' | 'spl' | 'compact'} key @param {string} label @param {string} [title] */
        var chk = function (key: 'cur' | 'spl' | 'compact', label: string, title?: string) {
            var lb = el('label'), c = el('input', '', null, { type: 'checkbox' }), tn = document.createTextNode('');
            c.checked = !!OPT[key];
            c.addEventListener('change', function () { OPT[key] = c.checked; saveOpt(); if (key !== 'compact') { overlayClear(); overlayOn(); } });
            lb.appendChild(c); lb.appendChild(tn);
            L(function () { tn.nodeValue = T(label); lb.title = T(title || label); });
            return lb;
        };
        r3.appendChild(chk('cur', 'cursor'));
        r3.appendChild(chk('spl', 'splits'));
        r3.appendChild(chk('compact', 'compact', 'compactT'));
        /* colour filter of the replay's cells */
        W.fx = el('select', 'margin-right:6px;');
        [['', 'fxNone'], ['grey', 'fxGrey'], ['sepia', 'fxSepia'], ['hue', 'fxHue']].forEach(function (f) {
            var o = el('option'); o.value = f[0]; /** @type {RsWin} */ ((W) as RsWin).fx.appendChild(o);
            L(function () { o.textContent = T(f[1]); });
        });
        L(function () { /** @type {RsWin} */ ((W) as RsWin).fx.title = T('fx'); /** @type {RsWin} */ ((W) as RsWin).fx.setAttribute('aria-label', T('fx')); });
        W.fx.value = OPT.fx;
        /** @type {RsWin} */ ((W) as RsWin).fx.addEventListener('change', function () { OPT.fx = FX.indexOf(/** @type {RsWin} */ ((W) as RsWin).fx.value) !== -1 ? /** @type {RsWin} */ ((W) as RsWin).fx.value : ''; saveOpt(); applyFx(); });
        r3.appendChild(W.fx);
        /* the server the replay was recorded on (see protoUi) */
        W.proto = el('select', 'margin-right:6px;max-width:150px;');
        /** @type {RsWin} */ ((W) as RsWin).proto.addEventListener('change', function () { setProto(/** @type {RsWin} */ ((W) as RsWin).proto.value); });
        r3.appendChild(W.proto);
        W.chips = el('div', 'display:flex;flex:1 1 auto;');
        r3.appendChild(W.chips);
        pv.appendChild(r3);
        W.appendChild(pv);
        /* library */
        var lv = W.lv = el('div', 'display:none;flex-direction:column;min-height:0;flex:1 1 auto;');
        var l1 = el('div', '', null, { 'class': 'lm-rs-row' });
        W.q = el('input', 'flex:1 1 auto;min-width:60px;', null, { type: 'search' });
        L(function () { /** @type {RsWin} */ ((W) as RsWin).q.setAttribute('placeholder', T('search')); });
        W.q.addEventListener('input', drawLibrary);
        l1.appendChild(W.q);
        W.sort = el('select', 'margin:0 3px;');
        [['new', 'sortNew'], ['old', 'sortOld'], ['name', 'sortName'], ['duration', 'sortDur'], ['mass', 'sortMass'], ['size', 'sortSize']].forEach(function (s) {
            var o = el('option'); o.value = s[0]; /** @type {RsWin} */ ((W) as RsWin).sort.appendChild(o);
            L(function () { o.textContent = T(s[1]); });
        });
        W.sort.value = OPT.sort;
        /** @type {RsWin} */ ((W) as RsWin).sort.addEventListener('change', function () { OPT.sort = /** @type {RsWin} */ ((W) as RsWin).sort.value; saveOpt(); drawLibrary(); });
        l1.appendChild(W.sort);
        var file = el('input', 'display:none;', null, { type: 'file', accept: '.lm,text/plain' });
        file.addEventListener('change', function () { importFile(file.files && file.files[0]); file.value = ''; });
        l1.appendChild(file);
        l1.appendChild(btn(K('import'), '', function () { file.click(); }));
        lv.appendChild(l1);
        W.mem = el('div', 'padding:0 8px 4px;');
        lv.appendChild(W.mem);
        W.list = el('div', 'overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1 1 auto;min-height:60px;max-height:calc(100vh - 190px);');
        lv.appendChild(W.list);
        W.usage = el('div', 'padding:3px 8px 5px;', '', { 'class': 'lm-rs-dim' });
        lv.appendChild(W.usage);
        W.appendChild(lv);
        /* the recorded games: Match history, Dashboard, Heatmaps (see drawView) */
        W.av = el('div', 'display:none;min-height:0;flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 8px 8px;');
        W.av.id = 'lm-rs-games';
        W.appendChild(W.av);
        document.body.appendChild(W);
        return W;
    }
    /** @type {Record<string, number>} */
    var VIEWS: Record<string, number> = { games: 1, dash: 1, heat: 1, coach: 1, goals: 1 };
    /** @param {string} t */
    function setTab(t: string) {
        if (t !== 'player' && t !== 'library' && !VIEWS[t]) t = 'player';
        if (tab === 'library' && t !== tab) {
            cancelPendingSelection();
            libraryGeneration++;
            clearDeleteArm();
        }
        if (VIEWS[tab] && t !== tab) deactivateView();
        tab = t;
        if (!W) return;
        W.pv.style.display = t === 'player' ? 'flex' : 'none';
        W.lv.style.display = t === 'library' ? 'flex' : 'none';
        W.av.style.display = VIEWS[t] ? 'block' : 'none';
        W.tabP.classList.toggle('on', t === 'player');
        W.tabL.classList.toggle('on', t === 'library');
        W.tabG.classList.toggle('on', t === 'games');
        W.tabD.classList.toggle('on', t === 'dash');
        W.tabH.classList.toggle('on', t === 'heat');
        W.tabC.classList.toggle('on', t === 'coach');
        W.tabO.classList.toggle('on', t === 'goals');
        if (t === 'library') refreshLibrary();
        /* a view chosen again starts fresh (the Coach at the newest game) */
        if (VIEWS[t]) drawView(true);
    }
    /* the shown games view: the match history list (each life: mass, time alive, killer, server,
     * mode) or the Dashboard / Heatmaps made from the same games. The stats file loads with the
     * game; while it is not there yet the view says so, asks for it again after a failed download
     * and draws itself once it is there. */
    /** @param {boolean} [fresh] */
    var viewTimer = 0, viewGeneration = 0;
    function deactivateView() {
        viewGeneration++;
        if (viewTimer) clearTimeout(viewTimer);
        viewTimer = 0;
        if (W) W.av._lmAnView = null;
    }
    function drawView(fresh?: boolean) {
        if (!W || !isOpen() || !VIEWS[tab]) return;
        var host = W.av;
        deactivateView();
        var generation = viewGeneration;
        while (host.firstChild) host.removeChild(host.firstChild);
        if (tab === 'games') { if (typeof window._lmMatchHistoryPaint === 'function') window._lmMatchHistoryPaint(host); return; }
        var A = window.LMAnalytics;
        if (A && typeof A.paint === 'function') { A.paint(host, tab, fresh === true); return; }
        /* stats without paint are the file from before the merge (it had a window of its own): this
         * file loads on first open, so a page loaded before an update can run the new window with the
         * old stats file. Waiting would end in "could not be loaded"; a page reload brings the current one */
        if (A) { host.appendChild(el('div', 'padding:16px;text-align:center;', TF('pkg.rptab.stale'), { 'class': 'lm-rs-dim' })); return; }
        if (window._lmAnalyticsLoadFailed && typeof window._lmAnalyticsLoad === 'function') window._lmAnalyticsLoad();
        var msg = el('div', 'padding:16px;text-align:center;', TF('mhLoading'), { 'class': 'lm-rs-dim' });
        host.appendChild(msg);
        var start = Date.now();
        (function wait() {
            if (generation !== viewGeneration || !isOpen() || tab === 'games' || !VIEWS[tab]) return;
            viewTimer = 0;
            if (window.LMAnalytics) { drawView(fresh); return; }
            if (window._lmAnalyticsLoadFailed || Date.now() - start > 15000) { msg.textContent = TF('pkg.rpm.loadFailed'); return; }
            viewTimer = setTimeout(wait, 500);
        })();
    }
    /** @param {string} key */
    function select(key: string) {
        if (!recArr(key)) return;
        cancelPendingSelection();
        urlJob.cancel();
        /* another recording (chosen, imported, from the library): the playing one's session ends */
        if (P.driving && REC && REC.key !== key) dispose('stopped');
        if (!REC || REC.key !== key || REC.arr !== recArr(key)) { openRec(key); P.pos = P.driving ? P.pos : 0; P.inMs = P.outMs = null; P.stopAt = 0; W && (W.marksSig = ''); }
        ui();
    }
    /** @param {string} [key] */
    function open(key?: string) {
        build();
        /** @type {RsWin} */ ((W) as RsWin).style.display = 'flex';
        if (key && recArr(key)) select(key);
        else if (!REC || !recArr(REC.key)) {
            var l = LM(), cur = l && l.playingReplayServer && inReplayOf(l.playingReplayServer) ? l.playingReplayServer : null;
            var keys = recKeys(), lk = liveKey();
            var k = cur && recArr(cur) ? cur : (lk && recArr(lk) && /** @type {RsRecording} */ ((recArr(lk)) as RsRecording).length > 10 ? lk : keys[keys.length - 1]);
            if (k) select(k);
        }
        setTab(tab);
        /* where it was moved to last time (first opening of the page), else bottom centre */
        var sp = !/** @type {RsWin} */ ((W) as RsWin).style.top && savedPos();
        if (sp) placeAt(sp.x, sp.y); else keepOnScreen();
        if (!uiTimer) uiTimer = setInterval(ui, 250);
        ui();
    }
    function close() {
        deactivateView();
        cancelPendingSelection();
        libraryGeneration++;
        clearDeleteArm();
        if (W) W.style.display = 'none';
        if (uiTimer) { clearInterval(uiTimer); uiTimer = 0; }
        /* a ?replay= download still running would open the Studio again when it arrives */
        urlJob.cancel();
        /* closing ends the playback session (see dispose): the stopped replay world stays shown,
         * still as a replay, until a server is joined */
        dispose('stopped');
    }
    function isOpen() { return !!(W && W.style.display !== 'none'); }
    function ui() {
        /* the shown recording was dropped from memory (newer ones pushed it out) */
        if (REC && recArr(REC.key) !== REC.arr) { REC = null; if (P.driving) { dispose('stopped'); return; } P.playing = false; }
        /* the replay was left while paused (a live server joined): nothing ticks to notice it */
        if (P.driving && !P.ff && !active()) { dispose('stopped'); return; }
        if (!W || W.style.display === 'none') return;
        /* recordings list */
        var keys = recKeys(), sig = keys.join('\n') + '|' + liveKey();
        if (W.selSig !== sig) {
            W.selSig = sig;
            while (W.sel.firstChild) W.sel.removeChild(W.sel.firstChild);
            keys.forEach(function (k) {
                var /** @type {RsSpec} */ sp: RsSpec = (window.RecordedArenasSpecifications || {})[k] || [], d0 = +(sp[0] as number) > 0 ? new Date(+(sp[0] as number)) : null;
                var hm = d0 ? d0.getHours() + ':' + (d0.getMinutes() < 10 ? '0' : '') + d0.getMinutes() + ' ' : '';
                var o = el('option', '', hm + serverLabel(k) + (k === liveKey() ? ' \u25cf' : ''));
                o.value = k;
                /** @type {RsWin} */ ((W) as RsWin).sel.appendChild(o);
            });
        }
        if (REC) W.sel.value = REC.key;
        var lb = document.getElementById('lm-replay-bar');
        W.style.bottom = lb && lb.style.display !== 'none' && W.offsetHeight < innerHeight - 80 ? (parseInt(lb.style.bottom, 10) || 14) + 16 + 'px' : '';
        if (!REC) {
            W.info.textContent = T(liveUnrecorded() ? 'notRecorded' : 'noRecYet');
            W.time.textContent = '';
            W.marks.textContent = '';
            W.chips.textContent = '';
            W.fill.style.width = '0';
            W.headEl.style.left = '0';
            W.playB.disabled = true;
            W.revB.disabled = true;
            W.backB.style.display = inReplay() ? '' : 'none';
            protoUi();
            return;
        }
        refreshRec();
        W.playB.disabled = false;
        W.revB.disabled = false;
        var spec = REC.spec, d = +(spec[0] as number) > 0 ? new Date(+(spec[0] as number)) : null;
        /* game info of the recording: region and mode as the old replay window showed them, then the nick */
        /** @param {unknown} v */
        var si = function (v: unknown) { return typeof v === 'string' && v ? ' \u00b7 ' + v.slice(0, 40) : ''; };
        W.info.textContent = (d ? d.toLocaleString() + ' \u00b7 ' : '') + serverLabel(REC.key) + si(spec[2]) + si(spec[1]) + si(spec[3]) +
            ' \u00b7 ' + T('packets', [REC.n]) + (REC.side.est ? ' \u00b7 ' + T('est') : '') + (REC.key === liveKey() ? ' \u00b7 ' + T('live') : '') +
            (REC.arr._lmLib ? ' \u00b7 ' + T('saved') : '');
        var total = Math.max(1, REC.endT);
        /* a step of playing backwards shows where it goes, not the rebuild running up to it */
        var revJob = P.ff && P.ff.rev, cur = tAt(revJob ? /** @type {RsJob} */ ((P.ff) as RsJob).target : P.pos);
        if (!(W.isDragging && W.isDragging())) {
            W.headEl.style.left = Math.min(100, cur / total * 100) + '%';
            W.time.textContent = (P.ff && !revJob ? T('seeking') + ' ' + Math.round((P.pos - P.ff.from) / Math.max(1, P.ff.target - P.ff.from) * 100) + '%' : fmtTime(cur) + ' / ' + fmtTime(REC.endT));
        }
        W.fill.style.width = Math.min(100, cur / total * 100) + '%';
        if (P.inMs != null || P.outMs != null) {
            var a = P.inMs != null ? P.inMs : 0, b = P.outMs != null ? P.outMs : REC.endT;
            W.io.style.display = '';
            W.io.style.left = (a / total * 100) + '%';
            W.io.style.width = Math.max(0, (b - a) / total * 100) + '%';
        } else W.io.style.display = 'none';
        var playing = P.playing || !!(P.ff && P.ff.resume), fwd = playing && P.dir > 0, rev = playing && P.dir < 0;
        W.playB.textContent = fwd ? '\u275a\u275a' : '\u25b6';
        W.playB.title = fwd ? T('pause') : T('play');
        W.revB.textContent = rev ? '\u275a\u275a' : '\u25c0';
        W.revB.title = rev ? T('pause') : T('playRev');
        W.revB.classList.toggle('on', rev);
        if (W.fx.value !== OPT.fx) W.fx.value = OPT.fx;
        protoUi();
        if (String(P.speed) !== W.spd.value) W.spd.value = String(P.speed);
        W.backB.style.display = inReplay() ? '' : 'none';
        /* P2 fix #90: also disable save when the recording has no _lmLib yet but
         * a save is already in progress (prevents duplicate saves from rapid clicks) */
        W.saveB.disabled = !!REC.arr._lmLib || !!REC.arr._lmSaving;
        /* markers (rebuilt only when they change) */
        var msig = REC.key + ':' + REC.marks.length + ':' + Math.round(total / 1000);
        if (W.marksSig !== msig) {
            W.marksSig = msig;
            W.marks.textContent = '';
            W.chips.textContent = '';
            REC.marks.forEach(function (m) {
                var k = KIND[m.k] || KIND.kill, label = markLabel(m) + ' ' + fmtTime(m.t);
                /** @param {Event} e */
                var jump = function (e: Event) { e.preventDefault(); e.stopPropagation(); seekTime(Math.max(0, m.t - 2000)); };
                var mk = el('div', 'left:' + (m.t / total * 100) + '%;', null, { 'class': 'lm-rs-mk', title: label });
                var bar = el('i', 'background:' + k.c + ';');
                mk.appendChild(bar);
                mk.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
                mk.addEventListener('click', jump);
                /** @type {RsWin} */ ((W) as RsWin).marks.appendChild(mk);
                var chip = el('span', '', null, { 'class': 'lm-rs-chip', title: label });
                chip.appendChild(el('b', 'color:' + k.c + ';', k.s));
                chip.appendChild(document.createTextNode(markLabel(m) + ' \u00b7 ' + fmtTime(m.t)));
                chip.addEventListener('click', jump);
                /** @type {RsWin} */ ((W) as RsWin).chips.appendChild(chip);
            });
        }
    }

    /* library list */
    var libraryGeneration = 0;
    function refreshLibrary() {
        if (!W || !isOpen() || tab !== 'library') return;
        var owner = W, generation = ++libraryGeneration;
        function current() {
            return W === owner && generation === libraryGeneration && isOpen() && tab === 'library';
        }
        libState = 'loading';
        drawLibrary();
        libList().then(function (list) {
            if (!current()) return;
            libCache = list; libState = 'ok'; drawLibrary();
        }, function () {
            if (!current()) return;
            libState = 'error'; drawLibrary();
        });
        if (navigator.storage && navigator.storage.estimate) {
            navigator.storage.estimate().then(function (q) {
                if (current() && q && q.quota) owner.usage.textContent = T('storage') + ': ' + fmtBytes(q.usage || 0) + ' / ' + fmtBytes(q.quota);
            }, function () { });
        }
    }
    function drawLibrary() {
        if (!W || !isOpen() || tab !== 'library') return;
        clearDeleteArm();
        /* recordings in memory that are not saved yet */
        W.mem.textContent = '';
        /* recKeys() gives only keys that have a recording */
        var unsaved = recKeys().filter(function (k) { return !/** @type {RsRecording} */ ((recArr(k)) as RsRecording)._lmLib; });
        if (unsaved.length) {
            W.mem.appendChild(el('div', 'margin:2px 0;', T('inMem'), { 'class': 'lm-rs-dim' }));
            var row = el('div', 'display:flex;', null, { 'class': 'lm-rs-scroll' });
            unsaved.forEach(function (k) {
                row.appendChild(btn('\u2b07 ' + serverLabel(k) + (k === liveKey() ? ' \u25cf' : ''), T('save'), function () { saveMemory(k); }));
            });
            W.mem.appendChild(row);
        }
        W.list.textContent = '';
        if (libState === 'error') { W.list.appendChild(el('div', 'padding:10px 8px;', T('noLib'))); return; }
        var list = sortRecords(searchRecords(libCache, W.q.value), W.sort.value);
        if (!list.length) { W.list.appendChild(el('div', 'padding:10px 8px;', libState === 'loading' ? '\u2026' : T('empty'), { 'class': 'lm-rs-dim' })); return; }
        list.forEach(function (m) { /** @type {RsWin} */ ((W) as RsWin).list.appendChild(libItem(m)); });
    }
    /** @param {RsRecord} m */
    function libItem(m: RsRecord) {
        var it = el('div', '', null, { 'class': 'lm-rs-item' });
        var top = el('div', 'display:flex;align-items:center;gap:4px;');
        var name = el('b', 'flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', m.name);
        top.appendChild(name);
        top.appendChild(btn('\u25b6', T('play'), function () {
            cancelPendingSelection();
            urlJob.cancel();
            var generation = selectionGeneration;
            function current() { return generation === selectionGeneration && isOpen() && tab === 'library'; }
            libGet(m.id).then(function (o) {
                if (!current()) return;
                if (!o.meta || !o.data) { toast('error', T('badFile')); return; }
                var key = materialize(o.meta, o.data);
                if (!key) return;
                select(key);
                setTab('player');
                play(1);
            }, function (e) { if (current()) libError(e); });
        }));
        top.appendChild(btn('\u270e', T('rename'), function () { editField(it, m, 'name'); }));
        top.appendChild(btn('#', T('tags'), function () { editField(it, m, 'tags'); }));
        top.appendChild(btn('\u2b07', T('export'), function () { exportLibrary(m); }));
        var del = btn('\u2716', T('del'), function () {
            if (!delArm || delArm.id !== m.id || delArm.button !== del) {
                clearDeleteArm();
                del.textContent = T('delSure');
                var arm = { id: m.id, button: del, timer: 0 };
                delArm = arm;
                arm.timer = setTimeout(function () { if (delArm === arm) clearDeleteArm(); }, 3000);
                return;
            }
            clearDeleteArm();
            libDelete(m.id).then(function () {
                (window.RecordedProtocolArenas || []).forEach(/** @param {string} k */ function (k: string) { var a = recArr(k); if (a && a._lmLib === m.id) delete a._lmLib; });
                refreshLibrary();
            }, libError);
        });
        top.appendChild(del);
        it.appendChild(top);
        var sub = el('div', 'margin-top:2px;', null, { 'class': 'lm-rs-dim' });
        m.tags.forEach(function (t) { sub.appendChild(el('span', '', '#' + t, { 'class': 'lm-rs-tag' })); });
        sub.appendChild(document.createTextNode(new Date(m.date).toLocaleString() + ' \u00b7 ' + m.server + (m.nick ? ' \u00b7 ' + m.nick : '') + ' \u00b7 ' + fmtTime(m.duration) +
            (m.est ? '~' : '') + (m.peakMass ? ' \u00b7 ' + T('peak') + ' ' + fmtMass(m.peakMass) : '') + ' \u00b7 ' + fmtBytes(m.bytes) + (m.marks ? ' \u00b7 ' + m.marks + ' \u2691' : '')));
        it.appendChild(sub);
        return it;
    }
    /** @param {HTMLElement} it @param {RsRecord} m @param {string} field */
    function editField(it: HTMLElement, m: RsRecord, field: string) {
        /* one editor per item: a second Rename / Tags press added another row, and their saves undid each other */
        var prev = it.querySelector('.lm-rs-edit');
        if (prev) prev.remove();
        var box = el('div', 'display:flex;gap:4px;margin-top:4px;', null, { 'class': 'lm-rs-edit' });
        var inp = el('input', 'flex:1 1 auto;min-width:40px;', null, { type: 'text', maxlength: field === 'name' ? '80' : '260' });
        inp.value = field === 'name' ? m.name : m.tags.join(', ');
        /** @param {boolean} saveIt */
        var done = function (saveIt: boolean) {
            if (saveIt) {
                /** @type {RsRecord} */
                var c: RsRecord = JSON.parse(JSON.stringify(m));
                if (field === 'name') c.name = inp.value; else c.tags = parseTags(inp.value);
                libUpdateMeta(c).then(function () {
                    /* on the shown record too, once saved (a failed save kept the unsaved value on
                     * the row): an edit opened before the list is drawn again starts from it */
                    if (field === 'name') m.name = c.name; else m.tags = c.tags;
                    refreshLibrary();
                }, libError);
            }
            box.remove();
        };
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); });
        inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
        box.appendChild(inp);
        box.appendChild(btn('\u2713', '', function () { done(true); }));
        box.appendChild(btn('\u2715', '', function () { done(false); }));
        it.appendChild(box);
        inp.focus();
    }

    /* a language change: the fixed labels, then everything ui() and the library draw */
    if (window.LMi18n && window.LMi18n.onChange) window.LMi18n.onChange(function () {
        if (!W) return;
        if (ctl) ctl.refresh();
        W.marksSig = '';
        if (isOpen()) { ui(); if (tab === 'library') refreshLibrary(); else if (VIEWS[tab]) drawView(); }
    });

    /* entry point used by ogario.v4.js (window.lmReplayStudio) */
    RS.run = function (action, arg) {
        /* another replay asked for (Death recap, a replay^ token): a pending
         * ?replay= download no longer is what the player wants */
        if (action === 'watch') urlJob.cancel();
        if (action === 'close') return close();
        /* arg: [recording key, start packet] */
        if (action === 'watch') return Array.isArray(arg) ? watch(arg[0], arg[1]) : watch(arg as string, 0);
        /* arg: [URL, start packet, end packet] */
        if (action === 'url') return Array.isArray(arg) ? loadUrl(arg[0], arg[1], arg[2]) : loadUrl(arg as string | null | undefined);
        /* arg: a games view ('coach', 'goals', ...): the Coach and objective toasts open theirs */
        if (action === 'view') { open(); return setTab(arg as string); }
        return open(arg as string | undefined);
    };
    RS.open = open;
    RS.close = close;
    RS.recordingEvicted = function (key) {
        if (REC && REC.key === key && recArr(key) !== REC.arr) {
            REC = null;
            if (P.driving) dispose('stopped');
            else P.playing = false;
        }
    };
    /* the library for scripts and the smoke test */
    RS.store = { list: libList, get: libGet, put: libPut, update: libUpdateMeta, remove: libDelete };
    RS.state = function () {
        return { open: isOpen(), key: REC && REC.key, pos: P.pos, n: REC ? REC.n : 0, playing: P.playing, driving: P.driving, speed: P.speed, dir: P.dir, fx: OPT.fx, stopAt: P.stopAt, marks: REC ? REC.marks.length : 0, seeking: !!P.ff };
    };
    /* the transport without the window, for scripts and developers/tests/replaystudio.js */
    RS.drive = { play: play, pause: pause, seek: seekTo, step: stepPacket, speed: setSpeed, select: select, clip: /** @param {number | null} inMs @param {number | null} outMs */ function (inMs: number | null, outMs: number | null) { P.inMs = inMs; P.outMs = outMs; return makeClip(); } };
})();
