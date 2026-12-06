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
- **`cd developers && npm ci`** once: it installs the pinned TypeScript (5.4.5) and `@types/node` that the
  builds and the type check need; they fail without them.
- **A worktree per task**: work in a separate checkout, never in one another session edits, for example
  `git worktree add --detach <folder> origin/master`. A linked worktree needs no `npm ci` of its own: the
  tools resolve the main checkout's `developers/node_modules`.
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
   `node --check` on the staged scripts, the TypeScript output check, `unsafetypes.js` and
   `generated.js --base HEAD`; commit-msg refuses attribution trailers and checks the `Version <OgVer>`
   title of a version change; pre-push runs the local gate (about 3-5 min; `hooks.js pre-push --dry`
   lists its steps).

A documentation-only change needs no runtime tests: `npm --prefix developers run check:docs` checks this hub.

## Command cheat sheet

| Task | Command |
| --- | --- |
| Check the toolchain | `node developers/tools/doctor.js` |
| Build classic page scripts and inline regions | `node developers/tools/build-typescript.js --write` (`--check` compares) |
| Build tools, tests, bots, relay server | `node developers/tools/build-node-typescript.js --write` (`--check` compares) |
| Strict type check | `node developers/tools/typecheck.js` |
| Generated files equal their generator | `node developers/tests/generated.js` |
| Plan the tests of a change | `node developers/tools/verify.js --changed --dry` |
| Run that plan, ranked | `node developers/tools/verify.js --changed --run` |
| One feature's tests; the feature map | `node developers/tools/verify.js multibox`; `node developers/tools/verify.js --list` |
| Architecture checks | `npm --prefix developers run check:arch` (`node developers/tools/verify.js architecture`) |
| The documents: links, paths, commands, this hub, the tools README, the folder map | `npm --prefix developers run check:docs` (`node developers/tests/docs.js`) |
| No unsafe types | `node developers/tests/unsafetypes.js` |
| Deleting or moving files | `node developers/tests/repo-integrity.js` |
| Ownership table and size ratchet | `node developers/tools/architecture-inventory.js` |
| Git hooks | `node developers/tools/hooks.js install` / `status` / `uninstall` |
| New user-visible text | `node developers/i18n/add.js`, then `node developers/i18n/scan.js --strict` |
| Line endings back to HEAD's | `node developers/tests/crlf.js <repoDir>` |
| Feature loader | `node developers/loader/build.js` (`--check` compares) |
| Loader bootstrap / lm-required-failure (edit only `engine/core/loader/feature-loaders.ts`) | `node developers/loader/build.js --core`, then `build-typescript.js --write` (`--core --check` compares) |
| Release gate (releases only) | `node developers/tools/release.js --gate` |

The npm scripts of [package.json](package.json) run the same tools (`npm --prefix developers run <name>`):
`doctor`, `typecheck`, `build:ts`, `check:ts-output`, `build:node-ts`, `check:node-ts-output`, `generated`,
`verify:plan`, `check:arch`, `check:docs`, `build:loader`, `check:loader`, `package:extension`,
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
| [ARCHITECTURE-INVENTORY.md](ARCHITECTURE-INVENTORY.md) | the ownership inventory, generated by `node developers/tools/architecture-inventory.js --write` |
| [ARCHITECTURE-REPORT.md](ARCHITECTURE-REPORT.md) | the architecture report (its generated regions by the same tool) |
| [LMEvents.md](LMEvents.md) | the public script hooks (LMEvents) |
| [RELEASE.md](RELEASE.md) | the ordered release checklist |
| [EXTENSION-RELEASE.md](EXTENSION-RELEASE.md) | browser extension release and verification |
| [i18n/README.md](i18n/README.md), [i18n/glossary.md](i18n/glossary.md) | translations and the per-language glossary |
| [website/README.md](website/README.md) | the public website icons |
| [handoffs/README.md](handoffs/README.md) | public development handoffs |
