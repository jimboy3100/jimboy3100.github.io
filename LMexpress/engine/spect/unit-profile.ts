// @ts-check
/* unit-profile.js — the profile a multibox unit plays (lmUnitProfileIdx) and the preload of its profile
 * skin (loadMultiCellSkin, lmPreloadUnitSkin), moved unchanged from LMexpress/engine/spect.js (#80).
 * play.html loads it right before spect.js. The application, the profiles and the
 * player slots are read only when a function is called, never while this file loads.
 */

/** @param {Spect} spect @returns {ProfileId | -1} */
/* The profile a unit plays: the one of its player slot (lmMbProfileIdx, mb-players.js: P2 is
 * application.mbSlots[1] ...). mb-players.js is a required core file (feature-loaders.js fails the boot
 * without it) and loads before this one: no fallback of its own (#266 FX-MB-20). */
function lmUnitProfileIdx(spect: Spect): ProfileId | -1 {
    return lmMbProfileIdx(spect);
}

/** @param {Spect} spect */
function loadMultiCellSkin(spect: Spect) {
    var prof = profiles[lmUnitProfileIdx(spect)];
    if (prof && prof.nick && prof.skinURL) {
        lmPreloadUnitSkin(prof.skinURL);
    }
}

/** @param {string} url */
/*
 * A unit's profile skin is carried by its own cells (cell.skin = the URL), so it is
 * only loaded here. It used to be stored under the profile's nick, which is often
 * the main player's nick too: the main player and the unit then kept swapping skins.
 */
function lmPreloadUnitSkin(url: string) {
    if (!url || typeof application === 'undefined' || !application || !application.loadSkin) return;
    var clean = application.checkSkinURL ? application.checkSkinURL(url) : url;
    if (clean && application.customSkinsCache && !Object.prototype.hasOwnProperty.call(application.customSkinsCache, clean)) {
        application.loadSkin(application.customSkinsCache, clean);
    }
}
