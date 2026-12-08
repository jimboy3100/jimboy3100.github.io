/* delt.io's optional P2P helper scripts, one after the other (the second when the first has loaded):
 * play.html's P2P WebSocket proxy (lib/lm-p2p-proxy.ts) checks P2PWebSocket at connect time.
 * Not async = false: such scripts join the page's one in-order list, and the modules LMexpress.js adds
 * (window._lmLoader.add, async = false) then ran only after delt.io answered; an unreachable delt.io
 * held the mod's start until the network gave up (the loading screen stalled after 30 s). */
(function (srcs: string[]): void {
    function next(i: number): void {
        if (i >= srcs.length) return;
        var s = document.createElement('script');
        s.async = true;
        s.onload = function () { next(i + 1); };
        s.src = srcs[i];
        document.head.appendChild(s);
    }
    next(0);
})(['https://delt.io/v7/js/runtimechunk~P2PWebSocket.js', 'https://delt.io/v7/js/P2PWebSocket.js']);
