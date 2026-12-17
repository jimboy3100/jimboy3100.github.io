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

- **LM-R01: Critical-path independence and bounded execution (owner decision 2026-12-08).**
  No gameplay-critical operation may wait for an independent subsystem unless that subsystem supplies
  a strictly necessary prerequisite. Shared execution must have bounded processing costs, explicit
  ownership and predictable failure recovery. Treat unnecessary cross-subsystem dependencies and
  unbounded critical-path work as architectural defects. See [#136](https://github.com/jimboy3100/jimboy3100.github.io/issues/136)
  and its complete discussion for the latency and dependency-isolation implementation handoff.
  Apply this invariant to every new or changed path, not only performance work:
  - **Dependency and failure isolation:** input, aim, split/eject, spawn, world application and rendering
    must not wait for unrelated skins, audio, shop, analytics, team relay or passive Full Map work.
    A relay failure must not change authoritative game life. P1-P6 and Full Map sources retain independent
    connection, session, slot, life, readiness and recovery ownership; never reset healthy sources because
    an unrelated source fails. Keep genuine shared account, protocol and authentication constraints.
  - **Execution isolation:** separate sockets and promises do not imply CPU parallelism. Prioritize
    eligible foreground gameplay over queued optional/passive work, preserving fairness, packet rates
    and ordering. Use bounded cooperative work, measured hot-path optimizations and existing owners;
    do not add competing schedulers, indiscriminate async conversions or Workers without evidence.
    A cooperative time budget is not preemption: measure individual expensive callbacks as well as slices.
  - **Bounded waiting and queues:** prefer verified readiness events with generation-checked, idempotent
    continuations; retain necessary timeouts and protocol waits. Each request must settle, fail, cancel
    or be explicitly superseded. Bound pending work by applicable age/count/bytes; discard obsolete work
    only when semantics permit. Recompute the latest eligible periodic aim instead of accumulating stale
    samples. No catch-up bursts after a stall. Never drop, merge or reorder incremental encrypted world
    packets and then continue an invalid stream; preserve validated world transactions and existing
    whole-source recovery. Do not bypass CAPTCHA, handshake, cipher or account authorization.
  - **Review gate:** identify what the changed operation waits for, why each prerequisite is necessary,
    which other operations wait for it, what happens if it is slow or never completes, whether it can
    monopolize the main thread or accumulate obsolete work, and whether its failure can affect another
    player or subsystem. Trace the actual call paths, including synchronous hooks and shared globals.
    For relevant dependency changes, add focused deterministic checks to existing tests (slow/failed
    dependency, cancellation, stale generation, concurrent players, and recovery as applicable).
    Follow the existing Verification and measurement rules below: A/B only for speed changes on
    per-frame/per-packet hot paths, once per batch; use existing profiler metrics and P95/P99/max
    latency, frame time, queue age and sample counts where relevant, not average FPS alone. No new
    full-suite or browser-test requirement per change. Preserve gameplay, all supported compatibility,
    Full Map, Multibox, Rotate Map, Director, Practice, Replay and the Pixi fallback chain.
  External server ticks, network propagation and browser/OS scheduling are not under LM's control;
  do not promise zero lag spikes or claim unmeasured gains. This rule does not authorize unrelated
  feature work, unsupported action-rate changes or removal of necessary safety gates.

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
- **Measure only speed changes on a hot path** (owner decision 2026-12-07). An A/B run is needed only
  for a change made to gain speed in a per-frame or per-packet path, and it runs once per batch, not per
  commit. Everything else ships on [Verification](#verification). See
  [developers/bench/README.md](developers/bench/README.md#when-to-measure-owner-decision-2026-12-07).
- **Minimal active context and complete issue-discussion ingestion (#68).** Read relevant open issues and canonical source only, but ALWAYS retrieve every issue's full body AND all paginated comments in chronological order (`gh issue view N --json number,title,body,comments,state,updatedAt` and `gh api --paginate repos/<owner>/<repo>/issues/N/comments --jq '.[]'`) with no head/tail truncation or body-only snapshots. Reconcile later comments against source/commits and record the last reviewed comment ID/timestamp plus each unique requirement's disposition (`implemented`, `outstanding`, `superseded`, `duplicate`, `deferred/owner decision`) with commit/test evidence; delegate complete relevant sections to workers rather than duplicating huge threads. Before closing any issue, re-fetch its full comment thread and verify no new in-scope requirements landed during implementation (do not treat GitHub `CLOSED` as proof; reopen only for reproduced/unimplemented defects). Mark implemented work Done with commit/source and existing test evidence; archive finished handoffs. Reuse existing results and one writer per shared owner. No Senpa/Garix-specific work; preserve shared compatibility.
- **Work in a separate checkout**: a git worktree under `C:\Github_repos\lm-folders-to-be-merged\<branch>`
  (or any other separate clone), never in a checkout another session edits.
- **Quick, focused tests only**: the TypeScript steps of [Verification](#verification) (build, `--check`,
  `node --check` on the output, type check) and at most 1–3 relevant existing
  Node tests (fewer when sufficient; no runtime tests for documentation-only edits). Do not repeat
  passed tests on the same relevant source. See [Verification](#verification). No full suites (`run.js`, `run.js --node`), no `smoke.js`,
  `glbatch.js` or other headless Chrome runs per change. A new test must take seconds; prefer adding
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
  - the `lm-loader bootstrap` and `lm-required-failure` regions of the public loaders and the
    `lm-script-policy` region: edit only their canonical copies (`engine/core/loader/feature-loaders.ts`,
    `modules/boot/inline/boot-screen.ts`), then `node developers/loader/build.js --core` copies them into the
    other `.ts` loaders (`--core --check` and `developers/tests/loader-contract.js` keep the copies equal).
- **New user-visible text**: English only, added with `developers/i18n/add.js` and used through
  `lmT(...)` / `data-i18n` (see [developers/i18n/README.md](developers/i18n/README.md)); the other
  languages fall back to English. `node developers/i18n/scan.js --strict` stays at 0.
- **Never hide player UI** to fix an overlap or a tap problem: disable taps (`pointer-events`) or move it.
- **Delta is read-only.** The LegendWorld (Expanding Land) protocol changes only backward compatibly:
  Delta and Agar2 clients use it too. Relay packets of Legend Mod and Delta keep their own formats.
- **Authorship**: commits, comments and documents name no coding assistant or tool and carry no
  co-author lines; the configured git author stays. The opt-in local hooks check this and the `Version <OgVer>`
  title of a version change (`node developers/tools/hooks.js install`, [developers/tools/README.md](developers/tools/README.md)).
- **Strict types & deterministic classic TS build (#82 Phase 1).** GitHub Pages still serves committed `.js` classic scripts with no on-site build step or bundler. TypeScript is the single source: the classic page scripts registered in `developers/typescript.sources.json` (and the inline page regions that `developers/tools/build-typescript.ts` lists) are built locally from their `.ts` to the committed sibling `.js` (or HTML region) by `node developers/tools/build-typescript.js --write` (`--check` verifies exact bytes; `--parity <ref>` checks equivalence), the developer tools, tests, bots and relay server by `node developers/tools/build-node-typescript.js --write`. Edit only the `.ts`; never hand-edit the generated `.js`. Every compiler config has `allowJs: false`: no `.js` file is type checked, so a plain `.js` file gets types only by moving it to a registered `.ts`. `node developers/tools/typecheck.js` checks the `.ts` sources strictly against `developers/tsconfig.check.json` (and `tsconfig.probes.json`) and `developers/types/`. It needs the TypeScript version pinned in `developers/package.json` (`5.7.3`: `developers/node_modules`, the main checkout's from a worktree, or global npm `typescript@5.7.3`; else `cd developers && npm ci`) and fails without it; `--contracts-only` prints SKIP. The two browser projects also load the pixi.js 8.23.0 declarations (a types-only devDependency pinned with `LMexpress/vendor/pixi-8.23.0.min.js`; `window.PIXI` is `LmPixiApi`, `developers/types/pixi-global.d.ts` and `render.d.ts`) and so set `skipLibCheck` (owner decision 2026-12-07); `typecheck.js` checks LM's own `.d.ts` files without it. Never use `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`, and allow `any` only with a commented compatibility boundary. Run `node developers/tests/generated.js` when editing types or `.ts` sources.
- **`x.js` in docs means `x.ts`.** A `.js` path named in AGENTS.md, ARCHITECTURE.md, the READMEs and test docs means its registered `.ts` source when it has one (`developers/typescript.sources.json` or a `developers/tsconfig.*.json` `files` list); edit that source and rebuild.
- **No new GitHub Actions** and no changes to the existing workflows.
- Keep the file's line endings and encoding (`node developers/tests/crlf.js <repoDir>` restores them).
  Engine helpers go inside the file's existing `window._lmMergeDescriptors(obj, {...})` call:
  `developers/tests/lib/source-paths.js` rebuilds the old monolith paths from those blocks.

## Verification

**LM-BUILD-R03: permanent development performance governance (owner decision).**
Follow [developers/DEVELOPMENT_WORKFLOW.md](developers/DEVELOPMENT_WORKFLOW.md).
Use the existing change-aware preparation and installed hooks once per unchanged input set.
Keep new tests focused; do not add global checks to routine commits, repeat passed checks,
or modify protected build/verification infrastructure or performance budgets without explicit
owner review. Benchmark shared workflow changes separately; do not benchmark every commit.
If the workflow is correct and within its approved envelope, proceed without another tuning loop.
Do not bypass a failed check or weaken correctness for speed.

For routine development use the change-aware preparation command from the repository root:

```sh
node developers/tools/hooks.js prepare --dry
node developers/tools/hooks.js prepare --test settings:schema
```

Choose one to three relevant Node tests with repeated `--test <name>[:group[,group]]` (see the table below or
`node developers/tools/verify.js --changed --base HEAD --dry`). For narrow edits, select the existing scenario groups
of settings, mbswap or reconnect instead of the full suite (use the suite's `--groups` to list them).
Choose all relevant groups when a change spans them; broad or uncertain changes need the full suite.
The default base is HEAD;
use `--base origin/master` to include committed branch changes. Stage new source files first
so repository knowledge includes them. Preparation selects affected generators, compiles from
TypeScript, builds dependent artifacts in order, and performs strict checking. The combined
classic command `build-typescript.js --write --changed <ref> --verify` also runs loader checks,
dependency and any-flow/declaration contracts; do not immediately repeat standalone typecheck
on the same sources. Node-only changes still receive their applicable compiler checks.

Review and stage all related source and generated outputs, then commit with the installed hooks:
pre-commit verifies generated parity and syntax, pre-push checks the pushed range. Do not separately
repeat the same compare-only generator checks immediately before these hooks. If the hooks are not
installed, run the generated guard and syntax checks explicitly, and install the hooks before pushing.
If an unusual generator requires manual work, follow its registry fix command. The standalone
`--write`, `--check`, `typecheck.js` and full release gate remain available for independent
verification; never bypass a failed check.

Verification latency is an engineering constraint. Aim for single-digit seconds for trivial edits
and 5?15 seconds for ordinary warm development feedback where feasible. Select focused checks,
measure actual wall time, and avoid repeated compilation or unrelated tests. Remove obsolete tests
or merge duplicate fixtures only when their original coverage is obsolete or demonstrably retained;
never remove meaningful regression or security coverage merely to make a run faster. Full release
checks remain independent. Report remaining bottlenecks rather than treating 30?60 seconds as a final target.

| Area | Tests |
| --- | --- |
| Multibox, Full Map, spectators | [multibox README](LMexpress/engine/core/multibox/README.md#verification) |
| Connection, protocol, world update | [world README](LMexpress/engine/core/world/README.md#verification) |
| Rendering (PixiJS: WebGL2, WebGPU, canvas backend; Canvas2D painters) | [render README](LMexpress/engine/core/render/README.md#verification) |
| Settings, themes, profiles | [settings README](LMexpress/engine/core/settings/README.md#verification) |
| Skins, application | [app README](LMexpress/engine/core/app/README.md#verification) |
| Feature loading, loaders, public URLs | [loader README](LMexpress/engine/core/loader/README.md#verification) |
| Shop | `shopentry.js` |
| Chat, login | `chatunnamed.js`, `fblogin.js` |
| Replay, Practice (`LMexpress/modules/replaystudio.js`, `practice.js`) | `replaystudio.js`, `practice.js` |
| Translations | `node developers/i18n/scan.js --strict` |
| Deleting or moving files | `repo-integrity.js` and the audit in [developers/REPOSITORY.md](developers/REPOSITORY.md#public-url-and-deletion-safety-gate) |
| Third-party files (`LMexpress/vendor/`, `lib/jquery-*`, CDN scripts of the game pages) | `repo-integrity.js` (`lib/README.md`); CDN scripts of any page (`developers/audit/vendor.json`): `thirdparty.js`; the Content Security Policy of the pages: `csp.js` |
| Version strings of a release (`window.OgVer`, `VERSION.txt`, the extension version); no first-party URL carries a `?v=` query (owner rule 2026-12-16) | `release-identity.js` |
| Credentials, `.env` and key files | `secrets.js` |

Other areas (hotkeys, HUD, phones, feature modules) have no node test: build, type check and, for a release,
the page probes of `smoke.js`.

Chrome tests (`glbatch.js`, `smoke.js`, `run.js`) are for releases, not for each change. The release order is the
checklist of [developers/RELEASE.md](developers/RELEASE.md): `node developers/tools/release.js --gate` runs its
steps in order and stops at the first failure, `--bump <version>` writes the new `OgVer` (no `?v=` anywhere) before the
`Version <version>` commit, `--changelog` regenerates the changelog after it (each with `--dry`; nothing is
committed or pushed); the extension and bots archives are built by the scripts of `developers/tools/packaging/`.

Optional local git hooks: `node developers/tools/hooks.js install` (`uninstall`, `status`) points this
repository's `core.hooksPath` at `developers/hooks/`. `commit-msg` rejects attribution trailers and an `OgVer`
change whose title is not `Version <OgVer>`; `pre-commit` runs `node --check` on the staged scripts, compares the
staged classic TypeScript outputs with what `build-typescript.js` emits and runs `generated.js --base HEAD`.
`pre-push` runs the local gate against the remote sha (`generated.js`, `settings.js`, `secrets.js`, `typecheck.js`,
deletion-guard and the public URL and loader contracts, release-identity, then `verify.js --changed --run --budget 30`,
where only failures missing from `known-failures.json` fail); push `HEAD`, `hooks.js pre-push --dry` lists the steps,
and `LM_PREPUSH_SKIP=<reason>` skips it with a log entry.

## Architecture checks

Run the ones your change touches (all are node scripts, a few seconds each):

| Check | What it enforces |
| --- | --- |
| `node developers/tests/settings.js` | S9: each setting of `LM_SETTINGS_SCHEMA` names its owner and every file that uses it |
| `node developers/tools/typecheck.js` | strict type check of the `.ts` sources in `developers/tsconfig.check.json` and `developers/tsconfig.probes.json` with `developers/types/lm-globals.d.ts`, and of the `developers/loader/` sources in `developers/tsconfig.loader-userscript.json` and `tsconfig.loader-extension.json` with their own `loader/env.d.ts` (strict, `noImplicitOverride`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, `allowUnreachableCode: false` and `allowUnusedLabels: false`, as in all nine compiler configs); fails (exit 1) when the pinned TypeScript is not found, `--contracts-only` prints SKIP instead; it also prints the any-flow totals (accesses through Window's or LmConnection / LmCell / LmProtoMessage's any index and on an any receiver) |
| `node developers/tests/secrets.js` | no credential is committed: no tracked file holds a Discord webhook URL with its token, a Google API key, an AWS access key ID, a GitHub token, a PEM private key, a `client_secret` value or a literal `MONITOR_KEY`; no `.env`, key or database file is tracked and `.gitignore` keeps them out; the known test fakes are listed with a reason in `developers/tests/fixtures/secrets-allowlist.json` (an entry that matches nothing is reported); a found value is never printed in full |
| `node developers/tests/thirdparty.js` | every external `<script src>` of the tracked pages carries `integrity` and `crossorigin`, names a fixed release and has the hash `developers/audit/vendor.json` records, or has a reasoned exception in `developers/tests/fixtures/thirdparty-scripts.json` |
| `node developers/tests/csp.js` | the pages it lists carry a Content Security Policy that allows exactly their scripts; no page gets more inline event handlers or `javascript:` URLs than `developers/tests/fixtures/csp-baseline.json` (`--update` only lowers it) |
| `node developers/tests/generated.js` | generated files equal what their generator writes (every entry of `developers/tests/fixtures/generated.json`: TypeScript outputs, inline HTML regions, `ExampleScripts/` mirrors, settings types, language packs, skin registry, loader bootstrap, website indexes) |

Planning: `node developers/tools/verify.js --changed --dry` lists candidates, including architecture;
choose only the relevant existing tests, not the whole list. One command runs the plan:
`node developers/tools/verify.js --changed --run [--jobs N] [--budget S]` ranks it (the changed tests, then the
tests naming a changed file, then the feature tests, then repo-integrity and the architecture checks), starts no
test after the budget (the rest are printed as SKIPPED), reports a failure listed in
`developers/tests/fixtures/known-failures.json` as KNOWN and any other as FAIL, and records the run in
`developers/tests/out/verify-last.json`; a change of `*.md` files selects no runtime test of the code they describe (only the feature
of a document a feature lists by its path). `--changed --integration`
explicitly runs that broad plan once at the integration/release gate. `verify.js <feature> --dry` plans one area;
`--list` shows the feature map. Never report a plan as a passing test run.
