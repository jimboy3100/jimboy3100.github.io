/* The folder map rule (DOC-8) of developers/LIFECYCLE.md, for the docs check and as a command:
 *   node developers/tests/lib/folder-map.js            (check the repository, then the self-test)
 *  - every top-level folder that git tracks is named in the second column of a LIFECYCLE.md table
 *    row, outside parentheses (`news/`, or a path under it such as `LMexpress/engine/`);
 *  - every path of that column outside parentheses exists: a tracked file, a folder holding tracked
 *    files, or a `*` pattern matching one (the parentheses hold sub-folders and former locations);
 *  - a clause of LIFECYCLE.md or REPOSITORY.md saying something was (or were) removed or deleted names
 *    no path that still holds tracked files (clauses end at `. `, `;`, `|`, a parenthesis or a line end).
 * The self-test builds a temporary git repository whose map passes, then adds a folder the map does
 * not name, a listed path that is missing and a removal claim on a tracked folder: each must fail. */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

export const FOLDER_MAP = 'developers/LIFECYCLE.md';
export const REMOVAL_DOCS: readonly string[] = ['developers/LIFECYCLE.md', 'developers/REPOSITORY.md'];

const PATH_TOKEN = /^[A-Za-z0-9_.@*-]+(?:\/[A-Za-z0-9_.@*-]+)*\/?$/;
const REMOVED = /\b(?:was|were|has been|have been)\s+(?:removed|deleted)\b/i;

/* the tracked files of root (forward slashes, as git prints them) */
export function trackedFiles(root: string): string[] {
    const out = cp.execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return out.split('\0').filter(Boolean);
}
/* the top-level folders those files are in */
export function topFolders(files: readonly string[]): string[] {
    return [...new Set(files.filter(f => f.includes('/')).map(f => f.slice(0, f.indexOf('/'))))].sort();
}
/* text with every parenthesised part (nested too) removed */
function outsideParens(text: string): string {
    let depth = 0, out = '';
    for (const ch of text) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        else if (depth === 0) out += ch;
    }
    return out;
}
/* the repository paths a piece of Markdown names: a token with a slash, or a file name with an extension */
function pathTokens(text: string): string[] {
    return text.replace(/`/g, ' ').split(/[\s,;]+/)
        .map(t => t.replace(/^[^A-Za-z0-9_.@*]+/, '').replace(/[.:]+$/, ''))
        .filter(t => PATH_TOKEN.test(t) && !/^\.+\/?$/.test(t) && (t.includes('/') || /^[A-Za-z0-9_-][\w.-]*\.[a-z0-9]{2,5}$/.test(t)));
}
/* the files a path names: itself, the files under a folder, or the files a * pattern matches */
function filesOf(p: string, files: readonly string[]): string[] {
    const rel = p.replace(/^\/+/, '');
    if (rel.includes('*')) {
        const re = new RegExp('^' + rel.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + (rel.endsWith('/') ? '' : '(?:/|$)'));
        return files.filter(f => re.test(f));
    }
    const dir = rel.endsWith('/') ? rel : rel + '/';
    return files.filter(f => f === rel || f.startsWith(dir));
}
/* the second cell of each table row of the map (header and separator rows left out) */
function locationCells(markdown: string): string[] {
    const cells: string[] = [];
    let header = true;
    for (const line of markdown.split(/\r?\n/)) {
        if (!line.startsWith('|')) { header = true; continue; }
        const cols = line.split('|').map(c => c.trim());
        if (/^:?-{3,}:?$/.test(cols[1] || '')) continue;
        if (header) { header = false; continue; }
        const location = cols[2];
        if (cols.length > 3 && location !== undefined) cells.push(location);
    }
    return cells;
}
/* the clauses of a document that claim a removal */
function removalClauses(markdown: string): string[] {
    return markdown.split(/\.\s|[;|()\n]/).filter(c => REMOVED.test(c));
}

/* every failure of the rule for the repository at root, [] when it holds */
export function checkFolderMap(root: string, files: readonly string[] = trackedFiles(root)): string[] {
    const fails: string[] = [];
    const mapFile = path.join(root, FOLDER_MAP);
    if (!fs.existsSync(mapFile)) return [FOLDER_MAP + ': missing'];
    const listed = locationCells(fs.readFileSync(mapFile, 'utf8')).flatMap(c => pathTokens(outsideParens(c)));
    if (!listed.length) fails.push(FOLDER_MAP + ': no table row names a path');
    for (const top of topFolders(files)) {
        if (!listed.some(p => p.replace(/^\/+/, '').split('/')[0] === top && p.includes('/')))
            fails.push(FOLDER_MAP + ': the tracked top-level folder ' + top + '/ has no row');
    }
    for (const p of new Set(listed)) {
        if (!filesOf(p, files).length) fails.push(FOLDER_MAP + ': ' + p + ' is listed but not in the tree');
    }
    for (const doc of REMOVAL_DOCS) {
        const file = path.join(root, doc);
        if (!fs.existsSync(file)) continue;
        for (const clause of removalClauses(fs.readFileSync(file, 'utf8'))) {
            for (const p of pathTokens(clause)) {
                if (p.includes('/') && filesOf(p, files).length)
                    fails.push(doc + ': says ' + p + ' was removed, but it holds tracked files ("' + clause.trim().slice(0, 120) + '")');
            }
        }
    }
    return fails;
}

/* the rule on a temporary repository: passes on a good map, fails on each kind of drift */
export function folderMapSelfTest(): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-folder-map-'));
    const git = (...args: string[]): void => { cp.execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' }); };
    const write = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    };
    const expect = (what: string, want: RegExp | null): void => {
        git('add', '-A');
        const fails = checkFolderMap(dir);
        if (want === null ? fails.length : !fails.some(f => want.test(f)))
            throw new Error('folder-map self-test (' + what + '): ' + (fails.join('; ') || 'no failure'));
    };
    const map = (rows: string[]): string => '# Map\n\n| Area | Location | Lifecycle |\n| --- | --- | --- |\n' +
        rows.map(r => '| x | ' + r + ' | y |\n').join('');
    try {
        git('init', '-q');
        write('play.html', '');
        write('game/engine/a.js', '');
        write('developers/README.md', '');
        write(FOLDER_MAP, map(['play.html, game/engine/ (core/, gone-dir/)', 'developers/']) +
            '\nThe old/ folder was removed (Git history).\n');
        expect('a matching map', null);
        write('dummy/file.txt', '');
        expect('an unlisted folder', /top-level folder dummy\/ has no row/);
        write(FOLDER_MAP, map(['play.html, game/engine/', 'developers/, dummy/', 'missing/thing.js']));
        expect('a missing path', /missing\/thing\.js is listed but not in the tree/);
        write(FOLDER_MAP, map(['play.html, game/', 'developers/, dummy/']) + '\nThe dummy/ folder was removed.\n');
        expect('a removal claim on a tracked folder', /says dummy\/ was removed/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

if (require.main === module) {
    const root = path.resolve(__dirname, '..', '..', '..');
    const fails = checkFolderMap(root);
    for (const f of fails) console.log('FAIL ' + f);
    let selfOk = true;
    try { folderMapSelfTest(); } catch (e) { selfOk = false; console.log('FAIL ' + (e instanceof Error ? e.message : String(e))); }
    if (!fails.length && selfOk) console.log('folder-map: OK (' + topFolders(trackedFiles(root)).length + ' top-level folders mapped; self-test passed)');
    process.exitCode = fails.length || !selfOk ? 1 : 0;
}
