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
| 2 | Static quality and architecture | Evaluate ESLint + typescript-eslint, formatting, TSDoc/TypeDoc, dependency-cruiser, Knip, jscpd, SonarJS, Stylelint, AST checks against the existing audit checks. Adopt only non-overlapping rules; baseline existing violations and ratchet down |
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
The repository inventory (`node developers/audit/inventory.js`) lists every tracked file; the executable sites of every HTML page are in developers/audit/html-execution.js. Neither infers reachability, authorship, exclusions or compliance. Do not use them to delete files. Expand the existing audit owner with reviewed classifications and per-gate evidence before publishing percentages. Track subsequent phases in the existing issue/handoff process and link source commits, focused checks and performance evidence. Avoid per-file redundant test runs.

The reviewed classifications are in `developers/audit/ownership.json`: its scope, one record per area or file (class, canonical owner cited from ARCHITECTURE.md or an owner document, the evidence of the class) and the status of every gate (pass with evidence the check verifies, derived, outstanding with its phase, or N/A with a reason). `node developers/audit/audit.js --ownership` prints the counts per class, area and gate; `developers/tests/repo-integrity.js` fails when a file under scope has no record, a record matches no file, or the evidence of a passing gate no longer holds. A file outside the scope is not reviewed yet.

Initial state: ownership classification and all remaining phase gates outstanding. No production runtime changes, dependency installs or claimed performance improvements.

Phase 0 progress (2026-12-08): `LMexpress/engine/**`, `LMexpress/modules/**`, `LMexpress/vendor/**`, `LMexpress/utils/**`, `LMmobile/**` and the scripts, game page and extension archives at the top of `LMexpress/` reviewed (767 files: 373 first-party source, 361 generated output, 33 vendored; the owner of 4 is still outstanding). Every other area stays outstanding. Source language and strict types pass for the 357 TypeScript sources and are outstanding for the hand-written `LMexpress/LMexpress.user.js` and the inline script of `LMmobile/index.html`; reproducibility passes for the generated outputs and vendored files; the other gates are outstanding (with their phase) or N/A. This records the state; it claims no compliance.
