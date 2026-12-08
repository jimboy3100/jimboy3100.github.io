# January 1-3 grouped day candidates (not published)

The portable January 1-3 candidates of branch `review/trophies-jan01-03-portable-20261208`
(commit `7366acb3852d`, `LMexpress/challenges/candidates/january-01-03-portable`) as grouped days
of the Daily Trophy SDK (API 3). Each `01-0N-r1/day.ts` is one classic script that registers one
`TrophyGroupedDay` through `DailyTrophies.authoring.defineGroupedDay`.

They are **not published**: they are not in `../../manifest.json` and not under `../../days/`. Only
`developers/tests/trophy-sdk.js` loads them. Publishing needs owner approval, the description and
banner of the review branch, and an adapter whose offers are certified for every required
capability. The Legend Mod adapter offers all of January 1 and 2 (not yet certified; the limits of
January 1's `climbs` and January 2's doubles are in `../adapters/legend-mod/README.md`); January 3
needs capabilities it declares unavailable.

## What changed from the candidate

Nothing in the rules. The rule code of `januaryNN.ts` and `day.ts` is copied verbatim except:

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

## Required capabilities

| Day | Capabilities |
| --- | --- |
| 01-01 | `combat.accounting`, `combat.eats`, `lifecycle`, `merge.natural`, `ownership`, `rank.fresh`, `source.agario.live`, `world.cells` |
| 01-02 | `combat.eats`, `interference`, `lifecycle`, `ownership`, `source.agario.live`, `split.confirmed`, `virus.remote`, `world.mass` |
| 01-03 | `combat.eats`, `event.time-bounds`, `interference`, `jump.motion`, `lifecycle`, `ownership`, `party.ownership`, `source.agario.live`, `source.agario.party`, `split.confirmed`, `split.lineage` |

## Verification

- `node developers/tests/trophy-sdk.js`: registration, negotiation with the Legend Mod adapter
  (January 1 and 2 negotiate, January 3's declared gaps), canonical frames through the SDK runtime,
  January 1 and 2 objectives from collector records translated by the real adapter.
- Equivalence with the candidate (done once when they were adapted): the candidate's own suites run
  against these compiled scripts and `DailyTrophies.dispatcher` in place of its `defineDay` and
  `activate` gave the candidate's results: regression 104 + 76 + 103, dispatcher and ownership 293,
  differential 48466 comparisons, canonical 674 assertions.
