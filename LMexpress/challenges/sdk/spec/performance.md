# Performance limits

The SDK observes; it must never cost gameplay. Rule LM-R01 of the repository applies: no gameplay
operation waits for the SDK, and every queue and every piece of work is bounded.

## Limits (`DailyTrophies.limits`)

| Limit | Value | When hit |
| --- | --- | --- |
| `budgetMs` | 4 ms per delivery slice | the slice stops and continues later (`schedule(fn, 0)`) |
| `queueMax` | 1024 day messages | the queue is dropped and one gap boundary replaces it (`counters.overflow`) |
| `ownCellsMax` | 16 cells in `world.cells` | malformed: dropped, gap |
| `combatMax`, `splitMax` | 4096 records per transaction | malformed: dropped, gap |
| `cooperativeMax` | 256 events per transaction | malformed: dropped, gap |
| `consumptionMax` | 256 records per transaction (the API 2 staging bound) | malformed: dropped, gap |
| `ownersMax` | 64 local lives | malformed: dropped, gap |
| `groupCheckpointChars` | 20480 JSON characters (5 x the API 2 slot limit of 4096) | the checkpoint is invalid: the machine faults |
| `stagesPerSlot` | 64 completed stage ids | further ids are not stored |
| `objectivesPerSlot` | 8 rows | invalid progress: the machine faults |
| `callMs` | 50 ms for one `acceptMask` | the machine faults (`slow`) |
| `costMs` | 250 ms per 1000 calls | the machine faults (`slow`) |
| `restartsMax` | 3 restarts from checkpoint per session | then `faulted` for the session |
| `saveEveryMs` | 5000 ms | the periodic save while progress changed |
| `deltasMax` | 512 changed cells per update (`observe.cell-deltas`) | the family is `overflow` for the update, its view empty |
| `eatsMax` | 256 eats per update (`observe.consumption`) | the family is `overflow` for the update, its view empty |
| `inputsMax` | 32 inputs between two world transactions (`observe.input`) | further inputs are dropped, the family is `overflow` |

API 2 keeps its own identical bounds (4 ms slices, 1024 records, 256 staged records per update,
4096 characters per slot checkpoint).

## Cost model

- No day active (nothing published, unavailable, other tab): the adapter is subscribed to status
  and lifecycle only; the engine hooks pay one property check each; no evidence family is built.
- Day active: one shared validation pass per transaction, proportional to its records; one frozen
  copy; one queue; one machine. No per-frame scan of the world, no timers per objective, no polling,
  no new sockets, no rendering dependence, no game writes. Storage is asynchronous and batched.
- Observation families (contract 1.3.0): the adapter reads the demand plan once per update and
  builds only the requested families, into buffers it reuses; a family not requested costs nothing
  (no read of its inputs, no engine callback, no allocation). Slot demand narrows the plan as slots
  are awarded; with every slot awarded nothing is requested and the adapter's per-update work stops
  at the plan check. Target for an active family set: at most 0.1 ms at p95 and 0.5 ms at p99 of
  extra cost per committed update, to be measured in browsers before a day relying on families is
  published (the node checks of `trophy-sdk.js` F6 and `live-trophies.js` F6 report counts and
  indicative times only).
- Progress views are computed on demand; the host repaints at most every 500 ms and only when
  something changed.

## Measuring

Node conformance tests prove bounds and ordering, not browser frame time. Before a day is published
on a mod, measure on real captures and in browsers: p50, p95, p99 and maximum cost per transaction
of the adapter, the SDK ingress, the machine and storage; allocations; queue age and pressure; frame
time impact on low-end machines, at high latency, with Full Map, Multibox, Party and burst loads.
Standalone microbenchmarks (such as the candidate dispatch medians) do not guarantee browser FPS.
Change a limit only with such measurements.
