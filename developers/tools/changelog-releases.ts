#!/usr/bin/env node
/* Release notes from the git history: changelog.html gets an anchor (#v3701) for every released
 * build that has none yet, including gaps in older history, newest first. rss.xml lists every
 * release of the page with a matching version commit. Run with full Git history.
 * A build is released by its "Version 3.xxx" or "Legend Mod 3.xxx:" commit; its date is that commit's date and its notes
 * are the subjects of the commits since the build before it (commits that change only developer
 * files, such as tests, tools and notes, are left out). The project facts (knowledge graph in its
 * three formats, llms-full.txt, the home page's structured data) then give the newest build of the
 * page as Legend Mod's softwareVersion, and README.md's version badge gives the same build.
 * Run it after a "Version 3.xxx" commit:
 *   node developers/tools/changelog-releases.js [--write]  (writes changelog, RSS, pages, sitemap, facts and badge)
 *   node developers/tools/changelog-releases.js --check    (exit 1 when they are not up to date)
 * The functions are exported for focused release verification. */
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');
import editorial = require('./site/editorial-news');
const { planEditorial } = editorial;

type ReleaseTag = 'new' | 'fix' | 'perf' | 'change';
interface ReleaseCommit {
    v: string;
    hash: string;
    iso: string;
    date: string;
}
interface ReleaseNote {
    area: string;
    text: string;
    tag: ReleaseTag;
}
interface ChangelogEntry {
    id: string;
    v: string;
    title: string;
    date: string;
    items: string[];
}

const REPO = path.resolve(__dirname, '..', '..');
const git = (repo: string, args: string[]): string => cp.execFileSync('git', ['-C', repo].concat(args), { encoding: 'utf8', maxBuffer: 1 << 28 });
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const RELEASE_SUBJECT = /^(?:Version (\d\.\d{3})\b|Legend Mod (\d\.\d{3}):)/;
const anchorOf = (v: string): string => 'v' + v.replace('.', '');
const versionOf = (id: string): string => id.slice(1, 2) + '.' + id.slice(2);

/* the released builds, oldest first: {v, hash, date (YYYY-MM-DD of the commit), iso}; a build
 * number given twice counts from its newest commit */
function releases(repo: string): ReleaseCommit[] {
    const seen: Record<string, ReleaseCommit> = {};
    git(repo, ['log', '--format=%H%x09%aI%x09%s', '--grep=^Version [0-9]\\.[0-9][0-9][0-9]', '--grep=^Legend Mod [0-9]\\.[0-9][0-9][0-9]:']).split('\n').forEach((l) => {
        const p = l.split('\t'), m = RELEASE_SUBJECT.exec(p[2] || ''), v = m && (m[1] || m[2]);
        if (v && !seen[v]) seen[v] = { v, hash: p[0]!, iso: p[1]!, date: p[1]!.slice(0, 10) };
    });
    return Object.keys(seen).map((k) => seen[k]!).sort((a, b) => parseFloat(a.v) - parseFloat(b.v));
}

/* what a "Version 3.xxx" commit says besides the number ("Version 3.618 - Theme/HUD fixes, ..." ->
 * "Theme/HUD fixes, ..."), '' for the number alone */
function versionText(subject: string): string {
    let t = subject.replace(RELEASE_SUBJECT, '').trim();
    if (/^\(.*\)$/.test(t)) t = t.slice(1, -1);
    return t.replace(/^[-;:,]\s*/, '').trim();
}

/* a commit that players do not see: only developer files, a build number alone, or only line endings */
function devOnly(subject: string, files: string[]): boolean {
    if (RELEASE_SUBJECT.test(subject)) return !versionText(subject);
    if (/\bno line of code changes\b/i.test(subject)) return true;
    return files.length > 0 && files.every((f) => /^developers\//.test(f) || /\.md$/i.test(f));
}

/* one changelog line from a commit subject: its area (text before the first ": "), its first
 * sentence, and a tag from its words */
function noteOf(subject: string): ReleaseNote {
    let area = '', rest = subject.trim().replace(/^(fix|feat|seo|perf|docs|chore)(\([^)]*\))?:\s*/i, '');
    if (RELEASE_SUBJECT.test(rest)) rest = versionText(rest);
    /* a file or code name (ogario.v4.js, skinsAndDeals) keeps its case */
    const cap = (s: string): string => /^\S*\.\S|^[a-z]+[A-Z]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);
    const m = /^([A-Za-z0-9][^:;]{1,58}?): (.+)$/.exec(rest);
    if (m && !/[.(]$/.test(m[1]!)) { area = cap(m[1]!); rest = m[2]!; }
    /* the first sentence: up to a "; " or ". X" outside brackets */
    for (let i = 0, d = 0; i < rest.length; i++) {
        const c = rest[i];
        if (c === '(') d++;
        else if (c === ')') d = Math.max(0, d - 1);
        else if (!d && rest[i + 1] === ' ' && (c === ';' || (c === '.' && /[A-Z(]/.test(rest[i + 2] || '')))) { rest = rest.slice(0, i); break; }
    }
    if (rest.length > 230) rest = rest.slice(0, 230).replace(/[\s,]+\S*$/, '') + '…';
    /* a cut inside brackets ends before the open bracket */
    while ((rest.match(/\(/g) || []).length > (rest.match(/\)/g) || []).length) rest = rest.slice(0, rest.lastIndexOf('(')).replace(/[\s,;:]+$/, '') + '…';
    rest = rest.replace(/[.\s]+$/, '').replace(/……$/, '…');
    if (!area) rest = cap(rest);
    let tag: ReleaseTag = 'change';
    if (/\b\d+(\.\d+)?\s?ms\b|\bper frame\b|\bfaster\b|\bstall|\bCPU\b|\ballocat|\bcosts? (less|about half)|\bhalf as much\b|\bO\(1\)/i.test(area + ': ' + rest)) tag = 'perf';
    else if (/^New\b|\b(adds?|added|new (option|switch|setting|window|button|hotkey|tool|feature|command|tab|page|mode|panel)s?)\b/i.test(area + ': ' + rest)) tag = 'new';
    else if (/\bno longer\b|\bagain\b|\bwrong\b|\berror\b|\bthrew\b|\bbroke|\bbug\b|\bfix(ed|es)?\b|\binstead of\b|\bstuck\b|\bmissing\b|\bwas (not|cut|hidden|lost)\b/i.test(subject)) tag = 'fix';
    return { area: area, text: rest, tag: tag };
}

/* the notes of a release: the player-facing commits since the build before it, oldest first;
 * a note already in seen (an earlier release, a commit applied twice) is listed once */
function notesOf(repo: string, prev: ReleaseCommit, rel: ReleaseCommit, seen?: Set<string>): ReleaseNote[] {
    const used = seen || new Set<string>();
    const out = git(repo, ['log', '--no-merges', '--reverse', '--format=%x01%H%x09%s', '--name-only', prev.hash + '..' + rel.hash]);
    return out.split('\x01').filter(Boolean).map((b) => {
        const lines = b.split('\n'), head = lines[0]!.split('\t');
        return { hash: head[0], subject: head.slice(1).join('\t'), files: lines.slice(1).map((s) => s.trim()).filter(Boolean) };
    }).filter((c) => !devOnly(c.subject, c.files)).map((c) => noteOf(c.subject)).filter((n) => {
        const k = (n.area ? n.area + ' — ' : '') + n.text;
        if (used.has(k)) return false;
        used.add(k);
        return true;
    });
}

const TAGS: Record<ReleaseTag, string> = { new: 'New', fix: 'Fix', perf: 'Perf', change: 'Change' };
function titleOf(notes: ReleaseNote[]): string {
    const areas: string[] = [];
    notes.forEach((n) => { if (n.area && n.area.length <= 40 && areas.indexOf(n.area) < 0) areas.push(n.area); });
    /* no short area: the first note's area or text up to the end of its first clause (comma, bracket,
     * colon, semicolon, dash), whole: a cut after six words gave titles such as "The Lab is part of the" */
    if (!areas.length) {
        if (!notes.length) return 'Build update';
        let t = (notes[0]!.area || notes[0]!.text).split(/,| \(|: |; | \u2014 | - /)[0]!.trim().replace(/[,;:\u2026]+$/, '');
        if (t.length > 100) t = t.slice(0, 100).replace(/\s+\S*$/, '') + '\u2026';
        return t;
    }
    const a = areas.slice(0, 3);
    return a.length === 1 ? a[0]! : a.slice(0, -1).join(', ') + ' & ' + a[a.length - 1];
}
function blockOf(rel: ReleaseCommit, prev: ReleaseCommit | undefined, notes: ReleaseNote[]): string {
    const li = notes.length ? notes.map((n) => '            <li><span class="tag tag-' + n.tag + '">' + TAGS[n.tag] + '</span> ' +
        (n.area ? '<strong>' + esc(n.area) + '</strong> — ' : '') + esc(n.text) + '</li>') :
        ['            <li><span class="tag tag-change">Change</span> New build number; the code changes are on <a href="https://github.com/jimboy3100/jimboy3100.github.io/' +
            (prev ? 'compare/' + prev.hash.slice(0, 8) + '...' + rel.hash.slice(0, 8) : 'commit/' + rel.hash) + '" target="_blank" rel="noopener">GitHub</a></li>'];
    /* English only: the notes are commit subjects (lang, and no language pack keys: data-i18n-off) */
    return ['    <div class="version" id="' + anchorOf(rel.v) + '" lang="en" data-i18n-off="release notes from the git history">',
        '        <div class="version-header">',
        '            <span class="version-number">v' + rel.v + '</span>',
        '            <span class="version-title">' + esc(titleOf(notes)) + '</span>',
        '            <time class="version-date" datetime="' + rel.date + '">' + rel.date + '</time>',
        '        </div>',
        '        <ul>'].concat(li, ['        </ul>', '    </div>', '', '']).join('\n');
}

const ANCHOR = /<div class="version" id="(v\d+)"[^>]*>/g;
const anchors = (html: string): string[] => { const a: string[] = []; let m: RegExpExecArray | null; ANCHOR.lastIndex = 0; while ((m = ANCHOR.exec(html))) a.push(m[1]!); return a; };

/* changelog.html with every released build that has no anchor yet, in version order, and
 * with each release's date element giving the date of its "Version" commit */
function updateChangelog(repo: string, html: string): string {
    const rels = releases(repo), byV: Record<string, ReleaseCommit> = {};
    rels.forEach((r) => { byV[r.v] = r; });
    const have = new Set(anchors(html).map(versionOf));
    if (!have.size) throw new Error('No release blocks in changelog template');
    const seen = new Set(changelogEntries(html).reduce<string[]>((a, e) => a.concat(e.items), []));
    for (let i = 0; i < rels.length; i++) {
        const rel = rels[i]!;
        if (have.has(rel.v)) continue;
        const prev = rels[i - 1];
        // The earliest recorded release has no known previous release boundary.
        // Use its own commit subject rather than guessing which older commits belong to it.
        const subject = prev ? '' : git(repo, ['show', '-s', '--format=%s', rel.hash]).trim();
        // A release commit can explicitly document its changes in a bulleted body.
        const body = prev ? '' : git(repo, ['show', '-s', '--format=%b', rel.hash]);
        const bullets = body.split(/^[-*] /m).slice(1).map((text) => text.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const notes: ReleaseNote[] = prev ? notesOf(repo, prev, rel, seen) : bullets.length ? bullets.map((text) => {
            // Preserve explicit historical release notes, including clauses that commit-subject summaries shorten.
            const m = /^([^:]{1,60}): (.+)$/.exec(text);
            return { area: m ? m[1]! : '', text: m ? m[2]! : text, tag: noteOf(text).tag };
        }) : versionText(subject) ? [noteOf(subject)] : [];
        const block = blockOf(rel, prev, notes);
        const re = /^    <div class="version" id="(v\d+)"[^>]*>[\s\S]*?^    <\/div>\r?\n/gm;
        let m: RegExpExecArray | null, at = -1, end = -1;
        while ((m = re.exec(html))) {
            end = re.lastIndex;
            if (parseFloat(versionOf(m[1]!)) < parseFloat(rel.v)) { at = m.index; break; }
        }
        if (at < 0 && end < 0) throw new Error('Cannot locate release block boundaries');
        if (at < 0) { at = end; html = html.slice(0, at) + '\n' + block + html.slice(at); }
        else html = html.slice(0, at) + block + html.slice(at);
        have.add(rel.v);
    }
    return html.replace(/(<div class="version" id="(v\d+)"[^>]*>(?:(?!<div class="version" )[\s\S])*?)<span\b[^>]*class="version-date"[^>]*>[^<]*<\/span>/g, (all, head: string, id: string) => {
        const r = byV[versionOf(id)];
        return r ? head + '<time class="version-date" datetime="' + r.date + '">' + r.date + '</time>' : all;
    });
}

/* the releases of changelog.html, newest first: {id, v, title, date, text} */
function changelogEntries(html: string): ChangelogEntry[] {
    const out: ChangelogEntry[] = [];
    const re = /<div class="version" id="(v\d+)"[^>]*>([\s\S]*?)\n    <\/div>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
        const b = m[2]!, plain = (s: string): string => unesc(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
        out.push({
            id: m[1]!, v: versionOf(m[1]!),
            title: plain((b.match(/class="version-title">([\s\S]*?)<\/span>/) || [])[1] || ''),
            date: (b.match(/class="version-date" datetime="([\d-]+)"/) || [])[1] || '',
            items: (b.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) || []).map((l) => plain(l.replace(/<span class="tag[^"]*">[^<]*<\/span>/, '')))
        });
    }
    return out;
}

const rfc822 = (iso: string): string => new Date(iso).toUTCString().replace(/GMT$/, '+0000');
/* Complete RSS archive of changelog.html, newest first, dated by matching "Version" commits.
 * Keep the original links/GUIDs and bounded per-item summaries for existing feed readers. */
function updateRss(repo: string, rss: string, html: string): string {
    const byV: Record<string, ReleaseCommit> = {};
    releases(repo).forEach((r) => { byV[r.v] = r; });
    const entries = changelogEntries(html);
    if (!entries.length) throw new Error('No releases found in changelog');
    const seen = new Set<string>();
    let previousVersion = Infinity;
    for (const e of entries) {
        if (!byV[e.v]) throw new Error('Missing version commit for ' + e.v + '; refusing to truncate the feed');
        if (seen.has(e.id)) throw new Error('Duplicate release anchor: ' + e.id);
        if (parseFloat(e.v) >= previousVersion) throw new Error('Release order is invalid at ' + e.v);
        if (!e.title || e.date !== byV[e.v]!.date) throw new Error('Missing title or mismatched release date: ' + e.v);
        previousVersion = parseFloat(e.v);
        seen.add(e.id);
    }
    if (seen.size !== Object.keys(byV).length) throw new Error('Missing release entries; refusing to truncate the feed');
    const items = entries.map((e) => {
        let d = e.items.join(' · ');
        if (d.length > 600) d = d.slice(0, 600).replace(/\s+\S*$/, '') + '…';
        const url = 'https://www.legendmod.ml/changelog.html#' + e.id;
        return ['    <item>',
            '      <title>' + esc('v' + e.v + ' — ' + e.title) + '</title>',
            '      <link>' + url + '</link>',
            '      <guid isPermaLink="true">' + url + '</guid>',
            '      <pubDate>' + rfc822(byV[e.v]!.iso) + '</pubDate>',
            '      <description>' + esc(d) + '</description>',
            '    </item>'].join('\n');
    }).join('\n\n');
    const a = rss.indexOf('    <item>'), b = rss.lastIndexOf('</item>');
    if (a < 0 || b < a) throw new Error('Cannot locate existing RSS items');
    rss = rss.slice(0, a) + items + rss.slice(b + '</item>'.length);
    return rss.replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/, '<lastBuildDate>' + rfc822(byV[entries[0]!.v]!.iso) + '</lastBuildDate>');
}

// Static release pages are derived from the same changelog, never from a second notes database.
const SITE = 'https://www.legendmod.ml';
const releasePath = (e: ChangelogEntry): string => 'releases/' + e.id + '.html';
const releaseUrl = (e: ChangelogEntry): string => SITE + '/' + releasePath(e);
// Editorial heuristic, not a Google ranking rule: thin build notices remain accessible
// but are excluded from indexing and the sitemap until they have meaningful release notes.
function indexableRelease(e: ChangelogEntry): boolean {
    return new Set(e.items).size >= 3 && e.items.join(' ').length >= 250;
}
function linkReleasePages(html: string): string {
    return html.replace(/(<div class="version" id="(v\d+)"[^>]*>)([\s\S]*?\n    <\/div>)/g,
        (all, head: string, id: string, body: string) => {
            const label = '<span class="version-number">v' + versionOf(id) + '</span>';
            const link = '<a href="/releases/' + id + '.html">' + label + '</a>';
            if (body.includes(link)) return all;
            if (!body.includes(label)) throw new Error('Missing version label: ' + id);
            return head + body.replace(label, link);
        });
}
function releasePage(e: ChangelogEntry, r: ReleaseCommit): string {
    if (!/^v\d{4}$/.test(e.id) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new Error('Invalid release: ' + e.id);
    const url = releaseUrl(e), title = 'Legend Mod v' + e.v + ': ' + (e.title || 'Build update');
    const summary = ('Release notes for Legend Mod v' + e.v + '. ' + e.items.join(' ')).slice(0, 155).trim();
    const indexable = indexableRelease(e);
    const data = { '@context': 'https://schema.org', '@type': 'TechArticle',
        '@id': url + '#release-notes', url, headline: title, description: summary,
        mainEntityOfPage: url, inLanguage: 'en', genre: 'Software release notes',
        isPartOf: { '@type': 'WebPage', '@id': SITE + '/changelog.html' },
        about: { '@type': 'SoftwareApplication', '@id': url + '#software-release', name: 'Legend Mod', softwareVersion: e.v,
            isPartOf: { '@id': SITE + '/#app' } } };
    // The commit date identifies the software release, not the creation date of this generated page.
    // Do not claim a publication/modification date or author that we cannot verify.
    const json = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
    const notes = e.items.map((n) => '      <li>' + esc(n) + '</li>').join('\n');
    return ['<!DOCTYPE html>', '<html lang="en">', '<head>', '  <meta charset="UTF-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1">',
        '  <title>' + esc(title) + '</title>', '  <meta name="description" content="' + esc(summary) + '">',
        '  <meta name="robots" content="' + (indexable ? 'index, follow' : 'noindex, follow') + '">',
        '  <link rel="canonical" href="' + url + '">',
        '  <link rel="alternate" type="application/rss+xml" title="Legend Mod Changelog" href="' + SITE + '/rss.xml">',
        '  <link rel="stylesheet" href="/css/website/public-site.css">',
        '  <link rel="icon" href="/favicon.ico">',
        '  <meta property="og:site_name" content="Legend Mod">',
        '  <meta property="og:type" content="website">',
        '  <meta property="og:title" content="' + esc(title) + '">',
        '  <meta property="og:description" content="' + esc(summary) + '">',
        '  <meta property="og:url" content="' + url + '">',
        '  <script type="application/ld+json">', json, '  </script>', '  <script src="/lib/lm-web-analytics.js" defer></script>', '</head>',
        '<body class="lm-web-doc">', '  <main lang="en" data-i18n-off="English release notes from the git history">',
        '    <p><a href="/">Legend Mod</a> / <a href="/changelog.html#' + e.id + '">Changelog</a></p>',
        '    <h1>' + esc(title) + '</h1>',
        '    <p>Release date: <time datetime="' + r.date + '">' + r.date + '</time></p>',
        '    <h2>Release notes</h2>', '    <ul>', notes, '    </ul>',
        '    <p><a href="https://github.com/jimboy3100/jimboy3100.github.io/commit/' + r.hash + '">Version commit on GitHub</a></p>',
        '    <p><a href="/changelog.html">All releases</a> | <a href="/rss.xml">RSS</a> | <a href="/play.html">Play Legend Mod</a></p>',
        '  </main>', '</body>', '</html>', ''].join('\n');
}
function releasePages(entries: ChangelogEntry[], rels: ReleaseCommit[]): Record<string, string> {
    const byV = new Map(rels.map((r) => [r.v, r]));
    return Object.fromEntries(entries.map((e) => {
        const rel = byV.get(e.v);
        if (!rel) throw new Error('Missing release commit for ' + e.v);
        return [releasePath(e), releasePage(e, rel)];
    }));
}
function updateSitemap(xml: string, entries: ChangelogEntry[]): string {
    const start = '  <!-- BEGIN GENERATED RELEASE URLS -->', end = '  <!-- END GENERATED RELEASE URLS -->';
    const a = xml.indexOf(start), b = xml.indexOf(end);
    if ((a < 0) !== (b < 0) || (a >= 0 && b < a)) throw new Error('Invalid sitemap release markers');
    const block = [start, ...entries.filter(indexableRelease).map((e) =>
        '  <url><loc>' + releaseUrl(e) + '</loc></url>'), end].join('\n');
    if (a >= 0) xml = xml.slice(0, a) + block + xml.slice(b + end.length);
    else {
        const at = xml.lastIndexOf('</urlset>');
        if (at < 0) throw new Error('Invalid sitemap');
        xml = xml.slice(0, at) + block + '\n' + xml.slice(at);
    }
    const day = entries[0]!.date;
    return xml.replace(/(<loc>https:\/\/www\.legendmod\.ml\/changelog\.html<\/loc><lastmod>)([\d-]+)(<\/lastmod>)/,
        (_all, p: string, d: string, suffix: string) => p + (day && day > d ? day : d) + suffix);
}

/* Where the project facts give Legend Mod's build (the #app entity's softwareVersion): file -> the
 * pattern of that number (its first group is the text before it). They all give the newest build of
 * the changelog. */
const BUILD_FACTS: Record<string, RegExp> = {
    'knowledge/graph.jsonld': /("@id": "https:\/\/www\.legendmod\.ml\/#app",[\s\S]*?"softwareVersion": ")([^"]*)"/,
    'knowledge/graph.ttl': /(<https:\/\/www\.legendmod\.ml\/#app> a [\s\S]*?schema:softwareVersion ")([^"]*)"/,
    'knowledge/graph.rdf': /(<rdf:Description rdf:about="https:\/\/www\.legendmod\.ml\/#app">[\s\S]*?<schema:softwareVersion>)([^<]*)</,
    'llms-full.txt': /(\nVersion: )(\S*)\r?\n/,
    'index.html': /("@id": "https:\/\/www\.legendmod\.ml\/#app",[\s\S]*?"softwareVersion": ")([^"]*)"/
};
/* the build each fact file states: {file: version or null} */
function buildFacts(repo: string): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    Object.keys(BUILD_FACTS).forEach((f) => {
        const m = BUILD_FACTS[f]!.exec(fs.readFileSync(path.join(repo, f), 'utf8'));
        out[f] = m ? m[2]! : null;
    });
    return out;
}
/* the fact files with the build v (llms-full.txt also gets its Updated day): {file: new text} for those that change */
function updateBuildFacts(repo: string, v: string, day: string): Record<string, string> {
    const out: Record<string, string> = {};
    Object.keys(BUILD_FACTS).forEach((f) => {
        const s = fs.readFileSync(path.join(repo, f), 'utf8');
        const m = BUILD_FACTS[f]!.exec(s);
        if (!m || m[2] === v) return;
        let t = s.slice(0, m.index) + m[1] + v + s.slice(m.index + m[1]!.length + m[2]!.length);
        if (f === 'llms-full.txt' && day) t = t.replace(/\nUpdated: [\d-]+/, '\nUpdated: ' + day);
        out[f] = t;
    });
    return out;
}

/* README.md's version badge (img.shields.io/badge/version-3.xxx-purple) gives the newest build of
 * the changelog too: readmeBadge is the badge's build, updateReadmeBadge README.md with the build v.
 * Both throw unless README.md has exactly one version badge. */
const README_BADGE = /(https:\/\/img\.shields\.io\/badge\/version-)([^-?"\s]*)(-)/g;
function readmeBadge(md: string): string {
    const all = [...md.matchAll(README_BADGE)];
    if (all.length !== 1) throw new Error('README.md must have exactly one version badge (https://img.shields.io/badge/version-<build>-...), found ' + all.length);
    return all[0]![2]!;
}
function updateReadmeBadge(md: string, v: string): string {
    readmeBadge(md);
    return md.replace(README_BADGE, (_all: string, p: string, _old: string, s: string) => p + v + s);
}

const api = { releases, devOnly, noteOf, notesOf, titleOf, anchors, versionOf, anchorOf, changelogEntries, updateChangelog, updateRss, rfc822, linkReleasePages, releasePages, indexableRelease, updateSitemap, BUILD_FACTS, buildFacts, updateBuildFacts, readmeBadge, updateReadmeBadge };
Object.assign(module.exports, api);

if (require.main === module) {
    const args = process.argv.slice(2), check = args.includes('--check');
    const unknown = args.filter((a) => a !== '--check' && a !== '--write');
    if (unknown.length || (check && args.includes('--write'))) {
        console.error('usage: node developers/tools/changelog-releases.js [--write | --check]');
        process.exit(2);
    }
    if (git(REPO, ['rev-parse', '--is-shallow-repository']).trim() === 'true') {
        console.error('Release generation requires full Git history (unshallow the checkout first).');
        process.exit(1);
    }
    const lf = (s: string): string => s.replace(/\r\n/g, '\n');
    const cl = path.join(REPO, 'changelog.html'), rs = path.join(REPO, 'rss.xml');
    const html = lf(fs.readFileSync(cl, 'utf8')), rss = lf(fs.readFileSync(rs, 'utf8'));
    const html2 = linkReleasePages(updateChangelog(REPO, html)), rss2 = updateRss(REPO, rss, html2);
    const entries = changelogEntries(html2), newest = entries[0];
    const pages = releasePages(entries, releases(REPO));
    const sitemap = lf(fs.readFileSync(path.join(REPO, 'sitemap.xml'), 'utf8'));
    const facts = newest && newest.v ? updateBuildFacts(REPO, newest.v, newest.date) : {};
    const readme = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');
    const readme2 = newest && newest.v ? updateReadmeBadge(readme, newest.v) : readme;
    if (readme2 !== readme) facts['README.md'] = readme2;
    const homepageOriginal = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
    const homepage = facts['index.html'] || homepageOriginal;
    const editorialPlan = planEditorial(REPO, entries, lf(homepage), updateSitemap(sitemap, entries));
    const sitemap2 = editorialPlan.sitemap;
    if (editorialPlan.homepage !== lf(homepage)) facts['index.html'] = homepage.includes('\r\n') ? editorialPlan.homepage.replace(/\n/g, '\r\n') : editorialPlan.homepage;
    Object.assign(pages, editorialPlan.pages);
    const dir = path.join(REPO, 'releases');
    if (fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) {
        if (/^v\d{4}\.html$/.test(name) && !Object.hasOwn(pages, 'releases/' + name))
            throw new Error('Orphaned public release URL: ' + name + '; refusing to delete');
    }
    const STANDALONE_NEWS = new Set(['legend-mod-10-years.html']);
    const newsDir = path.join(REPO, 'news');
    if (fs.existsSync(newsDir)) for (const name of fs.readdirSync(newsDir)) {
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/.test(name) && !STANDALONE_NEWS.has(name) && !Object.hasOwn(pages, 'news/' + name))
            throw new Error('Orphaned public editorial URL: ' + name + '; refusing to delete');
    }
    const changedPages = Object.keys(pages).filter((f) => !fs.existsSync(path.join(REPO, f)) || lf(fs.readFileSync(path.join(REPO, f), 'utf8')) !== pages[f]);
    const stale = [html2 !== html && 'changelog.html', rss2 !== rss && 'rss.xml', sitemap2 !== sitemap && 'sitemap.xml', changedPages.length && changedPages.length + ' release/editorial pages'].concat(Object.keys(facts)).filter((x): x is string => typeof x === 'string' && !!x);
    if (check) {
        console.log(stale.length ? 'not up to date: ' + stale.join(', ') : 'changelog.html, rss.xml, release/editorial pages, sitemap, project facts and README badge are up to date');
        process.exit(stale.length ? 1 : 0);
    }
    Object.keys(facts).forEach((f) => fs.writeFileSync(path.join(REPO, f), facts[f]!));
    if (html2 !== html) fs.writeFileSync(cl, html2);
    if (sitemap2 !== sitemap) fs.writeFileSync(path.join(REPO, 'sitemap.xml'), sitemap2);
    changedPages.forEach((f) => {
        fs.mkdirSync(path.dirname(path.join(REPO, f)), { recursive: true });
        fs.writeFileSync(path.join(REPO, f), pages[f]!);
    });
    if (rss2 !== rss) fs.writeFileSync(rs, rss2);
    console.log(stale.length ? 'updated: ' + stale.join(', ') + ' (' + (anchors(html2).length - anchors(html).length) + ' new releases)' : 'nothing to update');
}
export = api;
