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
