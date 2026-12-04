'use strict';
/* The one publisher of the classic and Node TypeScript generators (build-typescript.js publishProducts,
 * build-node-typescript.js). Every target is a portable repository-relative regular file with a snapshot
 * hash; changed bytes are staged next to their target, then the whole input/output snapshot (unchanged
 * outputs too) is revalidated before the renames and the full expected snapshot after them. Detects
 * observed drift; not a multi-file atomic transaction: a failure after a rename fails the build. */
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');

interface Product { output: string; bytes: string }
type Snapshot = ReadonlyMap<string, string | null>;
interface Target { rel: string; out: string; bytes: Buffer; next: string }
interface Prepared extends Target { tmp: string }

function missing(e: unknown): boolean {
    return typeof e === 'object' && e !== null && 'code' in e && (e as { code?: unknown }).code === 'ENOENT';
}
function digest(bytes: Buffer): string {
    return crypto.createHash('sha256').update(bytes).digest('hex');
}
function read(file: string): Buffer | null {
    try { return fs.readFileSync(file); } catch (e: unknown) { if (missing(e)) return null; throw e; }
}
function fingerprint(file: string): string | null {
    const bytes = read(file);
    return bytes === null ? null : digest(bytes);
}
function assertSnapshot(expected: Snapshot): void {
    const changed: string[] = [];
    for (const [file, hash] of expected) if (fingerprint(file) !== hash) changed.push(file);
    if (changed.length) throw Error('Snapshot changed during publication:\n' + changed.slice(0, 20).join('\n'));
}
function targetPath(root: string, realRoot: string, rel: string): string {
    if (!rel || rel.includes('\\') || path.isAbsolute(rel) ||
        rel.split('/').some(s => !s || s === '.' || s === '..' || /[:*?"<>|\x00-\x1f]/.test(s) ||
            /[. ]$/.test(s) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)))
        throw Error('Unsafe publication path: ' + rel);
    const out = path.join(root, rel), parent = path.dirname(out);
    const actual = path.relative(realRoot, fs.realpathSync(parent));
    const expected = path.relative(root, parent);
    const fold = (s: string): string => process.platform === 'win32' ? s.toLowerCase() : s;
    if (fold(actual) !== fold(expected)) throw Error('Aliased publication parent: ' + rel);
    try {
        if (!fs.lstatSync(out).isFile()) throw Error('Publication target is not a regular file: ' + rel);
    } catch (e: unknown) { if (!missing(e)) throw e; }
    return out;
}
function publishSnapshot(rootDir: string, products: readonly Product[], before: Snapshot): number {
    const root = path.resolve(rootDir), realRoot = fs.realpathSync(root);
    const targets: Target[] = [], seen = new Set<string>();
    const prepared: Prepared[] = [], changed: string[] = [];
    const expected = new Map(before);
    for (const p of products) {
        const out = targetPath(root, realRoot, p.output), key = out.toLowerCase();
        if (seen.has(key)) throw Error('Duplicate publication target: ' + p.output);
        seen.add(key);
        if (!before.has(out)) throw Error('Missing output snapshot: ' + p.output);
        const bytes = Buffer.from(p.bytes, 'utf8');
        targets.push({ rel: p.output, out, bytes, next: digest(bytes) });
    }
    try {
        // No real output is replaced until every temporary file has been prepared.
        for (const t of targets) {
            const old = read(t.out), prior = old === null ? null : digest(old);
            if (prior !== before.get(t.out)) throw Error('Output changed since snapshot: ' + t.rel);
            if (old?.equals(t.bytes)) continue;
            const tmp = t.out + '.lm-ts-tmp-' + process.pid;
            const fd = fs.openSync(tmp, 'wx');
            // Tracked immediately so a write/close failure is cleaned.
            prepared.push({ ...t, tmp });
            try { fs.writeFileSync(fd, t.bytes); } finally { fs.closeSync(fd); }
        }
        // The entire input/output snapshot after staging, identical (not staged) products included.
        for (const t of targets) targetPath(root, realRoot, t.rel);
        assertSnapshot(expected);
        for (const t of prepared) {
            targetPath(root, realRoot, t.rel);
            if (fingerprint(t.out) !== expected.get(t.out)) throw Error('Output changed before rename: ' + t.rel);
            if (fingerprint(t.tmp) !== t.next) throw Error('Temporary bytes changed: ' + t.rel);
            fs.renameSync(t.tmp, t.out);
            changed.push(t.rel);
            expected.set(t.out, t.next);
            console.log('generated:', t.rel);
        }
        // Input drift during the renames and every final byte; a failure here is NOT a rollback.
        for (const t of targets) targetPath(root, realRoot, t.rel);
        assertSnapshot(expected);
        return changed.length;
    } catch (e: unknown) {
        if (changed.length) console.error('Partially replaced outputs (do not release): ' + changed.join(', '));
        throw e;
    } finally {
        for (const t of prepared) {
            try { fs.unlinkSync(t.tmp); } catch (e: unknown) {
                if (!missing(e)) console.error('Temporary cleanup failed: ' + t.tmp + ': ' + (e instanceof Error ? e.message : String(e)));
            }
        }
    }
}

const api = { publishSnapshot };
export = api;
