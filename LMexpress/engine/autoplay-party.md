# Autoplay in Party mode (#249)

## Scope and authorization

The existing Autoplay engine owns one coordination state, no new engine, setting, panel, service or
connection. The coordinator runs in `:party` mode with the global Autoplay switch on, only where
automation is allowed (`_apPartyPlace`, owner decision kept from 0b80ddb74): a Practice run (`_lmPractice`
on the main stand-in socket and on each participating unit socket) or the owner's own Expanding Land
servers (`_isExpandingLandClient`; the units play on the main player's server). On agar.io and every
other third-party server the Party code stays off. This does not change ordinary FFA/Experimental decisions, the global
toggle, manual controls, Practice/Daily Challenges assisted eligibility, player creation or login.
The page's Practice arena still maps Party to FFA and has one player; the multi-player behavior is
currently exercised only in the existing offline Node simulation.

## Coordination phases and responsibilities

`_apParty` is the only plan owner. It observes the existing registry, owned cells and per-player
safety decisions. No timer owns the phase and no new scheduler runs. Every eligible existing
decision can update the plan; action geometry and transport acceptance remain with the existing
`_apPartyAct`, `_apCommit`, `_apPartyGuard`, and split safety checks.

| Phase | Entry and exit |
| --- | --- |
| 0 Observe / farm | Wait for a stable roster and current safety observations. Select a ready single-cell carrier (largest eligible cell if there is no viable incumbent), then a nearby ready single-cell supporter with surplus mass. No elapsed-time-only trigger. |
| 1 Consolidate | Only the chosen supporter may request existing transfer actions. The carrier holds. One successful split-feed or up to four ejects; no further sends at the cap. A timeout, loss of readiness or unsafe participant cancels the plan. |
| 2 Split-ready | Requires observed carrier mass gain of at least 40 and donor mass below its starting mass after a successful transfer request; these are observations, not proof of attribution. Wait for in-flight split-feed hold and carrier cooldown. The existing split safety/transport checks decide whether one split is permitted. Timeout or failed conditions release the plan. |
| 3 Recover | No cooperative actions. Allow actual fragmentation to resolve and the donor to replenish. Retain the viable carrier instead of rotating by round number. Recovery timeout releases the plan, not an instruction to feed or split; an otherwise healthy fragmented carrier stays assigned until ready. |

Named responsibilities are available in `_apParty.roles` (current source number keys):
carrier, supporter, farmer (low mass), scout (distant healthy member), reserve (other healthy
member), recovering (unsafe/stale, fragmented or replenishing). Carrier and supporter alone can
return action-role values to the current transfer executor. Farmer/scout/reserve/recovering use
the existing guarded independent fallback; new formations or tactical actions belong to the
separate movement/transfer/safety workstreams, not this coordination change. The existing danger,
virus and manual macro priorities remain above cooperation.

A donor with a successful send is latched until observed mass falls and later recovers to the
pre-plan floor. A same-snapshot decision after a send cannot clear the latch. A request with no
observed drop can be released only after the bounded recovery timeout outside its active transfer.
The observations cannot establish which pellet or blob produced the gain. This is a conservative
local planning heuristic, not a confirmed transfer protocol or official reward signal.

## Identity, readiness and coordination interface

- Participants come from the existing P1/Multibox owner and their own cell lists, never nicknames.
  Unit currentness, removal/close state, socket readiness (when exposed), transform and centre
  readiness are checked. In Practice every participant must have a local Practice transport.
- The roster signature contains main connection/life generation plus each member's source number,
  slot epoch, connection generation and life. A replacement main connection object is also a new
  session. Any change resets plan, samples, named roles, recharge and in-flight action state.
  A roster with fewer than two eligible participants clears it. These resets occur at the next
  decision; global OFF clears coordination synchronously, including without another world update.
- Safety samples come from each deciding player's actual local decision. A sample older than
  500 ms, a manual macro, aim hold, danger, virus flight or pending double split cannot authorize
  cooperation. The carrier/supporter must each remain ready. No waiting on another socket.
- The stable numeric phase/role interface is: phase 0/1/2/3 (observe/consolidate/split-ready/recover);
  action role 0/1/2/3 (independent/hold/support/split). `carrier` and `supporter` are source numbers,
  not player identity; `sig` and `epoch` must match before interpreting them. `roles`, `samples` and
  `recharge` are plan state owned by the coordinator. Other workstreams read the plan and return
  their safety/action results via the current decision/action boundaries; do not mutate a second
  coordinator or reuse a role across generations. `_apPartySent` records only successful transfer
  sends. `cycle` counts retired consolidation/split plans, not confirmed transfers or trophies.
- Time constants are local policy: 250 ms roster stabilization, 500 ms sample freshness, 8 s
  consolidation limit, 1 s split-ready limit, minimum 1 s recovery and 15 s recovery release.
  No action rate, simulation physics, server protocol or external automation permission is changed.

## Techniques and integration boundaries

Existing feed/eject, split-feed, teammate guard, virus avoidance, border handling and split safety
are reused; their detailed geometry is not redesigned here. Advanced manual tricksplit,
reverse tricksplit, cannonsplit and rescue feeding remain unimplemented/unverified. Agent
workstreams responsible for transfer geometry, movement/formation and overall safety should
coordinate on the single state/interface above. Do not treat the roles as separate engines.

## Physics: documented, approximated, assumed

| Rule | Where it comes from | Status |
| --- | --- | --- |
| A cell eats another of 1.25 times less mass once that cell's centre is inside (radius - other radius / 3) | MultiOgar, and `practice-sim.ts` | simulator; live agar.io values not verified |
| Party mode has FFA eating rules between party members (no team protection) | agar.io behaviour as players know it | **assumption**: not verified against a live server; the simulator models it so |
| Mass from radius: mass = radius² / 100 | the server's size field, used everywhere in LM | used as a rule |
| Speed per 40 ms tick: 2.2 · r^-0.439 · 40 | `practice-sim.ts`, `mb-motion-conf.js` | simulator approximation |
| Split: half the mass, thrown with a boost of 780 · r^0.0122 that loses 1/9 per tick (about 750 units in 20 ticks) | `practice-sim.ts` | simulator approximation; Autoplay uses 760 (`_AP_SPLIT`) and a 600 split-feed reach |
| Eject: the cell loses 18 mass, a 14-mass blob flies about 780 units | `practice-sim.ts` | simulator approximation (the live amounts differ between servers) |
| Merge after baseSeconds · (1 + 0.000777 · mass), rounded to ticks | `practice-sim.ts` | simulator approximation |
| A virus (100 mass) pops a cell of 1.25 times its mass, eats ejected mass and shoots after 7 feeds; at most 16 cells | MultiOgar, `practice-sim.ts`; the cell limit from `application.lmMaxPlayerCells` | simulator; the live cell limit comes from the server's configuration |
| Teammate copies in a unit's view match its own cells by place and size | `_apFriend` (#137) | LM rule; a server tick apart they can differ by about 25 units |


The constants in the existing action implementation remain simulator choices. None is a measured
live-server constant.

## Verification

Run the existing `node developers/tests/autoplay.js` offline fixtures. They exercise two and six
players with the Practice simulator, mass-ledger conservation, unintended teammate consumption,
mode/place isolation, the main player, large rosters, global stop and safety interruption. The
coordination-specific fixtures exercise named roles, no elapsed-time-only feed/split, successful
send bookkeeping, observed mass changes, sticky carrier, generation resets and local-unit denial.
The old forced rotation assertions are replaced by condition-based assertions; prior timer-cycle
metrics are historical baselines, not a target to reproduce. No official server, real network
traffic or production readiness is claimed.
