/* January 8, revision 1: unpublished cooperative candidate.
 * Pure rules. The proposed partyTeam view is NOT part of SDK contract 1.3.0.
 * A missing view never earns credit; party.ownership revision 2 is a release gate. */
(function () {
    'use strict';
    const A = DailyTrophies.authoring;
    const limits = Object.freeze({ brothers: 1, lifeline: 3, partners: 10, crown: 1, domination: 1 });
    const keys = Object.keys(limits);
    const empty = () => ({ brothers: 0, lifeline: 0, partners: 0, crown: 0, domination: 0 });
    function restore(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Invalid party checkpoint');
        const r = raw, p = empty();
        if (Object.keys(r).length !== keys.length)
            throw Error('Invalid party checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k])
                throw Error('Invalid party counter ' + k);
            p[k] = v;
        }
        return p;
    }
    function mask(p) { return keys.reduce((m, k, i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0); }
    function mass(n) { return Number.isFinite(n) && n >= 0 && n <= 1e9; }
    class January08 {
        constructor(initial = empty()) {
            this.stream = '';
            this.lastEvent = 0;
            this.terminalOverflow = false;
            this.prevFirst = false;
            this.saved = new Set();
            this.eliminated = new Set();
            this.prevAt = null;
            this.prevMembers = new Map();
            this.pair = new Map();
            this.recovery = new Map();
            this.joint = new Map();
            this.crown = new Map();
            this.top = false;
            this.topMs = 0;
            this.p = restore(initial);
        }
        snapshot() { return { ...this.p }; }
        add(k) { this.p[k] = Math.min(limits[k], this.p[k] + 1); }
        resetContinuity() {
            this.prevAt = null;
            this.prevMembers.clear();
            this.pair.clear();
            this.recovery.clear();
            this.joint.clear();
            this.crown.clear();
            this.top = false;
            this.topMs = 0;
            this.prevFirst = false;
            // Keep only the bounded, stream-local completed-life and event guards across gaps.
        }
        acceptMask(f) {
            if (this.stream !== f.stream) {
                this.resetContinuity();
                this.stream = f.stream;
                this.lastEvent = 0;
                this.saved.clear();
                this.eliminated.clear();
                this.terminalOverflow = false;
            }
            const w = f.world, o = f.observed, r = f.rank, team = f.partyTeam;
            const u = o?.units?.[0];
            // Current SDK frames never supply partyTeam. Do not infer identity from relay claims.
            if (!f.eligible || !f.continuity || !A.validOwnership(f) || f.ownedLives.length !== 1 ||
                !w || !r || !o || o.incomplete.length || o.units?.length !== 1 || !u || !u.earning ||
                u.life !== f.localLife || u.state !== 'alive' || u.cells !== w.count || !o.party ||
                o.party.mode !== ':party' || !o.party.token || !team || team.complete !== true) {
                this.resetContinuity();
                return mask(this.p);
            }
            if (!mass(w.mass) || !Number.isInteger(w.count) || w.count < 1 || w.count > 16 ||
                typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
                typeof team.boardFresh !== 'boolean' || !Array.isArray(team.members) || !Array.isArray(team.events) ||
                team.members.length < 1 || team.members.length > 64 || team.events.length > 128)
                throw Error('Invalid party evidence');
            const members = new Map(), ranks = new Set();
            for (const m of team.members) {
                if (!A.identity(m.life) || members.has(m.life) || !mass(m.mass) || m.mass <= 0 ||
                    (m.life !== f.localLife && !A.independent(f, m.life)) ||
                    (m.rank !== null && (!Number.isInteger(m.rank) || m.rank < 1 || m.rank > 10000 || ranks.has(m.rank))))
                    throw Error('Invalid party member');
                members.set(m.life, m);
                if (m.rank !== null)
                    ranks.add(m.rank);
            }
            const local = members.get(f.localLife);
            if (!local || local.mass !== w.mass)
                throw Error('Invalid local party member');
            const fresh = team.boardFresh && r.fresh && (local.rank === null ? r.rank === null : r.owner === f.localLife && r.rank === local.rank);
            // Validate the entire event batch before changing counters. Strict monotonic ordinals
            // reject transport duplicates and late replays; the future adapter must preserve them.
            let high = this.lastEvent;
            for (const e of team.events) {
                if (!Number.isSafeInteger(e.seq) || e.seq <= high || !mass(e.mass) || e.mass <= 0)
                    throw Error('Invalid party event');
                high = e.seq;
                if (e.kind === 'transfer') {
                    if (e.donor === e.recipient || !members.has(e.donor) || !members.has(e.recipient))
                        throw Error('Invalid transfer');
                }
                else if (e.kind === 'capture') {
                    if (!members.has(e.eater) || !A.independent(f, e.enemy) || members.has(e.enemy) || typeof e.eliminated !== 'boolean')
                        throw Error('Invalid capture');
                }
                else
                    throw Error('Unknown party event');
            }
            this.lastEvent = high;
            const dt = this.prevAt === null ? 0 : f.at - this.prevAt;
            const adjacent = dt > 0 && dt <= 2000 && w.intervalMs > 0 && w.intervalMs <= dt;
            if (!adjacent)
                this.resetContinuity();
            const allies = team.members.filter(m => m.life !== f.localLife);
            const live = new Set(allies.map(m => m.life));
            for (const id of this.pair.keys())
                if (!live.has(id))
                    this.pair.delete(id);
            for (const id of this.recovery.keys())
                if (!live.has(id))
                    this.recovery.delete(id);
            for (const id of this.crown.keys())
                if (!live.has(id))
                    this.crown.delete(id);
            if (!fresh) {
                this.crown.clear();
                this.top = false;
                this.topMs = 0;
            }
            if (this.p.brothers < limits.brothers) {
                for (const ally of allies) {
                    const before = this.prevMembers.get(ally.life), ownBefore = this.prevMembers.get(f.localLife);
                    const good = adjacent && !!before && !!ownBefore && before.mass >= 1000 && ownBefore.mass >= 1000 && ally.mass >= 1000 && local.mass >= 1000;
                    const held = good ? (this.pair.get(ally.life) || 0) + w.intervalMs : 0;
                    this.pair.set(ally.life, held);
                    if (held >= 300000)
                        this.add('brothers');
                }
            }
            for (const ally of allies) {
                const id = ally.life, attempt = this.recovery.get(id);
                if (attempt && f.at - attempt.at > 120000)
                    this.recovery.delete(id);
                if (this.p.lifeline < limits.lifeline && !this.saved.has(id) && !this.recovery.has(id) && ally.mass < 300 && (!this.prevMembers.has(id) || (this.prevMembers.get(id)?.mass ?? 0) >= 300))
                    this.recovery.set(id, { at: f.at, donated: 0 });
                if (fresh && local.rank === 1 && !this.prevFirst && !this.crown.has(id) && this.p.crown === 0)
                    this.crown.set(id, { at: f.at, donated: false });
                const handoff = this.crown.get(id);
                if (handoff && f.at - handoff.at > 300000)
                    this.crown.delete(id);
            }
            for (const [id, j] of this.joint) {
                if (j.local !== null && f.at - j.local > 60000)
                    j.local = null;
                if (j.ally !== null && f.at - j.ally > 60000)
                    j.ally = null;
                if (j.local === null && j.ally === null)
                    this.joint.delete(id);
            }
            for (const e of team.events) {
                if (adjacent && e.kind === 'transfer' && e.donor === f.localLife && this.prevMembers.has(e.recipient)) {
                    const rec = this.recovery.get(e.recipient);
                    // No credit for an attempt first discovered at the end of this packet.
                    if (rec && rec.at < f.at)
                        rec.donated = Math.min(1200, rec.donated + e.mass);
                    const handoff = this.crown.get(e.recipient);
                    if (handoff && handoff.at < f.at)
                        handoff.donated = true;
                }
                if (e.kind === 'capture' && this.p.partners < limits.partners && !this.terminalOverflow && !this.eliminated.has(e.enemy)) {
                    if (adjacent && this.prevMembers.has(e.eater)) {
                        let j = this.joint.get(e.enemy);
                        if (!j && this.joint.size < 256) {
                            j = { local: null, ally: null };
                            this.joint.set(e.enemy, j);
                        }
                        if (j) {
                            if (e.eater === f.localLife)
                                j.local = f.at;
                            else
                                j.ally = f.at;
                        }
                    }
                    // A proven terminal life never becomes a new opponent in this stream,
                    // including a terminal observation that did not earn credit.
                    if (e.eliminated) {
                        const j = this.joint.get(e.enemy);
                        if (this.eliminated.size >= 256) {
                            this.terminalOverflow = true;
                            this.joint.clear();
                        }
                        else {
                            this.eliminated.add(e.enemy);
                            if (adjacent && j && j.local !== null && j.ally !== null)
                                this.add('partners');
                            this.joint.delete(e.enemy);
                        }
                    }
                }
            }
            for (const ally of allies) {
                const id = ally.life, rec = this.recovery.get(id), handoff = this.crown.get(id);
                if (rec && ally.mass > 1500) {
                    if (adjacent && rec.donated >= 1200 && !this.saved.has(id) && this.p.lifeline < limits.lifeline) {
                        this.saved.add(id);
                        this.add('lifeline');
                    }
                    this.recovery.delete(id);
                }
                if (adjacent && fresh && ally.rank === 1 && handoff?.donated && this.p.crown === 0)
                    this.add('crown');
            }
            const top = fresh && local.rank !== null && local.rank <= 3 && ranks.has(1) && ranks.has(2) && ranks.has(3);
            this.topMs = top && this.top && adjacent ? this.topMs + w.intervalMs : 0;
            if (this.topMs >= 60000 && this.p.domination === 0)
                this.add('domination');
            this.top = top;
            this.prevFirst = fresh && local.rank === 1;
            this.prevAt = f.at;
            this.prevMembers = members;
            return mask(this.p);
        }
    }
    const capabilities = ['observe.party', 'observe.units', 'ownership', 'party.ownership', 'rank.fresh', 'source.agario.party', 'world.interval', 'world.mass'];
    const names = ['Five-minute partnership', 'Verified teammate recoveries', 'Coordinated enemy eliminations', 'Verified crown handoff', 'One-minute top-three hold'];
    DailyTrophies.registerDay(A.defineGroupedDay({
        date: '01-08', revision: 1, schema: 1, capabilities, revisions: { 'party.ownership': 2 },
        create: initial => new January08(initial), restore, project: f => f,
        objectives: (p, s) => {
            const k = keys[s - 1], current = p[k], target = limits[k];
            return [{ id: k, label: names[s - 1], current, target, done: current >= target, unit: 'count' }];
        }
    }));
})();
