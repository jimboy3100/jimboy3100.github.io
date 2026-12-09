"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.January01 = exports.REC = exports.FRAG = exports.emptyProgress = void 0;
exports.restoreProgress = restoreProgress;
exports.objectives = objectives;
exports.completionMask = completionMask;
exports.satisfied = satisfied;
const completion_1 = require("../../contracts/completion");
const ownership_1 = require("../../contracts/ownership");
const emptyProgress = () => ({ growth5k: 0, growth10k: 0, peak: 0, enemyCells: 0, enemyMass: 0, cells100: 0, cells1000: 0, cells3000: 0, combatMass: 0, hostileLoss: 0, clean: 0, fragment: 0, recovery: 0, top10Ms: 0, top3Ms: 0, firstMs: 0, climbs: 0 });
exports.emptyProgress = emptyProgress;
exports.FRAG = [[4000, .85, 500], [6000, .85, 1000], [8000, .9, 1500], [10000, .9, 2000], [12000, .9, 3000]];
exports.REC = [[3000, .50, 1.10], [5000, .60, 1.10], [8000, .65, 1.10], [10000, .70, 1.20], [15000, .75, 1.20]];
const ATTACK_MS = 15000, MAX_GAP_MS = 2000;
// Only durable statistics are restored. No generic award ledger is owned here.
const caps = {
    growth5k: 5, growth10k: 3, peak: 1e9, enemyCells: 1e9, enemyMass: 1e12,
    cells100: 1e9, cells1000: 1e9, cells3000: 1e9, combatMass: 1e12,
    hostileLoss: 1e12, clean: 15, fragment: 5, recovery: 5,
    top10Ms: 86400000, top3Ms: 86400000, firstMs: 86400000, climbs: 10
};
const keys = Object.keys(caps);
function restoreProgress(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw Error('Invalid January 1 checkpoint');
    const r = raw, p = (0, exports.emptyProgress)();
    if (Object.keys(r).length !== keys.length)
        throw Error('Unexpected checkpoint fields');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > caps[k] || (!['peak', 'enemyMass', 'combatMass', 'hostileLoss', 'top10Ms', 'top3Ms', 'firstMs'].includes(k) && !Number.isSafeInteger(v)))
            throw Error('Invalid checkpoint field ' + k);
        p[k] = v;
    }
    if (p.cells3000 > p.cells1000 || p.cells1000 > p.cells100 || p.cells100 > p.enemyCells || p.combatMass > p.enemyMass || p.firstMs > p.top3Ms || p.top3Ms > p.top10Ms)
        throw Error('Inconsistent checkpoint');
    return p;
}
function objectives(p, slot) {
    const o = (id, value, target, unit = 'count') => ({ id, value, target, unit });
    switch (slot) {
        case 1: return [o('growth-lives', p.growth5k, 5), o('10k-lives', p.growth10k, 3), o('enemy-mass', p.enemyMass, 50000, 'mass'), o('enemy-cells', p.enemyCells, 100)];
        case 2: return [o('cells-100', p.cells100, 200), o('cells-1000', p.cells1000, 25), o('cells-3000', p.cells3000, 5), o('combat-mass', p.combatMass, 150000, 'mass'), o('clean-attacks', p.clean, 15), o('combat-efficiency', p.combatMass / Math.max(1, p.hostileLoss), 3, 'ratio')];
        case 3: return [o('fragmentation-cycles', p.fragment, 5)];
        case 4: return [o('recovery-cycles', p.recovery, 5)];
        case 5: return [o('top-ten', p.top10Ms, 5400000, 'ms'), o('top-three', p.top3Ms, 2700000, 'ms'), o('first-place', p.firstMs, 1200000, 'ms'), o('climbs', p.climbs, 10), o('peak', p.peak, 25000, 'mass'), o('enemy-mass', p.enemyMass, 250000, 'mass'), o('enemy-cells', p.enemyCells, 500)];
    }
}
// All structural checks run before any state changes. Ownership and mass facts are
// computed in the same pass, even if a later record makes the frame unusable.
function validate(f) {
    if (!f.life || !f.segment || !Number.isSafeInteger(f.seq) || f.seq < 0 || !Number.isFinite(f.at) || f.at < 0 || !Number.isSafeInteger(f.population) || f.population < 0 || !Number.isSafeInteger(f.rankEpoch) || (f.rank !== null && (!Number.isSafeInteger(f.rank) || f.rank < 1)))
        throw Error('Invalid frame header');
    if (!Number.isSafeInteger(f.ownBirths) || f.ownBirths < 0 || f.ownBirths > 4096)
        throw Error('Invalid births');
    if (f.own.length > 16 || f.eats.length > 4096)
        throw Error('Frame bounds');
    let owned = (0, ownership_1.validOwnership)(f) && f.life === f.localLife && (!f.rankFresh || f.rank === null || f.rankOwner === f.localLife);
    let mass = 0, enemyMass = 0, loss = 0, hasLoss = false, unknown = false;
    const ids = f.own.length > 1 ? new Set() : null;
    for (const c of f.own) {
        if (!c.id || ids?.has(c.id) || !Number.isFinite(c.mass) || c.mass <= 0)
            throw Error('Invalid owned entity');
        ids?.add(c.id);
        mass += c.mass;
        if (c.owner !== f.localLife)
            owned = false;
    }
    const victims = f.eats.length > 1 ? new Set() : null;
    for (const e of f.eats) {
        if (!e.victim || !e.eater || e.victim === e.eater || victims?.has(e.victim) || !Number.isFinite(e.mass) || e.mass <= 0 || e.mass > 1e9)
            throw Error('Invalid eat');
        victims?.add(e.victim);
        switch (e.kind) {
            case 'enemy':
                enemyMass += e.mass;
                if (owned && (e.eaterOwner !== f.localLife || !(0, ownership_1.independent)(f, e.victimOwner)))
                    owned = false;
                break;
            case 'loss':
                loss += e.mass;
                hasLoss = true;
                if (owned && (e.victimOwner !== f.localLife || !(0, ownership_1.independent)(f, e.eaterOwner)))
                    owned = false;
                break;
            case 'merge':
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife)
                    owned = false;
                break;
            case 'unknown-loss':
                unknown = hasLoss = true;
                if (e.victimOwner !== f.localLife || e.eaterOwner !== null)
                    owned = false;
                break;
            default: throw Error('Invalid eat');
        }
    }
    if (mass > 1e9 || !Number.isFinite(mass))
        throw Error('Invalid mass');
    return { mass, enemyMass, loss, hasLoss, unknown, owned };
}
function completionMask(p) {
    let mask = 0;
    if (p.growth5k >= 5 && p.growth10k >= 3 && p.enemyMass >= 50000 && p.enemyCells >= 100)
        mask |= 1;
    if (p.cells100 >= 200 && p.cells1000 >= 25 && p.cells3000 >= 5 && p.combatMass >= 150000 && p.clean >= 15 && p.combatMass >= 3 * p.hostileLoss)
        mask |= 2;
    if (p.fragment >= 5)
        mask |= 4;
    if (p.recovery >= 5)
        mask |= 8;
    if (p.top10Ms >= 5400000 && p.top3Ms >= 2700000 && p.firstMs >= 1200000 && p.climbs >= 10 && p.peak >= 25000 && p.enemyMass >= 250000 && p.enemyCells >= 500)
        mask |= 16;
    return mask;
}
function satisfied(p) { return (0, completion_1.slotsFromMask)(completionMask(p)); }
class January01 {
    constructor(initial = (0, exports.emptyProgress)()) {
        // Positive efficiency credits are provisional until the host certifies the
        // accounting segment has a complete loss record. Known losses are durable.
        this.combat = { cells100: 0, cells1000: 0, cells3000: 0, combatMass: 0, clean: 0 };
        this.combatOpen = false;
        this.prev = null;
        this.lastSeq = -1;
        this.life = null;
        this.clean = [];
        this.frag = null;
        this.rec = null;
        this.p = restoreProgress(initial);
    }
    snapshot() { return { ...this.p }; }
    pendingCombat() { return { ...this.combat }; }
    add(k, n) { this.p[k] = Math.min(caps[k], this.p[k] + n); }
    // Call only at an explicit host-certified end of an accounting segment.
    // A fault, unexplained loss, or missing final evidence must use false.
    closeCombatSegment(complete) {
        if (complete && this.combatOpen) {
            for (const k of ['cells100', 'cells1000', 'cells3000', 'combatMass', 'clean'])
                this.add(k, this.combat[k]);
        }
        this.combat = { cells100: 0, cells1000: 0, cells3000: 0, combatMass: 0, clean: 0 };
        this.combatOpen = false;
        this.clean = [];
        return satisfied(this.p);
    }
    // Called on connection, day, visibility, eligibility or packet fault boundary.
    resetContinuity() { this.closeCombatSegment(false); this.prev = null; this.clean = []; this.frag = null; this.rec = null; if (this.life) {
        this.life.startSmall = false;
        this.life.outside = false;
    } }
    accept(f) { return (0, completion_1.slotsFromMask)(this.acceptMask(f)); }
    acceptMask(f) {
        let facts;
        try {
            facts = validate(f);
        }
        catch (err) {
            this.resetContinuity();
            throw err;
        }
        if (f.seq <= this.lastSeq)
            return 0;
        this.lastSeq = f.seq;
        if (!f.eligible || !f.continuity || !facts.owned) {
            this.resetContinuity();
            return 0;
        }
        const old = this.prev;
        const newLife = this.life?.id !== f.life;
        if (newLife) {
            this.resetContinuity();
            this.life = { id: f.life, observedSpawn: f.spawnConfirmed, startSmall: f.spawnConfirmed && facts.mass <= 250 && f.own.length > 0, growthEnemy: 0, five: false, ten: false, outside: false, climb: false };
        }
        const L = this.life;
        const dt = old ? f.at - old.at : 0;
        const continuous = !!old && !newLife && old.segment === f.segment && dt >= 0 && dt <= MAX_GAP_MS && f.continuity && old.continuity;
        if (!continuous && !newLife)
            this.resetContinuity();
        const m = facts.mass, alive = f.own.length > 0;
        if (!this.combatOpen && (newLife ? f.spawnConfirmed : continuous))
            this.combatOpen = true;
        const prevMass = continuous && old ? old.mass : 0;
        const { hasLoss, unknown, loss, enemyMass } = facts;
        for (const e of f.eats) {
            if (e.kind === 'loss' || e.kind === 'unknown-loss')
                this.add('hostileLoss', e.mass);
            else if (e.kind === 'enemy') {
                this.add('enemyCells', 1);
                this.add('enemyMass', e.mass);
                if (this.combatOpen && e.mass >= 100) {
                    this.combat.cells100++;
                    this.combat.combatMass += e.mass;
                    if (e.mass >= 1000)
                        this.combat.cells1000++;
                    if (e.mass >= 3000)
                        this.combat.cells3000++;
                }
            }
        }
        this.p.peak = Math.max(this.p.peak, m);
        if (continuous)
            L.growthEnemy += enemyMass;
        if (alive && L.startSmall && !L.five && m >= 5000 && L.growthEnemy >= 2000) {
            L.five = true;
            this.add('growth5k', 1);
        }
        if (alive && L.observedSpawn && !L.ten && m >= 10000) {
            L.ten = true;
            this.add('growth10k', 1);
        }
        // Clean sequences are non-overlapping. Same-packet loss conservatively
        // disqualifies all candidate clean eats in that packet.
        if (!continuous || hasLoss || !alive)
            this.clean = [];
        if (continuous && this.combatOpen && !hasLoss && alive) {
            for (const e of f.eats) {
                if (e.kind !== 'enemy' || e.mass < 100)
                    continue;
                let expired = 0;
                while (expired < this.clean.length && f.at - this.clean[expired].at > 90000)
                    expired++;
                if (expired)
                    this.clean.splice(0, expired);
                this.clean.push({ at: f.at, mass: e.mass });
                if (this.clean.length >= 5) {
                    let sum = 0;
                    for (const x of this.clean)
                        sum += x.mass;
                    if (sum >= 2000) {
                        this.combat.clean++;
                        this.clean.length = 0;
                    }
                }
            }
        }
        // Fragment stage: every disappearance must be explained by an actual own merge.
        const stage = exports.FRAG[this.p.fragment];
        if (this.frag && stage) {
            const F = this.frag;
            let ok = continuous && alive && !hasLoss && f.ownBirths === 0;
            if (ok) {
                for (const e of f.eats) {
                    if (e.kind === 'enemy' && F.ids.size > 1 && F.ids.has(e.eater))
                        F.eaten += e.mass;
                    if (e.kind !== 'merge')
                        continue;
                    if (!F.ids.has(e.eater) || !F.ids.delete(e.victim)) {
                        ok = false;
                        break;
                    }
                    F.merges++;
                }
            }
            if (ok && f.own.length !== F.ids.size)
                ok = false;
            if (ok)
                for (const c of f.own)
                    if (!F.ids.has(c.id)) {
                        ok = false;
                        break;
                    }
            if (!ok)
                this.frag = null;
            else {
                if (f.own.length === 1) {
                    if (F.merges === 15 && m >= F.baseline * stage[1] && F.eaten >= stage[2])
                        this.p.fragment++;
                    this.frag = null;
                }
            }
        }
        const nextFrag = exports.FRAG[this.p.fragment];
        if (!this.frag && nextFrag && alive && !hasLoss && f.continuity && f.own.length === 16 && m >= nextFrag[0] && (!old || !continuous || old.count !== 16))
            this.frag = { baseline: m, ids: new Set(f.own.map(c => c.id)), eaten: 0, merges: 0 };
        // Recovery baseline is the mass immediately before the first hostile loss.
        // Each attack window is bounded; recovery itself can last the remainder of the life.
        const R = exports.REC[this.p.recovery];
        if (!continuous || !alive || unknown)
            this.rec = null;
        if (R && continuous && alive && !unknown) {
            if (!this.rec && loss > 0 && prevMass >= R[0])
                this.rec = { baseline: prevMass, at: f.at, lost: 0, low: null, eaten: 0 };
            const C = this.rec;
            if (C) {
                if (C.low === null) {
                    C.lost += loss;
                    if (f.at - C.at > ATTACK_MS)
                        this.rec = null;
                    else if (C.lost >= C.baseline * R[1] && m <= C.baseline * (1 - R[1]) + 1e-7) {
                        C.low = m;
                        C.eaten = 0;
                    }
                }
                else {
                    if (m < C.low) {
                        C.low = m;
                        C.eaten = 0;
                    }
                    else
                        C.eaten += enemyMass;
                    if (m >= C.baseline * R[2] - 1e-7 && C.eaten >= .4 * (m - C.low)) {
                        this.p.recovery++;
                        this.rec = null;
                    }
                }
            }
        }
        // Conservative rank accounting: two adjacent committed observations must agree,
        // with an unchanged rankEpoch proving no intermediate rank/eligibility transition.
        const rankOK = alive && f.rankFresh && f.rank !== null && f.population >= 10;
        if (rankOK && f.rank > 10)
            L.outside = true;
        if (rankOK && L.observedSpawn && f.rank === 1 && L.outside && !L.climb) {
            L.climb = true;
            this.add('climbs', 1);
        }
        if (continuous && old && rankOK && old.count && old.rankFresh && old.population >= 10 && old.rank === f.rank && old.rankEpoch === f.rankEpoch) {
            const rank = f.rank;
            if (rank <= 10)
                this.add('top10Ms', dt);
            if (rank <= 3)
                this.add('top3Ms', dt);
            if (rank === 1 && m >= 10000 && prevMass >= 10000)
                this.add('firstMs', dt);
        }
        this.prev = { segment: f.segment, at: f.at, mass: m, count: f.own.length, continuity: f.continuity, rankFresh: f.rankFresh, population: f.population, rank: f.rank, rankEpoch: f.rankEpoch };
        // A final death packet is not automatically a certified accounting end.
        // Host explicitly settles after processing it and before resetContinuity.
        if (!alive) {
            this.prev = null;
            this.frag = null;
            this.rec = null;
            this.clean = [];
            L.startSmall = false;
            L.outside = false;
        }
        return completionMask(this.p);
    }
}
exports.January01 = January01;
