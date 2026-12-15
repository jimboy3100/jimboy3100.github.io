/* Syncs the bundled extension scripts inside apps/android and apps/ios from LMexpress/extension:
 *   content.js, texts.js, writer.js
 * and the app-only scripts the two apps share, whose source is the Android copy (#253 A8-08):
 *   vanilla_controls.js (the touch controls of plain agar.io), copied into apps/ios
 * node developers/tools/app-extension.js           copy latest files into apps/
 * node developers/tools/app-extension.js --check   verify apps/ copies match their sources */
'use strict';
import fs = require('fs');
import path = require('path');

const root = path.join(__dirname, '..', '..');
const FILES = ['content.js', 'texts.js', 'writer.js'] as const;
const TARGET_DIRS = [
    'apps/android/legendmod-android/app/src/main/assets/extension',
    'apps/ios/LegendMod/Resources/extension'
] as const;
/* app-only scripts: no LMexpress/extension source; the first app directory holds the source */
const APP_FILES = ['vanilla_controls.js'] as const;

const lf = (buf: Buffer): string => buf.toString('utf8').replace(/\r\n/g, '\n');

function syncOrCheck(check: boolean): void {
    const stale: string[] = [];
    const copies: Array<[string, readonly string[]]> = [];
    for (const name of FILES) copies.push(['LMexpress/extension/' + name, TARGET_DIRS.map((d) => d + '/' + name)]);
    for (const name of APP_FILES) copies.push([TARGET_DIRS[0] + '/' + name, TARGET_DIRS.slice(1).map((d) => d + '/' + name)]);
    let count = 0;
    for (const [srcRel, dstRels] of copies) {
        const srcText = lf(fs.readFileSync(path.join(root, srcRel)));
        for (const dstRel of dstRels) {
            count++;
            const dstPath = path.join(root, dstRel);
            const curText = fs.existsSync(dstPath) ? lf(fs.readFileSync(dstPath)) : null;
            if (curText !== srcText) {
                if (check) {
                    stale.push(dstRel);
                } else {
                    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
                    fs.writeFileSync(dstPath, srcText, 'utf8');
                }
            }
        }
    }
    if (check) {
        if (stale.length) throw new Error('Stale app extension copies: ' + stale.join(', '));
        console.log('ok   app-extension: ' + count + ' bundled files match their sources');
    } else {
        console.log('Synced ' + count + ' bundled extension files into apps/android and apps/ios');
    }
}

if (require.main === module) {
    syncOrCheck(process.argv.includes('--check'));
}
export = { FILES, APP_FILES, TARGET_DIRS, syncOrCheck };
