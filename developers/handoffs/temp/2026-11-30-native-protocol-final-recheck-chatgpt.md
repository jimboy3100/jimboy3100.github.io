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
