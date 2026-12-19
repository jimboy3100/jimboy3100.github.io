// @ts-check
/* render-pixi-deathfx.js — the death FX: the death particle burst (_spawnDeathBurst, _deathParticles,
 * _getParticleBlob), the eat pulse and screen shake settings, and the Expanding Land death cinematic
 * (_rememberExpandingLandPlayerVisual, _startExpandingLandDeathVisual, _elDeathVisual,
 * _drawExpandingLandDeathSnapshotCell). Taken out of settings/theme-presets.js unchanged (ARCH-A23).
 * The world files start them (agar-world-updates.js, packet-dispatcher.js, proto-arena.js) and
 * render-frame.js (the particles) and render-frame-layers.js (the cinematic) draw them on the PixiJS
 * stand-in context (render-pixi-fx.js) and the overlay; they
 * stay classic-script globals because those files call them by their bare names. Nothing here runs
 * while the file loads: every function runs in a game frame or on a packet. */
/* ═══════════════════════════════════════════════════════════════════════
 * §3.1a  Death Particle Burst System
 * ═══════════════════════════════════════════════════════════════════════
 * Cosmetic particle FX when a non-food cell is eaten.
 * - _deathParticles[]   : live particle pool (pruned each frame)
 * - _spawnDeathBurst()  : called from eat-event parsers
 * - _getParticleBlob()  : returns a pre-rendered radial-gradient canvas
 * - _EAT_PULSE_*        : config for the eater scale-pulse effect
 */
var _DEATH_PARTICLE_COUNT = 10;       /* fragments per death */
var _DEATH_PARTICLE_SPEED = 350;      /* px/s max radial velocity */
var _DEATH_PARTICLE_DURATION = 350;   /* ms lifespan */
var _DEATH_PARTICLE_SIZE_RATIO = 0.18;/* fraction of victim radius */
var _EAT_PULSE_DURATION = 150;        /* ms for eater size overshoot */
var _EAT_PULSE_MAGNITUDE = 0.08;      /* 8% radius increase at peak */
/* ── Screen Shake (Expanding Land death) ── */
var _SCREEN_SHAKE_DURATION = 300;     /* ms */
var _SCREEN_SHAKE_AMPLITUDE = 8;      /* max px offset (world-space) */
var _screenShakeStart = 0;
/* ── Death Slow-Mo (Expanding Land) ── */
var _DEATH_SLOWMO_ANIM = 600;         /* ms — stretched eat animation for dying cell (vs normal 120) */
/* The Expanding Land death UI lock (#253 A1-09 / ROOT-A01-04): its one owner. Nothing of the death UI
 * (stats, overlays, the menu) shows before the cinematic ends. The world (agar-world-updates,
 * own-cell-lifecycle), this file's cinematic and the life events acquire and release it here;
 * window._elDeathUiLockedUntil stays its public field (readers, tests and the phone layer read it).
 * acquire(now, keepLonger): locked until the cinematic's end from now; keepLonger keeps a later
 * lock already held (the cinematic and the first death packet), else it is set (a new death).
 * release(): unlocked (a new life, the deferred death handled, the cinematic cancelled). */
var lmElDeathUiLock: LmElDeathUiLock = {
    acquire(now: number, keepLonger: boolean): void {
        var until = now + _DEATH_SLOWMO_ANIM + 50;
        window._elDeathUiLockedUntil = keepLonger ? Math.max(Number(window._elDeathUiLockedUntil) || 0, until) : until;
    },
    release(): void {
        window._elDeathUiLockedUntil = 0;
    }
};
var _deathParticles: LmDeathParticle[] = [];
/*
 * =====================================================================
 * EXPANDING LAND — GUARANTEED SCREEN-SPACE DEATH CINEMATIC
 * =====================================================================
 *
 * The server may remove/flush the complete world on death.
 *
 * Therefore the FINAL local-player death FX must NOT depend on:
 *
 *      LM.cells
 *      LM.indexedCells
 *      LM.removedCells
 *      current camera after death
 *      WebGL/Canvas z-order
 *
 * We remember the last live player in SCREEN COORDINATES and render the
 * death cinematic on overlayCanvas, which is above Canvas + WebGL.
 */
var _elDeathVisual: LmElDeathVisual | null =
    null;
function _elCanDrawImageNode(
    node: LmElImageNodeLike | null | undefined
): boolean {
    if (!node) {
        return false;
    }
    /*
     * Video skin.
     */
    if (
        typeof node.readyState ===
            'number' &&
        typeof node.videoWidth ===
            'number'
    ) {
        return (
            node.readyState >= 2 &&
            node.videoWidth > 0
        );
    }
    /*
     * Image / canvas.
     */
    return !!(
        Number(
            node.naturalWidth
        ) ||
        Number(
            node.videoWidth
        ) ||
        Number(
            node.width
        )
    );
}
function _elResolveDeathSkinNode(
    cell: LmElCell | null
): LmElSkinNode | null {
    if (
        !cell ||
        !cell.targetNick ||
        typeof application ===
            'undefined' ||
        !application ||
        typeof application
            .getCustomSkin !==
            'function' ||
        (typeof lmSkinsShown === 'function' && !lmSkinsShown())
    ) {
        return null;
    }
    try {
        var node =
            application
                .getCustomSkin(
                    cell.targetNick,
                    cell.color,
                    cell.skin,
                    false,
                    /* our cells (the pieces are the player's own): as Cell.draw, "Own vanilla skin
                     * when no custom" shows their agar.io skin with Vanilla skins off */
                    !!(cell.isPlayerCell || cell.isPlayerCellMulti)
                );
        return _elCanDrawImageNode(
            node
        )
            ? node
            : null;
    }
    catch (error) {
        return null;
    }
}
/* one cell as a death piece in screen pixels: written into out (a piece of the last snapshot, 115 H06)
 * when given, else into a new one */
function _elScreenSnapshotForCell(
    cell: LmElCell | null,
    renderer: LmElRenderView | null,
    out?: LmElDeathPiece | null
): LmElDeathPiece | null {
    if (
        !cell ||
        !renderer
    ) {
        return null;
    }
    var scale =
        Number(
            renderer.scale
        ) > 0
            ? Number(
                renderer.scale
            )
            : 1;
    var camX =
        Number.isFinite(
            Number(
                renderer.camX
            )
        )
            ? Number(
                renderer.camX
            )
            : 0;
    var camY =
        Number.isFinite(
            Number(
                renderer.camY
            )
        )
            ? Number(
                renderer.camY
            )
            : 0;
    var width =
        Number(
            renderer.canvasWidth
        ) ||
        window.innerWidth ||
        1;
    var height =
        Number(
            renderer.canvasHeight
        ) ||
        window.innerHeight ||
        1;
    var piece: LmElDeathPiece =
        out ||
        { id: 0, screenX: 0, screenY: 0, screenR: 0, worldX: 0, worldY: 0, worldR: 0, color: '', skinNode: null };
    piece.id = cell.id;
    piece.screenX = (Number(cell.x) - camX) * scale + width * 0.5;
    piece.screenY = (Number(cell.y) - camY) * scale + height * 0.5;
    piece.screenR = Math.max(1, Number(cell.size || 0) * scale);
    piece.worldX = Number(cell.x) || 0;
    piece.worldY = Number(cell.y) || 0;
    piece.worldR = Number(cell.size) || 0;
    /* #270: the colour and skin the cells had while playing: No colors' grey (lmBodyColorOverride), no skin with No skins
     * (lmSkinsShown), as Cell.draw; the death cinematic showed the real server colours and the skins
 */
    var over = typeof lmBodyColorOverride === 'function' ? lmBodyColorOverride(cell) : null;
    piece.color = over || ((typeof cell.color === 'string' && cell.color) ? cell.color : '#808080');
    piece.skinNode = _elResolveDeathSkinNode(cell);
    return piece;
}
/*
 * Remember the player every live frame BEFORE a death packet is capable
 * of deleting the player's cells.
 *
 * It runs on every world update packet but is read only at death
 * (_startExpandingLandDeathVisual copies it), so the last snapshot's
 * object, pieces array and piece objects are written again in place
 * (115 H06): the same values, no new objects per packet. A packet with
 * no live piece leaves the last snapshot as it was.
 */
function _rememberExpandingLandPlayerVisual(
    client: LmElClient | null | undefined
): void {
    if (
        !client ||
        !_isExpandingLandClient(
            client
        ) ||
        !client.play ||
        !client.playerCells ||
        !client.playerCells.length ||
        !window.drawRender
    ) {
        return;
    }
    var renderer =
        window.drawRender;
    var last =
        client._elLastPlayerVisualSnapshot;
    var pieces: LmElDeathPiece[] =
        last ? last.pieces : [];
    var count = 0;
    var largestCell: LmElCell | null =
        null;
    for (
        var i = 0;
        i <
            client.playerCells.length;
        i++
    ) {
        var playerCell =
            client.playerCells[
                i
            ];
        if (
            !playerCell ||
            playerCell.removed ||
            playerCell.isFood ||
            playerCell.isEjected
        ) {
            continue;
        }
        var snapshot =
            _elScreenSnapshotForCell(
                playerCell,
                renderer,
                count < pieces.length ? pieces[count] : null
            );
        if (!snapshot) {
            continue;
        }
        pieces[count++] =
            snapshot;
        if (
            !largestCell ||
            Number(
                playerCell.size
            ) >
                Number(
                    largestCell.size
                )
        ) {
            largestCell =
                playerCell;
        }
    }
    if (
        !count ||
        !largestCell
    ) {
        return;
    }
    pieces.length = count;
    /*
     * Search for the most plausible eater WHILE the live world still
     * exists.
     */
    var eaterCell: LmElCell | null =
        null;
    var bestDistSq =
        Infinity;
    for (
        var j = 0;
        client.cells &&
        j < client.cells.length;
        j++
    ) {
        var candidate =
            client.cells[
                j
            ];
        if (
            !candidate ||
            candidate ===
                largestCell ||
            candidate.removed ||
            candidate.invisible ||
            candidate.isFood ||
            candidate.isEjected ||
            candidate.isVirus ||
            candidate.isPlayerCell ||
            candidate.isPlayerCellMulti ||
            Number(
                candidate.size
            ) <=
                Number(
                    largestCell.size
                ) *
                    1.10
        ) {
            continue;
        }
        var dx =
            Number(
                candidate.x
            ) -
            Number(
                largestCell.x
            );
        var dy =
            Number(
                candidate.y
            ) -
            Number(
                largestCell.y
            );
        var distSq =
            dx *
                dx +
            dy *
                dy;
        var maxDistance =
            Number(
                candidate.size
            ) +
            Number(
                largestCell.size
            ) *
                1.75;
        if (
            distSq >
            maxDistance *
                maxDistance
        ) {
            continue;
        }
        if (
            distSq <
            bestDistSq
        ) {
            bestDistSq =
                distSq;
            eaterCell =
                candidate;
        }
    }
    var capturedAt =
        Date.now();
    var eater =
        eaterCell
            ? _elScreenSnapshotForCell(
                eaterCell,
                renderer,
                last ? last.eater : null
            )
            : null;
    if (last) {
        last.capturedAt = capturedAt;
        last.eater = eater;
    }
    else {
        client._elLastPlayerVisualSnapshot = { capturedAt: capturedAt, pieces: pieces, eater: eater };
    }
}
/*
 * Start the guaranteed top-layer death effect.
 *
 * This may be called from:
 *
 *      protobuf Game Over
 *      eat-pair
 *      final remove-list condition
 *
 * Duplicate calls are ignored.
 */
function _startExpandingLandDeathVisual(
    client: LmElClient | null | undefined,
    reason?: string
): boolean {
    if (
        /* none for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
        window._lmReplayQuiet ||
        (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') ||
        !client ||
        !_isExpandingLandClient(
            client
        ) ||
        !window.drawRender
    ) {
        return false;
    }
    var now =
        Date.now();
    /*
     * One cinematic per death.
     */
    if (
        _elDeathVisual &&
        _elDeathVisual.active &&
        now -
            _elDeathVisual
                .startTime <
            _DEATH_SLOWMO_ANIM +
                150
    ) {
        return true;
    }
    /*
     * If Game Over arrived before opcode 16, the player still exists.
     * Capture it immediately.
     */
    _rememberExpandingLandPlayerVisual(
        client
    );
    var remembered =
        client
            ._elLastPlayerVisualSnapshot;
    var renderer =
        window.drawRender;
    /*
     * LAST RESORT.
     *
     * A valid player death must never again result in ZERO visible FX.
     *
     * If packet ordering somehow prevented us from obtaining a cell
     * snapshot, render a fallback at the camera center.
     */
    if (
        !remembered ||
        !remembered.pieces ||
        !remembered.pieces.length ||
        now -
            Number(
                remembered
                    .capturedAt ||
                0
            ) >
            2000
    ) {
        var fallbackScale =
            Number(
                renderer.scale
            ) > 0
                ? Number(
                    renderer.scale
                )
                : 1;
        remembered =
            {
                capturedAt:
                    now,
                pieces:
                    [
                        {
                            id:
                                0,
                            screenX:
                                (
                                    Number(
                                        renderer
                                            .canvasWidth
                                    ) ||
                                    window.innerWidth ||
                                    1
                                ) *
                                    0.5,
                            screenY:
                                (
                                    Number(
                                        renderer
                                            .canvasHeight
                                    ) ||
                                    window.innerHeight ||
                                    1
                                ) *
                                    0.5,
                            screenR:
                                Math.max(
                                    24,
                                    Math.min(
                                        140,
                                        Number(
                                            client
                                                .playerSize ||
                                            60
                                        ) *
                                            fallbackScale
                                    )
                                ),
                            color:
                                client.playerColor ||
                                '#808080',
                            skinNode:
                                null
                        }
                    ],
                eater:
                    null
            };
    }
    var pieces: LmElDeathPiece[] =
        [];
    var largestPiece: LmElDeathPiece | null =
        null;
    for (
        var k = 0;
        k <
            remembered.pieces.length;
        k++
    ) {
        var src =
            remembered.pieces[
                k
            ];
        var piece =
            {
                id:
                    src.id,
                screenX:
                    src.screenX,
                screenY:
                    src.screenY,
                screenR:
                    src.screenR,
                color:
                    src.color,
                skinNode:
                    src.skinNode
            };
        pieces.push(
            piece
        );
        if (
            !largestPiece ||
            piece.screenR >
                largestPiece.screenR
        ) {
            largestPiece =
                piece;
        }
    }
    var eater =
        remembered.eater
            ? {
                id:
                    remembered
                        .eater
                        .id,
                screenX:
                    remembered
                        .eater
                        .screenX,
                screenY:
                    remembered
                        .eater
                        .screenY,
                screenR:
                    remembered
                        .eater
                        .screenR,
                color:
                    remembered
                        .eater
                        .color,
                skinNode:
                    remembered
                        .eater
                        .skinNode
            }
            : null;
    /* remembered.pieces is never empty here (checked above, or the one fallback piece), so the
     * loop has set largestPiece (the casts below) */
    var targetX =
        eater
            ? eater.screenX
            :  ((largestPiece) as LmElDeathPiece)
                .screenX;
    var targetY =
        eater
            ? eater.screenY
            :  ((largestPiece) as LmElDeathPiece)
                .screenY;
    var particles: LmDeathParticle[] =
        [];
    if (
        typeof defaultmapsettings ===
            'undefined' ||
        defaultmapsettings
            .deathParticles !==
            false
    ) {
        var baseR =
            Math.max(
                3,
                Math.min(
                    28, ((largestPiece) as LmElDeathPiece)
                        .screenR *
                        _DEATH_PARTICLE_SIZE_RATIO
                )
            );
        for (
            var p = 0;
            p <
                _DEATH_PARTICLE_COUNT;
            p++
        ) {
            var angle =
                Math.random() *
                Math.PI *
                2;
            var speed =
                _DEATH_PARTICLE_SPEED *
                (
                    0.45 +
                    Math.random() *
                        0.55
                );
            particles.push(
                {
                    x:
                         ((largestPiece) as LmElDeathPiece)
                            .screenX,
                    y:
                         ((largestPiece) as LmElDeathPiece)
                            .screenY,
                    vx:
                        Math.cos(
                            angle
                        ) *
                        speed,
                    vy:
                        Math.sin(
                            angle
                        ) *
                        speed,
                    r:
                        baseR *
                        (
                            0.65 +
                            Math.random() *
                                0.70
                        ),
                    color:
                         ((largestPiece) as LmElDeathPiece)
                            .color ||
                        '#808080',
                    duration:
                        _DEATH_PARTICLE_DURATION *
                        (
                            0.85 +
                            Math.random() *
                                0.30
                        )
                }
            );
        }
    }
    /*
     * The overlay owns the final player's particle burst.
     *
     * Throw away lower world-space particles so we cannot get a duplicate
     * burst underneath the guaranteed overlay.
     */
    _deathParticles.length =
        0;
    _elDeathVisual =
        {
            active:
                true,
            startTime:
                now,
            duration:
                _DEATH_SLOWMO_ANIM,
            pieces:
                pieces,
            eater:
                eater,
            targetX:
                targetX,
            targetY:
                targetY,
            particles:
                particles,
            reason:
                reason ||
                'death'
        };
    /*
     * Also pulse the real surviving eater when it is still available.
     */
    if (eater && client.indexedCells) {
        var liveEater = client.indexedCells[eater.id];
        if (liveEater && defaultmapsettings.eatPulse !== false) {
            liveEater._eatPulseTime = now;
        }
    }
    /*
     * COMPLETE render-stack shake.
     */
    _screenShakeStart =
        now;
    /*
     * Nothing from the death UI is permitted to appear before 650 ms.
     */
    lmElDeathUiLock.acquire(now, true);
    console.log(
        '[EL DEATH FX] guaranteed cinematic started',
        {
            reason:
                _elDeathVisual
                    .reason,
            pieces:
                pieces.length,
            eaterId:
                eater
                    ? eater.id
                    : null
        }
    );
    return true;
}
function _drawExpandingLandDeathSnapshotCell(
    ctx: CanvasRenderingContext2D,
    snapshot: LmElDeathPiece,
    x: number,
    y: number,
    radius: number,
    alpha: number
): void {
    if (
        !ctx ||
        !snapshot ||
        radius <= 0 ||
        alpha <= 0
    ) {
        return;
    }
    ctx.save();
    ctx.globalAlpha =
        Math.max(
            0,
            Math.min(
                1,
                alpha
            )
        );
    /*
     * Always draw a real color body first.
     *
     * A skin failure must NEVER make the cinematic cell transparent.
     */
    ctx.beginPath();
    ctx.arc(
        x,
        y,
        radius,
        0,
        Math.PI *
            2
    );
    ctx.fillStyle =
        snapshot.color ||
        '#808080';
    ctx.fill();
    /*
     * Optional skin.
     */
    if (
        snapshot.skinNode &&
        _elCanDrawImageNode(
            snapshot.skinNode
        )
    ) {
        try {
            ctx.save();
            ctx.beginPath();
            ctx.arc(
                x,
                y,
                radius,
                0,
                Math.PI *
                    2
            );
            ctx.clip();
            ctx.drawImage(
                snapshot.skinNode,
                x -
                    radius,
                y -
                    radius,
                radius *
                    2,
                radius *
                    2
            );
            ctx.restore();
        }
        catch (error) {
            /*
             * Color body already exists.
             */
        }
    }
    ctx.restore();
}
/* Pre-rendered blob cache — one tiny canvas per colour. */
var _particleBlobCache: Record<string, HTMLCanvasElement> = {};
function _getParticleBlob(color: string): HTMLCanvasElement {
    if (_particleBlobCache[color]) return _particleBlobCache[color];
    var sz = 32;
    var c = document.createElement('canvas');
    c.width = c.height = sz;
    /* a new canvas: its first getContext('2d') is never null */
    var cx =  ((c.getContext('2d')) as CanvasRenderingContext2D);
    var g = cx.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.6, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g;
    cx.beginPath();
    cx.arc(sz / 2, sz / 2, sz / 2, 0, Math.PI * 2);
    cx.fill();
    /* Limit cache to ~100 entries */
    var keys = Object.keys(_particleBlobCache);
    if (keys.length > 100) delete _particleBlobCache[keys[0]];
    _particleBlobCache[color] = c;
    return c;
}
function _spawnDeathBurst(wx: number, wy: number, victimSize: number, victimColor: string, keepColour?: boolean): void {
    if (defaultmapsettings.reducedMotion) return;
    /*
     * During the final Expanding Land local-player cinematic, the dedicated
     * top overlay owns the particle burst.
     */
    if (
        _elDeathVisual &&
        _elDeathVisual.active &&
        _isExpandingLandClient(
            typeof LM !==
                'undefined'
                ? LM
                : null
        )
    ) {
        return;
    }
    if (
        !defaultmapsettings
            .deathParticles
    ) {
        return;
    }
    var col = victimColor || '#808080';
    /* Dying Light on: its few colours instead of the victim's (a virus keeps its own); the same
     * count and cap */
    var _dlPal = null;
    if (_lmDl && !keepColour && _lmDlApi && typeof _lmDlApi.particlePalette === 'function') {
        try { _dlPal = _lmDlApi.particlePalette(); } catch (e) { _dlPal = null; }
        if (!_dlPal || !_dlPal.length) _dlPal = null;
    }
    var baseR = victimSize * _DEATH_PARTICLE_SIZE_RATIO;
    for (var i = 0; i < _DEATH_PARTICLE_COUNT; i++) {
        var angle = Math.random() * Math.PI * 2;
        var speed = _DEATH_PARTICLE_SPEED * (0.4 + Math.random() * 0.6);
        _deathParticles.push({
            x: wx,
            y: wy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: baseR * (0.6 + Math.random() * 0.8),
            color: _dlPal ? _dlPal[i % _dlPal.length] : col,
            born: Date.now(),
            duration: _DEATH_PARTICLE_DURATION * (0.7 + Math.random() * 0.6)
        });
    }
    /* Hard cap to avoid runaway memory in mass-eat scenarios */
    if (_deathParticles.length > 300) {
        _deathParticles.splice(0, _deathParticles.length - 300);
    }
}
/* #252 motion rule: the 3D effects (stretch, wobble, tear seam, swallow fold, eat pulse, merge, spawn, split, virus pop,
 * droplet splashes, floor dust, mother beat) follow only the OS "reduce motion" preference, read once and kept current on its
 * change event (never queried per frame). The LM reducedMotion setting keeps its own scope: death screen shake, death
 * particles proper and the Expanding Land entrance spin. */
var _lmOsReduceMotion = false;
try {
    var _lmOsRmQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (_lmOsRmQuery) {
        _lmOsReduceMotion = !!_lmOsRmQuery.matches;
        if (typeof _lmOsRmQuery.addEventListener === 'function') _lmOsRmQuery.addEventListener('change', function (e: MediaQueryListEvent) { _lmOsReduceMotion = !!e.matches; });
    }
} catch (_e) { /* no media query support: motion stays on */ }
/* #252 section 8: a cell that pops a virus (the real eat of a virus) blows up as a sphere in Legend 3D. The eat pulse is
 * its short overpressure bulge (8% at most, existing). The pop pieces are the real split cells at their real positions:
 * the burst draws only a ring of small droplets of the cell's colour that leave along the pieces' directions and fade
 * (the existing death particles, same pool, cap and draw), so no ball is drawn twice. */
var _VIRUS_POP_COUNT = 8;
var _VIRUS_POP_DURATION = 420;
function _spawnVirusPopBurst(wx: number, wy: number, eaterSize: number, eaterColor: string, seed: number): void {
    if (_lmOsReduceMotion || !defaultmapsettings.deathParticles) return;
    if (typeof drawRender === 'undefined' || !drawRender || typeof drawRender._lmArena3dReady !== 'function' || !drawRender._lmArena3dReady()) return;
    if (!(eaterSize > 36) || !Number.isFinite(wx) || !Number.isFinite(wy)) return;
    var col = eaterColor || '#808080';
    var base = ((seed >>> 0) % 997) / 997 * Math.PI * 2;
    var speed = 260 + eaterSize * 2;
    var now = Date.now();
    for (var i = 0; i < _VIRUS_POP_COUNT; i++) {
        var angle = base + i * (Math.PI * 2 / _VIRUS_POP_COUNT);
        var ca = Math.cos(angle), sa = Math.sin(angle), k = 0.8 + 0.4 * (((i * 5) % _VIRUS_POP_COUNT) / _VIRUS_POP_COUNT);
        _deathParticles.push({
            x: wx + ca * eaterSize * 0.7,
            y: wy + sa * eaterSize * 0.7,
            vx: ca * speed * k,
            vy: sa * speed * k,
            r: eaterSize * 0.1 * k,
            color: col,
            born: now,
            duration: _VIRUS_POP_DURATION,
            drop: 1
        });
    }
    /* the floor shock ring: one quick expanding, fading ring under the popped cell (a pool entry with a final
     * radius; _drawVirusPopRing draws it, nothing else of it moves) */
    _deathParticles.push({ x: wx, y: wy, vx: 0, vy: 0, r: eaterSize * 0.9, ring: eaterSize * 2.1, color: col, born: now, duration: _VIRUS_POP_DURATION });
    if (_deathParticles.length > 300) _deathParticles.splice(0, _deathParticles.length - 300);
}
/* #252 section 6: faint floor dust where a fast body leaves: an own split piece launching and ejected mass (W) leaving. A few
 * soft puffs of the existing death particle pool (same cap and draw; render-frame draws a dust entry as a pale, widening,
 * fading blob), drifting slowly out from the spot. 3D only, off with reduced motion and with death particles off; skipped for a
 * body too small to show it and when the pool is nearly full. */
var _DUST_MS = 700;
function _spawnFloorDust(wx: number, wy: number, size: number, seed: number): void {
    if (_lmOsReduceMotion || !defaultmapsettings.deathParticles || _deathParticles.length > 240) return;
    if (typeof drawRender === 'undefined' || !drawRender || typeof drawRender._lmArena3dReady !== 'function' || !drawRender._lmArena3dReady()) return;
    if (!(size >= 30) || !Number.isFinite(wx) || !Number.isFinite(wy)) return;
    var base = ((seed | 0) >>> 0) % 997 / 997 * Math.PI * 2, now = Date.now();
    for (var i = 0; i < 3; i++) {
        var a = base + i * 2.0944;
        _deathParticles.push({ x: wx + Math.cos(a) * size * 0.5, y: wy + Math.sin(a) * size * 0.5, vx: Math.cos(a) * size * 0.6, vy: Math.sin(a) * size * 0.6,
            r: size * (0.2 + 0.04 * i), color: '#d6cfc0', born: now, duration: _DUST_MS, dust: 1 });
    }
}
/* #252 section 8: a virus-pop droplet lands. When its life ends the same pool entry becomes a small splash ring on the floor
 * where it came down (no new entry, so the 300 cap holds and nothing is allocated); the frame loop keeps it for the splash's
 * own short life. False (the droplet just ends) when 3D is not ready, with reduced motion or with death particles off. */
var _VIRUS_SPLASH_MS = 240;
function _virusPopSplash(p: LmDeathParticle, now: number): boolean {
    if (!p.drop || _lmOsReduceMotion || !defaultmapsettings.deathParticles ||
        typeof drawRender === 'undefined' || !drawRender || typeof drawRender._lmArena3dReady !== 'function' || !drawRender._lmArena3dReady()) return false;
    var s = p.duration / 1000;
    p.x += p.vx * s;
    p.y += p.vy * s;
    p.vx = 0;
    p.vy = 0;
    p.ring = p.r * 3;
    p.r = p.r * 0.5;
    p.drop = 0;
    p.born = now;
    p.duration = _VIRUS_SPLASH_MS;
    return true;
}
/* #252 section 6: the 3D body animations of real events, all as the eat pulse's radius factor (_lmEatPulseK, so the body, its ground
 * shadow, ring and label follow alike; never above 1 + _EAT_PULSE_MAGNITUDE, the reach every culling bound already holds):
 * 1 a new cell scales in (a short ease with a slight overshoot), 2 an own split piece launches (squeezed, then settles), 3 a merge
 * (one of my cells ate another of mine) swells and wobbles to rest like a liquid sphere that has taken in the other. Only while
 * 3D is ready, off with reduced motion; the merge also follows the Eat pulse setting. A frame that is not 3D reads none of it. */
var _LM3D_AN_MS = [0, 260, 760, 560];
/* the split launch itself (its squeeze and stretch) is the first 320 ms of the split animation; the rest is the piece's own wobble */
var _LM3D_SPLIT_LAUNCH_MS = 320;
function _lm3dAnimStart(cell: LmCell, kind: number, amp: number, dx?: number, dy?: number): void {
    if (_lmOsReduceMotion || cell.isVirus || cell.isFood || cell.isEjected) return;
    if (kind === 3 && !defaultmapsettings.eatPulse) return;
    if (typeof drawRender === 'undefined' || !drawRender || typeof drawRender._lmArena3dReady !== 'function' || !drawRender._lmArena3dReady()) return;
    var now = Date.now();
    cell._lm3dAnK = kind;
    cell._lm3dAnT = now;
    cell._lm3dAnA = amp;
    /* a merge: the unit direction to the partner taken in (no direction: no stretch) */
    var dl = dx !== undefined && dy !== undefined ? Math.sqrt(dx * dx + dy * dy) : 0;
    cell._lm3dAnDx = dl > 0.001 ? dx! / dl : 0;
    cell._lm3dAnDy = dl > 0.001 ? dy! / dl : 0;
    cell._eatPulseTime = now;
}
/* the factor of a cell's running 3D animation at now; 0 when it is over (or not wanted now): the caller takes the eat pulse */
function _lm3dAnimK(cell: LmCell, now: number): number {
    var kind = cell._lm3dAnK, el = now - cell._lm3dAnT;
    if (!(el >= 0 && el < _LM3D_AN_MS[kind]!) || _lmOsReduceMotion) {
        cell._lm3dAnK = 0;
        return 0;
    }
    var t = el / _LM3D_AN_MS[kind]!, u = 1 - t;
    if (kind === 1) return 1 - 0.7 * u * u * u + 0.04 * Math.sin(Math.PI * t);
    if (kind === 2) {
        /* the launch (squeezed, then settles) in its first 320 ms, plus one damped wobble of the piece's own: a phase from
         * the cell id, so the pieces of one split do not move in lockstep (zero at the start, faded out at the end, the
         * sum held under the eat pulse's reach) */
        var lt = el < _LM3D_SPLIT_LAUNCH_MS ? el / _LM3D_SPLIT_LAUNCH_MS : 1, lu = 1 - lt;
        var ph = (Math.imul((cell.id as number) | 0, 2654435761) >>> 0) % 1000 / 1000 * 6.2831853;
        var wk = 1 - lu * lu * 0.12 + 0.05 * Math.sin(Math.PI * lt) * lu + 0.035 * Math.exp(-3 * t) * (1 - t) * (Math.sin(6.2831853 * 2.4 * t + ph) - Math.sin(ph));
        return wk > 1.07 ? 1.07 : wk;
    }
    return 1 + cell._lm3dAnA * Math.exp(-3.5 * t) * Math.sin(Math.PI * 5 * t);
}
/* #252 section 6: the directional stretch of those same events, 0 .. 1 (the body keeps its length along the axis and narrows across
 * it, so it never leaves the radius the pulse reach holds): an own split piece launches stretched along its travel (the axis
 * is read from the body's own motion by the caller), a merge's survivor reaches toward the partner it took in (_lm3dAnDx / Dy,
 * the partner's direction at the event) before settling. 0 for any other body, with reduced motion and when the event is over. */
var _LM3D_STRETCH_MAX = 0.3;
function _lm3dStretchQ(cell: LmCell, now: number): number {
    var kind = cell._lm3dAnK;
    if ((kind !== 2 && kind !== 3) || _lmOsReduceMotion) return 0;
    var el = now - cell._lm3dAnT;
    if (!(el >= 0 && el < _LM3D_AN_MS[kind]!)) return 0;
    if (kind === 2 && el >= _LM3D_SPLIT_LAUNCH_MS) return 0;
    var u = 1 - el / (kind === 2 ? _LM3D_SPLIT_LAUNCH_MS : _LM3D_AN_MS[kind]!);
    return kind === 2 ? u * u : (cell._lm3dAnDx !== 0 || cell._lm3dAnDy !== 0 ? 0.85 * u * u * u : 0);
}
/* #252 mother virus (a 3D frame in Experimental): its beat, 0 .. 1, from a slow idle pulse of its own (about 0.6 a second, a
 * phase per cell) plus a pulse when its size grows (it was fed), held in st.mf and decaying in 0.5 s; 0 with reduced motion.
 * The body radius follows it by at most 3.5 percent (_lmEatPulseK), the spikes and the surface by the beat (a_orient.w). */
var _LM3D_MOTHER_K = 0.035;
function _lm3dMotherBeat(st: LmRoll3d, id: number, size: number, now: number, dt: number): number {
    if (_lmOsReduceMotion) { st.mz = size; st.mf = 0; return 0; }
    if (st.mz !== undefined && size > st.mz * 1.004) st.mf = 1;
    st.mz = size;
    var f = st.mf || 0;
    if (f > 0) { f -= dt > 0 ? dt / 0.5 : 0; st.mf = f > 0.001 ? f : 0; }
    var s = 0.5 + 0.5 * Math.sin(6.2831853 * (now * 0.0006 + (id % 97) * 0.0103));
    var b = 0.65 * s * s * (3 - 2 * s) + 0.6 * (st.mf || 0);
    return b > 1 ? 1 : b;
}
/* #252 section 8: how much of its spikes an eaten virus still has (1 full, 0 folded in): they ease in over its eat glide,
 * from the real eat time (_lmEatenT) in 120 ms (the default glide). 1 for a virus not eaten, and with reduced motion. */
var _VIRUS_FOLD_MS = 120;
function _virusSwallowFold(cell: LmCell): number {
    if (!cell._lmEaten || cell._lmEatenT === undefined || _lmOsReduceMotion) return 1;
    var t = (window.legendmod.time - cell._lmEatenT) / _VIRUS_FOLD_MS;
    return !(t > 0) ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t);
}
/* #252 section 8: the shock ring of a virus pop on the floor plane, one annulus of the existing batch (the wave's
 * gradient ring: clear on the inside, bright on the leading edge). Shared scratch colours, no allocation; false
 * when the stand-in context cannot draw it or 3D is not ready (the ring is then not drawn at all). */
var _VP_RING_C0 = [1, 1, 1, 0];
var _VP_RING_C1 = [1, 1, 1, 0];
function _drawVirusPopRing(ctx: CanvasRenderingContext2D, x: number, y: number, p: LmDeathParticle, t: number): boolean {
    var px = ctx as LmPixiCtx2D;
    if (typeof px._lmWaveStroke !== 'function' || !p.ring || typeof drawRender === 'undefined' || !drawRender ||
        typeof drawRender._lmArena3dReady !== 'function' || !drawRender._lmArena3dReady()) return false;
    var e = 1 - (1 - t) * (1 - t), rr = p.r + (p.ring - p.r) * e, w = Math.max(3, p.r * 0.2) * (1 - 0.5 * t);
    _VP_RING_C1[3] = 0.42 * (1 - t) * (1 - t);
    px._lmWaveStroke(x, y, rr, w, rr - w * 0.5, rr + w * 0.5, _VP_RING_C0, _VP_RING_C1);
    return true;
}
/** Cancels any active Expanding Land death cinematic, screen shake, overlay frame and UI lock (#186 MB-R05). */
function lmClearElDeathEffects(): void {
    var hadVisual = !!(_elDeathVisual && _elDeathVisual.active);
    if (_elDeathVisual) _elDeathVisual.active = false;
    _elDeathVisual = null;
    _screenShakeStart = 0;
    /* (_elDeathVisual is the page's global: window._elDeathVisual is the same variable, no copy) */
    if (typeof window !== 'undefined') lmElDeathUiLock.release();
    if (hadVisual && typeof drawRender !== 'undefined' && drawRender && drawRender.overlayCtx && drawRender.overlayCanvas) {
        try {
            drawRender.overlayCtx.clearRect(0, 0, drawRender.overlayCanvas.width, drawRender.overlayCanvas.height);
        } catch (e) { }
    }
}
if (typeof window !== 'undefined') {
    window.lmClearElDeathEffects = lmClearElDeathEffects;
    window.lmElDeathUiLock = lmElDeathUiLock;
}
window._lmCore_render_pixi_deathfx = true;
