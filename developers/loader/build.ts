/* Writes the shared Legend Express bootstrap (developers/loader/shared.js) into both loaders, between their
 * lmx-shared markers: the userscript LMexpress/LMexpress.user.js and the extension's LMexpress/extension/content.js.
 * Everything outside the markers is that loader's own browser adapter.
 *   node developers/loader-build.js            write both
 *   node developers/loader-build.js --check    exit 1 when one is out of date (nothing written)
 * After a change of content.js, rebuild the extension packages: node developers/extension-zip.js */
import fs = require('fs');
import path = require('path');

type LoaderProducts = Record<string, string>;
type CoreModuleRow = [flag: string, path: string];
interface LoaderMarkedRegion { start: number; end: number; body: string; }
const root = path.join(__dirname, '..', '..');
const SOURCE = path.join(__dirname, 'shared.js');
const TARGETS = ['LMexpress/LMexpress.user.js', 'LMexpress/extension/content.js'];
const A = '/* lmx-shared:start */', B = '/* lmx-shared:end */';
const CORE_OWNER = 'LMexpress/engine/core/loader/feature-loaders.js';

// Paired migration only: each complete artifact has exactly one final writer.
type LoaderReader = (rel: string) => string;
const CORE_MASTER = 'LMexpress/engine/ogario.v4.master.js';
const CORE_MAIN = 'LMexpress/LMexpress.js';
const CORE_ENGINE = 'LMexpress/engine/ogario.v4.js';
const CORE_PUBLIC_ADAPTERS = [
    'LMexpress/LMexpress.sniff.js',
    'LMexpress/LMexpress.sniff2.js',
    'LMexpress/LMexpress.sniff3.js',
    'LMexpress/legend.sniff2.js',
    'LMexpress/lm_extended_ui.js'
];
const CORE_NATIVE_OUTPUTS = [CORE_OWNER, CORE_MASTER, CORE_MAIN, CORE_ENGINE, ...CORE_PUBLIC_ADAPTERS];
function readRepo(rel: string): string {
    return fs.readFileSync(path.join(root, rel), 'utf8');
}
function nativeCoreOutputs(read: LoaderReader = readRepo): string[] {
    const data: unknown = JSON.parse(read('developers/typescript.sources.json'));
    if (!data || typeof data !== 'object' || !('sources' in data) || !Array.isArray(data.sources))
        throw new Error('Invalid TypeScript manifest for core-loader ownership');
    const active = new Set<string>();
    for (const row of data.sources as unknown[]) {
        if (!row || typeof row !== 'object' || !('output' in row) || typeof row.output !== 'string')
            throw new Error('Invalid TypeScript source row');
        if (CORE_NATIVE_OUTPUTS.indexOf(row.output) < 0) continue;
        if (active.has(row.output) || !('source' in row) || row.source !== row.output.replace(/\.js$/, '.ts'))
            throw new Error('Invalid or duplicate core-loader TypeScript source: ' + row.output);
        active.add(row.output);
    }
    const existing = Number(active.has(CORE_OWNER)) + Number(active.has(CORE_MASTER));
    const bootloaders = Number(active.has(CORE_MAIN)) + Number(active.has(CORE_ENGINE));
    const adapters = CORE_PUBLIC_ADAPTERS.filter(rel => active.has(rel)).length;
    if (existing === 1 || bootloaders === 1)
        throw new Error('Core loaders must migrate together within each pair');
    if (bootloaders && existing !== 2)
        throw new Error('Native compatibility bootloaders require the native feature/master pair');
    if (adapters && (adapters !== CORE_PUBLIC_ADAPTERS.length || existing !== 2 || bootloaders !== 2))
        throw new Error('Public adapters must migrate together after both native loader pairs');
    return CORE_NATIVE_OUTPUTS.filter(rel => active.has(rel));
}

const CORE_TARGETS = [
    'LMexpress/LMexpress.js', 'LMexpress/LMexpress.sniff.js',
    'LMexpress/LMexpress.sniff2.js', 'LMexpress/LMexpress.sniff3.js',
    'LMexpress/legend.sniff2.js', 'LMexpress/lm_extended_ui.js',
    'LMexpress/engine/ogario.v4.js'
];

const norm = (s: string): string => s.replace(/\r\n/g, '\n');
/* the source without its header comment (the region names it instead) */
function region(): string {
    const src = norm(fs.readFileSync(SOURCE, 'utf8'));
    const body = src.replace(/^\/\*[\s\S]*?\*\/\n+/, '');
    if (/[^\x00-\x7e]/.test(body)) throw new Error('developers/loader/shared.js must be ASCII (the userscript is)');
    return A + ' /* GENERATED from developers/loader/shared.js by developers/loader-build.js: edit it there */\n' + body.replace(/\n*$/, '\n');
}

function build(): LoaderProducts {
    const out: LoaderProducts = {}, shared = region();
    for (const rel of TARGETS) {
        const old = norm(fs.readFileSync(path.join(root, rel), 'utf8'));
        const a = old.indexOf(A), b = old.indexOf(B);
        if (a < 0 || b < a) throw new Error(rel + ': lmx-shared markers not found');
        out[rel] = old.slice(0, a) + shared + old.slice(b);
    }
    return out;
}

function coreRegion(src: string, rel: string): RegExpExecArray {
    const begin = '/* lm-loader bootstrap (begin)', end = 'lm-loader bootstrap (end) */';
    const match = /\n {4}\/\* lm-loader bootstrap \(begin\)[\s\S]*?lm-loader bootstrap \(end\) \*\/\n/.exec(src);
    if (!match || src.split(begin).length !== 2 || src.split(end).length !== 2)
        throw new Error(rel + ': expected exactly one core bootstrap region');
    return match;
}
function marked(src: string, label: string, rel: string): LoaderMarkedRegion {
    const a = '    /* ' + label + ':begin */', b = '    /* ' + label + ':end */';
    const start = src.indexOf(a), end = src.indexOf(b);
    if (start < 0 || end < start || src.split(a).length !== 2 || src.split(b).length !== 2)
        throw new Error(rel + ': expected one ' + label + ' region');
    return { start, end: end + b.length, body: src.slice(start + a.length + 1, end - 1) };
}
function inject(src: string, label: string, body: string, rel: string): string {
    const m = marked(src, label, rel);
    return src.slice(0, m.start) + '    /* ' + label + ':begin */\n' + body + '\n    /* ' + label + ':end */' + src.slice(m.end);
}
function coreInventory(engine: string, read: LoaderReader): string {
    const rel = 'LMexpress/engine/ogario.v4.js';
    const body = marked(engine, 'lm-core-modules', rel).body;
    const match = /^    var MODULES = \[\n([\s\S]*)\n    \];$/.exec(body);
    if (!match) throw new Error(rel + ': malformed MODULES array');
    const lines = match[1].split('\n'), rows = lines.map((line, i): CoreModuleRow => {
        const m = /^        \['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\](,?)$/.exec(line);
        if (!m || (i < lines.length - 1 && !m[3])) throw new Error(rel + ': invalid MODULES row ' + (i + 1));
        return [m[1], m[2]];
    });
    if (new Set(rows.map((r) => r[0])).size !== rows.length || new Set(rows.map((r) => r[1])).size !== rows.length)
        throw new Error(rel + ': duplicate flag or path');
    const last = rows[rows.length - 1];
    if (!last || last[0] !== '_lmCore_feature_loaders' || last[1] !== 'loader/feature-loaders.js')
        throw new Error(rel + ': feature loader must be last');
    for (const [flag, p] of rows) {
        const text = norm(read('LMexpress/engine/core/' + p));
        if (!text.includes('window.' + flag + ' = true')) throw new Error(p + ': missing completion assignment ' + flag);
    }
    for (const page of ['play.html', 'LMexpress/LMexpress.html']) {
        const html = norm(read(page)).replace(/<!--[\s\S]*?-->/g, '');
        const scripts = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(['"])(.*?)\2[^>]*>/gi)]
            .filter((m) => /\/LMexpress\/engine\/core\//.test(m[3]));
        const actual = scripts.map((m) => {
            if (/\s(?:async|defer)(?:\s|=|>)/i.test(m[0])) throw new Error(page + ': asynchronous core script');
            return m[3].split('/LMexpress/engine/core/')[1].split(/[?#]/)[0];
        });
        if (JSON.stringify(actual) !== JSON.stringify(rows.map((r) => r[1])))
            throw new Error(page + ': core script order differs from MODULES');
    }
    return '    var requiredCore = [\n' + rows.slice(0, -1).map((r) => "        ['" + r[0] + "', '" + r[1] + "']").join(',\n') + '\n    ];';
}
function buildCore(read: LoaderReader = readRepo): LoaderProducts {
    const src = norm(read(CORE_OWNER));
    const canonical = coreRegion(src, CORE_OWNER)[0], out: LoaderProducts = {};
    for (const rel of CORE_TARGETS) {
        const old = norm(read(rel));
        const region = coreRegion(old, rel);
        out[rel] = old.slice(0, region.index) + canonical + old.slice(region.index + region[0].length);
    }
    const engine = 'LMexpress/engine/ogario.v4.js', main = 'LMexpress/LMexpress.js', master = 'LMexpress/engine/ogario.v4.master.js';
    const fail = marked(out[main], 'lm-required-failure', main).body;
    out[engine] = inject(out[engine], 'lm-required-failure', fail, engine);
    out[master] = inject(norm(read(master)), 'lm-required-failure', fail, master);
    out[CORE_OWNER] = inject(inject(src, 'lm-required-failure', fail, CORE_OWNER),
        'lm-required-core', coreInventory(out[engine], read), CORE_OWNER);
    return out;
}

function apply(files: LoaderProducts, check: boolean): string[] {
    const stale: string[] = [];
    for (const rel of Object.keys(files)) {
        const file = path.join(root, rel), old = fs.readFileSync(file, 'utf8');
        if (norm(old) === files[rel]) continue;
        stale.push(rel);
        /* keep the file's own line endings */
        if (!check) fs.writeFileSync(file, /\r\n/.test(old) ? files[rel].replace(/\n/g, '\r\n') : files[rel]);
    }
    return stale;
}
function run(check: boolean): string[] { return apply(build(), check); }
function runCore(check: boolean): string[] {
    const native = nativeCoreOutputs();
    const products = buildCore();
    // Compare every artifact. The classic emitter is the only writer of native
    // artifacts; this command never patches those in place.
    if (check || !native.length) return apply(products, check);
    const stale = native.filter(rel => norm(readRepo(rel)) !== products[rel]);
    if (stale.length)
        throw new Error('Native core-loader output differs; run build-typescript.js --write first: ' + stale.join(', '));
    for (const rel of native) delete products[rel];
    return apply(products, false);
}

function main(): void {
    const check = process.argv.indexOf('--check') >= 0;
    const core = process.argv.indexOf('--core') >= 0;
    const stale = core ? runCore(check) : run(check);
    if (check && stale.length) {
        console.log('out of date (run node developers/loader-build.js' + (core ? ' --core' : '') + '): ' + stale.join(', '));
        process.exit(1);
    }
    console.log(stale.length ? (check ? '' : 'written: ') + stale.join(', ') : 'loaders up to date');
}

export = { build, run, region, TARGETS, CORE_TARGETS, CORE_NATIVE_OUTPUTS, nativeCoreOutputs, buildCore, runCore, main };
if (require.main === module) main();
