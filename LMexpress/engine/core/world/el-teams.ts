// @ts-check
/* el-teams.js: the Expanding Land Teams and chat helpers (moved unchanged out of
 * settings/theme-presets.js, ARCH-A14): the Teams state of a connection (_lmElTeamsActive), the label
 * of a nickless guest's chat lines (_lmElChatSender, _lmElChatRelabel), the team chat choice
 * (_lmElTeamChat) and the one Expanding Land client test (_isExpandingLandClient). Classic-script
 * top-level functions the world, app and render files call at run time; no DOM and no application
 * call. Loaded right after theme-presets.js, where they were defined before. The Teams board in the
 * Leaderboard box and the team pie position stay with theme-presets.js (they write and read the page).
 */
/* Expanding Land Teams: SetBorder (opcode 64) carries a u32 gameType after the four
 * doubles (0 = FFA, 1 = Teams). On Teams the connection uses LM's ':teams' display
 * (pie, team colours); every Expanding Land check still goes through serverType and
 * isLegendWorld, which stay set. Bound to the socket, so a new connection starts clean. */
function _lmElTeamsActive(client: LmElClient | null | undefined): boolean {
    return !!(client && client.socket && client._lmElTeamsSocket === client.socket &&
        (client.serverType === 'expandingland' || client.isLegendWorld === true));
}
/* Expanding Land chat (opcode 99) carries the sender's name, flags and the colour of one of their
 * cells, but no player or cell id (LegendWorld pkt_chat_message). A guest with no nick is sent as
 * the placeholder "An unnamed cell" (a logged-in player without a nick gets the account name, on
 * the cells too). Nothing tells which cells are a guest's, so such lines get a translated label in
 * the chat box and popups and are never drawn over a cell (else a player really named "An unnamed
 * cell" would show every guest's lines). Returns the label, or null for any other sender. */
var LM_EL_UNNAMED_SENDER = 'An unnamed cell';
function _lmElChatSender(name: string, official: unknown, isLegendWorld: unknown): string | null {
    if (!isLegendWorld || official || name !== LM_EL_UNNAMED_SENDER) return null;
    var label = typeof lmT === 'function' ? lmT('pkg.z2.unnamedSender') : '';
    return label && label !== 'pkg.z2.unnamedSender' ? label : name;
}
/* "An unnamed cell: text" with the label in front instead (other lines unchanged) */
function _lmElChatRelabel(line: string, label: string | null): string {
    var pre = LM_EL_UNNAMED_SENDER + ': ';
    return label && line.indexOf(pre) === 0 ? label + ': ' + line.slice(pre.length) : line;
}
/* Expanding Land team chat (opcode 202, no public chat 99): with a clan tag (same-tag players),
 * or in Teams mode without one (the server sends it to your own team) */
function _lmElTeamChat(client: LmElClient | null | undefined): boolean {
    return !!(client && client.isLegendWorld && ((ogarcopythelb.clanTag && ogarcopythelb.clanTag.length > 0) || _lmElTeamsActive(client)));
}
function _isExpandingLandClient(
    client: LmElClient | null | undefined
): boolean {
    return !!(
        client &&
        (
            client.serverType ===
                'expandingland' ||
            client.isLegendWorld ===
                true ||
            client.gameMode ===
                ':expandingland'
        )
    );
}
window._lmCore_world_el_teams = true;
