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
