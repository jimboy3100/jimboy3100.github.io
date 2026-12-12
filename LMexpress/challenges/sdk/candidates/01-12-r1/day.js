"use strict";
/* January 12: unpublished Multibox candidate. The multibox view below is a proposed
 * extension, NOT supplied by the existing SDK. Revision 2 requirements fail negotiation
 * today; no guessed cross-socket identity, no gameplay or SDK changes. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const caps = ['lifecycle', 'observe.consumption', 'observe.input', 'observe.units',
        'ownership', 'source.agario.live', 'world.interval', 'world.mass'];
    const empty = () => ({ survival: 0, switches: 0, switchRoles: 0, transfers: 0, doubles: 0, legend: 0 });
    const limits = Object.freeze({ survival: 1, switches: 15, switchRoles: 3, transfers: 10, doubles: 10, legend: 1 });
    const keys = Object.keys(limits);
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid Multibox checkpoint');
        const p = empty(), r = raw;
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k])
                throw Error('Invalid counter ' + k);
            p[k] = v;
        }
        if ((p.switches === 0) !== (p.switchRoles === 0) || (p.switchRoles === 3 && p.switches < 2))
            throw Error('Invalid switch progress');
        return p;
    }
    function mask(p) {
        return (p.survival ? 1 : 0) | (p.switches >= 15 && p.switchRoles === 3 ? 2 : 0) |
            (p.transfers >= 10 ? 4 : 0) | (p.doubles >= 10 ? 8 : 0) | (p.legend ? 16 : 0);
    }
    function mass(v) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e9; }
    function project(f) {
        const v = f.multibox, o = f.observed, w = f.world;
        // The current SDK only reports P1's cell attribution. Never count from partial views.
        if (!v || v.complete !== true || (v.mode !== 'agario.ffa' && v.mode !== 'agario.experimental') ||
            !A.validOwnership(f) || !w || !o || o.incomplete.length || !o.units)
            return null;
        const dt = w.intervalMs;
        if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0 || dt > 1000 ||
            !mass(w.mass) || !Array.isArray(v.events) || v.events.length > 128 ||
            o.units.length < 1 || o.units.length > 32)
            throw Error('Invalid Multibox frame');
        const ids = new Set(), living = new Set();
        let earning = 0, focus = 0;
        for (const u of o.units) {
            if (!A.identity(u.life) || ids.has(u.life) || typeof u.input !== 'boolean' || typeof u.earning !== 'boolean' ||
                !['alive', 'dead', 'connecting', 'reconnecting', 'unknown'].includes(u.state) ||
                !Number.isSafeInteger(u.cells) || u.cells < 0 || u.cells > 16 || !mass(u.mass) ||
                (u.state === 'alive' && (u.cells < 1 || u.mass <= 0)))
                throw Error('Invalid unit');
            ids.add(u.life);
            if (u.state === 'alive')
                living.add(u.life);
            if (u.input) {
                if (u.state !== 'alive')
                    return null;
                focus++;
            }
            if (u.earning) {
                earning++;
                if (u.life !== f.localLife || u.mass !== w.mass || u.cells !== w.count)
                    throw Error('Invalid earning life');
            }
        }
        if (earning !== 1 || focus !== 1 || !living.has(f.localLife) ||
            living.size !== f.ownedLives.length || f.ownedLives.some(id => !living.has(id)))
            return null;
        let seq = 0, t = -1;
        const victims = new Set();
        for (const e of v.events) {
            if (!Number.isSafeInteger(e.seq) || e.seq <= seq || !Number.isFinite(e.t) || e.t < t || e.t < 0 || e.t > f.at)
                throw Error('Invalid event order');
            seq = e.seq;
            t = e.t;
            if (e.kind === 'switch') {
                if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to)
                    throw Error('Invalid switch');
            }
            else if (e.kind === 'capture') {
                if (!living.has(e.eater) || !A.identity(e.victim) || ids.has(e.victim) || victims.has(e.victim) ||
                    e.independent !== true || !mass(e.mass) || e.mass <= 0 || typeof e.split !== 'boolean')
                    throw Error('Invalid capture');
                victims.add(e.victim);
            }
            else if (e.kind === 'transfer') {
                if (!ids.has(e.donor) || !living.has(e.recipient) || e.donor === e.recipient || !mass(e.mass) || e.mass <= 0)
                    throw Error('Invalid transfer');
            }
            else
                throw Error('Unknown Multibox event');
        }
        return { at: f.at, stream: f.stream, dt, units: o.units, local: f.localLife, events: v.events };
    }
    class Machine {
        constructor(initial = empty()) {
            this.stream = '';
            this.pair = '';
            this.focus = '';
            this.prevAt = -1;
            this.lastEvent = 0;
            this.lastTime = -1;
            this.seen = new Set();
            this.saturated = false;
            this.hold = 0;
            this.holdRoles = 0;
            this.holdGood = false;
            this.kills = [0, 0];
            this.switched = null;
            this.transferred = [[], []];
            this.pending = [[], []];
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        resetContinuity() {
            this.pair = '';
            this.focus = '';
            this.prevAt = -1;
            this.hold = this.holdRoles = 0;
            this.holdGood = false;
            this.kills = [0, 0];
            this.switched = null;
            this.transferred = [[], []];
            this.pending = [[], []];
            // Retain bounded replay guards across same-stream gaps, never in durable storage.
        }
        acceptMask(f) {
            if (!f) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (this.stream !== f.stream) {
                this.resetContinuity();
                this.stream = f.stream;
                this.lastEvent = 0;
                this.lastTime = -1;
                this.seen.clear();
                this.saturated = false;
            }
            if (this.saturated)
                return mask(this.p);
            const main = f.units.find(u => u.life === f.local && u.state === 'alive');
            const other = f.units.find(u => u.life === this.pair && u.state === 'alive') ||
                f.units.filter(u => !u.earning && u.state === 'alive').sort((a, b) => a.life < b.life ? -1 : a.life > b.life ? 1 : 0)[0];
            const active = f.units.find(u => u.input);
            const priorAt = this.prevAt;
            let eventSeq = this.lastEvent, eventTime = this.lastTime;
            const freshVictims = [];
            for (const e of f.events) {
                if (e.seq <= eventSeq || e.t < eventTime || (priorAt >= 0 && e.t < priorAt))
                    throw Error('Replayed Multibox event');
                eventSeq = e.seq;
                eventTime = e.t;
                if (e.kind === 'capture') {
                    if (this.seen.has(e.victim))
                        throw Error('Duplicate captured cell');
                    freshVictims.push(e.victim);
                }
            }
            if (this.seen.size + freshVictims.length > 512) {
                this.resetContinuity();
                this.saturated = true;
                return mask(this.p);
            }
            // Validate focus transitions before changing progress. A missing switch is a continuity break.
            let expected = this.focus, validFocus = true;
            if (priorAt >= 0) {
                for (const e of f.events)
                    if (e.kind === 'switch') {
                        if (e.from !== expected)
                            validFocus = false;
                        expected = e.to;
                    }
                if (!active || expected !== active.life)
                    validFocus = false;
            }
            this.lastEvent = eventSeq;
            this.lastTime = eventTime;
            for (const v of freshVictims)
                this.seen.add(v);
            // Consume replay guards even on an unusable pair; those observations must not be replayed later.
            if (!main || !other || !active) {
                this.resetContinuity();
                return mask(this.p);
            }
            const good = main.mass >= 1000 && other.mass >= 1000;
            if (this.pair !== other.life || priorAt < 0 || f.dt === 0 || f.at - priorAt > 1000 ||
                f.dt > f.at - priorAt || !validFocus) {
                this.resetContinuity();
                this.pair = other.life;
                this.focus = active.life;
                this.prevAt = f.at;
                this.holdGood = good;
                return mask(this.p);
            }
            const role = (id) => id === main.life ? 0 : id === other.life ? 1 : -1;
            if (!good || !this.holdGood) {
                this.hold = 0;
                this.holdRoles = 0;
            }
            else
                this.hold = Math.min(180000, this.hold + f.dt);
            // Match oldest eligible events first. Each capture/transfer can be consumed only once.
            const expire = (q, now, window) => {
                let n = 0;
                while (n < q.length && now - q[n] > window)
                    n++;
                if (n)
                    q.splice(0, n);
            };
            const append = (q, at) => {
                // Conservative bounded fallback: discarding an oldest unmatched event can only lose credit.
                if (q.length === 512)
                    q.shift();
                q.push(at);
            };
            for (const e of f.events) {
                for (const q of this.transferred)
                    expire(q, e.t, 10000);
                for (const q of this.pending)
                    expire(q, e.t, 8000);
                if (e.kind === 'switch') {
                    const a = role(e.from), b = role(e.to);
                    this.switched = a >= 0 && b >= 0 ? { role: b, t: e.t } : null;
                }
                else if (e.kind === 'transfer') {
                    const a = role(e.donor), b = role(e.recipient);
                    if (a >= 0 && b >= 0 && a !== b && e.mass >= 500)
                        append(this.transferred[b], e.t);
                }
                else {
                    const i = role(e.eater);
                    if (i < 0)
                        continue;
                    if (good && this.holdGood)
                        this.holdRoles |= 1 << i;
                    this.kills[i] = Math.min(10, (this.kills[i] || 0) + 1);
                    const sw = this.switched;
                    if (e.split && sw && sw.role === i && e.t - sw.t <= 5000 && e.t >= sw.t) {
                        this.p.switches = Math.min(15, this.p.switches + 1);
                        this.p.switchRoles |= 1 << i;
                        this.switched = null;
                    }
                    if (e.mass >= 1000) {
                        const transfers = this.transferred[i];
                        if (transfers.length) {
                            transfers.shift();
                            this.p.transfers = Math.min(10, this.p.transfers + 1);
                        }
                        const partner = this.pending[(1 - i)];
                        if (partner.length) {
                            partner.shift();
                            this.p.doubles = Math.min(10, this.p.doubles + 1);
                        }
                        else
                            append(this.pending[i], e.t);
                    }
                }
            }
            if (this.hold >= 180000 && this.holdRoles === 3)
                this.p.survival = 1;
            if (main.mass >= 5000 && other.mass >= 5000 && main.mass + other.mass >= 30000 &&
                this.kills[0] >= 10 && this.kills[1] >= 10)
                this.p.legend = 1;
            this.holdGood = good;
            this.focus = active.life;
            this.prevAt = f.at;
            return mask(this.p);
        }
    }
    function objective(id, label, current, target) {
        return { id, label, current, target, done: current >= target, unit: 'count' };
    }
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-12', revision: 1, schema: 1, capabilities: caps,
        revisions: { 'observe.units': 2, 'observe.consumption': 2, 'observe.input': 2 },
        // All slots need reliable ownership, continuity and captures. The prospective
        // verified transfer/split/switch view is shared; no additional engine work here.
        slotCapabilities: [caps, caps, caps, caps, caps],
        restore, project, create: initial => new Machine(initial),
        objectives: (p, slot) => {
            switch (slot) {
                case 1: return [objective('survival', 'Complete the two-unit survival run', p.survival, 1)];
                case 2: return [objective('switches', 'Verified switch attacks', p.switches, 15),
                    objective('roles', 'Both unit roles strike', (p.switchRoles & 1 ? 1 : 0) + (p.switchRoles & 2 ? 1 : 0), 2)];
                case 3: return [objective('transfers', 'Transfer followed by capture', p.transfers, 10)];
                case 4: return [objective('doubles', 'Paired enemy captures', p.doubles, 10)];
                case 5: return [objective('legend', 'Complete the uninterrupted two-unit run', p.legend, 1)];
            }
        }
    }));
})();
