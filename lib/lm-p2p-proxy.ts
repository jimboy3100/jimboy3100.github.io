/* delt.io's P2PWebSocket (LMexpress/modules/boot/inline/p2p-helper.ts loads it; absent until then or when
 * delt.io is unreachable) */
declare var P2PWebSocket: (new (url: string, protocols?: unknown) => WebSocket & { _lwTransportType?: string }) | undefined;
/* P2P WebSocket proxy: hash:// server addresses go through delt.io's P2PWebSocket */
(function (): void {
    var OrigWS = window.WebSocket;
    var hashPattern = /\/\/([a-z0-9]{20,30})(?:[:/]|$)/;
    window.WebSocket = new Proxy(OrigWS, {
        construct: function (target, args: unknown[], newTarget): object {
            var url = String(args[0]);
            var protocols = args[1];
            var hashMatch = url.match(hashPattern);
            if (hashMatch && !/cloud/.test(url) && typeof P2PWebSocket !== 'undefined') {
                console.log('[P2P] Intercepting hash connection:', url);
                /* P2PWebSocket's own address format, not a plain-http request */
                var socket = new P2PWebSocket('http://' + hashMatch[1], protocols);

                /*
                 * Protocol state belongs to this specific socket.
                 * Never mutate global legendmod.integrity from asynchronous socket events.
                 */
                socket._lwIntegrity = false;
                socket._lwTransportType = "p2p";

                return socket;
            }
            return Reflect.construct(target, args, newTarget);
        }
    });
})();
