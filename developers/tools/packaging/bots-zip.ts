/* Builds LMexpress/bots/agario-bots2/agario-bots.zip, the download of the Node.js bot server, from the
 * files of that folder as the repository holds them (no node_modules: install.bat installs them).
 * node developers/tools/packaging/bots-zip.js */
import fs = require('fs');
import path = require('path');
import cp = require('child_process');
import extZip = require('./extension-zip');
const { execFileSync } = cp;
const { writeZip } = extZip;
const root = path.join(__dirname, '..', '..', '..');
const botsRel = 'LMexpress/bots/agario-bots2';
const botsDir = path.join(root, botsRel);

/* everything the server needs to run, plus its instructions and licence */
const FILES = ['botcore.js', 'server.js', 'server-fast.js', 'update-check.js', 'buffers.js', 'reader.js', 'writer.js', 'algorithm.js',
    'entity.js', 'logger.js', 'process.js', 'config.json', 'package.json', 'package-lock.json',
    'start.bat', 'install.bat', 'install.sh', 'README.md', 'LICENSE'];

const git = (args: string[]): Buffer => execFileSync('git', ['-C', root].concat(args), { maxBuffer: 64 * 1024 * 1024 });

/* line endings each file has in the repository (a Windows checkout turns LF files into CRLF) */
let eolCache: Record<string, string> | null = null;
function repoEol(): Record<string, string> {
    if (eolCache) return eolCache;
    const cache: Record<string, string> = {};
    try {
        for (const line of git(['ls-files', '--eol', '--', botsRel]).toString().split('\n')) {
            const m = /^i\/(\S+)\s.*\t(.+)$/.exec(line);
            if (m) cache[m[2].slice(botsRel.length + 1)] = m[1];
        }
    } catch (e) { /* no git: the files are taken as they are */ }
    eolCache = cache;
    return cache;
}

/* a file's bytes as the repository holds them: the working file, with CRLF made LF again where git stores LF */
function filePath(name: string): string {
    const p = path.join(botsDir, name);
    if (name === 'botcore.js' && !fs.existsSync(p)) return path.join(root, 'LMexpress', 'bots', 'botcore.js');
    return p;
}
function fileRel(name: string): string {
    if (name === 'botcore.js' && !fs.existsSync(path.join(botsDir, name))) return 'LMexpress/bots/botcore.js';
    return botsRel + '/' + name;
}
function fileBytes(name: string): Buffer {
    const p = filePath(name);
    const data = fs.readFileSync(p), map = repoEol(), eol = map[name];
    if (eol === 'crlf' || eol === 'mixed' || eol === '-text' || (eol === undefined && !Object.keys(map).length)) return data;
    return Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
}

function build(): void {
    let mtime = new Date();
    try {
        const t = +git(['log', '-1', '--format=%ct', '--'].concat(FILES.map(fileRel))).toString().trim();
        if (t) mtime = new Date(t * 1000);
    } catch (e) { /* no git: now */ }
    const entries = FILES.map((name) => ({ name, data: fileBytes(name), mtime }));
    writeZip(path.join(botsDir, 'agario-bots.zip'), entries);
    console.log(entries.length + ' files -> ' + botsRel + '/agario-bots.zip');
}

const api = { FILES, fileBytes, build };
Object.assign(module.exports, api);
if (require.main === module) build();
export = api;
