/* The main connection's socket lifecycle fields on window.legendmod (initial values: world-state.js;
 * written by ws-client.js connect / _finishConnect / closeConnection, packet-dispatcher.js for the
 * keys). Only these are typed: every other property of the object stays `any` (LmConnection's index
 * signature, the page's compatibility boundary). A spect.js unit is another object (its own
 * socket, number, connectionGeneration). */
/* a Buffer as LM.shiftMessage / Spect.shiftMessage take it with write set (runtime-globals.js lmShiftMessage) */
interface LmCipherBuffer {
    readonly length: number;
    readUInt8(offset: number): number;
    writeUInt8(value: number, offset: number): unknown;
}
type LmServerType = 'agario' | 'imsolo' | 'agar2' | 'garix' | 'sigmally' | 'senpa' | 'deltio' | 'expandingland' | 'private';
interface LmConnection {
    [key: string]: any;
    /* the game server socket; null before the first connect and after closeConnection */
    socket: WebSocket | null;
    /* the URL connect() was given (this.ws = t), null after closeConnection */
    ws: string | null;
    /* one more at each connect(); a delayed step of an older connect() compares it (undefined before the first) */
    _connectSeq?: ConnectionGeneration;
    /* from the host name in connect() (_earlyType); Replays set the recording's (lmReplayApplyType) */
    serverType?: LmServerType | undefined;
    /* Expanding Land / LegendWorld identified (beacon); reset to false at each connect() */
    isLegendWorld: boolean;
    /* an official agar.io / miniclippt.com host name */
    integrity: boolean;
    /* the agar.io protocol with keys: the socket's _lwIntegrity, else integrity or delt.io; false
     * from connect() until _finishConnect */
    connectionIntegrity: boolean;
    /* opcode 241 key and the client key made from it (null: none for this connection) */
    protocolKey: number | null;
    clientKey: number | null;
    /* Date.now() of the last packet that reached handleMessage / was handled without a parse error,
     * 0 from each connect / close (_lmResetFreezeDetector), undefined before the first connection */
    lastPacketReceived?: number;
    lastValidPacket?: number;
    /* the last whole world update (Date.now(), 0: none yet); a getter of _lmLastWorldUpdate */
    readonly lastSuccessfulWorldUpdate: number;
    _lmLastWorldUpdate?: number;
    /* the main player is alive (playing) */
    play: boolean;
}
