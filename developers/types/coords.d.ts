/* Coordinate spaces. The code keeps x and y as separate plain numbers (cell.x, LM.cursorX ...);
 * these types name the space a pair is in where a checked function takes or returns one.
 *
 * RawServerPosition: as one connection's packet carries it (int32 in updateCells), in that
 *   connection's own frame: cell._lmRawX / _lmRawY (agar-world-updates.js, spect.js rawX/rawY).
 *   Outgoing positions are made raw again only when they are sent (ws-aim-auth.js sendPosition:
 *   the same Rotate Map mirror LM.translateX/Y, its own inverse; spect.js lmWorldToRaw).
 * WorldPosition: the frame the main client draws in: cell.x / cell.y, LM.viewX / viewY (camera),
 *   LM.cursorX / cursorY ("client space" in world-state.js): the main connection's raw frame with the
 *   Rotate Map flip on top (LM.translateX / translateY when LM.vector[LM.vnr] is set). spect.js maps
 *   each unit's raw frame onto it (lmRawToWorld through its shared map-centre frame, then getX/getY).
 * ScreenPosition: CSS pixels of the page / canvas: LM.clientX / clientY (canvas mousemove);
 *   getCursorPosition turns them into the cursor: (screen - centre) / viewScale + view. */
interface WorldPosition {
    readonly space: 'world';
    readonly x: number;
    readonly y: number;
}
interface ScreenPosition {
    readonly space: 'screen';
    readonly x: number;
    readonly y: number;
}
interface RawServerPosition {
    readonly space: 'raw';
    readonly x: number;
    readonly y: number;
    /* the connection whose frame it is */
    readonly source: ConnectionId;
}

/* Typed coordinate spaces (#253 RC-06): compile-time brands of the converter lmCoords (spect/coords.js
 * class LmCoordSpaces). At run time they are plain numbers: no wrapper object, no allocation. A plain
 * number becomes one only by an explicit `as` where its space is established (a DOM event's clientX is
 * ScreenPx, a packet's int32 is RawCoord); a branded value reads as a number anywhere.
 *   RawCoord      a connection's server frame (RawServerPosition above)
 *   WorldCoord    the shared map-centred world of the coords.js contract (LM_WORLD_SIZE wide)
 *   DisplayCoord  what the main client draws in: its raw frame with the Rotate Map flip on top (cell.x,
 *                 LM.viewX, LM.cursorX; the WorldPosition interface above names this one)
 *   ScreenPx      CSS px of the page (LM.clientX, the logical viewport; never backing pixels)
 *   MinimapPx     CSS px of the minimap canvas */
declare const __lmCoordSpace: unique symbol;
type LmCoordSpaceName = 'raw' | 'world' | 'display' | 'screen' | 'minimap';
type LmSpaceCoord<S extends LmCoordSpaceName> = number & { readonly [__lmCoordSpace]: S };
type RawCoord = LmSpaceCoord<'raw'>;
type WorldCoord = LmSpaceCoord<'world'>;
type DisplayCoord = LmSpaceCoord<'display'>;
type ScreenPx = LmSpaceCoord<'screen'>;
type MinimapPx = LmSpaceCoord<'minimap'>;
/* the camera of the frame on screen (lmCoords.view): the centre it is drawn around, its scale and the
 * logical viewport */
interface LmViewCamera {
    x: DisplayCoord;
    y: DisplayCoord;
    scale: number;
    w: ScreenPx;
    h: ScreenPx;
}
/* the main connection's map border in the drawn frame (lmCoords.mapBounds) */
interface LmMapBounds {
    minX: DisplayCoord;
    maxX: DisplayCoord;
    minY: DisplayCoord;
    maxY: DisplayCoord;
}
/* the minimap's projection (lmCoords.minimapFrame): a drawn x at (x + r) * n MinimapPx, y at (y + l) * n */
interface LmMinimapFrame {
    r: number;
    l: number;
    n: number;
}
/* the camera the Replay recording sees (lmCoords.recordedCamera): its centre and zoom */
interface LmRecCamera {
    x: DisplayCoord;
    y: DisplayCoord;
    zoom: number;
}
/* a screen point picked into the drawn frame (lmCoords.screenToDisplay): the point under it and its
 * offset from the screen centre in px */
interface LmScreenPick {
    x: DisplayCoord;
    y: DisplayCoord;
    dx: number;
    dy: number;
}
