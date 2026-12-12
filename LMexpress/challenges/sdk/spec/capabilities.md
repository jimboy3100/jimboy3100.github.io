# Capability registry

`capabilities.json` is the machine-readable registry (schema `schemas/capability-registry.schema.json`).
A capability is a named, revisioned guarantee about evidence. An adapter offers `{ id, revision,
modes }`; a day requires `{ id, minimumRevision }`. Ids are lower case, dot separated, at most 64
characters.

## Negotiation

For the current status mode, each requirement is met when an offer with the same id lists the mode
and its revision is at least `minimumRevision`. Otherwise the requirement is a
`TrophyCapabilityGap`:

| reason | Meaning |
| --- | --- |
| `unknown` | the id is not in the registry (the day needs a newer SDK) |
| `declared` | the adapter declared it unavailable (`detail` gives the adapter's reason) |
| `missing` | not offered at all |
| `mode` | offered, but not in the current mode |
| `revision` | offered below `minimumRevision` (`offered` is the revision offered) |

A day with any gap is `unavailable`: nothing of it runs, the player is told why and the game is not
affected. Negotiation happens at activation and again at every status change; if a mode change makes
an offer disappear (capability loss) the day's unfinished attempts reset (boundary `ineligible`) and
it waits, `unavailable`, until the offers are met again.

## Capabilities of contract 1.1.0 (revision 1; `rank.fresh` also revision 2)

| id | View | Requires | Guarantee |
| --- | --- | --- | --- |
| `source.agario.live` | - | lifecycle | live play on an official Agar.io server in the offered mode; Practice, replay, private and other servers, spectating, autoplay and bots are status `eligible: false` |
| `source.agario.party` | - | source.agario.live, party.ownership | official Party play with server-identified members |
| `lifecycle` | - | - | life.start / life.end / reset as in evidence.md |
| `ownership` | - | lifecycle | `owners.complete` is true on every transaction: every local life, inactive units included, as incarnation tokens; observations through several local connections delivered once |
| `world.mass` | world | lifecycle | `mass` and `count` after every committed world update |
| `world.cells` | world | world.mass, ownership | `births` and `cells` incarnations |
| `world.interval` | world | world.mass | `intervalMs`: eligible monotonic interval, gap-bounded, never extrapolated |
| `consumption.own` | consumption | world.mass | own eats, losses and merges by category with pre-eat mass; unexplained own cell changes |
| `combat.eats` | combat | ownership | enemy / loss / merge / unknown-loss with incarnations and protocol-proven owners |
| `combat.accounting` | - | combat.eats | `combat.settled` with `complete` certification |
| `merge.natural` | - | combat.eats | every combat merge is a natural recombination of two cells of the earning life |
| `rank.fresh` | rank | ownership | rank snapshot on every world transaction, `null` when unknown; revision 2 adds `listed` and the `outside` marker (outside the listed rows while alive) |
| `rank.listed` | board | lifecycle | leaderboard own row, confirmed-outside marker, listed interval |
| `split.confirmed` | splitInteractions | ownership | server-confirmed physical splits with child lineage |
| `virus.remote` | splitInteractions | split.confirmed | independent cells consuming pre-existing ordinary viruses |
| `interference` | - | - | negative and unknown events are always delivered |
| `party.ownership` | - | ownership | party member lives as server-proven identities |
| `split.lineage` | - | split.confirmed | donor split parent/children and remaining donor fragments |
| `jump.motion` | cooperativeMotion | split.lineage, event.time-bounds | ordered cooperative maneuver observations of one jumping cell |
| `event.time-bounds` | - | - | conservative `[lo, hi]` bounds of physical occurrence, chronologically ordered |

An offer of a capability implies its `requires` (an adapter offering `world.cells` without
`ownership` is invalid and the requirement is treated as missing).

## Observation families of contract 1.3.0 (revision 1)

Each is one family of the demand plan (observations.md "Families") and one field of the `observed`
view (evidence.md "observed"). They report committed facts only; none proves a rule a day needs
(independence, membership, a split): a day combines them with the capabilities above.

| id | View | Requires | Guarantee |
| --- | --- | --- | --- |
| `observe.source` | observed | lifecycle | the source's game, protocol, mode, own-cell bound, mechanics and border (or `null`), with a revision that changes when any of it changes |
| `observe.units` | observed | ownership | every local life after each committed update: state, input focus, own cells and mass |
| `observe.own-cells` | observed | world.cells | the earning life's cells after each committed update: incarnation, position, radius, mass |
| `observe.cell-deltas` | observed | ownership, observe.source | the cells each committed update added, updated, removed or had eaten, with type, owner (the earning life or unknown) and last committed values |
| `observe.consumption` | observed | ownership, observe.source | the update's eats before it changed anything, local and remote: incarnations, types, owners, masses and positions |
| `observe.input` | observed | ownership | split, eject and aim requests of local lives as sent (intents), with their targets; `incomplete` when a local life's inputs are not observable |
| `observe.party` | observed | observe.source | the local party state: a token is set, relay membership claims (never proof) |
| `observe.clan-ffa` | observed | ownership | (contract 1.4.0) the earning player's same-room clan participants on one FFA arena: one primary player per account with life, eligibility, mass, report age and rank; client claims carried by a relay (`provenance: 'relay-claimed'`), never server-certified membership, and never derived from `observe.party` or `party.ownership` |

A day requiring a family gets `observed` on every world frame, with `incomplete` listing what a packet
lacks; a day that needs a family whole treats such a frame as it treats `continuity: false`.

## Contract 1.5.0: Teams and Battle Royale (#223)

observe.mode-competition (revision 1, view `competition`) requires ownership and source.agario.live. It is offered in
the modes `agario.teams` and `agario.battleroyale` only, never `agario.ffa` (evidence.md "competition"). Team
affiliation is the server colour of the own cells and the team share is the committed pie: neither is a
nickname, skin or claim. A Battle Royale place is the server's result for the own player.

## Contract 1.5.0: local Party play (#223)

source.agario.party-local (revision 1) requires source.agario.live and observe.party. It establishes local official Party context only; relay membership is a claim. It does not imply party.ownership or source.agario.party. A day requiring it must not award as if it knows remote owners, recipients or team ranks.

## Contract 1.6.0-1.8.0: local scenery, local strategy and unassisted play (#223)

| id | View | Requires | Guarantee |
| --- | --- | --- | --- |
| `observe.dyinglight` | observed | lifecycle | (contract 1.6.0, bit 10) the local Dying Light cycle at the commit: whether it runs, its generation (it changes on every start, stop, pause, resume, replay or setting change) and its clock; a local scenery fact, never a server one |
| `observe.strategy-local` | observed | lifecycle | (contract 1.7.0, bit 11) a local sample at most 1,000 ms old: Full Map ready, voice connected, voice audio active; never server proof of coordination |
| `assistance.none` | assistance | lifecycle, ownership | (contract 1.8.0, eligibility) the earning life has had no audited helper setting, spectator view, locked position or feed macro since its own spawn; `complete: false` when the adapter cannot tell (joined life, gap, hidden tab, no probe) |

A day must treat `assistance.complete: false` as "not proven unassisted", never as assisted or as unassisted.

## Contract 1.9.0: official Experimental (#223)

source.agario.experimental (revision 1, eligibility, requires source.agario.live) is offered in the mode
`agario.experimental` only. A day requiring it is tracked in official Agar.io Experimental only; it never
negotiates in `agario.ffa`. The protocol flags viruses and mothercells alike as spiked cells: a day must not
claim a species, and an adapter offers in this mode only capabilities whose guarantee does not depend on it.

## Contract 1.10.0: Expanding Land (#223)

source.expandingland.live (revision 1, eligibility, requires lifecycle) is offered in the mode `expandingland.ffa` only:
the official Expanding Land FFA server, never an Agar.io server, another LegendWorld server or Expanding Land Teams.
It is read only: it changes nothing of the protocol, the server or Expanding Land's own daily rewards and
challenges. The map grows with the server's tier and the players include server bots: a day must not assume
Agar.io's map size or population.

## API 2 ids

The live API version 2 (`../../core/live-api.d.ts`) uses `source.agario.ffa`, `evidence.life`,
`evidence.world`, `evidence.eat`, `evidence.loss`, `evidence.merge`, `evidence.cells` and
`evidence.rank` (listed under `api2` in the JSON). They are negotiated with the same function; only
API 2 days require them.

## Revisions

A revision strengthens or clarifies one capability's guarantee without breaking days written for an
older revision (versioning.md). A change that would break them is a new capability id. Each
revision has its own summary in the JSON; days state the lowest revision they rely on
(`defineGroupedDay`'s `revisions`, authoring.md).

`rank.fresh` revision 2 (contract 1.1.0, #143): the rank view also carries `listed` and `outside`
(evidence.md "rank"). The SDK delivers the two fields only to a day that requires revision 2 or
more; a day requiring revision 1 receives exactly the revision 1 view on every adapter, so its
outcomes are unchanged. A day requiring revision 2 on an adapter offering revision 1 is
`unavailable` (reason `revision`).

`observe.source` revision 2 (contract 1.11.0, #223): `border` is the server's map border in the same frame as every
observe.* position whenever the protocol has sent one (`null` only before), and a new border is a new source
revision. A day places a position on the map with it; Agar.io's canonical frame (centre 0, 14,142.1356 wide) is
`(x - (minX + maxX) / 2) * 14142.135623730952 / (maxX - minX)` (y alike). Revision 1 days receive the same field.

`observe.input` revision 2 (contract 1.11.0, #223): each intent also carries `device` (`touch`, `mouse`, `pen`,
`keyboard`, `unknown`), the input that produced it according to the trusted input event that caused it, never the
screen size or the user agent; `unknown` when none was observed (a gamepad, a macro, a script). Delivered only to
a day requiring revision 2. Negotiation refuses either revision 2 to an adapter below minor 11, and the demand
request refuses it below minor 11. `unknown` is no evidence either way; a day that rewards a device must offer an
equivalent path for players without it (owner decision D13).

`observe.consumption` (revision 1) already gives the eater's position before the eat (`ex`, `ey`, evidence.md "observed").

## Which mod offers what

Offers are per adapter and per mode, and an offer must be proven by protocol captures before a day
relying on it is published (adapter.md "Certification"; January 1 and 2 were published with the
owner's approval of 2026-12-08 while it is pending for Legend Mod). The Legend Mod adapter's offers and its
declared unavailable capabilities are listed in `../adapters/legend-mod/README.md`. A day is never
relaxed for a mod that lacks a capability: the day is unavailable there.
