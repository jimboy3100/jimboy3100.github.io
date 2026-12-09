"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.identity = void 0;
exports.validOwnership = validOwnership;
exports.independent = independent;
const identity = (x) => typeof x === 'string' && x.length > 0 && x.length <= 160;
exports.identity = identity;
function validOwnership(f) {
    return (0, exports.identity)(f.localLife) && Array.isArray(f.ownedLives) && f.ownedLives.length > 0 && f.ownedLives.length <= 64 && f.ownedLives.every(exports.identity) && new Set(f.ownedLives).size === f.ownedLives.length && f.ownedLives.includes(f.localLife);
}
function independent(f, owner) { return (0, exports.identity)(owner) && !f.ownedLives.includes(owner); }
