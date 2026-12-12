# January 3: Legend Mod FFA alternative (unpublished)

**Owner approval required for material rule changes.** This candidate does not certify the original cooperative tricksplit. The archived original specification, evaluator, and artwork remain at `../../../candidates/january-01-03-portable/january-03-r1/`. The candidate metadata is `description.json`, with a static alternative preview in `../../../candidates/january-01-03-portable/january-03-r1/alternative-preview.html` referencing the existing original artwork (no new or duplicated images). The artwork illustrates the original 16-piece cooperative concept, not a proof of these alternative rules. Nothing is in the publication manifest.

## Observable sequence

1. Official Agar.io FFA, eligible P1, complete ownership registry with exactly one local life. Reject Multibox; the adapter also invalidates foreign-cell evidence while a unit exists or has recently closed. A confirmed split from exactly one cell yields one new child in a committed update, with both own cells present. The split packet must have no combat events or unexpected mass growth.
2. Within 1,000 ms on the monotonic **receipt/commit clock**, that exact child consumes at least two distinct independent smaller player cells (each below the starting total mass; maximum 15). No remote affiliation or common donor is claimed. Preserve both own cells and reject losses, merges, further splits/births, discontinuities, unknown ownership, duplicate victims, captures by another own cell or unexplained child mass growth.
3. In a subsequent committed packet the same child consumes a single target of at least 2,000 mass and greater than the original total own mass. Before the target packet, the child's committed mass must already exceed the target mass, and the sum of its split birth mass and prior captured mass must account for that. The observed child mass must not exceed the budget (one mass unit per fragment plus two for radius rounding). The capture packet also obeys the budget and both own cells survive.
4. Slot 4 additionally requires complete `consumption.own` records to match local player-cell captures, with no other recorded consumption (including pellets, ejected mass, viruses, or self-feeding). Only the initial own.added event for the verified split is allowed. This is intentionally conservative; packet-coalesced attempts with no prior committed mass are uncredited.

## Five slots

| Slot | Required progress | Evidence specific to slot |
| --- | --- | --- |
| 1 | 10 qualifying captures | Common |
| 2 | 15 qualifying captures within 750 ms of split commit | Common receipt clock |
| 3 | 10 qualifying captures of targets >=5,000 and >=2x starting mass | Common |
| 4 | 25 qualifying clean captures | Common + consumption.own |
| 5 | 60 qualifying captures, including 15 targets >=3x starting mass and 10 targets >=10,000 | Common |

Common: source.agario.live, lifecycle, ownership, combat.eats, split.confirmed, interference, world.cells (implies world.mass). No new adapter offers; no new observation families, polling, scans, sockets, services or dependencies. Existing authoring.independent and defineGroupedDay handle canonical ownership and continuity; exact committed child tokens eliminate the need for guessed split lineage or motion tracking. The active attempt holds at most 15 victim tokens and a few scalars. Idle frames allocate no attempt. The six durable counters saturate at the maximum target needed by unfinished slots. The clean calculation stops as soon as its counter reaches 25; after its committed award the SDK drops consumption.own at the next continuity boundary. Every other capability remains genuinely necessary for any remaining slot. When all five are awarded, the SDK releases the evidence subscription.

## Material differences from the original

- **No verified donor/party ownership:** human teammates cannot be proved by the official protocol, nor can the four donor split rounds, 16 descendants, retained donor fragment or donor survival. The alternative credits independent cell consumption, not necessarily a cooperative transfer. An ordinary split followed by only one capture does not count; an ordinary split followed by the full chain can count. A genuine cooperative maneuver can be rejected if its evidence coalesces in one packet. No names, skins, colours, relay claims or inferred identities are used.
- **No physical jump/timing:** 1,000/750 ms are differences between monotonic commit timestamps, not server physical occurrence bounds. The original 350/300 ms donor fragmentation/response thresholds are removed. A second split is forbidden, but original propulsion is not claimed.
- **Eligibility:** only the existing official FFA adapter; Party is not enabled. Multibox is excluded. No new capability is declared by the adapter.
- **Clean slot:** both own cells survive and recorded consumption is clean, rather than both human participants surviving. The numerical targets and five trophy tiers are unchanged, but difficulty is not demonstrated equivalent. A meaningful alternative approval and realistic live evidence/calibration are release gates.
- **Persistence:** schema 2 is intentionally incompatible with the earlier unpublished schema 1 counters; never convert cooperative counts into alternative counts. Existing ledger handles date/scope/slot uniqueness, awards and restore. No transient attempt is persisted.

Test coverage and benchmark results are recorded separately. No production manifest or published day is modified.
