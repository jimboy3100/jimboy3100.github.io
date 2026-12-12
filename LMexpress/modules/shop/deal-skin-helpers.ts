// @ts-check
/* deal-skin-helpers.js — Deal bundle skin entry & image helpers.
 *
 * Extracts: getDealSkinEntries, getDealSkinImages, renderDealSkinMiniIcons,
 *           getDealSkinImage.
 *
 * Pure data lookup functions that resolve deal bundle IDs to their
 * constituent skin entries and image URLs.  Uses an O(1) hash map cache
 * that is rebuilt whenever GameConfiguration.gameConfig changes.
 */
(function () {
    'use strict';
    if (window._lmDealSkinHelpersLoaded) return;
    window._lmDealSkinHelpersLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ---- Helpers ---- */
    var _sdEscHtml = (LM.shop && LM.shop.escHtml) || function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }; /* owner: deal-utils.js */

    /* ---- getDealSkinEntries ---- */
    /** @param {string} bundleId an IAP / bundle id @returns {LmDealSkinEntry[]} the bundle's skins (cached per config) */
    function getDealSkinEntries(bundleId: string): LmDealSkinEntry[] {
        if (!window.GameConfiguration || !window.GameConfiguration.gameConfig) return [];

        if (
            !window._bundleSkinEntriesCache ||
            window._bundleSkinEntriesCacheConfig !== window.GameConfiguration.gameConfig
        ) {
            window._bundleSkinEntriesCacheConfig = window.GameConfiguration.gameConfig;
            window._bundleSkinEntriesCache = {};
            window._bundleSkinImagesCache = {};

            var dealGc: LmGcSections = Object(window.GameConfiguration.gameConfig);
            var bundleProducts = dealGc['Wallet - Product Bundles'] || dealGc['Wallet - Bundle Products'] || [];
            var skins = dealGc['Gameplay - Equippable Skins'] || [];
            var cdnBase = window.LM_CDN_BASE();

            // productId/cleanId -> { productId, name, imageUrl }
            /** @type {Record<string, LmDealSkinEntry>} */
            var skinMetaMap: Record<string, LmDealSkinEntry> = {};

            for (var s = 0; s < skins.length; s++) {
                var skinItem = skins[s];
                if (!skinItem || !skinItem['productId']) continue;
                /* a number in a custom or older config is read as text (its .replace threw and the
                 * deals tab stayed empty) */
                var skinPid = String(skinItem['productId']);

                var imgFile = skinItem['image'] ? String(skinItem['image']) : '';
                if (imgFile === 'uses_spine' && window.SpineSkinMap && window.SpineSkinMap[skinPid]) {
                    imgFile = window.SpineSkinMap[skinPid] + '.png';
                }

                var imageUrl = '';
                if (imgFile && imgFile !== 'uses_spine') {
                    if (imgFile.indexOf('http://') === 0 || imgFile.indexOf('https://') === 0) {
                        imageUrl = imgFile;
                    } else {
                        imageUrl = cdnBase + imgFile;
                    }
                }

                var cleanPid = skinPid.replace(/^(shop_skin_|skin_)/, '');
                var displayName =
                    (skinItem['name'] && skinItem['name'] !== 'na' ? String(skinItem['name']) : cleanPid)
                        .replace(/_/g, ' ')
                        .replace(/\b\w/g, /** @param {string} c */ function(c: string) { return c.toUpperCase(); });

                /** @type {LmDealSkinEntry} */
                var meta: LmDealSkinEntry = {
                    productId: skinPid,
                    cleanProductId: cleanPid,
                    name: displayName,
                    imageUrl: imageUrl
                };

                skinMetaMap[skinPid] = meta;
                skinMetaMap[cleanPid] = meta;
            }

            for (var bp = 0; bp < bundleProducts.length; bp++) {
                var item = bundleProducts[bp];
                if (!item || !item['productId']) continue;

                var bId = item['id'] || item['bundleId'];
                if (!bId) continue;

                var pId = String(item['productId']);
                var cleanPId = pId.replace(/^(shop_skin_|skin_)/, '');
                var meta = skinMetaMap[pId] || skinMetaMap[cleanPId];

                if (!meta && (pId.indexOf('skin_') === 0 || pId.indexOf('shop_skin_') === 0)) {
                    var imgUrl = (pId.indexOf('http://') === 0 || pId.indexOf('https://') === 0) ? pId : (cdnBase + pId + '.png');
                    var dName = cleanPId.replace(/_/g, ' ').replace(/\b\w/g, /** @param {string} c */ function(c: string) { return c.toUpperCase(); });
                    meta = {
                        productId: pId,
                        cleanProductId: cleanPId,
                        name: dName,
                        imageUrl: imgUrl
                    };
                }

                if (!meta) continue;

                if (!window._bundleSkinEntriesCache[bId]) {
                    window._bundleSkinEntriesCache[bId] = [];
                }
                if (!window._bundleSkinImagesCache[bId]) {
                    window._bundleSkinImagesCache[bId] = [];
                }

                var alreadyExists = false;
                for (var ex = 0; ex < window._bundleSkinEntriesCache[bId].length; ex++) {
                    if (window._bundleSkinEntriesCache[bId][ex].productId === meta.productId) {
                        alreadyExists = true;
                        break;
                    }
                }

                if (!alreadyExists) {
                    window._bundleSkinEntriesCache[bId].push(meta);
                    if (meta.imageUrl) {
                        window._bundleSkinImagesCache[bId].push(meta.imageUrl);
                    }
                }
            }
        }

        return window._bundleSkinEntriesCache[bundleId] || [];
    }

    /* ---- getDealSkinImages ---- */
    /** @param {string} bundleId @returns {string[]} */
    function getDealSkinImages(bundleId: string): string[] {
        var entries = getDealSkinEntries(bundleId);
        var imgs = [];
        for (var i = 0; i < entries.length; i++) {
            if (entries[i] && entries[i].imageUrl) {
                imgs.push(entries[i].imageUrl);
            }
        }
        return imgs;
    }

    /* ---- renderDealSkinMiniIcons ---- */
    /** @param {string} bundleId @param {number} [maxIcons] default 6 @returns {string} HTML */
    function renderDealSkinMiniIcons(bundleId: string, maxIcons?: number): string {
        var entries = getDealSkinEntries(bundleId);
        if (!entries || !entries.length) return '';

        if (!maxIcons) maxIcons = 6;

        var shown = entries.slice(0, maxIcons);
        var html = '<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px; align-items:center;">';

        for (var i = 0; i < shown.length; i++) {
            var e = shown[i];
            if (!e || !e.imageUrl) continue;

            html +=
                '<img ' +
                    'src="' + _sdEscHtml(e.imageUrl) + '" ' +
                    'title="' + _sdEscHtml(e.name || e.productId) + '" ' +
                    'style="' +
                        'width:22px;' +
                        'height:22px;' +
                        'border-radius:50%;' +
                        'object-fit:cover;' +
                        'border:1px solid rgba(255,255,255,0.35);' +
                        'background:rgba(0,0,0,0.2);' +
                    '" ' +
                    'onerror="this.style.display=\'none\'"' +
                '>';
        }

        if (entries.length > maxIcons) {
            html +=
                '<span style="' +
                    'display:inline-flex;' +
                    'align-items:center;' +
                    'justify-content:center;' +
                    'height:22px;' +
                    'min-width:22px;' +
                    'padding:0 6px;' +
                    'border-radius:var(--lm-radius,6px);' +
                    'font-size:10px;' +
                    'font-weight:700;' +
                    'background:rgba(255,255,255,0.08);' +
                    'color:#ddd;' +
                '">+' + (entries.length - maxIcons) + '</span>';
        }

        html += '</div>';
        return html;
    }

    /* ---- getDealSkinImage (backwards compat wrapper) ---- */
    /** @param {string} bundleId @returns {string | null} */
    function getDealSkinImage(bundleId: string): string | null {
        var imgs = getDealSkinImages(bundleId);
        return imgs.length > 0 ? imgs[0] : null;
    }

    /* ---- Register on namespace ---- */
    LM.shop.getDealSkinEntries       = getDealSkinEntries;
    LM.shop.getDealSkinImages        = getDealSkinImages;
    LM.shop.renderDealSkinMiniIcons  = renderDealSkinMiniIcons;
    LM.shop.getDealSkinImage         = getDealSkinImage;

    /* Backward-compat window globals */
    if (typeof window.getDealSkinEntries === 'undefined') window.getDealSkinEntries = getDealSkinEntries;
    if (typeof window.getDealSkinImages === 'undefined') window.getDealSkinImages = getDealSkinImages;
    if (typeof window.renderDealSkinMiniIcons === 'undefined') window.renderDealSkinMiniIcons = renderDealSkinMiniIcons;
    if (typeof window.getDealSkinImage === 'undefined') window.getDealSkinImage = getDealSkinImage;
})();
