"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.identity = void 0;
exports.validOwnership = validOwnership;
exports.independent = independent;
const identity = (x) => typeof x === 'string' && x.length > 0 && x.length <= 160;
exports.identity = identity;
function validOwnership(f) {
    const a = f.ownedLives;
    if (!(0, exports.identity)(f.localLife) || !Array.isArray(a) || a.length === 0 || a.length > 64)
        return false;
    let found = false;
    const seen = a.length > 8 ? new Set() : null;
    for (let i = 0; i < a.length; i++) {
        const owner = a[i];
        if (!(0, exports.identity)(owner))
            return false;
        if (seen) {
            if (seen.has(owner))
                return false;
            seen.add(owner);
        }
        else if (a.indexOf(owner) !== i)
            return false;
        if (owner === f.localLife)
            found = true;
    }
    return found;
}
function independent(f, owner) { return (0, exports.identity)(owner) && !f.ownedLives.includes(owner); }
