# Autoplay in Party mode (#249)

Party cooperation is part of the existing Autoplay engine (`LMexpress/engine/autoplay.ts`, the
`_apParty*` functions). It follows fixed rules, with no learning and no randomness. There is no new
panel, setting, service or engine. It runs only when all of these hold:

- the connection's game mode is `:party` (`legendmod.gameMode`);
- it is a place where automation is allowed (`_apPartyPlace`). That means one of the owner's own
  Expanding Land (LegendWorld) servers, found by the one existing Expanding Land client test
  `_isExpandingLandClient` (`el-teams.js`), or a Practice run, found by its stand-in socket's
  `_lmPractice`. On agar.io and every other third-party server the Party code stays off, and Autoplay
  plays as in FFA. A check confirms it: agar.io `:party` ends in the same world as without the Party
  code, while Expanding Land and Practice `:party` cooperate;
- Autoplay is on (the one global switch: J, the phone's AI button; Pause and off stop every player at once);
- at least two of your own players play. The team is the main player while it plays (P1) and every
  Multibox unit that Autoplay may drive (`_apUnitOk`: playing, open, its place verified). They are
  found by ownership (each player's own cell list), never by a nick.

In FFA and every other mode, and for a player alone, nothing changes. `developers/tests/autoplay.ts`
checks this: the same 20 s simulated run, with and without the Party code, ends in the same world.
Daily Challenges and Practice eligibility are unchanged, because a run with Autoplay on is
`assisted` (`live-game.ts`, `practice.ts`). Autoplay opens no connection, spawns nobody and signs
nobody in.

## The cycle

One cycle for the team (`_apParty`). Whichever player decides first after a phase's time is up moves
it on, so every player reads the same state.

1. **Spread** (6 s): each player plays on its own, as in FFA.
2. **Feed** (at most 8 s): the carrier is the next member in turn (P1, P2, ... by number), so the role
   rotates every cycle. The carrier holds still. Each other member comes to 200 units of the
   carrier's edge and feeds it:
   - with a **split-feed** when it has one cell, each half keeps at least 200 mass, the carrier is
     1.4 times a half (a cell needs 1.25 times to eat) and the half's throw reaches. The feeder then
     follows its half for 400 ms. No mass is lost;
   - otherwise with **ejects**: one every 100 ms while its biggest cell has more than 200 mass, as the
     existing teammate feed does;
   - only along a line that no virus or other cell crosses. A virus eats ejected mass, and once fed
     7 times it shoots a new virus toward the carrier.

   The phase ends when no feeder has mass left to give and no split-feed half is still on its way.
3. **Split** (at most 1 s): the carrier splits once toward the most food, if there is room for both
   pieces (each keeps 200 mass) and no piece passes or lands near an enemy, a virus that would pop it
   or a teammate. The team then spreads again.

**Stopping cleanly**: the team goes back to Spread with no carrier at the next decision when:

- a member joins or leaves (dies, closes, stops playing);
- Autoplay is switched off or on. Off stops every player at once, and on starts at cycle 0;
- the carrier has a danger, a virus or a shot to deal with. The next member carries next.

Your own split and feed macros still win over Autoplay's actions (`_apMacroBusy`).

**Safety first, in every phase**: the virus shot, the escape and the virus flight come before any
Party role. Every flight's heading keeps clear of teammates (`_apHaz`). Every other aim keeps your
cells 60 units off every teammate cell, whatever the masses (`_apPartyGuard`). Cells of about the same
size that overlap become food for each other as soon as one grows or two of a teammate's pieces
merge; the first version only guarded pairs already 1.25 times apart, and the simulation found two
teammates eaten that way. Every split (prey, double, corner, cyclic, split-feed) is refused where a
piece passes or lands near a teammate (`_apPartySplitOk`). The carrier is the one intended target of
a split-feed's half.

**Bounded work**: the members are the players you started (the Multibox capacity of #240). Each
decision reads their own cell lists once. The guard and the split check cost your cells times the
teammates' cells; with 15 players of 16 cells each, that is 224 teammate cells per decision. Nothing
is kept between decisions.

## Techniques: what is done

| Technique | Status |
| --- | --- |
| Teammate feeding (ejects) | done: the feeders feed the carrier |
| Split-feed | done (the conditions above) |
| Mass consolidation and rotating carrier | done: the cycle |
| Cyclic split and regroup | done: Feed, then Split, then Spread, repeated |
| Virus awareness | done: the feed line, virus flight, split landing, and pellets on a virus are not farmed |
| Border and corner awareness | done: standoff points clamped to the map; escapes and the corner split as before |
| Splitrun (split away from a danger) | existing corner split of the escape, unchanged |
| Popsplit / double split onto prey | existing double split, unchanged (now also kept off teammates) |
| Tricksplit, reverse tricksplit, cannonsplit | not done: a 4-way or eject-then-split throw into a teammate needs timing the simulator does not verify |
| Rescue feeding (feeding a teammate that is in danger) | not done: it would send mass toward a danger; left as an owner decision |

## Physics: documented, approximated, assumed

| Rule | Where it comes from | Status |
| --- | --- | --- |
| A cell eats another of 1.25 times less mass once that cell's centre is inside (radius - other radius / 3) | MultiOgar, and `practice-sim.ts` | simulator; live agar.io values not verified |
| Party mode has FFA eating rules between party members (no team protection) | agar.io behaviour as players know it | **assumption**: not verified against a live server; the simulator models it so |
| Mass from radius: mass = radius² / 100 | the server's size field, used everywhere in LM | used as a rule |
| Speed 2.2 · r^-0.439 per 40 ms tick | `practice-sim.ts`, `mb-motion-conf.js` | simulator approximation |
| Split: half the mass, thrown with a boost of 780 · r^0.0122 that loses 1/9 per tick (about 750 units in 20 ticks) | `practice-sim.ts` | simulator approximation; Autoplay uses 760 (`_AP_SPLIT`) and a 600 split-feed reach |
| Eject: the cell loses 18 mass, a 14-mass blob flies about 780 units | `practice-sim.ts` | simulator approximation (the live amounts differ between servers) |
| Merge after 30 s + 0.0777 % of the mass in seconds | `practice-sim.ts` | simulator approximation |
| A virus (100 mass) pops a cell of 1.25 times its mass, eats ejected mass and shoots after 7 feeds; at most 16 cells | MultiOgar, `practice-sim.ts`; the cell limit from `application.lmMaxPlayerCells` | simulator; the live cell limit comes from the server's configuration |
| Teammate copies in a unit's view match its own cells by place and size | `_apFriend` (#137) | LM rule; a server tick apart they can differ by about 25 units |

Every constant of the cycle (6 s, 8 s, 1 s, 200 mass, 200 / 450 / 60 units, 1.4 times, 400 ms)
was chosen for the simulator. None is a measured live-server constant.

## Fixtures (`node developers/tests/autoplay.js`)

The real Autoplay drives Multibox units P2-Pn in the Practice simulator (`practice-sim.js`, a bare
world: pellets, viruses, no bots). Each unit decides on its own view, and its sends steer its
simulated player. There is no server and no socket. The checks:

- 2 players for 60 s and 6 players with 3 viruses for 90 s: repeated cycles, every member a carrier
  in turn, mass passed by ejects and split-feeds, no teammate cell eaten unintended, nobody dead;
- the place gate: agar.io `:party` has no Party role and the same world as without the Party code;
  Expanding Land and Practice `:party` cooperate;
- the team's mass equals its ledger to 0.01: pellets in, plus ejected mass eaten, plus viruses eaten,
  minus 18 per ejecting cell. Ejected mass is the only loss: 22 % of what is ejected
  (`feedLoss` reports what did not reach a teammate);
- FFA (and `:experimental`) end in the same world with and without the Party code; `:party` does not;
- a big player farming past a small teammate never eats it. In FFA, own players stay invisible to
  each other as before, and there it eats it;
- clean stops (a feeder closes, the carrier dies, Autoplay off and on, the carrier in danger);
- P1 as carrier: it holds, and P2 feeds it;
- 15 players of 16 cells: 224 teammate cells read per decision, none kept afterwards; per-decision time;
- simulator physics: a split-feed passes the half whole, 10 ejects give 140 for 180, and cells under
  1.25 times each other overlap uneaten.

## Limits

- The Practice arena of the page switches `:party` to `:ffa` and plays one player
  (`practice.ts`), so Party cooperation is exercised in the node simulation, not in the page's arena.
  On Expanding Land it runs only if those servers offer a `:party` mode.
- Simulation results do not show that the behaviour works on live servers.
- The rotating carrier moves mass on every cycle. With two players, mass goes back and forth, and each
  eject pass costs 22 %. The 60 s fixture ends below its starting mass for that reason (its ledger
  shows it). A split-feed loses nothing, but it needs a carrier at least 0.7 times the feeder.
