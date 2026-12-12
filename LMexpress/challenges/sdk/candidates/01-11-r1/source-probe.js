"use strict";
/* Candidate-only Legend Mod source probe. Never supplies canonical strategy evidence by itself. */
const LMJanuary11Probe = (function () {
    'use strict';
    const finite = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
    function mapReady(h) {
        if (!h || h.reason !== '' || h.planned !== 15 || h.covering !== 15 || h.contributing !== 15 || h.missing !== 0 || !Array.isArray(h.perTile) || h.perTile.length !== 15)
            return false;
        const seen = new Set();
        for (const t of h.perTile) {
            if (!Number.isInteger(t.tile) || t.tile < 0 || t.tile >= 15 || seen.has(t.tile) || t.covers !== true || t.contributes !== true || !finite(t.worldAge) || t.worldAge > 1000 || !finite(t.camAge) || t.camAge > 3000)
                return false;
            seen.add(t.tile);
        }
        return true;
    }
    function current(m) {
        if (!m || m.mode !== 'speak' || !m.membershipConfirmed || !m.roster?.active || !m.roster.trusted || !m.roster.epoch || !Number.isSafeInteger(m.operation) || m.peers.size > 64)
            return null;
        const t = m.capture.track, s = m.txState;
        if (!t || t.kind !== 'audio' || t.readyState !== 'live' || !t.enabled || t.muted || !s.joined || !s.microphoneEnabled || s.muted || s.inputSuppressed || (s.pushToTalk && !s.keyHeld))
            return null;
        for (const [id, p] of m.peers) {
            const sender = p.sender;
            if (id !== m.roster.self && p.mode !== 'off' && p.pc.connectionState === 'connected' && sender?.track === t && typeof sender.getStats === 'function')
                return { mesh: m, epoch: m.roster.epoch, op: m.operation, peer: p, sender, track: t };
        }
        return null;
    }
    function same(a, b) {
        return !!a && !!b && a.mesh === b.mesh && a.epoch === b.epoch && a.op === b.op && a.peer === b.peer && a.sender === b.sender && a.track === b.track;
    }
    function facts(report, c) {
        if (!report || typeof report.values !== 'function' || typeof report.get !== 'function' || report.size > 256)
            return null;
        let outbound = null;
        for (const r of report.values()) {
            if (r.type === 'outbound-rtp' && (r.kind || r.mediaType) === 'audio') {
                if (outbound)
                    return null;
                outbound = r;
            }
        }
        if (!outbound || !outbound.mediaSourceId || !finite(outbound.bytesSent))
            return null;
        const src = report.get(outbound.mediaSourceId);
        if (!src || src.type !== 'media-source' || src.kind !== 'audio' || src.trackIdentifier !== c.track.id || !finite(src.totalAudioEnergy) || !finite(src.totalSamplesDuration))
            return null;
        return { source: src.id, outbound: outbound.id, energy: src.totalAudioEnergy, duration: src.totalSamplesDuration, bytes: outbound.bytesSent };
    }
    function create(host) {
        let previous = null, busy = false, generation = 0;
        const reset = () => { generation++; previous = null; };
        const no = (map, voice, reason) => ({ mapReady: map, voiceConnected: voice, audioActive: false, reason });
        async function sample() {
            if (busy)
                return no(false, false, 'busy');
            let map = false, c = null;
            try {
                map = mapReady(host.health());
                c = current(host.mesh());
            }
            catch {
                reset();
                return no(false, false, 'unavailable');
            }
            if (!map || !c) {
                reset();
                return no(map, !!c, !map ? 'map' : 'voice');
            }
            busy = true;
            const gen = generation;
            try {
                const started = host.now();
                const report = await c.sender.getStats();
                const now = host.now();
                if (gen !== generation)
                    return no(false, false, 'reset');
                if (!same(c, current(host.mesh())) || !mapReady(host.health()) || !finite(started) || !finite(now) || now < started || now - started > 750) {
                    reset();
                    return no(false, false, 'stale');
                }
                const data = facts(report, c);
                if (!data) {
                    reset();
                    return no(true, true, 'unsupported-stats');
                }
                const b = previous;
                previous = { ...c, ...data, at: now };
                if (!b || !same(b, c) || b.source !== data.source || b.outbound !== data.outbound)
                    return no(true, true, 'baseline');
                const elapsed = now - b.at, duration = data.duration - b.duration, energy = data.energy - b.energy, bytes = data.bytes - b.bytes;
                if (elapsed < 150 || elapsed > 1500 || duration < 0.15 || duration > elapsed / 1000 + 0.25 || energy < 0 || energy > duration || bytes <= 0)
                    return no(true, true, 'no-fresh-audio');
                // This is outgoing audio energy, not speech recognition or proof of reception.
                const active = Math.sqrt(energy / duration) >= 0.02;
                return { mapReady: true, voiceConnected: true, audioActive: active, reason: active ? 'audio-energy' : 'quiet' };
            }
            catch {
                reset();
                return no(false, false, 'stats-failed');
            }
            finally {
                busy = false;
            }
        }
        return { sample, reset };
    }
    // Explicitly opt-in, never starts a microphone, timer, network connection or collector.
    function fromWindow(w) {
        const x = w;
        return create({ health: () => typeof x.lmFullMapHealth === 'function' ? x.lmFullMapHealth() : null, mesh: () => x.LM?.voice?._room?.mesh ?? null, now: () => x.performance.now() });
    }
    return { create, fromWindow, mapReady };
})();
