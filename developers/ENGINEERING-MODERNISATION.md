# Repository-wide engineering modernisation

Owner-approved programme, 2026-12-03. Target: 100% of eligible first-party source files meet all applicable engineering standards. Every tracked file must have a reviewed classification; generated, vendored, external compatibility, binary and historical artifacts are not silently counted as migrated. All decisions require evidence. This programme extends, not replaces, AGENTS.md, ARCHITECTURE.md, existing subsystem owners, developer tooling and existing issue requirements.

## Non-negotiable constraints
- Preserve the deployed classic script URLs, loading order and public APIs for the game, extensions, userscripts, mobile, older installations and outside consumers. GitHub Pages serves committed outputs without a site build step. ESM is an internal source architecture, not permission to change public script semantics.
- Do not edit generated outputs by hand, duplicate existing implementations, replace working subsystems, invent new features, remove renderer fallbacks, change workflows or reduce gameplay features for performance. Delta remains read-only. No Senpa/Garix-specific work; preserve shared compatibility. Follow owner-approved renderer retirement policy.
- Separate worktrees; one writer per shared owner; reconcile current source and all relevant issue discussions before editing. Preserve original encodings, line endings and public asset references. No dependency or architecture change without compatibility verification and a rollback path.
- Never claim completion from a migration count, successful compilation, or synthetic benchmark alone. Report exact scope, exclusions, evidence, remaining work and limitations.

## Programme and acceptance
| Phase | Deliverable | Acceptance evidence |
| --- | --- | --- |
| 0 | Whole-repository inventory, canonical ownership and exclusion ledger | Every tracked file reviewed, reasons for generated/vendor/legacy/asset exceptions; unknowns stay outstanding |
| 1 | Finish native strict TS migration (#82) | Manifest, pinned checker, generated-byte verification, parity, no unsafe type escapes |
| 2 | Static quality and architecture | Evaluate ESLint + typescript-eslint, formatting, TSDoc/TypeDoc, dependency-cruiser, Knip, jscpd, SonarJS, Stylelint, AST checks against existing duplication, loadorder, boundaries, globals, publicapi, unsafe types and audit checks. Adopt only non-overlapping rules; baseline existing violations and ratchet down |
| 3 | Explicit modules and build boundaries | Pilot ESM, TypeScript project references, Rollup or esbuild where warranted; maintain classic-script artifacts and source maps, deterministic builds, lockfile, lazy loading, compatibility tests; no new parallel loader |
| 4 | Subsystem contracts and ownership | Explicit interfaces, lightweight injection, typed commands/events, registry/strategy/adapter/facade patterns where useful; one owner, one implementation, no unnecessary framework |
| 5 | Settings, validation and lifecycle | Extend LM_SETTINGS_SCHEMA, LMEvents, _lmLoader and existing connection/resource owners; typed states, generation tokens, disposal, cancellation, transactional updates, schema migrations and boundary validation (Zod or equivalent only where beneficial) |
| 6 | UI and CSS | Design tokens, scoped styles, style lint, reusable UI components where useful; preserve settings, themes, hotkeys and translations; no blanket framework rewrite |
| 7 | Performance | Profile existing hot paths; packed TypedArrays/SoA, pooling, retained indexes, incremental computation, bounded caches, batching, GPU resource management; benchmark AMD/NVIDIA/Intel/mobile without vendor assumptions; preserve rendering parity |
| 8 | Selective parallelism | Evaluate workers, transferable buffers, WASM/SIMD, OffscreenCanvas, WebGPU only for measured bottlenecks; preserve input latency, packet ordering, freshness, authoritative state and fallbacks; no speculative rewrite |
| 9 | Integration and ongoing compliance | Existing focused tests during edits, existing integration/release gate once appropriate; live gameplay, public URL compatibility, cross-browser, memory and frame-time verification |

Tools are candidates until compatibility, benefit and non-duplication are demonstrated. Use native TypeScript patterns where a dependency adds no value. Do not introduce heavy runtime dependencies just to increase technology count. Project references and bundling need a pilot and explicit compatibility proof before expanding. No new GitHub Actions or changes to workflows.

## Per-file compliance
Record each file's canonical owner, classification and applicable gates: source language, strict type checking, module boundaries, lint/format, documentation, public API, dynamic loading, lifecycle, runtime validation, duplication/reachability, performance and relevant verification. A gate may be N/A only with a specific reason. Generated outputs have reproducibility and public compatibility gates rather than handwritten source style gates. Keep first-party legacy code in the denominator until migrated or an evidence-backed exclusion is approved. A file classified as a candidate is not a verified source or exclusion. A complete programme means 100% reviewed classification and 100% applicable gate compliance, not all technologies inserted into every file.

## Baseline and progress
Initial read-only inventory command:
```sh
node developers/tools/engineering-coverage.cjs
node developers/tools/engineering-coverage.cjs --json
node developers/tools/engineering-coverage.cjs --verify-generated
```
The command reuses developers/audit/inventory.js and reads the canonical TS manifest/config. It lists every extant tracked/unignored file and distinguishes registered source/output pairs from candidates requiring review. Explicit typecheck roots are not proof of full compiler coverage or a passing run. It also lists the executable sites of every HTML page (developers/audit/html-execution.js: inline scripts, script dependencies, handlers, script URLs, srcdoc and constructs to review) with offsets and sha256; an inline script counts as generated only as the exact body of a registered inline region that the classic composer reproduces from outputs a same-snapshot `build-typescript.js --check` verified (`--verify-generated`), and a reviewed site needs an exact `htmlSites` ledger entry (page blob, kind, start, end, sha256; no path patterns). It does not infer reachability, authorship, exclusions or compliance. Do not use the report to delete files. Expand the existing audit owner with reviewed classifications and per-gate evidence before publishing percentages. Track subsequent phases in the existing issue/handoff process and link source commits, focused checks and performance evidence. Avoid per-file redundant test runs.

Per-file gates (`--json`: `files[].gates` of every registered classic source, totals in `gates`): each gate is `{ status: 'pass' }`, `{ status: 'debt', count }` or `{ status: 'n/a', reason }`.
- `moduleBoundaries`: the boundaries.js debt of the file's output (developers/tests/fixtures/boundaries.json; a file of a pooled folder carries the pool's debt); n/a outside the boundaries.js scan.
- `publicApi`: the public globals (developers/tests/fixtures/public-api.json `public` / `addonGlobals`) the file creates (globals.js), each declared in the declaration files of its compile project (an `interface Window` member or `declare var / function / class`) and documented (a comment on that declaration, a `docs` user in public-api.json, a reason in globals-allowlist.json `allow`, or the README.md of its folder or a parent folder); debt counts the globals missing either; n/a when it creates no public global or is outside the globals.js scan.
- `lifecycle`: the lifecycle.js baseline counts (developers/tests/fixtures/lifecycle-baseline.json); n/a outside the lifecycle.js scan.
- `performance`: the hot-path owner files (developers/audit/engineering-reviews.json `performance.owners`) name their bench or test evidence (`performance.files`: mbframe, netbench, ghostbench, hotpaths, or a bench.js stage of developers/tests/lib/bench-scene.ts whose timed method the file defines); an owner with no evidence yet is debt with its reason. A missing evidence file, an unknown stage, an evidence name no longer in the file or the evidence, or an owner file without an entry fails the tool.

Initial state: Phase 0 inventory reporting implemented; ownership classification and all remaining phase gates outstanding. No production runtime changes, dependency installs or claimed performance improvements.
