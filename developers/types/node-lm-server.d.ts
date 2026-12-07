/* The parts of the npm dependencies of server/lm-server/server.ts it uses
 * (its package.json: ws 8, better-sqlite3 11, geoip-lite 2). Only for its own project
 * (developers/tsconfig.lm-server.json); the server installs the real packages where it runs. */

declare module 'ws' {
    /** A connected relay client (ws 8 WebSocket, server side). */
    export interface RelaySocket {
        readonly readyState: number;
        readonly bufferedAmount: number;
        on(event: 'message', listener: (data: { toString(): string }) => void): this;
        on(event: 'close', listener: () => void): this;
        on(event: 'error', listener: (err: Error) => void): this;
        send(data: Buffer, options: { binary: boolean }): void;
        terminate(): void;
        close(): void;
    }
    export interface RelayServer {
        readonly clients: Set<RelaySocket>;
        on(event: 'connection', listener: (ws: RelaySocket, req: import('http').IncomingMessage) => void): this;
        on(event: 'listening', listener: () => void): this;
        close(): void;
    }
    export const WebSocket: { readonly OPEN: 1 };
    export const WebSocketServer: new (options: { port: number; maxPayload: number }) => RelayServer;
}

declare module 'better-sqlite3' {
    namespace Database {
        interface RunResult {
            changes: number;
            lastInsertRowid: number | bigint;
        }
        interface Statement<Row = unknown> {
            run(...params: unknown[]): RunResult;
            get(...params: unknown[]): Row | undefined;
            all(...params: unknown[]): Row[];
        }
        interface Database {
            pragma(source: string, options?: { simple?: boolean }): unknown;
            exec(source: string): Database;
            prepare<Row = unknown>(source: string): Statement<Row>;
            transaction<F extends (...args: never[]) => unknown>(fn: F): F & { immediate: F; deferred: F; exclusive: F };
            close(): Database;
        }
    }
    const Database: new (filename: string) => Database.Database;
    export = Database;
}

declare module 'geoip-lite' {
    export interface Lookup {
        range: [number, number];
        country: string;
        region: string;
        eu: '0' | '1';
        timezone: string;
        city: string;
        ll: [number, number];
        metro: number;
        area: number;
    }
    export function lookup(ip: string): Lookup | null;
}
