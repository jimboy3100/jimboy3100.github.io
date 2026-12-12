# January 4, revision 2: The Art of the Counterattack

Revision 2 of the grouped day (API 3) for the #223 per-slot reachability review (`../../../INVENTORY.md` R4-1).
Revision 1 (`../r1/`, its README describes the observable rule) stays as released and superseded. The canonical
text is `description.json`; the rules are `day.ts` (built to `day.js` by `developers/tools/build-typescript.js`);
tests: `node LMexpress/challenges/days/01-04/r2/tests.js`.

## What changed from revision 1

- The remote cell that eats a fragment (and that your child then captures) must be larger than your split child
  at its birth (half the starting mass), not larger than the whole starting mass: revision 1 made the child steal
  at least four fragments while that cell ate one.
- The confirmed split may commit within 600 ms of the observed fragmentation batch (revision 1: 350 ms, which a
  human reaction plus the round trip and a server tick meet only part of the time).
- Lightning Reflexes: the capture within 1,000 ms of the batch (revision 1: 750 ms).
- The Counterattack Legend: one capture totalling 7,500+ (revision 1: 10,000+).

Against the Giants (5,000+ and twice the starting mass), the triple rule, the counts and checkpoint schema 2 are
unchanged.
