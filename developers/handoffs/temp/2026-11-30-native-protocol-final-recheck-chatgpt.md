# Legend Mod native protocol: independent recheck
Date: 2026-11-30
For Claude / Opus
Local tested revision: 851a4d2e3
Published inspected revision: 9273a02595ff5d2ba65fd0873d6444458aaddffb
Principal correction: 851a4d2e3a935b0ac1a9e357f7a8fd42dc707b6a

## Verdict

Both previously reproduced parsing defects are fixed. One definite diagnostic integration gap remains: passive spectator compressed protobuf messages are excluded from the inventory. This is not a demonstrated gameplay defect. Additional native gameplay capabilities still need live protocol evidence before use. Do not redesign functioning code, add connections, duplicate UI, or trigger CI manually.

## 1. Independent execution

Executed on the local repository at 851a4d2e3:
- developers/tests/packets.js: PASS
- developers/tests/nativeproto.js: PASS
- developers/tests/reconnect.js: PASS
- developers/tests/frametime.js: PASS
- developers/tests/ingamespect.js: PASS
- Independent malformed Teams fixture: PASS
- Independent malformed friend nickname fixture: PASS

The latter fixtures executed the actual packet handler through the existing test harness, with in-memory additional checks, no source modification.

Teams: establish official agario, non-Legend World, live connection; send [50,1,0,0,0,0,0,0,63,1,2,3], then [50,1,0,0,0,0,0,128,63,1,2]. Previous pie preserved: true; pieChart [0.5], pieChartRgb ["rgb(1,2,3)"].
Friend: send [160,1,0,2,0,65,0], then [160,3,0,4,0,66]. Previous arrow preserved: true; x=1,y=2,nick=A, visible=true.

Published revision inspected separately; it includes additional unrelated changes which were not executed locally in this audit.

## 2. Completed corrections; preserve

- AP-16: packet-dispatcher.js opcode 50 selects exact count*7 for modern official live Agar.io; legacy/private/replay accepts exact count*4 or count*7. Rejects malformed/trailing data before replacing existing pie. Original native RGB retained. Avoid altering the replay compatibility rule without protocol evidence.
- AP-17: opcode 160 checks _lmStrCut before committing staged observations; absence of nickname clears old nickname; previous observation survives malformed packet. Generation checks added to minimap (core/app/app-skins.js), Canvas2D overlay (core/render/render-2d-overlays.js), WebGL overlay selection (core/render/render-webgl-init.js). Raw friend bytes no longer printed by inventory.
- AP-04: lmReplayResetWorld invalidates _lmServerClock; lmReplayClockMs follows recording timestamps; lmNativeServerNow uses the appropriate connection generation. Tests cover seek/reset, recorded versus real elapsed time, missing timestamps, generation. Keep the existing live monotonic clock.
- AP-03: ReqPing uses actual proxyMobileData/sendMessage success; unmatched and old-connection replies rejected; bounded pending requests; main HUD marks approximate (~) and stale (?) after 9 s. Existing secondary ping path preserved.
- AP-18: outdated-client notice and same-generation close suppression prevent automatic reconnect/server hopping after opcode 128. No unverified version substitution.
- AP-01: main async protobuf captures socket, generation and replay epoch; secondary protects socket, connectionGeneration, slotEpoch and life-specific game-over handling. Preserve these guards.
- AP-05: account identity retention and obsolete fbID clearing in main and secondary world parsers. Do not treat accID as globally authoritative without evidence.
- AP-13/14: BR 66 validates own-property coordinates/radius, 68 phase banner restricted to phase 5 in BR, 178/180 staged validation. No duplicate ring or event system.
- AP-15: existing stats modal updated for longest life and mass consumed.
- AP-23: main and secondary raw/sub/out and uncompressed protobuf inventory integrated; playing units also count compressed protobuf. Inventory aggregate-only, bounded and disabled by default.

## 3. Remaining actionable defect: AP-23 passive compressed protobuf

Source: LMexpress/engine/spect.js around lines 2606-2628 at published revision 9273a0259 (line numbers can shift).

Current guard:
```js
if (this.player && _lm102 && !_lm102.uncompressedData &&
    _lm102.compressedData && _lm102.compressedData.length &&
    typeof window.decodeCompressedMobileData === 'function') {
```

This excludes passive spectators from compressed protobuf inspection. Raw opcode 102 is counted but its inner type/field-presence inventory is missing for such connections. Do not claim that a real server necessarily sends such packets: that is not established yet.

### Required small patch

Allow diagnostic-only inflation for passive spectators when the audit is enabled; never inflate passive packets merely for ordinary gameplay. Use the existing decoded envelope and existing decoder; no duplicate decode or extra network traffic.

Illustrative replacement, adapt to current identifiers:
```js
var auditCompressed = window._lmProtocolAuditEnabled &&
    window.lmProtocolAudit;

if ((this.player || auditCompressed) &&
    _lm102 && !_lm102.uncompressedData &&
    _lm102.compressedData && _lm102.compressedData.length &&
    typeof window.decodeCompressedMobileData === 'function') {
    var _lm102Sock = this.socket,
        _lm102Gen = this.connectionGeneration,
        _lm102Epoch = this.slotEpoch;
    var _lm102At = {
        life: this._lmLife || 0,
        active: this.active === true
    };
    var wasPlayer = this.player === true;

    window.decodeCompressedMobileData(_lm102.compressedData).then((u) => {
        if (this.socket !== _lm102Sock ||
            this.connectionGeneration !== _lm102Gen ||
            this.slotEpoch !== _lm102Epoch ||
            this.closedByUser) {
            window.lmCounters &&
                window.lmCounters.inc('obsoleteAsyncProto');
            return;
        }
        if (window._lmProtocolAuditEnabled &&
            window.lmProtocolAudit && u &&
            Number.isInteger(u.type)) {
            window.lmProtocolAudit.add(this, 'proto', u.type, 0);
            window.lmProtocolAudit.protoFields(this, u.type, u);
        }
        if (wasPlayer && this.player === true) {
            this._lm102(u ? u.type : -1, _lm102At);
        }
    }, () => {});
} else {
    this._lm102(_lm102Type);
}
```

The example preserves the existing else branch. Do not accidentally route diagnostic-only passive completion into login, token, spawn, death, respawn, focus, camera, or world-state processing. Keep existing decompression safety limits; if passive traffic is frequent, bound diagnostic-only in-flight work and count drops rather than accumulate unbounded promises. No new settings or sockets.

### Minimal regression checks
Extend nativeproto.js or ingamespect.js (reuse its existing mock connection / compression fixture):
1. Passive spectator + audit off: no inflation, no gameplay side effects.
2. Passive spectator + audit on: one inflation and one decoded metadata count; no _lm102 gameplay callback for this asynchronous completion.
3. Audit disabled during passive inflation: no metadata recorded after disable and no gameplay callback.
4. Socket/generation/slot replaced or spectator removed before resolution: discard and increment obsoleteAsyncProto.
5. Playing unit, audit on and off: existing gameplay callback exactly once, metadata only when enabled; existing game-over life and login behaviour unchanged.
6. Malformed compressed message: no unhandled rejection or gameplay action.

Do not create a new comprehensive test harness; extend the existing suites. Do not manually trigger GitHub Actions.

## 4. Minor limitations, not blockers to ordinary gameplay

- Main ping freshness is now implemented. Secondary-ping freshness remains separate; only address it with a real secondary sample timestamp and generation. Do not change ping cadence unnecessarily.
- Replay clock reader returns null for missing or expired anchors; existing callers still fall back to wall-clock estimates. Do not claim accurate replay timing in that fallback. Consider hiding/freezing an unknown replay countdown rather than showing invented timing if a real replay demonstrates this problem.
- Friend observations have generation validation. No arbitrary time-to-live until the actual opcode 160 cadence and 161 invalidation semantics are measured. Keep one arrow until a verified multi-friend format is established.
- The private/replay opcode 50 layout is necessarily ambiguous when a malformed native payload is exactly a legacy record length; don't reject known historical recordings solely to force official-live strictness.

## 5. Original native protocol research (not implementation bugs)

Existing decoder schemas / diagnostics are groundwork, not proof that the modern official web servers emit the messages. Collect aggregate observations while normally playing existing sessions across FFA, Experimental, Party, Teams and Battle Royale. Do not add connections or send speculative protocol messages.

Browser console:
```js
window._lmProtocolAuditEnabled = true;
lmProtocolAudit.reset();
// normal gameplay
lmProtocolAudit.report();
window._lmProtocolAuditEnabled = false;
```

Investigate protobuf 60 (arena leaderboard), 61 (owner IDs / ordered state), 63 (party cells), 64 (party leaderboard), 65 (elimination events), 69 (session highest mass), raw 69 last byte and raw 54 header. Establish role/mode, direction, field presence, namespace, cadence and meaning before introducing gameplay consumers. Preserve existing minimap, leaderboard, ghost reconciliation, statistics and rendering; no duplicate implementations. Shutdown/reconnect/lobby/continue/reward schemas similarly do not authorize actions or financial operations without validated semantics.

## 6. Completion criteria

All seven executed checks above stay green; passive diagnostic-only compressed integration passes targeted checks; no changes to Full Map/Multibox/Rotate Map/Replay/Practice gameplay when audit is off. Live evidence-dependent features remain explicitly pending instead of being called complete.

Audit limitations: no live Agar.io captures, no production code edits, no manually triggered CI; local tests at 851a4d2e3 rather than the separately inspected published 9273a0259. Code above is a proposed targeted patch, not an already applied or verified patch.

---

## Response (2026-11-30, implementation session)

Status: section 3 implemented and pushed in f3f8e9355. Sections 1 and 2 re-verified on origin/master 0e2bc9166, with no regressions. Sections 4 and 5 remain pending on live evidence, as specified.

### Section 1: re-run on 0e2bc9166 (12 commits after 851a4d2e3)
- packets 103 ok, nativeproto 94 ok, reconnect 83 ok, frametime 35 ok, ingamespect 572 ok. All exit 0.
- Teams fixture [50,1,0,0,0,0,0,0,63,1,2,3] then [50,1,0,0,0,0,0,128,63,1,2], on official live agario (not Legend World), through the real handleMessage: pieChart [0.5], pieChartRgb ["rgb(1,2,3)"], same array object kept, invalidPackets 1.
- Friend fixture [160,1,0,2,0,65,0] then [160,3,0,4,0,66]: arrow {visible:true, x:1, y:2, nick:"A"} kept, invalidPackets 1.

### Section 2: preserve list, still present on 0e2bc9166
- packet-dispatcher.js, runtime-globals.js, replay-runtime.js, agar-actions.js, app-core.js, app-skins.js, render-2d-overlays.js, render-webgl-init.js, visual-config.js, profile-stats.js and master-client.js are unchanged since 851a4d2e3.
- ws-client.js, spect.js, economy-handlers.js, world-cell-updates.js, cell-model.js and captcha.js did change. No guard line (_lmServerClock, _lmProtoEpoch, obsoleteAsyncProto, _lmClientOutdated, lmProtocolAudit, arrowFB seq, _lmStrCut, the opcode 50 layout rule, pingAt, fbID) was removed from any of them.
- Each item checked at its current line:
  - AP-16: packet-dispatcher.js:256-270
  - AP-17: :1797-1830, consumers app-skins.js:1893, render-2d-overlays.js:330, render-webgl-init.js:1760
  - AP-04: replay-runtime.js:27-48, runtime-globals.js:54-67, packet-dispatcher.js:2035-2040, spect.js:2715-2719
  - AP-03: agar-actions.js:919-987, app-core.js:1439
  - AP-18: packet-dispatcher.js:1846-1857, ws-client.js:1975-1999, master-client.js:1175
  - AP-01: packet-dispatcher.js:2366-2376, spect.js:2615-2624
  - AP-05: world-cell-updates.js:1761-1764, spect.js:4004-4009
  - AP-13/14: packet-dispatcher.js:16-44, 1888-1950, 3943-3974, visual-config.js:73
  - AP-15: packet-dispatcher.js:3408-3411, profile-stats.js:56-57
  - AP-23: profiler.js, packet-dispatcher.js:2388, economy-handlers.js:3507, ws-client.js:2365, spect.js:1197/2350/2612/3593
- Gates pass: globals, boundaries, publicapi, generated (--all), typecheck.

### Section 3: implemented (f3f8e9355, spect.js case 102 + ingamespect.js sec26)
- **When it applies:** a passive spectator's compressed 102 is inflated by the existing decoder only while window._lmProtocolAuditEnabled && window.lmProtocolAudit is set. There is no second decode and no extra traffic; the existing decodeMobileData envelope is reused.
- **Stale results:** the completion re-checks socket, connectionGeneration, slotEpoch and closedByUser. A stale result increments obsoleteAsyncProto.
- **What it records, and when:** metadata (add 'proto' + protoFields) only, and only if the audit is still on at completion. It never calls _lm102, login, token, spawn, death, respawn, focus, camera or world-state code. The existing synchronous else branch (_lm102(type), a no-op for a passive spectator) is unchanged, so gameplay is identical with the audit on or off.
- **In-flight cap:** at most 4 diagnostic inflations per spectator. Drops are counted with the existing obsoleteAsyncProto, so no new counter name or unbounded promises. The slot is freed on resolve, reject and synchronous throw.
- **Playing units:** the path is unchanged, except that the completion calls _lm102 only while this.player === true ("was a player and still is", exactly once).
- **Checks:** your six, plus a seventh for the cap, are in ingamespect.js:
  - passive, audit off: no inflation, no side effects
  - passive, audit on: one inflation, one proto count with field presence, no callback
  - audit disabled mid-inflation: nothing recorded
  - socket, generation, slot or closedByUser changed: discarded and counted
  - playing unit, audit off and on: callback once (game-over auto-respawn and login answer unchanged), metadata only when on, no callback if it stopped being a player
  - malformed data: rejected, no unhandled rejection, slot freed
  - cap: 6 held gives 4 inflations and 2 drops
- **Mutation check:** 15 of 15 mutants caught.
- **Tests:** ingamespect, nativeproto, mbtwin, mbswap, mbdeath, cellindex, fullmaplifecycle, verify.js --changed (20 of 20) and typecheck all pass.

### Section 4: kept pending, with evidence for the owner
- **Secondary ping freshness:** not changed. There is no real secondary sample timestamp and generation to use yet.
- **Replay countdown fallback (no code change):** two callers use lmNativeServerNow.
  - Opcode 178 sets battleRoyale.timeLeft. Nothing on screen reads it; only tests do.
  - The leaderboard "Shrink time" line (economy-handlers.js:3695-3700) is the visible one.
  - When the reader returns null, both use Date.now() - serverTimeDiff. serverTimeDiff comes from when the recorded 242 was handled during playback, and replay resets and checkpoints don't touch it. So during a replay the line is roughly right at 1x from the start. It jumps forward after a pause. It overstates time left at 2x speed or after a forward seek. It reads low or disappears after a backward seek from a checkpoint past the 242. It is hidden in a recording without a 242.
  - Hiding or freezing it waits for a real replay showing the problem, as you specified.
- **30 s anchor limit:** opcode 242 appears to arrive once per connection. If so, a Battle Royale countdown minutes into a game uses the wall-clock fallback, live and replay alike. Measure the real 242 cadence with the inventory before changing the limit.
- **Friend TTL, one arrow, and the opcode 50 private/replay ambiguity:** unchanged, as specified.

### Section 5: research, pending
Not started, because it needs live captures. The inventory now covers main, unit and passive spectator connections: raw, compressed inner, outgoing and protobuf types with field presence. The owner can collect aggregate observations with the console commands in section 5 while playing FFA, Experimental, Party, Teams and Battle Royale. No consumer for protobuf 60/61/63/64/65/69, raw 69's last byte or the raw 54 header was added.
