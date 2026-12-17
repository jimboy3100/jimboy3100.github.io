# Legend Mod tests

A small core set. On 2026-12-06 the owner asked to delete every unnecessary test: the feature and
historical-fix tests, the ratchets and meta checks, the benchmarks and the feature page probes went (the git
history has them). What is left: the build and generated-file gates, the public URL and loader contracts,
repository integrity, the release identity, the security scans (credentials, third-party scripts, Content
Security Policy), focused node tests of the connection, packet parsing, multibox, settings, shop, chat, login,
Replay and Practice cores, the tests of the release and hook tooling, and in headless Chrome the boot smoke
with four page probes and the renderer goldens. Before adding a test, extend an existing one of the same area,
and keep it fast (no new headless Chrome test for a detail a Node test can check).

## Run locally

Needs Node 22 or newer (global `fetch` and `WebSocket`); the release runs also need Google Chrome or Chromium.

For a change, Node only (seconds each; the rules are in [AGENTS.md](../../AGENTS.md#verification)):

```
node developers/tools/verify.js --changed --dry     # plan: the features and quick tests a change touches (runs nothing)
node developers/tools/verify.js <feature>           # the quick node tests of one feature (--list: the features)
node developers/tests/run.js --node --tests settings,reconnect --node-only # focused
node developers/tests/<test>.js                     # one test (the Test index below lists them)
```

Release only (headless Chrome, and the whole node suite with its Chrome tests; never for each change):

```
node developers/tests/run.js            # browser runs, desktop and mobile side by side
node developers/tests/run.js --full     # the same probes (no probe is slow any more)
node developers/tests/run.js --node     # full node suite, Chrome tests included, integration/release only
```

At a release, `node developers/tools/release.js --gate` runs these with the other release steps in the order of
[../RELEASE.md](../RELEASE.md).

Options: `--secs N` (wait before probing, default 14, or env `SMOKE_SECS`),
`--only desktop` / `--only mobile`, `--keep` (keep the Chrome profile in the output folder; without it the
profile is removed after every run, also a failed or killed one),
`--probes a,b` (only these probes from `probes/`, or env `SMOKE_PROBES`), `--limit N` (seconds the probes
may take per run, or env `SMOKE_LIMIT`; default 15 per probe, at least 240). Each probe line shows its time;
when the limit is hit the probes that finished are still reported and the one that was running is named.
`--jobs N` (or env `SMOKE_JOBS`) runs up to N headless Chromes at once (default 2: desktop and mobile side
by side; 1 is the sequential run); 4 also splits each mode's probes into two pages (probes sharing a name
prefix stay together and in order). The `SLOW` list in run.js is empty, so the default set and `--full` (or
`SMOKE_FULL=1`) are the same; `--quick` is still accepted and is the default.
`--node` runs every node test (below) with `--jobs` at once (default 4), each at most 300 s, and prints
each one's time.

Known failures: `fixtures/known-failures.json` lists the node tests that fail for a reason outside the change
at hand (`test` id, `reason`, `owner`, `expiry` YYYY-MM-DD, optional `lines`: patterns every `FAIL ...` line of
the test's output must match). `run.js --node` and `tools/verify.js` report such a failure as `KNOWN` and do not
fail on it; any other failure is a `FAIL`. A listed test that passes fails the run as a stale known failure
(remove its entry), and so does a listed test run after its expiry, one with a `FAIL` line outside its `lines`
(or none of them) and a malformed entry or one naming no test (`lib/known-failures.ts`). `--known-failures FILE`
reads another list. Never list a failure your own change causes.
Time limits: `fixtures/test-budgets.json` (`lib/test-budgets.ts`) gives every node test `quickSeconds` (10 s);
a test that cannot meet that has a `slow` entry with its own `seconds` and the measurement behind it (`why`).
With `--jobs` above 1 each limit is multiplied by `jobsFactor`. `run.js --node` and `tools/verify.js` report a
test that passes (or is `KNOWN`) but takes longer as `OVER BUDGET <test> (<s> s > <limit> s)` and fail the
run (exit 1); a `FAIL` stays a `FAIL`, and a limit never skips a test (that is `verify.js --budget S`).
`run.js --node` starts the slow tests first. `--test-budgets FILE` reads other limits, `--test-budgets off`
none. The numbers only go down: split a test that gets slower.
Chrome is found automatically; set `CHROME_PATH` to use a specific binary.
Output goes to `developers/tests/out/` (ignored by git). `--prune DAYS` first removes the run folders there
and the temporary Chrome profiles of the tests that start their own Chrome (`%TEMP%lm-glbatch-*` and the like)
not changed for DAYS days (0.25 = 6 hours; or alone: `node developers/tests/lib/testchrome.js prune DAYS`).
A folder changed in the last hour or used by a running test is never removed (also with `--prune 0`), and Chromes
left in an old folder by killed runs are ended first.

No Chrome test reaches a live server: every harness that starts a Chrome (smoke.js and run.js, glbatch and the
benchmark driver `lib/bench-client.js`) takes `lib/offline.js`. Its flags send every
request and WebSocket to a dead proxy and resolve no host name, except localhost / 127.0.0.1 and the CDNs and fonts
of play.html (cdnjs, jsdelivr, Google Fonts); its page script opens a non-local WebSocket (the game server
wss://ffa.legendmod.ml:8080, lm-ws, the chat.delt.io relay, agar.io) as a dead local one, so the page sees an
unreachable server. The www.legendmod.ml files still come from the checkout (the harnesses answer them), and the
bench scenes' stand-in sockets are unchanged. Each run prints one `offline guard (...)` line: the sockets it refused,
the requests it blocked and `non-local sockets opened (page and workers): N` (from CDP `Network.webSocketCreated`
of the page and of its workers and frames, which the guard attaches with `Target.setAutoAttach`; the page's are 0, a
worker's socket is counted and fails at the dead proxy). `LM_TEST_ONLINE=1` turns the guard
off for a deliberate live check only.

## What it checks

1. `node --check` on the main scripts (`LMexpress/engine/`, `LMexpress/`, `LMmobile/`).
2. A desktop and a mobile (touch emulation) run of `play.html`. Every request for
   `www.legendmod.ml` / `jimboy3100.github.io` is served from this checkout; everything
   else but the CDNs and fonts (agar.io, the game servers, the relay) is unreachable: the offline guard above.
3. The probes in `probes/` run in the page: the boot screen (`boot-screen`), the settings menu
   (`settings-menu`), the hotkeys window (`hotkeys`) and the Practice arena (`zzz-practice`). The opt-in
   `expanding-land-local` probe runs only through its runner (below).

The run fails on a syntax error, an uncaught page exception, a `console.error`, or a probe failure.
Network/console log errors are printed as warnings only, because the run is offline (the servers' requests fail).

## Node tests

Use `node developers/tools/verify.js --changed --dry` to plan; `--changed` alone also plans without running anything;
`--changed --run [--jobs N] [--budget S]` runs the ranked plan and records it in `out/verify-last.json`.
Reserve `--changed --integration` for one broad integration check. `run.js --node --dry` lists the actual deduplicated Node selection.

Every canonical `developers/tests/*.js` except the tools (`run`, `smoke`, `crlf`) and legacy aliases, and every
`developers/tests/*.cjs` the `native-typescript-tests` generator owns (the `*.test.cts` suites, e.g.
`public-theme.test`), runs in Node (`node developers/tests/<name>.js` or `.cjs`, or all of them with
`run.js --node`). `run.js --node` and `tools/verify.js` share one test identity (`lib/test-entrypoints.ts`):
a test is named without its extension, a registered output that is missing, an unregistered `.cjs` or a `.js`
and `.cjs` of one name fail the run. A new test (`<name>.ts`, `<name>.test.cts`, or a `lib/` or `fixtures/` helper)
needs no list edit: `node developers/tools/build-node-typescript.js --write` finds it by glob, compiles it and records it in
`tsconfig.tests.json` and `fixtures/generated.json` (`doctor.test.cjs` checks this). A test's `.js` / `.cjs` is generated: edit its `.ts` / `.cts`, run `--write`, then
`--check` and `node --check` on the output. For a patch, choose 1–3 relevant existing checks; when you changed
texts, run `node developers/i18n/scan.js --strict` (new or changed texts are written in English only; see
developers/i18n/README.md). The tests:

- `repo-integrity.js`: no reference to a file that is not on the site. It reads every text file
  (HTML attributes, CSS `url()` / `@import`, extension and web app manifests, userscript metadata, and
  `www.legendmod.ml` / `legendmod.ml` / `jimboy3100.github.io` addresses anywhere, also JSON-escaped ones)
  and checks each complete reference the way GitHub Pages serves it (exact letter case, folder
  `index.html`, extensionless `.html`). Dynamic paths (`'banners/' + name + '.png'`) and comments are not
  failures. It also checks the Legend Mod addresses used by the repositories next to this one
  (`expandingland`, `legendworld-help`, `LegendWorld`, `deltav4`, read only) when they are there, so deleting a
  file another site loads fails here, that `developers/audit/manifest.json` is well formed, and that the
  ownership ledger `developers/audit/ownership.json` has one record for every file under its scope (with a
  self-test that adds and removes paths in memory). Known old
  broken references are listed with the reason in `developers/audit/exceptions.json` (`missingAllowed`;
  `defect: true` = still to fix). `--list` prints every reference to a missing file as JSON, `--comments`
  the ones in comments, `--no-cross` skips the other repositories. It also fails on a tracked file that a
  committed `.gitignore` ignores (`lib/tracked-ignored.js`, with a temporary-repository self-test; the
  allowed ones are listed with the reason in its `ALLOWED`).
- `public-url-contract.js` and `loader-contract.js`: the public URLs keep serving their classic scripts (the old
  `LMexpress/LMexpress.html` redirects to play.html), and play.html keeps its mandatory script order (also the
  `lm-loader bootstrap` block, identical in every public loader).
- `release-identity.js`: the version strings of one release agree and no first-party URL carries a `?v=` query
  (owner rule 2026-12-16). `window.OgVer` of `LMexpress/engine/core/stats/history-badges.ts` is not lower than the
  latest "Version 3.xxx" commit (skipped in a shallow clone); `VERSION.txt` equals `pageVersion` of
  `developers/loader/userscript.ts` and `extension-content.ts`; the extension manifest version equals
  `knowledge/extension.json`; no tracked page or stylesheet has a www.legendmod.ml / jimboy3100.github.io URL or a
  relative src / href / srcset / url() with `?v=`, and no tracked TypeScript source has such a string or appends
  `'?v='` at runtime (third-party URLs such as a YouTube `watch?v=` keep theirs), unless
  `fixtures/release-identity-allowlist.json` lists the file with a reason (it only reports a `?v=`; a stale entry
  fails, so the list only shrinks). A self-test on in-memory pages and sources first proves that each of these fails.
- `generated.js`: generated files equal their generator's output (`fixtures/generated.json`; `--all` also runs
  the ones whose inputs did not change; a missing output, two owners of one output or a generated-marked file no
  generator lists fails, `lib/generated-plan.ts`; every run also rehashes the hash ledger
  `fixtures/generated-hashes.json`, written by both TypeScript builders' `--write`: a classic, mirror, region or Node
  output or source that no longer hashes as recorded, even one unchanged since `origin/master`, fails as
  hand-edited or stale and runs its builder's full `--check`; unchanged files are only stat-ed, through a
  cache in `developers/node_modules/.cache/lm-generated/`; the website generators `public-versions`, `public-icons`,
  `hotkey-knowledge`, `setting-knowledge` and `changelog-releases` list the pages they rewrite only in part
  as `edits`, which start their check without owning the page, and `changelog-releases` has `history: "full"`
  so a shallow clone skips it). It also holds the fixture contracts of the type check and of the opt-in
  Expanding Land runners.
- `secrets.js`: no credential in a tracked text file: Discord webhook URLs with a token, `AIza` / `AKIA` keys,
  `ghp_` (and `gho_`, `ghu_`, `ghs_`, `ghr_`) / `github_pat_` tokens, PEM private key headers, `client_secret`
  values (the JSON form included), `MONITOR_KEY` assignments with a literal value; no tracked `.env`, `.pem`,
  `.key`, `.db` or `.sqlite` file, and `.gitignore` keeps them out; known test fakes are in
  `fixtures/secrets-allowlist.json` with a reason (an entry that matches nothing fails); a found value is printed
  masked; a self-test with fakes runs first.
- `thirdparty.js`: third-party scripts are pinned (SEC-03). Every external `<script src>` of the tracked pages
  outside `quarantine/` and `monitor/` (found by `developers/audit/html-execution.js`) carries `integrity` and
  `crossorigin`, names a fixed release (x.y.z) and has the integrity `developers/audit/vendor.json` `external`
  records for its URL (where vendor.json says how each hash was taken), or it has a reasoned exception for that
  page in `fixtures/thirdparty-scripts.json` (an unused exception fails). The shop skin encoder
  (`LMexpress/modules/shop/shop-uploader.ts`) loads pako and UPNG.js with the same SRI, and its PNG8 worker
  runs a library only after its SHA-384 matches (run in a vm with forged, missing and matching bytes). A
  self-test first proves that an unpinned CDN script, a missing crossorigin, an unversioned URL and a hash
  other than the recorded one fail; `--page FILE...` checks only those pages.
- `csp.js`: Content Security Policy of the static site pages (SEC-05). `Lc/auth/discord/relay.html`, `privacy.html`,
  `terms.html`, `faq.html`, `features.html`, `changelog.html`, `compare.html` and `404.html` (`PAGES` of `csp.ts`; play.html
  and the pages written over agar.io have none) each carry one `<meta http-equiv="Content-Security-Policy">` before any
  script with `object-src 'none'`, `base-uri 'none'` and a `script-src` that allows exactly the scripts
  `developers/audit/html-execution.js` finds: `'self'` for a relative src, the origin of an absolute one, the sha256 of
  each inline script (taken of the LF text; after editing one, put the hash the failure prints into the page), and
  for `lib/lm-i18n.js` the language pack hosts (`HOSTS` of `developers/i18n/runtime.ts`); a source no script needs
  fails. Each has one `<meta name="referrer">` (relay.html `no-referrer`: its address carries the Discord code) and no
  inline handler or `javascript:` URL (listeners instead). Every other tracked page outside `quarantine/` and
  `monitor/` has at most the handler and `javascript:` URL sites of `fixtures/csp-baseline.json` (a page not listed has
  none; `--update` only lowers it). A self-test proves that a missing, late, weak or too wide policy, an edited inline
  script, a handler, a `javascript:` URL and a wrong referrer policy fail.
- `reconnect.js` (connection drops and replays), `malformed.js` (malformed world updates, below), `fblogin.js`
  (Facebook login on agar.io's own servers) and `chatunnamed.js` (chat of Expanding Land players without a nick):
  the connection and protocol core, with the real code.
- `mbswap.js` (the multibox unit you control and its `multiboxSwap` event), `settings.js` (the settings schema,
  load and save; S9: each setting of `LM_SETTINGS_SCHEMA` names its owner and every file that uses it),
  `shopentry.js` (the shop entry points and their validation), `replaystudio.js` (Replay Studio: packet times,
  bookmarks, clips, `.lm` files) and `practice.js` (the Practice arena: physics, determinism, scoring).
- The `node:test` suites (`*.test.cts`): `hooks.test` (the local git hooks, among them the commit-message
  authorship rule), `release-gate.test` and `release-bump.test` (the release tooling), `doctor.test` (the toolchain
  doctor and the test registration), `bot-update-check.test` (the bots' updater) and `public-media.test`,
  `public-server-status.test`, `public-theme.test` (scripts of the public website pages).
- `node developers/tools/verify.js <feature>` runs a feature's quick tests from
  `fixtures/features.json`; `--list` shows them, `--chrome` adds the feature's headless Chrome tests
  and its page probes (`probes`: run after the node tests in one `run.js --probes a,b`, printed as
  `Chrome probes (run.js --probes): ...`; `--changed --chrome` takes the probes of the planned features,
  `architecture`'s `boot-screen` with every plan, and a changed probe itself),
  `--dry` only prints them. Every probe of `probes/` but the opt-in `expanding-land-local` is in exactly
  one feature's `probes`, and every canonical node test is in a feature or in the `releaseOnly` list.
  `--changed` (since the merge base with `origin/master`, or `--base REF`;
  `developers/audit/inventory.js` `changedFiles` lists every path that differs at one of the committed,
  staged and unstaged boundaries plus new files, so a change a later stage reverses still counts; without a
  merge base the committed part is missing, the plan says so and `--integration` without `--dry` refuses to
  run; `changedFiles` and the working-tree `inventory` fail on paths Git hides from status and diff
  (assume-unchanged, skip-worktree) and on unmerged index stages instead of reporting them clean: verify in a
  clean, fully materialized checkout)
  picks the features whose `paths` match the changed source files. Explicit `--integration` also selects
  tsconfig ownership and broad architecture checks; the ordinary plan does not. It also lists every quick
  test (a feature's `tests`) whose source names a changed file by its basename, and a changed test itself (its
  `.ts`/`.cts` source or `.js`/`.cjs` output; a file more than 15 tests name, like
  `lib/source-paths.js`, keeps to its feature's set). Being checked by a `tsconfig` alone does not cover a
  file: changed files no feature path and no test name covers are listed. Features: one per area, plus
  `types`, `public-site` (the public page scripts of the site's `lib/`), `expanding-land-tools` (the opt-in
  Expanding Land runners), and `sourcepaths`, `i18nenv`, `vmglobal` for the shared helpers of `lib/`.
  `--changed --run` executes that plan ranked: the changed tests, then the tests naming a changed file,
  then the feature tests and deletion-related checks. Changed `*.md` files select no ordinary runtime
  tests; a deleted or renamed one still selects `repo-integrity`. Explicit integration can check listed
  documentation contracts. `*.md` under `fixtures/` count as fixtures. Generated hash and source-map
  bookkeeping, and core bundles accompanying a core source edit, do not add unrelated ordinary tests. `--jobs N` runs N tests at once
  (`lib/node-run.ts`, shared with `run.js`; default 1), `--budget S` starts no test after S seconds and
  prints the ones it skipped, each test may take 300 s, known failures and the time limits of
  `fixtures/test-budgets.json` (`--test-budgets FILE|off`: `OVER BUDGET` fails the run) are handled as in `run.js --node`.
  Every executed run writes `out/verify-last.json` (HEAD sha, base and merge base, ranked tests, results
  with times and limits, skipped tests, the tests over their limit, total time; `out/` is ignored).
- `node developers/tools/typecheck.js` (strict type check of the `.ts` sources of `tsconfig.check.json` and
  `tsconfig.probes.json`; no config type checks `.js`, see `developers/tools/README.md`) fails when the
  TypeScript pinned in `developers/package.json` is not found; `--contracts-only` prints SKIP. After the two
  projects pass, its any-flow pass (TS-06) prints three totals (accesses through Window's any index, through
  the any index of LmConnection / LmCell / LmProtoMessage, on an any receiver); `generated.js` holds its fixture
  contracts. In the same pass the typed renderer contract
  (MI-03) fails unless `window.drawRender.noSuch()` and `window.legendmod2.noSuch()` each give a "no such
  property" error (the renderer is `DrawRender`, not `any`). The Window index contract (WF-5b) fails when the
  merged `Window` interface or `globalThis` has a string index signature in the program of any
  `developers/tsconfig*.json` (all nine); each run proves it with a temporary `.d.ts` that adds one, and
  `generated.js` checks it on throw-away configs.

## Repository audit (before deleting or moving files)

```
node developers/audit/audit.js            # [--no-cross] [--top N] [--quiet] [--network DIR] [--perceptual]
node developers/audit/perceptual.js       # pictures that look the same but differ in bytes [--max N] [--no-chrome]
node developers/audit/network.js          # repository files the recorded headless runs loaded [dir]
```

Writes `developers/tests/out/audit/` (ignored by git): `summary.txt` (printed too), `classification.json` /
`.csv` (every tracked file with its class and why), `duplicates.json` (identical files by git blob),
`reachability.json` (how each file is reached from the entry points), `references.json`, `missing.json`,
`crossrepo.json`, `inventory.json`, `network.json` (runtime network recording: every repository file a
recorded smoke.js / run.js page load asked for, from the `servedPaths` of each `result.json` under
`developers/tests/out`; a file loaded at run time is used whatever the static scan found) and, with
`--perceptual`, `perceptual.json` (pictures that look alike: 9 x 8 colour cells and a difference hash of
every picture, decoded by a headless Chrome when found, else real PNGs only). Classes: ACTIVE (reached from an entry point of
`developers/audit/public-urls.json`: play.html, index.html, the sitemap pages, the userscript, the extension,
LMmobile, the apps, knowledge/), COMPATIBILITY (old addresses, files other repositories use), GENERATED and
DEVELOPMENT (rules in `exceptions.json`), HISTORICAL (archived pages in `developers/i18n/scan-config.json`,
old snapshots, and files only they use), DUPLICATE (unused copy of a used file), UNKNOWN (not reached, but
its name is written in a used file or comment, or it fits a dynamic path) and UNREACHABLE (no reference
found: still not enough alone to delete, old installations and other sites may load it by URL).
Reachability follows references from code, not whether a function is still called: a file used only by
dead code counts as ACTIVE. Every deleted or moved file gets a record in `developers/audit/manifest.json`.
`node developers/audit/duplicates.js` and `node developers/audit/references.js <file>` work on their own.

## Single runs

```
node developers/tests/smoke.js <repoDir> <outDir> [secs] [url] [mobile]
```

If `<outDir>/probe.js` exists it is evaluated in the page (an expression, usually an async IIFE
returning a string) and printed as `PROBE:`. A summary is written to `<outDir>/result.json`.
Use a fresh `outDir` for each run; it holds the Chrome profile. On every exit (also a probe timeout, an
error or a failed start) Chrome is ended with all its child processes (on Windows `taskkill /T /F`) and the
profile is removed; `SMOKE_KEEP_PROFILE=1` keeps it.

Renderer variants (smoke.js, and run.js, which passes them on): `SMOKE_URL` (the start page, e.g.
`https://www.legendmod.ml/play.html?renderer=canvas`, the PixiJS canvas backend), `SMOKE_STORAGE` (e.g.
`{"ogarioSettings":"{\"renderBackend\":\"canvas\"}"}`), `SMOKE_CHROME_FLAGS` (more Chrome flags, e.g. `--disable-webgl` or
`--disable-webgl2`: a device without WebGL / WebGL2, which lands on the PixiJS canvas backend) and `SMOKE_DPR`
(the phone run's device pixel ratio, default 2.6). `result.json` `render` says what drew the game when the
probes started and at the end (`pixi-webgl`, `pixi-webgpu`, `pixi-canvas`, or `canvas`: the Canvas2D
painters without PixiJS), the frame counts by reason and the `[LM PixiJS]` notes (`pixiFails`: the
`_lmPixiFail` ones); run.js prints it as a `renderer:` line. PixiJS is the only game renderer (#74 R):
every variant draws with a PixiJS backend.

A probe in `probes/` is one expression that resolves to `{ fail: [...], info: {...} }`;
any entry in `fail` (or a thrown error) fails the run.

`crlf.js <repoDir>` restores each modified file's original line endings (CRLF or LF) after editing.

**Scenario groups of the large suites.** `reconnect.js`, `mbswap.js` and `settings.js` run one group of their
scenarios with `--group=<name>[,<name>]` (`--groups` lists them): the shared fixtures (the top-level code outside
the scenario blocks) and that group's blocks only, a few seconds each. Without the flag every group runs, as
before (the complete suite, as `verify.js` and `run.js` run it). The groups (`lib/test-helpers.ts`
`scenarioGroups`): reconnect `connect`, `session`, `lifecycle`, `relay`, `captcha`, `spectate`, `transports`,
`effects`, `team`; mbswap `focus`, `switch`, `respawn`, `profiles`, `views`, `economy`, `observations`, `input`,
`lifecycle`, `mobile`; settings `schema`, `controls`, `sync`, `menus`, `storage`, `writer` (one shared context, so
a group keeps the earlier blocks it builds on). A new scenario goes into the group of its topic (after that
group's `groups.at(...)` line, guarded like its neighbours); each group passes alone.

## Expanding Land local integration (opt-in, manual)

Canonical current commands (the dated `expanding-land-*-2026-12-02.js` scripts of the former root `temp/` folder
that they replaced were retired on 2026-12-04 and stay in the Git history at ae53ecf83;
`developers/handoffs/expanding-land/expanding-land-integration-README-2026-12-02.md`, moved from `temp/` in
REPO-O1, keeps their commands as archived evidence). They need a separately built
LegendWorld candidate (check its revision and clean state first: the generator only checks that the anchor is
unique), a new directory for each fixture mode, and run only on 127.0.0.1. Never part of `run.js` or a default suite:

```
node developers/tests/fixtures/expanding-land-fixture.js wire-combat|browser-combat|motion /path/to/LegendWorld/src/server.c /tmp/new-fixture-dir/server-fixture.c
node developers/tests/lib/expanding-land-browser-runner.js base|dense ABSOLUTE_LM_REPO ABSOLUTE_SERVER_EXE
node developers/tests/lib/expanding-land-browser-runner.js motion ABSOLUTE_LM_REPO ABSOLUTE_MOTION_FIXTURE_EXE
node developers/tests/lib/expanding-land-browser-runner.js combat ABSOLUTE_LM_REPO ABSOLUTE_BROWSER_COMBAT_FIXTURE_EXE
node developers/tests/lib/expanding-land-wire-runner.js smoke|gameplay ABSOLUTE_SERVER_EXE
node developers/tests/lib/expanding-land-wire-runner.js combat ABSOLUTE_TEST_COMBAT_FIXTURE_EXE
```

The browser runner serves the checkout on 127.0.0.1, starts the server (`--bots 0 --ephemeral`, tier 1 or 3) in a
temporary directory and hands the page to `smoke.js` with its offline guard and the scenario set in the target checkout's
`probes/expanding-land-local.js` (inert without the runner and off 127.0.0.1; `run.js` never selects it, not even with
`--probes`); it passes only with `probe.ok === true`,
no script errors and no non-local socket. `generated.js` checks their pure helpers.
The wire runner opens raw loopback WebSockets (Node 22+) for six players and a native passive view and checks
them with its own codec (`lib/expanding-land-wire-codec.js`), independent of the game parser; smoke and gameplay keep
the optional `LW_WIRE_TIER`, combat always runs tier 1. Both runners share `lib/expanding-land-loopback.js` and
`lib/process-supervision.js`, the one owner of their direct child processes: a fixture server exit fails the run even
at code 0, during startup, while `smoke.js` (at most 300 s) or the wire checks run and before the result is accepted;
cleanup awaits the actual exit and escalates to `SIGKILL` (it does not stop descendants of a child), the browser runner
then closes its HTTP server (at most 5 s) and a cleanup failure is reported together with the run's own error.
`WIRE PASS` is printed only after the cleanup succeeded.

## Dense-scene jelly benchmark

```
node developers/tests/bench-dense.js --bench
```

Loads the real jelly physics code (Cell.updateNumPoints / movePoints, LM.prepareJellyCells,
LM.updateQuadtree, LMexpress/engine/wasm_quadtree.js) into Node, builds a seeded world of 100/500/1000/2000
bodies (viruses, overlapping clusters, coincident cells, some off screen) with 2k/10k food and
prints p50/p95 ms per frame for each phase: point preparation, index build, the collision queries
on their own, movePoints and a triangle-fan vertex fill, plus points prepared / indexed.
Options: `--frames N`, `--bodies a,b`, `--food a,b`, `--engine wasm|js|both` (the WasmQuadTree index
or the JS PointQuadTree fallback), `--src file` / `--qt file` (another ogario.v4.js / wasm_quadtree.js in one
file, e.g. an older version: [bench README](../bench/README.md#comparing-with-an-older-version-the-virtual-monolith-paths)), `--json`. Without `--bench` it runs a quick self-check.
`--equal --src file [--qt file] [--frames N]` checks a change meant to keep the physics' output: the same seeded
scenes (with zoom changes) run frame by frame through the working copy and the other version, with both
collision indexes, and every perimeter value must be the same double after every frame (default 300 frames
per scene). Math.random is one seeded generator on both sides; the jelly jitter (mulberry32 since #233
DLM-06, `window._lmJellyRnd`) seeds itself from it, so an older version that drew the jitter from
Math.random differs from the first frame.
glbatch.js takes its jelly points from it.

## Dense-world acceptance benchmark (whole client)

```
node developers/tests/lib/bench-client.js [options]   # the scenes in headless Chrome (release-only, never per change)
```

Loads `play.html` in headless Chrome (every www.legendmod.ml request from this checkout, as
smoke.js), leaves the live server like the Practice arena does and feeds seeded worlds to the real
client through a stand-in socket (private-server packets for the main connection, the unit layout
for a real multibox unit): 100/500/1000/2000 bodies (players of 1-8 pieces, viruses, coincident
pieces, some off screen; 3% grow or shrink every tick so mass texts change), 2k/10k food with
churn, 1 or 2 sockets, crowded and wide layouts. Every scene has the same settings, 1600x900 at
DPR 1, zoom 0.4, camera fixed, jelly on (the default) unless the name says `nojelly`. Per scene:
frame time p50/p95/p99 and FPS (frames unthrottled), renderFrame CPU p50/p95, CPU self time per
frame of the timed parts (the core's part timers plus jelly prepare / build /
move, food, eligibility, the multibox hide step `lmMbFrameHide`, Dying Light's frame check
`lmDlSync`, the Full Map tiles' packets `Spect#handleMessage` and the tile queue slices
`Spect._lmTQRun`, which run outside the frame), the share of frames PixiJS draws itself (`glShare`; the rest are the
Canvas2D painters through the bridge), and from a separate untimed pass the draw calls of the
PixiJS context, time inside GL upload calls (a GPU wait shows
there), label rasters, jelly points submitted / indexed, cells / food and the JS heap. It writes
`out/bench-<label>.json` (every number) and `.md` (a table), and per scene a deterministic world
frame `<scene>.png` for pixel comparisons.

Options: `--preset quick|default|full|bots|protocol`, `--scenes a,b`,
`--repo DIR` (serve another checkout, e.g. a `git worktree` of an older commit, for an A/B),
`--compare LABEL` (deltas and a pixel diff of the world frames against an earlier run),
`--warm MS` / `--measure MS`, `--repeat N`, `--profile` (top functions by CPU self time),
`--alloc-profile` (the frozen world's allocation: the packets stop after the measured run and a sampling
heap profile gives kB/s in all, per frame and per function, in each scene's `alloc`),
`--no-gc` (no `gc`: by default, after the measured run, a separate live window of `--measure` ms traces
V8's MinorGC / MajorGC through CDP between two forced collections, so each scene's
`gc {count, minor, major, ms, msPerSec, heapGrowthMBps}` has the GC time per second and the settled heap
growth in MB/s; compare both only against a baseline from the same GPU and Chrome on an idle
machine; `--gc-dump FILE` appends the raw GC trace events of each scene),
`--eval FILE` (an expression evaluated in the page after each scene), `--vsync`, `--no-capture`,
`--size WxH` / `--dpr N` (a phone in landscape: `--size 915x412 --dpr 2`), `--settings JSON` (game
settings stored before the page starts, for those read only at start: `'{"glAntialias":false}'` is
anti-aliasing off; the run's anti-aliasing is in `meta.aa`), `--high-performance-gpu` (Chrome on the
discrete GPU of a two-GPU laptop; the default is the one Windows gives Chrome, usually the iGPU),
`--disable-webgl` (Chrome without WebGL: a device that has none), `--refresh-hz N` (the display rate the
run declares, `meta.refreshHz`; without it the report says display unknown) and `--raw-intervals`
(every RAF callback interval of the measured window in the scene's `rafIntervalsMs`, and in each
repeat's; never stored in the baseline). `meta` also records PixiJS's version and renderer and the CPU
threads and memory (information, not part of the same-machine check). Every scene records the page's
`clientProfiler` state before and after it (`profiler`: HUD, network capture): a repeat with either on is
not valid (the bench's stage timing and the live profiler histograms never measure together).

On a PixiJS backend every scene also records the PixiJS fallback and bridge counters over the measured
interval (result `pixi`, #74 PX-05; information, never gated or ranked): ordered slots per present
(most in one frame, the pool, its backing pixels and `P.slotBytes`), slots whose backing covers the
whole canvas, slot `source.update` calls with their pixels and the share of presents that made one,
`#canvas` bridge uploads with their pixels and share, the 2D calls on `#canvas` (`P.inkN`, off
screen `P.inkOff`) and the stand-in context misses `P.fxMiss` with their reasons (`P.fxMissBy`, set
for the interval when no diagnostic set it). The benchmark reads them by wrapping `_lmPixiSlotsSync`
and `_lmPixiBridgeSync` while it measures; the client keeps no telemetry for them. Each run prints
one `pixi:` line per scene.

The same scenes run from the browser console of the game page: see the top of `lib/bench-scene.js`.

The dated #74 B6a measurement (the PixiJS canvas backend against direct Canvas2D, taken before #74 R) is in
the [bench README](../bench/README.md#pixijs-canvas-backend-against-direct-canvas2d-74-b6a).

## Cell renderer check (PixiJS)

```
node developers/tests/glbatch.js                   # PixiJS against Canvas2D and the PNG goldens
node developers/tests/glbatch.js --update-goldens  # the same, writing the goldens from this run first
node developers/tests/glbatch.js --fx | --labels | --dlvirus   # only those checks (a few seconds each)
node developers/tests/glbatch.js --pixi            # the #74 gate cases (see the render README)
```

Loads the real renderer (`window.drawRender` of ogario.v4.js) into one headless Chrome page and draws
seeded scenes (real jelly points from bench-dense.js, skins, transparent skins, viruses, own and
multibox cells, Unicode nicks and mass) with the working copy's PixiJS renderer: the custom WebGL
renderer is deleted (#74 R), so no check of the default mode, `--fx`, `--labels` or `--dlvirus` draws
with it (`--pixi` compares with the custom WebGL renderer of a frozen reference read from git,
`PIXI_REF`, never the working copy). References:

- Canvas2D drawing the same thing: the labels (`Cell.draw`'s nick and mass, where their ink is), the
  Dying Light virus picture, the teammate marks, chat bubble, merge timer, FB badge and effects
  (`drawImage` over the frame without them), the selected ring (`drawRing`, on the stand-in context
  over the cells, nothing through the `#canvas` bridge) and the cell contours (stroked as `Cell.draw`
  strokes them);
- the PNG goldens of the scene cases (jelly on/off, labels on/off, transparency, zoomed in, hidden own
  and teammate labels): `fixtures/glbatch/<case>.png`, a 640 x 360 tile (1180, 60) of the 1920 x 1080
  frame, the premultiplied RGBA bytes `readPixels` gives (a pixel that is not opaque looks darker in an
  image viewer). They were frozen on 576998d9d (Intel UHD, Chrome 158), where these frames equal the
  custom WebGL renderer's (every opaque pixel the same, the others within 11). A case passes with a
  max channel difference of 8 or fewer than 0.05 % of the channels over 8. Write new goldens
  (`--update-goldens`) only for a change meant to alter the pictures, on a machine where `--pixi`
  passes, and say why in the commit;
- the goldens of two whole-cell scenes on both PixiJS backends (default mode and `--pixi`), the same
  tile: `fixtures/glbatch/fullmap-hidden-<backend>.png` and `teams-<backend>.png`, `<backend>` `webgl`
  (PixiJS WebGL2, the cell scene) or `canvas` (the PixiJS canvas backend: the real `Cell.draw` of
  `lib/cell-proto.js`, on `#canvas`, shown through the bridge; its tile as
  `getImageData` gives it). Full Map: 16 connections (the main one and 15 tiles, `lib/mbplayers.js`)
  after the real hide step, each copy in its own connection's server colour, so a hidden copy drawn
  over its drawn twin shows. Teams: own, unit, teammate and opponent cells (main connection, unit, Full
  Map tile) in their team colours with "My custom colour", "Simplified cell colors" and opponent
  colours on; the same scene in FFA must draw those other colours (no golden). Each frame is first
  checked against the scene's own list of bodies (colour at five points of each, place and size) and
  is written by `--update-goldens` only when that check passes. Written with 420bc2ad9
  (TEST-GOLDENS2). Without the hidden-copy filter (`_lmCellPack`, `Cell.draw`)
  or the Teams rules of `lmOwnBodyColor` / `lmBodyColorOverride` these cases fail;
- fixed values: the virus colour in every format the Theme tab takes, the "Simplified cell colors"
  body colours, and the label atlas (every slot holds the texels of its own texture, a dense world's
  labels all get a slot, a full atlas hands a label its own texture and adopts it later);
- the skin layer uploads of a reference version (`--ref`, default c677d1ba, its WebGL renderer read
  from git): every layer of the PixiJS skin arrays holds the same texels, no upload reads a canvas.

`--dump DIR` writes the tiles and frames as PNG, `--out DIR` the differences to the goldens as JSON.
Frame times are measured by `lib/bench-client.js` (above). Skipped (exit 0) without Chrome.

## PixiJS custom-mesh comparison (benchmark prototype, not part of the game)

```
node developers/bench/pixi-mesh.js --pixi path/to/pixi.min.js    # PixiJS 7 (or PIXI_JS=...)
```

Runs the bench scenes (`lib/bench-scene.js`) in headless Chrome, freezes the world and draws the same snapshot every frame
with the game's own jelly pack and GLSL (_lmJellyPack on a WebGL2 canvas of its own, plus Canvas2D
drawFood), with a PixiJS custom mesh (one indexed body mesh, one instanced food mesh) and with the
same packer on raw WebGL2, in alternating blocks (no labels): CPU, frame interval, GPU timer queries,
a synchronous total, draw/GL calls, upload bytes,
heap growth, draw order and the pixel difference of the pictures (`--scenes`, `--rounds`, `--frames`,
`--no-images`). Writes `out/pixi-mesh-<label>.json`/`.md` and the pictures. play.html does not load
this prototype or its PixiJS 7 (the game's PixiJS 8 comes through `L.load('pixi')`).

## Frame start with several connections (Multibox / Full Map)

```
node developers/bench/mbframe.js                    # single, 2P, 6P, single+FM, 2P+FM, 6P+FM
node developers/bench/mbframe.js --skip-hidden      # most a frame saves by not moving hidden copies
node developers/bench/mbframe.js --check            # exit 1 over a budget of perf-budgets.json
node developers/bench/mbframe.js --phases           # the hide step's parts (6P, 6P+FM)
node developers/bench/mbframe.js --verdicts new.json --against old.json  # hide step verdicts identical
node developers/bench/mbframe.js --scale --runs 3   # #225 3D: 1 to 6 units, alone and +FM, interleaved rounds
```

`--scale` is the controlled comparison of 1 to 6 units (single, 2P..6P) alone and with the 15 Full Map tiles
(+FM): every round runs each scene once in another order, and each scene reports the median frame p50 / p95
of the rounds, the spread of their p50, the hidden copies (the hide step's duplicates), the cost per
connection and per added unit. Its 3P, 4P and 5P scenes run only there.

Release admission (`--strict-budget`, on an idle machine; the flag is the parent's, never passed to a child):

```
node developers/bench/netbench.js --check --strict-budget --runs 3
node developers/bench/mbframe.js --check --strict-budget --runs 3
node developers/bench/mbframe.js --food --check --strict-budget --runs 3
```

`--phases` times the parts of lmMbFrameHide (feed, cover, keys, rank, match, late, tail and the grid
builds) with markers that exist only in the bench's loaded copy of the code, never in the shipped code;
its anchor lines (`HIDE_ANCHORS` in mbframe.ts) must stay unique inside lmMbFrameHide, or it throws.

`--verdicts FILE` is the parity gate of a change to the hide step (no timing, so any machine): it hashes
what lmMbFrameHide decided after every frame of every scene (each cell's hidden, duplicate, twin, own
proxy, colour and canonical id; the proxy and removed lists), and the `--runs` children of a scene must
agree. `--against old.json` exits 1 at the first frame that differs from an earlier file, such as one
written with `--src old.js --spect old-spect.js` from the commit before the change (see the bench README).

Plain Node, the real code in one function scope: every connection sends a world
update every 40 ms, and each frame runs every cell's moveCell, sortCells and lmMbFrameHide (the start
of drawRender's frame), each timed alone (p50 / p95 ms), with the observations (all, drawn, hidden,
on the camera). Compare runs of one machine only.

`--check` (both benches) divides each timing by `calibrationMs`, the bench-scene `calibrate()` loop
measured in the same process before the scenes, and compares it with the generous limits of
`developers/bench/perf-budgets.json` (`perf-budget.ts`): mbframe the frame ms p50 / p95 per scene
and the hide step's alone (`hideP50` / `hideP95`, limited for 6P and 6P+FM) (`--food`: the food list's), netbench (`--check [--runs N]`) the message ms p50 / p95 per role and the
update round's p95 per scenario, the ms per simulated second (`msPerSec`) and the Full Map tiles' apply
step a message (`tileApplyMean`: `Spect.updateCells`, the median over the runs of `clientProfiler.net`'s
apply mean of the role tile; PERF-06b's gate: at most 0.75 of the 0.35 ms measured before it, and
145 ms/s for 6p-fm); both the GC ms per frame / round. Garbage collections are counted
with `PerformanceObserver('gc')` over the measured part of every child process. `--inject-ms N` adds
N ms of busy work to every measured frame / message: `--inject-ms 5` must make `--check` exit 1 (its
self-test). `--json FILE` writes `calibrationMs`, `gc` (`minor`, `major`, `incremental`, `weak`,
`count`, `ms`), the rows (each with its GC per run) and the check. A calibration that is not a finite
time above 0 fails in both modes.

The numbers are medians of per-run quantiles (each run's own p50 / p95, then the median over the
runs), not pooled percentiles. `--strict-budget` (with `--check` only; not with mbframe's
`--skip-hidden` or netbench's `--model`) compares the raw ratio, not the rounded one, and requires the
bench's table, every requested row once with a budget, every limited metric present, every limit a
finite number >= 0 and every metric a finite ms >= 0. It also checks every run's evidence, not run 1's
alone: mbframe `--runs` results each with a complete GC record and finite quantiles; netbench each run's
scenario, connections, rounds, message count per role, finite quantiles, GC record, no error, the
tiles' apply count and mean, and the production world validation. Without the flag the same evidence
is printed as notes and the verdict stays the permissive one. Budgets are not changed automatically:
a change needs its own documented evidence (several idle runs), never a failed admission.

## Connection-role baseline

```
node developers/bench/netbench.js [--runs N] [--scenarios single,2p,6p,single-fm,2p-fm,6p-fm] [--root DIR]
node developers/bench/netbench.js --runs 1 --scenarios 6p-fm --profile
```

Plain Node: the real spect.js socket path (shift, LZ4 block, updateCells) of every connection of
single, 2P, 6P and each with Full Map (15 tiles), on one seeded workload per connection, 25 updates a
second. Prints per role the message ms (p50/p95/p99/max), the cost of one update round of all
connections and per simulated second, and the overhead of `clientProfiler.net`; `--root` runs
another checkout for before/after numbers. updateCells runs the production world validation: the
reader of the core (`lmWalkWorldLayout`, `LM._lmWuLegacy` / `_lmWuLay` / `_lmWorldWalk`) is loaded and
checked once per process (`--check` reports it per scenario). A `--root` older than that reader runs
unchecked, as its core did, and is labelled `UNCHECKED`; it fails strict admission. `--profile` then runs one more child per scenario under
`node:inspector`'s CPU profiler (100 µs samples, `clientProfiler.net` off) and prints the top 20
functions by self time per role (main, unit, spect, tile; `other` = GC and program), each attributed
by its role's delivery frame on the sample's stack; it does not change the plain table and is
rejected with `--check`, `--loop` and `--inject-ms`.

Every `--json` and the first line name the harness revision (`netbench-h2`): never compare results
of different harness revisions (numbers taken before h2 ran unchecked and counted `--loop` busy time
past the window). `--loop` simulates the page's event loop around the real handlers: its busy ms per
simulated second counts only task time inside the measured window; the drain after the window's end
(`drainMs`) and the queue debt at its end (`queueDebt`: ready tasks plus tile queue messages) are
reported apart. Its `frameDelay` is the simulated vsync-to-task-start and `dropped` the simulated
pending-frame skip: neither is a browser presentation interval.

`netbench.js --check` proves two separate things. The acceptance children (`--child S --acceptance`,
a child-only flag, rejected with `--inject-ms`, `--model` and `--profile`; per scenario one plain and
two `--loop` children at budgets 0 and 2, 10 + 25 rounds, their loop numbers probe-only) prove
commits: a ledger around every source's `onmessage` and `updateCells` requires each planned packet to
be offered, handled and committed exactly once (no refusal, fault, loss or duplicate, no late commit
in the measured rounds, the production walker called once per verdict), with no bad update, decode
error, generation change or console error. A tile queue renewal, shed or drop in them is
overload-only: a FAIL, never retried. A negative control in a fresh environment commits the 9-byte
empty update and refuses it cut to 8 bytes (one bad update, no decode error). The timed plain runs
prove only the profiler's counts per native role on the even rounds (`clientProfiler.net` cb and
apply n, no error, main 0; a `--root` without the profiler is labelled, and fails strict admission);
they do not prove that the off-round packets committed.

`malformed.js` feeds the real handleMessage / updateCells / decompressMessage (agar.io, Expanding
Land and private servers, opcode 16 plain and compressed in 255) the 979 world updates of
developers/tests/fixtures/jim.lm (a real recording; the home page serves its copy
quarantine/extras-old/jim.lm) and written agar.io, Expanding Land and protocol 6-10 packets: the world they build
must stay the one of the parser before its checks (golden digests). Then every truncation of them,
malformed counts, flags and terminators, the decoder's size and ratio limits and a bounded fuzz:
a packet cut short changes nothing it has not read whole and never throws out of handleMessage.
Leaderboards (opcodes 49, 53) and the protocol 6-10 minimap (252) cut short keep the previous ones.
`node developers/tests/malformed.js [ogario.v4.js] [--old old-ogario.v4.js]` (`--old`: also times
the valid packets with that version)

The optional `ogario.v4.js` argument of malformed.js (and `--old`) is another
engine in one file, read like the benches' `--src` ([bench README](../bench/README.md#comparing-with-an-older-version-the-virtual-monolith-paths)).

## Test index

<!-- test-index:start -->
<!-- Generated by node developers/tools/verify.js --write-docs; do not edit by hand. -->

38 canonical tests (37 Node, 1 headless Chrome), from
`lib/test-entrypoints.ts` and `fixtures/features.json`. A test is named by its file name without the extension;
the link opens its source. "Chrome" tests run only with `verify.js --chrome` and in the release runs.

| Test | Features | Runs in | Header |
| --- | --- | --- | --- |
| [audio](audio.ts) | audio, testhelpers | Node | Legend Audio 2.0 (#144) unit & regression suite: runs real compiled app-audio.js plus |
| [autoplay](autoplay.ts) | autoplay | Node | Autoplay decisions (LMexpress/engine/autoplay.js calcTarget, #129): the real script runs in a vm |
| [bench-dense](bench-dense.ts) | release only (no feature) | Node | Dense-scene jelly physics benchmark and harness. |
| [bot-update-check.test](bot-update-check.test.cts) | bots | Node | node:test, first case: native updater reads the response and follows relative redirects |
| [bugintel](bugintel.ts) | bugintel | Node | #254 Bug Intelligence offline fixtures: client error groups and the VPS diagnostics store (synthetic data only) |
| [chatunnamed](chatunnamed.ts) | world, sourcepaths, i18nenv, chat | Node | Chat of Expanding Land players without a nick, with real code cut out of ogario/ogario.v4.js: |
| [cine](cine.ts) | replay, testhelpers | Node | Legend Cinematic Studio (#145) unit & lifecycle regression suite: runs real compiled |
| [converter](converter.ts) | public-site | Node | The Delta \<-\> Legend Mod settings converter page (tools/delta-legendmod-converter/index.html, by New Jack; |
| [csp](csp.ts) | csp | Node | Content Security Policy of the static site pages and the inline-handler ratchet (SEC-05). |
| [doctor.test](doctor.test.cts) | types | Node | The toolchain doctor (developers/tools/doctor.js) and the toolchain resolution and source globs of |
| [fblogin](fblogin.ts) | world, moderation | Node | Facebook login on agar.io's own servers (package AUTH-FB-LOGIN). The real engine/master/master-client.js |
| [generated](generated.ts) | architecture, types, i18n, expanding-land-tools | Node | Generated-artifact guard (owner plan "new 7", 12C: no change to a generated file instead of its |
| [glbatch](glbatch.ts) | render | Chrome | Cell renderer check in headless Chrome (real GPU when Chrome has one). |
| [hooks.test](hooks.test.cts) | hooks | Node | The local git hooks (developers/hooks/commit-msg, pre-commit and pre-push, developers/tools/hooks.js), each case |
| [incremental-build](incremental-build.ts) | release only (no feature) | Node | The incremental builds of developers/tools/build-typescript.js and build-node-typescript.js write the same |
| [legend-legacy](legend-legacy.ts) | legend-legacy | Node | #259 Legend Legacy offline fixtures (synthetic data only, no network): |
| [live-trophies](live-trophies.ts) | live-trophies | Node | Live daily trophies (#143): the runtime (LMexpress/challenges/core/live.js), its ledger and the game |
| [loader-contract](loader-contract.ts) | loaders | Node | The loaders and the game page play.html keep their mandatory script order and contracts. |
| [malformed](malformed.ts) | world | Node | Malformed world updates on agar.io / Expanding Land / private servers (the normal parser): |
| [mbswap](mbswap.ts) | multibox, hotkeys, app, render-loop | Node | LMEvents 'multiboxSwap' for every change of the multibox unit you control, with the real code cut |
| [practice](practice.ts) | practice, vmglobal | Node | Practice arena: simulation physics, determinism, scoring, personal best storage, and the |
| [public-media.test](public-media.test.cts) | public-site | Node | node:test, first case: load/unload are idempotent and preserve source |
| [public-server-status.test](public-server-status.test.cts) | public-site | Node | node:test, first case: online, zero, optional fields, offline and malformed |
| [public-theme.test](public-theme.test.cts) | public-site | Node | node:test, first case: website preference follows OS until explicitly selected |
| [public-url-contract](public-url-contract.ts) | loaders | Node | Lightweight public URL regression tests; no Chrome or network required. |
| [reconnect](reconnect.ts) | world, app, voice | Node | Connection drops and replays (ogario/ogario.v4.js, ogario/ogario.v4.master.js): |
| [release-bump.test](release-bump.test.cts) | release | Node | The version step (developers/tools/release.js --bump, build-release G5) on a temporary copy of this checkout |
| [release-gate.test](release-gate.test.cts) | release | Node | The release gate (developers/tools/release.js --gate / --changelog, build-release G6), in temporary git |
| [release-identity](release-identity.ts) | loaders | Node | Release identity check: the version strings of one release agree with each other, and no first-party URL |
| [replaystudio](replaystudio.ts) | replay, testhelpers | Node | Replay Studio logic: packet times, bookmarks, clip cutting, .lm files and library entries. |
| [repo-integrity](repo-integrity.ts) | loaders, vendor | Node | Repository integrity: no reference to a file that is not on the site. |
| [secrets](secrets.ts) | architecture | Node | Secret scanning: no credential is committed to the repository (SEC-11). |
| [settings](settings.ts) | architecture, settings, hotkeys, render-loop | Node | Gameplay settings checks with the real code of ogario/ogario.v4.js: the settings schema |
| [shopentry](shopentry.ts) | shop, skins | Node | Regression tests for shop entry points & validation hardening: |
| [thirdparty](thirdparty.ts) | thirdparty | Node | Third-party scripts are pinned (SEC-03). |
| [trophy-jan04](trophy-jan04.ts) | live-trophies | Node | Focused January 4 candidate checks. Synthetic committed evidence, not a live accuracy claim. |
| [trophy-sdk](trophy-sdk.ts) | live-trophies | Node | Daily Trophy SDK conformance (#143): node developers/tests/trophy-sdk.js (seconds, no browser). |
| [webanalytics](webanalytics.ts) | webanalytics | Node | #260 Website & Acquisition Analytics, offline (mock Cloudflare GraphQL fixtures, no network, about a second): |
<!-- test-index:end -->
