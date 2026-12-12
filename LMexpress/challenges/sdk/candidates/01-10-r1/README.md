# January 10 - The Five-Minute Gauntlet (unpublished candidate)

Five trials, 15 trophies. API 3 grouped day. Run `node LMexpress/challenges/sdk/candidates/01-10-r1/tests.js` from the repository root.

The canonical objectives are in description.json. Mass Rush, Hunter, Unsplit King, Split Master and King of the Land adapt the Day 10 proposals to existing SDK evidence. The SDK cannot infer complete opponent elimination, map contraction or arbitrary Expanding Land server eligibility; the candidate counts verified enemy-cell captures instead. First-place duration requires fresh rank and a stable epoch, credited world intervals, and ten listed players. Confirmed split child identity (not nickname or count change) is required for Split Master; the capture must occur on a later update. The single-cell objective is limited to committed observations, not unobserved between-packet events. Known party, Multibox, eject consumption and uncertain ownership/evidence reject attempts; intentional cooperation cannot be ruled out. Whole-life trials start only at an observed spawn and cannot restart after a gap until a new life. Split Master may start a fresh sequence after continuity resumes.

Only completed counters are checkpointed; no partial clock or identity state is persisted. The candidate uses the existing first-party SDK and adapter. No new collectors, shared runtime, server code, manifest entry, or changes outside the candidate directory. The preview reads only local description metadata. Thresholds require playtesting and official capture certification before publication, and the proper published-day build registration and banner review are required at release. Other unpublished daily packages may be under parallel development; review for overlap before publication.

## Verification

- Strict TypeScript compilation against trophy-sdk.d.ts and an isolated declaration of the SDK global, with noUncheckedIndexedAccess and noPropertyAccessFromIndexSignature enabled; generated day.js from day.ts.
- Node syntax checks: day.js and preview.js.
- Candidate tests: 48 checks passed. The existing actual SDK loads the package, negotiates FFA and rejects Party mode; tests cover all five positive paths, interrupted and invalid attempts, deadline, exact split-child ownership, rank freshness/epoch, duplicate captures and checkpoint validation.
- Actual Legend Mod adapter to SDK to in-memory test ledger: three synthetic growth lives delivered one slot-1 trophy with durable progress, zero malformed messages and zero evaluator faults. This also verifies the adapter's raw ":ffa" mode and a nonzero interval in the first confirmed spawn frame; the candidate relies on negotiated eligibility and starts its deadline at the observed frame.
- No live official server gameplay, browser preview visual review, or device/performance certification was performed. No full repository build registration yet (candidate only).
