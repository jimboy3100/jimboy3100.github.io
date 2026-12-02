// @ts-check
/* shop-image-loader.js — Lazy image loading for the skin shop grid.
 *
 * Extracts: loadSkinShopImage, observeSkinShopImages, resumeSkinGridImages.
 *
 * Uses IntersectionObserver to lazy-load skin images as they scroll
 * into view. Falls back to eager loading when IntersectionObserver
 * is unavailable.
 */
(function () {
    'use strict';
    if (window._lmShopImageLoaderLoaded) return;
    window._lmShopImageLoaderLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ ((window.LM || (window.LM = {})) as LmShopModules);
    LM.shop = LM.shop || {};

    /** @param {HTMLImageElement | null} image */
    function loadSkinShopImage(image: HTMLImageElement | null) {
        if (!image) return;
        var source = image.getAttribute('data-src');
        if (!source) return;
        image.removeAttribute('data-src');
        image.src = source;
    }

    function stopSkinGridImages() {
        var observer = window._skinShopImageObserver;
        window._skinShopImageObserver = null;
        if (observer) observer.disconnect();
    }

    /** @param {HTMLElement | null} grid */
    function observeSkinShopImages(grid: HTMLElement | null) {
        stopSkinGridImages();
        if (!grid || !grid.isConnected) return;
        var shop = grid.closest<HTMLElement>('#specialShopModal');
        if (shop && (shop.style.display === 'none' || shop.getAttribute('aria-hidden') === 'true')) return;
        var pane = grid.closest('.tab-pane');
        if (shop && pane && !pane.classList.contains('active')) return;
        var pendingImages = grid.querySelectorAll<HTMLImageElement>('img[data-src]');
        if (!pendingImages.length) return;

        if (typeof IntersectionObserver !== 'function') {
            for (var i = 0; i < pendingImages.length; i++) loadSkinShopImage(pendingImages[i]);
            return;
        }

        // Do not keep a second strong collection of images. Count targets and
        // disconnect the root as soon as the last one has been processed.
        var remaining = pendingImages.length;
        var targets = new WeakSet<Element>();
        var observer = new IntersectionObserver(function (entries) {
            if (window._skinShopImageObserver !== observer) return;
            if (!grid.isConnected || (shop && (shop.style.display === 'none' ||
                shop.getAttribute('aria-hidden') === 'true' || (pane && !pane.classList.contains('active'))))) {
                stopSkinGridImages();
                return;
            }
            for (var j = 0; j < entries.length; j++) {
                var entry = entries[j];
                if (!targets.has(entry.target)) continue;
                if (!grid.contains(entry.target) || entry.isIntersecting || entry.intersectionRatio > 0) {
                    targets.delete(entry.target);
                    observer.unobserve(entry.target);
                    remaining--;
                    if (grid.contains(entry.target)) loadSkinShopImage(entry.target as HTMLImageElement);
                }
            }
            if (remaining === 0) stopSkinGridImages();
        }, { root: grid, rootMargin: '180px 0px', threshold: 0.01 });
        window._skinShopImageObserver = observer;
        for (var k = 0; k < pendingImages.length; k++) {
            targets.add(pendingImages[k]);
            observer.observe(pendingImages[k]);
        }
    }

    function resumeSkinGridImages() {
        observeSkinShopImages(document.getElementById('skinGrid'));
    }

    /* ---- Register on namespace ---- */
    LM.shop.loadSkinShopImage     = loadSkinShopImage;
    LM.shop.observeSkinShopImages = observeSkinShopImages;
    LM.shop.resumeSkinGridImages  = resumeSkinGridImages;
    LM.shop.stopSkinGridImages    = stopSkinGridImages;

    /* Backward-compat window globals */
    if (typeof window.loadSkinShopImage === 'undefined') window.loadSkinShopImage = loadSkinShopImage;
    if (typeof window.observeSkinShopImages === 'undefined') window.observeSkinShopImages = observeSkinShopImages;
    if (typeof window.resumeSkinGridImages === 'undefined') window.resumeSkinGridImages = resumeSkinGridImages;
})();
