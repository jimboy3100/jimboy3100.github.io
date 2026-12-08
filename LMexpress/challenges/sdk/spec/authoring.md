# Authoring a grouped day (API 3)

A day package is one classic script that registers one `TrophyGroupedDay`: one state machine for
all five slots. It holds only rules: no mod type, global, DOM, network, storage, timer, randomness
or wall clock, at evaluation or later. It is trusted first-party code, not sandboxed.

## Files

| Path | What |
| --- | --- |
| `days/MM-DD/rN/day.ts` (+ generated `day.js`) | the package; register it in `developers/typescript.sources.json`, `developers/tsconfig.check.json`, `developers/tests/fixtures/generated.json` and `.gitattributes` like every classic script |
| `days/MM-DD/rN/description.json` | `apiVersion: 3`, title, introduction, the five trials (slot n, trophies n) and `capabilities` (the ids, sorted, equal to the day's requirements) |
| `days/MM-DD/rN/banner/` | the banner contract of `days/README.md`, unchanged |

Type check it against `sdk/spec/trophy-sdk.d.ts` only.

## The day

```ts
interface TrophyGroupedDay {
  readonly apiVersion: 3;
  readonly date: string;              // 'MM-DD'
  readonly revision: number;          // N of rN
  readonly checkpointSchema: number;
  readonly requiredCapabilities: readonly { id: string; minimumRevision: number }[]; // sorted, unique
  create(checkpoint: TrophyGroupCheckpoint | null): TrophyDayMachine;
  readonly migrateV2?: (slots: readonly TrophyV2SlotCheckpoint[]) => TrophyGroupCheckpoint | null;
}
interface TrophyDayMachine {
  acceptMask(message: TrophyDayMessage): number;  // five-bit candidate mask, bit n-1 = slot n
  checkpoint(): TrophyGroupCheckpoint;            // durable progress only
  progress(slot: TrophySlot): readonly TrophyObjective[];
  resetContinuity(): void;
}
```

Register it exactly once while the SDK loads that date and revision:
`DailyTrophies.registerDay(day)`. Any other registration throws.

## Semantics

- `acceptMask` receives each relevant day message once, in order (evidence.md). It MUST validate
  the whole message before changing any state, and it returns the mask of the cumulative state
  (bits once set stay set). A mask is a candidate, never an award: the SDK awards each slot at most
  once per scope, year and date, after the ledger committed it.
- A throw, or a mask that is not an integer 0..31, faults the machine. The SDK discards it and
  creates a fresh one from the last valid checkpoint (the newest prepared or committed one), so no
  partial state of the failing message survives. After `limits.restartsMax` restarts in a session the
  day is `faulted` for that session.
- `checkpoint()` returns `{ version: 1, date, revision, schema, data }` with durable, already
  validated progress only (JSON, at most `limits.groupCheckpointChars` characters). Never an
  attempt in progress, an ownership registry, a frame or a sequence number.
- `create(checkpoint)` restores. The checkpoint may come from an older revision or schema of the
  same date: migrate it, or deliberately start fresh. Throwing disables the day for the session and
  leaves the stored checkpoint untouched (no destructive recovery).
- `migrateV2` (optional) is called once when the record holds API 2 slot checkpoints of this date
  and no grouped checkpoint. API 2 awards of the date always count: their slots are never awarded
  again.
- `progress(slot)` returns at most `limits.objectivesPerSlot` rows `{ id, label, current, target,
  done, unit }`; computed on demand, never stored except the ids of `done` rows (completed stages).
- Determinism: the same messages from the same checkpoint give the same masks, checkpoints and
  progress on every adapter and machine.

## defineGroupedDay

`DailyTrophies.authoring.defineGroupedDay(hooks)` wraps an existing optimized state machine
(`acceptMask(projected)`, `snapshot()`, `resetContinuity()`) into a `TrophyGroupedDay`:

- requirements: `hooks.capabilities`, sorted, each at revision 1 unless `hooks.revisions` names a
  higher minimum (`{ 'rank.fresh': 2 }`); duplicates, and a revision for an unlisted id or not a
  positive integer, throw;
- `create(cp)`: a checkpoint of another envelope version, date, revision or schema throws
  `Incompatible checkpoint`; otherwise `hooks.restore(cp.data)` builds the initial progress;
- every message: the header is validated (version 1, tokens, safe integer `seq >= 1`, finite
  `at >= 0`, valid ownership, `life === localLife`); a `seq` not above the last one returns 0; a
  smaller `at` throws `Clock reversed`; a skipped `seq` or another stream or life resets continuity;
- a boundary resets continuity; a `combat-settled` boundary with `complete: true` on the same stream
  and life calls `hooks.settle` first and returns its mask;
- a frame that is not eligible or not continuous resets continuity and returns 0; otherwise
  `hooks.project(frame)` is accepted by the machine;
- `checkpoint()` = `hooks.restore(snapshot())` inside the envelope (so an invalid snapshot throws);
- after any throw the machine stays faulted.

The January 1 and 2 days (`days/01-01/r1/`, `days/01-02/r1/`) and the January 3 candidate
(`sdk/candidates/`) use it unchanged in behaviour.

## Authoring helpers

`DailyTrophies.authoring` also gives `slotsFromMask`, `identity`, `validOwnership` and
`independent` (trophy-sdk.d.ts). Use them instead of copies.

## Testing a package

`DailyTrophies.dispatcher(day, offers, checkpoint?)` is the deterministic in-memory reference used by
the runtime: negotiation once, then `accept`, `checkpoint`, `progress`, `stop`. Day tests feed it
synthetic `TrophyDayMessage`s; `node developers/tests/trophy-sdk.js` shows the pattern. A day's tests
should cover the known solutions, near misses, every continuity break it relies on, restore from each
schema it ever wrote, and that nothing is awarded twice.

## Publication

Only with owner approval: add `{ "date": "MM-DD", "revision": N }` to `manifest.json` with the
description, the package, the banner and the tests. Publish `rN+1` instead of changing a released
revision. Awards are unique per scope, year, date and slot across revisions and APIs.

A grouped day's folder is `days/MM-DD/rN/`: `description.json` (`apiVersion: 3`, its `capabilities`
exactly the ids of `requiredCapabilities`, five trials), `day.ts` and its generated `day.js`
(registered in `developers/typescript.sources.json`; the game loads it through `_lmLoader.load`
after negotiation) and `banner/`. `trophy-sdk.js` K4 checks the manifest and the descriptions;
`live-trophies.js` J checks on a fake clock that each published day loads and negotiates on its UTC
date only.
