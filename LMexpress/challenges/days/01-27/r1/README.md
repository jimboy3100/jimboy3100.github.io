# Category 01-27 r1: The Art of Defense (released; superseded by r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, owner approval 2026-12-12); superseded by r2 (#238), which
`../../../manifest.json` lists. Kept unchanged as the released record: its awards count there and its checkpoint is
migrated. Certification of the Legend Mod adapter's offers on official captures is pending (`../../../MATRIX.md`).

## Evidence

combat.eats, consumption.own, interference, lifecycle, merge.natural, observe.cell-deltas, observe.own-cells,
observe.party, observe.source, observe.units, ownership, source.agario.live, world.cells, world.interval,
world.mass. All are offered on `agario.ffa` by the Legend Mod adapter; Party is refused.

The day requires `observe.source` **revision 2** (contract 1.11.0, B1's positions capability): its `border`
is the map border in the frame of every observe.* position, so each position is placed on the map. A frame
before the border is known, or with an own cell centre outside it (a position of another frame), is
ineligible and drops every running attempt; a hostile centre outside the border is no hostile. A new border
is a new source revision, which also drops every attempt. Distances are compared with combined radii (centre
distance against a multiple of `r1 + r2`), a ratio independent of the frame's centre and scale, so no
conversion to the canonical frame is needed. An adapter below minor 11 is refused (reason `revision`).

## Rules

- Eligible: official FFA (`observe.source` mode `:ffa` or `agario.ffa`), one local life (`observe.units`,
  `ownership`), no party token or relay claim (`observe.party`), every observation family complete. Anything
  else drops every running attempt.
- A **hostile** cell is a player cell of the update's cell deltas without a local owner; under the rules
  above it is another player's cell. Nothing is claimed about that player's intent.
- A **threat**: a hostile cell updated in this update, with at least twice the mass of one of the earning
  life's cells and a centre distance of at most 2 × (r1 + r2) from it.
- An **encounter** with a hostile incarnation starts at its first threat. It ends when the hostile is farther
  than 3 × (r1 + r2) from every own cell, leaves the view, is eaten or has not been updated for 2 s. The same
  incarnation starts a new encounter only after the previous one ended and at least 10 s after it started.
  The hostile cache holds at most 128 incarnations and 64 encounters (a crowd beyond that starts no further
  encounter: fewer threats, never more).
- The **threatened fragment** of an encounter is the nearest threatened own cell at its start. It
  **survives** when that exact incarnation still belongs to the earning life 10 s later.
- Geometry is gap-bounded: a frame more than 1 s after the previous one (or whose interval does not match),
  another stream, life or source revision, or an incomplete family drops every encounter, run and pending
  survival. A checkpoint keeps only the five counters.
- Slot 1: five survivals, each of a different hostile incarnation.
- Slot 2: three times, at the start of an encounter with exactly four own cells, the same four incarnations
  for 20 s with no loss record and every count change explained (births and natural merges).
- Slot 3: a run from an update with eight or more cells keeps at least eight of those incarnations for 60 s,
  with every count change explained, while threats from three different hostile incarnations begin against
  them.
- Slot 4: five times, a survival followed by the capture (combat `enemy`, an independent victim) of that same
  hostile incarnation within 60 s; each hostile once.
- Slot 5: a run from an update with eight or more cells and 10,000 or more mass, with no loss of any kind
  (combat `loss` or `unknown-loss`, consumption `loss` or `own.removed`) and every count change explained,
  in which threats from five different hostile incarnations begin and are survived and 5,000 enemy mass is
  eaten, ending in a natural recombination to one cell (an update with one cell after several, with a merge
  and no birth). Reaching one cell ends the run either way.

## Balancing notes (B5.8)

Issue #223 asked for distance in combined radii, distinct encounters with a cooldown, gap-bounded geometry,
exact incarnations and no claim of intent; these are the rules above. The thresholds (two and three combined
radii, 10 s, 20 s, 60 s) are provisional until calibrated on official captures (D15). Slot 3 depends on the
official recombination timer: eight cells kept 60 s need cells whose merge timer is still running, so the
certification run must confirm that it is reachable at the masses a fortress is usually held at; if not,
lower the hold to 45 s in a revision 2. A player who stays near a big cell on purpose can farm encounters;
the cooldown, the one-credit-per-hostile rule and the 10 s survival keep that slower than real defence,
and collusion between two players is out of scope as in every other day.

Tests: `node LMexpress/challenges/days/01-27/r1/tests.js` (positive and negative fixtures for every slot,
thresholds below, at and above, the cooldown, continuity breaks, the border (none yet, own cell outside,
hostile outside and on it, an empty border, an adapter below minor 11), duplicate messages, faults,
checkpoint restore).
