/* Skin asset resolver (ogario/skinresolver.js) and its registry (ogario/skinregistry.js, generated
 * from file hashes by developers/skins/build-registry.js):
 *  - the registry is up to date with the files of vanillaskins/, lowresskins/, agario/live/flags/
 *    and the mirror snapshot, and every alias it names has the same bytes as its canonical file;
 *  - aliases (fungi_warlord name variants, literal %20 vs encoded space, same picture under two
 *    product names, lowresskins copies, flag copies), case-sensitive paths, the spellings of our site;
 *  - classification of every identifier type, identifiers never changed;
 *  - every resource has at most 3 distinct places to try, none equivalent to another;
 *  - the real loadSkin from ogario/ogario.v4.js (fetch / Image / queue stand-ins): one download per
 *    resource identity whatever spelling asks for it, the next place only after a failure, no second
 *    request of a URL that answered 404, a negative cache after the last place; getImg follows the
 *    same list;
 *  - players' old saved skin URLs (profiles, imported settings, replays, cloud copies) still load;
 *  - every image the skin gallery, the shop, the skin checker and the rotator link on this site exists
 *    (case-sensitive, as on the hosting);
 *  - nothing per call: the same input gives the same cached object, the cache does not grow.
 * node developers/tests/skinresolver.js [ogario.v4.js]   (an older ogario.v4.js shows the "before")
 */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import cp = require('child_process');
import sourcePaths = require('./lib/source-paths');
import skinResEnv = require('./lib/skinres-env');
import differential = require('./lib/differential');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const ROOT = path.join(__dirname, '..', '..');
const ENGINE = process.argv[2] || _lmResolvePath('ogario/ogario.v4.js');
const src = _lmReadSource(ENGINE).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

interface SkinRegistryData {
    a: Record<string, string>;
    j: string;
    x: string;
    lr: string;
}
interface ResolvedSkin {
    key: string;
    path: string;
    cands: string[];
}
interface SkinResolverApi {
    version: number;
    registryLoaded(): boolean;
    canonicalPath(p: string): string;
    key(u: string): string;
    resolve(u: string): ResolvedSkin;
    vanilla(name: string): string;
    flag(name: string): string;
    custom(id: string): string;
    level(id: string): string;
    officialCustomUrl(id: string): string;
    isOfficialCustomUrl(u: string): boolean;
    classify(id: string | null, map?: Record<string, string>): string;
    classifyName(name: string, flags: Record<string, number>, free: Record<string, string>): string;
    idUrl(id: string, map: Record<string, string>): string;
    buildVanillaMap(eq: EquippableSkin[], spine: Record<string, string>): Record<string, string>;
    cacheSize(): number;
}
interface EquippableSkin {
    productId: string;
    image: string;
}
interface SkinDuplicateGroup {
    canonical: string;
    paths: string[];
}
interface BuildRegistryMod {
    build(): {
        data: SkinRegistryData;
        conflicts: string[];
        local: Array<{ p: string }>;
        groups: SkinDuplicateGroup[];
    };
    render(data: SkinRegistryData): string;
    blobSha(buf: Buffer): string;
    repoFile(p: string): string;
}
interface ManifestRecord {
    package: string;
    deleted?: boolean;
    oldPath: string;
    canonicalPath: string;
    reason?: string;
    internalReferencesMigrated: boolean;
    legacyResolverSupported: boolean;
    externalUrlSupported: boolean;
    externalUrlNeeded: boolean;
    approvedForDeletion: boolean;
    evidence: string;
    movedTo?: string;
    formerEvidence?: string;
}
interface AuditManifest {
    records: ManifestRecord[];
    evidence: Record<string, unknown>;
}
interface SkinKindsFixture {
    ids: string[];
    resolver: Array<{ kind: string; url: string }>;
    stub: Array<{ kind: string; url: string }>;
}
interface FakeImage {
    complete: boolean;
    width: number;
    height: number;
    naturalWidth?: number;
    naturalHeight?: number;
    crossOrigin?: string;
    referrerPolicy?: string;
    src: string;
    _s?: string;
    onload?: (() => void) | undefined;
    onerror?: (() => void) | undefined;
    setAttribute(): void;
}
interface FakeSignal {
    aborted?: boolean;
    onabort: (() => void) | null;
}
interface FakeAbortController {
    signal: FakeSignal;
    abort(): void;
}
interface FetchOptions {
    mode?: string;
    credentials?: string;
    referrerPolicy?: string;
    cache?: string;
    signal?: FakeSignal;
}
interface HarnessApplication {
    customSkinsCache: Record<string, unknown>;
    _skinUrlAlias?: Record<string, string>;
    _pendingSkinLoads: Set<string>;
    _failedSkinURLs: Record<string, unknown>;
    brokenSkins: Record<string, number>;
    user: { skins: Record<string, { url: string }> };
    targetSkinURL?: string;
    nickSkinSeen?: Record<string, string>;
    customSkinsMap: Record<string, unknown>;
    vanillaSkinKeys: Record<string, unknown>;
    _lmSkinJobAdd(img: Record<string, unknown>, url: string, imageObj: unknown): void;
    loadSkin(cache: Record<string, unknown>, u: string): void;
    getImg(url: string, name: string, cb: (img: unknown) => void, tryIndex?: number): void;
    updateTarget(name: string, skin: string, x: number, y: number, mass: number, color: string): void;
    findOwnedVanillaSkin(): void;
    flushSkinsMap(): void;
}
interface HarnessJq {
    attr(k: string, v: string): HarnessJq;
    css(): HarnessJq;
    html(): HarnessJq;
    text(): HarnessJq;
    show(): HarnessJq;
    hide(): HarnessJq;
    val(): string;
    click(): HarnessJq;
    append(): HarnessJq;
    on(): HarnessJq;
    remove(): HarnessJq;
}
interface HarnessContext extends vm.Context {
    window: HarnessContext;
    console: { log(): void; warn(): void; error(): void };
    URL: { createObjectURL: () => string; revokeObjectURL: () => void };
    Map: MapConstructor;
    Set: SetConstructor;
    Date: DateConstructor;
    Math: Math;
    Number: NumberConstructor;
    navigator: { hardwareConcurrency: number };
    document: { createElement: () => { getContext: () => null }; head: { appendChild: () => void } };
    LM_CUSTOM_SKINS_CDN: string;
    Image: new () => FakeImage;
    fetch: (u: string, o?: FetchOptions) => Promise<unknown>;
    AbortController: new () => FakeAbortController;
    Blob: new () => Record<string, unknown>;
    setTimeout: (f: () => void, ms?: number) => number;
    clearTimeout: (id: number) => void;
    application: HarnessApplication;
    _lmBlankSkins: Record<string, number>;
    _skinLoadQueue: { activeCount: number };
    LMSkinStorage?: { get(u: string, cb: (b: unknown) => void): void; put(): void };
    $: (s: string) => HarnessJq | { val: () => string };
    ogario: Record<string, unknown>;
    textLanguage: Record<string, unknown>;
    localStorage: { setItem: () => void };
    searchSip: null;
    removeEmojis: (s: string) => string;
    LM_CONFIG_CDN: string;
    agarversion: string;
    ogarcopythelb: { nick: string };
    defaultmapsettings: Record<string, unknown>;
    FreeSkins: Array<{ id: string; image: string }>;
    FreskinsMap: string[];
    core: { regs?: number; registerSkin(n: unknown, b: unknown, u: string): void };
    __pagePlay?: () => void;
}
interface BaseCtx extends vm.Context {
    window: BaseCtx;
    LM_CUSTOM_SKINS_CDN?: string;
    LMSkinRegistry: SkinRegistryData;
}

function body(i: number): number {
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return k + 1;
    }
    throw Error('unbalanced at ' + i);
}
function fn(name: string, indent?: string): string {
    const i = src.indexOf('\n' + (indent || '') + 'function ' + name + '(');
    if (i < 0) return '';
    return src.slice(i + 1, body(i));
}
function method(name: string): string {
    const i = src.indexOf('\n        ' + name + '(');
    if (i < 0) throw Error(name + ' not found');
    return name + ': function ' + src.slice(src.indexOf('(', i + 9), body(i));
}

const L = 'https://www.legendmod.ml/', J = 'https://jimboy3000.github.io/';
const ctx = { console, URL, Map, Set } as unknown as BaseCtx;
ctx.window = ctx;
vm.createContext(ctx);
const env = skinResEnv(ctx, src);
const R = env.resolver as SkinResolverApi;
const reg = ctx.LMSkinRegistry;
/* resource paths keep the public names vanillaskins/ and lowresskins/; the files are in LMexpress/skins/
 * (moved 2026-11-29) and www.legendmod.ml serves them there: site(p) is that file path */
const site = (p: string): string => p.replace(/^vanillaskins\//, 'LMexpress/skins/vanilla/').replace(/^lowresskins\//, 'LMexpress/skins/lowres/');
const logical = (p: string): string => p.replace(/^LMexpress\/skins\/vanilla\//, 'vanillaskins/').replace(/^LMexpress\/skins\/lowres\//, 'lowresskins/');
const tracked = new Set(cp.execFileSync('git', ['-C', ROOT, '-c', 'core.quotepath=off', 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean).map(logical));
const exists = (p: string): boolean => tracked.has(p);
const enc = (p: string): string => p.split('/').map(encodeURIComponent).join('/');

/* ---- registry ---- */
{
    const gen = require(path.join(ROOT, 'developers', 'skins', 'build-registry.js')) as BuildRegistryMod;
    const res = gen.build();
    const cur = fs.readFileSync(_lmResolvePath('ogario/skinregistry.js'), 'utf8').replace(/\r\n/g, '\n');
    check('ogario/skinregistry.js is up to date with the skin files (node developers/skins/build-registry.js)', cur === gen.render(res.data));
    check('registry loaded by the resolver', R && R.registryLoaded());
    /* every alias: identical bytes (git blob of both files), checked on the files themselves */
    const sha = (p: string): string => gen.blobSha(fs.readFileSync(gen.repoFile(p)));
    let bad: string[] = [];
    for (const k of Object.keys(reg.a)) {
        const c = reg.a[k];
        if (exists(k) && exists(c) && sha(k) !== sha(c)) bad.push(k);
        if (!exists(c) && reg.j.split('|').indexOf(c) < 0) bad.push(c + ' (canonical missing)');
    }
    check('every alias in the registry has the same bytes as its canonical file (' + Object.keys(reg.a).length + ')', bad.length === 0, bad.slice(0, 5).join(', '));
    /* the implicit rule: lowresskins/<n> not listed in lr is vanillaskins/<n> (byte-identical) */
    const lr = new Set(reg.lr.split('|'));
    bad = [];
    let n = 0;
    for (const p of tracked) {
        if (!/^lowresskins\/[^/]+\.(png|jpe?g|gif|webp)$/i.test(p)) continue;
        const c = R.canonicalPath(p);
        if (c !== p) { n++; if (sha(p) !== sha(c)) bad.push(p); }
        else if (!lr.has(p.slice(12))) bad.push(p + ' (canonical but not in lr)');
    }
    check('every lowresskins copy (' + n + ') resolves to a byte-identical canonical file', bad.length === 0, bad.slice(0, 5).join(', '));
    /* the 1,799 lowres sync copies are deleted: their old addresses still resolve to the kept file */
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'developers', 'audit', 'manifest.json'), 'utf8')) as AuditManifest;
    const gone = man.records.filter((r) => r.deleted === true && /^lowresskins\//.test(r.oldPath));
    /* the manifest's canonicalPath is the file's path in this repository (LMexpress/skins/...) */
    bad = gone.filter((r) => exists(r.oldPath) || R.canonicalPath(r.oldPath) !== logical(r.canonicalPath) || !exists(logical(r.canonicalPath))).map((r) => r.oldPath);
    check('every deleted lowresskins copy (' + gone.length + ') is gone and resolves to its kept canonical file', bad.length === 0 && gone.length >= 1799, bad.slice(0, 5).join(', '));
    check('no file of the mirror differs from the file at the same path here', res.conflicts.length === 0, res.conflicts.join(', '));
    check('no skin image file was deleted or added by this package (registry built from what is tracked)', res.local.every((f) => exists(f.p)));
    /* the deletion manifest: every duplicate has a record, and each record's old path resolves to
     * its canonical file by the registry rules alone (also once the file is deleted) */
    const mine = man.records.filter((r) => r.package === 'CL3W');
    const dupPaths = ([] as string[]).concat(...res.groups.map((g) => g.paths.filter((p) => p !== g.canonical)));
    const recBy = new Map(mine.map((r) => [r.oldPath, r]));
    const keys: Array<keyof ManifestRecord> = ['oldPath', 'canonicalPath', 'reason', 'internalReferencesMigrated', 'legacyResolverSupported', 'externalUrlSupported', 'approvedForDeletion'];
    bad = dupPaths.filter((p) => !recBy.has(p));
    check('deletion manifest: a record for every duplicate (' + dupPaths.length + ')', bad.length === 0, bad.slice(0, 5).join(', '));
    bad = mine.filter((r) => !keys.every((k) => k in r) || R.canonicalPath(r.oldPath) !== R.canonicalPath(logical(r.canonicalPath)) || !exists(logical(r.canonicalPath)) ||
        r.approvedForDeletion !== (r.internalReferencesMigrated && r.legacyResolverSupported && !r.externalUrlSupported && !r.externalUrlNeeded) || !man.evidence[r.evidence]).map((r) => r.oldPath);
    check('  every record complete, resolvable without its file, approved only when migrated + resolvable + no external need, with evidence', bad.length === 0, bad.slice(0, 5).join(', '));
    /* old public addresses retired by the 2026-11-29 move (owner decision 2026-11-30): the copy is in the
     * tree at movedTo (the same name in LMexpress/skins/), the evidence it was kept for stays in the table */
    const retired = mine.filter((r) => r.evidence === 'public-url-retired');
    bad = retired.filter((r) => typeof r.movedTo !== 'string' || logical(r.movedTo) !== r.oldPath || r.movedTo === r.oldPath || !exists(r.oldPath) ||
        r.externalUrlSupported !== false || !r.formerEvidence || !man.evidence[r.formerEvidence]).map((r) => r.oldPath);
    check('  retired old addresses (' + retired.length + '): the copy kept at movedTo, not served at the old address, former evidence named', bad.length === 0, bad.slice(0, 5).join(', '));
    const approved = mine.filter((r) => r.approvedForDeletion);
    check('  approved for deletion only the lowres sync copies of 2026-11-20 (' + approved.length + '), kept: gallery links, flag and config names, old variants', approved.every((r) => r.evidence === 'skin-lowres-sync' && r.oldPath.indexOf('lowresskins/') === 0));
}

/* ---- aliases ---- */
{
    const fungi = R.key(J + 'vanillaskins/fungi_warlord.png');
    const forms = [
        L + 'lowresskins/fungi_warlord.png',
        L + 'vanillaskins/fungi_warlord%20.png',           /* encoded space: the file "fungi_warlord .png" */
        L + 'vanillaskins/fungi_warlord .png',             /* raw space, as old configurations had it */
        L + 'vanillaskins/fungi_warlord%2520.png',         /* the file named with a literal %20 */
        L + 'vanillaskins/fungi_warlord_.png',
        'https://jimboy3100.github.io/vanillaskins/fungi_warlord.png',
        'http://legendmod.ml/vanillaskins/fungi_warlord.png',
        'https://jimboy3000.github.io/vanillaskins/fungi_warlord_.png'
    ];
    const keys = forms.map((u) => R.key(u));
    check('fungi_warlord: all 8 spellings and copies are one resource (' + fungi + ')', fungi === J + 'vanillaskins/fungi_warlord.png' && keys.every((k) => k === fungi), keys.filter((k) => k !== fungi).join(', '));
    check('literal %20 and encoded space are told apart (two files, both copies of fungi_warlord.png)',
        R.canonicalPath('vanillaskins/fungi_warlord%20.png') === 'vanillaskins/fungi_warlord.png' && R.canonicalPath('vanillaskins/fungi_warlord .png') === 'vanillaskins/fungi_warlord.png' &&
        R.resolve(L + 'vanillaskins/fungi_warlord%2520.png').path === 'vanillaskins/fungi_warlord.png');
    const pairs = [['jurassic_fury', 't_predator'], ['sparkle_kraken', 'star_kraken'], ['artic_fox', 'chill_fox'], ['googly_fang', 'sea_grinner'],
        ['biteface', 'bone_piranha'], ['fizzy_fiend', 'fizzy_friend'], ['brainless', 'terror_tooth'], ['angry_monster', 'toxic_chomp'], ['boo_tastic', '_boo-tastic']];
    const badPairs = pairs.filter((p) => R.vanilla(p[0] + '.png') !== R.vanilla(p[1] + '.png') || R.key(L + 'lowresskins/' + p[0] + '.png') !== R.vanilla(p[0] + '.png'));
    check('same picture under two agar.io names: one resource each (' + pairs.length + ' pairs, also their lowresskins copies)', badPairs.length === 0, JSON.stringify(badPairs));
    check('flag copies: mistik flag = vanillaskins/Mistik.png, maldivas = brazil, lowres belarus = belarus flag',
        R.flag('Mistik') === R.vanilla('Mistik.png') && R.flag('maldivas') === R.flag('brazil') && R.key(L + 'lowresskins/belarus-custom-skin.png') === R.flag('belarus'));
    check('case-sensitive: vanillaskins/mistik.png is not vanillaskins/Mistik.png', R.canonicalPath('vanillaskins/mistik.png') === 'vanillaskins/mistik.png' && R.vanilla('mistik.png') !== R.vanilla('Mistik.png'));
    check('no space -> underscore guess: "8 ball" flag keeps its space (encoded)', R.flag('8 ball') === L + 'agario/live/flags/8%20ball.png' && exists('agario/live/flags/8 ball.png'));
    check('a lowresskins picture of its own stays its own resource', R.key(L + 'lowresskins/1up-custom-skin.png') === L + site('lowresskins/1up-custom-skin.png') && exists('lowresskins/1up-custom-skin.png'));
}

/* ---- origins ---- */
{
    const same = ['https://www.legendmod.ml/', 'https://legendmod.ml/', 'http://www.legendmod.ml/', 'https://jimboy3100.github.io/', 'https://JIMBOY3100.github.io/'];
    const k = same.map((o) => R.key(o + 'lowresskins/1up-custom-skin.png'));
    check('www.legendmod.ml, legendmod.ml and jimboy3100.github.io are one site (one key, never a fallback of each other)', new Set(k).size === 1 && R.resolve(same[3] + 'lowresskins/1up-custom-skin.png').cands.every((c) => !/jimboy3100|\/\/legendmod/.test(c)));
    const x = reg.x.split('|')[0], j = reg.j.split('|')[0];
    check('a vanilla file the mirror lacks (' + x + '): only www.legendmod.ml', JSON.stringify(R.resolve(J + enc(x)).cands) === JSON.stringify([L + enc(site(x))]));
    check('a picture only the mirror has (' + j + '): only the mirror, also when asked on www.legendmod.ml', JSON.stringify(R.resolve(L + enc(j)).cands) === JSON.stringify([J + enc(j)]));
    check('a vanilla file both hold: the mirror first (the URL VanillaSkinUrlMap always used), then www.legendmod.ml',
        JSON.stringify(R.resolve(L + 'vanillaskins/doge.png').cands) === JSON.stringify([J + 'vanillaskins/doge.png', L + site('vanillaskins/doge.png')]) || !exists('vanillaskins/doge.png'));
    check('other files of the site (banners) only get the www spelling', R.key('https://jimboy3100.github.io/LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png') === L + 'LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png' && R.resolve(L + 'LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png').cands.length === 1);
    check('third-party, agar.io, data, blob and video URLs are left as they are', ['https://i.imgur.com/AbC.png', 'https://example.com/a b.png', 'data:image/png;base64,AAAA', 'blob:https://x/1', L + 'banners/x.mp4', 'https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_ab.png']
        .every((u) => R.key(u) === u));
    const ag = R.resolve('https://configs-web.agario.miniclippt.com/live/v15/10935/fungi_warlord.png');
    check('agar.io CDN picture that fails: our copy next (canonical), at most 3 places', ag.key === 'https://configs-web.agario.miniclippt.com/live/v15/10935/fungi_warlord.png' && ag.cands[1] === J + 'vanillaskins/fungi_warlord.png' && ag.cands.length <= 3);
    ctx.LM_CUSTOM_SKINS_CDN = 'https://configs.agario.miniclippt.com/live/custom_skins';
    const cu = R.resolve('https://configs-web.agario.miniclippt.com/live/custom_skins/skin_custom_ab-cd.png?');
    check('uploaded skin asked on configs-web: the custom-skin host next, nothing else', cu.cands.length === 2 && cu.cands[1] === ctx.LM_CUSTOM_SKINS_CDN + '/skin_custom_ab-cd.png');
}

/* ---- bounded, distinct places; stable identity ---- */
{
    let bad: string[] = [], maxC = 0, total = 0;
    const all = [...tracked].filter((p) => /^(vanillaskins|lowresskins|agario\/live\/flags)\/[^/]+\.(png|jpe?g|gif|webp)$/i.test(p))
        .concat(reg.j.split('|'), Object.keys(reg.a));
    for (const p of all) {
        for (const host of [L, J, 'https://jimboy3100.github.io/']) {
            const r = R.resolve(host + enc(p));
            total++;
            maxC = Math.max(maxC, r.cands.length);
            if (new Set(r.cands).size !== r.cands.length) bad.push(p + ' repeats a place');
            if (r.cands.length > 3) bad.push(p + ' has ' + r.cands.length + ' places');
            /* every place, asked itself, is the same resource: a fallback never starts a second identity */
            for (const c of r.cands) if (R.key(c) !== r.key) bad.push(p + ': ' + c + ' -> ' + R.key(c));
        }
    }
    check(total + ' resource URLs: at most 3 distinct places each (max ' + maxC + '), every place has the same identity', bad.length === 0, bad.slice(0, 5).join('; '));
    /* every key points at a file that exists (here or on the mirror) */
    const mirror = new Set(fs.readFileSync(path.join(ROOT, 'developers', 'skins', 'mirror-jimboy3000.txt'), 'utf8').split(/\r?\n/).filter((l) => l && l[0] !== '#').map((l) => l.slice(l.indexOf(' ') + 1)));
    bad = [];
    for (const p of all) {
        const r = R.resolve(L + enc(p));
        for (const c of r.cands) {
            const rel = decodeURIComponent(c.replace(/^https:\/\/[^/]+\//, ''));
            if (c.indexOf(J) === 0 ? !mirror.has(rel) : !exists(logical(rel))) bad.push(c);
        }
    }
    check('every place listed for a known file holds it (case-sensitive)', bad.length === 0, bad.slice(0, 5).join(', '));
}

/* ---- QA-01 differential (DUP-06, dd11c2e1c): skin kinds and URLs of the removed engine stand-in
 * and of the resolver before it became the one definition (fixtures/diff-skinkinds.json, recorded
 * from dd11c2e1c^). The resolver of then asked the mirror for LMexpress/skins/vanilla/<n>, a path
 * the mirror never had and so missed the registry's aliases (corrected: vanillaskins/<n>, URLs
 * compared as resources); nothing else changed. ---- */
{
    const fx = differential.fixture('diff-skinkinds.json') as SkinKindsFixture;
    const cur = differential.runSkinKinds({ resolverSrc: fs.readFileSync(_lmResolvePath('ogario/skinresolver.js'), 'utf8') }, fx.ids);
    const mirrorFix = (u: string): string => u.replace(J + 'LMexpress/skins/vanilla/', J + 'vanillaskins/');
    /* the same resource: an alias spelling (fungi_warlord%20.png) is its canonical file's identity */
    const same = (u: string): string => u && u !== 'throws' ? R.key(u) : u;
    const bad = fx.ids.filter((_id, i) => cur[i].kind !== fx.resolver[i].kind || cur[i].url !== same(mirrorFix(fx.resolver[i].url))).map(String);
    check('differential: classify / idUrl = the resolver before DUP-06 (' + fx.ids.length + ' ids, mirror path corrected)', bad.length === 0, bad.join(', '));
    const lost = fx.ids.filter((_id, i) => fx.stub[i].url && fx.stub[i].url !== 'throws' && same(fx.stub[i].url) !== cur[i].url).map(String);
    const kinds = fx.ids.filter((_id, i) => fx.stub[i].kind !== cur[i].kind).length;
    check('differential: every URL the removed stand-in gave, the resolver gives too (' + kinds + ' ids it classified differently)', lost.length === 0, lost.join(', '));
}

/* ---- classification ---- */
{
    const conf = (JSON.parse(fs.readFileSync(path.join(ROOT, 'agario', 'live', 'GameConfiguration.json'), 'utf8')) as {
        gameConfig: {
            'Gameplay - Equippable Skins': EquippableSkin[];
            'Visual - Prod. Spine Animations'?: Array<{ productId: string; spineFileName: string }>;
        };
    }).gameConfig;
    const eq = conf['Gameplay - Equippable Skins'];
    const spine: Record<string, string> = {};
    (conf['Visual - Prod. Spine Animations'] || []).forEach((s) => { spine[s.productId] = s.spineFileName; });
    const map = R.buildVanillaMap(eq.concat([{ productId: 'skin_lmspinetest', image: 'uses_spine' }]), Object.assign({}, spine, { skin_lmspinetest: 'Kraken' }));
    const cases: Array<[string | null, string]> = [
        ['', 'empty'], [null, 'empty'], ['%empty', 'empty'], ['skin_empty', 'empty'],
        ['https://i.imgur.com/AbC.png', 'url'], ['https://x.test/a.webm', 'video'], ['https://x.test/a.mp4?x=1', 'video'],
        ['data:image/png;base64,AA', 'data'], ['blob:https://x/1', 'data'],
        ['12345', 'custom'], ['%custom_ab-cd', 'custom'], ['skin_custom_ab-cd_ef', 'custom'], ['custom_ab', 'custom'], ['%xcustomx', 'custom'],
        ['%alien_kid_level_2', 'level'], ['skin_alien_kid_level_3', 'level'],
        ['%fungi_warlord', 'premium'], ['skin_fungi_warlord', 'premium'], ['fungi_warlord', 'premium'], ['%penalty_beast', 'premium'], ['%Fungi_Warlord', 'premium'],
        ['%lmspinetest', 'spine'],
        ['skin_not_a_product', 'unknown'], ['%not_a_product', 'unknown']
    ];
    const bad = cases.filter((c) => R.classify(c[0], map) !== c[1]).map((c) => c[0] + '=' + R.classify(c[0], map) + ' (want ' + c[1] + ')');
    check('classify: every identifier type (' + cases.length + ' cases)', bad.length === 0, bad.join(', '));
    check('"skin_" in an id no longer makes it an uploaded skin (skin_fungi_warlord is the premium skin)', R.idUrl('skin_fungi_warlord', map) === R.vanilla('fungi_warlord.png'));
    ctx.LM_CUSTOM_SKINS_CDN = 'https://configs.agario.miniclippt.com/live/custom_skins';
    check('uploaded ids keep the official form (%x -> skin_x, a number -> skin_custom_<n>)',
        R.custom('%custom_ab') === ctx.LM_CUSTOM_SKINS_CDN + '/skin_custom_ab.png' && R.custom('12') === ctx.LM_CUSTOM_SKINS_CDN + '/skin_custom_12.png' &&
        R.custom('skin_custom_ab_cd.png?x') === ctx.LM_CUSTOM_SKINS_CDN + '/skin_custom_ab_cd.png');
    check('name skins: flag and free names', R.classifyName('Albania', { albania: 1 }, {}) === 'flag' && R.classifyName('poland', {}, { poland: 'poland.png' }) === 'free' && R.classifyName('bob', {}, {}) === '');
    check('level skins take the base skin picture (not the spine "SkinEffects" entry)', map['skin_alien_kid_level_2'] === R.level('alien_kid') && map['%alien_kid_level_2'] === R.vanilla('Alien_Kid.png') && !/SkinEffects/.test(Object.values(map).join()));
    {
        /* level skins: the spine picture (level 2: level 1's); the base-name guess was no file for
         * choco_golem, deranged ... (13 skins, 39 products) and another picture for big_cheese */
        const mir = new Set(fs.readFileSync(path.join(ROOT, 'developers', 'skins', 'mirror-jimboy3000.txt'), 'utf8').split(/\r?\n/).filter((l) => l && l[0] !== '#').map((l) => l.slice(l.indexOf(' ') + 1)));
        const held = (u: string): boolean => R.resolve(u).cands.some((c) => { const rel = decodeURIComponent(c.replace(/^https:\/\/[^/]+\//, '')); return c.indexOf(J) === 0 ? mir.has(rel) : exists(rel); });
        const lv = eq.filter((s) => /_level_\d+$/.test(s.productId));
        const missing = lv.filter((s) => !map[s.productId] || !held(map[s.productId])).map((s) => s.productId + ' -> ' + map[s.productId]);
        const moved = lv.filter((s) => spine[s.productId] && spine[s.productId] !== 'SkinEffects' && map[s.productId] !== R.vanilla(spine[s.productId] + '.png')).map((s) => s.productId);
        check('level skins of the real configuration (' + lv.length + '): one of the places of each holds its picture', lv.length > 100 && missing.length === 0, missing.slice(0, 5).join(', '));
        check('  a level id (cells, owned skins) gets the configuration picture: %choco_golem_level_2 -> ' + R.idUrl('%choco_golem_level_2', map), R.idUrl('%choco_golem_level_2', map) === R.vanilla('choco_golem.png') &&
            R.idUrl('skin_deranged_level_1', map) === map['skin_deranged_level_1'] && R.idUrl('%alien_kid_level_2', Object.create(null) as Record<string, string>) === R.level('alien_kid'));
        const sb = R.resolve(map['skin_songbird_level_1'] || '').cands || [];
        check('  a spine name that is no file here (SongBird.png) tries the base-name picture next (Songbird.png), at most 3 places', sb.length <= 3 && sb.indexOf(J + 'vanillaskins/Songbird.png') > 0, sb.join(' '));
        check('  levels 1 and 3 keep their spine picture (choco_golem.png, BigCheese.png); level 2 takes level 1\'s', moved.length === 0 &&
            map['skin_choco_golem_level_2'] === R.vanilla(spine['skin_choco_golem_level_1'] + '.png') && map['skin_big_cheese_level_1'] === R.vanilla('BigCheese.png'), moved.slice(0, 5).join(', '));
    }
    const nMap = Object.keys(map).length;
    check('VanillaSkinUrlMap from the real configuration: ' + nMap + ' keys, no prototype, every product of the configuration found', Object.getPrototypeOf(map) === null &&
        eq.filter((s) => s.image && s.image !== 'uses_spine').every((s) => map[s.productId]));
}

/* ---- the real loadSkin and getImg ---- */
function harness(opts?: { net?: (u: string) => number; resolver?: boolean }) {
    const o = opts || {};
    const requests: Array<[string, string]> = [], jobs: string[] = [], fetchOpts: Array<[string, FetchOptions]> = [];
    const h = { requests, jobs, fetchOpts, warn: 0 };
    const net = o.net || (() => 200);
    const c = { console: { log() { }, warn() { h.warn++; }, error() { } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() { } }, Map, Set, Date, Math, Number, setTimeout: () => 0, clearTimeout() { } } as unknown as HarnessContext;
    c.window = c;
    c.navigator = { hardwareConcurrency: 8 };
    c.document = { createElement: () => ({ getContext: () => null }), head: { appendChild() { } } };
    vm.createContext(c);
    if (o.resolver !== false) skinResEnv(c, src);
    c.LM_CUSTOM_SKINS_CDN = 'https://configs.agario.miniclippt.com/live/custom_skins';
    c.Image = (function (this: FakeImage) {
        const self = this;
        self.complete = false; self.width = 0; self.height = 0;
        self.setAttribute = function () { };
        Object.defineProperty(self, 'src', {
            set(u: string) {
                if (u.indexOf('blob:') !== 0) h.requests.push(['img', u]); /* a blob: decode is no request */
                const st = net(u);
                Promise.resolve().then(() => {
                    if (u.indexOf('blob:') === 0 || st === 200) { self.complete = true; self.width = self.naturalWidth = 64; self.height = self.naturalHeight = 64; if (self.onload) self.onload(); }
                    else if (self.onerror) self.onerror();
                });
            }, get() { return ''; }
        });
    } as unknown as new () => FakeImage);
    c.fetch = (u: string, opts2?: FetchOptions) => {
        h.requests.push(['fetch', u]);
        h.fetchOpts.push([u, opts2 || {}]);
        const st = net(u);
        return Promise.resolve({ ok: st === 200, status: st, blob: () => Promise.resolve({ size: 5000 }) });
    };
    c.AbortController = (function (this: FakeAbortController) { this.signal = { onabort: null }; this.abort = function () { }; } as unknown as new () => FakeAbortController);
    vm.runInContext(env.accessor + fn('makeUpperCaseAfterUnderline') + '\nwindow._lmBlankSkins = {};\nfunction _lmSkinLooksEmpty() { return false; }\n' + fn('lmSkinQueueTrim', '    ') +
        '\nvar application = {' + method('loadSkin') + (src.indexOf('\n        getImg(') >= 0 ? ',' + method('getImg') : '') +
        ', urlReplaces: {}, brokenSkins: {}, user: { skins: {} }, customSkinsCache: {}, _lmTouchSkin: function () { }, _lmTrimSkinCache: function () { } };' +
        '\nwindow.application = application;', c);
    c.application._lmSkinJobAdd = function (img: Record<string, unknown>, url: string, imageObj: unknown) { h.jobs.push(url); img[url] = imageObj; this._pendingSkinLoads.delete(url); };
    const A = c.application;
    const load = (u: string): void => A.loadSkin(A.customSkinsCache, u);
    const settle = async (): Promise<void> => { for (let i = 0; i < 60; i++) await new Promise<void>((r) => setImmediate(r)); };
    return { ctx: c, A, load, settle, requests, jobs, fetchOpts, get warn() { return h.warn; } };
}
const report: Record<string, unknown> = {};
(async () => {
    /* 1. five spellings of one picture, asked one after the other while it loads and after */
    {
        const h = harness();
        const forms = [J + 'vanillaskins/fungi_warlord.png', L + 'lowresskins/fungi_warlord.png', 'https://jimboy3100.github.io/vanillaskins/fungi_warlord_.png', L + 'vanillaskins/fungi_warlord%20.png', 'https://legendmod.ml/vanillaskins/fungi_warlord.png'];
        forms.forEach(h.load);
        await h.settle();
        forms.forEach(h.load);
        await h.settle();
        report.aliasRequests = h.requests.length;
        report.aliasJobs = h.jobs.length;
        check('loadSkin: 5 spellings of fungi_warlord -> 1 download, 1 decode job, 1 cache entry (requests ' + h.requests.length + ', jobs ' + h.jobs.length + ')',
            h.requests.length === 1 && h.jobs.length === 1 && Object.keys(h.A.customSkinsCache).length === 1, JSON.stringify(h.requests));
        check('  every spelling finds the image through the recorded alias', forms.every((u) => { const k = h.A._skinUrlAlias && h.A._skinUrlAlias[u] || u; return !!h.A.customSkinsCache[k]; }));
    }
    /* 2. the first place answers 404: the next place, once; no Image-tag repeat of the 404 URL */
    {
        const first = J + 'vanillaskins/doge.png';
        const h = harness({ net: (u) => u === first ? 404 : 200 });
        h.load(L + 'vanillaskins/doge.png');
        await h.settle();
        report.fallbackRequests = h.requests.map((r) => r[0] + ' ' + r[1]);
        check('loadSkin: mirror 404 -> www.legendmod.ml once, under the same key (' + h.requests.length + ' requests)',
            h.requests.length === 2 && h.requests[0][1] === first && h.requests[1][1] === L + site('vanillaskins/doge.png') && h.jobs.length === 1 && h.jobs[0] === first, JSON.stringify(h.requests));
    }
    /* 3. every place fails: each asked once, then the negative cache holds */
    {
        const h = harness({ net: () => 404 });
        h.load(L + 'vanillaskins/doge.png');
        await h.settle();
        const n = h.requests.length;
        h.load(L + 'vanillaskins/doge.png'); h.load(J + 'vanillaskins/doge.png'); h.load('https://jimboy3100.github.io/vanillaskins/doge.png');
        await h.settle();
        report.failRequests = n;
        check('loadSkin: all places fail -> each asked once (' + n + '), then no request for any spelling (negative cache on the one key)', n === 2 && h.requests.length === n && !!h.A._failedSkinURLs[J + 'vanillaskins/doge.png'] && h.warn === 1, JSON.stringify(h.requests));
    }
    /* 4. names with spaces, files only here, files only on the mirror */
    {
        const h = harness();
        h.load(L + 'agario/live/flags/8 ball.png');
        const x = reg.x.split('|')[0], j = reg.j.split('|')[0];
        h.load(J + enc(x));
        h.load(L + enc(j));
        await h.settle();
        const urls = h.requests.map((r) => r[1]);
        check('loadSkin: "8 ball" flag asked as 8%20ball.png (was 8_ball.png, a 404)', urls.indexOf(L + 'agario/live/flags/8%20ball.png') >= 0 && !urls.some((u) => /8_ball/.test(u)));
        check('loadSkin: a file the mirror lacks is asked here only; a mirror-only picture on the mirror only', urls.indexOf(L + enc(site(x))) >= 0 && urls.indexOf(J + enc(j)) >= 0 && urls.length === 3, JSON.stringify(urls));
    }
    /* 5. uploaded skin on configs-web (403) -> the custom-skin host; third-party untouched */
    {
        const h = harness({ net: (u) => /configs-web/.test(u) ? 403 : 200 });
        h.load('https://configs-web.agario.miniclippt.com/live/custom_skins/skin_custom_ab.png');
        h.load('https://i.imgur.com/AbCdE12.png');
        await h.settle();
        const urls = h.requests.map((r) => r[1]);
        check('loadSkin: uploaded skin 403 on configs-web -> configs custom-skin host; imgur asked as it is', urls.indexOf('https://configs.agario.miniclippt.com/live/custom_skins/skin_custom_ab.png') >= 0 && urls.indexOf('https://i.imgur.com/AbCdE12.png') >= 0, JSON.stringify(urls));
    }
    /* 6. getImg (profile skin list) follows the same places */
    if (src.indexOf('\n        getImg(url, name, callback, tryIndex)') >= 0) {
        const h = harness({ net: (u) => u.indexOf(J) === 0 ? 404 : 200 });
        let got: unknown = null;
        h.A.getImg(L + 'lowresskins/1up-custom-skin.png', 'x', (img) => { got = img; });
        await h.settle();
        const a = h.requests.map((r) => r[1]);
        const h2 = harness({ net: () => 404 });
        h2.A.user.skins[L + 'vanillaskins/doge.png'] = { url: L + 'vanillaskins/doge.png' };
        h2.A.getImg(L + 'vanillaskins/doge.png', 'y', () => { });
        await h2.settle();
        const b = h2.requests.map((r) => r[1]);
        check('getImg: a lowres picture is asked as itself (it was turned into vanillaskins/<name> by file name)', got && JSON.stringify(a) === JSON.stringify([L + site('lowresskins/1up-custom-skin.png')]), JSON.stringify(a));
        check('getImg: the same places as loadSkin, each once, then brokenSkins (' + b.length + ' requests)', JSON.stringify(b) === JSON.stringify(R.resolve(L + 'vanillaskins/doge.png').cands) && h2.A.brokenSkins[L + 'vanillaskins/doge.png'] === 1, JSON.stringify(b));
    }
    /* 7. without the resolver (its download failed): the stand-in loads skins under their own URL,
     * no exception, and has no second copy of the skin kinds (the resolver is their one definition) */
    if (env.accessor) {
        const h = harness({ resolver: false });
        h.load(J + 'vanillaskins/doge.png');
        await h.settle();
        check('resolver missing: loadSkin still loads (stand-in, no aliases)', h.jobs.length === 1);
        const st = vm.runInContext('_lmSkinRes()', h.ctx) as SkinResolverApi;
        const ids = ['%custom_ab', 'skin_custom_ab_cd', '12345', '%alien_kid_level_2', '%doge'];
        check('  stand-in knows no skin kinds: no URLs, an empty VanillaSkinUrlMap', st.version === 0 && ids.every((id) => st.idUrl(id, {}) === '' && st.classify(id) === 'unknown') && Object.keys(st.buildVanillaMap([{ productId: 'skin_doge', image: 'Doge.png' }], {})).length === 0);
        check('  the engine defines no skin kinds itself', !/skin_custom_|_level_|vanillaskins\//.test(env.accessor));
    }
    /* 8. the teammate target HUD (updateTarget) finds a skin loaded under its canonical key: a
     * gallery URL of a lowres copy is cached as vanillaskins/<name> on the mirror; the HUD looked
     * the original URL up, missed it on every update and showed the blank picture */
    {
        const h = harness();
        const gallery = L + 'lowresskins/fungi_warlord.png';
        h.load(gallery);
        await h.settle();
        const attrs: string[] = [];
        const jq: HarnessJq = { attr(_k, v) { attrs.push(v); return jq; }, css() { return jq; }, html() { return jq; }, text() { return jq; }, show() { return jq; }, hide() { return jq; }, val() { return ''; }, click() { return jq; }, append() { return jq; }, on() { return jq; }, remove() { return jq; } };
        h.ctx.$ = () => jq;
        h.ctx.ogario = {};
        h.ctx.textLanguage = {};
        vm.runInContext('Object.assign(application, {' + method('_lmSkinCacheKey') + ',' + method('_lmSkinShown') + ',' + method('updateTarget') +
            ', escapeHTML: function (s) { return s; }, shortMassFormat: function (m) { return String(m); }, calculateMapSector: function () { return "A1"; }, setTargetStatus: function () { } });', h.ctx);
        h.A.updateTarget('mate', gallery, 0, 0, 100, '#ff0000');
        const key = R.key(gallery);
        check('target HUD: a skin cached under its canonical key is shown (src ' + attrs[attrs.length - 1] + ')', key !== gallery && !!h.A.customSkinsCache[key] && attrs[attrs.length - 1] === key && h.A.targetSkinURL === gallery);
    }
    /* 9. the player's own free skin / flag at Play: the real findOwnedVanillaSkin (run by play())
     * plus the real LMexpress Play click handler. The handler registered the same free skin again
     * 1 s later on configs-web (a second download, decode and cache entry, and its URL won); the
     * core missed free-skin ids with capitals (Pika, Sonic). One registration, on the mirror. */
    {
        const lmxSrc = (process.argv[3] ? fs.readFileSync(process.argv[3], 'utf8') : _lmReadSource('LMexpress/LMexpress.js')).replace(/\r\n/g, '\n');
        const ci = lmxSrc.indexOf('$(\'*[data-itr="page_play"]\').click(function () {');
        let ce = -1;
        for (let k = lmxSrc.indexOf('{', ci), d = 0; ci >= 0 && k < lmxSrc.length; k++) {
            if (lmxSrc[k] === '{') d++;
            else if (lmxSrc[k] === '}' && !--d) { ce = k + 1; break; }
        }
        const handler = lmxSrc.slice(lmxSrc.indexOf('function', ci), ce);
        const free = (JSON.parse(fs.readFileSync(path.join(ROOT, 'agario', 'live', 'GameConfiguration.json'), 'utf8')) as {
            gameConfig: { 'Gameplay - Free Skins': Array<{ id: string; image: string }> };
        }).gameConfig['Gameplay - Free Skins'];
        const flagsSrc = src.match(/\nvar legendflags = (\[[^\]]*\]);/)![1];
        const play = async (nick: string) => {
            const h = harness();
            const regUrls: string[] = [];
            const later: Array<() => void> = [];
            /* the Play handler's delayed registration runs; the 8 s download deadlines do not (a
             * download that answers is not a stalled one) */
            h.ctx.setTimeout = (f: () => void, ms?: number) => { if (!(ms && ms >= 8000)) later.push(f); return 0; };
            const jq: HarnessJq = { val: () => '', click() { return jq; }, append() { return jq; }, attr() { return jq; }, hide() { return jq; }, on() { return jq; }, remove() { return jq; }, css() { return jq; }, html() { return jq; }, text() { return jq; }, show() { return jq; } };
            h.ctx.$ = (s: string) => s === '#nick' ? { val: () => nick } : jq;
            Object.assign(h.ctx, {
                localStorage: { setItem() { } }, searchSip: null, removeEmojis: (s: string) => s, LM_CONFIG_CDN: 'https://configs-web.agario.miniclippt.com/live', agarversion: 'v15/10935/',
                ogarcopythelb: { nick: nick }, defaultmapsettings: {}, FreeSkins: free, FreskinsMap: free.map((s) => s.id),
                core: { registerSkin: (_n: unknown, _b: unknown, u: string) => { regUrls.push(u); h.load(u); } }
            });
            vm.runInContext(fn('LowerCase') + '\nvar legendflags = ' + flagsSrc + ';\nObject.assign(application, {' + method('findOwnedVanillaSkin') + ', customSkinsMap: {} });\nvar lastIP;\nwindow.__pagePlay = ' + handler + ';', h.ctx);
            h.A.findOwnedVanillaSkin();
            if (ce > 0 && h.ctx.__pagePlay) h.ctx.__pagePlay();
            later.splice(0).forEach((f) => f());
            await h.settle();
            return { reg: regUrls, keys: regUrls.map((u) => R.key(u)), requests: h.requests.length, jobs: h.jobs.length, cache: Object.keys(h.A.customSkinsCache).length };
        };
        const pikaKey = R.key(J + 'vanillaskins/' + free.find((s) => s.id === 'Pika')!.image);
        const usa = await play('usa'), pika = await play('Pika'), pikaLow = await play('pika'), poland = await play('poland');
        report.ownFreeSkinUsa = usa.requests + ' requests / ' + usa.jobs + ' jobs / ' + usa.cache + ' cache entries';
        check('own free skin "usa" at Play: 1 download, 1 decode job, 1 cache entry, on the mirror (' + report.ownFreeSkinUsa + ')',
            usa.requests === 1 && usa.jobs === 1 && usa.cache === 1 && usa.keys.every((k) => k === J + 'vanillaskins/usa.png'), JSON.stringify(usa.reg));
        check('  free-skin id with capitals "Pika" is registered on the mirror (the core missed it)', pika.reg.length === 1 && pika.keys[0] === pikaKey, JSON.stringify(pika.reg));
        check('  "pika" typed in lower case finds it too, as other cells named pika do', pikaLow.reg.length === 1 && pikaLow.keys[0] === pikaKey, JSON.stringify(pikaLow.reg));
        check('  "poland" (a Legend Mod flag and a free skin): the flag, once, as for other cells named poland', poland.reg.length === 1 && poland.keys[0] === R.key(L + 'agario/live/flags/poland.png') && poland.requests === 1, JSON.stringify(poland.reg));
        check('  no configs-web free-skin URL is registered by the Play click', ![usa, pika, pikaLow, poland].some((r) => r.reg.some((u) => /configs-web/.test(u))));
    }

    /* ---- players' old saved data: URLs resolved where they are used, nothing rewritten ---- */
    {
        const saved: Record<string, string> = {
            profile: 'https://jimboy3100.github.io/vanillaskins/fungi_warlord .png',
            imported: 'http://legendmod.ml/lowresskins/chill_fox.png',
            cloud: 'https://jimboy3000.github.io/lowresskins/sparkle_kraken.png',
            replay: 'https://www.legendmod.ml/vanillaskins/fungi_warlord_.png',
            v2: 'https://jimboy3000.github.io/vanillaskins2/Alien_Kid.png',
            oldFlag: 'https://www.legendmod.ml/agario/live/flags/mistik.png'
        };
        const copy = JSON.stringify(saved);
        const bad: string[] = [];
        const mirror = new Set(fs.readFileSync(path.join(ROOT, 'developers', 'skins', 'mirror-jimboy3000.txt'), 'utf8').split(/\r?\n/).filter((l) => l && l[0] !== '#').map((l) => l.slice(l.indexOf(' ') + 1)));
        for (const k of Object.keys(saved)) {
            const r = R.resolve(saved[k]);
            const rel = decodeURIComponent(r.key.replace(/^https:\/\/[^/]+\//, ''));
            if (!(r.key.indexOf(J) === 0 ? mirror.has(rel) : exists(logical(rel)))) bad.push(k + ' -> ' + r.key);
        }
        check('old profile / imported / cloud / replay skin URLs (alias names, raw spaces, old hosts, vanillaskins2) resolve to files that exist', bad.length === 0, bad.join(', '));
        check('  the saved values are not changed (resolved at the point of use)', JSON.stringify(saved) === copy);
    }

    /* ---- skin pages of this site: every linked image exists (case-sensitive) ---- */
    {
        const pages = ['skins/index.html', 'skins/skins.html', 'skins/skinchecker.html', 'skinrotator.html', 'LMexpress/shop/shop.js', 'LMexpress/shop/shopscript.js'];
        const re = /https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io)\/([^"'\s<>)\\]+?\.(?:png|jpe?g|gif|webp))/gi;
        for (const p of pages) {
            if (!exists(p)) continue;
            const s = fs.readFileSync(path.join(ROOT, p), 'utf8');
            const miss = new Set<string>(), alias = new Set<string>();
            let m: RegExpExecArray | null, n = 0;
            while ((m = re.exec(s))) {
                n++;
                let rel = m[1];
                try { rel = decodeURIComponent(rel); } catch (_e) { }
                const c = R.canonicalPath(rel);
                if (!exists(rel) && !exists(c)) miss.add(rel);
                /* the gallery, the rotator and the shop name skins by the registry's canonical path, so
                   an alias copy (same bytes, other name) is never what a player copies into a profile */
                if (/^(vanillaskins2?|lowresskins|agario\/live\/flags)\//.test(logical(rel)) && c !== logical(rel)) alias.add(rel + ' (is ' + c + ')');
            }
            check(p + ': all ' + n + ' linked images of this site exist', miss.size === 0, [...miss].slice(0, 8).join(', '));
            check(p + ': its skin pictures use the canonical path of ogario/skinregistry.js', alias.size === 0, [...alias].slice(0, 8).join(', '));
        }
        const old = (fs.readFileSync(path.join(ROOT, 'skins', 'index.html'), 'utf8').match(/https:\/\/jimboy3100\.github\.io\/(?:vanilla|lowres)skins\//g) || []).length;
        check('skins/index.html asks www.legendmod.ml directly (no 301 hop per picture)', old === 0, old + ' links still on jimboy3100.github.io');
        /* the knowledge files name the skin tools by pages that exist */
        const kn = fs.readFileSync(path.join(ROOT, 'knowledge', 'resources.json'), 'utf8');
        const tools = (kn.match(/https:\/\/www\.legendmod\.ml\/[^"]*skin[^"]*\.html/gi) || []).map((u) => u.slice(L.length));
        check('knowledge/resources.json: the skin tool links (' + tools.join(', ') + ') open pages that exist', tools.length >= 2 && tools.every(exists));
    }

    /* ---- the last skin seen per name (vanillaskins -> nickSkinSeen, read by ghost cells) ----
     * belongs to the server: flushSkinsMap (a server change) starts it over with customSkinsMap,
     * and one long session on one server keeps at most 5000 names. It kept every name of every
     * server (40002 names after 20 servers x 2000) and gave ghost cells an earlier server's skin. */
    {
        interface SkinSeenCtx extends vm.Context {
            window: SkinSeenCtx;
            application: HarnessApplication;
            legendmod: { vanillaskins(name: string, skin: string | null, color: string): void };
            core: { regs: number };
        }
        const c = { console: { log() { }, warn() { }, error() { } } } as unknown as SkinSeenCtx;
        c.window = c;
        vm.createContext(c);
        const e = skinResEnv(c, src);
        vm.runInContext(e.accessor + fn('LowerCase') +
            '\nvar _RE_CLAN_TAG = /^\\[.*?\\]\\s*|^\\u2104[^\\s]*\\s*/g;\nvar legendflags = ["usa"]; window.legendflags = legendflags; window.FreeSkins = [];' +
            '\nvar RecordedArenasSpecifications = {};\nvar LM = { gameMode: ":ffa" };\nvar core = { regs: 0, registerSkin: function () { this.regs++; } };' +
            '\nvar application = {' + [method('cacheCustomSkin'), method('_lmSkinSet'), method('flushSkinsMap')].join(',\n') +
            ', checkSkinURL: function (u) { return u; }, loadSkin: function () { }, customSkinsMap: Object.create(null), vanillaSkinKeys: Object.create(null), customSkinsCache: {} };' +
            '\nvar legendmod = {' + method('vanillaskins') + '};', c);
        const A = c.application, V = c.legendmod;
        const keys = () => Object.keys(A.nickSkinSeen || {}).length;
        let n = 0, most = 0;
        const play = (names: number): void => {
            for (let i = 0; i < names; i++, n++) {
                V.vanillaskins('p' + n, 'https://i.imgur.com/s' + (n % 40) + '.png', '#123456');
                if (i % 100 === 99) most = Math.max(most, keys());
            }
            most = Math.max(most, keys());
        };
        play(300);
        const first = A.nickSkinSeen!.p0;
        A.flushSkinsMap();
        check('nickSkinSeen: a server change forgets the names of the previous server (p0 had ' + first + ')', !!first && A.nickSkinSeen!.p0 === undefined && keys() === 0);
        V.vanillaskins('p0', 'https://i.imgur.com/new.png', '#123456');
        check('  ...and learns them again on the new server', A.nickSkinSeen!.p0 === 'https://i.imgur.com/new.png');
        for (let s = 0; s < 20; s++) { play(300); A.flushSkinsMap(); }
        check('  20 servers x 300 names: at most one server\'s names at a time (' + most + ')', most <= 301);
        play(12000);
        check('  12000 names on one server: never more than 5000 kept (' + most + ', ' + keys() + ' now)', most <= 5000 && keys() > 0 && keys() <= 5000);
        /* a name skin (flag) of another player: cached as an agar.io skin by cacheCustomSkin only; through
         * core.registerSkin every such name stayed in window.customskinsarray and the leaderboard handler
         * cached the last one again as a custom skin */
        V.vanillaskins('usa', null, '#ff0000');
        check('  a flag name: stored as an agar.io skin, no core.registerSkin (' + c.core.regs + ' calls)', c.core.regs === 0 && !!A.customSkinsMap.usa && A.vanillaSkinKeys.usa === A.customSkinsMap.usa);
    }

    /* 10. two places that never answer: each attempt (fetch, then the Image tag) ends at its own
     * 8 s timers. The Image-tag timer of the first place ended it (its onerror starts the second
     * place) and then cleared the shared timer again: the second place's fetch had none, held its
     * download slot and kept the URL pending until the browser's own connection timeout */
    {
        const h = harness({ net: () => 0 });
        const timers = new Map<number, { f: () => void; ms?: number | undefined }>();
        let tid = 0;
        h.ctx.setTimeout = (f: () => void, ms?: number) => { timers.set(++tid, { f, ms }); return tid; };
        h.ctx.clearTimeout = (id: number) => { timers.delete(id); };
        /* a stalled request: the fetch rejects only when aborted; the Image tag never answers */
        h.ctx.fetch = (u: string, o?: FetchOptions) => {
            h.requests.push(['fetch', u]);
            return new Promise((_res, rej) => { if (o && o.signal) o.signal.onabort = () => rej(new Error('aborted')); });
        };
        h.ctx.AbortController = (function (this: FakeAbortController) {
            const sig: FakeSignal = this.signal = { onabort: null };
            this.abort = function () { if (sig.onabort) sig.onabort(); };
        } as unknown as new () => FakeAbortController);
        h.ctx.Image = (function (this: FakeImage) {
            this.complete = false; this.width = 0; this.height = 0; this.setAttribute = function () { };
            Object.defineProperty(this, 'src', { set(u: string) { h.requests.push(['img', u]); }, get() { return ''; } });
        } as unknown as new () => FakeImage);
        const u = L + 'vanillaskins/doge.png';
        h.load(u);
        await h.settle();
        const fired: Array<number | undefined> = [];
        for (let n = 0; n < 10 && timers.size; n++) {
            const id = timers.keys().next().value as number, t = timers.get(id)!;
            timers.delete(id);
            fired.push(t.ms);
            t.f();
            await h.settle();
        }
        const Q = h.ctx._skinLoadQueue, key = J + 'vanillaskins/doge.png';
        check('loadSkin: two stalled places: each ends at its 8 s timers (fetch, Image tag) and frees its download slot (' + fired.join() + ' ms, ' + h.requests.length + ' requests, ' + Q.activeCount + ' active)',
            fired.join() === '8000,8000,8000,8000' && h.requests.length === 4 && Q.activeCount === 0 && !h.A._pendingSkinLoads.has(key) && !h.A._pendingSkinLoads.has(u) && !!h.A._failedSkinURLs[key], JSON.stringify(h.requests));
    }
    /* 10b. #74 PX-SKIN-NETWORK-LIFETIME: the download queue ends each task once on the queue that started it
     * (a start that throws is cancelled and frees its slot, no recursion), and the Blob image phase ends
     * once: 8 s deadline, revoke exactly once, a throwing LMSkinStorage.put cannot strand the request */
    {
        const h = harness();
        h.load(L + 'vanillaskins/doge.png');
        await h.settle();
        type QTask = (done: () => void) => void;
        const Q = h.ctx._skinLoadQueue as unknown as { activeCount: number; maxConcurrent: number; queue: Array<{ run: QTask; prio: boolean; cancel: () => void }>;
            push(t: QTask, p: boolean, c: () => void): void; process(): void };
        const log: string[] = [];
        let held: (() => void) | null = null;
        Q.push(() => { log.push('throw'); throw new Error('start'); }, false, () => log.push('cancel1'));
        Q.push((d) => { log.push('twice'); d(); d(); }, false, () => log.push('cancel2'));
        Q.push((d) => { log.push('done-throw'); d(); throw new Error('after'); }, false, () => log.push('cancel3'));
        Q.push(() => { log.push('cancel-throws'); throw new Error('start'); }, false, () => { log.push('cancel4'); throw new Error('cancel'); });
        Q.push((d) => { log.push('held'); held = d; }, false, () => log.push('cancel5'));
        const heldActive = Q.activeCount;
        held!(); held!();
        let deep = 0;
        for (let i = 0; i < 20000; i++) Q.queue.push({ run: (d) => { deep++; d(); }, prio: false, cancel() { /* not cancelled */ } });
        let stack = '';
        try { Q.process(); } catch (e) { stack = String(e); }
        check('PX-SKIN-NETWORK-LIFETIME: a task start that throws is cancelled once and frees its slot; a second done, a throw after done and a throwing cancel change no count; 20000 tasks that end at once drain without recursion',
            log.join() === 'throw,cancel1,twice,done-throw,cancel-throws,cancel4,held' && heldActive === 1 && Q.activeCount === 0 && deep === 20000 && !stack && Q.queue.length === 0,
            log.join() + ' / ' + Q.activeCount + ' ' + stack);

        /* the Blob image phase: no load / error event -> the 8 s deadline takes the direct Image path; revoked once */
        const blobRun = async (mode: 'silent' | 'storeThrows' | 'healthy') => {
            const hb = harness();
            const timers = new Map<number, { f: () => void; ms?: number | undefined }>();
            let tid = 0, revokes = 0, puts = 0;
            hb.ctx.setTimeout = (f: () => void, ms?: number) => { timers.set(++tid, { f, ms }); return tid; };
            hb.ctx.clearTimeout = (id: number) => { timers.delete(id); };
            hb.ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => { revokes++; } };
            hb.ctx.LMSkinStorage = { get(_u, cb) { cb(null); }, put() { puts++; if (mode === 'storeThrows') throw new Error('quota'); } };
            if (mode === 'silent') {
                /* a blob: picture never answers; the direct Image tag loads */
                hb.ctx.Image = (function (this: FakeImage) {
                    const self = this;
                    self.complete = false; self.width = 0; self.height = 0; self.setAttribute = function () { };
                    Object.defineProperty(self, 'src', {
                        set(u: string) {
                            if (u.indexOf('blob:') === 0) return;
                            hb.requests.push(['img', u]);
                            Promise.resolve().then(() => { self.complete = true; self.width = self.naturalWidth = 64; self.height = self.naturalHeight = 64; if (self.onload) self.onload(); });
                        }, get() { return ''; }
                    });
                } as unknown as new () => FakeImage);
            }
            hb.load(L + 'vanillaskins/doge.png');
            await hb.settle();
            const deadline = [...timers.values()].filter((t) => t.ms === 8000).length;
            let fired = 0;
            if (mode === 'silent') {
                /* the fetch timer was cleared on the Blob: the one 8 s timer left is the Blob phase */
                for (const [id, t] of [...timers]) { timers.delete(id); fired++; t.f(); }
                await hb.settle();
            }
            return { requests: hb.requests.map((r) => r[0]).join(), jobs: hb.jobs.length, active: hb.ctx._skinLoadQueue.activeCount, revokes, puts, deadline, fired, left: timers.size };
        };
        const silent = await blobRun('silent'), store = await blobRun('storeThrows'), healthy = await blobRun('healthy');
        check('PX-SKIN-NETWORK-LIFETIME: a Blob image that never loads ends at its 8 s deadline: URL revoked once, the direct Image path loads it, slot freed',
            silent.deadline === 1 && silent.fired >= 1 && silent.revokes === 1 && silent.requests === 'fetch,img' && silent.jobs === 1 && silent.active === 0, JSON.stringify(silent));
        check('PX-SKIN-NETWORK-LIFETIME: LMSkinStorage.put that throws: the image is accepted once, URL revoked once, slot freed; a healthy load stores once and clears its deadline',
            store.jobs === 1 && store.revokes === 1 && store.active === 0 && store.puts === 1 && store.requests === 'fetch' &&
            healthy.jobs === 1 && healthy.revokes === 1 && healthy.active === 0 && healthy.puts === 1 && healthy.left === 0, JSON.stringify({ store, healthy }));
    }
    /* 10c. #74 PX-SKIN-REQUEST-OWNERSHIP: one request per URL owns its network stage; obsolete callbacks
     * (a second error, a late IndexedDB copy, a late fetch, an old queue entry) change nothing shared */
    {
        const key = J + 'vanillaskins/doge.png', u = L + 'vanillaskins/doge.png';
        interface OwnImage extends FakeImage { removed?: number; removeAttribute(): void }
        /* a controlled world: Images answer only when told, timers fire only when told, the CPU queue
         * keeps the URL pending as the real one does until its job runs */
        const own = (o: { fetch?: boolean; idb?: (cb: (b: unknown) => void) => void; jobThrows?: boolean; autoComplete?: boolean }) => {
            const h = harness();
            const timers = new Map<number, { f: () => void; ms?: number | undefined }>();
            let tid = 0;
            const imgs: OwnImage[] = [];
            const jobs: unknown[] = [];
            h.ctx.setTimeout = (f: () => void, ms?: number) => { timers.set(++tid, { f, ms }); return tid; };
            h.ctx.clearTimeout = (id: number) => { timers.delete(id); };
            h.ctx.Blob = (function () { } as unknown as new () => Record<string, unknown>);
            h.ctx.Image = (function (this: OwnImage) {
                const self = this;
                self.complete = false; self.width = 0; self.height = 0; self.removed = 0;
                self.setAttribute = function () { };
                self.removeAttribute = function () { self.removed!++; };
                Object.defineProperty(self, 'src', {
                    set(s: string) {
                        self._s = s;
                        if (s.indexOf('blob:') !== 0) h.requests.push(['img', s]);
                        if (o.autoComplete && s.indexOf('blob:') !== 0) { self.complete = true; self.width = self.naturalWidth = 64; self.height = self.naturalHeight = 64; }
                    }, get() { return self._s || ''; }
                });
                imgs.push(self);
            } as unknown as new () => FakeImage);
            if (!o.fetch) h.ctx.fetch = undefined as unknown as HarnessContext['fetch'];
            if (o.idb) h.ctx.LMSkinStorage = { get(_u, cb) { o.idb!(cb); }, put() { } };
            h.A._lmSkinJobAdd = function (_img: Record<string, unknown>, url: string, imageObj: unknown) {
                if (o.jobThrows) throw new Error('job');
                jobs.push(imageObj);
                h.jobs.push(url);
            };
            const loadImg = (im: OwnImage): void => { im.complete = true; im.width = im.naturalWidth = 64; im.height = im.naturalHeight = 64; if (im.onload) im.onload(); };
            const fire = (ms: number): number => { let n = 0; for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); n++; t.f(); } return n; };
            const A = h.A as HarnessApplication & { _lmSkinRequests?: Map<string, { state: string }>; _failedSkinRetries?: Record<string, number> };
            const Q = h.ctx._skinLoadQueue as unknown as { activeCount: number; maxConcurrent: number; queue: Array<{ cancel: () => void }> };
            return { h, timers, imgs, jobs, loadImg, fire, A, get Q() { return h.ctx._skinLoadQueue as unknown as typeof Q; } };
        };
        const failed = (A: HarnessApplication) => !!A._failedSkinURLs[key];

        /* a direct Image complete at once that fires no event: its watchdog accepts it, the slot is freed */
        {
            const w = own({ autoComplete: true });
            w.h.load(u);
            const n = w.fire(8000);
            check('PX-SKIN-REQUEST-OWNERSHIP: a complete direct Image without load event is accepted by its 8 s watchdog, slot freed, URL pending for its CPU job',
                n === 1 && w.jobs.length === 1 && w.Q.activeCount === 0 && w.A._pendingSkinLoads.has(key) && !failed(w.A) && !w.A._lmSkinRequests!.has(key), JSON.stringify({ n, jobs: w.jobs.length, active: w.Q.activeCount }));
        }
        /* a saved onerror called twice: one step to the next place, no negative cache while it runs */
        {
            const w = own({});
            w.h.load(u);
            const err = w.imgs[0].onerror!;
            err(); err();
            const mid = { imgs: w.imgs.length, active: w.Q.activeCount, pending: w.A._pendingSkinLoads.has(key), failed: failed(w.A) };
            w.imgs[1].onerror!();
            check('PX-SKIN-REQUEST-OWNERSHIP: a direct Image error delivered twice moves to the next place once (that place still runs, no negative cache); its failure then ends the request once',
                mid.imgs === 2 && mid.active === 1 && mid.pending && !mid.failed && w.imgs.length === 2 && failed(w.A) && !w.A._pendingSkinLoads.has(key) && w.Q.activeCount === 0 && w.h.warn === 1,
                JSON.stringify({ mid, imgs: w.imgs.length, warn: w.h.warn }));
        }
        /* the IndexedDB copy wins while the direct Image downloads: that Image leaves the cache, its handlers and watchdog go, the slot is freed */
        {
            let idbCb: ((b: unknown) => void) | null = null;
            const w = own({ idb: (cb) => { idbCb = cb; } });
            w.h.load(u);
            const direct = w.imgs[0];
            const placeholder = w.h.A.customSkinsCache[key] === direct;
            idbCb!(new w.h.ctx.Blob());
            w.loadImg(w.imgs[1]);
            check('PX-SKIN-REQUEST-OWNERSHIP: an IndexedDB win removes the direct Image placeholder (by identity), detaches it, clears its watchdog and frees the slot; the URL stays pending for the CPU job',
                placeholder && w.jobs.length === 1 && w.jobs[0] === w.imgs[1] && w.h.A.customSkinsCache[key] === undefined && direct.onload === null && direct.onerror === null &&
                direct.removed === 1 && [...w.timers.values()].every((t) => t.ms !== 8000) && w.Q.activeCount === 0 && w.A._pendingSkinLoads.has(key) && !failed(w.A),
                JSON.stringify({ jobs: w.jobs.length, active: w.Q.activeCount, timers: [...w.timers.values()].map((t) => t.ms) }));
        }
        /* every place fails while the IndexedDB copy (answered at once) still decodes: it decides, bounded by its
         * deadline; a late decode of the old request, also after a new request started, publishes nothing */
        {
            let give = true;
            const w = own({ idb: (cb) => { if (give) cb(new w.h.ctx.Blob()); else cb(null); } });
            w.h.load(u);
            const cached = w.imgs[0], oldLoad = cached.onload!;
            w.imgs[1].onerror!();
            w.imgs[2].onerror!();
            const wait = { pending: w.A._pendingSkinLoads.has(key), failed: failed(w.A) };
            const fired = w.fire(8000);
            const afterDeadline = { pending: w.A._pendingSkinLoads.has(key), failed: failed(w.A), warn: w.h.warn };
            cached.complete = true; cached.width = cached.naturalWidth = 64; cached.height = cached.naturalHeight = 64;
            oldLoad.call(cached);
            const lateJobs = w.jobs.length;
            w.A._failedSkinURLs[key] = Date.now() - 31000;
            give = false;
            w.h.load(u);
            const second = { active: w.Q.activeCount, open: w.A._lmSkinRequests!.get(key)!.state };
            oldLoad.call(cached);
            check('PX-SKIN-REQUEST-OWNERSHIP: all places failed while the IndexedDB copy decodes: pending until its 8 s deadline, then one negative entry; its late decode (also during a new request) publishes nothing',
                wait.pending && !wait.failed && fired === 1 && !afterDeadline.pending && afterDeadline.failed && afterDeadline.warn === 1 && lateJobs === 0 &&
                second.active === 1 && second.open === 'open' && w.jobs.length === 0 && w.A._pendingSkinLoads.has(key),
                JSON.stringify({ wait, fired, afterDeadline, lateJobs, second, jobs: w.jobs.length }));
        }
        /* LMSkinStorage.get that throws: the network still loads the picture */
        {
            const h = harness();
            h.ctx.LMSkinStorage = { get() { throw new Error('idb'); }, put() { } };
            h.load(u);
            await h.settle();
            check('PX-SKIN-REQUEST-OWNERSHIP: LMSkinStorage.get that throws does not strand the URL: the network loads it once, slot freed',
                h.jobs.length === 1 && h.ctx._skinLoadQueue.activeCount === 0 && !h.A._pendingSkinLoads.has(key) && !h.A._failedSkinURLs[key], JSON.stringify(h.requests));
        }
        /* a queued download dropped on a server change: no negative entry; that old entry cannot cancel a newer request */
        {
            const w2 = own({});
            /* another download holds the only slot: this one waits in the queue */
            w2.h.load(L + 'vanillaskins/other_one.png');
            w2.Q.maxConcurrent = 1;
            w2.h.load(u);
            /* what dropQueued does to each waiting entry (lmSkinQueueTrim, then its cancel) */
            const oldCancel = w2.Q.queue[w2.Q.queue.length - 1].cancel;
            w2.Q.queue.pop();
            oldCancel();
            const dropped = { pending: w2.A._pendingSkinLoads.has(key), failed: failed(w2.A), state: w2.A._lmSkinRequests!.has(key) };
            w2.h.load(u);
            oldCancel();
            check('PX-SKIN-REQUEST-OWNERSHIP: a dropped queued download ends without a negative entry; its old queue entry cannot cancel the next request',
                !dropped.pending && !dropped.failed && !dropped.state && w2.A._pendingSkinLoads.has(key) && w2.A._lmSkinRequests!.get(key)!.state === 'open' && w2.Q.queue.length === 1,
                JSON.stringify({ dropped, queued: w2.Q.queue.length }));
        }
        /* no AbortController: the fetch deadline still ends the fetch phase; its late answer is ignored */
        {
            const w = own({ fetch: true });
            let answer: ((r: unknown) => void) | null = null;
            let blobs = 0;
            w.h.ctx.URL = { createObjectURL: () => { blobs++; return 'blob:x'; }, revokeObjectURL() { } };
            w.h.ctx.AbortController = undefined as unknown as HarnessContext['AbortController'];
            w.h.ctx.fetch = (s: string) => { w.h.requests.push(['fetch', s]); return new Promise((res) => { answer = res; }); };
            w.h.load(u);
            const fired = w.fire(8000);
            answer!({ ok: true, status: 200, blob: () => Promise.resolve({ size: 5000 }) });
            await w.h.settle();
            const late = { imgs: w.imgs.length, blobs };
            w.loadImg(w.imgs[0]);
            check('PX-SKIN-REQUEST-OWNERSHIP: without AbortController the fetch deadline still moves to the direct Image; the late fetch answer is not read (no Blob image), the Image is accepted once, slot freed',
                fired === 1 && late.imgs === 1 && late.blobs === 0 && w.jobs.length === 1 && w.Q.activeCount === 0, JSON.stringify({ fired, late, jobs: w.jobs.length }));
        }
        /* URL.createObjectURL that throws on the fetched Blob: the direct Image path loads it, slot freed */
        {
            const h = harness();
            h.ctx.URL = { createObjectURL: () => { throw new Error('url'); }, revokeObjectURL() { } };
            h.load(u);
            await h.settle();
            check('PX-SKIN-REQUEST-OWNERSHIP: a Blob whose object URL cannot be made goes on with the direct Image (no stranded slot)',
                h.requests.map((r) => r[0]).join() === 'fetch,img' && h.jobs.length === 1 && h.ctx._skinLoadQueue.activeCount === 0 && !h.A._pendingSkinLoads.has(key), JSON.stringify(h.requests));
        }
        /* the CPU queue throws on the hand-over: the URL is not left pending and not marked failed */
        {
            const w = own({ autoComplete: true, jobThrows: true });
            w.h.load(u);
            w.loadImg(w.imgs[0]);
            const mem = (w.h.ctx as unknown as { _skinMemoryCache: Map<string, unknown> })._skinMemoryCache;
            check('PX-SKIN-REQUEST-OWNERSHIP: a CPU queue hand-over that throws releases the URL (memory cache keeps the picture) without a negative entry, slot freed',
                !w.A._pendingSkinLoads.has(key) && !failed(w.A) && mem.get(key) === w.imgs[0] && w.Q.activeCount === 0, JSON.stringify({ pending: w.A._pendingSkinLoads.has(key), active: w.Q.activeCount }));
        }
        /* the request is no longer the URL's open one while its direct Image downloads: the late load
         * publishes nothing, removes only its own placeholder and still gives back the slot */
        {
            const w = own({});
            w.h.load(u);
            const direct = w.imgs[0];
            const placeholder = w.h.A.customSkinsCache[key] === direct;
            w.A._lmSkinRequests!.delete(key);
            w.loadImg(direct);
            check('PX-SKIN-REQUEST-OWNERSHIP: a late direct Image load of a request that is no longer open publishes nothing, removes its own placeholder and frees its slot',
                placeholder && w.jobs.length === 0 && w.h.A.customSkinsCache[key] === undefined && direct.removed === 1 && w.Q.activeCount === 0 && !failed(w.A),
                JSON.stringify({ jobs: w.jobs.length, active: w.Q.activeCount, removed: direct.removed }));
        }
    }
    /* 11. #32: version-like substrings (4.0..4.3, 14.2, ?v=4.1) in custom skin URLs load once,
     * deduplicate and cache; Imgur keeps no-referrer, and invalid/video/blank/404 guards stay */
    {
        const versionUrls = [
            'https://example.test/skin-4.0.png',
            'https://example.test/skin.png?v=4.1',
            'https://cdn.example.test/14.2/skin.png',
            'https://192.168.4.3/skins/hero.png',
            'https://i.imgur.com/ab4.2cd.png'
        ];
        const h = harness({ net: (u) => /fail-4\.3/.test(u) ? 404 : 200 });
        versionUrls.forEach((u) => { h.load(u); h.load(u); });
        await h.settle();
        const reqAfterFirst = h.requests.length;
        versionUrls.forEach(h.load);
        await h.settle();
        const imgurOpt = h.fetchOpts.find((e) => e[0] === 'https://i.imgur.com/ab4.2cd.png');
        check('loadSkin #32: URLs with 4.0-4.3 / 14.2 / query version load and decode once with dedup and cache intact (' + reqAfterFirst + ' reqs, ' + h.jobs.length + ' jobs)',
            reqAfterFirst === versionUrls.length && h.requests.length === reqAfterFirst && h.jobs.length === versionUrls.length &&
            versionUrls.every((u) => h.jobs.indexOf(u) >= 0 && !!h.A.customSkinsCache[u]), JSON.stringify(h.requests));
        check('loadSkin #32: imgur URL with 4.2 preserves no-referrer', !!(imgurOpt && imgurOpt[1] && imgurOpt[1].referrerPolicy === 'no-referrer'));

        const guardUrls = ['not-a-url', 'http://localhost/skin-4.0.png', 'https://example.test/skin-4.0.mp4', 'https://example.test/skin.webm?v=4.1'];
        h.ctx._lmBlankSkins['https://example.test/blank-4.2.png'] = 1;
        guardUrls.push('https://example.test/blank-4.2.png');
        guardUrls.forEach(h.load);
        await h.settle();
        check('loadSkin #32: invalid, video (.mp4/.webm) and blank URLs still rejected', h.requests.length === reqAfterFirst && h.jobs.length === versionUrls.length, JSON.stringify(h.requests.slice(reqAfterFirst)));

        const failUrl = 'https://example.test/fail-4.3.png';
        h.load(failUrl);
        await h.settle();
        const reqAfterFail = h.requests.length;
        h.load(failUrl);
        await h.settle();
        check('loadSkin #32: failed 4.3 URL still enters negative cache and suppresses immediate retry',
            reqAfterFail === reqAfterFirst + 1 && h.requests.length === reqAfterFail && !!h.A._failedSkinURLs[failUrl] && h.jobs.length === versionUrls.length);
    }
    /* ---- #91 CV-05 / CV-06 / CV-07: official custom drawings, canonical identity, CORS loadSkin & blank heuristic ---- */
    {
        const uuidId = '%custom_1a6113a4-8cfc-4f5b-9de6-38c150bba606_e7ed0605-832c-41f1-8d3c-2be405c78a0a';
        const skinFormId = 'skin_' + uuidId.slice(1);
        const canonPng = 'https://configs.agario.miniclippt.com/live/custom_skins/' + skinFormId + '.png';
        check('#91 CV-06: exact UUID case/dashes/underscores, % / skin_ alias & trailing ? collapsing',
            R.custom(uuidId) === canonPng && R.custom(skinFormId) === canonPng &&
            R.officialCustomUrl(uuidId) === canonPng && R.officialCustomUrl(skinFormId) === canonPng &&
            R.resolve(canonPng + '?').key === canonPng && R.resolve(canonPng + '?').cands[0] === canonPng &&
            R.resolve(canonPng + '?v=2').key === canonPng + '?v=2');
        check('#91 CV-06: traversal, encoded separators, arbitrary nicknames and host spoofs rejected',
            R.custom('../evil') === '' && R.custom('%custom_a%2fb') === '' && R.custom('bob') === '' &&
            R.custom('https://evil.com/x.png') === '' && R.officialCustomUrl('custom_1') === '' && R.officialCustomUrl('12345') === '' &&
            R.classify('../custom_1') === 'unknown' && R.classify('%custom_a/b') === 'unknown' &&
            R.isOfficialCustomUrl(canonPng) === true && R.isOfficialCustomUrl(canonPng + '?') === true &&
            R.isOfficialCustomUrl('https://configs.agario.miniclippt.com.evil.test/live/custom_skins/' + skinFormId + '.png') === false &&
            R.isOfficialCustomUrl('https://evil.test/?configs.agario.miniclippt.com/live/custom_skins/' + skinFormId + '.png') === false);

        /* CV-05: official custom-skins CDN uses CORS fetch (mode: cors, credentials: omit), single request on success, single request on 403/404 */
        const hCors = harness({ net: () => 200 });
        hCors.load(canonPng);
        await hCors.settle();
        const corsOpt = hCors.fetchOpts.find((e) => e[0] === canonPng);
        check('#91 CV-05: official custom_skins CDN loads via CORS fetch (credentials omit, 1 request, 1 decode)',
            hCors.requests.length === 1 && hCors.requests[0][0] === 'fetch' && hCors.jobs.length === 1 &&
            !!(corsOpt && corsOpt[1].mode === 'cors' && corsOpt[1].credentials === 'omit'), JSON.stringify(hCors.requests));

        const h403 = harness({ net: () => 403 });
        h403.load(canonPng);
        h403.load(canonPng);
        await h403.settle();
        check('#91 CV-05: official custom_skins 403 does not retry no-store or duplicate via <img> tag and enters cooldown',
            h403.requests.length === 1 && !!h403.A._failedSkinURLs[canonPng], JSON.stringify(h403.requests));

        /* CV-05: warm legacy HTTP cache CORS rejection recovers once via cache:'no-store' in same slot */
        const hWarm = harness({ net: () => 200 });
        const warmBaseFetch = hWarm.ctx.fetch;
        let warmCalls = 0;
        hWarm.ctx.fetch = (u: string, o?: FetchOptions) => {
            warmCalls++;
            if (warmCalls === 1) {
                hWarm.requests.push(['fetch', u]);
                hWarm.fetchOpts.push([u, o || {}]);
                return Promise.reject(new TypeError('Legacy cache lacks ACAO'));
            }
            return warmBaseFetch(u, o);
        };
        hWarm.load(canonPng);
        await hWarm.settle();
        const warmRetryOpt = hWarm.fetchOpts[1] && hWarm.fetchOpts[1][1];
        check('#91 CV-05: warm HTTP cache CORS rejection retries once with cache:no-store and recovers without negative cache',
            hWarm.requests.length === 2 && hWarm.requests[0][0] === 'fetch' && hWarm.requests[1][0] === 'fetch' &&
            hWarm.jobs.length === 1 && !hWarm.A._failedSkinURLs[canonPng] &&
            !!(warmRetryOpt && warmRetryOpt.cache === 'no-store' && warmRetryOpt.mode === 'cors' && warmRetryOpt.credentials === 'omit' && warmRetryOpt.referrerPolicy === 'no-referrer'),
            JSON.stringify({ reqs: hWarm.requests, opts: hWarm.fetchOpts }));

        /* CV-05: simulated repeated CORS refusal on fetch retries once (no-store) then falls back ONCE to anonymous <img> with no-referrer (never tainted no-CORS) */
        const hRefuse = harness({ net: () => 200 });
        const imgAttrs: FakeImage[] = [];
        hRefuse.ctx.fetch = (u: string) => { hRefuse.requests.push(['fetch', u]); return Promise.reject(new TypeError('CORS blocked')); };
        const OrigImg = hRefuse.ctx.Image;
        hRefuse.ctx.Image = (function (this: FakeImage) { OrigImg.call(this); imgAttrs.push(this); } as unknown as new () => FakeImage);
        hRefuse.load(canonPng);
        await hRefuse.settle();
        check('#91 CV-05: repeated CORS fetch refusal retries once (no-store) then falls back once to anonymous <img> with no-referrer and decodes',
            hRefuse.requests.length === 3 && hRefuse.requests[0][0] === 'fetch' && hRefuse.requests[1][0] === 'fetch' && hRefuse.requests[2][0] === 'img' &&
            hRefuse.jobs.length === 1 && imgAttrs[0].crossOrigin === 'anonymous' && imgAttrs[0].referrerPolicy === 'no-referrer',
            JSON.stringify({ reqs: hRefuse.requests, img: imgAttrs[0] && { xo: imgAttrs[0].crossOrigin, rp: imgAttrs[0].referrerPolicy } }));

        /* #91 c10/c11: anonymous fallback Image rejection enters negative cooldown with zero cache publications */
        const hRefuseFail = harness({ net: () => 200 });
        const imgFailAttrs: FakeImage[] = [];
        hRefuseFail.ctx.fetch = (u: string) => { hRefuseFail.requests.push(['fetch', u]); return Promise.reject(new TypeError('CORS blocked')); };
        hRefuseFail.ctx.Image = (function (this: FakeImage) {
            const self = this;
            this.width = 0; this.height = 0;
            Object.defineProperty(this, 'src', {
                set(v: string) { self._s = v; queueMicrotask(() => { self.complete = true; if (self.onerror) self.onerror(); }); },
                get() { return self._s || ''; }
            });
            imgFailAttrs.push(this);
        } as unknown as new () => FakeImage);
        hRefuseFail.load(canonPng);
        await hRefuseFail.settle();
        check('#91 c10/c11: refused anonymous <img> fallback enters negative cache with zero publications (no tainted asset)',
            hRefuseFail.requests.length === 2 && imgFailAttrs.length === 1 && imgFailAttrs[0].crossOrigin === 'anonymous' &&
            imgFailAttrs[0].referrerPolicy === 'no-referrer' && hRefuseFail.jobs.length === 0 && !!hRefuseFail.A._failedSkinURLs[canonPng],
            JSON.stringify({ reqs: hRefuseFail.requests, jobs: hRefuseFail.jobs, failed: !!hRefuseFail.A._failedSkinURLs[canonPng] }));

        /* #91 Gap #91-2 (a1): IndexedDB winner abort suppresses cache:'no-store' retry for official custom URLs */
        const hIdb = harness({ net: () => 200 });
        hIdb.ctx.Blob = (function () { } as unknown as new () => Record<string, unknown>);
        hIdb.ctx.AbortController = (function (this: FakeAbortController) {
            const sig: FakeSignal = this.signal = { aborted: false, onabort: null };
            this.abort = function () { sig.aborted = true; if (sig.onabort) sig.onabort(); };
        } as unknown as new () => FakeAbortController);
        hIdb.ctx.fetch = (u: string, o?: FetchOptions) => {
            hIdb.requests.push(['fetch', u]);
            hIdb.fetchOpts.push([u, o || {}]);
            return new Promise((_res, rej) => {
                if (o && o.signal) o.signal.onabort = () => rej(new Error('Aborted by IndexedDB winner'));
            });
        };
        let idbCb: ((b: unknown) => void) | null = null;
        hIdb.ctx.LMSkinStorage = { get(_u, cb) { idbCb = cb; }, put() { } };
        hIdb.load(canonPng);
        idbCb!(new hIdb.ctx.Blob());
        await hIdb.settle();
        check('#91 Gap #91-2: IndexedDB winner aborts official custom fetch without cache:no-store retry or <img> fallback',
            hIdb.requests.length === 1 && hIdb.requests[0][0] === 'fetch' && hIdb.fetchOpts.length === 1 &&
            !hIdb.fetchOpts[0][1].cache && hIdb.jobs.length === 1 && !hIdb.A._failedSkinURLs[canonPng] &&
            hIdb.ctx._skinLoadQueue.activeCount === 0,
            JSON.stringify({ reqs: hIdb.requests, opts: hIdb.fetchOpts, jobs: hIdb.jobs }));

        /* #91 Gap #91-2 (a2): timeout abort suppresses cache:'no-store' retry for official custom URLs */
        const hTimeout = harness({ net: () => 200 });
        const toTimers = new Map<number, { f: () => void; ms?: number | undefined }>();
        let toTid = 0;
        hTimeout.ctx.setTimeout = (f: () => void, ms?: number) => { toTimers.set(++toTid, { f, ms }); return toTid; };
        hTimeout.ctx.clearTimeout = (id: number) => { toTimers.delete(id); };
        hTimeout.ctx.AbortController = (function (this: FakeAbortController) {
            const sig: FakeSignal = this.signal = { aborted: false, onabort: null };
            this.abort = function () { sig.aborted = true; if (sig.onabort) sig.onabort(); };
        } as unknown as new () => FakeAbortController);
        hTimeout.ctx.fetch = (u: string, o?: FetchOptions) => {
            hTimeout.requests.push(['fetch', u]);
            hTimeout.fetchOpts.push([u, o || {}]);
            return new Promise((_res, rej) => {
                if (o && o.signal) o.signal.onabort = () => rej(new Error('Timeout abort'));
            });
        };
        hTimeout.load(canonPng);
        await hTimeout.settle();
        const fetchTimerEntry = [...toTimers.entries()].find((e) => e[1].ms === 8000);
        if (fetchTimerEntry) { toTimers.delete(fetchTimerEntry[0]); fetchTimerEntry[1].f(); }
        await hTimeout.settle();
        check('#91 Gap #91-2: timeout abort suppresses cache:no-store retry on official custom fetch',
            hTimeout.fetchOpts.length === 1 && !hTimeout.fetchOpts.some((e) => e[1] && e[1].cache === 'no-store') &&
            hTimeout.requests.length === 2 && hTimeout.requests[0][0] === 'fetch' && hTimeout.requests[1][0] === 'img' &&
            hTimeout.jobs.length === 1,
            JSON.stringify({ reqs: hTimeout.requests, opts: hTimeout.fetchOpts }));

        /* #91 Gap #91-2 (b): non-official third-party URLs do NOT trigger cache:'no-store' retry on fetch rejection */
        const hThird = harness({ net: () => 200 });
        const thirdUrls = ['https://i.imgur.com/AbCdE12.png', 'https://example.test/third-party.png'];
        hThird.ctx.fetch = (u: string, o?: FetchOptions) => {
            hThird.requests.push(['fetch', u]);
            hThird.fetchOpts.push([u, o || {}]);
            return Promise.reject(new TypeError('CORS blocked'));
        };
        thirdUrls.forEach(hThird.load);
        await hThird.settle();
        check('#91 Gap #91-2: non-official third-party URLs do not retry cache:no-store on fetch rejection',
            hThird.fetchOpts.length === 2 && !hThird.fetchOpts.some((e) => e[1] && e[1].cache === 'no-store') &&
            hThird.requests.filter((r) => r[0] === 'fetch').length === 2 &&
            hThird.requests.filter((r) => r[0] === 'img').length === 2 && hThird.jobs.length === 2,
            JSON.stringify({ reqs: hThird.requests, opts: hThird.fetchOpts }));

        /* CV-07: real _lmSkinLooksEmpty rejects black/sparse for third-party, accepts black/sparse for official, keeps 100%-transparent empty rejected */
        const leSrc = fn('_lmSkinLooksEmpty');
        if (leSrc) {
            const fillData = (rgba: Uint8ClampedArray) => ({ getContext: () => ({ drawImage() { }, getImageData: () => ({ data: rgba }) }) });
            const solidBlack = new Uint8ClampedArray(24 * 24 * 4);
            for (let i = 0; i < solidBlack.length; i += 4) { solidBlack[i] = 0; solidBlack[i + 1] = 0; solidBlack[i + 2] = 0; solidBlack[i + 3] = 255; }
            const sparse17 = new Uint8ClampedArray(24 * 24 * 4);
            for (let p = 0; p < 17; p++) { sparse17[p * 4] = 220; sparse17[p * 4 + 3] = 255; }
            const fullyTransparent = new Uint8ClampedArray(24 * 24 * 4);
            let cur = solidBlack;
            const ectx = { window: {}, document: { createElement: () => fillData(cur) } } as unknown as {
                _lmSkinLooksEmpty(img: Record<string, unknown>, official: boolean): boolean;
            };
            vm.createContext(ectx);
            vm.runInContext(leSrc, ectx);
            const blk3 = ectx._lmSkinLooksEmpty({}, false), blkOff = ectx._lmSkinLooksEmpty({}, true);
            cur = sparse17;
            const sp3 = ectx._lmSkinLooksEmpty({}, false), spOff = ectx._lmSkinLooksEmpty({}, true);
            cur = fullyTransparent;
            const trOff = ectx._lmSkinLooksEmpty({}, true);
            check('#91 CV-07: dark/sparse drawings kept for official custom URLs while 100% transparent & third-party black/sparse still rejected',
                blk3 === true && blkOff === false && sp3 === true && spOff === false && trOff === true,
                JSON.stringify({ blk3, blkOff, sp3, spOff, trOff }));
        }
    }

    /* ---- nothing per call ---- */
    {
        const u = L + 'lowresskins/fungi_warlord.png';
        const a = R.resolve(u), size = R.cacheSize();
        let same = true;
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < 200000; i++) if (R.resolve(u) !== a) same = false;
        const ns = Number(process.hrtime.bigint() - t0) / 200000;
        report.resolveNs = Math.round(ns);
        check('resolve(): the same object for the same input, cache does not grow (' + report.resolveNs + ' ns per repeated call)', same && R.cacheSize() === size);
        const h = harness();
        h.load(u);
        await h.settle();
        const before = h.requests.length;
        const t1 = process.hrtime.bigint();
        for (let i = 0; i < 20000; i++) h.load(u);
        report.loadSkinRepeatNs = Math.round(Number(process.hrtime.bigint() - t1) / 20000);
        check('loadSkin of a loaded skin, 20000 times: no request, no job (' + report.loadSkinRepeatNs + ' ns per call)', h.requests.length === before && h.jobs.length === 1);
    }
    console.log('measured: ' + JSON.stringify(report));
    console.log(failed ? failed + ' FAILED' : 'skin resolver ok');
    process.exit(failed ? 1 : 0);
})().catch((e: { stack?: unknown } | null | undefined) => { console.log('FAIL exception ' + (e && e.stack || e)); process.exit(1); });
