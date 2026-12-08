"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slotsFromMask = slotsFromMask;
function slotsFromMask(mask) { const out = []; for (let i = 0; i < 5; i++)
    if (mask & (1 << i))
        out.push((i + 1)); return out; }
