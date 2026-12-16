#!/usr/bin/env node
/* Source exports: joins the source files of each component into one text file, for reading
 * the whole code in one place (code review, handoffs). Local development tool only: the
 * game never loads it and the exports are not committed.
 *
 * Usage: node developers/tools/concat_mod.js [--out <dir>] [--only client,render,...]
 *        [--repo <dir>] [--legendworld <dir>] [--discord <dir>]
 *   --out          where the exports go. Default: the garbadge folder next to the repository,
 *                  only when it already exists (no folder is created outside a given --out).
 *   --only         comma-separated components (default: all)
 *   --repo         the Legend Mod checkout (default: the one this file is in)
 *   --legendworld  the LegendWorld checkout (default: LegendWorld next to the repository)
 *   --discord      the Discord bot server checkout (default: discord-bot-server next to it)
 * It writes one file per component into --out and nothing anywhere else. A component whose
 * sources are not there is skipped (no empty export). */
'use strict';
import fs = require('fs');
import path = require('path');

interface ComponentSpec {
    file: string;
    from: 'repo' | 'legendworld' | 'discord';
    list?: string[];
    dir?: string;
    dirs?: string[];
    raw?: boolean;
    match?: RegExp;
}
interface ConcatOptions {
    out?: string;
    only?: string;
    repo?: string;
    legendworld?: string;
    discord?: string;
}

/* one export per component; the names are the ones the earlier exports used */
const COMPONENTS: Record<string, ComponentSpec> = {
    client: {
        file: 'LegendMod.txt',
        from: 'repo',
        list: [
            'LMexpress/engine/ogario.v4.master.js',
            'LMexpress/engine/ogario.v4.js',
            'LMexpress/engine/spect.js',
            'LMexpress/engine/hotkeysCommand.js',
            'LMexpress/LMexpress.js',
            'LMexpress/lm_extended_ui.js',
            'LMexpress/skinsAndDeals.js',
            'LMexpress/utils/legendhelper.js',
            'LMexpress/utils/dyinglight.js',
            'LMexpress/LMexpress.user.js',
            'LMexpress/userscript-loader.js',
            'play.html'
        ],
        dirs: ['LMexpress/engine/master', 'LMexpress/engine/core', 'LMexpress/modules']
    },
    userscript: { file: 'client.js', from: 'repo', list: ['LMexpress/LMexpress.user.js', 'LMexpress/userscript-loader.js'], raw: true },
    render: {
        file: 'render.js',
        from: 'repo',
        list: ['LMexpress/engine/ogario.v4.js'],
        dirs: ['LMexpress/engine/core/render']
    },
    server: { file: 'LegendWorld.txt', from: 'legendworld', dir: 'src', match: /\.(c|h)$/ },
    discord: { file: 'DiscordBot.txt', from: 'discord', list: ['README.md'], dir: 'src', match: /\.js$/ }
};

function parseArgs(argv: string[]): ConcatOptions {
    const o: ConcatOptions = {};
    for (let i = 0; i < argv.length; i++) {
        const m = /^--(out|only|repo|legendworld|discord)$/.exec(argv[i]!);
        if (!m || i + 1 >= argv.length) throw new Error('unknown or incomplete option: ' + argv[i]);
        o[m[1] as keyof ConcatOptions] = argv[++i]!;
    }
    return o;
}

/* the files of one component, in a fixed order: the listed ones, then sorted matches across any dir(s) */
function sourcesOf(c: ComponentSpec, root: string): string[] {
    const files: string[] = [];
    const seen = new Set<string>();
    const push = (f: string): void => { const rp = path.resolve(f); if (!seen.has(rp)) { seen.add(rp); files.push(rp); } };
    (c.list || []).forEach((f) => push(path.join(root, f)));
    const walkDir = (d: string): void => {
        if (!fs.existsSync(d)) return;
        fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach((e) => {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walkDir(p);
            else if ((!c.match || c.match.test(e.name)) && e.name.endsWith('.js') || (c.match && c.match.test(e.name))) push(p);
        });
    };
    const dirs = c.dirs || (c.dir ? [c.dir] : []);
    dirs.forEach((rel) => walkDir(path.join(root, rel)));
    return files.filter((f) => fs.existsSync(f) && fs.statSync(f).isFile());
}

function run(opts: ConcatOptions): string[] {
    const repo = path.resolve(opts.repo || path.join(__dirname, '..', '..'));
    const roots = {
        repo,
        legendworld: path.resolve(opts.legendworld || path.join(repo, '..', 'LegendWorld')),
        discord: path.resolve(opts.discord || path.join(repo, '..', 'discord-bot-server'))
    };
    const names = opts.only ? String(opts.only).split(',').map((s) => s.trim()).filter(Boolean) : Object.keys(COMPONENTS);
    names.forEach((n) => { if (!COMPONENTS[n]) throw new Error('unknown component: ' + n); });
    let out = opts.out;
    if (out) fs.mkdirSync(out, { recursive: true });
    else {
        out = path.join(repo, '..', 'garbadge');
        if (!fs.existsSync(out)) throw new Error('no --out given and ' + out + ' does not exist');
    }
    const written: string[] = [];
    names.forEach((n) => {
        const c = COMPONENTS[n]!;
        const files = sourcesOf(c, roots[c.from]);
        if (!files.length) { console.log('skipped ' + n + ': no sources under ' + roots[c.from]); return; }
        const text = c.raw ? fs.readFileSync(files[0]!, 'utf8')
            : files.map((f) => '\n/* --- ' + path.relative(roots[c.from], f).replace(/\\/g, '/') + ' --- */\n' + fs.readFileSync(f, 'utf8')).join('');
        const dest = path.join(out as string, c.file);
        fs.writeFileSync(dest, text, 'utf8');
        written.push(dest);
        console.log(n + ': ' + files.length + ' file(s) -> ' + dest);
    });
    return written;
}

export = { COMPONENTS, run, parseArgs };

if (require.main === module) {
    try { run(parseArgs(process.argv.slice(2))); } catch (e: unknown) { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); }
}
