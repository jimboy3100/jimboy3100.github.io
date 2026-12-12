# Daily Challenges inventory (#223)

The one maintained inventory of the monthly Daily Challenge calendar: every category 01-01 to 01-31, where
its work is, what it needs, what the owner still has to decide and how far it is from release. Keep it
current in the same commit as any change to a day package, a candidate, the manifest or the SDK version.

Snapshot: 2026-12-12, after merging master `eee346a922` into `challenges` `1861b54d59` (#223 phase 1).
Calendar rules: the UTC date maps to the reusable category `01-DD` every month (README.md); 5 slots and 15
trophy points a day; a published revision never changes in place; only `manifest.json` publishes.

Legend for the table:

- **Status**: `published` (in master's manifest, served), `staged` (complete package in `days/`, not in the
  manifest), `candidate` (`sdk/candidates/`, never loaded by the live calendar), `none` (nothing exists).
- **Negotiates**: what the Legend Mod adapter (version 6, contract 1.5.0) offers for the package's required
  capabilities, by mode: `ffa`, `party` (opt-in Party-local descriptor), `teams`, `br`. `unknown X` means
  the package requires a capability id that is not in the registry (it can never run until X lands).
- **Tests**: the package's own test and its result on this snapshot (all run with `node <file>` from the
  repository root), plus the shared suites that cover it.
- **Art / text**: `banner/` is a complete banner page (index.html, style.css, banner.webp); `art` is
  artwork only (svg, tex or webp, no page). Every description is English only; the other languages fall
  back to English (the description texts are not in `developers/i18n`).

## The 31 categories

| Day | Intended theme | Source (path @ SHA or place) | Candidates, alternatives, rejected | Required capabilities / negotiates | Tests | Art / text | Status | Integration gaps | Owner decisions | Release |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | First Legend | `days/01-01/r1` (published 2026-12-08) | origin: `candidates/january-01-03-portable/january-01-r1` (archive) | combat.accounting, combat.eats, merge.natural, rank.fresh r2, world.cells; ffa OK | trophy-sdk.js (D, K, J), live-trophies.js J: pass | banner/ + page hero; EN | published | official-capture certification of the adapter offers pending | none | released (keep r1 and its awards) |
| 02 | Popsplit | `days/01-02/r1` (published 2026-12-08) | archive in portable candidates | combat.eats, interference, split.confirmed, virus.remote, world.mass; ffa OK | trophy-sdk.js D7/D17, live-trophies.js: pass | banner/; EN | published | double-split ambiguity documented (uncredited); certification pending | none | released |
| 03 | Tricksplit | `days/01-03/r1` (#223 B2, from `sdk/candidates/01-03-r1` @ 17eeef3b87, which stays as the candidate record) | original cooperative rules (portable `january-03-r1`): rejected (D3), needs party.ownership, split.lineage, jump.motion, event.time-bounds (unprovable) | combat.eats, consumption.own, interference, lifecycle, ownership, source.agario.live, split.confirmed, world.cells; ffa OK; experimental, teams, br, party-local refused | `days/01-03/r1/tests.js` 77: pass; trophy-sdk.js K4-K13 (candidate) | banner/ (new original art of the FFA chain) + README; EN | staged | certification on official FFA captures (D15): recognition precision/coverage, achievable thresholds, packet-path cost | D3 applied (FFA alternative); thresholds B2-1 | not released |
| 04 | Reverse tricksplit / Counterattack | `days/01-04/r1` (#223 B2, from `sdk/candidates/01-04-r1` @ b43de29cb3, which stays as the candidate record) | none | combat.eats, lifecycle, observe.cell-deltas, observe.consumption, observe.own-cells, ownership, source.agario.live, split.confirmed, world.mass; ffa OK; experimental, teams, party-local refused | `days/01-04/r1/tests.js` 75: pass; `developers/tests/trophy-jan04.js` (candidate) | banner/ (original art of the three steps) + README; EN | staged | certification on official FFA captures (D15): batch inference precision/coverage, achievable thresholds, packet-path cost | thresholds B2-2 | not released |
| 05 | Solo against the world | `days/01-05/r1` (#223 B2, from `sdk/candidates/01-05-r1` @ e5c4c44b64, which stays as the candidate record) | none | combat.eats, consumption.own, lifecycle, observe.party, observe.units, ownership, rank.fresh (rev 2), source.agario.live, world.interval, world.mass; ffa OK; experimental, teams, party-local refused | `days/01-05/r1/tests.js` 80: pass; trophy-sdk.js (candidate) | banner/ (the candidate's original art) + README; EN | staged | certification on official FFA captures (D15): pattern recognition, achievable thresholds, packet-path cost | solo semantics and thresholds B2-3 | not released |
| 06 | Clan FFA (owner, #221) | `days/01-06/r1` Clan Warfare @ 2a23a351bd (master) | PRO GAMING retargeted to 01-22 in its candidate folder (decision D2); #221 candidate `feature/january-06-clan-ffa` f0065d4a85: superseded by 2a23a351bd | observe.clan-ffa (1.4.0) + ownership; ffa OK | trophy-sdk.js JAN6 R1-R26, N1-N2, P1-P4, S1-S9; reconnect.js (command 16); relay Rust test: pass | banner/ (+embed); EN | staged | relay redeploy with Agile op 47 command 16 pending; `clanTrophyReports` menu control at publication; thresholds need real clan play | D1: calibrate thresholds, approve publication | blocked on relay deploy + owner |
| 07 | Experimental | `sdk/candidates/01-07-r1` @ 3c742d2ea1 | none | consumption.own, observe.source, rank.fresh, world.interval, world.mass; ffa OK, but the day needs Experimental: the adapter offers no `agario.experimental` mode and the collector accepts `:ffa` only | candidate tests.js 57: pass | art (tex + webp); Temp-only preview screenshots `lm-jan07-art/preview-*.png` (not needed) | candidate | Experimental mode offer and collector eligibility missing; spiked cells (virus vs mothercell) are a display heuristic | none | not released |
| 08 | Party Domination | `sdk/candidates/01-08-r2` @ 83dff5e2b7 (Party-local, personal contributions) | r1 (strict cooperation): unavailable, needs party.ownership / source.agario.party | r2: source.agario.party-local (1.5.0), observe.input/party/source/units, consumption.own, rank.fresh, world.*; party OK | r1 40, r2 21: pass; live-trophies.js P8: pass | art (svg) + preview; EN | candidate | relay claims are context only (documented); certification in official Party | D4: approve r2 (personal contributions in Party context) | not released |
| 09 | Teams / Battle Royale | `sdk/candidates/01-09-r1` @ dfc900654a | none | observe.mode-competition (1.5.0); teams OK, br OK | tests.js 27, competition-evidence-tests.js 36, integration-tests.js: pass | art (svg) + preview; EN | candidate | official Teams and BR captures (colour matching, opcode order, population bound) | none | not released |
| 10 | Expanding Land (owner) | `days/01-10/r1` Conquer Expanding Land (new, #223 B3, D5) on B1's `source.expandingland.live` (1.10.0, df80656ca7) | Five-Minute Gauntlet `sdk/candidates/01-10-r1` @ 59f65c1e82: moves to Day 21 (D5), owned by B4; not touched here | consumption.own, lifecycle, ownership, rank.fresh r2, source.expandingland.live, world.interval, world.mass; expandingland.ffa OK, every Agar.io mode refused | `days/01-10/r1/tests.js` 50 (every slot at, below and above its threshold, breaks, checkpoints): pass | banner/ (original 1200 x 630 webp: expanding arena rings, danger ring); EN | staged | certification on the official Expanding Land server: thresholds (1,000 / 25 cells / 5,000 / Top 3 3 min / #1 at 10,000 for 5 min) against EL's map tiers, decay and bot population; a consumed cell can be a bot's (category only, documented) | D5 applied | not released (staged) |
| 11 | Full Map + Legend Voice | `days/01-11/r2` The Master Strategist (staged by #223 B3, D6, from the r2 candidate of `recovery/223/jan11-strategy-local` 59ac534f44 on B1's `observe.strategy-local` 1.7.0, 015207ad29) | r1 remote guidance `sdk/candidates/01-11-r1` @ 4d99b78d14: not taken (speech causation and remote identity cannot be proven), kept as the frozen candidate; revision 2 so r1 stays unused | combat.eats, lifecycle, observe.strategy-local, observe.units, ownership, rank.fresh, source.agario.live, world.interval, world.mass; ffa OK, party refused | `days/01-11/r2/tests.js` 53 (every slot at, below and above its threshold, Full Map/voice/audio-window breaks, raw SDK monthly ledger): pass | banner/ (original 1200 x 630 webp: 15 lit map tiles, crowned cell, microphone); EN | staged | certification: Full Map 15-tile readiness and outgoing audio energy in real browsers (sampler `strategy-source.ts`), thresholds (B3-7) on official FFA | D6 applied | not released (staged) |
| 12 | Two-player Multibox | `days/01-12/r2` The Art of Multibox (staged by #223 B3, D7, from candidate `sdk/candidates/01-12-r2`, recovered by #223 from `lm-day12-final-20261212`; the candidate folder is its frozen snapshot) | r1 `sdk/candidates/01-12-r1` @ d51e58dea7: captures and transfers of secondary units unprovable (no observe.* revision 2 offers them), not taken; revision 2 so r1 stays unused | consumption.own, lifecycle, observe.input/party/units, ownership, source.agario.live, world.interval, world.mass; ffa OK, Experimental refused | `days/01-12/r2/tests.js` 63 (every slot positive and negative, breaks, own-unit exchanges, the real adapter and monthly ledger): pass | banner/ (the r2 candidate's original 1200 x 630 webp); EN | staged | units family reconciled by B1 (55c438daf5, shared with Day 13); certification: official two-client FFA captures (focus, commands, committed unit mass), thresholds | D7 applied; slot 1 keeps Double Trouble (Day 13 renamed, B3-3) | not released (staged) |
| 13 | Multibox up to six | `days/01-13/r1` Multibox Mastery (staged by #223 B3 from candidate `sdk/candidates/01-13-r1` @ 1861b54d59 with the other session's publication move `recovery/223/jan13-publication` 8ad5da4b0e: banner, incomplete-evidence fix; the candidate folder is its frozen snapshot) | original capture slots (Double Strike, Quad Kill, Sixfold Dominance): replaced by focused requests (unprovable for secondary units) | lifecycle, observe.input/party/units, ownership, source.agario.live, world.interval, world.mass; ffa OK, party refused | `days/01-13/r1/tests.js` 45 (every slot positive and negative, real adapter and award runtime): pass | banner/ (+embed, 1200 x 630 webp); EN | staged | units family reconciled by B1 (55c438daf5: one playing-unit rule with Day 12 r2, committed radii and fresh world data); certification: official multi-client FFA captures for 3-6 units | D8: publish only after certification | not released (staged) |
| 14 | Dying Light | `sdk/candidates/01-14-r1` @ 209cd96cec | evidence integration on local branch `jan14-integration-safety` 070af0f0c1 (observe.dyinglight, "1.4.0", bit 9) and `jan14-local-safety-429fc23a`: preserved as `recovery/223/jan14-*` | unknown theme.dyinglight.cycle (candidate); proposed observe.dyinglight | tests.js 38: pass | none; EN | candidate | observe.dyinglight must land as 1.6.0 with family bit 10; candidate must require it instead of theme.dyinglight.cycle | D9: accept "local scenery cycle" semantics (not a server game mode) | blocked |
| 15 | Pure Skill / no helpers | `sdk/candidates/01-15-r1` @ b88c3e05c7 | assistance evidence in `lm-january15-candidate` (uncommitted: SDK, adapter, settings writers, gamepad, mobile): `recovery/223/jan15-assistance` 37a943d41a | unknown assistance.none (proposed "since 1.3.0": must be 1.8.0) | tests.js 24: pass | none; EN | candidate | assistance.none capability, view, collector and every helper writer audit | D10: helper list and "setting vs active effect" semantics | blocked |
| 16 | Virus Warfare | `days/01-16/r1` (staged by #223 B3 from candidate `sdk/candidates/01-16-r1` @ 896a1b7dd5, banner of `recovery/223/jan16-publication`; the candidate folder is its frozen snapshot) | Master Your Mod `sdk/candidates/01-16-customization-r1` @ bfb960bd7d: archived alternative, not a daily (D11) | combat.eats, consumption.own, interference, merge.natural, observe.cell-deltas/consumption/own-cells/party/source/units, split.confirmed, virus.remote, world.*; ffa OK, party refused | `days/01-16/r1/tests.js` 96 (all five slots, real adapter and award runtime, monthly ledger): pass; live-trophies.js S6 | banner/ (1200 x 630 webp, own style); EN | staged | official FFA certification: maximum-cell virus availability, the 50-80% same-cell capture range of slot 5, cover-escape geometry | D11 applied (Virus Warfare keeps 16); D8: publish only after certification | not released (staged) |
| 17 | Survival | `days/01-17/r1` The Art of Survival (staged by #223 B3 from candidate `sdk/candidates/01-17-r1` @ 511b05b10b; the candidate folder is its frozen snapshot) | r2 "Art of the Comeback" (`recovery/223/jan17-r2-local`): not taken, its comeback ideas go to Day 26 (D12); r1 slot 3 "Comeback" replaced by Untouchable (B3-6) | combat.eats, consumption.own, lifecycle, observe.cell-deltas/own-cells/party/source/units, ownership, rank.fresh, source.agario.live, world.cells/interval/mass; ffa OK, party refused | `days/01-17/r1/tests.js` 52: every slot positive and negative, absent source, population, raw SDK: pass | banner/ (1200 x 630 webp, own style); EN | staged | official FFA certification of escape geometry (slots 2 and 4) and fragmented escapes | D12 applied: Day 17 = r1 Survival; D8 style: publish only after certification | not released (staged) |
| 18 | The Art of Recombination | `days/01-18/r1` (#223 B4, new package per D12) | `sdk/candidates/01-18-r1` "The Art of the Comeback" @ 1f47a3381c: off-theme, input for Day 26 (B5) | combat.eats, consumption.own, interference, lifecycle, merge.natural, ownership, source.agario.live, world.cells; ffa OK | `days/01-18/r1/tests.js` 68: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (merges, births, mass) | D12 (applied); publication | not released |
| 19 | Mass Economy | `days/01-19/r1` (#223 B4) | none | combat.eats, consumption.own, interference, lifecycle, observe.input, ownership, source.agario.live, world.mass; ffa OK | `days/01-19/r1/tests.js` 60: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures; Organic Growth threshold to measure | publication | not released |
| 20 | Territorial Control | `days/01-20/r1` (#223 B4, new package on SDK 1.11.0 positions) | none | combat.eats, consumption.own, interference, lifecycle, observe.consumption, observe.own-cells, observe.source r2, ownership, rank.fresh r2, source.agario.live, world.mass; ffa OK | `days/01-20/r1/tests.js` 59: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (server border of observe.source r2, eaterMass/eater position of observe.consumption); ring time limit to measure | B4.19-B4.20; publication | not released |
| 21 | Against the Clock | `days/01-21/r1` (#223 B4; Five-Minute Gauntlet folded in per D5) | Gauntlet `sdk/candidates/01-10-r1` (unchanged, superseded for its date by D5) | combat.eats, consumption.own, interference, lifecycle, ownership, rank.fresh r2, source.agario.live, world.mass; ffa OK | `days/01-21/r1/tests.js` 63: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures; Fast Start and Rapid Fire thresholds to measure | D5 (applied); publication | not released |
| 22 | PRO GAMING: The Art of Precision | `days/01-22/r1` (#223 B4; PRO GAMING ratio captures per D2) | PRO GAMING `sdk/candidates/01-06-r1` (unchanged in its folder, dated 01-22; Double Impact and The Sixteen not carried) | combat.eats, consumption.own, interference, lifecycle, observe.consumption, ownership, rank.fresh r2, source.agario.live, world.cells; ffa OK | `days/01-22/r1/tests.js` 60: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (eaterMass of observe.consumption); band and counts to measure | D2 (applied); publication | not released |
| 23 | Mobile Legends | none | none | needs input-source evidence (touch vs keyboard/mouse/gamepad): new capability via SDK owner | - | - | none | input-source capability, accessibility equivalent | D13: desktop equivalent | none |
| 24 | The Giant Killer | `days/01-24/r1` (#223 B4, new package) | none | combat.eats, interference, lifecycle, observe.cell-deltas, ownership, rank.fresh r2, source.agario.live, world.mass; ffa OK | `days/01-24/r1/tests.js` 54: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (cell-delta add masses, 60% rule) | publication | not released |
| 25 | The Minimalist | `days/01-25/r1` (#223 B5, new package) | none | combat.eats, lifecycle, ownership, rank.fresh r2, source.agario.live, world.cells, world.interval; ffa OK | `days/01-25/r1/tests.js` 60: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (cell counts, births, Top 3 time) | B5.1 (thresholds); publication | not released |
| 26 | The Comeback King | `days/01-26/r1` (#223 B5, new package per D12) | comeback candidates `sdk/candidates/01-17-r2` and `01-18-r1`: their leaderboard fall rule (25% in 10 s, outside within 30 s) absorbed here, not published separately | combat.eats, lifecycle, ownership, rank.fresh r2, source.agario.live, world.interval, world.mass; ffa OK | `days/01-26/r1/tests.js` 45: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (outside marker, hostile-loss falls) | D12 (applied), B5.2; publication | not released |
| 27 | The Art of Defense | `days/01-27/r1` (#223 B5, new package) | none | combat.eats, consumption.own, interference, lifecycle, merge.natural, observe.cell-deltas, observe.own-cells, observe.party, observe.source revision 2 (border, 1.11.0), observe.units, ownership, source.agario.live, world.cells, world.interval, world.mass; ffa OK, party refused, adapters below minor 11 refused | `days/01-27/r1/tests.js` 75: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (cell deltas of hostile players near own cells, encounter thresholds); slot 3 reachable under the official merge timer | B5.8; publication | not released |
| 28 | The Perfect Game | `days/01-28/r1` (#223 B5, new package) | none | combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh r2, source.agario.live, split.confirmed, world.cells, world.interval; ffa OK | `days/01-28/r1/tests.js` 48: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (complete settlement at deaths and stalls, split captures) | B5.3; publication | not released |
| 29 | The Marathon | `days/01-29/r1` (#223 B5, new package) | none | combat.eats, consumption.own, lifecycle, ownership, rank.fresh r2, source.agario.live, world.interval, world.mass; ffa OK | `days/01-29/r1/tests.js` 32: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (active-time rule against real idle, background and pellet rates) | B5.4; publication | not released |
| 30 | The Ultimate Predator | `days/01-30/r1` (#223 B5, new package) | none | combat.accounting, combat.eats, interference, lifecycle, ownership, rank.fresh r2, source.agario.live, world.mass; ffa OK | `days/01-30/r1/tests.js` 34: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures (victim masses, settlement) | B5.5; publication | not released |
| 31 | The Legend of Legends | `days/01-31/r1` (#223 B5, new package) | none | combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh r2, source.agario.live, split.confirmed, world.cells, world.interval; ffa OK | `days/01-31/r1/tests.js` 52: pass; live-trophies.js S6 (staged) | banner/ (original procedural art); README; EN | staged | certification on official captures; slot 5 attainability in real play | B5.6; publication | not released |

Summary: 2 published, 1 staged, 18 days with at least one candidate (3-5, 7-18, 22), 12 days with nothing
(19-21, 23-31; 10 and 18 have only off-theme candidates). Every existing package and test passes on this
snapshot; none of 3-31 is certified on official captures.

## Where each artefact was found (2026-12-12)

| Place | What | State | Disposition |
| --- | --- | --- | --- |
| `origin/master` eee346a922 | Clan Warfare 01-06 r1, observe.clan-ffa 1.4.0, clan source, relay command 16 | committed | merged into `challenges` (f52c208f52) |
| `origin/challenges` 1861b54d59 | candidates 01-03 to 01-18, PRO GAMING in days/01-06 + manifest, monthly cadence, mode-competition and party-local as "1.4.0" | committed | merged; SDK renumbered to 1.5.0; PRO GAMING to 01-22 |
| `feature/january-06-clan-ffa` f0065d4a85 (worktree `january-06-clan-ffa`) | first Clan Warfare candidate | local only | superseded by master 2a23a351bd (same work, finished) |
| `jan14-integration-safety` 070af0f0c1, `jan14-local-safety-429fc23a` 429fc23a2c | Day 14 observe.dyinglight evidence ("1.4.0", bit 9), first 01-14 candidate | local branches | preserved as `recovery/223/jan14-integration-safety`, `recovery/223/jan14-local-safety` |
| worktree `jan11-candidate` (staged) | 01-11-r2, observe.strategy-local ("1.4.0", bit 9), strategy source | local only | `recovery/223/jan11-strategy-local` 59ac534f44 |
| `C:\Github_repos\lm-january15-candidate` (uncommitted) | assistance.none ("since 1.3.0"), Day 15 changes, helper writers | local only | `recovery/223/jan15-assistance` 37a943d41a |
| `C:\Github_repos\lm-day12-final-20261212` (uncommitted) | 01-12-r2 candidate + units collector correction | local only | candidate recovered into `sdk/candidates/01-12-r2`; whole snapshot `recovery/223/jan12-r2` dc90f1ee9a |
| `C:\Github_repos\lm-january13-candidate` (uncommitted) | Day 13 publication (days/01-13/r1, banner, manifest) | local only | `recovery/223/jan13-publication` 8ad5da4b0e (publication waits for the owner) |
| worktree `jan16-virus-warfare` (staged) | Day 16 publication (days/01-16/r1, banner, manifest) | local only | `recovery/223/jan16-publication` 74096ff738 (publication waits for the owner) |
| worktree `day17-comeback-r2` aeee1b0613 | 01-17-r2 first version | local commit | superseded by a858792460; `recovery/223/jan17-r2-local` |
| worktree `jan05-solo-verify` (staged) | Day 5 banner and build registration | local only | identical to committed e5c4c44b64 (no recovery needed) |
| worktrees `agent2-jan03`, `agent4-jan04`, `jan05-solo-integration`, `jan06-pro-gaming`, `jan14-dying-light`, `january-10`, `monthly-challenge-cycle`, `lm-january07-candidate` | clean checkouts of challenges commits | committed | nothing to recover (`monthly-challenge-cycle` holds an untracked test log only) |
| `open-issues`, `lm-211-independent-review`, `lm-214-review-8a9c98f` | no challenge work | - | - |
| main checkout stash@{0}, stash@{2} | Day 6 PRO GAMING release | stash | byte-identical to c497f614d9 (superseded) |
| main checkout stash@{1} | older Day 16 publication | stash | older than the jan16 worktree copy (superseded) |
| `%TEMP%\lm-jan06-compiled`, `lm-day17-*` | compiled day.js and trophy-core.js | Temp | intermediate builds (jan06 equals 4dc852786b; day17 older than a858792460) |
| `%TEMP%\lm-jan07-art` | banner-art.tex/png, preview-desktop.png, preview-mobile.png | Temp | tex equals the committed one; the PNGs are a raster source and screenshots (Temp only, not needed: banner-art.webp is committed) |
| `%TEMP%\lm-day8-review-*` | clone at c9572fb + Day 8 scripts and logs | Temp | same January 8 content as 83dff5e2b7 |
| `%TEMP%\lm-jan09-review` | clone mid-rebase of the Day 9 integration | Temp | sources equal dfc900654a; its README is older |
| `%TEMP%\*.cjs, *.py` (day12-final-push, day15-sdk-patch, jan11-*, jan13-*, jan16-*) and `*-sdk-global.d.ts`, `*.log` | the tabs' edit scripts, declaration copies and test logs | Temp | read as data only, not run; their results are in the worktrees above |
| `C:\Github_repos\garbadge\Legend Mod` | handoff notes | - | no challenge content |

The `recovery/223/*` branches are local refs of the main repository (the shared object store), not pushed.

## SDK version reconciliation

On 2026-12-12 five proposals each claimed contract 1.4.0, and three of them family bit 9:

| Proposal | Where | Claimed | Reconciled |
| --- | --- | --- | --- |
| observe.clan-ffa (Day 6, #221) | master 2a23a351bd | 1.4.0, bit 9 | **1.4.0, bit 9** (first on master; adapter 5) |
| observe.mode-competition (Day 9) | challenges | 1.4.0, view `competition` | **1.5.0**, no family bit; refused below minor 5 |
| source.agario.party-local (Day 8 r2) | challenges | 1.4.0 | **1.5.0** (eligibility; opt-in descriptor `6-party-local`) |
| observe.dyinglight (Day 14) | local branch `jan14-integration-safety` | 1.4.0, bit 9 | **1.6.0, bit 10** (landed, B1) |
| observe.strategy-local (Day 11 r2) | jan11 worktree (staged) | 1.4.0, bit 9 | **1.7.0, bit 11** (landed, B1) |
| assistance.none (Day 15) | lm-january15-candidate (uncommitted) | "since 1.3.0", view `assistance` | **1.8.0**, new view, no family bit (landed, B1) |
| presentation.configuration (Master Your Mod) | candidate only | unregistered | only if the owner keeps Master Your Mod: next free minor |

Phase 2 (batch B1) landed the reserved minors in order and four more:

| Contract | Addition | Family bit | Adapter (`supportedMinor`) | For |
| --- | --- | --- | --- | --- |
| 1.6.0 | `observe.dyinglight` (Dying Light cycle, lives, hits) | 10 | 7 (8) | Day 14 (B3) |
| 1.7.0 | `observe.strategy-local` (local strategy samples, `sdk/adapters/legend-mod/strategy-source.ts`) | 11 | 7 (8) | Day 11 r2 (B3) |
| 1.8.0 | `assistance.none` (view `assistance`: no assist feature used this life; a passive audit) | none | 7 (8) | Day 15 (B3) |
| 1.9.0 | `source.agario.experimental` (requires `source.agario.live`), offered in mode `agario.experimental` only | none | 8 (9) | Day 7 (B2) |
| 1.10.0 | `source.expandingland.live` (requires `lifecycle`), mode `expandingland.ffa` on the official Expanding Land server; read only: EL daily rewards and `claimDailyChallenge` are untouched | none | 9 (10) | Day 10 (B3) |
| 1.11.0 | revision 2 of `observe.source` (`border`: the raw map border of the observe.* positions, so a day computes canonical world coordinates) and of `observe.input` (`device`: touch, mouse, pen, keyboard or unknown, from the trusted input event, never the screen size or user agent) | none | 10 (11) | Days 20, 23, 27 (B4, B5) |

Contract now: 1.11.0, Legend Mod adapter version 10 (`supportedMinor` 11); the Party-local descriptor
`6-party-local` stays at revision 1 offers (`rank.fresh` at 2). Nothing existing moved: capability ids,
revisions 1, family bits 0-9, messages and checkpoint schemas are unchanged, so every 1.0-1.10 adapter, day,
checkpoint and award stays valid. A revision 2 is refused below minor 11 (negotiation gap, subscribe throws).
A later proposal takes the next free minor and bit, never a used one.

What the day batches can use now (B1 also changed the collector, `core/live-game.ts`):

- **B2:** Day 7 must require `source.agario.experimental` (it is offered only in Experimental, so the day
  stops negotiating on FFA). Day 6 (#221): JAN6-R01 is fixed (fractional `intervalMs` carried exactly, checks
  JAN6 F1/F2); JAN6-R02 needs nothing at 01-06 after L2.
- **B3:** Day 10 requires `source.expandingland.live`; Days 12 r2 and 13 share one units rule (1-16 own
  playing cells of the current generation with fresh world data, mass the sum of floor(r²/100), else 0/0/0 and
  an incomplete `units` gap); Day 11 r2, 14 and 15 switch to 1.7.0, 1.6.0 and 1.8.0.
- **B4, B5:** positions: `observe.source@2` border gives canonical coordinates
  (`(x - (minX+maxX)/2) * 14142.135623730952 / (maxX-minX)`), and `observe.consumption` already carries the
  eater's pre-eat position (`ex`, `ey`); input source: `observe.input@2` `device` (Day 23). Their
  conformance checks are trophy-sdk.js B1-9 and B1-10.
- **Every batch:** a UTC rollover during a live game now ends the old day and starts the next category in the
  same game, with no retroactive progress (live-trophies G4r, trophy-sdk B1-8); a day package can be tried in
  a live game without the manifest and without touching the player's trophies:
  `LMLiveGame.stage('2027-01-06', 1)` (own database `lmLiveTrophiesStaging`, no toast;
  `LMLiveGame.stage(null)` ends it; LIVE.md "Staging").
`sdk/spec/versioning.md` ("The 1.x version line") and `sdk/spec/CHANGELOG.md` record it;
`developers/tests/trophy-sdk.js` S2b checks it.

## Decision log

| # | Date | Finding | Days | Decision | Evidence / tests | Affects released? |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 2026-12-12 | Three committed "1.4.0" contracts (clan-ffa on master; mode-competition and party-local on challenges) and two local ones, three on bit 9 | 6, 8, 9, 11, 14, 15 | one additive line: 1.4.0 clan-ffa, 1.5.0 the two challenges additions, 1.6-1.8 reserved (above) | trophy-sdk.js S2b, A1, D12, JAN6 N1 | no (no published day uses them) |
| L2 | 2026-12-12 | Clan Warfare (#221, owner requested) and PRO GAMING both at `days/01-06/r1` | 6, 22 | Clan Warfare keeps 01-06 r1 (staged, unpublished); PRO GAMING becomes the unpublished category 01-22 candidate in its old folder `sdk/candidates/01-06-r1` (rules and checkpoint unchanged, date and class renamed, banner kept); the folder moves to `01-22-r1` with a migration record once the owner accepts the date | trophy-sdk.js K4b; 01-06-r1/tests.js 46 | no: PRO GAMING was in the challenges manifest only, never served by GitHub Pages, so no player award exists |
| L3 | 2026-12-12 | The challenges manifest published 01-06 without owner acceptance of the slot | 6 | manifest lists 01-01 and 01-02 only, as master | live-trophies.js S5, S6, J (12-02 replaces 12-06) | no |
| L4 | 2026-12-12 | `live.ts` award: master caps stage ids at 64, challenges records the actual UTC date of a monthly category | all | both kept | live-trophies.js | no (same keys for January) |
| L5 | 2026-12-12 | Day 12 r2 existed only uncommitted; its collector correction competes with Day 13's committed stale-unit check | 12, 13 | candidate recovered; collector change left to the units-family owner (B1) to reconcile once | 01-12-r2/tests.js 54 | no |
| L6 | 2026-12-12 | Day 18 candidate is "The Art of the Comeback", the issue's Day 18 is Recombination, and Day 17 r2 and Day 26 are comebacks too | 17, 18, 26 | not republished; proposed D12 | - | no |
| L7 | 2026-12-12 | Day 7 negotiates on `agario.ffa` though it is an Experimental day; the adapter has no Experimental mode | 7 | must gain an Experimental mode offer before publication (B1) | neg check in this inventory | no |
| L8 | 2026-12-12 | Moving the PRO GAMING candidate folder is a path deletion for the public URL gate (developers/audit/deletion-guard.js) | 22 | the folder keeps `sdk/candidates/01-06-r1` until D2; the move then carries its migration record | deletion-guard.js against 1861b54d59 | no |
| B4.1 | 2026-12-12 | Day 18 must not repeat Day 1 slot 3 (16-to-1 recombination) | 1, 18 | Day 18 uses 2, 4 and 8 cells only: 2-to-1 x10 (90% retained), 4-to-2 x5 (90%, each of the two >= 35%), 8-to-1 from 5,000 x5, 8-to-2 with 3,000 enemy mass x3, three 4-to-1 from 10,000 in one life + 15,000 enemy mass | days/01-18/r1/tests.js | no |
| B4.2 | 2026-12-12 | Recombination semantics need exact incarnations, not counts | 18 | a cycle starts only where the count is seen arriving at 2/4/8 from the adjacent update (2 s); pure natural merges only (no birth, new id, loss, unknown loss, own.added/removed, ownUnit); a set first seen after a gap or impure update starts nothing; 4-to-1 in one update passes no two-cell state (slot 2 uncredited); one merge may advance several slots, each slot once per cycle | days/01-18/r1/tests.js | no |
| B4.3 | 2026-12-12 | Slot 5 "in one life" across a stall gap | 18 | the life-level count of 4-to-1 cycles and enemy mass is kept across gaps of the same life token (each cycle itself is gap-free) and reset at a new life | days/01-18/r1/tests.js (legend survives a gap) | no |
| B4.4 | 2026-12-12 | live-trophies.js S6 knew one staged day only and no package tests | 18-24 | S6 lists the B4 staged days and accepts `r1/tests.js` and `r1/README.md` in a staged package | live-trophies.js S6 | no |
| B4.5 | 2026-12-12 | Day 19 Organic Growth (300 to 5,000 without player cells or ejecting) is barely attainable: Agar.io decay grows with mass and food alone hardly outpaces it at a few thousand | 19 | 300 to 3,000 from a confirmed spawn; food and viruses count, ejected mass eaten is added to the target; any player cell, own unit, eject request or incomplete input evidence ends the run; provisional until official captures | days/01-19/r1/tests.js | no |
| B4.6 | 2026-12-12 | Day 19 Resourcefulness on food and ejected mass would reward ejecting and re-eating one's own mass and feeding by friends (indistinguishable) | 19 | food only: 2,000 food mass in one life (best life); Collector stays 1,000 pellets over the day | days/01-19/r1/tests.js | no |
| B4.7 | 2026-12-12 | Efficiency waiting for combat.accounting settles only at a death (whose loss breaks any ratio) or a stall | 19 | slots 4-5 use one gap-free run of complete updates (every loss of its updates is delivered: interference, ownership); hostile loss = loss + unknown-loss + own.removed; ratio as enemy >= 10 x loss (no division); slot 5 credited when peak 25,000, enemy 20,000 and 10:1 hold from a confirmed spawn | days/01-19/r1/tests.js | no |
| B4.8 | 2026-12-12 | Vocabulary for 'in one life' | 18-24 | accumulations continue across gaps of the same life token (a gap only undercounts); conditions (without X, at most X lost, from a spawn) end at any gap, reset, ineligibility, death or incomplete required evidence | package tests | no |
| B2-1 | 2026-12-12 | Day 3 kept the cooperative original's counters (10/15/10/25/60) though one qualifying capture is a chain of three committed updates within one second; ten for slot 1 and 60 in a UTC day are not realistic (#223 section 7: slots 1-2 accessible, slot 5 exceptional but achievable) | 3 | package thresholds 1 / 3 fast / 2 giant / 4 clean / 8 with 3 triple and 2 huge (provisional until certification, D15); recognition rule unchanged; checkpoint schema 2 -> 3, counters never converted | days/01-03/r1/tests.js (below/at/above for every slot) | no (never published) |
| B4.9 | 2026-12-12 | Day 21 vs the Five-Minute Gauntlet (D5) and its own One-Minute Wonder (5,000 in 60 s) next to Thirty-Second Hunter (3,000 in 30 s): two near-identical pace trials | 10, 21 | One-Minute Wonder dropped; slot 4 is The Five-Minute Gauntlet (confirmed spawn at 300 or less to 10,000 within 300 s with 5,000 enemy mass), once instead of the candidate's three runs at slot 1 | days/01-21/r1/tests.js | no |
| B4.10 | 2026-12-12 | Day 21 slot 1-2 attainability: a new cell starts at about 10 mass and pellets give about 1 | 21 | Fast Start 1,000 within 120 s (proposed 60 s), three lives; Rapid Fire four captures of at least 100 within 20 s (proposed five in 15 s), five bursts; provisional until official captures | days/01-21/r1/tests.js | no |
| B4.11 | 2026-12-12 | Day 21 time semantics | 21 | deadlines on the monotonic commit clock between updates of one continuous stream; updates more than 2 s apart, a gap, reset, ineligibility, death or own-unit feeding end every attempt; growth = mass minus ejected mass eaten in the attempt; windows of one slot never overlap (credited window cleared); Lightning Legend: start at 5,000+, double within 90 s, 75% of the start from captures, fresh top three of at least ten listed rows at the completing update | days/01-21/r1/tests.js | no |
| B2-2 | 2026-12-12 | Day 4 kept 10/15/10/25/60 though one qualifying reversal needs a nearby opponent's fragmentation batch that the player intercepts and captures within 2 s; 60 in a UTC day is not achievable (#223 section 7) | 4 | package thresholds 1 / 2 fast / 2 giant / 3 clean / 6 with 2 triple and 1 huge (provisional until certification, D15); recognition rule unchanged; checkpoint schema 2 | days/01-04/r1/tests.js (below/at/above for every slot) | no (never published) |
| B4.12 | 2026-12-12 | Day 22 per D2: which PRO GAMING trials are precision | 6, 22 | ratio captures only; Double Impact (split execution, Days 2-4) and The Sixteen (16-cell recombination, Days 1 and 18) are not carried; the candidate stays in `sdk/candidates/01-06-r1` | days/01-22/r1/tests.js (candidate folder check) | no |
| B4.13 | 2026-12-12 | Day 22 precision measure | 22 | victim >= 100 and 40%-60% (inclusive) of the eater's pre-eat mass from the matching `observe.consumption` eat (same victim and eater, eaterMass > 0); unknown eater mass or incomplete consumption observations give no credit; never drawn sizes | days/01-22/r1/tests.js | no |
| B4.14 | 2026-12-12 | Day 22 slot ladder | 22 | 15 captures; 10 clean (no birth, no hostile loss for 5 s); 5 x four of >= 300 in 30 s; 3 x four own eaters in 30 s; Professional = 20 precision + 15,000 enemy without hostile loss, then fresh top 3 with >= 10 listed; provisional until official captures | days/01-22/r1/tests.js | no |
| B5.1 | 2026-12-12 | Day 25 slot 5 at 25,000 with at most two cells exceeds the 22,500 single-cell maximum (a merge over it splits again); two cells cannot be kept apart for two consecutive minutes once their merge cooldown ends | 25 | slot 5: 20,000 peak and five minutes in total in a fresh Top 3 in one whole two-cell life; slot 3: two minutes in total as a 2,000+ pair within one run; captures from 100 mass | days/01-25/r1/tests.js | no |
| B5.2 | 2026-12-12 | Days 17 r2 and 18 r1 comeback candidates overlap Day 26 (D12) | 17, 18, 26 | Day 26 takes the 18 r1 leaderboard fall rule (25% hostile loss within 10 s, mass at 75% or less, outside within 30 s); unknown-eater losses never start a fall; a confirmed fall survives a gap of its life; mass-only recoveries stay Day 1 slot 4 | days/01-26/r1/tests.js | no |
| B5.3 | 2026-12-12 | Clean (no-loss) claims cannot be proven before every loss of the segment is delivered | 28 | every Day 28 claim is a candidate credited at a complete combat-settled boundary (death or stall), dropped at any other break; slot 5's first place is five minutes in total, not consecutive; slot 2 is a 25-capture streak (distinct from Day 1/5 windows) | days/01-28/r1/tests.js | no |
| B5.4 | 2026-12-12 | "Active play" must exclude idle, background and away time without input logs | 29 | active time = credited world.interval ending at most 15 s after an own eat (never ownUnit); cumulative over the UTC day; the ladder of one day's totals is intentional | days/01-29/r1/tests.js | no |
| B5.5 | 2026-12-12 | Day 30 slots 1-3 as proposed repeat Day 1 slot 2 (cells of 1,000 and 3,000 over the day) | 1, 30 | slot 2: 10 cells of 1,000+ in one life; slot 3: three cells of 5,000+; slot 4: 50,000 at 5:1 in one complete accounting segment (candidate at the moment reached, credited at settlement) | days/01-30/r1/tests.js | no |
| B5.6 | 2026-12-12 | Day 31 slot 5 combined 40,000 mass and ten consecutive minutes first with 100,000 enemy mass, a 16-to-1 cycle, 20 split captures and 5:1 in one life: possible only in theory | 31 | 30,000 peak and ten minutes in total first; slot 4 keeps five consecutive minutes (twice, at 25,000) | days/01-31/r1/tests.js | no |
| B5.7 | 2026-12-12 | Day 27 needs proven nearby threats (geometry of independent cells); no positions capability on `challenges` | 27 | not started by B5; waits for B1's capability | - | no |
| B2-3 | 2026-12-12 | Day 5 said "solo" without saying what a client can see; the absence of allies cannot be proven, and The Revenge (5) and The Last King (3 lives) were not achievable in a UTC day (#223 section 7) | 5 | solo = one local unit (observe.units), no party token, no relay-listed member, no fed or own-unit mass; the description states that an absence of allies is never asserted and that unknown membership still qualifies; The Revenge 5 -> 3, The Last King 3 lives -> 1; rules otherwise unchanged; checkpoint schema 2 | days/01-05/r1/tests.js (below/at/above, solo accepts unknown membership and refuses Multibox, token, claim, fed mass) | no (never published) |
| B3-1 | 2026-12-12 | Day 10 had only the off-theme Gauntlet; Expanding Land offers no combat, split, virus, unit, cell-delta or party evidence and its players include server bots | 10, 21 | new package Conquer Expanding Land on source.expandingland.live: survival at 1,000+ mass 5 min, 25 consumed cells of 100+ (players or bots, by category), 5,000 from a confirmed spawn, fresh Top 3 for 3 min and #1 at 10,000+ for 5 min with at least ten listed rows; thresholds provisional until EL play; the Gauntlet candidate is left to B4 for Day 21 | days/01-10/r1/tests.js 50 | no |
| B3-2 | 2026-12-12 | Day 13 threw (evaluator fault) on a frame whose observe.* family was incomplete, normal during a stall or reconnect | 13 | an ineligible, discontinuous or incomplete frame resets unfinished attempts before validation (the other session's staged fix) | days/01-13/r1/tests.js (incomplete family) | no |
| B3-3 | 2026-12-12 | Days 12 and 13 both had a slot 1 "Double Trouble", and Day 13's (two units at 500 for 120 s) was a weaker copy of Day 12's two-unit hold | 12, 13 | Day 13 slot 1 becomes "Triple Threat": at least three of the same living units at 500 mass each for 120 credited seconds (checkpoint key triple); Day 12 keeps "Double Trouble" as the two-unit day | days/01-13/r1/tests.js (two units never qualify, three of four do) | no (unpublished) |
| B3-5 | 2026-12-12 | Day 17 threw (evaluator fault) on an ineligible, discontinuous or incomplete frame (an absent observe.source/party view during a stall) | 17 | such a frame resets the unfinished attempts first and is never validated | days/01-17/r1/tests.js (absent source, ineligible frame) | no |
| B3-6 | 2026-12-12 | Day 17 slot 3 "Comeback" was a comeback trial (D12 moves comebacks to Day 26) and slot 2 "Against the Odds" nearly repeated Day 1's "Against All Odds"; slot 5's Top 5 had no population floor | 17 | slot 3 becomes "Untouchable": at least 3,000 mass held for 300 continuous seconds with no hostile loss in one life (key untouched); slot 2 is renamed "Close Calls" (rules unchanged); slot 5's Top 5 needs a listed population of at least 10 | days/01-17/r1/tests.js (Untouchable positive and negative, population) | no (unpublished) |
| B4.15 | 2026-12-12 | Day 24 giant identity | 24 | one exact remote player cell incarnation from its `observe.cell-deltas` add (first mass and the player's total mass at that update); the watch ends on removal, eaten by another, an update below 60% of its previous mass or without mass, 10 min, updates more than 2 s apart, gap, reset, ineligibility, death or incomplete cell deltas; at most 64 watched, a cell not admitted when added is never watched later; kills applied before admissions | days/01-24/r1/tests.js | no |
| B4.16 | 2026-12-12 | Day 24 vs Day 3 Giant Slayer and Day 4 Against the Giants (same size relation, one technique each) | 3, 4, 24 | Day 24 accepts any capture but follows the exact cell from first sight; its slot 4 is Titan Slayer (no second Giant Slayer title) | description.json | no |
| B4.17 | 2026-12-12 | Day 24 slot ladder | 24 | 5 at 125% of own mass; 5 at twice; 3 of 5,000+ seen while under 2,000; 3 of 10,000+ in one life; King Slayer: 15,000+ seen while under 5,000, eaten within 5 min, fresh top 3 with >= 10 listed within 60 s; provisional until official captures | days/01-24/r1/tests.js | no |
| B4.18 | 2026-12-12 | Days 20 and 23 need capabilities that are not registered | 20, 23 | not built; waiting for B1: a positions capability with a canonical map border (Day 20) and an input-source capability (Day 23) | sdk/spec/capabilities.json on origin/challenges | no |
| B5.8 | 2026-12-12 | Day 27 needs nearby threats between exact incarnations, distance in combined radii, distinct encounters with a cooldown and gap-bounded geometry | 27 | supersedes B5.7: threats from `observe.cell-deltas` and `observe.own-cells` with one local life, FFA and no party, placed on the map by B1's positions capability (`observe.source` revision 2, contract 1.11.0): no border yet or an own centre outside it makes the frame ineligible, a hostile centre outside it is no hostile, a new border (new source revision) drops every attempt; distances in combined radii (frame-scale independent, no canonical conversion needed); encounters end at three combined radii, restart only 10 s after their start; credits per distinct hostile incarnation; the input device (`observe.input` revision 2) is not used | days/01-27/r1/tests.js 75 | no |
| B3-7 | 2026-12-12 | Day 11 r2 thresholds: 30 / 10 captures, 30,000 mass and #1 at 100,000 for five minutes were beyond official FFA play with a microphone running (Day 31's capstone peak is 30,000); its Top 3 hold for 120 s copied Day 15's Pure Legend; rank holds had no population floor | 11, 15, 31 | slot 1 15 player cells of 200+, slot 2 5 of 1,000+, slot 3 10,000 mass, slot 4 fresh Top 5 for 300 s, slot 5 fresh #1 at 20,000+ for 180 s, both with at least ten ranked players; the Full Map 15-tile and 30 s outgoing-audio conditions, cumulative counters and uncombined holds unchanged; provisional until certification (D15) | days/01-11/r2/tests.js | no (never published) |
| B4.19 | 2026-12-12 | Day 20 position semantics (SDK 1.11.0, `observe.source` revision 2) | 20 | canonical position = raw position placed with the server border of `observe.source` r2 on a 14,142-unit square (never screen, camera, Rotate Map or minimap; unknown border = no position); 3 x 3 sectors with a 300-unit band beside each inner line that belongs to no sector; player position = mass-weighted centre of the earning life's own cells; capture position = the eating cell's pre-eat position from the matching `observe.consumption` eat (none = no sector); a sector is held after 5 s of committed updates; updates more than 2 s apart, gap, reset, ineligibility, death, own-unit eat or incomplete own-cell, consumption or source observations end a running hold and circuit; a new source revision is a new life for sector accumulations | days/01-20/r1/tests.js | no |
| B4.20 | 2026-12-12 | Day 20 slot ladder and attainability | 20 | Explorer: nine sectors held in one life; Border Patrol: three enemy captures in each corner over the day; Cross-Country Hunter: 1,000 enemy mass in each sector in one life; World Traveller: the eight outer sectors held in ring order (either way, centre stops allowed) within 10 min at 3,000+ mass throughout; Master of the Map: in one life a circuit, then the centre, 15,000 enemy mass with 1,000+ in six sectors and a fresh top 3 with >= 10 listed. The ring through the outer centres is about 37,700 units, about five minutes for a 3,000-mass cell by estimate; 10 min provisional until official captures | days/01-20/r1/tests.js | no |
| B3-8 | 2026-12-12 | Day 12 r2 accepted a third local unit (unseen feeding of the secondary) and counted a recovery or growth window made by one unit eating the other (own-unit farming, #223 section 3); slot 5 said "ten turns ... on each unit" ambiguously | 12 | exactly two local units (a third ends the run); consumption.own added: an `eat` of an own unit or a `loss` to one in the earning life's update cancels the recovery attempt and the growth window and starts none; slot 5 text: ten focus turns to each unit (the evaluator's rule, unchanged); thresholds unchanged, provisional until certification (D15) | days/01-12/r2/tests.js (third unit, exchanges both ways, enemy eat still counts) | no (never published) |

## Owner decisions needed

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| D1 | Clan Warfare publication | (a) redeploy the relay (command 16), calibrate in real clan play, publish; (b) keep staged | (a) |
| D2 | PRO GAMING date | (a) PRO GAMING becomes Day 22 and absorbs only the distinct Art of Precision ideas (ratio captures); (b) write the issue's Art of Precision for 22 and retire PRO GAMING; (c) another free date | (a): it is finished, tested and has art; Precision overlaps it |
| D3 | Day 3 rules | (a) publish the measurable FFA alternative (RULES.md); (b) keep the unprovable cooperative original (never runnable) | (a) |
| D4 | Day 8 | (a) r2, personal contributions in Party context; (b) r1 strict cooperation (never runnable) | (a) |
| D5 | Day 10 | (a) Expanding Land as intended (new source capability over the LegendWorld protocol, backward compatible, no change to EL daily rewards); Gauntlet folded into Day 21; (b) Gauntlet on 10 | (a) |
| D6 | Day 11 | (a) r2 measurable personal performance with Full Map coverage and outgoing voice activity (strategy-local); (b) r1 (unprovable) | (a) |
| D7 | Day 12 | (a) r2 focus/command objectives; (b) r1 (needs evidence nobody offers) | (a) |
| D8 | Days 13 and 16 publication staged by the other session | (a) publish after certification and this review; (b) now | (a) |
| D9 | Day 14 | (a) local scenery cycle evidence (observe.dyinglight), labelled as local, not a server mode; (b) drop Dying Light | (a) |
| D10 | Day 15 | (a) assistance.none over an audited helper list, an active effect counts, a setting alone does not; (b) settings snapshot only | (a) |
| D11 | Master Your Mod | (a) not a daily trophy (no gameplay skill); (b) give it a date | (a) |
| D12 | Days 17, 18, 26 | (a) 17 = Survival r1; 18 = Recombination (new); the comeback candidates (17 r2, 18 r1) become Day 26 input; (b) keep comeback on 17 or 18 | (a) |
| D13 | Day 23 | (a) touch day with an equivalent manual-control path for desktop; (b) mobile only | (a) |
| D14 | Legacy profile badges | (a) read-only legacy section in the new Daily Challenges profile entry; (b) hide | (a) |
| D15 | Certification | real official captures for every mode (FFA, Experimental, Party, Teams/BR, Expanding Land, mobile, Full Map/voice, Multibox) need the owner's gameplay sessions | schedule per batch |
| D16 | Recovery refs | push `recovery/223/*` to origin as archive branches | yes, once reviewed |

## Batches (phase 2)

One writer per shared owner. Packages (`days/`, `sdk/candidates/`) are independent; the SDK, the collector,
the manifest and the shared test harness are not.

- **B1 SDK and collector owner (serial, one agent).** Files: `sdk/src/core/trophy-core.ts`,
  `sdk/spec/*`, `sdk/adapters/legend-mod/*`, `core/live-game.ts`, `core/clan-ffa.ts`, `developers/tests/trophy-sdk.ts`.
  Lands 1.6.0 observe.dyinglight, 1.7.0 observe.strategy-local, 1.8.0 assistance.none from the recovery
  branches; an `agario.experimental` mode offer; the Expanding Land source; the units-family reconciliation
  (Day 12 r2 vs Day 13); world-position and input-source capabilities if B4/B5 need them; conformance cases.
- **B2 days 3-9 certification.** Packages 01-03 to 01-09 (not 01-06's SDK parts): banners into `banner/`,
  `days/` packages, candidate tests, certification notes. Requests capability changes from B1.
- **B3 days 10-17.** Packages 01-10 to 01-17 after D5-D12; switches 11, 14, 15 to their B1 capabilities.
- **B4 days 18-24** and **B5 days 25-31.** New packages through `DailyTrophies.authoring.defineGroupedDay`,
  existing capabilities first, with tests.js and description.json; Day 22 per D2.
- **B6 profile and notifications.** `engine/core/stats/history-badges.ts`, `engine/core/account/user-info.ts`,
  `modules/profile/`, `modules/notifications.ts`, the `awarded()` path of `core/live-game.ts` (coordinate with
  B1), reading `lmLiveTrophies` stores `days` and `awards` only.
- **B7 balancing audit.** The 155-slot matrix and threshold changes, as decisions in this file.
- **Core integration (this owner).** `manifest.json`, `INVENTORY.md`, registrations, merges with master and the
  PR.

Shared rules for every batch: packages use `DailyTrophies.authoring.defineGroupedDay` and the public
declarations in `sdk/spec/trophy-sdk.d.ts` only (no engine globals, DOM, storage or network); a day requires
registered capability ids only (a new id goes through B1 first, never an alias); `description.json` is
apiVersion 3 with exactly five trials worth 1-5 trophies; `manifest.json` is edited only by the core owner
after the owner's approval; the shared registration files (`developers/typescript.sources.json`,
`developers/tsconfig.check.json`, `developers/tests/fixtures/generated.json`, `.gitattributes`,
`developers/audit/ownership.json`) are append-only per batch, and every batch rebases on `challenges`
before pushing (never force).

## Cross-cutting gaps (from the 2026-12-12 review comment 7650976105 and this inventory)

- `core/live-game.ts` `awarded()` shows a generic toast with the trophy count only: it needs the challenge
  name, day theme, badge and the Notification Centre `achievements` category, coalescing simultaneous awards (B6).
- `profile()` renders a totals line and reads the scope's whole award list: the unified dated badge
  collection, paged history and today's progress replace it; its async result must be checked against the
  current scope before it is applied (B6).
- UTC rollover while playing stops tracking until the next spawn (LIVE.md); #223 wants the next category to
  start in the same game (B1).
- The collector activates only FFA, Party-local and Teams/BR: Experimental and Expanding Land have no source
  or eligibility path (B1, days 7 and 10).
- `trophy-sdk.js` K4 asserts the transitional manifest (January 1 and 2); it becomes the final calendar
  invariant only when the packages qualify (core owner).
- Day 12 and Day 13 have the same first trial name ("Double Trouble"): rename one (B3, B7).

## B6 profile and notifications (landed 2026-12-12)

- **Profile entry.** One Daily Challenges entry in the profile stats (`history-badges.ts` `_lmLiveTrophiesProfile`)
  replaces the old Badges button and the trophy line: today's trials (of 5) and trophies (of 15), this month,
  this year and all time. It opens `_lmDailyOpen`: Today (banner, date and reset, the five trials with their 1-5
  reward, live counters while this page tracks today, completed, next, pending and unavailable), Collection (the
  155 badges by day of the month, earned and locked, day and earned/locked filters, counts, repeat count and the
  last 12 dates), History (newest first, 20 per page, at most 500 kept in the view) and Legacy badges (D14).
- **Data.** `LMLiveGame.daily` (`core/live-game.ts`) reads `lmLiveTrophies` `days` and `awards` only, through
  `DailyTrophies.totals`; no other ledger. Summaries are read in pages of 250 (at most 40 pages, then shown with
  "+"), cached per scope (at most 4) for 60 s and dropped by every award; only today's description is read (a
  collection day filter reads that one day when asked). Every result carries its scope and is dropped when the
  scope changed (`profile()` reads again for the current account). The browser store gains an optional read-only
  `page()` cursor (`TrophyLedgerStore.page?` in `sdk/spec/trophy-sdk.d.ts`, `persistence.md`); the SDK core never
  calls it.
- **Notices.** `awarded()` (onAward, after the commit) announces one commit's awards in one toast: trial name,
  day theme, tier icon, "+N trophies" and "Day complete" when all five are done; Notification Centre
  `achievements` through the new toastr option `lmCategory`; an award id once per page; an award of another
  scope or made more than 2 minutes earlier stays silent; no animation with prefers-reduced-motion.
- **Legacy wiring audit.** `_lmBadgesSchedule` (called by `user-info.ts` on every stats update and by the
  Expanding Land 1081 match-history reply) evaluated, wrote `lmBadges` and toasted: both calls are removed and
  the public name stays as a no-op. `_lmBadgesOpen` opens the Legacy badges tab. `_lmBadgesReset`
  (`master-oauth.ts` logout) removes the entry and the window. `lmBadges` is only read (`_lmBdgRead`), never
  written, converted or counted as trophies. Kept as they are: `modules/economy/challenges.ts`
  (`showChallengesModal`, `#lm-challenges-btn` in `profile-sync.ts`, `claimDailyChallenge` in `agar-actions.ts`),
  official server achievements and game-over metrics.
- **Tests.** `live-trophies.js` P1-P15 and N1-N4 (coalesced awards, no repeat on retry and reopen, failed
  write, account switch, stale scope, paging bounds, cached totals), `replaystudio.js` (legacy data untouched,
  logout reset), `chatunnamed.js` (lmCategory filing), `settings.js` (#212 storage check through `_lmBdgRead`).
- **Open.** Browser checks on desktop and phone (unlock toast, entry, Today, Collection); badge art is the
  shared tier ring (day number and tier colour), not 31 drawn day identities.
