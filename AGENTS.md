# Working on Legend Mod

Instructions for coding agents and contributors. Short on purpose: follow the links for detail.

## What this repository is

The Legend Mod website and game (an agar.io client mod), served as it is by GitHub Pages at
https://www.legendmod.ml (also jimboy3100.github.io). There is no build step on the site:

- every file is loaded by its public URL as a classic `<script>` (no ES modules, no bundler);
- `play.html` is the game page; the userscript, the browser extension, the mobile app, Expanding Land
  and older installed copies load the same files by URL;
- every public URL must keep serving a working classic script. Moving, renaming or deleting a file
  is a dependency migration: follow [developers/REPOSITORY.md](developers/REPOSITORY.md) (deletion rules
  and the public URL safety gate).

## Where to start reading

1. [ARCHITECTURE.md](ARCHITECTURE.md): layers, load order, who owns which state.
2. The README of the area you change:
   [multibox](LMexpress/engine/core/multibox/README.md),
   [world (connection, protocol, world update)](LMexpress/engine/core/world/README.md),
   [render](LMexpress/engine/core/render/README.md),
   [settings](LMexpress/engine/core/settings/README.md),
   [app and skins](LMexpress/engine/core/app/README.md),
   [feature loading](LMexpress/engine/core/loader/README.md).
3. Folder map and lifecycle: [developers/LIFECYCLE.md](developers/LIFECYCLE.md); module convention
   (`LMexpress/modules/`): [developers/REPOSITORY.md](developers/REPOSITORY.md#extracted-modules-lmexpressmodules).
4. Tests: [developers/tests/README.md](developers/tests/README.md). Tools: [developers/tools/README.md](developers/tools/README.md).
   Script hooks: [developers/LMEvents.md](developers/LMEvents.md). Protocols: `LMexpress/protocols/`.

## Working rules

- **Repository-wide engineering modernisation (owner decision 2026-12-03).** Follow [developers/ENGINEERING-MODERNISATION.md](developers/ENGINEERING-MODERNISATION.md) for all eligible first-party sources: 100% applicable engineering compliance, reviewed inventory and evidence-backed exclusions. Start with the existing owners and checks; preserve classic public scripts and all gameplay/compatibility contracts. Do not claim completion from a file count or add duplicate tools.

- **No second implementation.** Before adding or changing a feature, find what already exists for it:
  settings and translations, public and internal functions, event handlers, renderers, resource
  managers, UI controls, tests and compatibility shims. If an equivalent exists, extend or fix that one;
  never add a parallel system or another local forwarding wrapper (translation, escaping (one owner:
  `LM.utils.escapeHtml`, `modules/utils/html-escape.js`), shop helpers, script loaders (feature and
  on-demand scripts: `window._lmLoader.load`), ghost identity, skin resolution, ring or shader setup). Merge shared
  behaviour, not independent state: P1-P6, Full Map sources, Practice and Replay, protocol families
  and public userscript URLs stay separate. PixiJS is the only game renderer (WebGL2 default; WebGPU
  opt-in and measured; CanvasRenderer for devices without WebGL2). Its backends stay separate. Do not
  add another WebGL or Canvas2D game renderer. The Canvas2D painters and auxiliary canvases are Pixi
  inputs and stay. Keep the Pixi fallback chain working down to the CanvasRenderer; removing a
  backend needs owner approval.
  One place per purpose: every input binding lives in the Hotkeys window only.
- **No new features** unless the owner asked for them.
- **Minimal active context and complete issue-discussion ingestion (#68).** Read relevant open issues and canonical source only, but ALWAYS retrieve every issue's full body AND all paginated comments in chronological order (`gh issue view N --json number,title,body,comments,state,updatedAt` and `gh api --paginate repos/<owner>/<repo>/issues/N/comments --jq '.[]'`) with no head/tail truncation or body-only snapshots. Reconcile later comments against source/commits and record the last reviewed comment ID/timestamp plus each unique requirement's disposition (`implemented`, `outstanding`, `superseded`, `duplicate`, `deferred/owner decision`) with commit/test evidence; delegate complete relevant sections to workers rather than duplicating huge threads. Before closing any issue, re-fetch its full comment thread and verify no new in-scope requirements landed during implementation (do not treat GitHub `CLOSED` as proof; reopen only for reproduced/unimplemented defects). Mark implemented work Done with commit/source and existing test evidence; archive finished handoffs. Reuse existing results and one writer per shared owner. No Senpa/Garix-specific work; preserve shared compatibility.
- **Work in a separate checkout**: a git worktree under `C:\Github_repos\lm-folders-to-be-merged\<branch>`
  (or any other separate clone), never in a checkout another session edits.
- **Quick, focused tests only**: the TypeScript steps of [Verification](#verification) (build, `--check`,
  `node --check` on the output, type check) and at most 1–3 relevant existing
  Node tests (fewer when sufficient; no runtime tests for documentation-only edits, only the docs check
  `node developers/tests/docs.js`). Do not repeat
  passed tests on the same relevant source. See [Verification](#verification). No full suites (`run.js`, `run.js --node`), no `smoke.js`,
  `bench.js` or other headless Chrome runs per change. A new test must take seconds; prefer adding
  checks to an existing one.
- **Never edit generated files**; edit the source and run its generator.
  [`developers/tests/fixtures/generated.json`](developers/tests/fixtures/generated.json) lists every
  generator with its outputs, inputs and `--check` command (`node developers/tests/generated.js` compares
  them; a file whose first lines say it is generated belongs to an entry there), among them:
  - the `.js` output of every `.ts` source: classic page scripts by `developers/tools/build-typescript.js`
    (`developers/typescript.sources.json`), tools, tests, bots and the relay server by
    `developers/tools/build-node-typescript.js`;
  - the generated inline `<script>` regions of HTML pages (`play.html`, `index.html`,
    `LMexpress/LMexpress.html` and others, between start/end markers, each starting `// GENERATED by
    developers/tools/build-typescript.js from <source>.ts`) and the `ExampleScripts/` compatibility mirrors of `LMexpress/addons/`: by
    `build-typescript.js`;
  - settings types `developers/types/settings.generated.d.ts`: by `developers/tools/gen-settings-types.js`;
  - language packs, skin registry and the `lmx-shared` bootstrap of the userscript and extension;
  - not a generator: the `lm-loader bootstrap` block is copied identically into every public loader
    (`developers/tests/loader-contract.js` keeps the copies equal): change all of them together.
- **New user-visible text**: English only, added with `developers/i18n/add.js` and used through
  `lmT(...)` / `data-i18n` (see [developers/i18n/README.md](developers/i18n/README.md)); the other
  languages fall back to English. `node developers/i18n/scan.js --strict` stays at 0.
- **Never hide player UI** to fix an overlap or a tap problem: disable taps (`pointer-events`) or move it.
- **Delta is read-only.** The LegendWorld (Expanding Land) protocol changes only backward compatibly:
  Delta and Agar2 clients use it too. Relay packets of Legend Mod and Delta keep their own formats.
- **Authorship**: commits, comments and documents name no coding assistant or tool and carry no
  co-author lines; the configured git author stays. The opt-in local hooks check this and the `Version <OgVer>`
  title of a version change (`node developers/tools/hooks.js install`, [developers/tools/README.md](developers/tools/README.md)).
- **Strict types & deterministic classic TS build (#82 Phase 1).** GitHub Pages still serves committed `.js` classic scripts with no on-site build step or bundler. TypeScript is the single source: the classic page scripts registered in `developers/typescript.sources.json` (and the inline page regions that `developers/tools/build-typescript.ts` lists) are built locally from their `.ts` to the committed sibling `.js` (or HTML region) by `node developers/tools/build-typescript.js --write` (`--check` verifies exact bytes; `--parity <ref>` checks equivalence), the developer tools, tests, bots and relay server by `node developers/tools/build-node-typescript.js --write`. Edit only the `.ts`; never hand-edit the generated `.js`. Every compiler config has `allowJs: false`: no `.js` file is type checked, so a plain `.js` file gets types only by moving it to a registered `.ts`. `node developers/tools/typecheck.js` checks the `.ts` sources strictly against `developers/tsconfig.check.json` (and `tsconfig.probes.json`) and `developers/types/`. It needs the TypeScript version pinned in `developers/package.json` (`5.4.5`: `developers/node_modules`, the main checkout's from a worktree, or global npm `typescript@5.4.5`; else `cd developers && npm ci`) and fails without it; `--contracts-only` prints SKIP. Never use `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`, and allow `any` only with a commented compatibility boundary. Run `node developers/tests/unsafetypes.js` and `developers/tests/generated.js` when editing types or `.ts` sources.
- **`x.js` in docs means `x.ts`.** A `.js` path named in AGENTS.md, ARCHITECTURE.md, the READMEs and test docs means its registered `.ts` source when it has one (`developers/typescript.sources.json` or a `developers/tsconfig.*.json` `files` list); edit that source and rebuild.
- **No new GitHub Actions** and no changes to the existing workflows.
- Keep the file's line endings and encoding (`node developers/tests/crlf.js <repoDir>` restores them).
  Engine helpers go inside the file's existing `window._lmMergeDescriptors(obj, {...})` call:
  `developers/tests/lib/source-paths.js` rebuilds the old monolith paths from those blocks.

## Verification

Every change to a `.ts` source:

1. edit the `.ts` (never its generated `.js`);
2. `node developers/tools/build-typescript.js --write` (developer tools, tests, bots, relay server:
   `node developers/tools/build-node-typescript.js --write`);
3. the same tool with `--check` (clean) and `node --check` on each regenerated `.js`;
4. `node developers/tools/typecheck.js`;
5. 1–3 node tests of the area (each runs in seconds, `node developers/tests/<name>.js`):

| Area | Tests |
| --- | --- |
| Multibox, Full Map, spectators | [multibox README](LMexpress/engine/core/multibox/README.md#verification) |
| Connection, protocol, world update | [world README](LMexpress/engine/core/world/README.md#verification) |
| Rendering (PixiJS: WebGL2, WebGPU, canvas backend; Canvas2D painters) | [render README](LMexpress/engine/core/render/README.md#verification) |
| Settings, themes, profiles | [settings README](LMexpress/engine/core/settings/README.md#verification) |
| Skins, application | [app README](LMexpress/engine/core/app/README.md#verification) |
| Feature loading, loaders, public URLs | [loader README](LMexpress/engine/core/loader/README.md#verification) |
| Leaderboard, director | `director.js`, `lbbots.js`, `serverlist.js` |
| Hotkeys, input, gamepad | `hotkeysautosave.js`, `hotkeysrestore.js`, `zoomlevels.js`, `deadhotkeys.js`, `gamepad.js`, `splitmacros.js`, `scantrick.js` |
| Feature modules (`LMexpress/modules/*.js`) | the test of the same name: `replaystudio.js`, `practice.js`, `hudeditor.js`, `notifications.js`, `plugins.js`, `winstack.js`, `discovery.js`, `analytics.js`, `deathrecap.js`, `smalltools.js`, `themeworkshop.js`, `agartool.js`; `leagues/`: `leagues.js`; `economy/`: `economypanel.js` |
| HUD | `hudhelpers.js`, `hudscale.js`, `hudhide.js`, `massformat.js`, `menufit.js` |
| Phones (`LMmobile/`) | `phonejoystick.js`, `phoneextras.js`, `mobileeditor.js`, `minimaprows.js`, `mobilestatsping.js`, `shortcutrows.js`, `clickfollow.js`; emulated mouse events (`window.lmIsEmulatedMouse`): `scantrick.js` |
| Translations | `i18n.js` and `node developers/i18n/scan.js --strict` |
| Deleting or moving files | `repo-integrity.js` and the audit in [developers/REPOSITORY.md](developers/REPOSITORY.md#public-url-and-deletion-safety-gate) |
| Third-party files (`LMexpress/vendor/`, `lib/jquery-*`, CDN scripts of the game pages) | `vendor.js` (`developers/audit/vendor.json`, `lib/README.md`); CDN scripts of any page: `thirdparty.js` |
| Version strings of a release (`window.OgVer`, the `?v=` of `play.html`, content-hash vendor refs, `VERSION.txt`, the extension version) | `release-identity.js` |
| Internal hooks (`window._lmHooks` of `core/boot/lib-guard.js`, typed by `LmHookMap` in `developers/types/modules.d.ts`) and the state setters that send them (`lmSetFreeSpectate`) | `lmhooks.js`, `statehooks.js` |
| Credentials, `.env` and key files | `secrets.js` |

Chrome tests (`glbatch.js`, `skinbanks.js`, `skinqueue.js`, `agarloader.js`, `menuhudtaps.js`,
`dlphones.js`, `bench.js`, `smoke.js`, `run.js`) are for releases, not for each change. The release order is the
checklist of [developers/RELEASE.md](developers/RELEASE.md): `node developers/tools/release.js --gate` runs its
steps in order and stops at the first failure, `--bump <version>` writes the new `OgVer` and its `?v=` before the
`Version <version>` commit, `--changelog` regenerates the changelog after it (each with `--dry`; nothing is
committed or pushed); the extension and bots archives are built by the scripts of `developers/tools/packaging/`.

Optional local git hooks: `node developers/tools/hooks.js install` (`uninstall`, `status`) points this
repository's `core.hooksPath` at `developers/hooks/`. `commit-msg` rejects attribution trailers and an `OgVer`
change whose title is not `Version <OgVer>`; `pre-commit` runs `node --check` on the staged scripts, compares the
staged classic TypeScript outputs with what `build-typescript.js` emits, runs `unsafetypes.js` when a `.ts` is
staged and `generated.js --base HEAD`. `pre-push` runs the local gate against the remote sha (`generated.js`, the
architecture set, deletion-guard and the public URL and loader contracts, release-identity, then
`verify.js --changed --run --budget 120`, where only failures missing from `known-failures.json` fail); push `HEAD`,
`hooks.js pre-push --dry` lists the steps, and `LM_PREPUSH_SKIP=<reason>` skips it with a log entry.

## Architecture checks

Run the ones your change touches (all are node scripts, a few seconds each):

| Check | What it enforces |
| --- | --- |
| `node developers/tests/duplication.js` | no new duplicate function name across game files and no new clone: a function body of 8+ lines with the same shape after names and literals are normalised, in LMexpress/, LMmobile/, lib/, skins/, nicks/, the loader sources and (a separate section) developers/tests; generated mirrors left out (baseline `developers/tests/fixtures/duplication-baseline.json`; `--update` only lowers it) |
| `node developers/tests/loadorder.js` | no file needs a global at load time that no earlier script is sure to define; no new or grown load-time cycle (baseline `developers/tests/fixtures/loadorder-cycles.json`; `--update` only lowers it) |
| `node developers/tests/coupling.js` | no new call-time dependency between units (`core/<dir>`, `engine/*`, `modules/<dir>`: window.X / LM.X uses of a name one other unit defines) and no larger strongly connected group of units (baseline `developers/tests/fixtures/coupling-baseline.json`; `--update` only lowers it); prints the engine -> modules and modules -> modules edges with file:line |
| `node developers/tests/settings.js` | S9: each setting of `LM_SETTINGS_SCHEMA` names its owner and every file that uses it |
| `node developers/tests/helperowners.js` | modules take the translation, escaping and shop helpers from their one owner module; no new local escaper, `<script>` injector (outside the loader, `boot/inline/*` and `developers/tests/fixtures/script-injectors.json`), clipboard write outside `modules/utils/clipboard.ts` or local `toast()` that does not call `LM.ui.toast` (baselines only go down) |
| `node developers/tools/typecheck.js` | strict type check of the `.ts` sources in `developers/tsconfig.check.json` and `developers/tsconfig.probes.json` with `developers/types/lm-globals.d.ts` (strict, `noImplicitOverride`, `exactOptionalPropertyTypes`, `noUnusedLocals` and `noUnusedParameters`, as in all six compiler configs); fails (exit 1) when the pinned TypeScript is not found, `--contracts-only` prints SKIP instead; its any-flow ratchet fails when a file gets more accesses through Window's or LmConnection / LmCell / LmProtoMessage's any index or on an any receiver than `developers/tests/fixtures/anyflow-baseline.json` (`--update` only lowers it) |
| `node developers/tests/unsafetypes.js` | no `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck`, and no file of `developers/tsconfig.check.json` or `developers/types/*.d.ts` with more `any` in its types than its baseline (`developers/tests/fixtures/unsafetypes-baseline.json`), and no native source with more type assertions (`as`, `as unknown as`, `<T>`, non-null `!`) per kind than `developers/tests/fixtures/assertions-baseline.json` (`--update` only lowers both) |
| `node developers/tests/anchorratchet.js` | no test under `developers/tests` gets more code cuts between two text anchors of a source (a local cut or between helper, `src.slice` of `src.indexOf`) than `developers/tests/fixtures/anchor-baseline.json` (`--update` only lowers it): new tests find code by the name of what it declares (`symbols()` of `developers/tests/lib/source-ast.ts`); `--reformat` runs the baseline's AST tests on reformatted copies of their sources |
| `node developers/tests/htmlsinks.js` | the check of the `security` feature: no file gets more HTML sink sites (`innerHTML` / `outerHTML`, `insertAdjacentHTML`, `document.write`, jQuery `.html` / `.append` / `.prepend` / `.after` / `.before`, `toastr.*`) whose argument concatenates an unescaped expression than `developers/tests/fixtures/htmlsinks-baseline.json` (escape with `LM.utils.escapeHtml`; `--update` only lowers it, `--list` prints the sites) |
| `node developers/tests/messaging.js` | the second check of the `security` feature: every window `message` listener checks `event.origin` or `event.source`, `postMessage(x, '*')` only for `'resize'`, `new Function` / `eval` / string timers only at the sites of `developers/tests/fixtures/dynamic-code-allowlist.json`, and no file gets more `window.open` calls without `noopener` than `developers/tests/fixtures/window-open-baseline.json` (`--update` only lowers both, `--list` prints the sites) |
| `node developers/tests/secrets.js` | no credential is committed: no tracked file holds a Discord webhook URL with its token, a Google API key, an AWS access key ID, a GitHub token, a PEM private key, a `client_secret` value or a literal `MONITOR_KEY`; no `.env`, key or database file is tracked and `.gitignore` keeps them out; the known test fakes are listed with a reason in `developers/tests/fixtures/secrets-allowlist.json` (an entry that matches nothing is reported); a found value is never printed in full |
| `node developers/tests/globals.js` | no new `window.*` global without an entry and a reason in `developers/tests/fixtures/globals-allowlist.json` and a declaration in `developers/types/*.d.ts` (a `Window` member or `declare`) whose comment names the file that creates it (or its top-level declaration in that file's type-checked `.ts`); the number of globals created in more than one file, and of the files that create them, only goes down (`fixtures/globals-writers-baseline.json`); a write-only `window.*` global (assigned in one file, named nowhere else) needs a class in `fixtures/globals-unused.json` (`remove` or `public: <reason>`; `--unused` lists them) |
| `node developers/tests/boundaries.js` | no new dependency in a forbidden direction (`developers/tests/fixtures/boundaries.json`: DOM in parsers and the domain core, engine/core calling or reading feature code, feature folders calling each other, state fields written outside their owner (the game mode only through `lmSetGameMode`, `isLegendWorld` only through `lmSetLegendWorld`, both in `core/world/world-state.js`), cross-area private members (`._name`; the renderer and the rest of the engine read no private member of each other: `render-engine-privates`, `engine-render-privates`), multibox calling render internals, raw WebGL calls outside `core/render/render-pixi-gl.js` (`raw-gl`), ...); a built-in self-test proves each rule still catches a sample |
| `node developers/tests/publicapi.js` | no removal of a `window` API, member or LMEvents event that addons, userscripts, the mobile app, the extension or the loaders use; a test hook goes only with the tests that use it; a global outside code or a test starts to use is public, a test hook or internal wiring (`INTERNAL` of `publicapi.ts`, with its owner file and reason) |
| `node developers/tests/userscriptapi.js` | the public userscripts of `ExampleScripts/` (`libLM.user.js`, `LmAddonForDelta.user.js`, `LMtoAgartool.user.js` and the `LMtoAgartool.js` it loads) run in a vm against a stub page whose Legend Mod globals are the public names of `developers/tests/fixtures/public-api.json`: every Legend Mod name they read is listed there, and taking one away is reported (`--api FILE` checks a copy) |
| `node developers/tests/lifecycle.js` | no file gets more unpaired resource acquisitions (discarded or never cleared `setInterval`, document/body subtree observer without disconnect, socket without close, object URL without revoke, worker without terminate, window/document listener added in a function without remove, `once` or guard flag) than `developers/tests/fixtures/lifecycle-baseline.json` (`--update` only lowers it); a `setInterval` or self re-arming `setTimeout` under 1 s needs an owner and a reason in `developers/tests/timers.json` (`--list` prints the sites) |
| `node developers/tests/domevents.js` | every custom event Legend Mod dispatches on `document`, `window` or jQuery is registered in `developers/tests/fixtures/dom-events.json` with its target, owner file and listeners (or who listens outside, or why it is still sent), nothing registered is gone, no event name is built at run time outside a registered helper, and the event types of `developers/types/dom-events.d.ts` equal the registry (`--update` rewrites the listeners) |
| `node developers/tools/architecture-inventory.js` | every owner `` `file`: `symbol` `` of the State ownership table of `ARCHITECTURE.md` names a file that defines those symbols (`--write` regenerates `developers/ARCHITECTURE-INVENTORY.md` and the generated regions of `developers/ARCHITECTURE-REPORT.md`, byte for byte the same on every run; `--check` fails while they differ from the code, the architecture-docs generator of `generated.js`); size ratchet: no TypeScript source (monitor excluded) of `developers/tests/fixtures/size-baseline.json` grows, and no new file over 1,000 lines or function over 200 own lines (`--update` only lowers it, `--self-test` proves the ratchet) |
| `node developers/tests/docs.js` | the tracked Markdown files (quarantine, temp, monitor and handoffs folders left out): relative links and their `#anchors` resolve, code-span repository paths and `node developers/...` commands name tracked files (a `.js` accepts its `.ts` source), every canonical test is named in a document unless `developers/tests/fixtures/docs-baseline.json` lists it (`--update` only lowers it), and AGENTS.md, ARCHITECTURE.md and the tools and tests READMEs agree with the compiler configs (every one has `checkJs: false`; their count is `CONFIGS` of `developers/tests/lib/unsafe-inventory.ts`), and this table names every check of the `architecture` and `security` features of `developers/tests/fixtures/features.json`; a self-test proves each rule. `verify.js --changed` plans it for any changed `*.md` (the `docs` feature) |
| `node developers/tests/test-entrypoints.test.cjs` | the node test identity of `run.js --node` and `verify.js` (`developers/tests/lib/test-entrypoints.ts`: the registered `.cjs` tests next to the `.js` ones, retired aliases); every canonical test is in a feature of `developers/tests/fixtures/features.json` or in its `releaseOnly`, every page probe in exactly one feature; and, in a temporary repository, the `verify.js --changed` selection and ranking, `--run --jobs --budget` and the probes `--chrome` adds |
| `node developers/tests/known-failures.js` | the known-failure list `developers/tests/fixtures/known-failures.json` (`developers/tests/lib/known-failures.ts`: test, reason, owner, expiry, optional FAIL lines) is well formed and names real tests; `run.js --node` and `verify.js` report a listed failure as KNOWN and fail on an unlisted one, a listed test that passes (stale), an expired entry or a FAIL line outside the listed ones |
| `node developers/tests/test-budgets.js` | the per-test time limits `developers/tests/fixtures/test-budgets.json` (`developers/tests/lib/test-budgets.ts`: quickSeconds 10 s, slow entries with their measurement, jobsFactor) are well formed and name real tests; `run.js --node` and `verify.js` fail a passing test over its limit as OVER BUDGET, pass it within a generous limit or with `--test-budgets off`, and stop on an entry naming no test |
| `node developers/tests/change-inventory.js`, `node developers/tests/index-evidence.js` | the changed-file inventory of `developers/audit/inventory.ts` that `verify.js --changed` and `generated.js` use: committed, staged, unstaged and untracked changes are each listed (also a change a later stage reverses, deletions, both names of a rename, no merge base), and a path Git hides (assume-unchanged, skip-worktree) or an unmerged index fails the audit instead of passing as clean; each case runs in a temporary repository |
| `node developers/tests/generated.js` | generated files equal what their generator writes (every entry of `developers/tests/fixtures/generated.json`: TypeScript outputs, inline HTML regions, `ExampleScripts/` mirrors, settings types, language packs, skin registry, loader bootstrap, website indexes) |

Planning: `node developers/tools/verify.js --changed --dry` lists candidates, including architecture;
choose only the relevant existing tests, not the whole list. One command runs the plan:
`node developers/tools/verify.js --changed --run [--jobs N] [--budget S]` ranks it (the changed tests, then the
tests naming a changed file, then the feature tests, then repo-integrity and the architecture checks), starts no
test after the budget (the rest are printed as SKIPPED), reports a failure listed in
`developers/tests/fixtures/known-failures.json` as KNOWN and any other as FAIL, and records the run in
`developers/tests/out/verify-last.json`; a change of `*.md` files selects no runtime test of the code they describe, only the docs check (and the feature
of a document a feature lists by its path). `--changed --integration`
explicitly runs that broad plan once at the integration/release gate. `verify.js <feature> --dry` plans one area;
`--list` shows the feature map. Never report a plan as a passing test run.
