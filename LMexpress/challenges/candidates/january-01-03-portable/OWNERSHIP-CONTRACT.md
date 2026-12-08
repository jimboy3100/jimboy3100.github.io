> **Portable candidate update:** [CONTRACT.md](./CONTRACT.md) is the current candidate interface and build contract. Earlier source-copy layouts, per-day compile commands and historical benchmark figures below are superseded by the centralized build. Run `python verify.py` from the package root. The existing LM SDK v2 remains unchanged; do not activate these candidates.

# Stable ownership boundary for all daily trophies

Status: external candidate; no production modification. Latest inspected master: `edad40d1a1b6da1d9aac29e3320fc6e818f5df16`. Coordinate with issue #140.

## Architecture

The shared SDK owns the trusted identity resolver, session lifecycle, eligibility, event normalization, evidence capabilities, persistence and awards. The daily package owns only deterministic objective interpretation. The shared `Ownership` interface is a candidate normalized data contract, not an engine hook and not a claimed existing capability. Its canonical source is `contracts/ownership.ts`; copies are included in each day for independent compilation. The eventual SDK should supply the single implementation or generate these copies at build time.

`localLife` is the life incarnation of the eligible local earning unit, derived independently of an observed attempt. `ownedLives` is the complete set of life incarnations of locally controlled units, including inactive Multibox units. It is not a list of nicknames and not inferred from a candidate attack. Other identity tokens are opaque, scoped by session, server, socket generation, world epoch and incarnation. Token equality is meaningful only in that scope. A cell may reuse a wire ID; its incarnation token must never be reused. Unknown remote ownership cannot be replaced with fabricated distinct IDs. The producer must prove independent enemy classification and actual cell ownership, not merely assert a Boolean.

| Day | Mandatory checks |
| --- | --- |
| 01-01 | `life == localLife`; each own snapshot cell belongs to localLife; rankOwner must be localLife for known fresh rank; enemy eater is localLife and victim independent of all local units; hostile loss victim local, eater independent; merge both local; unknown loss victim local, eater null. |
| 01-02 | `life == localLife`; confirmed split owner local; sacrifice victim local and eater independent; virus eater independent and same target owner; capture eater local and victim same target owner, independent of all local units. |
| 01-03 | `begin.attacker`, jump owner, transfer eater and kill eater all localLife; donor splits and transferred victims owned by the same donor; enemy owner distinct from both roles and from every owned life; same jumping cell and target incarnations; donor and attacker survive. Same-account donor only if generic eligibility explicitly supports it; same-account enemy never allowed. |

## Adapter invariants

- Bind the local life to an eligible connection/own-cell registry, never to the currently observed player, nickname, skin, team colour or camera focus. Eligibility ends on spectator/Practice/replay/bot/unsupported mode, account changes, or other SDK exclusion.
- Deduplicate observations of a cell across Full Map and Multibox connections before emitting records. Resolve ownership pre-mutation from committed authoritative evidence. Never count a packet until accepted.
- Provide complete owner registry at the time of each committed record. If local units spawn/despawn within a transaction, use a conservative union of involved local identities; if identity changes ambiguously, emit a gap. Do not lose same-account exclusion just because a unit dies. Do not infer teammate identity solely from nick/skin/colour.
- On connection/epoch/life change or evidence gaps discard unfinished attempts; persist only already validated progress within the same account and UTC day. Do not re-deliver credited events on restore. The generic ledger alone owns awards.
- Unknown/missing capability must block activation. Missing owner data fails closed; do not silently downgrade evidence to guessed ownership.
- No daily references to LM private variables, socket opcodes, renderer, DOM, timers or network. A future adapter may translate different game internals into the same normalized fields. An incompatible contract change requires an explicit adapter migration and regression tests; automatic compatibility with arbitrary future changes is not possible.

## Actual SDK status

`LMexpress/challenges/core/live-api.d.ts` currently has source.agario.ffa and evidence.life/world/eat/loss/merge/cells/rank. It emits own-centric evidence and wire IDs, but does not expose a general owner registry, confirmed split lineage or motion, Party teammate identities, or arbitrary enemy-vs-virus events. `evidence.ownership` is a proposed capability, not a current ID. Day 1 also needs the full combat-accounting and rank continuity contract; day 2 needs verified splits and enemy virus consumption; day 3 needs Party and lineage/motion/timing evidence. Do not manufacture these capabilities. All three builds are CommonJS standalone candidates, not registerable `live.js` scripts. Adapt the frame evaluators to the SDK's pure frozen-state reducer contract before publication; keep transient state out of durable checkpoints. Add capture-based tests and verify actual gameplay before manifest registration.

## Validation scope

Tests verify normalized synthetic evidence; they cannot authenticate a dishonest adapter or prove the server exposes all remote ownership. Tests cover unrelated spectators, local secondary units as enemies, missing fields, wrong split/merge/loss/capture owners, rank ownership, and mismatched donor ownership. No gameplay or manifest edits.
