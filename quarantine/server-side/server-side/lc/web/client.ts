/* Archived Legend Clan web client: a classic script (web/index.html loads it before app.js), keeping its
 * globals ws and client, the callback receivers, the JSON envelope { data } and the connection order.
 * No connection is opened when the script runs. The non-null assertions keep the historical failure of a
 * send or callback before connect; they are not a safety guarantee. */
interface LcLegacyClient {
    server: string;
    isOpen: boolean;
    onOpenCallback: (() => void) | null;
    onCloseCallback: (() => void) | null;
    onMessageCallback: ((evt: MessageEvent) => void) | null;
    connect(onOpenCallback: () => void, onCloseCallback: () => void,
        onMessageCallback: (evt: MessageEvent) => void): void;
    onOpen(): void;
    onClose(): void;
    onMessage(evt: MessageEvent): void;
    send(data: unknown): void;
}
var ws: WebSocket | null = null;
var client: LcLegacyClient = {
    server: 'ws://127.0.0.1:3050/',
    isOpen: false,
    onOpenCallback: null,
    onCloseCallback: null,
    onMessageCallback: null,
    connect: function (onOpenCallback, onCloseCallback, onMessageCallback): void {
        ws = new WebSocket(client.server);
        ws.onopen = client.onOpen;
        ws.onclose = client.onClose;
        ws.onmessage = client.onMessage;
        client.onOpenCallback = onOpenCallback;
        client.onCloseCallback = onCloseCallback;
        client.onMessageCallback = onMessageCallback;
    },
    onOpen: function (): void {
        console.log('client onOpen');
        client.isOpen = true;
        client.onOpenCallback!();
    },
    onClose: function (): void {
        console.log('client onClose');
        client.isOpen = false;
        client.onCloseCallback!();
    },
    onMessage: function (evt): void {
        console.log('client onMessage');
        client.onMessageCallback!(evt);
    },
    send: function (data): void {
        ws!.send(JSON.stringify({ data: data }));
    }
};
