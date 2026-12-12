"use strict";
/* January 11: unpublished. Strategy observations are a proposed capability, not a current SDK view. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = { captures: 15, escapes: 10, mass: 1, top: 2, crown: 1 };
    const keys = Object.keys(limits);
    const empty = () => ({ captures: 0, escapes: 0, mass: 0, top: 0, crown: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
            throw Error('Invalid strategy checkpoint');
        const p = empty();
        for (const k of keys) {
            const v = raw[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k])
                throw Error('Invalid strategy counter ' + k);
            p[k] = v;
        }
        // Two different teammates must qualify in one session, not across reloads.
        if (p.top === 1)
            p.top = 0;
        return p;
    }
    function mask(p) { return keys.reduce((m, k, i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0); }
    class January11 {
        constructor(p = empty()) {
            this.stream = '';
            this.high = 0;
            this.at = null;
            this.prior = new Map();
            this.speech = new Map();
            this.top = new Set();
            this.captures = new Set();
            this.escapes = new Set();
            this.held = new Map();
            this.p = restore(p);
        }
        snapshot() { return { ...this.p }; }
        resetContinuity() { this.at = null; this.prior.clear(); this.speech.clear(); this.top.clear(); this.held.clear(); }
        add(k) { this.p[k] = Math.min(limits[k], this.p[k] + 1); }
        acceptMask(f) {
            if (this.stream !== f.stream) {
                this.resetContinuity();
                this.stream = f.stream;
                this.high = 0;
                this.captures.clear();
                this.escapes.clear();
            }
            if (mask(this.p) === 31)
                return 31;
            const s = f.strategy;
            if (!f.eligible || !f.continuity || f.ownedLives.length !== 1 || !s || s.complete !== true || s.mapReady !== true || s.voiceConnected !== true) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!Number.isFinite(s.intervalMs) || s.intervalMs < 0 || s.intervalMs > 1000 || typeof s.boardFresh !== 'boolean' || !Array.isArray(s.members) || s.members.length > 32 || !Array.isArray(s.events) || s.events.length > 128 || !Array.isArray(s.spokenTo) || s.spokenTo.length > 32)
                throw Error('Invalid strategy view');
            const members = new Map(), lives = new Set(), ranks = new Set();
            for (const m of s.members) {
                if (!A.identity(m.id) || !A.independent(f, m.life) || members.has(m.id) || lives.has(m.life) || !Number.isFinite(m.mass) || m.mass <= 0 || m.mass > 1e9 || (m.rank !== null && (!Number.isInteger(m.rank) || m.rank < 1 || m.rank > 10000 || ranks.has(m.rank))))
                    throw Error('Invalid strategy member');
                members.set(m.id, m);
                lives.add(m.life);
                if (m.rank !== null)
                    ranks.add(m.rank);
            }
            for (const id of s.spokenTo)
                if (!members.has(id))
                    throw Error('Invalid voice recipient');
            let last = 0;
            for (const e of s.events) {
                if (!Number.isSafeInteger(e.seq) || e.seq <= last || !members.has(e.ally) || !A.identity(e.episode) || (e.kind !== 'capture' && e.kind !== 'escape'))
                    throw Error('Invalid strategy event');
                last = e.seq;
            }
            const dt = this.at === null ? 0 : f.at - this.at;
            const adjacent = dt > 0 && dt <= 1000 && s.intervalMs > 0 && s.intervalMs <= dt;
            if (!adjacent)
                this.resetContinuity();
            for (const [id, before] of this.prior) {
                if (members.get(id)?.life !== before.life) {
                    this.speech.delete(id);
                    this.held.delete(id);
                }
            }
            const heard = (id) => { const a = this.speech.get(id); return adjacent && a !== undefined && f.at - a <= 30000 && this.prior.get(id)?.life === members.get(id)?.life; };
            for (const e of s.events) {
                if (e.seq <= this.high)
                    continue;
                this.high = e.seq;
                if (!heard(e.ally))
                    continue;
                const k = e.kind === 'capture' ? 'captures' : 'escapes';
                const seen = e.kind === 'capture' ? this.captures : this.escapes;
                if (this.p[k] < limits[k] && !seen.has(e.episode)) {
                    seen.add(e.episode);
                    this.add(k);
                }
            }
            for (const [id, m] of members) {
                const b = this.prior.get(id);
                if (heard(id) && b) {
                    if (!this.p.mass && b.mass < 30000 && m.mass >= 30000)
                        this.add('mass');
                    if (this.p.top < 2 && s.boardFresh && b.rank !== null && b.rank > 5 && m.rank !== null && m.rank <= 5) {
                        this.top.add(id);
                        if (this.top.size >= 2) {
                            this.p.top = 2;
                            this.top.clear();
                        }
                    }
                    const crown = s.boardFresh && b.rank === 1 && m.rank === 1 && b.mass >= 100000 && m.mass >= 100000;
                    if (!this.p.crown && crown) {
                        const ms = (this.held.get(id) || 0) + s.intervalMs;
                        this.held.set(id, ms);
                        if (ms >= 300000) {
                            this.add('crown');
                            this.held.clear();
                        }
                    }
                    else
                        this.held.delete(id);
                }
                else
                    this.held.delete(id);
            }
            if (!s.boardFresh) {
                this.held.clear();
                for (const [id, m] of members)
                    members.set(id, { ...m, rank: null });
            }
            // Speech in the same frame cannot retroactively qualify an event.
            for (const id of s.spokenTo)
                this.speech.set(id, f.at);
            this.prior = members;
            this.at = f.at;
            return mask(this.p);
        }
    }
    const common = ['lifecycle', 'ownership', 'source.agario.party', 'party.ownership', 'observe.strategy-session'];
    const slots = [common.concat('observe.strategy-captures'), common.concat('observe.strategy-escapes'), common.concat('observe.strategy-mass'), common.concat('observe.strategy-rank'), common.concat('observe.strategy-mass', 'observe.strategy-rank')];
    const capabilities = Array.from(new Set(slots.flat()));
    const labels = ['Verified guided enemy captures', 'Verified guided escapes', 'Guided 30,000 mass milestone', 'Two guided top-five teammates', 'Five minutes at #1 and 100,000 mass'];
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-11', revision: 1, schema: 1, capabilities, slotCapabilities: slots, create: p => new January11(p), restore, project: f => f,
        objectives: (p, s) => { const k = keys[s - 1]; return [{ id: k, label: labels[s - 1], current: p[k], target: limits[k], done: p[k] >= limits[k], unit: 'count' }]; }
    }));
})();
