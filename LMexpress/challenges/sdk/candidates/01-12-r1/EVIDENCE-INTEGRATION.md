# Day 12 evidence integration review (2026-12-12)

Reviewed challenges at 7ad08e9ddefd327b2677db3b3078a092bb54a742. Day 12's approved rules remain intact. Day 13 has a separate candidate using mass and sent input requests; its substitutes do not prove combat and should not silently replace Day 12. Do not duplicate its rules.

## Existing evidence owners

| Need | Existing source | Remaining gap |
| --- | --- | --- |
| Focus change | engine/core/multibox/mb-players.ts, lmSetMbUnit, LMEvents multiboxSwap (one per actual change) | Event includes automatic focus changes, not merely user switches; bind slot to life and generation and invalidate on dead/connecting targets. Snapshots can miss multiple changes between P1 commits. |
| Secondary life | engine/spect/unit-own.ts, Spect._lmOwnIds and own cells; mb-players.ts lifecycle; LMEvents playerDied/playerDisconnected | A slot is not a life. Preserve generation and life ownership, independently of P1. |
| Mass | challenges/core/live-game.ts famState (P1 world and each player's playerMass), unit-own.ts calculatePlayerMass | Independently committed sockets can have stale data; verify per-unit age and use the SDK per-cell floor(r*r/100) convention, not a render/interpolation value or aggregated rounding. |
| Secondary capture | engine/spect.ts updateCells eat loop (eaterRaw/victimRaw; pre-mutation objects) and successful world commit | No trophy staging for secondary captures; current live-game.ts famEat observes P1 and labels all secondary cells unknown in the generic family. Existing rendering/mobile feedback is not authoritative. |
| Enemy independence | Own-cell membership per socket, existing multibox draw reconciliation | Render identities are not certified physical identities; same wire IDs across connections and lifetime/reuse need official captures. Unknown is not an independent enemy. |
| Split provenance | unit-socket.ts unitSplitSent; own-cell count changes | A request is intent; parent and exact successful attack provenance are not transmitted. Ambiguous multi-split, merge and virus cases need fail-closed rejection. |
| Transfer | eat records contain eater/victim, pre-eat cell mass | An ejected mass pellet's donor is not in the eat pair. Direct own-cell consumption is a different mechanism; only credit when both life owners and pre-eat mass are proven. Never infer donor from nearby eject requests, color, or mass difference. |
| Timing | Spect._lmWorldAt / _lmWorldApplyAt, main collector commit clock | No physical server time. Use explicitly defined receipt windows; do not claim exact server timing. |

## Minimum implementation sequence

1. Use the existing demand plan, lifecycle and accepted commit boundaries. Stage only bounded, numeric, source-local observations from playing P2-P6 while a negotiated consumer requests them. On malformed, dropped, replaced, reentrant or incomplete update, discard staged observations and signal a gap. Never use Full Map or spectator copies. Nothing waits on trophy work; do not add a competing polling loop, socket or scheduler.
2. Before assigning shared cross-socket IDs, certify whether official FFA gives the same raw cell identifier for a simultaneously visible physical cell on independent connections, how IDs change on view exits and reuse, and how disconnect/clear/reset affects them. Capture both views and explicit own-cell IDs during permitted ordinary play. Include known same-world overlapping views and distinct cells. If identity cannot be established, leave capture/transfer unsupported. Do not rely on lmCellIdentity/visual matching; it is a renderer-oriented heuristic.
3. Prove a unit's own life and source-local capture at its successful commit. Reconcile only certified identities against complete fresh ownership of all local lives (including recently closed units with surviving cells); otherwise reject external independence. Cross-source duplicate eats must not generate two candidate events. Store no names, account IDs, tokens, credentials or URLs.
4. For transfers, distinguish proven consumption of another local unit's fragment from ejected-pellet donor attribution. The latter is not proven by current protocol evidence; either keep it unavailable or request owner approval for a narrower objective. For split captures, certify the split-to-child relation or request owner approval for a different explicitly named observation-based challenge; do not promote a request to success.
5. Define generic revised SDK observation families and negotiated guarantees only after evidence exists. Add adapter/core conformance, per-slot and regression tests in coordination with the shared SDK owner. Production must not receive the synthetic multibox view used by the prototype. FFA first; Experimental separately. Register day and banner only after verification and owner publication approval.

## Focused regression matrix

- P1/P2 captures in both orders, two unmatched same-side captures followed by two opposite-side captures, no duplicated victim, exact 5/8/10-second bounds.
- Secondary unit dies, respawns into same slot, reconnects, leaves while its cells remain, or receives stale packets after generation replacement; P1 remains independent.
- Same-host room switch, P1 disconnect, Full Map and spectator packets, replay/practice, visibility gaps, assistance, partial/malformed updates, and invalid or stale mass snapshots.
- Explicit own-cell eats, unknown victims, ejected mass without donor identity, split request with no child, virus pop with overlapping split request; never grant a combat award.
- Confirm current adapter negotiation fails for three revision upgrades; Experimental fails. Only offer capabilities after actual capture certification. Do not weaken existing January 1/2 independence checks.

## Candidate follow-up

Fixed a false negative in Double Assault and Tactical Transfer: previous single pending timestamps overwrote earlier eligible events. Each role now keeps a bounded FIFO of unmatched events; expiry and one-use matching apply per event. On transfer-queue capacity, discarding the oldest unmatched event is conservative (can only lose credit); no new unbounded memory. Also consume replay guards for valid one-unit frames, reject focus on nonliving units, and validate exact timing edges.

45 checks passed against the actual shared branch core and actual adapter descriptor; strict TypeScript compilation and generated JavaScript syntax check passed. The added tests establish rule correctness and present adapter rejection, not live capture support. No changes to shared SDK, adapter, game paths, manifest or other days. No official multi-client captures were available for certification. A production integration that claims the original five challenges work is not justified yet.
