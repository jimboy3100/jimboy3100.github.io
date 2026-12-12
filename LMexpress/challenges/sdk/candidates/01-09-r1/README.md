# January 9 candidate: Conquer & Survive

Unpublished API 3 rules, five slots / 15 trophies. Canonical objectives: description.json.

## Integration

SDK 1.4 registers and validates observe.mode-competition. The Legend Mod adapter advertises it for official Teams and Battle Royale, not FFA or Party. The live collector forwards committed game observations using the existing packet and life-cycle hooks. The same daily ledger retains completed counters when changing modes.

- Teams: fresh opcode-50 shares and exact server RGB, never rendered colors or nickname affiliation. Verified hostile cell captures and bounded personal mass/interval observations. Unknown or invalid evidence interrupts progress.
- Battle Royale: observed opcode-177 start, opcode-178 active population and opcode-180 own final position. A count of at least 20 in an active round is a conservative lower bound on starting population. It does not establish distinct human participants. Cell death does not itself close an observed competition round; duplicates and incomplete rounds cannot award wins.
- No new network traffic. No day code accesses engine globals, networking or storage.

## Repeatable tests

From repository root:

```sh
node LMexpress/challenges/sdk/candidates/01-09-r1/tests.js
node LMexpress/challenges/sdk/candidates/01-09-r1/integration-tests.js
```

27 rule checks passed. The synthetic end-to-end fixture uses the actual collector, adapter, SDK, day and ledger interface. All five awards persisted exactly once (15 trophies), across Teams and Battle Royale, including duplicate results and a sub-threshold round.

## Release gates

Official live protocol capture and balance verification remain required. Confirm exact server palette matching, opcode ordering and population semantics in both modes. Regenerate JavaScript using the pinned compiler and run the complete repository TypeScript/generated-file checks on the final shared-branch merge. The merged JavaScript was exercised in the fixture, but generated-file parity and the full merged SDK suite have not been independently confirmed. Do not publish until these checks and owner approval. The manifest is unchanged; the preview SVG is candidate artwork, not the published WebP banner.
