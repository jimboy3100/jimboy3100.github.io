# Category 01-14 r5: Survive the Darkness (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 4 (`../r1/` to `../r4/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238)

- **DC-C05, objectives.** The night running now is shown after each unfinished trial's durable row (SDK contract
  1.12.0 `attempt`):
  - slot 1: the night time credited since an observed nightfall (`light-night`, seconds of 60; stalled time is not
    credited, as in the rule);
  - slot 2: the captures of this night (`hunter-night`, of 5);
  - slot 3: the deep night held so far on the theme clock from 8:00 (`deep-held`, seconds of 60), while the hold
    stands (1,500+ mass without ejected mass, no hostile loss);
  - slot 4: the night survived so far on the theme clock since an observed nightfall (`dawn-night`, seconds of 300;
    dawn follows the theme clock, stalls included, as the rule does);
  - slot 5: the same night time (`nightmare-night`), the peak mass of this night without ejected mass
    (`nightmare-peak`, of 2,000) and the captures of this night (`nightmare-captures`, of 5), all of a night that
    began at an observed nightfall. The fresh top ten is not shown (at most three rows).

  These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
  restart at 0 wherever the rules end the night (a break that is no settled stall, the day, a new life).
- Rules, thresholds, keys and schema 1 are unchanged.

## Tests

`node LMexpress/challenges/days/01-14/r5/tests.js`: revision 4's checks, the C05 rows (in the night, across a settled
stall, after a break, a night without an observed nightfall, deep night and its end, dawn, a completed slot), the
migration of revision 1 to 4 checkpoints and the refusal of a revision 5 checkpoint by revision 4.
