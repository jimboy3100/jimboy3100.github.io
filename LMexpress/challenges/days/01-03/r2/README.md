# January 3, revision 2: The Art of the Tricksplit

Revision 2 of the grouped day (API 3) for the #223 per-slot reachability review (`../../../INVENTORY.md` R3-1).
Revision 1 (`../r1/`, its README describes the rule) stays as released and superseded. The canonical text is
`description.json`; the rules are `day.ts` (built to `day.js` by `developers/tools/build-typescript.js`);
tests: `node LMexpress/challenges/days/01-03/r2/tests.js`.

## What changed from revision 1

- A target must be larger than the split child was at its birth (half the starting mass), not larger than the
  whole starting mass: at the server's ~1.25x eat ratio revision 1 needed the child to gain 75% of the starting
  mass from two player cells within one second (3,000 at a 4,000 start), and slots 3 and 5 needed 2-3.25 times it.
- The child may also grow by 20 mass plus 2% of its birth mass that the evidence does not name (pellets on the
  split flight, an estimated 7-14 of 1-4 mass in an ordinary field); the fragments alone must still explain being
  larger than the target. Flawless Execution still allows nothing but the counted player cells.
- Thresholds: 1 capture / 3 within 750 ms / 2 targets of 3,000+ and 1.5x the child's birth mass / 3 clean /
  8 captures with 3 targets larger than the starting mass and 2 of 5,000+.

Checkpoint keys and schema 3 are unchanged (`triple` counts targets larger than the starting mass, `huge`
targets of 5,000+).
