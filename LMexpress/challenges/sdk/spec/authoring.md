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
  leaves the stored checkpoint untouched (no destructive recovery). The runtime never passes a
  checkpoint of another date or of a newer revision than the one served (a withdrawn revision): it
  refuses that one itself (`faulted`, reason `restore`, the record kept). Awards and completed stages
  are kept by the runtime across revisions whatever `create` does with the progress.
- `migrateV2` (optional) is called once when the record holds API 2 slot checkpoints of this date
  and no grouped checkpoint. API 2 awards of the date always count: their slots are never awarded
  again.
- `progress(slot)` returns at most `limits.objectivesPerSlot` rows `{ id, label, current, target,
  done, unit }`; computed on demand, never stored except the ids of `done` rows (completed stages).
  `unit` says how the generic HUD and the profile's Today view show `current / target`
  (`DailyTrophiesBrowser.objectiveText`): `ms` and `seconds` as a clock time (`0:00 / 30:00`,
  `1:02:05 / 1:30:00` from an hour), every other unit (`count`, `mass`, `ratio`) as the whole number.
  A time objective must declare `ms` or `seconds`; as `count` it would show raw milliseconds.
  Contract 1.12.0 (#238): with `defineGroupedDay`, `hooks.attempt` adds rows of the attempt running now after the
  durable rows (below).
- Determinism: the same messages from the same checkpoint give the same masks, checkpoints and
  progress on every adapter and machine.

## defineGroupedDay

`DailyTrophies.authoring.defineGroupedDay(hooks)` wraps an existing optimized state machine
(`acceptMask(projected)`, `snapshot()`, `resetContinuity()`) into a `TrophyGroupedDay`:

- requirements: `hooks.capabilities`, sorted, each at revision 1 unless `hooks.revisions` names a
  higher minimum (`{ 'rank.fresh': 2 }`); duplicates, and a revision for an unlisted id or not a
  positive integer, throw;
- `create(cp)`: a checkpoint of this revision and schema: `hooks.restore(cp.data)` builds the initial
  progress. A checkpoint of an older revision of the same date (contract 1.11.1): `hooks.migrate({
  revision, schema, data })` (optional) returns its progress in this revision's terms, checked by
  `hooks.restore` like every checkpoint, or `undefined` to start from the initial state on purpose;
  a day without `migrate` starts that progress from the initial state (never disabled; the awards and
  completed stages stay). Another envelope version or date, a newer revision, another schema of this
  revision, or a revision or schema that is not a positive integer throws `Incompatible checkpoint`;
  a throw of `migrate` or of `restore` disables the day for the session (record kept);
- every message: the header is validated (version 1, tokens, safe integer `seq >= 1`, finite
  `at >= 0`, valid ownership, `life === localLife`); a `seq` not above the last one returns 0; a
  smaller `at` throws `Clock reversed`; a skipped `seq` or another stream or life resets continuity;
- a boundary resets continuity; a `combat-settled` boundary with `complete: true` on the same stream
  and life calls `hooks.settle` first and returns its mask;
- a frame that is not eligible or not continuous resets continuity and returns 0; otherwise
  `hooks.project(frame)` is accepted by the machine;
- `checkpoint()` = `hooks.restore(snapshot())` inside the envelope (so an invalid snapshot throws);
- `progress(slot)` = `hooks.objectives(snapshot(), slot)`, then (contract 1.12.0, #238, optional) the rows of
  `hooks.attempt(machine, slot)`: the attempt running now (a hold's credited seconds, the units or actions of a run, a
  phase), read from the machine's continuity state, which `resetContinuity` clears. They are display only: the SDK
  makes every such row not done (never a completed stage), leaves out a row that breaks the row rule or repeats an id,
  shows none when the hook throws or returns no array, and keeps all rows within `limits.objectivesPerSlot`; none of it
  faults the machine, changes a mask or reaches a checkpoint. Return no row for a slot already achieved, restart a value
  wherever the rules restart the attempt and show only what the rules would credit;
- after any throw the machine stays faulted.

The January 1 and 2 days (`days/01-01/r1/`, `days/01-02/r1/`) and the January 3 candidate
(`sdk/candidates/`) use it unchanged in behaviour.

### Slot demand (contract 1.3.0)

`hooks.slotCapabilities` (optional): five lists, one per slot, of the day's own requirements that
only that slot needs (an id the day does not require, or not five lists, throws). The SDK then
requests only what the unfinished slots need, plus every requirement no slot lists: an awarded
slot's own capabilities stop being computed from the next continuity boundary (gap, life end,
reset), never in the middle of a running attempt. Once every slot is awarded nothing is requested at
all. A machine that reads a family must have it listed for every slot whose objectives use it; the
frames of a narrower subscription lack the views no unfinished slot needs.

## Authoring helpers

`DailyTrophies.authoring` also gives `slotsFromMask`, `identity`, `validOwnership` and
`independent` (trophy-sdk.d.ts). Use them instead of copies.

### Recognition helpers (contract 1.3.0)

`DailyTrophies.authoring.watch({ windowMs, nodesMax?, episodesMax?, idsMax?, samplesMax? })` gives a
day's own recognition code a small store for split ancestry and motion, created when the day needs
it and fed from its frames (`observed.cells`, `observed.ownCells`, `world.cells`, `combat`). The
bounds default to and may not exceed the SDK's ceilings: 64 lineage nodes per episode, 4 episodes at
once, 256 identities, 8 motion samples per identity; `windowMs` 1..60000.

- `begin(key, root, t)` starts an episode; `relate(key, child, parents, known, t)` adds a child with
  its candidate parents: one parent the source reported is `known`, one compatible candidate the day
  inferred is `unique`, several are `multiple` (no depth), none `unknown`. An inferred step is never
  promoted to `known`.
- `sample(id, t, x, y, r)` keeps the newest samples of a watched identity (committed positions only);
  `motion(id)` returns them.
- `lineage`, `depth`, `frontier` (the live identities; `remove` takes one out) and `valid` answer per
  episode. A bound reached invalidates the episode concerned (`valid` false, every answer `unknown`):
  facts are never dropped silently.
- `expire(t)` ends the episodes older than `windowMs`; `reset()` drops everything. Call `reset` in
  `resetContinuity` and on a subscription change: nothing outlives an attempt.

The helper holds no rule: what starts an episode, which candidates a child has and what a lineage
proves are the day's. Every call is bounded by the options.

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

A revision may be published while its date is live (players already have progress of `rN` that
day). Their stored checkpoint is then of the older revision: `rN+1` receives it in `create` (with
`defineGroupedDay`: `hooks.migrate`, else the initial state), so the day stays enabled, the awarded
slots are never awarded again and the completed stages stay. Declare `migrate` when the older
progress still means the same in the new rules (for example a counter whose meaning is unchanged);
otherwise let it start fresh. Test both directions with `DailyTrophies.dispatcher`: the `rN`
checkpoint into `rN+1`, and the `rN+1` checkpoint refused by `rN` (`trophy-sdk.js` L10a-L10e).

A grouped day's folder is `days/MM-DD/rN/`: `description.json` (`apiVersion: 3`, its `capabilities`
exactly the ids of `requiredCapabilities`, five trials), `day.ts` and its generated `day.js`
(registered in `developers/typescript.sources.json`; the game loads it through `_lmLoader.load`
after negotiation) and `banner/`. `trophy-sdk.js` K4 checks the manifest and the descriptions;
`live-trophies.js` J checks on a fake clock that each published day loads and negotiates on its UTC
date only.
