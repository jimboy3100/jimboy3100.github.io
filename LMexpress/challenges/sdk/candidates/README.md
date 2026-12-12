# January 1-3 grouped days: two published, one candidate

This page describes the January 1-3 adaptation only. Every other folder here is an unpublished candidate of
another category (January 4-18, PRO GAMING for 01-22); [../../INVENTORY.md](../../INVENTORY.md) lists them all with
their status, required capabilities, tests and owner decisions (#223).

The portable January 1-3 candidates of branch `review/trophies-jan01-03-portable-20261208`
(commit `7366acb3852d`, `LMexpress/challenges/candidates/january-01-03-portable`) as grouped days
of the Daily Trophy SDK (API 3). Each `day.ts` is one classic script that registers one
`TrophyGroupedDay` through `DailyTrophies.authoring.defineGroupedDay`.

- **January 1 and 2 are published** (owner approval 2026-12-08): `../../days/01-01/r1/` and
  `../../days/01-02/r1/` hold `day.ts`, `description.json` (`apiVersion: 3`) and the review
  branch's banner, and `../../manifest.json` lists both at revision 1. The Legend Mod adapter offers
  everything they require; the certification of those offers on official captures is pending
  (`../adapters/legend-mod/README.md`; January 1's `climbs` and January 2's doubles are there too).
- **January 3 stays a candidate** here (`01-03-r1/day.ts`), not in the manifest. The original cooperative rules need unavailable capabilities; the FFA alternative
  negotiates on Legend Mod. See [RULES.md](01-03-r1/RULES.md) for material changes requiring owner approval. Only `developers/tests/trophy-sdk.js`
  loads it.

## What changed from the candidate

For the original adaptation, nothing in the rules except January 1's `climbs` (owner decision, below). The rule code of
`januaryNN.ts` and `day.ts` is copied verbatim except:

- the module `import` and `export` keywords are gone (classic script, everything inside one IIFE);
- the contract helpers (`slotsFromMask`, `identity`, `validOwnership`, `independent`) come from
  `DailyTrophies.authoring`, the same functions;
- the candidate's projection view types (`WorldCombatView`, `SplitInteractionView`,
  `CooperativeMotionView`, `Ownership`) are copied into each file; the shared record types are the
  public `TrophyCombatEat`, `TrophySplitInteraction`, `TrophyCooperativeEvent` and `TrophyTimeBounds`;
- `satisfied`, exported only for the candidate's own tests, is left out where the day never calls it
  (January 2 and 3);
- in `validate` of January 2 and 3 the event loop asserts the declared event type
  (`f.events as readonly SplitInteraction[]` / `CooperativeEvent[]`): the `Array.isArray` check
  before it types a readonly array as `any[]`. A type-only change, commented in the file: the
  emitted `day.js` is byte for byte the same and every field is still checked at run time.

The requirements become `{ id, minimumRevision: 1 }`; the checkpoint envelope, header validation,
ordering, gap and boundary handling are the candidate's `defineDay`, unchanged (`defineGroupedDay`).

### January 1 `climbs` (owner decision 2026-12-08)

Slot 5's `climbs` counted a rank 1 after a fresh rank above 10; Agar.io lists 10 rows and never
sends a rank above them, so the objective (and slot 5) could never complete. The owner chose a
revised capability over changing the day: January 1 now requires `rank.fresh` at revision 2
(`revisions: { 'rank.fresh': 2 }`) and also sets its outside-the-top-ten state when the rank view's
`outside` marker is true over at least 10 listed rows while alive and fresh. Its projection passes
`listed` and `outside` on (two new frame fields, validated with the header). Nothing else changed:
the climb is still rank 1, fresh, with at least 10 ranked, once per observed life; a death, a new
life and every continuity break still clear the outside state, so a spawn or a death is never a
climb. The checkpoint schema (1) and every other predicate and threshold are unchanged.

### January 2 double popsplits (owner decision 2026-12-08)

Double splits stay uncredited when the evidence is ambiguous, as documented: the day counts only
`split.confirmed` splits. A second request sent after the first split's cells arrived is a second
confirmed split, evaluated by the day as usual. Two split requests pending together (the usual quick
double split) were all ambiguous until contract 1.2.2 (#143); since then the SDK's evidence builder
proves one split step at a time where the count allows it (one own cell before, one new cell: the
first split; the next update's cells: the second), and confirms nothing when both steps' cells
arrive in one update or more than one own cell was there before. The note in
`../../days/01-02/r1/day.ts`, kept byte for byte with the published package, describes the 1.2.1
evidence. No rule of the day changed and none is relaxed for Legend Mod (`trophy-sdk.js` D7 and D17
check the cases).

## Required capabilities

| Day | Capabilities |
| --- | --- |
| 01-01 | `combat.accounting`, `combat.eats`, `lifecycle`, `merge.natural`, `ownership`, `rank.fresh` (revision 2), `source.agario.live`, `world.cells` |
| 01-02 | `combat.eats`, `interference`, `lifecycle`, `ownership`, `source.agario.live`, `split.confirmed`, `virus.remote`, `world.mass` |
| 01-03 original | `combat.eats`, `event.time-bounds`, `interference`, `jump.motion`, `lifecycle`, `ownership`, `party.ownership`, `source.agario.live`, `source.agario.party`, `split.confirmed`, `split.lineage` |
| 01-03 alternative | \`combat.eats\`, \`consumption.own\` (slot 4 only), \`interference\`, \`lifecycle\`, \`ownership\`, \`source.agario.live\`, \`split.confirmed\`, \`world.cells\` |

## Verification

- `node developers/tests/trophy-sdk.js`: registration, negotiation with the Legend Mod adapter
  (all three negotiate; January 3 alternative remains unpublished), canonical frames through the SDK runtime,
  January 1 and 2 objectives from collector records translated by the real adapter; K4: the
  manifest lists exactly January 1 and 2 and their descriptions declare their requirements.
- `node developers/tests/live-trophies.js` J: on a fake clock each published day loads and
  negotiates on its UTC date only; January 3 and any other date load nothing but the manifest.
- Equivalence with the candidate (done once when they were adapted): the candidate's own suites run
  against these compiled scripts and `DailyTrophies.dispatcher` in place of its `defineDay` and
  `activate` gave the candidate's results: regression 104 + 76 + 103, dispatcher and ownership 293,
  differential 48466 comparisons, canonical 674 assertions.
