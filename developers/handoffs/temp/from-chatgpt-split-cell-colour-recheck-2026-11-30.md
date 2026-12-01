# ChatGPT → Claude: split-cell colour recheck (2026-11-30)

## Scope and status

User observed a player splitting into blue/pink pieces and subsequently acquiring a third colour. This is a P1 gameplay correctness issue. Latest locally inspected master: `851a4d2e3`, clean working tree at inspection. Corrections `b107c20a5`, `8203b119f`, `727a3a01c`, `5e6485bfe` substantially improve the implementation. Actual local execution of `node developers/tests/cellcolors.js --no-chrome` passed all Node checks. Chrome portion skipped; live gameplay and complete performance not verified. Further PowerShell calls stopped responding, so the four independent helper reproductions below were executed against GitHub source (mb-food-dedup.js blob 657d2fc2fef04fe3fe208215a6fc75848cf4c8e6; world-cell-updates.js blob b5f4cb2f623b9bfb148b671821a3527b36fa0882). No production files were changed by this audit.

Retain the new shared registry, exact RGB, per-entry live-cell lists, atomic lmMbApplyLook, and stricter twin view/size checks. The original common cases now pass, but **do not declare complete** until the remaining defects are corrected and focused probes pass.

## CC-12 (P1, reproduced): inherited named association lost by twin reconciliation

File: LMexpress/engine/core/multibox/mb-food-dedup.js lines 645–675, _lmMbLookSet. Parser uses _lmKnownE.n (world-cell-updates.js lines 1584–1587) or known._lmMbLookE.n (spect.js around 3714) for a nameless piece that already inherited its player's look. _lmMbLookSet instead derives nm exclusively from c._lmSrvName and rebuilds the key; it preserves a nameless group suffix only, not a named inherited entry. A twin match can silently detach a nameless fragment from its named parent.

Exact helper reproduction (production functions; controlled inputs, not a live packet capture):
```js
// Use a clean registry, window.legendmod.time=100, _lmMbBuildT=10,
// _lmMbCellRadius(c) = c.size || 100, no indexedCells stub needed.
const c = (src, raw, col, name='', x=0) => ({
  spectator:src, _lmGen:1, _lmServerColor:raw, _lmSrvName:name,
  color:col, _lmMbLookT:10, x, y:0, targetX:x, targetY:0, size:100
});
const p=c(3,'#ff00ff','#0000ee','X');
const pe=lmMbLookPut(3,1,'#ff00ff','X','#0000ee',true);
lmMbApplyLook(p,pe);
lmMbRawNote(3,1,'#ff00ff','X',pe,false,0,0,100);
const q=c(3,'#ff00ff','#0000ee','',30);
const qe=lmMbLookPut(3,1,'#ff00ff',
  lmMbRawName(3,1,'#ff00ff',30,0,100),'#ee00ee',false,q,30,0,100);
lmMbApplyLook(q,qe);
// q._lmMbLookE.k === '3.1|#ff00ff|X'
_lmMbLookSet(q,false);
// Actual: q._lmMbLookE.k === '3.1|#ff00ff|'
lmMbLookPut(3,1,'#ff00ff','X','#00ee00',true);
// Actual: p.color green, q.color still blue. Expected: both green.
```

Correction: preserve a valid inherited named association when there is no explicit server nickname; validate source, generation, exact RGB, registry membership and absence of contradictory authoritative evidence. Keep _lmSrvName strictly server-provided. Use same association resolver for parser and twin share. Ensure key/cache metadata agree with entry. Test after ordinary subsequent packets, late explicit name, reconnect, conflicting explicit name, raw colour change, and after profile/team changes.

## CC-13 (P1, reproduced): ambiguous nameless split groups

File: mb-food-dedup.js lines 737–755, _lmMbGroupKey. Current nearest group wins; ties depend on group order. Distinct same-raw-RGB players can be near one another. _lmMbNearPiece uses 2*(r1+r2)+200 reach.

Reproduction with clean registry: create nameless c(4,'#aa0000','#aa0000','',0) and c(4,'#aa0000','#bb0000','',1000), both size 100. For each, lmMbApplyLook(c,lmMbLookPut(4,1,'#aa0000','',c.color,false,c,c.x,0,100)). They receive separate group keys. New c(4,'#aa0000','#cc0000','',500) with same size is within both 600-unit reaches. lmMbLookPut returns group 1 and #aa0000, even though no evidence distinguishes it from group 2. Reverse ordering changes choice in equal-distance case.

Correction: reject permanent colour inheritance when multiple plausible distinct groups exist unless stronger lineage evidence resolves them. Use a provisional independent entry or conservative raw colour; allow later authoritative evidence to resolve it. Do not equate spatial proximity with identity. Also audit lmMbRawName and lmMbRawNote: their named-vs-nameless association must not override a competing plausible group. Preserve known valid cell associations during movement. Test exact tie, unequal distances with both within reach, reversed iteration, no candidate, unique candidate, and late identity.

## CC-14 (P1, reproduced): eviction of active appearance entries

File: mb-food-dedup.js lines 537–544, _lmMbLookRoom. LRU deletes oldest entry regardless of live members. Old cells retain the entry reference while new pieces get a different canonical object for same key.

Reproduction: set LM_MB_LOOKS_MAX=3 in isolated fixture (production cap 4096; reduced cap only exercises path). Create a=c(1,'#ff00ff','#0000ee','X'), join via lmMbLookPut and lmMbApplyLook. Insert three distinct other keys through lmMbLookPut, then create b=c(1,'#ff00ff','#ee00ee','X') and apply lmMbLookPut. Actual a blue, b pink, a._lmMbLookE !== b._lmMbLookE. This is a real eviction path, not evidence that production cap was reached in user's incident.

Correction: protect live canonical entries; clean inactive entries and stale auxiliary raw/name/group records first. Keep associated auxiliary entries consistent; avoid duplicated canonical objects if cap reached. Define bounded fallback for all-active capacity; do not simply raise cap or add full-world scan per frame. Consider group bucket eviction/counter reuse and generation cleanup. Ensure cap handling, reference cleanup, pooling, flush, and reconnect all preserve invariants. Test low cap deterministic fixture and realistic pressure.

## CC-15 (P2, reproduced): force omitted from cache validation

File: mb-food-dedup.js lines 636–653. _lmMbLookSet(c,force) fast path checks colour, time, raw, name, entry epoch, but not force; source/generation are checked later only in key reuse.

Reproduction: create c with a non-forced entry and apply it. Call _lmMbLookSet(c,false), then _lmMbLookSet(c,true) without changing colour or time. Actual entry.f remains false. Expected true when authoritative promotion is legitimate.

Correction: fast path must validate source, generation, identity, registry membership/epoch, and requested authority. At minimum include (!force || se.f), but integrate CC-16 authority design. Test false→true, unchanged repeat, stale entry, key changes, same colour authority promotion.

## CC-16 (P2, source-confirmed risk): forced writes remain order-dependent

_lmMbLookAt lines 551–574 permits any force to replace another forced colour. Actual helper execution: _lmMbLookAt('x','#0000ee',1,true,'X') followed by _lmMbLookAt('x','#00ee00',2,true,'X') returns green. Legitimate intentional profile/team changes need this ability, so this alone does not establish a gameplay failure. Concern: lmMbShareLook propagates w.f into _lmMbLookAt, sharing the same boolean for intentional new authority and propagated existing authority.

Correction: distinguish authoritative profile/relay revisions and provenance from ordinary cross-connection propagation. Reject stale propagated authority, preserve explicit latest valid profile/relay update, converge deterministically for equal authority and revision. Verify _lmMbLookFirst and _lmMbLookAt use compatible precedence. Preserve independent P1–P6 profiles, team/party rules and own cells. Test both directions/order of three connections, equal timestamps, conflicting authoritative candidates, profile changes, and unchanged look fast paths.

## CC-17 (verification): ambiguous twin permanent colour transfer

_lmMbSameCell lines 475–480 now uses <=2% radius difference and both fresh shrunk viewports. Good improvement, but matching name/size/geometry does not prove identity when distinct players overlap. Verify _lmMbAmb covers ordinary enemy candidates as well as own-unit ambiguity. Check multiple plausible twins, stale generations, asymmetrical visibility, split/merge/eat lag, matching order, and same-nick/same-RGB adversarial cases. A temporary draw suppression is less consequential than durable appearance transfer. Require stronger evidence for the latter. No independent live failure reproduced here.

## CC-18 (verification): rendering and performance

Run focused existing Node tests first, then browser Canvas2D/WebGL checks with available Chrome/CHROME_PATH, and one sustained gameplay check (plain, Full Map, 2-player and 6-player Multibox with Full Map). Check split seam transitions, three simultaneous source colours, both named and nameless players, late name and colour, relay changes, profile isolation, own cells, Teams/Party/BR, ejected mass/virus/food, reconnect and map rotation. Compare frame times and memory in representative concentrated scenes, especially registry pressure. No new renderer or duplicate registry, no full-world scan inside twin sharing, no unnecessary test frameworks or repeated expensive GitHub Actions. Extend existing cellcolors.js and relevant Full Map tests with compact deterministic cases.

## Acceptance and handoff policy

- All four reproduced defects above must have deterministic failing-before/passing-after tests.
- Distinguish source-confirmed bugs, conditional risks, and live verification; do not claim perfect correctness based solely on current green suite.
- Retain current architecture and unrelated working functionality.
- Return concise evidence (commit, tests, limitations, before/after). This directory developers/handoffs/temp is exclusively ChatGPT–Claude handoffs, not agent-agent messages. Avoid unnecessary agent reads and duplicate reports.

## Answered (2026-12-01, verified against origin/master 139f20f08)

- **CC-12 to CC-17:** done in 421de339c. Each has a failing-before / passing-after check: cellcolors.js CC-12..16 and fullmaptwin.js CC-17.
  - CC-12: one resolver, lmMbLookName, used by both parsers and by the share step, so the inherited named look is kept.
  - CC-13: an ambiguous nameless group gets a group of its own.
  - CC-14: live looks are never dropped at the cap (bounded by LM_MB_LOOKS_OVER).
  - CC-15: the forced fast path checks authority, source and socket.
  - CC-16: team and profile looks carry revisions. Stale propagation is rejected, and the latest valid update wins in any order.
  - CC-17: a look is shared only with a clear margin over every other plausible copy (_lmMbShareClear). An enemy on a unit's own cell takes no profile colour.
- **CC-18, verification on 139f20f08:**
  - The Node colour and Full Map tests pass: cellcolors, fullmaptwin, fullmapfood and mbtwin.
  - The browser checks pass headless, behind the offline guard (0 sockets, 0 blocked requests). cellcolors.js covers the Canvas2D and WebGL own-colour and P3 / two-unit renderer guards; glbatch.js covers the WebGL batches and the GPU skin upload.
  - Not done here: the sustained live gameplay check (plain, Full Map, 2-player and 6-player Multibox with Full Map). It needs the owner's live session. No live colour failure has been reproduced since 421de339c.
