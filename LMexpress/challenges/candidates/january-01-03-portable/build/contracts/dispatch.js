"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
/** No calendar knowledge. Host negotiates once, sends complete messages only. */
function activate(def, offered, checkpoint) {
    if (def.version !== 1 || !/^\d{2}-\d{2}$/.test(def.date))
        throw Error('Unsupported day definition');
    const available = new Map();
    for (const c of offered) {
        if (!c.id || !Number.isSafeInteger(c.revision) || c.revision < 1 || available.has(c.id))
            throw Error('Invalid capability offer');
        available.set(c.id, c.revision);
    }
    const required = new Set();
    for (const c of def.requiredCapabilities) {
        if (!c.id || !Number.isSafeInteger(c.revision) || c.revision < 1 || required.has(c.id))
            throw Error('Invalid requirement');
        required.add(c.id);
        if ((available.get(c.id) ?? 0) < c.revision)
            throw Error('Missing capability ' + c.id);
    }
    const machine = def.create(checkpoint);
    let active = true;
    return Object.freeze({ date: def.date,
        wants: (capability) => active && required.has(capability),
        accept(message) { if (!active)
            return 0; try {
            const m = machine.acceptMask(message);
            if (!Number.isInteger(m) || m < 0 || m > 31)
                throw Error('Invalid mask');
            return m;
        }
        catch (e) {
            active = false;
            throw e;
        } },
        checkpoint: () => { if (!active)
            throw Error('Dispatcher inactive'); return machine.checkpoint(); },
        progress: (slot) => { if (!active)
            throw Error('Dispatcher inactive'); return machine.progress(slot); },
        stop: () => { if (active) {
            active = false;
            machine.resetContinuity();
        } }, });
}
