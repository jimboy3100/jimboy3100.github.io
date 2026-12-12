# January 13 — Multibox Mastery (unpublished candidate)

**Staged package (#223 B3):** the canonical day is [days/01-13/r1](../../../days/01-13/r1/) (day.ts, description.json, banner and tests.js; slot 1 is now Triple Threat, three units). This folder is the frozen candidate snapshot it came from; change the rules only there.

Five trials, 15 trophies. API 3. Uses the existing observe.units, observe.input and observe.party families. No new collectors, shared runtime, network, manifest entry or game mutation.

The original Double Strike, Quad Kill and Sixfold Dominance capture requirements cannot be certified: the adapter only attributes P1's own combat; secondary-player cells are unknown in P1's view, and combat evidence is incomplete while Multibox is active. The candidate substitutes focused split/eject requests (not successful splits, kills or captures). Double Switch and Quad Control are explicitly renamed. These alternatives need owner approval before publication. Mass holds use credited intervals between consecutive observations; no time at the initial frame, after a gap or with zero credit. A change to the living roster resets unfinished attempts; a different qualifying mass roster resets its hold. All attempts exclude known party participation, ineligible sources, and incomplete evidence. No claim is made about unseen deaths between updates or collusion. Completed counters only are persisted. The SDK's current ownership and input offers are not certified on real official FFA captures; live balance and compatibility require testing before publication.

Run node LMexpress/challenges/sdk/candidates/01-13-r1/tests.js from the repository root.
## Verification

Pinned TypeScript 5.7.3 strict isolated compilation and Node syntax check passed. 40 candidate checks passed, including adapter-to-runtime-to-ledger synthetic action pairs, durable slot 2 award, and zero malformed messages or evaluator faults. No official live-game or browser certification was performed.

The collector now rejects cached secondary mass if its monotonic receive/apply timestamps are missing, future-dated, uncommitted or more than one second old. Day 13 treats an explicitly incomplete family as a continuity break rather than an evaluator fault. The candidate stays unpublished pending the full repository build, browser integration and official gameplay certification.
