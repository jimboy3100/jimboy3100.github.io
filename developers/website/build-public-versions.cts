/* Content-derived versions for direct public-site CSS and JS references.
 * Keep generated icon CSS and picture markup under their existing generators.
 * Translation versions include every language bundle used by that page.
 */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');
import i18nLib = require('../i18n/lib');
const { createHash } = crypto;

interface FontAssetItem {
    file: string;
    sha256: string;
    bytes?: number;
}
interface FontManifest {
    fonts: FontAssetItem[];
    licenses: FontAssetItem[];
}

const root = path.resolve(__dirname, '../..');
const read = (file: string): string => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
type Reader = (file: string) => string;
const contentVersion = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);
// Validate the local font snapshot before generating links to it.
function verifyFonts(): void {
    const fontDir = 'css/website/fonts/';
    const manifest = JSON.parse(read(fontDir + 'manifest.json')) as FontManifest;
    const fontCSS = ['public-fonts.css', 'clan-book-fonts.css', 'public-help-fonts.css', 'public-legacy-fonts.css', 'monitor-fonts.css'].map(name => read('css/website/' + name)).join('\n');
    const fontNames = new Set<string>();
    for (const item of manifest.fonts) {
        if (!/^(inter|roboto-mono|crimson-text|playfair-display|rock-salt|neuton|oswald|amatic-sc|open-sans)-[a-f0-9]{16}\.woff2$/.test(item.file) || fontNames.has(item.file)) throw Error('Invalid font manifest entry');
        const data = fs.readFileSync(path.join(root, fontDir + item.file));
        const hash = createHash('sha256').update(data).digest('hex');
        if (hash !== item.sha256 || !item.file.includes(hash.slice(0, 16)) || data.length !== item.bytes || data.subarray(0, 4).toString() !== 'wOF2') throw Error('Invalid font asset: ' + item.file);
        fontNames.add(item.file);
    }
    const cssFonts = new Set([...fontCSS.matchAll(/url\(\/css\/website\/fonts\/([^)]*)\)/g)].map(m => m[1]));
    if (cssFonts.size !== fontNames.size || [...cssFonts].some(name => !fontNames.has(name)) || /url\(https?:/i.test(fontCSS)) throw Error('Font CSS and manifest differ');
    for (const item of manifest.licenses) {
        if (!/^(inter|roboto-mono|crimson-text|playfair-display|rock-salt|neuton|oswald|amatic-sc|open-sans)-(OFL|LICENSE)\.txt$/.test(item.file) || createHash('sha256').update(read(fontDir + item.file)).digest('hex') !== item.sha256) throw Error('Invalid font license: ' + item.file);
    }
}

const shared = [
    'css/website/normalize.css',
    'css/website/public-fonts.css',
    'css/website/public-site.css',
    'lib/lm-public-site.js',
    'lib/lm-public-media.js'
];
const pages: Record<string, string[]> = {
    'nicks/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'css/website/public-nicks.css', 'lib/lm-public-site.js', 'nicks/symbols.js', 'nicks/nick-ui.js'],
    'skins/skinchecker.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js'],
    'skinrotator.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js',
        'LMexpress/modules/server/snez-api.js', 'LMexpress/modules/server/agar-versions.js'],
    'index.html': [...shared, 'css/website/home-refresh.css', 'lib/lm-news-changelog.js',
        'lib/lm-server-status.js', 'lib/lm-knowledge-assistant.js', 'css/website/knowledge-assistant.css'],
    'Lc/Lc.html': [...shared, 'lib/lm-clan-quote.js'],
    'compare.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'privacy.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'terms.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'knowledge/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    '404.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'LMmobile/index.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js'],
    'developers/videoskins.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-public-media.js'],
    'Lc/rules.html': ['css/website/clan-book-fonts.css'],
    'Lc/members.html': ['css/website/help-normalize.css', 'css/website/public-legacy-fonts.css'],
    'LMexpress/olddeals.html': ['css/website/public-fonts.css', 'css/website/public-site.css', 'css/website/public-utilities.css', 'lib/lm-public-site.js', 'lib/lm-public-utilities.js'],
    'monitor/index.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'monitor/history.html': ['css/website/monitor-fonts.css', 'css/website/public-site.css', 'css/website/public-monitor.css', 'lib/lm-public-site.js', 'lib/lm-public-monitor.js'],
    'extras/legendffa.html': ['css/website/help-normalize.css', 'css/website/public-help-fonts.css', 'css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js', 'lib/lm-server-status.js'],
    'changelog.html': ['css/website/public-site.css', 'lib/lm-public-site.js'],
    'skins/index.html': ['css/website/public-site.css', 'css/website/public-fonts.css', 'css/website/public-galleries.css', 'lib/lm-public-site.js', 'lib/lm-public-galleries.js'],
    'themes/index.html': ['css/website/public-site.css', 'css/website/public-fonts.css', 'css/website/public-galleries.css', 'lib/lm-public-site.js', 'lib/lm-public-galleries.js',
        'LMexpress/modules/server/snez-api.js']
};
const bridgePages = [
    'LMexpress/olddeals.html',
    'changelog.html',
    'compare.html',
    'developers/videoskins.html',
    'extras/legendffa.html',
    'index.html',
    'knowledge/index.html',
    'monitor/history.html',
    'monitor/index.html',
    'nicks/index.html',
    'privacy.html',
    'skinrotator.html',
    'skins/index.html',
    'skins/skinchecker.html',
    'terms.html',
    'themes/index.html',
];
function bridgeStamper(readFile: Reader = read): (page: string, original: string) => string {
    const version = contentVersion(readFile('lib/lm-theme-bridge.js'));
    const re = /(<script\b[^>]*\bsrc=")(https:\/\/www\.legendmod\.ml\/lib\/lm-theme-bridge\.js|\/lib\/lm-theme-bridge\.js)(?:\?v=[a-zA-Z0-9-]+)?("[^>]*>)/g;
    return (page: string, original: string): string => {
        const matches = [...original.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one lm-theme-bridge.js reference');
        return original.replace(re, '$1$2?v=' + version + '$3');
    };
}
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* the page with each listed asset reference carrying the content hash of that asset: the text and the
 * number of references */
function assetVersions(page: string, html: string, readFile: Reader = read): { text: string; count: number } {
    if (!Object.hasOwn(pages, page)) throw Error(page + ': not a versioned public page');
    const files = pages[page];
    let next = html;
    for (const file of files) {
        const version = contentVersion(readFile(file));
        const attr = file.endsWith('.css') ? 'href' : 'src';
        const re = new RegExp('\\b' + attr + '="/' + escaped(file) + '(?:\\?v=[a-zA-Z0-9-]+)?"', 'g');
        const matches = [...next.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one reference to ' + file);
        next = next.replace(re, attr + '="/' + file + '?v=' + version + '"');
    }
    return { text: next, count: files.length };
}
// Shared runtime revision and independent area revisions avoid page-specific cache keys.
const { CODES } = i18nLib;
// Public document and utility pages only; authentication and gameplay are excluded.
const translationPages = [
    '404.html',
    'LMexpress/addons/expanding-land-description.html',
    'LMexpress/olddeals.html',
    'LMexpress/utils/LcHistory/LcHistory.html',
    'LMmobile/index.html',
    'Lc/Afewthings.html',
    'Lc/Lc.html',
    'Lc/LcPartyMode.html',
    'Lc/articles/aboutrandomsquote.html',
    'Lc/articles/announcement-1-2-2018.html',
    'Lc/articles/announcement-18-10-2017.html',
    'Lc/articles/announcement-24-2-2018.html',
    'Lc/articles/announcement-26-10-2017.html',
    'Lc/articles/announcement-27-12-2025.html',
    'Lc/articles/announcement-29-12-2025.html',
    'Lc/articles/announcement-29a-12-2025.html',
    'Lc/articles/announcement-4-12-2017.html',
    'Lc/articles/announcement-5-10-2017.html',
    'Lc/articles/announcement4-11-2017.html',
    'Lc/articles/article69closed.html',
    'Lc/articles/article69legend.html',
    'Lc/articles/articleeuenemies.html',
    'Lc/articles/articlemod.html',
    'Lc/articles/assistants.html',
    'Lc/articles/eatensions.html',
    'Lc/articles/elite-players.html',
    'Lc/articles/enemyallies.html',
    'Lc/articles/lc-abandons-discord.html',
    'Lc/articles/lc-senpai.html',
    'Lc/articles/modders.html',
    'Lc/articles/websites-updated.html',
    'Lc/articles/whylc.html',
    'Lc/members.html',
    'Lc/rules.html',
    'changelog.html',
    'compare.html',
    'developers/videoskins.html',
    'extras/legendffa.html',
    'index.html',
    'knowledge/index.html',
    'monitor/history.html',
    'monitor/index.html',
    'nicks/index.html',
    'nicks/nicknamechars.html',
    'privacy.html',
    'skinrotator.html',
    'skins/index.html',
    'skins/skinchecker.html',
    'terms.html',
    'themes/index.html',
];
/* the i18n loader tag stamper: the runtime's content hash and the bundle version of every area the page loads */
function translationStamper(readFile: Reader = read): (page: string, original: string) => string {
    const translationRuntimeVersion = contentVersion(readFile('lib/lm-i18n.js'));
    const areaVersions = new Map<string, string>();
    function areaVersion(bundle: string): string {
        const cached = areaVersions.get(bundle);
        if (cached !== undefined) return cached;
        const hash = createHash('sha256');
        for (const code of CODES) {
            const file = 'languages/lm-' + (bundle === 'mod' ? '' : bundle + '-') + code + '.js';
            hash.update(file + '\0' + readFile(file) + '\0');
        }
        const val = hash.digest('hex').slice(0, 12);
        areaVersions.set(bundle, val);
        return val;
    }
    return (page: string, original: string): string => {
        const re = /<script\b[^>]*\bsrc="(?:https:\/\/www\.legendmod\.ml)?\/lib\/lm-i18n\.js(?:\?v=[a-zA-Z0-9-]+)?"[^>]*>/g;
        const matches = [...original.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one i18n loader');
        const tag = matches[0][0];
        const areas = /\bdata-areas="([^"]+)"/.exec(tag);
        if (!areas) throw Error(page + ': missing translation areas');
        const bundles = [...new Set(['site', ...areas[1].split(/\s+/).filter(Boolean)])].sort();
        for (const bundle of bundles) {
            if (!/^(mod|site(?:-[a-z0-9-]+)?)$/.test(bundle)) throw Error('Invalid area: ' + bundle);
        }
        const revisions = bundles.map(bundle => bundle + ':' + areaVersion(bundle)).join(' ');
        const versionedTag = tag.replace(/(\/lib\/lm-i18n\.js)(?:\?v=[a-zA-Z0-9-]+)?"/, '$1?v=' + translationRuntimeVersion + '"')
            .replace(/\sdata-bundle-versions="[^"]*"/g, '')
            .replace(/>$/, ' data-bundle-versions="' + revisions + '">');
        return original.replace(tag, versionedTag);
    };
}
function main(argv: readonly string[]): void {
    const check = argv.includes('--check');
    verifyFonts();
    let count = 0;
    const update = (file: string, label: string, original: string, next: string, reason: string): void => {
        if (next === original) return;
        if (check) throw Error(label + ': ' + reason);
        fs.writeFileSync(file, next);
    };
    for (const page of Object.keys(pages)) {
        const original = read(page), stamped = assetVersions(page, original);
        count += stamped.count;
        update(path.join(root, page), page, original, stamped.text, 'stale public asset versions');
    }
    const updateTranslations = translationStamper();
    for (const page of translationPages) {
        const original = read(page);
        count++;
        update(path.join(root, page), page, original, updateTranslations(page, original), 'stale translation bundle version');
    }
    const updateBridge = bridgeStamper();
    for (const page of bridgePages) {
        const original = read(page);
        count++;
        update(path.join(root, page), page, original, updateBridge(page, original), 'stale lm-theme-bridge version');
    }
    // Optional companion repository. Never write into another checkout implicitly.
    const helpArg = argv.indexOf('--help-root');
    if (helpArg >= 0) {
        const arg = argv[helpArg + 1];
        if (!arg || arg.startsWith('--')) throw Error('--help-root requires a checkout path');
        const helpRoot = path.resolve(arg);
        const helpPages = ['index.html', '404.html', 'alternative.html', 'best-io-games.html', 'changelog.html',
            'dynamic-map.html', 'embed.html', 'glossary.html', 'guide.html', 'knowledge/index.html', 'no-bots.html', 'privacy.html', 'unblocked.html'];
        for (const page of helpPages) {
            const file = path.join(helpRoot, page);
            const original = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
            let next = original;
            for (const rel of ['css/website/public-fonts.css', 'css/website/public-site.css', 'lib/lm-public-site.js']) {
                const prefix = 'https://www.legendmod.ml/';
                const version = contentVersion(read(rel));
                const re = new RegExp(escaped(prefix + rel) + '(?:\\?v=[a-zA-Z0-9-]+)?(?=")', 'g');
                if ([...next.matchAll(re)].length !== 1) throw Error(page + ': missing or duplicate shared resource ' + rel);
                next = next.replace(re, prefix + rel + '?v=' + version);
                count++;
            }
            next = updateTranslations('Help/' + page, next);
            count++;
            if (next !== original) {
                if (check) throw Error('Help/' + page + ': stale shared resource versions');
                fs.writeFileSync(file, next);
            }
        }
    }
    console.log('Public asset versions: ' + count + ' references' + (check ? ' verified' : ' updated'));
}

const api = { pages, translationPages, bridgePages, contentVersion, assetVersions, translationStamper, bridgeStamper };
export = api;
if (require.main === module) main(process.argv.slice(2));
