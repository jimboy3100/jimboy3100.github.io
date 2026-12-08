# Daily expansions: SDK foundation

Status: infrastructure only. No expansion is published, no game menu or website link loads this SDK, and no trophies are stored or awarded. Existing Practice remains unchanged.

## Directory and ownership

- core/sdk.ts: versioned classic-script contract and on-demand package/session coordinator. Compile through the repository's existing classic TypeScript builder.
- manifest.json: published dates and immutable revision numbers. It intentionally starts empty.
- days/MM-DD/rN/: one independently programmed expansion, its banner, public description, and tests. The same date recurs every year. Git does not track empty directories, so create a day folder only when its code is authored and reviewed.
- days/README.md: package authoring and publication contract.
- core/banner.ts and banner.css: shared metadata-only banner presentation, loaded only by an opened banner page.
- templates/day/banner/: copy the HTML and local stylesheet to each authored day revision; add that day's own original artwork and optional local media.

## Daily banner presentation

Each published revision owns `banner/index.html`, `banner/style.css` and `banner/banner.webp`. The design is inspired by the standalone Legend Clan anniversary presentation (`LMexpress/utils/LcHistory/LcHistory.html`), but it does not reuse or modify its global menu visibility changes. The SDK's `bannerPath` returns the artwork, and `bannerPagePath` returns the standalone presentation. Since the publication manifest was empty when the banner folder was introduced, there are no previously published artwork URLs to migrate. The metadata-only page validates its date and revision against the manifest, reads the canonical `description.json`, and renders all five trials as text, without loading expansion code. Custom CSS and artwork are scoped to that day. Unpublished dates, revision mismatches and invalid metadata fail closed. For future in-game integration, the menu overlay owner must supply the close/start controls, acquire input ownership only in a safe menu state, preserve existing visibility and focus, and remove the entire presentation on dismissal. Do not copy the Clan banner's unconditional hide/show operations. No in-game opening or boot hook is installed yet.

## Integration boundary

The website calls readCalendar/readDay/bannerPath/bannerPagePath with a metadata-only transport; never execute daily gameplay scripts for calendar browsing. All paths are derived from validated dates and positive integer revisions. The game calls play only following explicit user selection. Use the existing _lmLoader.load for both SDK and daily classic script, not a second script injector. Resolve paths against https://www.legendmod.ml/ and use the repository's version/cache conventions. The transport must bound metadata response sizes and request duration, support cancellation, and settle failed script requests; do not make a game session wait indefinitely. A missing registration after a resolved script load is a failure, not a success. Retry requires a fresh loader entry or reload if the existing loader cached a script which did not register.

The future Practice host implements LmChallengeHostV1. It must acquire the existing exclusive local Practice session after the normal leave-game confirmation, own the simulation clock, and provide immutable authoritative event/entity snapshots. It must implement an explicit, versioned allowlist of commands and capabilities with numeric bounds, entity ownership, command budgets, and failure handling; do not forward generic commands to engine internals. Validate setup and step outputs and terminate on invalid commands, invalid frames, excessive work or assistance. It must release local world/input ownership and any UI/graphics resources before resolving/rejecting, even on cancellation, connection replacement, exception or partial setup. The SDK calls scenario.dispose in finally; scenario cleanup must be idempotent and avoid globals. Do not start a parallel live socket, physics timer or renderer. This host adapter is not yet implemented; no actual gameplay launch is exposed.

Daily code must register once with LMChallengeSDK.register after classic script loading. It must not depend on private globals, DOM or network, mutate LM settings, install timers/listeners at module evaluation or retain world state across sessions. A fresh scenario is created for each attempt. Script factories already explicitly loaded remain cached during the page lifetime to match the existing loader's deduplication contract. This is a trusted first-party API boundary, not a security sandbox for hostile JavaScript. No arbitrary remote URLs or eval.

SDK results describe eligible trophy candidates, not an actual award. The future local ledger must independently enforce current-date eligibility, pinned calendar-year/run identity, one award per annual date and slot, revision history, duplicate protection and storage failure handling. No official server wallet mutations. The Profile adapter must be separately reviewed.

Keep v1 backwards compatible when Legend Mod internals evolve. New capabilities require explicit host support and tests. A physics change can still change solvability; regression-test winning inputs and rejected shortcuts for every affected published scenario. Do not promise compatibility until the real Practice host and the first expansion pass integration tests.
