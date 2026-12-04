/* Archived Legend Clan server: the player registry that node/server.js requires ('./modules/players').
 * Supported inputs: ordinary JSON object records. A record is kept by reference and receives updated_at
 * (as before); a record without an id or object data, and the id "__proto__", are rejected with a
 * TypeError instead of writing a dictionary key the old plain-object registry could not hold. This is
 * not a secure player tracker: authentication, privacy, retention and resource limits are out of scope. */
interface PlayerState { id: string | number; data: Record<string, unknown> }
const players: Record<string, Record<string, unknown>> = Object.create(null);
function update(state: PlayerState): void {
    if (!state || (typeof state.id !== 'string' && typeof state.id !== 'number') ||
        !state.data || typeof state.data !== 'object' || Array.isArray(state.data)) {
        throw new TypeError('Expected player ID and object data');
    }
    const id = String(state.id);
    if (id === '__proto__') throw new TypeError('Unsupported player ID');
    players[id] = state.data;
    players[id].updated_at = new Date();
}
function list(): string { return JSON.stringify(players); }
export = { update, list };
