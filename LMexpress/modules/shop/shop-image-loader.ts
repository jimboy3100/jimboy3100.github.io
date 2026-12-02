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

    /** @param {HTMLElement | null} grid */
    function observeSkinShopImages(grid: HTMLElement | null) {
        if (!grid) return;

        if (window._skinShopImageObserver &&
            typeof window._skinShopImageObserver.disconnect === 'function') {
            window._skinShopImageObserver.disconnect();
        }

        /* the selector finds <img> only */
        var pendingImages = /** @type {NodeListOf<HTMLImageElement>} */ ((grid.querySelectorAll('img[data-src]')) as NodeListOf<HTMLImageElement>);

        if (!('IntersectionObserver' in window)) {
            for (var i = 0; i < pendingImages.length; i++) {
                loadSkinShopImage(pendingImages[i]);
            }
            /* the `in` test above narrows window to never here (the DOM types always have IntersectionObserver) */
            /** @type {Window} */ ((window) as Window)._skinShopImageObserver = null;
            return;
        }

        window._skinShopImageObserver = new IntersectionObserver(
            function (entries, observer) {
                for (var j = 0; j < entries.length; j++) {
                    var entry = entries[j];
                    if (entry.isIntersecting || entry.intersectionRatio > 0) {
                        observer.unobserve(entry.target);
                        loadSkinShopImage(/** @type {HTMLImageElement} */ ((entry.target) as HTMLImageElement)); /* observed below: pendingImages */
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
