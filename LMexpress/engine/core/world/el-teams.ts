// @ts-check
/* el-teams.js: the Expanding Land Teams and chat helpers (moved unchanged out of
 * settings/theme-presets.js, ARCH-A14): the Teams state of a connection (_lmElTeamsActive), the label
 * of a nickless guest's chat lines (_lmElChatSender, _lmElChatRelabel), the team chat choice
 * (_lmElTeamChat), the one Expanding Land client test (_isExpandingLandClient) and the Teams board
 * rows (_lmElTeamsBoard, ARCH-A14b). Classic-script top-level functions the world, app and render
 * files call at run time; no DOM and no application call. Loaded right after theme-presets.js, where
 * they were defined before. The page side of the Teams board (the Leaderboard box) and the team pie
 * position are app/app-hud.js's (the elTeamsBoard hook, _lmPieX).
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
/* Expanding Land Teams sends no player leaderboard (only the 0x32 team shares), so the
 * Leaderboard box stayed empty: the teams, biggest first, go out on the elTeamsBoard hook and
 * app/app-hud.js lists them there. Server team order: red, green, blue. Own team = the dominant
 * channel of the own cell colour (the server paints each player in the team colour). */
function _lmElTeamsBoard(client: LmElClient): void {
    try {
        var hooks = window._lmHooks;
        var pie = client && client.pieChart;
        if (!pie || !pie.length || !hooks || !hooks.has('elTeamsBoard')) return;
        var mine = -1, pc = client.play && client.playerCells && client.playerCells[0];
        var hx = pc && /^#?([0-9a-f]{6})$/i.exec(String(pc.color || ''));
        if (hx) {
            var v = parseInt(hx[1], 16), ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
            var hi = ch[0] >= ch[1] && ch[0] >= ch[2] ? 0 : ch[1] >= ch[2] ? 1 : 2;
            var rest = Math.max(ch[(hi + 1) % 3], ch[(hi + 2) % 3]);
            if (ch[hi] - rest >= 60 && hi < pie.length) mine = hi;
        }
        var shares: readonly number[] = pie; /* the checked array (the sort callback cannot see pie's narrowing) */
        var order: number[] = [];
        for (var i = 0; i < pie.length; i++) order.push(i);
        order.sort(function (a, b) { return shares[b] - shares[a]; });
        var rows: LmElTeamsRow[] = [];
        for (var k = 0; k < order.length; k++) rows.push({ team: order[k], share: +shares[order[k]] || 0, mine: order[k] === mine });
        hooks.emit('elTeamsBoard', rows);
    } catch (e) { }
}
window._lmCore_world_el_teams = true;
