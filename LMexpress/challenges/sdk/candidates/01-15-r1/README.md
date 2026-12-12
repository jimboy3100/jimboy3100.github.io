# January 15 candidate: Pure Skill

**Staged package (#223 B3, D10):** the canonical day is [days/01-15/r1](../../../days/01-15/r1/) (day.ts, description.json, banner and tests.js) on `assistance.none` (contract 1.8.0, the collector's audited helper list: an active effect counts, a setting alone does not). This folder is the frozen candidate snapshot; the staged package holds the current rules (decision B3-10 of INVENTORY.md).

Unpublished API 3 candidate, five slots / 15 trophies. The portable machine never reads engine globals. See description.json for the objectives. Best eligible single-life runs are persisted; unfinished attempts are never combined between lives. Already committed awards are not revoked if the player subsequently uses a helper. Gaps, missing proof, extra local lives and death end the current attempt; require a fresh observed spawn. Rank credit requires adjacent fresh own top-three observations. Split credit is conservative: confirmed split, later enemy capture by a newly born child within one second, no intervening split/loss/merge/virus. A multi-cell manual split can earn only one attack.

## Blocking integration contract

The current SDK and adapter cannot prove assistance.none. Require a canonical per-frame assistance view with complete and unassistedSinceSpawn booleans. Both must be true. Unknown evidence, starting mid-life, changing settings through any path, hidden helper state, automation or uncertified input origin must not certify a life. The adapter must latch any violation from before spawn through all credited observations, including transient toggles between world packets. Never offer the capability until it actually delivers and validates this contract. The SDK needs registry, types, schema, canonical validation/projection and demand-plan support; coordinate with the other candidate authors before modifying shared owners. No manifest entry.

## Legend Mod integration plan

Use existing settings owners and settingApplied hooks; audit all writers (hotkeys, profiles, sync, mobile and addons). Use the actual runtime flags and sources, not DOM checkbox state. Temporary opt-in preset should preserve user preferences and restore on exit, day rollover or unload; never overwrite saved profiles. Require effective restrictions before spawn, preserve ordinary manual controls, own mass, ordinary leaderboard, skins, renderer, accessibility, diagnostics and replay recording. No new network traffic or per-frame scans.

Disable splitRange, qdsplitRange, sdsplitRange, tripleSplitRange, oppRings, oppColors, bubbleInd, virColors, virusesRange, virMassShots and any virMassType except off; mergeTimer, mergeRings, hudMergeSound, anti counter, hudRelativeMass, cursorTracking, showGhostCells, showMiniMap, showMiniMapGhostCells, showTop5, teammatesInd, hudEdgeTeammates, showTargeting, showLbData, showLbSectors, showStatsESTE/EMTE/MTE/STE/TTE/PTE. Audit related visual/audio guides and alternate displays. Restrict zoom to verified ordinary viewport bounds; the exact safe bound needs source and live verification. Disable Full Map, in-game spectator assistance, Multibox, autoplay, bots and tactical macros. The existing live collector excludes autoplay/bots but cannot certify the other helpers. Observe actual action origins at common input dispatch; reject advanced splits, automated/held feeding and any unknown origin, not merely the hotkey names. Keep single press split/eject and movement on keyboard, mouse, touch and gamepad. External overlays or human cooperation cannot be reliably certified absent; this is local mod evidence, not anti-cheat.

No production adapter change or settings preset is included in this candidate. Validate restoration, setting changes between packets, source lifecycle, all input origins, disconnects, stale ranks, duplicate events, and real official FFA captures before publication. Thresholds need live balance testing.

## Candidate verification

Strict ES2022 TypeScript compilation, Node syntax check and 21 synthetic checks against the branch SDK and actual adapter passed. The candidate requires separate build registration and live adapter integration before publication. No manifest change.

## Candidate correction

Fractional monotonic intervals are accepted; accumulated fractional time is retained in the current attempt, while the checkpoint stores whole milliseconds. A stream change cannot reopen a disqualified life using a repeated spawn flag. Regression cases cover these rules and contradictory assistance evidence. Runtime integration and live certification are still required; no manifest entry.
