/* The developers/tools/README.md rule of the documentation checks (developer-docs D10). Every source of
 * developers/tools (a .ts / .cts / .mts that is not a declaration, or a file without a TypeScript source,
 * such as site/indexnow.py) is linked from developers/tools/README.md; no link of the README points to a
 * generated .js / .cjs / .mjs whose TypeScript source exists (link the source, not the output); every
 * relative link target exists. Links inside code spans and fenced blocks do not count. toolsReadmeProblems
 * is exported for the other documentation checks; run directly, the file checks the checkout and then
 * proves the rule on temporary folders (a missing row, an output link, a broken link, a link in a code block). */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');

const TOOLS = 'developers/tools';
const README = TOOLS + '/README.md';
const SOURCE_EXT: Readonly<Record<string, string>> = { '.js': '.ts', '.cjs': '.cts', '.mjs': '.mts' };
const TS_SOURCE = /\.(?:ts|cts|mts)$/;
const DECLARATION = /\.d\.(?:ts|cts|mts)$/;

function posix(rel: string): string {
    return rel.split(path.sep).join('/');
}
/* the TypeScript source of a generated output, or null when the file has none */
function sourceOf(root: string, rel: string): string | null {
    const ext = path.posix.extname(rel);
    const srcExt = SOURCE_EXT[ext];
    if (!srcExt) return null;
    const src = rel.slice(0, -ext.length) + srcExt;
    return fs.existsSync(path.join(root, src)) ? src : null;
}
/* repository-relative sources of developers/tools, sorted */
function toolSources(root: string): string[] {
    const out: string[] = [];
    const walk = (rel: string): void => {
        for (const item of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
            const child = rel + '/' + item.name;
            if (item.isDirectory()) {
                if (item.name !== 'node_modules') walk(child);
                continue;
            }
            if (!item.isFile() || /\.md$/i.test(item.name) || DECLARATION.test(item.name)) continue;
            if (!TS_SOURCE.test(item.name) && sourceOf(root, child)) continue;
            out.push(child);
        }
    };
    walk(TOOLS);
    return out.sort();
}
/* relative link targets of the README (scheme and same-page links skipped), repository-relative */
function readmeLinks(root: string, text: string): string[] {
    const prose = text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');
    const links: string[] = [];
    for (const m of prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
        const target = (m[1] || '').replace(/#.*$/, '');
        if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/')) continue;
        links.push(path.posix.normalize(TOOLS + '/' + decodeURI(target)));
    }
    return links;
}
function toolsReadmeProblems(root: string): string[] {
    const file = path.join(root, README);
    if (!fs.existsSync(file)) return ['missing ' + README];
    const links = readmeLinks(root, fs.readFileSync(file, 'utf8'));
    const problems: string[] = [];
    const linked = new Set<string>();
    for (const rel of links) {
        if (rel.startsWith('../') || !fs.existsSync(path.join(root, rel))) { problems.push('broken link: ' + rel); continue; }
        const src = sourceOf(root, rel);
        if (src) problems.push('link to generated output ' + rel + ': link its source ' + src);
        linked.add(rel);
    }
    for (const src of toolSources(root)) if (!linked.has(src)) problems.push('source without a linked row: ' + src);
    return [...new Set(problems)];
}

const api = { toolsReadmeProblems, toolSources, readmeLinks };
Object.assign(module.exports, api);

if (require.main === module) {
    let fail = 0;
    const check = (name: string, ok: boolean, detail?: string): void => {
        console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : '\n       ' + detail));
        if (!ok) fail++;
    };
    const ROOT = path.join(__dirname, '..', '..');
    const t0 = Date.now();
    const sources = toolSources(ROOT);
    const problems = toolsReadmeProblems(ROOT);
    check(README + ' links every one of the ' + sources.length + ' developers/tools sources, and only sources (' +
        problems.length + ' problems)', problems.length === 0, problems.join('\n       '));
    check('the checkout has tool sources to check', sources.length > 0 && sources.includes(TOOLS + '/verify.ts'));

    /* self-test on temporary folders */
    const fixture = (readme: string, fn: (problems: string[]) => void): void => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-docs-tools-'));
        try {
            const put = (rel: string, text: string): void => {
                fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
                fs.writeFileSync(path.join(dir, rel), text);
            };
            for (const rel of ['a.ts', 'a.js', 'sub/b.cts', 'sub/b.cjs', 'c.py', 'types.d.ts']) put(TOOLS + '/' + rel, '');
            put('developers/RELEASE.md', '');
            put(README, readme);
            fn(toolsReadmeProblems(dir));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    };
    const good = '| A | [a.ts](a.ts) |\n| B | [sub/b.cts](sub/b.cts#top) |\n| C | [c.py](./c.py) |\nSee [release](../RELEASE.md) and [x](https://example.org/a.js).\n';
    fixture(good, (p) => check('self-test: a README linking every source passes', p.length === 0, p.join('; ')));
    fixture(good.replace('| C | [c.py](./c.py) |\n', ''), (p) =>
        check('self-test: a source without a row fails', p.length === 1 && p[0] === 'source without a linked row: ' + TOOLS + '/c.py', p.join('; ')));
    fixture(good.replace('[a.ts](a.ts)', '[a.js](a.js)'), (p) =>
        check('self-test: a link to a generated output fails and names the source',
            p.some(s => s === 'link to generated output ' + TOOLS + '/a.js: link its source ' + TOOLS + '/a.ts') &&
            p.includes('source without a linked row: ' + TOOLS + '/a.ts'), p.join('; ')));
    fixture(good + '[gone](gone.ts)\n', (p) =>
        check('self-test: a broken link fails', p.length === 1 && p[0] === 'broken link: ' + TOOLS + '/gone.ts', p.join('; ')));
    fixture(good.replace('| C | [c.py](./c.py) |\n', '```md\n[c.py](c.py)\n```\n`[c.py](c.py)`\n'), (p) =>
        check('self-test: a link in a code block or code span does not count', p.length === 1 && p[0] === 'source without a linked row: ' + TOOLS + '/c.py', p.join('; ')));
    if (fail) { console.log(fail + ' FAILED'); process.exit(1); }
    console.log('docs-tools ok (' + (Date.now() - t0) + ' ms)');
}
export = api;
