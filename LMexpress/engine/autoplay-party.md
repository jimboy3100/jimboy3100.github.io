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
| 2 Split-ready | Requires a successful transfer send, at least 40 mass that the carrier's own view saw reach it (`_apPartyReceipt`, below), a carrier gain and the donor below its starting mass. A send alone, a pellet gain or a mass change elsewhere is not enough. Wait for in-flight split-feed hold and carrier cooldown. The existing split safety/transport checks decide whether one split is permitted. Timeout or failed conditions release the plan. |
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
are reused. Advanced manual tricksplit, reverse tricksplit, cannonsplit and rescue feeding remain
unimplemented/unverified. The mass, movement, scaling and Practice findings of the separate
workstreams (issue comments 7697097033, 7697275384, 7697334670, 7697336512) are reconciled into this
one owner as follows.

### Transfer outcomes (AP249-F03)

- **What the engine counts as a transfer.** `_apPartyReceipt` runs in the carrier's own decision on
  its own view. A blob (`isEjected`) or a piece of the supporter that touches a carrier cell is
  watched (at most 32). If it is gone at the carrier's next decision, it was taken at the carrier and
  its mass counts as received. If it drifted off, it is dropped. The protocol names no blob's owner,
  so this is an observation, not proof of ownership. A blob of someone else eaten at the carrier also
  counts. The offline fixtures check the rule against the simulator's own events.
- **Refused sends.** A transfer action that the transport refuses (or that the guard turns away)
  ends the plan at once (`_apPartyRefused`). There is no second try in the same plan and nothing is
  counted. The next plan starts after the normal recovery.
- **Fragmented members.** A fragmented supporter does not feed (as before). A fragmented carrier now
  gets no feed either: the feeder is not kept off the carrier's cells, so a small piece of the carrier
  could be eaten on the way. Its own play goes on.
- **Not adopted from the mass workstream: its Practice-only reserve veto.** That veto allowed no
  split-feed, no cyclic split and at most one eject a phase. It would remove the cooperation the owner
  asked for (no capability removal). The costs it measured stay documented (an eject destroys 4 of 18
  mass, 22 %), and the cap of four ejects per plan and the donor recharge latch still limit them.
- **Offline ledger** (`developers/tests/autoplay.ts`). The simulator events tag every piece and blob
  at birth, before any eating, with the intended donor and carrier. The ledger then classifies each
  one: delivered to the intended carrier, eaten back by the donor, eaten by someone else, retired
  (merged, popped or compacted), or still in flight. A send that made nothing counts as "uncreated".
  The checks:
  - each piece and blob has exactly one of these outcomes;
  - every feed -> split acceptance of the engine has delivered mass in that same plan (supporter to
    carrier);
  - a gain plus a donor loss with nothing seen reaching the carrier is not accepted;
  - a refused send ends its plan after one try.

### Movement

- **The supporter's route.** The supporter goes to its place by the carrier only along a route that
  passes no teammate cell (within the 60 guard) and no virus that pops it (`_apPartyRouteClear`; a
  cell already that near may only move away). If the direct place is blocked, the place is turned
  around the carrier in up to four bounded steps of 22.5 degrees. If none is clear, the supporter
  plays on its own and the plan times out as before.
- **What stays.** The geometry is static (this decision's places, no prediction). It is not a path
  planner and adds no action. There is still one supporter per plan, so the movement candidate's
  multi-feeder formation ring is not needed.
- **Fixtures.** Route refusal past a teammate and past a virus, the fragmented carrier, and 2, 3, 6
  and 10 players (one fragmented member, a virus) in the Practice physics: all inside the map, no
  death, no teammate eaten, a retired member not driven, and off stops all.

### Aggregate cost and the unit-decision budget (AP249-F05, LM-R01)

**Why a budget.** Every unit's cursor entry runs in the same 40 ms net tick (`net-tick.js`), and each
unit decision reads the whole team, so one round of decisions grows with the square of the roster.
Offline (a vm, P2-P(n+1) units in `:party`, 4 pieces each, 150 pellets), one unbounded round took:

| Units | 2 | 3 | 6 | 10 | 15 | 30 | 53 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Whole round, p50 (ms) | 1.2-2.5 | 3-6 | 8-15 | 10-28 | 31-52 | 119-193 | 316-560 |
| One decision, moving average (ms) | 0.7-1.1 | 1.1 | 1.6-2.5 | 1.6-2.3 | 2.6-3.2 | 3.4-4.2 | 6.3-8.0 |

The ranges come from several runs on a shared, loaded machine. From about 15 units up, the round no
longer fits the tick, and at 53 it held the main thread for a third of a second or more every tick.

**Two hot spots found by profiling.** Both are fixed without changing any result:

- `_apFarm` checked every pellet against every hazard. In `:party` the hazards include every nearby
  teammate cell, so the cost was pellets x teammate cells. The viruses are now picked out once per
  decision.
- The guard, split and route checks read each teammate cell's place again for every one of your
  cells. They now read it once per decision (`_apTmX/Y/R`).

The scaling workstream's shared ownership read was measured without a consistent gain (7697275384,
7697334670). It is not adopted.

**The bound** (`_apUnitTurn`, `_AP_UNIT_BUDGET_MS` = 8 ms per 40 ms window):

- Each window takes at most K = 8 / (the mean decision cost) unit decisions.
- The turns go round the units that asked, in slot order, K per window, each unit once. Every unit
  decides every units / K windows, and none decides twice before the others.
- Steady state: once a window has spent 8 ms, no further unit decides in it. A switch-on of many
  units is bounded the same way.
- A unit waiting for its turn keeps its last aim (the server holds it, as between two world
  updates) and decides at its turn on the newest view. Nothing is queued and nothing catches up.
- Fresh lives (AP249-F08): a new socket or a new life decides at once only while the window has
  spent less than 16 ms (`_AP_UNIT_FRESH_MS`, twice the budget). A burst of new lives comes in over
  the next windows, in slot order.
- A unit's time is its whole entry: the collection of its view and its decision.
- These are admission limits, not a deadline: a decision that has started is not stopped, so one
  slow decision can still make its window longer than the budget.
- Up to K units, nothing changes: every unit decides at every world update.
- P1's own decision is not counted. 8 ms is a local policy, reversible in one constant.

**Measured with the bound, before AP249-F08** (same fixture, 12 windows paced at 40 ms; historical
numbers: the fresh-life limit and the whole-entry accounting came later, and `autoplay.js` prints the
current `#249 F05 aggregate` lines):

| Units | 6 | 10 | 15 | 30 | 53 |
| --- | --- | --- | --- | --- | --- |
| Decision time per window, max (ms) | 7.9 | 9.4 | 10.3 | 8.7 | 6.7 |
| K | 4 | 4 | 3 | 2 | 1 |

- **Retained heap.** After teardown it moved by -9 MB to +12 MB between sizes with no forced GC: no
  growth with the roster.
- **Party scratch.** It was empty after every decision at every size.
- **Supported limits.** A unit decides about 25 x K / units times a second: every world update up to
  about 4-9 units (the K of this vm), 4 a second at 15 units, under 1 a second at 53.
- **Cooperation at large rosters.** It stops on its own once a member's safety sample is older than
  500 ms. The units still play on their own, at the reduced rate.
- **First aims.** Before AP249-F08 the first decision of a new socket was not bounded (53 at once
  took about 0.3 s here). Since AP249-F08 a burst of first decisions stops at 16 ms of spent time
  per window and the rest come in the next windows (`autoplay.js` "AP249-F08": 53 new lives at
  2 ms, at most 8 decisions in any window, each life's first decision within 13 windows).
- **Limits of these numbers.** They are offline numbers in a vm, where globals are slower than in a
  page. They are not a browser frame budget and not evidence of live capacity on any server.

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

### Manual physics evidence (Practice workstream, `developers/tests/practice.ts`)

The fixtures are bare offline worlds (seed 9, 6000-unit map, no decay, no bots, no food refill) with
fixed manual commands, not the Autoplay policy. They use explicit simulator owners, even with equal
nicknames.

| Fixture | Verified simulator outcome |
| --- | --- |
| Split-feed, two owners | 600 donor, 1000 receiver: one thrown 300 piece taken; donor 300, receiver 1300, combined 1600 |
| Missed feed / receiver too small | No capture, both survive, the donor merges back to 600 after its timer, never early |
| Two owners, three rounds | 6 splits, 6 natural merges, 6 intended eject transfers; 1600 -> 1576 (788 each); reproducible |
| Six owners, three rounds | 18 splits, 18 merges, 18 intended eject transfers; 4800 -> 4728 (788 each); reproducible |
| Default merge base | Two 300-mass pieces still apart after 15 s; their timer is 925 ticks (37 s) |

The rounds use a 1 s merge base to exercise recovery quickly. They are scripted primitives in a
benign world: no proof of tactical cooperation with moving enemies or of live merge timing.

Limits of the evidence:

- **Splitrun, tricksplit, reverse tricksplit, cannonsplit, popsplit, rescue feeding.** The simulator
  has the primitives (split boost, movement by mass, border clamp, virus pop and shot), but none of
  these named techniques is validated. The split drill's "trick" and "pop" labels score action counts
  and timing, not those techniques. One 40 ms step handles each player's split before its queued
  eject, then movement and eating. Finer live input order is not proven.
- **Simulator artifacts.** A piece is capped at 22500 mass. A shooting virus resets 198 mass into two
  100-mass viruses (+2). A whole-world ledger has to include both; the team ledger of the fixtures
  avoids them.

### Interactive multiplayer Practice (AP249-F04): proposal only

The page's Practice arena still maps `:party` to `:ffa`, plays one human owner and keeps its Multibox
exercise disabled. Multi-player cooperation is shown only in the Node simulations. The Practice
workstream's proposal for an interactive offline version stays a proposal until the owner asks for it.
It would need:

- one world and clock, with each local slot bound to its simulator owner and generation;
- per-owner input routing, view, camera and ownership set. `encodeFrame` drains the world's events
  once, so a second view would see none of them: the events have to be snapshotted once and fanned
  out;
- an exact restore of the previous mode;
- no network, login, spawn or reward path.

## Verification

Run the existing `node developers/tests/autoplay.js` offline fixtures. They exercise two and six
players with the Practice simulator, mass-ledger conservation, unintended teammate consumption,
mode/place isolation, the main player, large rosters, global stop and safety interruption. The
coordination-specific fixtures exercise named roles, no elapsed-time-only feed/split, successful
send bookkeeping, observed mass changes, sticky carrier, generation resets and local-unit denial.
The old forced rotation assertions are replaced by condition-based assertions; prior timer-cycle
metrics are historical baselines, not a target to reproduce.

The same test also covers:

- the transfer provenance ledger and the receipt rule (AP249-F03);
- the route and fragmented-carrier movement checks;
- the split with no direction;
- the unit-decision budget (deterministic, with a fixed cost per decision on the test clock);
- the printed aggregate measurement.

`node developers/tests/practice.js` holds the manual physics fixtures. No official server, real
network traffic or production readiness is claimed.
