# Legend Express extension release procedure

## Release identity

The extension manifest and generated Chromium/Firefox ZIPs are the repository package version. The live Chrome Web Store version is a separate release channel. Do not equate the game build (play.html's script query version), userscript version, repository extension version, and approved store version.

- Candidate: 1.9.1. Preserve the existing Chrome Web Store item and original icon16.png, icon48.png and icon128.png.
- The in-game notification in LMexpress/modules/boot/version.js tracks the actual public Chrome Web Store version, 1.8.1, verified from the official public CRX manifest on 2026-12-01. It links to the existing store item, not the repository ZIP, and never prompts a newer unpacked build to downgrade. Do not advance the threshold to 1.9.1 until Google actually publishes that version. Verify the approved release again in the dashboard and public CRX.
- Chrome and Firefox use one source directory: LMexpress/extension. Generate both archives with node developers/extension-zip.js. Do not edit the archives directly.
- The shared loader bootstrap is generated from developers/loader/shared.js; edit it there, not inside the generated markers. Changes outside those markers are extension-specific.
- No new browser permissions, store IDs, or workflow changes are required by the 1.9.1 fixes.

## Store review gate

Chrome's Manifest V3 requirements generally prohibit remotely hosted executable code. Google describes a limited exception for contexts isolated from extension APIs, but whether this specific architecture qualifies has not been determined. Review the current policy and the actual extension behavior, rather than assuming that a previous approval applies to a new version.

Official references:
- https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements
- https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
- https://developer.chrome.com/docs/webstore/program-policies/policies

Current architecture: background.js fetches public HTML from approved endpoints; content.js passes the page to writer.js in the agar.io MAIN world, where document.open/write replaces the document. play.html loads executable scripts from the Legend Mod website. The extension's own background and isolated-world scripts are packaged, but the game code is not. Remote page execution must be disclosed to reviewers. Do not disguise remotely hosted code, add permissions to get around review, or claim the package is store-compliant until confirmed. If the architecture is not accepted, plan an explicitly reviewed packaged-code migration with a separate compatibility test pass; do not silently replace the existing game loader.

The indexed public listing and a fresh public CRX download from Google on 2026-12-01 both identify version 1.8.1. The developer dashboard is still required to manage publication. Check current feature claims, screenshots, support URL and all data-use disclosures. The extension adapter stores preferences and cached HTML locally, but the loaded game communicates with its services. The public privacy policy describes presence data, server IP/approximate location, session history, and optional name sharing. Do not state that the complete product processes no data merely because extension storage is local. Confirm accurate disclosures for the actual packaged and loaded behavior.

## Focused release checks

- Syntax check changed JavaScript and run node developers/tests/extension.js. Use the existing loader-contract test only when relevant shared loader or version-notice code changes. Check the original icon files against master; inspect the archive manifests and verify all packaged file contents.
- In an isolated test browser profile, load the unpacked candidate; confirm the popup version, logo, toggle, localization and links. Verify a fresh agar.io load, query/hash launch links, disabling and re-enabling, reloads, concurrent tabs, extension + userscript ownership, and an extension update with an existing game tab.
- With browser devtools, inspect sessionStorage lmx-boot, verify no duplicate game runtime and no unexpected extension errors. Simulate an unavailable public page, slow download, valid cache, corrupt cache, storage denial, missing callbacks and failed initialization. Confirm that late callbacks do not overwrite a completed page and that cache recovery is bounded. READY means the initializer signal was received, not that every gameplay feature is validated.
- Smoke-test normal supported gameplay, authentication, settings persistence, Multibox and Full Map only as appropriate for the supported environment. Do not claim real-browser verification based solely on VM mocks.
- Check browser compatibility separately for Chromium and Firefox, including MAIN-world writer behavior and network-rule support. Firefox ZIP is a repository test package, not proof of signing or store publication.
- Submit only through the existing store item after policy and privacy review; verify actual approved version, then update public release notices and documentation. Do not publish from an unverified development branch or change the store version threshold prematurely.

## Outstanding review

The extension uses remote HTML/code and has a MAIN-world DOM event writer; those are architecture-level review topics, not fixed by narrower fetch allowlists. The legacy captcha helper and broader game messaging code require their own review; this release does not change those flows. The browser test matrix and store review are not completed by automated Node regression tests. No production merge or store upload is implied by a branch push.


## Verification record (2026-12-01)

- Repository package 1.9.1; game entry point 3.709; official public Chrome update-service CRX 1.8.1. The notice follows the published store version and points to the existing store item.
- 159 focused extension checks passed. Loader-contract checks and generated-language consistency (851 files) passed. Both ZIPs contain 28 files; archived files match the source (Firefox uses its generated platform manifest). The original 16, 48 and 128 pixel icons are unchanged.
- Chromium 153.0.8010.12: the extension loaded, the popup reported 1.9.1, the 48-pixel icon loaded, and the real game reached READY in 5.354 s. No page-script exceptions were captured.
- Chrome for Testing 158.0.8127.88, extracted final Chromium ZIP: popup version and icon verified; the real 44 x 22 pixel checkbox correctly disabled and re-enabled the legend_page ruleset. Game startup reached READY in 5.365 s; LMstarted, menu and canvas were present, with no captured page-script exceptions. The guest button was disabled at the sampled instant; player spawning was not verified.
- Firefox 161.0, temporary installation of final Firefox ZIP: READY in 5.804 s, LMstarted, menu and canvas present. A subsequent sample showed an open Agar.io WebSocket and enabled guest control. The test did not establish a successful guest click or player spawn (zero owned cells, not playing). Firefox signing and store distribution are not verified.
- The browser tests used temporary profiles and did not modify the owner's normal browser profile. These results establish packaged installation/startup, not full authentication, gameplay, Multibox or Full Map parity.
- The repository update and Chrome Web Store update are separate. The remaining store review requires a valid developer-dashboard session and confirmation that remote MAIN-world game execution qualifies under the current Manifest V3 policy. Do not represent repository publication as store approval.

## Store listing draft (pending review)

Short description: Legend Mod browser adapter for Agar.io with customizable controls, skins, themes and gameplay tools.

Long description: Legend Express loads the Legend Mod client on Agar.io. The popup provides a single enable switch and links to the official project resources. Version 1.9.1 improves startup recovery, validates the requested public pages, bounds failed retries, and synchronizes extension network rules and preferences. Game features depend on the remotely maintained client and supported server. Refer to the privacy policy for information processed by the loaded game. This is an independent community client, not an official Miniclip product.

Reviewer notes: disclose the exact public HTML fetch endpoints, the packaged service worker and content scripts, the MAIN-world document replacement and the remotely loaded game scripts. Review the existing permissions and the game's data handling against the current store form; do not certify compliance based on this draft or previous approval. Submit only through the existing item after the policy and gameplay gates are resolved.


## Follow-up live gameplay verification (2026-12-01)

- Firefox 161.0, installed from the final 1.9.1 Firefox ZIP in a temporary profile: the first guest test was obstructed by the existing FFA promotion and then the first-run language dialog. Their normal UI controls (CloseLMPromoLegendFFA and lm-lang-first-ok) were used, without suppressing or removing the dialogs by script.
- After those actions, the official Agar.io socket was open (readyState 1), guest Play was enabled and physically reachable, and the normal WebDriver button click succeeded. The server returned one owned cell and legendmod.play became true. After a normal mouse movement, the connection remained open and the player still owned one cell. This closes the basic live Firefox guest gameplay check. It is not a full authentication or Multibox/Full Map parity test.
- Chrome for Testing 158.0.8127.88, extracted final Chromium ZIP: early startup reached READY at 5.486 s, both normal first-run dialogs were dismissed, and no page-script exceptions were captured. The selected official Agar.io socket closed (readyState 3), and the existing play gate reported pkg.playdis.closed. No player was spawned. Chromium 153 separately reached READY but also experienced a closed socket after dismissing the promotion. This does not establish a Chrome-specific extension defect or prove that Chrome gameplay is fully working. Do not force-enable Play, bypass verification, or repeatedly attempt automated joins. Recheck a normal Chrome guest session with a healthy server connection.
- No game engine or extension source changes were necessary to resolve the Firefox interaction problem. Existing 159 extension checks, package hashes, and original icon verification remain valid for the unchanged archives.

## Store submission worksheet

Existing item: nmkhchnpjlcnicfchpkhckidmmmondja. Candidate: 1.9.1. Last verified published version: 1.8.1. The repository master branch contains the candidate; store publication is separate.

Single purpose: load the independent Legend Mod client on Agar.io and provide its enable switch and client-related controls.

Permission explanations for reviewer confirmation:
- storage: persist the enable preference, language selection and last valid public HTML release on the device.
- declarativeNetRequest: apply the existing Legend page routing and content-type rules, and the existing compatible-server WebSocket Origin rules. Explain the origin modifications explicitly and verify that the affected services permit this use.
- https://agar.io/*: document-start scripts, page takeover, and existing routing rules.
- https://www.legendmod.ml/* and https://jimboy3100.github.io/*: existing public Legend Mod page fetch allowlist; the worker restricts fetches to play.html and the existing helper page. Review whether the unused fallback origin permission can be reduced in a separately tested revision.
- Sigmally, Senpa and mi.com host permissions: existing network header rule scope; no new permissions were added in 1.9.1. Do not claim these hosts are part of the actual content-script match list.

Remote-code declaration: Yes, the packaged adapter downloads public HTML and writes it into Agar.io's MAIN world, where remote Legend Mod game scripts execute. Explain the exact architecture and source URLs. Do not assert the isolated-context exemption without confirmation. Google requires the full functionality to be discernible and compliance with data policies. Review references: https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements and https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code.

Privacy review: the adapter's local cache/preferences and the loaded game's network activity are distinct. The current public policy describes presence data (nickname, server, clan tag, account identifiers, level, playing status, skin URL), IP-derived approximate location, session history, and opt-in names. Confirm all applicable store categories, authentication-related disclosures, retention and deletion handling against actual implementation. Do not submit a blanket no-data declaration for the loaded product. Firefox's generated data_collection_permissions declaration also requires separate review before signed distribution.

Developer-dashboard procedure:
1. Sign in to the authorized publisher account at https://chrome.google.com/webstore/devconsole (Google requires two-step verification).
2. Open the existing item, not a new listing. Verify the currently published version and any pending draft or review.
3. After the remaining Chrome gameplay and compliance gates are satisfied, upload LMexpress/LegendExpressExtension.zip in Package, update the listing metadata and accurately complete Privacy practices including remote-code disclosure.
4. Submit for review. Google review and actual publication are separate events; record the dashboard outcome. See https://developer.chrome.com/docs/webstore/update.
5. Verify the newly published CRX manifest through the public extension update service; only then advance LMX_LATEST.extension and publishedChromeVersion in knowledge/extension.json, with the verified date.

The current session has no authenticated developer-dashboard access or configured publishing credentials. Do not claim submission or approval. No user passwords, session cookies or two-factor codes should be placed in repository files or chat.


### Concurrent boot/reconnect revision recheck

After the preceding live tests, master advanced to 5d470190a (including c7679a12f and 68661f052). Both candidate archives changed while retaining version 1.9.1. The revised shared loader requires LM.boot.initState === "ready" rather than merely the presence of the initializer. The new reconnect diagnostics and boot changes are retained without modification.

- Revised extension tests: 162/162; loader-contract checks passed. Both archives contain 28 files and match the current source, with the expected Firefox manifest transformation. The three original extension icons are unchanged. Public play.html, LMexpress/LMexpress.js and modules/boot/init.js returned HTTP 200 and matched the local source after line-ending normalization.
- Revised Chromium ZIP SHA-256: FF8C5454259A79C9F51E502F62DD0C69EC23673953C03F5BA592034FEC11ACB3.
- Revised Firefox ZIP SHA-256: 2847BBC6C6066898D1E15AF6F3B90FA6A6BE3026F764B4CB208604C3F09E0EDF.
- A fresh Firefox guest session with the revised ZIP spawned one cell and remained alive after normal mouse movement. The new readiness diagnostic reported failed/missing in that particular session despite gameplay. A separate fresh Firefox startup on the same revised package reached ready/ok in 8.393 s with no initError or requiredFailed. The failure was not reproduced in that second startup. Treat the intermittent initialization discrepancy as open; do not conclude the new readiness state machine is fully validated from separate successful startup and gameplay samples.
- Revised Chromium startup reached ready/ok in 7.829 s, no initError/requiredFailed and no captured page-script exceptions. Full Chrome guest spawning on the revised ZIP remains unverified. Store submission and publication still require authorized dashboard access and policy review.


### Readiness failure diagnostics update

The shared loader now emits a fixed failure category via data-lmx-init-reason before dispatching lmx-init-missing. Both adapters read the same allowlisted categories: required module failed, init state failed, init module failed, init readiness timeout, init threw, init unavailable. Older pages without a valid category still report init missing. Arbitrary page-supplied strings are not persisted; the detailed exception stays in the page console. This preserves existing events and success criteria. It improves investigation of the intermittent Firefox diagnostic but does not establish its root cause or constitute a fix to initialization itself.

165 extension regression checks and the loader-contract checks passed. Shared generated regions were rebuilt using the existing generator; both extension ZIPs were rebuilt. A new complete browser gameplay test is still required on the exact final candidate.

### Distribution policy decision

Chrome's published MV3 requirements allow certain isolated execution contexts, but the current remote MAIN-world loader requires a specific review. Mozilla's published add-on policies separately require self-contained code and accurate data transmission disclosure/consent. Temporary Firefox installation and successful gameplay do not establish eligibility for signed distribution. The current Firefox manifest declares required data collection as none; do not rely on that declaration for distribution until the loaded game's data flows and consent requirements have been reviewed. Do not silently change the declaration without implementing any required consent behaviour.

Official references: https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements ; https://extensionworkshop.com/documentation/publish/add-on-policies/ ; https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/ . If the remote-loader model cannot be approved, migrate the executable dependency graph to packaged, reviewed code through an explicitly planned compatibility migration. Do not disguise remote execution or treat a signed manifest as proof of approval.


### Popup visual refresh

The existing popup was restyled using its original icon48.png, a compact 332px navy/teal layout, a prominent Play action, lower-priority resource links, local SVG glyphs, accessible focus and reduced-motion/forced-colour CSS. The real enable switch, four original link destinations and saved-preference behaviour remain unchanged. The status shows the saved extension preference, not the live game or server connection. Loading, saving and unavailable states are distinct; failed writes restore the last saved value and show an error. The actual manifest version remains visible. New status texts use the canonical lmx translation area and the existing English fallback until a translation pass.

Visual verification used the actual unpacked extension in a temporary Chromium profile (popup only, no game automation). All 16 locale layouts fit the 332px width without horizontal overflow (445-464px tall before the reload hint); Arabic RTL, original 48px logo, keyboard Space toggle and mouse re-enable passed. No popup script exceptions were captured. 167 focused extension checks, strict popup TypeScript check and translation generation checks passed. This is a popup refresh, not an additional live gameplay or store approval result.


### Compact professional popup refinement

The popup now groups the saved-preference switch and contextual launch action in one control panel. A compact subtitle replaces the long promotional paragraph (the original description remains in the translation source), website and GitHub links share a quiet resource panel, and the support link uses neutral wording. All four original destinations are native links with safe new-tab attributes. The primary launch action says Play now only when the saved preference is enabled; otherwise it says Open Agar.io and uses neutral styling. Pending saves clear obsolete feedback. The original logo files and manifest identity are unchanged. No new permissions, dependencies, game logic or external graphical resources were added. New English labels use the existing translation fallback convention.

Focused visual verification: the actual popup in an isolated Chromium profile measured 340 x 391 px in all 16 language layouts without horizontal overflow, compared with 332 x 445?464 px previously. The 260px viewport also had no horizontal overflow. Keyboard Space toggled off, displayed the neutral launch action and reload hint, and a mouse toggle restored Play now. No popup script exceptions were captured. 168 extension checks, strict popup TypeScript check, translation generation and syntax checks passed. This is a popup refinement; it does not close the remaining gameplay or store approval gates.


### Appearance and localization polish

The popup now follows the browser's preferred light or dark colour scheme using CSS media queries, with a coordinated palette for all controls, status indicators and focus outlines. The dark appearance remains navy/teal. The existing eight popup labels were translated into the other 15 supported languages through the canonical translation merge workflow (120 translated strings). The generated game and extension language files are synchronized. Status markers have distinct shapes for enabled, disabled, pending and error states; text remains the primary indicator. All action targets now have at least 44px height. The original logo, manifest, destinations and game/loader code are unchanged.

Focused verification: 169 extension checks passed, including complete translation coverage of visible popup strings. All 32 combinations of theme and language rendered at 340 x 397 px without horizontal overflow in an isolated Chromium popup test. Keyboard/mouse switching passed in both themes; no script exceptions were captured. A 260px viewport also fit without horizontal overflow. Both packages retain the 1.9.1 candidate version. These results do not close the outstanding gameplay or store approval requirements.


### Final visual detailing and accessibility

The popup now uses the original 48px logo with the existing 128px variant selected by srcset on higher-density displays. The logo files are unchanged. The header and support footer have subtle separators; resource icons use matching small surfaces; the version label, text hierarchy, focus and hover treatments are refined. Relative text sizes respect the browser's default font size. High-contrast mode retains distinct state shapes and visible controls; RTL external-link arrows mirror. No additional links, permissions, dependencies or executable behaviour were introduced.

169 existing extension checks passed. In an isolated Chromium popup test at 2x display density, all 32 theme/locale combinations rendered at 344 x 417 CSS px with zero horizontal overflow or captured script exceptions; the existing icon128.png was selected, and all controls measured at least 44 CSS px high. A Bulgarian layout at 260px width with 150% root text size had no horizontal overflow (717px tall, so vertical scrolling is needed at smaller viewport heights). Forced-colours mode rendered enabled and disabled states and passed keyboard and mouse toggle checks. Both packages retain version 1.9.1. Gameplay and store-approval gates are unchanged.


### Popup interaction polish

The launch link is temporarily non-navigable while the popup reads or writes its enabled preference (the href is removed, with aria-disabled and a quiet pending appearance). This prevents navigation during the storage operation without changing the existing background routing or claiming that network rules are already synchronized. A small status spinner respects reduced-motion preferences. Preference reads and writes have a five-second UI deadline; late callbacks cannot overwrite a settled operation. If the result is unknown, the switch remains unavailable with a neutral presentation and the ordinary Open Agar.io link returns. Reopening the popup reads the current preference again. Reported write errors still restore the last confirmed value. No new strings, dependencies, permissions, game changes or external resources were introduced.

172 focused extension checks and strict popup TypeScript verification passed, including missing read/write responses and late callback handling. The earlier real-browser theme, text-scaling and locale layout results remain the baseline; no additional browser run was performed for this incremental patch under the repository's focused-test policy. Gameplay and store-approval gates are unchanged.


### Confirmed popup routing state

The popup now uses the existing background worker's serialized syncRules operation when opened and after saving the enabled preference. A successful storage callback alone no longer unlocks the launch link. The worker's returned on value controls the displayed state; failed synchronization displays the existing unavailable state and a neutral Open Agar.io fallback, and a competing preference update is displayed as the actual confirmed value with an error hint. The five-second popup deadline and late-response protection remain in effect. Only the authenticated extension popup URL gains permission to request syncRules; the fetch operation remains restricted to the existing Agar.io content-script sender. No new browser permission, state store, network-rule implementation, translation or dependency was added. The existing background storage-change listener remains responsible for changes outside the popup.

179 focused extension checks passed (seven added), as did strict TypeScript verification of the popup and background worker and syntax checks. The new checks cover pending rule confirmation, rejected rules, competing preferences, late storage responses and the restricted popup sender. This verifies the worker/popup contract with simulated browser APIs; no new real-browser or gameplay run was performed under the focused-test policy. A fresh browser verification of this candidate and store approval remain outstanding.


### Popup recovery and external preference changes

The popup now observes actual local enabled preference changes while open, without polling. A revision guard prevents a worker response from settling the interface if a newer storage notification arrived during synchronization; reconfirmation uses the original five-second deadline. Identical and unrelated storage notifications are ignored. The existing translated Try again action appears only when the preference is unavailable, and performs a fresh ruleset synchronization without rewriting the saved preference. Duplicate clicks during recovery are ignored. The launch link is initially non-navigable in the HTML itself, removing the pre-initialization navigation window; confirmed state restores the original Agar.io destination. The existing neutral Open Agar.io fallback remains available after an error. No new permissions, dependencies, translations or game functionality were introduced.

189 focused extension checks passed, including seven new checks for external preference changes, stale acknowledgments and recovery. Strict popup TypeScript and syntax verification passed. Browser APIs were simulated in these checks; a new live browser run was not performed, in keeping with the focused-testing policy. Store approval and final live gameplay validation remain outstanding.


### Background routing queue recovery

The existing serialized syncLegendRules operation now bounds the side-effect-free preference read to three seconds, discards late read callbacks before they can issue a rule update, and catches synchronous storage and rule API exceptions (including a rule API exception inside an asynchronous storage callback). No duplicate queue or alternate routing implementation is introduced. Rule mutations still serialize until the browser acknowledges them: timing out an unacknowledged mutation and starting another one could allow an older write to overwrite a newer write. The popup and content adapter retain their independent response deadlines. If a browser never acknowledges a rule mutation, the queue can still remain blocked until the operation completes or the background context restarts; this is deliberately not treated as a successful synchronization.

195 focused extension checks passed, including six new checks for stalled reads, late reads, recovery and API exceptions. Changed JavaScript syntax and strict TypeScript verification passed. Browser APIs were simulated; no extra browser automation or workflow was run. Existing visual design, translations, icons, manifest and game loader remain unchanged. Live gameplay and store review gates remain open.


### Restricted-storage reload recovery

The content adapter now verifies that the switch mirror was actually persisted before relying on it for automatic reloads. The existing per-tab reload guard also verifies its own write and fails closed if session storage is denied or silently discards the marker. A stopped page with an unavailable off-switch mirror or a blocked redirect guard shows the existing localized recovery page rather than repeatedly reloading or remaining blank. Turning on with unavailable persistence uses the existing guarded late-start path instead of repeatedly reloading. The existing late-start compatibility trade-off remains: a page may already have run some of its scripts. The normal persisted-switch path, shared loader, game source, popup, permissions and icons are unchanged.

201 focused extension checks passed, including six additional restricted-storage regression checks; changed JavaScript syntax checks passed. Both packages were regenerated using the existing packaging tool. These checks simulate browser APIs; no new live-browser or gameplay run was performed under the focused-test policy. The MAIN-world writer acknowledgement behaviour and final browser/store verification remain separate release-review items.


### Page writer acknowledgement and failure handling

The existing MAIN-world writer still claims the synchronous lmx-write-page event before replacing the document, but only publishes data-lmx-write-result=ok after document.open(), document.write() and document.close() return. The isolated adapter clears an old acknowledgement before dispatch and requires a fresh acknowledgement if the request was claimed. A claimed but unconfirmed write is never repeated in the isolated world: the original write may have partially completed. The isolated fallback remains available when no writer claims the request. Both paths record extension-page-write-failed on a thrown or unconfirmed replacement. Initial takeover failure aborts before download; a failed final replacement does not arm the readiness watchdog. The writer listener is restored after successful and failed operations.

This attribute is a diagnostic handshake between two scripts sharing the page DOM, not an authentication or security boundary. The adapter reports failure in the boot diagnostic and console without attempting a second destructive write to display an error page; a partially replaced document can therefore still require a manual reload. A mixed old/new writer pair in a tab left open during an extension update may require a fresh navigation. The normal matching-package Firefox MAIN-world mechanism is preserved at source level, but must be confirmed in a real browser before distribution.

207 focused extension checks passed, including six added checks covering the actual writer, unacknowledged writes, isolated fallback exceptions and readiness handling. Changed JavaScript syntax and strict writer TypeScript checks passed. Both packages retain version 1.9.1. No extra browser automation was performed under the focused-test policy. Final live Chrome and Firefox verification and store approval remain open.


### Final candidate browser startup verification

Release-gate check on 1fd54c351 (extension source and ZIPs unchanged from 6310b4610). Actual packaged files were used in isolated temporary profiles. Chromium 153 (Playwright bundled Chromium, not the branded Chrome 158 binary): popup 1.9.1 loaded without captured popup exceptions; ordinary switch clicks disabled legend_page (sigmally_origin remained) and re-enabled it. Fresh Agar.io navigation reached ROUTING 0 ms, TAKEOVER 1 ms, LOADING 11 ms, INITIALIZING 898 ms, READY 5411 ms, network source; observation at 6.17 s. LM.boot.initState=ready, data-lmx-init=ok, no initError/requiredFailed and no captured page-script exceptions. Firefox 161.0: temporary install of exact Firefox ZIP, addon legend-express@legendmod.ml; ROUTING 0 ms, TAKEOVER 1 ms, LOADING 27 ms, INITIALIZING 685 ms, READY 6056 ms, network source; observation at 6.84 s. LM.boot.initState=ready, data-lmx-init=ok, no initError/requiredFailed. This is positive evidence for the new document replacement acknowledgement in both engines; it is not exhaustive compatibility or failure-path testing.

After ordinary first-run dialog handling and a short observation, both game sockets reported readyState=3, play=false and zero owned cells. No spawn was attempted with a closed socket; no challenges or play gates were bypassed. The cause of the closed connection was not established. Prior successful Firefox gameplay remains historical evidence only, not a pass on these exact archives. Branded Chrome gameplay, current-candidate Firefox gameplay, signing and store review remain open. No source changes, added tests, new workflows or dependencies were necessary for this release-gate check.

Exact package SHA-256: Chromium 0f7533cd2cb1fc8d91ea306f0b4c1f4ce1cba7f9eb40b4aae1a36fe154928d8e; Firefox ab7be75ae7868b7d81aa7182529686eeb40b1b71dc2dc4e2ce776004b6b53416.


### Official Agar.io connection failure investigation

On production revision d0ce6fb9b, a single fresh packaged Chromium 153 session captured the existing connection diagnostics. Game boot reached ready. Two official Agar.io game socket attempts closed abnormally with code 1006 before open, phase=connecting, seq=1 and seq=2, no opcode-241 key and no login. The state history was connecting > closing > connecting > closing > reconnect-wait; master._unexpectedFails=2 and _lmFindGaveUp=false. A fetch also reported net::ERR_ABORTED, without evidence that it caused the socket failure. No player spawn was attempted. This localizes the observed game failure to connection establishment before application-level handshake; it does not identify a transport, server, proxy or policy root cause.

Source inspection: LMexpress/extension/rules_legend.json matches HTTP(S) frame navigation only; rules_sigmally.json matches WebSockets for Sigmally, Senpa and mi.com, not official Agar.io game endpoints. LMexpress/engine/core/world/ws-client.js creates the normal WebSocket and uses sequence/socket identity guards and the existing reconnect state machine. No evidence supports changing the protocol handshake or routing rules to fix this observation.

A separate clean Chromium 153 control with no extension navigated normally to https://agar.io/ and returned the title ERROR: The request could not be satisfied, with no WebSocket created during the observation. This makes the control inconclusive for gameplay parity and establishes a separate access failure in this test environment; it does not prove the exact cause of the mod socket closures. Do not circumvent access controls or force Play. A normal browser/network that can access the official game is needed for comparative gameplay acceptance. Capture the ordinary browser's WebSocket upgrade status and safe close-phase diagnostic if it still fails; redact full URLs, tokens, cookies and keys. No executable source, packages or tests changed in this investigation. The 207 existing focused checks and prior successful startup evidence remain applicable; full gameplay and store review gates remain open.


### Distribution disclosure audit (2026-12-01)

Reviewed the current Chrome MV3 requirements and Mozilla Add-on Policies (including Firefox's built-in data consent guidance). Chrome generally requires self-contained executable logic, with a limited exception for contexts isolated from extension APIs subject to full functionality and data review. Mozilla requires self-contained code and accurate data transmission disclosure/control. Neither temporary installation nor prior store approval establishes that the current remote MAIN-world loader qualifies. References: https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements ; https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code ; https://extensionworkshop.com/documentation/publish/add-on-policies/ ; https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/ .

Confirmed discrepancy corrected in privacy.html and the canonical site-privacy translation area: the extension adapter stores enabled, languagemod and release-2, not solely hotkeys/configurations. The background fetch uses credentials: omit and redirect: error, but ordinary network metadata can still be visible to the receiving server. The game has its own network/data flows. The revised public disclosure names both allowlisted hosts, the existing page and compatible-server WebSocket header rules, remote executable game content, and separate browser extension storage deletion. The other language packs fall back to the updated English for these nine changed statements, pending a translation pass. All 851 generated language files and 104 public asset references verified; privacy-page i18n scan had zero findings. This is a factual correction, not a complete legal or data-flow audit.

Packaging review: the Firefox generator still emits data_collection_permissions.required=['none']; the complete remotely loaded game is not verified to qualify for that declaration. Do not upload that candidate for signing or claim no data transmission based on local adapter storage. A complete inventory of actual data transmissions (including optional account, presence, session and third-party flows), necessary/optional classification and required consent controls must precede changing that declaration. Review existing compatible-server Origin rules and service permissions separately. No package or executable code changes were made.

Migration decision gate: play.html contains 100 static script src references (98 www.legendmod.ml, one cdn.jsdelivr.net, one www.google.com), before dynamic loaders and dependencies. A compliant packaged-code approach, if needed, requires an inventory of the entire executable dependency graph, including lazy modules, workers, WASM, translations containing executable JS and external SDK integrations; separate data/assets from executable logic; use only approved service interfaces; obtain necessary licenses; use the existing canonical game source and build a reproducible store release; preserve website/userscript compatibility and stable public URLs; validate game startup, authentication, settings, gameplay, Multibox, Full Map, practice and replay before switching distribution. Do not treat this static count as the complete graph, bundle third-party code without checking its terms, weaken CSP, conceal remote code, or replace the current loader speculatively. Obtain a reviewer decision on the existing architecture first, then scope an explicitly approved migration if required. Dashboard access, approval and current-candidate gameplay remain unresolved.


### Executable dependency and data-flow inventory (2026-12-01)

Baseline source: 97080d880. Read-only static scan of play.html script src attributes and LMexpress/LMexpress.js MODULES array:
- 100 static script references: 98 first-party URLs, two external (jsDelivr and Google).
- 47 ordered boot-module entries, including one already referenced by play.html.
- 144 unique first-party repository JavaScript paths across those two entry lists, all present, 7,022,127 bytes uncompressed. This is a lower bound, not an archive size prediction or a complete dependency graph.

Additional executable owners to inventory before any packaging migration:

| Owner | Required decision |
| --- | --- |
| engine/core/loader/feature-loaders.js and existing _lmLoader | Resolve ordered and lazy modules (including Practice, Replay Studio, theme workshop, discovery, plugins, HUD editor and gamepad) from a build-generated local inventory in a store build; retain one loader and the existing public URL contracts. |
| engine/wasm_cells.js | Currently fetches cell_parser.wasm from a mutable CDN repository reference. Include reviewed binary and source/build provenance in a packaged release if used; retain the JS fallback. |
| engine/core/agar-config/agar-actions.js; modules/shop/shop-uploader.js | Review generated worker code and importScripts dependencies; use audited packaged worker entry points where required. |
| engine/master/master-config.js; engine/core/agar-config/agar-actions.js; other dynamic execution sites | Inventory runtime code generation (new Function and related mechanisms), distinguish fixed local code from external/user-controlled input; replace unsupported execution paths with reviewed explicit logic without changing protocols. |
| modules/userscripts/userscripts.js; modules/plugins.js | Existing five-slot user-script system requires separate policy review. A user-script manager exception cannot be assumed for this multi-purpose game client. Do not silently run imported code in a store build. Preserve the existing website/userscript functionality. |
| External SDKs and third-party vendor scripts | Determine supported integration, redistribution terms and any applicable policy exception before inclusion. Do not download executable code as a fallback for missing packaged files. |

Confirmed client-side data-flow inventory (not a complete server-side audit):

| Flow / source | Trigger and transmitted/stored data | Review |
| --- | --- | --- |
| extension/background.js; content.js; popup.js | Public HTML retrieval without credentials; local activation, language, release cache | Network metadata can be visible; separate from game transmission. |
| modules/server/snez-relay.js | Presence updates (5-second check), session identifier, nickname, server, plain and hashed clan tag, account IDs, level, playing state, country-visibility preference and skin URL; optional authenticated names | Existing name-sharing checkbox is scoped to names, not consent for all presence data. Assess necessity, retention and control for each field. |
| modules/settings/cloud-settings.js; settings/settings-io.js | User-initiated authenticated upload/download at api.legendmod.ml/lm-settings; exported settings may contain user-script and Discord webhook configuration | Correct privacy disclosure; review export allowlist, sensitive configuration handling and server retention before signing. Do not log actual authentication headers, session identifiers or webhook URLs. |
| modules/analytics.js | Match records and goals in localStorage; module documents no network activity | Keep local analytics distinct from relay and server-side telemetry. |
| modules/shop/shop-uploader.js; engine/core/app/app-chat-upload.js | User-initiated custom skin image submission | Inspect destination, associated account fields and retention/consent before declaration. |
| Authentication, game sockets, third-party services and optional integrations | Network flows depend on game mode, provider and feature use | Full data classification and runtime verification still required. |

The privacy page now explicitly describes optional cloud settings transfer, local analytics, plain/hashed clan tag and country-visibility preference. New English wording replaces obsolete translations through the canonical generator. The existing public policy remains subject to server-side verification, including data retention and deletion. The Firefox none declaration remains unapproved for distribution; do not treat the repository test ZIP as a compliant signing candidate.

Release sequence: first resolve policy eligibility with reviewers (Chrome MV3 requirements and Mozilla Add-on Policies/data consent guidance, checked 2026-12-01); then, if local packaging is required, derive a reproducible manifest of reachable executable files from canonical source, account for dynamic edges and third-party licenses, implement consent controls before corresponding transmission, and use focused compatibility acceptance checks. No independent game fork, no new build system for the public website, no remote-code concealment, no unsupported permission expansion. No runtime or package changes in this audit.


### Cloud settings upload confirmation (2026-12-01)

The existing upload path in LMexpress/modules/settings/cloud-settings.js now captures the exact export textarea snapshot, rejects malformed JSON, non-object JSON, arrays and empty objects, and asks for explicit confirmation before sending the authenticated upload. The localized message explains that settings may contain profiles, private notes, user scripts and Discord webhook URLs containing credentials. It does not display any actual sensitive values. Cancelling leaves the existing cloud record and legacy backup records untouched; a confirmed upload preserves the original serialized snapshot and existing authentication/legacy cleanup behaviour. Local file/clipboard export and download/import remain unchanged. This is a deliberate informed-confirmation approach rather than silently dropping fields from personal backups; it does not prevent a user who confirms from uploading secrets or remove previously stored data. A server-side retention and access-control review and any required separate consent controls remain outstanding.

The existing focused cloudsettings.js suite passes, including added cancellation, exact snapshot, non-disclosure and invalid-input cases using synthetic fixtures. Changed JavaScript syntax checked. New canonical English keys use existing language fallback pending translation. No extension manifest, packages, loader, permissions, dependencies or workflows changed. No live cloud request or gameplay test was performed.


### Cloud settings identity consistency and backend review boundary (2026-12-01)

The repository contains client HTTP helpers and tests, but no authoritative /lm-settings handler was located in the tracked Legend Mod, LegendWorld, expandingland or discord-bot-server source examined. Server ownership validation, retention, access controls and legacy storage cannot be certified from these client files. The compatibility path still uses legacy username/password headers for fallback reads and cleanup; this is a server-side migration/review requirement, not evidence that unauthenticated access actually succeeds. Do not query real user records or change the shared backend protocol on that assumption. Obtain the actual deployed handler and use isolated synthetic accounts to verify cross-account denial, provider/token validation, authorization for legacy reads and writes, retention/deletion, and migration without data loss.

Client correction: cloud-settings.js now compares the original account/provider credential snapshot with the current login before starting a confirmed upload and before handling asynchronous upload/download responses, initiating legacy fallback, or invoking the existing import action after confirmation. The original legacy sync code is captured at upload time, rather than reading a possibly changed value when the response arrives. A mismatched login cannot trigger further cleanup, a success notification or import from that response; any newly recorded script approval is cleared on the abandoned download. The comparison is a conservative client lifecycle guard, not server authentication; token refresh also requires a fresh operation. It does not detect a switch away and back to precisely the same credential snapshot, revoke a transmitted POST, or cancel the import transaction after it has already been handed to the existing settings UI. The UI warns that a previously transmitted request may already have saved. Normal same-login operations and legacy compatibility remain unchanged.

Eight additional synthetic identity/lifecycle checks pass in the existing cloudsettings.js suite, including logout, fallback, confirmation-time changes, token refresh, delayed upload and original sync-code ownership. Changed JS syntax and generated language consistency (851 files) verified. One new localized warning uses English fallback. No live cloud requests, backend changes, extension package changes, gameplay tests, new dependencies or workflows were introduced. Server-side access-control and store consent review remain open.


### Player Monitor name-consent lifecycle (2026-12-01)

Reviewed LMexpress/modules/server/snez-relay.js and engine/master/master-config.js. The existing relay grants optional name-sharing consent by authenticated profile object identity. The master can update that object's name fields in place, and the original checkbox can become detached when the profile UI is rebuilt. Both situations could leave the old consent active without fresh approval. The existing consent now captures the profile reference and exact first/last name values. Changed names invalidate the consent; a verified token refresh of the same profile with unchanged names preserves it. A missing/replaced profile UI revokes the old consent, recreates an unchecked control when possible, and ignores events from the obsolete control. The next ordinary presence update sends empty names following revocation (immediately on a normal checkbox change, otherwise on the existing update cycle, normally five seconds, or when the socket reopens). No new relay fields, sockets, timers, storage keys, settings or alternative consent system were introduced. Existing clan/server discovery, name-off default, skin visibility rules and presence packet shape are unchanged.

66 checks in the existing shortcutrows.js suite passed, including ten new synthetic presence lifecycle checks: default off, explicit grant, in-place name change, fresh approval, verified token refresh, replaced control, detached control event, missing UI, restored UI and logout. Changed JS syntax passed. No live relay requests or real browser gameplay were performed. This fixes the optional name-sharing control only; it is not consent for the entire presence payload, does not remove previously retained history or guarantee receipt of a clearing update while offline. Server-side handling of the hide-country preference, retention, access control, and the necessary/optional classification of the remaining presence fields still require authoritative backend review. Do not remove clan/server fields or change the shared session identifier speculatively, since discovery and other clients may depend on them. Store approval and current-candidate gameplay remain outstanding.


### Presence relay connection ownership (2026-12-01)

LMexpress/modules/server/snez-relay.js now starts the existing presence relay once per loaded module/page, including the initial UI wait. Each WebSocket callback checks that its originating socket still owns the presence connection; repeated open events, obsolete messages and duplicate closes cannot send updates or schedule extra connections. The existing reconnect backoff has one owned timeout, with a stale callback guard. State changes mark the presence snapshot dirty until the browser accepts the send call. A failed send or unavailable session identifier remains pending and is retried on the existing five-second update cycle; reconnect sends the latest snapshot rather than replaying obsolete changes. No additional polling interval, socket, data field, storage key, or parallel relay implementation was added. The separate search client, server protocol, clan discovery fields, session identifier format and name/skin consent semantics are unchanged. Browser send acceptance is not a server delivery acknowledgement. This does not add a page teardown or change the initial UI wait, server retention, or access controls.

78 checks in the existing shortcutrows.js suite passed, including twelve new synthetic lifecycle cases covering repeated startup, duplicate open/close, failed sends, reconnect ownership, offline state, stale callbacks and current-socket ping/pong. Changed JS syntax passed. No live relay requests or real browser gameplay were performed, and the extension packages were not rebuilt because their source is unchanged. Current-candidate gameplay, full presence consent, backend access control and store approval remain open.


### Presence session identifier and restricted storage (2026-12-01)

The existing relay now splits the raw cookie string before decoding only the exact requested cookie value. An unrelated malformed percent escape no longer prevents a presence update; an encoded separator in an unrelated cookie cannot introduce a false cookie name. Valid legacy __cfduid values retain precedence, and existing usable lm_session_id values retain their original format. Invalid empty/placeholder/control-character/separator values are rejected. When neither source provides a usable identifier, a new value uses the existing lm- format and is accepted only after storage readback verifies persistence. Denied reads, denied writes and silently discarded writes leave the presence snapshot pending without sending a new unpersisted identifier. No alternative fingerprint, in-memory tracking ID, cookie or storage key was added. This is input validation and reliability hardening, not a change to the server identity/authentication protocol or a general consent mechanism. Existing persistent identifiers still require a privacy/retention review. The pending-update path retries on the existing five-second cycle; it does not stop the relay socket itself when storage is denied, and browser acceptance is not server acknowledgement.

90 focused shortcutrows.js checks passed, including twelve new synthetic session/cookie/storage cases. Changed JavaScript syntax checked. No live relay requests, browser gameplay, new dependencies or workflows were introduced. The extension archives and search client remain unchanged. Page lifecycle/teardown, backend verification and store release gates remain open.

Follow-up source normalization: the DEL character check uses a printable Unicode escape; an explicit encoded-control-character regression was added (91 checks in total, thirteen new session/cookie/storage cases).


### Presence relay page lifecycle (2026-12-01)

The existing presence owner now tracks its initial UI wait, periodic update and both delayed reconnect/update timers. On pagehide it marks itself suspended, cancels those timers, relinquishes the current socket, detaches its handlers and requests close. Captured obsolete callbacks cannot send or restart work. A persisted pageshow (back-forward cache restoration) resumes exactly one UI wait or one periodic update and one owned connection, depending on whether initialization had completed. The next open recomputes current presence and revalidates existing name consent against the current profile/control before sending; no obsolete snapshots are replayed. Ordinary tab visibility changes do not stop presence. The existing DOM event listeners are retained on the same cached page and are guarded while suspended, not rebound on restoration. No new polling loop, socket protocol, storage key or gameplay change was introduced. This is scoped to the presence relay, not the separate search client or game WebSocket. The browser may not dispatch pagehide on abrupt process termination; a close request is not a guarantee of server-side deletion or delivery, and the back-forward cache eligibility of the whole game is not established by this change.

103 focused shortcutrows.js checks passed, including twelve new synthetic lifecycle cases covering early UI wait cancellation, duplicate pagehide/pageshow, stale timers and callbacks, pending reconnect cancellation, current snapshot restoration and closing a socket before its open callback. Changed JavaScript syntax checked. No real-browser lifecycle or gameplay test was performed, no live relay requests or extension archive changes. Backend discovery follow-up: developers/LIFECYCLE.md points to quarantine/server-side/server-side/lm-server/server.js (tracked relay implementation with update_details handling) and lmsettings-master/index*.php (older settings implementations). The relay source explicitly refers to deployed PHP at /opt/lm-settings/index.php; the tracked tree has no matching lm-auth implementation established for the current deployed settings endpoint. These files are a concrete starting point for the previously outstanding backend review, but deployment parity must be verified before drawing conclusions. Store eligibility and publication remain outstanding.


### Tracked relay backend: public country privacy and connection finalization (2026-12-01)

Reviewed the 1,096-line tracked server implementation at quarantine/server-side/server-side/lm-server/server.js, baseline 9331ae502. Deployment parity is unverified; this repository correction is not a live server deployment. The public players_list projection applied hidecountry to its top-level country but returned the real country again in extra.ip_info.country. Both fields now use the same existing masking rule, preserving the legacy response shape and visible-country behavior. The error and heartbeat-expiry paths previously removed the connection record before the ordinary close handler could finalize it. The existing finalization logic is now a single idempotent function called by close, error and heartbeat expiry, releasing its in-memory ownership before cleanup. It retains existing live-row deletion, session close, disconnect event and accumulated-time accounting. No additional tracked fields or history retention rules were introduced. Five new synthetic tests execute the actual extracted backend handlers with fake sockets/statement objects, covering both privacy projections and all three close paths; 108 checks in shortcutrows.js pass. Initial test-source escaping was corrected before the successful run. JS syntax checks passed. No native SQLite integration or live network/backend testing was performed.

Additional source findings requiring a separate deployment and migration decision: the monitor routes check a configured secret with timing-safe comparison and reject requests if it is absent; the public search projection does not include raw IP, names or plaintext clan tags after its existing field selection. However, hiding country in public search does not suppress private monitor IP history or geolocation. The profile/session/event tables contain client-reported account identifiers, names, clan information and network history. Live-row cleanup is present, but no expiry/deletion policy for the three historical tables was found in this file. The backend accepts client-supplied session and account identifiers without a verified principal binding; duplicate/shared identifiers and account transitions can therefore affect history attribution or live-row ownership. Error/heartbeat finalization fixes lost close accounting but does not solve those ownership collisions or make SQL finalization atomic. The session counter statement is defined but not called; a monitor query already counts session rows as a workaround. HTTP forwarding-header trust, application WebSocket message limits/rate controls and crash/shutdown reconciliation require deployment-aware review. Do not treat client assertions as authenticated identities, delete stored history without an approved retention/migration policy, or apply proxy trust changes without the actual network topology. The current authenticated PHP settings handler and live deployment remain unverified. Store compliance and current-candidate gameplay remain open.
