# January 2 popsplit detection coverage on Legend Mod

The coverage of January 2 r1 (`../../../days/01-02/r1/day.ts`, "The Art of the Popsplit") with this
adapter (#143). It lists the genuine popsplits that are not credited, why, and how often in a seeded
synthetic model. The rules, thresholds, capability revisions and SDK contract stay as they are. Any
change to the evidence semantics needs a new revision and the owner's review. A
COVERAGE file in `days/01-02/r1/` would break the published package's file list
(`live-trophies.js` S6, `days/README.md`), so this document sits with the adapter.

The numbers come from `node developers/tests/trophy-sdk.js`, checks J1-J7. A change that moves any of
them fails the test and must update this page. They come from a model, not from official
captures: they show which mechanism drops a sequence and how sensitive it is to timing, not how often
players meet it. Certification against official Agar.io captures is still open (#143 item 1,
`README.md` "Certification is pending").

## The path and the model

Each variant is one life. Its records go through the adapter's `record`/`detail` in the order the
collector delivers them: `x.eat`, `x.world`, then a `gap` (stall) if any, then `world`.
They then pass through the SDK's evidence builder (`trophy-core.ts` `evidenceBuilder`), the attachment
runtime and the published day script. The scenarios come from fixed seeds (201-206).

- The server sends one update per 40 ms tick. An update arrives `down` ms later (20-100) plus a jitter
  of 0-150 ms. Updates keep their order, so a late update also holds back the ones after it.
- A split request sent at `s` reaches the server `up` ms later (20-100) and takes effect at the next
  tick. The time from a request to the arrival of its cells is therefore 40-389 ms.
- The collector's stall rule is applied as in `live-game.ts:327-333`: a `gap` (stall) when the
  interval between two updates exceeds `min(GAP_MAX 1000, max(GAP_MIN 250, 6 x cadence))`
  (`live-game.ts:37`). That is about 250 ms at a 40 ms cadence.
- A single popsplit: one own cell of 2000 splits. Enemy cell E (1500) eats the child (the bait),
  E eats a virus that did not move (2500 before), and an own cell eats E's piece of 600.
- A double popsplit: one own cell of 4000 splits twice (1, then 2 cells before), and E eats the
  last child.

## True positives (credited)

| Case | Credited |
| --- | --- |
| Single popsplit, each phase well inside its window (J1) | 60/60 |
| Clean double popsplit: the second request goes out 1-200 ms after the first split's cells arrived (J1) | 60/60, all as doubles |
| A fragment of E captured first, then E itself (J3) | 12/12 |

## Must stay negative (never credited)

12 seeded variants each, with the timing of a true positive (J6). None was credited.

| Case | Why nothing is credited |
| --- | --- |
| A remote-player-only popsplit, with a local split request sent at the same moment | The request is only an intent. No own cell is born, so there is no `split` and no attempt (`day.ts:103`). Eats between remote cells are not reported (`live-game.ts:252-255`). |
| A remote popsplit after a confirmed own split | No own child is lost, so there is no target. The `virus` and `capture` records name no target (`day.ts:118-127`). |
| The child is eaten by E, then another enemy cell pops and is captured | That cell is another incarnation with another owner token (`trophy-core.ts:499-500`): `q.target` never matches. The evidence equals the "E seen again before its pop" false negative below. Without a protocol identity the two cannot be told apart. |
| An own Multibox unit eats the child (the unit alive, or closed less than 60 s ago) | On P1 the unit's cell is a remote cell. While `multibox` is set (`live-game.ts:102,188`), every packet with a remote cell is incomplete (`trophy-core.ts:598`), so the frame has no continuity (`trophy-core.ts:199,1324`). |
| An own cell eats the child (self-feeding, a merge) | Own eating own is a combat `merge` and makes no split-interaction `loss` (`trophy-core.ts:740-742`). There is no target. |
| The whole sequence while not playing (spectating) | The status is `idle`, so the frames are ineligible (`day.ts:95`). The collector also never records spectator or Full Map copies: no life (`live-game.ts:244`) and spectator copies dropped (`live-game.ts:248`, `live-trophies.js` C10). |

## False negatives (genuine popsplits not credited)

### 1. Overlapping double-split intents

- **Mechanism.** Requests wait in `pending` for `splitMs` 1000 (`trophy-core.ts:781-785,613`,
  `legend-mod-adapter.ts:105`). New own cells become a `split` only when exactly one request is
  pending, no own pop happened within 500 ms, and there are no more new cells than cells before
  (`trophy-core.ts:620`). In every other case the packet is incomplete (`trophy-core.ts:622`) and
  `pending` is cleared (`trophy-core.ts:623`).
- **Consequence.** A second request that goes out before the first split's cells arrive makes both
  splits unconfirmed. The incomplete frame resets the attempt (`trophy-core.ts:199`, `day.ts:95`).
  This loses the double and the whole popsplit, for every slot. A stray request does the same: one
  the server did not act on, such as a second key press with no cell big enough to split.
- **Why it is not credited.** The protocol does not say which request made which cell. Pairing them
  by order, cell count or position would infer split success from commands. That is the owner
  decision of 2026-12-08 (`README.md` "January 1-3").
- **Measured (J2).** The gap between the two requests runs from 0 to 880 ms in 40 ms steps, with 8
  networks per gap (184 variants each):

| Gap | 0-120 ms | 160 | 200 | 240 | 280 | 320-880 |
| --- | --- | --- | --- | --- | --- | --- |
| Doubles credited (of 8) | 0 | 1 | 3 | 2 | 7 | 8 |

  Of the 184 doubles, 133 were credited and 51 overlapped. The 51 overlapping ones credited neither
  a double nor a popsplit. A double is credited exactly when its second request went out after the
  first split's cells arrived.

  Single popsplits with a stray request at the same gaps: 139/184 credited, 45 overlapping.

  Legend Mod's hotkeys send two requests a fixed delay apart:

  - Double split: `macroSplitDelay`, default 40 ms (`app-input-actions.ts:285`,
    `history-badges.ts:18-22`). 0/8 at 40 ms.
  - Popsplit: `macroPopSplitDelay`, default 200 ms (`app-input-actions.ts:313`,
    `history-badges.ts:23-26`). 3/8 at 200 ms.

  So with these hotkeys a double is credited only when the round trip is shorter than the delay.

### 2. The same target incarnation lost after the virus pop

- **Mechanism.** The day fixes the target at the bait: `q.target` is the eater's incarnation token
  (`day.ts:118`). The `virus` record must name that eater (`day.ts:120-122`), and the `capture` must
  name it again (`day.ts:123-127`). A capture of any other incarnation is ignored, and the attempt
  then expires 2000 ms after the pop (`day.ts:101`). A capture before a seen pop drops the attempt
  (`day.ts:127`).
- **What counts as one incarnation.** One incarnation is one cell object seen by the collector
  (`live-game.ts:150-154`, a `WeakMap`). A cell that leaves view and comes back is a new object, with
  a new token and a new owner (`trophy-core.ts:499-500`). A virus eat is recorded only when both
  cells are in view (`live-game.ts:247,254`).
- **Why it is not credited.** Linking a fragment or a returning cell to E would take its identity
  from name, colour, position or size. Remote owners are tokens per incarnation and prove only that
  the cell is independent of the local lives (`README.md`).
- **Measured (J3), 12 networks each:**

| Variant | Credited |
| --- | --- |
| E captured directly | 12/12 |
| A fragment captured first, then E | 12/12 |
| Only a fragment captured (E escaped or merged into it unseen) | 0/12 |
| E left view after its pop and was captured as a new object | 0/12 |
| E left view between the bait and the pop (its pop and capture name the new object) | 0/12 |
| E's virus eat not seen (the virus or E out of view) | 0/12 |

### 3. Packet-receipt timing

- **Mechanism.** Every time is the client's receipt (commit) time:
  - the split request's `t` is `performance.now()` at send (`live-game.ts:392`);
  - a frame's `at` is when the update was committed.
  
  The protocol has no server time, and `event.time-bounds` is declared unavailable
  (`legend-mod-adapter.ts:87`). The checks:
  - Split: the cells must arrive within `splitMs` 1000 of the request (`trophy-core.ts:613`).
  - Day windows on receipt times:
    - bait within 1500 ms of the first split frame (`day.ts:101,118`);
    - virus within 1200 ms of the bait (`day.ts:101,120`);
    - capture within 2000 ms of the virus (`day.ts:101,126`);
    - more than 2000 ms between frames resets the attempt (`day.ts:98`).
  - Collector stall: a receipt interval over about 250 ms ends the stream segment
    (`live-game.ts:327-333`, `trophy-core.ts:698-701`). The day then resets at the new segment
    (`day.ts:98`). At a 40 ms cadence this always comes before the day's own 2000 ms rule.
- **Why.** The physical time of an action is unknowable on the client (`../../spec/unknowable.md`
  "Exact action time"). The windows are therefore applied to receipt times, never to an estimate
  of the server time. Near a window's edge, jitter moves a sequence either way.
- **Measured (J4).** All of these match the receipt-time rule exactly, with no other cause.

| Case | Variants | Credited | Detail |
| --- | --- | --- | --- |
| Request to cells latency (up 50 ms, down 655-1055 ms) | 54 | 25 | credited exactly when the cells arrived within 1000 ms |
| Bait at 33-42 ticks after the split (1320-1680 ms) | 60 | 31 | 3 of 30 inside 1500 ms lost, 4 outside credited |
| Virus at 26-35 ticks after the bait (1040-1400 ms) | 60 | 29 | 3 of 30 inside 1200 ms lost, 2 outside credited |
| Capture at 46-55 ticks after the virus (1840-2200 ms) | 60 | 25 | 7 of 30 inside 2000 ms lost, 2 outside credited |
| One update late by 0-400 ms during an attempt (6 per 50 ms step) | 54 | 25 | 29 stalls, each one dropped the attempt |

  Credits by delay: 0 and 50 ms: 6/6; 100 and 150 ms: 5/6; 200 ms: 1/6; 250 ms: 2/6; 300-400 ms: 0/6.

  "Outside credited" is not a false positive of the predicates: they are defined on receipt time,
  and the server-tick interval is the model's hidden truth that no client can observe.

### 4. Other classes found in the code (J5)

| Class | Mechanism | Measured |
| --- | --- | --- |
| An own virus pop up to 500 ms before the split's cells arrive | New own cells within `popMs` 500 of an own virus eat are not attributed to the split (`trophy-core.ts:584,619-622`) | 24/60 credited; the 36 within 500 ms were all lost |
| Multibox in use (a unit alive, or closed less than 60 s ago) | Every packet with a remote cell is incomplete (`trophy-core.ts:598`, `live-game.ts:102,188`) | 0/12 and 0/12 |
| An own cell lost to an eater out of view during the attempt | `unknown-loss` clears the ownership flag (`day.ts:77`) and the frame resets (`day.ts:95`) | 0/12 |

Not measured: further cases where the evidence is incomplete. Each makes its packet incomplete,
which resets the attempt:

- an own cell that leaves the world without an eat record (`unexplained`, `trophy-core.ts:598`);
- a child eaten by a cell of unknown mass (`trophy-core.ts:748`);
- more new cells than cells before, or new cells with no request and no pop (`trophy-core.ts:620-622`);
- a reconnect, world reset, status change or gap (`trophy-core.ts:536-546,694-702`).

The approved predicates turn away more sequences, by design and not as evidence losses. This page
does not count them:

- a target under 1000 mass (no `substantial`, `day.ts:135`);
- a virus that moved, or was below 1.05 x the target (`day.ts:122`);
- a capture above 0.8 x the target's pre-sacrifice mass (`day.ts:126`);
- extra splits or losses (`day.ts:107-119`).

## Summary

| Class | Mechanism | Measured (seeded model) |
| --- | --- | --- |
| Overlapping double-split intents | two requests pending at the cells (`trophy-core.ts:620-623`) | doubles 133/184; overlapping 51 (no credit at all); 40 ms hotkey 0/8, 200 ms hotkey 3/8; stray request 139/184 |
| Same target incarnation lost | capture or virus names another incarnation, or the pop is unseen (`day.ts:118-127`) | 0/12 in each of 4 variants; direct and fragment-first 12/12 |
| Split latency over `splitMs` | the request is pruned before its cells (`trophy-core.ts:613`) | 25/54 (exactly the 25 within 1000 ms) |
| Window edges with jitter | receipt-time windows 1500/1200/2000 ms (`day.ts:101`) | bait 31/60, virus 29/60, capture 25/60; lost inside 3/3/7, credited outside 4/2/2 |
| Late update (stall) | collector stall gap, new segment (`live-game.ts:327-333`, `day.ts:98`) | 25/54, 29 stalls |
| Own pop near the split | `popMs` 500 (`trophy-core.ts:619`) | 24/60 |
| Multibox, out-of-view loss | incomplete or `unknown-loss` (`trophy-core.ts:598`, `day.ts:77`) | 0/12 each |
| True positives | | single 60/60, clean double 60/60 |
| Must stay negative | | 0 of 12 in each of 7 cases |

No defect was found: no false positive, and no false negative that the specification
(`../../spec/evidence.md` "splitInteractions", `../../spec/observations.md`) says must be credited.
