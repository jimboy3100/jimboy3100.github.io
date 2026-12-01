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
| Type check (JSDoc types in the plain .js files, no build) | [typecheck.js](typecheck.js) | `node developers/tools/typecheck.js` (needs the TypeScript pinned in `developers/package.json`, 5.4.5: `developers/node_modules`, the main checkout's from a worktree, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP) |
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
