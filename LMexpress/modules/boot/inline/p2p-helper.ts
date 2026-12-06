/* delt.io's optional P2P helper scripts, in order (async = false): play.html's P2P WebSocket proxy
 * (lib/lm-p2p-proxy.ts) checks P2PWebSocket at connect time */
['https://delt.io/v7/js/runtimechunk~P2PWebSocket.js', 'https://delt.io/v7/js/P2PWebSocket.js'].forEach(function (src: string): void {
    var s = document.createElement('script');
    s.async = false;
    s.src = src;
    document.head.appendChild(s);
});
