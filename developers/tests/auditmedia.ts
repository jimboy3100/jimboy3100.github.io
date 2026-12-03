/* Deleted / moved / re-encoded media: developers/audit/manifest.json must be complete and true.
 * - every record has all fields; an approved deletion is really gone and what replaces it exists;
 * - "internalReferencesMigrated" media records: no tracked text file names the old path any more
 *   (as a path, a URL, or a relative name from a page in the same folder);
 * - re-encoded media keep what a player sees: the animated WebP that replaced a GIF has the GIF's
 *   size, frame count, total duration and loop.
 * - pictures re-encoded losslessly at their own address keep their size and bit depth;
 * - the audit's perceptual duplicates (PNG decoder) and runtime network recording (servedPaths);
 * - the audit's reference scan of inline handlers and its dynamicBases exceptions.
 * node developers/tests/auditmedia.js */
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');
import zlib = require('zlib');
import sourcePaths = require('./lib/source-paths');
const { execSync } = cp;
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

interface AuditRecord {
    oldPath: string;
    reason: string;
    canonicalPath: string | null;
    internalReferencesMigrated: boolean;
    legacyResolverSupported: boolean;
    externalUrlSupported: boolean;
    approvedForDeletion: boolean;
    deleted?: boolean;
    evidence?: string;
    movedTo?: string;
    base?: string;
    encBase?: string;
    simple?: boolean;
}
interface AuditManifest {
    records: AuditRecord[];
    evidence?: Record<string, string>;
}

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

const manPath = path.join(repo, 'developers', 'audit', 'manifest.json');
let man: AuditManifest | null = null;
try { man = JSON.parse(fs.readFileSync(manPath, 'utf8')) as AuditManifest; } catch (_e) { }
check('manifest.json parses and has a records list', !!(man && Array.isArray(man.records)));
if (!man || !Array.isArray(man.records)) process.exit(1);

const tracked = new Set(execSync('git ls-files', { cwd: repo, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(Boolean));
const BOOL = ['internalReferencesMigrated', 'legacyResolverSupported', 'externalUrlSupported', 'approvedForDeletion'] as const;
/* the evidence entry of an old public address retired by the 2026-11-29 move into LMexpress/ */
const RETIRED = 'public-url-retired';
const seen = new Set<string>();
man.records.forEach((r) => {
    const id = r && r.oldPath;
    check('record has oldPath, reason and the four flags: ' + id, typeof id === 'string' && !!id && typeof r.reason === 'string' && !!r.reason &&
        'canonicalPath' in r && (r.canonicalPath === null || typeof r.canonicalPath === 'string') && BOOL.every((k) => typeof r[k] === 'boolean'));
    check('oldPath listed once: ' + id, !seen.has(id));
    seen.add(id);
    /* an old public address retired by a move (owner decision 2026-11-30, evidence RETIRED): the old address
       is gone and not claimed as served, the file stays in the tree at movedTo, nothing is approved for
       deletion, and the mod maps the old name itself */
    const retired = r.evidence === RETIRED;
    if (retired) check('retired public address is gone, its file is at movedTo, not claimed as served or approved for deletion, the old name is mapped: ' + id,
        !!man!.evidence && typeof man!.evidence[RETIRED] === 'string' && typeof r.movedTo === 'string' && r.movedTo !== id &&
        tracked.has(r.movedTo) && !tracked.has(id) && !fs.existsSync(path.join(repo, id)) &&
        r.externalUrlSupported === false && r.approvedForDeletion === false && r.legacyResolverSupported === true);
    /* "deleted": false is an approved deletion not carried out yet (the manifest-driven deletion step removes it) */
    if (r.approvedForDeletion && r.deleted !== false) check('approved deletion is gone from the tree: ' + id, !tracked.has(id) && !fs.existsSync(path.join(repo, id)));
    if (r.deleted === false && !retired) check('approved deletion not carried out yet is still in the tree: ' + id, tracked.has(id));
    /* a file kept for its public URL must still be published */
    if (r.externalUrlSupported && !r.approvedForDeletion) check('kept for its public URL, still in the tree: ' + id, tracked.has(id));
    if (r.canonicalPath && !/^https:\/\//.test(r.canonicalPath)) {
        check('its replacement exists: ' + r.canonicalPath, tracked.has(r.canonicalPath) || fs.existsSync(path.join(repo, r.canonicalPath)));
    }
});

/* text that can name a file: pages, scripts, styles, data, docs, userscript headers */
const TEXT = /\.(html?|js|mjs|css|json|md|txt|xml|ps1|py|svg|webmanifest|yml)$|^[^.]+$/i;
const SKIP = /^LMexpress\/skins\/(vanilla|lowres)\//;
/* the registers of the deletions themselves (they name every deleted file on purpose), and the register
   of the public addresses kept for other sites (public-urls.json "compatibility" names the kept copy) */
const RECORDS = new Set(['developers/audit/manifest.json', 'developers/i18n/scan-config.json',
    'developers/tests/auditmedia.js', 'developers/audit/public-urls.json']);
/* the skin resolver's register, its generator input, its test and that test's recording of the old
   resolver's URLs (fixtures/diff-skinkinds.json: what the code before dd11c2e1c returned, old paths included) */
const RESOLVER = /^(LMexpress\/engine\/skinregistry\.js$|developers\/skins\/|developers\/tests\/skinresolver\.js$|developers\/tests\/fixtures\/diff-skinkinds\.json$)/;
const texts = [...tracked].filter((f) => TEXT.test(path.basename(f)) && !SKIP.test(f) && !RECORDS.has(f));
/* media files (pictures, videos, sounds); pages and scripts are checked by repo-integrity.js */
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|ico|svg|mp4|webm|mp3|ogg|wav)$/i;
const migrated = man.records.filter((r) => r.internalReferencesMigrated && MEDIA.test(r.oldPath));
/* a file name made of these characters is always cut out whole by NAME (the characters before it end a path) */
const NAME = /[A-Za-z0-9_%+~-][A-Za-z0-9_%+~.-]*\.(?:png|jpe?g|gif|webp|bmp|ico|svg|mp4|webm|mp3|ogg|wav)/gi;
const EXT = /\.(?:png|jpe?g|gif|webp|bmp|ico|svg|mp4|webm|mp3|ogg|wav)/gi;
/* each name cut out, and each start of it that ends in a media extension ("a.png" inside "a.png2.png") */
function namesIn(src: string): Set<string> {
    const out = new Set<string>();
    (src.match(NAME) || []).forEach((m) => { out.add(m); EXT.lastIndex = 0; let x: RegExpExecArray | null; while ((x = EXT.exec(m))) out.add(m.slice(0, x.index + x[0].length)); });
    return out;
}
const SIMPLE = /^[A-Za-z0-9_%+~-][A-Za-z0-9_%+~.-]*$/;
/* src.indexOf(s) >= 0 for a text s of the characters PATH that ends in a media extension, at most PATH_MAX
   long: an occurrence of s lies in one run of PATH characters and ends where an extension ends, so it is
   a suffix of that run cut there; the set holds every such suffix up to PATH_MAX characters */
const PATH = /^[A-Za-z0-9_%+~.\/-]+\.(?:png|jpe?g|gif|webp|bmp|ico|svg|mp4|webm|mp3|ogg|wav)$/i, PATH_MAX = 400;
function pathsIn(src: string): Set<string> {
    const set = new Set<string>(), RUN = /[A-Za-z0-9_%+~.\/-]+/g, X = new RegExp(EXT.source, 'gi');
    let m: RegExpExecArray | null, x: RegExpExecArray | null;
    while ((m = RUN.exec(src))) {
        X.lastIndex = 0;
        while ((x = X.exec(m[0]))) {
            const q = m[0].slice(0, x.index + x[0].length);
            for (let i = Math.max(0, q.length - PATH_MAX); i < q.length; i++) set.add(q.slice(i));
        }
    }
    return set;
}
{
    const n = namesIn('url(banners/a.png2.png) src="./b%20c.GIF" x=d.png?v=1 "e.f.jpg"');
    check('the name pre-filter cuts out every media name', ['a.png', 'a.png2.png', 'b%20c.GIF', 'd.png', 'e.f.jpg'].every((s) => n.has(s)));
}
migrated.forEach((r) => {
    r.base = path.basename(r.oldPath); r.encBase = encodeURIComponent(r.base);
    r.simple = SIMPLE.test(r.base) && SIMPLE.test(r.encBase);
});
const hits: Record<string, string[]> = {};
/* release notes written from the git history (developers/tools/changelog-releases.js) say which files a
   release removed: there only an address the page loads or links (src, href, content, url()) is a use */
const NOTES = new Set(['changelog.html', 'rss.xml']);
const isReleaseNote = (f: string): boolean => NOTES.has(f) || /^releases\/v\d{4}\.html$/.test(f);
if (migrated.length) {
    const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const loads = (src: string, p: string): boolean => new RegExp('(src|href|content)\\s*=\\s*["\'][^"\'<>]*' + esc(p) + '|url\\(\\s*["\']?[^)"\'<>]*' + esc(p), 'i').test(src);
    texts.forEach((f) => {
        let st: fs.Stats; try { st = fs.statSync(path.join(repo, f)); } catch (_e) { return; }
        if (!st.isFile() || st.size > 8e6) return;
        const src = fs.readFileSync(path.join(repo, f), 'latin1');
        /* every media file name the text holds; only records named there need the full search */
        const names = namesIn(src);
        /* in a big text (agario/live/GameConfiguration.json: 3 MB, ~2400 picture names) the records named
           there are looked up in the set of its paths (pathsIn) instead of searching the text twice each */
        let idx: Set<string> | null = null;
        const has = (s: string): boolean => {
            if (st.size < 5e5 || s.length > PATH_MAX || !PATH.test(s)) return src.indexOf(s) >= 0;
            return (idx || (idx = pathsIn(src))).has(s);
        };
        migrated.forEach((r) => {
            if (r.simple && !names.has(r.base!) && !names.has(r.encBase!)) return;
            const p = r.oldPath, base = path.basename(p), dir = path.dirname(p);
            const enc = p.split('/').map(encodeURIComponent).join('/');
            let found = isReleaseNote(f) ? loads(src, p) || loads(src, enc) : has(p) || has(enc);
            /* a page in the same folder can name it relatively (src="name.png") */
            if (!found && path.dirname(f) === dir) found = new RegExp('(^|["\'(\\s=]|\\./)' + esc(base) + '(["\')?#\\s]|$)', 'm').test(src);
            /* the skin resolver keeps old skin paths as aliases on purpose (that is the legacy support) */
            if (found && r.legacyResolverSupported && RESOLVER.test(f)) found = false;
            if (found) (hits[p] = hits[p] || []).push(f);
        });
    });
}
migrated.forEach((r) => check('nothing in the repository names ' + r.oldPath + (hits[r.oldPath] ? ' (named by ' + hits[r.oldPath].slice(0, 5).join(', ') + ')' : ''), !hits[r.oldPath]));

/* animated WebP chunks: canvas size (VP8X), loop count (ANIM), frames and their durations (ANMF) */
interface WebpInfo { w: number; h: number; animated: boolean; loop: number; frames: number; ms: number }
function webpInfo(buf: Buffer): WebpInfo | null {
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
    const info: WebpInfo = { w: 0, h: 0, animated: false, loop: -1, frames: 0, ms: 0 };
    for (let o = 12; o + 8 <= buf.length;) {
        const id = buf.toString('ascii', o, o + 4), len = buf.readUInt32LE(o + 4), d = o + 8;
        if (id === 'VP8X') { info.animated = !!(buf[d] & 2); info.w = buf.readUIntLE(d + 4, 3) + 1; info.h = buf.readUIntLE(d + 7, 3) + 1; }
        else if (id === 'ANIM') info.loop = buf.readUInt16LE(d + 4);
        else if (id === 'ANMF') { info.frames++; info.ms += buf.readUIntLE(d + 12, 3); }
        o = d + len + (len & 1);
    }
    return info;
}
/* what the replaced GIFs were: 720x720, 150 frames, 5 s per loop, loops for ever (loop 0) */
const WEBP: Record<string, { w: number; h: number; frames: number; ms: number; loop: number }> = { 'Lc/articles/images/Lcgif.webp': { w: 720, h: 720, frames: 150, ms: 5000, loop: 0 } };
Object.keys(WEBP).forEach((f) => {
    const e = WEBP[f];
    let i: WebpInfo | null = null; try { i = webpInfo(fs.readFileSync(path.join(repo, f))); } catch (_err) { }
    check(f + ' is an animated WebP of ' + e.w + 'x' + e.h + ', ' + e.frames + ' frames, ' + e.ms + ' ms, loop ' + e.loop +
        (i ? ' (got ' + i.w + 'x' + i.h + ', ' + i.frames + ', ' + i.ms + ' ms, loop ' + i.loop + ')' : ''),
        !!(i && i.animated && i.w === e.w && i.h === e.h && i.frames === e.frames && i.ms === e.ms && i.loop === e.loop));
});

/* the engine source and the folder it loads its pictures from: special skin effects load
 * 'https://www.legendmod.ml/<folder>' + name + '.png' (loadIconSpecialSkins); banners/ moved there in 0d53d0c86 */
const eng = _lmReadSource(_lmResolvePath('ogario/ogario.v4.js'));
const iconBase = (eng.match(/function loadIconSpecialSkins\(\s*(\w+)\s*\)\s*\{[^}]*?\.src\s*=\s*'https:\/\/www\.legendmod\.ml\/([^']*)'\s*\+\s*\1\s*\+\s*'\.png'/) || [])[2] || '';
check('the engine names the folder of its special skin effect pictures (' + JSON.stringify(iconBase) + ')', /^[\w./-]+\/$/.test(iconBase) && tracked.has(iconBase + 'iconSpecialSkinEffectsCrown.png'));

/* pictures re-encoded losslessly at the same address (same decoded pixels, checked when they were
 * re-encoded in banners/): they stay 8-bit PNGs of the same size, and smaller than before */
const PNG: Record<string, [number, number, number]> = {
    'Lc2026.png': [1536, 1024, 2817139],
    'LM_Marquee_Tile_1400x560.png': [1400, 560, 1797485], 'LM_Screenshot_1280x800.png': [1280, 800, 877985],
    'LM_Promo_Small_440x280.png': [440, 280, 161062], 'iconretro.png': [1000, 1000, 1206498]
};
Object.keys(PNG).forEach((n) => {
    const [w, h, before] = PNG[n], f = iconBase + n;
    let b: Buffer | null = null; try { b = fs.readFileSync(path.join(repo, f)); } catch (_e) { }
    const ok = !!(b && b.toString('latin1', 1, 4) === 'PNG' && b.toString('ascii', 12, 16) === 'IHDR');
    const got = ok && b ? b.readUInt32BE(16) + 'x' + b.readUInt32BE(20) + ', ' + b[24] + '-bit, ' + b.length + ' bytes' : 'not a PNG';
    check(f + ' is an 8-bit PNG of ' + w + 'x' + h + ' under ' + before + ' bytes (got ' + got + ')',
        !!(ok && b && b.readUInt32BE(16) === w && b.readUInt32BE(20) === h && b[24] === 8 && b.length < before));
});

interface RefEntry { status: string; target: string; comment?: boolean }
interface RefModule {
    loadConfig(r: string): unknown;
    extract(file: string, content: string, opts: { cfg: unknown; inv: unknown }): { refs: RefEntry[] };
}
interface AuditModule {
    narrowBases(scan: Map<string, { patterns: Array<{ prefix: string; suffix: string }> }>, bases: Array<{ from: string; prefix: string; narrowTo?: string }>): string[];
}
interface ReachModule {
    tokenize(s: string, tk: Set<string>, a: unknown, b: unknown[]): void;
    named(p: string, tk: Set<string>): boolean;
}
/* the audit's reference scan reads inline handlers and javascript: links as script, so a page opened by
 * onclick="pop('articles/x.html')" is a reference (Lc/Lc.html opens its articles that way) */
{
    const R = require(path.join(repo, 'developers', 'audit', 'references.js')) as RefModule;
    const exist = new Set(['Lc/Lc.html', 'Lc/articles/a.html', 'Lc/articles/b.html', 'Lc/articles/c.html']);
    const inv = { exist, dirs: new Set(['Lc', 'Lc/articles']), lower: new Map(), sorted: [...exist] };
    const page = '<a onclick="pop(\'articles/a.html\');">A</a><a href="javascript:pop(\'articles/b.html\')">B</a><a title="articles/c.html">C</a>';
    const got = R.extract('Lc/Lc.html', page, { cfg: R.loadConfig(repo), inv }).refs.filter((r) => r.status === 'ok').map((r) => r.target).sort();
    check('references: onclick and javascript: handlers are read as script, a title is not (' + JSON.stringify(got) + ')',
        JSON.stringify(got) === JSON.stringify(['Lc/articles/a.html', 'Lc/articles/b.html']));
    /* a userscript's @require is loaded although its metadata block is // comments; a plain comment is not */
    const us = '// ==UserScript==\n// @require https://www.legendmod.ml/Lc/articles/a.html\n// ==/UserScript==\n// https://www.legendmod.ml/Lc/articles/b.html\n';
    const live = R.extract('x.user.js', us, { cfg: R.loadConfig(repo), inv }).refs.filter((r) => r.status === 'ok' && !r.comment).map((r) => r.target);
    check('references: a userscript @require counts, a commented address does not (' + JSON.stringify(live) + ')', JSON.stringify(live) === JSON.stringify(['Lc/articles/a.html']));
    /* markup built in a script string: $(x).after('<img src="/Lc/articles/c.html">' + n) */
    const js = "$('#x').after('<div><img width=\"16\" src=\"/Lc/articles/c.html\">: ' + n + '</div>');";
    const got2 = R.extract('Lc/x.js', js, { cfg: R.loadConfig(repo), inv }).refs.filter((r) => r.status === 'ok').map((r) => r.target);
    check('references: a src="..." inside a script string is read (' + JSON.stringify(got2) + ')', JSON.stringify(got2) === JSON.stringify(['Lc/articles/c.html']));
    /* exceptions.json dynamicBases: var IMG = '.../LMexpress/assets/' (LMexpress/utils/dyinglight.js) no longer makes every
       LMexpress/assets/ file a candidate; the entry narrows it to LMexpress/assets/dyinglight/, other patterns stay */
    const A = require(path.join(repo, 'developers', 'audit', 'audit.js')) as AuditModule;
    const scan = new Map([['extras/dl.js', { patterns: [{ prefix: 'banners/', suffix: '' }, { prefix: 'banners/', suffix: '.png' }] }], ['x.js', { patterns: [{ prefix: 'banners/', suffix: '' }] }]]);
    const unused = A.narrowBases(scan, [{ from: 'extras/dl.js', prefix: 'banners/', narrowTo: 'banners/dyinglight/' }, { from: 'gone.js', prefix: 'a/' }]);
    check('audit: dynamicBases narrows the folder base of that file only and names the entry that matches nothing',
        scan.get('extras/dl.js')!.patterns.map((p) => p.prefix + '*' + p.suffix).sort().join() === 'banners/*.png,banners/dyinglight/*' &&
        scan.get('x.js')!.patterns[0].prefix === 'banners/' && unused.join() === 'gone.js a/');
    const ex = JSON.parse(fs.readFileSync(path.join(repo, 'developers', 'audit', 'exceptions.json'), 'utf8')) as { dynamicBases?: Array<{ from: string; prefix: string; narrowTo: string }> };
    check('audit: LMexpress/utils/dyinglight.js has its LMexpress/assets/ base narrowed in exceptions.json', (ex.dynamicBases || []).some((e) => e.from === 'LMexpress/utils/dyinglight.js' && e.prefix === 'LMexpress/assets/' && e.narrowTo === 'LMexpress/assets/dyinglight/'));
    /* a file with a one- or two-character stem is named only by its whole name ('(ok)': 'ok.svg' in the
       chat emoticon table), never by the bare word 'ok' */
    const H = require(path.join(repo, 'developers', 'audit', 'reachability.js')) as ReachModule;
    const tk = new Set<string>();
    H.tokenize("var e = { '(ok)': 'ok.svg', '(y)': 'thumb.svg' }; if (ok) go('a.b.png');", tk, null, []);
    check('audit: a short file name counts only when written whole (ok.svg yes, ok.png / b.png no)',
        H.named('banners/emoticons/ok.svg', tk) && !H.named('banners/ok.png', tk) && !H.named('banners/b.png', tk) && H.named('banners/emoticons/thumb.svg', tk));
}

/* special skin effects load iconBase + name + '.png' (loadIconSpecialSkins, read above), a
 * dynamic path the reference scan cannot check: every name the engine draws must be a file (SantaHat
 * asked for iconSpecialSkinEffectsSantaHa.png, which never existed) */
{
    const names = [...new Set((eng.match(/drawImageSpecialSkin\("[A-Za-z0-9_]+"/g) || []).map((s) => s.slice(22, -1)))];
    const lost = names.filter((n) => !iconBase || !tracked.has(iconBase + n + '.png'));
    check('every special skin effect picture the engine draws exists (' + names.length + ' names' + (lost.length ? ', missing ' + lost.join(', ') : '') + ')', names.length > 20 && !lost.length);
}

/* the audit's perceptual duplicates (developers/audit/perceptual.js, PNG decoder without Chrome):
 * the same picture saved another way (other filter, palette, size, a few pixels changed) is one
 * group; another picture, or the same shape in another colour, is not */
{
    const P = require(path.join(repo, 'developers', 'audit', 'perceptual.js')) as {
        pngCells(b: Buffer): { w: number; h: number; rgb: number[] } | null;
        perceptualGroups(inv: unknown, repo: string, opts: { chrome: boolean; read: (p: string) => Buffer }): Promise<{ groups: Array<{ paths: string[] }>; skipped: { flat: number }; decoder: string }>;
    };
    const crc = (b: Buffer): number => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (type: string, data: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length); h.write(type, 4, 'latin1'); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([Buffer.from(type, 'latin1'), data]))); return Buffer.concat([h, data, c]); };
    /* RGBA PNG of w x h from px(x, y) -> [r, g, b, a], every row with the given filter (0 none, 1 sub) */
    const png = (w: number, h: number, px: (x: number, y: number) => [number, number, number, number], filter: number): Buffer => {
        const raw: number[] = [];
        for (let y = 0; y < h; y++) {
            raw.push(filter);
            const row: number[] = [];
            for (let x = 0; x < w; x++) row.push(...px(x, y));
            for (let i = 0; i < row.length; i++) raw.push(filter === 1 ? (row[i] - (i >= 4 ? row[i - 4] : 0)) & 255 : row[i]);
        }
        const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
        return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))]);
    };
    const face = (s: number, col: [number, number, number], noise?: boolean) => (x: number, y: number): [number, number, number, number] => {
        const u = x / s, v = y / s, d = Math.hypot(u - 0.5, v - 0.5);
        const on = d < 0.45 && !(Math.hypot(u - 0.33, v - 0.38) < 0.07 || Math.hypot(u - 0.67, v - 0.38) < 0.07 || (v > 0.62 && v < 0.7 && Math.abs(u - 0.5) < 0.2));
        const n = noise && (x * 7 + y * 13) % 29 === 0 ? 9 : 0;
        return on ? [Math.min(255, col[0] + n), col[1], col[2], 255] : [0, 0, 0, 0];
    };
    const files: Record<string, Buffer> = {
        'a.png': png(64, 64, face(64, [230, 40, 40]), 0),
        'b.png': png(64, 64, face(64, [230, 40, 40], true), 1),
        'c.png': png(48, 48, face(48, [230, 40, 40]), 1),
        'blue.png': png(64, 64, face(64, [40, 40, 230]), 0),
        'other.png': png(64, 64, (x, y) => [x * 4, y * 4, 128, 255], 0),
        'flat.png': png(16, 16, () => [10, 200, 10, 255], 0)
    };
    const inv = { files: Object.keys(files).map((p, i) => ({ path: p, blob: 'b' + i, size: files[p].length })) };
    const cells = P.pngCells(files['a.png']);
    check('perceptual: the PNG decoder reads 64x64 RGBA into 9 x 8 colour cells', !!(cells && cells.w === 64 && cells.h === 64 && cells.rgb.length === 216));
    P.perceptualGroups(inv, repo, { chrome: false, read: (p) => files[p] }).then((res) => {
        const g = res.groups.map((x) => x.paths.join(','));
        check('perceptual: re-saved, resized and slightly changed copies are one group, the blue one, another picture and the flat one are not (' + JSON.stringify(g) + ')',
            g.length === 1 && g[0] === 'a.png,b.png,c.png' && res.skipped.flat === 1 && res.decoder === 'png');
        /* runtime network recording: servedPaths of every result.json below a folder */
        const N = require(path.join(repo, 'developers', 'audit', 'network.js')) as {
            runtimeLoaded(dir: string): { runs: number; paths: Map<string, number> };
        };
        const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'lm-auditnet-'));
        fs.mkdirSync(path.join(tmp, 'run1', 'desktop'), { recursive: true });
        fs.writeFileSync(path.join(tmp, 'run1', 'desktop', 'result.json'), JSON.stringify({ served: 2, servedPaths: ['play.html', 'lib/x.js'] }));
        fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify({ served: 1, servedPaths: ['play.html'] }));
        fs.writeFileSync(path.join(tmp, 'other.json'), JSON.stringify({ servedPaths: ['nope.js'] }));
        const net = N.runtimeLoaded(tmp);
        fs.rmSync(tmp, { recursive: true, force: true });
        check('network: two recorded runs, play.html loaded in both, lib/x.js in one, other files ignored', net.runs === 2 && net.paths.get('play.html') === 2 && net.paths.get('lib/x.js') === 1 && !net.paths.has('nope.js'));
        console.log(fail ? fail + ' FAILED' : 'all passed');
        process.exit(fail ? 1 : 0);
    });
}
