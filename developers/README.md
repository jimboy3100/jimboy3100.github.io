# Legend Mod developers

The starting point for working on Legend Mod: what to install, what to read first, how to build and
check a change, and where every developer document is. The public developer page
[https://jimboy3100.github.io/developers/](https://jimboy3100.github.io/developers/) is
[index.html](index.html) in this folder.

###### [Legend mod GitHub Library](https://github.com/jimboy3100/jimboy3100.github.io)

The site has no build step: GitHub Pages serves the committed files as they are, every game file is a
classic `<script>` loaded by its public URL, and TypeScript is the single source of the committed `.js`.
The commands below run from the repository root unless they start with `cd developers`.

## Prerequisites

- **Node 22 or newer** (`engines.node` of [package.json](package.json); the tests use the global `fetch`
  and `WebSocket`). Google Chrome or Chromium only for the release-only headless Chrome tests.
- **`cd developers && npm ci`** once: it installs the pinned TypeScript (5.7.3) and `@types/node` that the
  builds and the type check need; they fail without them.
- **A worktree per task**: work in a separate checkout, never in one another session edits, for example
  `git worktree add --detach <folder> origin/master`. A linked worktree needs no `npm ci` of its own: the
  tools resolve the main checkout's `developers/node_modules` (run `npm ci` there again after a pin changes).
- **`core.autocrlf`**: either setting works. [.gitattributes](../.gitattributes) pins the generated
  TypeScript outputs and the other generated files to LF, so builds and `--check` give the same bytes on
  every platform. With `core.autocrlf=true` (usual on Windows), read diffs with `git diff --ignore-cr-at-eol`,
  never commit a change that only moves line endings, and restore them with
  `node developers/tests/crlf.js <repoDir>`.
- `node developers/tools/doctor.js` (`cd developers && npm run doctor`) reports all of this (Node against
  `engines.node`, TypeScript and `@types/node`, Chrome, `core.autocrlf`, a shallow clone) and changes nothing.

## Quick start: the ten-minute path

1. Read [AGENTS.md](../AGENTS.md): the working rules, the per-change verification and the architecture
   checks.
2. Read [ARCHITECTURE.md](../ARCHITECTURE.md): layers, load order and the owner of each piece of state.
3. Read the README of the area you change: [multibox](../LMexpress/engine/core/multibox/README.md),
   [world](../LMexpress/engine/core/world/README.md), [render](../LMexpress/engine/core/render/README.md),
   [settings](../LMexpress/engine/core/settings/README.md), [app and skins](../LMexpress/engine/core/app/README.md),
   [feature loading](../LMexpress/engine/core/loader/README.md), [phones](../LMmobile/README.md),
   [lib](../lib/README.md), [translations](i18n/README.md), [server](../server/README.md). The engine
   READMEs name their owner files, invariants and the tests that verify them.
4. Edit the `.ts` source, never its generated `.js` (a `.js` named in the docs means its `.ts` when it
   has one).
5. Build: `node developers/tools/build-typescript.js --write` for the classic page scripts of
   [typescript.sources.json](typescript.sources.json) and the inline page regions;
   `node developers/tools/build-node-typescript.js --write` for the tools, tests, bots and relay server.
6. Check the build: the same command with `--check`, `node --check` on each regenerated `.js`, then
   `node developers/tools/typecheck.js`.
7. Plan the tests: `node developers/tools/verify.js --changed --dry` lists the features your change
   touches, their quick tests and the architecture checks. Run 1-3 of them
   (`node developers/tests/<name>.js`), or the ranked plan with `node developers/tools/verify.js --changed --run`.
8. Install the opt-in git hooks once: `node developers/tools/hooks.js install`. pre-commit runs
   `node --check` on the staged scripts, the TypeScript output check and
   `generated.js --base HEAD`; commit-msg refuses attribution trailers and checks the `Version <OgVer>`
   title of a version change; pre-push runs the local gate (about 3-5 min; `hooks.js pre-push --dry`
   lists its steps). install also sets up the merge driver of the generated outputs; see
   [Fast builds and merges](#fast-builds-and-merges).

A documentation-only change needs no runtime tests.

## Fast builds and merges

Both builds are incremental: `--write` (and `--check`) recompile only the sources whose text changed since the
last build and reuse the rest from the local, git-ignored `developers/.cache/`, keyed by the source sha256, the compiler,
the tool and every `.d.ts` and tsconfig (a change to one of those rebuilds everything). The output is byte for byte that
of a full build (`node developers/tests/incremental-build.js` proves it). `--all` forces a full build; `--write --changed <ref>`
(e.g. `HEAD`, useful in a fresh worktree with no cache) also keeps the committed outputs of sources unchanged since `<ref>`
when the hash ledger still matches them. The type check of `build-typescript.js --write` stays a full program check.

The generated outputs (every `.js` of the two builds, the compatibility mirrors, `tests/fixtures/generated-hashes.json`)
carry `merge=ours` in [.gitattributes](../.gitattributes). With the driver that
`node developers/tools/hooks.js install` defines (local `merge.ours.driver = true`), a merge, rebase or cherry-pick
never stops on conflict markers in them: it keeps our side, and you rebuild from the merged `.ts`. The installed
post-merge and post-rewrite (rebase) hooks run that build (`--write --changed ORIG_HEAD`) and `generated.js`, which names any
other stale output; they only warn. Commit the rewritten outputs. After a cherry-pick, or without the hooks, run both `--write` commands yourself.
A merge that skipped the rebuild still fails `generated.js` (stale or hand-edited output), so it is caught before push.

## Command cheat sheet

| Task | Command |
| --- | --- |
| Check the toolchain | `node developers/tools/doctor.js` |
| Build classic page scripts and inline regions | `node developers/tools/build-typescript.js --write` (`--check` compares; incremental, `--all` full, `--changed <ref>`) |
| Build tools, tests, bots, relay server | `node developers/tools/build-node-typescript.js --write` (`--check` compares; incremental, `--all` full, `--changed <ref>`) |
| Strict type check | `node developers/tools/typecheck.js` |
| Generated files equal their generator | `node developers/tests/generated.js` |
| Plan the tests of a change | `node developers/tools/verify.js --changed --dry` |
| Run that plan, ranked | `node developers/tools/verify.js --changed --run` |
| One feature's tests; the feature map | `node developers/tools/verify.js multibox`; `node developers/tools/verify.js --list` |
| Architecture checks | `npm --prefix developers run check:arch` (`node developers/tools/verify.js architecture`) |
| Deleting or moving files | `node developers/tests/repo-integrity.js` |
| Git hooks | `node developers/tools/hooks.js install` / `status` / `uninstall` |
| New user-visible text | `node developers/i18n/add.js`, then `node developers/i18n/scan.js --strict` |
| Line endings back to HEAD's | `node developers/tests/crlf.js <repoDir>` |
| Feature loader | `node developers/loader/build.js` (`--check` compares) |
| Loader bootstrap / lm-required-failure (edit only `engine/core/loader/feature-loaders.ts`) | `node developers/loader/build.js --core`, then `build-typescript.js --write` (`--core --check` compares) |
| Release gate (releases only) | `node developers/tools/release.js --gate` |

The npm scripts of [package.json](package.json) run the same tools (`npm --prefix developers run <name>`):
`doctor`, `typecheck`, `build:ts`, `check:ts-output`, `build:node-ts`, `check:node-ts-output`, `generated`,
`verify:plan`, `check:arch`, `build:loader`, `check:loader`, `package:extension`,
`package:bots`, `knowledge-mcp`.

## Developer documents

| Document | What it covers |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | working rules, verification, architecture checks |
| [ARCHITECTURE.md](../ARCHITECTURE.md) | layers, load order, state ownership |
| [tests/README.md](tests/README.md) | the tests and how to run them |
| [tools/README.md](tools/README.md) | build, check, packaging and release tools |
| [LIFECYCLE.md](LIFECYCLE.md) | folder map and the lifecycle of each folder |
| [REPOSITORY.md](REPOSITORY.md) | repository structure, rules for deleting or moving files, public URL safety gate, module convention |
| [ENGINEERING-MODERNISATION.md](ENGINEERING-MODERNISATION.md) | the engineering modernisation programme |
| [ARCHITECTURE-REPORT.md](ARCHITECTURE-REPORT.md) | the #80 architecture report (a record, not kept current) |
| [LMEvents.md](LMEvents.md) | the public script hooks (LMEvents) |
| [RELEASE.md](RELEASE.md) | the ordered release checklist |
| [EXTENSION-RELEASE.md](EXTENSION-RELEASE.md) | browser extension release and verification |
| [i18n/README.md](i18n/README.md), [i18n/glossary.md](i18n/glossary.md) | translations and the per-language glossary |
| [website/README.md](website/README.md) | the public website icons |
| [handoffs/README.md](handoffs/README.md) | public development handoffs |
