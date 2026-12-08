"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.January03 = exports.limits = exports.emptyProgress = void 0;
exports.restoreProgress = restoreProgress;
exports.objectives = objectives;
exports.completionMask = completionMask;
exports.satisfied = satisfied;
const completion_1 = require("../../contracts/completion");
const ownership_1 = require("../../contracts/ownership");
const CAP = 1000000000;
const KEYS = ['total', 'fast', 'giant', 'clean', 'triple', 'huge'];
const emptyProgress = () => ({ total: 0, fast: 0, giant: 0, clean: 0, triple: 0, huge: 0 });
exports.emptyProgress = emptyProgress;
function restoreProgress(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw Error('Invalid checkpoint');
    const r = raw, p = (0, exports.emptyProgress)();
    if (Object.keys(r).length !== KEYS.length)
        throw Error('Invalid fields');
    for (const k of KEYS) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > CAP)
            throw Error('Invalid ' + k);
        p[k] = v;
    }
    if (KEYS.some(k => p[k] > p.total) || p.clean !== p.total)
        throw Error('Inconsistent counters');
    return p;
}
exports.limits = Object.freeze({ fragment: 350, response: 300, normal: 1000, fast: 750, minEnemy: 2000 });
function objectives(p, slot) {
    const o = (id, label, target) => ({ id, label, current: p[id], target, done: p[id] >= target });
    switch (slot) {
        case 1: return [o('total', 'Verified tricksplits', 10)];
        case 2: return [o('fast', 'Tricksplits within 750 ms', 15)];
        case 3: return [o('giant', 'Targets 5,000+ and twice starting mass', 10)];
        case 4: return [o('clean', 'Flawless tricksplits', 25)];
        case 5: return [o('total', 'Verified tricksplits', 60), o('triple', 'Targets at least triple starting mass', 15), o('huge', 'Targets 10,000+', 10)];
    }
}
function completionMask(p) {
    return (p.total >= 10 ? 1 : 0) | (p.fast >= 15 ? 2 : 0) | (p.giant >= 10 ? 4 : 0) | (p.clean >= 25 ? 8 : 0) | (p.total >= 60 && p.triple >= 15 && p.huge >= 10 ? 16 : 0);
}
function satisfied(p) { return (0, completion_1.slotsFromMask)(completionMask(p)); }
const id = (s) => typeof s === 'string' && s.length > 0 && s.length <= 160;
const mass = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 1e9;
const time = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
function list(x, max) {
    if (!Array.isArray(x) || x.length > max)
        return false;
    for (let i = 0; i < x.length; i++)
        if (!id(x[i]) || x.indexOf(x[i]) !== i)
            return false;
    return true;
}
function validate(f) {
    if (!id(f.localLife) || !id(f.stream) || !Number.isSafeInteger(f.seq) || f.seq < 1 || typeof f.eligible !== 'boolean' || typeof f.continuous !== 'boolean' || !list(f.alive, 16) || !list(f.donorLeaves, 16) || !Array.isArray(f.events) || f.events.length > 256)
        throw Error('Invalid frame');
    for (const e of f.events) {
        if (!e || !time(e.lo) || !time(e.hi) || e.hi < e.lo)
            throw Error('Invalid time');
        switch (e.kind) {
            case 'begin':
                if (!id(e.attacker) || !id(e.donor) || !id(e.enemyOwner) || !id(e.target) || !id(e.root) || e.attacker === e.donor || e.attacker === e.enemyOwner || e.donor === e.enemyOwner || e.target === e.root || !mass(e.initialMass) || !mass(e.targetMass))
                    throw Error('Invalid begin');
                break;
            case 'donor-split':
                if (!id(e.owner) || !id(e.parent) || !list(e.children, 2) || e.children.length !== 2 || e.children.includes(e.parent))
                    throw Error('Invalid split');
                break;
            case 'jump':
                if (!id(e.owner) || !id(e.action) || !id(e.cell) || !mass(e.totalBefore) || !mass(e.cellMass) || e.cellMass > e.totalBefore)
                    throw Error('Invalid jump');
                break;
            case 'transfer':
                if (!id(e.victimOwner) || !id(e.eaterOwner) || !id(e.victim) || !id(e.eater) || !id(e.action) || e.victim === e.eater || !mass(e.mass) || typeof e.inJump !== 'boolean')
                    throw Error('Invalid transfer');
                break;
            case 'kill':
                if (!id(e.eaterOwner) || !id(e.victim) || !id(e.owner) || !id(e.eater) || !id(e.action) || e.victim === e.eater || !mass(e.mass) || !mass(e.eaterMass) || typeof e.inJump !== 'boolean')
                    throw Error('Invalid kill');
                break;
            case 'interference': break;
            default: throw Error('Unknown evidence');
        }
    }
}
function terminalLeaves(leaves) { for (const d of leaves.values())
    if (d !== 4)
        return false; return true; }
const within = (start, end, max) => end.hi - start.lo <= max;
class January03 {
    constructor(initial = (0, exports.emptyProgress)()) {
        this.a = null;
        this.stream = null;
        this.localLife = null;
        this.lastSeq = 0;
        this.lastTime = null;
        this.p = restoreProgress(initial);
    }
    snapshot() { return { ...this.p }; }
    resetContinuity() { this.a = null; this.lastTime = null; }
    accept(f) { return (0, completion_1.slotsFromMask)(this.acceptMask(f)); }
    acceptMask(f) {
        try {
            validate(f);
        }
        catch (err) {
            this.resetContinuity();
            throw err;
        }
        // seq is global for this evaluator instance, across life and connection transitions.
        if (f.seq <= this.lastSeq)
            return completionMask(this.p);
        if (this.stream !== f.stream || this.localLife !== f.localLife) {
            this.resetContinuity();
            this.stream = f.stream;
            this.localLife = f.localLife;
        }
        const gap = this.lastSeq !== 0 && f.seq !== this.lastSeq + 1;
        this.lastSeq = f.seq;
        if (!f.eligible || !f.continuous || gap || !(0, ownership_1.validOwnership)(f)) {
            this.resetContinuity();
            return completionMask(this.p);
        }
        // A complete atomic frame is validated before any durable progress is credited.
        for (const e of f.events) {
            // Overlapping intervals are allowed only because the adapter guarantees chronological order.
            if (this.lastTime && (e.lo < this.lastTime.lo || e.hi < this.lastTime.hi)) {
                this.resetContinuity();
                return completionMask(this.p);
            }
            this.lastTime = { lo: e.lo, hi: e.hi };
            if (e.kind === 'interference') {
                this.a = null;
                continue;
            }
            if (this.a?.kill) {
                this.a = null;
                continue;
            } // no extra maneuver event after kill in this transaction
            if (e.kind === 'begin') {
                this.a = null;
                if (e.attacker === f.localLife && (0, ownership_1.independent)(f, e.enemyOwner) && e.targetMass >= exports.limits.minEnemy && e.targetMass > e.initialMass) {
                    this.a = { attacker: e.attacker, donor: e.donor, enemyOwner: e.enemyOwner, target: e.target, initialMass: e.initialMass, targetMass: e.targetMass, begin: { lo: e.lo, hi: e.hi }, first: null, splitCount: 0, leaves: new Map([[e.root, 0]]), seen: new Set([e.root, e.target]), jump: null, transfers: 0, transferred: 0, kill: null };
                }
                continue;
            }
            const a = this.a;
            if (!a)
                continue;
            if (!within(a.begin, e, exports.limits.normal)) {
                this.a = null;
                continue;
            }
            switch (e.kind) {
                case 'donor-split': {
                    const depth = a.leaves.get(e.parent);
                    if (e.owner !== a.donor || depth === undefined || depth >= 4 || a.seen.has(e.children[0]) || a.seen.has(e.children[1]) || e.children[0] === a.jump?.cell || e.children[1] === a.jump?.cell || a.splitCount >= 15) {
                        this.a = null;
                        break;
                    }
                    if (!a.first) {
                        a.first = { lo: e.lo, hi: e.hi };
                        if (!within(a.begin, e, exports.limits.fragment)) {
                            this.a = null;
                            break;
                        }
                    }
                    if (!within(a.first, e, exports.limits.fragment)) {
                        this.a = null;
                        break;
                    }
                    a.leaves.delete(e.parent);
                    for (const child of e.children) {
                        a.leaves.set(child, depth + 1);
                        a.seen.add(child);
                    }
                    a.splitCount++;
                    break;
                }
                case 'jump':
                    if (e.owner !== f.localLife || e.owner !== a.attacker || !a.first || a.jump || a.seen.has(e.cell) || !within(a.first, e, exports.limits.response) || e.totalBefore >= a.targetMass || e.totalBefore > a.initialMass) {
                        this.a = null;
                        break;
                    }
                    a.jump = { action: e.action, cell: e.cell, before: e.totalBefore, mass: e.cellMass };
                    break;
                case 'transfer':
                    if (e.victimOwner !== a.donor || e.eaterOwner !== f.localLife || e.eaterOwner !== a.attacker || !a.jump || e.eater !== a.jump.cell || e.action !== a.jump.action || !e.inJump || a.leaves.get(e.victim) !== 4) {
                        this.a = null;
                        break;
                    }
                    a.leaves.delete(e.victim);
                    a.transfers++;
                    a.transferred += e.mass;
                    break;
                case 'kill': {
                    const j = a.jump;
                    // No other positive mass source is permitted. Entire pre-jump attacker mass is a
                    // conservative upper bound on what the jumping cell could have without donation.
                    // Integer mass rounding: allow at most one mass unit per observed transfer + 2.
                    if (e.eaterOwner !== f.localLife || e.eaterOwner !== a.attacker || !a.first || !j || e.action !== j.action || e.eater !== j.cell || !e.inJump || e.victim !== a.target || e.owner !== a.enemyOwner || !(0, ownership_1.independent)(f, e.owner) || a.splitCount !== 15 || a.transfers < 2 || a.leaves.size < 1 || a.transfers + a.leaves.size !== 16 || !terminalLeaves(a.leaves) || e.mass < exports.limits.minEnemy || e.mass <= Math.max(a.initialMass, j.before) || e.eaterMass <= e.mass || e.eaterMass > j.mass + a.transferred + a.transfers + 2 || !within(a.first, e, exports.limits.normal)) {
                        this.a = null;
                        break;
                    }
                    a.kill = { mass: e.mass, duration: e.hi - a.first.lo };
                    break;
                }
            }
        }
        const a = this.a;
        if (a) {
            // The adapter provides a complete post-commit donor leaf inventory and both life identities.
            // A retained donor fragment must survive the very packet containing the enemy eat.
            let inventoryOK = a.leaves.size === f.donorLeaves.length;
            if (inventoryOK)
                for (const leaf of a.leaves.keys())
                    if (!f.donorLeaves.includes(leaf)) {
                        inventoryOK = false;
                        break;
                    }
            if (a.attacker !== f.localLife || !(0, ownership_1.independent)(f, a.enemyOwner) || !f.alive.includes(a.attacker) || !f.alive.includes(a.donor) || !inventoryOK) {
                this.a = null;
                return completionMask(this.p);
            }
            if (a.kill) {
                const m = a.kill.mass, base = Math.max(a.initialMass, a.jump.before);
                const add = (k) => { this.p[k] = Math.min(CAP, this.p[k] + 1); };
                add('total');
                add('clean');
                if (a.kill.duration <= exports.limits.fast)
                    add('fast');
                if (m >= 5000 && m >= 2 * base)
                    add('giant');
                if (m >= 3 * base)
                    add('triple');
                if (m >= 10000)
                    add('huge');
                this.a = null;
            }
        }
        return completionMask(this.p);
    }
}
exports.January03 = January03;
