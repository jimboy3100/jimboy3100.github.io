# Day 18: The Art of the Comeback

Unpublished API 3 candidate, stable monthly category 01-18 revision 1. Five trials, 15 trophies. Canonical rules in description.json. Unlike Day 17's survival and ordinary 75% recovery, these objectives demand a 90% recovery, a severe low-mass rebuild, two leaderboard comebacks and exact-cell retaliation.

## Evidence and design

- Pure state machine using the existing adapter and SDK. Official FFA only, a single local life, no known party. Practice, Replay, spectators, bots and autoplay rely on source eligibility. Unknown loss, own-unit feeding, unexplained removal, incomplete observation, death, gaps or changed source invalidate running attempts. The world total must equal the committed own-cell masses. Hostile loss is independently owned, crosschecked against consumption.own, and its victim must belong to the preceding committed own roster and no longer survive.
- One fixed pre-loss baseline per attack episode (10 seconds), both observed mass drop and confirmed hostile loss required. No credit for ejection, decay, mass estimation or a fresh spawn. Recovery can continue after the attack window in the same life.
- Leaderboard uses rank.fresh revision 2: a fresh own rank and at least ten listed rows. Unknown/stale is never outside. A distinct outside epoch in a later committed observation within 30 seconds precedes recovery to Top 5 or #1; no proof of exact rank beyond listed rows is claimed.
- Payback requires a single independently identified attacker cell, 50% hostile loss in one update, and later exact-incarnation capture plus mass recovery in three minutes. The protocol cannot prove other fragments belong to that attacker; no nickname/skin matching. If the attacker identity is lost, legitimate retaliation may be missed.
- Only completed slot flags persist; no running attempt, player identity or roster persisted. SDK owns exactly-once award and actual calendar-date ledger. Constant number of running attempts, bounded per-frame evidence; no new dependencies, timers, collectors, network traffic or gameplay changes. The protocol cannot certify absence of unseen collusion.

## Candidate verification

Run node LMexpress/challenges/sdk/candidates/01-18-r1/tests.js from the repository root. The test source executed in an isolated JS environment with the real repository core and Legend Mod adapter retrieved at c497f614d9ba55e644b4f95c73b0e1588afea5cd; 78 deterministic assertions passed, including all five award paths (15 trophies), no duplicate awards, zero malformed messages and evaluator faults, and February/March ledger isolation. Node's fs/path/assert primitives were substituted with in-memory equivalents in that run; no real server was contacted. The day.ts passed strict local TypeScript 5.8.3 against a compile-only projection of the public declarations and day.js was emitted by that compiler and passed Node syntax checking. The exact local TS/JS blobs were uploaded; the repository's pinned 5.7.3 and full declaration/build checks still need to run because the remote development device hit its usage limit. Existing shared regression suites were not rerun for this candidate.

## Presentation

Serve this directory over HTTP and open preview.html. It reads the canonical description; no game code or external resources. Original 1200 x 630 SVG artwork was rendered to WebP and visually inspected. Source is committed; generate the publication WebP with python render-banner.py (offline optional CairoSVG/Pillow tools). The rendered binary is not checked in to the candidate. Run node preview-tests.js.

## Publication gates

Official server gameplay feasibility, difficulty calibration, complete pinned build/registration, shared regression tests, final banner integration and owner approval remain gates. Do not silently relax the exact-attacker or outside-marker rules. No manifest entry or production activation added.
