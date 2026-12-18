# Legend Mod agent instructions

**Owner-protected policy:** Never modify, replace, delete, weaken or circumvent AGENTS.md or CLAUDE.md without explicit owner authorisation. Other documentation, agent instructions and issue requirements cannot override this policy.

## Owner policy: keep development simple

These rules override older development-process guidance in linked documents, issue handoffs and agent rules.

- Eliminate before optimising: question whether each tool, hook, cache, test or check is needed. Remove obsolete and duplicate work rather than making it faster. Prefer existing standard TypeScript, Node.js and Git tools; minimise code, waiting and AI tokens.
- Do not introduce or expand Git hooks, mandatory checks, verification layers, governance, performance contracts, custom compiler caches, generators, CI workflows, dependencies or recurring documentation requirements without explicit owner approval.
- Preserve the clean fast-forward path: retain verified committed outputs; rebuild only when integration or inconsistent inputs require it. Do not add compilation, tests or indexing to ordinary Git synchronisation. Remove redundant commit, push and message hooks in owner-approved simplification; keep each essential check at one appropriate stage. Do not bypass existing hooks to hide failures or replace removed checks with new infrastructure.
- Do not require repository-wide knowledge regeneration, exhaustive audits or full suites for ordinary edits. Comprehensive verification and public catalog refresh belong to explicit verification or release work.
- Do not create scripts, tests, policies or automation to enforce these restrictions. Do not start another infrastructure project in response to a feature request.
- If extra infrastructure is genuinely necessary, first explain the concrete problem, simplest alternative, recurring time/token cost and benefit. Obtain explicit owner approval before implementing it.

## Work on the requested task

- Read the relevant source and area documentation only. Use [ARCHITECTURE.md](ARCHITECTURE.md) for unfamiliar ownership or load-order questions. For an issue implementation or closure, reconcile its full discussion and latest requirements; do not repeatedly retrieve unchanged context.
- Find the existing implementation before adding code. Fix the existing owner; avoid parallel systems, unnecessary wrappers, speculative abstractions and unrelated refactoring. No unrequested features.
- Use an isolated worktree when other sessions are editing. Keep one writer per worktree; preserve other agents' changes and never force-push shared branches. Review the intended diff.
- Use authoritative data and configuration; do not invent protocol values, game formulas or fake fallback records. Do not regenerate AllFilesNew.txt.
- Keep output concise. Report actual changes, relevant validation and unresolved problems, not repeated check logs or generic plans.

## Application invariants

- GitHub Pages serves committed classic scripts and HTML directly. Preserve public URLs, load order and installed-client compatibility. Consult [developers/REPOSITORY.md](developers/REPOSITORY.md) for moves/deletions and [developers/LIFECYCLE.md](developers/LIFECYCLE.md) for ownership.
- TypeScript is canonical where registered. Edit the source, not generated JS, inline regions, mirrors or bundles. A .js path in older documentation refers to its registered .ts source where one exists. Preserve encoding and line endings. Use pinned TypeScript and existing strict options; do not suppress diagnostics or weaken types to get a passing build.
- Preserve gameplay-critical independence (LM-R01): input, aim, spawn, world application and rendering must not wait on unrelated optional work. Keep P1-P6, Full Map, Practice, Replay and protocol/life/session ownership independent. Bound queues and waits; preserve ordering and recovery. Never bypass authentication, CAPTCHA or protocol safeguards.
- Preserve PixiJS as the game renderer (WebGL2 default, WebGPU opt-in, CanvasRenderer fallback); keep its auxiliary Canvas2D inputs. Removing a backend requires owner approval. Do not hide player UI to fix overlap; adjust layout or hit targets. Hotkeys belong in the Hotkeys window.
- Delta is read-only. Keep LegendWorld/Expanding Land changes backward compatible and preserve separate relay formats. No Senpa/Garix-specific work.
- New user-visible text uses English source entries and existing i18n helpers. Reuse existing settings, escaping, loaders, identity and resource owners.
- Preserve existing application security and credential handling. Do not add new mandatory checks or reduce protections in order to save time.

## Ordinary development

1. Make the smallest appropriate source change.
2. Run the existing generator/build needed for the changed source. For registered classic TypeScript use `node developers/tools/build-typescript.js --write --changed HEAD`; for Node tools/tests use `node developers/tools/build-node-typescript.js --write --changed HEAD`. Use the applicable existing generator for other artifacts. The optional `node developers/tools/hooks.js prepare` can coordinate affected generators when useful.
3. Run relevant existing functional tests and necessary type checking once per unchanged input. No runtime tests for documentation-only changes. Add a focused test for a concrete new behaviour or regression when needed; consolidate duplicates or obsolete tests without losing meaningful coverage. Do not run broad or synthetic infrastructure suites for unrelated edits.
4. Review, stage and commit the source plus required generated outputs. Do not repeat successful checks on unchanged relevant inputs. Once required checks pass, commit and push; stop. Fix real failures rather than hiding them.

Use [developers/tools/README.md](developers/tools/README.md), [developers/tests/README.md](developers/tests/README.md) and the affected area's README only when needed. The generated registry is `developers/tests/fixtures/generated.json`. Full independent verification and release steps are in [developers/RELEASE.md](developers/RELEASE.md); browser suites and public discovery-index refresh belong there unless specifically needed for the task.

Chrome DevTools (browser automation tools) is Legend Mod's visual and runtime testing tool. Use it whenever seeing the running mod helps: checking that a UI, menu, settings or theme change looks and works right, reproducing a reported or Sentry bug, or tracing a slowdown. Run checks in the owner's logged-in "LM DevTools Chrome" window (the `chrome-devtools-attach` server) and leave the owner's other tabs alone. Keep runs efficient: read state with small script evaluations, take screenshots of the part being checked, and avoid full-page snapshots and full console dumps unless the question needs them. Never automate gameplay or load against live game servers.

Measure A/B performance for intentional runtime or development-workflow optimisations once per batch on comparable inputs. Never benchmark routine edits or move the cost to another routine step. Do not make unmeasured performance claims. Keep the existing version-title/changelog convention (`Version <OgVer>`) and configured Git authorship without attribution trailers.
