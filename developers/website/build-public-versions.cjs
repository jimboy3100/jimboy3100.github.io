/* Content-derived versions for direct public-site CSS and JS references.
 * Keep generated icon CSS and picture markup under their existing generators.
 * The i18n runtime and its transitively loaded language bundles require a
 * separate version policy, so do not hash the runtime by itself here.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');
const shared = [
    'css/website/normalize.css',
    'css/website/public-site.css',
    'lib/lm-public-site.js',
    'lib/lm-public-media.js'
];
const pages = {
    'index.html': [...shared, 'css/website/stylesheet.css', 'css/website/github-light.css',
        'css/styles.css', 'css/website/home-refresh.css', 'lib/lm-news-changelog.js',
        'lib/lm-server-status.js'],
    'Lc/Lc.html': [...shared, 'lib/lm-clan-quote.js']
};
const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let count = 0;
for (const [page, files] of Object.entries(pages)) {
    const original = read(page);
    let next = original;
    for (const file of files) {
        const version = createHash('sha256').update(read(file)).digest('hex').slice(0, 12);
        const attr = file.endsWith('.css') ? 'href' : 'src';
        const re = new RegExp('\\b' + attr + '="/' + escaped(file) + '(?:\\?v=[a-zA-Z0-9-]+)?"', 'g');
        const matches = [...next.matchAll(re)];
        if (matches.length !== 1) throw Error(page + ': expected one reference to ' + file);
        next = next.replace(re, attr + '="/' + file + '?v=' + version + '"');
        count++;
    }
    if (next !== original) {
        if (check) throw Error(page + ': stale public asset versions');
        fs.writeFileSync(path.join(root, page), next);
    }
}
console.log('Public asset versions: ' + count + ' references' + (check ? ' verified' : ' updated'));
