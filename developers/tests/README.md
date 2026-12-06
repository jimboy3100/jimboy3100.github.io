# Legend Mod tests

A small core set: loading, the renderer (PixiJS and the Canvas2D painters), packets and parsers, settings and
profiles, translations, skins, bots, the phone controls and the userscript / extension loaders.
Tests of removed features, duplicates, source-text comparisons, slow checks of minor things and
one-off investigation harnesses were deleted (2026-11-27); the git history has them. Before adding a
test, extend an existing one of the same area, and keep it fast (no new headless Chrome test for a
detail a Node test can check).

## Run locally

Needs Node 22 or newer (global `fetch` and `WebSocket`); the release runs also need Google Chrome or Chromium.

For a change, Node only (seconds each; the rules are in [AGENTS.md](../../AGENTS.md#verification)):

```
node developers/tools/verify.js --changed --dry     # plan: the features and quick tests a change touches (runs nothing)
node developers/tools/verify.js <feature>           # the quick node tests of one feature (--list: the features)
node developers/tests/run.js --node --tests hotkeysrestore,settingsmerge --node-only # focused
node developers/tests/<test>.js                     # one test (the Test index below lists them)
```

Release only (headless Chrome, and the whole node suite with its Chrome tests; never for each change):

```
node developers/tests/run.js            # browser runs, fast set (default), desktop and mobile side by side
node developers/tests/run.js --full     # every probe (before a version bump)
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
Time limits: `fixtures/test-budgets.json` (`lib/test-budgets.ts`) gives every node test `quickSeconds` (10 s);
a test that cannot meet that has a `slow` entry with its own `seconds` and the measurement behind it (`why`).
With `--jobs` above 1 each limit is multiplied by `jobsFactor`. `run.js --node` and `tools/verify.js` report a
test that passes (or is `KNOWN`) but takes longer as `OVER BUDGET <test> (<s> s > <limit> s)` and fail the
run (exit 1); a `FAIL` stays a `FAIL`, and a limit never skips a test (that is `verify.js --budget S`).
`run.js --node` starts the slow tests first. `--test-budgets FILE` reads other limits, `--test-budgets off`
none. The numbers only go down: split a test that gets slower (as `pixiscene.js`, the quick structural
part, and `pixiscene-deep.js`, the LIFE-PIXI-SOAK rounds). `test-budgets.js` checks the file and runs both
commands with a tight and a generous limit.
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
  the ones in comments, `--no-cross` skips the other repositories. It also fails on a tracked file that a
  committed `.gitignore` ignores (`lib/tracked-ignored.js`, with a temporary-repository self-test; the
  allowed ones are listed with the reason in its `ALLOWED`). The top-level folder rule is not here: it is
  `docs.js` (`lib/folder-map.js`, `developers/LIFECYCLE.md`).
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
- `messaging.js`: messaging and dynamic-code ratchet (SEC-10b, the `security` feature of `tools/verify.js`). The
  sources of `htmlsinks.js` and the inline `<script>` bodies of the tracked pages (`quarantine/`, `monitor/`, temp and
  vendor folders and generated regions left out) are parsed with the pinned TypeScript. Every window `message`
  listener (`addEventListener('message', fn)` on a window-like receiver, `window.onmessage = fn`) reads
  `event.origin` or compares `event.source` in its handler, or hands the event to a function of the same file that
  does; `postMessage(x, '*')` only for `x === 'resize'`; `new Function`, `Function()`, `eval` and string
  `setTimeout` / `setInterval` only at the sites of `fixtures/dynamic-code-allowlist.json` (per file and enclosing
  function); `window.open` without `noopener` per file at or below `fixtures/window-open-baseline.json`. `--update`
  only lowers the two fixtures, `--list` prints every site. A self-test proves that an unchecked listener,
  `opener.postMessage(tok, '*')`, `new Function` / `eval` / a string `setTimeout` in a new function and one more
  `window.open(url)` fail, and that their safe forms pass.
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
  prints the ones it skipped, each test may take 300 s, known failures and the time limits of
  `fixtures/test-budgets.json` (`--test-budgets FILE|off`: `OVER BUDGET` fails the run) are handled as in `run.js --node`.
  Every executed run writes `out/verify-last.json` (HEAD sha, base and merge base, ranked tests, results
  with times and limits, skipped tests, the tests over their limit, total time; `out/` is ignored). `test-entrypoints.test.cjs` checks the
  ranking, the `*.md` rule, the budget and the record in a temporary repository.
- `node developers/tools/typecheck.js` (strict type check of the `.ts` sources of `tsconfig.check.json` and
  `tsconfig.probes.json`; no config type checks `.js`, see `developers/tools/README.md`) fails when the
  TypeScript pinned in `developers/package.json` is not found; `--contracts-only` prints SKIP. After the two
  projects pass, its any-flow ratchet (TS-06) prints three totals (accesses through Window's any index, through
  the any index of LmConnection / LmCell / LmProtoMessage, on an any receiver) and fails when a file of
  `tsconfig.check.json` has more than `fixtures/anyflow-baseline.json` (`--update` only lowers it and drops
  deleted files); `generated.js` holds its fixture contracts. In the same pass the typed renderer contract
  (MI-03) fails unless `window.drawRender.noSuch()` and `window.legendmod2.noSuch()` each give a "no such
  property" error (the renderer is `DrawRender`, not `any`). The Window index contract (WF-5b) fails when the
  merged `Window` interface or `globalThis` has a string index signature in the program of any
  `developers/tsconfig*.json` (all six); each run proves it with a temporary `.d.ts` that adds one, and
  `generated.js` checks it on throw-away configs.
- `node developers/tools/typecheck.js --candidates` (also `node developers/tools/typecheck-candidates.js`, the
  `types` feature's `tools/typecheck-candidates`; TS-21) compiles `tsconfig.check.json` again with
  `noUncheckedIndexedAccess` and with `noPropertyAccessFromIndexSignature` (one worker each), prints per-flag
  totals and fails when a file has more errors than `fixtures/strict-candidates-baseline.json` (a file not listed
  is locked at 0); each run proves it with an index read of each kind appended to the first root.
  `--candidates --update` only lowers that baseline; `generated.js` holds its compare/lower/promoted-flag tests.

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
or the JS PointQuadTree fallback), `--src file` / `--qt file` (another ogario.v4.js / wasm_quadtree.js in one
file, e.g. an older version: [bench README](../bench/README.md#comparing-with-an-older-version-the-virtual-monolith-paths)), `--json`. Without `--bench` it runs a quick self-check.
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
node developers/tests/ghostbench.js --bench --src old.js [--spect old-spect.js]   # against an older version
```

Loads the real drawGhostCells, the multibox / Full Map block, the cell class and spect.js into
Node and runs seeded scenes: `dist` (distributed ghosts), `overlap` (many overlapping large reach
boxes), `split` (split-heavy same-name crowds round the 128 / 256 caps), `conc` (concentrated
candidates seen by overlapping tiles), `twins` (mixed-direction twins, FM-01), plus small probes
round the cap. Per scene: median / p95 / p99 / max ms per drawGhostCells call, the harness's
candidate counts and cap hits, and the `_lmGhostHit` verdicts against a ground-truth reference
(WP = hidden while another plausible player or none is there, FR = drawn while only his player
is). With `--src` the other version runs interleaved and the verdict differences are listed. `<old>.js` and
`<old-spect>.js` hold an older engine and Spect unit in one file each: `ogario/ogario.v4.js` is a virtual path
of `lib/source-paths.js`, so write them as the [bench README](../bench/README.md#comparing-with-an-older-version-the-virtual-monolith-paths) shows.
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

`--run` takes the options of `lib/bench-client.js`: `--preset quick|default|full|bots|protocol`, `--scenes a,b`,
`--repo DIR` (serve another checkout, e.g. a `git worktree` of an older commit, for an A/B),
`--compare LABEL` (deltas and a pixel diff of the world frames against an earlier run),
`--warm MS` / `--measure MS`, `--repeat N`, `--profile` (top functions by CPU self time),
`--alloc-profile` (the frozen world's allocation: the packets stop after the measured run and a sampling
heap profile gives kB/s in all, per frame and per function, in each scene's `alloc`),
`--no-gc` (no `gc`: by default, after the measured run, a separate live window of `--measure` ms traces
V8's MinorGC / MajorGC through CDP between two forced collections, so each scene's
`gc {count, minor, major, ms, msPerSec, heapGrowthMBps}` has the GC time per second and the settled heap
growth in MB/s; `bench.js` gates both only against a baseline from the same GPU and Chrome on an idle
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
not valid, `--quick` fails the scene and the comparisons mark it `profiler-on` (the bench's stage
timing and the live profiler histograms never measure together).

`--compare-repos A,B --pairs N` (default 3) runs two checkouts with this checkout's harness in ABAB
order (even pairs A first, odd pairs B first), with the other options of `--run` (without `--preset`
or `--scenes` the three default scenes). Its table gives per scene and pair VALID, INVALID(reasons),
MISSING or INCOMPARABLE and the B/A ratios of frame p95 and render p50, per scene their geometric mean
over the VALID pairs and the same mean for each order (the order effect); it gives no verdict. The
protocol that uses it is in the [bench README](../bench/README.md#measurement-protocol-issue-115).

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
`--no-images`). Writes `out/pixi-mesh-<label>.json`/`.md` and the pictures. play.html does not load
this prototype or its PixiJS 7 (the game's PixiJS 8 comes through `L.load('pixi')`).

## Frame start with several connections (Multibox / Full Map)

```
node developers/bench/mbframe.js                    # single, 2P, 6P, single+FM, 2P+FM, 6P+FM
node developers/bench/mbframe.js --skip-hidden      # most a frame saves by not moving hidden copies
node developers/bench/mbframe.js --check            # exit 1 over a budget of perf-budgets.json
node developers/bench/mbframe.js --phases           # the hide step's parts (6P, 6P+FM)
```

`--phases` times the parts of lmMbFrameHide (feed, cover, keys, rank, match, late, tail and the grid
builds) with markers that exist only in the bench's loaded copy of the code, never in the shipped code;
its anchor lines (`HIDE_ANCHORS` in mbframe.ts) must stay unique inside lmMbFrameHide, or it throws.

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
node developers/bench/netbench.js --runs 1 --scenarios 6p-fm --profile
```

Plain Node: the real spect.js socket path (shift, LZ4 block, updateCells) of every connection of
single, 2P, 6P and each with Full Map (15 tiles), on one seeded workload per connection, 25 updates a
second. Prints per role the message ms (p50/p95/p99/max), the cost of one update round of all
connections and per simulated second, and the overhead of `clientProfiler.net`; `--root` runs
another checkout for before/after numbers. `--profile` then runs one more child per scenario under
`node:inspector`'s CPU profiler (100 µs samples, `clientProfiler.net` off) and prints the top 20
functions by self time per role (main, unit, spect, tile; `other` = GC and program), each attributed
by its role's delivery frame on the sample's stack; it does not change the plain table and is
rejected with `--check`, `--loop` and `--inject-ms`.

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

The optional `ogario.v4.js` argument of overlayfx.js, cellcolors.js and malformed.js (and `--old`) is another
engine in one file, read like the benches' `--src` ([bench README](../bench/README.md#comparing-with-an-older-version-the-virtual-monolith-paths)).

## Test index

<!-- test-index:start -->
<!-- Generated by node developers/tools/verify.js --write-docs; do not edit by hand. -->

186 canonical tests (177 Node, 9 headless Chrome), from
`lib/test-entrypoints.ts` and `fixtures/features.json`. A test is named by its file name without the extension;
the link opens its source. "Chrome" tests run only with `verify.js --chrome` and in the release runs.

| Test | Features | Runs in | Header |
| --- | --- | --- | --- |
| [agarloader](agarloader.ts) | loaders, nopresence | Chrome | Legend Express loaders on agar.io in headless Chrome: the userscript (LMexpress/LMexpress.user.js) |
| [agartool](agartool.ts) | agartool | Node | AgarTool team (ogario/modules/agartool.js), the real module in a fake page, no network: |
| [analytics](analytics.ts) | analytics | Node | Analytics checks: aggregation, coach scoring, heatmap binning, objective generation and a |
| [anchorratchet](anchorratchet.ts) | architecture | Node | Text-anchor ratchet (T6): tests that cut code out of a source between two text anchors (calls of |
| [animskins](animskins.ts) | skins, app | Node | Legacy animated PNG skins (vanillaSkins): the frame scheduler of ogario/ogario.v4.js |
| [auditmedia](auditmedia.ts) | loaders | Node | Deleted / moved / re-encoded media: developers/audit/manifest.json must be complete and true. |
| [bench-dense](bench-dense.ts) | release only (no feature) | Node | Dense-scene jelly physics benchmark and harness. |
| [bench](bench.ts) | release only (no feature) | Chrome | Dense-world acceptance benchmark: the real client (ogario.v4.js renderFrame, jelly, WebGL and |
| [bot-update-check.test](bot-update-check.test.cts) | bots | Node | node:test, first case: native updater reads the response and follows relative redirects |
| [bots](bots.ts) | bots, sourcepaths | Node | Bot reliability tests: validates buffer helpers, URL regex, JSON guards, and |
| [boundaries](boundaries.ts) | architecture | Node | Dependency direction guard (owner plan "new 7", sections 2 and 12C: enforced module boundaries). |
| [cellcolors](cellcolors.ts) | render | Chrome | Cell colours from the server to the screen, with real code cut out of ogario/ogario.v4.js. |
| [cellindex](cellindex.ts) | world | Node | Cell list membership: every list a cell can be in (LM.cells, food, viruses, foodMulti, |
| [cellparsers](cellparsers.ts) | world | Node | Garix and Sigmally cell updates (opcode 16) with malformed packets, with the real parsers cut |
| [change-inventory](change-inventory.ts) | architecture | Node | Change inventory (developers/audit/inventory.ts changedFiles, used by developers/tools/verify.js |
| [chatunnamed](chatunnamed.ts) | world, sourcepaths, i18nenv | Node | Chat of Expanding Land players without a nick, with real code cut out of ogario/ogario.v4.js: |
| [claimremind](claimremind.ts) | shop, economy | Node | Expanding Land reward reminder bell (next to Claim All): with the bell |
| [clickfollow](clickfollow.ts) | mobile | Node | Spectate follows: always on, no option, no "Following ..." label, and they work from every |
| [cloudsettings](cloudsettings.ts) | settings | Node | Cloud settings (LMexpress.js SNEZOgarUpload / SNEZOgarDownload): the logged-in Google / Facebook |
| [copytools](copytools.ts) | hud, sourcepaths | Node | Copy tools panel (the scissors button #Cutnames, LMexpress StartEditGameNames): the real function |
| [coupling](coupling.ts) | architecture | Node | Call-time coupling between the parts of the game (dependency management D1). loadorder.js looks only |
| [csp](csp.ts) | csp | Node | Content Security Policy of the static site pages and the inline-handler ratchet (SEC-05). |
| [cspchrome](cspchrome.ts) | csp | Chrome | The pages with a Content Security Policy (csp.js PAGES) in headless Chrome (SEC-05): each is served from the |
| [deadhotkeys](deadhotkeys.ts) | hotkeys | Node | Hotkeys removed because nothing worked behind them: "Switch server \[public/private\]" (its |
| [deathrecap](deathrecap.ts) | deathrecap, i18nenv | Node | Death recap checks: step summarising, loss detection and attribution in ogario/modules/deathrecap.js. |
| [debugreport](debugreport.ts) | world, smalltools, sourcepaths | Node | "Copy debug info": one report for a bug report, with the real lmDebugReport / lmCopyDebugInfo of |
| [debugviewports](debugviewports.ts) | fullmap | Node | "Show viewports" (debug, top bar set-debug) and the Full Map tiles, with the real code cut out of |
| [deltaaddon](deltaaddon.ts) | loaders | Node | LMexpress/addons/LmAddonForDelta.user.js (the Legend addon for Delta) runs in a vm with a stub DOM, toastr, |
| [director](director.ts) | director | Node | Spectator director checks: runs ogario/modules/director.js in a vm. Part 1 uses only the pure |
| [discovery](discovery.ts) | discovery | Node | Discover features checks: runs ogario/modules/discovery.js in a vm without a document (only the |
| [dlfx](dlfx.ts) | dyinglight | Node | Dying Light effects (extras/dyinglight.js with the real LMEvents and \_spawnDeathBurst of |
| [dlphones](dlphones.ts) | dyinglight | Chrome | Dying Light on phones (915 x 412 and 412 x 915): the real extras/dyinglight.js in headless Chrome, |
| [dlreplay](dlreplay.ts) | dyinglight | Node | Dying Light in a Replay Studio replay (extras/dyinglight.js LMDyingLight.replayLook) with the real |
| [dlthreat](dlthreat.ts) | dyinglight | Node | Dying Light's threat level, judged by the real compareCells of ogario/ogario.v4.js in its own |
| [docs](docs.ts) | architecture, docs | Node | Documentation check (developer-docs D1): the Markdown files outside quarantine/, temp/, monitor/ and any |
| [doctor.test](doctor.test.cts) | types | Node | The toolchain doctor (developers/tools/doctor.js) and the toolchain resolution and source globs of |
| [domevents](domevents.ts) | architecture | Node | Page event registry (improvement EV-7: typed registry of the custom events Legend Mod dispatches). |
| [duplication](duplication.ts) | architecture | Node | Duplication detector (owner audit "new 6", QA-02, rule 18, DUP-12). It finds |
| [dyinglightassets](dyinglightassets.ts) | dyinglight | Node | Dying Light optimized assets: LMexpress/assets/icons/dyinglight/manifest.json must tell the truth about every file. |
| [dyinglightdirector](dyinglightdirector.ts) | dyinglight | Node | The Dying Light director (extras/dyinglight.js, the part after LMDyingLight) with the real |
| [economypanel](economypanel.ts) | economy | Node | Live Economy Panel (modules/economy/economy-panel.js with economy-helpers.js, rewards.js and |
| [editorial-news](editorial-news.ts) | public-site | Node | Fast, offline checks: no generated files are written and publication is simulated only. |
| [elidentity](elidentity.ts) | world | Node | Expanding Land cell identities: the server sends a cell's colour, skin and name only in the |
| [extension](extension.ts) | loaders | Node | Legend Express extension (LMexpress/extension/content.js): agar.io's own page is stopped at |
| [fblogin](fblogin.ts) | world | Node | Facebook login on agar.io's own servers (package AUTH-FB-LOGIN). The real engine/master/master-client.js |
| [frametime](frametime.ts) | render, settings | Node | FPS and frame time on the stats line: the stats switch showStatsFPS shows 'FPS: 60' by default; |
| [fullmapfood](fullmapfood.ts) | fullmap, differential, vmglobal | Node | Full Map / multibox food and per-connection cells, with the real code in a vm: the cell class |
| [fullmapgpu](fullmapgpu.ts) | fullmap | Node | Full Map on / off repeatedly: what the renderer holds on the GPU and for the debug viewports |
| [fullmaplifecycle](fullmaplifecycle.ts) | fullmap, vmglobal | Node | Full Map / multibox entity lifecycle and ghost cells, with the real code cut from ogario.v4.js: |
| [fullmaptwin](fullmaptwin.ts) | fullmap, vmglobal | Node | Live Full Map slice through the real multibox / Full Map hide step (lmMultiboxPositionTwin and the |
| [gameovershare](gameovershare.ts) | hud | Node | Game Over card Share / Download match card / invite link and the ?ref= pages, with the real code: |
| [gamepad](gamepad.ts) | hotkeys | Node | Gamepad checks: runs ogario/gamepad.js against simulated controllers (lifecycle, button map, |
| [generated](generated.ts) | architecture, types, i18n, expanding-land-tools | Node | Generated-artifact guard (owner plan "new 7", 12C: no change to a generated file instead of its |
| [ghostbench](ghostbench.ts) | release only (no feature) | Node | Full Map ghost-matcher density benchmark and harness (plain Node, no browser, no server). |
| [glbatch](glbatch.ts) | render | Chrome | Cell renderer check in headless Chrome (real GPU when Chrome has one). |
| [globals](globals.ts) | architecture | Node | Global names guard (owner plan "new 7", 12C: no unjustified new global). Every global a Legend Mod |
| [gltextstate](gltextstate.ts) | render | Node | Label raster size, per-frame label work and frame state of the real renderer (window.drawRender |
| [gridclear](gridclear.ts) | render | Node | Jelly point grid lifecycle (ogario/wasm\_quadtree.js, LM.clearJellyIndex in ogario/ogario.v4.js): |
| [helperowners](helperowners.ts) | architecture, shop, i18n | Node | One owner per shared helper (owner audit "new 6", rule 18): modules take the translation, |
| [hooks.test](hooks.test.cts) | hooks | Node | The local git hooks (developers/hooks/commit-msg, pre-commit and pre-push, developers/tools/hooks.js), each case |
| [hotkeysautosave](hotkeysautosave.ts) | hotkeys | Node | Hotkeys window auto-save: runs the real hotkeysSetup of ogario/ogario.v4.js with the real |
| [hotkeysrestore](hotkeysrestore.ts) | hotkeys | Node | Hotkeys brought back as they were: Multibox middle view (hk-middleMultiView) without a default key. |
| [hotpaths](hotpaths.ts) | render | Node | Per-frame and per-second hot paths in ogario.v4.js: |
| [htmlsinks](htmlsinks.ts) | security | Node | HTML sink ratchet (SEC-10a). Static, no browser: every first-party runtime source of LMexpress/, |
| [hudeditor](hudeditor.ts) | hudeditor | Node | HUD editor checks: runs ogario/modules/hudeditor.js in a vm with a stub localStorage and a tiny |
| [hudhelpers](hudhelpers.ts) | mergetimer, hud, i18nenv | Node | HUD helpers checks: the pure parts of ogario/modules/hudhelpers.js (direction smoothing, ratio and |
| [hudhide](hudhide.ts) | hud | Node | One HUD hide: Show/hide HUD (Alt+H) hides the whole HUD with the capture chip of the former |
| [hudscale](hudscale.ts) | hud | Node | HUD scale per screen: the real \_lmHudScaleLimit / \_lmHudScaleNow, Settings.setHudScale and the |
| [i18n](i18n.ts) | i18n | Node | Translations: the language packs (developers/i18n/src), the generated files, the runtime |
| [importlive](importlive.ts) | settings | Node | Import settings / cloud Download without reloading the page (owner, 2026-11-28), with the real |
| [index-evidence](index-evidence.ts) | architecture | Node | Git index evidence (developers/audit/inventory.ts parseIndexEvidence / readIndexEvidence, used by |
| [indexeddb-stores.test](indexeddb-stores.test.cts) | skins, resourceledger | Node | node:test, first case: opens LegendModSkinCache v3, upgrades pre-v3 stores, and drains queued skin/audio reads |
| [ingamespect](ingamespect.ts) | multibox | Node | In-game spectator toggle (hotkey hk-showIngameSpectator, top bar button set-ingameSpectator), with the |
| [jelly](jelly.ts) | render, differential | Node | Jelly physics collision index (ogario/wasm\_quadtree.js) and the jelly frame passes in |
| [jellycadence](jellycadence.ts) | render | Node | Jelly cadence (LM.jellyStepDue, LM.holdJellyCells, Cell.placeJellyPoints and the hold mode of |
| [knowledge-assistant](knowledge-assistant.ts) | public-site | Node | Focused deterministic checks for the public knowledge assistant. |
| [known-failures](known-failures.ts) | architecture | Node | Known failures of the node tests (fixtures/known-failures.json, lib/known-failures.ts), as run.js --node |
| [lbbots](lbbots.ts) | bots, director | Node | Settings \> HUD "Leaderboard: collapse repeated (bot) names" (lbHideBots, off by default), with the |
| [leagues](leagues.ts) | leagues | Node | Weekly Leagues (LMexpress/modules/leagues/): the My League banner shows the weekly tier of the |
| [legacyextras](legacyextras.ts) | loaders, dyinglight, sourcepaths | Node | Original Legend Mod extras, with the real code of extras/legendhelper.js, LMexpress/LMexpress.js |
| [legacypremium](legacypremium.ts) | shop | Node | Premium for the players of the builds before 2026-11-28, with the real functions cut out of |
| [libguard](libguard.ts) | loaders, vendor | Node | Library guard checks: the guard at the top of ogario/ogario.v4.js runs with jQuery but without |
| [lifecycle](lifecycle.ts) | architecture | Node | Resource lifecycle ratchet (LC-1) and timer ledger (PERF-08). Static, no browser: every first-party |
| [linesplit](linesplit.ts) | multibox | Node | Line split with the real code of ogario/ogario.v4.js and ogario/spect.js: a multibox unit keeps |
| [lmhooks](lmhooks.ts) | loaders | Node | Internal hook channel (event-driven EV-2): window.\_lmHooks of LMexpress/engine/core/boot/lib-guard.js, |
| [lmserver](lmserver.ts) | lmserver | Node | Legend Mod server (server/lm-server/server.js, generated from server.ts): the |
| [loader-contract](loader-contract.ts) | loaders | Node | Old LMexpress.html must keep the mandatory script order of play.html. |
| [loadorder](loadorder.ts) | architecture, shop, loaders | Node | Load-time dependency contract (owner audit "new 6", ARCH-01/02). From the order play.html |
| [mainflush](mainflush.ts) | multibox | Node | The main connection's world beside multibox / spectator units, the spawn gate across |
| [malformed](malformed.ts) | world | Node | Malformed world updates on agar.io / Expanding Land / private servers (the normal parser): |
| [mapborder](mapborder.ts) | world | Node | Map border (opcode 64) as the server sends it, in Node with the real code cut out of |
| [massformat](massformat.ts) | settings, app, hud | Node | Settings \> Mass \> Mass format in every place that shows a mass as text, with the real code: the |
| [mbdeath](mbdeath.ts) | multibox | Node | Multibox with the main player dead or paused, with the real code cut out of ogario/ogario.v4.js |
| [mboffscreen](mboffscreen.ts) | multibox, hud | Node | Multibox off-screen arrows (Settings \> Multibox, mbOffscreenArrows / mbOffscreenDistance), with the |
| [mbring](mbring.ts) | multibox | Node | The multibox ring, with the real code of ogario/ogario.v4.js (lmMultiboxRing with the real |
| [mbswap](mbswap.ts) | multibox | Node | LMEvents 'multiboxSwap' for every change of the multibox unit you control, with the real code cut |
| [mbtabtrace](mbtabtrace.ts) | multibox | Node | Developer-only #95 trace contract: no gameplay or network simulation. |
| [mbtwin](mbtwin.ts) | multibox, vmglobal | Node | Unit check of the multibox position twin rule (lmMultiboxPositionTwin in ogario.v4.js), run |
| [menufit](menufit.ts) | hud | Node | Main menu layout: the real \_lmMenuFitPlan from ogario/ogario.v4.js (run in a vm) for the window |
| [menuhudtaps](menuhudtaps.ts) | mobile | Chrome | Phones, main menu open: the button rows above the minimap (the .hud children LMexpress.js puts |
| [mergetimer](mergetimer.ts) | mergetimer, differential | Node | Merge timer checks: the real ogario/mergetimer.js (MergeTimerController, the one owner of the merge |
| [messaging](messaging.ts) | security | Node | Messaging and dynamic-code ratchet (SEC-10b). Static, no browser: the first-party runtime sources of |
| [minimaprows](minimaprows.ts) | mobile | Node | Phones: the button rows above the minimap (shortcuts, images, commands, scripts, administration: |
| [minimaptrail](minimaptrail.ts) | app | Node | Minimap trail (Settings \> Minimap, showMiniMapTrail) with the real code of ogario/ogario.v4.js: |
| [mobileeditor](mobileeditor.ts) | mobile | Node | Mobile control editor checks: the pure parts of LMmobile/LMmobile-editor.js (layout validation, |
| [mobilestatsping](mobilestatsping.ts) | mobile | Node | Phone compact stats (LMmobile.js compactStats): the ping dot shows the ping the desktop stats line |
| [nativeproto](nativeproto.ts) | world | Node | Native agar.io protobuf messages (opcode 102): the schemas in proto.decoder.js decode the |
| [nopresence](nopresence.ts) | nopresence | Node | Test browsers send no Player Monitor presence (lib/nopresence.js): the page script every Chrome test |
| [notifications](notifications.ts) | notifications, i18nenv | Node | Notification centre + sound mixer checks: runs ogario/modules/notifications.js in a vm |
| [opprings-state](opprings-state.ts) | world, render | Node | The opponent rings and the split ranges are drawn only while the player you control plays |
| [origins](origins.ts) | origins | Node | Trusted origins: every inline origin list equals its purpose in fixtures/trusted-origins.json, and the |
| [overlayfx](overlayfx.ts) | render, dyinglight | Node | Overlay marks above WebGL cells (teammate indicator, chat bubble, FB friend badge and |
| [packets](packets.ts) | world | Node | Truncated packet checks: the game packet handler (handleMessage in ogario/ogario.v4.js) |
| [phoneextras](phoneextras.ts) | mobile | Node | Phone extras brought back (LMmobile/LMmobile.js), with the real code in a vm: |
| [phonejoystick](phonejoystick.ts) | mobile | Node | Phone joystick Sensitivity slider and Response curve (LMmobile/LMmobile.js), with the real code |
| [pixibackend](pixibackend.ts) | render | Node | The PixiJS backends (#74 WP-B, R: PixiJS is the only game renderer): the backend chain of a page, |
| [pixiscene-deep](pixiscene-deep.ts) | render | Node | The slow part of the PixiJS renderer tests, split from pixiscene.ts (TEST-T7: pixiscene stays a quick |
| [pixiscene](pixiscene.ts) | render | Node | The PixiJS renderer (the only game renderer, #74 R): its backend choice, its load at boot, the |
| [playerkeys](playerkeys.ts) | app | Node | Player names used as keys: a nick, skin name or effect sender such as "constructor", |
| [playgate](playgate.ts) | multibox | Node | Play buttons wait for a working server, with the real code of ogario.v4.js (lmPlayBlockReason, |
| [plugins](plugins.ts) | plugins, sourcepaths | Node | Plugin manager and Lab checks (ogario/modules/plugins.js, ogario/modules/lab.js): plugin header |
| [potionquest](potionquest.ts) | world, economy | Node | Potion autobrew timer and the active quest ticker (core/economy/potions.js, core/economy/quests.js). The real |
| [practice](practice.ts) | practice, vmglobal | Node | Practice arena: simulation physics, determinism, scoring, personal best storage, and the |
| [privatepackets](privatepackets.ts) | world | Node | Malformed packets of the private-server protocols: Senpa (onMessage, its own reader), |
| [process-supervision](process-supervision.ts) | expanding-land-tools | Node | lib/process-supervision (the child supervision of the opt-in Expanding Land runners, #114 AH) with |
| [profiles](profiles.ts) | settings, i18nenv | Node | Settings presets, the settings export / import of the module configuration keys and the |
| [public-media.test](public-media.test.cts) | public-site | Node | node:test, first case: load/unload are idempotent and preserve source |
| [public-server-status.test](public-server-status.test.cts) | public-site | Node | node:test, first case: online, zero, optional fields, offline and malformed |
| [public-theme.test](public-theme.test.cts) | public-site | Node | node:test, first case: website preference follows OS until explicitly selected |
| [public-url-contract](public-url-contract.ts) | loaders | Node | Lightweight public URL regression tests; no Chrome or network required. |
| [publicapi](publicapi.ts) | architecture, loaders, plugins | Node | Public API contract (owner plan "new 7", 12: versioned public API contracts). Code outside the mod |
| [reconnect](reconnect.ts) | world | Node | Connection drops and replays (ogario/ogario.v4.js, ogario/ogario.v4.master.js): |
| [release-bump.test](release-bump.test.cts) | release | Node | The version step (developers/tools/release.js --bump, build-release G5) on a temporary copy of this checkout |
| [release-gate.test](release-gate.test.cts) | release | Node | The release gate (developers/tools/release.js --gate / --changelog, build-release G6), in temporary git |
| [release-identity](release-identity.ts) | loaders | Node | Release identity check: the version strings of one release agree with each other. |
| [renderbatch](renderbatch.ts) | render, differential | Node | Batching checks in Node (no browser). The shared code PixiJS draws with: the index lists of the |
| [replaydl](replaydl.ts) | replay | Node | Dying Light in recordings: what the recording keeps (window.\_lmRecDl in ogario/ogario.v4.js: |
| [replayload](replayload.ts) | replay | Node | Replay files and ?replay= links: size budgets (checked before anything big is allocated), |
| [replaymemory](replaymemory.ts) | replay | Node | Replay memory checks: only the latest game stays in memory (a new recording frees the older |
| [replaystudio](replaystudio.ts) | replay | Node | Replay Studio logic: packet times, bookmarks, clip cutting, .lm files and library entries. |
| [replayviews](replayviews.ts) | replay | Node | The Replays window (ogario/modules/replaystudio.js) is the one place for the recorded games: next to |
| [replaywindow](replaywindow.ts) | replay | Node | The Replays window frame (ogario/modules/replaystudio.js): no minimise button, and the window is |
| [repo-integrity](repo-integrity.ts) | loaders, vendor | Node | Repository integrity: no reference to a file that is not on the site. |
| [resourceledger](resourceledger.ts) | resourceledger | Node | Self-test of the resource ledgers (developers/tests/lib/resource-ledger.ts) and of the listener |
| [scantrick](scantrick.ts) | hotkeys | Node | Scan Trick with the real code of ogario/ogario.v4.js: it is only its key (hk-scanTrick), with |
| [secrets](secrets.ts) | architecture | Node | Secret scanning: no credential is committed to the repository (SEC-11). |
| [sendbounds](sendbounds.ts) | world, differential | Node | Outgoing and incoming packet bounds, byte for byte, with the real code cut out of |
| [serverlist](serverlist.ts) | director | Node | Server list (agar.io scan) counting checks: the helpers are taken from ogario/ogario.v4.js. |
| [settings](settings.ts) | architecture, settings | Node | Gameplay settings checks with the real code of ogario/ogario.v4.js: the settings schema |
| [settingsmerge](settingsmerge.ts) | settings | Node | Settings that became one choice, with the real code of ogario/ogario.v4.js: |
| [shopentry](shopentry.ts) | shop | Node | Regression tests for shop entry points & validation hardening: |
| [shortcutrows](shortcutrows.ts) | mobile | Node | Shortcut bar rows above the minimap (LMexpress.js, legacy, kept as they were) |
| [skinbanks](skinbanks.ts) | render, skins | Chrome | More than 128 skins on screen: the WebGL skin texture array holds 128 skins; when every layer |
| [skincache](skincache.ts) | render, skins, app | Node | Skin cache checks: the WebGL skin layer reuse (least recently drawn layer, never one drawn in |
| [skinqueue](skinqueue.ts) | skins | Chrome | Skin queue checks: the frame budget the skin canvases (application.\_lmSkinJobsSchedule) and the |
| [skinresolver](skinresolver.ts) | skins, app, differential | Node | Skin asset resolver (ogario/skinresolver.js) and its registry (ogario/skinregistry.js, generated |
| [skintoggles](skintoggles.ts) | skins, app, i18nenv | Node | The skin options do what their labels say, in every combination, by the settings switch and by |
| [smalltools](smalltools.ts) | smalltools, accessibility, i18nenv | Node | Small tools and accessibility: the key check, debug info redaction, radial sector choice |
| [soak](soak.ts) | multibox, fullmap, world, deathrecap, resourceledger | Node | Short soak (a few seconds instead of an hour of play): the real code is put through many rounds |
| [spawnburst](spawnburst.ts) | render | Node | Spawn burst (ogario.v4.js drawRender): startSpawnBurst is the presentation-only primitive (any |
| [specialskins](specialskins.ts) | skins, app | Node | The 10 s special-effect skin heartbeat (repeatSendingSpecialSkins in ogario/ogario.v4.js), taken |
| [spectcoords](spectcoords.ts) | multibox | Node | Spectator / multibox coordinates (ogario/spect.js): the transform contract |
| [splitmacros](splitmacros.ts) | hotkeys | Node | Built-in split macros (\_lmSplitRun in ogario/ogario.v4.js): the old timing when nothing stalls, |
| [statehooks](statehooks.ts) | loaders | Node | State owners with change hooks (event-driven EV-6). Free spectate (EVT-6b): lmSetFreeSpectate of |
| [teamscale](teamscale.ts) | world | Node | Team positions (relay opcode 30) and waves (opcode 45) between two agar.io connections with |
| [teamskins](teamskins.ts) | skins, app | Node | Teammates' custom skins on their cells: a name skin (the "bait" flag) never replaces a skin |
| [test-budgets](test-budgets.ts) | architecture | Node | The per-test time limits (fixtures/test-budgets.json, lib/test-budgets.ts) of run.js --node and |
| [test-entrypoints.test](test-entrypoints.test.cts) | architecture | Node | The node test identity of run.js --node and developers/tools/verify.js (lib/test-entrypoints.ts): |
| [textskin](textskin.ts) | render, skins, app | Node | WebGL text texture and skin canvas checks: the text cache byte budget and trim (lmTextTexBudget, |
| [themebridge](themebridge.ts) | settings, sourcepaths | Node | Theme bridge checks: lib/lm-theme-bridge.js runs against a stub page. Messages are accepted |
| [themepreview](themepreview.ts) | themeworkshop | Node | Theme Workshop preview against newer changes: ogario/modules/themeworkshop.js runs in a vm with |
| [themesettings](themesettings.ts) | settings | Node | Theme settings checks with the real code of ogario/ogario.v4.js and its modules: the theme |
| [themeworkshop](themeworkshop.ts) | themeworkshop | Node | Theme workshop checks: package validation (malicious and oversized input), export / import |
| [thirdparty](thirdparty.ts) | thirdparty | Node | Third-party scripts are pinned (SEC-03). |
| [timealive](timealive.ts) | app | Node | Time alive (Settings \> Stats "Time alive"): from the first own cell to the moment none is left, |
| [toolstab](toolstab.ts) | settings | Node | The Tools tab buttons that became settings, with the real code of ogario/ogario.v4.js and |
| [unsafetypes](unsafetypes.ts) | architecture, types | Node | Unsafe types guard (owner architecture plan, typed contracts). In the files the type checks read |
| [userscriptapi](userscriptapi.ts) | loaders | Node | Userscript API contract at run time: the public userscripts of ExampleScripts/ (libLM.user.js, |
| [vendor](vendor.ts) | loaders, vendor | Node | Vendor manifest check (developers/audit/vendor.json): every third-party file Legend Mod serves is listed |
| [videoskins](videoskins.ts) | skins, app | Node | Unit check of the video skins scheduler (lmVideoSkinRegistry in ogario.v4.js): one play() |
| [viewbounds](viewbounds.ts) | render | Node | Opponent colours and split range rings are judged against this frame's view: the world frame |
| [voicechat](voicechat.ts) | loaders | Node | LMexpress/addons/Voicechat.user.js (vanilla agar.io voice button) opens the same talky.io room as |
| [waves](waves.ts) | world | Node | Team waves (relay opcode 45) between Legend Mod and Delta, with real code cut out of |
| [weightcamera](weightcamera.ts) | render, vmglobal | Node | Camera on the centre of mass (Settings \> Zoom, centerWeightCamera) with the real code of |
| [winstack](winstack.ts) | winstack | Node | Window stacking order (ogario/modules/winstack.js), run in a vm with a tiny document stub. |
| [x16sound](x16sound.ts) | multibox, sourcepaths | Node | Settings \> Sounds "Sound at 16 pieces" / "back below 16" (x16Sound / non16Sound, off by default) |
| [zoomlevels](zoomlevels.ts) | hotkeys | Node | Zoom level hotkeys: the real ogario/hotkeysCommand.js and the real loadHotkeys of ogario.v4.js in a vm. |
<!-- test-index:end -->
