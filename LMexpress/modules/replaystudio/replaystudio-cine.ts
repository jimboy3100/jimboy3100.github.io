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
    var MAX_STORED_PROJECTS = 15;
    var MAX_UNDO = 30;
    var STORAGE_KEY = 'lmCineProjects';

    var PRESETS: Record<RsCinePreset, { w: number; h: number; label: string }> = {
        '1080p': { w: 1920, h: 1080, label: '1920\u00d71080 (16:9 YouTube)' },
        'shorts': { w: 1080, h: 1920, label: '1080\u00d71920 (9:16 Shorts/TikTok)' },
        'square': { w: 1080, h: 1080, label: '1080\u00d71080 (1:1 Square)' },
        '720p': { w: 1280, h: 720, label: '1280\u00d7720 (16:9 Fast)' },
        '720pPortrait': { w: 720, h: 1280, label: '720\u00d71280 (9:16 Fast)' }
    };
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
        return { preset: '1080p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: false, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 };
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
        bounds?: { minX: number; maxX: number; minY: number; maxY: number } | null
    ): { x: number; y: number; zoom: number; active: boolean; cut: boolean; clamped: boolean } {
        if (!keys || !keys.length || !Number.isFinite(sourceMs)) {
            return { x: fallbackCam.x, y: fallbackCam.y, zoom: fallbackCam.zoom, active: false, cut: false, clamped: false };
        }
        var n = keys.length;
        var kx = function (k: RsCineCameraKey): number { return k.followCam ? fallbackCam.x : k.x; };
        var ky = function (k: RsCineCameraKey): number { return k.followCam ? fallbackCam.y : k.y; };
        var outX = fallbackCam.x, outY = fallbackCam.y, outZ = fallbackCam.zoom, isCut = false;
        if (sourceMs <= keys[0].sourceMs) {
            outX = kx(keys[0]); outY = ky(keys[0]); outZ = keys[0].zoom; isCut = !!keys[0].cut;
        } else if (sourceMs >= keys[n - 1].sourceMs) {
            outX = kx(keys[n - 1]); outY = ky(keys[n - 1]); outZ = keys[n - 1].zoom; isCut = !!keys[n - 1].cut;
        } else {
            var idx = 0;
            for (var i = 0; i < n - 1; i++) {
                if (sourceMs >= keys[i].sourceMs && sourceMs <= keys[i + 1].sourceMs) { idx = i; break; }
            }
            var a = keys[idx], b = keys[idx + 1];
            var ax = kx(a), ay = ky(a), bx = kx(b), by = ky(b);
            var span = b.sourceMs - a.sourceMs;
            if (span <= 0 || a.easing === 'hold' || b.cut) {
                outX = ax; outY = ay; outZ = a.zoom; isCut = !!b.cut && sourceMs >= b.sourceMs;
            } else {
                var u = clamp((sourceMs - a.sourceMs) / span, 0, 1);
                var w = a.easing === 'smoothstep' ? (u * u * (3 - 2 * u)) : u;
                if (a.easing === 'cubic' && n >= 2) {
                    var p0 = keys[Math.max(0, idx - 1)], p3 = keys[Math.min(n - 1, idx + 2)];
                    outX = catmullRom(kx(p0), ax, bx, kx(p3), u);
                    outY = catmullRom(ky(p0), ay, by, ky(p3), u);
                    outZ = clamp(catmullRom(p0.zoom, a.zoom, b.zoom, p3.zoom, u), 0.08, 4);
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
            keys.push({ sourceMs: Math.round(mk.t), x: Math.round(x), y: Math.round(y), zoom: clamp(zoom, 0.25, 2.2), easing: 'smoothstep', cut: k > 0 && (mk.t - chosen[k - 1].t) > 7000, followCam: true });
        }
        return keys;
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

    function validateCineProject(raw: unknown, maxDurMs: number): RsCineProject | null {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var s = JSON.stringify(raw);
        if (!s || s.length > MAX_PROJECT_BYTES) return null;
        var o = raw as Record<string, unknown>;
        if (Number(o.v) !== 1) return null;
        var dur = Math.max(1000, Math.round(clamp(Number(o.recDurMs || maxDurMs || 60000), 1000, 36000000)));
        var proj = makeDefaultProject(typeof o.recId === 'string' ? o.recId : 'replay', dur);
        proj.inMs = Math.round(clamp(Number(o.inMs ?? 0), 0, dur));
        proj.outMs = Math.round(clamp(Number(o.outMs ?? Math.min(dur, MAX_EXPORT_MS)), proj.inMs + 200, dur));
        if (Array.isArray(o.cameraTrack)) {
            var ck: RsCineCameraKey[] = [];
            for (var i = 0; i < o.cameraTrack.length && ck.length < MAX_CAM_KEYS; i++) {
                var item = o.cameraTrack[i] as Record<string, unknown>;
                if (!item || typeof item !== 'object') continue;
                var sm = Math.round(clamp(Number(item.sourceMs), 0, dur));
                var x = Number(item.x), y = Number(item.y), z = Number(item.zoom);
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
                var ez = EASINGS.indexOf(item.easing as RsCineEasing) !== -1 ? (item.easing as RsCineEasing) : 'smoothstep';
                ck.push({ sourceMs: sm, x: clamp(x, -100000, 100000), y: clamp(y, -100000, 100000), zoom: clamp(z, 0.08, 4), easing: ez, cut: !!item.cut, followCam: !!item.followCam });
            }
            ck.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            proj.cameraTrack = ck;
        }
        if (Array.isArray(o.speedTrack)) {
            var sk: RsCineSpeedKey[] = [];
            for (var j = 0; j < o.speedTrack.length && sk.length < MAX_SPEED_KEYS; j++) {
                var si = o.speedTrack[j] as Record<string, unknown>;
                if (!si || typeof si !== 'object') continue;
                var t = Math.round(clamp(Number(si.sourceMs), 0, dur));
                var sp = clamp(Number(si.speed), 0.25, 4);
                sk.push({ sourceMs: t, speed: sp });
            }
            sk.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            proj.speedTrack = sk;
        }
        if (Array.isArray(o.overlays)) {
            var ov: RsCineOverlayItem[] = [];
            for (var k = 0; k < o.overlays.length && ov.length < MAX_OVERLAYS; k++) {
                var oi = o.overlays[k] as Record<string, unknown>;
                if (!oi || typeof oi !== 'object') continue;
                var txt = sanitizeText(oi.text, MAX_TEXT_LEN);
                if (!txt) continue;
                var stMs = Math.round(clamp(Number(oi.startMs), 0, dur));
                var enMs = Math.round(clamp(Number(oi.endMs ?? stMs + 2500), stMs + 100, dur));
                var kind: RsCineOverlayItem['kind'] = oi.kind === 'intro' || oi.kind === 'subtitle' ? oi.kind : 'title';
                ov.push({
                    id: sanitizeText(oi.id, 32) || ('ov-' + (k + 1)),
                    startMs: stMs,
                    endMs: enMs,
                    kind: kind,
                    text: txt,
                    subtext: sanitizeText(oi.subtext, MAX_TEXT_LEN),
                    fadeMs: Math.round(clamp(Number(oi.fadeMs ?? 300), 0, 2000))
                });
            }
            ov.sort(function (a, b) { return a.startMs - b.startMs; });
            proj.overlays = ov;
        }
        if (o.output && typeof o.output === 'object') {
            var out = o.output as Record<string, unknown>;
            if (typeof out.preset === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, out.preset)) {
                proj.output.preset = out.preset as RsCinePreset;
            }
            proj.output.fps = Number(out.fps) === 60 ? 60 : 30;
            proj.output.fit = out.fit === 'crop' ? 'crop' : 'contain';
            proj.output.letterbox = clamp(Number(out.letterbox ?? 0), 0, 2.5);
            proj.output.grade = GRADES.indexOf(out.grade as RsCineGrade) !== -1 ? (out.grade as RsCineGrade) : 'none';
            proj.output.hideHud = !!out.hideHud;
            proj.output.hideChat = !!out.hideChat;
            proj.output.hideNames = !!out.hideNames;
            proj.output.safeArea = out.safeArea !== false;
            proj.output.cropFocusX = clamp(Number(out.cropFocusX ?? 0.5), 0, 1);
            proj.output.cropFocusY = clamp(Number(out.cropFocusY ?? 0.5), 0, 1);
        }
        if (o.audio && typeof o.audio === 'object') {
            var au = o.audio as Record<string, unknown>;
            proj.audio.enabled = !!au.enabled;
            proj.audio.fileName = sanitizeText(au.fileName, 120);
            proj.audio.trimMs = Math.round(clamp(Number(au.trimMs ?? 0), 0, 3600000));
            proj.audio.fadeInMs = Math.round(clamp(Number(au.fadeInMs ?? 600), 0, 10000));
            proj.audio.fadeOutMs = Math.round(clamp(Number(au.fadeOutMs ?? 1200), 0, 10000));
            proj.audio.gain = clamp(Number(au.gain ?? 0.85), 0, 1.5);
            proj.audio.mute = !!au.mute;
            proj.audio.mixReplaySfx = !!au.mixReplaySfx;
        }
        return proj;
    }

    function canEnterCinematic(): { ok: boolean; reason: string } {
        var core = rsRef.core;
        if (!core || !core.REC) return { ok: false, reason: 'no_recording' };
        if (window.lmSessionType && window.lmSessionType() === 'live') return { ok: false, reason: 'live_play' };
        var lg = window.legendmod;
        if (lg && lg.play && !core.inReplay()) return { ok: false, reason: 'live_play' };
        var sp = window.spects;
        if (sp && sp.length && !core.inReplay()) {
            for (var i = 0; i < sp.length; i++) {
                if (sp[i] && sp[i].player && sp[i].playerCellIDs && sp[i].playerCellIDs.length) return { ok: false, reason: 'live_play' };
            }
        }
        if (window.LMPractice && window.LMPractice.on) return { ok: false, reason: 'practice' };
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
    var T = core.T, toast = core.toast;
    function TC(k: string, def: string): string {
        var full = 'modules.replaystudio.' + k;
        if (typeof window.lmT === 'function') {
            var out = window.lmT(full);
            if (out && out !== full) return out;
        }
        return def;
    }

    type CineMode = 'inactive' | 'editing' | 'preview' | 'exporting' | 'stopping';
    var stateMode: CineMode = 'inactive';
    var sessionGen = 1;
    var exportGen = 0;
    var curProj: RsCineProject | null = null;
    var undoStack: string[] = [];
    var redoStack: string[] = [];
    var hostEl: HTMLElement | null = null;
    var previewCv: HTMLCanvasElement | null = null;
    var previewRaf = 0;
    var localAudioBuf: AudioBuffer | null = null;
    var privacyCssEl: HTMLStyleElement | null = null;
    var savedStateBackup: { speed?: number | undefined; inMs?: number | null | undefined; outMs?: number | null | undefined; noNames?: boolean | undefined; hideChat?: boolean | undefined } | null = null;
    var statusText = '';
    var progressPct = 0;
    var taintedWarned = false;

    interface CineUiRefs {
        host: HTMLElement;
        emptyEl: HTMLDivElement;
        wrapEl: HTMLDivElement;
        warnEl: HTMLDivElement;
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
        pvBtn: HTMLButtonElement;
        exBtn: HTMLButtonElement;
        infoEl: HTMLSpanElement;
        canvasEl: HTMLCanvasElement;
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
        mime: string;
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
        map[curProj.recId] = curProj;
        var keys = Object.keys(map);
        while (keys.length > MAX_STORED_PROJECTS) { delete map[keys[0]]; keys.shift(); }
        window.lmUtil.lsSetJson(STORAGE_KEY, map);
    }

    function ensureProject(): RsCineProject | null {
        if (!core.REC) {
            var hadRec = curProj !== null;
            curProj = null;
            undoStack = [];
            redoStack = [];
            if (hadRec) {
                stopPreview();
                if (activeExport) cancelExport(TC('cineCancelled', 'Cancelled'));
            }
            return null;
        }
        var id = core.REC.key + ':' + core.REC.n;
        if (curProj && curProj.recId === id) return curProj;
        var switchedRec = curProj !== null;
        var map = loadStoredMap();
        curProj = map[id] ? validateCineProject(map[id], core.REC.endT) || makeDefaultProject(id, core.REC.endT) : makeDefaultProject(id, core.REC.endT);
        undoStack = [];
        redoStack = [];
        if (switchedRec) {
            stopPreview();
            if (activeExport) cancelExport(TC('cineCancelled', 'Cancelled'));
        }
        return curProj;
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
        paint();
    }

    function captureRuntimeBackup(): void {
        if (savedStateBackup) return;
        var ds = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
        savedStateBackup = {
            speed: core.P.speed,
            inMs: core.P.inMs,
            outMs: core.P.outMs,
            noNames: ds ? ds.noNames : undefined,
            hideChat: ds ? ds.hideChat : undefined
        };
    }

    function applyPrivacyMasks(on: boolean, cfg: RsCineOutputConfig | null): void {
        var ds = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
        if (on && cfg) {
            captureRuntimeBackup();
            window._lmReplayCinePrivacy = { hideNames: cfg.hideNames, hideChat: cfg.hideChat, hideHud: cfg.hideHud };
            if (ds) {
                if (cfg.hideNames) ds.noNames = true;
                if (cfg.hideChat) ds.hideChat = true;
            }
            if (cfg.hideHud || cfg.hideChat) {
                if (!privacyCssEl) {
                    privacyCssEl = document.createElement('style');
                    privacyCssEl.id = 'lm-cine-privacy-css';
                    document.head.appendChild(privacyCssEl);
                }
                var rules: string[] = [];
                if (cfg.hideHud) rules.push('#overlays-hud{opacity:0!important;pointer-events:none!important;}');
                if (cfg.hideChat) rules.push('#chat-box,#toast-container{opacity:0!important;pointer-events:none!important;}');
                privacyCssEl.textContent = rules.join('');
            }
        } else {
            window._lmReplayCinePrivacy = null;
            if (savedStateBackup && ds) {
                if (savedStateBackup.noNames !== undefined) ds.noNames = savedStateBackup.noNames;
                if (savedStateBackup.hideChat !== undefined) ds.hideChat = savedStateBackup.hideChat;
            }
            if (privacyCssEl) { privacyCssEl.remove(); privacyCssEl = null; }
        }
    }

    function restoreRuntimeState(shouldPause: boolean): void {
        window._lmReplayCineCam = null;
        applyPrivacyMasks(false, null);
        if (savedStateBackup) {
            if (savedStateBackup.inMs !== undefined) core.P.inMs = savedStateBackup.inMs;
            if (savedStateBackup.outMs !== undefined) core.P.outMs = savedStateBackup.outMs;
            if (savedStateBackup.speed !== undefined && Number.isFinite(savedStateBackup.speed)) core.setSpeed(savedStateBackup.speed, true);
            savedStateBackup = null;
        }
        if (shouldPause) core.pause();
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
            if (bg instanceof HTMLCanvasElement && bg.width > 0 && bg.height > 0 && !taintedWarned) {
                try {
                    var bgVp = computeOutputViewport(bg.width, bg.height, W, H, proj.output.fit, proj.output.cropFocusX, proj.output.cropFocusY);
                    ctx.drawImage(bg, bgVp.sx, bgVp.sy, bgVp.sw, bgVp.sh, bgVp.dx, bgVp.dy, bgVp.dw, bgVp.dh);
                } catch (eTaint) {
                    taintedWarned = true;
                    toast('warning', TC('cineTainted', 'External background asset skipped due to CORS'));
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

    function applyCameraOverrideForTime(proj: RsCineProject, srcMs: number): void {
        var lg = window.legendmod, dr = window.drawRender;
        if (!proj.cameraTrack.length) { window._lmReplayCineCam = null; return; }
        var fb = {
            x: dr && Number.isFinite(dr.camX) ? dr.camX : (lg && Number.isFinite(lg.viewX) ? lg.viewX : 0),
            y: dr && Number.isFinite(dr.camY) ? dr.camY : (lg && Number.isFinite(lg.viewY) ? lg.viewY : 0),
            zoom: dr && Number.isFinite(dr.scale) && dr.scale > 0 ? dr.scale : 1
        };
        var bnd = lg && Number.isFinite(lg.mapMinX) && Number.isFinite(lg.mapMaxX) && lg.mapMaxX > lg.mapMinX
            ? { minX: lg.mapMinX, maxX: lg.mapMaxX, minY: lg.mapMinY, maxY: lg.mapMaxY }
            : null;
        var cam = evaluateCameraAt(proj.cameraTrack, srcMs, fb, bnd);
        window._lmReplayCineCam = cam.active ? { x: cam.x, y: cam.y, zoom: cam.zoom } : null;
    }

    function stopPreview(): void {
        var wasPreview = stateMode === 'preview' || !!previewRaf;
        if (previewRaf) { cancelAnimationFrame(previewRaf); previewRaf = 0; }
        if (wasPreview) restoreRuntimeState(true);
        if (stateMode === 'preview') stateMode = 'editing';
    }

    function cancelExport(reason?: string): void {
        var exp = activeExport;
        activeExport = null;
        exportGen++;
        if (exp) {
            exp.cancelled = true;
            if (exp.raf) cancelAnimationFrame(exp.raf);
            if (exp.timeoutTimer) clearTimeout(exp.timeoutTimer);
            try { exp.rec.ondataavailable = null; exp.rec.onstop = null; exp.rec.onerror = null; } catch (e) { }
            try { if (exp.rec.state !== 'inactive') exp.rec.stop(); } catch (eS) { }
            exp.stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (eT) { } });
            if (exp.audioSrc) { try { exp.audioSrc.stop(); exp.audioSrc.disconnect(); } catch (eA) { } }
            if (exp.audioCtx) { try { void exp.audioCtx.close(); } catch (eC) { } }
            restoreRuntimeState(true);
        } else {
            restoreRuntimeState(false);
        }
        if (stateMode === 'exporting' || stateMode === 'stopping') stateMode = core.REC ? 'editing' : 'inactive';
        progressPct = 0;
        if (reason) statusText = reason;
        paint();
    }

    function pickCineMime(): string {
        if (typeof MediaRecorder !== 'function') return '';
        var mimes = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        if (typeof MediaRecorder.isTypeSupported !== 'function') return 'video/webm';
        for (var i = 0; i < mimes.length; i++) {
            try { if (MediaRecorder.isTypeSupported(mimes[i])) return mimes[i]; } catch (e) { }
        }
        return '';
    }

    function startPreview(): void {
        var guard = canEnterCinematic();
        if (!guard.ok) { toast('warning', TC('cineBlockedLive', 'Exit live gameplay before cinematic preview')); return; }
        if (activeExport) return;
        var proj = ensureProject();
        if (!proj || !core.REC) return;
        stopPreview();
        stateMode = 'preview';
        applyPrivacyMasks(true, proj.output);
        if (core.P.inMs !== proj.inMs || core.P.outMs !== proj.outMs) {
            core.P.inMs = proj.inMs;
            core.P.outMs = proj.outMs;
        }
        core.seekTime(proj.inMs, true);
        var gen = sessionGen;
        var loop = function () {
            if (stateMode !== 'preview' || gen !== sessionGen || !canEnterCinematic().ok) {
                stopPreview();
                return;
            }
            var cur = core.tAt(core.shownPos());
            var spd = evaluateSpeedAt(proj!.speedTrack, cur);
            if (Math.abs(core.P.speed - spd) > 0.02) core.setSpeed(spd, true);
            applyCameraOverrideForTime(proj!, cur);
            if (previewCv) renderCompositeFrame(previewCv, proj!, cur, true);
            if (!core.P.ff && cur >= proj!.outMs) {
                stopPreview();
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
        if (!guard.ok) { toast('warning', TC('cineBlockedLive', 'Exit live gameplay before cinematic export')); return; }
        if (activeExport) return;
        var proj = ensureProject();
        if (!proj || !core.REC) return;
        if (typeof MediaRecorder !== 'function') { toast('warning', T('recNoSup')); return; }
        var mime = pickCineMime();
        if (!mime) { toast('warning', T('recNoSup')); return; }

        stopPreview();
        taintedWarned = false;
        var preset = PRESETS[proj.output.preset] || PRESETS['1080p'];
        var expCv = document.createElement('canvas') as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
        expCv.width = preset.w;
        expCv.height = preset.h;
        if (typeof expCv.captureStream !== 'function') { toast('warning', T('recNoSup')); return; }

        var stream: MediaStream;
        try { stream = expCv.captureStream(proj.output.fps); } catch (e) { toast('warning', T('recNoSup')); return; }

        var expAudioCtx: AudioContext | null = null;
        var expAudioSrc: AudioBufferSourceNode | null = null;
        if (proj.audio.enabled && !proj.audio.mute && localAudioBuf) {
            try {
                var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (Ctx) {
                    expAudioCtx = new Ctx();
                    var dest = expAudioCtx.createMediaStreamDestination();
                    var gNode = expAudioCtx.createGain();
                    var outDurS = Math.min(MAX_EXPORT_MS, Math.max(500, computeOutputDurationMs(proj.speedTrack, proj.inMs, proj.outMs))) / 1000;
                    var now = expAudioCtx.currentTime;
                    var targetGain = clamp(proj.audio.gain, 0, 1.5);
                    gNode.gain.setValueAtTime(0.0001, now);
                    if (proj.audio.fadeInMs > 0) gNode.gain.linearRampToValueAtTime(targetGain, now + Math.min(outDurS * 0.4, proj.audio.fadeInMs / 1000));
                    else gNode.gain.setValueAtTime(targetGain, now);
                    if (proj.audio.fadeOutMs > 0 && outDurS > 0.2) {
                        gNode.gain.setValueAtTime(targetGain, now + Math.max(0, outDurS - proj.audio.fadeOutMs / 1000));
                        gNode.gain.linearRampToValueAtTime(0.0001, now + outDurS);
                    }
                    expAudioSrc = expAudioCtx.createBufferSource();
                    expAudioSrc.buffer = localAudioBuf;
                    expAudioSrc.connect(gNode);
                    gNode.connect(dest);
                    var aTracks = dest.stream.getAudioTracks();
                    for (var ti = 0; ti < aTracks.length; ti++) stream.addTrack(aTracks[ti]);
                }
            } catch (eAu) {
                if (expAudioCtx) { try { void expAudioCtx.close(); } catch (eC) { } expAudioCtx = null; }
            }
        }

        var rec: MediaRecorder;
        try { rec = new MediaRecorder(stream, { mimeType: mime }); } catch (eRec) {
            stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (e2) { } });
            if (expAudioCtx) { try { void expAudioCtx.close(); } catch (e3) { } }
            toast('warning', T('recNoSup'));
            return;
        }

        var myGen = ++exportGen;
        var mySess = sessionGen;
        var outTotalMs = Math.min(MAX_EXPORT_MS, Math.max(500, computeOutputDurationMs(proj.speedTrack, proj.inMs, proj.outMs)));
        var chunks: BlobPart[] = [];
        stateMode = 'exporting';
        progressPct = 0;
        statusText = TC('cineExporting', 'Exporting...');
        applyPrivacyMasks(true, proj.output);

        var job = activeExport = {
            gen: myGen, rec: rec, stream: stream, canvas: expCv, raf: 0,
            audioCtx: expAudioCtx, audioSrc: expAudioSrc, timeoutTimer: 0, hiddenSince: 0, cancelled: false, mime: mime
        };

        rec.ondataavailable = function (ev) {
            if (!job.cancelled && job.gen === myGen && ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onerror = function () {
            if (job.gen === myGen) cancelExport(TC('cineExportFailed', 'Export failed'));
            toast('warning', T('recNoSup'));
        };
        rec.onstop = function () {
            if (job.cancelled || job.gen !== myGen || mySess !== sessionGen) return;
            stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (er) { } });
            if (job.audioSrc) { try { job.audioSrc.stop(); job.audioSrc.disconnect(); } catch (eAS) { } }
            if (job.audioCtx) { try { void job.audioCtx.close(); } catch (eAC) { } }
            restoreRuntimeState(true);
            activeExport = null;
            stateMode = 'editing';
            progressPct = 100;
            statusText = TC('cineDone', 'Export complete');
            paint();
            if (!chunks.length) return;
            var ext = mime.indexOf('mp4') !== -1 ? 'mp4' : 'webm';
            var blob = new Blob(chunks, { type: mime }), url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.download = 'LegendMod-cinematic-' + Date.now() + '.' + ext; // i18n-ok: filename
            a.href = url;
            a.style.display = 'none';
            try { document.body.appendChild(a); a.click(); } finally {
                a.remove();
                setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
            }
            toast('success', T('recSaved'));
        };

        core.P.inMs = proj.inMs;
        core.P.outMs = proj.outMs;
        core.seekTime(proj.inMs, true);
        var waitSeekStart = performance.now();
        var beginCapture = function () {
            if (job.cancelled || activeExport !== job || mySess !== sessionGen || !canEnterCinematic().ok) { cancelExport(); return; }
            if (core.P.ff) {
                if (performance.now() - waitSeekStart < 6000) {
                    job.raf = requestAnimationFrame(beginCapture);
                    return;
                }
                cancelExport(TC('cineExportFailed', 'Export failed'));
                toast('warning', T('recNoSup'));
                return;
            }
            try { rec.start(250); } catch (eSt) { cancelExport(); toast('warning', T('recNoSup')); return; }
            if (expAudioSrc && expAudioCtx) {
                try {
                    void expAudioCtx.resume();
                    expAudioSrc.start(expAudioCtx.currentTime, Math.max(0, proj!.audio.trimMs / 1000), outTotalMs / 1000);
                } catch (ePlay) { }
            }
            var tStart = performance.now();
            job.timeoutTimer = window.setTimeout(function () {
                if (activeExport === job && !job.cancelled) {
                    try { if (job.rec.state !== 'inactive') job.rec.stop(); } catch (e) { }
                }
            }, outTotalMs + 250);
            var tickFrame = function () {
                if (job.cancelled || activeExport !== job || mySess !== sessionGen || !canEnterCinematic().ok) {
                    cancelExport();
                    return;
                }
                if (document.hidden) {
                    if (!job.hiddenSince) job.hiddenSince = performance.now();
                    else if (performance.now() - job.hiddenSince > 1500) {
                        toast('warning', TC('cineTabHidden', 'Export cancelled: tab hidden'));
                        cancelExport(TC('cineTabHidden', 'Export cancelled: tab hidden'));
                        return;
                    }
                } else job.hiddenSince = 0;

                var elapsedOut = performance.now() - tStart;
                var srcMs = outputToSourceMs(proj!.speedTrack, proj!.inMs, proj!.outMs, Math.min(elapsedOut, outTotalMs));
                var spd = evaluateSpeedAt(proj!.speedTrack, srcMs);
                if (Math.abs(core.P.speed - spd) > 0.02) core.setSpeed(spd, true);
                applyCameraOverrideForTime(proj!, srcMs);
                renderCompositeFrame(expCv, proj!, srcMs, false);
                if (previewCv) renderCompositeFrame(previewCv, proj!, srcMs, true);
                progressPct = Math.min(99, Math.round((elapsedOut / outTotalMs) * 100));
                if (elapsedOut >= outTotalMs) {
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
        wrapEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:4px 0;';

        var warnEl = document.createElement('div');
        warnEl.style.cssText = 'padding:6px 8px;border-left:3px solid #f0ad4e;background:rgba(240,173,78,0.12);font-size:11px;';
        warnEl.textContent = TC('cineBlockedLive', 'Cinematic tools require a replay (exit live gameplay first).');
        wrapEl.appendChild(warnEl);

        /* Top bar: Preset, FPS, Fit, Grade, Letterbox */
        var row1 = document.createElement('div');
        row1.className = 'lm-rs-row lm-rs-scroll';
        var selPreset = document.createElement('select');
        (Object.keys(PRESETS) as RsCinePreset[]).forEach(function (k) {
            var o = document.createElement('option'); o.value = k; o.textContent = PRESETS[k].label;
            selPreset.appendChild(o);
        });
        selPreset.addEventListener('change', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.preset = selPreset.value as RsCinePreset; saveProject(); paint();
        });
        row1.appendChild(selPreset);

        var selFps = document.createElement('select');
        [30, 60].forEach(function (f) { var o = document.createElement('option'); o.value = String(f); o.textContent = f + ' fps'; selFps.appendChild(o); });
        selFps.addEventListener('change', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.fps = +selFps.value === 60 ? 60 : 30; saveProject(); paint();
        });
        row1.appendChild(selFps);

        var selFit = document.createElement('select');
        [['contain', 'Contain'], ['crop', 'Crop']].forEach(function (pair) { var o = document.createElement('option'); o.value = pair[0]; o.textContent = pair[1]; selFit.appendChild(o); });
        selFit.addEventListener('change', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.fit = selFit.value === 'crop' ? 'crop' : 'contain'; saveProject(); paint();
        });
        row1.appendChild(selFit);

        var selGrade = document.createElement('select');
        GRADES.forEach(function (g) { var o = document.createElement('option'); o.value = g; o.textContent = 'Look: ' + g; selGrade.appendChild(o); });
        selGrade.addEventListener('change', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo(); p.output.grade = selGrade.value as RsCineGrade; saveProject(); paint();
        });
        row1.appendChild(selGrade);

        var btnLetterbox = mkBtn('Full', 'Toggle cinema letterbox', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo();
            p.output.letterbox = p.output.letterbox > 0 ? 0 : 2.39;
            saveProject(); paint();
        });
        row1.appendChild(btnLetterbox);
        wrapEl.appendChild(row1);

        /* Privacy + Audio toggles */
        var rowPriv = document.createElement('div');
        rowPriv.className = 'lm-rs-row lm-rs-scroll';
        var mkFlag = function (lbl: string, setFn: (p: RsCineProject, b: boolean) => void): HTMLInputElement {
            var lb = document.createElement('label');
            var cb = document.createElement('input'); cb.type = 'checkbox';
            cb.addEventListener('change', function () {
                var p = ensureProject(); if (!p) return;
                pushUndo(); setFn(p, cb.checked); saveProject(); paint();
            });
            lb.appendChild(cb); lb.appendChild(document.createTextNode(lbl));
            rowPriv.appendChild(lb);
            return cb;
        };
        var cbHideHud = mkFlag(TC('cineHideHud', 'Hide HUD'), function (p, b) { p.output.hideHud = b; });
        var cbHideChat = mkFlag(TC('cineHideChat', 'Hide chat'), function (p, b) { p.output.hideChat = b; });
        var cbHideNames = mkFlag(TC('cineHideNames', 'Hide nicks'), function (p, b) { p.output.hideNames = b; });
        var cbSafeArea = mkFlag(TC('cineSafeGuide', 'Safe guides'), function (p, b) { p.output.safeArea = b; });

        var audInp = document.createElement('input'); audInp.type = 'file'; audInp.accept = 'audio/*'; audInp.style.display = 'none';
        audInp.addEventListener('change', function () {
            var f = audInp.files && audInp.files[0]; audInp.value = '';
            var p = ensureProject();
            if (!f || !p) return;
            var pickedName = f.name;
            f.arrayBuffer().then(function (buf) {
                var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (!Ctx) return;
                var tmp = new Ctx();
                tmp.decodeAudioData(buf).then(function (decoded) {
                    var latest = ensureProject(); if (!latest) return;
                    localAudioBuf = decoded;
                    latest.audio.enabled = true;
                    latest.audio.fileName = sanitizeText(pickedName, 80);
                    saveProject(); paint();
                }, function () { toast('warning', 'Audio decode failed'); }).finally(function () { try { void tmp.close(); } catch (e) { } });
            });
        });
        rowPriv.appendChild(audInp);
        var btnMusic = mkBtn(TC('cineAddMusic', '+ Music'), 'Import local audio file', function () { audInp.click(); });
        rowPriv.appendChild(btnMusic);
        var btnMute = mkBtn('Audio On', 'Toggle music mute', function () {
            var p = ensureProject(); if (!p) return;
            p.audio.mute = !p.audio.mute; saveProject(); paint();
        });
        rowPriv.appendChild(btnMute);
        wrapEl.appendChild(rowPriv);

        /* Timeline editing controls: Keyframes, Auto-cut, Auto-speed, Titles, Undo/Redo, JSON sidecar */
        var rowTrack = document.createElement('div');
        rowTrack.className = 'lm-rs-row lm-rs-scroll';
        rowTrack.appendChild(mkBtn(TC('cineAddCam', '+ Cam Key'), 'Add camera key at current playhead', function () {
            var p = ensureProject(); if (!p) return;
            pushUndo();
            var cur = core.tAt(core.shownPos()), dr = window.drawRender;
            p.cameraTrack.push({
                sourceMs: Math.round(cur),
                x: Math.round(dr && Number.isFinite(dr.camX) ? dr.camX : 0),
                y: Math.round(dr && Number.isFinite(dr.camY) ? dr.camY : 0),
                zoom: +(dr && dr.scale > 0 ? clamp(dr.scale, 0.2, 3) : 1).toFixed(2),
                easing: 'smoothstep'
            });
            p.cameraTrack.sort(function (a, b) { return a.sourceMs - b.sourceMs; });
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn('- Cam', 'Remove last camera key', function () {
            var p = ensureProject(); if (!p || !p.cameraTrack.length) return;
            pushUndo();
            p.cameraTrack.pop();
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(TC('cineAutoShots', 'Auto Shots'), 'Suggest camera keys from bookmarks', function () {
            var p = ensureProject(); if (!p || !core.REC) return;
            pushUndo();
            p.cameraTrack = generateAutoCutKeys(core.REC.marks, core.REC.side, core.REC.endT);
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn(TC('cineAutoRamp', 'Auto Ramp'), 'Generate highlight speed ramp (1x/4x)', function () {
            var p = ensureProject(); if (!p || !core.REC) return;
            pushUndo();
            p.speedTrack = generateAutoSpeedKeys(core.REC.marks, core.REC.endT);
            saveProject(); paint();
        }));
        var selOvKind = document.createElement('select');
        [['title', 'Title'], ['intro', 'Intro'], ['subtitle', 'Sub']].forEach(function (pair) {
            var o = document.createElement('option'); o.value = pair[0]; o.textContent = pair[1];
            selOvKind.appendChild(o);
        });
        rowTrack.appendChild(selOvKind);
        rowTrack.appendChild(mkBtn(TC('cineAddTitle', '+ Title'), 'Add plain-text title, team intro or subtitle at playhead', function () {
            var p = ensureProject(); if (!p) return;
            var cur = Math.round(core.tAt(core.shownPos()));
            var kind: RsCineOverlayItem['kind'] = selOvKind.value === 'intro' || selOvKind.value === 'subtitle' ? selOvKind.value : 'title';
            var txt = window.prompt ? window.prompt(TC('cineTitlePrompt', 'Title text (plain text):'), 'LEGEND') : 'LEGEND';
            var clean = sanitizeText(txt, MAX_TEXT_LEN);
            if (!clean) return;
            pushUndo();
            p.overlays.push({ id: 't-' + Date.now(), startMs: cur, endMs: Math.min(p.recDurMs, cur + 2500), kind: kind, text: clean, subtext: '', fadeMs: 300 });
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn('- Title', 'Remove last title card', function () {
            var p = ensureProject(); if (!p || !p.overlays.length) return;
            pushUndo();
            p.overlays.pop();
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn('Sync In/Out', 'Use current replay In/Out markers', function () {
            var p = ensureProject(); if (!p) return;
            var curIn = core.P.inMs !== null ? core.P.inMs : 0, curOut = core.P.outMs !== null ? core.P.outMs : p.recDurMs;
            var lo = Math.min(curIn, curOut), hi = Math.max(lo + 500, curOut);
            pushUndo();
            p.inMs = Math.round(clamp(lo, 0, p.recDurMs));
            p.outMs = Math.round(clamp(Math.min(hi, p.inMs + MAX_EXPORT_MS), p.inMs + 500, p.recDurMs));
            saveProject(); paint();
        }));
        rowTrack.appendChild(mkBtn('\u21b6', 'Undo', function () { applyUndo(false); }));
        rowTrack.appendChild(mkBtn('\u21b7', 'Redo', function () { applyUndo(true); }));

        var impJson = document.createElement('input'); impJson.type = 'file'; impJson.accept = '.json,.lmcine.json'; impJson.style.display = 'none';
        impJson.addEventListener('change', function () {
            var f = impJson.files && impJson.files[0]; impJson.value = '';
            var p = ensureProject();
            if (!f || !p || f.size > MAX_PROJECT_BYTES) return;
            f.text().then(function (t) {
                var parsed = validateCineProject(JSON.parse(t), core.REC ? core.REC.endT : 3600000);
                var latest = ensureProject();
                if (!parsed || !latest) { toast('error', T('badFile')); return; }
                pushUndo();
                parsed.recId = latest.recId;
                curProj = parsed;
                saveProject();
                paint();
            }, function () { toast('error', T('badFile')); });
        });
        rowTrack.appendChild(impJson);
        rowTrack.appendChild(mkBtn('Export JSON', 'Save .lmcine.json project', function () {
            var p = ensureProject(); if (!p) return;
            var blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob);
            var a = document.createElement('a'); a.download = 'LegendMod-project-' + Date.now() + '.lmcine.json'; a.href = url; a.style.display = 'none';
            try { document.body.appendChild(a); a.click(); } finally { a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000); }
        }));
        rowTrack.appendChild(mkBtn('Import JSON', 'Load .lmcine.json project', function () { impJson.click(); }));
        wrapEl.appendChild(rowTrack);

        /* Preview & Export bar + miniature compositor preview */
        var rowExp = document.createElement('div');
        rowExp.className = 'lm-rs-row lm-rs-scroll';
        var pvBtn = mkBtn(TC('cinePreview', 'Preview'), '', function () {
            if (stateMode === 'preview') { stopPreview(); paint(); } else startPreview();
        });
        rowExp.appendChild(pvBtn);

        var exBtn = mkBtn(TC('cineExportVideo', 'Export Video'), '', function () {
            if (activeExport) cancelExport(TC('cineCancelled', 'Cancelled'));
            else startExport();
        });
        rowExp.appendChild(exBtn);

        var infoEl = document.createElement('span');
        infoEl.className = 'lm-rs-dim';
        infoEl.style.marginLeft = '6px';
        rowExp.appendChild(infoEl);
        wrapEl.appendChild(rowExp);

        if (!previewCv) {
            previewCv = document.createElement('canvas');
            previewCv.style.cssText = 'width:100%;max-height:170px;object-fit:contain;background:#07090e;border-radius:4px;border:1px solid rgba(255,255,255,0.12);';
        }
        wrapEl.appendChild(previewCv);
        host.appendChild(wrapEl);

        return {
            host: host, emptyEl: emptyEl, wrapEl: wrapEl, warnEl: warnEl,
            selPreset: selPreset, selFps: selFps, selFit: selFit, selGrade: selGrade,
            btnLetterbox: btnLetterbox, cbHideHud: cbHideHud, cbHideChat: cbHideChat,
            cbHideNames: cbHideNames, cbSafeArea: cbSafeArea, btnMusic: btnMusic, btnMute: btnMute,
            pvBtn: pvBtn, exBtn: exBtn, infoEl: infoEl, canvasEl: previewCv
        };
    }

    function mount(host: HTMLElement): void {
        hostEl = host;
        if (!uiRefs || uiRefs.host !== host) uiRefs = buildUi(host);
        if (stateMode === 'inactive') stateMode = 'editing';
        paint();
    }

    function paint(): void {
        if (!hostEl) return;
        if (!uiRefs || uiRefs.host !== hostEl) uiRefs = buildUi(hostEl);
        var ui = uiRefs;
        var guard = canEnterCinematic();
        var proj = ensureProject();
        if (!proj) {
            ui.emptyEl.style.display = '';
            ui.wrapEl.style.display = 'none';
            return;
        }
        ui.emptyEl.style.display = 'none';
        ui.wrapEl.style.display = 'flex';
        ui.warnEl.style.display = guard.ok ? 'none' : '';

        var act = typeof document !== 'undefined' ? document.activeElement : null;
        if (act !== ui.selPreset && ui.selPreset.value !== proj.output.preset) ui.selPreset.value = proj.output.preset;
        if (act !== ui.selFps && ui.selFps.value !== String(proj.output.fps)) ui.selFps.value = String(proj.output.fps);
        if (act !== ui.selFit && ui.selFit.value !== proj.output.fit) ui.selFit.value = proj.output.fit;
        if (act !== ui.selGrade && ui.selGrade.value !== proj.output.grade) ui.selGrade.value = proj.output.grade;
        ui.btnLetterbox.textContent = proj.output.letterbox > 0 ? '2.39:1' : 'Full';

        ui.cbHideHud.checked = proj.output.hideHud;
        ui.cbHideChat.checked = proj.output.hideChat;
        ui.cbHideNames.checked = proj.output.hideNames;
        ui.cbSafeArea.checked = proj.output.safeArea;

        ui.btnMusic.textContent = proj.audio.fileName ? '\u266b ' + proj.audio.fileName.slice(0, 16) : TC('cineAddMusic', '+ Music');
        ui.btnMute.style.display = proj.audio.enabled ? '' : 'none';
        ui.btnMute.textContent = proj.audio.mute ? 'Muted' : 'Audio On';

        ui.pvBtn.textContent = stateMode === 'preview' ? TC('cineStopPreview', 'Stop Preview') : TC('cinePreview', 'Preview');
        ui.pvBtn.disabled = !guard.ok || !!activeExport;
        ui.exBtn.textContent = activeExport ? TC('cineCancel', 'Cancel Export') + ' (' + progressPct + '%)' : TC('cineExportVideo', 'Export Video');
        ui.exBtn.disabled = !guard.ok && !activeExport;

        var outMs = computeOutputDurationMs(proj.speedTrack, proj.inMs, proj.outMs);
        ui.infoEl.textContent = 'Cam ' + proj.cameraTrack.length + ' \u00b7 Speed ' + proj.speedTrack.length + ' \u00b7 Titles ' + proj.overlays.length +
            ' \u00b7 Out ' + core.fmtTime(Math.min(MAX_EXPORT_MS, outMs)) + (statusText ? ' \u00b7 ' + statusText : '');
        renderCompositeFrame(ui.canvasEl, proj, core.tAt(core.shownPos()), true);
    }

    function onHide(): void {
        stopPreview();
        if (activeExport) cancelExport();
    }

    function onDispose(reason: string): void {
        sessionGen++;
        stopPreview();
        cancelExport();
        if (reason === 'left') stateMode = 'inactive';
    }

    window.addEventListener('pagehide', function () { onDispose('left'); });

    RS.cine = {
        _pure: pure,
        mount: mount,
        paint: paint,
        onDispose: onDispose,
        onHide: onHide,
        isBusy: function () { return stateMode === 'preview' || !!activeExport; },
        cancel: cancelExport
    };
})();
