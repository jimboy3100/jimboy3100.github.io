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

    var LM = window.LM || (window.LM = {});
    LM.shop = LM.shop || {};

    function loadSkinShopImage(image) {
        if (!image) return;
        var source = image.getAttribute('data-src');
        if (!source) return;
        image.removeAttribute('data-src');
        image.src = source;
    }

    function observeSkinShopImages(grid) {
        if (!grid) return;

        if (window._skinShopImageObserver &&
            typeof window._skinShopImageObserver.disconnect === 'function') {
            window._skinShopImageObserver.disconnect();
        }

        var pendingImages = grid.querySelectorAll('img[data-src]');

        if (!('IntersectionObserver' in window)) {
            for (var i = 0; i < pendingImages.length; i++) {
                loadSkinShopImage(pendingImages[i]);
            }
            window._skinShopImageObserver = null;
            return;
        }

        window._skinShopImageObserver = new IntersectionObserver(
            function (entries, observer) {
                for (var j = 0; j < entries.length; j++) {
                    var entry = entries[j];
                    if (entry.isIntersecting || entry.intersectionRatio > 0) {
                        observer.unobserve(entry.target);
                        loadSkinShopImage(entry.target);
                    }
                }
            },
            { root: grid, rootMargin: '180px 0px', threshold: 0.01 }
        );

        for (var k = 0; k < pendingImages.length; k++) {
            window._skinShopImageObserver.observe(pendingImages[k]);
        }
    }

    function resumeSkinGridImages() {
        observeSkinShopImages(document.getElementById('skinGrid'));
    }

    /* ---- Register on namespace ---- */
    LM.shop.loadSkinShopImage     = loadSkinShopImage;
    LM.shop.observeSkinShopImages = observeSkinShopImages;
    LM.shop.resumeSkinGridImages  = resumeSkinGridImages;

    /* Backward-compat window globals */
    if (typeof window.loadSkinShopImage === 'undefined') window.loadSkinShopImage = loadSkinShopImage;
    if (typeof window.observeSkinShopImages === 'undefined') window.observeSkinShopImages = observeSkinShopImages;
    if (typeof window.resumeSkinGridImages === 'undefined') window.resumeSkinGridImages = resumeSkinGridImages;
})();
