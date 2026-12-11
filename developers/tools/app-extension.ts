/* Syncs the bundled extension scripts inside apps/android and apps/ios from LMexpress/extension:
 *   content.js, texts.js, writer.js
 * node developers/tools/app-extension.js           copy latest files into apps/
 * node developers/tools/app-extension.js --check   verify apps/ copies match LMexpress/extension */
'use strict';
import fs = require('fs');
import path = require('path');

const root = path.join(__dirname, '..', '..');
const FILES = ['content.js', 'texts.js', 'writer.js'] as const;
const TARGET_DIRS = [
    'apps/android/legendmod-android/app/src/main/assets/extension',
    'apps/ios/LegendMod/Resources/extension'
] as const;

const lf = (buf: Buffer): string => buf.toString('utf8').replace(/\r\n/g, '\n');

function syncOrCheck(check: boolean): void {
    const stale: string[] = [];
    for (const name of FILES) {
        const srcPath = path.join(root, 'LMexpress/extension', name);
        const srcText = lf(fs.readFileSync(srcPath));
        for (const dir of TARGET_DIRS) {
            const dstRel = dir + '/' + name;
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
        console.log('ok   app-extension: 6 bundled files match LMexpress/extension');
    } else {
        console.log('Synced 6 bundled extension files into apps/android and apps/ios');
    }
}

if (require.main === module) {
    syncOrCheck(process.argv.includes('--check'));
}
export = { FILES, TARGET_DIRS, syncOrCheck };
