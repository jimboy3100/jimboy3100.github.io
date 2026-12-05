/* Small helpers the Node tests share (one copy each; duplication.js keeps the developers/tests
 * section free of clones):
 *   braceBlock(src, start, from?)   the code from `start` to the brace that closes its first block,
 *                                   every brace counted (also those in strings and comments)
 *   codeBlock(src, head, from?)     the same, braces in comments and strings skipped
 *   needBlock(src, head, file)      codeBlock, or an Error naming the file
 *   TestCell                        the fields and constructor of the game's cell class (ogarbasicassembly)
 *                                   for the stand-in cell classes of the tests
 *   advanceClock(clock, ms)         a virtual clock { now, timers, frames } moved on: its timers in time
 *                                   order and the animation frames every 16 ms
 * const { codeBlock } = require('./lib/test-helpers.js'); */
'use strict';

/* from `start` (searched from index `from`) to the brace that closes the first block that opens at or
 * after it, counting every brace; null when `start` is not found or the block does not close */
function braceBlock(src: string, start: string, from?: number): string | null {
    const i = src.indexOf(start, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    return null;
}

/* a function, method or statement: from `head` (searched from index `from`) to the brace that closes
 * the block opening at its last character or after it; braces in comments and strings are skipped.
 * null when `head` is not found or the block does not close */
function codeBlock(src: string, head: string, from?: number): string | null {
    const i = src.indexOf(head, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = src.indexOf('{', i + Math.max(0, head.length - 1)); k >= 0 && k < src.length; k++) {
        const ch = src[k], nx = src[k + 1];
        if (ch === '/' && nx === '/') { k = src.indexOf('\n', k); if (k < 0) return null; continue; }
        if (ch === '/' && nx === '*') { k = src.indexOf('*/', k + 2) + 1; if (k < 1) return null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; continue; }
        if (ch === '{') d++;
        else if (ch === '}' && !--d) return src.slice(i, k + 1);
    }
    return null;
}

/* codeBlock, or an Error: 'not found in <file>: <head>' or 'unclosed block: <head>' */
function needBlock(src: string, head: string, file: string): string {
    if (src.indexOf(head) < 0) throw new Error('not found in ' + file + ': ' + head);
    const b = codeBlock(src, head);
    if (b === null) throw new Error('unclosed block: ' + head);
    return b;
}

/* the fields and constructor of the game's cell class (ogarbasicassembly); a test's stand-in class
 * extends it with its own removeCell */
class TestCell<Id = number> {
    id: Id; x: number; y: number; size: number; color: string; isFood: boolean; isVirus: boolean;
    targetX: number; targetY: number; targetSize: number; isPlayerCell = false; targetNick = ''; skin: string | null = null;
    removed?: boolean;
    constructor(id: Id, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) {
        this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus;
        this.targetX = x; this.targetY = y; this.targetSize = size;
    }
}

interface ClockTimer {
    f: () => void;
    at: number;
}
/* a virtual clock: the time, the pending timers (in any order) and the requested animation frames */
interface FrameClock {
    now: number;
    timers: ClockTimer[];
    frames: Array<(now: number) => void>;
}
/* moves the clock on by ms: each timer runs at its time, the requested frames every 16 ms */
function advanceClock(c: FrameClock, ms: number): void {
    const end = c.now + ms;
    for (let g = 0; g < 100000 && c.now < end; g++) {
        c.timers.sort((x, y) => x.at - y.at);
        const nf = (Math.floor(c.now / 16) + 1) * 16, nt = c.timers.length ? c.timers[0].at : Infinity;
        c.now = Math.max(c.now, Math.min(nt, nf, end));
        if (c.timers.length && c.timers[0].at <= c.now) { c.timers.shift()!.f(); continue; }
        if (c.now === nf) { const f = c.frames; c.frames = []; f.forEach((cb) => cb(c.now)); }
    }
}

const api = { braceBlock, codeBlock, needBlock, TestCell, advanceClock };
export = api;
