# Legend Express extension release procedure

## Release identity

The extension manifest and generated Chromium/Firefox ZIPs are the repository package version. The live Chrome Web Store version is a separate release channel. Do not equate the game build (play.html's script query version), userscript version, repository extension version, and approved store version.

- Candidate: 1.9.1. Preserve the existing Chrome Web Store item and original icon16.png, icon48.png and icon128.png.
- The in-game notification in LMexpress/modules/boot/version.js deliberately uses the store-compatible threshold 1.8.5; its existing tests assert that store users are not prompted to sideload a newer ZIP. Do not change that threshold merely because a repository ZIP was built. Confirm the actual approved store version in the developer dashboard before changing the notice. For a store update, prefer the existing Chrome Web Store item URL over instructions to sideload.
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

The indexed public listing inspected on 2026-12-01 showed version 1.8.1 and older descriptions; it may be cached. Verify live status in the developer dashboard. Check current feature claims, screenshots, support URL and all data-use disclosures. The extension adapter stores preferences and cached HTML locally, but the loaded game communicates with its services. The public privacy policy describes presence data, server IP/approximate location, session history, and optional name sharing. Do not state that the complete product processes no data merely because extension storage is local. Confirm accurate disclosures for the actual packaged and loaded behavior.

## Focused release checks

- Syntax check changed JavaScript and run node developers/tests/extension.js. Use the existing loader-contract test only when relevant shared loader or version-notice code changes. Check the original icon files against master; inspect the archive manifests and verify all packaged file contents.
- In an isolated test browser profile, load the unpacked candidate; confirm the popup version, logo, toggle, localization and links. Verify a fresh agar.io load, query/hash launch links, disabling and re-enabling, reloads, concurrent tabs, extension + userscript ownership, and an extension update with an existing game tab.
- With browser devtools, inspect sessionStorage lmx-boot, verify no duplicate game runtime and no unexpected extension errors. Simulate an unavailable public page, slow download, valid cache, corrupt cache, storage denial, missing callbacks and failed initialization. Confirm that late callbacks do not overwrite a completed page and that cache recovery is bounded. READY means the initializer signal was received, not that every gameplay feature is validated.
- Smoke-test normal supported gameplay, authentication, settings persistence, Multibox and Full Map only as appropriate for the supported environment. Do not claim real-browser verification based solely on VM mocks.
- Check browser compatibility separately for Chromium and Firefox, including MAIN-world writer behavior and network-rule support. Firefox ZIP is a repository test package, not proof of signing or store publication.
- Submit only through the existing store item after policy and privacy review; verify actual approved version, then update public release notices and documentation. Do not publish from an unverified development branch or change the store version threshold prematurely.

## Outstanding review

The extension uses remote HTML/code and has a MAIN-world DOM event writer; those are architecture-level review topics, not fixed by narrower fetch allowlists. The legacy captcha helper and broader game messaging code require their own review; this release does not change those flows. The browser test matrix and store review are not completed by automated Node regression tests. No production merge or store upload is implied by a branch push.
