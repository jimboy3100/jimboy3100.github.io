# Development tools

These tools are executed by developers, not loaded by the game. Keep public runtime
assets and generated download paths in their existing locations.

TypeScript is the source: each `x.js` / `x.cjs` named here is generated
from its `x.ts` / `x.cts` by `build-node-typescript.js` (listed in `developers/tests/fixtures/generated.json`).
Edit the `.ts`, run `node developers/tools/build-node-typescript.js --write`, then `--check` and
`node --check` on the output, `node developers/tools/typecheck.js` and 1–3 tests of the tool.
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
| Type check (`.ts` sources; every compiler config has `allowJs: false`) | [typecheck.ts](typecheck.ts) | `node developers/tools/typecheck.js` (`npm run typecheck`; needs the TypeScript pinned in `developers/package.json`, 5.4.5: `developers/node_modules`, the main checkout's from a worktree, global `npm root -g`, or `tsc` on the PATH; else exit 1. `--contracts-only`: contracts only, prints SKIP. The contracts include the settings-types check of `gen-settings-types.js`. Then the any-flow pass: the totals of the accesses through Window's any index, through the LmConnection / LmCell / LmProtoMessage any index and on an any receiver. The Window index contract: no string index signature on the merged `Window` or on `globalThis` in any `developers/tsconfig*.json`, proved each run with a temporary `.d.ts` that adds one) |
| Node TypeScript build | [build-node-typescript.ts](build-node-typescript.ts) | `node developers/tools/build-node-typescript.js --write` / `--check` (incremental, `--all`, `--write --changed <ref>`: [Incremental builds and merges](#incremental-builds-and-merges); `npm run build:node-ts` / `check:node-ts-output`; tools, bots, tests, relay server to committed CommonJS). The top-level `tools/*.ts\|cts` and `tests/*.ts\|cts` (also `tests/lib/`, `tests/fixtures/`) are found by glob with an explicit exclusion list: a new tool or test needs no list edit, `--write` compiles it and records it in `tsconfig.node.json`/`tsconfig.tests.json` `files` and `tests/fixtures/generated.json`, `--check` reports a stale inventory. TypeScript and `@types/node` are resolved like the type check (`developers/node_modules`, the main checkout's from a worktree, global `npm root -g`); when one is missing it prints one `cd developers && npm ci` line |
| Classic TypeScript build | [build-typescript.ts](build-typescript.ts) | `node developers/tools/build-typescript.js --write` / `--check` / `--parity <ref> [output.js ...]` (incremental, `--all`, `--write --changed <ref>`: [Incremental builds and merges](#incremental-builds-and-merges); `npm run build:ts` / `check:ts-output`; emits classic sibling `.js` scripts listed in `developers/typescript.sources.json`; `--write` of this and of the Node build records the source and output sha256 of every product, mirror and inline region in `developers/tests/fixtures/generated-hashes.json`, which `--check` and `developers/tests/generated.js` compare) |
| Generator publication (library, no command) | [publish-snapshot.ts](publish-snapshot.ts) | The one writer of the classic and Node builds (`build-typescript.js` `publishProducts`, which `build-node-typescript.js` calls) and of `release.js --bump`: each target is a repository-relative regular file with a snapshot hash; changed bytes are staged next to the target, the input/output snapshot is revalidated before the renames and the expected snapshot after them (drift fails the build; not a multi-file atomic transaction). `developers/tests/generated.js` tests it on temporary folders |
| Settings types | [gen-settings-types.ts](gen-settings-types.ts) | `node developers/tools/gen-settings-types.js` (writes `developers/types/settings.generated.d.ts`: interface `LmSettingsValues`, one property per gameplay setting, from `LM_SETTINGS_DEFAULTS` and `LM_SETTINGS_SCHEMA` of `LMexpress/engine/core/settings/map-settings.js`, and type `LmThemeValues`, the type of `defaultSettings`, one property per theme value, from `LM_THEME_DEFAULTS` and `LM_THEME_SCHEMA` of `LMexpress/engine/core/settings/theme-presets.js`; choices become a union) / `--check` (exit 1 when the file is stale; `typecheck.js` runs it, `generated.js` lists the generator). Run it after changing the settings or theme defaults or schema |
| Core bundle of play.html (#233 first load) | [build-core-bundle.ts](build-core-bundle.ts) | `node developers/tools/build-core-bundle.js` after `build-typescript.js --write` (writes `LMexpress/engine/bundle/core-NN.js` with source maps: the engine core modules of `ogario.v4.ts` lm-core-modules without comments, terser pinned in `developers/package.json`, no compression or renaming, each file checked to be the same program as its modules; a file ends before a module whose top-level name an earlier module of it mentions, so hoisting changes nothing; and the `lm-core-bundle` region of `play.html`: the optional bundle tags and the preloads of the modules `LMexpress.js` adds; `core-bundle-fallback.ts` writes the modules' own tags when the bundle did not run) / `--check` / `--plan` (why each file ends where it does). The post-merge hook runs it. Never edit the bundle by hand: edit the modules' `.ts` |
| Toolchain doctor | [doctor.ts](doctor.ts) | `node developers/tools/doctor.js` (`cd developers && npm run doctor`): reports Node against `engines.node`, the pinned TypeScript and `@types/node` as the tools resolve them, the dev dependency contract (lock = `package.json`, `@types/node` major = `engines.node` major), Chrome for the release-only tests, `core.autocrlf` and a shallow clone; exit 1 names what is missing. Changes nothing. In a worktree without `developers/node_modules`, run `cd developers && npm ci` once in the main checkout |
| Local git hooks (opt-in) | [hooks.ts](hooks.ts), sh wrappers in `developers/hooks/` | `node developers/tools/hooks.js install` / `uninstall` / `status` (sets, unsets or reports only this repository's local `core.hooksPath` = `developers/hooks`; never installed automatically, the global config is never touched; `git commit --no-verify` skips them). `commit-msg` refuses `Co-Authored-By` and similar attribution trailers and assistant or tool attribution lines, and a change to the `window.OgVer` literal unless the title is exactly `Version <OgVer>`. `pre-commit` runs `node --check` on the staged `.js`/`.cjs`/`.mjs` bytes, compares each staged classic TypeScript pair of `typescript.sources.json` with what `build-typescript.js` emits from the staged source (a hand edit of a generated `.js` fails) and runs `generated.js --base HEAD` (with its eol=lf attribute check). `pre-push` takes the remote sha from git (every pushed sha must be `HEAD`), checks the pushed range's classic TypeScript pairs, runs `secrets.js`, `deletion-guard.js <remote> HEAD`, and `repo-integrity.js` when the push deletes files (`LM_PREPUSH_FULL=1` or `pre-push --full` adds `generated.js --base <remote>`, `settings.js`, `typecheck.js`, the public URL and loader contracts, `release-identity.js`, and `verify.js --changed --run --budget 30` where a failure listed in `tests/fixtures/known-failures.json` passes); `hooks.js pre-push --dry [--full]` lists the steps, `LM_PREPUSH_SKIP=<reason>` skips it and logs the reason to `lm-prepush-skips.log` in the common git dir, `git push --no-verify` skips it unlogged. install also sets the local merge driver `merge.ours` of the generated outputs, uninstall removes it; `post-merge` and `post-rewrite` (rebase) run the incremental build and `generated.js` and only warn ([Incremental builds and merges](#incremental-builds-and-merges)). `tests/hooks.test.cjs` checks them in temporary repositories and a temporary bare remote |
| Release notes, release pages and editorial news | [changelog-releases.ts](changelog-releases.ts), [site/editorial-news.ts](site/editorial-news.ts) | `node developers/tools/changelog-releases.js` (or `--check`; full Git history only). `site/editorial-news.ts` is its library for `developers/news/articles.json`. See [Release notes and news](#release-notes-and-news) |
| Release gate | [release.ts](release.ts) | `node developers/tools/release.js --gate [--dry]` (the thirteen release steps in order, from doctor to `glbatch.js --pixi --require-browser`: fast checks first, the Node benches and the headless Chrome steps last; stops at the first failure and writes the sha and each step's exit code to the git-ignored `developers/tests/out/release-<sha>.json`; `--dry` lists the commands) / `--changelog [--dry]` (`changelog-releases.js`, then `--check`; refused in a shallow clone) / `--bump <version> [--dry]` (the version step: refuses a version below `window.OgVer`, writes the OgVer literal of `history-badges.ts` through publish-snapshot, runs `build-typescript.js --write`, prints the `Version <version>` title; no URL carries a `?v=` query and a `?v=` in `play.html` refuses it; never commits; the same version again is a no-op or finishes a stopped build; `--dry` writes nothing). The ordered checklist is [../RELEASE.md](../RELEASE.md); `tests/release-gate.test.cjs` runs the gate on stub steps, `tests/release-bump.test.cjs` the bump on a temporary copy of the checkout with the real build (about 80 s) |
| Source export | [concat_mod.ts](concat_mod.ts) | `node developers/tools/concat_mod.js [--out <dir>] [--only client,render,...] [--repo <dir>] [--legendworld <dir>] [--discord <dir>]` (joins the sources of each component into one text file for reading; writes only into `--out`, by default the existing `garbadge` folder next to the repository; skips a component whose sources are missing; the exports are not committed) |
| Feature verification | [verify.ts](verify.ts) | `node developers/tools/verify.js <feature> --dry` / `--changed --dry` (`npm run verify:plan`; plan candidates and uncovered files; choose 1–3 per patch) / `--changed --run [--jobs N] [--budget S]` (run the ranked plan: changed tests, tests naming a changed file, feature tests, architecture checks; `*.md`-only changes run nothing; writes `developers/tests/out/verify-last.json`) / `--changed --integration` (explicit broad gate) / `--list` |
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

The classic builder?s `--write --verify` mode combines its mandatory strict application/probe
checks with the loader, toolchain, own-declaration and any-flow/Window contracts from standalone
typecheck, instead of checking the same app/probe projects twice. `--changed <ref>` can seed
unchanged output in a cold worktree from the existing checked hash ledger. The later independent
generated-output guard still verifies the actual files. Settings declarations can be generated
before classic compilation via `gen-settings-types.js --from-source`; the normal check still
verifies the declarations against published JavaScript.

Generated compare-only commands run with two workers by default (or one on a single-CPU host).
Use `node developers/tests/generated.js --base HEAD --jobs 1` for serial diagnostics. Identical
commands run once; commands for the same generator are serial to avoid cache contention. No
generated-output checks are disabled. Synthetic TypeScript checker fixtures run when checker,
configuration or toolchain inputs change, and on `generated.js --all`. Classic output comparison
also covers the source index and TS maps, so the guard does not run that comparison twice.
The core bundler caches verified pre-revision bundle bytes by ordered source content and toolchain
in `developers/.cache/core-bundles/`. Every run still plans cuts and compares or writes the complete
final bundle and map set. `build-core-bundle.js --check --all` and `generated.js --all` bypass that
cache. Missing or corrupt entries are rebuilt. The core bundler leaves byte-identical files untouched, retaining the shared
build revision and map validation. Full release checks and Git hooks remain independent.
Node-only changes use the Node builder?s strict checks rather than also starting unrelated browser
compiler projects. The secret scanner reads just the initial binary-detection prefix of binary assets;
all text and filename checks remain in force.
The classic builder records a local output-equality proof after a successful non-seeded build or
comparison. A subsequent normal `--check` can reuse it only when the exact input/output snapshot,
compiler bytes and toolchain identity still match; a changed output, source, tool or corrupt/missing
proof triggers the regular comparison. A cold `--changed` build that seeded any committed outputs
does not create this proof; the first independent compare must validate them. The proof does not
replace strict typechecking, staged-pair checks, ledger checks or the other generators. Full
`--check --all` and `generated.js --all` bypass the proof. Repository index comparisons reuse only local independently
extracted metadata by source content, generator and compiler identity; every run still reads the
actual source bytes and rebuilds the complete expected index. LF-only valid UTF-8 files reuse their raw
SHA-256 as the normalized SHA-256; CRLF files retain normalization. Every source still undergoes
path validation, UTF-8 validation and full publication snapshot checks. `--check-repository-knowledge --all`
and full generation verification independently extract all metadata. Routine `--write --changed`
`--verify` runs the real compiler, type and declaration checks but repeats synthetic checker
injections only on tooling/configuration/declaration changes. Standalone `typecheck.js` and full
verification retain those fixtures. The generated guard also retains the live knowledge registry
and line-ending checks on every change but executes its temporary-repository merge/rebase fixture
only on relevant tooling or attribute changes. Independent repository-index comparison can overlap
classic comparison because their caches are separate.
Any-flow analysis classifies receiver types once per compiler program and only inspects property
names for types with a relevant any index. The analysis still visits every property/element access
and reports the same counts and forbidden dynamic accesses in full mode. Routine verification
checks every possible dynamic Window access using the identical predicate; informational any-flow
counts are reserved for full verification. A syntax proof across the complete compiler program
also eliminates redundant dynamic-access type resolution when every Window index declaration is
explicitly numeric. Non-numeric or unusual index declarations retain the semantic scan. Strict compiler diagnostics, declaration checks, typed
renderer probes and Window/globalThis index checks remain mandatory.
For independent compiler projects, routine Window/index verification can reuse a local successful
check in `developers/.cache/window-index/`. Its evidence records compiler filesystem reads, file
and directory existence, directory listings and resolution paths, including missing dependencies.
Every observed value and the compiler/checker identity must match. The application and probe
programs are still checked directly, and comprehensive verification bypasses this cache.
A changed dependency, newly resolved import or invalid cache triggers a fresh program.
Routine probe-project declaration and Window/index checks also reuse independently observed
successful results under the same rules. Full runs rebuild the probe program and rerun its fixtures.
Application declaration diagnostics and renderer contracts remain mandatory.
Routine verified classic builds overlap candidate generation and strict project checks in one
compiler lane on hosts with at least four logical CPUs and 6 GiB free memory. The contract worker
starts after generation, so no more than two heavy workloads compete. All four browser projects
use TypeScript's native incremental cache in `developers/.cache/browser-projects/`, with distinct
files for the app, probes and each loader, outside potentially shared dependency directories.
A cold build repopulates these caches. The same audited compiler invocations run and publication
waits for all diagnostics and contracts. Full checks retain independent verification.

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
Divergent merges, rebases, dirty or uncertain checkouts, missing/stale ledger entries and
manual node developers/tools/hooks.js post-merge use the existing rebuild and generated
verification. Pre-commit, pre-push and release checks are unchanged.
Generated outputs carry `merge=ours` in `.gitattributes` (`generated.js` checks that exactly they do); the driver is
set by `hooks.js install`. After a merge or rebase the post-merge/post-rewrite hooks select affected writers from the generated
registry using both the pre-merge tree difference and merge-base changes. Uncertain inventory falls back
to the full rebuild; the generated-output guard still checks the result. After a cherry-pick use
hooks.js prepare --base <previous-commit> as appropriate. Review and commit any regenerated outputs.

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
