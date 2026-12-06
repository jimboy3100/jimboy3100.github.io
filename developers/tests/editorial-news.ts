'use strict';
// Fast, offline checks: no generated files are written and publication is simulated only.
import assert = require('node:assert/strict');
import fs = require('fs');
import path = require('path');
import os = require('node:os');

interface ChangelogEntry {
    id: string;
    v: string;
}
interface ArticleImage {
    src: string;
    width: number;
    height: number;
    alt: string;
    caption: string;
}
interface ArticleSpec {
    slug: string;
    status: string;
    author: string | null;
    publishedAt: string | null;
    title?: string;
    releaseIds: string[];
    sections?: Array<{ heading: string; paragraphs: string[] }>;
    images?: Array<ArticleImage | null>;
}
interface EditorialOutput {
    pages: Record<string, string>;
    homepage: string;
    sitemap: string;
}
interface ChangelogMod {
    changelogEntries(html: string): ChangelogEntry[];
    indexableRelease(e: ChangelogEntry): boolean;
    readmeBadge(md: string): string;
    updateReadmeBadge(md: string, v: string): string;
}
interface EditorialMod {
    editorialOutputs(articles: readonly ArticleSpec[], entries: readonly ChangelogEntry[], home: string, sitemap: string, now: number): EditorialOutput;
    publishedArticles(articles: readonly ArticleSpec[], entries: readonly ChangelogEntry[], now: number): ArticleSpec[];
    planEditorial(rootDir: string, entries: readonly ChangelogEntry[], home: string, sitemap: string): EditorialOutput;
}

const { changelogEntries } = require('../tools/changelog-releases') as ChangelogMod;
const { editorialOutputs, publishedArticles } = require('../tools/site/editorial-news') as EditorialMod;
const root = path.join(__dirname, '..', '..');
const read = (f: string): string => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const entries = changelogEntries(read('changelog.html'));
const articles = JSON.parse(read('developers/news/articles.json')) as ArticleSpec[];
const home = read('index.html'), sitemap = read('sitemap.xml');
assert(articles.length, 'Expected an editorial source fixture');
const draft: ArticleSpec = { ...articles[0], status: 'draft', author: null, publishedAt: null };
const now = Date.parse('2026-12-01T22:00:00+02:00');
const out = editorialOutputs([draft], entries, home, sitemap, now);
assert.deepEqual(out.pages, {});
// Existing editorial markers, if any, are removed only from this in-memory fixture.
assert(!out.homepage.includes('/news/' + draft.slug + '.html'));
assert(!out.sitemap.includes('/news/' + draft.slug + '.html'));
const pub: ArticleSpec = { ...draft, status: 'published', author: 'Legend Clan', publishedAt: '2026-12-01T20:00:00+02:00' };
const result = editorialOutputs([pub], entries, out.homepage, out.sitemap, now);
const file = 'news/' + pub.slug + '.html', url = 'https://www.legendmod.ml/' + file, p = result.pages[file];
assert(p.includes('<link rel="canonical" href="' + url + '">'));
assert(p.includes('<time datetime="' + pub.publishedAt + '">'));
assert(p.includes('not independent coverage'));
const ldMatch = p.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
if (!ldMatch) throw new Error('Expected JSON-LD script');
const json = JSON.parse(ldMatch[1]) as { datePublished: string; author: { name: string }; '@type': string; url: string };
assert.equal(json.datePublished, pub.publishedAt); assert.equal(json.author.name, pub.author);
assert.equal(json['@type'], 'Article'); assert.equal(json.url, url);
for (const id of pub.releaseIds) assert(p.includes('/releases/' + id + '.html'));
assert(result.homepage.includes('href="/' + file + '"'));
assert(result.sitemap.includes('<loc>' + url + '</loc>'));
assert.deepEqual(editorialOutputs([pub], entries, result.homepage, result.sitemap, now), result);
for (const invalid of [{ ...pub, publishedAt: null }, { ...pub, publishedAt: '2026-12-02T00:00:00+02:00' },
    { ...pub, publishedAt: '2026-11-31T12:00:00+02:00' }, { ...pub, author: null },
    { ...pub, releaseIds: ['v9999'] }, { ...pub, slug: '../x' }, { ...draft, publishedAt: pub.publishedAt }])
    assert.throws(() => publishedArticles([invalid], entries, now));
assert.throws(() => publishedArticles([pub, pub], entries, now));
const injection: ArticleSpec = { ...pub, title: '<script>&"', sections: [{ heading: '<h2>', paragraphs: ['</script><img src=x>'] }] };
const escaped = editorialOutputs([injection], entries, out.homepage, out.sitemap, now).pages[file];
assert(!escaped.includes('</script><img src=x>'));
assert(escaped.includes('&lt;script&gt;&amp;&quot;'));
console.log('Editorial checks passed: draft exclusion, publication metadata, links, sitemap, stable generation, invalid inputs and escaping');
// In-memory fixture only; historical screenshot is not published as a current feature image.
const imageFixture: ArticleImage = { src: '/LMexpress/assets/icons/LM_Screenshot_1280x800.png', width: 1280, height: 800, alt: 'Example <screen> & caption', caption: 'Historical screenshot for tests only' };
const second: ArticleImage = { ...imageFixture, src: '/news/images/sample-square.png', width: 1200, height: 1200 };
const pubWithoutImages: ArticleSpec = { ...pub };
delete pubWithoutImages.images;
const noImage = editorialOutputs([pubWithoutImages], entries, out.homepage, out.sitemap, now).pages[file];
assert(!noImage.includes('property="og:image"'));
const imagePage = editorialOutputs([{ ...pub, images: [imageFixture, second] }], entries, out.homepage, out.sitemap, now).pages[file];
const imgLdMatch = imagePage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
if (!imgLdMatch) throw new Error('Expected image JSON-LD');
const imageData = JSON.parse(imgLdMatch[1]) as { image: Array<{ url: string; width: number; height: number }>; datePublished: string };
assert.deepEqual(imageData.image.map(x => [x.url, x.width, x.height]), [imageFixture, second].map(x => ['https://www.legendmod.ml' + x.src, x.width, x.height]));
assert(imagePage.includes('<img src="' + imageFixture.src + '" width="1280" height="800"'));
assert(imagePage.includes('property="og:image:alt" content="Example &lt;screen&gt; &amp; caption"'));
assert(imagePage.includes('name="twitter:image" content="https://www.legendmod.ml' + imageFixture.src + '"'));
assert(imagePage.includes('<figcaption>' + imageFixture.caption + '</figcaption>'));
assert.equal(imageData.datePublished, pub.publishedAt);
for (const images of [[], [null], [{ ...imageFixture, src: '/news/images/../escape.png' }], [{ ...imageFixture, src: 'https://example.com/img.png' }], [{ ...imageFixture, src: '/quarantine/example.png' }], [{ ...imageFixture, src: '/news/images/example.svg' }], [{ ...imageFixture, width: 0 }], [{ ...imageFixture, height: 1.2 }], [{ ...imageFixture, alt: '' }], [{ ...imageFixture, caption: '' }], [imageFixture, imageFixture]])
    assert.throws(() => publishedArticles([{ ...pub, images }], entries, now), /editorial image/);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-editorial-images-'));
try {
    const source = path.join(tmp, 'developers', 'news', 'articles.json');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, JSON.stringify([{ ...pub, images: [imageFixture] }]));
    const { planEditorial } = require('../tools/site/editorial-news') as EditorialMod;
    assert.throws(() => planEditorial(tmp, entries, out.homepage, out.sitemap), /Missing editorial image/);
    const asset = path.join(tmp, imageFixture.src.slice(1));
    fs.mkdirSync(path.dirname(asset), { recursive: true });
    fs.copyFileSync(path.join(root, imageFixture.src.slice(1)), asset);
    assert(planEditorial(tmp, entries, out.homepage, out.sitemap).pages[file].includes(imageFixture.src));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log('Editorial image checks passed: optional lead, multiple image objects, social metadata, escaping, missing assets and invalid paths');
// The published release archive can be checked even from a shallow checkout.
const archive = require('../tools/changelog-releases') as ChangelogMod;
const rss = read('rss.xml');
const releaseItems = rss.match(/<item>[\s\S]*?<\/item>/g) || [];
assert.equal(releaseItems.length, entries.length);
assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
assert(entries.every((e, i) => !i || Number(entries[i - 1].v) > Number(e.v)));
const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
assert.equal(new Set(locs).size, locs.length);
assert.deepEqual(locs.filter(u => u.includes('/releases/')), entries.filter(archive.indexableRelease).map(e => 'https://www.legendmod.ml/releases/' + e.id + '.html'));
for (let i = 0; i < entries.length; i++) {
    const e = entries[i], relPage = read('releases/' + e.id + '.html');
    const relUrl = 'https://www.legendmod.ml/releases/' + e.id + '.html';
    assert(relPage.includes('<link rel="canonical" href="' + relUrl + '">'));
    assert(relPage.includes('href="/changelog.html#' + e.id + '"'));
    assert(relPage.includes('<meta name="robots" content="' + (archive.indexableRelease(e) ? 'index, follow' : 'noindex, follow') + '">'));
    assert(releaseItems[i].includes('<guid isPermaLink="true">https://www.legendmod.ml/changelog.html#' + e.id + '</guid>'));
    const metaMatch = relPage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!metaMatch) throw new Error('Expected release JSON-LD');
    const meta = JSON.parse(metaMatch[1]) as { url: string; about: { softwareVersion: string } };
    assert.equal(meta.url, relUrl); assert.equal(meta.about.softwareVersion, e.v);
}
console.log('Release archive checks passed: ' + entries.length + ' entries, ' + locs.length + ' sitemap URLs, canonical links and index directives');
// README.md's version badge is owned by changelog-releases.js: it gives the newest build of the changelog.
const { readmeBadge, updateReadmeBadge } = archive;
const readme = read('README.md');
assert.equal(readmeBadge(readme), entries[0].v, 'README.md version badge = newest changelog build (run changelog-releases.js --write)');
const staleBadge = '<img src="https://img.shields.io/badge/version-3.628-purple?style=flat-square" alt="Version">\r\n';
assert.equal(updateReadmeBadge(staleBadge, '3.709'), staleBadge.replace('3.628', '3.709'));
assert.equal(updateReadmeBadge(readme, entries[0].v), readme);
assert.throws(() => updateReadmeBadge('no badge', '3.709'), /exactly one version badge/);
assert.throws(() => readmeBadge(staleBadge + staleBadge), /found 2/);
console.log('README badge checks passed: v' + entries[0].v);
