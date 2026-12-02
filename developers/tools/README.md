# Development tools

These tools are executed by developers, not loaded by the game. Keep public runtime
assets and generated download paths in their existing locations.

| Responsibility | Canonical implementation | Existing compatible command |
| --- | --- | --- |
| Extension packages | [packaging/extension-zip.js](packaging/extension-zip.js) | `node developers/extension-zip.js` |
| Bot server package | [packaging/bots-zip.js](packaging/bots-zip.js) | `node developers/bots-zip.js` |
| Shared userscript/extension bootstrap | [../loader/build.js](../loader/build.js) | `node developers/loader-build.js` (or `--check`) |
| Public knowledge MCP (local stdio) | [knowledge/knowledge-mcp.cjs](knowledge/knowledge-mcp.cjs) | `node developers/knowledge-mcp.cjs` |
| Manual IndexNow | [site/indexnow.py](site/indexnow.py) | `python developers/indexnow.py` (use `--dry-run` to preview) |
| Type check (JSDoc `.js` + native `.ts`) | [typecheck.js](typecheck.js) | `node developers/tools/typecheck.js` (needs the TypeScript pinned in `developers/package.json`, 5.4.5: `developers/node_modules`, the main checkout's from a worktree, global `npm root -g`, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP) |
| Classic TypeScript build | [build-typescript.js](build-typescript.js) | `node developers/tools/build-typescript.js --write` / `--check` / `--parity <ref> [output.js ...]` (emits classic sibling `.js` scripts listed in `developers/typescript.sources.json`) |
| Release notes | [changelog-releases.js](changelog-releases.js) | `node developers/tools/changelog-releases.js` (or `--check`) |
| Source export | [concat_mod.js](concat_mod.js) | Existing source-export tool |
| Feature verification | [verify.js](verify.js) | `node developers/tools/verify.js <feature> --dry` / `--changed --dry` (plan candidates and uncovered files; choose 1–3 per patch) / `--changed --integration` (explicit broad gate) / `--list` |

The original five entry points remain thin compatibility adapters. Edit the canonical
implementation only. Existing imports retain their public exports; generated loader marker
text, package locations, invocation arguments and MCP stdio protocol remain unchanged.
Do not run packaging or IndexNow merely to check the folder layout. Use the existing
extension, bots and loader checks when their underlying functionality changes.

## Release archive

Run the release generator after a version commit in a full-history checkout. It
fills missing historical releases as well as new releases, preserves existing
changelog anchors, and publishes every recorded release at the existing
`/rss.xml` address. Individual RSS summaries remain bounded; full notes are in
`changelog.html`. Use `--check` to verify without writing. Do not generate from a
shallow checkout: missing Git history could otherwise remove archived releases.
Both documented commit-title conventions (Version 3.xxx and Legend Mod 3.xxx:)
are recognized; the earliest release uses its explicit commit-body notes when available.
The manual test workflow uses shallow history, so release generation is a
separate full-history release step. No separate RSS archive is needed.

The same command generates permanent HTML pages at `releases/vNNNN.html` and
links them through the existing changelog version labels. The original RSS links
and GUIDs stay unchanged. Pages with at least three distinct notes and 250
characters of notes enter the existing sitemap; thinner pages remain accessible
with `noindex, follow`. This is a conservative editorial heuristic, not a Google
requirement. Every page is technical release documentation, not a news article.
The visible date is the recorded software release date, not the creation date of
the generated HTML. Do not edit the generated release pages or the delimited
release section of the sitemap manually. The generator's `--check` covers both.
Use real editorial news articles, with verified publication dates and authors,
for any future news sitemap. Keep all existing public release URLs.

## Editorial news

The News tab on the home page is the existing editorial entry point. The release
generator also reads developers/news/articles.json through site/editorial-news.js.
Drafts are not rendered into public article pages, linked or listed in the sitemap.
The JSON is repository source, not a private storage location.

To publish an approved official project announcement, change its status to
published, set author to the approved organizational byline (Legend Clan), and set
publishedAt to the actual first-publication time (ISO 8601 with time zone).
Do not use the software release date or reset dates on routine regeneration.
Run node developers/tools/changelog-releases.js and then --check. Coordinate
the initial public deployment with that timestamp; do not mark drafts published
merely to preview them. Published articles get permanent /news/<slug>.html
pages, direct links in the existing News tab, and ordinary sitemap entries.
The existing release RSS stays separate and unchanged.

No dedicated news sitemap is emitted: GitHub Pages serves static files and a
news sitemap must age out entries after two days. The ordinary sitemap is valid
without that maintenance burden. A dedicated news sitemap can be considered
only with a reliable refresh process; no new Actions workflow is introduced.
Google News inclusion is not guaranteed. Editorial announcements disclose
that they concern the publisher's own software, identify their sources and link
to the public issue tracker for corrections.

### Optional article images

Add an images array to the article in developers/news/articles.json only when
an authentic, relevant image is available. Each item contains src (root-relative
PNG, JPEG or WebP under /news/images/ or /LMexpress/assets/), width, height, alt
and caption. Verify the actual pixel dimensions and use descriptive text.
The first image is the visible figure and social preview; all provided variants
are included in Article image structured data. Prefer large 16:9, 4:3 and 1:1
variants when the content remains visible in each crop. Do not upscale solely
to meet a target size or label an old screenshot as a current feature.

Generation refuses missing image files and unsafe or duplicate paths. Images
are optional, so an article without a representative asset remains unchanged.
The generator checks metadata shape and file presence, not the actual pixels
or whether an image accurately depicts the feature; review those before publishing.
Adding an image does not change publishedAt. Do not use a generic logo merely
to fill the field. The article page reuses the shared responsive site stylesheet.
