/* Builds LMexpress/bots/agario-bots2/agario-bots.zip, the download of the Node.js bot server, from the
 * files of that folder as the repository holds them (no node_modules: install.bat installs them).
 * node developers/tools/packaging/bots-zip.js           write the zip
 * node developers/tools/packaging/bots-zip.js --check   compare a fresh build with the committed zip
 * Reproducible like the extension packages: committed bytes, the fixed file order below, one fixed timestamp. */
import fs = require('fs');
import path = require('path');
import extZip = require('./extension-zip');
const { ZIP_MTIME, committedBytes, writeZip, checkTargets, reportCheck } = extZip;
const root = path.join(__dirname, '..', '..', '..');
const botsRel = 'LMexpress/bots/agario-bots2';
const zipRel = botsRel + '/agario-bots.zip';

/* everything the server needs to run, plus its instructions and licence */
const FILES = ['botcore.js', 'server.js', 'server-fast.js', 'update-check.js', 'buffers.js', 'reader.js', 'writer.js', 'algorithm.js',
    'entity.js', 'logger.js', 'process.js', 'config.json', 'package.json', 'package-lock.json',
    'start.bat', 'install.bat', 'install.sh', 'README.md', 'LICENSE'];

/* the repository path of a package file (botcore.js falls back to the shared LMexpress/bots copy) */
function fileRel(name: string): string {
    if (name === 'botcore.js' && !fs.existsSync(path.join(root, botsRel, name))) return 'LMexpress/bots/botcore.js';
    return botsRel + '/' + name;
}
/* a file's bytes as the repository holds them: the working file, with CRLF made LF again where git stores LF */
function fileBytes(name: string): Buffer {
    return committedBytes(fileRel(name));
}

function botsTarget(): { rel: string; entries: { name: string; data: Buffer; mtime: Date }[] } {
    return { rel: zipRel, entries: FILES.map((name) => ({ name, data: fileBytes(name), mtime: ZIP_MTIME })) };
}

function build(): void {
    const t = botsTarget();
    writeZip(path.join(root, t.rel), t.entries);
    console.log(t.entries.length + ' files -> ' + t.rel);
}
function check(): number {
    return reportCheck(checkTargets([botsTarget()]), 'node developers/tools/packaging/bots-zip.js');
}
function main(argv: string[]): number {
    if (argv.includes('--check')) return check();
    build();
    return 0;
}

const api = { FILES, fileBytes, botsTarget, build, check, main };
Object.assign(module.exports, api);
if (require.main === module) process.exitCode = main(process.argv.slice(2));
export = api;
