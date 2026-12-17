// @ts-check
/* Legend Cinematic Studio (Issue #145): replay-only camera timeline, speed ramps, titles,
 * output compositor and bounded multi-format MediaRecorder video export.
 * Lazy-loaded only when the Cinematic tab is opened in Replay Studio — zero live-play work. */
(function () {
    'use strict';
    var RS = window.LMReplayStudio;
    if (!RS || RS.cine) return;
    var rsRef: LmReplayStudioApi = RS;

    var MAX_EXPORT_MS = 60000;
    var MAX_CAM_KEYS = 128;
    var MAX_SPEED_KEYS = 128;
    var MAX_OVERLAYS = 64;
    var MAX_TEXT_LEN = 120;
    var MAX_PROJECT_BYTES = 262144;
    var MAX_AUDIO_BYTES = 20 * 1024 * 1024;
    var MAX_AUDIO_DECODED_BYTES = 128 * 1024 * 1024;
    var MAX_AUDIO_CHANNELS = 2;
    var MAX_AUDIO_SECS = 600;
    var MAX_EXPORT_BYTES = 128 * 1024 * 1024;
    var PREVIEW_THROTTLE_MS = 250;
    var MAX_STORED_PROJECTS = 15;
    var MAX_UNDO = 30;
    var STORAGE_KEY = 'lmCineProjects';

    /* label: the key of its text (modules.replaystudio.*) */
    var PRESETS: Record<RsCinePreset, { w: number; h: number; label: string }> = {
        '1080p': { w: 1920, h: 1080, label: 'cinePreset1080p' },
        'shorts': { w: 1080, h: 1920, label: 'cinePresetShorts' },
        'square': { w: 1080, h: 1080, label: 'cinePresetSquare' },
        '720p': { w: 1280, h: 720, label: 'cinePreset720p' },
        '720pPortrait': { w: 720, h: 1280, label: 'cinePreset720pPortrait' }
    };
    var GRADE_KEYS: Record<RsCineGrade, string> = { none: 'cineGradeNone', bw: 'cineGradeBw', sepia: 'cineGradeSepia', vibrant: 'cineGradeVibrant', cinematic: 'cineGradeCinematic' };
    var EASINGS: RsCineEasing[] = ['hold', 'linear', 'smoothstep', 'cubic'];
    var GRADES: RsCineGrade[] = ['none', 'bw', 'sepia', 'vibrant', 'cinematic'];

    function clamp(v: number, lo: number, hi: number): number {
        return !Number.isFinite(v) ? lo : v < lo ? lo : v > hi ? hi : v;
    }

    function sanitizeText(raw: unknown, maxLen: number): string {
        var s = typeof raw === 'string' ? raw : '';
        return s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
    }

    function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
        var t2 = t * t, t3 = t2 * t;
        return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }

    function makeDefaultOutput(): RsCineOutputConfig {
        return { preset: '1080p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 };
    }

    function makeDefaultAudio(): RsCineAudioConfig {
        return { enabled: false, fileName: '', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false };
    }

    function makeDefaultProject(recId: string, recDurMs: number): RsCineProject {
        var dur = Math.max(1000, Math.round(clamp(recDurMs, 1000, 36000000)));
        return {
            v: 1,
            recId: sanitizeText(recId, 120) || 'default',
            recDurMs: dur,
            inMs: 0,
            outMs: Math.min(dur, MAX_EXPORT_MS),
            cameraTrack: [],
            speedTrack: [],
            overlays: [],
            output: makeDefaultOutput(),
            audio: makeDefaultAudio()
        };
    }

    /* Pure deterministic camera evaluator at canonical source time. */
    function evaluateCameraAt(
        keys: readonly RsCineCameraKey[],
        sourceMs: number,
        fallbackCam: { x: number; y: number; zoom: number },
        bounds?: { minX: number; maxX: number; minY: number; maxY: number } | null,
        resolveCell?: ((cellId: number, followNick?: string) => { x: number; y: number } | null) | null
    ): { x: number; y: number; zoom: number; active: boolean; cut: boolean; clamped: boolean } {
        if (!keys || !keys.length || !Number.isFinite(sourceMs)) {
            return { x: fallbackCam.x, y: fallbackCam.y, zoom: fallbackCam.zoom, active: false, cut: false, clamped: false };
        }
        var n = keys.length;
        var keyPos = function (k: RsCineCameraKey): { x: number; y: number } {
            if (k.followCellId && resolveCell) {
                var target = resolveCell(k.followCellId, k.followNick);
                if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) return target;
            }
            if (k.followCam) return fallbackCam;
            return { x: k.x, y: k.y };
        };
        var outX = fallbackCam.x, outY = fallbackCam.y, outZ = fallbackCam.zoom, isCut = false;
        if (sourceMs <= keys[0].sourceMs) {
            var pFirst = keyPos(keys[0]);
            outX = pFirst.x; outY = pFirst.y; outZ = keys[0].zoom; isCut = !!keys[0].cut;
        } else if (sourceMs >= keys[n - 1].sourceMs) {
            var pLast = keyPos(keys[n - 1]);
            outX = pLast.x; outY = pLast.y; outZ = keys[n - 1].zoom; isCut = !!keys[n - 1].cut;
        } else {
            var idx = 0;
            for (var i = 0; i < n - 1; i++) {
                if (sourceMs >= keys[i].sourceMs && sourceMs <= keys[i + 1].sourceMs) { idx = i; break; }
            }
            var a = keys[idx], b = keys[idx + 1];
            var pa = keyPos(a), pb = keyPos(b);
            var ax = pa.x, ay = pa.y, bx = pb.x, by = pb.y;
            var span = b.sourceMs - a.sourceMs;
            if (span <= 0 || a.easing === 'hold' || b.cut) {
                outX = ax; outY = ay; outZ = a.zoom; isCut = !!b.cut && sourceMs >= b.sourceMs;
            } else {
                var u = clamp((sourceMs - a.sourceMs) / span, 0, 1);
                var w = a.easing === 'smoothstep' ? (u * u * (3 - 2 * u)) : u;
                if (a.easing === 'cubic' && n >= 2) {
                    var p0 = keyPos(keys[Math.max(0, idx - 1)]), p3 = keyPos(keys[Math.min(n - 1, idx + 2)]);
                    var p0k = keys[Math.max(0, idx - 1)], p3k = keys[Math.min(n - 1, idx + 2)];
                    outX = catmullRom(p0.x, ax, bx, p3.x, u);
                    outY = catmullRom(p0.y, ay, by, p3.y, u);
                    outZ = clamp(catmullRom(p0k.zoom, a.zoom, b.zoom, p3k.zoom, u), 0.08, 4);
                } else {
                    outX = ax + (bx - ax) * w;
                    outY = ay + (by - ay) * w;
                    outZ = clamp(a.zoom + (b.zoom - a.zoom) * w, 0.08, 4);
                }
            }
        }
        var clamped = false;
        if (bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) && bounds.maxX > bounds.minX &&
            Number.isFinite(bounds.minY) && Number.isFinite(bounds.maxY) && bounds.maxY > bounds.minY) {
            var cx = clamp(outX, bounds.minX, bounds.maxX);
            var cy = clamp(outY, bounds.minY, bounds.maxY);
            if (cx !== outX || cy !== outY) clamped = true;
            outX = cx; outY = cy;
        }
        return { x: outX, y: outY, zoom: clamp(outZ, 0.08, 4), active: true, cut: isCut, clamped: clamped };
    }

    function evaluateSpeedAt(keys: readonly RsCineSpeedKey[], sourceMs: number): number {
        if (!keys || !keys.length || !Number.isFinite(sourceMs)) return 1;
        if (sourceMs <= keys[0].sourceMs) return clamp(keys[0].speed, 0.25, 4);
        var last = keys[keys.length - 1];
        if (sourceMs >= last.sourceMs) return clamp(last.speed, 0.25, 4);
        for (var i = 0; i < keys.length - 1; i++) {
            var a = keys[i], b = keys[i + 1];
            if (sourceMs >= a.sourceMs && sourceMs <= b.sourceMs) {
                var span = b.sourceMs - a.sourceMs;
                if (span <= 0) return clamp(b.speed, 0.25, 4);
                var u = (sourceMs - a.sourceMs) / span;
                return clamp(a.speed + (b.speed - a.speed) * u, 0.25, 4);
            }
        }
        return 1;
    }

    function buildSpeedSegments(keys: readonly RsCineSpeedKey[], inMs: number, outMs: number): { s0: number; s1: number; v0: number; v1: number; outDt: number }[] {
        var lo = Math.min(inMs, outMs), hi = Math.max(lo + 1, outMs);
        var pts: number[] = [lo, hi];
        for (var i = 0; i < keys.length; i++) {
            var t = keys[i].sourceMs;
            if (t > lo && t < hi) pts.push(t);
        }
        pts.sort(function (a, b) { return a - b; });
        var segs: { s0: number; s1: number; v0: number; v1: number; outDt: number }[] = [];
        for (var j = 0; j < pts.length - 1; j++) {
            var s0 = pts[j], s1 = pts[j + 1];
            if (s1 - s0 <= 1e-6) continue;
            var v0 = evaluateSpeedAt(keys, s0), v1 = evaluateSpeedAt(keys, s1);
            var ds = s1 - s0, dv = v1 - v0;
            var outDt = Math.abs(dv) > 1e-4 ? (ds * Math.log(v1 / v0) / dv) : (ds / v0);
            segs.push({ s0: s0, s1: s1, v0: v0, v1: v1, outDt: outDt });
        }
        return segs;
    }

    function sourceToOutputMs(keys: readonly RsCineSpeedKey[], inMs: number, outMs: number, sourceMs: number): number {
        var lo = Math.min(inMs, outMs), hi = Math.max(lo + 1, outMs);
        if (sourceMs <= lo) return 0;
        var segs = buildSpeedSegments(keys, lo, hi);
        var acc = 0;
        for (var i = 0; i < segs.length; i++) {
            var g = segs[i];
            if (sourceMs >= g.s1) { acc += g.outDt; continue; }
            var ds = sourceMs - g.s0, full = g.s1 - g.s0;
            var vs = g.v0 + (g.v1 - g.v0) * (ds / full);
            var slope = (g.v1 - g.v0) / full;
            acc += Math.abs(slope) > 1e-7 ? (Math.log(vs / g.v0) / slope) : (ds / g.v0);
            return acc;
        }
        return acc;
    }

    function outputToSourceMs(keys: readonly RsCineSpeedKey[], inMs: number, outMs: number, outTargetMs: number): number {
        var lo = Math.min(inMs, outMs), hi = Math.max(lo + 1, outMs);
        if (outTargetMs <= 0) return lo;
        var segs = buildSpeedSegments(keys, lo, hi);
        var rem = outTargetMs;
        for (var i = 0; i < segs.length; i++) {
            var g = segs[i];
            if (rem > g.outDt) { rem -= g.outDt; continue; }
            var full = g.s1 - g.s0, slope = (g.v1 - g.v0) / full;
            if (Math.abs(slope) > 1e-7) {
                var ds = (g.v0 * (Math.exp(slope * rem) - 1)) / slope;
                return clamp(g.s0 + ds, g.s0, g.s1);
            }
            return clamp(g.s0 + rem * g.v0, g.s0, g.s1);
        }
        return hi;
    }

    function computeOutputDurationMs(keys: readonly RsCineSpeedKey[], inMs: number, outMs: number): number {
        return sourceToOutputMs(keys, inMs, outMs, Math.max(inMs, outMs));
    }

    function computeOutputViewport(srcW: number, srcH: number, outW: number, outH: number, fit: 'contain' | 'crop', focusX: number, focusY: number): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } {
        var sw0 = Math.max(1, Math.round(srcW)), sh0 = Math.max(1, Math.round(srcH));
        var ow = Math.max(2, Math.round(outW)), oh = Math.max(2, Math.round(outH));
        var fx = clamp(focusX, 0, 1), fy = clamp(focusY, 0, 1);
        if (fit === 'crop') {
            var targetAspect = ow / oh, srcAspect = sw0 / sh0;
            var sw = sw0, sh = sh0;
            if (srcAspect > targetAspect) sw = Math.max(1, Math.round(sh0 * targetAspect));
            else sh = Math.max(1, Math.round(sw0 / targetAspect));
            var sx = Math.round((sw0 - sw) * fx);
            var sy = Math.round((sh0 - sh) * fy);
            return { sx: clamp(sx, 0, Math.max(0, sw0 - sw)), sy: clamp(sy, 0, Math.max(0, sh0 - sh)), sw: sw, sh: sh, dx: 0, dy: 0, dw: ow, dh: oh };
        }
        var scale = Math.min(ow / sw0, oh / sh0);
        var dw = Math.max(1, Math.round(sw0 * scale)), dh = Math.max(1, Math.round(sh0 * scale));
        var dx = Math.round((ow - dw) * 0.5), dy = Math.round((oh - dh) * 0.5);
        return { sx: 0, sy: 0, sw: sw0, sh: sh0, dx: dx, dy: dy, dw: dw, dh: dh };
    }

    /* Derive shot timestamps strictly from recorded bookmarks + sampled position/mass tuples. */
    function generateAutoCutKeys(marks: readonly RsMark[], side: { s?: readonly number[] | null } | null | undefined, durMs: number): RsCineCameraKey[] {
        var RANK: Record<string, number> = { top1: 7, kill: 6, virus: 5, split: 4, loss: 3, gain: 2, death: 1 };
        var pool = (marks || []).slice().sort(function (a, b) {
            var d = (RANK[b.k] || 0) - (RANK[a.k] || 0);
            return d !== 0 ? d : a.t - b.t;
        });
        var chosen: RsMark[] = [];
        for (var i = 0; i < pool.length; i++) {
            var m = pool[i];
            if (!Number.isFinite(m.t) || m.t < 0 || m.t > durMs) continue;
            var conflict = false;
            for (var j = 0; j < chosen.length; j++) {
                if (Math.abs(chosen[j].t - m.t) < 1600) { conflict = true; break; }
            }
            if (!conflict) chosen.push(m);
            if (chosen.length >= 24) break;
        }
        chosen.sort(function (a, b) { return a.t - b.t; });
        var samp = side && side.s ? side.s : [];
        var keys: RsCineCameraKey[] = [];
        for (var k = 0; k < chosen.length; k++) {
            var mk = chosen[k];
            var x = 0, y = 0, mass = mk.v || 400;
            if (samp.length >= 4) {
                var bestD = Infinity;
                for (var si = 0; si + 3 < samp.length; si += 4) {
                    var dt = Math.abs(+samp[si] - mk.t);
                    if (dt < bestD) { bestD = dt; mass = +samp[si + 1] || mass; }
                }
            }
            var zoom = mk.k === 'kill' || mk.k === 'virus' ? 0.92 : mk.k === 'top1' ? 0.8 : 0.72;
            keys.push({ sourceMs: Math.round(mk.t), x: Math.round(x), y: Math.round(y), zoom: clamp(zoom, 0.25, 2.2), easing: 'smoothstep', cut: k > 0 && (mk.t - chosen[k - 1].t) > 7000, followCam: true, auto: true });
        }
        return keys;
    }

    /* Manual keys override suggestions (#145 §4): every manual key stays, the earlier suggestions are
     * replaced, and a suggestion within the shot dwell (1600 ms) of a manual key is left out. Bounded
     * by MAX_CAM_KEYS (manual keys first); sorted by time, a manual key before a suggestion at the same time. */
    function mergeAutoCutKeys(existing: readonly RsCineCameraKey[], suggested: readonly RsCineCameraKey[]): RsCineCameraKey[] {
        var manual = existing.filter(function (k) { return !k.auto; }).slice(0, MAX_CAM_KEYS);
        var out = manual.slice();
        for (var i = 0; i < suggested.length && out.length < MAX_CAM_KEYS; i++) {
            var s = suggested[i], near = false;
            for (var j = 0; j < manual.length; j++) {
                if (Math.abs(manual[j].sourceMs - s.sourceMs) < 1600) { near = true; break; }
            }
            if (!near) out.push(s);
        }
        return out.sort(function (a, b) { return a.sourceMs - b.sourceMs || (a.auto ? 1 : 0) - (b.auto ? 1 : 0); });
    }

    function generateAutoSpeedKeys(marks: readonly RsMark[], durMs: number): RsCineSpeedKey[] {
        var hl = (marks || []).filter(function (m) { return m.k === 'kill' || m.k === 'virus' || m.k === 'split' || m.k === 'top1'; })
            .slice().sort(function (a, b) { return a.t - b.t; });
        if (!hl.length || durMs <= 0) return [{ sourceMs: 0, speed: 1 }];
        var out: RsCineSpeedKey[] = [{ sourceMs: 0, speed: hl[0].t > 2600 ? 4 : 1 }];
        for (var i = 0; i < hl.length; i++) {
            var sIn = Math.max(0, Math.round(hl[i].t - 2200));
            var sOut = Math.min(Math.round(durMs), Math.round(hl[i].t + 2600));
            if (sIn > out[out.length - 1].sourceMs + 400) {
                out.push({ sourceMs: sIn - 350, speed: 4 });
                out.push({ sourceMs: sIn, speed: 1 });
            } else if (out[out.length - 1].speed !== 1) {
                out.push({ sourceMs: sIn, speed: 1 });
            }
            if (i + 1 < hl.length && hl[i + 1].t - 2600 > sOut + 600) {
                out.push({ sourceMs: sOut, speed: 1 });
                out.push({ sourceMs: sOut + 350, speed: 4 });
            }
            if (out.length >= MAX_SPEED_KEYS - 4) break;
        }
        return out;
    }

    function validateCineProject(raw: unknown, maxDurMs: number, opts?: RsCineValidateOpts): RsCineProject | null {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var s = JSON.stringify(raw);
        if (!s || s.length > MAX_PROJECT_BYTES) return null;
        var o = raw as Record<string, unknown>;
        if (Number(o['v']) !== 1) return null;
        var strict = !!(opts && opts.strict);
        var rawDur = Number(o['recDurMs'] || maxDurMs || 60000);
        if (strict && (!Number.isFinite(maxDurMs) || maxDurMs <= 0 || !Number.isFinite(rawDur) || rawDur <= 0 || rawDur > maxDurMs + 1000)) return null;
        var dur = Math.max(1000, Math.round(clamp(rawDur, 1000, strict ? maxDurMs : 36000000)));
        if (strict && (Number(o['outMs']) <= Number(o['inMs']) || Number(o['inMs']) >= dur || !Number.isFinite(Number(o['inMs'])) || !Number.isFinite(Number(o['outMs'])))) return null;
        var proj = makeDefaultProject(typeof o['recId'] === 'string' ? o['recId'] : 'replay', dur);
        proj.inMs = Math.round(clamp(Number(o['inMs'] ?? 0), 0, dur - 200));
        proj.outMs = Math.round(clamp(Number(o['outMs'] ?? Math.min(dur, MAX_EXPORT_MS)), proj.inMs + 200, dur));
        if (Array.isArray(o['cameraTrack'])) {
            var ck: RsCineCameraKey[] = [];
            for (var i = 0; i < o['cameraTrack'].length && ck.length < MAX_CAM_KEYS; i++) {
                var item = o['cameraTrack'][i] as Record<string, unknown>;
                if (!item || typeof item !== 'object') continue;
                var sm = Math.round(clamp(Number(item['sourceMs']), 0, dur));
                var x = Number(item['x']), y = Number(item['y']), z = Number(item['zoom']);
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
                var ez = EASINGS.indexOf(item['easing'] as RsCineEasing) !== -1 ? (item['easing'] as RsCineEasing) : 'smoothstep';
                var camObj: RsCineCameraKey = { sourceMs: sm, x: clamp(x, -100000, 100000), y: clamp(y, -100000, 100000), zoom: clamp(z, 0.08, 4), easing: ez, cut: !!item['cut'], followCam: !!item['followCam'] };
                if (item['auto'] === true) camObj.auto = true;
                var fCid = Number(item['followCellId']);
                if (Number.isFinite(fCid) && fCid > 0) {
                    camObj.followCellId = Math.round(fCid);
                    var fNick = sanitizeText(item['followNick'], 40);
                    if (fNick) camObj.followNick = fNick;
                }
                ck.push(camObj);
            }
            ck.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            proj.cameraTrack = ck;
        }
        if (Array.isArray(o['speedTrack'])) {
            var sk: RsCineSpeedKey[] = [];
            for (var j = 0; j < o['speedTrack'].length && sk.length < MAX_SPEED_KEYS; j++) {
                var si = o['speedTrack'][j] as Record<string, unknown>;
                if (!si || typeof si !== 'object') continue;
                var t = Math.round(clamp(Number(si['sourceMs']), 0, dur));
                var sp = clamp(Number(si['speed']), 0.25, 4);
                sk.push({ sourceMs: t, speed: sp });
            }
            sk.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            proj.speedTrack = sk;
        }
        if (Array.isArray(o['overlays'])) {
            var ov: RsCineOverlayItem[] = [];
            for (var k = 0; k < o['overlays'].length && ov.length < MAX_OVERLAYS; k++) {
                var oi = o['overlays'][k] as Record<string, unknown>;
                if (!oi || typeof oi !== 'object') continue;
                var txt = sanitizeText(oi['text'], MAX_TEXT_LEN);
                if (!txt) continue;
                var stMs = Math.round(clamp(Number(oi['startMs']), 0, dur));
                var enMs = Math.round(clamp(Number(oi['endMs'] ?? stMs + 2500), stMs + 100, dur));
                var kind: RsCineOverlayItem['kind'] = oi['kind'] === 'intro' || oi['kind'] === 'subtitle' ? oi['kind'] : 'title';
                ov.push({
                    id: sanitizeText(oi['id'], 32) || ('ov-' + (k + 1)),
                    startMs: stMs,
                    endMs: enMs,
                    kind: kind,
                    text: txt,
                    subtext: sanitizeText(oi['subtext'], MAX_TEXT_LEN),
                    fadeMs: Math.round(clamp(Number(oi['fadeMs'] ?? 300), 0, 2000))
                });
            }
            ov.sort(function (a, b) { return a.startMs - b.startMs; });
            proj.overlays = ov;
        }
        if (o['output'] && typeof o['output'] === 'object') {
            var out = o['output'] as Record<string, unknown>;
            if (typeof out['preset'] === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, out['preset'])) {
                proj.output.preset = out['preset'] as RsCinePreset;
            }
            proj.output.fps = Number(out['fps']) === 60 ? 60 : 30;
            proj.output.fit = out['fit'] === 'crop' ? 'crop' : 'contain';
            proj.output.letterbox = clamp(Number(out['letterbox'] ?? 0), 0, 2.5);
            proj.output.grade = GRADES.indexOf(out['grade'] as RsCineGrade) !== -1 ? (out['grade'] as RsCineGrade) : 'none';
            proj.output.hideHud = !!out['hideHud'];
            proj.output.hideChat = !!out['hideChat'];
            proj.output.hideNames = !!out['hideNames'];
            proj.output.safeArea = out['safeArea'] !== false;
            proj.output.cropFocusX = clamp(Number(out['cropFocusX'] ?? 0.5), 0, 1);
            proj.output.cropFocusY = clamp(Number(out['cropFocusY'] ?? 0.5), 0, 1);
        }
        if (o['audio'] && typeof o['audio'] === 'object') {
            var au = o['audio'] as Record<string, unknown>;
            proj.audio.enabled = !!au['enabled'];
            proj.audio.fileName = sanitizeText(au['fileName'], 120);
            var aSig = sanitizeText(au['assetSig'], 120);
            if (aSig) proj.audio.assetSig = aSig;
            proj.audio.trimMs = Math.round(clamp(Number(au['trimMs'] ?? 0), 0, 3600000));
            proj.audio.fadeInMs = Math.round(clamp(Number(au['fadeInMs'] ?? 600), 0, 10000));
            proj.audio.fadeOutMs = Math.round(clamp(Number(au['fadeOutMs'] ?? 1200), 0, 10000));
            proj.audio.gain = clamp(Number(au['gain'] ?? 0.85), 0, 1.5);
            proj.audio.mute = !!au['mute'];
            proj.audio.mixReplaySfx = !!au['mixReplaySfx'];
        }
        return proj;
    }

    function canEnterCinematic(): { ok: boolean; reason: string } {
        var core = rsRef.core;
        if (window.lmSessionType && window.lmSessionType() === 'live') return { ok: false, reason: 'live_play' };
        var lg = window.legendmod;
        /* in a replay legendmod is the replay connection: its play is the recorded life being
         * watched, not a live player (blocking on it locked the tools for most of every replay) */
        if (lg && lg.play && !(core && core.inReplay())) return { ok: false, reason: 'live_play' };
        /* the units keep their own live sockets during a replay: one alive blocks */
        var sp = window.spects;
        if (sp && sp.length) {
            for (var i = 0; i < sp.length; i++) {
                if (sp[i] && sp[i].player && sp[i].playerCellIDs && sp[i].playerCellIDs.length) return { ok: false, reason: 'live_play' };
            }
        }
        if (window.LMPractice && window.LMPractice.on) return { ok: false, reason: 'practice' };
        if (!core || !core.REC || !core.inReplay()) return { ok: false, reason: 'no_recording' };
        return { ok: true, reason: '' };
    }

    var pure = {
        PRESETS: PRESETS,
        MAX_EXPORT_MS: MAX_EXPORT_MS,
        clamp: clamp,
        sanitizeText: sanitizeText,
        makeDefaultProject: makeDefaultProject,
        evaluateCameraAt: evaluateCameraAt,
        evaluateSpeedAt: evaluateSpeedAt,
        sourceToOutputMs: sourceToOutputMs,
        outputToSourceMs: outputToSourceMs,
        computeOutputDurationMs: computeOutputDurationMs,
        computeOutputViewport: computeOutputViewport,
        generateAutoCutKeys: generateAutoCutKeys,
        generateAutoSpeedKeys: generateAutoSpeedKeys,
        validateCineProject: validateCineProject,
        canEnterCinematic: canEnterCinematic
    };

    if (!window.document || !window.document.createElement) {
        RS.cine = { _pure: pure, mount() { }, paint() { }, onDispose() { }, onHide() { }, isBusy() { return false; }, cancel() { } };
        return;
    }

    /* Browser page runtime below (never loaded during live competitive gameplay) */
    var core = RS.core as RsCore;
    /* the texts: Replay Studio's T (modules.replaystudio.*, developers/i18n/src/modules.json) */
    var T = core.T, toast = core.toast;

    type CineMode = 'inactive' | 'editing' | 'preview' | 'exporting' | 'stopping';
    var stateMode: CineMode = 'inactive';
    var sessionGen = 1;
    var exportGen = 0;
    var audioImportGen = 0;
    var jsonImportGen = 0;
    var curProj: RsCineProject | null = null;
    var undoStack: string[] = [];
    var redoStack: string[] = [];
    var hostEl: HTMLElement | null = null;
    var previewCv: HTMLCanvasElement | null = null;
    var previewRaf = 0;
    var localAudioBuf: AudioBuffer | null = null;
    var localAudioMeta: { fileName: string; sig: string; legacySig: string } | null = null;
    var privacyCssEl: HTMLStyleElement | null = null;
    var savedStateBackup: { recId: string; speed?: number | undefined; dir?: number | undefined; playing?: boolean | undefined; inMs?: number | null | undefined; outMs?: number | null | undefined } | null = null;
    var statusText = '';
    var progressPct = 0;
    var taintedWarned = false;
    /* the background canvas refused last and its size then (renderCompositeFrame skips only that one) */
    var taintedBg: HTMLCanvasElement | null = null, taintedBgSize = '';
    function bgRefused(bg: HTMLCanvasElement): void {
        taintedBg = bg;
        taintedBgSize = bg.width + 'x' + bg.height;
        if (taintedWarned) return;
        taintedWarned = true;
        toast('warning', T('cineTainted'));
    }

    type CineSelKey = { track: 'cam' | 'speed' | 'ov'; index: number };
    type CineMarkerBtn = HTMLButtonElement & {
        _cineTrack?: CineSelKey['track'] | undefined;
        _cineIndex?: number | undefined;
        _cineBar?: HTMLElement | undefined;
        _cineDragMoved?: boolean | undefined;
    };
    var selKey: CineSelKey | null = null;
    /* the editor's key actions (set when its UI is built; RS.cine.key) */
    var cineKeyAct: ((action: string) => boolean) | null = null;
    var tlZoom = 1;
    var tlPanStartMs = 0;
    var dragCleanup: (() => void) | null = null;

    interface CineUiRefs {
        host: HTMLElement;
        emptyEl: HTMLDivElement;
        wrapEl: HTMLDivElement;
        warnEl: HTMLDivElement;
        covWarnEl: HTMLDivElement;
        editArea: HTMLDivElement;
        selPreset: HTMLSelectElement;
        selFps: HTMLSelectElement;
        selFit: HTMLSelectElement;
        selGrade: HTMLSelectElement;
        btnLetterbox: HTMLButtonElement;
        cbHideHud: HTMLInputElement;
        cbHideChat: HTMLInputElement;
        cbHideNames: HTMLInputElement;
        cbSafeArea: HTMLInputElement;
        btnMusic: HTMLButtonElement;
        btnMute: HTMLButtonElement;
        rowAudio: HTMLDivElement;
        inpAudGain: HTMLInputElement;
        inpAudTrim: HTMLInputElement;
        inpAudFadeIn: HTMLInputElement;
        inpAudFadeOut: HTMLInputElement;
        selCamMode: HTMLSelectElement;
        timelineEl: HTMLDivElement;
        tlIoEl: HTMLDivElement;
        tlMkLayer: HTMLDivElement;
        tlHeadEl: HTMLDivElement;
        tlMarkers: CineMarkerBtn[];
        btnTlZoomOut: HTMLButtonElement;
        btnTlZoomIn: HTMLButtonElement;
        tlZoomLbl: HTMLSpanElement;
        rowKeyEdit: HTMLDivElement;
        selKeyInfoEl: HTMLSpanElement;
        selKeyEase: HTMLSelectElement;
        inpKeySpeed: HTMLInputElement;
        btnNudgePrev: HTMLButtonElement;
        btnNudgeNext: HTMLButtonElement;
        btnToHead: HTMLButtonElement;
        btnDelSelKey: HTMLButtonElement;
        pvBtn: HTMLButtonElement;
        exBtn: HTMLButtonElement;
        infoEl: HTMLSpanElement;
    }
    var uiRefs: CineUiRefs | null = null;

    var activeExport: {
        gen: number;
        rec: MediaRecorder;
        stream: MediaStream;
        canvas: HTMLCanvasElement;
        raf: number;
        audioCtx: AudioContext | null;
        audioSrc: AudioBufferSourceNode | null;
        timeoutTimer: number;
        hiddenSince: number;
        cancelled: boolean;
        completedCleanly: boolean;
        mime: string;
        unwatchVis?: (() => void) | null;
    } | null = null;

    function loadStoredMap(): Record<string, RsCineProject> {
        var raw = window.lmUtil.lsGetJson(STORAGE_KEY) as Record<string, unknown> | null;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        var clean: Record<string, RsCineProject> = {};
        var keys = Object.keys(raw).slice(-MAX_STORED_PROJECTS);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
            var p = validateCineProject(raw[k], 36000000);
            if (p) clean[k] = p;
        }
        return clean;
    }

    function saveProject(): void {
        if (!curProj) return;
        var map = loadStoredMap();
        /* written last, so the key order is the order of the last edits: the limit drops the project
         * edited longest ago (assigned in place, the project edited a moment ago went first if it was
         * stored first) */
        delete map[curProj.recId];
        map[curProj.recId] = curProj;
        var keys = Object.keys(map);
        while (keys.length > MAX_STORED_PROJECTS) { delete map[keys[0]]; keys.shift(); }
        window.lmUtil.lsSetJson(STORAGE_KEY, map);
    }

    function ensureProject(): RsCineProject | null {
        if (!core.REC) {
            var hadRec = curProj !== null;
            curProj = null;
            selKey = null;
            undoStack = [];
            redoStack = [];
            localAudioBuf = null;
            localAudioMeta = null;
            audioImportGen++;
            jsonImportGen++;
            if (hadRec) {
                stopPreview(false);
                if (activeExport) cancelExport(T('cineCancelled'), true);
            }
            return null;
        }
        var id = core.REC.key + ':' + core.REC.n;
        if (curProj && curProj.recId === id) return curProj;
        var switchedRec = curProj !== null;
        var map = loadStoredMap();
        curProj = map[id] ? validateCineProject(map[id], core.REC.endT) || makeDefaultProject(id, core.REC.endT) : makeDefaultProject(id, core.REC.endT);
        selKey = null;
        tlZoom = 1;
        tlPanStartMs = 0;
        undoStack = [];
        redoStack = [];
        localAudioBuf = null;
        localAudioMeta = null;
        audioImportGen++;
        jsonImportGen++;
        if (switchedRec) {
            stopPreview(false);
            if (activeExport) cancelExport(T('cineCancelled'), true);
        }
        return curProj;
    }

    function selectAndSeekKey(track: CineSelKey['track'], idx: number): void {
        var p = ensureProject(); if (!p) return;
        selKey = { track: track, index: idx };
        var tMs = 0;
        if (track === 'cam' && p.cameraTrack[idx]) tMs = p.cameraTrack[idx].sourceMs;
        else if (track === 'speed' && p.speedTrack[idx]) tMs = p.speedTrack[idx].sourceMs;
        else if (track === 'ov' && p.overlays[idx]) tMs = p.overlays[idx].startMs;
        core.seekTime(tMs);
        paint();
    }

    function activeMusicBuffer(proj: RsCineProject | null): AudioBuffer | null {
        if (!proj || !localAudioBuf || !localAudioMeta || !proj.audio.enabled || !proj.audio.fileName || !proj.audio.assetSig) return null;
        return (proj.audio.assetSig === localAudioMeta.sig ||
            (!!localAudioMeta.legacySig && proj.audio.assetSig === localAudioMeta.legacySig))
            ? localAudioBuf : null;
    }

    var AUDIO_HASH_CHUNK = 524288;
    var SHA256_K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    function sha256Block(H: Uint32Array, W: Int32Array, data: Uint8Array, off: number): void {
        var i: number;
        for (i = 0; i < 16; i++) {
            var p = off + (i << 2);
            W[i] = (data[p]! << 24) | (data[p + 1]! << 16) | (data[p + 2]! << 8) | data[p + 3]!;
        }
        for (i = 16; i < 64; i++) {
            var w15 = W[i - 15]!, w2 = W[i - 2]!;
            var s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
            var s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
            W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
        }
        var a = H[0]!, b = H[1]!, c = H[2]!, d = H[3]!, e = H[4]!, f = H[5]!, g = H[6]!, h = H[7]!;
        for (i = 0; i < 64; i++) {
            var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            var ch = (e & f) ^ (~e & g);
            var temp1 = (h + S1 + ch + SHA256_K[i]! + W[i]!) | 0;
            var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            var maj = (a & b) ^ (a & c) ^ (b & c);
            var temp2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + temp1) | 0;
            d = c; c = b; b = a; a = (temp1 + temp2) | 0;
        }
        H[0] = (H[0]! + a) >>> 0; H[1] = (H[1]! + b) >>> 0; H[2] = (H[2]! + c) >>> 0; H[3] = (H[3]! + d) >>> 0;
        H[4] = (H[4]! + e) >>> 0; H[5] = (H[5]! + f) >>> 0; H[6] = (H[6]! + g) >>> 0; H[7] = (H[7]! + h) >>> 0;
    }
    function yieldHashSlice(): Promise<void> {
        return new Promise(function (resolve) { setTimeout(resolve, 0); });
    }
    function computeLegacyH64(rawBytes: Uint8Array, shouldKeep?: () => boolean): Promise<string> {
        var byteLen = rawBytes.byteLength;
        var h1 = 0x811c9dc5 >>> 0, h2 = 0x01000193 >>> 0;
        var off = 0;
        var step = function (): Promise<string> {
            if (shouldKeep && !shouldKeep()) return Promise.reject(new Error('cancelled'));
            var end = Math.min(byteLen, off + AUDIO_HASH_CHUNK);
            for (var i = off; i < end; i++) {
                var b = rawBytes[i]!;
                h1 = Math.imul(h1 ^ b, 16777619) >>> 0;
                h2 = Math.imul(h2 ^ (b + (i & 255)), 2166136261) >>> 0;
            }
            off = end;
            if (off < byteLen) return yieldHashSlice().then(step);
            return Promise.resolve(('h64:' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + ':' + byteLen).slice(0, 120));
        };
        return step();
    }
    function computeSha256Js(rawBytes: Uint8Array, shouldKeep?: () => boolean): Promise<string> {
        var byteLen = rawBytes.byteLength;
        var H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
        var W = new Int32Array(64);
        var fullEnd = byteLen & ~63;
        var off = 0;
        var step = function (): Promise<string> {
            if (shouldKeep && !shouldKeep()) return Promise.reject(new Error('cancelled'));
            var end = Math.min(fullEnd, off + AUDIO_HASH_CHUNK);
            for (var p = off; p < end; p += 64) sha256Block(H, W, rawBytes, p);
            off = end;
            if (off < fullEnd) return yieldHashSlice().then(step);
            var rem = byteLen - fullEnd;
            var padLen = rem < 56 ? 64 : 128;
            var pad = new Uint8Array(padLen);
            for (var j = 0; j < rem; j++) pad[j] = rawBytes[fullEnd + j]!;
            pad[rem] = 0x80;
            var bitHi = Math.floor(byteLen / 0x20000000) >>> 0;
            var bitLo = (byteLen << 3) >>> 0;
            pad[padLen - 8] = (bitHi >>> 24) & 255; pad[padLen - 7] = (bitHi >>> 16) & 255;
            pad[padLen - 6] = (bitHi >>> 8) & 255; pad[padLen - 5] = bitHi & 255;
            pad[padLen - 4] = (bitLo >>> 24) & 255; pad[padLen - 3] = (bitLo >>> 16) & 255;
            pad[padLen - 2] = (bitLo >>> 8) & 255; pad[padLen - 1] = bitLo & 255;
            for (var q = 0; q < padLen; q += 64) sha256Block(H, W, pad, q);
            var hex = '';
            for (var k = 0; k < 8; k++) hex += H[k]!.toString(16).padStart(8, '0');
            return Promise.resolve(('sha256:' + hex + ':' + byteLen).slice(0, 120));
        };
        return step();
    }
    function computeAudioContentSig(rawBytes: Uint8Array, shouldKeep?: () => boolean): Promise<{ sig: string; legacySig: string }> {
        if (shouldKeep && !shouldKeep()) return Promise.reject(new Error('cancelled'));
        var byteLen = rawBytes.byteLength;
        var jsFallback = function (): Promise<string> {
            return computeSha256Js(rawBytes, shouldKeep);
        };
        var sigP: Promise<string>;
        try {
            if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
                sigP = Promise.resolve(crypto.subtle.digest('SHA-256', rawBytes.slice())).then(function (digest) {
                    if (shouldKeep && !shouldKeep()) return Promise.reject(new Error('cancelled'));
                    var view = new Uint8Array(digest), hex = '';
                    for (var i = 0; i < view.length; i++) hex += view[i]!.toString(16).padStart(2, '0');
                    return ('sha256:' + hex + ':' + byteLen).slice(0, 120);
                }, jsFallback);
            } else {
                sigP = jsFallback();
            }
        } catch (eDig) {
            sigP = jsFallback();
        }
        return Promise.all([sigP, computeLegacyH64(rawBytes, shouldKeep)]).then(function (pair) {
            return { sig: pair[0], legacySig: pair[1] };
        });
    }

    function pushUndo(): void {
        if (!curProj) return;
        undoStack.push(JSON.stringify(curProj));
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack.length = 0;
    }

    function applyUndo(isRedo: boolean): void {
        var src = isRedo ? redoStack : undoStack;
        var dst = isRedo ? undoStack : redoStack;
        if (!src.length || !curProj) return;
        var prev = JSON.stringify(curProj);
        var snap = src.pop();
        if (!snap) return;
        var parsed: RsCineProject | null = null;
        try { parsed = validateCineProject(JSON.parse(snap), core.REC ? core.REC.endT : 3600000); } catch (e) { }
        if (!parsed) return;
        dst.push(prev);
        curProj = parsed;
        saveProject();
        syncPrivacyMasks();
        paint();
    }

    function captureRuntimeBackup(): void {
        if (savedStateBackup) return;
        savedStateBackup = {
            recId: core.REC ? (core.REC.key + ':' + core.REC.n) : '',
            speed: core.P.speed,
            dir: core.P.dir,
            playing: !!(core.P.playing || (core.P.ff && core.P.ff.resume)),
            inMs: core.P.inMs,
            outMs: core.P.outMs
        };
    }

    function check60FpsCapability(fps: number, announce?: boolean): boolean {
        if (fps !== 60) return true;
        var dr = window.drawRender;
        var lowRender = !!(dr && dr.fps > 0 && dr.fps < 48);
        if (lowRender && announce) {
            toast('warning', T('cineLow60Fps'));
        }
        return !lowRender;
    }

    /* The settings forced while a preview or an export runs (names and chat hidden, the 60 fps
     * export's fps limit lifted) go through the session override layer (setting-writer.js, STATE-10):
     * a save meanwhile (a hotkey toggle, the settings window, pagehide) stores the player's values,
     * not the forced ones, and clearing gives them back. #270 SET-01: the privacy masks are a locked hold: a
     * setting write meanwhile (the No names or Hide chat hotkey, the settings window, a sync pull) is kept as the
     * player's value under it and comes back at the end, the mask stays in effect. SET-02: the mask is exactly
     * the one the project asks for now (applied again when a flag or Undo changes it during a preview): a key or
     * style no longer asked for is released. */
    var CINE_OVERRIDE_OWNER = 'replayCinematic';
    var cineHideChat = false;
    function clearWorldChatView(): void {
        var dr = window.drawRender;
        if (!dr) return;
        if (dr._chatLookup && typeof dr._chatLookup.clear === 'function') dr._chatLookup.clear();
        if (dr._chatAnchors && typeof dr._chatAnchors.clear === 'function') dr._chatAnchors.clear();
    }
    function applyPrivacyMasks(on: boolean, cfg: RsCineOutputConfig | null): void {
        if (on && cfg) {
            captureRuntimeBackup();
            cineHideChat = !!cfg.hideChat;
            var forced: Partial<LmSettingsValues> = {}, release: LmSettingKey[] = [];
            if (cfg.hideNames) forced.noNames = true; else release.push('noNames');
            if (cfg.hideChat) forced.hideChat = true; else release.push('hideChat');
            var hideWas = !!defaultmapsettings.hideChat;
            if (typeof lmSettingsClearOverrides === 'function') lmSettingsClearOverrides(CINE_OVERRIDE_OWNER, release);
            if (release.length) maskReleasedUi(hideWas);
            if (typeof lmSettingsOverride === 'function') lmSettingsOverride(CINE_OVERRIDE_OWNER, forced, true);
            if (cineHideChat) clearWorldChatView();
            var rules: string[] = [];
            if (cfg.hideHud) rules.push('#overlays-hud,#lm-notif-bell,#lm-dir-bc,#lm-pr-hud,#lm-radial,#lm-shot-chip,#lm-stats,#lm-event-banner,#lm-net-graph,#lm-mc-l,#lm-mc-r,#lm-mc-sm{opacity:0!important;pointer-events:none!important;}');
            if (cfg.hideChat) rules.push('#chat-box,#toast-container{opacity:0!important;pointer-events:none!important;}');
            if (rules.length) {
                if (!privacyCssEl) {
                    privacyCssEl = document.createElement('style');
                    privacyCssEl.id = 'lm-cine-privacy-css';
                    document.head.appendChild(privacyCssEl);
                }
                privacyCssEl.textContent = rules.join('');
            } else if (privacyCssEl) { privacyCssEl.remove(); privacyCssEl = null; }
        } else {
            cineHideChat = false;
            var hideWasAll = !!defaultmapsettings.hideChat;
            if (typeof lmSettingsClearOverrides === 'function') lmSettingsClearOverrides(CINE_OVERRIDE_OWNER);
            if (privacyCssEl) { privacyCssEl.remove(); privacyCssEl = null; }
            maskReleasedUi(hideWasAll);
        }
    }
    /* #276 A7-LIFE-04: a released mask gives the player's values back silently (setting-writer.js): the chat box a Hide
     * chat press hid under the mask stayed hidden, the No names and Hide chat switches showed the forced value. The chat
     * follows its setting again (application.setHideChat, only when it changed) and the switches show their values. */
    function maskReleasedUi(hideWas: boolean): void {
        var a = window.application;
        if (!a) return;
        try { if (!!defaultmapsettings.hideChat !== hideWas && typeof a.setHideChat === 'function') a.setHideChat(); } catch (e) { }
        try { if (typeof a._lmOptionUi === 'function') { a._lmOptionUi('noNames'); a._lmOptionUi('hideChat'); } } catch (e) { }
    }
    /* SET-02: a running preview follows a privacy flag changed meanwhile (an export locks the flags) */
    function syncPrivacyMasks(): void {
        if (stateMode === 'preview' && curProj) applyPrivacyMasks(true, curProj.output);
    }

    /* the recorded camera and the map border (lmCoords.recordedCamera / mapBounds), kept between calls */
    var recCam: LmRecCamera = { x: 0 as DisplayCoord, y: 0 as DisplayCoord, zoom: 1 };
    var mapB: LmMapBounds = { minX: 0 as DisplayCoord, maxX: 0 as DisplayCoord, minY: 0 as DisplayCoord, maxY: 0 as DisplayCoord };
    function restoreRuntimeState(shouldPause: boolean, skipTransport?: boolean): void {
        window._lmReplayCineCam = null;
        applyPrivacyMasks(false, null);
        /* the camera back on the recorded one (#267: lmCoords.recordedCamera, its zoom the drawn one when the
         * recording has none) */
        var dr = window.drawRender, rc = recCam;
        if (dr && lmCoords.recordedCamera(rc)) {
            dr.camX = rc.x;
            dr.camY = rc.y;
            if (dr._lmRecScale && dr._lmRecScale > 0) dr.scale = rc.zoom;
        }
        var bak = savedStateBackup;
        savedStateBackup = null;
        if (!skipTransport && bak && core.REC && (core.REC.key + ':' + core.REC.n) === bak.recId && canEnterCinematic().ok) {
            if (bak.dir === 1 || bak.dir === -1) core.P.dir = bak.dir;
            if (bak.inMs !== undefined) core.P.inMs = bak.inMs;
            if (bak.outMs !== undefined) core.P.outMs = bak.outMs;
            if (bak.speed !== undefined && Number.isFinite(bak.speed)) core.setSpeed(bak.speed, true);
            if (!shouldPause && bak.playing) core.play(bak.dir || 1);
            else core.pause();
            return;
        }
        /* the transport stays as it is (a session ended or left: a play or pause would join the replay
         * again), but the speed the preview or export set (not saved) goes back to the player's: it
         * stayed for the next replay, also a speed the speed list does not have */
        if (bak && bak.speed !== undefined && Number.isFinite(bak.speed) && core.P.speed !== bak.speed) core.setSpeed(bak.speed, true);
        if (shouldPause && canEnterCinematic().ok) core.pause();
    }

    function probeCanvasClean(cv: HTMLCanvasElement): boolean {
        try {
            /* Use an isolated 1x1 probe bitmap per check so a tainted canvas never poisons later clean checks. */
            var pCv = document.createElement('canvas');
            pCv.width = 1;
            pCv.height = 1;
            var pCtx = pCv.getContext('2d');
            if (!pCtx) return true;
            pCtx.drawImage(cv, 0, 0, 1, 1);
            if (typeof pCtx.getImageData === 'function') pCtx.getImageData(0, 0, 1, 1);
            return true;
        } catch (e) {
            return false;
        }
    }

    function activeGameCanvas(): HTMLCanvasElement | null {
        var dr = window.drawRender;
        var px = dr && dr._lmPixi;
        if (px && px.state === 'ready' && !px.lost && px.canvas instanceof HTMLCanvasElement) {
            return px.canvas;
        }
        var c = document.getElementById('canvas');
        return c instanceof HTMLCanvasElement ? c : null;
    }

    function gradeFilter(grade: RsCineGrade): string {
        if (grade === 'bw') return 'grayscale(100%) contrast(1.12)';
        if (grade === 'sepia') return 'sepia(80%) contrast(1.05)';
        if (grade === 'vibrant') return 'saturate(1.38) contrast(1.08)';
        if (grade === 'cinematic') return 'contrast(1.14) saturate(0.92) brightness(0.96)';
        return 'none';
    }

    function renderCompositeFrame(target: HTMLCanvasElement, proj: RsCineProject, srcMs: number, includeSafeGuide: boolean): void {
        var preset = PRESETS[proj.output.preset] || PRESETS['1080p'];
        if (target.width !== preset.w) target.width = preset.w;
        if (target.height !== preset.h) target.height = preset.h;
        var ctx = target.getContext('2d');
        if (!ctx) return;
        var W = target.width, H = target.height;
        ctx.save();
        ctx.fillStyle = '#07090e';
        ctx.fillRect(0, 0, W, H);
        ctx.filter = gradeFilter(proj.output.grade);

        var gameCv = activeGameCanvas();
        if (gameCv && gameCv.width > 0 && gameCv.height > 0) {
            var vp = computeOutputViewport(gameCv.width, gameCv.height, W, H, proj.output.fit, proj.output.cropFocusX, proj.output.cropFocusY);
            var bg = document.getElementById('backgroundCanvas');
            /* #276 A7-LIFE-05: a refused background is skipped while it is that canvas at that size (a canvas sized again or
             * a new one starts clean): one refusal left out every later clean background. The warning stays once. */
            if (bg instanceof HTMLCanvasElement && bg.width > 0 && bg.height > 0 && !(bg === taintedBg && taintedBgSize === bg.width + 'x' + bg.height)) {
                if (!probeCanvasClean(bg)) {
                    bgRefused(bg);
                } else {
                    try {
                        var bgVp = computeOutputViewport(bg.width, bg.height, W, H, proj.output.fit, proj.output.cropFocusX, proj.output.cropFocusY);
                        ctx.drawImage(bg, bgVp.sx, bgVp.sy, bgVp.sw, bgVp.sh, bgVp.dx, bgVp.dy, bgVp.dw, bgVp.dh);
                    } catch (eTaint) {
                        bgRefused(bg);
                    }
                }
            }
            try {
                ctx.drawImage(gameCv, vp.sx, vp.sy, vp.sw, vp.sh, vp.dx, vp.dy, vp.dw, vp.dh);
            } catch (eGame) { }
            var ov = document.getElementById('lm-rs-overlay');
            if (ov instanceof HTMLCanvasElement && ov.width > 0 && ov.height > 0) {
                var oVp = computeOutputViewport(ov.width, ov.height, W, H, proj.output.fit, proj.output.cropFocusX, proj.output.cropFocusY);
                try { ctx.drawImage(ov, oVp.sx, oVp.sy, oVp.sw, oVp.sh, oVp.dx, oVp.dy, oVp.dw, oVp.dh); } catch (eOv) { }
            }
        }
        ctx.filter = 'none';

        /* Letterbox cinematic bars */
        if (proj.output.letterbox > 1.2) {
            var targetH = Math.round(W / proj.output.letterbox);
            if (targetH < H) {
                var bar = Math.round((H - targetH) * 0.5);
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, W, bar);
                ctx.fillRect(0, H - bar, W, bar);
            }
        }

        /* Active plain-text Title / Team Intro / Subtitle overlays */
        for (var i = 0; i < proj.overlays.length; i++) {
            var item = proj.overlays[i];
            if (srcMs < item.startMs || srcMs > item.endMs) continue;
            var alpha = 1;
            if (item.fadeMs > 0) {
                if (srcMs - item.startMs < item.fadeMs) alpha = Math.min(alpha, (srcMs - item.startMs) / item.fadeMs);
                if (item.endMs - srcMs < item.fadeMs) alpha = Math.min(alpha, (item.endMs - srcMs) / item.fadeMs);
            }
            alpha = clamp(alpha, 0, 1);
            ctx.globalAlpha = alpha;
            var fontScale = Math.min(W, H) / 1080;
            if (item.kind === 'title') {
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillRect(0, Math.round(H * 0.36), W, Math.round(H * 0.28));
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = 'bold ' + Math.round(58 * fontScale) + 'px sans-serif';
                ctx.fillText(item.text, W * 0.5, H * 0.47, W * 0.86);
                if (item.subtext) {
                    ctx.font = Math.round(28 * fontScale) + 'px sans-serif';
                    ctx.fillStyle = '#01d9cc';
                    ctx.fillText(item.subtext, W * 0.5, H * 0.56, W * 0.82);
                }
            } else if (item.kind === 'intro') {
                var bw = Math.round(W * 0.62), bh = Math.round(86 * fontScale);
                ctx.fillStyle = 'rgba(10,14,22,0.82)';
                ctx.fillRect(Math.round(W * 0.05), Math.round(H * 0.12), bw, bh);
                ctx.fillStyle = '#01d9cc';
                ctx.fillRect(Math.round(W * 0.05), Math.round(H * 0.12), Math.max(4, Math.round(6 * fontScale)), bh);
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold ' + Math.round(30 * fontScale) + 'px sans-serif';
                ctx.fillText(item.text, Math.round(W * 0.05 + 20 * fontScale), Math.round(H * 0.12 + bh * 0.4), bw - 36);
                if (item.subtext) {
                    ctx.fillStyle = '#b9c6d8';
                    ctx.font = Math.round(20 * fontScale) + 'px sans-serif';
                    ctx.fillText(item.subtext, Math.round(W * 0.05 + 20 * fontScale), Math.round(H * 0.12 + bh * 0.74), bw - 36);
                }
            } else {
                ctx.fillStyle = 'rgba(0,0,0,0.68)';
                ctx.fillRect(Math.round(W * 0.12), Math.round(H * 0.84), Math.round(W * 0.76), Math.round(56 * fontScale));
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = Math.round(26 * fontScale) + 'px sans-serif';
                ctx.fillText(item.text, W * 0.5, Math.round(H * 0.84 + 28 * fontScale), W * 0.72);
            }
            ctx.globalAlpha = 1;
        }

        /* Clip edge fade-in / fade-out */
        var clipSpan = proj.outMs - proj.inMs;
        if (clipSpan > 1200) {
            var fadeEdge = 450;
            var dark = 0;
            if (srcMs - proj.inMs < fadeEdge && srcMs >= proj.inMs) dark = 1 - (srcMs - proj.inMs) / fadeEdge;
            else if (proj.outMs - srcMs < fadeEdge && srcMs <= proj.outMs) dark = 1 - (proj.outMs - srcMs) / fadeEdge;
            if (dark > 0.01) {
                ctx.fillStyle = 'rgba(0,0,0,' + clamp(dark, 0, 1).toFixed(3) + ')';
                ctx.fillRect(0, 0, W, H);
            }
        }

        if (includeSafeGuide && proj.output.safeArea) {
            ctx.strokeStyle = 'rgba(1,217,204,0.45)';
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(Math.round(W * 0.05), Math.round(H * 0.05), Math.round(W * 0.9), Math.round(H * 0.9));
            ctx.setLineDash([]);
        }
        ctx.restore();
    }

    function computeCameraStateForTime(proj: RsCineProject, srcMs: number): { x: number; y: number; zoom: number; active: boolean; cut: boolean; clamped: boolean } {
        var lg = window.legendmod;
        if (!proj.cameraTrack.length) return { x: 0, y: 0, zoom: 1, active: false, cut: false, clamped: false };
        /* the fallback: the recorded camera (lmCoords.recordedCamera); the bounds: the map border (lmCoords.mapBounds) */
        lmCoords.recordedCamera(recCam);
        var fb = { x: recCam.x as number, y: recCam.y as number, zoom: recCam.zoom };
        var bnd = lg && lmCoords.mapBounds(lg, mapB) ? { minX: mapB.minX as number, maxX: mapB.maxX as number, minY: mapB.minY as number, maxY: mapB.maxY as number } : null;
        var resolveCell = function (cellId: number, followNick?: string): { x: number; y: number } | null {
            var cells = lg && lg.indexedCells;
            if (!cells) return null;
            var c = cells[cellId as unknown as CellId];
            if (!c || (c as { removed?: boolean }).removed || c.isFood || c.isEjected || c.isVirus) return null;
            if (followNick) {
                var cNick = sanitizeText((c as { targetNick?: string }).targetNick || c.name, 40);
                if (cNick !== followNick) return null;
            } else if (!c.isPlayerCell && !c.isPlayerCellMulti) {
                return null;
            }
            return Number.isFinite(c.x) && Number.isFinite(c.y) ? { x: c.x, y: c.y } : null;
        };
        return evaluateCameraAt(proj.cameraTrack, srcMs, fb, bnd, resolveCell);
    }

    function hasOutOfBoundsCamKey(proj: RsCineProject): boolean {
        var lg = window.legendmod, b = mapB;
        if (!lg || !lmCoords.mapBounds(lg, b)) return false;
        for (var i = 0; i < proj.cameraTrack.length; i++) {
            var k = proj.cameraTrack[i];
            if (k.followCellId || k.followCam) continue;
            if (k.x < b.minX || k.x > b.maxX || k.y < b.minY || k.y > b.maxY) return true;
        }
        return false;
    }

    /* C35: Actual recorded server viewport coverage bounds (not just full map borders). */
    function recordedAreaBounds(): { minX: number; maxX: number; minY: number; maxY: number } | null {
        var lg = window.legendmod;
        if (!lg) return null;
        if (Number.isFinite(lg.srvViewMinX) && Number.isFinite(lg.srvViewMaxX) && lg.srvViewMaxX > lg.srvViewMinX &&
            Number.isFinite(lg.srvViewMinY) && Number.isFinite(lg.srvViewMaxY) && lg.srvViewMaxY > lg.srvViewMinY) {
            return { minX: lg.srvViewMinX, maxX: lg.srvViewMaxX, minY: lg.srvViewMinY, maxY: lg.srvViewMaxY };
        }
        return null;
    }

    function isCameraOutsideRecordedArea(proj: RsCineProject, camEval: { x: number; y: number; zoom: number; active: boolean; clamped: boolean }): boolean {
        if (camEval.clamped || hasOutOfBoundsCamKey(proj)) return true;
        var vb = recordedAreaBounds();
        if (!vb) return false;
        for (var i = 0; i < proj.cameraTrack.length; i++) {
            var k = proj.cameraTrack[i];
            if (k.followCellId || k.followCam) continue;
            if (k.x < vb.minX || k.x > vb.maxX || k.y < vb.minY || k.y > vb.maxY) return true;
        }
        if (!camEval.active) return false;
        if (camEval.x < vb.minX || camEval.x > vb.maxX || camEval.y < vb.minY || camEval.y > vb.maxY) return true;
        var dr = window.drawRender;
        var gv = activeGameCanvas();
        var refScale = dr && dr._lmRecScale && dr._lmRecScale > 0 ? dr._lmRecScale : 0;
        if (gv && gv.width > 0 && gv.height > 0 && refScale > 0 && camEval.zoom < refScale * 0.85) {
            var hw = gv.width / (2 * camEval.zoom);
            var hh = gv.height / (2 * camEval.zoom);
            if (camEval.x - hw < vb.minX - 64 || camEval.x + hw > vb.maxX + 64 ||
                camEval.y - hh < vb.minY - 64 || camEval.y + hh > vb.maxY + 64) {
                return true;
            }
        }
        return false;
    }

    function applyCameraOverrideForTime(proj: RsCineProject, srcMs: number): void {
        if (!proj.cameraTrack.length) { window._lmReplayCineCam = null; return; }
        var cam = computeCameraStateForTime(proj, srcMs);
        window._lmReplayCineCam = cam.active ? { x: cam.x, y: cam.y, zoom: cam.zoom } : null;
    }

    function stopPreview(restoreTransport?: boolean): void {
        var wasPreview = stateMode === 'preview' || !!previewRaf;
        if (previewRaf) { cancelAnimationFrame(previewRaf); previewRaf = 0; }
        if (wasPreview) restoreRuntimeState(false, restoreTransport === false);
        if (stateMode === 'preview') stateMode = core.REC ? 'editing' : 'inactive';
    }

    function closeExportAudio(ctx: AudioContext | null): void {
        if (!ctx) return;
        try {
            void Promise.resolve(ctx.close()).catch(function () { });
        } catch (e) { }
    }

    function cancelExport(reason?: string, skipTransportRestore?: boolean): void {
        var exp = activeExport;
        activeExport = null;
        exportGen++;
        if (exp) {
            exp.cancelled = true;
            if (exp.raf) cancelAnimationFrame(exp.raf);
            if (exp.timeoutTimer) clearTimeout(exp.timeoutTimer);
            if (exp.unwatchVis) { try { exp.unwatchVis(); } catch (eV) { } }
            try { exp.rec.ondataavailable = null; exp.rec.onstop = null; exp.rec.onerror = null; } catch (e) { }
            try { if (exp.rec.state !== 'inactive') exp.rec.stop(); } catch (eS) { }
            exp.stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (eT) { } });
            if (exp.audioSrc) { try { exp.audioSrc.stop(); exp.audioSrc.disconnect(); } catch (eA) { } }
            if (exp.audioCtx) closeExportAudio(exp.audioCtx);
            restoreRuntimeState(true, !!skipTransportRestore);
        } else {
            restoreRuntimeState(false, true);
        }
        if (stateMode === 'exporting' || stateMode === 'stopping') stateMode = core.REC && canEnterCinematic().ok ? 'editing' : 'inactive';
        progressPct = 0;
        if (reason) statusText = reason;
        paint();
    }

    /* C33: Enumerate all supported MediaRecorder MIME candidates and try constructing in order until one succeeds. */
    function pickCineMimes(hasAudio: boolean): string[] {
        if (typeof MediaRecorder !== 'function') return [];
        var mimes = hasAudio
            ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
            : ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        if (typeof MediaRecorder.isTypeSupported !== 'function') return ['video/webm', ''];
        var out: string[] = [];
        for (var i = 0; i < mimes.length; i++) {
            try { if (MediaRecorder.isTypeSupported(mimes[i])) out.push(mimes[i]); } catch (e) { }
        }
        if (out.length) out.push('');
        return out;
    }

    function openCineRecorder(stream: MediaStream, hasAudio: boolean, startFrom?: number): { rec: MediaRecorder; mime: string; nextIdx: number } | null {
        var candidates = pickCineMimes(hasAudio);
        for (var i = Math.max(0, startFrom || 0); i < candidates.length; i++) {
            var cand = candidates[i];
            try {
                var rec = cand ? new MediaRecorder(stream, { mimeType: cand }) : new MediaRecorder(stream);
                var actualMime = (rec as { mimeType?: string }).mimeType || cand || 'video/webm';
                return { rec: rec, mime: actualMime, nextIdx: i + 1 };
            } catch (eCtor) { }
        }
        return null;
    }

    function startPreview(): void {
        var guard = canEnterCinematic();
        if (!guard.ok) { toast('warning', T('cineBlockedLive')); return; }
        if (activeExport || (rsRef.isRecorderBusy && rsRef.isRecorderBusy())) { toast('warning', T('recNoSup')); return; }
        var proj = ensureProject();
        if (!proj || !core.REC) return;
        stopPreview(true);
        captureRuntimeBackup();
        stateMode = 'preview';
        applyPrivacyMasks(true, proj.output);
        core.P.dir = 1;
        if (core.P.inMs !== proj.inMs || core.P.outMs !== proj.outMs) {
            core.P.inMs = proj.inMs;
            core.P.outMs = proj.outMs;
        }
        core.seekTime(proj.inMs, true);
        var gen = sessionGen;
        var loop = function () {
            if (stateMode !== 'preview' || gen !== sessionGen || !canEnterCinematic().ok) {
                stopPreview(canEnterCinematic().ok);
                paint();
                return;
            }
            if (core.P.seekFailed) {
                stopPreview(true);
                toast('warning', T('cineExportFailed'));
                paint();
                return;
            }
            var cur = core.tAt(core.shownPos());
            var spd = evaluateSpeedAt(proj!.speedTrack, cur);
            if (Math.abs(core.P.speed - spd) > 0.02) core.setSpeed(spd, true);
            applyCameraOverrideForTime(proj!, cur);
            if (previewCv) renderCompositeFrame(previewCv, proj!, cur, true);
            var previewPending = !!(core.P.pending || core.P.ff || (typeof core.hasPendingProto === 'function' && core.hasPendingProto()));
            if (!previewPending && (cur >= proj!.outMs || !core.P.playing)) {
                stopPreview(true);
                paint();
                return;
            }
            previewRaf = requestAnimationFrame(loop);
        };
        previewRaf = requestAnimationFrame(loop);
        paint();
    }

    function startExport(): void {
        var guard = canEnterCinematic();
        if (!guard.ok) { toast('warning', T('cineBlockedLive')); return; }
        if (activeExport || (rsRef.isRecorderBusy && rsRef.isRecorderBusy())) { toast('warning', T('recNoSup')); return; }
        var proj0 = ensureProject();
        if (!proj0 || !core.REC) return;
        var rawOutMs = computeOutputDurationMs(proj0.speedTrack, proj0.inMs, proj0.outMs);
        if (rawOutMs > MAX_EXPORT_MS) {
            toast('warning', T('cineOverDur'));
            return;
        }
        var srcCheck = activeGameCanvas();
        if (srcCheck && !probeCanvasClean(srcCheck)) {
            toast('warning', T('cineTaintedExport'));
            return;
        }
        if (typeof MediaRecorder !== 'function') { toast('warning', T('recNoSup')); return; }
        var wantsAudioPre = !!(proj0.audio.enabled && !proj0.audio.mute && activeMusicBuffer(proj0));
        var mimeCandidates = pickCineMimes(wantsAudioPre);
        if (!mimeCandidates.length) { toast('warning', T('recNoSup')); return; }

        /* Snapshot immutable copy for duration of capture so edits cannot mutate job mid-flight. */
        var proj = JSON.parse(JSON.stringify(proj0)) as RsCineProject;
        stopPreview(true);
        taintedWarned = false;
        taintedBg = null;
        check60FpsCapability(proj.output.fps, true);
        var preset = PRESETS[proj.output.preset] || PRESETS['1080p'];
        var expCv = document.createElement('canvas') as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
        expCv.width = preset.w;
        expCv.height = preset.h;
        if (typeof expCv.captureStream !== 'function') { toast('warning', T('recNoSup')); return; }

        var stream: MediaStream;
        try { stream = expCv.captureStream(proj.output.fps); } catch (e) { toast('warning', T('recNoSup')); return; }

        var matchedAudioBuf = activeMusicBuffer(proj);
        var expAudioCtx: AudioContext | null = null;
        var expAudioSrc: AudioBufferSourceNode | null = null;
        var expGainNode: GainNode | null = null;
        if (proj.audio.enabled && !proj.audio.mute && proj.audio.fileName && !matchedAudioBuf) {
            toast('warning', T('cineMusicMissingInfo'));
        }
        if (proj.audio.enabled && !proj.audio.mute && matchedAudioBuf) {
            /* C34: surface soundtrack setup failures instead of silently exporting mute video */
            var audioSetupOk = false;
            try {
                var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (Ctx) {
                    expAudioCtx = new Ctx();
                    var dest = expAudioCtx.createMediaStreamDestination();
                    expGainNode = expAudioCtx.createGain();
                    expAudioSrc = expAudioCtx.createBufferSource();
                    expAudioSrc.buffer = matchedAudioBuf;
                    expAudioSrc.connect(expGainNode);
                    expGainNode.connect(dest);
                    var aTracks = dest.stream.getAudioTracks();
                    for (var ti = 0; ti < aTracks.length; ti++) stream.addTrack(aTracks[ti]);
                    audioSetupOk = aTracks.length > 0;
                }
            } catch (eAu) {
                if (expAudioCtx) { closeExportAudio(expAudioCtx); expAudioCtx = null; }
                expAudioSrc = null;
                expGainNode = null;
            }
            if (!audioSetupOk) {
                if (expAudioCtx) { closeExportAudio(expAudioCtx); expAudioCtx = null; }
                expAudioSrc = null;
                expGainNode = null;
                toast('warning', T('cineMusicMissingInfo'));
                statusText = T('cineMusicMissingInfo');
            }
        }

        var hasAudioTracks = !!(expAudioSrc && expAudioCtx);
        var openedRec = openCineRecorder(stream, hasAudioTracks, 0);
        if (!openedRec) {
            stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (e2) { } });
            if (expAudioCtx) closeExportAudio(expAudioCtx);
            toast('warning', T('recNoSup'));
            return;
        }
        var rec = openedRec.rec;
        var mime = openedRec.mime;
        var nextCandIdx = openedRec.nextIdx;

        /* Capture runtime backup only after captureStream + MediaRecorder construction succeed (prevents stale backup on early failures). */
        captureRuntimeBackup();
        var dsExp = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
        if (proj.output.fps === 60 && dsExp && dsExp.fpsLimit > 0 && dsExp.fpsLimit < 60 && typeof lmSettingsOverride === 'function') {
            lmSettingsOverride(CINE_OVERRIDE_OWNER, { fpsLimit: 0 });
        }
        var myGen = ++exportGen;
        var mySess = sessionGen;
        var outTotalMs = Math.max(500, Math.round(rawOutMs));
        var chunks: BlobPart[] = [];
        var totalBytes = 0;
        var drawnFrames = 0;
        var lastPv = 0;
        stateMode = 'exporting';
        progressPct = 0;
        statusText = T('cineExporting');
        applyPrivacyMasks(true, proj.output);

        var onVisAbort = function () {
            if (document.hidden && activeExport === job && !job.cancelled) {
                toast('warning', T('cineTabHidden'));
                cancelExport(T('cineTabHidden'));
            }
        };
        var onPageHideAbort = function () {
            if (activeExport === job && !job.cancelled) cancelExport(T('cineCancelled'), true);
        };
        document.addEventListener('visibilitychange', onVisAbort);
        window.addEventListener('pagehide', onPageHideAbort);

        var job = activeExport = {
            gen: myGen, rec: rec, stream: stream, canvas: expCv, raf: 0,
            audioCtx: expAudioCtx, audioSrc: expAudioSrc, timeoutTimer: 0, hiddenSince: 0, cancelled: false, completedCleanly: false as boolean, mime: mime,
            unwatchVis: function () {
                document.removeEventListener('visibilitychange', onVisAbort);
                window.removeEventListener('pagehide', onPageHideAbort);
            }
        };

        /* the recorder's callbacks act on their own job only (job.gen is always myGen): a late event of
         * a finished export never cancels a newer one (#145: exact job identity) */
        var onRecData = function (ev: BlobEvent) {
            if (job.cancelled || activeExport !== job || !ev.data || !(ev.data.size > 0)) return;
            totalBytes += ev.data.size;
            if (totalBytes > MAX_EXPORT_BYTES) {
                toast('warning', T('cineSizeLimit'));
                cancelExport(T('cineSizeLimit'));
                return;
            }
            chunks.push(ev.data);
        };
        var onRecErr = function () {
            if (job.cancelled || activeExport !== job) return;
            cancelExport(T('cineExportFailed'));
            toast('warning', T('recNoSup'));
        };
        var onRecStop = function () {
            if (job.cancelled || activeExport !== job || job.gen !== myGen || mySess !== sessionGen) return;
            if (job.timeoutTimer) { clearTimeout(job.timeoutTimer); job.timeoutTimer = 0; }
            if (job.raf) { cancelAnimationFrame(job.raf); job.raf = 0; }
            if (job.unwatchVis) { try { job.unwatchVis(); } catch (eU) { } }
            stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (er) { } });
            if (job.audioSrc) { try { job.audioSrc.stop(); job.audioSrc.disconnect(); } catch (eAS) { } }
            if (job.audioCtx) closeExportAudio(job.audioCtx);
            activeExport = null;
            if (document.hidden || !canEnterCinematic().ok || !job.completedCleanly) {
                var abortedEarly = !job.completedCleanly && !document.hidden && canEnterCinematic().ok;
                restoreRuntimeState(true, !canEnterCinematic().ok);
                stateMode = canEnterCinematic().ok ? 'editing' : 'inactive';
                progressPct = 0;
                statusText = abortedEarly
                    ? T('cineTimeoutAbort')
                    : T('cineCancelled');
                if (abortedEarly) toast('warning', statusText);
                paint();
                return;
            }
            restoreRuntimeState(true, false);
            stateMode = 'editing';
            var actualMime = (typeof rec.mimeType === 'string' && rec.mimeType) ? rec.mimeType : mime;
            var ext = actualMime.indexOf('mp4') !== -1 ? 'mp4' : 'webm';
            var url = '';
            var a: HTMLAnchorElement | null = null;
            var handoffOk = false;
            if (chunks.length) {
                try {
                    var blob = new Blob(chunks, { type: actualMime });
                    if (blob.size > 0) {
                        url = URL.createObjectURL(blob);
                        a = document.createElement('a');
                        a.download = 'LegendMod-cinematic-' + Date.now() + '.' + ext; // i18n-ok: filename
                        a.href = url;
                        a.style.display = 'none';
                        document.body.appendChild(a);
                        a.click();
                        handoffOk = true;
                    }
                } catch (eExp) {
                    handoffOk = false;
                } finally {
                    if (a) { try { if (typeof a.remove === 'function') a.remove(); } catch (eRm) { } }
                    if (url) {
                        if (handoffOk) setTimeout(function () { try { URL.revokeObjectURL(url); } catch (eRv) { } }, 10000);
                        else { try { URL.revokeObjectURL(url); } catch (eRv2) { } }
                    }
                }
            }
            if (!handoffOk) {
                progressPct = 0;
                statusText = T('cineExportFailed');
                paint();
                toast('warning', T('cineExportFailed'));
                return;
            }
            progressPct = 100;
            var compFps = outTotalMs >= 500 ? Math.round((drawnFrames * 1000) / outTotalMs) : proj.output.fps;
            statusText = proj.output.fps === 60 && compFps < 45
                ? T('cineDone') + T('cineCompositorFps', [compFps])
                : T('cineDone');
            paint();
            toast('success', T('recSaved'));
        };
        var bindRecorder = function (r: MediaRecorder) {
            r.ondataavailable = onRecData;
            r.onerror = onRecErr;
            r.onstop = onRecStop;
        };
        bindRecorder(rec);

        core.P.dir = 1;
        core.P.inMs = proj.inMs;
        core.P.outMs = proj.outMs;
        core.seekTime(proj.inMs, true);
        var waitSeekStart = performance.now();
        var beginCapture = function () {
            if (job.cancelled || activeExport !== job || mySess !== sessionGen) return;
            if (!canEnterCinematic().ok || document.hidden) { cancelExport(); return; }
            if (core.P.seekFailed) {
                cancelExport(T('cineExportFailed'));
                toast('warning', T('recNoSup'));
                return;
            }
            if (core.P.ff || (typeof core.hasPendingProto === 'function' && core.hasPendingProto())) {
                if (performance.now() - waitSeekStart < 6000) {
                    job.raf = requestAnimationFrame(beginCapture);
                    return;
                }
                cancelExport(T('cineExportFailed'));
                toast('warning', T('recNoSup'));
                return;
            }
            /* Paint initial source frame so captureStream has an initialized video frame before MediaRecorder starts */
            applyCameraOverrideForTime(proj, proj.inMs);
            renderCompositeFrame(expCv, proj, proj.inMs, false);
            var startedRec = false;
            while (!startedRec) {
                try { rec.start(250); startedRec = true; } catch (eSt) {
                    try { rec.ondataavailable = null; rec.onstop = null; rec.onerror = null; } catch (eClr) { }
                    var fallbackRec = openCineRecorder(stream, hasAudioTracks, nextCandIdx);
                    if (!fallbackRec) break;
                    rec = fallbackRec.rec;
                    mime = fallbackRec.mime;
                    nextCandIdx = fallbackRec.nextIdx;
                    job.rec = rec;
                    job.mime = mime;
                    bindRecorder(rec);
                }
            }
            if (!startedRec) { cancelExport(); toast('warning', T('recNoSup')); return; }
            if (expAudioSrc && expAudioCtx && expGainNode) {
                /* C34: surface async resume() rejection or BufferSource.start() failure rather than silently exporting mute video */
                var warnAudioPlay = function () {
                    if (activeExport === job && !job.cancelled) {
                        toast('warning', T('cineMusicMissingInfo'));
                        statusText = T('cineMusicMissingInfo');
                        paint();
                    }
                };
                try {
                    var resP = expAudioCtx.resume();
                    if (resP && typeof resP.catch === 'function') resP.catch(warnAudioPlay);
                    var aNow = expAudioCtx.currentTime;
                    var outDurS = outTotalMs / 1000;
                    var tGain = clamp(proj.audio.gain, 0, 1.5);
                    expGainNode.gain.setValueAtTime(0.0001, aNow);
                    if (proj.audio.fadeInMs > 0) expGainNode.gain.linearRampToValueAtTime(tGain, aNow + Math.min(outDurS * 0.4, proj.audio.fadeInMs / 1000));
                    else expGainNode.gain.setValueAtTime(tGain, aNow);
                    if (proj.audio.fadeOutMs > 0 && outDurS > 0.2) {
                        expGainNode.gain.setValueAtTime(tGain, aNow + Math.max(0, outDurS - proj.audio.fadeOutMs / 1000));
                        expGainNode.gain.linearRampToValueAtTime(0.0001, aNow + outDurS);
                    }
                    expAudioSrc.start(aNow, Math.max(0, proj.audio.trimMs / 1000), outDurS);
                } catch (ePlay) {
                    warnAudioPlay();
                }
            }
            /* Coordinated wall clock across compositor, MediaRecorder stream, and AudioBufferSourceNode:
             * never freeze tStart independently while MediaRecorder/audio keep running. */
            var tStart = performance.now();
            var ffSince = 0;
            job.timeoutTimer = window.setTimeout(function () {
                if (activeExport === job && !job.cancelled) {
                    if (document.hidden) { cancelExport(T('cineTabHidden')); return; }
                    if (!job.completedCleanly) {
                        var msg = T('cineTimeoutAbort');
                        toast('warning', msg);
                        cancelExport(msg);
                        return;
                    }
                    try { if (job.rec.state !== 'inactive') job.rec.stop(); } catch (e) { cancelExport(); }
                }
            }, outTotalMs + 900);
            var tickFrame = function () {
                if (job.cancelled || activeExport !== job || mySess !== sessionGen) return;
                if (!canEnterCinematic().ok) {
                    cancelExport(undefined, !canEnterCinematic().ok);
                    return;
                }
                if (document.hidden) {
                    toast('warning', T('cineTabHidden'));
                    cancelExport(T('cineTabHidden'));
                    return;
                }
                var nowPerf = performance.now();
                if (core.P.ff) {
                    if (!ffSince) ffSince = nowPerf;
                    if (nowPerf - ffSince > 600) {
                        toast('warning', T('cineDesyncAbort'));
                        cancelExport(T('cineDesyncAbort'));
                        return;
                    }
                    job.raf = requestAnimationFrame(tickFrame);
                    return;
                }
                ffSince = 0;
                var elapsedOut = nowPerf - tStart;
                var srcMs = outputToSourceMs(proj.speedTrack, proj.inMs, proj.outMs, Math.min(elapsedOut, outTotalMs));
                var actualCur = core.tAt(core.shownPos());
                var driftMs = srcMs - actualCur;
                if (Math.abs(driftMs) > 1600 && elapsedOut < outTotalMs - 250) {
                    toast('warning', T('cineDesyncAbort'));
                    cancelExport(T('cineDesyncAbort'));
                    return;
                }
                var baseSpd = evaluateSpeedAt(proj.speedTrack, srcMs);
                var trimFactor = Math.abs(driftMs) > 120 ? clamp(1 + driftMs / 600, 0.7, 1.45) : 1;
                var spd = clamp(baseSpd * trimFactor, 0.25, 4);
                if (Math.abs(core.P.speed - spd) > 0.02) core.setSpeed(spd, true);
                applyCameraOverrideForTime(proj, srcMs);
                renderCompositeFrame(expCv, proj, srcMs, false);
                drawnFrames++;
                if (previewCv && nowPerf - lastPv >= PREVIEW_THROTTLE_MS) {
                    lastPv = nowPerf;
                    var pCtx = previewCv.getContext('2d');
                    if (pCtx && previewCv.width > 0 && previewCv.height > 0) {
                        try { pCtx.drawImage(expCv, 0, 0, previewCv.width, previewCv.height); } catch (eCp) { }
                    }
                }
                progressPct = Math.min(99, Math.round((elapsedOut / outTotalMs) * 100));
                if (elapsedOut >= outTotalMs) {
                    job.completedCleanly = drawnFrames > 0;
                    stateMode = 'stopping';
                    try { if (job.rec.state !== 'inactive') job.rec.stop(); } catch (eE) { cancelExport(); }
                    return;
                }
                job.raf = requestAnimationFrame(tickFrame);
            };
            job.raf = requestAnimationFrame(tickFrame);
            paint();
        };
        job.raf = requestAnimationFrame(beginCapture);
        paint();
    }

    function mkBtn(label: string, title: string, fn: () => void): HTMLButtonElement {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'lm-rs-b';
        b.textContent = label;
        if (title) b.title = title;
        b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); });
        return b;
    }

    function buildUi(host: HTMLElement): CineUiRefs {
        host.textContent = '';

        var emptyEl = document.createElement('div');
        emptyEl.className = 'lm-rs-dim';
        emptyEl.style.padding = '12px';
        emptyEl.textContent = T('noRecYet');
        host.appendChild(emptyEl);

        var wrapEl = document.createElement('div');
        wrapEl.tabIndex = -1;
        wrapEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:4px 0;outline:none;';

        var warnEl = document.createElement('div');
        warnEl.style.cssText = 'padding:6px 8px;border-left:3px solid #f0ad4e;background:rgba(240,173,78,0.12);font-size:11px;';
        warnEl.textContent = T('cineBlockedLive');
        wrapEl.appendChild(warnEl);

        var editArea = document.createElement('div');
        editArea.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
        wrapEl.appendChild(editArea);

        var covWarnEl = document.createElement('div');
        covWarnEl.style.cssText = 'display:none;padding:3px 8px;border-left:3px solid #f0ad4e;background:rgba(240,173,78,0.1);font-size:11px;';
        covWarnEl.textContent = T('cineOutOfBounds');
        editArea.appendChild(covWarnEl);

        /* Top bar: Preset, FPS, Fit, Grade, Letterbox */
        var row1 = document.createElement('div');
        row1.className = 'lm-rs-row lm-rs-scroll';
        var selPreset = document.createElement('select');
        (Object.keys(PRESETS) as RsCinePreset[]).forEach(function (k) {
            var o = document.createElement('option'); o.value = k; o.textContent = T(PRESETS[k].label);
            selPreset.appendChild(o);
        });
        selPreset.addEventListener('change', function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.preset = selPreset.value as RsCinePreset; saveProject(); paint();
        });
        row1.appendChild(selPreset);

        var selFps = document.createElement('select');
        [30, 60].forEach(function (f) { var o = document.createElement('option'); o.value = String(f); o.textContent = f + ' fps'; selFps.appendChild(o); });
        selFps.addEventListener('change', function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            pushUndo();
            p.output.fps = +selFps.value === 60 ? 60 : 30;
            check60FpsCapability(p.output.fps, true);
            saveProject(); paint();
        });
        row1.appendChild(selFps);

        var selFit = document.createElement('select');
        [['contain', 'cineFitContain'], ['crop', 'cineFitCrop']].forEach(function (pair) { var o = document.createElement('option'); o.value = pair[0]; o.textContent = T(pair[1]); selFit.appendChild(o); });
        selFit.addEventListener('change', function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.fit = selFit.value === 'crop' ? 'crop' : 'contain'; saveProject(); paint();
        });
        row1.appendChild(selFit);

        var selGrade = document.createElement('select');
        GRADES.forEach(function (g) { var o = document.createElement('option'); o.value = g; o.textContent = T('cineLook', [T(GRADE_KEYS[g])]); selGrade.appendChild(o); });
        selGrade.addEventListener('change', function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.grade = selGrade.value as RsCineGrade; saveProject(); paint();
        });
        row1.appendChild(selGrade);

        var btnLetterbox = mkBtn(T('cineLetterboxFull'), T('cineLetterboxTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            pushUndo();
            p.output.letterbox = p.output.letterbox > 0 ? 0 : 2.39;
            saveProject(); paint();
        });
        row1.appendChild(btnLetterbox);
        editArea.appendChild(row1);

        /* Privacy + Audio toggles */
        var rowPriv = document.createElement('div');
        rowPriv.className = 'lm-rs-row lm-rs-scroll';
        var mkFlag = function (lbl: string, setFn: (p: RsCineProject, b: boolean) => void): HTMLInputElement {
            var lb = document.createElement('label');
            var cb = document.createElement('input'); cb.type = 'checkbox';
            cb.addEventListener('change', function () {
                if (!canEnterCinematic().ok || activeExport) return;
                var p = ensureProject(); if (!p) return;
                pushUndo(); setFn(p, cb.checked); saveProject(); syncPrivacyMasks(); paint();
            });
            lb.appendChild(cb); lb.appendChild(document.createTextNode(lbl));
            rowPriv.appendChild(lb);
            return cb;
        };
        var cbHideHud = mkFlag(T('cineHideHud'), function (p, b) { p.output.hideHud = b; });
        var cbHideChat = mkFlag(T('cineHideChat'), function (p, b) { p.output.hideChat = b; });
        var cbHideNames = mkFlag(T('cineHideNames'), function (p, b) { p.output.hideNames = b; });
        var cbSafeArea = mkFlag(T('cineSafeGuide'), function (p, b) { p.output.safeArea = b; });

        var audInp = document.createElement('input'); audInp.type = 'file'; audInp.accept = 'audio/*'; audInp.style.display = 'none';
        audInp.addEventListener('change', function () {
            var f = audInp.files && audInp.files[0]; audInp.value = '';
            if (!f || !canEnterCinematic().ok || activeExport) return;
            if (f.size > MAX_AUDIO_BYTES) { toast('warning', T('cineAudioTooBig')); return; }
            var p = ensureProject(); if (!p) return;
            var pickedName = f.name;
            var reqGen = ++audioImportGen, reqProj = p, reqRecObj = core.REC, reqRec = p.recId, reqSess = sessionGen, reqExpGen = exportGen;
            var current = function () {
                return !activeExport && exportGen === reqExpGen && canEnterCinematic().ok &&
                    audioImportGen === reqGen && sessionGen === reqSess &&
                    curProj === reqProj && !!curProj && curProj.recId === reqRec && core.REC === reqRecObj;
            };
            Promise.resolve().then(function () { return f!.arrayBuffer(); }).then(function (buf) {
                if (!current()) return;
                var bytesCopy: Uint8Array;
                try { bytesCopy = new Uint8Array(buf.slice(0)); } catch (eBuf) {
                    if (current()) toast('warning', T('cineAudioReadFailed'));
                    return;
                }
                var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (!Ctx) {
                    toast('warning', T('cineAudioDecodeFailed'));
                    return;
                }
                var tmp: AudioContext;
                try { tmp = new Ctx(); } catch (eCtx) {
                    toast('warning', T('cineAudioDecodeFailed'));
                    return;
                }
                var failed = false;
                return Promise.all([
                    Promise.resolve().then(function () {
                        return computeAudioContentSig(bytesCopy, function () { return !failed && current(); });
                    }),
                    Promise.resolve().then(function () { return tmp.decodeAudioData(buf); })
                ]).then(function (pair) {
                    if (!current()) return;
                    var sigs = pair[0], decoded = pair[1];
                    var decodedCh = Math.max(1, decoded.numberOfChannels | 0);
                    var decodedBytes = decoded.length * decodedCh * 4;
                    if (decodedCh > MAX_AUDIO_CHANNELS) { toast('warning', T('cineAudioChannels')); return; }
                    if (decoded.duration > MAX_AUDIO_SECS || !Number.isFinite(decodedBytes) || decodedBytes > MAX_AUDIO_DECODED_BYTES) {
                        toast('warning', T('cineAudioLimit'));
                        return;
                    }
                    pushUndo();
                    localAudioBuf = decoded;
                    var cleanAudioName = sanitizeText(pickedName, 80);
                    localAudioMeta = { fileName: cleanAudioName, sig: sigs.sig, legacySig: sigs.legacySig };
                    curProj!.audio.enabled = true;
                    curProj!.audio.fileName = cleanAudioName;
                    curProj!.audio.assetSig = sigs.sig;
                    saveProject(); paint();
                }).catch(function () {
                    failed = true;
                    if (current()) toast('warning', T('cineAudioDecodeFailed'));
                }).finally(function () {
                    failed = true;
                    try { return Promise.resolve(tmp.close()).catch(function () { }); }
                    catch (eCl) { return undefined; }
                });
            }, function () {
                if (current()) toast('warning', T('cineAudioReadFailed'));
            });
        });
        rowPriv.appendChild(audInp);
        var btnMusic = mkBtn(T('cineAddMusic'), T('cineMusicTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            audInp.click();
        });
        rowPriv.appendChild(btnMusic);
        var btnMute = mkBtn(T('cineAudioOn'), T('cineMuteTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            p.audio.mute = !p.audio.mute; saveProject(); paint();
        });
        rowPriv.appendChild(btnMute);
        editArea.appendChild(rowPriv);

        /* Soundtrack mix row: Gain, Trim, Fade In, Fade Out */
        var rowAudio = document.createElement('div');
        rowAudio.className = 'lm-rs-row lm-rs-scroll';
        rowAudio.style.display = 'none';
        var mkNumField = function (lbl: string, minV: number, maxV: number, stepV: number, onVal: (p: RsCineProject, val: number) => void): HTMLInputElement {
            var lb = document.createElement('label');
            lb.style.cssText = 'display:inline-flex;align-items:center;gap:4px;margin-right:6px;font-size:11px;';
            var sp = document.createElement('span');
            sp.textContent = lbl;
            var inp = document.createElement('input');
            inp.type = 'number';
            inp.min = String(minV);
            inp.max = String(maxV);
            inp.step = String(stepV);
            inp.style.cssText = 'width:58px;';
            inp.addEventListener('change', function () {
                if (!canEnterCinematic().ok || activeExport) return;
                var p = ensureProject(); if (!p) return;
                var v = Number(inp.value);
                if (!Number.isFinite(v)) { paint(); return; }
                pushUndo();
                onVal(p, clamp(v, minV, maxV));
                saveProject(); paint();
            });
            lb.appendChild(sp);
            lb.appendChild(inp);
            rowAudio.appendChild(lb);
            return inp;
        };
        var inpAudGain = mkNumField(T('cineAudioGain'), 0, 150, 5, function (p, v) { p.audio.gain = +(v / 100).toFixed(2); });
        var inpAudTrim = mkNumField(T('cineAudioTrim'), 0, 3600, 0.5, function (p, v) { p.audio.trimMs = Math.round(v * 1000); });
        var inpAudFadeIn = mkNumField(T('cineAudioFadeIn'), 0, 10000, 100, function (p, v) { p.audio.fadeInMs = Math.round(v); });
        var inpAudFadeOut = mkNumField(T('cineAudioFadeOut'), 0, 10000, 100, function (p, v) { p.audio.fadeOutMs = Math.round(v); });
        editArea.appendChild(rowAudio);

        var addCameraKeyAtPlayhead = function (): void {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            if (p.cameraTrack.length >= MAX_CAM_KEYS) { toast('warning', T('cineMaxCam')); return; }
            var camMode = selCamMode.value === 'track' || selCamMode.value === 'recorded' ? selCamMode.value : 'fixed';
            var cur = core.tAt(core.shownPos()), lgCam = window.legendmod;
            /* the key at the recorded camera (lmCoords.recordedCamera) */
            lmCoords.recordedCamera(recCam);
            var camX = recCam.x as number, camY = recCam.y as number, camZ = recCam.zoom;
            var camEntry: RsCineCameraKey = {
                sourceMs: Math.round(cur),
                x: Math.round(camX),
                y: Math.round(camY),
                zoom: +clamp(camZ, 0.2, 3).toFixed(2),
                easing: 'smoothstep'
            };
            if (camMode === 'recorded') {
                camEntry.followCam = true;
            } else if (camMode === 'track') {
                var leadCell = lgCam && lgCam.playerCells && lgCam.playerCells.length ? lgCam.playerCells[0] : null;
                if (!leadCell || !Number.isFinite(leadCell.id) || leadCell.id <= 0) {
                    toast('warning', T('cineNoTrackCell'));
                    return;
                }
                camEntry.followCellId = Math.round(leadCell.id);
                var leadNick = sanitizeText((leadCell as { targetNick?: string }).targetNick || leadCell.name, 40);
                if (leadNick) camEntry.followNick = leadNick;
            }
            pushUndo();
            p.cameraTrack.push(camEntry);
            p.cameraTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            selKey = { track: 'cam', index: Math.max(0, p.cameraTrack.indexOf(camEntry)) };
            saveProject(); paint();
        };

        var addSpeedKeyAtPlayhead = function (): void {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            if (p.speedTrack.length >= MAX_SPEED_KEYS) { toast('warning', T('cineMaxSpeed')); return; }
            var cur = Math.round(core.tAt(core.shownPos()));
            var spVal = +clamp(evaluateSpeedAt(p.speedTrack, cur) === 1 ? 1.5 : evaluateSpeedAt(p.speedTrack, cur), 0.25, 4).toFixed(2);
            var spEntry: RsCineSpeedKey = { sourceMs: Math.round(clamp(cur, 0, p.recDurMs)), speed: spVal };
            pushUndo();
            p.speedTrack.push(spEntry);
            p.speedTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            selKey = { track: 'speed', index: Math.max(0, p.speedTrack.indexOf(spEntry)) };
            saveProject(); paint();
        };

        var moveSelectedKeyToMs = function (targetMs: number, skipUndo?: boolean): void {
            if (!selKey || !canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            var ms = Math.round(clamp(targetMs, 0, p.recDurMs));
            if (selKey.track === 'cam' && p.cameraTrack[selKey.index]) {
                var ck = p.cameraTrack[selKey.index];
                if (!skipUndo) pushUndo();
                ck.sourceMs = ms;
                p.cameraTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
                selKey = { track: 'cam', index: Math.max(0, p.cameraTrack.indexOf(ck)) };
            } else if (selKey.track === 'speed' && p.speedTrack[selKey.index]) {
                var sk = p.speedTrack[selKey.index];
                if (!skipUndo) pushUndo();
                sk.sourceMs = ms;
                p.speedTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
                selKey = { track: 'speed', index: Math.max(0, p.speedTrack.indexOf(sk)) };
            } else if (selKey.track === 'ov' && p.overlays[selKey.index]) {
                var ov = p.overlays[selKey.index];
                var durOv = Math.max(100, ov.endMs - ov.startMs);
                if (!skipUndo) pushUndo();
                ov.startMs = ms;
                ov.endMs = Math.round(clamp(ms + durOv, ms + 100, p.recDurMs));
                p.overlays.sort(function (a, b) { return a.startMs - b.startMs; });
                selKey = { track: 'ov', index: Math.max(0, p.overlays.indexOf(ov)) };
            } else {
                return;
            }
            if (!skipUndo) saveProject();
            paint();
        };

        var nudgeSelectedKey = function (deltaMs: number): void {
            if (!selKey || !canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            var curMs = 0;
            if (selKey.track === 'cam' && p.cameraTrack[selKey.index]) curMs = p.cameraTrack[selKey.index].sourceMs;
            else if (selKey.track === 'speed' && p.speedTrack[selKey.index]) curMs = p.speedTrack[selKey.index].sourceMs;
            else if (selKey.track === 'ov' && p.overlays[selKey.index]) curMs = p.overlays[selKey.index].startMs;
            else return;
            moveSelectedKeyToMs(curMs + deltaMs);
        };

        var deleteSelectedKey = function (): void {
            if (!selKey || !canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            if (selKey.track === 'cam' && p.cameraTrack[selKey.index]) {
                pushUndo();
                p.cameraTrack.splice(selKey.index, 1);
            } else if (selKey.track === 'speed' && p.speedTrack[selKey.index]) {
                pushUndo();
                p.speedTrack.splice(selKey.index, 1);
            } else if (selKey.track === 'ov' && p.overlays[selKey.index]) {
                pushUndo();
                p.overlays.splice(selKey.index, 1);
            } else {
                return;
            }
            selKey = null;
            saveProject(); paint();
        };

        /* C37: timeline visible window helper + zoomable interactive track with reused markers and drag editing */
        var getTimelineWin = function (p: RsCineProject, anchorMs?: number): { winStart: number; winSpan: number; dur: number } {
            var dur = Math.max(1000, p.recDurMs || 1000);
            if (tlZoom <= 1) {
                tlPanStartMs = 0;
                return { winStart: 0, winSpan: dur, dur: dur };
            }
            var winSpan = Math.max(1000, Math.round(dur / tlZoom));
            var maxStart = Math.max(0, dur - winSpan);
            var start = clamp(anchorMs !== undefined ? (anchorMs - winSpan * 0.5) : tlPanStartMs, 0, maxStart);
            tlPanStartMs = start;
            return { winStart: start, winSpan: winSpan, dur: dur };
        };
        var clientXToTimelineMs = function (p: RsCineProject, ev: { clientX?: number; offsetX?: number }): number {
            var win = getTimelineWin(p);
            var rect = typeof timelineEl.getBoundingClientRect === 'function' ? timelineEl.getBoundingClientRect() : null;
            var u = 0.5;
            if (rect && rect.width > 0 && typeof ev.clientX === 'number' && Number.isFinite(ev.clientX)) {
                u = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
            } else if (typeof ev.offsetX === 'number' && Number.isFinite(ev.offsetX)) {
                var cw = (timelineEl as { clientWidth?: number }).clientWidth || 100;
                u = cw > 0 ? clamp(ev.offsetX / cw, 0, 1) : 0.5;
            }
            return Math.round(clamp(win.winStart + u * win.winSpan, 0, win.dur));
        };
        var setTimelineZoom = function (nextZ: number, anchorMs?: number): void {
            var p = ensureProject(); if (!p) return;
            var z = +clamp(nextZ, 1, 8).toFixed(2);
            if (z <= 1.01) { tlZoom = 1; tlPanStartMs = 0; }
            else {
                tlZoom = z;
                getTimelineWin(p, anchorMs !== undefined ? anchorMs : core.tAt(core.shownPos()));
            }
            paint();
        };

        var timelineEl = document.createElement('div');
        timelineEl.className = 'lm-rs-track';
        timelineEl.title = T('cineTimelineTip');
        var tlIoEl = document.createElement('div');
        tlIoEl.className = 'lm-rs-io';
        var tlMkLayer = document.createElement('div');
        tlMkLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
        var tlHeadEl = document.createElement('div');
        tlHeadEl.className = 'lm-rs-head';
        timelineEl.appendChild(tlIoEl);
        timelineEl.appendChild(tlMkLayer);
        timelineEl.appendChild(tlHeadEl);
        timelineEl.addEventListener('click', function (ev) {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            core.seekTime(clientXToTimelineMs(p, ev as MouseEvent));
            paint();
        });
        timelineEl.addEventListener('wheel', function (ev) {
            if (!canEnterCinematic().ok || activeExport) return;
            var we = ev as WheelEvent;
            if (!we.deltaY) return;
            we.preventDefault();
            var p = ensureProject(); if (!p) return;
            var factor = we.deltaY < 0 ? 1.25 : 0.8;
            setTimelineZoom(tlZoom * factor, clientXToTimelineMs(p, we));
        });
        editArea.appendChild(timelineEl);

        /* Timeline editing controls: Keyframes, Speed, Auto-cut, Auto-speed, Titles, Undo/Redo, JSON sidecar */
        var rowTrack = document.createElement('div');
        rowTrack.className = 'lm-rs-row lm-rs-scroll';
        var selCamMode = document.createElement('select');
        [['fixed', 'cineCamFixed'], ['track', 'cineCamTrack'], ['recorded', 'cineCamRecorded']].forEach(function (pair) {
            var o = document.createElement('option'); o.value = pair[0]; o.textContent = T(pair[1]);
            selCamMode.appendChild(o);
        });
        rowTrack.appendChild(selCamMode);
        rowTrack.appendChild(mkBtn(T('cineAddCam'), T('cineAddCamTip'), addCameraKeyAtPlayhead));
        rowTrack.appendChild(mkBtn(T('cineAddSpeed'), T('cineAddSpeedTip'), addSpeedKeyAtPlayhead));
        rowTrack.appendChild(mkBtn(T('cineDelCam'), T('cineDelCamTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !p.cameraTrack.length) return;
            pushUndo();
            p.cameraTrack.pop();
            if (selKey && selKey.track === 'cam' && selKey.index >= p.cameraTrack.length) selKey = null;
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(T('cineAutoShots'), T('cineAutoShotsTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !core.REC) return;
            pushUndo();
            p.cameraTrack = mergeAutoCutKeys(p.cameraTrack, generateAutoCutKeys(core.REC.marks, core.REC.side, core.REC.endT));
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(T('cineAutoRamp'), T('cineAutoRampTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !core.REC) return;
            pushUndo();
            p.speedTrack = generateAutoSpeedKeys(core.REC.marks, core.REC.endT);
            saveProject(); paint();
        }));
        var selOvKind = document.createElement('select');
        [['title', 'cineKindTitle'], ['intro', 'cineKindIntro'], ['subtitle', 'cineKindSub']].forEach(function (pair) {
            var o = document.createElement('option'); o.value = pair[0]; o.textContent = T(pair[1]);
            selOvKind.appendChild(o);
        });
        rowTrack.appendChild(selOvKind);
        rowTrack.appendChild(mkBtn(T('cineAddTitle'), T('cineAddTitleTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            if (p.overlays.length >= MAX_OVERLAYS) { toast('warning', T('cineMaxTitles')); return; }
            var cur = Math.round(core.tAt(core.shownPos()));
            var kind: RsCineOverlayItem['kind'] = selOvKind.value === 'intro' || selOvKind.value === 'subtitle' ? selOvKind.value : 'title';
            var txt = window.prompt ? window.prompt(T('cineTitlePrompt'), 'LEGEND') : 'LEGEND'; // i18n-ok: the default title is the mod's name
            var clean = sanitizeText(txt, MAX_TEXT_LEN);
            if (!clean) return;
            pushUndo();
            p.overlays.push({ id: 't-' + Date.now(), startMs: cur, endMs: Math.min(p.recDurMs, cur + 2500), kind: kind, text: clean, subtext: '', fadeMs: 300 });
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(T('cineDelTitle'), T('cineDelTitleTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !p.overlays.length) return;
            pushUndo();
            p.overlays.pop();
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(T('cineSyncInOut'), T('cineSyncInOutTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p) return;
            var curIn = core.P.inMs !== null ? core.P.inMs : 0, curOut = core.P.outMs !== null ? core.P.outMs : p.recDurMs;
            var lo = Math.min(curIn, curOut), hi = Math.max(lo + 500, curOut);
            pushUndo();
            p.inMs = Math.round(clamp(lo, 0, p.recDurMs));
            p.outMs = Math.round(clamp(hi, p.inMs + 500, p.recDurMs));
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn('\u21b6', T('cineUndo'), function () { if (!activeExport && canEnterCinematic().ok) applyUndo(false); }));
        rowTrack.appendChild(mkBtn('\u21b7', T('cineRedo'), function () { if (!activeExport && canEnterCinematic().ok) applyUndo(true); }));

        var impJson = document.createElement('input'); impJson.type = 'file'; impJson.accept = '.json,.lmcine.json'; impJson.style.display = 'none';
        impJson.addEventListener('change', function () {
            var f = impJson.files && impJson.files[0]; impJson.value = '';
            if (!f || !canEnterCinematic().ok || activeExport) return;
            if (f.size > MAX_PROJECT_BYTES) { toast('error', T('badFile')); return; }
            var p = ensureProject(); if (!p) return;
            var reqGen = ++jsonImportGen, reqRec = p.recId, reqSess = sessionGen;
            f.text().then(function (t) {
                if (!canEnterCinematic().ok || jsonImportGen !== reqGen || sessionGen !== reqSess || !curProj || curProj.recId !== reqRec) return;
                var rawObj: unknown = null;
                try { rawObj = JSON.parse(t); } catch (eJson) { toast('error', T('badFile')); return; }
                var parsed = validateCineProject(rawObj, core.REC ? core.REC.endT : 0, { strict: true });
                if (!parsed) { toast('error', T('badFile')); return; }
                var srcRecId = rawObj && typeof rawObj === 'object' && typeof (rawObj as Record<string, unknown>)['recId'] === 'string'
                    ? sanitizeText((rawObj as Record<string, unknown>)['recId'], 120) : '';
                if (srcRecId && srcRecId !== curProj.recId) {
                    var okReassign = typeof window.confirm === 'function'
                        ? window.confirm(T('cineConfirmRecImport', [srcRecId]))
                        : false;
                    if (!okReassign) { toast('info', T('cineCancelled')); return; }
                }
                if (parsed.audio.enabled && parsed.audio.fileName && !parsed.audio.assetSig &&
                    localAudioBuf && localAudioMeta && parsed.audio.fileName === localAudioMeta.fileName &&
                    typeof window.confirm === 'function' &&
                    window.confirm(T('cineConfirmLegacyAudio', [localAudioMeta.fileName]))) {
                    parsed.audio.assetSig = localAudioMeta.sig;
                }
                pushUndo();
                parsed.recId = curProj.recId;
                curProj = parsed;
                saveProject();
                paint();
            }, function () {
                if (jsonImportGen === reqGen && sessionGen === reqSess) toast('error', T('badFile'));
            });
        });
        rowTrack.appendChild(impJson);
        rowTrack.appendChild(mkBtn(T('cineExportJson'), T('cineExportJsonTip'), function () {
            var p = ensureProject(); if (!p) return;
            var blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob);
            var a = document.createElement('a'); a.download = 'LegendMod-project-' + Date.now() + '.lmcine.json'; a.href = url; a.style.display = 'none';
            try { document.body.appendChild(a); a.click(); } finally { a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000); }
        }));
        rowTrack.appendChild(mkBtn(T('cineImportJson'), T('cineImportJsonTip'), function () {
            if (!canEnterCinematic().ok || activeExport) return;
            impJson.click();
        }));
        editArea.appendChild(rowTrack);

        /* Selected keyframe inspector row */
        var rowKeyEdit = document.createElement('div');
        rowKeyEdit.className = 'lm-rs-row lm-rs-scroll';
        rowKeyEdit.style.display = 'none';
        var selKeyInfoEl = document.createElement('span');
        selKeyInfoEl.className = 'lm-rs-tag';
        rowKeyEdit.appendChild(selKeyInfoEl);
        var btnNudgePrev = mkBtn(T('cineSelNudgePrev'), '', function () { nudgeSelectedKey(-200); });
        rowKeyEdit.appendChild(btnNudgePrev);
        var btnNudgeNext = mkBtn(T('cineSelNudgeNext'), '', function () { nudgeSelectedKey(200); });
        rowKeyEdit.appendChild(btnNudgeNext);
        var btnToHead = mkBtn(T('cineSelToPlayhead'), '', function () {
            moveSelectedKeyToMs(core.tAt(core.shownPos()));
        });
        rowKeyEdit.appendChild(btnToHead);
        var selKeyEase = document.createElement('select');
        [['hold', 'cineEaseHold'], ['linear', 'cineEaseLinear'], ['smoothstep', 'cineEaseSmooth'], ['cubic', 'cineEaseCubic']].forEach(function (pair) {
            var o = document.createElement('option'); o.value = pair[0]; o.textContent = T(pair[1]);
            selKeyEase.appendChild(o);
        });
        selKeyEase.addEventListener('change', function () {
            if (!selKey || selKey.track !== 'cam' || !canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !p.cameraTrack[selKey.index]) return;
            var eVal = selKeyEase.value;
            var nextEase: RsCineEasing = eVal === 'hold' || eVal === 'linear' || eVal === 'cubic' ? eVal : 'smoothstep';
            pushUndo();
            p.cameraTrack[selKey.index].easing = nextEase;
            saveProject(); paint();
        });
        rowKeyEdit.appendChild(selKeyEase);
        var inpKeySpeed = document.createElement('input');
        inpKeySpeed.type = 'number';
        inpKeySpeed.min = '0.25';
        inpKeySpeed.max = '4';
        inpKeySpeed.step = '0.25';
        inpKeySpeed.style.cssText = 'width:56px;';
        inpKeySpeed.addEventListener('change', function () {
            if (!selKey || selKey.track !== 'speed' || !canEnterCinematic().ok || activeExport) return;
            var p = ensureProject(); if (!p || !p.speedTrack[selKey.index]) return;
            var nv = Number(inpKeySpeed.value);
            if (!Number.isFinite(nv)) { paint(); return; }
            pushUndo();
            p.speedTrack[selKey.index].speed = +clamp(nv, 0.25, 4).toFixed(2);
            saveProject(); paint();
        });
        rowKeyEdit.appendChild(inpKeySpeed);
        var btnDelSelKey = mkBtn(T('cineSelDel'), '', deleteSelectedKey);
        rowKeyEdit.appendChild(btnDelSelKey);
        editArea.appendChild(rowKeyEdit);

        /* #272: the editor's keys are Hotkeys window commands (hk-cineAddKey, hk-cineNudgeBack / Fwd, the large nudges,
         * hk-cineDeleteKey, hk-cinePreview), run through RS.cine.key while the editor is shown; no key of its own */
        cineKeyAct = function (action: string): boolean {
            if (!canEnterCinematic().ok || activeExport) return false;
            switch (action) {
                case 'addKey': addCameraKeyAtPlayhead(); return true;
                case 'nudgeBack': nudgeSelectedKey(-200); return true;
                case 'nudgeFwd': nudgeSelectedKey(200); return true;
                case 'nudgeBackBig': nudgeSelectedKey(-1000); return true;
                case 'nudgeFwdBig': nudgeSelectedKey(1000); return true;
                case 'deleteKey': if (!selKey) return false; deleteSelectedKey(); return true;
                case 'preview': if (stateMode === 'preview') { stopPreview(true); paint(); } else startPreview(); return true;
            }
            return false;
        };

        /* Preview & Export bar + miniature compositor preview */
        var rowExp = document.createElement('div');
        rowExp.className = 'lm-rs-row lm-rs-scroll';
        var pvBtn = mkBtn(T('cinePreview'), '', function () {
            if (stateMode === 'preview') { stopPreview(true); paint(); } else startPreview();
        });
        rowExp.appendChild(pvBtn);

        var exBtn = mkBtn(T('cineExportVideo'), '', function () {
            if (activeExport) cancelExport(T('cineCancelled'));
            else startExport();
        });
        rowExp.appendChild(exBtn);
        var btnTlZoomOut = mkBtn('-', '', function () {
            if (!activeExport && canEnterCinematic().ok) setTimelineZoom(tlZoom / 2);
        });
        var tlZoomLbl = document.createElement('span');
        tlZoomLbl.className = 'lm-rs-tag';
        tlZoomLbl.textContent = '1x';
        var btnTlZoomIn = mkBtn('+', '', function () {
            if (!activeExport && canEnterCinematic().ok) setTimelineZoom(tlZoom * 2);
        });
        rowExp.appendChild(btnTlZoomOut);
        rowExp.appendChild(tlZoomLbl);
        rowExp.appendChild(btnTlZoomIn);

        var infoEl = document.createElement('span');
        infoEl.className = 'lm-rs-dim';
        infoEl.style.marginLeft = '6px';
        rowExp.appendChild(infoEl);
        editArea.appendChild(rowExp);

        host.appendChild(wrapEl);

        return {
            host: host, emptyEl: emptyEl, wrapEl: wrapEl, warnEl: warnEl, covWarnEl: covWarnEl, editArea: editArea,
            selPreset: selPreset, selFps: selFps, selFit: selFit, selGrade: selGrade,
            btnLetterbox: btnLetterbox, cbHideHud: cbHideHud, cbHideChat: cbHideChat,
            cbHideNames: cbHideNames, cbSafeArea: cbSafeArea, btnMusic: btnMusic, btnMute: btnMute,
            rowAudio: rowAudio, inpAudGain: inpAudGain, inpAudTrim: inpAudTrim,
            inpAudFadeIn: inpAudFadeIn, inpAudFadeOut: inpAudFadeOut, selCamMode: selCamMode,
            timelineEl: timelineEl, tlIoEl: tlIoEl, tlMkLayer: tlMkLayer, tlHeadEl: tlHeadEl,
            tlMarkers: [] as CineMarkerBtn[], btnTlZoomOut: btnTlZoomOut, btnTlZoomIn: btnTlZoomIn, tlZoomLbl: tlZoomLbl,
            rowKeyEdit: rowKeyEdit, selKeyInfoEl: selKeyInfoEl, selKeyEase: selKeyEase, inpKeySpeed: inpKeySpeed,
            btnNudgePrev: btnNudgePrev, btnNudgeNext: btnNudgeNext, btnToHead: btnToHead, btnDelSelKey: btnDelSelKey,
            pvBtn: pvBtn, exBtn: exBtn, infoEl: infoEl
        };
    }

    function ensurePreviewCanvas(editArea: HTMLDivElement): HTMLCanvasElement {
        if (!previewCv) {
            previewCv = document.createElement('canvas');
            previewCv.style.cssText = 'width:100%;max-height:170px;object-fit:contain;background:#07090e;border-radius:4px;border:1px solid rgba(255,255,255,0.12);';
        }
        if (previewCv.parentNode !== editArea) editArea.appendChild(previewCv);
        return previewCv;
    }

    function mount(host: HTMLElement): void {
        hostEl = host;
        if (!uiRefs || uiRefs.host !== host) uiRefs = buildUi(host);
        if (stateMode === 'inactive' && canEnterCinematic().ok) stateMode = 'editing';
        paint();
    }

    function paint(): void {
        if (!hostEl) return;
        if (!uiRefs || uiRefs.host !== hostEl) uiRefs = buildUi(hostEl);
        var ui = uiRefs;
        var guard = canEnterCinematic();
        if (!guard.ok) {
            if (stateMode === 'preview') stopPreview(false);
            if (activeExport) cancelExport(undefined, true);
            if (!core.REC) {
                ui.emptyEl.style.display = '';
                ui.wrapEl.style.display = 'none';
            } else {
                ui.emptyEl.style.display = 'none';
                ui.wrapEl.style.display = 'flex';
                ui.warnEl.style.display = '';
                ui.editArea.style.display = 'none';
            }
            return;
        }
        var proj = ensureProject();
        if (!proj) {
            ui.emptyEl.style.display = '';
            ui.wrapEl.style.display = 'none';
            return;
        }
        ui.emptyEl.style.display = 'none';
        ui.wrapEl.style.display = 'flex';
        ui.warnEl.style.display = 'none';
        ui.editArea.style.display = 'flex';

        var act = typeof document !== 'undefined' ? document.activeElement : null;
        if (act !== ui.selPreset && ui.selPreset.value !== proj.output.preset) ui.selPreset.value = proj.output.preset;
        if (act !== ui.selFps && ui.selFps.value !== String(proj.output.fps)) ui.selFps.value = String(proj.output.fps);
        if (act !== ui.selFit && ui.selFit.value !== proj.output.fit) ui.selFit.value = proj.output.fit;
        if (act !== ui.selGrade && ui.selGrade.value !== proj.output.grade) ui.selGrade.value = proj.output.grade;
        ui.btnLetterbox.textContent = proj.output.letterbox > 0 ? '2.39:1' : T('cineLetterboxFull');

        var locked = !!activeExport;
        ui.selPreset.disabled = locked;
        ui.selFps.disabled = locked;
        ui.selFit.disabled = locked;
        ui.selGrade.disabled = locked;
        ui.btnLetterbox.disabled = locked;
        ui.cbHideHud.disabled = locked;
        ui.cbHideChat.disabled = locked;
        ui.cbHideNames.disabled = locked;
        ui.cbSafeArea.disabled = locked;

        ui.cbHideHud.checked = proj.output.hideHud;
        ui.cbHideChat.checked = proj.output.hideChat;
        ui.cbHideNames.checked = proj.output.hideNames;
        ui.cbSafeArea.checked = proj.output.safeArea;

        var missingMusic = !!(proj.audio.enabled && proj.audio.fileName && !activeMusicBuffer(proj));
        ui.btnMusic.textContent = missingMusic
            ? '\u26a0 ' + proj.audio.fileName.slice(0, 12) + ' (?)'
            : (proj.audio.fileName ? '\u266b ' + proj.audio.fileName.slice(0, 16) : T('cineAddMusic'));
        ui.btnMusic.title = missingMusic ? T('cineMusicMissingInfo') : T('cineMusicTip');
        ui.btnMute.style.display = proj.audio.enabled ? '' : 'none';
        ui.btnMute.textContent = proj.audio.mute ? T('cineAudioMuted') : T('cineAudioOn');
        ui.rowAudio.style.display = proj.audio.enabled ? 'flex' : 'none';
        if (act !== ui.inpAudGain) ui.inpAudGain.value = String(Math.round(clamp(proj.audio.gain, 0, 1.5) * 100));
        if (act !== ui.inpAudTrim) ui.inpAudTrim.value = String(+(proj.audio.trimMs / 1000).toFixed(2));
        if (act !== ui.inpAudFadeIn) ui.inpAudFadeIn.value = String(Math.round(proj.audio.fadeInMs));
        if (act !== ui.inpAudFadeOut) ui.inpAudFadeOut.value = String(Math.round(proj.audio.fadeOutMs));
        ui.inpAudGain.disabled = locked;
        ui.inpAudTrim.disabled = locked;
        ui.inpAudFadeIn.disabled = locked;
        ui.inpAudFadeOut.disabled = locked;

        /* Timeline bar + pooled markers (C36 focus-preserving reuse) + zoomable window & drag editing (C37) */
        var dur = Math.max(1000, proj.recDurMs || 1000);
        var curSrcMs = core.tAt(core.shownPos());
        var winSpan = tlZoom <= 1 ? dur : Math.max(1000, Math.round(dur / tlZoom));
        var winMaxStart = Math.max(0, dur - winSpan);
        if (tlZoom <= 1) {
            tlPanStartMs = 0;
        } else {
            if (curSrcMs < tlPanStartMs) tlPanStartMs = clamp(curSrcMs - winSpan * 0.2, 0, winMaxStart);
            else if (curSrcMs > tlPanStartMs + winSpan) tlPanStartMs = clamp(curSrcMs - winSpan * 0.8, 0, winMaxStart);
            else tlPanStartMs = clamp(tlPanStartMs, 0, winMaxStart);
        }
        var winStart = tlPanStartMs;
        ui.tlZoomLbl.textContent = (Number.isInteger(tlZoom) ? tlZoom : +tlZoom.toFixed(1)) + 'x';
        ui.btnTlZoomOut.disabled = locked || tlZoom <= 1;
        ui.btnTlZoomIn.disabled = locked || tlZoom >= 8;

        var ioLeft = clamp(((proj.inMs - winStart) / winSpan) * 100, 0, 100);
        var ioRight = clamp(((proj.outMs - winStart) / winSpan) * 100, 0, 100);
        ui.tlIoEl.style.left = ioLeft.toFixed(2) + '%';
        ui.tlIoEl.style.width = Math.max(0.5, ioRight - ioLeft).toFixed(2) + '%';
        var headPct = clamp(((curSrcMs - winStart) / winSpan) * 100, 0, 100);
        ui.tlHeadEl.style.left = headPct.toFixed(2) + '%';

        var createMarkerBtn = function (): CineMarkerBtn {
            var mk = document.createElement('button') as CineMarkerBtn;
            mk.type = 'button';
            mk.className = 'lm-rs-mk';
            mk.style.pointerEvents = 'auto';
            mk.style.background = 'transparent';
            mk.style.border = 'none';
            mk.style.padding = '0';
            mk.style.cursor = 'ew-resize';
            var bar = document.createElement('i');
            mk.appendChild(bar);
            mk._cineBar = bar;
            mk.addEventListener('click', function (ev) {
                var eTyp = (ev as { type?: string } | null)?.type;
                if (eTyp && eTyp !== 'click') return;
                ev.preventDefault(); ev.stopPropagation();
                if (mk._cineDragMoved) { mk._cineDragMoved = false; return; }
                if (!canEnterCinematic().ok || activeExport) return;
                if (mk._cineTrack && mk._cineIndex !== undefined) selectAndSeekKey(mk._cineTrack, mk._cineIndex);
            });
            mk.addEventListener('mousedown', function (ev) {
                var md = ev as MouseEvent;
                if ((md as { type?: string } | null)?.type !== 'mousedown') return;
                if (!canEnterCinematic().ok || activeExport || !mk._cineTrack || mk._cineIndex === undefined) return;
                md.preventDefault(); md.stopPropagation();
                if (dragCleanup) { dragCleanup(); dragCleanup = null; }
                selKey = { track: mk._cineTrack, index: mk._cineIndex };
                var startX = md.clientX;
                var moved = false;
                var undoPushed = false;
                var pNow = ensureProject(); if (!pNow) return;
                var mapEvToMs = function (cx: number): number {
                    var pCur = ensureProject(); if (!pCur) return 0;
                    var dMax = Math.max(1000, pCur.recDurMs || 1000);
                    var sp = tlZoom <= 1 ? dMax : Math.max(1000, Math.round(dMax / tlZoom));
                    var stMs = tlZoom <= 1 ? 0 : clamp(tlPanStartMs, 0, Math.max(0, dMax - sp));
                    var rect = typeof ui.timelineEl.getBoundingClientRect === 'function' ? ui.timelineEl.getBoundingClientRect() : null;
                    var u = rect && rect.width > 0 && Number.isFinite(cx) ? clamp((cx - rect.left) / rect.width, 0, 1) : 0.5;
                    return Math.round(clamp(stMs + u * sp, 0, dMax));
                };
                var onMove = function (mv: Event) {
                    var me = mv as MouseEvent;
                    if (!moved && Math.abs(me.clientX - startX) < 3) return;
                    moved = true;
                    mk._cineDragMoved = true;
                    var pCur = ensureProject(); if (!pCur || !selKey) return;
                    if (!undoPushed) { pushUndo(); undoPushed = true; }
                    var targetMs = mapEvToMs(me.clientX);
                    if (selKey.track === 'cam' && pCur.cameraTrack[selKey.index]) {
                        var ck = pCur.cameraTrack[selKey.index];
                        ck.sourceMs = targetMs;
                        pCur.cameraTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
                        selKey = { track: 'cam', index: Math.max(0, pCur.cameraTrack.indexOf(ck)) };
                    } else if (selKey.track === 'speed' && pCur.speedTrack[selKey.index]) {
                        var sk = pCur.speedTrack[selKey.index];
                        sk.sourceMs = targetMs;
                        pCur.speedTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
                        selKey = { track: 'speed', index: Math.max(0, pCur.speedTrack.indexOf(sk)) };
                    } else if (selKey.track === 'ov' && pCur.overlays[selKey.index]) {
                        var ov = pCur.overlays[selKey.index];
                        var ovDur = Math.max(100, ov.endMs - ov.startMs);
                        ov.startMs = targetMs;
                        ov.endMs = Math.round(clamp(targetMs + ovDur, targetMs + 100, pCur.recDurMs));
                        pCur.overlays.sort(function (a, b) { return a.startMs - b.startMs; });
                        selKey = { track: 'ov', index: Math.max(0, pCur.overlays.indexOf(ov)) };
                    }
                    if (selKey) mk._cineIndex = selKey.index;
                    core.seekTime(targetMs);
                    paint();
                };
                var stopDrag = function () {
                    if (typeof window.removeEventListener === 'function') {
                        window.removeEventListener('mousemove', onMove);
                        window.removeEventListener('mouseup', stopDrag);
                    }
                    if (dragCleanup === stopDrag) dragCleanup = null;
                    if (moved) { saveProject(); paint(); }
                };
                dragCleanup = stopDrag;
                if (typeof window.addEventListener === 'function') {
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', stopDrag);
                }
            });
            return mk;
        };

        var usedMarkers = 0;
        var upsertMarker = function (track: CineSelKey['track'], idx: number, ms: number, color: string): void {
            var slot = usedMarkers++;
            var mk = ui.tlMarkers[slot];
            if (!mk) {
                mk = createMarkerBtn();
                ui.tlMarkers[slot] = mk;
                ui.tlMkLayer.appendChild(mk);
            }
            mk._cineTrack = track;
            mk._cineIndex = idx;
            var pct = ((ms - winStart) / winSpan) * 100;
            if (pct < -1 || pct > 101) {
                mk.style.display = 'none';
            } else {
                mk.style.display = '';
                mk.style.left = clamp(pct, 0, 100).toFixed(2) + '%';
            }
            var bar = mk._cineBar!;
            var isSel = !!(selKey && selKey.track === track && selKey.index === idx);
            bar.style.background = color;
            bar.style.width = isSel ? '6px' : '';
            bar.style.boxShadow = isSel ? '0 0 0 1px #ffffff' : '';
        };
        for (var ci = 0; ci < proj.cameraTrack.length; ci++) upsertMarker('cam', ci, proj.cameraTrack[ci].sourceMs, '#01d9cc');
        for (var si = 0; si < proj.speedTrack.length; si++) upsertMarker('speed', si, proj.speedTrack[si].sourceMs, '#ffd700');
        for (var oi = 0; oi < proj.overlays.length; oi++) upsertMarker('ov', oi, proj.overlays[oi].startMs, '#b88cff');
        while (ui.tlMarkers.length > usedMarkers) {
            var extraMk = ui.tlMarkers.pop()!;
            if (extraMk.parentNode && typeof extraMk.parentNode.removeChild === 'function') extraMk.parentNode.removeChild(extraMk);
            else if (typeof extraMk.remove === 'function') extraMk.remove();
        }

        if (selKey) {
            if ((selKey.track === 'cam' && !proj.cameraTrack[selKey.index]) ||
                (selKey.track === 'speed' && !proj.speedTrack[selKey.index]) ||
                (selKey.track === 'ov' && !proj.overlays[selKey.index])) {
                selKey = null;
            }
        }
        if (selKey) {
            ui.rowKeyEdit.style.display = 'flex';
            ui.btnNudgePrev.disabled = locked;
            ui.btnNudgeNext.disabled = locked;
            ui.btnToHead.disabled = locked;
            ui.btnDelSelKey.disabled = locked;
            if (selKey.track === 'cam') {
                var ckSel = proj.cameraTrack[selKey.index];
                ui.selKeyInfoEl.textContent = T('cineSelCamFmt', [core.fmtTime(ckSel.sourceMs), ckSel.zoom]);
                ui.selKeyEase.style.display = '';
                ui.selKeyEase.disabled = locked;
                if (act !== ui.selKeyEase) ui.selKeyEase.value = ckSel.easing;
                ui.inpKeySpeed.style.display = 'none';
            } else if (selKey.track === 'speed') {
                var skSel = proj.speedTrack[selKey.index];
                ui.selKeyInfoEl.textContent = T('cineSelSpeedFmt', [core.fmtTime(skSel.sourceMs), skSel.speed]);
                ui.selKeyEase.style.display = 'none';
                ui.inpKeySpeed.style.display = '';
                ui.inpKeySpeed.disabled = locked;
                if (act !== ui.inpKeySpeed) ui.inpKeySpeed.value = String(skSel.speed);
            } else {
                var ovSel = proj.overlays[selKey.index];
                ui.selKeyInfoEl.textContent = T('cineSelOvFmt', [core.fmtTime(ovSel.startMs), ovSel.text]);
                ui.selKeyEase.style.display = 'none';
                ui.inpKeySpeed.style.display = 'none';
            }
        } else {
            ui.rowKeyEdit.style.display = 'none';
        }

        var camEval = computeCameraStateForTime(proj, curSrcMs);
        var outOfBounds = isCameraOutsideRecordedArea(proj, camEval);
        ui.covWarnEl.style.display = outOfBounds ? '' : 'none';

        ui.pvBtn.textContent = stateMode === 'preview' ? T('cineStopPreview') : T('cinePreview');
        ui.pvBtn.disabled = !guard.ok || !!activeExport;
        ui.exBtn.textContent = activeExport ? T('cineCancel') + ' (' + progressPct + '%)' : T('cineExportVideo');
        ui.exBtn.disabled = !guard.ok && !activeExport;

        var outMs = computeOutputDurationMs(proj.speedTrack, proj.inMs, proj.outMs);
        var overNote = outMs > MAX_EXPORT_MS ? ' (>60s)' : '';
        var missingNote = missingMusic ? T('cineMusicMissingInfo') : '';
        var noteText = statusText && missingNote ? statusText + ' \u00b7 ' + missingNote : (statusText || missingNote);
        ui.infoEl.textContent = T('cineInfo', [proj.cameraTrack.length, proj.speedTrack.length, proj.overlays.length, core.fmtTime(outMs)]) +
            overNote + (noteText ? ' \u00b7 ' + noteText : '');
        var pCv = ensurePreviewCanvas(ui.editArea);
        if (!activeExport && stateMode !== 'preview') {
            renderCompositeFrame(pCv, proj, curSrcMs, true);
        }
    }

    function onHide(): void {
        if (dragCleanup) { dragCleanup(); dragCleanup = null; }
        stopPreview(true);
        if (activeExport) cancelExport();
    }

    function onDispose(reason: string): void {
        sessionGen++;
        audioImportGen++;
        jsonImportGen++;
        localAudioBuf = null;
        localAudioMeta = null;
        selKey = null;
        tlZoom = 1;
        tlPanStartMs = 0;
        if (dragCleanup) { dragCleanup(); dragCleanup = null; }
        stopPreview(false);
        cancelExport(undefined, true);
        if (reason === 'left') stateMode = 'inactive';
    }

    window.addEventListener('pagehide', function () { onDispose('left'); });
    if (window.LMEvents && typeof window.LMEvents.on === 'function') {
        var onLeaveReplay = function () {
            if (!canEnterCinematic().ok && (stateMode === 'preview' || activeExport)) onDispose('left');
        };
        window.LMEvents.on('spawn', onLeaveReplay);
        window.LMEvents.on('playerSpawned', onLeaveReplay);
        window.LMEvents.on('serverChange', function () { onDispose('left'); });
        window.LMEvents.on('replayStop', function () { onDispose('left'); });
    }

    RS.cine = {
        _pure: pure,
        mount: mount,
        paint: paint,
        onDispose: onDispose,
        onHide: onHide,
        isBusy: function () { return stateMode === 'preview' || !!activeExport; },
        isHideChatActive: function () { return cineHideChat; },
        cancel: cancelExport,
        /* #272: a cine editor command of the Hotkeys window (hotkeysCommand hk-cine*): runs only while the editor is
         * shown; false when it did nothing */
        key: function (action: string): boolean {
            if (!cineKeyAct || !hostEl || !hostEl.isConnected || !hostEl.getClientRects().length) return false;
            return cineKeyAct(action);
        }
    };
})();
