# Development tools

These tools are executed by developers, not loaded by the game. Keep public runtime
assets and generated download paths in their existing locations.

TypeScript is the source: each `x.js` / `x.cjs` named here is generated
from its `x.ts` / `x.cts` by `build-node-typescript.js` (listed in `developers/tests/fixtures/generated.json`).
Build the affected TypeScript project once and run the relevant functional tests once.
The links below point to those sources; the commands run the generated files.

## Tools

Every source of this folder has a row here, linked to its source rather than its generated output.

| Responsibility | Source | Command |
| --- | --- | --- |
| Extension packages | [packaging/extension-zip.ts](packaging/extension-zip.ts) | `node developers/tools/packaging/extension-zip.js` (`npm run package:extension`) |
| Bot server package | [packaging/bots-zip.ts](packaging/bots-zip.ts) | `node developers/tools/packaging/bots-zip.js` (`npm run package:bots`) |
| Mobile app extension bundle sync | [app-extension.ts](app-extension.ts) | `node developers/tools/app-extension.js` (`--check`) |
| Shared userscript/extension bootstrap | [../loader/build.ts](../loader/build.ts) | `node developers/loader/build.js` (or `--check`; `npm run build:loader` / `check:loader`) |
| Public knowledge MCP (local stdio) | [knowledge/knowledge-mcp.cts](knowledge/knowledge-mcp.cts) | `node developers/tools/knowledge/knowledge-mcp.cjs` (`npm run knowledge-mcp`) |
| Manual IndexNow | [site/indexnow.py](site/indexnow.py) | `python developers/indexnow.py` (use `--dry-run` to preview) |
| Type check (`.ts` sources; every compiler config has `allowJs: false`) | [typecheck.ts](typecheck.ts) | `node developers/tools/typecheck.js` (`npm run typecheck`; needs the TypeScript pinned in `developers/package.json`, 5.7.3: `developers/node_modules`, the main checkout's from a worktree, global `npm root -g`, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP. The contracts include the settings-types check of `gen-settings-types.js`. Then the any-flow pass: the totals of the accesses through Window's any index, through the LmConnection / LmCell / LmProtoMessage any index and on an any receiver. The Window index contract: no string index signature on the merged `Window` or on `globalThis` in any `developers/tsconfig*.json`, tested explicitly with --tooling using a temporary `.d.ts` that adds one) |
| Node TypeScript build | [build-node-typescript.ts](build-node-typescript.ts) | `node developers/tools/build-node-typescript.js --write` / `--check` (incremental, `--all`, `--write --changed <ref>`: [Incremental builds and merges](#incremental-builds-and-merges); `npm run build:node-ts` / `check:node-ts-output`; tools, bots, tests, relay server to committed CommonJS). The top-level `tools/*.ts\|cts` and `tests/*.ts\|cts` (also `tests/lib/`, `tests/fixtures/`) are found by glob with an explicit exclusion list: a new tool or test needs no list edit, `--write` compiles it and records it in `tsconfig.node.json`/`tsconfig.tests.json` `files` and `tests/fixtures/generated.json`, `--check` reports a stale inventory. TypeScript and `@types/node` are resolved like the type check (`developers/node_modules`, the main checkout's from a worktree, global `npm root -g`); when one is missing it prints one `cd developers && npm ci` line |
| Classic TypeScript build | [build-typescript.ts](build-typescript.ts) | `node developers/tools/build-typescript.js --write` / `--check` / `--parity <ref> [output.js ...]` (incremental, `--all`, `--write --changed <ref>`: [Incremental builds and merges](#incremental-builds-and-merges); `npm run build:ts` / `check:ts-output`; emits classic sibling `.js` scripts listed in `developers/typescript.sources.json`; `--write` of this and of the Node build records the source and output sha256 of every product, mirror and inline region in `developers/tests/fixtures/generated-hashes.json`, which `--check` and `developers/tests/generated.js` compare) |
| Generator publication (library, no command) | [publish-snapshot.ts](publish-snapshot.ts) | The one writer of the classic and Node builds (`build-typescript.js` `publishProducts`, which `build-node-typescript.js` calls) and of `release.js --bump`: each target is a repository-relative regular file with a snapshot hash; changed bytes are staged next to the target, the input/output snapshot is revalidated before the renames and the expected snapshot after them (drift fails the build; not a multi-file atomic transaction). `developers/tests/generated.js` tests it on temporary folders |
| Settings types | [gen-settings-types.ts](gen-settings-types.ts) | `node developers/tools/gen-settings-types.js` (writes `developers/types/settings.generated.d.ts`: interface `LmSettingsValues`, one property per gameplay setting, from `LM_SETTINGS_DEFAULTS` and `LM_SETTINGS_SCHEMA` of `LMexpress/engine/core/settings/map-settings.js`, and type `LmThemeValues`, the type of `defaultSettings`, one property per theme value, from `LM_THEME_DEFAULTS` and `LM_THEME_SCHEMA` of `LMexpress/engine/core/settings/theme-presets.js`; choices become a union) / `--check` (exit 1 when the file is stale; `typecheck.js` runs it, `generated.js` lists the generator). Run it after changing the settings or theme defaults or schema |
| Core bundle of play.html (#233 first load) | [build-core-bundle.ts](build-core-bundle.ts) | `node developers/tools/build-core-bundle.js` after `build-typescript.js --write` (writes `LMexpress/engine/bundle/core-NN.js` with source maps: the engine core modules of `ogario.v4.ts` lm-core-modules without comments, terser pinned in `developers/package.json`, no compression or renaming, each file checked to be the same program as its modules; a file ends before a module whose top-level name an earlier module of it mentions, so hoisting changes nothing; and the `lm-core-bundle` region of `play.html`: the optional bundle tags and the preloads of the modules `LMexpress.js` adds; `core-bundle-fallback.ts` writes the modules' own tags when the bundle did not run) / `--check` / `--plan` (why each file ends where it does). Preparation and divergent integration run it when its inputs change. Never edit the bundle by hand: edit the modules' `.ts` |
| Toolchain doctor | [doctor.ts](doctor.ts) | `node developers/tools/doctor.js` (`cd developers && npm run doctor`): reports Node against `engines.node`, the pinned TypeScript and `@types/node` as the tools resolve them, the dev dependency contract (lock = `package.json`, `@types/node` major = `engines.node` major), Chrome for the release-only tests, `core.autocrlf` and a shallow clone; exit 1 names what is missing. Changes nothing. In a worktree without `developers/node_modules`, run `cd developers && npm ci` once in the main checkout |
| Local Git hooks (opt-in) | [hooks.ts](hooks.ts) | install / uninstall / status. No pre-commit hook. Commit-message validates release titles and attribution. Pre-push checks committed output integrity, standalone JavaScript syntax, secrets and deletions. Clean fast-forwards keep committed outputs; divergent merges and rebases rebuild affected runtime outputs only. |
| Release notes, release pages and editorial news | [changelog-releases.ts](changelog-releases.ts), [site/editorial-news.ts](site/editorial-news.ts) | `node developers/tools/changelog-releases.js` (or `--check`; full Git history only). `site/editorial-news.ts` is its library for `developers/news/articles.json`. See [Release notes and news](#release-notes-and-news) |
| Release gate | [release.ts](release.ts) | `node developers/tools/release.js --gate [--dry]` (the eight release steps in order, from doctor to `glbatch.js --pixi --require-browser`: fast checks first, the functional Node and headless Chrome steps last; stops at the first failure and writes the sha and each step's exit code to the git-ignored `developers/tests/out/release-<sha>.json`; `--dry` lists the commands) / `--changelog [--dry]` (`changelog-releases.js`, then `--check`; refused in a shallow clone) / `--bump <version> [--dry]` (the version step: refuses a version below `window.OgVer`, writes the OgVer literal of `history-badges.ts` through publish-snapshot, runs `build-typescript.js --write`, prints the `Version <version>` title; no URL carries a `?v=` query and a `?v=` in `play.html` refuses it; never commits; the same version again is a no-op or finishes a stopped build; `--dry` writes nothing). The ordered checklist is [../RELEASE.md](../RELEASE.md); `tests/release-gate.test.cjs` runs the gate on stub steps, `tests/release-bump.test.cjs` the bump on a temporary copy of the checkout with the real build (about 80 s) |
| Source export | [concat_mod.ts](concat_mod.ts) | `node developers/tools/concat_mod.js [--out <dir>] [--only client,render,...] [--repo <dir>] [--legendworld <dir>] [--discord <dir>]` (joins the sources of each component into one text file for reading; writes only into `--out`, by default the existing `garbadge` folder next to the repository; skips a component whose sources are missing; the exports are not committed) |
| Feature verification | [verify.ts](verify.ts) | `node developers/tools/verify.js <feature> --dry` / `--changed --dry` (`npm run verify:plan`; plan candidates and uncovered files; choose 1–3 per patch) / `--changed --run [--jobs N] [--budget S]` (run the ranked plan: changed tests, tests naming a changed file, feature tests and deletion-related checks; broad architecture checks belong to explicit integration; `*.md`-only edits run no runtime tests; writes `developers/tests/out/verify-last.json`) / `--changed --integration` (explicit broad gate) / `--list` |
| Multibox Tab-switch trace (#95) | [mb-tab-trace.ts](mb-tab-trace.ts) | No command: paste the generated `mb-tab-trace.js` into the game page's console. See [Multibox Tab-switch trace](#multibox-tab-switch-trace-95) |

Run the tools above directly, or through the `developers/package.json` scripts
(`typecheck`, `build:ts`, `check:ts-output`, `build:node-ts`, `check:node-ts-output`, `doctor`,
`generated`, `verify:plan`, `build:loader`, `check:loader`, `package:extension`, `package:bots`,
`knowledge-mcp`). The root adapters `extension-zip`, `bots-zip`, `loader-build` and `knowledge-mcp`
of `developers/` are retired (REPO-O14, records in `developers/audit/manifest.json`);
`developers/indexnow.py` remains the one thin compatibility adapter. Package locations, invocation
arguments and the MCP stdio protocol are unchanged.
Do not run packaging or IndexNow merely to check the folder layout. Use the existing
extension, bots and loader checks when their underlying functionality changes.

## Fast development preparation

Run from the root of your isolated worktree:

```sh
node developers/tools/hooks.js prepare --dry
node developers/tools/hooks.js prepare --test settings:schema
node developers/tools/hooks.js prepare --base origin/master --test mbswap:focus,switch
```

The command detects tracked, staged, unstaged and new paths, uses the generated registry to
select affected writers, and re-evaluates downstream changes after each writer. The dry run
shows currently known work; generated changes can activate further steps. Stage new source
files before preparing; the command never stages, commits or pushes. Use up to three explicit
quick Node test names (see the feature verification plan). For settings, mbswap and reconnect,
`--test <name>:<group>[,<group>]` selects the named existing scenario groups. The suite's `--groups`
inventory validates the selection before build work starts. Omitting the suffix runs the complete
suite; the full integration and release gates are unchanged. Group selection is explicit and must
cover the edit; it is not a claim that unselected scenarios passed. A documentation-only edit does not
compile browser or Node TypeScript. Release history changes remain subject to the release workflow.

The classic builder's --write --verify combines strict application, probe, loader,
declaration and runtime contracts. Do not follow a successful build with another
compiler run or output comparison. Existing incremental caches remain in use.
The Node builder owns its own strict compilation.

Independent generated-output comparisons are explicit integration/release work.
Use node developers/tests/generated.js --all for that check. Use --tooling
when investigating compiler or generator tooling; synthetic tests are not
part of ordinary preparation. Benchmarks and public discovery-index refreshes
are manual tasks. TS source maps and runtime bundles remain affected build outputs.

## Incremental builds and merges

`build-typescript.js` keeps each source's compiled text in `developers/.cache/build-typescript.json` and recompiles a
source only when its sha256 changed; `build-node-typescript.js` keeps each project's TypeScript builder state (the
.tsbuildinfo text) and outputs in `developers/.cache/build-node-typescript/`, so TypeScript re-checks and re-emits only
the changed files and those they affect. The cache key holds the compiler and Node versions, the builder itself, the
tsconfig files and every `.d.ts`: a change to one of them rebuilds everything. Every composition step (core loaders,
vendor bytes, mirrors, inline pages, ledger) runs on each build, and `developers/tests/incremental-build.js` compares a
full, an incremental and a `--changed` build of a checkout copy byte for byte. `--all` ignores the cache;
`--write --changed <ref>` also takes a source unchanged since `<ref>` (and, for the Node build, a whole project
whose program files did not change) from its committed output when `generated-hashes.json` still matches it.

Clean fast-forward synchronization to the exact committed origin/master snapshot uses a
lightweight local integrity path: the actual Git reflog transition, ancestry, ordinary index
flags, clean checkout and complete source/output hash ledger must agree. It retains the
committed generated files rather than compiling them again. This relies on upstream
integration verification; matching hashes are not independent compiler parity evidence.
Divergent merges and rebases can keep stale generated files because of merge=ours.
The existing hooks rebuild affected runtime outputs when necessary, without the
second generated-output comparison or optional index refresh. After cherry-pick
or manual conflict resolution, explicitly prepare against the previous commit.
Review and commit regenerated outputs. The push hook checks committed integrity,
not independent compiler parity. Full comparisons belong to explicit verification.

## Multibox Tab-switch trace (#95)

### What it is

[mb-tab-trace.ts](mb-tab-trace.ts) is a manually installed, developer-only
console recorder. It is not part of the engine boot list, is not shipped as
an automatic runtime hook, and sends nothing over the network.

### Capturing a trace

On the game page with two playing clients (preferably original Agar.io, Full Map
off on the first run), open DevTools Console in the game page's main context and
run the reviewed contents of the generated `mb-tab-trace.js`. Do not fetch/eval
arbitrary remote code. Return focus to the game, move normally, and press Tab to
switch players. The recorder keeps the last 30 frames before the first focus
change and up to 90 frames afterward. It stops automatically after that window
or 45 s. Repeat on another capture if the intermittent symptom did not occur.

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

### Reading a trace

- `ref` = [source number, local id, socket generation, per-capture object id];
  raw IDs across official sockets do not establish physical-cell identity.
- Cells include current owned pieces and nearby non-food bodies, including
  removal candidates. `position`, `target`, `start`, `matchPosition`,
  ages, velocities, twin/proxy references and visibility are sampled directly
  after the reconciliation pass, before draw-list compaction. Transform
  revision, rotation and source packet age are also recorded. The matching
  position uses the existing engine helper and its last build time.
- `gpu` entries report accepted circular instance records of the PixiJS body
  mesh (10 floats, including body RGB/alpha, texture layer, skin alpha and
  depth) or jelly packing indices. `keys` records the actual skin resolver's
  results using trace-local aliases and the jelly layer decision. A negative
  pack result means the batch aborted. `backend` is the renderer's final
  world-path decision, not a guarantee of successful presentation on screen.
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

### Verification

Build and type check only: its node tests were retired with the test prune.

## Release notes and news

[changelog-releases.ts](changelog-releases.ts) writes `changelog.html`, `rss.xml`,
the release pages, the editorial article pages and their sitemap entries, and
the project facts and the version badge of the root `README.md`, all from the
newest `Version 3.xxx` commit;
[site/editorial-news.ts](site/editorial-news.ts) reads and validates the
editorial articles for it. The release steps around it (version bump, gate,
`--changelog`) are in [../RELEASE.md](../RELEASE.md) and the `release.js` row above.

### Release archive

Run the release generator after a version commit in a full-history checkout. It
fills missing historical releases as well as new releases, preserves existing
changelog anchors, and publishes every recorded release at the existing
`/rss.xml` address. Individual RSS summaries remain bounded; full notes are in
`changelog.html`. Use `--check` to verify without writing. Do not generate from a
shallow checkout: the generator refuses one, since missing Git history could
otherwise remove archived releases.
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

### Editorial news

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

#### Optional article images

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
