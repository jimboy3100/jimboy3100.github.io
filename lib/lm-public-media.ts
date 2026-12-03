/* Public website iframe lifecycle. Never load this in the gameplay client. */
(function (root: typeof globalThis, factory: () => LmPublicMediaApi) {
    'use strict';
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.LMPublicMedia = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    function load(frame: Element, url?: string | null): boolean {
        url = url || frame.getAttribute('data-src');
        if (!url || frame.getAttribute('src') === url) return false;
        frame.setAttribute('src', url);
        return true;
    }
    function unload(frame: Element): boolean {
        if (!frame.hasAttribute('src')) return false;
        frame.removeAttribute('src');
        return true;
    }
    function watch(doc: Document, win: Window & { MutationObserver: typeof MutationObserver }, options?: LmPublicMediaOptions): () => void {
        options = options || {};
        var frames = Array.from(doc.querySelectorAll('iframe[data-lm-media][data-src]'));
        var ancestors = new Set<Element>();
        function track(node: Element) {
            for (var p: Element | null = node; p && (p as unknown as Document) !== doc; p = p.parentElement) {
                if (p.matches('.skins-wrapper,details,[hidden]')) ancestors.add(p);
            }
        }
        frames.forEach(track);
        (options.roots || []).forEach(track);
        function visible(node: Element): boolean {
            if (!node.isConnected) return false;
            for (var p: Element | null = node; p && (p as unknown as Document) !== doc; p = p.parentElement) {
                if ((p as HTMLElement).hidden || (p.tagName === 'DETAILS' && !(p as HTMLDetailsElement).open)) return false;
                if (p.matches('.skins-wrapper') && win.getComputedStyle(p).display === 'none') return false;
            }
            return true;
        }
        var suspended = false, disposed = false;
        function sync() {
            if (disposed) return;
            if (options!.onSync) options!.onSync(suspended, visible);
            frames.forEach(function (frame) {
                if (!suspended && visible(frame) && !(doc.hidden && frame.hasAttribute('data-lm-media-pause-hidden'))) load(frame);
                else unload(frame);
            });
        }
        var observer = new win.MutationObserver(sync);
        ancestors.forEach(function (node) {
            observer.observe(node, {attributes:true, attributeFilter:['style','class','hidden','open']});
        });
        function hide() { suspended = true; sync(); }
        function show() { suspended = false; sync(); }
        var pauseHidden = frames.some(function (frame) { return frame.hasAttribute('data-lm-media-pause-hidden'); });
        if (pauseHidden) doc.addEventListener('visibilitychange', sync);
        win.addEventListener('pagehide', hide);
        win.addEventListener('pageshow', show);
        sync();
        return function dispose() {
            if (disposed) return;
            hide();
            disposed = true;
            observer.disconnect();
            if (pauseHidden) doc.removeEventListener('visibilitychange', sync);
            win.removeEventListener('pagehide', hide);
            win.removeEventListener('pageshow', show);
        };
    }
    return Object.freeze({load:load, unload:unload, watch:watch});
});
