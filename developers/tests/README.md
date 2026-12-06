# Legend Mod tests

A small core set: loading, the renderer (PixiJS and the Canvas2D painters), packets and parsers, settings and
profiles, translations, skins, bots, the phone controls and the userscript / extension loaders.
Tests of removed features, duplicates, source-text comparisons, slow checks of minor things and
one-off investigation harnesses were deleted (2026-11-27); the git history has them. Before adding a
test, extend an existing one of the same area, and keep it fast (no new headless Chrome test for a
detail a Node test can check).

## Run locally

Needs Node 22 or newer (global `fetch` and `WebSocket`) and Google Chrome or Chromium.

```
node developers/tests/run.js            # browser runs, fast set (default), desktop and mobile side by side
node developers/tests/run.js --full     # every probe (before a version bump)
node developers/tests/run.js --node     # full node suite, integration/release only
node developers/tests/run.js --node --tests hotkeysrestore,settingsmerge --node-only # focused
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
prefix stay together and in order). The default leaves out the slow probes (the `SLOW` list in run.js);
`--full` (or `SMOKE_FULL=1`) runs them too; `--quick` is still accepted and is the default.
`--node` runs every node test (below) with `--jobs` at once (default 4), each at most 300 s, and prints
each one's time.

Known failures: `fixtures/known-failures.json` lists the node tests that fail for a reason outside the change
at hand (`test` id, `reason`, `owner`, `expiry` YYYY-MM-DD, optional `lines`: patterns every `FAIL ...` line of
the test's output must match). `run.js --node` and `tools/verify.js` report such a failure as `KNOWN` and do not
fail on it; any other failure is a `FAIL`. A listed test that passes fails the run as a stale known failure
(remove its entry), and so does a listed test run after its expiry, one with a `FAIL` line outside its `lines`
(or none of them) and a malformed entry or one naming no test. `--known-failures FILE` reads another list.
`known-failures.js` (`lib/known-failures.ts`) checks these rules and runs both commands with a list naming a
passing test. Never list a failure your own change causes.
Chrome is found automatically; set `CHROME_PATH` to use a specific binary.
Output goes to `developers/tests/out/` (ignored by git). `--prune DAYS` first removes the run folders there
and the temporary Chrome profiles of the tests that start their own Chrome (`%TEMP%lm-glbatch-*` and the like)
not changed for DAYS days (0.25 = 6 hours; or alone: `node developers/tests/lib/testchrome.js prune DAYS`).
A folder changed in the last hour or used by a running test is never removed (also with `--prune 0`), and Chromes
left in an old folder by killed runs are ended first.

No Chrome test reaches a live server: every harness that starts a Chrome (smoke.js and run.js, bench, glbatch,
skinbanks, skinqueue, cellcolors, agarloader, menuhudtaps, dlphones) takes `lib/offline.js`. Its flags send every
request and WebSocket to a dead proxy and resolve no host name, except localhost / 127.0.0.1 and the CDNs and fonts
of play.html (cdnjs, jsdelivr, Google Fonts); its page script opens a non-local WebSocket (the game server
wss://ffa.legendmod.ml:8080, lm-ws, the chat.delt.io relay, agar.io) as a dead local one, so the page sees an
unreachable server. The www.legendmod.ml files still come from the checkout (the harnesses answer them), and the
bench scenes' stand-in sockets are unchanged. Each run prints one `offline guard (...)` line: the sockets it refused,
the requests it blocked and `non-local sockets opened (page and workers): N` (from CDP `Network.webSocketCreated`
of the page and of its workers and frames, which the guard attaches with `Target.setAutoAttach`; the page's are 0, a
worker's socket is counted and fails at the dead proxy). The probes that
need a game connection (`conn-drop-menu`, `server-token-typing`) skip offline. `LM_TEST_ONLINE=1` turns the guard
off for a deliberate live check only.

## What it checks

1. `node --check` on the main scripts (`LMexpress/engine/`, `LMexpress/`, `LMmobile/`).
2. A desktop and a mobile (touch emulation) run of `play.html`. Every request for
   `www.legendmod.ml` / `jimboy3100.github.io` is served from this checkout; everything
   else but the CDNs and fonts (agar.io, the game servers, the relay) is unreachable: the offline guard above.
3. The probes in `probes/` run in the page: the boot screen, the settings menu and its schema,
   hotkeys, profiles, skins, the renderer with jelly and the Practice arena, translations, the phone
   controls, and that each feature window loads, fits and closes.

The run fails on a syntax error, an uncaught page exception, a `console.error`, or a probe failure.
Network/console log errors are printed as warnings only, because the run is offline (the servers' requests fail).
A phone probe that skips with 'not the phone run' in the mobile run is a failure (the phone emulation did not take).

## Node tests

Use `node developers/tools/verify.js --changed --dry` to plan; `--changed` alone also plans without running anything;
`--changed --run [--jobs N] [--budget S]` runs the ranked plan and records it in `out/verify-last.json`.
Reserve `--changed --integration` for one broad integration check. `run.js --node --dry` lists the actual deduplicated Node selection.
Retired standalone runners (Command Centre removal, update notice, notification/analytics/accessibility polling) are consolidated in existing canonical tests. Their old CLI paths are aliases, excluded from automatic discovery; explicit selection resolves and deduplicates them. Historical optional source-comparison modes are retained in Git history, not active tests.

Every canonical `developers/tests/*.js` except tools and legacy aliases, and every `developers/tests/*.cjs`
the `native-typescript-tests` generator owns (the `*.test.cts` suites, e.g. `public-theme.test`), runs in
Node (`node developers/tests/<name>.js` or `.cjs`, or all of them with `run.js --node`). `run.js --node` and
`tools/verify.js` share one test identity (`lib/test-entrypoints.ts`, checked by `test-entrypoints.test.cjs`):
a test is named without its extension, a registered output that is missing, an unregistered `.cjs` or a `.js`
and `.cjs` of one name fail the run. A new test (`<name>.ts`, `<name>.test.cts`, or a `lib/` or `fixtures/` helper)
needs no list edit: `node developers/tools/build-node-typescript.js --write` finds it by glob, compiles it and records it in
`tsconfig.tests.json` and `fixtures/generated.json` (`doctor.test.cjs` checks this). A test's `.js` / `.cjs` is generated: edit its `.ts` / `.cts`, run `--write`, then
`--check` and `node --check` on the output. For a patch, choose 1–3 relevant existing checks, plus `i18n.js` when you changed texts (new or changed texts are written in
English only: `i18n.js` passes and counts the languages that lack them; see developers/i18n/README.md). Among them:

- `repo-integrity.js`: no reference to a file that is not on the site. It reads every text file
  (HTML attributes, CSS `url()` / `@import`, extension and web app manifests, userscript metadata, and
  `www.legendmod.ml` / `legendmod.ml` / `jimboy3100.github.io` addresses anywhere, also JSON-escaped ones)
  and checks each complete reference the way GitHub Pages serves it (exact letter case, folder
  `index.html`, extensionless `.html`). Dynamic paths (`'banners/' + name + '.png'`) and comments are not
  failures. It also checks the Legend Mod addresses used by the repositories next to this one
  (`expandingland`, `legendworld-help`, `LegendWorld`, `deltav4`, read only) when they are there, so deleting a
  file another site loads fails here, and that `developers/audit/manifest.json` is well formed. Known old
  broken references are listed with the reason in `developers/audit/exceptions.json` (`missingAllowed`;
  `defect: true` = still to fix). `--list` prints every reference to a missing file as JSON, `--comments`
  the ones in comments, `--no-cross` skips the other repositories.
- `vendor.js`: the third-party files of `developers/audit/vendor.json` (every file of `LMexpress/vendor/`,
  `lib/jquery-3.7.1.min.js`, `skins/jquery.lazyload.min.js`, `LMexpress/utils/buffer.js`,
  `LMexpress/engine/senpa_module.js`, the socket.io copies, and the Twemoji and reCAPTCHA scripts): each is
  listed with version, upstream, SPDX licence and notice, its sha256 matches the committed bytes (a CRLF
  checkout is read with LF), each listed consumer references it (the build input fingerprintjs: the file
  that embeds its bytes), every `<script>` of play.html and LMexpress/LMexpress.html that no TypeScript
  source or `developers/` generator owns is listed (an external one with its SRI), every `kind: vendor`
  review of `developers/audit/engineering-reviews.json` outside `agario/` is listed, and the `lib/README.md`
  table names the same files and versions. A self-test first proves that a changed vendor byte, an unlisted
  vendor file or page script, a consumer that does not reference its file and a stale README version fail;
  `--root DIR` checks another tree. A script, style sheet or map in `lib/` that no TypeScript source or
  `developers/` generator owns must be listed too.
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
  script, a handler, a `javascript:` URL and a wrong referrer policy fail. `cspchrome.js` (headless Chrome, offline, a
  release test) loads each of these pages from the checkout: no policy violation, every script runs, an added inline
  script is refused, faq/features still redirect, relay.html's Close Window link (English and a language pack's)
  closes the window through its listener, and relay.html's requests carry no referrer.
- `htmlsinks.js`: HTML sink ratchet (SEC-10a, the `security` feature of `tools/verify.js`). Every first-party runtime
  source of `LMexpress/`, `LMmobile/`, `lib/`, `nicks/`, `skins/`, `themes/` and `ExampleScripts/` and the loader and
  i18n runtime sources (the `.ts` where one exists; `lifecycle.js` `listSources`: generated outputs, vendor files,
  `*.min.js`, `monitor/` and `lib/lm-monitor-*` left out) is parsed with the pinned TypeScript; a sink site counts when
  its HTML argument concatenates (`+`, a template, `innerHTML +=`) an expression that is not an escaper call
  (`escapeHtml`, `esc`, `_lmG1e`, `_lmxE`, `_lmUE`, `encodeURIComponent`, their aliases and the engine's escaped-`lmT`
  helpers), a number (`Number`, `parseInt`, `Math.*`, `.toFixed`, arithmetic) or `lmT('key')` without values. Sinks:
  `innerHTML` / `outerHTML` assignments, `insertAdjacentHTML`, `document.write`, jQuery `.html` and `.append` /
  `.prepend` / `.after` / `.before` with an HTML literal piece, and `toastr.*`. The counts per file stay at or below
  `fixtures/htmlsinks-baseline.json`; `--update` only lowers it (it refuses a raised count or a new file), `--list`
  prints the sites. A self-test proves that `el.innerHTML = '<b>' + nick + '</b>'` and the other sink samples fail
  and that `el.innerHTML = esc(nick)` and the other escaped forms pass.
- `release-identity.js`: the version strings of one release agree. Every non-hash `www.legendmod.ml` `?v=` of
  play.html equals `window.OgVer` of `LMexpress/engine/core/stats/history-badges.ts`; every content-hash vendor
  ref (`?v=` and 12 hex digits) of play.html, LMexpress/LMexpress.html and `engine/core/boot/lib-guard.ts` equals
  sha256[0:12] of the file's LF bytes; OgVer is not lower than the latest "Version 3.xxx" commit (skipped in a
  shallow clone); `VERSION.txt` equals `pageVersion` of `developers/loader/userscript.ts` and
  `extension-content.ts`; the extension manifest version equals `knowledge/extension.json`; every legendmod.ml
  script that `LMexpress/**/*.ts` loads through `_lmLoader.load` or a `.src` assignment carries `?v=`, unless its
  name pins a vendor version or `fixtures/release-identity-allowlist.json` lists it with a reason (an entry
  whose load is gone or versioned fails, so the list only shrinks). A self-test on in-memory pages and sources
  first proves that a stale play.html `?v=`, a lower OgVer, a stale vendor hash and an extra unversioned load fail.
- `auditmedia.js`: deleted, replaced and re-encoded media: nothing names a removed or no longer used
  picture or video (also relatively from a page of its folder), the copies kept for outside links are still
  there, the animated WebP that replaced a GIF keeps its size, frames, timing and loop, and the pictures
  re-encoded losslessly keep their size and bit depth.
- `docs.js` (about a second): the tracked Markdown files outside the quarantine, temp, monitor and handoffs folders.
  Every relative link and image names a tracked file or folder (from the document, or from the root with a leading
  `/`) and its `#anchor` a heading of the target (GitHub's slug, a repeated heading `-1`, `-2`) or an
  `<a id>` / `<a name>` there. A code span that is a repository path (a folder and a known extension, or a
  trailing `/`) names a tracked file or folder from the document's folder or one above it, `LMexpress/`,
  `LMexpress/engine/`, `LMexpress/engine/core/`, `LMexpress/modules/`, `developers/tests/` or a folder the
  same line names (the folder tables); a git-ignored output such as `out/` counts. A script named without a
  folder (`director.js`) is the name of a tracked file. A `.js` / `.cjs` accepts its `.ts` / `.cts` source.
  Spans with a wildcard or placeholder are patterns, a sentence saying the file was removed, deleted, retired,
  renamed or moved (or is gone) names it on purpose, and the protocol notes of `LMexpress/protocols/` name other
  repositories' files. Every `node developers/...` command, also in code blocks, names a tracked file. Every
  canonical test is named in a document as `<name>.js` / `<name>.cjs` unless `fixtures/docs-baseline.json`
  `unnamedTests` lists it; a reference another package corrects is in its `stale` list with the reason and
  prints as KNOWN (`--update` drops named tests and fixed entries, never adds one). While every compiler config
  has `checkJs: false`, AGENTS.md, ARCHITECTURE.md, `developers/tools/README.md` and this README claim no type
  check of plain JavaScript, and a count of compiler (TypeScript) configs there equals `CONFIGS` of `lib/unsafe-inventory.ts`. A self-test
  first proves that a broken link, a bad anchor, a missing path, command or test and both contradictions are
  reported.
- Architecture checks (a second or two each, all on `lib/jsscan.js`; each fails only on something new and
  says how to fix it or where a justified exception goes): `duplication.js` (rule 18: the same top-level
  function name in several game files, and clones: function bodies of 8+ lines with the same shape once
  names and literals are normalised, so a renamed copy counts, in LMexpress/, LMmobile/, lib/, skins/, nicks/,
  the loader sources and, as a separate baseline section, developers/tests (a test takes the shared helpers
  of `lib/test-helpers.ts` instead of a copy: the block cutters `braceBlock` / `codeBlock` / `needBlock`, the
  stand-in cell class `TestCell`, the virtual clock `advanceClock` and `sccs`); generated mirrors from
  `fixtures/generated.json`, vendor files and the monitor are left out; a self-test proves a renamed copy in a
  temp folder fails; `fixtures/duplication-baseline.json`, `--update` only lowers it), `loadorder.js` (and
  no new or grown load-time cycle, `fixtures/loadorder-cycles.json`), `coupling.js` (the call-time unit graph:
  window.X and LM.X uses between the units `core/<dir>`, `engine/*`, `modules/<dir>` (the other LMexpress/
  files by their first folder), shared containers left out (also the translation helpers of the i18n owner,
  `_lmxT` / `_lmxE` / `_lmUR` / `_lmUE`, and the frozen launch state `LM.launch` of
  `modules/boot/launch-params.ts`); prints the edges, references, SCCs and the
  engine -> modules and modules -> modules edges with file:line; a new unit edge or a larger largest SCC fails, `fixtures/coupling-baseline.json`, `--update`
  only lowers it; a self-test proves a fake modules/a -> modules/b call fails),
  `globals.js` (no new global unless `fixtures/globals-allowlist.json` gives a reason; every allowed global is declared
  for the type check, a `Window` member or `declare` in `developers/types/*.d.ts` whose comment names the file that creates it,
  or the top-level declaration of that file's type-checked `.ts`, the baseline names excepted, and a self-test proves an
  undeclared candidate fails; globals created in more than one file, and the files that create them, only go down,
  `fixtures/globals-writers-baseline.json`), `boundaries.js`
  (forbidden dependency directions in `fixtures/boundaries.json`, today's uses kept as debt: DOM tokens,
  calls of another part's functions, state-field writes outside the owner file, cross-area private
  members; each rule is self-tested on a sample first), `publicapi.js`
  (the globals, members and LMEvents events outside code uses, `fixtures/public-api.json`: `public`, the
  names addons, examples, LMEvents.md, the mobile app, the extension and the loaders use, never removed;
  `testHooks`, the names only the tests use, removable once no test uses them; the keys of `LmEventMap`,
  `developers/types/modules.d.ts`, equal the documented and the snapshot's events; every `public` name is a
  declared `Window` property, not Window's `any` index, in `developers/types/public-api.d.ts` or its domain file, and
  has its row in the generated Public window API table of `developers/LMEvents.md`, written by
  `publicapi.js --write`; the internal cross-file wiring the tests or the mod's own mobile app also read
  (`_lmHooks`, the `lmSet*` writers, the shop load guards, `_lmPieX`) is the `INTERNAL` list of `publicapi.ts`,
  each with its owner file and reason, in neither tier and still created by its owner; a global outside code
  or a test uses that is in neither tier nor `INTERNAL` fails, self-tested on a temp copy of an example
  script with an injected use), `userscriptapi.js`
  (the `ExampleScripts/` userscripts run in a vm against a stub page built from `fixtures/public-api.json`:
  a window name they read that neither the stub browser nor that file provides fails, unless the test lists it
  as the script's own or another host's; `--api FILE` checks a copy), `domevents.js` (every custom page
  event Legend Mod dispatches, `new CustomEvent('x')` / `new Event('x')`, a registered helper's call or a
  jQuery `.trigger('x')`, is in `fixtures/dom-events.json` with its target, owner and listeners, and one
  nothing in Legend Mod listens to has an `external` listener or a `reason`; its keys equal the
  DocumentEventMap / WindowEventMap of `developers/types/dom-events.d.ts`; a self-test proves an injected
  unregistered dispatch and an orphan fail; `--update` rewrites the listeners, `--inject FILE` scans a
  sample too), `generated.js`
  (generated files equal their generator's output, `fixtures/generated.json`; `--all` also runs the ones
  whose inputs did not change; a missing output, two owners of one output or a generated-marked file no
  generator lists fails, `lib/generated-plan.ts`; every run also rehashes the hash ledger
  `fixtures/generated-hashes.json`, written by both TypeScript builders' `--write`: a classic, mirror, region or Node
  output or source that no longer hashes as recorded, even one unchanged since `origin/master`, fails as
  hand-edited or stale and runs its builder's full `--check`; unchanged files are only stat-ed, through a
  cache in `developers/node_modules/.cache/lm-generated/`; the website generators `public-versions`, `public-icons`,
  `hotkey-knowledge`, `setting-knowledge` and `changelog-releases` list the pages they rewrite only in part
  as `edits`, which start their check without owning the page, and `changelog-releases` has `history: "full"`
  so a shallow clone skips it), `unsafetypes.js` (no `@ts-ignore` / `@ts-expect-error` /
  `@ts-nocheck`, and no file of the six compiler configs, the native templates, `developers/loader` or
  `developers/types` with more `any` in its types than `fixtures/unsafetypes-baseline.json`; a missing or
  unregistered native source fails, `lib/unsafe-inventory.ts`; `--update` only lowers it from a complete
  scan, `--list` prints the counts; the type assertions of each native source, from the syntax tree:
  `as` (not `as const`), `as unknown as` chains, `<T>` and the non-null `!`, per file and kind at or
  below `fixtures/assertions-baseline.json`, with the production and test totals printed; `--update`
  lowers it too, never raises a count and drops a deleted file; typed replacements of a removed `any` keep consumer fixtures:
  their valid uses compile and each invalid use gives its own expected diagnostic; the public API usage
  contract `fixtures/public-api-usage.ts` uses each name and member of `fixtures/public-api.json` (count
  checked, types in `developers/types/public-api.d.ts`), compiles, each of its invalid uses gives its own
  diagnostic, and a use still typed `any` must be in its `STILL_ANY`), `secrets.js` (no
  credential in a tracked text file: Discord webhook URLs with a token, `AIza` / `AKIA` keys, `ghp_` (and `gho_`, `ghu_`, `ghs_`, `ghr_`) /
  `github_pat_` tokens, PEM private key headers, `client_secret` values (the JSON form included), `MONITOR_KEY` assignments with a
  literal value; no tracked `.env`, `.pem`, `.key`, `.db` or `.sqlite` file, and `.gitignore` keeps them
  out; known test fakes are in `fixtures/secrets-allowlist.json` with a reason; a found value is printed
  masked; a self-test with fakes runs first),
  `lifecycle.js` (TypeScript AST through `lib/source-ast.ts`, about 3 s: unpaired resource acquisitions per
  runtime source and rule, a discarded or never cleared `setInterval`, a document/body subtree observer without
  disconnect, a socket without close, an object URL without revoke, a worker without terminate, a
  window/document listener added in a function without remove, `once` or guard flag; counts only go down,
  `fixtures/lifecycle-baseline.json`; every `setInterval` and self re-arming `setTimeout` has an owner and a
  reason in `timers.json`, and one under 1 s (or of unknown period) without an entry fails; `--list` prints the
  sites, `--draft` the missing ledger entries, `--inject <sample>` runs the gate with a self-test sample; the
  samples are self-tested on every run), `anchorratchet.js` (tests that cut code out of a source between
  text anchors break when it is reformatted or split: the `cut(` / `between(` / `slice(src.indexOf` calls of
  each TypeScript test source stay at or below `fixtures/anchor-baseline.json`, a file not listed has none;
  `--update` only lowers it; new code takes source code by symbol name through `lib/source-ast.ts`
  `symbols(src)`: `symbol(name)`, `span(from, to)`, `members`, `through`, `body`, `block`, `functions`, with
  `owner/name` selectors; the baseline's `astTests` use it, and `--reformat` runs them with
  `LM_AST_REFORMAT=1`, which makes `symbols()` parse a temporary copy of each source with other whitespace
  (halved indentation, a space before call parentheses): each must still pass),
  `../tools/architecture-inventory.js` (the owners of the State
  ownership table, and the size ratchet: no TypeScript source of `developers/typescript.sources.json`,
  monitor excluded, over 1,000 lines and no function over 200 own lines, nested functions not counted,
  unless `fixtures/size-baseline.json` lists it, and a listed one never grows; a deleted or renamed one
  passes; `--update` only lowers it, `--self-test` runs the ratchet on changed copies of the sources and
  proves `--check`: two renders give the same bytes, `--check` passes on them and fails after a one-line
  engine `.ts` change; `--check` compares `developers/ARCHITECTURE-INVENTORY.md` and the generated regions
  of `developers/ARCHITECTURE-REPORT.md` with what the code gives, the architecture-docs entry of
  `fixtures/generated.json`).
- `node developers/tools/verify.js <feature>` runs a feature's quick tests from
  `fixtures/features.json`; `--list` shows them, `--chrome` adds the feature's headless Chrome tests
  and its page probes (`probes`: run after the node tests in one `run.js --probes a,b`, printed as
  `Chrome probes (run.js --probes): ...`; `--changed --chrome` takes the probes of the planned features,
  `architecture`'s `boot-screen` with every plan, and a changed probe itself),
  `--dry` only prints them. Every probe of `probes/` but the opt-in `expanding-land-local` is in exactly
  one feature's `probes`, and every canonical node test is in a feature or in the `releaseOnly` list (the
  benchmarks); `test-entrypoints.test.cjs` asserts both. `--changed` (since the merge base with `origin/master`, or `--base REF`;
  `developers/audit/inventory.js` `changedFiles` lists every path that differs at one of the committed,
  staged and unstaged boundaries plus new files, so a change a later stage reverses still counts,
  `change-inventory.js` checks it in temporary repositories; without a merge base the committed part is
  missing, the plan says so and `--integration` without `--dry` refuses to run; `changedFiles` and the
  working-tree `inventory` fail on paths Git hides from status and diff (assume-unchanged,
  skip-worktree) and on unmerged index stages instead of reporting them clean: verify in a clean, fully
  materialized checkout; `index-evidence.js` checks it in temporary repositories)
  picks the features whose `paths` (or `tsconfig` files) match the changed files and always adds
  `architecture` (the architecture checks of the bullet above plus `helperowners.js`, `settings.js`,
  `tools/typecheck` and `tools/architecture-inventory`); it also lists every quick test (a feature's `tests`) whose source names a changed
  file by its basename, and a changed test itself (its `.ts`/`.cts` source or `.js`/`.cjs` output; a file more than 15 tests name, like
  `lib/source-paths.js`, keeps to its feature's set). Being checked by a `tsconfig` alone does not cover a
  file: changed files no feature path and no test name covers are listed. Features: one per area and per feature module, plus `types`, `app`,
  `hud`, `director`, `public-site` (the public page scripts of the site's `lib/`), `expanding-land-tools` (the opt-in
  Expanding Land runners and their process supervision), `origins` (the inline trusted origin lists that
  `origins.js` compares with `fixtures/trusted-origins.json`), and `sourcepaths`, `differential`, `resourceledger`
  (`lib/resource-ledger.ts`: the clock, listener, socket, frame, observer and object URL ledgers of the leak tests),
  `i18nenv` for the shared helpers of `lib/`.
  `--changed --run` executes that plan ranked: the changed tests, then the tests naming a changed file,
  then the feature tests, then `repo-integrity` and the architecture checks. Changed `*.md` files select
  no runtime tests of the code they describe: a README-only change plans only the `docs` feature (its paths
  include every `*.md`: `docs.js`); a deleted or renamed one still selects `repo-integrity`; one a feature
  lists by a path ending in `.md`, such as `developers/LMEvents.md` for `publicapi`, still selects that
  feature; `*.md` under `fixtures/` count as fixtures. `--jobs N` runs N tests at once
  (`lib/node-run.ts`, shared with `run.js`; default 1), `--budget S` starts no test after S seconds and
  prints the ones it skipped, each test may take 300 s, known failures are handled as in `run.js --node`.
  Every executed run writes `out/verify-last.json` (HEAD sha, base and merge base, ranked tests, results
  with times, skipped tests, total time; `out/` is ignored). `test-entrypoints.test.cjs` checks the
  ranking, the `*.md` rule, the budget and the record in a temporary repository.
- `node developers/tools/typecheck.js` (strict type check of the `.ts` sources of `tsconfig.check.json` and
  `tsconfig.probes.json`; no config type checks `.js`, see `developers/tools/README.md`) fails when the
  TypeScript pinned in `developers/package.json` is not found; `--contracts-only` prints SKIP. After the two
  projects pass, its any-flow ratchet (TS-06) prints three totals (accesses through Window's any index, through
  the any index of LmConnection / LmCell / LmProtoMessage, on an any receiver) and fails when a file of
  `tsconfig.check.json` has more than `fixtures/anyflow-baseline.json` (`--update` only lowers it and drops
  deleted files); `generated.js` holds its fixture contracts. In the same pass the typed renderer contract
  (MI-03) fails unless `window.drawRender.noSuch()` and `window.legendmod2.noSuch()` each give a "no such
  property" error (the renderer is `DrawRender`, not `any`).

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

## Expanding Land local integration (opt-in, manual)

Canonical current commands (the dated `expanding-land-*-2026-12-02.js` scripts of the former root `temp/` folder
that they replaced were retired on 2026-12-04 and stay in the Git history at ae53ecf83;
`developers/handoffs/expanding-land/expanding-land-integration-README-2026-12-02.md`, moved there from `temp/` in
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
`WIRE PASS` is printed only after the cleanup succeeded. `process-supervision.js` checks it with harmless Node subprocesses only (18
cases on Windows, 19 elsewhere: the `SIGTERM`-resistant case needs POSIX signals).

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
or the JS PointQuadTree fallback), `--src file` / `--qt file` (another ogario.v4.js / wasm_quadtree.js,
e.g. an older version from `git show`), `--json`. Without `--bench` it runs a quick self-check.
`jelly.js` checks the collision index against a direct scan and whole frames against the
previous code, and that movePoints allocates no heap number per point on a frozen world (a
sampling heap profile of its own allocation). It also loads the real cell files and checks that
cells made by every path (the constructor, the pool's reset, `_lmRenew`), with later fields first
written in different orders and jelly frames run, keep one key order and one hidden class
(`%HaveSameMap` in a Node process with `--allow-natives-syntax`), so movePoints' stores stay
monomorphic.

## Full Map ghost-matcher benchmark

```
node developers/tests/ghostbench.js                  # quick correctness check (also run with --node)
node developers/tests/ghostbench.js --bench          # timing table
git show <commit>:ogario/ogario.v4.js > old.js
node developers/tests/ghostbench.js --bench --src old.js [--spect old-spect.js]
```

Loads the real drawGhostCells, the multibox / Full Map block, the cell class and spect.js into
Node and runs seeded scenes: `dist` (distributed ghosts), `overlap` (many overlapping large reach
boxes), `split` (split-heavy same-name crowds round the 128 / 256 caps), `conc` (concentrated
candidates seen by overlapping tiles), `twins` (mixed-direction twins, FM-01), plus small probes
round the cap. Per scene: median / p95 / p99 / max ms per drawGhostCells call, the harness's
candidate counts and cap hits, and the `_lmGhostHit` verdicts against a ground-truth reference
(WP = hidden while another plausible player or none is there, FR = drawn while only his player
is). With `--src` the other version runs interleaved and the verdict differences are listed.
The quick check (no flag, a few seconds) asserts no wrong positive on the probes and the same
verdicts in two fresh runs. Options: `--runs N`, `--warm N`, `--frames N`, `--check N`,
`--scenes a,b`, `--json file`.

## Dense-world acceptance benchmark (whole client)

```
node developers/tests/bench.js                     # self-check in Node, no browser (also run with the other tests)
node developers/tests/bench.js --quick             # regression gate against bench-baseline.json
node developers/tests/bench.js --quick --update-baseline
node developers/tests/bench.js --run               # the full table (17 scenes)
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
frame `<scene>.png` for pixel comparisons. The self-check in Node resolves every timed function
(`WRAPS` of `lib/bench-scene.js`: an object's method, a global function or a method of `Spect`) on
its owner in the engine sources and fails when one is renamed or moved, instead of a browser run
reporting it only in `missingStages`.

`--run --preset bots` runs scenes like Expanding Land with its bots (150 bodies, every player with its own
name and skin image, players dying and coming back with a new id, name and skin), next to the same
world without skins, with skins but almost no respawns, and with names only: what bots cost in skins,
labels and packets.

`--run` takes the options of `lib/bench-client.js`: `--preset quick|default|full|bots`, `--scenes a,b`,
`--repo DIR` (serve another checkout, e.g. a `git worktree` of an older commit, for an A/B),
`--compare LABEL` (deltas and a pixel diff of the world frames against an earlier run),
`--warm MS` / `--measure MS`, `--repeat N`, `--profile` (top functions by CPU self time),
`--alloc-profile` (the frozen world's allocation: the packets stop after the measured run and a sampling
heap profile gives kB/s in all, per frame and per function, in each scene's `alloc`),
`--eval FILE` (an expression evaluated in the page after each scene), `--vsync`, `--no-capture`,
`--size WxH` / `--dpr N` (a phone in landscape: `--size 915x412 --dpr 2`), `--settings JSON` (game
settings stored before the page starts, for those read only at start: `'{"glAntialias":false}'` is
anti-aliasing off; the run's anti-aliasing is in `meta.aa`), `--high-performance-gpu` (Chrome on the
discrete GPU of a two-GPU laptop; the default is the one Windows gives Chrome, usually the iGPU) and
`--disable-webgl` (Chrome without WebGL: a device that has none).

`--compare-renderers --backends pixi,pixi-webgpu,canvas` runs the same scenes once per `?renderer=`
value (default `pixi,canvas`; `webgl` is an alias of `pixi`, PixiJS WebGL2, and `canvas` of `pixi-canvas`,
the PixiJS canvas backend, #74 R; `--rotate N` starts the
order at another backend, `--repeat N` as above; without `--scenes` the three default scenes) and
writes one table: per scene each backend's frame p50/p95/p99, render ms, the delta to the first
backend and status (INVALID when the page fell back to another backend; INCOMPARABLE when GPU,
WebGPU adapter, anti-aliasing, browser, canvas or DPR differ). The WebGPU measurement and its decision
rule are in the
[render README](../../LMexpress/engine/core/render/README.md#webgpu-measurement-74-d9).

On a PixiJS backend every scene also records the PixiJS fallback and bridge counters over the measured
interval (result `pixi`, #74 PX-05; information, never gated or ranked): ordered slots per present
(most in one frame, the pool, its backing pixels and `P.slotBytes`), slots whose backing covers the
whole canvas, slot `source.update` calls with their pixels and the share of presents that made one,
`#canvas` bridge uploads with their pixels and share, the 2D calls on `#canvas` (`P.inkN`, off
screen `P.inkOff`) and the stand-in context misses `P.fxMiss` with their reasons (`P.fxMissBy`, set
for the interval when no diagnostic set it). The benchmark reads them by wrapping `_lmPixiSlotsSync`
and `_lmPixiBridgeSync` while it measures; the client keeps no telemetry for them. `--run` and
`--quick` print one `pixi:` line per scene, `--compare-renderers` adds a table to its report.

`--quick` runs 6 scenes (about a minute and a half after the page has loaded; one of them Full
Map with 15 spectators, one multibox with two units) and compares them with
`bench-baseline.json`. Every scene also records long tasks (count, ms per second, longest) and
food observations (pellet copies on every connection, pellets drawn, unique pellets the
connections see). The limits are generous so it does not flake: GL draw calls, jelly points
(fewer points means less jelly detail), the PixiJS frame share (`glShare`), the world size and pellets drawn
against unique pellets (drawn twice or lost) always count; render p50 / frame p95 and long tasks
only when the baseline comes from the same GPU and Chrome major version
and the machine is not busy (fixed CPU and GPU workloads in the page, run around the scenes, are
at most 1.4x slower than for the baseline); otherwise they are printed as info. A scene that fails
is measured once more and the better run counts. Other programs using the GPU (for example other
headless Chrome tests) still slow every timing down: run it, and store a baseline, on an idle
machine. Store a new baseline with `--update-baseline` when a change is meant to alter these
numbers, and say why in the commit. Without Chrome it is skipped.
The same scenes run from the browser console of the game page: see the top of `lib/bench-scene.js`.

### PixiJS canvas backend against direct Canvas2D (#74 B6a)

Measured before #74 R, when `?renderer=canvas` was still the direct Canvas2D page (now it is the PixiJS
canvas backend, so this comparison can no longer be run from the working tree):

```
node developers/tests/bench.js --compare-renderers --backends pixi-canvas,canvas --disable-webgl --repeat 3   --scenes b100-f2000-s1,b1000-f10000-s2,b400-f10000-s16-fullmap-ids,b150-f2000-s1-bots0.004 [--rotate 1]
```

Measured 2026-12-05 on 4d46ca903 plus the B6a change (Chrome 158, headless, `--disable-webgl`, 1600x900 at
DPR 1, a shared Windows machine under other load). Four compare runs, two in each order (`--rotate 0` and
`1`): whichever backend ran second was faster by up to 2x, so the ratio is the geometric mean of the four
per-run ratios of frame p95 (pixi-canvas / canvas). Pass condition (D3): p95 at most 1.10x and the world
frame at most 2 apart. Every run: backend `pixi-canvas` / `canvas2d`, every frame `off`, 0 failed presents.
The compare table marks the rows INVALID only because Chrome without WebGL logs `WebGL2 unavailable`
(a page error) for both backends.

| scene | frame p95 ms pixi-canvas / canvas | p95 ratio | p99 ratio | per-run p95 ratios | frame diff max |
|---|---|---|---|---|---|
| b100-f2000-s1 | 49.9 / 50.2 | 0.99 | 1.02 | 1.24 0.93 1.14 0.74 | 0 |
| b1000-f10000-s2 | 209.4 / 215.8 | 0.97 | 0.97 | 1.14 1.01 1.10 0.70 | 0 |
| b400-f10000-s16-fullmap-ids | 46.7 / 44.2 | 1.06 | 1.01 | 1.04 0.99 1.22 0.98 | 0 |
| b150-f2000-s1-bots0.004 (skins, labels) | 88.9 / 118.2 | 0.75 | 0.77 | 0.75 0.88 0.99 0.49 | 0 |
| phone 915x412 DPR 2, b100-f2000-s1 (one run, canvas first) | 37.9 / 37.2 | 1.02 | 1.11 | 1.02 | |
| phone 915x412 DPR 2, b1000-f10000-s2 (one run, canvas first) | 172.0 / 165.9 | 1.04 | 1.00 | 1.04 | |

The spike passes: the canvas backend is PixiJS's CanvasRenderer showing the Canvas2D frame as the bridge
sprite (render README, PixiJS). Its render p50 (renderFrame plus present) is higher, 19-246 ms against
4-39 ms, because the bridge `drawImage` flushes the commands recorded on `#canvas` inside the present; with
direct Canvas2D the browser rasterises them after the task, so frame time does not grow. Anti-aliasing
does not apply to Canvas2D and was not varied. Single runs on this machine spread from 0.49x to 1.24x:
measure again on an idle machine before using these numbers for anything finer than the 10% gate.

Re-checked 2026-12-05 on 2cb5e8c8d (same machine and flags, `--repeat 3`, one run in each order) with
b100-f2000-s1 and b150-f2000-s1-bots0.004: frame p95 pixi-canvas / canvas 52.98 / 54.02 and 72.64 / 71.16 ms
(ratio 1.00), 118.9 / 111.57 and 144.7 / 138.42 ms (ratio 1.06, not the 0.75 above: that one was noise);
the captured world frames (`legendmod-pixi` against `#canvas`, each over the background canvas) are
identical (max difference 0). The gate still passes, with less margin in the skins-and-labels scene.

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
  `lib/cell-proto.js`, as cellcolors.js draws, on `#canvas`, shown through the bridge; its tile as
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
Frame times are measured by `bench.js` (above). Skipped (exit 0) without Chrome. `renderbatch.js`
checks the index lists and the jelly pack drawn by the PixiJS jelly meshes on stand-ins in Node, over
many frames of a changing world.

## PixiJS custom-mesh comparison (benchmark prototype, not part of the game)

```
node developers/bench/pixi-mesh.js --pixi path/to/pixi.min.js    # PixiJS 7 (or PIXI_JS=...)
```

Runs bench.js scenes in headless Chrome, freezes the world and draws the same snapshot every frame
with the game's own jelly pack and GLSL (_lmJellyPack on a WebGL2 canvas of its own, plus Canvas2D
drawFood), with a PixiJS custom mesh (one indexed body mesh, one instanced food mesh) and with the
same packer on raw WebGL2, in alternating blocks (no labels): CPU, frame interval, GPU timer queries,
a synchronous total, draw/GL calls, upload bytes,
heap growth, draw order and the pixel difference of the pictures (`--scenes`, `--rounds`, `--frames`,
`--no-images`). Writes `out/pixi-mesh-<label>.json`/`.md` and the pictures. play.html loads neither
this nor PixiJS.

## Frame start with several connections (Multibox / Full Map)

```
node developers/bench/mbframe.js                    # single, 2P, 6P, single+FM, 2P+FM, 6P+FM
node developers/bench/mbframe.js --skip-hidden      # most a frame saves by not moving hidden copies
node developers/bench/mbframe.js --check            # exit 1 over a budget of perf-budgets.json
```

Plain Node, the real code in one function scope (as ghostbench.js): every connection sends a world
update every 40 ms, and each frame runs every cell's moveCell, sortCells and lmMbFrameHide (the start
of drawRender's frame), each timed alone (p50 / p95 ms), with the observations (all, drawn, hidden,
on the camera). Compare runs of one machine only.

`--check` (both benches) divides each timing by `calibrationMs`, the bench-scene `calibrate()` loop
measured in the same process before the scenes, and compares it with the generous limits of
`developers/bench/perf-budgets.json` (`perf-budget.ts`): mbframe the frame ms p50 / p95 per scene
(`--food`: the food list's), netbench (`--check [--runs N]`) the message ms p50 / p95 per role and the
update round's p95 per scenario, the ms per simulated second (`msPerSec`) and the Full Map tiles' apply
step a message (`tileApplyMean`: `Spect.updateCells`, the median over the runs of `clientProfiler.net`'s
apply mean of the role tile; PERF-06b's gate: at most 0.75 of the 0.35 ms measured before it, and
145 ms/s for 6p-fm); both the GC ms per frame / round. Garbage collections are counted
with `PerformanceObserver('gc')` over the measured part of every child process. `--inject-ms N` adds
N ms of busy work to every measured frame / message: `--inject-ms 5` must make `--check` exit 1 (its
self-test). `--json FILE` writes `calibrationMs`, `gc` (`minor`, `major`, `incremental`, `weak`,
`count`, `ms`), the rows (each with its GC per run) and the check.

## Connection-role baseline

```
node developers/bench/netbench.js [--runs N] [--scenarios single,2p,6p,single-fm,2p-fm,6p-fm] [--root DIR]
```

Plain Node: the real spect.js socket path (shift, LZ4 block, updateCells) of every connection of
single, 2P, 6P and each with Full Map (15 tiles), on one seeded workload per connection, 25 updates a
second. Prints per role the message ms (p50/p95/p99/max), the cost of one update round of all
connections and per simulated second, and the overhead of `clientProfiler.net`; `--root` runs
another checkout for before/after numbers.

`overlayfx.js` checks the marks drawn above the PixiJS cells on the overlay canvas (teammate indicator,
chat bubble, FB badge and arrow, special effects): the real frame block of renderFrame, its late
overlay pass, canUseWebGLScene and the cell methods run on a small software 2D canvas with a stand-in
PixiJS state, and each frame (main + GPU layer + overlay) must equal, pixel by pixel, the same scene in
Canvas2D order. Covers overlapping cells, switches between PixiJS frames and frames of the Canvas2D
painters, frames without marks, DPR 2, resize and a lost PixiJS context.
The Canvas2D gradient bubbles (opponents, cursor) are checked call by call against their old loops,
and which look of Cursor tracking (line, bubble) draws for its two switches. The dedicated background
canvas branch (PX-50) runs on a recording context: a throwing transform or background draw leaves
save depth 0, the identity and the dirty flag set, and clears cover the backing size at fractional DPR.
Bodies and labels are models and no GPU runs. `node developers/tests/overlayfx.js [ogario.v4.js]`

`cellcolors.js` checks cell colours from the packet to the screen. In Node the real
handleMessage / updateCells / flushCellsData get agar.io world updates: a record without colour
keeps the known colour, a new cell without colour has none (drawn grey, never black), server
black stays black, channels below 16 are padded, a cut packet changes no colour; team colours
(real minimapCell) colour cells only when the teammate sent one and do not reach a stranger's
nameless pieces; the colour remembered per nick is forgotten on the next server; "My custom
colour" turned off gives the own cells their colour back; the GPU colour settings keep black.
In headless Chrome the real PixiJS scene and the real cell.draw
(jelly on/off) draw the same colour for valid colours, black, strings that are no colour and no
colour, and the own custom colour without writing it into the cell. FM-C07 T12 (#112): a Full Map
scene resolved by the real hide step and looks (`lib/mbplayers.js`, 3 players, 4 tiles) is drawn by
Canvas2D and PixiJS (the vendored bundle), jelly and skins on and off, also with every hidden
copy painted magenta and moved: each drawn body in its resolved colour or skin at its place, nothing
of a hidden copy, and no renderer reads look or twin state. The Chrome part is skipped
without Chrome. `node developers/tests/cellcolors.js [ogario.v4.js] [--no-chrome]`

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
