# Development tools

These tools are executed by developers, not loaded by the game. Keep public runtime
assets and generated download paths in their existing locations.

TypeScript is the source: each `x.js` / `x.cjs` named here is generated
from its `x.ts` / `x.cts` by `build-node-typescript.js` (listed in `developers/tests/fixtures/generated.json`).
Edit the `.ts`, run `node developers/tools/build-node-typescript.js --write`, then `--check` and
`node --check` on the output, `node developers/tools/typecheck.js` and 1–3 tests of the tool.

| Responsibility | Canonical implementation | Existing compatible command |
| --- | --- | --- |
| Extension packages | [packaging/extension-zip.js](packaging/extension-zip.js) | `node developers/tools/packaging/extension-zip.js` (`npm run package:extension`) |
| Bot server package | [packaging/bots-zip.js](packaging/bots-zip.js) | `node developers/tools/packaging/bots-zip.js` (`npm run package:bots`) |
| Shared userscript/extension bootstrap | [../loader/build.js](../loader/build.js) | `node developers/loader/build.js` (or `--check`; `npm run build:loader` / `check:loader`) |
| Public knowledge MCP (local stdio) | [knowledge/knowledge-mcp.cjs](knowledge/knowledge-mcp.cjs) | `node developers/tools/knowledge/knowledge-mcp.cjs` (`npm run knowledge-mcp`) |
| Manual IndexNow | [site/indexnow.py](site/indexnow.py) | `python developers/indexnow.py` (use `--dry-run` to preview) |
| Type check (`.ts` sources; every compiler config has `allowJs: false`) | [typecheck.js](typecheck.js) | `node developers/tools/typecheck.js` (needs the TypeScript pinned in `developers/package.json`, 5.4.5: `developers/node_modules`, the main checkout's from a worktree, global `npm root -g`, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP. Then the any-flow ratchet: per file the accesses through Window's any index, through the LmConnection / LmCell / LmProtoMessage any index and on an any receiver, against `developers/tests/fixtures/anyflow-baseline.json`; `--update` only lowers it) |
| Node TypeScript build | [build-node-typescript.js](build-node-typescript.js) | `node developers/tools/build-node-typescript.js --write` / `--check` (tools, bots, tests, relay server to committed CommonJS). The top-level `tools/*.ts\|cts` and `tests/*.ts\|cts` (also `tests/lib/`, `tests/fixtures/`) are found by glob with an explicit exclusion list: a new tool or test needs no list edit, `--write` compiles it and records it in `tsconfig.node.json`/`tsconfig.tests.json` `files` and `tests/fixtures/generated.json`, `--check` reports a stale inventory. TypeScript and `@types/node` are resolved like the type check (`developers/node_modules`, the main checkout's from a worktree, global `npm root -g`); when one is missing it prints one `cd developers && npm ci` line |
| Toolchain doctor | [doctor.js](doctor.js) | `node developers/tools/doctor.js` (`cd developers && npm run doctor`): reports Node against `engines.node`, the pinned TypeScript and `@types/node` as the tools resolve them, the dev dependency contract (lock = `package.json`, `@types/node` major = `engines.node` major), Chrome for the release-only tests, `core.autocrlf` and a shallow clone; exit 1 names what is missing. Changes nothing. In a worktree without `developers/node_modules`, run `cd developers && npm ci` once in the main checkout |
| Local git hooks (opt-in) | [hooks.js](hooks.js), sh wrappers in `developers/hooks/` | `node developers/tools/hooks.js install` / `uninstall` / `status` (sets, unsets or reports only this repository's local `core.hooksPath` = `developers/hooks`; never installed automatically, the global config is never touched; `git commit --no-verify` skips them). `commit-msg` refuses `Co-Authored-By` and similar attribution trailers and assistant or tool attribution lines, and a change to the `window.OgVer` literal unless the title is exactly `Version <OgVer>`. `pre-commit` runs `node --check` on the staged `.js`/`.cjs`/`.mjs` bytes, compares each staged classic TypeScript pair of `typescript.sources.json` with what `build-typescript.js` emits from the staged source (a hand edit of a generated `.js` fails), runs `unsafetypes.js` when a `.ts`/`.cts` is staged and `generated.js --base HEAD` (with its eol=lf attribute check), the last two side by side. `tests/hooks.test.cjs` checks them in temporary repositories |
| Classic TypeScript build | [build-typescript.js](build-typescript.js) | `node developers/tools/build-typescript.js --write` / `--check` / `--parity <ref> [output.js ...]` (emits classic sibling `.js` scripts listed in `developers/typescript.sources.json`; `--write` of this and of the Node build records the source and output sha256 of every product, mirror and inline region in `developers/tests/fixtures/generated-hashes.json`, which `--check` and `developers/tests/generated.js` compare) |
| Release notes | [changelog-releases.js](changelog-releases.js) | `node developers/tools/changelog-releases.js [--write]` (or `--check`): `changelog.html`, `rss.xml`, `releases/`, `news/`, `sitemap.xml`, the project facts and the version badge of the root `README.md`, all from the newest `Version 3.xxx` commit; full Git history only |
| Release gate | [release.js](release.js) | `node developers/tools/release.js --gate [--dry]` (the nine release steps in order, from doctor to `indexnow.py --all --dry-run`; stops at the first failure and writes the sha and each step's exit code to the git-ignored `developers/tests/out/release-<sha>.json`; `--dry` lists the commands) / `--changelog [--dry]` (`changelog-releases.js`, then `--check`; refused in a shallow clone) / `--bump <version> [--dry]` (the version step: refuses a version below `window.OgVer`, writes the OgVer literal of `history-badges.ts` and every non-hash `www.legendmod.ml` `?v=<old>` of `play.html` through publish-snapshot, runs `build-typescript.js --write` and `build-public-versions.cjs`, prints the ref count and the `Version <version>` title; never commits; the same version again is a no-op or finishes a stopped build; `--dry` writes nothing). The ordered checklist is [../RELEASE.md](../RELEASE.md); `tests/release-gate.test.cjs` runs the gate on stub steps, `tests/release-bump.test.cjs` the bump on a temporary copy of the checkout with the real build (about 80 s) |
| Source export | [concat_mod.js](concat_mod.js) | Existing source-export tool |
| Architecture inventory (#80 A0) | [architecture-inventory.js](architecture-inventory.js) | `node developers/tools/architecture-inventory.js` (checks the owners of the State ownership table of `ARCHITECTURE.md` against the code) / `--write` (regenerates `developers/ARCHITECTURE-INVENTORY.md` and the size and graph regions of `developers/ARCHITECTURE-REPORT.md`; no HEAD or commit stamp, so two runs give the same bytes) / `--check` (renders both in memory and fails when they differ: the architecture-docs generator of `developers/tests/generated.js`); also the size ratchet (ARCH-A1): files over 1,000 lines and functions over 200 own lines may not grow, new ones may not appear (`developers/tests/fixtures/size-baseline.json`; `--update` only lowers it, `--size-only` runs only the ratchet, `--self-test` proves it) |
| Feature verification | [verify.js](verify.js) | `node developers/tools/verify.js <feature> --dry` / `--changed --dry` (plan candidates and uncovered files; choose 1–3 per patch) / `--changed --run [--jobs N] [--budget S]` (run the ranked plan: changed tests, tests naming a changed file, feature tests, architecture checks; `*.md`-only changes run nothing; writes `developers/tests/out/verify-last.json`) / `--changed --integration` (explicit broad gate) / `--list` |

Run the canonical implementations above directly, or through the `developers/package.json` scripts
(`package:extension`, `package:bots`, `build:loader`, `check:loader`, `knowledge-mcp`). The root
adapters `extension-zip`, `bots-zip`, `loader-build` and `knowledge-mcp` of `developers/` are retired
(REPO-O14, records in `developers/audit/manifest.json`); `developers/indexnow.py` remains the one thin
compatibility adapter. Package locations, invocation arguments and the MCP stdio protocol are unchanged.
Do not run packaging or IndexNow merely to check the folder layout. Use the existing
extension, bots and loader checks when their underlying functionality changes.

## Multibox Tab-switch diagnostic (#95)

[mb-tab-trace.js](mb-tab-trace.js) is a manually installed, developer-only
console recorder. It is not part of the engine boot list, is not shipped as
an automatic runtime hook, and sends nothing over the network. On the game
page with two playing clients (preferably original Agar.io, Full Map off on
the first run), open DevTools Console in the game page's main context and run
the reviewed contents of the file. Do not fetch/eval arbitrary remote code.
Return focus to the game, move normally, and press Tab to switch players.
The recorder keeps the last 30 frames before the first focus change and up
to 90 frames afterward. It stops automatically after that window or 45 s.
Repeat on another capture if the intermittent symptom did not occur.

When the duplicate appears, note the selected slot, active backend, whether
Full Map and jelly are enabled, and if possible retain a screenshot/video.
Back in the console, run:

```js
copy(JSON.stringify(window.__lmMbTabTrace.stop()))
```

Save the copied JSON locally and share it with the maintainer only after
review. `status()` reports whether it is armed and how many frames it has
retained; `report()` returns null before it has stopped. Re-run the reviewed
script for a fresh capture. All original function properties are restored
when it stops; if a hook was replaced externally, it is left alone. A full
page reload also removes this temporary diagnostic. Do not use the recorder
for performance benchmarking: its bounded scans and allocations run only
while manually armed.

Trace interpretation:
- `ref` = [source number, local id, socket generation, per-capture object id];
  raw IDs across official sockets do not establish physical-cell identity.
- Cells include current owned pieces and nearby non-food bodies, including
  removal candidates. `position`, `target`, `start`, `matchPosition`,
  ages, velocities, twin/proxy references and visibility are sampled directly
  after the reconciliation pass, before draw-list compaction. Transform
  revision, rotation and source packet age are also recorded. The matching
  position uses the existing engine helper and its last build time.
- `gpu` entries report accepted circular instance records (10 floats,
  including body RGB/alpha, texture layer, skin alpha and depth) or jelly
  packing indices. `keys` records the actual skin resolver's results using
  trace-local aliases and the jelly layer decision. A negative pack result
  means the batch aborted. `backend` is the renderer's final world-path
  decision, not a guarantee of successful presentation on screen.
- `canvas` entries describe calls and draw-counter changes, distinguish
  GPU-owned overlay calls from non-GPU candidates, and identify a removed
  context supporting the native-disc path. They do not prove that the body
  or every texture pixel was actually submitted. No comparator internals
  are changed, and there is no assertion of identity based on proximity.
- Empty strings use alias 0; nonempty names and skin keys use independent
  capture-local integer namespaces, and -1 means the alias limit was reached.
  Raw nicknames, URLs, account IDs, authentication and chat content are not
  exported. Cell identifiers and coordinates are included for correlation.
- All frame, event, scan, key and source limits are reported. Any nonzero
  `truncated` counter, missing `sampled`, omitted optional hooks, or
  `restoreFailures` makes the relevant part incomplete. A scene with more
  than 48 owned pieces is intentionally truncated. This is diagnostic
  evidence only; it is not a GPU readback, packet capture or proof that two
  observations represent the same cell.

Focused verification: `node developers/tests/mbtabtrace.js` (recorder
contract with a renderer test double) and `node developers/tests/mbtwin.js`
(actual reconciliation pass and synthetic static-offset trace).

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
