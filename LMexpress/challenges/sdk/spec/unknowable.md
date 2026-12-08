# What cannot be known

A client observes what the server sends it. Whatever an adapter claims, these are never proven by
client-side evidence, and no day may award as if they were:

- **That opponents are humans, or that players do not collude.** A client cannot tell a bot or a
  friend feeding the player from an honest opponent.
- **Server-authoritative results.** Trophies are local: the client clock and the local ledger can be
  edited. They are not cheat-proof and not global.
- **Remote ownership the protocol does not send.** Which player owns a remote cell is known only
  when the protocol says so. Names, skins, colours and positions are not owners.
- **The exact rank outside the listed rows.** A leaderboard packet lists the top rows; "not listed"
  proves only "outside them" (`rank.fresh` revision 2's `outside` marker says exactly that and no
  more). The server population is not sent by every mode.
- **Causes the protocol does not state.** A cell appearing is not proven to be a split or a pop; a
  cell disappearing is not proven to be a merge or a kill; a key press is an intent, not a split.
- **Exact action time.** Commit time is when the client applied a packet. Packet timestamps,
  arrival order and animation durations do not prove when or in which order things happened inside
  the server tick. Only an adapter certified for `event.time-bounds` gives bounds, and only bounds.
- **What happened while not observed.** Background tabs, stalls, reconnects and gaps carry no
  evidence; their time counts zero and their events do not exist for the SDK.
- **Another origin's progress.** Each browser origin has its own ledger (persistence.md).
- **A dishonest adapter.** Conformance tests check the translation of synthetic evidence; they
  cannot authenticate an adapter that lies. Certification needs real protocol captures.

Each limit above is why some capabilities are not offered by an adapter: an unoffered capability
makes the days that need it unavailable, with diagnostics, instead of awarding on guesses.
