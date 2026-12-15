/* Builds the Legend Express extension packages from LMexpress/extension (one code base):
 *   LMexpress/LegendExpressExtension.zip          Chrome, Edge, Brave, Opera, Vivaldi (manifest as it is)
 *   LMexpress/LegendExpressExtension-firefox.zip  Firefox desktop and Android (manifest from firefoxManifest)
 * node developers/tools/packaging/extension-zip.js           write both packages
 * node developers/tools/packaging/extension-zip.js --check   compare a fresh build with the committed packages
 * The packages are reproducible: every file goes in with the bytes the repository holds (a text file stored
 * with LF is packed with LF even when core.autocrlf=true checked it out with CRLF), in sorted order, with one
 * fixed timestamp, so the same sources give the same bytes on every machine. */
import fs = require('fs');
import path = require('path');
import zlib = require('zlib');
import cp = require('child_process');

interface ExtensionManifest {
    version: string;
    background: {
        service_worker?: string;
        scripts?: string[];
    };
    browser_specific_settings?: {
        gecko: {
            id: string;
            strict_min_version: string;
            data_collection_permissions: { required: string[] };
        };
        gecko_android: { strict_min_version: string };
    };
    [k: string]: unknown;
}
interface ZipEntry {
    name: string;
    data: Buffer;
    mtime: Date;
}
interface ZipTarget {
    rel: string;
    entries: ZipEntry[];
}

const root = path.join(__dirname, '..', '..', '..');
const extRel = 'LMexpress/extension';
const extDir = path.join(root, extRel);
/* the one timestamp of every entry (UTC), so a build does not depend on checkout times or the time zone */
const ZIP_MTIME = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));

/* Firefox runs the background script as an event page (no extension service workers) and needs an
 * add-on id; the rest of the manifest and every file are the same */
function firefoxManifest(manifest: ExtensionManifest): ExtensionManifest {
    const m = JSON.parse(JSON.stringify(manifest)) as ExtensionManifest;
    m.background = { scripts: manifest.background.service_worker ? [manifest.background.service_worker] : [] };
    m.browser_specific_settings = {
        gecko: {
            id: 'legend-express@legendmod.ml',
            strict_min_version: '140.0',
            /* addons.mozilla.org asks every new add-on to declare its data collection: none */
            data_collection_permissions: { required: ['none'] }
        },
        gecko_android: { strict_min_version: '142.0' }
    };
    return m;
}

/* the package files: everything in the folder except what a browser writes there (_metadata) and dot files */
function packageFiles(dir: string, prefix: string): string[] {
    let out: string[] = [];
    for (const name of fs.readdirSync(dir).sort()) {
        if (name.startsWith('.') || name === '_metadata') continue;
        const full = path.join(dir, name), rel = prefix ? prefix + '/' + name : name;
        if (fs.statSync(full).isDirectory()) out = out.concat(packageFiles(full, rel));
        else if (!name.endsWith('.ts')) out.push(rel);
    }
    return out;
}

/* How git stores each tracked file: the index line endings (lf, crlf, mixed, none, -text) and the
 * attributes, from `git ls-files --eol` (empty without git) */
let eolCache: Map<string, { index: string; attr: string }> | null = null;
function repoEol(): Map<string, { index: string; attr: string }> {
    if (eolCache) return eolCache;
    const map = new Map<string, { index: string; attr: string }>();
    try {
        const out = cp.execFileSync('git', ['-C', root, 'ls-files', '-z', '--eol'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
        for (const line of out.split('\0')) {
            const m = /^i\/(\S*)\s+w\/\S*\s+attr\/(.*?)\s*\t(.+)$/.exec(line);
            if (m) map.set(m[3]!, { index: m[1]!, attr: m[2]! });
        }
    } catch (_e) { /* no git: every file is judged by its bytes */ }
    eolCache = map;
    return map;
}

/* A file's bytes as the repository holds them. Binary files and text stored with CRLF are taken as they
 * are; other text (LF in the index, or a new file without NUL bytes) has the CRLF of a core.autocrlf=true
 * checkout made LF again. */
function committedBytes(rel: string): Buffer {
    const data = fs.readFileSync(path.join(root, rel));
    const known = repoEol().get(rel);
    if (known && (/^(crlf|mixed|-text)$/.test(known.index) || /(^|\s)(-text|binary)(\s|$)/.test(known.attr))) return data;
    if (!known && data.includes(0)) return data;
    return Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
}

const crcTable = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
/* DOS date and time of an entry, read in UTC so the bytes do not follow the builder's time zone */
function dosTime(d: Date): { time: number; date: number } {
    return { time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
        date: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate() };
}

/* A plain zip (deflate, no folder entries), the files at its top level as the stores expect */
function zipBytes(entries: ZipEntry[]): Buffer {
    const parts: Buffer[] = [], central: Buffer[] = [];
    let offset = 0;
    for (const e of entries) {
        const name = Buffer.from(e.name, 'utf8'), data = e.data, packed = zlib.deflateRawSync(data, { level: 9 });
        const crc = crc32(data), t = dosTime(e.mtime);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
        local.writeUInt16LE(t.time, 10); local.writeUInt16LE(t.date, 12); local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
        const dir = Buffer.alloc(46);
        dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10);
        dir.writeUInt16LE(t.time, 12); dir.writeUInt16LE(t.date, 14); dir.writeUInt32LE(crc, 16);
        dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(name.length, 28);
        dir.writeUInt32LE(offset, 42);
        parts.push(local, name, packed);
        central.push(dir, name);
        offset += local.length + name.length + packed.length;
    }
    const centralBuf = Buffer.concat(central), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat(parts.concat([centralBuf, end]));
}
function writeZip(target: string, entries: ZipEntry[]): void {
    fs.writeFileSync(target, zipBytes(entries));
}

/* the entries of a zip (central directory order), each inflated from its local header */
function readZip(zip: Buffer): { name: string; data: Buffer }[] {
    const out: { name: string; data: Buffer }[] = [];
    let end = zip.length - 22;
    while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0) throw new Error('not a zip (no end of central directory)');
    for (let i = 0, p = zip.readUInt32LE(end + 16), n = zip.readUInt16LE(end + 10); i < n; i++) {
        const method = zip.readUInt16LE(p + 10), csize = zip.readUInt32LE(p + 20), nlen = zip.readUInt16LE(p + 28);
        const xlen = zip.readUInt16LE(p + 30), clen = zip.readUInt16LE(p + 32), off = zip.readUInt32LE(p + 42);
        const name = zip.toString('utf8', p + 46, p + 46 + nlen);
        const start = off + 30 + zip.readUInt16LE(off + 26) + zip.readUInt16LE(off + 28), raw = zip.subarray(start, start + csize);
        out.push({ name, data: method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw) });
        p += 46 + nlen + xlen + clen;
    }
    return out;
}

/* What differs between the zip a build gives and the committed one: missing, extra and changed entries,
 * or "(order, timestamps or packing)" when only the zip bytes differ. Empty when they are equal. */
function compareZip(built: Buffer, committed: Buffer | null): string[] {
    if (!committed) return ['(no committed zip)'];
    if (built.equals(committed)) return [];
    let have: { name: string; data: Buffer }[];
    try { have = readZip(committed); } catch (e) { return ['(unreadable committed zip: ' + (e instanceof Error ? e.message : String(e)) + ')']; }
    const want = readZip(built), haveMap = new Map(have.map((e) => [e.name, e.data]));
    const wantNames = new Set(want.map((e) => e.name));
    const diffs = want.filter((e) => !haveMap.has(e.name)).map((e) => e.name + ' (missing)')
        .concat(have.filter((e) => !wantNames.has(e.name)).map((e) => e.name + ' (not a package file)'))
        .concat(want.filter((e) => { const h = haveMap.get(e.name); return !!h && !h.equals(e.data); }).map((e) => e.name));
    return diffs.length ? diffs : ['(order, timestamps or packing)'];
}

/* the two packages, from the committed bytes of LMexpress/extension */
function extensionTargets(): { version: string; files: string[]; targets: ZipTarget[] } {
    const files = packageFiles(extDir, '');
    const chrome = files.map((rel): ZipEntry => ({ name: rel, data: committedBytes(extRel + '/' + rel), mtime: ZIP_MTIME }));
    const manifest = JSON.parse(committedBytes(extRel + '/manifest.json').toString('utf8')) as ExtensionManifest;
    const firefox = chrome.map((e) => e.name !== 'manifest.json' ? e
        : Object.assign({}, e, { data: Buffer.from(JSON.stringify(firefoxManifest(manifest), null, 4) + '\n', 'utf8') }));
    return { version: manifest.version, files, targets: [
        { rel: 'LMexpress/LegendExpressExtension.zip', entries: chrome },
        { rel: 'LMexpress/LegendExpressExtension-firefox.zip', entries: firefox }
    ] };
}

/* each target against its committed zip: the differences per zip (empty when every zip is current) */
function checkTargets(targets: ZipTarget[]): { rel: string; diffs: string[] }[] {
    return targets.map((t) => {
        const file = path.join(root, t.rel);
        return { rel: t.rel, diffs: compareZip(zipBytes(t.entries), fs.existsSync(file) ? fs.readFileSync(file) : null) };
    });
}
function reportCheck(results: { rel: string; diffs: string[] }[], rebuild: string): number {
    let bad = 0;
    for (const r of results) {
        if (!r.diffs.length) { console.log('ok   ' + r.rel + ' equals a fresh build'); continue; }
        bad++;
        console.log('FAIL ' + r.rel + ' differs from a fresh build: ' + r.diffs.join(', '));
    }
    if (bad) console.log('     rebuild: ' + rebuild);
    return bad ? 1 : 0;
}

function build(): void {
    const { version, files, targets } = extensionTargets();
    for (const t of targets) writeZip(path.join(root, t.rel), t.entries);
    console.log('Legend Express ' + version + ': ' + files.length + ' files -> ' + targets.map((t) => t.rel).join(', '));
}
function check(): number {
    return reportCheck(checkTargets(extensionTargets().targets), 'node developers/tools/packaging/extension-zip.js');
}
function main(argv: string[]): number {
    if (argv.includes('--check')) return check();
    build();
    return 0;
}

const api = { ZIP_MTIME, firefoxManifest, packageFiles, committedBytes, zipBytes, writeZip, readZip, compareZip, extensionTargets, checkTargets, reportCheck, build, check, main };
Object.assign(module.exports, api);
if (require.main === module) process.exitCode = main(process.argv.slice(2));
export = api;
