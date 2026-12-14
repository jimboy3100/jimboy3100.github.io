'use strict';
// Editorial content is intentionally distinct from automatically generated software release notes.
import fs = require('fs');
import path = require('path');

interface EditorialImage {
    src: string;
    width: number;
    height: number;
    alt: string;
    caption: string;
}
interface EditorialSection {
    heading: string;
    paragraphs: string[];
}
interface EditorialArticle {
    slug: string;
    status: 'draft' | 'published';
    title: string;
    description: string;
    sections: EditorialSection[];
    releaseIds: string[];
    publishedAt: string | null;
    author: string | null;
    images?: EditorialImage[] | undefined;
}
interface ChangelogEntryRef {
    id: string;
}
interface ArticleJsonLd {
    '@context': string;
    '@type': string;
    '@id': string;
    url: string;
    headline: string;
    description: string;
    mainEntityOfPage: string;
    inLanguage: string;
    datePublished: string | null;
    author: { '@type': string; name: string | null; url: string };
    publisher: { '@type': string; '@id': string; name: string; url: string };
    citation: string[];
    image?: { '@type': string; url: string; width: number; height: number; caption: string }[];
}

const SITE = 'https://www.legendmod.ml';
const SOURCE = 'developers/news/articles.json';
const AUTHOR_URL = SITE + '/Lc/Lc.html';
const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (a: EditorialArticle): string => SITE + '/news/' + a.slug + '.html';
function validPublicationDate(value: unknown, now: number): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
    const date = Date.parse(value), local = Date.parse(value.slice(0, 19) + 'Z');
    return Number.isFinite(date) && date <= now && Number.isFinite(local) &&
        new Date(local).toISOString().slice(0, 19) === value.slice(0, 19);
}
// Optional representative editorial images. Only local, public raster assets are accepted.
function validateImages(a: EditorialArticle, repo?: string): void {
    if (a.images === undefined) return;
    if (!Array.isArray(a.images) || !a.images.length) throw new Error('Invalid editorial images: ' + a.slug);
    const seen = new Set<string>();
    for (const img of a.images) {
        if (!img || typeof img.src !== 'string' || !/^\/(?:news\/images|LMexpress\/assets)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(img.src) || seen.has(img.src) ||
            !Number.isSafeInteger(img.width) || img.width <= 0 || !Number.isSafeInteger(img.height) || img.height <= 0 ||
            typeof img.alt !== 'string' || !img.alt.trim() || typeof img.caption !== 'string' || !img.caption.trim())
            throw new Error('Invalid or duplicate editorial image: ' + a.slug);
        seen.add(img.src);
        if (repo) {
            const file = path.join(repo, img.src.slice(1));
            if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('Missing editorial image: ' + img.src);
            if (path.relative(fs.realpathSync(repo), fs.realpathSync(file)).split(path.sep).join('/') !== img.src.slice(1))
                throw new Error('Editorial image must use its exact public path: ' + img.src);
        }
    }
}
function publishedArticles(articles: unknown, entries: readonly ChangelogEntryRef[], now: number = Date.now(), repo?: string): EditorialArticle[] {
    if (!Array.isArray(articles)) throw new Error('Editorial source must be an array');
    const typedArticles = articles as EditorialArticle[];
    const ids = new Set(entries.map((e) => e.id)), slugs = new Set<string>();
    for (const a of typedArticles) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug) || slugs.has(a.slug)) throw new Error('Invalid or duplicate editorial slug');
        slugs.add(a.slug);
        if (!['draft', 'published'].includes(a.status)) throw new Error('Invalid editorial status: ' + a.slug);
        if (!a.title || !a.description || !Array.isArray(a.sections) || !a.sections.length ||
            a.sections.some((s) => !s.heading || !Array.isArray(s.paragraphs) || !s.paragraphs.length || s.paragraphs.some((p) => typeof p !== 'string' || !p.trim()))) throw new Error('Missing editorial content: ' + a.slug);
        if (!Array.isArray(a.releaseIds) || !a.releaseIds.length || a.releaseIds.some((id) => !ids.has(id))) throw new Error('Unknown editorial source release: ' + a.slug);
        validateImages(a, a.status === 'published' ? repo : undefined);
        if (a.status === 'draft') {
            if (a.publishedAt !== null || a.author !== null) throw new Error('Draft has publication metadata: ' + a.slug);
            continue;
        }
        if (a.author !== 'Legend Clan' || !validPublicationDate(a.publishedAt, now)) throw new Error('Published article needs the approved Legend Clan organizational byline and real, non-future publication timestamp: ' + a.slug);
    }
    return typedArticles.filter((a) => a.status === 'published').sort((a, b) => Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || ''));
}
function articlePage(a: EditorialArticle): string {
    const canonical = url(a);
    const data: ArticleJsonLd = { '@context': 'https://schema.org', '@type': 'Article', '@id': canonical + '#article', url: canonical,
        headline: a.title, description: a.description, mainEntityOfPage: canonical, inLanguage: 'en', datePublished: a.publishedAt,
        author: { '@type': 'Organization', name: a.author, url: AUTHOR_URL },
        publisher: { '@type': 'Organization', '@id': SITE + '/#organization', name: 'Legend Clan', url: SITE + '/' },
        citation: a.releaseIds.map((id) => SITE + '/releases/' + id + '.html') };
    const images = a.images;
    const lead = images && images[0];
    if (lead && images) data.image = images.map((img) => ({ '@type': 'ImageObject', url: SITE + img.src, width: img.width, height: img.height, caption: img.caption }));
    const imageMeta = lead ? [
        '  <meta property="og:image" content="' + SITE + lead.src + '">',
        '  <meta property="og:image:width" content="' + lead.width + '">',
        '  <meta property="og:image:height" content="' + lead.height + '">',
        '  <meta property="og:image:alt" content="' + esc(lead.alt) + '">',
        '  <meta name="twitter:card" content="summary_large_image">',
        '  <meta name="twitter:image" content="' + SITE + lead.src + '">',
        '  <meta name="twitter:image:alt" content="' + esc(lead.alt) + '">'
    ] : [];
    const figure = lead ? [
        '    <figure>',
        '      <img src="' + lead.src + '" width="' + lead.width + '" height="' + lead.height + '" alt="' + esc(lead.alt) + '">',
        '      <figcaption>' + esc(lead.caption) + '</figcaption>',
        '    </figure>'
    ] : [];
    const body = a.sections.flatMap((s) => ['    <h2>' + esc(s.heading) + '</h2>', ...s.paragraphs.map((p) => '    <p>' + esc(p) + '</p>')]);
    const sources = a.releaseIds.map((id) => '      <li><a href="/releases/' + id + '.html">Version ' + id.slice(1, 2) + '.' + id.slice(2) + '</a></li>');
    return ['<!DOCTYPE html>', '<html lang="en">', '<head>', '  <meta charset="UTF-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1">',
        '  <title>' + esc(a.title) + ' | Legend Mod</title>', '  <meta name="description" content="' + esc(a.description) + '">',
        '  <link rel="canonical" href="' + canonical + '">', '  <meta name="robots" content="index, follow">',
        '  <link rel="stylesheet" href="/css/website/public-site.css">', '  <link rel="icon" href="/favicon.ico">',
        '  <meta property="og:type" content="article">', '  <meta property="og:site_name" content="Legend Mod">',
        '  <meta property="og:title" content="' + esc(a.title) + '">', '  <meta property="og:description" content="' + esc(a.description) + '">',
        '  <meta property="og:url" content="' + canonical + '">', '  <meta property="article:published_time" content="' + esc(a.publishedAt) + '">',
        ...imageMeta,
        '  <script type="application/ld+json">', JSON.stringify(data, null, 2).replace(/</g, '\\u003c'), '  </script>', '  <script src="/lib/lm-web-analytics.js" defer></script>', '</head>',
        '<body class="lm-web-doc">', '  <main lang="en" data-i18n-off="English editorial article">',
        '    <p><a href="/">Legend Mod</a> / <a href="/#Changelog">News</a></p>',
        '    <article>', '    <h1>' + esc(a.title) + '</h1>',
        '    <p>By <a href="' + AUTHOR_URL + '">' + esc(a.author) + '</a> | Published <time datetime="' + esc(a.publishedAt) + '">' + esc(a.publishedAt) + '</time></p>',
        '    <p>This is an official project update about our own software, not independent coverage.</p>',
        ...figure, ...body, '    <h2>Source release notes</h2>', '    <ul>', ...sources, '    </ul>', '    </article>',
        '    <p><a href="/changelog.html">Complete release history</a> | <a href="/rss.xml">Release RSS</a> | <a href="https://github.com/jimboy3100/jimboy3100.github.io/issues">Contact and corrections</a></p>',
        '  </main>', '</body>', '</html>', ''].join('\n');
}
function replaceBlock(text: string, start: string, end: string, insertion: string | RegExp, lines: string[]): string {
    const a = text.indexOf(start), b = text.indexOf(end);
    if ((a < 0) !== (b < 0) || (a >= 0 && b < a)) throw new Error('Invalid editorial markers');
    const block = lines.length ? [start, ...lines, end].join('\n') + '\n' : '';
    if (a >= 0) return text.slice(0, a) + block + text.slice(b + end.length).replace(/^\n/, '');
    if (!block) return text;
    let at = -1;
    if (insertion instanceof RegExp) {
        const m = insertion.exec(text);
        if (m) at = m.index;
    } else {
        at = text.indexOf(insertion);
    }
    if (at < 0) throw new Error('Missing editorial insertion point');
    return text.slice(0, at) + block + text.slice(at);
}
function editorialOutputs(articles: unknown, entries: readonly ChangelogEntryRef[], homepage: string, sitemap: string, now?: number, repo?: string): { pages: Record<string, string>; homepage: string; sitemap: string } {
    const published = publishedArticles(articles, entries, now, repo);
    const pages = Object.fromEntries(published.map((a) => ['news/' + a.slug + '.html', articlePage(a)]));
    const cards = published.length ? ['            <section lang="en" data-i18n-off="English editorial updates">', '                <ul>',
        ...published.map((a) => '                    <li><a href="/news/' + a.slug + '.html">' + esc(a.title) + '</a> <time datetime="' + esc(a.publishedAt) + '">' + esc((a.publishedAt || '').slice(0, 10)) + '</time></li>'),
        '                </ul>', '            </section>'] : [];
    homepage = replaceBlock(homepage, '            <!-- BEGIN GENERATED EDITORIAL NEWS -->', '            <!-- END GENERATED EDITORIAL NEWS -->', /            <div class="lm-release-list(?:\s+[\w-]+)*" id="lm-news-releases"/, cards);
    sitemap = replaceBlock(sitemap, '  <!-- BEGIN GENERATED EDITORIAL URLS -->', '  <!-- END GENERATED EDITORIAL URLS -->', '</urlset>',
        published.map((a) => '  <url><loc>' + url(a) + '</loc></url>'));
    return { pages, homepage, sitemap };
}
function planEditorial(repo: string, entries: readonly ChangelogEntryRef[], homepage: string, sitemap: string): { pages: Record<string, string>; homepage: string; sitemap: string } {
    const articles = JSON.parse(fs.readFileSync(path.join(repo, SOURCE), 'utf8')) as unknown;
    return editorialOutputs(articles, entries, homepage, sitemap, undefined, repo);
}
export = { publishedArticles, editorialOutputs, planEditorial };
