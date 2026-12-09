"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineDay = defineDay;
const ownership_1 = require("./ownership");
/** Stateful candidate boundary. SDK discards a failed group and restores its last
 * valid checkpoint. No award/IO and no private engine dependencies here. */
function defineDay(h) {
    const caps = Object.freeze(h.capabilities.slice().sort().map(id => Object.freeze({ id, revision: 1 })));
    if (new Set(caps.map(x => x.id)).size !== caps.length)
        throw Error('Duplicate capabilities');
    return Object.freeze({ version: 1, date: h.date, revision: h.revision, schema: h.schema, requiredCapabilities: caps,
        create(cp) {
            if (cp && (cp.version !== 1 || cp.date !== h.date || cp.revision !== h.revision || cp.schema !== h.schema))
                throw Error('Incompatible checkpoint');
            const machine = h.create(cp ? h.restore(cp.data) : undefined);
            let lastSeq = -1, lastAt = -1, stream = null, life = null, failed = false;
            const reset = () => { machine.resetContinuity(); stream = null; life = null; };
            return Object.freeze({
                acceptMask(m) {
                    if (failed)
                        throw Error('Evaluator faulted');
                    try {
                        if (!m || m.version !== 1 || !(0, ownership_1.identity)(m.stream) || !(0, ownership_1.identity)(m.life) || !Number.isSafeInteger(m.seq) || m.seq < 1 || !Number.isFinite(m.at) || m.at < 0 || !(0, ownership_1.validOwnership)(m) || m.life !== m.localLife)
                            throw Error('Invalid canonical header');
                        if (m.seq <= lastSeq)
                            return 0;
                        if (m.at < lastAt)
                            throw Error('Clock reversed');
                        const gap = lastSeq >= 0 && m.seq !== lastSeq + 1;
                        const same = !gap && stream === m.stream && life === m.life;
                        lastSeq = m.seq;
                        lastAt = m.at;
                        if (!same)
                            reset();
                        if (m.kind === 'boundary') {
                            if (!['gap', 'life-end', 'reset', 'ineligible', 'combat-settled'].includes(m.reason))
                                throw Error('Unknown boundary');
                            const mask = m.reason === 'combat-settled' && same && m.complete === true && h.settle ? h.settle(machine, true) : 0;
                            reset();
                            return mask;
                        }
                        if (m.kind !== 'frame' || typeof m.eligible !== 'boolean' || typeof m.continuity !== 'boolean' || typeof m.spawnConfirmed !== 'boolean')
                            throw Error('Invalid canonical message');
                        if (!m.eligible || !m.continuity || gap) {
                            reset();
                            return 0;
                        }
                        stream = m.stream;
                        life = m.life;
                        const mask = machine.acceptMask(h.project(m));
                        if (!Number.isInteger(mask) || mask < 0 || mask > 31)
                            throw Error('Invalid mask');
                        return mask;
                    }
                    catch (e) {
                        failed = true;
                        reset();
                        throw e;
                    }
                },
                checkpoint() { if (failed)
                    throw Error('Evaluator faulted'); const data = h.restore(machine.snapshot()); if (JSON.stringify(data).length > 4096)
                    throw Error("Checkpoint too large"); return { version: 1, date: h.date, revision: h.revision, schema: h.schema, data }; },
                progress(slot) { if (failed)
                    throw Error('Evaluator faulted'); return h.objectives(machine.snapshot(), slot); },
                resetContinuity: reset,
            });
        },
    });
}
