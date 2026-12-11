declare module 'ws' {
    interface WsClientSocket {
        readyState: number;
        binaryType: string;
        onopen: (() => void) | null;
        onmessage: ((ev: { data: unknown }) => void) | null;
        onerror: ((ev?: unknown) => void) | null;
        onclose: ((ev?: { code?: number; reason?: string }) => void) | null;
        send(data: ArrayBuffer | Uint8Array): void;
        close(): void;
        on(event: string, listener: (...args: unknown[]) => void): void;
    }
    interface WsServerOptions {
        host?: string;
        port?: number;
        verifyClient?: (info: { origin?: string }) => boolean;
    }
    interface WsServerInstance {
        on(event: 'connection', listener: (ws: WsClientSocket) => void): WsServerInstance;
        on(event: 'error', listener: (err: Error) => void): WsServerInstance;
    }
    interface WsConstructor {
        new (url: string, opts?: { origin?: string; handshakeTimeout?: number }): WsClientSocket;
        Server: new (opts: WsServerOptions) => WsServerInstance;
    }
    const WebSocket: WsConstructor;
    export = WebSocket;
}

declare module 'murmurhash-js' {
    export function murmur2(str: string, seed: number): number;
}

declare module 'colour' {}
