> **Portable candidate update:** [CONTRACT.md](../CONTRACT.md) is the current candidate interface and build contract. Earlier source-copy layouts, per-day compile commands and historical benchmark figures below are superseded by the centralized build. Run `python verify.py` from the package root. The existing LM SDK v2 remains unchanged; do not activate these candidates.

# January 1 / r1: The First Legend

External, unpublished Legend Mod daily package. Prepared against master `ddd206bbfbcd905a61f4edc411174448989cea44`. The repository's shared live SDK is not implemented on that commit. Issue #140 owns generic implementation. Do not copy the candidate build into production or add this day to the manifest until that contract and live packet tests are complete.

## Contents

- `description.json`: complete canonical player instructions and reward values. Uses current metadata format v1; capability strings are proposals, not verified supported capabilities.
- `src/january01.ts`: January-specific evaluator, five completion predicates, staged rules, checkpoint validation and objective progress. No DOM, game controls, network, storage or global registrations.
- `build/january01.js`: standalone CommonJS test build, not a classic browser package.
- `tests/regression.cjs`: synthetic committed-evidence fixtures exercising all five completions and negative cases.
- `banner/`: original HTML/CSS and LaTeX/TikZ-only artwork. The 1200 x 400 promotional banner is now built from `banner/assets/banner.tex`; the former 1200 x 630 artwork is retained separately. No image generation or external art. The HTML uses the current metadata reader; it intentionally fails closed while unpublished.

## Run the standalone evaluator

```sh
tsc --strict --target ES2020 --module commonjs src/january01.ts --outDir build
node tests/regression.cjs
```

Executed with TypeScript 5.8.3, Node 22.16.0. Repository uses pinned TypeScript 5.7.3; re-run with that version and the existing build registration before publication. Test inputs are normalized synthetic evidence, not actual server packets or a gameplay simulator. They verify the reducer, not the live adapter or the feasibility/balance of these goals.

## Exact gameplay requirements

All five slots progress together. Server changes and death preserve durable counts; incomplete life-specific attempts reset. No arbitrary minimum playtime. Each achievement is awarded once by the generic ledger, with reward exactly equal to its slot. All five total 15. The metadata is the human-readable contract.

Slot 1: five separately observed spawn lives starting at <=250 mass that reach >=5000 and consume >=2000 enemy mass during that growth, three independent observed spawn lives reaching >=10000; daily 50000 enemy mass and 100 enemy cells. Both milestones can be earned in the same life, once per life each. No fixed growth deadline.

Slot 2: 200 cells >=100 mass, including 25 >=1000 and five >=3000, 150000 qualifying mass, 15 non-overlapping clean attack sequences (five cells, 2000 mass in <=90s, no hostile loss). The same event can count in the nested size buckets but not two clean sequences. Conservative same-packet loss clears the clean streak. Combat ratio is qualifying enemy mass divided by max(1, all known hostile/unknown-eater own mass loss). Require >=3. Positive efficiency-sensitive credits are staged until the host certifies the accounting segment complete. A fault discards provisional positive combat credits; already verified durable stats and known losses remain. This is a proposed conservative handling policy for issue #140: the final host must specify the settlement boundaries and their durability, including orderly server changes and daily rollover. It is not a continuous multi-hour server requirement. The other slots can retain independently verified enemy events. Do not promise provisional credits survive an abrupt reload. A completed trophy stays awarded even if later combat efficiency falls.

Slot 3: five sequential distinct cycles; thresholds are exported as FRAG. Start with exactly 16 confirmed owned entities; preserve the specified fraction of actual starting mass. Every disappearance must be explained by 15 verified own merges, no new owned births or hostile loss. Count only consumption by one of the tracked live fragments while >1 remains, using ordered packet events. No imposed merge deadline. If the protocol cannot prove individual merges, this slot remains unsupported until an alternative observable rule is approved.

Slot 4: five sequential attack-and-recovery cycles; thresholds exported as REC. Freeze baseline immediately before first hostile loss. Within 15s, confirmed hostile losses must exceed threshold and actual surviving mass must be at most complementary fraction. Recover 110%/120% of actual baseline without dying. Require enemy consumption during recovery >=40% of net recovered mass. A new lower low resets recovery consumption. No arbitrary recovery duration. Ambiguous pre-attack mass or missing losses must invalidate the sequence.

Slot 5: cumulative 5400000ms top 10, 2700000ms top 3, 1200000ms first at >=10000 mass, 10 separate climbs from confirmed >10 to 1 in an observed life, peak 25000, 250000 enemy mass, 500 enemy cells. Nested time counters overlap; no uninterrupted rank streak. Require >=10 reported leaderboard entries (not proof of human population). Null rank is unknown, not >10. Conservative time accounting requires fresh adjacent world snapshots with identical rank and rank epoch and <=2000ms gap; actual cadence and interval coverage must be verified by the generic host. If rank >10 is not observable in a protocol, do not manufacture a climb.

## External adapter handoff to Claude / issue #140

`new January01(checkpoint)` constructs from validated durable stats (or default); `accept(frame)` returns all currently satisfied slot IDs, not an actual award. `snapshot()` yields bounded durable counters, `restoreProgress()` validates data, `objectives(snapshot, slot)` provides exact progress metrics. `pendingCombat()` is provisional UI-only data. `closeCombatSegment(true)` settles positive combat stats only if host certifies complete loss accounting, returns candidates; call before changing life/segment or on a verified death boundary after delivering final losses. `closeCombatSegment(false)` / `resetContinuity()` discards provisional combat and unfinished attempts. The host must deduplicate candidates atomically with its ledger; this module never marks persisted awards. One shared date evaluator drives five independent predicates; adapt to final per-slot interface without instantiating redundant gameplay collectors or double-counting counters. Pending SDK registration and metadata apiVersion/capability negotiation must be finalized after #140.

### Evidence requirements

1. Only eligible official live main P1 frames initially. Full Map spectator copies, ghost observations, Practice, replay, autoplay, noneligible modes, own multibox units are excluded. Never derive from DOM/rendered mass or nick. Verify other protocols separately.
2. Immutable ordered packet-committed eats, identity by entity incarnation and connection generation. Snapshot targetSize before `_lmWuEat` overwrites it; mass = targetSize squared /100. No mutable cell references, no pooled IDs. Host deduplicates individual victim incarnations; reducer sequence watermark rejects duplicate frames, not fake re-labelled events. Frame `life` and `segment` globally unique across active page; `seq` strictly increasing across all frames of this instance; no old callback after boundary. `spawnConfirmed` true only on genuine observed new spawn, not page reload, late activation or recovery. `ownBirths` counts every new owned entity, including births and removals in a single packet.
3. `continuity:false` means the frame itself is unreliable and is discarded, with a reset. Deliver independent reliably committed known losses before invalidating an uncertain interval, or explicitly disqualify that combat segment; never hide loss evidence. Known unknown-eater loss is classified `unknown-loss`, charged in combat denominator but not a comeback. Unknown mass/ownership invalidates accounting. An eligible frame must not contain speculative or partial events.
4. Monotonic `at` in ms. `rankEpoch` changes on every rank/freshness/population transition, even between world packets; host guarantees the entire credited bracket is eligible (including mass threshold and page visibility). Do not count background/stalled/disconnected intervals or use wall-clock elapsed time. The 2-second bound is provisional. Use UTC day/year, current published date only, no retroactive or cross-midnight credit.
5. Keep incomplete sequences ephemeral; persist only validated snapshot through generic transactional checkpoint/unique award ledger. Prevent duplicate observed-life milestones on reload by not synthesizing spawn evidence. Close and recreate reducer at day/account boundary; preserve earned awards in ledger. Use one tracking writer per scope. Do not use this standalone evaluator as a storage or security authority. Local state is user-editable; client cannot prove lack of collusion.

## Required before release

Finish issue #140; align API version, capability IDs, registration and classic build; use real official packet fixtures for mass, merges, cell births, hostile loss, rank outside top ten and fresh rank intervals, final death packet and server changes; validate multi-tab storage and lifecycle, run production integration/strict compilation/regressions. Test real gameplay balance and server availability. No daily package should be published without these checks. No generic engine files or other dates belong to this package.

## Updated promotional artwork (source-preserving edition)

The canonical `banner/banner.webp` is now the 1200 × 400 fully clickable promotion, with no brand/date header or separate CTA. The shared metadata reader displays this image at its correct aspect ratio. The former 1200 × 630 explanatory artwork remains in `banner/page-hero.webp` and `banner/assets/page-hero.tex` (optional; not automatically displayed). All editable artwork is under `banner/assets/`, including independent background, typography, frame, canvas and palette/preamble files in `promo/`, plus the exact original monolithic source and reference PNG. `banner/embed.html` demonstrates the full-area website link; LM must route the same path through its generic overlay. See the parent README for the reproducible build. No daily evaluator or metadata thresholds changed.


## Common ownership contract (supersedes earlier frame signatures)

`src/ownership.ts` is a generated copy of the canonical contract in the bundle's `contracts/ownership.ts`. Every frame must independently supply `localLife` and `ownedLives`, complete for all locally controlled units. The SDK must resolve the owner of every relevant cell at the actual event, independently of display names. Unknown or contradictory ownership rejects the frame or maneuver. All tokens are opaque, generation-scoped life incarnations; do not identify players by nickname, skin, raw cell ID or colour. The common contract and day-specific field signatures are not the current production SDK interface. The metadata is an unpublished API-v2 candidate, with intentionally unsupported capability requirements. Never add to the manifest before adapter implementation, capture verification and approval. See `../OWNERSHIP-CONTRACT.md`.
