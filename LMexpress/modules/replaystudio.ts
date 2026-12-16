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
 * (packet 0, or a "clear all" packet the playback has passed: see lmReplayCheckpointTake, replay-runtime.js) up to the target, in slices
 * so the page stays responsive; forward seeks only run ahead. Playing backwards goes in such steps
 * (the packets only say what changed, so they cannot be undone one by one); it is not continuous. */
(function () {
    'use strict';
    function rsNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('replaystudio: a needed value is not set');
        return v;
    }
    /* the Rs* types: developers/types/modules.d.ts (the window, replaystudio/replaystudio-ui.ts, uses them too) */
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
    function limitErr(what: string): RsErr { var e: RsErr = new Error('replay too large: ' + what); e.lmBig = true; return e; }
    function staleErr(): RsErr { var e: RsErr = new Error('replaced by a newer request'); e.lmStale = true; return e; }

    function isNum(v: unknown): v is number { return typeof v === 'number' && isFinite(v); }

    /* absolute times -> whole-ms deltas (smaller in JSON) */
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
    function estTimes(n: number): number[] {
        var out = new Array(n);
        for (var i = 0; i < n; i++) out[i] = i * EST_MS;
        return out;
    }
    /* number of packets whose time is <= ms (the playback position for that time) */
    function posAtTime(t: number[], n: number, ms: number) {
        var lo = 0, hi = n;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (t[mid] <= ms) lo = mid + 1; else hi = mid;
        }
        return lo;
    }
    /* first packet index whose time is >= ms */
    function firstAtOrAfter(t: number[], n: number, ms: number) {
        var lo = 0, hi = n;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (t[mid] < ms) lo = mid + 1; else hi = mid;
        }
        return lo;
    }
    /* newest checkpoint index <= i (cps sorted, starts with 0) */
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
        var out: RsFlat = [], sorted = true;
        for (var i = 0; i + stride <= a.length && out.length < max * stride; i += stride) {
            var ok = true;
            for (var j = 0; j < stride; j++) {
                var v = a[i + j];
                if (j === typeAt) { if (typeof v !== 'string' || v.length !== 1 || EV_TYPES.indexOf(v) === -1) { ok = false; break; } }
                else if (!isNum(v) || Math.abs(v) > 1e9) { ok = false; break; }
            }
            if (!ok || !(a[i] >= 0)) continue;
            if (out.length && a[i] < out[out.length - stride]) sorted = false;
            for (j = 0; j < stride; j++) out.push(a[i + j]);
        }
        if (sorted) return out;
        /* the readers look times up by binary search (lastIdx) and walk them in order: whole tuples
         * in time order, those of one time as they came (#146 LM-DEEP-REPLAY-04) */
        var order: number[] = [];
        for (i = 0; i < out.length; i += stride) order.push(i);
        order.sort(function (x, y) { return (out[x] as number) - (out[y] as number) || x - y; });
        var res: RsFlat = [];
        for (i = 0; i < order.length; i++) for (j = 0; j < stride; j++) res.push(out[order[i] + j]);
        return res;
    }
    /* Studio data for a file or library entry: { t (deltas), s, e, c, start } */
    function makeSidecar(meta: RsLive | null | undefined, n: number, extra?: { start: number }): RsStored {
        var times = meta && meta.t ? cleanTimes(meta.t, n) : null;
        var side: RsStored = { lmrs: 1, t: times ? encodeTimes(times, n) : null };
        side.s = meta && meta.s ? meta.s.slice() : [];
        side.e = meta && meta.e ? meta.e.slice() : [];
        side.c = meta && meta.c ? meta.c.slice() : [];
        if (!side.t) delete side.t;
        if (extra && extra.start > 0) side.start = extra.start;
        /* protoOk() found meta.p */
        if (protoOk(meta && meta.p)) side.p = /** @type {string} */ ((rsNeed(meta).p) as string);
        var dl = cleanDl(meta && meta.dl);
        if (dl.length) side.dl = dl;
        if (meta && meta.cf === 1) side.cf = 1;
        return side;
    }
    /* dl: Dying Light during the recording (window._lmRecDl in ogario.v4.js), a list of
     * { t, on, i, cy, ck, ps } in time order. Files and entries without it, or with a newer form
     * this version does not know, play with the normal look; unknown fields are dropped. */
    var DL_INTENSITIES = ['competitive', 'immersive', 'nightmare'], DL_MAX = 512;
    /** @param {unknown} a Dying Light points from a file, an entry or the page (untrusted) @returns {RsDl[]} */
    function cleanDl(a: unknown): RsDl[] {
        var out: RsDl[] = [];
        if (!Array.isArray(a)) return out;
        for (var i = 0, lastT = 0; i < a.length && out.length < DL_MAX; i++) {
            var o: RsDlIn | null = a[i];
            if (!o || typeof o !== 'object' || Array.isArray(o) || !isNum(o.t) || o.t < lastT || o.t > 1e9) continue;
            lastT = o.t;
            if (!o.on) { out.push({ t: o.t, on: 0 }); continue; }
            var e: RsDl = { t: o.t, on: 1, i: DL_INTENSITIES.indexOf(o.i as string) !== -1 ? o.i as string : 'immersive', cy: o.cy === 0 || o.cy === false ? 0 : 1 };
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
    function dlAt(dl: RsDl[] | null | undefined, ms: number): RsDlLook | null {
        var e = null;
        for (var i = 0; dl && i < dl.length && dl[i].t <= ms; i++) e = dl[i];
        if (!e || !e.on) return null;
        var r: RsDlLook = { on: 1, i: e.i, cy: e.cy };
        if (e.ck != null) r.ck = e.ck + (e.ps ? 0 : Math.max(0, ms - e.t));
        return r;
    }
    /* the part of dl for a clip from fromT to toT, times from base: the state at fromT first */
    function cutDl(dl: RsDl[] | null | undefined, base: number, fromT: number, toT: number): RsDlLook[] {
        var out: RsDlLook[] = [], s = dlAt(dl, fromT), last = null;
        for (var i = 0; dl && i < dl.length && dl[i].t <= fromT; i++) last = dl[i];
        if (s) {
            s.t = Math.max(0, fromT - base);
            if (last && last.ps) s.ps = 1;
            out.push(s);
        }
        for (i = 0; dl && i < dl.length; i++) {
            var e = dl[i];
            if (e.t <= fromT || e.t > toT) continue;
            /* a copy field by field (the fields cleanDl kept: plain objects, own fields only) */
            var c: RsDlLook = Object.assign({}, e);
            c.t = e.t - base;
            out.push(c);
        }
        return out;
    }
    /* p: the protocol of the server the packets came from (legendmod.serverType when it was
     * recorded, one of window.LM_REPLAY_PROTOCOLS in ogario.v4.js). Not the replay connection,
     * which is never the original server. Files without it (older ones) guess it from the name. */
    function protoOk(p: unknown): p is string {
        /* as strings: any text is looked up */
        var list: readonly string[] | undefined = window.LM_REPLAY_PROTOCOLS;
        return typeof p === 'string' && !!list && list.indexOf(p) !== -1;
    }
    /* validates an untrusted sidecar (files can come from links); returns
     * { t: absolute times or null, est, s, e, c, start, p, dl } */
    /** @param {unknown} o a Studio object from a file, link or entry (untrusted JSON, checked field by field) @param {number} n @returns {RsSide} */
    function readSidecar(o: unknown, n: number): RsSide {
        var r: RsSide = { t: null, est: true, s: [], e: [], c: [], start: 0, p: '', dl: [] };
        if (!o || typeof o !== 'object' || Array.isArray(o)) return r;
        /* a plain object: each field is read as unknown and checked */
        var f = o as Record<string, unknown>, start = f['start'], p = f['p'];
        if (f['lmrs'] !== 1) return r;
        var t = decodeTimes(f['t'], n);
        if (t) { r.t = t; r.est = false; }
        r.s = cleanFlat(f['s'], 4, 100000) as number[];
        r.e = cleanFlat(f['e'], 3, 60000, 1);
        r.c = cleanFlat(f['c'], 3, 150000) as number[];
        if (isNum(start) && Number.isInteger(start) && start > 0 && start < n) r.start = start;
        if (protoOk(p)) r.p = p;
        r.dl = cleanDl(f['dl']);
        /* #229 R1: the cursor in server coordinates; absent (older files): in the client frame */
        if (f['cf'] === 1) r.cf = 1;
        return r;
    }
    /* readSidecar's form (an in-memory recording) back to the stored form */
    function sideOut(rs: RsSide, n: number): RsStored {
        var o: RsStored = { lmrs: 1, s: rs.s || [], e: rs.e || [], c: rs.c || [] };
        if (rs.t && !rs.est) o.t = encodeTimes(rs.t, n);
        if (rs.start > 0) o.start = rs.start;
        if (protoOk(rs.p)) o.p = rs.p;
        if (rs.dl && rs.dl.length) o.dl = cleanDl(rs.dl);
        if (rs.cf === 1) o.cf = 1;
        return o;
    }
    function findSidecar(spec: unknown) {
        if (!Array.isArray(spec)) return null;
        for (var i = spec.length - 1; i >= 0; i--) {
            var o: { lmrs?: unknown } | null = spec[i];
            if (o && typeof o === 'object' && !Array.isArray(o) && o.lmrs === 1) return o;
        }
        return null;
    }

    /* Bookmarks from the samples and events (times in ms from the recording start). */
    function detectBookmarks(side: RsMarkSrc, opts?: { endT?: number }): RsMark[] {
        opts = opts || {};
        var e = side.e || [], s = side.s || [], marks: RsMark[] = [];
        var endT = isNum(opts.endT) ? opts.endT : Infinity;
        var ev = function (type: string) {
            var out = [];
            for (var i = 0; i + 2 < e.length; i += 3) if (e[i + 1] === type && (+e[i]) <= endT) out.push([+e[i], +e[i + 2]]);
            /* recorded in order; a file may not be */
            return out.sort(function (a, b) { return a[0] - b[0]; });
        };
        /* events of one type close together are one bookmark */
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
        var splits = ev('p'), feeds = ev('f'), cur: { t: number, n: number } | null = null;
        var flushSplit = function () { if (cur && cur.n >= 2) marks.push({ t: cur.t, k: 'split', v: cur.n, n: cur.n }); };
        splits.forEach(function (x) {
            if (cur && x[0] - cur.t <= 350) { cur.n += Math.max(1, x[1]); return; }
            flushSplit();
            cur = { t: x[0], n: Math.max(1, x[1]) };
        });
        flushSplit();
        /* an entry of a list sorted by time within [t - before, t + after]: a binary search for the first
         * at or after the window's start (a scan of the whole list per sample made a long recording's
         * bookmarks cost samples x events, #146 LM-DEEP-REPLAY-10) */
        var near = function (list: number[][], t: number, before: number, after: number) {
            var lo = 0, hi = list.length, from = t - before;
            while (lo < hi) { var mid = (lo + hi) >> 1; if (list[mid][0] < from) lo = mid + 1; else hi = mid; }
            return lo < list.length && list[lo][0] <= t + after;
        };
        var splitMarks = marks.filter(function (m) { return m.k === 'split'; }).map(function (m) { return [m.t]; });
        /* the splits seen in the samples, in sample order: sorted while the samples are (readSidecar
         * sorts them; a live recording records them in order), else looked through one by one */
        var jumps: number[][] = [], jumpsSorted = true;
        var nearJump = function (t: number, before: number, after: number) {
            if (jumpsSorted) return near(jumps, t, before, after);
            for (var j = 0; j < jumps.length; j++) if (jumps[j][0] >= t - before && jumps[j][0] <= t + after) return true;
            return false;
        };
        /* from the samples: cells jump (splits not sent by this client), 1st place, big loss/gain */
        var prev = null, wasFirst = false, lostFirstAt = -Infinity, lossCool = -Infinity, gainCool = -Infinity;
        /* RA-10-05: chronological samples (including equal timestamps) have an amortized O(1)
         * window update. Heads advance instead of shifting arrays. Keep the old window semantics
         * for a direct, out-of-order helper call; imported sidecars are sorted by cleanFlat. */
        var ordered = true;
        for (var j = 4; j + 3 < s.length; j += 4) {
            if (s[j] < s[j - 4]) { ordered = false; break; }
        }
        var first = 0, maxHead = 0, minHead = 0, maxWin: number[] = [], minWin: number[] = [];
        var noKillEvents = !kills.length;
        for (var i = 0; i + 3 < s.length; i += 4) {
            var t = s[i], m = s[i + 1], c = s[i + 2], pos = s[i + 3];
            if (t > endT) break;
            if (prev && t - prev.t <= 700 && c - prev.c >= 6 && !near(splitMarks, t, 1000, 1000) && !nearJump(t, 1000, 1000) && !near(viruses, t, 700, 100)) {
                marks.push({ t: prev.t, k: 'split', v: c, n: c - prev.c });
                if (jumps.length && prev.t < jumps[jumps.length - 1][0]) jumpsSorted = false;
                jumps.push([prev.t]);
            }
            if (pos === 1 && !wasFirst && t - lostFirstAt >= 5000) marks.push({ t: t, k: 'top1', v: m, n: 1 });
            if (pos === 1) wasFirst = true;
            else if (wasFirst) { wasFirst = false; lostFirstAt = t; }
            /* window of the last 2 s */
            while (first < i && t - s[first] > 2000) first += 4;
            var hi = 0, lo = Infinity;
            if (ordered) {
                while (maxHead < maxWin.length && maxWin[maxHead] < first) maxHead++;
                while (minHead < minWin.length && minWin[minHead] < first) minHead++;
                if (maxHead < maxWin.length) hi = Math.max(0, s[maxWin[maxHead] + 1]);
                if (minHead < minWin.length) lo = s[minWin[minHead] + 1];
            } else {
                for (var w = first; w < i; w += 4) {
                    if (s[w + 1] > hi) hi = s[w + 1];
                    if (s[w + 1] < lo) lo = s[w + 1];
                }
            }
            if (m > 0 && hi - m >= 300 && m <= hi * 0.65 && t >= lossCool && !near(feeds, t, 2000, 0)) {
                marks.push({ t: t, k: 'loss', v: hi - m, n: 1 });
                lossCool = t + 3000;
            }
            if (noKillEvents && lo !== Infinity && m - lo >= 200 && m >= lo * 1.3 && t >= gainCool && !near(viruses, t, 1000, 200)) {
                marks.push({ t: t, k: 'gain', v: m - lo, n: 1 });
                gainCool = t + 3000;
            }
            if (ordered) {
                while (maxWin.length > maxHead && s[maxWin[maxWin.length - 1] + 1] <= m) maxWin.pop();
                while (minWin.length > minHead && s[minWin[minWin.length - 1] + 1] >= m) minWin.pop();
                maxWin.push(i);
                minWin.push(i);
            }
            prev = { t: t, m: m, c: c };
        }
        /* a loss right before a death is part of that death */
        marks = marks.filter(function (mk) {
            if (mk.k !== 'loss') return true;
            return !near(deaths, mk.t, 0, 1500);
        });
        marks.sort(function (a, b) { return a.t - b.t; });
        return marks;
    }
    function peakMass(side: RsMarkSrc) {
        var p = 0, s = side.s || [], e = side.e || [], i;
        for (i = 1; i < s.length; i += 4) if (s[i] > p) p = s[i];
        for (i = 0; i + 2 < e.length; i += 3) if (e[i + 1] === 'd' && (+e[i + 2]) > p) p = +e[i + 2];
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
        var cy = /** @type {RsFlat} */ ((p > 0 && Array.isArray(opts.carry) ? opts.carry : null) as RsFlat), seen: Record<string, number> = {};
        for (i = cy ? cy.length - 2 : -1; i >= 0; i -= 2) {
            if (!((+cy[i]) < p) || !cy[i + 1] || seen[cy[i + 1]]) continue;
            seen[cy[i + 1]] = 1;
            idx.push(+cy[i]);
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
    function cutSide(side: RsSide, base: number, fromT: number, toT: number) {
        var f = function (a: RsFlat, stride: number): RsFlat {
            var out = [];
            for (var i = 0; i + stride <= (a || []).length; i += stride) {
                if ((+a[i]) < fromT || (+a[i]) > toT) continue;
                out.push((+a[i]) - base);
                for (var j = 1; j < stride; j++) out.push(a[i + j]);
            }
            return out;
        };
        return { s: f(side.s, 4) as number[], e: f(side.e, 3), c: f(side.c, 3) as number[], dl: cutDl(side.dl || (side.live && side.live.dl), base, fromT, toT), cf: side.cf === 1 ? 1 : 0 };
    }

    /* Library entries (metadata only; the packets are stored separately) */
    function cleanText(v: unknown, max: number) {
        return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
    }
    /** @param {unknown} r a stored or new entry (untrusted, checked field by field) @returns {RsRecord | null} */
    function validateRecord(r: unknown): RsRecord | null {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
        /* a plain object: each field is read as unknown and checked */
        var f = r as Record<string, unknown>;
        var id = f['id'], date = f['date'], packets = f['packets'], duration = f['duration'], peak = f['peakMass'], bytes = f['bytes'], marks = f['marks'];
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
        if (!isNum(date) || date <= 0) return null;
        if (!isNum(packets) || !Number.isInteger(packets) || packets < 1 || packets > MAX_PACKETS) return null;
        var tags: unknown[] = Array.isArray(f['tags']) ? f['tags'] : [];
        var out: RsRecord = {
            id: id,
            v: 1,
            name: cleanText(f['name'], 80) || 'Replay', // i18n-ok: stored default name of a library entry (data, not UI)
            tags: [],
            date: date,
            server: cleanText(f['server'], 200),
            key: cleanText(f['key'], 300),
            nick: cleanText(f['nick'], 60),
            duration: isNum(duration) && duration >= 0 ? Math.min(duration, MAX_SPAN) : 0,
            peakMass: isNum(peak) && peak >= 0 ? Math.round(Math.min(peak, 1e9)) : 0,
            packets: packets,
            bytes: isNum(bytes) && bytes >= 0 ? bytes : 0,
            marks: isNum(marks) && Number.isInteger(marks) && marks >= 0 ? marks : 0,
            est: !!f['est'],
            clip: !!f['clip']
        };
        for (var i = 0; i < tags.length && out.tags.length < 10; i++) {
            var tg = cleanText(tags[i], 24).toLowerCase();
            if (tg && out.tags.indexOf(tg) === -1) out.tags.push(tg);
        }
        return out;
    }
    function parseTags(text: unknown): string[] {
        return String(text || '').split(/[,;#]+/).map(function (x) { return cleanText(x, 24).toLowerCase(); }).filter(Boolean).slice(0, 10);
    }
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
    function viewBytes(dv: DataView) { return new Uint8Array(dv.buffer, dv.byteOffset || 0, dv.byteLength); }
    function packPackets(list: DataView[]) {
        var total = 0, i;
        for (i = 0; i < list.length; i++) {
            var len = list[i] ? list[i].byteLength : 0;
            /* one packet within the budget of a .lm file's, as unpackPackets reads it (#146 LM-DEEP-REPLAY-09) */
            if (len > LIMITS.packetBytes) throw limitErr('packet ' + i);
            total += len;
        }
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
    /* a stored entry's packet buffer and lengths as packPackets writes them, within the budgets of a
     * .lm file (LIMITS: packets, one packet, all bytes) and with the lengths covering the buffer
     * exactly; a library entry (a script's, an old or damaged one) was copied with a packet over the
     * size limit, past the byte budget, or with bytes no packet held (#146 LM-DEEP-REPLAY-09) */
    function packedOk(buf: unknown, lens: unknown): buf is ArrayBuffer {
        if (!(buf instanceof ArrayBuffer) || !(lens instanceof ArrayBuffer) || lens.byteLength % 4) return false;
        var L = new Uint32Array(lens), sum = 0;
        if (L.length > LIMITS.packets || buf.byteLength > LIMITS.bytes) return false;
        for (var i = 0; i < L.length; i++) {
            if (L[i] > LIMITS.packetBytes) return false;
            sum += L[i];
        }
        return sum === buf.byteLength;
    }
    /* each packet gets its own buffer, like live ones (some handlers read data.buffer) */
    function unpackPackets(buf: unknown, lens: unknown): DataView[] | null {
        /* the lengths must fit the stored bytes before any packet is copied */
        if (!packedOk(buf, lens)) return null;
        var L = new Uint32Array(lens as ArrayBuffer), off = 0, i;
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
    function binStr(dv: DataView) {
        var bytes = viewBytes(dv), out = '';
        /* apply takes a typed array as the argument list too (its declared type wants number[]) */
        for (var i = 0; i < bytes.length; i += 32768) out += /** @type {{ apply(thisArg: null, args: Uint8Array): string }} */ ((String.fromCharCode) as { apply(thisArg: null, args: Uint8Array): string }).apply(null, bytes.subarray(i, i + 32768));
        return out;
    }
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
    function lmFilePacketPart(packet: DataView | undefined): string {
        return JSON.stringify(packet ? binStr(packet) : '');
    }
    function lmFileParts(packets: DataView[], spec: unknown, side?: RsStored | null): string[] {
        var parts = ['['];
        for (var i = 0; i < packets.length; i++) parts.push(lmFilePacketPart(packets[i]), ',');
        parts.push(JSON.stringify(fileSpec(spec, side)), ']');
        return parts;
    }
    function replayExportPolicy(current: () => boolean): RsExportSlicePolicy {
        return {
            now: function () { return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now(); },
            yieldTask: function () {
                return new Promise<void>(function (resolve) {
                    if (typeof setTimeout === 'function') setTimeout(resolve, 0);
                    else Promise.resolve().then(resolve);
                });
            },
            current: current,
            sliceMs: 4,
            maxPackets: 128
        };
    }
    async function lmFilePartsCooperative(packets: readonly DataView[], frozenSpecJson: string, policyOrCurrent?: RsExportSlicePolicy | (() => boolean)): Promise<string[]> {
        var policy: RsExportSlicePolicy = typeof policyOrCurrent === 'function'
            ? replayExportPolicy(policyOrCurrent)
            : (policyOrCurrent || replayExportPolicy(function () { return true; }));
        if (!Number.isFinite(policy.sliceMs) || policy.sliceMs <= 0 || !Number.isSafeInteger(policy.maxPackets) || policy.maxPackets < 1) {
            throw new Error('invalid replay export slice policy');
        }
        if (!policy.current()) throw staleErr();
        var parts: string[] = ['['];
        var i = 0;
        try {
            while (i < packets.length) {
                if (!policy.current()) throw staleErr();
                var t0 = policy.now();
                var count = 0;
                do {
                    parts.push(lmFilePacketPart(packets[i]), ',');
                    i++;
                    count++;
                } while (i < packets.length && count < policy.maxPackets && policy.now() - t0 < policy.sliceMs);
                if (i < packets.length) await policy.yieldTask();
            }
            if (!policy.current()) throw staleErr();
            parts.push(frozenSpecJson, ']');
            return parts;
        } catch (e) {
            parts.length = 0;
            throw e;
        }
    }
    function buildLmResult(packets: DataView[], spec: RsSpec): RsParsedFile {
        return { packets: packets, spec: spec, side: readSidecar(findSidecar(spec), packets.length) };
    }
    function parseLmText(text: string): RsParsedFile {
        if (text.length > LIMITS.fileBytes) throw limitErr('file');
        var a = JSON.parse(text);
        if (!Array.isArray(a) || a.length < 2) throw new Error('not a replay file');
        if (a.length - 1 > LIMITS.packets) throw limitErr('packets');
        var n = a.length - 1, packets = new Array(n), i, total = 0;
        /* all packets are checked before their bytes are allocated */
        for (i = 0; i < n; i++) {
            if (typeof a[i] !== 'string') throw new Error('packet ' + i + ' is not a string');
            if ((a[i] as string).length > LIMITS.packetBytes) throw limitErr('packet ' + i);
            total += (a[i] as string).length;
        }
        if (total > LIMITS.bytes) throw limitErr('bytes');
        for (i = 0; i < n; i++) packets[i] = strView(a[i]);
        var spec = Array.isArray(a[n]) ? a[n] : [];
        return buildLmResult(packets, spec);
    }

    var PARSE_WORKER_MIN_CHARS = 262144;
    var PARSE_WORKER_IDLE_MS = 30000;
    type RsParseErr = RsErr & { _lmFatal?: boolean };
    type RsParseJob = { resolve: (r: RsParsedFile) => void; reject: (e: unknown) => void; current: () => boolean };
    type RsParseWorkerReply = { id?: unknown; ok?: unknown; buf?: unknown; lens?: unknown; spec?: unknown; message?: unknown; lmBig?: unknown };
    var _lmParseWorker: Worker | null = null;
    var _lmParseWorkerUrl = '';
    var _lmParseWorkerIdleTimer: ReturnType<typeof setTimeout> | null = null;
    var _lmParseWorkerSeq = 0;
    var _lmParseWorkerBroken = false;
    var _lmParseWorkerPending: Record<string, RsParseJob> = {};

    function canUseParseWorker(): boolean {
        return !_lmParseWorkerBroken && typeof Worker === 'function' && typeof Blob === 'function' &&
            typeof URL === 'function' && typeof URL.createObjectURL === 'function';
    }
    function terminateParseWorker(revoke?: boolean): void {
        if (_lmParseWorker) {
            var worker = _lmParseWorker;
            _lmParseWorker = null;
            worker.onmessage = worker.onerror = worker.onmessageerror = null;
            try { worker.terminate(); } catch (e) { }
        }
        if (_lmParseWorkerIdleTimer) {
            clearTimeout(_lmParseWorkerIdleTimer);
            _lmParseWorkerIdleTimer = null;
        }
        if (revoke && _lmParseWorkerUrl && typeof URL === 'function' && typeof URL.revokeObjectURL === 'function') {
            try { URL.revokeObjectURL(_lmParseWorkerUrl); } catch (e) { }
            _lmParseWorkerUrl = '';
        }
    }
    function rejectAllParsePending(err: RsParseErr): void {
        var ids = Object.keys(_lmParseWorkerPending);
        if (!ids.length) return;
        var map = _lmParseWorkerPending;
        _lmParseWorkerPending = {};
        if (_lmParseWorkerIdleTimer) {
            clearTimeout(_lmParseWorkerIdleTimer);
            _lmParseWorkerIdleTimer = null;
        }
        for (var i = 0; i < ids.length; i++) map[ids[i]].reject(err);
    }
    function cancelStaleParseWorkers(): void {
        var ids = Object.keys(_lmParseWorkerPending);
        if (!ids.length) return;
        for (var i = 0; i < ids.length; i++) {
            var id = ids[i], job = _lmParseWorkerPending[id];
            if (job && !job.current()) {
                delete _lmParseWorkerPending[id];
                job.reject(staleErr());
            }
        }
        if (!Object.keys(_lmParseWorkerPending).length && _lmParseWorker) terminateParseWorker();
    }
    function scheduleParseWorkerIdle(worker: Worker): void {
        if (_lmParseWorkerIdleTimer) clearTimeout(_lmParseWorkerIdleTimer);
        _lmParseWorkerIdleTimer = null;
        if (Object.keys(_lmParseWorkerPending).length || typeof setTimeout !== 'function') return;
        var timer = setTimeout(function () {
            if (_lmParseWorker !== worker || _lmParseWorkerIdleTimer !== timer) return;
            _lmParseWorkerIdleTimer = null;
            if (!Object.keys(_lmParseWorkerPending).length) terminateParseWorker();
        }, PARSE_WORKER_IDLE_MS);
        _lmParseWorkerIdleTimer = timer;
    }
    function getOrCreateParseWorker(): Worker {
        if (_lmParseWorker) return _lmParseWorker;
        var workerSource = [
            'self.onmessage = function (e) {',
            '  var d = e && e.data ? e.data : {}, id = d.id, text = d.text, lim = d.limits || {};',
            '  try {',
            '    if (typeof text !== "string") throw new Error("not a replay file");',
            '    if (text.length > lim.fileBytes) { var lf = new Error("replay too large: file"); lf.lmBig = true; throw lf; }',
            '    var a = JSON.parse(text);',
            '    if (!Array.isArray(a) || a.length < 2) throw new Error("not a replay file");',
            '    if (a.length - 1 > lim.packets) { var lp = new Error("replay too large: packets"); lp.lmBig = true; throw lp; }',
            '    var n = a.length - 1, total = 0, i, s, j, c, off = 0;',
            '    for (i = 0; i < n; i++) {',
            '      s = a[i];',
            '      if (typeof s !== "string") throw new Error("packet " + i + " is not a string");',
            '      if (s.length > lim.packetBytes) { var lk = new Error("replay too large: packet " + i); lk.lmBig = true; throw lk; }',
            '      total += s.length;',
            '    }',
            '    if (total > lim.bytes) { var lb = new Error("replay too large: bytes"); lb.lmBig = true; throw lb; }',
            '    var bytes = new Uint8Array(total), lens = new Uint32Array(n);',
            '    for (i = 0; i < n; i++) {',
            '      s = a[i];',
            '      lens[i] = s.length;',
            '      for (j = 0; j < s.length; j++) {',
            '        c = s.charCodeAt(j);',
            '        if (c > 255) throw new Error("packet byte " + j + " out of range");',
            '        bytes[off++] = c;',
            '      }',
            '    }',
            '    var spec = Array.isArray(a[n]) ? a[n] : [];',
            '    self.postMessage({ id: id, ok: true, buf: bytes.buffer, lens: lens.buffer, spec: spec }, [bytes.buffer, lens.buffer]);',
            '  } catch (err) {',
            '    self.postMessage({ id: id, ok: false, message: String((err && err.message) || err), lmBig: !!(err && err.lmBig) });',
            '  }',
            '};'
        ].join('\n');
        if (!_lmParseWorkerUrl) _lmParseWorkerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));
        var worker = _lmParseWorker = new Worker(_lmParseWorkerUrl);
        worker.onmessage = function (e: MessageEvent<RsParseWorkerReply>) {
            if (_lmParseWorker !== worker) return;
            var d = e && e.data ? e.data : {};
            var id = typeof d.id === 'string' ? d.id : '';
            var job = id ? _lmParseWorkerPending[id] : undefined;
            if (!job) return;
            delete _lmParseWorkerPending[id];
            scheduleParseWorkerIdle(worker);
            if (!job.current()) {
                job.reject(staleErr());
                return;
            }
            if (!d.ok) {
                var parseErr: RsErr = new Error(String(d.message || 'not a replay file'));
                if (d.lmBig) parseErr.lmBig = true;
                job.reject(parseErr);
                return;
            }
            var packets = unpackPackets(d.buf, d.lens);
            if (!packets) {
                job.reject(new Error('not a replay file'));
                return;
            }
            var spec: RsSpec = Array.isArray(d.spec) ? d.spec : [];
            job.resolve(buildLmResult(packets, spec));
        };
        worker.onerror = function (err) {
            if (_lmParseWorker !== worker) return;
            terminateParseWorker(true);
            var fatalErr: RsParseErr = new Error((err && err.message) || 'Replay parse worker error');
            fatalErr._lmFatal = true;
            rejectAllParsePending(fatalErr);
        };
        worker.onmessageerror = function () {
            if (_lmParseWorker !== worker) return;
            terminateParseWorker(true);
            var fatalErr: RsParseErr = new Error('Replay parse worker reply could not be decoded');
            fatalErr._lmFatal = true;
            rejectAllParsePending(fatalErr);
        };
        return worker;
    }
    function parseLmTextInWorker(text: string, current: () => boolean): Promise<RsParsedFile> {
        return new Promise(function (resolve, reject) {
            var id = 'p' + (++_lmParseWorkerSeq), worker: Worker;
            try {
                worker = getOrCreateParseWorker();
            } catch (e) {
                terminateParseWorker(true);
                var initErr: RsParseErr = new Error(e instanceof Error && e.message ? e.message : String(e));
                initErr._lmFatal = true;
                reject(initErr);
                return;
            }
            if (_lmParseWorkerIdleTimer) {
                clearTimeout(_lmParseWorkerIdleTimer);
                _lmParseWorkerIdleTimer = null;
            }
            _lmParseWorkerPending[id] = { resolve: resolve, reject: reject, current: current };
            try {
                worker.postMessage({ id: id, text: text, limits: LIMITS });
            } catch (ePost) {
                delete _lmParseWorkerPending[id];
                terminateParseWorker(true);
                var postErr: RsParseErr = new Error(ePost instanceof Error && ePost.message ? ePost.message : String(ePost));
                postErr._lmFatal = true;
                reject(postErr);
            }
        });
    }
    function parseLmTextAsync(text: string, optsOrCurrent?: RsParseAsyncOpts): Promise<RsParsedFile> {
        var current = typeof optsOrCurrent === 'function' ? optsOrCurrent
            : (optsOrCurrent && typeof optsOrCurrent.current === 'function' ? optsOrCurrent.current : function () { return true; });
        var minChars = typeof optsOrCurrent === 'object' && optsOrCurrent && typeof optsOrCurrent.minChars === 'number'
            ? optsOrCurrent.minChars : PARSE_WORKER_MIN_CHARS;
        if (!current()) return Promise.reject(staleErr());
        if (text.length > LIMITS.fileBytes) return Promise.reject(limitErr('file'));
        if (text.length < minChars || !canUseParseWorker()) {
            try { return Promise.resolve(parseLmText(text)); }
            catch (e) { return Promise.reject(e); }
        }
        return parseLmTextInWorker(text, current).then(null, function (err) {
            if (!current()) throw staleErr();
            if (err && (err as RsParseErr)._lmFatal) {
                _lmParseWorkerBroken = true;
                terminateParseWorker(true);
                return parseLmText(text);
            }
            throw err;
        });
    }

    /* ?replay= links: an http(s) address of a .lm file (https from an https page, where the
     * browser blocks http anyway) without a user name or password in it. Files on any site
     * load (links point to several), when that site allows it (CORS). { url, name } or null. */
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
    function replayTrusted(url: string, page?: string) {
        var h = '', p = '';
        try { h = new URL(url).hostname.toLowerCase(); } catch (e) { return false; }
        try { p = page ? new URL(page).hostname.toLowerCase() : ''; } catch (e) { }
        return REPLAY_HOSTS.indexOf(h) !== -1 || (!!p && h === p);
    }
    /* a download's text, refused as soon as it passes max bytes (Content-Length first, then
     * while it streams); cur() false = the download was replaced: it stops */
    function readCapped(r: Response, max: number, cur: () => boolean): Promise<string> {
        /* no header: parseInt(null) is NaN, no length known */
        var len = parseInt(/** @type {string} */ ((r.headers && typeof r.headers.get === 'function' ? r.headers.get('content-length') : '') as string), 10);
        if (len > max) return Promise.reject(limitErr('download'));
        var rd = r.body && typeof r.body.getReader === 'function' && typeof TextDecoder === 'function' ? r.body.getReader() : null;
        if (!rd) return Promise.resolve(r.text()).then(function (t) { if (t.length > max) throw limitErr('download'); return t; });
        var dec = new TextDecoder('utf-8'), parts: string[] = [], got = 0;
        var stop = function (e: unknown): never { try { rsNeed(rd).cancel(); } catch (x) { } throw e; };
        var next: () => Promise<string> = function () {
            /* rd: checked above (no reader: r.text()) */
            return rsNeed(rd).read().then(/** @param {ReadableStreamReadResult<Uint8Array>} c */ function (c: ReadableStreamReadResult<Uint8Array>) {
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
    function urlLoader(o: RsUrlOpts) {
        var id = 0, ctl: AbortController | null = null, busy = false;
        var api = {
            load: function (job: RsUrlJob) {
                api.cancel();
                var my = id, cur = function () { return my === id; };
                ctl = typeof AbortController === 'function' ? new AbortController() : null;
                busy = true;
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
                }).catch(function (e: RsErr | null | undefined) {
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
    function urlPlan(l: { play?: boolean } | null, replaying: boolean) { return l && !replaying && (typeof lmMbLiving === 'function' ? lmMbLiving() > 0 : l.play) ? 'ask' : 'watch'; }

    /* m:ss / h:mm:ss, seconds floored: the shared helper (utils/_namespace.js, first on every page) */
    var fmtTime = window.lmUtil.fmtDuration;
    function fmtMass(v: number) { v = Math.round(v || 0); return v >= 10000 ? (v / 1000).toFixed(1) + 'k' : String(v); }
    function fmtBytes(b: number) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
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
        packPackets: packPackets, unpackPackets: unpackPackets, lmFileParts: lmFileParts, lmFilePartsCooperative: lmFilePartsCooperative, parseLmText: parseLmText,
        fileSpec: fileSpec, fmtTime: fmtTime, serverLabel: serverLabel,
        LIMITS: LIMITS, strView: strView, sideOut: sideOut, replayUrl: replayUrl, replayTrusted: replayTrusted, readCapped: readCapped,
        urlLoader: urlLoader, urlPlan: urlPlan
    };

    /* window.LMReplayStudio: lib for the tests, the rest once the page part below has run; the
     * args of run and command come from ogario.v4.js and scripts (untyped callers), hence any */
    var RS: RsApi = window.LMReplayStudio = { lib: lib };
    /* Node tests load this file without a page */
    if (!window.document || !window.document.createElement) return;

    /* P0 fix: block game-action commands (split, feed, spawn, spectate) from reaching
     * the game engine while Replay Studio is driving playback. This prevents macros
     * from firing, the player from accidentally spawning, and camera desyncs.
     * active(): a paused replay left for a live server must not keep blocking them.
     * Owner 2026-12-15 (no reserved keys): blocked by the command the key is bound to in the Hotkeys window,
     * not by a fixed key (Space, W, E, R, T, Enter, Esc were blocked whatever they were bound to, and split
     * or feed moved to another key still ran). These are those keys' commands and their kin. A keyup is
     * never blocked: the key handler releases only a press it took, and a hold taken before the replay
     * (macro feed) ends on its keyup. */
    var BLOCK_CMDS: Record<string, number> = {
        'hk-split': 1, 'hk-doubleSplit': 1, 'hk-tripleSplit': 1, 'hk-popSplit': 1, 'hk-split16': 1, 'hk-crazyDoubleSplit': 1,
        'hk-lineSplit': 1, 'hk-starburst': 1, 'hk-feed': 1, 'hk-macroFeed': 1, 'hk-macroFeedPerm': 1, 'hk-pause': 1,
        'hk-showTop5': 1, 'hk-chatMessage': 1, 'hk-closeWindow': 1, 'hk-quickResp': 1, 'hk-freeSpectate': 1
    };
    /* typing in a text box is not game input: those letters, space, Enter and Esc could not be
     * typed (a search box, chat, renaming a recording) and Esc did not close the box */
    /** @param {unknown} t an event target (an element or not) */
    var typingIn = function (t: unknown) { return !!(t && (/^(INPUT|SELECT|TEXTAREA)$/.test((t as { tagName: string }).tagName) || (t as { isContentEditable?: unknown }).isContentEditable)); };
    /* the game-action command a key press runs (the Hotkeys window's binding), else '' */
    function rsBlocksCommand(cmd: string): boolean {
        return !!(P.driving && cmd && Object.prototype.hasOwnProperty.call(BLOCK_CMDS, cmd) && active());
    }
    function rsBlockedCmd(e: KeyboardEvent): string {
        var hs = window.hotkeysSetup, hk = window.hotkeys, name = '';
        if (!hs || typeof hs.getPressedKey !== 'function' || !hk || typeof hk !== 'object') return '';
        try { name = hs.getPressedKey(e); } catch (eKey) { return ''; }
        var cmd = name && name !== 'spec-messageKey' && name !== 'spec-freeSpectate' && Object.prototype.hasOwnProperty.call(hk, name) ? hk[name] : '';
        return cmd && Object.prototype.hasOwnProperty.call(BLOCK_CMDS, cmd) ? cmd : '';
    }
    document.addEventListener('keydown', function (e) {
        if (P.driving && !typingIn(e.target) && rsBlockedCmd(e) && active()) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);

    /* ------------------------------------------------------------------ */
    /* Text                                                                */
    /* ------------------------------------------------------------------ */
    /* texts come from the language packs (developers/i18n/src/modules*.json);
     * the text direction is window.LMi18n.dir() (languages/lm-i18n.js, required before feature-loaders.js
     * on every page, so no local fallback) */
    var TK = 'modules.replaystudio.';
    /* the backwards play, colour filter and ?replay= link texts (developers/i18n/src/pkg-rp.json) */
    var TK2: Record<string, number> = { playRev: 1, fx: 1, fxNone: 1, fxGrey: 1, fxSepia: 1, fxHue: 1, urlFailed: 1, urlNotLm: 1 };
    /* size limit, link check and source server texts (developers/i18n/src/pkg-n56.json) */
    var TK3: Record<string, number> = { tooBig: 1, urlBad: 1, proto: 1, protoGuess: 1, protoPriv: 1 };
    function T(k: string, v?: unknown): string { return typeof window.lmT === 'function' ? window.lmT((TK3[k] ? 'pkg.n56.' : TK2[k] ? 'pkg.rp.' : TK) + k, v) : k; }
    /* K('play'): a label read again after a language change (see relabels) */
    function K(k: string): () => string { return function () { return T(k); }; }
    var KIND: Record<string, { c: string, s: string }> = {
        death: { c: '#ff4d4d', s: '\u2716' }, kill: { c: '#ffb020', s: '\u25cf' }, virus: { c: '#3ddc84', s: '\u2739' },
        split: { c: '#4da3ff', s: '\u2194' }, top1: { c: '#ffd700', s: '\u2605' }, loss: { c: '#ff7ab6', s: '\u25bc' },
        gain: { c: '#c792ea', s: '\u25b2' }
    };
    function toast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown) {
        /* the one plain-text toast, LM.ui.toast (theme/ui-kit.js: escaped, fails closed); this window
         * is built with LM.ui (el, LocalizedControls), so it keeps no copy of the toastr fallback */
        var u: LmUi | undefined = window.LM && window.LM.ui;
        if (u && typeof u.toast === 'function') u.toast(kind, text);
    }

    /* ------------------------------------------------------------------ */
    /* Recordings in memory                                                */
    /* ------------------------------------------------------------------ */
    function LM() { return window.legendmod || null; }
    function recArr(key: string | null | undefined): RsRecording | null { return key != null && window.RecordedProtocol ? window.RecordedProtocol[key] : null; }
    function recKeys(): string[] {
        var a = window.RecordedProtocolArenas || [];
        return a.filter(/** @param {string} k */ function (k: string) { var r = recArr(k); return r && r.length > 10; });
    }
    function liveKey(): string | null {
        var k = window.temporaryRecordedProtocol, a = recArr(k);
        /* #229 R2: a recording a limit stopped (lmRecRoom: 90000 packets, 100 MiB, the memory budget) is
         * no longer recorded: _lmRecM (boot/runtime-globals.js) hands out no record for it */
        var room = typeof window._lmRecM !== 'function' || !!window._lmRecM();
        return window._lmRecLive && a && k != null && room ? k : null; /* a: k is a key */
    }
    /* #229 R2: the connection's recording that a limit stopped (still the current one, no longer recorded) */
    function stoppedKey(): string | null {
        var k = window.temporaryRecordedProtocol;
        return window._lmRecLive && k != null && recArr(k) && liveKey() !== k ? k : null;
    }
    /* RP-HOST: the replay connection (its state, or the exact host imsolo.pro.replay), never "replay" anywhere in a live address */
    function inReplay() { var l = LM(); return typeof lmIsReplayConn === 'function' ? lmIsReplayConn(l) : !!(l && typeof _lmAddrParts === 'function' && _lmAddrParts(l.ws || '').host === 'imsolo.pro.replay'); }
    /* the replay connection plays this recording: playReplayLM set playingReplayServer from the joined
     * token (a live server joined clears it, replayfunctions); the Join box is not read, typing in it
     * during a replay changes nothing until Join */
    function inReplayOf(key: string) {
        var l = LM();
        return inReplay() && l.playingReplayServer === key;
    }
    /* the recording the Studio shows: times, samples, bookmarks, checkpoints */
    /* code that runs only while a recording is shown (a playback session, after open()) casts it
     * to RsRec */
    var REC: RsRec | null = null;
    function openRec(key: string): RsRec | null {
        var arr = recArr(key);
        if (!arr) return null;
        if (REC && REC.key === key && REC.arr === arr) { refreshRec(); return REC; }
        var spec = (window.RecordedArenasSpecifications || {})[key];
        var side = arr._lmSide || null;
        if (!side) {
            var meta = arr._lm;
            side = meta ? { t: null, est: false, s: meta.s, e: meta.e, c: meta.c, dl: meta.dl || null, start: 0, live: meta } : readSidecar(findSidecar(spec), arr.length);
            if (meta && meta.cf === 1) side.cf = 1;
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
            var t = liveTimes(r, meta.t, n);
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
        /* the bookmarks read the samples and events up to endT: found again only when more of them are
         * read (a recording still made adds them; its packets come more often) */
        var mk = meta ? markInputs(r.side, r.endT) : '';
        if (!meta || mk !== r.marksIn) r.marks = detectBookmarks(r.side, { endT: r.endT });
        r.marksIn = mk;
    }
    /* cleanTimes(src, n) of a recording still made, kept up by appending: the packets' times are written
     * once, with their packets (packet-dispatcher), so the copy goes on from the first time that was
     * missing at the last refresh (all before it were there). Another times list or fewer packets
     * (trimmed, replaced): copied again from the start. The same result as cleanTimes(src, n). */
    function liveTimes(r: RsRec, src: ArrayLike<number | undefined> | null | undefined, n: number): number[] | null {
        if (!src || !n) return null;
        var out = r.tLive, from = r.tLiveOk || 0;
        if (!out || r.tLiveSrc !== src || n < out.length || from > n) { out = []; from = 0; }
        r.tLive = out;
        r.tLiveSrc = src;
        var prev = from ? out[from - 1] : 0, bad = 0, ok = from;
        out.length = n;
        for (var i = from; i < n; i++) {
            var v = src[i];
            if (!isNum(v)) { bad++; v = prev; } else if (!bad) ok = i + 1;
            if (v < prev) v = prev;
            out[i] = v;
            prev = v;
        }
        r.tLiveOk = ok;
        return bad > Math.max(2, n * 0.02) ? null : out;
    }
    /* what detectBookmarks reads up to endT: the samples before the first one after endT and the events
     * at or before it (both lists only grow, endT only goes forwards while it records) */
    function markInputs(side: RsSide, endT: number): string {
        var s = side.s || [], e = side.e || [], ns = 0, ne = 0, i;
        for (i = 0; i + 3 < s.length; i += 4) { if (s[i] > endT) break; ns = i + 4; }
        for (i = 0; i + 2 < e.length; i += 3) if ((+e[i]) <= endT) ne++;
        return ns + ':' + ne + ':' + s.length + ':' + e.length;
    }
    /* time at a playback position (packets handled); before the first packet it is that
     * packet's time, so playing from the start does not wait for the connection set-up */
    function tAt(pos: number) { return REC && REC.n ? REC.t[Math.max(1, Math.min(pos, REC.n)) - 1] : 0; }

    /* ------------------------------------------------------------------ */
    /* Playback driver                                                     */
    /* ------------------------------------------------------------------ */
    /* dir: 1 forwards, -1 backwards; stopAt: pause there (the End packet of a ?replay= link) */
    /* driving: the playback session (the Studio plays the replay connection shown); playing / paused /
     * at the end is only the transport inside it. base, cpRec: the starting states (see lmReplayCheckpointTake, replay-runtime.js) */
    var P: RsPlay = { driving: false, playing: false, pos: 0, speed: 1, dir: 1, stopAt: 0, baseWall: 0, baseT: 0, timer: 0, ff: null, pending: null, warnCount: 0, inMs: null, outMs: null, base: null, cpRec: null, cpN: 0, chatTo: 0, resumeT: null, origin: null };
    var playEpoch = 0;
    /* a new epoch of the played world (a start, a seek, a stop, a rebuild): also told to the renderer
     * (window._lmReplayEpoch, #222: the cells moved there are not rolled as moves) */
    function nextEpoch() {
        playEpoch++;
        window._lmReplayEpoch = (window._lmReplayEpoch || 0) + 1;
    }
    type RsInFlight = {
        at: number;
        rec: RsRec;
        orig: RsOrigin | null;
        lm: LmConnection;
        sock: WebSocket | null;
        seq: number;
        ep: number;
        protoEp: number;
        promise: Promise<void>;
    };
    var inFlightProto: RsInFlight | null = null;
    function hasPendingProto(): boolean {
        var l = LM();
        return !!(inFlightProto || (l && l._lmProtoTail));
    }
    var SPEEDS = [0.25, 0.5, 1, 2, 4];
    /* fx: colour filter of the replay's cells ('' none, grey, sepia, hue) */
    var FX = ['', 'grey', 'sepia', 'hue'];
    var OPT: RsOpt = { cur: true, spl: true, compact: true, speed: 1, sort: 'new', fx: '' };
    try {
        var _o = window.lmUtil.lsGetJson('lmReplayStudio') as { [K in keyof RsOpt]?: unknown } | null;
        if (_o && typeof _o === 'object') {
            if (typeof _o.cur === 'boolean') OPT.cur = _o.cur;
            if (typeof _o.spl === 'boolean') OPT.spl = _o.spl;
            if (typeof _o.compact === 'boolean') OPT.compact = _o.compact;
            if (SPEEDS.indexOf(_o.speed as number) !== -1) OPT.speed = _o.speed as number;
            if (typeof _o.sort === 'string' && /^(new|old|name|duration|mass|size)$/.test(_o.sort)) OPT.sort = _o.sort;
            if (FX.indexOf(_o.fx as string) !== -1) OPT.fx = _o.fx as string;
        }
    } catch (e) { }
    P.speed = OPT.speed;
    function saveOpt() { window.lmUtil.lsSetJson('lmReplayStudio', OPT); }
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
    function vNow(now: number) { return P.baseT + (now - P.baseWall) * P.speed * P.dir; }
    /* RP-TRANSPORT: the time the playback goes on from (read here only, never LM.time): the clock while
     * playing, where a pause stopped it (P.resumeT, between two packets), else the position's packet */
    function committedTime() { return P.playing ? vNow(performance.now()) : P.resumeT != null ? P.resumeT : tAt(P.pos); }
    /* the replay bar and the phone pause button show the paused state */
    function setPaused(on: boolean) { lmSetReplayPaused(!!on); }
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
    var DLS: { on: boolean, sess: boolean, at: RsDl | null, wall: number, loading: boolean, noLoad: boolean } = { on: false, sess: false, at: null, wall: 0, loading: false, noLoad: false };
    function dlApi() {
        var a = window.LMDyingLight;
        return a && a._lm === 1 && typeof a.replayLook === 'function' ? a : null;
    }
    /* off: a recorded off point (the session goes on); else the end of the session (dispose) */
    function dlEnd(off?: boolean) {
        DLS.at = null;
        if (off ? !DLS.on : !DLS.sess) return;
        DLS.on = false;
        if (!off) DLS.sess = false;
        var a = dlApi();
        if (a) { try { a.replayLook(null, !!off); } catch (e) { } }
    }
    /* force: a seek, the take-over or the script that came (else: the same entry within 1 s waits) */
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
    var ctxKey: string | null = null;
    function evReplay(on: boolean, reason: string, start?: number) {
        ctxKey = on && REC ? REC.key : null;
        if (typeof window._lmEvReplay === 'function') window._lmEvReplay(on, reason, start == null ? P.pos : start);
    }

    /* RP-ORIGIN: the session's replay connection is still the one its packet-zero state was taken on
     * (the same client, socket and connection generation; never readyState: that socket never opens) */
    function originMatches(l: LmConnection | null) { var o = P.origin; return !!(o && l && o.lm === l && l.socket === o.socket && (l._connectSeq || 0) === o.seq); }
    function active() {
        return !!(P.driving && originMatches(LM()) && REC && inReplayOf(REC.key) && recArr(REC.key) === REC.arr);
    }
    function stopTimers() {
        if (P.timer) { clearTimeout(P.timer); P.timer = 0; }
        if (P.ff && P.ff.timer) clearTimeout(P.ff.timer);
        P.ff = null;
        inFlightProto = null;
        frameHold.release();
    }
    /* The one end of a playback session: another recording chosen or imported, the recording gone,
     * the Studio closed, Back to game, the replay connection lost, or a live server joined ('left').
     * Close and Back to game differ only in what follows: closing leaves the stopped replay world on
     * screen until a server is joined, Back to game joins the previous server. Safe to call again. */
    function dispose(reason: string) {
        nextEpoch();
        stopTimers();
        P.driving = false;
        P.playing = false;
        P.seekFailed = false;
        P.stopAt = 0;
        P.resumeT = P.cpRec = null;
        P.cpN = 0;
        /* RP-ORIGIN: a stop on the same replay socket keeps its packet-zero state for a restart there; a
         * live server joined or another connection: gone. A pending join (P.pending) stays: the live join
         * already dropped the app's request, its only holder, and a replay join's own Private switch
         * (#74 gate 7) also comes here as 'left' */
        if (reason === 'left' || !originMatches(LM())) P.base = P.origin = null;
        setPaused(false);
        restoreSkins();
        dlEnd();
        overlayClear();
        window._lmReplayCineCam = null;
        if (RS.cine && typeof RS.cine.onDispose === 'function') RS.cine.onDispose(reason);
        if (window._lmEvReplayOn && !inReplay()) evReplay(false, reason === 'left' ? 'left' : 'stopped');
        if (RS.ui && typeof RS.ui.onDispose === 'function') RS.ui.onDispose(reason);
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
    var CP_MAX = 64;
    /* #253 ROOT-A14-03: the checkpoint itself (its fields, copy, stamp, validation and write) is the replay
     * runtime's (replay-runtime.js lmReplayCheckpointTake / lmReplayCheckpointPut); the Studio keeps when to take
     * and put one and whether its session still owns the client */
    function grab() {
        var l = LM();
        if (!l) return null;
        return lmReplayCheckpointTake(l);
    }
    /** @param {RsCarry | null | undefined} o */
    /* RP-CARRY: false (nothing changed) for a checkpoint that cannot be put back (lmReplayCarryRestore: its orientation, bounds).
     * null: superseded. The game mode writer sends gameModeChange synchronously; a listener that
     * changed the connection (socket, generation), ended the session or started another seek
     * (playEpoch) owns the client now: the rest of this checkpoint is not written over it (#146 B69) */
    function putBack(o: RsCarry | null | undefined): boolean | null {
        var l = LM();
        if (!l || !o) return false;
        var ep = playEpoch;
        return lmReplayCheckpointPut(l, o, originMatches(l), function () { return LM() === l && playEpoch === ep; });
    }
    /* the newest checkpoint at or before packet i whose starting state is known (else 0) */
    function startFor(i: number) {
        var cps = rsNeed(REC).cps, c = checkpointBefore(cps, i);
        for (var j = cps.length - 1; j > 0 && c > 0; j--) {
            if (cps[j] <= c && P.cpRec && P.cpRec[cps[j]]) return cps[j];
        }
        return 0;
    }
    /* an empty world as it was before the newest complete starting point for target; returns it */
    /* RP-CARRY: a checkpoint that cannot be put back is dropped and an older one tried; without P.base
     * (or one that cannot be put back) the reset world itself is the start (the neutral origin, packet 0).
     * -1: superseded while a checkpoint was put back (putBack null): no older checkpoint is tried, no
     * position written, the caller stops (#146 B69); also when a connect() inside the world reset's hooks
     * owns the connection now (its false): nothing of the replay is put back over it (#146 LM-B36) */
    var rebuildDepth = 0;
    function rebuildAt(target: number) {
        /* RA-10-02: the same socket may acquire a newer seek during a synchronous reset hook.
         * Capture the existing playback owner before the reset, not after its subscribers run. */
        var rec = REC, orig = P.origin, ep = playEpoch;
        var owns = function () { return REC === rec && P.origin === orig && playEpoch === ep && active(); };
        rebuildDepth++;
        try {
            if (window.lmReplayResetWorld && window.lmReplayResetWorld(owns) === false) return -1;
            if (!owns()) return -1;
            var r: boolean | null = true;
            for (var c = target > 0 ? startFor(target - 1) : 0; c > 0 && !(r = putBack(rsNeed(P.cpRec)[c])); c = startFor(target - 1)) {
                if (r === null || !owns()) return -1;
                delete rsNeed(P.cpRec)[c]; P.cpN--;
            }
            if (!c && putBack(P.base) === null) return -1;
            if (!owns()) return -1;
            P.pos = c; /* the replay bar follows the rebuild (setPos) */
            return c;
        } finally {
            rebuildDepth--;
        }
    }
    /* quiet: a packet of a seek or a step backwards (seekTo). The game then changes only the world
     * (window._lmReplayQuiet, see lmReplayChatCut in ogario.v4.js): what the packets did besides was
     * shown already or is skipped over. 2: this packet's chat lines are still in the chat box
     * (P.chatTo: the packets of this session whose chat lines are there). The packet number goes
     * with its chat lines (window._lmRpAt), so seeking back can take them out again. */
    function handle(i: number, quiet?: boolean): 'sync' | 'refused' | RsInFlight {
        var d = rsNeed(REC).arr[i], l = LM();
        if (!d || !l) return 'sync';
        if (P.cpRec && rsNeed(REC).cpSet[i] && !P.cpRec[i] && P.cpN < CP_MAX) { P.cpRec[i] = grab(); P.cpN++; }
        var rec = rsNeed(REC), orig = P.origin, ep = playEpoch;
        var sock = l.socket, seq = l._connectSeq || 0;
        var prevTail = l._lmProtoTail || null;
        var prevProtoEp = l._lmProtoEpoch || 0;
        window._lmRpAt = i;
        lmSetReplayQuiet(quiet ? (i < P.chatTo ? 2 : 1) : 0);
        try { l.handleMessage(d); } catch (e) {
            /* P1 fix #48: allow up to 5 warnings per replay instead of silencing after the first */
            if (P.warnCount < 5) { P.warnCount++; console.warn('[Replay Studio] packet ' + i + ' failed:', e); }
        } finally {
            lmSetReplayQuiet(0);
            window._lmRpAt = -1;
        }
        if (REC !== rec || P.origin !== orig || playEpoch !== ep || !active() || LM() !== l || l.socket !== sock || (l._connectSeq || 0) !== seq) {
            return 'sync';
        }
        var curProtoEp = l._lmProtoEpoch || 0;
        if (curProtoEp !== prevProtoEp) return 'refused';
        var curTail = l._lmProtoTail || null;
        if (curTail && curTail !== prevTail && typeof curTail.then === 'function') {
            return { at: i, rec: rec, orig: orig, lm: l, sock: sock, seq: seq, ep: ep, protoEp: prevProtoEp, promise: curTail };
        }
        if (i >= P.chatTo) P.chatTo = i + 1;
        return 'sync';
    }
    function abortRefusedPacket(at: number) {
        P.seekFailed = true;
        if (P.ff && P.ff.timer) clearTimeout(P.ff.timer);
        P.ff = null;
        inFlightProto = null;
        frameHold.release();
        if (P.warnCount < 5) { P.warnCount++; console.warn('[Replay Studio] packet ' + at + ' refused by inflate queue'); }
        toast('warning', T('badFile'));
        pause();
    }
    function watchInFlight(inf: RsInFlight, onDone: () => void) {
        inFlightProto = inf;
        inf.promise.then(function () {
            if (inFlightProto !== inf || REC !== inf.rec || P.origin !== inf.orig || playEpoch !== inf.ep || !active() ||
                LM() !== inf.lm || inf.lm.socket !== inf.sock || (inf.lm._connectSeq || 0) !== inf.seq) {
                return;
            }
            inFlightProto = null;
            if ((inf.lm._lmProtoEpoch || 0) !== inf.protoEp) {
                abortRefusedPacket(inf.at);
                return;
            }
            if (inf.at >= P.chatTo) P.chatTo = inf.at + 1;
            if (P.pos === inf.at) setPos(inf.at + 1);
            onDone();
        }, function () {
            if (inFlightProto !== inf || REC !== inf.rec || P.origin !== inf.orig || playEpoch !== inf.ep || !active() ||
                LM() !== inf.lm || inf.lm.socket !== inf.sock || (inf.lm._connectSeq || 0) !== inf.seq) {
                return;
            }
            abortRefusedPacket(inf.at);
        });
    }
    /* Toasts have no one place in the game to check: while the packets of a seek are handled (one
     * slice, synchronously) a toastr whose toasts do nothing stands in (the vendor's toastr is a page global
     * the game calls directly). hush() puts the stand-in in and returns the token to give to unhush(): the
     * toastr of the slice's start comes back only while the stand-in is still the page's one, so a toastr put
     * in place meanwhile (a packet's handler, a script that loads the vendor again) stays (#253 ROOT-A14-02,
     * #266 FX-OTHER-02: the slice's finally put the old one back over it). A nested hush returns null. */
    var toastHush = {
        /* the stand-in toastr (vendor toastr is untyped) */
        stand: null as (LmToastr & { _lmHushed: boolean }) | null,
        hush(): LmToastr | null {
            var t = window.toastr;
            if (!t || t._lmHushed) return null;
            var s = this.stand;
            if (!s || Object.getPrototypeOf(s) !== t) {
                var none = function () { return window.jQuery ? window.jQuery() : undefined; };
                s = this.stand = Object.create(t) as NonNullable<typeof s>;
                s._lmHushed = true;
                s.success = s.info = s.warning = s.error = none;
            }
            window.toastr = s;
            return t;
        },
        unhush(real: LmToastr | null): void {
            if (real && window.toastr === this.stand) window.toastr = real;
        }
    };
    /* the frames drawn while a seek is rebuilt in slices would show the world running up to the
     * target: the game keeps its last frame until then (drawRender.render). An end time, renewed
     * by every slice, so a lost job can never keep the picture for good. 5 s: a slow or busy
     * device can stall 1 to 3 s between two slices, and with 1 s the frames then showed the
     * world half rebuilt */
    var HOLD_MS = 5000;
    /* the one writer of that hold (window._lmReplayHoldUntil, which render-2d-overlays.js reads): renewed by the
     * seek's slices, ended with the seek or the session (stopTimers, finishSeek, dispose) */
    var frameHold = {
        renew(): void { window._lmReplayHoldUntil = performance.now() + HOLD_MS; },
        release(): void { window._lmReplayHoldUntil = 0; }
    };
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
        if (inFlightProto) return;
        refreshRec();
        var now = performance.now(), vt = vNow(now), k = 0;
        if (P.dir < 0) {
            /* backwards, in steps: handling an earlier packet again does not undo a later one (a cell
             * it removed stays removed), so each step rebuilds the world at the earlier packet
             * (seekTo). The playback time runs on meanwhile: a slow rebuild gives fewer, longer steps */
            if (P.pos <= 1) { atEnd(); return; }
            if (vt - rsNeed(REC).t[P.pos - 2] > 3000) { P.baseT = vt = rsNeed(REC).t[P.pos - 2] + 40; P.baseWall = now; }
            var back = Math.max(1, posAtTime(rsNeed(REC).t, rsNeed(REC).n, vt));
            if (back < P.pos) { seekTo(back, true, true); return; }
            P.timer = setTimeout(tick, Math.max(0, Math.min(250, (vt - rsNeed(REC).t[P.pos - 1]) / P.speed + 1)));
            return;
        }
        /* the End packet of a ?replay= link */
        if (P.stopAt && P.pos >= P.stopAt) { P.stopAt = 0; pause(); return; }
        /* skip dead air: gaps over 3 s (a hidden tab while recording) */
        if (P.pos < rsNeed(REC).n && rsNeed(REC).t[P.pos] - vt > 3000) { P.baseT = vt = rsNeed(REC).t[P.pos] - 40; P.baseWall = now; }
        var lim = P.stopAt ? Math.min(rsNeed(REC).n, P.stopAt) : rsNeed(REC).n;
        var overBudget = false;
        while (P.pos < lim && rsNeed(REC).t[P.pos] <= vt && k < 300) {
            var at = P.pos, rec = REC, orig = P.origin, ep = playEpoch;
            var res = handle(at);
            /* Commit the applied packet if still in the same session/origin/seek epoch, then pause or yield (#134 LM-B34). */
            var sameOrigin = !!rec && REC === rec && P.origin === orig && playEpoch === ep && active();
            if (!sameOrigin) return;
            if (res === 'refused') { abortRefusedPacket(at); return; }
            if (res !== 'sync') {
                watchInFlight(res, function () {
                    dlSync(false);
                    if (P.playing && !P.ff) tick();
                    else ui();
                });
                return;
            }
            if (P.pos === at) setPos(at + 1);
            if (!P.playing || P.ff) return;
            k++;
            /* Share the 25 ms slice budget with seekTo so heavy backlog bursts yield cleanly. */
            if (performance.now() - now > 25) { overBudget = true; break; }
        }
        if (k >= 300 || overBudget) { P.baseT = tAt(P.pos); P.baseWall = performance.now(); }
        dlSync(false);
        /* the End packet of a ?replay= link first (#270 RP-03: an End at the last packet pauses and ends the clip once,
         * before the recording's end or the live edge's wait) */
        if (P.stopAt && P.pos >= P.stopAt) { P.stopAt = 0; pause(); return; }
        if (P.pos >= rsNeed(REC).n) {
            /* P1 fix #43: when playing a live recording, the playhead can reach the end
             * of currently available packets while recording is still ongoing. Instead of
             * stopping permanently, wait 200ms and try again (refreshRec will pick up
             * newly recorded packets). Only stop if the recording is not live. */
            if (liveKey() === rsNeed(REC).key) {
                P.timer = setTimeout(tick, 200);
                return;
            }
            atEnd(); return;
        }
        var d =(overBudget || k >= 300) ? 0 : (rsNeed(REC).t[P.pos] - vt) / P.speed;
        P.timer = setTimeout(tick, Math.max(0, Math.min(250, d)));
    }
    /* dir: 1 forwards, -1 backwards, none: the direction it played last. afterSeek: a seek asked to
     * go on playing (finishSeek): its target is where the playback goes on, also at the end of that
     * way (the tick stops there, or waits at the live edge of a recording still made), never the
     * other end (a +5 s or a drag to the end while playing began the replay again, a -5 s to the
     * start while playing backwards went on from the end) */
    function play(dir?: number, afterSeek?: boolean) {
        /* the join asked for before goes (a new one is asked for below); a file import still read or
         * parsed stays: a seek that goes on playing, a loop back to the start or the pause key cancelled
         * it without a word (the import's own end selects and shows its recording) */
        rejectPendingJoin(P.pending);
        urlJob.cancel();
        /* a turn while playing goes on from the playback's time now (the clock of the old direction,
         * between the packet handled and the next one), not from the last packet's time: no time
         * repeated or skipped (#146 LM-DEEP-REPLAY-06) */
        if (dir && P.playing && P.resumeT == null && P.driving && active()) P.resumeT = Math.max(tAt(P.dir < 0 ? P.pos - 1 : P.pos), Math.min(tAt(P.dir < 0 ? P.pos : P.pos + 1), committedTime()));
        if (dir) P.dir = dir < 0 ? -1 : 1;
        if (!REC) return;
        if (!P.driving || !active()) {
            var at = P.driving ? P.pos : (P.pos || REC.side.start || 0);
            /* Play at the end (the session stopped there): from the start again, as below; the join's
             * seek goes on from its target (afterSeek) */
            refreshRec();
            startReplay(REC.key, P.dir < 0 && at <= 1 ? REC.n : P.dir > 0 && REC.n && at >= REC.n ? REC.side.start || 0 : at, true);
            return;
        }
        if (P.ff) { P.ff.resume = true; P.ff.held = false; return; }
        /* at the end again from the other side; nothing to play that way (a replay of no packet
         * forwards, of one backwards): the end, not the same seek and play again without end */
        if (!afterSeek && P.dir > 0 && P.pos >= REC.n) { if (REC.n) seekTo(REC.side.start || 0, true); else atEnd(); return; }
        /* backwards from the start: from the end, like the old replay window's negative delay */
        if (!afterSeek && P.dir < 0 && P.pos <= 1) { if (REC.n > 1) seekTo(REC.n, true); else atEnd(); return; }
        setPaused(false);
        P.playing = true;
        /* resumed where the pause stopped the clock, not at the last packet's time */
        P.baseT = P.resumeT != null ? P.resumeT : tAt(P.pos);
        P.resumeT = null;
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
    function revStepDone(job: RsJob) {
        P.playing = true;
        setPaused(false);
        if (P.timer) clearTimeout(P.timer);
        P.timer = setTimeout(tick, Math.max(REV_GAP, performance.now() - job.t0));
        ui();
    }
    function pause() {
        /* the clock stops between the packet handled and the next one (backwards: the one before) */
        if (P.playing) P.resumeT = Math.max(tAt(P.dir < 0 ? P.pos - 1 : P.pos), Math.min(tAt(P.dir < 0 ? P.pos : P.pos + 1), committedTime()));
        P.playing = false;
        if (P.driving) setPaused(true);
        if (P.timer) { clearTimeout(P.timer); P.timer = 0; }
        if (P.ff) {
            /* a seek or step backwards still rebuilt goes on to its target, paused there (held: asked to) */
            var l = LM(), rev = P.ff.rev;
            P.ff.resume = P.ff.rev = false;
            P.ff.held = true;
            /* the replay bar shows the packets handled again, not the step's target */
            if (rev && l && active()) l.playingReplayRecord = P.pos;
        }
        ui();
    }
    function finishSeek(job: RsJob) {
        P.ff = null;
        frameHold.release();
        setPos(P.pos);
        dlSync(true);
        if (job.resume && job.rev && P.dir < 0) revStepDone(job);
        else if (job.resume) play(undefined, true); else ui();
        overlayOn();
    }
    /* run packets until target (packets handled), in slices of ~25 ms; rev: a step of playing backwards */
    function seekTo(target: number, resume?: boolean | null, rev?: boolean) {
        if (!REC) return;
        refreshRec();
        target = Math.max(0, Math.min(REC.n, target | 0));
        if (!P.driving || !active()) { startReplay(REC.key, target, resume == null ? P.playing : resume); return; }
        var wasPlaying = resume == null ? (P.playing || !!(P.ff && P.ff.resume)) : resume;
        if (P.stopAt && target >= P.stopAt) P.stopAt = 0;
        var hadInFlight = inFlightProto;
        nextEpoch();
        stopTimers();
        P.playing = false;
        P.seekFailed = false;
        /* a seek asked for starts at its packet's time (a step of playing backwards keeps the clock) */
        if (!rev) P.resumeT = null;
        /* back: the packets only add, change and remove, so the world is emptied and rebuilt from a
         * complete starting point (cells of the later position would stay as ghosts) */
        /* the chat lines of the packets from target on go too (they come again when played) */
        /* A nested forward seek also needs a starting world: the outer reset has emptied it. */
        var curL = LM();
        var reuseInFlight = !!(hadInFlight && target > hadInFlight.at && rebuildDepth === 0 &&
            hadInFlight.rec === REC && hadInFlight.orig === P.origin &&
            curL === hadInFlight.lm && curL.socket === hadInFlight.sock && (curL._connectSeq || 0) === hadInFlight.seq &&
            (curL._lmProtoEpoch || 0) === hadInFlight.protoEp);
        if (target < P.pos || rebuildDepth > 0 || (hadInFlight && !reuseInFlight)) {
            if (rebuildAt(target) < 0) return;
            if (target < P.chatTo) { if (window.lmReplayChatCut) window.lmReplayChatCut(+window._lmRpSess || 0, target); P.chatTo = target; }
            hadInFlight = null;
        }
        var job = P.ff = { target: target, resume: wasPlaying, timer: 0, from: P.pos, rev: !!rev, t0: performance.now() };
        if (rev && LM()) LM().playingReplayRecord = target;
        var step = function () {
            job.timer = 0;
            if (P.ff !== job) return;
            if (!active()) { dispose('stopped'); return; }
            if (inFlightProto) return;
            var t0 = performance.now(), toasts = toastHush.hush(), refusedAt = -1;
            try {
                while (P.pos < job.target) {
                    if (P.ff !== job || !active()) break;
                    var at = P.pos;
                    var res = handle(at, true);
                    /* a callback of the packet sought or ended the session: this job handles nothing more */
                    if (P.ff !== job) return;
                    if (res === 'refused') {
                        refusedAt = at;
                        break;
                    }
                    if (res !== 'sync') {
                        frameHold.renew();
                        watchInFlight(res, function () {
                            if (P.ff !== job) return;
                            if (!active()) { dispose('stopped'); return; }
                            if (P.pos < job.target) {
                                frameHold.renew();
                                step();
                                return;
                            }
                            finishSeek(job);
                        });
                        ui();
                        return;
                    }
                    setPos(at + 1);
                    /* D-17: the 25 ms budget after every packet (one packet cannot be split; a heavy
                     * world update takes 15-20 ms, four of them ran past 60 ms) */
                    if (performance.now() - t0 > 25) break;
                }
            } finally {
                toastHush.unhush(toasts);
            }
            if (refusedAt >= 0) {
                abortRefusedPacket(refusedAt);
                return;
            }
            if (P.ff !== job) return;
            if (!active()) { dispose('stopped'); return; }
            if (P.pos < job.target) {
                frameHold.renew();
                job.timer = setTimeout(step, 0); ui(); return;
            }
            finishSeek(job);
        };
        /* the frame is held from the first slice on (a slice that ends the job lets go again) */
        frameHold.renew();
        if (reuseInFlight && hadInFlight) {
            var resumedInFlight: RsInFlight = {
                at: hadInFlight.at, rec: hadInFlight.rec, orig: hadInFlight.orig,
                lm: hadInFlight.lm, sock: hadInFlight.sock, seq: hadInFlight.seq,
                ep: playEpoch, protoEp: hadInFlight.protoEp, promise: hadInFlight.promise
            };
            watchInFlight(resumedInFlight, function () {
                if (P.ff !== job) return;
                if (!active()) { dispose('stopped'); return; }
                frameHold.renew();
                if (P.pos < job.target) step();
                else finishSeek(job);
            });
            ui();
            return;
        }
        step();
    }
    function seekTime(ms: number, resume?: boolean) { if (REC) seekTo(posAtTime(REC.t, REC.n, ms), resume); }
    /* the position shown: while a seek or a step backwards is rebuilt, where it goes */
    function shownPos() { return P.ff ? P.ff.target : P.pos; }
    function stepPacket(dir: number) {
        if (!REC) return;
        if (!P.driving || !active()) { startReplay(REC.key, Math.max(0, P.pos + dir), false); return; }
        if (inFlightProto && !P.ff) {
            seekTo(Math.max(0, Math.min(REC.n, inFlightProto.at + 1 + dir)), false);
            return;
        }
        var at = shownPos();
        pause();
        P.resumeT = null;
        if (dir > 0 && !P.ff) {
            if (P.pos < REC.n) {
                var spAt = P.pos, spRec = REC, spOrig = P.origin, spEp = playEpoch;
                var res = handle(spAt);
                if (REC === spRec && P.origin === spOrig && playEpoch === spEp && active() && P.pos === spAt) {
                    if (res === 'refused') { abortRefusedPacket(spAt); return; }
                    if (res !== 'sync') {
                        watchInFlight(res, function () {
                            dlSync(false);
                            if (P.playing && !P.ff) tick();
                            else ui();
                        });
                        ui();
                        return;
                    }
                    setPos(spAt + 1);
                    dlSync(false);
                }
            }
            ui();
        }
        else seekTo(at + (dir > 0 ? 1 : -1), false);
    }
    /* the leave notice's confirmation (#146 LM-DEEP-REPLAY-05): one request, for 4 s, of this recording
     * (its array) on the live connection it was given on; another recording, a replaced array, another
     * connection or socket, a close or its use ends it */
    var leaveOk: { at: number, key: string, arr: RsRecording, lm: LmConnection, socket: unknown, seq: number } | null = null;
    function confirmLeave(key: string) {
        var l = LM(), arr = recArr(key);
        leaveOk = l && arr ? { at: Date.now(), key: key, arr: arr, lm: l, socket: l.socket, seq: l._connectSeq || 0 } : null;
    }
    function leaveConfirmed(key: string, arr: RsRecording, l: LmConnection) {
        var c = leaveOk;
        var age = c ? Date.now() - c.at : -1;
        return !!c && age >= 0 && age <= 4000 && c.key === key && c.arr === arr && c.lm === l && c.socket === l.socket && c.seq === (l._connectSeq || 0);
    }
    /* opens the replay connection (the live server is left) and takes over in takeOver() */
    /* quiet: joined for the player (a link, Death recap), not added to the recent servers */
    function startReplay(key: string, pos: number, autoplay: boolean, quiet?: boolean) {
        var l = LM(), arr = recArr(key);
        if (!l || !arr) return;
        if (inReplayOf(key)) {
            /* RP-PENDING: the ticket (compared by identity) the take-over must show; the same socket: at once */
            var t: RsPending = P.pending = { key: key, arr: arr, pos: pos, autoplay: autoplay, at: Date.now() };
            if (typeof window.playReplayLM === 'function') window.playReplayLM(key, 0, t);
            return;
        }
        /* a live game played (also by a multibox unit only): the first Play asks before leaving it */
        if (urlPlan(l, inReplay()) === 'ask' && !leaveConfirmed(key, arr, l)) {
            confirmLeave(key);
            toast('info', T('leave'));
            return;
        }
        leaveOk = null;
        var tj: RsPending = P.pending = { key: key, arr: arr, pos: pos, autoplay: autoplay, at: Date.now() };
        /* the app's join request carries it to playReplayLM (its 500 ms timer) */
        if (window.application && typeof application.offerReplayTicket === 'function') application.offerReplayTicket('replay^' + key, tj);
        $('#server-token').val('replay^' + key);
        if (quiet && window.application && typeof application.gameServerJoin === 'function') application.gameServerJoin('replay^' + key);
        else $('#server-join').trigger('click');
    }
    /* plays a recording from packet pos on, in the Studio window (Death recap links, a replay^
     * token joined without the Studio, ?replay= links); seeks when it already plays */
    function watch(key: string, pos: number) {
        if (!recArr(key)) return false;
        open(key);
        P.dir = 1;
        pos = Math.max(0, pos | 0);
        if (active() && rsNeed(REC).key === key) { seekTo(pos, true); return true; }
        confirmLeave(key); /* asked for: no "leaves the game" notice */
        startReplay(key, pos, true, true);
        return true;
    }
    /* RP-PENDING: the join asked for last (P.pending, by identity), for this recording as it is now, at most 30 s old */
    function ticketOk(t: unknown, key: string) { var p = P.pending; return !!p && t === p && p.key === key && p.arr === recArr(key) && Date.now() - p.at <= 30000; }
    /* RP-PENDING: a join asked for is not wanted any more (the Studio closed, another recording, an import,
     * a link, the library, the recording evicted): the app drops its request, a later playReplayLM with it changes nothing */
    function rejectPendingJoin(t: RsPending | null) {
        if (!t) return;
        if (P.pending === t) P.pending = null;
        if (window.application && typeof application.cancelReplayJoin === 'function') application.cancelReplayJoin(t);
    }
    /* RP-ORIGIN: the world playReplayLM has just emptied: on the session's replay socket its packet-zero state
     * comes back (not the leftovers of the world before, which a grab would take); the first take-over on a
     * new replay connection takes it; a replay world nobody joined (a hot reload) is refused */
    function prepareWorld(l: LmConnection | null): 'fresh' | 'restored' | 'rejected' {
        P.cpRec = {};
        P.cpN = 0;
        if (P.origin && P.base && originMatches(l)) { putBack(P.base); return 'restored'; }
        if (!l || l._lmConnState !== 'replay') return 'rejected';
        P.origin = { lm: l, socket: l.socket, seq: l._connectSeq || 0 };
        P.base = grab();
        return 'fresh';
    }
    /* called by playReplayLM before it empties the world: the ticket is the join asked for last (the transport stops) */
    RS.acceptJoin = function (key, t) { if (!ticketOk(t, key)) return false; stopTimers(); return true; };
    /* called by playReplayLM after it emptied the world: true = the Studio plays this replay. Untagged
     * (a replay^ token joined some other way): false, a pending ticket stays; playReplayLM opens watch */
    RS.takeOver = function (key, _startAt, t) {
        if (t === undefined || !ticketOk(t, key)) {
            if (P.driving) dispose('stopped');
            return false;
        }
        var p = rsNeed(P.pending);
        P.pending = null;
        if (P.driving && REC && REC.key !== key) dispose('stopped');
        nextEpoch();
        stopTimers();
        openRec(key);
        P.driving = true;
        P.playing = false;
        P.seekFailed = false;
        P.resumeT = null;
        P.warnCount = 0;
        /* the state before packet 0, no checkpoints yet */
        if (prepareWorld(LM()) === 'rejected') { dispose('stopped'); return false; }
        setPos(0);
        /* a new session: its chat lines are told apart from earlier ones (lmReplayChatCut); the lines of
         * the session before go (a restart on the same socket showed them again under the new ones) */
        if (window.lmReplayChatCut) window.lmReplayChatCut(+window._lmRpSess || 0, 0);
        window._lmRpSess = (+window._lmRpSess || 0) + 1;
        P.chatTo = 0;
        DLS.noLoad = false;
        applySkins(rsNeed(REC).spec);
        /* one replayStart per recording shown (switching recordings: the old one stops first) */
        if (window._lmEvReplayOn && ctxKey !== key) evReplay(false, 'stopped');
        evReplay(true, '', p.pos || 0);
        setPaused(!p.autoplay);
        if (window.application && typeof window.application._lmPauseHudNote === 'function') window.application._lmPauseHudNote('hide');
        seekTo(p.pos || 0, !!p.autoplay);
        ui();
        return true;
    };
    /* RP-PENDING: drop the Studio's pending join and the app's request of it (Practice start, scripts) */
    RS.rejectPendingJoin = function () { rejectPendingJoin(P.pending); };
    RS.isDriving = function () { return active(); };
    /* ogario.v4.js (replayfunctions): a live server was joined, the replay is left */
    RS.dispose = function (reason) { dispose(reason === 'left' ? 'left' : 'stopped'); };
    /* the replay bar and the phone buttons (ogario.v4.js lmReplayTogglePause / lmReplaySeek) */
    RS.command = function (cmd, arg) {
        if (cmd === 'pause') { if (P.playing || (P.ff && P.ff.resume)) pause(); else play(); return true; }
        if (cmd === 'seek') { seekTo(shownPos() + (Number(arg) | 0)); return true; }
        /* to a packet (the replay bar's click): where it was clicked, also while a seek still runs */
        if (cmd === 'seekTo') { seekTo(Number(arg) | 0); return true; }
        return false;
    };
    function setSpeed(v: number, ephemeral?: boolean) {
        /* NaN or Infinity (a script, a stored value): nothing changes, nothing is saved */
        v = +v;
        if (!Number.isFinite(v)) return;
        v = Math.max(0.25, Math.min(4, v));
        /* playing backwards, the clock also runs while a step is rebuilt */
        if (P.playing || (P.ff && P.ff.rev && P.ff.resume)) { var now = performance.now(); P.baseT = vNow(now); P.baseWall = now; }
        P.speed = v;
        /* #270 RP-01: only an offered speed is stored (the one the next visit reads back, SPEEDS); another one (a
         * script's 1.5x) plays for this visit only */
        if (!ephemeral && SPEEDS.indexOf(v) !== -1) {
            OPT.speed = v;
            saveOpt();
        }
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
    /* #253 ROOT-A14-01: the URL the replay wrote per name; a name the live owners changed since keeps their value */
    var skinWritten: Record<string, string> = Object.create(null);
    /* #276 SKIN-R07: the agar.io-skin marks (vanillaSkinKeys) the replay set, with the mark each key had before */
    var skinVkBackup: Record<string, string | undefined> = Object.create(null);
    /* #276 SKIN-R03: the value the replay wrote under k, or its canonical spelling (the skin aliases' reconcile,
     * _lmReconcileSkinAliases, rewrites the map to it and records old -> canonical in _skinUrlAlias) */
    function replaySkinStill(app: LmApplication, cur: string | undefined, w: string | undefined): boolean {
        if (cur === w) return true;
        var al = app._skinUrlAlias;
        for (var h = 0; al && w && h < 5 && al[w]; h++) {
            w = al[w];
            if (w === cur) return true;
        }
        return false;
    }
    /* #276 SKIN-R07: a recorded skin id whose URL is the configuration's own for that id is an agar.io skin
     * (the recording keeps URLs only: without this it showed as a custom skin with Vanilla skins off) */
    function replayOfficialSkin(app: LmApplication, k: string, u: string): boolean {
        var vm = window.VanillaSkinUrlMap;
        if (!vm || !k) return false;
        var cfg = vm[k] || vm[k.toLowerCase()];
        if (!cfg) return false;
        var chk = typeof app.checkSkinURL === 'function' ? function (s: string) { return app.checkSkinURL(s) || s; } : function (s: string) { return s; };
        return chk(cfg) === chk(u);
    }
    function applySkins(spec: RsSpec) {
        var app = window.application;
        if (!app || !app.customSkinsMap || typeof spec[4] !== 'string') return;
        try {
            var o: Record<string, unknown> = JSON.parse(spec[4]);
            if (!o || typeof o !== 'object') return;
            skinBackup = skinBackup || {};
            var vk = app.vanillaSkinKeys || (app.vanillaSkinKeys = Object.create(null) as Record<string, string>);
            Object.keys(o).forEach(function (k) {
                var u = o[k];
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
                if (typeof u !== 'string' || !/^https?:\/\/[^\s"'<>`]+$/i.test(u)) return;
                /* only save the original the first time (subsequent replays shouldn't clobber it) */
                /* skinBackup: set just above */
                if (!Object.prototype.hasOwnProperty.call(skinBackup, k)) rsNeed(skinBackup)[k] = app.customSkinsMap[k];
                app.customSkinsMap[k] = skinWritten[k] = u;
                if (vk[k] !== u && replayOfficialSkin(app, k, u)) {
                    if (!Object.prototype.hasOwnProperty.call(skinVkBackup, k)) skinVkBackup[k] = vk[k];
                    vk[k] = u;
                }
            });
        } catch (e) { }
    }
    function restoreSkins() {
        if (!skinBackup) return;
        var app = window.application;
        if (app && app.customSkinsMap) {
            var vk = app.vanillaSkinKeys;
            /* skinBackup: checked at the top */
            Object.keys(skinBackup).forEach(function (k) {
                var cur = app.customSkinsMap[k];
                if (!replaySkinStill(app, cur, skinWritten[k])) return;
                if (rsNeed(skinBackup)[k] === undefined) delete app.customSkinsMap[k];
                else app.customSkinsMap[k] = /** @type {Record<string, string>} */ ((skinBackup) as Record<string, string>)[k]; /* undefined: checked just above */
                /* the replay's agar.io-skin mark goes with its value (a mark another owner set since stays) */
                if (vk && Object.prototype.hasOwnProperty.call(skinVkBackup, k) && vk[k] === cur) {
                    var pv = skinVkBackup[k];
                    if (pv === undefined) delete vk[k]; else vk[k] = pv;
                }
            });
            /* #270 RP-02: a configuration rebuilt during the replay updates the config skins it covered (their owner) */
            try { if (typeof app._lmRefreshConfigSkins === 'function') app._lmRefreshConfigSkins(); } catch (e) { }
        }
        skinBackup = null;
        skinWritten = Object.create(null);
        skinVkBackup = Object.create(null);
    }

    /* ------------------------------------------------------------------ */
    /* Overlays: recorded cursor and split moments                         */
    /* ------------------------------------------------------------------ */
    var ov: HTMLCanvasElement | null = null;
    /* painted in the game frame (drawRender._lmPaintFrameOverlays), not by a loop of its own */
    function overlayOn() {
        var dr = window.drawRender;
        if (dr && (OPT.cur || OPT.spl) && P.driving) dr._lmReplayOverlayFrame = drawOverlay;
    }
    function overlayClear() {
        var dr = window.drawRender; if (dr && dr._lmReplayOverlayFrame === drawOverlay) dr._lmReplayOverlayFrame = null;
        /* P2 fix #87: remove the overlay canvas from the DOM when clearing,
         * preventing an orphaned canvas when the game canvas is replaced */
        if (ov) {
            try { rsNeed(ov.getContext('2d')).clearRect(0, 0, ov.width, ov.height); } catch (e) { }
            if (ov.parentNode) ov.parentNode.removeChild(ov);
            ov = null;
        }
    }
    /** @param {number[]} a flat tuples, the time first @param {number} stride @param {number} t */
    function lastIdx(a: RsFlat, stride: number, t: number) {
        var lo = 0, hi = Math.floor(a.length / stride) - 1, best = -1;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if ((+a[mid * stride]) <= t) { best = mid; lo = mid + 1; } else hi = mid - 1;
        }
        return best;
    }
    function paintOverlay(ctx: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, sc: number, u: number, pxMode: boolean, l: LmConnection, vt: number) {
        /* own cells' centre */
        var cx = 0, cy = 0, cn = 0, cs = 0;
        (l.playerCells || []).forEach(/** @param {LmCell} c an engine cell (untyped) */ function (c: LmCell) { if (c && isNum(c.x)) { cx += c.x; cy += c.y; cn++; cs = Math.max(cs, c.size || 0); } });
        if (cn) { cx /= cn; cy /= cn; }
        var side = rsNeed(REC).side;
        if (OPT.cur && side.c && side.c.length) {
            var i = lastIdx(side.c, 3, vt);
            if (i >= 0 && vt - side.c[i * 3] < 1500) {
                /* #229 R1: a cursor in server coordinates (cf 1) is drawn in the playback's frame, the one its
                 * cells are in (Rotate Map flips an axis: legendmod.vector[vnr]); an older one as it was kept */
                var curX = side.c[i * 3 + 1], curY = side.c[i * 3 + 2];
                var ax = side.cf === 1 && l.vector ? l.vector[l.vnr] : null;
                if (ax && ax[0]) curX = l.translateX(curX);
                if (ax && ax[1]) curY = l.translateY(curY);
                var px = sx(curX), py = sy(curY);
                ctx.lineWidth = 2 * u;
                ctx.strokeStyle = 'rgba(255,255,255,0.85)';
                if (cn) {
                    ctx.setLineDash([6 * u, 6 * u]);
                    ctx.beginPath(); ctx.moveTo(sx(cx), sy(cy)); ctx.lineTo(px, py); ctx.stroke();
                    ctx.setLineDash([]);
                }
                ctx.beginPath(); ctx.arc(px, py, 9 * u, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(px - 14 * u, py); ctx.lineTo(px + 14 * u, py); ctx.moveTo(px, py - 14 * u); ctx.lineTo(px, py + 14 * u); ctx.stroke();
            }
        }
        if (OPT.spl && cn && side.e && side.e.length) {
            var j = lastIdx(side.e, 3, vt);
            for (; j >= 0 && vt - (+side.e[j * 3]) < 700; j--) {
                if (side.e[j * 3 + 1] !== 'p') continue;
                var age = (vt - (+side.e[j * 3])) / 700;
                ctx.globalAlpha = 1 - age;
                ctx.strokeStyle = KIND['split'].c;
                ctx.lineWidth = 4 * u;
                ctx.beginPath(); ctx.arc(sx(cx), sy(cy), (cs * sc) + (20 + 60 * age) * u, 0, Math.PI * 2); ctx.stroke();
                ctx.font = 'bold ' + (pxMode ? (16 * u).toFixed(3) : String(Math.round(16 * u))) + 'px sans-serif';
                ctx.fillStyle = KIND['split'].c;
                ctx.textAlign = 'center';
                ctx.fillText(T('splitOv') + ((+side.e[j * 3 + 2]) > 1 ? ' \u00d7' + side.e[j * 3 + 2] : ''), sx(cx), sy(cy) - (cs * sc) - 28 * u);
                ctx.globalAlpha = 1;
                break;
            }
        }
    }
    function drawOverlay() {
        if (!P.driving || !active() || !(OPT.cur || OPT.spl)) { overlayClear(); return; }
        /* a seek being rebuilt: the overlay of the last frame stays on the DOM canvas (HOLD_MS) */
        if (P.ff && window._lmReplayHoldUntil && ov) return;
        var dr = window.drawRender, l = LM();
        if (!dr || !l) return;
        var vt = !P.playing ? tAt(P.pos) : P.dir < 0 ? Math.max(tAt(P.pos - 1), vNow(performance.now())) : Math.min(tAt(P.pos + 1), vNow(performance.now()));
        /* #142: draw natively into PixiJS FX layer 3 ('under', same order as the bridge extras) when active,
         * avoiding a full-screen DOM overlay canvas allocation and per-frame bridge texture upload. */
        var pxCtx = typeof dr._lmPixiCtxFor === 'function' ? dr._lmPixiCtxFor(3) : null;
        if (pxCtx) {
            if (ov) {
                try { rsNeed(ov.getContext('2d')).clearRect(0, 0, ov.width, ov.height); } catch (e) { }
                if (ov.parentNode) ov.parentNode.removeChild(ov);
                ov = null;
            }
            var u = 1 / Math.max(dr.scale || 1, 1e-4);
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
                    paintOverlay(c, id, id, 1, u, true, l, vt);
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
        ov = rsNeed(ui.ensureOverlayCanvas)(game, ov, 'lm-rs-overlay');
        var r = game.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        /* a 2d context of a canvas made here */
        var ctx = rsNeed(ui.prepareOverlayCanvas)(ov, r, dpr);
        var k = (r.width / (dr.canvasWidth || r.width || 1)) * dpr;
        var sx = function (x: number) { return ((x - dr.camX) * dr.scale + (dr.canvasWidth || r.width) / 2) * k; };
        var sy = function (y: number) { return ((y - dr.camY) * dr.scale + (dr.canvasHeight || r.height) / 2) * k; };
        paintOverlay(ctx, sx, sy, dr.scale * k, dpr, false, l, vt);
    }

    /* ------------------------------------------------------------------ */
    /* Library (IndexedDB: 'meta' entries for the list, 'data' packets)    */
    /* ------------------------------------------------------------------ */
    var dbP: Promise<IDBDatabase> | null = null;
    /* the open connection, kept while it lasts: the browser closing it (Safari drops it after a
     * while in the background, onclose) or another tab's upgrade (onversionchange) forgets it, so
     * the next operation opens a new one instead of failing until a reload */
    function db() {
        if (dbP) return dbP;
        var p = dbP = new Promise<IDBDatabase>(function (res, rej) {
            var abandoned = false, settled = false;
            /* DCE-25-A6-11: match the challenge ledger's bounded open.
             * No native request cancellation: a late success is closed below. */
            var deadline = setTimeout(function () { fail(new Error('IndexedDB open timed out')); }, 10000);
            function fail(error: unknown) {
                if (settled) return;
                settled = abandoned = true;
                clearTimeout(deadline);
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
                    settled = true;
                    clearTimeout(deadline);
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
    function withDb<T>(run: (d: IDBDatabase) => T | PromiseLike<T>): Promise<T> {
        var p = db();
        return p.then(run).catch(function (e: Error | null | undefined) {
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
    function libList(): Promise<RsRecord[]> {
        return withDb(function (d) {
            var tx = d.transaction('meta', 'readonly');
            return runTx(tx, function () { return tx.objectStore('meta').getAll(); }).then(function (rq) {
                return (rq.result || []).map(validateRecord).filter(Boolean) as RsRecord[];
            });
        });
    }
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
    /** An edited entry, written only while the replay is still stored (its entry and its packets, read in
     * the same transaction): a stale editor (another tab) never brings a deleted replay's entry back
     * without its packets. fields: change only these of the stored entry (a rename keeps tags saved
     * meanwhile, and the other way round) (#146 LM-PERSIST-04).
     * @param {unknown} meta an edited entry (validateRecord checks it) @param {readonly string[]} [fields] @returns {Promise<void>} */
    function libUpdateMeta(meta: unknown, fields?: readonly string[]): Promise<void> {
        var edit = validateRecord(meta);
        if (!edit) return Promise.reject(new Error('invalid entry'));
        var id = edit.id, gone = false, bad = false;
        return withDb(function (d) {
            gone = bad = false;
            var tx = d.transaction(['meta', 'data'], 'readwrite');
            return runTx(tx, function () {
                var mq = tx.objectStore('meta').get(id), dq = tx.objectStore('data').getKey(id);
                /* requests of one transaction complete in order: the entry is read when the key is */
                dq.onsuccess = function () {
                    var cur = validateRecord(mq.result);
                    if (!cur || dq.result === undefined) { gone = true; return; }
                    var next: RsRecord | null = edit;
                    if (fields) {
                        var c = JSON.parse(JSON.stringify(cur)) as Record<string, unknown>, src = edit as unknown as Record<string, unknown>;
                        fields.forEach(function (f) { c[f] = src[f]; });
                        next = validateRecord(c);
                    }
                    if (!next) { bad = true; return; }
                    tx.objectStore('meta').put(next);
                };
            });
        }).then(function () {
            if (gone) throw new Error('entry deleted');
            if (bad) throw new Error('invalid entry');
        });
    }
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
        /* #254: a typed diagnostic code (the library's contents are never sent) */
        if (typeof window.lmDiagCode === 'function') {
            var rld = typeof window.lmDiag === 'object' && window.lmDiag ? window.lmDiag : null;
            window.lmDiagCode(q ? 'replay.storage-full' : 'replay.library-failed', undefined, undefined, {
                stage: 'open', outcome: q ? 'quota' : 'error', obj: 'library',
                provider: 'indexeddb',
                errName: q ? 'QuotaExceededError' : (rld && typeof rld.errName === 'function' ? rld.errName(e) : 'Error'),
                errReason: q ? 'quota' : (rld && typeof rld.errReason === 'function' ? rld.errReason(e) : 'other')
            }, undefined, undefined, e instanceof Error ? { error: e } : undefined);
        }
        if (!q) console.warn('[Replay Studio] library:', e);
    }
    function newId() { return 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36); }
    /* the game info's start time (spec[0]) when it is a date (a file's 1e400 or 1e300 is not: the library
     * refuses a non-finite date and the names would read NaN), else 0 */
    function specDate(spec: RsSpec) {
        var v = Number(spec[0]);
        return isFinite(v) && v > 0 && v <= 8.64e15 ? v : 0;
    }
    /* a library entry from packets + Studio data */
    function buildEntry(o: RsEntryIn) {
        var side = o.side, packed = packPackets(o.packets);
        var n = o.packets.length, t = side.t ? decodeTimes(side.t, n) : null;
        var rs = readSidecar(side, n);
        var spec = Array.isArray(o.spec) ? o.spec.filter(function (v) { return !(v && typeof v === 'object'); }) : [];
        var meta = {
            id: newId(), name: o.name, tags: o.tags || [], date: specDate(spec) || Date.now(),
            server: serverLabel(o.key), key: o.key, nick: typeof spec[3] === 'string' ? spec[3] : '',
            duration: t ? t[n - 1] : n * EST_MS, peakMass: peakMass(rs), packets: n,
            bytes: packed.buf.byteLength + packed.lens.byteLength, marks: detectBookmarks(rs, {}).length, est: !t, clip: !!o.clip
        };
        return { meta: meta, data: { buf: packed.buf, lens: packed.lens, spec: spec, side: side } };
    }
    /* a stored entry's data (untrusted) is b's: the same packet bytes and lengths, game info and Studio data */
    function sameEntryData(a: unknown, b: RsData) {
        var d = a && typeof a === 'object' ? a as Partial<RsData> : null;
        var sameBytes = function (x: unknown, y: ArrayBufferLike) {
            if (!(x instanceof ArrayBuffer) || x.byteLength !== y.byteLength) return false;
            var u = new Uint8Array(x), v = new Uint8Array(y);
            for (var i = 0; i < u.length; i++) if (u[i] !== v[i]) return false;
            return true;
        };
        try { return !!d && sameBytes(d.buf, b.buf) && sameBytes(d.lens, b.lens) && JSON.stringify(d.spec) === JSON.stringify(b.spec) && JSON.stringify(d.side) === JSON.stringify(b.side); } catch (e) { return false; }
    }
    function defaultName(key: string, spec: RsSpec) {
        var d = new Date(specDate(spec) || Date.now());
        var p = window.lmUtil.pad2;
        var nick = typeof spec[3] === 'string' && spec[3] ? ' ' + spec[3] : '';
        return (d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + serverLabel(key) + nick).slice(0, 80);
    }
    /* the game info as saved (library copy, .lm file, clip): the game being recorded has no skins
     * slot yet (flushSkinsMap adds it at the next server change), so its custom skins now are added
     * to a copy; the live game info itself is not changed */
    function savedSpec(key: string, spec: RsSpec | null | undefined): RsSpec {
        var s = Array.isArray(spec) ? spec : [], app = window.application;
        if (key !== window.temporaryRecordedProtocol || typeof s[4] === 'string' || s.length < 4 || !app || !app.customSkinsMap) return s;
        return s.slice(0, 4).concat([JSON.stringify(app.customSkinsMap)]);
    }
    /* #264 DCE-09d: a Save or Export of a game freed from memory (lmRecDrop: the memory budget while a newer game records,
     * a library load) after its row or bar was drawn did nothing: said, and the library and the bar drawn again */
    function recGone() {
        toast('warning', T('recGone'));
        refreshLibrary();
        ui();
    }
    function saveMemory(key: string): Promise<void> | undefined {
        var arr = recArr(key);
        if (!arr) { recGone(); return; }
        /* 10 packets or fewer are no replay (recKeys): told, not saved */
        if (arr.length <= 10) { toast('warning', T('tooShort')); return; }
        /* P2 fix #90: prevent duplicate saves by flagging while in progress */
        if (arr._lmSaving) return;
        arr._lmSaving = true;
        var spec = savedSpec(key, (window.RecordedArenasSpecifications || {})[key]);
        var side;
        if (arr._lm) side = makeSidecar(arr._lm, arr.length);
        else if (arr._lmSide) side = sideOut(arr._lmSide, arr.length);
        else side = { lmrs: 1, s: [], e: [], c: [] };
        var entry, n = arr.length;
        try { entry = buildEntry({ packets: arr.slice(0, n), spec: spec, side: side, key: key, name: defaultName(key, spec) }); } catch (e) {
            /* over the size budget (LIMITS): nothing was allocated */
            arr._lmSaving = false;
            importError(e);
            return;
        }
        /* arr: checked at the top */
        return libPut(entry.meta, entry.data).then(function (m) {
            rsNeed(arr)._lmSaving = false;
            /* a recording still in progress can be saved again later (it keeps growing); one that
             * grew or was replaced while the copy was stored is not the stored copy: it stays
             * unsaved (#146 LM-DEEP-REPLAY-02) */
            if (key !== liveKey() && recArr(key) === arr && rsNeed(arr).length === n) rsNeed(arr)._lmLib = m.id;
            toast('success', T('saved') + ': ' + m.name);
            refreshLibrary();
            ui();
        }, function (e) { rsNeed(arr)._lmSaving = false; libError(e); });
    }
    /* a library entry as an in-memory recording (the replay engine plays RecordedProtocol keys) */
    function materialize(meta: RsRecord, data: RsData) {
        var packets = data ? unpackPackets(data.buf, data.lens) : null;
        if (!packets || packets.length !== meta.packets) { toast('error', T('badFile')); return null; }
        return addMemory(meta.key || meta.name, packets, Array.isArray(data.spec) ? data.spec : [], data.side, meta.id);
    }
    function addMemory(baseKey: string, packets: DataView[], spec: RsSpec, sideObj: unknown, libId: string | null) {
        var rp = window.RecordedProtocol, specs = window.RecordedArenasSpecifications, list = window.RecordedProtocolArenas;
        if (!rp || !specs || !list) return null;
        var incomingSpec = spec.filter(function (v) { return !(v && typeof v === 'object'); });
        var incomingSide = readSidecar(sideObj, packets.length);
        var match: string | null = null;
        for (var i = 0; libId && i < list.length; i++) {
            var oldKey = list[i], a0 = rp[oldKey];
            if (!a0 || a0._lmLib !== libId) continue;
            var equal = false;
            try {
                var oldSide = a0._lm ? readSidecar(makeSidecar(a0._lm, a0.length), a0.length)
                    : a0._lmSide || readSidecar(findSidecar(specs[oldKey]), a0.length);
                var fields = function (rs: RsSide) {
                    return [rs.est ? null : rs.t, !!rs.est, rs.s || [], rs.e || [],
                        rs.c || [], rs.start || 0, rs.p || '', rs.dl || [], rs.cf === 1 ? 1 : 0];
                };
                equal = oldKey !== liveKey() && a0.length === packets.length &&
                    JSON.stringify(savedSpec(oldKey, specs[oldKey]).filter(function (v) {
                        return !(v && typeof v === 'object');
                    })) === JSON.stringify(incomingSpec) &&
                    JSON.stringify(fields(oldSide)) === JSON.stringify(fields(incomingSide));
                for (var j0 = 0; equal && j0 < packets.length; j0++) {
                    var x = a0[j0], y = packets[j0];
                    if (!x || x.byteLength !== y.byteLength) { equal = false; break; }
                    var u = new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
                    var w = new Uint8Array(y.buffer, y.byteOffset, y.byteLength);
                    for (var k0 = 0; k0 < u.length; k0++) {
                        if (u[k0] !== w[k0]) { equal = false; break; }
                    }
                }
            } catch (e) { equal = false; }
            if (equal && match === null) match = oldKey;
            else if (!equal) delete a0._lmLib;
        }
        /* an imported recording of 10 packets or fewer is kept but not listed (recKeys): told when it is added */
        if (match !== null) { tellShort(packets.length); return match; }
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
        var arr: RsRecording = packets.slice();
        arr._lmSide = incomingSide;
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
        specs[key] = incomingSpec;
        list.push(key);
        tellShort(packets.length);
        return key;
    }
    function tellShort(n: number) { if (n <= 10) toast('warning', T('tooShort')); }
    /* the .lm file parts of a recording in memory (Export), with its Studio data */
    function memoryFile(key: string) {
        var arr = recArr(key);
        if (!arr) return null;
        var spec = savedSpec(key, (window.RecordedArenasSpecifications || {})[key]);
        /* any Studio data it has goes with it: estimated times say only that the packets' times are not
         * known, its samples, events, cursor points and clip start were dropped (#146 LM-DEEP-REPLAY-08) */
        var rs = arr._lmSide;
        var side = arr._lm ? makeSidecar(arr._lm, arr.length)
            : rs && (!rs.est || rs.p || (rs.dl && rs.dl.length) || rs.s.length || rs.e.length || rs.c.length || rs.start > 0) ? sideOut(rs, arr.length) : null;
        return lmFileParts(arr.slice(0, arr.length), spec, side);
    }
    function memoryFileSnapshot(key: string) {
        var arr = recArr(key);
        if (!arr) return null;
        var n = arr.length;
        var spec = savedSpec(key, (window.RecordedArenasSpecifications || {})[key]);
        var rs = arr._lmSide;
        var side = arr._lm ? makeSidecar(arr._lm, n)
            : rs && (!rs.est || rs.p || (rs.dl && rs.dl.length) || rs.s.length || rs.e.length || rs.c.length || rs.start > 0) ? sideOut(rs, n) : null;
        return { owner: arr, packets: arr.slice(0, n), spec: spec, side: side };
    }
    async function memoryFileCooperative(key: string, current: () => boolean): Promise<string[] | null> {
        if (!current()) throw staleErr();
        var snap = memoryFileSnapshot(key);
        if (!snap) return null;
        var owner = snap.owner;
        var frozenSpecJson = JSON.stringify(fileSpec(snap.spec, snap.side));
        return lmFilePartsCooperative(snap.packets, frozenSpecJson, replayExportPolicy(function () {
            return current() && recArr(key) === owner;
        }));
    }
    /* a file or link that could not be opened: told, the game goes on */
    /** @param {unknown} e any thrown value */
    function importError(e: unknown) {
        console.warn('[Replay Studio] replay not opened:', e && (e as { message?: unknown; lmBig?: unknown }).message);
        toast('error', e && (e as { message?: unknown; lmBig?: unknown }).lmBig ? T('tooBig') : T('badFile'));
    }
    /* a .lm file's text read with its library entry; null: refused (told) */
    function buildLmEntry(parsed: RsParsedFile, name: string) {
        var side = sideOut(parsed.side, parsed.packets.length);
        /* the library copy first: over the budget nothing is kept in memory */
        return { parsed: parsed, side: side, entry: buildEntry({ packets: parsed.packets, spec: parsed.spec, side: side, key: name, name: name.replace(/\.lm$/i, ''), clip: parsed.side.start > 0 }) };
    }
    function readLm(text: unknown, name: string) {
        try {
            return buildLmEntry(parseLmText(String(text || '')), name);
        } catch (e) { importError(e); return null; }
    }
    function readLmAsync(text: unknown, name: string, current: () => boolean) {
        return parseLmTextAsync(String(text || ''), current).then(function (parsed) {
            if (!current()) return null;
            /* as readLm: an entry over a budget, or whose packet copy is not allocated, is told (#265 MED-RS-ASYNC-BUILD) */
            try { return buildLmEntry(parsed, name); } catch (e) { importError(e); return null; }
        }, function (e) {
            if (current() && !(e && (e as RsErr).lmStale)) importError(e);
            return null;
        });
    }
    /* a read .lm file into memory, and into the library unless it is library entry libId already;
     * returns the recording's key or null */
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
    function importText(text: unknown, name: string | null | undefined): string | null {
        var n = String(name || 'replay.lm'), r = readLm(text, n);
        return r ? keepLm(n, r, null) : null;
    }
    var selectionGeneration = 0;
    var activeImportReader: FileReader | null = null;
    function cancelPendingSelection() {
        selectionGeneration++;
        rejectPendingJoin(P.pending);
        if (activeImportReader) {
            var reader = activeImportReader;
            activeImportReader = null;
            reader.onload = reader.onerror = reader.onabort = null;
            if (reader.readyState === FileReader.LOADING) reader.abort();
        }
        if (typeof cancelStaleParseWorkers === 'function') cancelStaleParseWorkers();
    }
    function importFile(file: File | null | undefined) {
        if (!file) return;
        cancelPendingSelection();
        urlJob.cancel();
        if (file.size > LIMITS.fileBytes) { importError(limitErr('file')); return; }
        var generation = selectionGeneration, fr = activeImportReader = new FileReader();
        var name = file.name;
        function stillCurrent() { return generation === selectionGeneration && isOpen() && tab === 'library'; }
        function finish() {
            if (activeImportReader !== fr || generation !== selectionGeneration) return false;
            activeImportReader = null;
            fr.onload = fr.onerror = fr.onabort = null;
            return isOpen() && tab === 'library';
        }
        fr.onload = function () {
            if (!finish()) return;
            var rawText = String(fr.result || '');
            if (typeof canUseParseWorker !== 'function' || typeof PARSE_WORKER_MIN_CHARS !== 'number' || typeof readLmAsync !== 'function' ||
                rawText.length < PARSE_WORKER_MIN_CHARS || !canUseParseWorker()) {
                var key = importText(rawText, name);
                if (!key) return;
                select(key);
                setTab('player');
                return;
            }
            readLmAsync(rawText, name, stillCurrent).then(function (r) {
                if (!r || !stillCurrent()) return;
                var key = keepLm(name, r, null);
                if (!key) return;
                select(key);
                setTab('player');
            });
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
            var name = String(job.name || 'replay.lm');
            var finishRead = function (r: ReturnType<typeof readLm>) {
                if (!r || !cur()) return;
                /* the same link opened again (a reload, the link shared once more): its earlier download's
                 * library entry (same name, packets and size) is the one used, no other copy is stored */
                var got = r, me = validateRecord(r.entry.meta);
                libList().then(function (list) {
                    /* name, packets and size only find the candidates; the one used has the same packets
                     * and Studio data, byte for byte (#146 LM-DEEP-REPLAY-01) */
                    var ids: string[] = [];
                    for (var i = 0; me && i < list.length; i++) if (list[i].key === me.key && list[i].packets === me.packets && list[i].bytes === me.bytes) ids.push(list[i].id);
                    var next = function (k: number): Promise<string | null> {
                        if (k >= ids.length || !cur()) return Promise.resolve(null);
                        return libGet(ids[k]).then(function (o) { return sameEntryData(o.data, got.entry.data) ? ids[k] : next(k + 1); });
                    };
                    return next(0);
                }).then(null, function () { return null; }).then(function (id) {
                    /* a newer link, closing the Studio or another replay since: not opened */
                    if (!cur()) return;
                    var key = keepLm(name, got, id);
                    if (key) urlOpen(key, job.start, job.end);
                });
            };
            if (typeof canUseParseWorker !== 'function' || typeof PARSE_WORKER_MIN_CHARS !== 'number' || typeof readLmAsync !== 'function' || text.length < PARSE_WORKER_MIN_CHARS || !canUseParseWorker()) {
                finishRead(readLm(text, name));
                return;
            }
            readLmAsync(text, name, cur).then(finishRead);
        },
        fail: function (e, job) {
            console.warn('[Replay Studio] ' + job.url + ':', e);
            if (e && (e as { lmBig?: unknown }).lmBig) importError(e); else toast('error', T('urlFailed'));
        }
    });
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
        var last = rsNeed(REC).n - 1, a = parseInt(/** @type {string} */ ((start) as string), 10), b = parseInt(/** @type {string} */ ((end) as string), 10);
        a = a >= 0 && a <= last ? a : 0;
        b = b > a && b <= last ? b : 0;
        if (b) { P.inMs = tAt(a + 1); P.outMs = tAt(b + 1); }
        if (urlPlan(LM(), inReplay()) === 'ask') {
            /* the download finished during a live game: it is not left by itself; this is the
             * usual notice, and Play (within a few seconds) watches from Start */
            P.pos = a;
            P.stopAt = b ? b + 1 : 0;
            /* #270 RP-04: a link plays forwards, as watch() does, also after the leave is confirmed */
            P.dir = 1;
            leaveOk = null;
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
    function recProto(r: RsRec | null) {
        var s = r && r.side, p = s && (s.p || (s.live && s.live.p));
        return protoOk(p) ? p : '';
    }
    /* the player's choice ('' = guess from the name); kept in saves, exports and clips made after it */
    function setProto(v: string) {
        if (!REC || (v && !protoOk(v))) return;
        REC.side.p = v;
        if (REC.side.live) { if (v) REC.side.live.p = v; else delete REC.side.live.p; }
        if (active() && typeof window.lmReplayApplyType === 'function') {
            /* RP-PROTO: the packets so far were read the other way: from packet zero (the target asked for, read
             * before the job stops; never a partial index), the type set on that world, then read again up to there.
             * Starting states kept at "clear all" packets were read the other way too. No new session or replayStart */
            var rec = REC, at = shownPos(), go = P.playing || !!(P.ff && P.ff.resume);
            nextEpoch();
            stopTimers();
            P.playing = false;
            P.resumeT = null;
            P.cpRec = {};
            P.cpN = 0;
            if (rebuildAt(0) < 0) return;
            window.lmReplayApplyType(rec.key);
            if (REC !== rec || !active()) { ui(); return; }
            setPos(0);
            if (P.chatTo > 0 && window.lmReplayChatCut) { window.lmReplayChatCut(+window._lmRpSess || 0, 0); P.chatTo = 0; }
            seekTo(at, go);
        }
        ui();
    }
    /* the opcode 32 packets (indices) of the own cells living at "clear all" checkpoint p, from the
     * starting state taken there (P.cpRec: a checkpoint the playback passed, else none): an Expanding
     * Land resync keeps their ids and sends no opcode 32 again, so a clip that starts there plays
     * them first (cutInterval own), as the recording had them */
    function ownBefore(p: number) {
        var st = p > 0 && P.cpRec ? P.cpRec[p] : null, ids = st && st['play'] && st['isLegendWorld'] === true ? st['playerCellIDs'] : null, out: number[] = [];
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
        var isCell = function (i: number) {
            var d = rsNeed(REC).arr[i];
            if (!d || !d.byteLength) return false;
            var op = d.getUint8(0);
            if (op === 16) return true;
            if (op === 255 && l && typeof l.decompressMessage === 'function') {
                try { var m = l.decompressMessage(d); return !!(m && m.length && m.readUInt8(0) === 16); } catch (e) { return false; }
            }
            return false;
        };
        /* Expanding Land: a clip starts only at a "clear all" whose own cells are known (a starting state
         * the playback took there, ownBefore), else at an earlier one or packet 0, so it never loses the
         * opcode 32 of an own cell kept by the resync, whatever was watched before (#146 LM-DEEP-REPLAY-03) */
        var cps = REC.carry.indexOf('el') === -1 ? REC.cps : REC.cps.filter(function (c) { return c === 0 || !!(P.cpRec && P.cpRec[c]); });
        var cut = cutInterval(REC.t, a, b, { checkpoints: cps, carry: REC.carry, own: ownBefore(checkpointBefore(cps, a)), compact: OPT.compact, isCell: isCell, warmMs: 10000 });
        var cs = cutSide(REC.side, cut.base, cut.base, cut.endT);
        var side: RsStored = { lmrs: 1, t: encodeTimes(cut.times), s: cs.s, e: cs.e, c: cs.c };
        if (cs.dl.length) side.dl = cs.dl;
        if (cs.cf === 1) side.cf = 1;
        if (cut.start > 0) side.start = cut.start;
        /* a clip comes from the same server */
        if (recProto(REC)) side.p = recProto(REC);
        var packets = cut.idx.map(function (i) { return rsNeed(REC).arr[i]; });
        var spec = savedSpec(REC.key, REC.spec).filter(function (v) { return !(v && typeof v === 'object'); }).slice();
        if (Number(spec[0]) > 0) spec[0] = Number(spec[0]) + Math.round(P.inMs);
        return { packets: packets, spec: spec, side: side, name: defaultName(REC.key, REC.spec) + ' ' + T('clip') + ' ' + fmtTime(P.inMs) + '-' + fmtTime(P.outMs) };
    }

    /* ------------------------------------------------------------------ */
    /* Window state (the window: replaystudio/replaystudio-ui.js, RS.ui)   */
    /* ------------------------------------------------------------------ */
    /* the shown tab: 'player', 'library' or a recorded games view (VIEWS); kept while closed */
    var tab = 'player';
    var VIEWS: Record<string, number> = { games: 1, dash: 1, heat: 1, coach: 1, goals: 1 };
    function setTab(t: string) {
        if (t !== 'player' && t !== 'library' && t !== 'cine' && !VIEWS[t]) t = 'player';
        if (tab === 'library' && t !== tab) cancelPendingSelection();
        var was = tab;
        tab = t;
        if (RS.ui) RS.ui.setTab(t, was);
    }
    function select(key: string) {
        if (!recArr(key)) return;
        cancelPendingSelection();
        urlJob.cancel();
        /* another recording (chosen, imported, from the library; RP-ORIGIN: also a new array under the same key):
         * the playing one's session ends, the new one opens at its start */
        var arr = recArr(key);
        if (P.driving && REC && (REC.key !== key || REC.arr !== arr)) dispose('stopped');
        if (!REC || REC.key !== key || REC.arr !== arr) { leaveOk = null; openRec(key); P.pos = P.driving ? P.pos : 0; P.inMs = P.outMs = null; P.stopAt = 0; P.resumeT = null; if (RS.ui) RS.ui.marksReset(); }
        ui();
    }
    function open(key?: string) {
        if (RS.ui) RS.ui.show();
        if (key && recArr(key)) select(key);
        else if (!REC || !recArr(REC.key)) {
            var l = LM(), cur = l && l.playingReplayServer && inReplayOf(l.playingReplayServer) ? l.playingReplayServer : null;
            var keys = recKeys(), lk = liveKey();
            var k = cur && recArr(cur) ? cur : (lk && recArr(lk) && rsNeed(recArr(lk)).length > 10 ? lk : keys[keys.length - 1]);
            if (k) select(k);
        }
        setTab(tab);
        if (RS.ui) RS.ui.place();
        ui();
    }
    function close() {
        if (RS.ui) RS.ui.hide();
        leaveOk = null;
        cancelPendingSelection();
        /* a ?replay= download still running would open the Studio again when it arrives */
        urlJob.cancel();
        /* closing ends the playback session (see dispose): the stopped replay world stays shown,
         * still as a replay, until a server is joined */
        dispose('stopped');
    }
    function isOpen() { return !!(RS.ui && RS.ui.isOpen()); }
    function refreshLibrary() { if (RS.ui) RS.ui.refreshLibrary(); }
    function ui() {
        /* the shown recording was dropped from memory (newer ones pushed it out) */
        if (REC && recArr(REC.key) !== REC.arr) { leaveOk = null; REC = null; if (P.driving) { dispose('stopped'); return; } P.playing = false; }
        /* the replay was left while paused (a live server joined): nothing ticks to notice it */
        if (P.driving && !P.ff && !active()) { dispose('stopped'); return; }
        if (RS.ui) RS.ui.paint();
    }
    /* the recording fields and page functions the window shows or calls, read here; forgetLib: a
     * library entry deleted, the recordings in memory are no longer saved as it */
    function libId(a: RsRecording | null | undefined) { return (a && a._lmLib) || ''; }
    function isSaving(a: RsRecording | null | undefined) { return !!(a && a._lmSaving); }
    function forgetLib(id: string) { (window.RecordedProtocolArenas || []).forEach(function (k: string) { var a = recArr(k); if (a && a._lmLib === id) delete a._lmLib; }); }
    /* leave the replay: end the session (skins back), then join the previous server */
    function backToGame() { dispose('stopped'); if (window._lmJoinPrevServer) window._lmJoinPrevServer(); }
    function paintGames(host: HTMLElement) { if (typeof window._lmMatchHistoryPaint === 'function') window._lmMatchHistoryPaint(host); }
    function analyticsFailed() { return !!window._lmAnalyticsLoadFailed; }
    function analyticsRetry() { if (window._lmAnalyticsLoadFailed && typeof window._lmAnalyticsLoad === 'function') window._lmAnalyticsLoad(); }
    RS.core = {
        get REC() { return REC; }, get tab() { return tab; }, get selGen() { return selectionGeneration; }, get epoch() { return playEpoch; }, P: P, OPT: OPT, KIND: KIND, VIEWS: VIEWS, SPEEDS: SPEEDS, FX: FX,
        urlJob: urlJob, T: T, K: K, toast: toast, need: rsNeed, isNum: isNum, ui: ui, select: select, setTab: setTab, close: close, refreshRec: refreshRec, recKeys: recKeys,
        recArr: recArr, liveKey: liveKey, stoppedKey: stoppedKey, inReplay: inReplay, serverLabel: serverLabel, fmtTime: fmtTime, fmtMass: fmtMass, fmtBytes: fmtBytes, tAt: tAt, shownPos: shownPos,
        seekTo: seekTo, seekTime: seekTime, stepPacket: stepPacket, play: play, pause: pause, setSpeed: setSpeed, makeClip: makeClip, memoryFile: memoryFile, memoryFileCooperative: memoryFileCooperative,
        hasPendingProto: hasPendingProto,
        unpackPackets: unpackPackets, lmFileParts: lmFileParts, lmFilePartsCooperative: lmFilePartsCooperative, parseLmText: parseLmText, parseLmTextAsync: parseLmTextAsync, fileSpec: fileSpec, buildEntry: buildEntry, libPut: libPut, libList: libList, libGet: libGet, libDelete: libDelete,
        libUpdateMeta: libUpdateMeta, libError: libError, importError: importError, saveMemory: saveMemory, recGone: recGone, importFile: importFile, materialize: materialize, parseTags: parseTags,
        sortRecords: sortRecords, searchRecords: searchRecords, setProto: setProto, recProto: recProto, applyFx: applyFx, saveOpt: saveOpt, overlayClear: overlayClear,
        overlayOn: overlayOn, cancelPendingSelection: cancelPendingSelection, libId: libId, isSaving: isSaving, forgetLib: forgetLib, backToGame: backToGame,
        paintGames: paintGames, analyticsFailed: analyticsFailed, analyticsRetry: analyticsRetry
    };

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
        if (P.pending && P.pending.key === key) rejectPendingJoin(P.pending);
        if (REC && REC.key === key && recArr(key) !== REC.arr) {
            REC = null;
            if (P.driving) dispose('stopped');
            else P.playing = false;
        }
    };
    /* the library for scripts and the smoke test */
    /* a script's entry: its packets as the library reads them back (unpackPackets), as many as the
     * entry says; refused before anything is written (#146 LM-DEEP-REPLAY-09) */
    function scriptPut(meta: unknown, data: RsData): Promise<RsRecord> {
        var m = validateRecord(meta);
        if (!m || !data || !packedOk(data.buf, data.lens) || data.lens.byteLength / 4 !== m.packets) return Promise.reject(new Error('invalid entry'));
        return libPut(m, data);
    }
    RS.store = { list: libList, get: libGet, put: scriptPut, update: libUpdateMeta, remove: libDelete };
    /* RP-CLOCK (replay-runtime.js lmReplayClockMs): the packets handled of the session the main client plays,
     * also between the slices of a rebuild (the replay bar holds a step's target meanwhile); else null */
    RS.blocksCommand = rsBlocksCommand;
    RS.committedPosition = function (lm) { return lm && lm === LM() && active() && REC && lm.playingReplayServer === REC.key ? P.pos : null; };
    RS.state = function () {
        return { open: isOpen(), key: REC && REC.key, pos: P.pos, n: REC ? REC.n : 0, playing: P.playing, driving: P.driving, speed: P.speed, dir: P.dir, fx: OPT.fx, stopAt: P.stopAt, marks: REC ? REC.marks.length : 0, seeking: !!P.ff, held: !!(P.ff && P.ff.held) };
    };
    /* the transport without the window, for scripts and developers/tests/replaystudio.js */
    RS.drive = { play: play, pause: pause, seek: seekTo, step: stepPacket, speed: setSpeed, select: select, clip: /** @param {number | null} inMs @param {number | null} outMs */ function (inMs: number | null, outMs: number | null) { P.inMs = inMs; P.outMs = outMs; return makeClip(); } };
})();
