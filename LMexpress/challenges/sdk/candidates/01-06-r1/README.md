# PRO GAMING, candidate for monthly category 01-22 (unpublished)

Retargeted from 01-06 to category 01-22 by #223 (decision log in ../../../INVENTORY.md). The folder keeps its
path until the owner accepts the date: moving it to `01-22-r1` is then a recorded migration (developers/REPOSITORY.md). January 6 is Clan Warfare (#221, owner requested,
`../../../days/01-06/r1/`). PRO GAMING was published only in the `challenges` branch manifest, which GitHub Pages never
served, so no player ever earned it and no award or URL depends on 01-06 holding it. It is proposed for the 22nd, whose
planned theme (The Art of Precision) it overlaps; the owner decides whether it becomes Day 22, merges with that design or
moves elsewhere. Until then it stays out of the manifest (`publicationStatus` in description.json).

Five trials, 15 trophies. API 3 grouped day; no SDK, collector, gameplay, network or published calendar changes. The package uses existing confirmed split, independent combat, own-cell identity, natural merge and fresh rank capabilities.

Conservative recognition: a split is confirmed only when its new incarnations match the preceding and current committed own-cell sets. Captures for split attacks must be by a new child in a subsequent commit, not inferred from a split request or credited from the ambiguous split packet. A double starts with one cell, uses two full steps, and replaces the single attempt. The 800 starting mass floor also applies to doubles. Counts cannot rise from an unexplained birth or virus pop; losses invalidate ongoing maneuvers; unexplained removals and unknown ownership break the entire segment. Multiple local lives are excluded. The 20-second fragmented combat window starts at its first qualifying capture; count must qualify across adjacent commits without splitting or merging. The sixteen sequence requires four full doubling steps and consumes its target while at sixteen, then tracks natural recombination. A capture can contribute to different types of challenge (e.g. Chaos and Sixteen), but each individual sequence is consumed once and total enemy mass is counted once per frame. The final performance retains observed skill counts until a life/stream/gap/ineligibility boundary. Rank must be fresh and belong to the earning life. Timing uses committed observations, not physical action times; ambiguous or unobservable maneuvers receive no credit.

Only bounded state (two own-cell sets of at most 16 during processing, fixed counters and one attempt per type). Durable checkpoint holds only capped completed counters. Enemy cells are not assumed to be distinct people. No claims of human-only opponents, server-authoritative awards or detection of all cooperation. The candidate must be calibrated on real official FFA captures; rapid double splits may remain uncredited when both steps arrive together. Banner and publication approval pending.

Run `node LMexpress/challenges/sdk/candidates/01-06-r1/tests.js` from the repository root.

## Verification

46 checks passed (including four raw collector-observation paths through the actual adapter, runtime and ledger). TypeScript compiled with the repository strict checking flags, ES2020 target, and public SDK declarations/core. Existing trophy-sdk.js, live-trophies.js and January 5 candidate tests passed. Generated JavaScript was emitted by tsc in isolation; shared build registration is deferred to publication, as for January 5. No real gameplay capture, live balance measurement or banner completed.

## Release integration

The source is the package that was activated at `days/01-06/r1` on the challenges branch (c497f614d9), with its date
changed to 01-22 and its class renamed; the rules, thresholds and checkpoint schema are unchanged. Its banner is in
`banner/`. Live official-server capture certification and balance measurements remain outstanding.
