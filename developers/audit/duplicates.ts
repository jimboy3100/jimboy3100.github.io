#!/usr/bin/env node
// Identical files: groups of tracked files with the same git blob id (same bytes as committed), the
// bytes the extra copies take, and which folder pairs hold the same file under the same name.
// Usage: node developers/audit/duplicates.js [repoDir] [--top N]
'use strict';
import path = require('path');

interface DupInputFile {
    path: string;
    blob: string;
    size: number;
}
interface DupGroup {
    blob: string;
    size: number;
    count: number;
    redundant: number;
    paths: string[];
}
interface FolderPair {
    pair: string;
    count: number;
    bytes: number;
}
type InventoryMod = typeof import('./inventory');

function duplicateGroups(inv: { files: readonly DupInputFile[] }): DupGroup[] {
    const by = new Map<string, { blob: string; size: number; paths: string[] }>();
    for (const f of inv.files) {
        if (!f.blob || !f.size) continue;
        let bucket = by.get(f.blob);
        if (!bucket) {
            bucket = { blob: f.blob, size: f.size, paths: [] };
            by.set(f.blob, bucket);
        }
        bucket.paths.push(f.path);
    }
    const groups: DupGroup[] = [];
    for (const g of by.values()) {
        if (g.paths.length < 2) continue;
        g.paths.sort();
        const count = g.paths.length;
        const redundant = g.size * (count - 1);
        groups.push({ blob: g.blob, size: g.size, count, redundant, paths: g.paths });
    }
    return groups.sort((a, b) => b.redundant - a.redundant || a.paths[0]!.localeCompare(b.paths[0]!));
}

/* same file, same name below two different folders (e.g. vanillaskins/x.png = lowresskins/x.png) */
function folderPairs(groups: readonly DupGroup[]): FolderPair[] {
    const pairs = new Map<string, FolderPair>();
    for (const g of groups) {
        for (let i = 0; i < g.paths.length; i++) {
            for (let j = i + 1; j < g.paths.length; j++) {
                const a = g.paths[i]!, b = g.paths[j]!;
                const ra = a.split('/'), rb = b.split('/');
                const da = ra.length > 1 ? ra[0]! : '.', db = rb.length > 1 ? rb[0]! : '.';
                const sameName = ra.slice(1).join('/') === rb.slice(1).join('/');
                const key = (da < db ? da + ' = ' + db : db + ' = ' + da) + (sameName ? ' (same path)' : '');
                let p = pairs.get(key);
                if (!p) { p = { pair: key, count: 0, bytes: 0 }; pairs.set(key, p); }
                p.count++; p.bytes += g.size;
            }
        }
    }
    return Array.from(pairs.values()).sort((a, b) => b.bytes - a.bytes);
}

const api = { duplicateGroups, folderPairs };
Object.assign(module.exports, api);

if (require.main === module) {
    const { inventory } = require('./inventory') as InventoryMod;
    const args = process.argv.slice(2);
    const ti = args.indexOf('--top');
    const top = ti >= 0 ? +args[ti + 1]! : 20;
    const repo = args.find((a, i) => a[0] !== '-' && args[i - 1] !== '--top') || path.resolve(__dirname, '..', '..');
    const groups = duplicateGroups(inventory(repo));
    const waste = groups.reduce((a, g) => a + g.redundant, 0);
    console.log(groups.length + ' groups of identical files, ' + groups.reduce((a, g) => a + g.count - 1, 0) +
        ' extra copies, ' + (waste / 1048576).toFixed(2) + ' MiB');
    groups.slice(0, top).forEach((g) => console.log((g.redundant / 1048576).toFixed(2).padStart(7) + ' MiB  ' + g.paths.join('  =  ')));
}
export = api;
