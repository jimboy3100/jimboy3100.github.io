# Legend Mod: Multibox / Full Map final corrective handoff

Date: 2026-11-30  
Author: ChatGPT, independent source audit for Claude / Antigravity  
Audited master: 9273a02595ff5d2ba65fd0873d6444458aaddffb  
Previous audit: ee69dc26c43cece43c2ba166c630c51df69239e2  
Scope: the remaining correctness defects, not a new architecture or a full repository rewrite.

## 0. Read this first

The original profile collision, removal exception and failed position send defects are fixed. Preserve those fixes. 91 commits arrived since the prior audit; many are unrelated. The latest source still contains two independently reproduced packet/life transition errors and several ownership/identity errors. Do not equate NET-03 in the main client with Spect's packet lifecycle.

Owner requirements: default 2 players, optional 3–6, independent profiles/skins, Full Map may coexist with playing players, selection of a dead player is an intentional manual respawn, background auto-respawn off means no autonomous spawn, spectator sockets are not player slots. Keep existing gameplay, visual features, transforms, modes, mobile controls, legacy compatibility, and performance. Do not introduce duplicate implementations or unbounded timers. No manual GitHub Actions; consolidate changes and run only the relevant local tests. The tests workflow is manual-only but master pushes may trigger Discord notifications.

The source snippets below are patch proposals, not already-applied code. All reproduction observations were made by executing isolated production functions with controlled inputs; full suite and live server testing have NOT been performed by ChatGPT. Distinguish invalid-state robustness from observed gameplay frequency.

## 1. Status and exact navigation map

| Item | Status | Canonical file / symbol at audited revision |
|---|---|---|
| MB-R08 active profile navigation | fixed | core/app/app-menu.js: _lmMbNavSlot, prevProfile, nextProfile, selectProfile |
| MB-R10 profile collision | fixed | core/multibox/mb-players.js:384 lmMbProfileIdx; app-menu.js ensureMbSlots |
| MB-R10 invalid index | reproduced | mb-players.js:384 |
| MB-R31 sendPosition failure | fixed | spect.js:2058 |
| MB-R40 removal throw | fixed for original scenario | mb-players.js:466 |
| MB-R33 stale game-over | reproduced P0 | spect.js:1461 _lm102 |
| MB-R38 invalid world update triggers death | reproduced P0 | spect.js:2757–2766, 3573–3648, 4038 |
| MB-R23 ownership evidence | reproduced P1 | core/multibox/mb-ghosts.js:17–34 |
| MB-R35 stale generation ring | reproduced P1 | core/multibox/mb-camera-hud.js:17 |
| MB-R05 P1 stale video sound URL | reproduced P1 | core/agar-config/agar-actions.js:2543 |
| MB-R31 failed nickname send | reproduced P1 | spect.js:2034,2816 |
| MB-R12 bare play() | investigate | core/app/app-core.js:805,921; app-menu.js:3053,3285 |
| Same-nick video attribution | architectural ambiguity | agar-actions.js:2379,2464,2504,2543,2609; cell-model.js:3538 |

Paths under core/ are relative to LMexpress/engine/. Do not modify obsolete ogario aliases. Use pinned revision for comparison, then rebase the reasoning on your current local HEAD. Search narrowly:

~~~sh
git diff 9273a02595ff5d2ba65fd0873d6444458aaddffb..HEAD -- LMexpress/engine/spect.js LMexpress/engine/core/multibox LMexpress/engine/core/app/app-core.js LMexpress/engine/core/app/app-menu.js LMexpress/engine/core/agar-config/agar-actions.js
git grep -n -E '(_lmOwnLost|_lmWorldReset|_lmResetGen|_lm102\(|handleSubmessage\(|updateCells\()' -- LMexpress/engine/spect.js
git grep -n -E '(_lmMbOwnLive|lmMbOwnUnitCell|lmMultiboxRingPlayer|lmMbShadowColor|_lmOwnProxy)' -- LMexpress/engine/core
git grep -n -E '(lmMbProfileIdx|lmUnitProfileIdx|handleSendNick|lmVideoSkinOwn|checkVideos\(|_lmActiveSkinKeys)' -- LMexpress/engine
~~~

## 2. P0-A / MB-R38: validate a complete Spect world update before processing death

Observed source:
- Spect.handleMessage opcode 255 (2757): handleSubmessage(view); beforecalculation() unconditionally.
- Direct opcode 16 (2762): updateCells(new window.buffer.Buffer(view.buffer), offset); _lmOwnLost(false); beforecalculation().
- Spect.handleSubmessage (3573): invalid decompression returns undefined; compressed opcode 16 calls updateCells and _lmOwnLost(false) unconditionally.
- Spect.updateCells (3622): calls lmMbWorldPacket before preflight. If lmSpectAgarLayout(this.integrity) && lmWorldUpdateEnd(view, offset) < 0, calls _lmBadWorldUpdate and returns undefined. Success also returns undefined.
- At 4038, success stamps _lmWorldAt and clears _lmBadRun.
- _lmOwnLost at 1423 terminates an active unit without own cells except in the 5000 ms world-reset grace. It sets _lmDeadIdle and calls _lmArmAutoResp (that arm still checks its own setting). Do not claim a spawn packet was actually sent in the failure.

Reproduction: unit active, no own cells after ClearAll/ClearOwned, reset generation=current, reset time >5000ms ago; decompress to a truncated opcode 16; preflight returns -1. Executing actual methods produced bad=1, terminate=1, arm=1, active=false. Expected bad=1, terminate=0, arm=0, active=true, old world timestamp untouched. A malformed packet is no evidence about death.

### 2.1 Contract and minimal patch

Give updateCells a Boolean contract: true ONLY after a complete applied update; false on preflight rejection. Do not turn parser exceptions into silent success. Keep exact existing packet decoding, transforms, own index, food, color, calibration, account identity and per-source cleanup.

~~~js
// Spect.updateCells: move the existing invalidation below the preflight.
if (lmSpectAgarLayout(this.integrity) && lmWorldUpdateEnd(view, offset) < 0) {
    this._lmBadWorldUpdate();
    return false;
}
if (typeof lmMbWorldPacket === 'function') lmMbWorldPacket();
// Existing body unchanged.
// Last lines at successful completion:
this._lmWorldAt = Date.now();
this._lmBadRun = 0;
return true;
~~~

Check ALL early returns in the actual body before finalizing. Preserve private-server parsing semantics; the above preflight is only for the layouts this parser knows. Do not pass an unsupported private layout through the main parser merely because NET-03 added a walker there. If sharing lmWorldUpdateEnd or _lmWorldWalk is supported by the actual layouts, do so as a separate narrow patch with wire fixtures. No second decoder or extra pass on a successful frame beyond the existing preflight.

~~~js
// Spect.handleMessage switch: do not advance lifecycle after rejected packets.
case 255:
    if (this.handleSubmessage(view) === true) {
        this.beforecalculation();
    }
    break;
case 16: {
    // Preserve the actual offset relative to this DataView, not the underlying
    // ArrayBuffer's start. Verify bundled buffer.Buffer.from supports this.
    const msg = window.buffer.Buffer.from(
        view.buffer, view.byteOffset, view.byteLength
    );
    if (this.updateCells(msg, offset) === true) {
        this._lmOwnLost(false);
        this.beforecalculation();
    }
    break;
}
~~~

Check the bundled buffer implementation and test harness. If Buffer.from is unavailable, use new window.buffer.Buffer(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)); that copies once, preferable only as compatibility fallback. Do not add a per-packet copy on supported paths. The original implementation assumed a zero-offset view. Also inspect the direct opcode64 border reader for the same view-boundary issue.

~~~js
// Spect.handleSubmessage, replacement structure (preserve inventory hooks).
handleSubmessage(message) {
    try {
        message = this.decompressMessage(message);
    } catch (error) {
        this._lmDecodeError(error);
        this._lmBadWorldUpdate();
        return false;
    }
    if (!message || message.length < 1) {
        this._lmDecodeError('empty decompressed packet');
        this._lmBadWorldUpdate();
        return false;
    }
    let offset = 0;
    const innerOpcode = message.readUInt8(offset++);
    if (window._lmProtocolAuditEnabled && window.lmProtocolAudit)
        window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);
    switch (innerOpcode) {
        case 16:
            if (this.updateCells(message, offset) !== true) return false;
            this._lmOwnLost(false);
            return true;
        case 64:
            if (message.length < offset + 32) {
                this._lmDecodeError('opcode 64: ' + message.length + ' bytes');
                return false;
            }
            if (!this.mapOffsetFixed) {
                this.viewMinX = message.readDoubleLE(offset); offset += 8;
                this.viewMinY = message.readDoubleLE(offset); offset += 8;
                this.viewMaxX = message.readDoubleLE(offset); offset += 8;
                this.viewMaxY = message.readDoubleLE(offset);
                this.setMapOffset(this.viewMinX, this.viewMinY, this.viewMaxX, this.viewMaxY);
            }
            // Preserve prior beforecalculation on a complete border packet;
            // it may release a calibration/focus hold.
            return true;
        default:
            console.log('[SPECT] Unknown sub opcode:', innerOpcode);
            return false;
    }
}
~~~

Consider validating finite/nondegenerate border coordinates via existing setMapOffset policy, without accepting partial borders. Do not count invalid packets twice. Keep bad-run spectator renewals exactly as existing, do not reconnect a living player on a malformed update. The world update timestamp must only advance on accepted world packets, not borders or hellos. A valid border can trigger recalculation, not death.

### 2.2 Regression placement

Extend developers/tests/mbdeath.js around lines 2118–2156. Its alive() fixture currently sets u.updateCells=noop, which returns undefined. Change the fixture to return true for intended successful packets; do not make undefined count as success in production just to satisfy mocks. The existing op helper sends a DataView containing only the opcode, so it is a lifecycle test with a mock parser, NOT a valid wire packet. Add a separate real-parser malformed case in malformed.js or an extracted-method harness.

~~~js
// Inside existing MB-R33 fixture, after P0-A patch:
{
    const u = alive();
    op(u, 18);
    u._lmResetAt = Date.now() - 6000;
    u.updateCells = () => false; // simulate rejected parser result
    let calc = 0;
    u.beforecalculation = () => { calc++; };
    const previousWorldAt = u._lmWorldAt;
    op(u, 16);
    op(u, 255);
    check('rejected direct and compressed worlds do not kill a resetting unit',
        u.active === true && u.terms.length === 0 && calc === 0 &&
        u._lmWorldAt === previousWorldAt);
    u.updateCells = () => true;
    op(u, 16);
    check('a successful world after grace can still report actual death',
        u.terms.join() === 'death' && u.active === false);
}
~~~

Also test thrown decompression, zero-byte decoded buffer, unknown inner opcode, valid border, actual cut opcode16, accepted opcode16, three malformed tile packets, malformed unit packets without reconnect, and nonzero byteOffset. Reuse existing fixtures and check calls, not a new framework.

## 3. P0-B / MB-R33: stale async game-over destroys newer life before life guard

Source: Spect._lm102 (1461), _lmOwnLost (1423), compressed mobile handler 2620. Current order:

~~~js
if (type === 62 && this._lmResetGen && this._lmOwnLost(true)) at = null;
// other login/disconnect logic
var kind = this._lm102Kind(type);
if (!kind) return false;
if (type === 62 && at && (at.active || at.life !== (this._lmLife || 0))) return false;
~~~

The promise completion checks socket, generation, slotEpoch and closedByUser before invoking _lm102. But two lives can occur on one socket. A previous-life packet is destructive before its life check.

Actual reproduction: current life=2, incoming at={life:1,active:true}, current active=true, current generation=4, _lmResetGen=4, own list empty. _lm102(62, at) yielded terminate=1, arm=1, active=false. Expected all three unchanged. It does not require the grace to expire.

### 3.1 Minimal patch

~~~js
// Replace only the first reset branch inside _lm102:
if (type === 62) {
    // Reject obsolete life before any mutation, including reset processing.
    if (at && at.life !== (this._lmLife || 0)) return false;

    // A reset belongs only to the same current socket.
    if (this._lmResetGen &&
        this._lmResetGen === this.connectionGeneration &&
        this._lmOwnLost(true)) {
        // Genuine game-over during the current life/reset has now been consumed.
        at = null;
    }
}
// Keep type 11 login answer, type 20 cached-token rejection,
// _lm102Kind, existing at.active guard and _lmSpawn logic unchanged.
~~~

Do NOT move the whole original at.active guard ahead of the reset handling without deciding the same-life-active case: a real game-over during ClearOwned is intentionally allowed to end that same reset life. Old life is categorically rejected; same-life active message during an actual reset can still force death. Verify semantics for packets that arrived while alive but inflate after ordinary death: existing duplicate handling must remain. Keep socket/epoch checks in the promise. Optionally add reset generation/life cleanup to resetConnectionState and terminate (verify existing lifecycle; do not clear a current reset merely because camera changes). A reset timestamp without valid generation is not authority.

~~~js
// Existing mbdeath.js fixture:
{
    const u = alive();
    op(u, 18);
    u._lmLife = 2;
    const before = u._lmDeadIdle;
    u._lm102(62, { life: 1, active: true });
    check('old life game-over cannot kill current resetting life',
        u.active && u.terms.length === 0 && u._lmDeadIdle === before);
    u._lm102(62, { life: 2, active: true });
    check('same life game-over during reset still terminates',
        !u.active && u.terms.join() === 'death');
}
~~~

Test stale generation (even if same life number), stale slot epoch, async rejection, two same-life type62, normal death outside reset, new live cell arriving before delayed message, background auto-respawn on/off, manual respawn waiting. Never introduce a second auto-respawn timer. Keep five-second reset grace pending live protocol evidence; a timeout alone is not a new death signal.

## 4. P1-A / MB-R23 and MB-R35: one authoritative ownership read

Confirmed FX-F4 improves both _lmOwnDrop and _lmOwnClear, clearing isPlayerCell AND isPlayerCellMulti. The packet record only reasserts ownership when _lmOwner === this. WebGL now reads LM._lmMbProxyCells, and labels use the proxy. Preserve these changes.

However mb-ghosts.js:17:
~~~js
function _lmMbOwnLive(c) {
    return !!c && !c.removed && !!c.isPlayerCellMulti &&
        !(c._lmOwner && c._lmOwner._lmRemoved);
}
~~~
This helper accepts ownerless flags. A valid current owner with old c._lmGen is accepted, even when owner._lmOwnsId(c.id) is false. lmMultiboxRingPlayer rejects ownerless but accepts the stale-generation cell. Executed tests: ownerless=true, old generation=true, removed=false, old generation ring=2, ownerless ring=0.

### 4.1 Replace existing predicate, do not create an alternate identity system

~~~js
function _lmMbOwnLive(c) {
    if (!c || c.removed || !c.isPlayerCellMulti ||
        c.isFood || c.isVirus || c.isEjected) return false;
    var o = c._lmOwner;
    return !!o && o.player === true &&
        lmMbUnitValid(o) &&
        c.spectator === o.number &&
        c._lmGen === o.connectionGeneration &&
        typeof o._lmOwnsId === 'function' &&
        o._lmOwnsId(c.id);
}
~~~

Spect._lmAdoptOwn at 4246 already checks source, generation, _lmOwnsId. Spect._lmOwnsId at 4190 is a Set lookup on the composite cell id, and playerCellIDs setter rebuilds the Set. No array scans per rendered cell. Registry isCurrent validates slot epoch; preserve old slotless-unit support in lmMbUnitValid only if actual production legacy objects still provide sound own membership and generation. Do not accept a missing generation merely to satisfy mock fixtures. For legacy data without these fields, establish a real documented adapter or fail closed for an ownership claim.

Be careful: do NOT require transformReady or active === true in this predicate without auditing the adoption ordering. An owned cell may be adopted before the spawn state or calibration becomes ready. Ownership and steerability are different concepts. Likewise freshness for passive map coverage is a separate predicate. Main own-cell membership is separate (source 0, current main connection, playerCells index). The strict helper here is for secondary own cells, not every world cell.

### 4.2 Ring and glow consumers

~~~js
function lmMultiboxRingPlayer(cell) {
    if (!cell || cell.removed || cell.isFood ||
        cell.isVirus || cell.isEjected) return 0;
    var px = cell._lmOwnProxy;
    if (_lmMbOwnLive(px)) cell = px;
    if (cell.spectator > 0) {
        if (!_lmMbOwnLive(cell)) return 0;
        var o = cell._lmOwner;
        return o.slotId >= 2 ? o.slotId : 2;
    }
    return cell.isPlayerCell ? 1 : 0;
}
~~~

Use this same predicate when runtime-globals.js lmMbShadowColor chooses a unit. Replace the permissive getActiveSpect fallback for a flagged cell with validated cell._lmOwner. Preserve profile colour semantics and server colour semantics, including Teams. Keep main player's own colour/settings exactly as before. If proxy invalid, fall back to original main copy, not a guessed slot. Audit consumers of _lmOwnProxy in lmOwnBodyColor, labels, skin selection, Dying Light and WebGL jelly/normal batches. Do not blindly gate a raw twin, proxy or enemy cell by a proximity check. Proxy generation is tied to current-frame hide selection; validate pointer evidence before use.

lmMbOwnUnitCell rawId fallback uses LM.indexedCells[lmUnitCellId(rawId,s.number)]. Tightening _lmMbOwnLive helps, but a raw id match across independent sockets is not universally identity evidence. Check server-specific shared-id guarantees and existing verified twin links. Do not remove a working original-agar.io raw id match blindly; where protocol identity cannot be guaranteed, require existing proven twin/proxy or a validated same physical-cell identity. Avoid name-only/proximity-only matching. This is a risk review, not a newly reproduced cross-connection collision.

Performance: no Sets/arrays per cell; use the existing registry and own-id Set. Avoid repeated calls for each visual subpass if the same canonical cell already resolved. Maintain _lmMbProxyCells as a reused per-frame list. No extra sort, no duplicated draw pass, no change to 2D/WebGL ring ordering.

### 4.3 Test changes

Developers/tests/mbring.js:196 has an own fixture missing id/gen and owner._lmOwnsId. Upgrade fixture to real invariant; it should not pass on flags alone.

~~~js
const ids = new Set([100]);
const u = { player:true, number:17, slotId:2,
    connectionGeneration:5, _lmOwnsId:id => ids.has(id) };
// Seat u through existing test registry helper; keep current slot epoch.
const own = { id:100, spectator:17, _lmGen:5,
    isPlayerCellMulti:true, _lmOwner:u };
check('current owned cell', ctx.lmMbOwnUnitCell(own) === true);
check('current ring slot', ctx.lmMultiboxRingPlayer(own) === 2);
for (const wrong of [
    { ...own, _lmOwner:null },
    { ...own, _lmGen:4 },
    { ...own, spectator:18 },
    { ...own, id:999 },
    { ...own, removed:true },
    { ...own, isFood:true }
]) {
    check('invalid ownership is rejected', ctx.lmMbOwnUnitCell(wrong) === false);
    check('invalid ownership is not ringed', ctx.lmMultiboxRingPlayer(wrong) === 0);
}
~~~

Adapt to current VM helper names (seat(u), registry, extracted fn). Include slot replaced with same number, removed proxy, valid proxy, valid twin, ClearOwned -> next packet, enemy same nick, Full Map tile with accidental flags, orientation provisional, P1/P2/P6. Compare GL and Canvas2D. Do not modify unrelated color logic or disable render features.

## 5. P1-B / MB-R10: strict profile read, allocator already fixed

Current lmMbProfileIdx in mb-players.js:384 remains identical to prior audit. It correctly returns -1 for missing secondary assignments and rejects exact duplicates. With [2,3,99,2.5,"5",5] it returned those values. This is defensive invalid-state robustness, not proof of normal imports failing: ensureMbSlots and import loader already sanitize much of this.

Minimal replacement preserves the previous legacy P1/P2 policy where valid, but fails closed on invalid entries. Audit startup callers where profiles may not exist yet; do not revive the secondary default to profile0. Keep resolver pure and bounded by 6; allocation only in ensureMbSlots.

~~~js
function lmMbProfileIdx(p) {
    var app = window.application;
    var slot = lmMbSlotOf(p);
    var n = typeof profiles !== 'undefined' && profiles ? profiles.length : 0;
    if (!Number.isInteger(slot) || slot < 1 || slot > 6) return -1;
    if (p && p !== window.legendmod && p.player === false) return -1;
    function valid(v) {
        return Number.isInteger(v) && v >= 0 && v < n;
    }
    if (!app) return slot === 1 && valid(0) ? 0 : -1;
    var s = Array.isArray(app.mbSlots) ? app.mbSlots : null;
    var p1 = s && s[0] != null ? s[0] : app.selectedProfile;
    if (slot === 1) return valid(p1) ? p1 : -1;
    var v = s && s[slot - 1] != null ? s[slot - 1] :
        (slot === 2 && !(s && s.length) ? app.selectedOldProfile : -1);
    if (!valid(v) || v === p1) return -1;
    for (var k = 1; s && k < slot - 1 && k < s.length; k++)
        if (s[k] === v) return -1;
    return v;
}
~~~

For a hot function, inline validation or use one existing helper rather than creating a nested closure every lookup; snippet emphasizes contract. Prefer existing LM_MB_MAX_PLAYERS rather than literal 6 if accessible without boot-order risk. lmMbSlotOf currently maps legacy slotless units to 2 and null to P1; do not alter this compatibility contract casually. Do not introduce registry lookups in lmMbProfileIdx for reserved slots before attach (addBox calls allocator before constructor). Keep lookup for assigned but not open slots working in UI.

Regression: six valid profiles, [2,3,null,null,null,null] lookup gives [2,3,-1,-1,-1,-1] prior to allocation, ensure gives [2,3,0,1,4,5]. [2,3,99,2.5,"5",5] with six profiles => [2,3,-1,-1,-1,5]. Include invalid P1, duplicates, NaN, Infinity, negative, null, empty profile list, passive tiles, profile count reductions above configured capacity, reserved slots. Existing test around profiles.js:314 already covers core allocation; extend rather than duplicate. Keep the recent MB-01, MB-02, MB-03, FX-F3 import/profile reallocation tests intact.

## 6. P1-C / MB-R31: nickname state transaction

Spect.handleSendNick (2816) calls sendNick and sets this.nick regardless of return. Spect.sendNick (2034) ALSO sets this.playerNick before the actual send. Fix both, not just outer wrapper. Verified outer result: sendNick stub returned false; old nick "previous" changed to "P1 nick". That changes the identity used by render/audio even when no packet went out.

Important compatibility correction from inspecting tests: profiles.js:916 explicitly asserts that an assigned profile with an empty nickname falls back to the main nick. This is existing documented behavior; do NOT remove it in a bugfix unless owner explicitly chooses blank-name isolation. An unassigned profile must still use empty nickname, never P1/profile0. Preserve original Unicode encoding and opcode zero/token "0" payload, captcha opcode87/88 policy, login/respawn rules and key advancement. Do not change protocol.

~~~js
// Spect.sendNick, proposed equivalent wire layout without premature local commit
sendNick(nick) {
    if (this.active) return false;
    const wireNick = window.unescape(window.encodeURIComponent(nick));
    const token = "0";
    const view = this.createView(1 + wireNick.length + 1 + token.length + 1);
    let pos = 1;
    for (let i = 0; i < wireNick.length; i++, pos++)
        view.setUint8(pos, wireNick.charCodeAt(i));
    pos++;
    for (let i = 0; i < token.length; i++, pos++)
        view.setUint8(pos, token.charCodeAt(i));
    if (this.sendMessage(view) !== true) return false;
    this.playerNick = nick;
    return true;
}

// Spect.handleSendNick, preserve explicit legacy blank-profile-nick behavior
handleSendNick() {
    var prof = profiles[lmUnitProfileIdx(this)];
    var nick = !prof ? '' : prof.nick ? prof.nick : $("#nick").val();
    if (this.sendNick(nick) !== true) return false;
    this.nick = nick;
    if (prof && prof.nick && prof.skinURL) lmPreloadUnitSkin(prof.skinURL);
    return true;
}
~~~

Review all sendNick direct callers (if any rely on playerNick during sendMessage callbacks, preserve correct ordering by using local candidate and verify reentrancy). A successful send means queued to WebSocket, not necessarily confirmed server acceptance. Do not label sent nick as confirmed server identity. Server raw name _lmSrvName remains untouched. Prefer one skin preload per player assignment, not every cell, only if existing registry already dedupes. Keep existing login/captcha behaviour.

Tests: mock sendMessage false then true, verify both nick and playerNick only mutate on success, failed send does not preload, wire output identical to previous for UTF8 Greek and ASCII, empty unassigned, assigned empty nickname fallback (existing test), active player rejects spawn. Verify _lmSpawn only counts successful send and retains 2s limit. Use profiles.js:900–930 and sendbounds.js existing wire fixtures.

## 7. P1-D / MB-R05: P1 video sound follows obsolete spawn skin

Latest profile skin refresh assigns cells' current skin directly. The recent 73fc41a / 1851a92 fixes explicitly recognize that ogarcopythelb.skinURL remains spawn skin until P1 dies. But lmVideoSkinOwn still initializes P1's sound skin from that stale value, unlike secondary player profile lookup.

Actual isolated result with profile assigned new.mp4 and ogarcopythelb.skinURL old.mp4: lmVideoSkinOwn().skinURL == "old.mp4". Expected new.mp4. Also when a focused secondary lacks a profile, existing helper falls back to P1 audio, even though P1 is not controlled.

### 7.1 Minimal safe correction

~~~js
// Within lmVideoSkinOwn(), before existing secondary branch:
var lm = window.legendmod;
var app = window.application;
var pr = typeof profiles !== 'undefined' ? profiles : null;
var p1Idx = typeof lmMbProfileIdx === 'function' && lm
    ? lmMbProfileIdx(lm) : (app ? app.selectedProfile : -1);
var p1 = pr && pr[p1Idx];
var me = {
    nick: ogarcopythelb.nick, // actual sent/spawn name, not pending profile rename
    skinURL: p1 ? (p1.skinURL || '') : (ogarcopythelb.skinURL || ''),
    unit: null,
    others: []
};
var u = +window.multiboxPlayerEnabled || 0;
var sp = u && typeof getActiveSpect === 'function' ? getActiveSpect(u) : null;
if (sp && sp.player === true && lmMbUnitValid(sp)) {
    if (me.nick) me.others.push(me.nick);
    var prof = pr && pr[lmMbProfileIdx(sp)];
    me.nick = sp.nick != null ? sp.nick : (prof ? prof.nick : '');
    me.skinURL = prof ? (prof.skinURL || '') : '';
    me.unit = sp;
}
// Keep loop collecting other units; exclude removed/obsolete units.
// Canonicalize URL exactly as the rendered video key, not with a new URL algorithm.
~~~

Check whether P1 has supported non-profile dynamic/custom skins (e.g. vanilla account, Dying Light, special skins). Only apply profile authority where the current drawing path uses that profile; don't mute special videos that are intentionally selected by other features. Prefer shared current-look resolver or a validated live own cell's resolved video key when necessary. Use app.customSkinKey and _lmSkinCacheKey/skinresolver existing normalization, preserve URL aliases and settings. Do not use stale spawn URL when valid current profile explicitly has no skin. If profiles unavailable during startup, keep legacy safe fallback. No new player state cache.

SKIN-3 app-skins.js:1319 _lmActiveSkinKeys also starts with ogarcopythelb.skinURL. Update to current P1 profile key where appropriate, keep legacy dynamic/vanilla skin semantics. Consider retaining both spawn and assigned key only if a real visual consumer needs it; avoid retaining wrong skin indefinitely. Existing 500ms TTL and GPU/CPU/video shared retention are valuable. Do not introduce a second keep-list.

### 7.2 Same nickname, different players: separate identity from shared video asset

Current registry at agar-actions.js 2348 stores URL -> video + Map(nick -> last draw). checkVideos(a,b) forwards draw(url,nick). cell-model.js:3538 passes this.targetNick only; a main copy representing P2 via _lmOwnProxy can carry same nick as unrelated cell. nickVolume uses nickname equality for own and other-player muting. Same nick + different URLs is partly disambiguated by own.skinURL==url; same nickname third-party or stale nick ownership is still ambiguous. Do not claim all same-nick cases fail. Existing mbdeath.js tests verify visual skin independence, not all audio cases.

Retain one video element per canonical URL (shared playback is intentional for the same asset), one timer, one in-flight play per URL, existing autoplay backoff/idle/free policy and volume mixer. Separate per-draw ownership observation from URL caching; never duplicate video elements per player. Use the validated ownership helper from section 4.

Minimal API extension (design, adapt existing scheduler):
~~~js
// cell-model.js actual video draw site, retain public old two-arg API
checkVideos(node2, this.targetNick, lmMultiboxRingPlayer(this));

// agar-actions.js
function checkVideos(a, b, slot) {
    _lmVideoSkins.draw(a, b, slot || 0);
    return true;
}
~~~
lmMultiboxRingPlayer is an attribution function independent of visual ring settings; if that changes, use the common ownership helper directly. An unknown caller of old two-arg API is unknown, not necessarily enemy. For actual draws, slot 0 means non-owned; 1..6 identifies owner. Consider using source/slotEpoch/connectionGeneration or a focus sequence stamp in cached observations to prevent a reused slot inheriting old audio. Keep nicks Map for third-party top5 audio; add a compact own observation list or fixed 6 slot timestamps per URL, no per-cell allocations. Expire ownership observation at same visibility lifetime as registry; inactive own slots mute immediately, current controlled URL owns sound, unknown third-party uses old top5/fade policy. For a URL drawn by both owned and unrelated cells, document precedence: current controlled draw wins; inactive owned draw alone must not produce sound; actual visible other-player draw may use third-party policy, except deliberate user rule to mute all URLs assigned to our inactive players. No false nick-based ownership. Preserve shared-URL single volume decision, proportional mass, music2, master and ducking, videoSkins disabled behavior. Add explicit settings tests before altering this precedence. No new renderer; videos currently use Canvas2D fallback, preserve it.

Tests in videoskins.js (existing fake-video registry):
- P1 new profile skin mid-life, actual nick unchanged; old sound muted, current audible.
- P1 skinless profile, old spawn skin must not be preferred if no longer drawn.
- P2/P3 same nickname but distinct URLs, only active own skin audible.
- P1/P2 same URL intentionally, one video element, one volume decision.
- Non-owned player sharing our nick, independent observation not guessed to be us.
- Proxy drawn for P2, same result as real P2 cell.
- Remove/reopen P2 while delayed video load completes, old observation invalid.
- Focus switch immediately ends inactive own sound on next existing scheduler tick.
- No active profile, no unintended P1 audio fallback.
- SKIN-3 off-screen retention and pause unchanged; removal releases eventually.
- Preserve existing one play in flight, rejection backoff, URL keys, eviction, timer stop tests.

## 8. P1-E / MB-R12: verify bare play() in application._lmMbStart and _lmMbFocus

At app-core.js:805 and 921, a bare play() is invoked when P1 is dead. Earlier A4 (10e0fba3bdf9) changed it to Play button, then 759c5998daee reverted because multibox work owned this area. Searched relevant boot, app, world, hotkey modules: only application.play() method at app-menu.js:3245 found, no matching global in inspected files. This is a high-value investigation, NOT an established browser ReferenceError. Existing VM tests may stub global play() and mask the issue.

Actual menu click handlers app-menu.js:3053 use app.onPlay(). onPlay at 3285 manages spawn transit gate, keeps secondary cells, calls this.play() and hideMenu. Do not call only application.play() without checking its semantics: that is team relay/settings/connect path and omits the onPlay gate. Trace actual LM.sendNick route and lmPlayGate. Test actual loaded environment. If bare play really undefined, use a single existing safe main-player request entry point; for these method calls the likely intended path is this.onPlay() after the existing game availability gate. Do not create a second global play(), fake DOM event, or bypass a disabled server/Play gate. Check alive state, current focus and request pending. Keep manual user selection respawn behavior and never auto-spawn from fallback focus change.

Recommended narrow conditional if verified:
~~~js
// both existing manual paths, after existing focus checks
if (!legendmod.play && !window.multiboxPlayerEnabled) {
    // Confirm lmPlayGate's semantics first; don't force false or bypass gate.
    if (typeof this.onPlay === 'function') this.onPlay();
}
~~~
In _lmMbStart, preserve original intent for dead P1 while opening P2; the above additional focus condition is for _lmMbFocus, not blindly for both. Existing FX-F5 blocks private ticket/replay/Practice on addBox, do not bypass it. Existing MB-R29 closes in-game spectator only after successful addBox, preserve. Full Map grid must stay.

## 9. Preserve the recent work (do NOT revert)

- MB-R10 unique allocation, profile slots 1–6, capacity default2, optional slots.
- MB-R08 active navigation and deterministic profile swaps.
- MB-R40 independent cleanup after terminate throw; test actual closeConnection, don't swallow all errors or lose registry.
- MB-G held-input cancellation and focusSeq protection for delayed split macros.
- FX-F2 lmPlayerPoint aims relative to actual controlled player, not centred camera; do not change map transforms.
- FX-F3 live import and profile count retention, game-over card input behavior.
- FX-F4 clear both ownership flags, proxy ring list and own labels.
- FX-F5 single-use private ticket guard, no unit in replay/Practice, login wait release, guest fallback on refused token.
- FX-F1 stale tile renewal after 10s, retry budget every 3min, quiet captcha for removed passive sources, Full Map suspend/resume private/Teams/BR/crowd rules.
- FX-F6 eaten-food dedup, Rotate Map food spatial rebuild, stale swept tiles.
- FM-01 shared lmSrcContributes for food, ghosts and coverage; do not add a separate eligibility rule.
- CC color look registry, server raw colour, team colour, nameless split-group validation.
- SKIN-3 assigned skin retention CPU/GPU/video and one active list.
- GPU-01 state cache, per-pass GL state, existing 2D fallback, ring batching.
- NET-03 main world packet walker, native protocol inventory, diagnostics, obsolete async guards, no manual workflow triggers.

## 10. Verification and performance budget

Do not report "all fixed" from green tests alone. Existing tests explicitly exercise many happy-path cases and original regressions but don't cover the failures above. Use production functions, not reimplemented equivalents. No broad test suite proliferation.

Run grouped, relevant local suites once after patches:
~~~sh
node developers/tests/mbdeath.js
node developers/tests/mbring.js
node developers/tests/profiles.js
node developers/tests/sendbounds.js
node developers/tests/videoskins.js
node developers/tests/mbswap.js
node developers/tests/fullmapfood.js
node developers/tests/ingamespect.js
~~~
If parser changed: malformed.js, packets.js, cellparsers.js. If renderer changed: renderbatch.js, gltextstate.js, skincache.js, fullmaptwin.js. Current developers/tools/verify.js multibox / fullmap / skins can select feature groups (verify options in README). Do not run Chrome probes or full benchmark matrix repeatedly. Use existing duplication, globals and loadorder checks if introducing shared helper; no new global if existing function can serve. Verify current test names and path mapping via developers/tests/lib/source-paths.js. Current repo has generated-file guards; edit canonical sources, do not hand-edit generated output.

For isolated reproduction, use existing VM extraction (function closing indentation, not naive brace counter because comments contain braces). If tests fail due to obsolete fixtures, repair the fixtures to represent real state, not loosen actual correctness guards. For performance: no per-cell arrays, regex, full-list ownership scans or profile allocation. Use Set membership and existing registry; profile lookup at most six slots; timers not per player except existing lifecycle timers. Preserve frame-time markers, no new global scans per packet. If strict predicate turns a hot raw-id fallback into repeated registry work, short-circuit before lookup; measure on existing dense scene, compare p50/p95, allocations and GL draws. Do not invent benchmark numbers.

### Minimal real gameplay acceptance matrix (one consolidated session)

| Scenario | Expected |
|---|---|
| P1 only, MB off | Original game behavior untouched |
| Default 2 players, distinct/same nick, distinct image/video skins | Independent profiles; selected ring and input follow focus; correct audio |
| Add P3–P6, swap profiles, reduce capacity, remove/reopen slot | No duplicate assignments or stale identity; existing open slots keep profiles |
| Kill P1/P2, auto-respawn off/on | Manual selection respawns as intended; automatic spawn only if enabled |
| Rapid switch while feed/split/phone joystick held | No delayed action directed to new player accidentally |
| P1 dead, secondary playing, then manual select P1 | Correct main spawn path; no ReferenceError or duplicate spawn |
| Full Map on before/after MB, enable/disable either | Playing sockets and passive tiles independent |
| Rotate Map while six players + Full Map | Cells, food, camera, minimap, targets and rings stay aligned |
| Crowd suspend/resume, Teams/BR, private room, Practice/Replay | Preserve established mode policy, no leaked sockets |
| Delayed game-over, malformed packets, socket reconnect | No false death, no stale focus, fresh generation only |
| Canvas2D/WebGL with proxy cells and skins | Same ownership attribution, no missing/duplicate rings |
| Skin swap while off-screen then return | Correct current skin and audio, no unnecessary cache reload |

Capture actual packet/life events if possible, using existing opt-in protocol inventory and lmCounters. Do not log account identifiers, tokens or private player records. If a pathological test only injects an impossible production state, report it as defensive correctness rather than claiming player-visible reproduction.

## 11. Deliverables back to owner

1. One consolidated correction set, prioritized P0-A/B first.
2. Exact final commit SHA and file/symbol changes.
3. Before/after regression output for both P0 cases, strict ownership, failed nick send and P1 audio.
4. Report whether blank nickname fallback retained (default preserve), what actual play entry point exists, and exact supported protocol layouts.
5. Separate confirmed source fixes, local deterministic pass, live gameplay results and remaining uncertainty. No invented measurements or blanket "complete" without evidence.

This handoff is an explicit exception to the local-only temp-folder convention requested by the repository owner. It contains public code analysis and no private data. No production code was changed by ChatGPT.

## Answered (2026-12-01, verified against origin/master 139f20f08)

- **P0 and P1 items:** all done on master.
  - P0-A / MB-R38: ae2181275.
  - P0-B / MB-R33.
  - P1-A / MB-R23+R35, strict ownership: 226b627c5, 9633e29f1.
  - P1-B / MB-R10, strict lmMbProfileIdx.
  - P1-C / MB-R31, the nick is set after a successful send: 685281e2e.
  - P1-D / MB-R05, video sound follows the current skin: 46bc751dd. The loop over the other units also skips invalid units since 9a523eef2.
  - Section 7.2, same-nick attribution.
  - P1-E / MB-R12, bare play(): not needed, because window.play clicks Play through app.onPlay.
- **Opcode 64 border:** both Spect parsers need the whole 32 bytes (536b90848). Spect#setMapOffset refuses a non-finite or reversed border (max at least 1 above min on both axes), like the main client's _lmBorderValid.
- **Raw-id cross-socket fallback:** mb-ghosts.js lmMbOwnUnitCell now says in a comment which id guarantee it assumes and why a chance match is harmless (289265924).
- **Later, beyond this handoff:**
  - written player lifecycle state with one writer, which since 985295dc4 refuses illegal steps (lmMbPlayers.unitTo / unitCan, gates in Spect#_lmSpawn, #respawn and #_lmAdoptOwn; console escape window._lmMbLenient);
  - one canonical selection, lmMbPlayers.selectPlayer;
  - the Full Map tile state machine (illegalTileSteps);
  - MB-H1..H3 (ade02a9ed);
  - no unit on Sigmally or Senpa (c88ae7d2f).
- **Tests:** mbdeath, mbswap, ingamespect, mbring, profiles, sendbounds, videoskins and fullmaplifecycle pass. Each lifecycle context ends with 0 illegal steps and 0 drift.
- **Open:** the section 10 live acceptance matrix needs a live session by the owner. The console check is lmMbPlayers.watchInvariants(1000), then lmCounters.snapshot(): mbInvariantViolations, mbIllegalUnitStep, illegalTileSteps and illegalConnTransitions should all be 0.
